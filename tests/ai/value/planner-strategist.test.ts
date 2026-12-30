/**
 * The planner as a strategist (openspec siec-wartosci, tasks 6.4 and 6.5).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { IntentTactician, turnOfState } from "../../../src/ai/intent-tactician.ts";
import { drainBotLog } from "../../../src/ai/bot-log.ts";
import { SafeAgent } from "../../../src/ai/safe-agent.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { makePlannerBot, SyncPlannerHost } from "../../../src/ai/value/planner-host.ts";
import { PlannerStrategist } from "../../../src/ai/value/planner-strategist.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { runGame } from "../../../src/ai/batch.ts";
import { benchSettings, runBench } from "../../../scripts/value/bench-run.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const FIXTURE = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(FIXTURE, "utf-8")), registryCardList());

/** A decision of `seat` at the first of its turn `n`-th or later, with the live engine and the masked state. */
function atTurnStart(seed: number, fromTurn: number) {
  const engine = new VtesEngine(table(seed, { maxTurns: 60 }), registry);
  const players = agentsFor(seed);
  let last = 0;
  for (let i = 0; i < 20000; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("no such turn");
    const t = turnOfState(engine.state);
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (t && t.turn > last && t.seat === dp.seat) {
      last = t.turn;
      if (t.turn >= fromTurn) return { engine, dp, view, masked, seat: dp.seat };
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  throw new Error("no such turn");
}

// A fixed clock: the planner's wall-clock cap must never decide a test (on a loaded machine it cut two
// identical plans at different points, 2026-12-30).
function strategist(host = new SyncPlannerHost({ registry, model: model(), now: () => 0 }), extra: Partial<ConstructorParameters<typeof PlannerStrategist>[0]> = {}) {
  const tactician = new IntentTactician({ seed: 1, registry, gate: false });
  return { s: new PlannerStrategist({ host, tactician, seed: 5, ...extra }), tactician, host };
}

describe("the planner strategist (task 6.4)", () => {
  it("plans at the first decision of its turn, logs every rated candidate and says what it chose", () => {
    const { dp, view, masked } = atTurnStart(5, 6);
    const { s } = strategist();
    s.decide(dp, dp.options, view, masked);
    expect(s.requests).toBe(1);
    expect(s.lastPlan?.result.ok).toBe(true);
    const log = s.drainBotLog();
    expect(log.map((e) => e.kind)).toEqual(["say", "comment"]);
    // The reacting planner (the default; openspec siec-wartosci-v2, V3): worlds, halving, opponent cards.
    expect(log[1]!.text).toMatch(/^planner [A-E] reactive K1=2 K2=6 M=3 worlds=\d+ rated \d+\/\d+( \(cut by \w+\))? work=\d+( failures=\d+)?( opponent-cards=\d+)? chose=\S+ :: empty=/);
    const plan = s.lastPlan!.result;
    if (plan.ok) for (const c of plan.candidates) expect(log[1]!.text).toContain(`${c.label}=`);
    // The line for the table names no card.
    const own = view.seats.find((x) => x.id === view.you)?.hand;
    const hand = Array.isArray(own) ? own.map((c) => c.name) : [];
    for (const name of hand) expect(log[0]!.text).not.toContain(name);
    // Asking again at the same turn plans nothing more.
    s.decide(dp, dp.options, view, masked);
    expect(s.requests).toBe(1);
  }, 60_000);

  it("re-plans after a trigger, at its next decision, and respects the cap per round", () => {
    const { dp, view, masked, seat } = atTurnStart(5, 6);
    const { s } = strategist(undefined, { maxPlansPerRound: 3 });
    s.decide(dp, dp.options, view, masked);
    expect(s.requests).toBe(1);
    // A vampire of this seat enters play, and then is burned, n times over: each burn is a trigger.
    const ev = (e: object): GameState["eventLog"][number] => e as GameState["eventLog"][number];
    const burned = (n: number): GameState => ({
      ...structuredClone(masked),
      eventLog: [...masked.eventLog, ev({ type: "VampireEnteredPlay", seat, minion: "test-vampire" }), ...Array.from({ length: n }, () => ev({ type: "MinionBurned", minion: "test-vampire" }))],
    });
    s.decide(dp, dp.options, view, burned(1));
    expect(s.requests).toBe(2);
    expect(s.drainBotLog().some((e) => e.kind === "comment" && e.text.includes("replan=minion-lost"))).toBe(true);
    // No new event: no new plan.
    s.decide(dp, dp.options, view, burned(1));
    expect(s.requests).toBe(2);
    s.decide(dp, dp.options, view, burned(2));
    expect(s.requests).toBe(3);
    // The fourth in one round is over the cap: nothing is planned, however the trigger fires.
    s.decide(dp, dp.options, view, burned(3));
    expect(s.requests).toBe(3);
    expect(s.drainBotLog().filter((e) => e.kind === "comment")).toHaveLength(1);
  }, 120_000);

  it("falls back to the tactician with a notice when every simulation fails", () => {
    const { dp, view, masked } = atTurnStart(5, 6);
    const broken = model();
    (broken as unknown as { evaluate: () => never }).evaluate = () => {
      throw new Error("engine error");
    };
    const { s } = strategist(new SyncPlannerHost({ registry, model: broken }));
    const id = s.decide(dp, dp.options, view, masked);
    expect(dp.options.some((o) => o.id === id)).toBe(true);
    expect(s.fallbacks).toBe(1);
    expect(s.intent).toBeNull();
    expect(s.simulationFailures).toBeGreaterThan(0);
    const log = s.drainBotLog();
    expect(log).toHaveLength(1);
    expect(log[0]!.kind).toBe("notice");
    expect(log[0]!.text).toMatch(/could not make a plan.*every simulation.*tactician plays without a plan/);
  }, 60_000);

  it("adopts the same intent when what the seat cannot see is changed (boundary)", () => {
    const { dp, view, masked } = atTurnStart(5, 7);
    const perturbed = structuredClone(masked);
    for (const x of perturbed.seats) {
      if (x.id === view.you) continue;
      x.deckList = { library: ["Bogus Card"], crypt: ["Nobody"] } as NonNullable<typeof x.deckList>;
      x.library = x.library.map((c) => ({ ...c, name: "Bogus Card" }));
    }
    const a = strategist().s;
    const b = strategist().s;
    a.decide(dp, dp.options, view, masked);
    b.decide(dp, dp.options, view, perturbed);
    expect(b.intent).toEqual(a.intent);
    expect(drainBotLog(b)[1]?.text).toBe(drainBotLog(a)[1]?.text);
  }, 60_000);

  it("is unadoptable after a cancel: a late answer from a rewound game changes nothing", async () => {
    const { dp, view, masked } = atTurnStart(5, 6);
    let release: () => void = () => undefined;
    const slow = new SyncPlannerHost({ registry, model: model() });
    const host = {
      plan: (req: Parameters<SyncPlannerHost["plan"]>[0]) => new Promise<ReturnType<SyncPlannerHost["planSync"]>>((resolve) => { release = () => resolve(slow.planSync(req)); }),
    };
    const { s } = strategist(host as unknown as SyncPlannerHost);
    const pending = s.decideAsync(dp, dp.options, view, new AbortController().signal, masked);
    s.reset();
    release();
    await expect(pending).rejects.toThrow();
    expect(s.intent).toBeNull();
    expect(s.drainBotLog()).toEqual([]);
  }, 60_000);
});

describe("the Node host and the bench policy (task 6.5)", () => {
  it("plays whole games as a safe seat among heuristic seats, with no engine error", () => {
    const m = model();
    const agents = agentsFor(11);
    const bot = makePlannerBot({ registry, model: m, seed: 3 });
    agents["A"] = bot;
    const result = runGame(11, table(11, { maxTurns: 30 }), agents, registry);
    expect(result.error).toBeUndefined();
    expect(bot.inner.requests).toBeGreaterThanOrEqual(2);
    expect(bot.inner.fallbacks).toBe(0);
    expect(bot).toBeInstanceOf(SafeAgent);
  }, 120_000);

  it("is a bench policy: planner:<model> plays a short bench and is labelled", async () => {
    const s = benchSettings({ precons: ["Fifth Edition|Malkavian"], deals: 1, shardDeals: 1, challenger: `planner:${FIXTURE}`, baseline: "balanced", maxTurns: 20, seats: 5 });
    const r = await runBench(s, { workers: 0 });
    expect(r.overall.errors).toBe(0);
    expect(r.names).toEqual(["planner", "Balanced"]);
    expect(r.records).toHaveLength(5);
  }, 280_000);
});
