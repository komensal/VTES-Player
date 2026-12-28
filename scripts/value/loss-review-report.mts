/**
 * Reads the games written by scripts/value/loss-review.mts and says where the
 * seats lose (docs/value-search-bot-design.md §12).
 *
 *   npx tsx scripts/value/loss-review-report.mts reports/value/loss-review/part-*.jsonl
 *
 * The unit is a SEGMENT: one seat's estimated final VP from the start of one
 * turn to the start of the next (the end of the game closes the last one with
 * the real VP; an ousted seat's value is its final VP). Each segment is
 * labelled by whose turn it was, seen from the seat: its own, its predator's,
 * its prey's, or another's.
 */

import { readFileSync } from "node:fs";

type SeatId = string;
interface Estimate { turn: number; seat: SeatId; est: Record<SeatId, number>; prey: Record<SeatId, SeatId>; predator: Record<SeatId, SeatId>; pool: Record<SeatId, number> }
interface Decision { q: number; e: number; s: SeatId; t: number; w: string; c: string; k: string; n?: string; l?: string; o: number; b?: number }
interface Ev { type: string; [k: string]: unknown }
interface Game { deal: number; precon: string; seats: SeatId[]; vp: Record<SeatId, number>; pool: Record<SeatId, number>; winner: SeatId | null; ousted: SeatId[]; error: string | null; estimates: Estimate[]; decisions: Decision[]; events: Ev[]; blunders: Array<{ kind: string; seat: SeatId }> }

const games: Game[] = [];
for (const f of process.argv.slice(2)) for (const line of readFileSync(f, "utf-8").split("\n")) if (line.trim()) games.push(JSON.parse(line) as Game);
const ok = games.filter((g) => !g.error);

const r2 = (x: number): string => (Math.round(x * 100) / 100).toFixed(2);
const pct = (a: number, b: number): string => (b ? `${Math.round((100 * a) / b)}%` : "-");
const add = (m: Record<string, number>, k: string, v = 1): void => {
  m[k] = (m[k] ?? 0) + v;
};
const owner = (minion: unknown): SeatId => String(minion).replace(/-.*$/, "");

console.log(`# Where the bot loses — ${ok.length} games (${games.length - ok.length} with an error)\n`);
const wins: Record<string, number> = {};
for (const g of ok) add(wins, g.winner ? "a winner" : "no winner (time-out or split)");
console.log(`Endings: ${Object.entries(wins).map(([k, v]) => `${k} ${v}`).join(", ")}. Turns per game: ${r2(ok.reduce((a, g) => a + g.estimates.length, 0) / ok.length)}.\n`);

// ---- 1. Segments: where the estimate moves, by whose turn it is ----------
type Rel = "own" | "predator" | "prey" | "other";
const byRel = { all: {} as Record<string, number>, losers: {} as Record<string, number>, winners: {} as Record<string, number> };
const countRel: Record<string, number> = {};
interface Seg { g: Game; seat: SeatId; rel: Rel; owner: SeatId; turn: number; from: number; to: number; events: Ev[] }
const segs: Seg[] = [];
for (const g of ok) {
  // Events of each turn, by turn number (TurnBegan carries it).
  const evByTurn = new Map<number, Ev[]>();
  let cur = 0;
  for (const e of g.events) {
    if (e.type === "TurnBegan") cur = Number(e.turnNumber ?? cur + 1);
    const l = evByTurn.get(cur) ?? [];
    l.push(e);
    evByTurn.set(cur, l);
  }
  const pts = g.estimates;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1];
    for (const seat of Object.keys(a.est)) {
      const from = a.est[seat]!;
      const to = b ? (b.est[seat] ?? g.vp[seat] ?? 0) : (g.vp[seat] ?? 0);
      const rel: Rel = a.seat === seat ? "own" : a.predator[seat] === a.seat ? "predator" : a.prey[seat] === a.seat ? "prey" : "other";
      const d = to - from;
      add(byRel.all, rel, d);
      add(countRel, rel);
      const won = g.winner === seat;
      const lost = (g.vp[seat] ?? 0) === 0;
      if (lost) add(byRel.losers, rel, d);
      if (won) add(byRel.winners, rel, d);
      segs.push({ g, seat, rel, owner: a.seat, turn: a.turn, from, to, events: evByTurn.get(a.turn) ?? [] });
    }
  }
}
const seatsN = ok.reduce((a, g) => a + g.seats.length, 0);
const losersN = ok.reduce((a, g) => a + g.seats.filter((s) => (g.vp[s] ?? 0) === 0).length, 0);
const winnersN = ok.filter((g) => g.winner).length;
console.log(`## 1. Whose turn moves a seat's estimated VP\n`);
console.log(`Sum of the change in the network's estimate of a seat's final VP, per seat, by whose turn it was. Losers: the ${losersN} seats that finished on 0 VP; winners: the ${winnersN} game winners.\n`);
console.log(`| turn of | all seats (per seat) | losers (per seat) | winners (per seat) | segments |`);
console.log(`|---|---|---|---|---|`);
for (const rel of ["own", "predator", "prey", "other"]) {
  console.log(`| ${rel} | ${r2((byRel.all[rel] ?? 0) / seatsN)} | ${r2((byRel.losers[rel] ?? 0) / Math.max(1, losersN))} | ${r2((byRel.winners[rel] ?? 0) / Math.max(1, winnersN))} | ${countRel[rel] ?? 0} |`);
}

// ---- 2. Being bled: the predator's turn ------------------------------------
console.log(`\n## 2. Bleeds and blocks\n`);
let bleedsAt = 0, bleedsLanded = 0, poolLostToBleed = 0, blockOffered = 0, blocked = 0, blockSucceeded = 0, passedWithBlock = 0, passedLanded = 0;
let ownBleeds = 0, ownBleedsLanded = 0, ownBleedsBlocked = 0;
const sourceOfLoss: Record<string, number> = {};
for (const g of ok) {
  const ev = g.events;
  const announced = new Map<string, { i: number; seat: SeatId; target: SeatId | null; kind: string }>();
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]!;
    if (e.type === "ActionAnnounced") announced.set(String(e.actionId), { i, seat: String(e.seat), target: (e.target as string) ?? null, kind: String(e.actionKind) });
  }
  // Pool burned, attributed to the action it fell in (or "outside an action").
  let inAction: { seat: SeatId; kind: string } | null = null;
  for (const e of ev) {
    if (e.type === "ActionAnnounced") inAction = { seat: String(e.seat), kind: String(e.actionKind) };
    if (e.type === "ActionResolved") inAction = null;
    if (e.type === "TurnBegan") inAction = null;
    if (e.type === "PoolBurned") {
      const who = String(e.seat);
      const amt = Number(e.amount ?? 0);
      const k = !inAction ? "outside an action (costs, recruits, masters, votes…)" : inAction.seat === who ? `own action (${inAction.kind})` : `another's ${inAction.kind}`;
      add(sourceOfLoss, k, amt);
    }
  }
  for (const [id, a] of announced) {
    if (a.kind !== "bleed") continue;
    const endIdx = ev.findIndex((e, j) => j > a.i && e.type === "ActionResolved" && e.actionId === id);
    const slice = ev.slice(a.i, endIdx < 0 ? undefined : endIdx + 1);
    const landed = slice.some((e) => e.type === "ActionResolved" && e.success === true);
    const wasBlocked = slice.some((e) => e.type === "BlockSucceeded");
    ownBleeds++;
    if (landed) ownBleedsLanded++;
    if (wasBlocked) ownBleedsBlocked++;
    const target = slice.find((e) => e.type === "PoolBurned")?.seat as SeatId | undefined ?? a.target;
    if (!target) continue;
    bleedsAt++;
    if (landed) {
      bleedsLanded++;
      for (const e of slice) if (e.type === "PoolBurned" && e.seat === target) poolLostToBleed += Number(e.amount ?? 0);
    }
    // The target's own decisions inside this action where a block was offered.
    const hi = endIdx < 0 ? Infinity : endIdx;
    const mine = g.decisions.filter((d) => d.s === target && d.e >= a.i && d.e <= hi && d.b === 1);
    if (mine.length > 0) {
      blockOffered++;
      if (mine.some((d) => d.k === "declareBlock")) {
        blocked++;
        if (wasBlocked) blockSucceeded++;
      } else {
        passedWithBlock++;
        if (landed) passedLanded++;
      }
    }
  }
}
console.log(`- Bleeds announced: ${ownBleeds}; landed ${pct(ownBleedsLanded, ownBleeds)}, blocked ${pct(ownBleedsBlocked, ownBleeds)}.`);
console.log(`- Pool lost to landed bleeds: ${poolLostToBleed} (${r2(poolLostToBleed / Math.max(1, bleedsLanded))} per landed bleed).`);
console.log(`- The target had a block on offer in ${blockOffered} of ${bleedsAt} bleeds (${pct(blockOffered, bleedsAt)}). It tried to block in ${blocked} (${pct(blocked, blockOffered)}), and ${blockSucceeded} of those blocks held. It let ${passedWithBlock} through with a block available; ${passedLanded} of them landed.`);
console.log(`\nPool burned, by where it went:\n`);
console.log(`| where | pool |`);
console.log(`|---|---|`);
for (const [k, v] of Object.entries(sourceOfLoss).sort((a, b) => b[1] - a[1])) console.log(`| ${k} | ${v} |`);

// ---- 3. The seat's own turn: what it did when its estimate fell ------------
console.log(`\n## 3. Own turns that cost the most\n`);
const own = segs.filter((s) => s.rel === "own");
const tagStats: Record<string, { n: number; sum: number }> = {};
const tag = (k: string, d: number): void => {
  const t = (tagStats[k] ??= { n: 0, sum: 0 });
  t.n++;
  t.sum += d;
};
for (const s of own) {
  const d = s.to - s.from;
  const tags = new Set<string>();
  const decs = s.g.decisions.filter((x) => x.s === s.seat && x.t === s.turn);
  for (const x of decs) {
    if (x.k === "playCard" && x.n) tags.add(`played ${x.w.startsWith("turn.") ? "in " + x.w : "in an action/combat"}`);
    if (x.k === "bleed" || x.c.startsWith("bleed:")) tags.add("bleeds");
    if (x.c.startsWith("hunt:")) tags.add("hunts");
    if (x.k === "end" || x.c === "end") tags.add("(ends turn)");
  }
  const actions = s.events.filter((e) => e.type === "ActionAnnounced" && e.seat === s.seat);
  if (actions.length === 0) tags.add("no action taken");
  if (actions.some((e) => e.actionKind === "cardEffect")) tags.add("action card");
  if (s.events.some((e) => e.type === "ReferendumCalled" && e.seat === s.seat)) tags.add("calls a referendum");
  if (s.events.some((e) => e.type === "BlockSucceeded" && actions.some((a) => a.actionId === e.actionId))) tags.add("an own action was blocked");
  if (s.events.some((e) => e.type === "CombatBegan" && owner(e.acting) === s.seat)) tags.add("combat as the acting minion");
  if (s.events.some((e) => (e.type === "WentToTorpor" || e.type === "MinionBurned") && owner(e.minion) === s.seat)) tags.add("lost a minion to torpor/burn");
  if (s.events.some((e) => e.type === "VampireEnteredPlay" && e.seat === s.seat)) tags.add("influenced a vampire out");
  for (const t of tags) tag(t, d);
  tag("(every own turn)", d);
}
console.log(`Average change in the seat's own estimate over its own turn, by what the turn contained (a turn can carry several tags).\n`);
console.log(`| own turn contained | turns | mean change |`);
console.log(`|---|---|---|`);
for (const [k, v] of Object.entries(tagStats).sort((a, b) => a[1].sum / a[1].n - b[1].sum / b[1].n)) console.log(`| ${k} | ${v.n} | ${r2(v.sum / v.n)} |`);

// ---- 4. How seats are ousted ----------------------------------------------
console.log(`\n## 4. Ousted: who took the last pool\n`);
const ouster: Record<string, number> = {};
let oustedN = 0;
for (const g of ok) {
  for (const s of g.ousted) {
    oustedN++;
    const i = g.events.findIndex((e) => e.type === "Ousted" && e.seat === s);
    // The last two rounds before the oust.
    let begun = 0, j = i;
    while (j > 0 && begun < 2 * g.seats.length) {
      j--;
      if (g.events[j]!.type === "TurnBegan") begun++;
    }
    let inAction: { seat: SeatId; kind: string } | null = null;
    const bySrc: Record<string, number> = {};
    // Predator at the moment of the oust, from the estimate before it.
    const turnAt = g.estimates.filter((e) => e.est[s] !== undefined).at(-1);
    const pred = turnAt?.predator[s];
    for (let k = j; k <= i; k++) {
      const e = g.events[k]!;
      if (e.type === "ActionAnnounced") inAction = { seat: String(e.seat), kind: String(e.actionKind) };
      if (e.type === "ActionResolved" || e.type === "TurnBegan") inAction = null;
      if (e.type === "PoolBurned" && e.seat === s) {
        const src = !inAction ? "own costs / no action" : inAction.seat === s ? "own action" : inAction.seat === pred ? `predator's ${inAction.kind}` : `someone else's ${inAction.kind}`;
        add(bySrc, src, Number(e.amount ?? 0));
      }
    }
    for (const [k, v] of Object.entries(bySrc)) add(ouster, k, v);
  }
}
console.log(`Pool the ${oustedN} ousted seats lost in their last two rounds, by source:\n`);
console.log(`| source | pool |`);
console.log(`|---|---|`);
for (const [k, v] of Object.entries(ouster).sort((a, b) => b[1] - a[1])) console.log(`| ${k} | ${v} |`);

// ---- 5. The biggest single drops ------------------------------------------
console.log(`\n## 5. The 25 biggest one-turn drops\n`);
console.log(`| deal | precon | seat | turn of | turn | est. before → after | what happened (that turn) |`);
console.log(`|---|---|---|---|---|---|---|`);
for (const s of [...segs].sort((a, b) => a.to - a.from - (b.to - b.from)).slice(0, 25)) {
  const lost = s.events.filter((e) => e.type === "PoolBurned" && e.seat === s.seat).reduce((a, e) => a + Number(e.amount ?? 0), 0);
  const bits: string[] = [];
  if (lost) bits.push(`burned ${lost} pool`);
  const acts = s.events.filter((e) => e.type === "ActionAnnounced");
  const kinds: Record<string, number> = {};
  for (const a of acts) add(kinds, `${a.seat === s.seat ? "own" : String(a.seat)} ${a.actionKind}${a.cardName ? ` (${a.cardName})` : ""}${a.target ? ` → ${a.target}` : ""}`);
  bits.push(...Object.entries(kinds).map(([k, v]) => (v > 1 ? `${v}× ${k}` : k)));
  if (s.events.some((e) => e.type === "Ousted" && e.seat === s.seat)) bits.push("**ousted**");
  for (const e of s.events) if (e.type === "Ousted" && e.seat !== s.seat) bits.push(`${e.seat} ousted`);
  console.log(`| ${s.g.deal} | ${s.g.precon.split("|")[1] ?? s.g.precon} | ${s.seat} | ${s.rel} (${s.owner}) | ${s.turn} | ${r2(s.from)} → ${r2(s.to)} | ${bits.join("; ").slice(0, 300)} |`);
}

// ---- 6. Blunder detectors -------------------------------------------------
const bk: Record<string, number> = {};
for (const g of ok) for (const b of g.blunders) add(bk, b.kind);
console.log(`\n## 6. Blunder detectors\n`);
console.log(Object.keys(bk).length ? Object.entries(bk).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`).join("\n") : "No hits.");

// ---- 7. Decisions by window ------------------------------------------------
const win: Record<string, { n: number; pass: number }> = {};
for (const g of ok) for (const d of g.decisions) if (d.o > 1) {
  const w = (win[d.w] ??= { n: 0, pass: 0 });
  w.n++;
  if (d.k === "pass" || d.k === "end") w.pass++;
}
console.log(`\n## 7. Real choices (2+ options) by window\n`);
console.log(`| window | choices | pass/end chosen |`);
console.log(`|---|---|---|`);
for (const [k, v] of Object.entries(win).sort((a, b) => b[1].n - a[1].n)) console.log(`| ${k} | ${v.n} | ${pct(v.pass, v.n)} |`);
