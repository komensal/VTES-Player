/**
 * The planner as an engine of the table (openspec siec-wartosci, tasks 6.6 and 6.7).
 *
 * The Web Worker is replaced by a stand-in that runs the same planning code in-process, so the
 * whole chain is real: seat bot, strategist, worker host, planner, model. Whether the page stays
 * responsive in a real browser is checked by hand and recorded in docs/value-network-design.md.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
// First: the engine package must be whole before the bots' modules (which read it) are entered.
import "../../src/engine/index.ts";
import { drainBotLog } from "../../src/ai/bot-log.ts";
import playtestDecks from "../../config/playtest-decks.json";
import type { SeatEngines } from "../../src/ai/seat-engines.ts";
import type { DeckDef, GameSetup } from "../../src/ui/decks.ts";
import { redactFor, viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { parseValueModel } from "../../src/ai/value/load.ts";
import { planTurn } from "../../src/ai/value/planner.ts";
import { WorkerPlannerHost, type WorkerLike } from "../../src/ai/value/planner-worker-host.ts";
import type { WorkerIn, WorkerOut } from "../../src/ai/value/planner-worker.ts";
import { botAgentFor, enginesOf, seatBotOf } from "../../src/ui/botagent.ts";
import { chooserViewOf } from "../../src/ui/engine-panel.ts";
import { chooserHtml } from "../../src/ui/engine-panel-view.ts";
import { engineDirectory, engineLabels, setEngineList } from "../../src/ui/engines.ts";
import { NO_MODEL_TEXT, PLANNER_ENGINE, PLANNER_LABEL, plannerHost, plannerState, plannerUnavailable, refreshPlanner, setPlannerState, setPlannerWorkerFactory } from "../../src/ui/planner-engine.ts";
import { LocalTransport } from "../../src/ui/transport.ts";
import { GameLog, MemorySink } from "../../src/ui/gamelog.ts";
import { agentsFor, table as fixtureTable } from "../ai/value/helpers.ts";
import { turnOfState } from "../../src/ai/intent-tactician.ts";

const modelJson = (): unknown => JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "value", "model.json"), "utf-8"));
const registry = buildHandlerRegistry();

/** A Worker stand-in: answers like planner-worker.ts, but in this process, and only when told to. */
class FakeWorker implements WorkerLike {
  readonly sent: WorkerIn[] = [];
  held: Array<() => void> = [];
  hold = false;
  private listeners: Array<(e: MessageEvent<WorkerOut>) => void> = [];
  private model: ReturnType<typeof parseValueModel> | null = null;
  postMessage(m: WorkerIn): void {
    this.sent.push(m);
    const answer = (): void => {
      if (m.type === "load") {
        this.model = parseValueModel(m.model);
        this.emit({ type: "loaded" });
      } else if (m.type === "plan") {
        this.emit({ type: "plan", id: m.id, result: planTurn(m.request.masked, m.request.seat, { registry, model: this.model!, seed: m.request.seed }) });
      }
    };
    if (m.type === "plan" && this.hold) this.held.push(answer);
    else queueMicrotask(answer);
  }
  addEventListener(type: string, listener: (e: never) => void): void {
    if (type === "message") this.listeners.push(listener as (e: MessageEvent<WorkerOut>) => void);
  }
  terminate(): void {}
  private emit(m: WorkerOut): void {
    for (const l of this.listeners) l({ data: m } as MessageEvent<WorkerOut>);
  }
}

let worker: FakeWorker;
beforeEach(() => {
  worker = new FakeWorker();
  setPlannerWorkerFactory(() => worker);
  setEngineList({ state: "none", why: "no provider" });
});

/** The first decision of a turn of seat A, from a seeded game, as the transport would offer it. */
function aTurnOfA() {
  const engine = new VtesEngine(fixtureTable(5, { maxTurns: 60 }), registry);
  const players = agentsFor(5);
  let last = 0;
  for (let i = 0; i < 20000; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("no turn");
    const t = turnOfState(engine.state);
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (t && t.turn > last && t.seat === dp.seat) {
      last = t.turn;
      if (t.turn >= 6) return { dp, view, masked };
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  throw new Error("no turn");
}

const plain = (text: string): string => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const config = playtestDecks as unknown as { seed: number; decks: DeckDef[] };

/** A real transport of bots with a planner at seat Bob, for the panel views. */
function tableWithPlanner(): LocalTransport {
  const setup: GameSetup = { decks: config.decks, seed: config.seed, maxTurns: 10 };
  const t = new LocalTransport({ setup, log: new GameLog(new MemorySink("g.log"), setup), deferLog: true });
  t.setEngineDirectory(engineDirectory());
  for (const d of config.decks) {
    const engines: SeatEngines = { strategist: d.seat === "Bob" ? PLANNER_ENGINE : "none", tactician: "heuristic" };
    t.setAgent(d.seat, botAgentFor(d.seat, { engines }));
  }
  return t;
}

describe("the planner is an engine of the strategist layer (6.7)", () => {
  it("is listed and chosen when a valid model is present, and plans through the worker", async () => {
    setPlannerState({ state: "ready", model: modelJson() });
    expect(plannerUnavailable()).toBeNull();
    expect(engineLabels()[PLANNER_ENGINE]).toBe(PLANNER_LABEL);
    expect(engineDirectory().available(PLANNER_ENGINE)).toBe(true);
    const t = tableWithPlanner();
    const row = chooserViewOf(t, "Bob", "strategist", (s) => s, null)!.rows.find((r) => r.name === PLANNER_ENGINE)!;
    expect(row).toMatchObject({ label: PLANNER_LABEL, current: true });
    expect(row.unavailable).toBeUndefined();
    const other = chooserViewOf(t, "Alice", "strategist", (s) => s, null)!.rows.find((r) => r.name === PLANNER_ENGINE)!;
    expect(other.current).toBe(false);
    expect(plain(chooserHtml(chooserViewOf(t, "Alice", "strategist", (s) => s, null)!))).toContain(PLANNER_LABEL);
    expect(chooserHtml(chooserViewOf(t, "Alice", "strategist", (s) => s, null)!)).not.toMatch(/engrow[^>]*disabled[^>]*>Planner/);

    const bot = botAgentFor("A", { engines: { strategist: PLANNER_ENGINE, tactician: "heuristic" } });
    expect(enginesOf(bot).strategist).toBe(PLANNER_ENGINE);
    const seat = seatBotOf(bot)!;
    const { dp, view, masked } = aTurnOfA();
    const id = await seat.decideAsync!(dp, dp.options, view, new AbortController().signal, masked);
    expect(dp.options.some((o) => o.id === id)).toBe(true);
    expect(worker.sent.map((m) => m.type)).toEqual(["load", "plan"]);
    expect(seat.requests).toBe(1);
    const log = drainBotLog(seat);
    expect(log.map((e) => e.kind)).toEqual(["say", "comment"]);
    expect(log[1]!.text).toMatch(/^planner [A-E] reactive K1=2 K2=6 M=3 worlds=\d+ rated \d+\/\d+/);
  }, 60_000);

  it("is listed disabled with 'no trained value model' when there is none", () => {
    setPlannerState({ state: "none", why: NO_MODEL_TEXT });
    expect(plannerUnavailable()).toBe("no trained value model");
    expect(plannerHost()).toBeNull();
    const t = tableWithPlanner();
    const view = chooserViewOf(t, "Alice", "strategist", (s) => s, null)!;
    const row = view.rows.find((r) => r.name === PLANNER_ENGINE)!;
    expect(row.unavailable).toBe("no trained value model");
    const html = chooserHtml(view);
    expect(html).toMatch(/data-chooser-pick="planner" disabled/);
    expect(plain(html)).toContain("Planner (learned value) no trained value model");
    // The tactician layer never lists it.
    expect(chooserViewOf(t, "Alice", "tactician", (s) => s, null)!.rows.some((r) => r.name === PLANNER_ENGINE)).toBe(false);
  });

  it("a seat that wants the planner with no model plays as its tactician, keeps the choice, and the log says so", async () => {
    setPlannerState({ state: "none", why: NO_MODEL_TEXT });
    const bot = botAgentFor("A", { engines: { strategist: PLANNER_ENGINE, tactician: "heuristic" } });
    const seat = seatBotOf(bot)!;
    expect(enginesOf(bot).strategist).toBe(PLANNER_ENGINE);
    const { dp, view, masked } = aTurnOfA();
    const id = await seat.decideAsync?.(dp, dp.options, view, new AbortController().signal, masked) ?? seat.decide(dp, dp.options, view, masked);
    expect(dp.options.some((o) => o.id === id)).toBe(true);
    expect(worker.sent).toEqual([]);
    expect(seat.requests).toBe(0);
    const log = drainBotLog(seat);
    expect(log).toHaveLength(1);
    expect(log[0]!.kind).toBe("notice");
    expect(log[0]!.text).toContain("no trained value model");
    expect(log[0]!.text).toContain("tactician alone");
    // Said once, not at every decision.
    seat.decide(dp, dp.options, view, masked);
    expect(drainBotLog(seat)).toEqual([]);
  });

  it("an invalid model file counts as no model", async () => {
    const fetched = (body: unknown, ok = true): typeof fetch => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
    expect((await refreshPlanner(true, fetched({ format: "vtes-value-v0" }))).state).toBe("none");
    expect((await refreshPlanner(true, fetched(null, false))).state).toBe("none");
    expect(plannerState()).toEqual({ state: "none", why: NO_MODEL_TEXT });
    expect((await refreshPlanner(true, fetched(modelJson()))).state).toBe("ready");
  });
});

describe("the browser host (6.6)", () => {
  it("answers through the worker, and a rewind cancels the plan in flight: a late answer is never adopted", async () => {
    setPlannerState({ state: "ready", model: modelJson() });
    worker.hold = true;
    const seat = seatBotOf(botAgentFor("A", { engines: { strategist: PLANNER_ENGINE, tactician: "heuristic" } }))!;
    const { dp, view, masked } = aTurnOfA();
    const pending = seat.decideAsync!(dp, dp.options, view, new AbortController().signal, masked);
    await new Promise((r) => setTimeout(r, 5));
    expect(worker.held).toHaveLength(1);
    // A rewind resets every bot (the transport calls reset on undo, restart and load).
    seat.reset();
    await expect(pending).rejects.toThrow();
    // The worker answers late: nothing happens.
    worker.held.forEach((answer) => answer());
    await new Promise((r) => setTimeout(r, 5));
    expect(seat.intent).toBeNull();
    expect(drainBotLog(seat)).toEqual([]);
    expect(worker.sent.some((m) => m.type === "cancel")).toBe(true);
  }, 60_000);

  it("tells the worker to skip a request whose signal fires, and keeps working for the next", async () => {
    const host = new WorkerPlannerHost(() => worker, modelJson());
    worker.hold = true;
    const { masked } = aTurnOfA();
    const abort = new AbortController();
    const first = host.plan({ masked, seat: "A", seed: 1 }, abort.signal);
    await new Promise((r) => setTimeout(r, 5));
    abort.abort();
    await expect(first).rejects.toThrow(/Aborted/);
    expect(worker.sent.filter((m) => m.type === "cancel")).toHaveLength(1);
    worker.hold = false;
    const second = await host.plan({ masked, seat: "A", seed: 1 }, new AbortController().signal);
    expect(second.ok).toBe(true);
  }, 60_000);
});
