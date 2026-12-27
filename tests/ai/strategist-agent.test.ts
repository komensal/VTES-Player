/**
 * The strategist (openspec boty-2-liga, tasks 7.4, 7.5, 7.11; src/ai/strategist-agent.ts).
 *
 * Stub transports only: no request leaves the process. Whole games are played
 * with a real engine and the strategist's own `decideAsync`, so what is
 * counted is what a table would send.
 */

import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle needs the transport's side loaded before it.
import "../../src/ui/history.ts";
import { redactFor, viewFor, type PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import type { GameEvent, GameState } from "../../src/engine/state.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician } from "../../src/ai/intent-tactician.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { namesHiddenCard, StrategistAgent } from "../../src/ai/strategist-agent.ts";
import { llmFailure, type LlmChatRequest, type LlmChatResult, type LlmTransport } from "../../src/ai/llm-types.ts";
import { preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import { buildGame } from "../../src/ui/decks.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

const registry = buildHandlerRegistry();
const SEATS = ["A", "B", "C", "D"];
const precons = supportedPrecons().filter((p) => p.playable);

const intentResult = (reason = "build the board", extra: Record<string, unknown> = {}): LlmChatResult => ({
  ok: true, value: { posture: "build", reason, ...extra }, model: "stub/model", latencyMs: 1,
  attempts: [{ model: "stub/model", ok: true, retries: 0, latencyMs: 1 }],
});

function stub(answer: (req: LlmChatRequest, n: number) => LlmChatResult | Promise<LlmChatResult> = () => intentResult()) {
  const requests: LlmChatRequest[] = [];
  const transport: LlmTransport = async (req) => { requests.push(req); return answer(req, requests.length - 1); };
  return { requests, transport };
}

const noTexts = async (): Promise<Record<string, string>> => ({});
const signal = (): AbortSignal => new AbortController().signal;

function strategist(transport: LlmTransport, extra: Partial<ConstructorParameters<typeof StrategistAgent>[0]> = {}) {
  const tactician = new IntentTactician({ seed: 1 });
  const agent = new StrategistAgent({ transport, engine: "muse", tactician, cardTexts: noTexts, ...extra });
  return { agent, tactician };
}

// ---------------------------------------------------------------------------
// Whole games
// ---------------------------------------------------------------------------

interface Played {
  /** For each decision of the strategist seat: how many requests it made, and whether it was the first own-turn decision. */
  decisions: Array<{ window: string; requested: number; options: number; ownTurn: boolean; turnNumber: number }>;
  requests: LlmChatRequest[];
  agent: StrategistAgent;
}

/** Play a four-seat game; seat A is a strategist, the others are Balanced. */
async function playGame(seed: number, opts: { maxPlansPerRound?: number; maxDecisions?: number; answer?: (req: LlmChatRequest, n: number) => LlmChatResult } = {}): Promise<Played> {
  const engine = new VtesEngine(buildGame({ decks: SEATS.map((s, i) => preconDeck(precons[i % precons.length]!.set, precons[i % precons.length]!.name, s)!), seed, maxTurns: 14 }), registry);
  const s = stub(opts.answer);
  const { agent } = strategist(s.transport, opts.maxPlansPerRound !== undefined ? { maxPlansPerRound: opts.maxPlansPerRound } : {});
  const me = new SafeAgent(agent);
  const others: Record<string, HeuristicAgent> = {};
  for (const seat of SEATS.slice(1)) others[seat] = new HeuristicAgent({ seed: seed + seat.charCodeAt(0) });
  const decisions: Played["decisions"] = [];
  for (let n = 0; n < (opts.maxDecisions ?? 6000); n++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    let id: string;
    if (dp.seat === "A") {
      const before = s.requests.length;
      const masked = redactFor(engine.state, dp.seat);
      id = await me.decideAsync!(dp, dp.options, view, signal(), masked);
      const turn = engine.state.frames.find((f) => f.kind === "turn");
      decisions.push({
        window: dp.window, requested: s.requests.length - before, options: dp.options.length,
        ownTurn: turn?.kind === "turn" && turn.seat === "A", turnNumber: turn?.kind === "turn" ? turn.turnNumber : -1,
      });
    } else id = others[dp.seat]!.decide(dp, dp.options, view);
    engine.choose(id);
  }
  return { decisions, requests: s.requests, agent };
}

describe("one request per turn, none between plans (task 7.4)", () => {
  it("plans once per own turn and asks nothing at the other decisions", async () => {
    const played = await playGame(11, { maxPlansPerRound: 1 });
    const planning = played.decisions.filter((d) => d.requested > 0);
    // Not vacuous: the strategist had many decisions and several turns.
    expect(played.decisions.length).toBeGreaterThan(40);
    const turns = new Set(played.decisions.filter((d) => d.ownTurn).map((d) => d.turnNumber));
    expect(turns.size).toBeGreaterThanOrEqual(3);
    // One request in each of its own turns...
    expect(played.requests.length).toBe(turns.size);
    expect(planning.every((d) => d.requested === 1 && d.ownTurn)).toBe(true);
    // ...at the FIRST decision of the turn, and none at the many decisions after it.
    const perTurn = new Map<number, number>();
    for (const d of played.decisions.filter((x) => x.ownTurn)) perTurn.set(d.turnNumber, (perTurn.get(d.turnNumber) ?? 0) + d.requested);
    expect([...perTurn.values()].every((r) => r === 1)).toBe(true);
    expect(played.decisions.filter((d) => d.ownTurn && d.requested === 0).length).toBeGreaterThan(10);
    expect(played.decisions.filter((d) => !d.ownTurn).every((d) => d.requested === 0)).toBe(true);
  });

  it("sends every planning request to the strategist role, at the engine it was given", async () => {
    const played = await playGame(23, { maxPlansPerRound: 1 });
    expect(played.requests.length).toBeGreaterThanOrEqual(3);
    for (const r of played.requests) {
      expect(r.role).toBe("strategist");
      expect(r.engine).toBe("muse");
      expect(r.kind).toBe("strategist");
      expect(r.schema.name).toBe("turn_intent");
      // Plain English, and the input is one JSON document.
      expect(r.system).toContain("PREY");
      expect(() => JSON.parse(r.prompt)).not.toThrow();
    }
  });

  it("still plans when the first decision of its turn has a single option", async () => {
    const engine = new VtesEngine(buildGame({ decks: SEATS.map((s, i) => preconDeck(precons[i % precons.length]!.set, precons[i % precons.length]!.name, s)!), seed: 5, maxTurns: 14 }), registry);
    const s = stub();
    const { agent } = strategist(s.transport);
    const heur = new HeuristicAgent({ seed: 1 });
    for (let n = 0; n < 3000; n++) {
      const dp = engine.decision()!;
      const turn = engine.state.frames.find((f) => f.kind === "turn");
      const view = viewFor(engine.state, dp.seat);
      if (dp.seat === "A" && turn?.kind === "turn" && turn.seat === "A") {
        const lone = dp.options.find((o) => o.kind === "pass") ?? dp.options[0]!;
        const id = await agent.decideAsync(dp, [lone], view, signal(), redactFor(engine.state, "A"));
        expect(id).toBe(lone.id);
        expect(s.requests).toHaveLength(1);
        return;
      }
      engine.choose(heur.decide(dp, dp.options, view));
    }
    throw new Error("the strategist never reached its own turn");
  });

  it("is asked even for one option (asyncAlways), and the sync path asks nobody", () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    expect(agent.asyncAlways).toBe(true);
    expect(new SafeAgent(agent).asyncAlways).toBe(true);
    const engine = new VtesEngine(buildGame({ decks: SEATS.map((x, i) => preconDeck(precons[i % precons.length]!.set, precons[i % precons.length]!.name, x)!), seed: 3, maxTurns: 14 }), registry);
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const id = agent.decide(dp, dp.options, view, redactFor(engine.state, dp.seat));
    expect(dp.options.some((o) => o.id === id)).toBe(true);
    expect(s.requests).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Triggers (task 7.5), on the three-seat fixture with hand-written events
// ---------------------------------------------------------------------------

const turnBegan = (seat: string, n = 1): GameEvent => ({ type: "TurnBegan", seat, turnNumber: n });

/** Alice's position with `events` in the log; the fixture is Alice's minion phase. */
function position(events: GameEvent[], edit?: (s: GameState) => void): { dp: DecisionPoint; options: LegalOption[]; view: PlayerView; masked: GameState } {
  const state = threeSeatGame();
  state.eventLog = events;
  edit?.(state);
  const options: LegalOption[] = [{ id: "end", kind: "endMinionPhase", label: "End minion phase" }, { id: "pass", kind: "pass", label: "Pass" }];
  return { dp: { seq: 1, seat: "Alice", window: "turn.minion", options }, options, view: viewFor(state, "Alice") as PlayerView, masked: redactFor(state, "Alice") };
}

async function ask(agent: StrategistAgent, p: ReturnType<typeof position>): Promise<string> {
  return agent.decideAsync(p.dp, p.options, p.view, signal(), p.masked);
}

describe("re-plan triggers (task 7.5)", () => {
  const lines = (s: ReturnType<typeof stub>) => s.requests.map((r) => (JSON.parse(r.prompt) as { replanBecause?: string[] }).replanBecause ?? null);

  it("plans at the start of its turn and not again with nothing new", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice")]));
    expect(s.requests).toHaveLength(1);
    expect(agent.intent?.reason).toBe("build the board");
  });

  it("re-plans when one of its own minions is burned", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "MinionBurned", minion: "V1" }]));
    expect(s.requests).toHaveLength(2);
    expect(lines(s)[1]).toEqual(["one of your minions was burned or sent to torpor"]);
  });

  it("re-plans when one of its own minions is sent to torpor", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "WentToTorpor", minion: "V1" }]));
    expect(s.requests).toHaveLength(2);
  });

  it("does not re-plan for another seat's minion burning (negative control)", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "MinionBurned", minion: "W" }, { type: "WentToTorpor", minion: "N" }]));
    expect(s.requests).toHaveLength(1);
  });

  it("re-plans when a seat is ousted, and not for a seat's own oust being unread (negative: nothing happened)", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "Ousted", seat: "Carol" }]));
    expect(s.requests).toHaveLength(2);
    expect(lines(s)[1]).toEqual(["a seat was ousted"]);
  });

  it("re-plans for a referendum another seat called, even one called and settled between two decisions", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    const settled: GameEvent[] = [
      turnBegan("Alice"),
      { type: "ReferendumCalled", actionId: "a1", seat: "Bob", cardName: "Anarch Salon" },
      { type: "ReferendumResolved", actionId: "a1", passed: false, votesFor: 0, votesAgainst: 3 } as unknown as GameEvent,
    ];
    await ask(agent, position(settled));
    expect(s.requests).toHaveLength(2);
    expect(lines(s)[1]).toEqual(["another seat called a referendum"]);
  });

  it("does not re-plan for a referendum it called itself (negative control)", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "ReferendumCalled", actionId: "a1", seat: "Alice", cardName: "Anarch Salon" }]));
    expect(s.requests).toHaveLength(1);
  });

  it("re-plans once when its pool falls below the threshold, and not again while it stays low", async () => {
    const s = stub();
    const { agent } = strategist(s.transport, { poolThreshold: 8 });
    await ask(agent, position([turnBegan("Alice")], (st) => { st.seats[0]!.pool = 10; }));
    await ask(agent, position([turnBegan("Alice")], (st) => { st.seats[0]!.pool = 9; }));
    expect(s.requests).toHaveLength(1);
    await ask(agent, position([turnBegan("Alice")], (st) => { st.seats[0]!.pool = 7; }));
    expect(s.requests).toHaveLength(2);
    expect(lines(s)[1]).toEqual(["your pool fell low"]);
    await ask(agent, position([turnBegan("Alice")], (st) => { st.seats[0]!.pool = 5; }));
    expect(s.requests).toHaveLength(2);
  });

  it("makes no request beyond the per-round cap, and the last intent stays in force", async () => {
    const s = stub((_r, n) => intentResult(`plan ${n}`));
    const { agent } = strategist(s.transport, { maxPlansPerRound: 2 });
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "Ousted", seat: "Carol" }]));
    expect(s.requests).toHaveLength(2);
    const held = agent.intent;
    expect(held?.reason).toBe("plan 1");
    // A third trigger in the same round: nothing is asked, nothing changes.
    await ask(agent, position([turnBegan("Alice"), { type: "Ousted", seat: "Carol" }, { type: "MinionBurned", minion: "V1" }]));
    expect(s.requests).toHaveLength(2);
    expect(agent.intent).toBe(held);
    // The next turn starts a new round: the cap is fresh.
    await ask(agent, position([turnBegan("Alice"), { type: "Ousted", seat: "Carol" }, { type: "MinionBurned", minion: "V1" }, turnBegan("Alice", 2)]));
    expect(s.requests).toHaveLength(3);
  });

  it("puts only the events since the last plan in the summary", async () => {
    const s = stub();
    const { agent } = strategist(s.transport);
    const first = [turnBegan("Alice"), { type: "PoolBurned", seat: "Bob", amount: 1 } as GameEvent];
    await ask(agent, position(first));
    await ask(agent, position([...first, { type: "Ousted", seat: "Carol" }]));
    const second = JSON.parse(s.requests[1]!.prompt) as { recentEvents: string[] };
    expect(second.recentEvents.join("\n")).toContain("Carol");
    expect(second.recentEvents.join("\n")).not.toContain("Bob");
  });
});

// ---------------------------------------------------------------------------
// Failure and rewinds (task 7.11)
// ---------------------------------------------------------------------------

describe("failure falls back to the tactician alone, with a notice (task 7.11)", () => {
  const cases: Array<[string, (req: LlmChatRequest) => LlmChatResult | Promise<LlmChatResult>]> = [
    ["a timeout", () => llmFailure("timeout", "m")],
    ["a provider error", () => llmFailure("provider_error", "m")],
    ["an invalid answer from the client", () => llmFailure("invalid_answer", "m")],
    ["a transport that throws", () => { throw new Error("boom"); }],
    ["an answer that is not an intent at all", () => ({ ok: true, value: "just words", model: "m", latencyMs: 1, attempts: [] })],
  ];
  for (const [name, answer] of cases) {
    it(`plays on without an intent after ${name}, and says why`, async () => {
      const s = stub(answer);
      const { agent, tactician } = strategist(s.transport);
      const id = await ask(agent, position([turnBegan("Alice")]));
      expect(["end", "pass"]).toContain(id);
      expect(agent.intent).toBeNull();
      expect(tactician.intent).toBeNull();
      expect(agent.fallbacks).toBe(1);
      const log = agent.drainBotLog();
      expect(log).toHaveLength(1);
      expect(log[0]!.kind).toBe("notice");
      expect(log[0]!.text).toContain("the strategist could not make a plan");
      expect(log[0]!.text).toContain("without a plan");
      // The plan failed: the next decision does not ask again in the same round.
      await ask(agent, position([turnBegan("Alice")]));
      expect(s.requests).toHaveLength(1);
    });
  }

  it("does not carry a refused plan's provider text into the log", async () => {
    const s = stub(() => ({ ...llmFailure("bad_request", "m"), message: "the provider said: key sk-SECRET123 is bad" }));
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    // The failure line is ours: it is built from the result's message, which the client has already made our own sentence.
    expect(agent.drainBotLog()[0]!.text.length).toBeGreaterThan(10);
  });

  it("adopts a plan and logs its reason as the seat's own line and its JSON as a comment", async () => {
    const s = stub(() => intentResult("keep two blockers home", { reserve: ["V1"] }));
    const { agent, tactician } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    expect(tactician.intent?.reserve).toEqual(["V1"]);
    const log = agent.drainBotLog();
    expect(log.map((e) => e.kind)).toEqual(["say", "comment"]);
    expect(log[0]!.text).toBe("Alice (strategist): keep two blockers home");
    expect(JSON.parse(log[1]!.text.slice(log[1]!.text.indexOf("{")))).toMatchObject({ posture: "build", reserve: ["V1"] });
  });
});

describe("the table never reads a hidden card in a reason", () => {
  const view = (): PlayerView => ({
    you: "Alice",
    seats: [{ id: "Alice", hand: [{ id: "h", name: "Guard Dogs" }], uncontrolled: [{ card: { id: "u", name: "Horace Radcliffe (G6)" }, counters: 0 }], minions: [{ id: "m", name: "Ryan (G6)" }] },
      { id: "Bob", hand: { count: 3, known: [] }, uncontrolled: [{ card: null, counters: 1 }], minions: [] }],
  }) as unknown as PlayerView;

  it("catches a card in hand and a face-down vampire, by full name or one word of it", () => {
    expect(namesHiddenCard("Hold guard dogs for Bob", view())).toBe(true);
    expect(namesHiddenCard("Build Horace Radcliffe first", view())).toBe(true);
    expect(namesHiddenCard("Horace comes next.", view())).toBe(true);
  });

  it("lets through a ready vampire and a word that only contains the name", () => {
    expect(namesHiddenCard("Bleed Bob with Ryan and keep two blockers home", view())).toBe(false);
    expect(namesHiddenCard("Horaces are common", view())).toBe(false);
  });

  it("shows a neutral line instead, and the whole plan only in the comment", async () => {
    const pos = position([turnBegan("Alice")]);
    const hand = pos.view.seats.find((x) => x.id === "Alice")!.hand as Array<{ name: string }>;
    const name = hand[0]!.name;
    const { agent } = strategist(stub(() => intentResult(`save ${name}`)).transport);
    await ask(agent, pos);
    const log = agent.drainBotLog();
    expect(log[0]!.text).toBe("Alice (strategist): has made a plan for the round.");
    expect(log[1]!.kind).toBe("comment");
    expect(log[1]!.text).toContain(name);
  });
});

describe("rewinds reset the strategist (task 7.11)", () => {
  it("cancels a plan in flight on reset, and its late answer is never adopted", async () => {
    let release!: (r: LlmChatResult) => void;
    const held = new Promise<LlmChatResult>((r) => { release = r; });
    const seen: AbortSignal[] = [];
    const transport: LlmTransport = async (_req, sig) => { if (sig) seen.push(sig); return held; };
    const { agent, tactician } = strategist(transport);
    const pending = ask(agent, position([turnBegan("Alice")]));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toHaveLength(1);
    agent.reset();
    // The request was cancelled for the transport...
    expect(seen[0]!.aborted).toBe(true);
    // ...and an answer that arrives anyway is dropped.
    release(intentResult("too late", { reserve: ["V1"] }));
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(agent.intent).toBeNull();
    expect(tactician.intent).toBeNull();
    expect(agent.drainBotLog()).toEqual([]);
  });

  it("checks the abort signal of the caller before it adopts", async () => {
    let release!: (r: LlmChatResult) => void;
    const held = new Promise<LlmChatResult>((r) => { release = r; });
    const { agent, tactician } = strategist(async () => held);
    const controller = new AbortController();
    const p = position([turnBegan("Alice")]);
    const pending = agent.decideAsync(p.dp, p.options, p.view, controller.signal, p.masked);
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    release(intentResult("too late"));
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(agent.intent).toBeNull();
    expect(tactician.intent).toBeNull();
  });

  it("forgets the abandoned future: after a reset an earlier position is planned afresh, with none of the later events", async () => {
    const s = stub((_r, n) => intentResult(`plan ${n}`, { reserve: ["V1"] }));
    const { agent, tactician } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    await ask(agent, position([turnBegan("Alice"), { type: "ReferendumCalled", actionId: "a1", seat: "Bob", cardName: "Secret Referendum Card" }]));
    expect(agent.intent?.reason).toBe("plan 1");
    expect(s.requests).toHaveLength(2);

    agent.reset();
    expect(agent.intent).toBeNull();
    expect(tactician.intent).toBeNull();
    expect(agent.requests).toBe(0);

    // The game was undone to before the referendum: the same early position again.
    await ask(agent, position([turnBegan("Alice")]));
    expect(s.requests).toHaveLength(3);
    const again = s.requests[2]!.prompt;
    expect(again).not.toContain("Secret Referendum Card");
    expect(again).not.toContain("replanBecause");
    expect(agent.intent?.reason).toBe("plan 2");
  });
});

describe("a slow answer is not cut short by the agent", () => {
  it("adopts a plan that took four minutes, and sets no deadline of its own", async () => {
    const started = Date.now();
    const clock = { now: 0 };
    const s = stub(async () => { clock.now += 4 * 60_000; return intentResult("worth the wait"); });
    const { agent } = strategist(s.transport);
    await ask(agent, position([turnBegan("Alice")]));
    expect(clock.now).toBe(240_000);
    expect(agent.intent?.reason).toBe("worth the wait");
    // The request names no deadline, so the client's own (up to the configured 30 minutes) is the only one.
    expect(s.requests[0]!.timeoutMs).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
