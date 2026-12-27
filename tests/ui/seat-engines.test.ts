/**
 * A bot seat's strategist and tactician (openspec boty-2-liga, tasks 7.10,
 * 7.11, 7.12, 7.12c; src/ai/seat-bot.ts, src/ui/botagent.ts, src/ui/engines.ts).
 *
 * Stub transports only; no request leaves the process.
 */

import { beforeEach, describe, expect, it } from "vitest";
import playtestDecks from "../../config/playtest-decks.json";
import { VtesEngine, redactFor, viewFor } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician } from "../../src/ai/intent-tactician.ts";
import { DirectLlmAgent } from "../../src/ai/direct-llm-agent.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { SeatBot } from "../../src/ai/seat-bot.ts";
import { NO_ENGINES, cleanSeatEngines, describeSeat, resolveEngines, type SeatEngines } from "../../src/ai/seat-engines.ts";
import type { LlmChatRequest, LlmChatResult, LlmTransport } from "../../src/ai/llm-types.ts";
import { botAgentFor, enginesOf, seatBotOf } from "../../src/ui/botagent.ts";
import type { DeckDef, GameSetup } from "../../src/ui/decks.ts";
import { buildGame } from "../../src/ui/decks.ts";
import { engineLabel, seatBot, seatEnginesOf, setEngineList } from "../../src/ui/engines.ts";
import { GameLog, MemorySink } from "../../src/ui/gamelog.ts";
import { parseGameLog } from "../../src/ui/gamelog-parse.ts";
import { isSavedGame, replay, toSave } from "../../src/ui/history.ts";
import { DEFAULT_SETTINGS, loadSettings } from "../../src/ui/settings.ts";
import { defaultTable } from "../../src/ui/newgame.ts";
import { LocalTransport } from "../../src/ui/transport.ts";

const registry = buildHandlerRegistry();
const config = playtestDecks as unknown as { seed: number; decks: DeckDef[] };
const setup: GameSetup = { decks: config.decks, seed: config.seed, maxTurns: 14 };

const ok = (value: unknown): LlmChatResult => ({ ok: true, value, model: "stub/model", latencyMs: 1, attempts: [{ model: "stub/model", ok: true, retries: 0, latencyMs: 1 }] });

/** A provider that plans and chooses the first offered option. */
function provider(): { requests: LlmChatRequest[]; transport: LlmTransport } {
  const requests: LlmChatRequest[] = [];
  const transport: LlmTransport = async (req) => {
    requests.push(req);
    if (req.schema.name === "turn_intent") return ok({ posture: "build", reason: "grow the board" });
    const ids = (req.schema.schema as { properties: { id: { enum: string[] } } }).properties.id.enum;
    return ok({ id: ids[0] });
  };
  return { requests, transport };
}

const engines = (strategist: string, tactician: string): SeatEngines => cleanSeatEngines({ strategist, tactician });

describe("the four combinations (task 7.12)", () => {
  it("none + heuristic is today's bot, byte for byte: a bare HeuristicAgent behind the safety layer", () => {
    const plain = botAgentFor("Bob");
    const named = botAgentFor("Bob", { engines: NO_ENGINES, llmTransport: () => { throw new Error("no request"); } });
    for (const bot of [plain, named]) {
      expect(bot).toBeInstanceOf(SafeAgent);
      expect((bot as unknown as { inner: unknown }).inner!.constructor).toBe(HeuristicAgent);
      expect(seatBotOf(bot)).toBeNull();
      // The synchronous path, as before.
      expect((bot as { asyncAlways?: boolean }).asyncAlways).toBeFalsy();
      expect(bot.decideAsync).toBeUndefined();
      expect(enginesOf(bot)).toEqual(NO_ENGINES);
    }
  });

  it("makes the same decisions, over a whole game, with and without the engines option", () => {
    const run = (make: () => ReturnType<typeof botAgentFor>): string[] => {
      const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 10 }), registry);
      const bots = Object.fromEntries(engine.state.seats.map((s) => [s.id, make()]));
      const chosen: string[] = [];
      for (let n = 0; n < 4000; n++) {
        const dp = engine.decision();
        if (!dp) break;
        const bot = bots[dp.seat]!;
        const id = bot.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat));
        chosen.push(id);
        engine.choose(id);
      }
      return chosen;
    };
    // Each seat has its own seeded bot; build per seat so the seeds match in both runs.
    const withSeat = (opt: { engines?: SeatEngines }): string[] => {
      const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 10 }), registry);
      const bots = Object.fromEntries(engine.state.seats.map((s) => [s.id, botAgentFor(s.id, opt)]));
      const chosen: string[] = [];
      for (let n = 0; n < 4000; n++) {
        const dp = engine.decision();
        if (!dp) break;
        const id = bots[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat));
        chosen.push(id);
        engine.choose(id);
      }
      return chosen;
    };
    void run;
    const a = withSeat({});
    const b = withSeat({ engines: NO_ENGINES });
    expect(a.length).toBeGreaterThan(200);
    expect(b).toEqual(a);
  });

  it("none + model is the direct bot; model + heuristic is the strategist; model + model is both", () => {
    const p = provider();
    const direct = seatBotOf(botAgentFor("Bob", { engines: engines("none", "muse"), llmTransport: p.transport }))!;
    expect(direct).toBeInstanceOf(SeatBot);
    expect(direct.engines).toEqual({ strategist: "none", tactician: "muse" });
    expect(direct.decideAsync).toBeDefined();

    const planner = botAgentFor("Bob", { engines: engines("muse", "heuristic"), llmTransport: p.transport });
    expect(planner).toBeInstanceOf(SafeAgent);
    expect(enginesOf(planner)).toEqual({ strategist: "muse", tactician: "heuristic" });
    expect((planner as { asyncAlways?: boolean }).asyncAlways).toBe(true);

    const both = botAgentFor("Bob", { engines: engines("muse", "nemotron"), llmTransport: p.transport });
    expect(both).toBeInstanceOf(SafeAgent);
    expect(enginesOf(both)).toEqual({ strategist: "muse", tactician: "nemotron" });
    expect(p.requests).toHaveLength(0);
  });

  it("each layer asks its own engine in its own role", async () => {
    const p = provider();
    const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 6 }), registry);
    const seat = engine.state.seats[0]!.id;
    const bot = botAgentFor(seat, { engines: engines("muse", "nemotron"), llmTransport: p.transport, cardTexts: async () => ({}) });
    const others = Object.fromEntries(engine.state.seats.slice(1).map((s) => [s.id, new HeuristicAgent({ seed: 3 })]));
    for (let n = 0; n < 600 && p.requests.length < 40; n++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const id = dp.seat === seat
        ? await bot.decideAsync!(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, dp.seat))
        : others[dp.seat]!.decide(dp, dp.options, view);
      engine.choose(id);
    }
    const plan = p.requests.filter((r) => r.kind === "strategist");
    const tact = p.requests.filter((r) => r.kind !== "strategist");
    expect(plan.length).toBeGreaterThan(0);
    expect(tact.length).toBeGreaterThan(0);
    expect(plan.every((r) => r.role === "strategist" && r.engine === "muse")).toBe(true);
    expect(tact.every((r) => r.role === "tactician" && r.engine === "nemotron")).toBe(true);
    // The tactician's prompt carries the plan once there is one.
    expect(tact.some((r) => JSON.parse(r.prompt).intent?.reason === "grow the board")).toBe(true);
  });
});

describe("a direct bot without an engine or an intent is exactly today's", () => {
  it("sends the strategist role, no engine field, and no intent in the prompt", async () => {
    const p = provider();
    const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 6 }), registry);
    const me = engine.state.seats[0]!.id;
    const direct = new DirectLlmAgent({ transport: p.transport, cardTexts: async () => ({}), seed: 1, seat: me });
    for (let n = 0; n < 4000 && p.requests.length < 5; n++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const id = dp.seat === me ? await direct.decideAsync(dp, dp.options, view, new AbortController().signal) : new HeuristicAgent({ seed: 1 }).decide(dp, dp.options, view);
      engine.choose(id);
    }
    expect(p.requests.length).toBeGreaterThan(0);
    for (const r of p.requests) {
      expect(r.role).toBe("strategist");
      expect("engine" in r).toBe(false);
      expect(JSON.parse(r.prompt)).not.toHaveProperty("intent");
    }
  });
});

describe("one layer at a time (task 7.12c: replaceable on a live seat)", () => {
  it("the strategist and the tactician are swapped separately, and each keeps what it knew", () => {
    const p = provider();
    const bot = seatBotOf(botAgentFor("Bob", { engines: engines("muse", "nemotron"), llmTransport: p.transport }))!;
    expect(bot.engines).toEqual({ strategist: "muse", tactician: "nemotron" });
    bot.setTactician("heuristic");
    expect(bot.engines).toEqual({ strategist: "muse", tactician: "heuristic" });
    bot.setStrategist("none");
    expect(bot.engines).toEqual({ strategist: "none", tactician: "heuristic" });
    bot.setStrategist("nemotron");
    bot.setTactician("muse");
    expect(bot.engines).toEqual({ strategist: "nemotron", tactician: "muse" });
    // Retargeting an engine builds nothing new.
    const before = (bot as unknown as { strategist: unknown }).strategist;
    bot.setStrategist("muse");
    expect((bot as unknown as { strategist: unknown }).strategist).toBe(before);
    expect(bot.engines.strategist).toBe("muse");
  });

  it("turning the strategist off drops its plan from the tactician, and cancels what was in flight", async () => {
    let seenSignal: AbortSignal | undefined;
    const hold = new Promise<LlmChatResult>(() => {});
    const bot = seatBotOf(botAgentFor("Bob", { engines: engines("muse", "heuristic"), llmTransport: async (_r, s) => { seenSignal = s; return hold; }, cardTexts: async () => ({}) }))!;
    const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 6 }), registry);
    const dp = engine.decision()!;
    void bot.decideAsync!(dp, dp.options, viewFor(engine.state, dp.seat), new AbortController().signal, redactFor(engine.state, dp.seat));
    await new Promise((r) => setTimeout(r, 0));
    expect(seenSignal).toBeDefined();
    bot.setStrategist("none");
    expect(seenSignal!.aborted).toBe(true);
    expect(bot.intent).toBeNull();
    expect(bot.asyncAlways).toBe(false);
  });

  it("a seat reports what it uses now through the transport", () => {
    const t = new LocalTransport({ setup });
    const p = provider();
    t.setAgent("Bob", botAgentFor("Bob", { engines: engines("muse", "heuristic"), llmTransport: p.transport }));
    t.setAgent("Carol", botAgentFor("Carol"));
    const seen = t.seatEngines();
    expect(seen["Bob"]?.engines).toEqual({ strategist: "muse", tactician: "heuristic" });
    expect(seen["Carol"]?.engines).toEqual(NO_ENGINES);
  });
});

describe("engines the table cannot serve (task 7.12)", () => {
  beforeEach(() => setEngineList({ state: "ready", engines: [{ name: "muse", label: "Muse Ember", model: "m/muse", paid: false, hasKey: true, rpm: 0 }] as never }));

  it("resolves a missing engine to its layer's off state, with one sentence each", () => {
    const r = resolveEngines({ strategist: "ghost", tactician: "phantom" }, ["muse"]);
    expect(r.engines).toEqual(NO_ENGINES);
    expect(r.notices).toHaveLength(2);
    expect(resolveEngines({ strategist: "muse", tactician: "heuristic" }, ["muse"])).toEqual({ engines: { strategist: "muse", tactician: "heuristic" }, notices: [] });
    // No bridge at all: every model layer is off.
    expect(resolveEngines({ strategist: "muse", tactician: "muse" }, null).engines).toEqual(NO_ENGINES);
  });

  it("keeps the engine and leaves the choice to the player (step D: the offer replaces the notice; see engine-desk.test.ts)", () => {
    const t = new LocalTransport({ setup });
    seatBot(t, "Bob", {}, engines("ghost", "muse"));
    expect(t.seatEngines()["Bob"]?.engines).toEqual({ strategist: "ghost", tactician: "muse" });
    expect(t.notices().some((n) => n.text.includes("is not available"))).toBe(false);
  });

  it("labels the default engine with the model's short name, and a paid one as paid", () => {
    expect(engineLabel({ name: "default", label: "default", model: "nvidia/nemotron-3-ultra", paid: false, hasKey: true, rpm: 0 } as never)).toBe("nemotron-3-ultra");
    expect(engineLabel({ name: "muse", label: "Muse Ember", model: "x/y", paid: true, hasKey: true, rpm: 0 } as never)).toBe("Muse Ember (paid)");
  });

  it("describes a seat for the table: strategist, then tactician", () => {
    expect(describeSeat({ strategist: "muse", tactician: "heuristic" }, "Balanced", { muse: "Muse Ember" })).toBe("Muse Ember + Balanced");
    expect(describeSeat(NO_ENGINES, "Turtle")).toBe("Turtle");
  });
});

describe("what is remembered (task 7.12)", () => {
  it("starts as None + the plain bot, and cleans what it reads", () => {
    expect(DEFAULT_SETTINGS.botEngines).toEqual([]);
    expect(loadSettings().botEngines).toEqual([]);
    expect(cleanSeatEngines(undefined)).toEqual(NO_ENGINES);
    expect(cleanSeatEngines({ strategist: 5, tactician: { x: 1 } })).toEqual(NO_ENGINES);
    expect(cleanSeatEngines({ strategist: "a b;c", tactician: "muse" })).toEqual({ strategist: "none", tactician: "muse" });
  });

  it("gives a new table's bots the choice remembered for their place among the bots", () => {
    const table = defaultTable("Alice");
    const bots = table.seats.filter((s) => s.kind === "ai");
    expect(bots.length).toBeGreaterThanOrEqual(2);
    const settings = { ...loadSettings(), botEngines: [engines("muse", "heuristic"), NO_ENGINES, engines("none", "nemotron")] };
    expect(seatEnginesOf(table, bots[0]!.name.trim(), settings)).toEqual({ strategist: "muse", tactician: "heuristic" });
    expect(seatEnginesOf(table, bots[1]!.name.trim(), settings)).toEqual(NO_ENGINES);
    // A choice made on the screen beats the remembered one.
    bots[0]!.engines = engines("none", "heuristic");
    expect(seatEnginesOf(table, bots[0]!.name.trim(), settings)).toEqual(NO_ENGINES);
  });
});

describe("saves keep each seat's engines (task 7.10)", () => {
  it("round-trips engines, writes nothing for a plain table, and loads an old save as plain", () => {
    const withEngines = toSave(setup, [], ["Bob", "Carol"], {}, { Bob: engines("muse", "nemotron") });
    expect(withEngines.botEngines).toEqual({ Bob: { strategist: "muse", tactician: "nemotron" } });
    expect(isSavedGame(JSON.parse(JSON.stringify(withEngines)))).toBe(true);
    const plain = toSave(setup, [], ["Bob"], {}, {});
    expect("botEngines" in plain).toBe(false);
    // An old save has no field and still loads, as plain bots.
    const old = JSON.parse(JSON.stringify(toSave(setup, [], ["Bob"])));
    expect(isSavedGame(old)).toBe(true);
    expect(cleanSeatEngines(old.botEngines?.["Bob"])).toEqual(NO_ENGINES);
    // Damaged engine data costs a seat its engine, not the save.
    expect(isSavedGame({ ...old, botEngines: { Bob: 7 } })).toBe(true);
    expect(cleanSeatEngines(7)).toEqual(NO_ENGINES);
    expect(isSavedGame({ ...old, botEngines: [1] })).toBe(false);
  });

  it("the transport's save carries the engines a seat plays with", () => {
    const t = new LocalTransport({ setup });
    t.setAgent("Bob", botAgentFor("Bob", { engines: engines("muse", "heuristic"), llmTransport: provider().transport }));
    t.setAgent("Carol", botAgentFor("Carol"));
    const save = t.history!.snapshot();
    expect(save.botEngines).toEqual({ Bob: { strategist: "muse", tactician: "heuristic" } });
    expect(save.botSeats).toEqual(expect.arrayContaining(["Bob", "Carol"]));
  });
});

describe("the log (task 7.4)", { timeout: 30_000 }, () => {
  /** A table where Bob is a strategist and the rest play plainly, run for some decisions. */
  async function strategistTable(steps: number) {
    const sink = new MemorySink("g.log");
    const t = new LocalTransport({ setup, log: new GameLog(sink, setup), deferLog: true });
    const p = provider();
    const seats = (t.view().seats ?? []).map((s) => s.id);
    const botSeats = seats.slice(1);
    for (const seat of botSeats) t.setAgent(seat, seat === botSeats[0] ? botAgentFor(seat, { engines: engines("muse", "heuristic"), llmTransport: p.transport, cardTexts: async () => ({}) }) : botAgentFor(seat));
    for (let i = 0; i < steps; i++) {
      await new Promise((r) => setTimeout(r, 0));
      const dp = t.decision();
      if (!dp) break;
      if (botSeats.includes(dp.seat)) continue;
      await t.choose(dp.options[0]!.id);
    }
    for (let i = 0; i < 100; i++) await new Promise((r) => setTimeout(r, 0));
    return { t, sink, p, strategist: botSeats[0]! };
  }

  it("writes the reason as the bot's own line, the intent as a comment the parser ignores, and the engines in the header", async () => {
    const { sink, p, strategist } = await strategistTable(40);
    expect(p.requests.length).toBeGreaterThan(0);
    const text = sink.text;
    expect(text).toContain(`${strategist} (strategist): grow the board`);
    expect(text).toMatch(/^ {8}; plan .*"posture":"build"/m);
    expect(text).toContain("engines   ");
    expect(text).toContain(`${strategist}=muse/heuristic`);
    const parsed = parseGameLog(text);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.commands.length).toBeGreaterThan(5);
  });

  it("replays a strategist game from its saved commands with no request at all", async () => {
    const { t, p } = await strategistTable(40);
    const asked = p.requests.length;
    const save = t.history!.snapshot();
    expect(save.commands.length).toBeGreaterThan(5);
    const again = replay(save.setup, save.commands);
    expect(again.state.commandLog).toHaveLength(save.commands.length);
    expect(p.requests.length).toBe(asked);
  });
});

describe("an IntentTactician without an intent plays as the plain heuristic (negative control for the combos)", () => {
  it("decides the same on every decision of a game", () => {
    const engine = new VtesEngine(buildGame({ decks: config.decks, seed: config.seed, maxTurns: 8 }), registry);
    const plain = new HeuristicAgent({ seed: 9 });
    const tact = new IntentTactician({ seed: 9 });
    for (let n = 0; n < 3000; n++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const a = plain.decide(dp, dp.options, view);
      const b = tact.decide(dp, dp.options, view, redactFor(engine.state, dp.seat));
      expect(b).toBe(a);
      engine.choose(a);
    }
  });
});
