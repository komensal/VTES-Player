/**
 * WHAT ONE SIMULATED MOVE COSTS (docs/deep-search-design.md §3, stage A).
 *
 *   npx tsx scripts/value/sim-cost.mts --games 6
 *
 * Snapshots positions from seeded heuristic games, then times, single thread:
 * a full state copy (structuredClone), the masked copy (redactFor), one network
 * evaluation (encode + forward), and one value-search decision end to end.
 */
import { performance } from "node:perf_hooks";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import { redactFor } from "../../src/engine/index.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import type { DecisionPoint } from "../../src/engine/options.ts";
import { encodePosition } from "../../src/ai/value/encode.ts";
import { benchSettings, matchOptions, promotionSet } from "./bench-run.ts";
import { modelOf } from "./policies.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const games = Number(arg("games", "6"));
const modelFile = arg("model", "models/value/search.json");
const model = modelOf(modelFile);
const policy = `value-search:${modelFile},replies=model`;
const opts = matchOptions(benchSettings({ precons: promotionSet().precons, challenger: policy, baseline: policy, deals: games, seed: 77 }));

const moments: Array<{ state: GameState; dp: DecisionPoint }> = [];
for (let g = 0; g < games; g++) {
  const engine = new VtesEngine(opts.buildState(77 + g), opts.registry);
  const agents: Record<SeatId, HeuristicAgent> = {};
  for (const s of engine.state.seats) agents[s.id] = new HeuristicAgent({ seed: g + 1 });
  for (let i = 0; i < 2500; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (i > 200 && i % 97 === 0 && dp.options.length > 2) moments.push({ state: structuredClone(engine.state), dp: structuredClone(dp) });
    engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
}
const time = (label: string, reps: number, f: (i: number) => void): number => {
  for (let i = 0; i < Math.min(5, reps); i++) f(i);
  const t = performance.now();
  for (let i = 0; i < reps; i++) f(i);
  const ms = (performance.now() - t) / reps;
  console.log(`| ${label} | ${ms.toFixed(3)} ms |`);
  return ms;
};
console.log(`${moments.length} positions, state JSON ~${Math.round(JSON.stringify(moments[0]!.state).length / 1024)} KB\n`);
console.log(`| step | per call |`);
console.log(`|---|---|`);
const m = (i: number) => moments[i % moments.length]!;
time("structuredClone(state)", 400, (i) => void structuredClone(m(i).state));
time("clone without logs + shallow log copies", 400, (i) => {
  const { eventLog, commandLog, ...rest } = m(i).state;
  const c = structuredClone(rest) as GameState;
  c.eventLog = eventLog.slice();
  c.commandLog = commandLog.slice();
});
time("JSON clone without logs + shallow log copies", 400, (i) => {
  const { eventLog, commandLog, ...rest } = m(i).state;
  const c = JSON.parse(JSON.stringify(rest)) as GameState;
  c.eventLog = eventLog.slice();
  c.commandLog = commandLog.slice();
});
console.log(`| (logs: ${m(0).state.eventLog.length} events, ${m(0).state.commandLog.length} commands; state without logs ~${Math.round(JSON.stringify({ ...m(0).state, eventLog: [], commandLog: [] }).length / 1024)} KB) | |`);
time("JSON round trip(state)", 400, (i) => void JSON.parse(JSON.stringify(m(i).state)));
time("redactFor(state, seat)", 400, (i) => void redactFor(m(i).state, m(i).dp.seat));
time("encodePosition", 400, (i) => void encodePosition(redactFor(m(i).state, m(i).dp.seat), m(i).dp.seat, model.vocab));
time("model.evaluate (redact+encode+forward)", 400, (i) => void model.evaluate(redactFor(m(i).state, m(i).dp.seat), m(i).dp.seat));
time("new VtesEngine + decision()", 200, (i) => void new VtesEngine(structuredClone(m(i).state), opts.registry).decision());
let opts2 = 0;
const dec = time("value search: one decision", Math.min(60, moments.length * 2), (i) => {
  const x = m(i);
  opts2 += x.dp.options.length;
  const agent = new SearchAgent({ registry: opts.registry, seed: 1, valueModel: model });
  agent.decide(x.dp, x.dp.options, viewFor(x.state, x.dp.seat), redactFor(x.state, x.dp.seat));
});
console.log(`\nmean options per timed decision: ${(opts2 / (Math.min(60, moments.length * 2) + Math.min(5, 60))).toFixed(1)}; evaluations per decision ≈ ${(model.evaluations / 1).toFixed(0)} total so far`);
void dec;
