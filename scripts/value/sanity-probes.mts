/**
 * COMMON-SENSE PROBES FOR THE VALUE NETWORK (docs/value-search-bot-design.md §13).
 *
 *   npx tsx scripts/value/sanity-probes.mts --model models/value/search.json --games 12
 *
 * The network learns only from bot-against-bot games, so where bots never go it
 * can answer anything (§12.1: an ousted seat at +0.44 VP). This plays seeded
 * heuristic games, snapshots positions in the early, middle and late game, and
 * for each one changes ONE thing whose direction is not in doubt — more pool,
 * a VP, a vampire removed, a rival's VP — then asks the model about the seat
 * before and after, each time through `redactFor` (the seat's own view).
 *
 * A violation is a change the model scores the wrong way round by more than
 * `--margin` VP (default 0.02). The rates say where the network's sense of the
 * game is unreliable; each probe with a high rate is a candidate for a playing
 * fault the way the ousted seat was.
 */

import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import { redactFor } from "../../src/engine/index.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { predatorOf, preyOf } from "../../src/engine/derived.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { benchSettings, matchOptions, promotionSet } from "./bench-run.ts";
import { modelOf } from "./policies.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const modelFile = arg("model", "models/value/search.json");
const games = Number(arg("games", "12"));
const margin = Number(arg("margin", "0.02"));
const seed = Number(arg("seed", "4242"));
const model = modelOf(modelFile);
const policy = `value-search:${modelFile},replies=model`;
const opts = matchOptions(benchSettings({ precons: promotionSet().precons, challenger: policy, baseline: policy, deals: games, seed }));

/** Snapshots at these decision counts (early, middle, late). */
const AT = [250, 700, 1300, 2000];
const positions: GameState[] = [];
for (let g = 0; g < games; g++) {
  const engine = new VtesEngine(opts.buildState(seed + g), opts.registry);
  const agents: Record<SeatId, HeuristicAgent> = {};
  for (const s of engine.state.seats) agents[s.id] = new HeuristicAgent({ seed: seed * 10 + g });
  for (let i = 0; i <= AT.at(-1)!; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (AT.includes(i)) positions.push(structuredClone(engine.state));
    engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
}

const v = (s: GameState, seat: SeatId): number => model.evaluate(redactFor(s, seat), seat).vp;
const seatOf = (s: GameState, id: SeatId) => s.seats.find((x) => x.id === id)!;

interface Probe {
  name: string;
  /** "up": the change must raise the seat's value; "down": lower it; "flat": leave
   *  it within 0.1 VP (the training target is the seat's OWN final VP). */
  want: "up" | "down" | "flat";
  /** Change the copy; return false when the probe does not apply here. */
  apply: (s: GameState, me: SeatId) => boolean;
}

const PROBES: Probe[] = [
  { name: "own pool +4", want: "up", apply: (s, me) => ((seatOf(s, me).pool += 4), true) },
  { name: "own pool -3 (stays above 0)", want: "down", apply: (s, me) => seatOf(s, me).pool > 3 && ((seatOf(s, me).pool -= 3), true) },
  { name: "own pool at 1 instead of 6+", want: "down", apply: (s, me) => seatOf(s, me).pool >= 6 && ((seatOf(s, me).pool = 1), true) },
  { name: "own VP +1", want: "up", apply: (s, me) => ((seatOf(s, me).victoryPoints += 1), true) },
  {
    name: "own biggest vampire removed",
    want: "down",
    apply: (s, me) => {
      const ms = seatOf(s, me).minions.filter((m) => m.kind === "vampire" && !m.inTorpor);
      if (ms.length === 0) return false;
      const big = ms.reduce((a, b) => (b.capacity > a.capacity ? b : a));
      seatOf(s, me).minions = seatOf(s, me).minions.filter((m) => m !== big);
      return true;
    },
  },
  {
    name: "own vampire +2 blood (within capacity)",
    want: "up",
    apply: (s, me) => {
      const m = seatOf(s, me).minions.find((x) => x.kind === "vampire" && !x.inTorpor && x.blood + 2 <= x.capacity);
      if (!m) return false;
      m.blood += 2;
      return true;
    },
  },
  {
    name: "own vampire sent to torpor",
    want: "down",
    apply: (s, me) => {
      const m = seatOf(s, me).minions.find((x) => x.kind === "vampire" && !x.inTorpor);
      if (!m) return false;
      m.inTorpor = true;
      return true;
    },
  },
  {
    name: "own hand: one card fewer",
    want: "down",
    apply: (s, me) => seatOf(s, me).hand.length > 0 && (seatOf(s, me).hand.pop(), true),
  },
  {
    name: "prey at 1 pool instead of 6+",
    want: "up",
    apply: (s, me) => {
      const p = seatOf(s, preyOf(s, me));
      if (p.id === me || p.pool < 6) return false;
      p.pool = 1;
      return true;
    },
  },
  {
    name: "predator pool +6",
    want: "down",
    apply: (s, me) => {
      const p = seatOf(s, predatorOf(s, me));
      if (p.id === me) return false;
      p.pool += 6;
      return true;
    },
  },
  {
    name: "a rival +1 VP (own final VP unaffected)",
    want: "flat",
    apply: (s, me) => {
      const r = s.seats.find((x) => x.id !== me && !x.ousted);
      if (!r) return false;
      r.victoryPoints += 1;
      return true;
    },
  },
  {
    name: "predator's biggest vampire removed",
    want: "up",
    apply: (s, me) => {
      const p = seatOf(s, predatorOf(s, me));
      const ms = p.minions.filter((m) => m.kind === "vampire" && !m.inTorpor);
      if (p.id === me || ms.length === 0) return false;
      const big = ms.reduce((a, b) => (b.capacity > a.capacity ? b : a));
      p.minions = p.minions.filter((m) => m !== big);
      return true;
    },
  },
];

console.log(`# Value-network common-sense probes — ${modelFile}\n`);
console.log(`${positions.length} positions from ${games} heuristic games (decisions ${AT.join(", ")}); each probe asked of every standing seat. A violation: the model moves the wrong way by more than ${margin} VP.\n`);
console.log(`| probe | expected | cases | wrong way | mean change | worst wrong change |`);
console.log(`|---|---|---|---|---|---|`);
for (const p of PROBES) {
  let n = 0, wrong = 0, sum = 0, worst = 0;
  for (const s0 of positions) {
    for (const seat of s0.seats.filter((x) => !x.ousted)) {
      const s = structuredClone(s0);
      if (!p.apply(s, seat.id)) continue;
      const d = v(s, seat.id) - v(s0, seat.id);
      n++;
      sum += d;
      const bad = p.want === "up" ? -d : p.want === "down" ? d : Math.abs(d) - 0.1;
      if (bad > margin) {
        wrong++;
        worst = Math.max(worst, bad);
      }
    }
  }
  console.log(`| ${p.name} | ${p.want} | ${n} | ${n ? Math.round((100 * wrong) / n) : 0}% | ${n ? (sum / n).toFixed(3) : "-"} | ${worst ? (p.want === "up" ? -worst : p.want === "flat" ? `±${(worst + 0.1).toFixed(3)}` : worst).toString().slice(0, 7) : "-"} |`);
}
