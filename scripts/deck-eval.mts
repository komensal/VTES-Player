/**
 * PAIRED DECK / POLICY EVALUATION (docs/ai-rush-design.md §6; first written as scratch for
 * docs/house-decks.md).
 *
 * The same deal — seed, four opponent decks drawn from the promotion set, seating — is played once per
 * CANDIDATE in the seat under test. A candidate is a deck and the policy that plays it, so this answers both
 * "is deck X better than deck Y in this seat" and "does policy A play deck X better than policy B". Every
 * other seat is played by `--others`, the same for every candidate, so only the candidate changes.
 *
 *   npx tsx scripts/deck-eval.mts --cand "🐺 House Decks|Wild Hunt — Gangrel torpor rush@balanced" \
 *     --cand "🐺 House Decks|Wild Hunt — Gangrel torpor rush@balanced:norush" --deals 120 --workers 4
 *
 * Also counts, for the seat under test, the enter-combat actions it was OFFERED at a rival's minion and the
 * ones it CHOSE, and what those fights did (the target sent to torpor or burned).
 *
 * Paired by deal: the margin is 1.96 × the standard error of the per-deal DIFFERENCE from the first
 * candidate, which is what makes 100 deals enough to see a difference the size of a deck change. Any other
 * pairing can be computed from `--out`, which keeps every deal's result per candidate.
 *
 * A policy is a name from scripts/value/policies.ts, or `balanced+<weight>=<value>+…` for calibration
 * (Balanced with those `Weights` overridden; an unknown weight name is an error).
 */

import { fork } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runGame } from "../src/ai/batch.ts";
import { buildHandlerRegistry } from "../src/cards/effects/cards.ts";
import { preconDeck } from "../src/ui/deckimport.ts";
import { buildGame, validateDecks } from "../src/ui/decks.ts";
import { Rng, hashSeed } from "../src/ai/value/rng.ts";
import type { LegalOption } from "../src/engine/options.ts";
import type { GameState } from "../src/engine/state.ts";
import { policyFromName as namedPolicy } from "./value/policies.ts";
import { promotionSet } from "./value/bench-run.ts";
import { DEFAULT_WEIGHTS, HeuristicAgent, type Weights } from "../src/ai/heuristic.ts";
import { PLAYSTYLES } from "../src/ai/playstyles.ts";
import { SafeAgent } from "../src/ai/safe-agent.ts";

/**
 * A policy name, plus one form of its own for calibration: `balanced+rushTorpor=8+rushLand=0.5` is Balanced
 * with those weights overridden (each name checked against the real table, so a typo is an error).
 */
function policyFromName(name: string): ReturnType<typeof namedPolicy> {
  if (!name.startsWith("balanced+")) return namedPolicy(name);
  const extra: Partial<Record<keyof Weights, number>> = {};
  for (const kv of name.slice("balanced+".length).split("+")) {
    const [k, v] = kv.split("=");
    if (!k || !(k in DEFAULT_WEIGHTS) || typeof DEFAULT_WEIGHTS[k as keyof Weights] !== "number" || !Number.isFinite(Number(v))) {
      throw new Error(`bad weight "${kv}" in "${name}"`);
    }
    extra[k as keyof Weights] = Number(v);
  }
  const weights = { ...PLAYSTYLES.balanced, ...extra } as Partial<Weights>;
  return { name, make: (s: number) => new SafeAgent(new HeuristicAgent({ seed: s, weights })) };
}

const argv = process.argv.slice(2);
const arg = (n: string, d: string): string => {
  const i = argv.indexOf(`--${n}`);
  return i < 0 ? d : argv[i + 1]!;
};
const all = (n: string): string[] => argv.flatMap((a, i) => (a === `--${n}` ? [argv[i + 1]!] : []));

const cands = all("cand").map((c) => {
  const at = c.lastIndexOf("@");
  return at < 0 ? { deck: c, policy: "balanced", key: `${c}@balanced` } : { deck: c.slice(0, at), policy: c.slice(at + 1), key: c };
});
if (cands.length === 0) {
  console.error('name at least one --cand "<set>|<deck>[@<policy>]"');
  process.exit(1);
}
const from = Number(arg("from", "0"));
const deals = Number(arg("deals", "20"));
const workers = Number(arg("workers", "1"));
const seed0 = Number(arg("seed", "2027"));
const out = arg("out", "");
const others = arg("others", "balanced");
const maxTurns = Number(arg("max-turns", "60"));

interface Result {
  vp: number;
  win: boolean;
  ousted: boolean;
  turns: number;
  error: string | null;
  rushOffered: number;
  rushChosen: number;
  rushTorpor: number;
  rushBurn: number;
  rushActorDown: number;
}
interface Row {
  deal: number;
  test: number;
  opponents: string[];
  results: Record<string, Result>;
}

/** An enter-combat action at a minion another seat controls. */
function rushAt(o: LegalOption, state: Readonly<GameState>, seat: string): string | null {
  if ((o.kind !== "playCard" && o.kind !== "useEntryAction") || o.entersCombat !== true) return null;
  const t = o.params["target"];
  if (t === undefined) return null;
  const owner = state.seats.find((s) => s.minions.some((m) => m.id === t));
  return owner && owner.id !== seat ? t : null;
}

function runDeals(first: number, count: number): Row[] {
  const registry = buildHandlerRegistry();
  const candDecks = new Set(cands.map((c) => c.deck));
  const opponents = promotionSet().precons.filter((k) => !candDecks.has(k));
  const seats = ["A", "B", "C", "D", "E"];
  const deckOf = (key: string, seat: string) => {
    const i = key.indexOf("|");
    const d = preconDeck(key.slice(0, i), key.slice(i + 1), seat);
    if (!d) throw new Error(`no deck "${key}"`);
    return d;
  };
  const otherPolicy = policyFromName(others);
  const rows: Row[] = [];
  for (let deal = first; deal < first + count; deal++) {
    const rng = new Rng(hashSeed(seed0, deal));
    const opp = [...opponents];
    for (let i = opp.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [opp[i], opp[j]] = [opp[j]!, opp[i]!];
    }
    const test = deal % seats.length;
    const id = seats[test]!;
    const seed = seed0 * 1000 + deal;
    const row: Row = { deal, test, opponents: opp.slice(0, 4), results: {} };
    for (const cand of cands) {
      let o = 0;
      const decks = seats.map((s, i) => deckOf(i === test ? cand.deck : opp[o++]!, s));
      const check = validateDecks(decks);
      if (!check.ok) throw new Error(check.illegalDecks.join("; "));
      const policy = policyFromName(cand.policy);
      const agents = Object.fromEntries(seats.map((s, i) => [s, (i === test ? policy : otherPolicy).make(seed * 1000 + i)]));
      const r0 = { rushOffered: 0, rushChosen: 0, rushTorpor: 0, rushBurn: 0, rushActorDown: 0 };
      // The fight a chosen rush started: its target and actor, until the combat ends.
      let open: { target: string; actor: string } | null = null;
      const observer = {
        decision(rec: { seat: string; options: LegalOption[]; chosen: string; masked: GameState }) {
          if (rec.seat !== id) return;
          const rushes = rec.options.filter((x) => rushAt(x, rec.masked, id) !== null);
          if (rushes.length === 0) return;
          r0.rushOffered++;
          const pick = rushes.find((x) => x.id === rec.chosen);
          if (pick && (pick.kind === "playCard" || pick.kind === "useEntryAction") && pick.minion) {
            r0.rushChosen++;
            open = { target: pick.params["target"]!, actor: pick.minion };
          }
        },
        outcome(out: { events: readonly { type: string; minion?: string }[] }) {
          if (!open) return;
          for (const e of out.events) {
            if (e.type === "WentToTorpor" && e.minion === open.target) r0.rushTorpor++;
            if (e.type === "MinionBurned" && e.minion === open.target) r0.rushBurn++;
            if ((e.type === "WentToTorpor" || e.type === "MinionBurned") && e.minion === open.actor) r0.rushActorDown++;
            if (e.type === "CombatEnded") open = null;
            if (!open) break;
          }
        },
      };
      const r = runGame(seed, buildGame({ decks, seed, maxTurns }), agents, registry, undefined, observer as never);
      row.results[cand.key] = {
        vp: r.victoryPoints[id] ?? 0,
        win: r.winner === id,
        ousted: r.ousted.includes(id),
        turns: r.turns,
        error: r.error ?? null,
        ...r0,
      };
    }
    rows.push(row);
    if (workers <= 1) process.stderr.write(`deal ${deal} done\n`);
  }
  return rows;
}

function summarise(rows: Row[]): string {
  const lines: string[] = [`${rows.length} deals, 5 seats, others: ${others}`];
  const base = cands[0]!.key;
  for (const c of cands) {
    const rs = rows.map((r) => r.results[c.key]!);
    const n = rs.length;
    const mean = (f: (x: Result) => number) => rs.reduce((s, x) => s + f(x), 0) / n;
    const vp = mean((x) => x.vp);
    const sd = Math.sqrt(rs.reduce((s, x) => s + (x.vp - vp) ** 2, 0) / Math.max(1, n - 1));
    const sum = (f: (x: Result) => number) => rs.reduce((s, x) => s + f(x), 0);
    lines.push(
      `${c.key}\n  VP ${vp.toFixed(3)} ±${((1.96 * sd) / Math.sqrt(n)).toFixed(3)}  wins ${(100 * mean((x) => +x.win)).toFixed(1)}%  ousted ${(100 * mean((x) => +x.ousted)).toFixed(1)}%  errors ${sum((x) => +(x.error !== null))}` +
        `\n  rush: offered at ${sum((x) => x.rushOffered)} decisions, chosen ${sum((x) => x.rushChosen)}; target to torpor ${sum((x) => x.rushTorpor)}, burned ${sum((x) => x.rushBurn)}; own actor down ${sum((x) => x.rushActorDown)}`,
    );
    if (c.key !== base) {
      const d = rows.map((r) => r.results[c.key]!.vp - r.results[base]!.vp);
      const m = d.reduce((s, x) => s + x, 0) / n;
      const sdd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, n - 1));
      lines.push(`  minus ${base}: ${m >= 0 ? "+" : ""}${m.toFixed(3)} ±${((1.96 * sdd) / Math.sqrt(n)).toFixed(3)} VP (paired by deal)`);
    }
  }
  return lines.join("\n");
}

const self = fileURLToPath(import.meta.url);
if (workers > 1 && process.env["DECK_EVAL_CHILD"] !== "1") {
  const per = Math.ceil(deals / workers);
  const parts: string[] = [];
  const jobs: Promise<void>[] = [];
  for (let k = 0; k < workers; k++) {
    const start = from + k * per;
    const count = Math.min(per, from + deals - start);
    if (count <= 0) break;
    const part = `${out || "deck-eval"}.part${k}.json`;
    parts.push(part);
    const args = [...argv.filter((_, i) => !["--from", "--deals", "--workers", "--out"].includes(argv[i]!) && !["--from", "--deals", "--workers", "--out"].includes(argv[i - 1]!)),
      "--from", String(start), "--deals", String(count), "--out", part];
    jobs.push(new Promise((resolve, reject) => {
      const c = fork(self, args, { execArgv: ["--import", "tsx"], env: { ...process.env, DECK_EVAL_CHILD: "1" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
      c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`worker ${k} exited ${code}`))));
    }));
  }
  await Promise.all(jobs);
  const rows = parts.flatMap((p) => JSON.parse(readFileSync(p, "utf-8")) as Row[]).sort((a, b) => a.deal - b.deal);
  for (const p of parts) rmSync(p, { force: true });
  if (out) writeFileSync(out, JSON.stringify(rows));
  console.log(summarise(rows));
} else {
  const t0 = Date.now();
  const rows = runDeals(from, deals);
  if (out) writeFileSync(out, JSON.stringify(rows));
  if (process.env["DECK_EVAL_CHILD"] === "1") console.error(`deals ${from}-${from + deals - 1} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  else console.log(summarise(rows));
}
