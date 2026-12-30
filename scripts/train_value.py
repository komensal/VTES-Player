#!/usr/bin/env python3
"""Train the VTES value network (openspec siec-wartosci, tasks 3.1 and 3.2).

The network reads a masked position (see docs/value-network-design.md): five
seat slots, eight zones, an entity per card with a learned embedding and a few
small numbers, and scalars. It answers with the seat's expected final VP and the
probability that the seat is ousted. Training is plain supervised regression on
self-play shards written by scripts/selfplay.mts; the split is BY GAME.

Commands (the first argument; `train` is the default):

  train        read shards, cache them as packed arrays, train, write a model
  predict      evaluate a model on encoded positions (the parity test uses it)
  make-fixture write a small random model for the parity test

  python scripts/train_value.py train --data data/value/gen0 --out models/value/gen-0.json

Everything the TypeScript side needs is in the model file (format
"vtes-value-v1"): vocabulary, sizes, normalisation and the weights as base64
float32. Nothing is shared with the browser but that file.
"""
from __future__ import annotations

import argparse
import base64
import glob
import gzip
import hashlib
import json
import math
import os
import shutil
import sys
import time
from datetime import datetime, timezone

import numpy as np

# The encoding this trainer reads (src/ai/value/encode.ts, ENCODING_VERSION).
ENCODING = 1
FORMAT = "vtes-value-v1"
SLOTS = 5
ZONES = 8
GROUPS = SLOTS * ZONES
ATT = 6
FEATS = 6
ENTITY_WIDTH = 2 + ATT + FEATS
SLOT_SCALARS = 12
GLOBAL_SCALARS = 3
SCALARS = SLOTS * SLOT_SCALARS + GLOBAL_SCALARS
SPECIALS = 3
POOL_DIV = 8.0
VP_SCALE = 5.0
MINION_ZONES = 2  # zones 0 (ready) and 1 (torpor) carry attached cards


# Encoding version 2 (src/ai/value/encode.ts encodingLayout; docs/value-encoding-v2-design.md §2): two more
# entity features, four more per-slot scalars, the live frame as 17 more globals. Its runs store it as `s2`/`e2`
# beside version 1's `s`/`e` (§2.1).
S_KEY, E_KEY = "s", "e"


def set_encoding(version):
    """Switch every layout constant to `version` (1 or 2). Called once, before anything is read or built."""
    global ENCODING, FEATS, ENTITY_WIDTH, SLOT_SCALARS, GLOBAL_SCALARS, SCALARS, S_KEY, E_KEY, VP_SCALAR
    if version == 1:
        FEATS, SLOT_SCALARS, GLOBAL_SCALARS, S_KEY, E_KEY = 6, 12, 3, "s", "e"
    elif version == 2:
        FEATS, SLOT_SCALARS, GLOBAL_SCALARS, S_KEY, E_KEY = 8, 18, 3 + 5 + 2, "s2", "e2"
    else:
        raise SystemExit(f"unknown encoding version {version}; this trainer reads 1 and 2")
    ENCODING = version
    ENTITY_WIDTH = 2 + ATT + FEATS
    SCALARS = SLOTS * SLOT_SCALARS + GLOBAL_SCALARS
    VP_SCALAR = [SLOT_SCALARS * k + 3 for k in range(TABLE_SLOTS + 1)]


def log(*a):
    print(*a, flush=True)


def write_json_atomic(path, obj):
    if not path:
        return
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f)
    # On Windows the replace is refused (WinError 5) while another process has
    # the target open, and the orchestrator reads train-status.json every few
    # seconds for the live page. A reader holds it for milliseconds: retry.
    for attempt in range(100):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 99:
                raise
            time.sleep(0.1)


# ---------------------------------------------------------------------------
# Reading shards into packed arrays
# ---------------------------------------------------------------------------

def shard_files(run_dir):
    files = sorted(glob.glob(os.path.join(run_dir, "shard-*.jsonl.gz")))
    return [f for f in files if os.path.exists(f.replace(".jsonl.gz", ".meta.json"))]


POLICY_CLASSES = 13  # src/ai/value/candidates.ts CANDIDATE_CLASSES (docs/policy-head-design.md §1)


def pack_shard(path, plans=False):
    """One shard as packed arrays. Entities are split in two tables: minions
    (zones 0-1, which carry attached cards) and everything else. `plans`: a plans-NNNNNN file
    (docs/policy-head-design.md §2): no labels; per class the offered mask, the rated value (NaN when
    unrated or not offered) and the chosen class."""
    scalars, ys, unf, games, turns = [], [], [], [], []
    pol_mask, pol_val, pol_chosen = [], [], []
    # siec-wartosci-v3, D3: the seat index, observation counter and generator estimate of newer lines (-1 / NaN when absent).
    seats, seqs, ests, kinds = [], [], [], []
    g_off, m_off = [0], [0]
    g_group, g_card, g_feat = [], [], []
    m_group, m_card, m_att, m_feat = [], [], [], []
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            d = json.loads(line)
            if S_KEY not in d:
                raise SystemExit(f"{path} has no {S_KEY!r}: its run did not record encoding {ENCODING}")
            scalars.append(d[S_KEY])
            if plans:
                mask = np.zeros(POLICY_CLASSES, dtype=np.uint8)
                val = np.full(POLICY_CLASSES, np.nan, dtype=np.float32)
                for c, v in zip(d["o"], d["v"]):
                    mask[c] = 1
                    if v is not None:
                        val[c] = v
                pol_mask.append(mask); pol_val.append(val); pol_chosen.append(d["c"])
                # A plan line's `v` is the candidates' values, not a generator estimate.
                d = dict(d, y=[0.0, 0.0], u=0, v=None)
            ys.append(d["y"])
            unf.append(d["u"])
            games.append(d["g"])
            turns.append(d["t"])
            seats.append(d.get("p", -1))
            seqs.append(d.get("seq", -1))
            ests.append(float(d["v"]) if d.get("v") is not None else float("nan"))
            kinds.append(0 if d.get("k", "b") == "b" else 1)
            e = np.asarray(d[E_KEY], dtype=np.int32).reshape(-1, ENTITY_WIDTH)
            zone = e[:, 0] % ZONES
            mi = zone < MINION_ZONES
            ge = e[~mi]
            me = e[mi]
            g_group.append(ge[:, 0]); g_card.append(ge[:, 1]); g_feat.append(ge[:, 2 + ATT:])
            m_group.append(me[:, 0]); m_card.append(me[:, 1]); m_att.append(me[:, 2:2 + ATT]); m_feat.append(me[:, 2 + ATT:])
            g_off.append(g_off[-1] + len(ge))
            m_off.append(m_off[-1] + len(me))

    def cat(xs, shape_tail, dtype):
        return np.concatenate(xs).astype(dtype) if xs else np.zeros((0,) + shape_tail, dtype=dtype)

    extra = {}
    if plans:
        extra = dict(pol_mask=np.asarray(pol_mask, dtype=np.uint8).reshape(-1, POLICY_CLASSES),
                     pol_val=np.asarray(pol_val, dtype=np.float32).reshape(-1, POLICY_CLASSES),
                     pol_chosen=np.asarray(pol_chosen, dtype=np.int8))
    return dict(
        **extra,
        scalars=np.asarray(scalars, dtype=np.float16).reshape(-1, SCALARS),
        y=np.asarray(ys, dtype=np.float32).reshape(-1, 2),
        unfinished=np.asarray(unf, dtype=np.uint8),
        game=np.asarray(games, dtype=np.int32),
        turn=np.asarray(turns, dtype=np.int16),
        p=np.asarray(seats, dtype=np.int8),
        seq=np.asarray(seqs, dtype=np.int32),
        v=np.asarray(ests, dtype=np.float32),
        kind=np.asarray(kinds, dtype=np.uint8),
        g_off=np.asarray(g_off, dtype=np.int64),
        g_group=cat(g_group, (), np.uint8), g_card=cat(g_card, (), np.int16), g_feat=cat(g_feat, (FEATS,), np.uint8),
        m_off=np.asarray(m_off, dtype=np.int64),
        m_group=cat(m_group, (), np.uint8), m_card=cat(m_card, (), np.int16),
        m_att=cat(m_att, (ATT,), np.int16), m_feat=cat(m_feat, (FEATS,), np.uint8),
    )


def build_cache(run_dirs, cache_dir, floor_gb, log_every=20):
    """Pack every complete shard of the runs into `cache_dir`, one .npz per shard.
    Returns the list of cache files and the vocabulary ids."""
    os.makedirs(cache_dir, exist_ok=True)
    vocab = None
    out = []
    todo = []
    runs_of = []
    for ri, run in enumerate(run_dirs):
        with open(os.path.join(run, "run.json"), "r", encoding="utf-8") as f:
            settings = json.load(f)["settings"]
        if ENCODING == 2 and not settings.get("alsoEncoding2"):
            raise SystemExit(f"{run} did not record encoding 2 (its run.json has no alsoEncoding2); train it with --encoding 1")
        if ENCODING == 1 and settings.get("encoding") != 1:
            raise SystemExit(f"{run} was written for encoding {settings.get('encoding')}, this trainer reads encoding {ENCODING}")
        if vocab is None:
            vocab = settings["vocabulary"]
        elif vocab != settings["vocabulary"]:
            raise SystemExit("the runs use different card vocabularies; train them one at a time")
        tag = hashlib.sha1(os.path.abspath(run).encode()).hexdigest()[:6] + ("" if ENCODING == 1 else f"-v{ENCODING}")
        for s in shard_files(run):
            todo.append((s, os.path.join(cache_dir, f"{tag}-{os.path.basename(s).replace('.jsonl.gz', '.npz')}")))
            runs_of.append(ri)
    if not todo:
        raise SystemExit("no complete shards found in " + ", ".join(run_dirs))
    # Estimate the cache before writing it: about 800 bytes a sample, 9000 samples a 250-game shard.
    free = shutil.disk_usage(cache_dir).free
    need = sum(os.path.getsize(s) * 6 for s, c in todo if not os.path.exists(c))
    if free - need < floor_gb * 1024 ** 3:
        raise SystemExit(
            f"the training cache needs about {need / 1024 ** 3:.2f} GB and the drive has {free / 1024 ** 3:.2f} GB free, "
            f"which would go below the {floor_gb} GB that is kept free; free some space or lower --floor-gb"
        )
    t0 = time.time()
    for i, (src, dst) in enumerate(todo):
        if not os.path.exists(dst):
            arrays = pack_shard(src)
            tmp = dst + f".tmp-{os.getpid()}.npz"
            np.savez(tmp, **arrays)
            os.replace(tmp, dst)
        out.append(dst)
        if (i + 1) % log_every == 0 or i + 1 == len(todo):
            log(f"  cache: {i + 1}/{len(todo)} shards ({time.time() - t0:.0f} s)")
    return out, vocab, runs_of


def load_cache(files, runs_of=None):
    return concat_parts([dict(np.load(f)) for f in files], runs_of)


def concat_parts(parts, runs_of=None):
    """Packed shards (pack_shard's dicts) as one set of arrays, each sample tagged with its run."""
    runs_of = runs_of if runs_of is not None else [0] * len(parts)

    def cat(key):
        return np.concatenate([p[key] for p in parts])

    def cat_or(key, fill, dtype):
        # A cache file packed before siec-wartosci-v3 has no such array; its shard had no such field either.
        return np.concatenate([p[key] if key in p else np.full(len(p["y"]), fill, dtype=dtype) for p in parts]) if parts else np.zeros(0, dtype=dtype)

    def cat_off(key, size_key):
        offs, base = [np.zeros(1, dtype=np.int64)], 0
        for p in parts:
            offs.append(p[key][1:] + base)
            base += len(p[size_key])
        return np.concatenate(offs)

    return dict(
        scalars=cat("scalars"), y=cat("y"), unfinished=cat("unfinished"), game=cat("game"), turn=cat("turn"),
        p=cat_or("p", -1, np.int8), seq=cat_or("seq", -1, np.int32), v=cat_or("v", np.nan, np.float32), kind=cat_or("kind", 0, np.uint8),
        run=np.concatenate([np.full(len(p["y"]), r, dtype=np.int16) for p, r in zip(parts, runs_of)]) if parts else np.zeros(0, dtype=np.int16),
        g_off=cat_off("g_off", "g_card"), g_group=cat("g_group"), g_card=cat("g_card"), g_feat=cat("g_feat"),
        m_off=cat_off("m_off", "m_card"), m_group=cat("m_group"), m_card=cat("m_card"), m_att=cat("m_att"), m_feat=cat("m_feat"),
        **({k: cat(k) for k in ("pol_mask", "pol_val", "pol_chosen")} if parts and "pol_mask" in parts[0] else {}),
    )


def plan_files(run_dir):
    """The plans-NNNNNN files of a run whose shard is complete (docs/policy-head-design.md §5)."""
    out = []
    for s in shard_files(run_dir):
        f = os.path.join(os.path.dirname(s), os.path.basename(s).replace("shard-", "plans-", 1))
        if os.path.exists(f):
            out.append(f)
    return out


def policy_targets(torch, val, mask, chosen, tau, target):
    """Per row, the distribution the policy head is trained toward: the softmax of the rated values at
    temperature `tau` (unrated and unoffered classes get 0), or the chosen class."""
    if target == "chosen":
        return torch.nn.functional.one_hot(chosen, POLICY_CLASSES).float()
    rated = ~torch.isnan(val) & mask
    v = torch.where(rated, val, torch.full_like(val, -1e9))
    return torch.softmax(v / tau, 1)


def td_targets(z, run, game, seat, seq, kind, v, lam):
    """TD(λ) VP targets (openspec siec-wartosci-v3, D4).

    A chain is the samples of one seat (`seat`) in one game (`game`) of one folder (`run`), ordered by the
    observation counter `seq`, ties turn sample (kind 0) before quiet sample (kind 1). Along a chain s_1..s_n
    with recorded estimates v_i and final VP z: G_n = z, G_i = (1 - λ) v_{i+1} + λ G_{i+1}. A sample without a
    seat, a counter or an estimate is left out of the chains (its neighbours join) and keeps z. λ = 1 gives z
    everywhere. Returns the targets (VP units) and the number of samples in chains."""
    t = np.asarray(z, dtype=np.float64).copy()
    ok = (seat >= 0) & (seq >= 0) & np.isfinite(v)
    idx = np.nonzero(ok)[0]
    if lam >= 1.0 or len(idx) == 0:
        return t.astype(np.float32), int(len(idx))
    s = idx[np.lexsort((kind[idx], seq[idx], seat[idx], game[idx], run[idx]))]
    same_next = (run[s][1:] == run[s][:-1]) & (game[s][1:] == game[s][:-1]) & (seat[s][1:] == seat[s][:-1])
    g = t[s].copy()
    vs = v[s].astype(np.float64)
    for j in range(len(s) - 2, -1, -1):
        if same_next[j]:
            g[j] = (1.0 - lam) * vs[j + 1] + lam * g[j + 1]
    t[s] = g
    return t.astype(np.float32), int(len(idx))


TABLE_SLOTS = 4  # prey, grand-prey, grand-predator, predator: encode.ts SLOT_NAMES[1:]


def slot_seats(standing, me):
    """encode.ts slotSeats over seat indices: [prey, grand-prey, grand-predator, predator] (None = empty)."""
    out = [None] * (TABLE_SLOTS + 1)
    if me not in standing:
        return out[1:]
    at, n, placed = standing.index(me), len(standing), {me}
    for slot, off in ((1, 1), (4, -1), (2, 2), (3, -2)):
        q = standing[(at + off) % n]
        if q not in placed:
            placed.add(q)
            out[slot] = q
    return out[1:]


def table_targets(data):
    """The final VP of the seat in each OTHER slot of every sample (docs/deep-search-design.md, stage C).

    A sample names its own seat (`p`, the table index) but not who else is still standing. The standing seats
    are as many as the sample's present slots (encode.ts fills one slot per standing seat), so the missing ones
    are that many of the seats that end ousted: the ones last sampled earliest. Where exactly that many such
    seats were last sampled before this sample, the answer is certain ("exact"); otherwise it is the best guess.
    Returns targets (N x 4, VP), mask (N x 4), and diagnostics. A sample without a seat index gets no targets."""
    n = len(data["y"])
    tgt = np.zeros((n, TABLE_SLOTS), dtype=np.float32)
    mask = np.zeros((n, TABLE_SLOTS), dtype=np.float32)
    exact = np.zeros(n, dtype=bool)
    present = np.rint(data["scalars"][:, 0:SLOT_SCALARS * (TABLE_SLOTS + 1):SLOT_SCALARS].astype(np.float32)).astype(np.int64)
    vp_sc = data["scalars"][:, 3:SLOT_SCALARS * (TABLE_SLOTS + 1):SLOT_SCALARS].astype(np.float32)
    key = data["run"].astype(np.int64) * 100_000_000 + data["game"].astype(np.int64)
    p, seq, y = data["p"].astype(np.int64), data["seq"].astype(np.int64), data["y"]
    order = np.lexsort((seq, key))
    bounds = np.flatnonzero(np.diff(key[order])) + 1
    agree, checked, flag_bad = 0, 0, 0
    for rows in np.split(order, bounds):
        rows = rows[p[rows] >= 0]
        if len(rows) == 0:
            continue
        seats = sorted(set(p[rows].tolist()))
        final = {q: (float(y[rows[p[rows] == q][0], 0]), bool(y[rows[p[rows] == q][0], 1] > 0.5)) for q in seats}
        last = {q: int(seq[rows[p[rows] == q]].max()) for q in seats}
        own = {q: (seq[rows[p[rows] == q]], vp_sc[rows[p[rows] == q], 0]) for q in seats}
        for r in rows.tolist():
            me, s_r = int(p[r]), int(seq[r])
            gone_n = len(seats) - int(present[r].sum())
            out_before = sorted((q for q in seats if q != me and final[q][1] and last[q] < s_r), key=lambda q: last[q])
            if len(out_before) >= gone_n:
                gone = out_before[:gone_n]
            else:
                rest = sorted((q for q in seats if q != me and final[q][1] and q not in out_before), key=lambda q: last[q])
                gone = (out_before + rest)[:gone_n]
                if len(gone) < gone_n:
                    continue
            exact[r] = len(out_before) == gone_n
            standing = [q for q in seats if q not in gone]
            for j, q in enumerate(slot_seats(standing, me)):
                if q is None:
                    if present[r, j + 1]:
                        flag_bad += 1
                    continue
                if not present[r, j + 1]:
                    flag_bad += 1
                tgt[r, j] = final[q][0]
                mask[r, j] = 1.0
                # The check: the VP that slot shows now against the VP that seat shows itself at its nearest sample.
                qs, qv = own[q]
                k = int(np.clip(np.searchsorted(qs, s_r), 0, len(qs) - 1))
                if k > 0 and abs(int(qs[k - 1]) - s_r) < abs(int(qs[k]) - s_r):
                    k -= 1
                checked += 1
                agree += int(abs(float(qv[k]) - float(vp_sc[r, j + 1])) < 0.5)
    diag = {"samples": int(n), "withTargets": int((mask.sum(1) > 0).sum()), "exact": int(exact.sum()),
            "presenceMismatches": int(flag_bad), "vpCheckAgreement": agree / max(1, checked)}
    return tgt, mask, diag


def cmd_selftest_table():
    """table_targets on a hand-made game: five seats, seat 3 ousted at seq 50, seat 1 at seq 90."""
    ys = {0: (2.0, 0), 1: (0.0, 1), 2: (1.0, 0), 3: (0.0, 1), 4: (2.0, 0)}
    last = {1: 90, 3: 50}
    rows = []  # (p, seq, present slots)
    for q in range(5):
        for s_ in (10, 70, 120):
            if s_ > last.get(q, 10 ** 9):
                continue
            standing = 5 - (s_ > 50) - (s_ > 90)
            rows.append((q, s_, standing))
    n = len(rows)
    sc = np.zeros((n, SCALARS), dtype=np.float16)
    for i, (q, s_, standing) in enumerate(rows):
        for j in (0, 1, 4, 2, 3)[:standing]:  # encode.ts fills prey, predator, grand-prey, grand-predator
            sc[i, j * SLOT_SCALARS] = 1
    data = dict(y=np.asarray([ys[q] for q, _, _ in rows], dtype=np.float32), scalars=sc, run=np.zeros(n, dtype=np.int16),
                game=np.zeros(n, dtype=np.int32), p=np.asarray([q for q, _, _ in rows], dtype=np.int8),
                seq=np.asarray([s_ for _, s_, _ in rows], dtype=np.int32))
    tgt, mask, diag = table_targets(data)
    i = rows.index((0, 120, 3))  # standing 0, 2, 4: prey 2, predator 4, grand slots empty
    assert mask[i].tolist() == [1, 0, 0, 1] and tgt[i].tolist() == [1.0, 0, 0, 2.0], (mask[i], tgt[i])
    i = rows.index((0, 70, 4))  # standing 0, 1, 2, 4: prey 1, grand-prey 2, predator 4
    assert mask[i].tolist() == [1, 1, 0, 1] and tgt[i].tolist() == [0.0, 1.0, 0, 2.0], (mask[i], tgt[i])
    i = rows.index((2, 10, 5))  # everyone: prey 3, grand-prey 4, grand-predator 0, predator 1
    assert tgt[i].tolist() == [0.0, 2.0, 2.0, 0.0] and mask[i].tolist() == [1, 1, 1, 1], (mask[i], tgt[i])
    assert diag["presenceMismatches"] == 0 and diag["exact"] == n, diag
    print("table selftest ok", diag)


def cmd_selftest_td():
    """Hand-built chains for td_targets (openspec siec-wartosci-v3, task 4.6). Prints one JSON line of results."""
    lam = 0.7
    # run, game, seat, seq, kind, v, z
    rows = [
        (0, 17, 2, 10, 0, 1.0, 3.0),   # A: chain (0, 17, 2) first
        (0, 17, 2, 20, 0, float("nan"), 3.0),  # B: no estimate -> left out, keeps z; A bootstraps from C
        (0, 17, 2, 30, 0, 2.0, 3.0),   # C
        (0, 17, 2, 40, 1, 2.5, 3.0),   # D: quiet, same game later
        (0, 17, 2, 40, 0, 1.5, 3.0),   # E: same seq as D, a turn sample: comes before D
        (1, 17, 2, 5, 0, 0.5, 1.0),    # F: the same game number in another folder: its own chain (last -> z)
        (0, 17, 3, 15, 0, 4.0, 0.0),   # G: another seat: its own chain (last -> z)
        (0, 18, 2, -1, 0, 1.0, 2.0),   # H: no counter (an old line) -> z
        (0, 19, 1, 1, 0, 1.0, 1.0),    # I: chain (0, 19, 1): bootstraps from K, J (infinite estimate) left out
        (0, 19, 1, 2, 0, float("inf"), 1.0),  # J
        (0, 19, 1, 3, 0, 0.5, 1.0),    # K: last -> z
    ]
    a = np.asarray(rows, dtype=np.float64)
    run, game, seat, seq, kind = (a[:, i].astype(np.int64) for i in range(5))
    v, z = a[:, 5].astype(np.float32), a[:, 6]
    t, n = td_targets(z, run, game, seat, seq, kind, v, lam)
    t = np.where(np.isfinite(t), t, -999.0)
    one, _ = td_targets(z, run, game, seat, seq, kind, v, 1.0)
    # Expected by hand, chain (0,17,2) in order A, C, E, D (B left out):
    g_d = 3.0
    g_e = (1 - lam) * 2.5 + lam * g_d
    g_c = (1 - lam) * 1.5 + lam * g_e
    g_a = (1 - lam) * 2.0 + lam * g_c
    expected = [g_a, 3.0, g_c, g_d, g_e, 1.0, 0.0, 2.0, (1 - lam) * 0.5 + lam * 1.0, 1.0, 1.0]
    print(json.dumps({"targets": [float(x) for x in t], "expected": expected, "inChains": n, "lambdaOne": [float(x) for x in one], "z": [float(x) for x in z]}))


def generators_of(run_dirs):
    """The generator each self-play folder was played with (its run.json), for the summary and the checkpoint signature."""
    out = []
    for d in run_dirs:
        gen = None
        try:
            with open(os.path.join(d, "run.json"), "r", encoding="utf-8") as f:
                gen = json.load(f).get("settings", {}).get("generator")
        except (OSError, ValueError):
            pass
        out.append({"folder": d, "generation": gen.get("generation") if gen else None, "sha1": gen.get("sha1") if gen else None})
    return out


# ---------------------------------------------------------------------------
# The network
# ---------------------------------------------------------------------------

# Where each slot's banked VP sits in the scalars (slot k: SLOT_SCALARS * k + 3), self first, then the table slots.
VP_SCALAR = [SLOT_SCALARS * k + 3 for k in range(TABLE_SLOTS + 1)]


def decode_vp(torch, out, sc, residual):
    """Own VP and (6 heads) the table slots' VP, in VP. `residual`: the heads give the VP still to come, as
    softplus (never negative), added to the VP each slot has banked — VP never decrease, and a plain head
    learned banked VP at a slope of 0.64 instead of 1 (2026-12-28 review)."""
    if not residual:
        return out[:, 0] * VP_SCALE, (out[:, 2:6] * VP_SCALE if out.shape[1] == 6 else None)
    sp = torch.nn.functional.softplus
    vp = sc[:, VP_SCALAR[0]] + sp(out[:, 0]) * VP_SCALE
    table = sc[:, VP_SCALAR[1:]] + sp(out[:, 2:6]) * VP_SCALE if out.shape[1] == 6 else None
    return vp, table


def make_net(torch, nn, vocab_size, embed, pool, hidden, traits=None, heads=2, residual=False, policy=0):
    """`traits` (vocab_size x F, optional): fixed card traits (openspec siec-wartosci-v2, V4). With them a
    card is `emb[c] + T(traits[c])`, `T` bias-free so PAD stays zero, and `emb` starts at zero, so a card
    the data never shows keeps emb = 0 and is represented by its traits alone."""
    class ValueNet(nn.Module):
        def __init__(self):
            super().__init__()
            self.embed, self.pool, self.hidden, self.heads, self.residual = embed, pool, list(hidden), heads, residual
            self.emb = nn.Embedding(vocab_size, embed, padding_idx=0)
            self.trait_map = None
            if traits is not None:
                self.register_buffer("traits", torch.as_tensor(np.asarray(traits, dtype=np.float32)))
                self.trait_map = nn.Linear(self.traits.shape[1], embed, bias=False)
                with torch.no_grad():
                    self.emb.weight.zero_()
            self.zone_w = nn.Parameter(torch.empty(ZONES, pool, embed + FEATS))
            self.zone_b = nn.Parameter(torch.zeros(ZONES, pool))
            for z in range(ZONES):
                nn.init.kaiming_uniform_(self.zone_w[z], a=math.sqrt(5))
            dims = [GROUPS * pool + SCALARS] + self.hidden
            self.layers = nn.ModuleList([nn.Linear(dims[i], dims[i + 1]) for i in range(len(self.hidden))])
            # 2: own VP and oust logit; 6 adds the VP of prey, grand-prey, grand-predator, predator (--table).
            self.head = nn.Linear(dims[-1], heads)
            # The policy head (docs/policy-head-design.md §4): logits of the planner's 13 candidate classes.
            self.policy = policy
            self.pol = nn.Linear(dims[-1], policy) if policy else None
            self.register_buffer("feat_scale", torch.ones(ZONES, FEATS))
            self.register_buffer("sc_mean", torch.zeros(SCALARS))
            self.register_buffer("sc_std", torch.ones(SCALARS))

        def card_vec(self, idx):
            e = self.emb(idx)
            if self.trait_map is not None:
                e = e + self.trait_map(self.traits[idx])
            return e

        def folded_embedding(self):
            """The embedding matrix the model file stores: emb + T(traits) for every card."""
            if self.trait_map is None:
                return self.emb.weight
            return self.emb.weight + self.trait_map(self.traits)

        def entities(self, seg, group, card, feat, att, pooled):
            e = self.card_vec(card)
            if att is not None:
                e = e + self.card_vec(att).sum(1)
            zone = group % ZONES
            x = torch.cat([e, feat / self.feat_scale[zone]], 1)
            full = torch.einsum("nd,zpd->nzp", x, self.zone_w)
            idx = torch.arange(zone.shape[0], device=zone.device)
            h = torch.relu(full[idx, zone] + self.zone_b[zone])
            pooled.index_add_(0, seg * GROUPS + group, h)

        def forward(self, sc, gen, mi, with_policy=False):
            b = sc.shape[0]
            pooled = torch.zeros(b * GROUPS, self.pool, device=sc.device, dtype=torch.float32)
            self.entities(gen[0], gen[1], gen[2], gen[3], None, pooled)
            self.entities(mi[0], mi[1], mi[2], mi[3], mi[4], pooled)
            z = torch.cat([pooled.view(b, GROUPS * self.pool) / POOL_DIV, (sc - self.sc_mean) / self.sc_std], 1)
            for layer in self.layers:
                z = torch.relu(layer(z))
            if with_policy:
                return self.head(z), self.pol(z)
            return self.head(z)

    return ValueNet()


def export_model(net, vocab, normalisation, training):
    """The model file (format vtes-value-v1)."""
    def b64(t):
        return base64.b64encode(t.detach().cpu().numpy().astype("<f4").tobytes()).decode("ascii")

    weights = {"emb": b64(net.folded_embedding()), "zone_w": b64(net.zone_w), "zone_b": b64(net.zone_b)}
    for i, layer in enumerate(net.layers):
        weights[f"w{i + 1}"] = b64(layer.weight)
        weights[f"b{i + 1}"] = b64(layer.bias)
    weights["head_w"] = b64(net.head.weight)
    weights["head_b"] = b64(net.head.bias)
    if net.policy:
        weights["pol_w"] = b64(net.pol.weight)
        weights["pol_b"] = b64(net.pol.bias)
    return {
        "format": FORMAT,
        "encoding": ENCODING,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "vocabulary": vocab,
        "sizes": {"embed": net.embed, "pool": net.pool, "hidden": net.hidden, **({"heads": net.heads} if net.heads != 2 else {}),
                  **({"residual": True} if net.residual else {}), **({"policy": net.policy} if net.policy else {})},
        "normalisation": normalisation,
        "weights": weights,
        "training": training,
    }


def load_model(torch, nn, model):
    """A model file back into a network (the round trip of task 3.2)."""
    if model.get("format") == FORMAT and model.get("encoding") in (1, 2) and model.get("encoding") != ENCODING:
        set_encoding(model["encoding"])
    if model.get("format") != FORMAT or model.get("encoding") != ENCODING:
        raise SystemExit(f"model format {model.get('format')} / encoding {model.get('encoding')} is not {FORMAT} / {ENCODING}")
    sz = model["sizes"]
    net = make_net(torch, nn, SPECIALS + len(model["vocabulary"]), sz["embed"], sz["pool"], sz["hidden"], heads=sz.get("heads", 2),
                   residual=bool(sz.get("residual", False)), policy=int(sz.get("policy", 0)))

    def get(name, shape):
        a = np.frombuffer(base64.b64decode(model["weights"][name]), dtype="<f4").reshape(shape)
        return torch.from_numpy(a.copy())

    with torch.no_grad():
        net.emb.weight.copy_(get("emb", net.emb.weight.shape))
        net.zone_w.copy_(get("zone_w", net.zone_w.shape))
        net.zone_b.copy_(get("zone_b", net.zone_b.shape))
        for i, layer in enumerate(net.layers):
            layer.weight.copy_(get(f"w{i + 1}", layer.weight.shape))
            layer.bias.copy_(get(f"b{i + 1}", layer.bias.shape))
        net.head.weight.copy_(get("head_w", net.head.weight.shape))
        net.head.bias.copy_(get("head_b", net.head.bias.shape))
        if net.policy:
            net.pol.weight.copy_(get("pol_w", net.pol.weight.shape))
            net.pol.bias.copy_(get("pol_b", net.pol.bias.shape))
        nm = model["normalisation"]
        net.feat_scale.copy_(torch.tensor(nm["feat"], dtype=torch.float32))
        net.sc_mean.copy_(torch.tensor(nm["scalarMean"], dtype=torch.float32))
        net.sc_std.copy_(torch.tensor(nm["scalarStd"], dtype=torch.float32))
    net.eval()
    return net


def positions_to_batch(torch, positions, device):
    """Encoded positions (lists of numbers) as the network's batch tensors."""
    sc = torch.tensor([p["scalars"] for p in positions], dtype=torch.float32, device=device)
    gseg, ggroup, gcard, gfeat = [], [], [], []
    mseg, mgroup, mcard, matt, mfeat = [], [], [], [], []
    for i, p in enumerate(positions):
        e = np.asarray(p["entities"], dtype=np.int64).reshape(-1, ENTITY_WIDTH)
        for row in e:
            if row[0] % ZONES < MINION_ZONES:
                mseg.append(i); mgroup.append(row[0]); mcard.append(row[1]); matt.append(row[2:2 + ATT]); mfeat.append(row[2 + ATT:])
            else:
                gseg.append(i); ggroup.append(row[0]); gcard.append(row[1]); gfeat.append(row[2 + ATT:])
    t = lambda x, dt: torch.tensor(np.asarray(x), dtype=dt, device=device)
    gen = (t(gseg, torch.long), t(ggroup, torch.long), t(gcard, torch.long), t(np.asarray(gfeat).reshape(-1, FEATS), torch.float32))
    mi = (t(mseg, torch.long), t(mgroup, torch.long), t(mcard, torch.long), t(np.asarray(mfeat).reshape(-1, FEATS), torch.float32),
          t(np.asarray(matt).reshape(-1, ATT), torch.long))
    return sc, gen, mi


def predict_positions(torch, net, positions, device="cpu"):
    net.to(device).eval()
    sc, gen, mi = positions_to_batch(torch, positions, device)
    with torch.no_grad():
        pol = None
        if net.policy:
            raw, pol = net(sc, gen, mi, with_policy=True)
            pol = pol.cpu().numpy()
        else:
            raw = net(sc, gen, mi)
        vp, table = decode_vp(torch, raw, sc, net.residual)
        out, vp = raw.cpu().numpy(), vp.cpu().numpy()
        table = table.cpu().numpy() if table is not None else None
    return [{"vp": float(vp[i]), "oust": float(1.0 / (1.0 + math.exp(-o[1]))),
             **({"table": [float(x) for x in table[i]]} if table is not None else {}),
             **({"policy": [float(x) for x in pol[i]]} if pol is not None else {})} for i, o in enumerate(out)]


# ---------------------------------------------------------------------------
# Training
# ---------------------------------------------------------------------------

def gather(torch, off, cols, b):
    """The entities of the samples `b` (a LongTensor), from a packed table, on the table's device."""
    starts, ends = off[b], off[b + 1]
    lens = ends - starts
    total = int(lens.sum().item())
    seg = torch.repeat_interleave(torch.arange(b.shape[0], device=b.device), lens)
    first = torch.cumsum(lens, 0) - lens
    pos = torch.arange(total, device=b.device) - torch.repeat_interleave(first, lens) + torch.repeat_interleave(starts, lens)
    return seg, [c[pos] for c in cols]


def replace_with_retry(src, dst, tries=20, wait=0.5):
    """os.replace, retried: on Windows a scanner or indexer can hold the target for a moment, and gen-10's training
    died at epoch 4 on 'Access is denied' while swapping in the checkpoint (2026-12-29)."""
    import time
    for i in range(tries):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if i == tries - 1:
                raise
            time.sleep(wait)


def train(args):
    import torch
    from torch import nn

    t_start = time.time()
    if not 0.0 <= args.lam <= 1.0:
        raise SystemExit(f"--lambda must be between 0 and 1, got {args.lam}")
    torch.manual_seed(args.seed)
    np_rng = np.random.default_rng(args.seed)
    if args.device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    else:
        device = args.device
    device_name = torch.cuda.get_device_name(0) if device == "cuda" else "CPU"
    log(f"device: {device_name} (torch {torch.__version__})")
    status = {"step": "training", "phase": "reading", "device": device_name, "epoch": 0, "epochs": args.epochs}
    write_json_atomic(args.status, status)

    run_dirs = [os.path.abspath(d) for d in args.data]
    log("reading shards ...")
    files, vocab, runs_of = build_cache(run_dirs, args.cache, args.floor_gb)
    data = load_cache(files, runs_of)
    n_all = len(data["y"])
    keep = np.ones(n_all, dtype=bool) if args.include_unfinished else data["unfinished"] == 0
    unfinished_share = float((data["unfinished"] != 0).mean()) if n_all else 0.0
    # Games left out on purpose (openspec siec-wartosci-v2, V0): {"<run folder suffix>": {"games": [...]}}.
    excluded_samples, excluded_games = 0, 0
    if args.exclude and os.path.exists(args.exclude):
        with open(args.exclude, "r", encoding="utf-8") as f:
            ex = json.load(f)
        for ri, run in enumerate(run_dirs):
            norm = run.replace("\\", "/").rstrip("/")
            for key, entry in ex.items():
                if norm.endswith("/" + key.strip("/")):
                    bad = np.isin(data["game"], np.asarray(entry.get("games", []), dtype=np.int64)) & (data["run"] == ri)
                    excluded_samples += int(bad.sum())
                    excluded_games += len(np.unique(data["game"][bad]))
                    keep &= ~bad
        log(f"excluded: {excluded_games} games, {excluded_samples} samples ({args.exclude})")
    # Split BY GAME; a game is (run, index), since every run numbers its games from 0.
    gkey = data["run"].astype(np.int64) * 100_000_000 + data["game"].astype(np.int64)
    games = np.unique(gkey)
    val_games = set(np_rng.permutation(games)[: max(1, int(len(games) * args.val_frac))].tolist())
    is_val = np.fromiter((g in val_games for g in gkey.tolist()), dtype=bool, count=n_all)
    train_idx = np.nonzero(keep & ~is_val)[0]
    val_idx = np.nonzero(keep & is_val)[0]
    if len(train_idx) == 0 or len(val_idx) == 0:
        raise SystemExit(f"not enough data: {len(train_idx)} training and {len(val_idx)} validation samples")
    log(f"samples: {n_all} read, {len(train_idx)} to train on, {len(val_idx)} to validate on "
        f"({len(games)} games, {len(val_games)} held out; unfinished games {unfinished_share * 100:.1f}%)")

    # Normalisation from the training samples only.
    sc_tr = data["scalars"][train_idx].astype(np.float32)
    sc_mean = sc_tr.mean(0)
    sc_std = np.maximum(sc_tr.std(0), 1e-3)
    sc_std = np.where(sc_tr.std(0) < 1e-6, 1.0, sc_std).astype(np.float32)
    feat_scale = np.ones((ZONES, FEATS), dtype=np.float32)
    for tab, grp, ft in (("g_group", "g_group", "g_feat"), ("m_group", "m_group", "m_feat")):
        zone = data[grp].astype(np.int64) % ZONES
        for z in range(ZONES):
            m = zone == z
            if m.any():
                p = np.percentile(data[ft][m], 99, axis=0)
                feat_scale[z] = np.maximum(feat_scale[z], np.maximum(p, 1.0))
    y_vp = data["y"][:, 0] / VP_SCALE
    base_mean = float(y_vp[train_idx].mean() * VP_SCALE)
    base_rmse = float(np.sqrt(((data["y"][val_idx, 0] - base_mean) ** 2).mean()))
    ou = data["y"][:, 1]
    base_oust = float(ou[train_idx].mean())
    base_acc = float(((ou[val_idx] > 0.5) == (base_oust > 0.5)).mean())

    # Tensors on the device when they fit, else on the CPU. They stay in their packed types (int16, uint8,
    # float16) and each batch is widened as it is gathered: widening the whole table first made generation 4's
    # 4.6 GB of data about 18 GB, past the card's memory and Windows' shared-GPU limit, and training crawled.
    nbytes = sum(v.nbytes for v in data.values())
    free_dev = torch.cuda.mem_get_info()[0] if device == "cuda" else 0
    on_dev = device == "cuda" and nbytes < 0.75 * free_dev
    dd = device if on_dev else "cpu"
    T = {k: torch.from_numpy(v).to(dd) for k, v in data.items() if k not in ("unfinished", "game", "turn", "run", "p", "seq", "v", "kind")}
    # The policy head's data (docs/policy-head-design.md §4): the runs' plan files, split by the same held-out games.
    PT, p_train_idx, p_val_idx, p_base = None, None, None, None
    if args.policy:
        pparts, pruns = [], []
        for ri, run in enumerate(run_dirs):
            for f in plan_files(run):
                pparts.append(pack_shard(f, plans=True)); pruns.append(ri)
        if not pparts:
            raise SystemExit("--policy needs runs recorded with --record-plans (plans-NNNNNN.jsonl.gz beside the shards)")
        P = concat_parts(pparts, pruns)
        pkey = P["run"].astype(np.int64) * 100_000_000 + P["game"].astype(np.int64)
        p_is_val = np.fromiter((g in val_games for g in pkey.tolist()), dtype=bool, count=len(pkey))
        p_train_idx, p_val_idx = np.nonzero(~p_is_val)[0], np.nonzero(p_is_val)[0]
        if len(p_train_idx) == 0 or len(p_val_idx) == 0:
            raise SystemExit(f"not enough plans: {len(p_train_idx)} training and {len(p_val_idx)} validation")
        # The baseline: always the class the planner adopted most often in training (offered or not).
        p_base = int(np.bincount(P["pol_chosen"][p_train_idx].astype(np.int64), minlength=POLICY_CLASSES).argmax())
        PT = {k: torch.from_numpy(v).to(dd) for k, v in P.items() if k not in ("unfinished", "game", "turn", "run", "p", "seq", "v", "kind")}
        log(f"plans: {len(p_train_idx)} training, {len(p_val_idx)} validation; the planner's most common class is {p_base}")
    # TD(λ) targets for training only; validation and the best epoch stay against the final result (siec-wartosci-v3, D4).
    generators = generators_of(run_dirs)
    td_samples = 0
    if args.lam < 1.0:
        tgt, td_samples = td_targets(data["y"][:, 0], data["run"], data["game"], data["p"], data["seq"], data["kind"], data["v"], args.lam)
        T["tgt"] = torch.from_numpy(tgt).to(dd)
        log(f"TD(λ) targets, λ = {args.lam}: {td_samples} samples in chains, the rest keep the final result")
    table_diag = None
    if args.table:
        tt, tm, table_diag = table_targets(data)
        T["tbl"] = torch.from_numpy(tt).to(dd)
        T["tblm"] = torch.from_numpy(tm).to(dd)
        log(f"table targets: {table_diag}")
    log(f"data: {nbytes / 1024 ** 3:.2f} GB, kept on the {'GPU' if on_dev else 'CPU'}")

    traits, traits_info = None, None
    if args.traits:
        with open(args.traits, "r", encoding="utf-8") as f:
            tf = json.load(f)
        traits = np.asarray(tf["rows"], dtype=np.float32)
        if traits.shape[0] != SPECIALS + len(vocab):
            raise SystemExit(f"{args.traits} has {traits.shape[0]} rows, the vocabulary of the data needs {SPECIALS + len(vocab)}")
        traits_info = {"version": tf.get("version"), "features": len(tf.get("features", [])), "sha1": hashlib.sha1(traits.tobytes()).hexdigest()[:12]}
        log(f"card traits: {traits.shape[1]} features per card (version {tf.get('version')})")
    net = make_net(torch, nn, SPECIALS + len(vocab), args.embed, args.pool, args.hidden, traits, heads=6 if args.table else 2,
                   residual=args.residual, policy=POLICY_CLASSES if args.policy else 0).to(device)
    net.feat_scale.copy_(torch.from_numpy(feat_scale))
    net.sc_mean.copy_(torch.from_numpy(sc_mean))
    net.sc_std.copy_(torch.from_numpy(sc_std))
    if traits is not None:
        # The embedding has its own L2 penalty, so what a card's traits explain is learned by T, and a
        # card's own row only holds what its traits cannot say.
        emb_params = [net.emb.weight]
        rest = [p for n, p in net.named_parameters() if n != "emb.weight"]
        opt = torch.optim.Adam([{"params": rest, "weight_decay": args.wd}, {"params": emb_params, "weight_decay": args.emb_wd}], lr=args.lr)
    else:
        opt = torch.optim.Adam(net.parameters(), lr=args.lr, weight_decay=args.wd)
    steps_per_epoch = max(1, math.ceil(len(train_idx) / args.batch))
    total_steps = steps_per_epoch * args.epochs
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=total_steps, pct_start=0.1)
    bce = nn.BCEWithLogitsLoss()

    def batch_of(b, T=T):
        b = b.to(dd)
        gseg, (ggroup, gcard, gfeat) = gather(torch, T["g_off"], [T["g_group"], T["g_card"], T["g_feat"]], b)
        mseg, (mgroup, mcard, matt, mfeat) = gather(torch, T["m_off"], [T["m_group"], T["m_card"], T["m_att"], T["m_feat"]], b)
        sc = T["scalars"][b].to(device).float()
        gen = (gseg.to(device), ggroup.to(device).long(), gcard.to(device).long(), gfeat.to(device).float())
        mi = (mseg.to(device), mgroup.to(device).long(), mcard.to(device).long(), mfeat.to(device).float(), matt.to(device).long())
        return sc, gen, mi, T["y"][b].to(device)

    def table_loss(table, b):
        """Mean squared VP error (in units of VP_SCALE) over the other slots that hold a seat."""
        bd = b.to(dd)
        t, m = T["tbl"][bd].to(device), T["tblm"][bd].to(device)
        return (((table - t) / VP_SCALE) ** 2 * m).sum() / m.sum().clamp(min=1.0)

    def policy_step(b):
        """The policy loss of plan rows `b`, and per row whether the head's top class is the adopted one."""
        sc, gen, mi, _ = batch_of(b, PT)
        _, logits = net(sc, gen, mi, with_policy=True)
        bd = b.to(dd)
        mask = PT["pol_mask"][bd].to(device).bool()
        chosen = PT["pol_chosen"][bd].to(device).long()
        target = policy_targets(torch, PT["pol_val"][bd].to(device), mask, chosen, args.policy_tau, args.policy_target)
        logp = torch.log_softmax(logits.masked_fill(~mask, -1e9), 1)
        return -(target * logp).sum(1).mean(), (logp.argmax(1) == chosen)

    def evaluate_policy():
        net.eval()
        ce, hits, n = 0.0, 0, 0
        with torch.no_grad():
            for i in range(0, len(p_val_idx), 4096):
                b = torch.from_numpy(p_val_idx[i:i + 4096])
                loss, hit = policy_step(b)
                ce += float(loss) * len(b); hits += int(hit.sum()); n += len(b)
        net.train()
        base = float((PT["pol_chosen"][torch.from_numpy(p_val_idx).to(dd)] == p_base).float().mean())
        return dict(ce=ce / n, top1=hits / n, baseline_top1=base)

    def evaluate(idx):
        net.eval()
        se, ae, correct, ll, n = 0.0, 0.0, 0, 0.0, 0
        tse, tn = np.zeros(TABLE_SLOTS), np.zeros(TABLE_SLOTS)
        with torch.no_grad():
            for i in range(0, len(idx), 8192):
                b = torch.from_numpy(idx[i:i + 8192])
                sc, gen, mi, y = batch_of(b)
                out = net(sc, gen, mi)
                vp, table = decode_vp(torch, out, sc, args.residual)
                err = vp - y[:, 0]
                se += float((err ** 2).sum()); ae += float(err.abs().sum())
                correct += int(((out[:, 1] > 0) == (y[:, 1] > 0.5)).sum())
                ll += float(nn.functional.binary_cross_entropy_with_logits(out[:, 1], y[:, 1], reduction="sum"))
                n += len(b)
                if args.table:
                    bd = b.to(dd)
                    t, m = T["tbl"][bd].to(device), T["tblm"][bd].to(device)
                    tse += (((table - t) ** 2) * m).sum(0).cpu().numpy()
                    tn += m.sum(0).cpu().numpy()
        net.train()
        r = dict(rmse=math.sqrt(se / n), mae=ae / n, oust_acc=correct / n, oust_logloss=ll / n)
        if args.table:
            r["table_rmse"] = [math.sqrt(a / max(1.0, c)) for a, c in zip(tse, tn)]
        return r

    ckpt_path = os.path.join(args.checkpoint, "last.pt") if args.checkpoint else None
    sig = hashlib.sha1(json.dumps([args.embed, args.pool, args.hidden, args.lr, args.batch, args.epochs, args.seed, len(train_idx), len(val_idx)]
                                  + ([traits_info["sha1"], args.emb_wd] if traits_info else [])
                                  # siec-wartosci-v3, D4: a checkpoint belongs to its targets.
                                  + ["lambda", args.lam, sorted(str(g["sha1"]) for g in generators)]
                                  + (["table", args.table_weight] if args.table else [])
                                  + (["residual"] if args.residual else [])
                                  + (["policy", args.policy_weight, args.policy_tau, args.policy_target, int(len(p_train_idx))] if args.policy else [])).encode()).hexdigest()
    history, best, best_state, start_epoch = [], None, None, 0
    if ckpt_path and os.path.exists(ckpt_path) and not args.fresh:
        ck = torch.load(ckpt_path, map_location=device, weights_only=False)
        if ck.get("sig") == sig:
            net.load_state_dict(ck["net"]); opt.load_state_dict(ck["opt"]); sched.load_state_dict(ck["sched"])
            history, best, best_state, start_epoch = ck["history"], ck["best"], ck["best_state"], ck["epoch"]
            log(f"resuming from the checkpoint after epoch {start_epoch}")
        else:
            log("the checkpoint is for different settings; training from scratch")

    log(f"training {start_epoch}/{args.epochs} epochs done; {steps_per_epoch} steps per epoch; baseline VP error {base_rmse:.3f} (always predicting {base_mean:.2f})")
    t_train = time.time()
    net.train()
    for epoch in range(start_epoch, args.epochs):
        perm = torch.from_numpy(np_rng.permutation(train_idx))
        run_loss, run_n = 0.0, 0
        for s in range(steps_per_epoch):
            b = perm[s * args.batch:(s + 1) * args.batch]
            sc, gen, mi, y = batch_of(b)
            out = net(sc, gen, mi)
            vp, table = decode_vp(torch, out, sc, args.residual)
            target = T["tgt"][b.to(dd)].to(device) if "tgt" in T else y[:, 0]
            loss = nn.functional.mse_loss(vp / VP_SCALE, target / VP_SCALE) + 0.3 * bce(out[:, 1], y[:, 1])
            if args.table:
                loss = loss + args.table_weight * table_loss(table, b)
            if args.policy:
                pb = torch.from_numpy(np_rng.choice(p_train_idx, size=min(len(p_train_idx), max(64, args.batch // 8))))
                loss = loss + args.policy_weight * policy_step(pb)[0]
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            run_loss += float(loss.detach()) * len(b); run_n += len(b)
            if s % 50 == 0:
                write_json_atomic(args.status, dict(status, phase="training", epoch=epoch + 1, step=s, steps=steps_per_epoch, loss=run_loss / max(1, run_n),
                                                    baselineRmse=base_rmse, history=history, samples=len(train_idx)))
        v = evaluate(val_idx)
        rec = dict(epoch=epoch + 1, train_loss=run_loss / max(1, run_n), val_rmse=v["rmse"], val_mae=v["mae"], val_oust_acc=v["oust_acc"], val_oust_logloss=v["oust_logloss"])
        history.append(rec)
        if args.table:
            rec["val_table_rmse"] = v["table_rmse"]
        if args.policy:
            pv = evaluate_policy()
            rec["val_policy_ce"], rec["val_policy_top1"] = pv["ce"], pv["top1"]
            log(f"  policy: cross-entropy {pv['ce']:.3f}, picks the planner's choice {pv['top1']:.3f} (always class {p_base}: {pv['baseline_top1']:.3f})")
        log(f"epoch {epoch + 1}/{args.epochs}: train loss {rec['train_loss']:.4f}  validation VP error {v['rmse']:.3f} (baseline {base_rmse:.3f})  oust accuracy {v['oust_acc']:.3f} (baseline {base_acc:.3f})"
            + (f"  table VP error {' '.join(f'{x:.3f}' for x in v['table_rmse'])} (prey, grand-prey, grand-predator, predator)" if args.table else ""))
        if best is None or v["rmse"] < best["rmse"]:
            best = dict(v, epoch=epoch + 1)
            best_state = {k: t.detach().cpu().clone() for k, t in net.state_dict().items()}
        if ckpt_path:
            os.makedirs(args.checkpoint, exist_ok=True)
            tmp = ckpt_path + ".tmp"
            torch.save(dict(sig=sig, net=net.state_dict(), opt=opt.state_dict(), sched=sched.state_dict(), history=history, best=best, best_state=best_state, epoch=epoch + 1), tmp)
            replace_with_retry(tmp, ckpt_path)
        write_json_atomic(args.status, dict(status, phase="training", epoch=epoch + 1, epochs=args.epochs, loss=rec["train_loss"], valRmse=v["rmse"],
                                            baselineRmse=base_rmse, history=history, samples=len(train_idx)))

    net.load_state_dict(best_state)
    final = evaluate(val_idx)
    duration = time.time() - t_start
    summary = {
        "device": device_name,
        "torch": torch.__version__,
        "samplesRead": int(n_all),
        "samplesTrain": int(len(train_idx)),
        "samplesValidation": int(len(val_idx)),
        "games": int(len(games)),
        "gamesHeldOut": int(len(val_games)),
        "unfinishedShare": unfinished_share,
        "unfinishedExcluded": not args.include_unfinished,
        "epochs": args.epochs,
        "bestEpoch": best["epoch"],
        "durationSeconds": duration,
        "trainSeconds": time.time() - t_train,
        "validationVpRmse": final["rmse"],
        "validationVpMae": final["mae"],
        "baselineVpRmse": base_rmse,
        "baselineVpMean": base_mean,
        "beatsBaseline": final["rmse"] < base_rmse,
        "oustAccuracy": final["oust_acc"],
        "baselineOustAccuracy": base_acc,
        "oustLogloss": final["oust_logloss"],
        "history": history,
        "settings": {"embed": args.embed, "pool": args.pool, "hidden": args.hidden, "lr": args.lr, "batch": args.batch, "seed": args.seed},
        "data": [os.path.basename(d) for d in run_dirs],
        "dataFolders": run_dirs,
        "excludedGames": excluded_games,
        "excludedSamples": excluded_samples,
        "traits": traits_info,
        "lambda": args.lam,
        "tdSamples": td_samples,
        "table": ({"weight": args.table_weight, "targets": table_diag, "validationRmse": final.get("table_rmse")} if args.table else None),
        "policy": ({"weight": args.policy_weight, "tau": args.policy_tau, "target": args.policy_target, "plansTrain": int(len(p_train_idx)),
                    "plansValidation": int(len(p_val_idx)), **evaluate_policy()} if args.policy else None),
        "generators": [{"folder": os.path.basename(os.path.dirname(g["folder"])) or g["folder"], "generation": g["generation"], "sha1": g["sha1"]} for g in generators],
    }
    norm = {"feat": feat_scale.tolist(), "scalarMean": sc_mean.tolist(), "scalarStd": sc_std.tolist(), "poolDiv": POOL_DIV, "vpScale": VP_SCALE}
    model = export_model(net, vocab, norm, summary)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(model, f)
    os.replace(tmp, args.out)
    # The round trip of task 3.2: the file must load back into a network that answers the same.
    check = load_model(torch, nn, json.load(open(args.out, encoding="utf-8")))
    sample = [positions_from_cache(data, int(i)) for i in val_idx[:50]]
    a = predict_positions(torch, net, sample, "cpu")
    b = predict_positions(torch, check, sample, "cpu")
    drift = max(abs(x["vp"] - y["vp"]) for x, y in zip(a, b))
    summary["roundTripDrift"] = drift
    if drift > 1e-4:
        raise SystemExit(f"the exported model does not round-trip (drift {drift})")
    report_path = args.report or os.path.splitext(args.out)[0] + ".training.json"
    write_json_atomic(report_path, summary)
    write_json_atomic(args.status, dict(status, phase="done", epoch=args.epochs, epochs=args.epochs, valRmse=final["rmse"], baselineRmse=base_rmse, history=history, summary={k: v for k, v in summary.items() if k != "history"}))
    log(f"device {device_name}; {len(train_idx)} samples; {duration:.0f} s; validation VP error {final['rmse']:.3f} vs {base_rmse:.3f} for always predicting the mean; "
        f"oust accuracy {final['oust_acc']:.3f} vs {base_acc:.3f}")
    log("the model beats the mean predictor" if summary["beatsBaseline"] else "WARNING: the model does NOT beat the mean predictor")
    log(f"model written to {args.out}")
    if args.drop_cache:
        shutil.rmtree(args.cache, ignore_errors=True)
        log(f"training cache removed ({args.cache})")


def positions_from_cache(data, i):
    """Sample `i` of a loaded cache as the encoded position the model file's predict() takes."""
    g0, g1 = data["g_off"][i], data["g_off"][i + 1]
    m0, m1 = data["m_off"][i], data["m_off"][i + 1]
    rows = []
    for j in range(g0, g1):
        rows.append([int(data["g_group"][j]), int(data["g_card"][j])] + [0] * ATT + data["g_feat"][j].astype(int).tolist())
    for j in range(m0, m1):
        rows.append([int(data["m_group"][j]), int(data["m_card"][j])] + data["m_att"][j].astype(int).tolist() + data["m_feat"][j].astype(int).tolist())
    return {"scalars": data["scalars"][i].astype(float).tolist(), "entities": [x for r in rows for x in r]}


# ---------------------------------------------------------------------------
# predict and make-fixture
# ---------------------------------------------------------------------------

def cmd_predict(args):
    import torch
    from torch import nn
    model = json.load(open(args.model, encoding="utf-8"))
    net = load_model(torch, nn, model)
    positions = json.load(open(args.positions, encoding="utf-8"))
    out = predict_positions(torch, net, positions, "cpu")
    write_json_atomic(args.out, out)
    log(f"{len(out)} positions evaluated")


def cmd_fixture(args):
    """A small random model (not trained) over a given vocabulary, and Python's answers on given positions."""
    import torch
    from torch import nn
    torch.manual_seed(args.seed)
    spec = json.load(open(args.positions, encoding="utf-8"))
    vocab = spec["vocabulary"]
    net = make_net(torch, nn, SPECIALS + len(vocab), args.embed, args.pool, args.hidden, heads=args.heads, residual=args.residual,
                   policy=POLICY_CLASSES if args.policy else 0)
    with torch.no_grad():
        for p in net.parameters():
            p.mul_(2.0)
        net.feat_scale.copy_(torch.tensor(np.random.default_rng(args.seed).uniform(2, 20, (ZONES, FEATS)), dtype=torch.float32))
        net.sc_mean.copy_(torch.tensor(np.random.default_rng(args.seed + 1).uniform(0, 5, SCALARS), dtype=torch.float32))
        net.sc_std.copy_(torch.tensor(np.random.default_rng(args.seed + 2).uniform(1, 10, SCALARS), dtype=torch.float32))
    norm = {"feat": net.feat_scale.tolist(), "scalarMean": net.sc_mean.tolist(), "scalarStd": net.sc_std.tolist(), "poolDiv": POOL_DIV, "vpScale": VP_SCALE}
    model = export_model(net, vocab, norm, {"fixture": True, "note": "random weights, for the parity test only"})
    model["createdAt"] = "2026-12-20T00:00:00+00:00"
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(model, f)
    check = load_model(torch, nn, model)
    outs = predict_positions(torch, check, spec["positions"], "cpu")
    write_json_atomic(args.expected, outs)
    log(f"fixture model {args.out}: {len(vocab)} cards, {len(outs)} positions")


def cmd_selftest_traits(args):
    """The card-traits check (openspec siec-wartosci-v2, V4): a tiny network is trained a few steps on real
    encoded positions; a card those positions never show must then be represented by its traits alone, the
    export folds that into the embedding, and the file must answer like the network it came from."""
    import torch
    from torch import nn
    torch.manual_seed(args.seed)
    spec = json.load(open(args.positions, encoding="utf-8"))
    vocab, positions = spec["vocabulary"], spec["positions"]
    traits = None if args.no_traits else np.asarray(json.load(open(args.traits, encoding="utf-8"))["rows"], dtype=np.float32)
    net = make_net(torch, nn, SPECIALS + len(vocab), 8, 8, [16, 8], traits)
    sc, gen, mi = positions_to_batch(torch, positions, "cpu")
    rng = np.random.default_rng(args.seed)
    target = torch.tensor(rng.uniform(0, 1, (len(positions), 2)), dtype=torch.float32)
    opt = torch.optim.Adam(net.parameters(), lr=1e-2)
    for _ in range(args.steps):
        loss = nn.functional.mse_loss(net(sc, gen, mi), target)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
    seen = set(int(c) for c in gen[2].tolist()) | set(int(c) for c in mi[2].tolist()) | set(int(c) for c in mi[4].flatten().tolist())
    unseen = [i for i in range(SPECIALS, SPECIALS + len(vocab)) if i not in seen]
    with torch.no_grad():
        folded = net.folded_embedding().detach().numpy()
        own = net.emb.weight.detach().numpy()
    ref = traits if traits is not None else np.zeros((SPECIALS + len(vocab), 1), dtype=np.float32)
    groups = {}
    for i in unseen:
        if ref[i].any():
            groups.setdefault(ref[i].tobytes(), []).append(i)
    pair_same = next((g[:2] for g in groups.values() if len(g) >= 2), None)
    keys = [g[0] for g in groups.values()]
    pair_diff = keys[:2] if len(keys) >= 2 else None
    norm = {"feat": net.feat_scale.tolist(), "scalarMean": net.sc_mean.tolist(), "scalarStd": net.sc_std.tolist(), "poolDiv": POOL_DIV, "vpScale": VP_SCALE}
    model = export_model(net, vocab, norm, {"fixture": True, "note": "card-traits self-test"})
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(model, f)
    check = load_model(torch, nn, model)
    a = predict_positions(torch, net, positions, "cpu")
    b = predict_positions(torch, check, positions, "cpu")
    write_json_atomic(args.expected, b)
    result = {
        "traits": traits is not None,
        "unseen": len(unseen),
        "unseenOwnRowsZero": bool(all(not own[i].any() for i in unseen)),
        "unseenFoldedNonZero": bool(all(np.abs(folded[i]).sum() > 1e-6 for g in groups.values() for i in g)),
        "sameTraitsSameRow": bool(pair_same is not None and np.allclose(folded[pair_same[0]], folded[pair_same[1]], atol=1e-7)),
        "differentTraitsDifferentRow": bool(pair_diff is not None and not np.allclose(folded[pair_diff[0]], folded[pair_diff[1]], atol=1e-6)),
        "padRowZero": bool(not folded[0].any()),
        "roundTripDrift": max(max(abs(x["vp"] - y["vp"]), abs(x["oust"] - y["oust"])) for x, y in zip(a, b)),
    }
    print(json.dumps(result), flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd")

    t = sub.add_parser("train")
    t.add_argument("--data", nargs="+", required=True, help="self-play run folders (data/value/<run>)")
    t.add_argument("--out", required=True)
    t.add_argument("--cache", default=None, help="folder for the packed arrays (default: <first run>/../cache-<name>)")
    t.add_argument("--checkpoint", default=None, help="folder for the per-epoch checkpoint (enables resuming)")
    t.add_argument("--fresh", action="store_true", help="ignore a checkpoint")
    t.add_argument("--report", default=None)
    t.add_argument("--status", default=None, help="a JSON file updated while training (the live page reads it)")
    t.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"])
    t.add_argument("--epochs", type=int, default=8)
    t.add_argument("--batch", type=int, default=2048)
    t.add_argument("--lr", type=float, default=2e-3)
    t.add_argument("--wd", type=float, default=1e-6)
    t.add_argument("--embed", type=int, default=24)
    t.add_argument("--pool", type=int, default=24)
    t.add_argument("--hidden", type=int, nargs="+", default=[256, 128])
    t.add_argument("--val-frac", type=float, default=0.1)
    t.add_argument("--seed", type=int, default=1)
    t.add_argument("--include-unfinished", action="store_true")
    t.add_argument("--floor-gb", type=float, default=3.0)
    t.add_argument("--drop-cache", action="store_true", help="remove the packed arrays after the model is exported")
    t.add_argument("--traits", default=None, help="card traits file for the data's vocabulary (scripts/value/card-traits.mts)")
    t.add_argument("--emb-wd", type=float, default=1e-4, help="L2 penalty on the per-card embedding when --traits is given")
    t.add_argument("--lambda", dest="lam", type=float, default=1.0, help="TD(λ) targets, 0..1 (default 1: the final result; openspec siec-wartosci-v3)")
    t.add_argument("--table", action="store_true", help="also learn the final VP of every other seat (docs/deep-search-design.md, stage C)")
    t.add_argument("--table-weight", type=float, default=0.5, help="weight of the other seats' VP error in the loss (with --table)")
    t.add_argument("--residual", action="store_true", help="heads give the VP still to come (softplus) on top of each slot's banked VP")
    t.add_argument("--encoding", type=int, default=1, choices=[1, 2], help="the encoding to train (2 needs runs that recorded it)")
    t.add_argument("--policy", action="store_true", help="also train the policy head on the runs' plan files (docs/policy-head-design.md)")
    t.add_argument("--policy-weight", type=float, default=0.5, help="weight of the policy loss beside the value loss")
    t.add_argument("--policy-tau", type=float, default=0.25, help="temperature (VP) of the soft policy target")
    t.add_argument("--policy-target", default="soft", choices=["soft", "chosen"], help="soft: softmax of the rated values; chosen: the adopted class")
    t.add_argument("--exclude", default=None, help="JSON of games to leave out: {\"<run folder suffix>\": {\"games\": [...]}}")

    pr = sub.add_parser("predict")
    pr.add_argument("--model", required=True)
    pr.add_argument("--positions", required=True)
    pr.add_argument("--out", required=True)

    f = sub.add_parser("make-fixture")
    f.add_argument("--positions", required=True, help="JSON: {vocabulary: [ids], positions: [{scalars, entities}]}")
    f.add_argument("--out", required=True)
    f.add_argument("--expected", required=True)
    f.add_argument("--embed", type=int, default=8)
    f.add_argument("--pool", type=int, default=8)
    f.add_argument("--hidden", type=int, nargs="+", default=[16, 8])
    f.add_argument("--seed", type=int, default=7)
    f.add_argument("--heads", type=int, default=2, choices=[2, 6], help="6: a table model (stage C)")
    f.add_argument("--encoding", type=int, default=1, choices=[1, 2], help="the encoding of the positions file")
    f.add_argument("--policy", action="store_true", help="a model with the policy head (docs/policy-head-design.md)")
    f.add_argument("--residual", action="store_true", help="a residual model (VP still to come on top of banked VP)")

    sub.add_parser("selftest-table", help="check table_targets on a hand-built game (tests/ai/value/table-targets.test.ts)")
    sub.add_parser("selftest-td", help="check td_targets on hand-built chains (tests/ai/value/td-targets.test.ts)")
    st = sub.add_parser("selftest-traits")
    st.add_argument("--positions", required=True, help="JSON: {vocabulary: [ids], positions: [{scalars, entities}]}")
    st.add_argument("--traits", default=None, help="card traits file for that vocabulary")
    st.add_argument("--no-traits", action="store_true", help="the negative control: plain embeddings")
    st.add_argument("--out", required=True)
    st.add_argument("--expected", required=True)
    st.add_argument("--steps", type=int, default=30)
    st.add_argument("--seed", type=int, default=5)

    argv = sys.argv[1:]
    if not argv or argv[0] not in ("train", "predict", "make-fixture", "selftest-traits", "selftest-td", "selftest-table", "-h", "--help"):
        argv = ["train"] + argv
    args = p.parse_args(argv)
    if args.cmd == "train":
        set_encoding(args.encoding)
        if args.cache is None:
            first = os.path.abspath(args.data[0])
            args.cache = os.path.join(os.path.dirname(first), "cache-" + os.path.basename(first))
        train(args)
    elif args.cmd == "predict":
        cmd_predict(args)
    elif args.cmd == "make-fixture":
        set_encoding(args.encoding)
        cmd_fixture(args)
    elif args.cmd == "selftest-traits":
        cmd_selftest_traits(args)
    elif args.cmd == "selftest-td":
        cmd_selftest_td()
    elif args.cmd == "selftest-table":
        cmd_selftest_table()


if __name__ == "__main__":
    main()
    # Everything is written and logged by now. On Windows the CUDA runtime can crash while the interpreter
    # shuts down (exit code 0xC0000005) after a perfectly good run, which a caller would read as a failure.
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(0)
