/** Monocle of Clarity (101240): "you can ask any Methuselah a yes-or-no
 *  question pertaining to the game." Between two humans the question is typed;
 *  the menu stays whenever a bot asks or answers (owner 2026-12-13).
 *  docs/monocle-question-design.md */
import { describe, expect, it } from "vitest";
import { freeTextOptionId, VtesEngine, type GameState } from "../../src/engine/index.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { HostSession } from "../../src/net/host.ts";
import { PeerTransport } from "../../src/net/peer.ts";
import { loopback } from "../../src/net/protocol.ts";
import { narrate } from "../../src/ui/narrate.ts";
import { render } from "../../src/ui/render.ts";
import { LocalTransport } from "../../src/ui/transport.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ASK = "ability:Monocle of Clarity:monocle:ask:Bob";
const OWN = "choice:Monocle of Clarity:monocle:question:own";
const YES = "choice:Monocle of Clarity:monocle:answer:yes";
const NO = "choice:Monocle of Clarity:monocle:answer:no";
const TEXT = "Czy masz w ręce kartę „Deflection”? 100% = tak";

function start(): GameState {
  const state = threeSeatGame();
  const handler = testRegistry["Monocle of Clarity"]!;
  state.seats[0]!.minions.find((m) => m.id === "V1")!.attached.push({
    card: { id: "monocle", name: "Monocle of Clarity" }, controller: "Alice",
    locked: false, usedThisPhase: false,
    statics: handler.permanentStatics ?? {}, tags: handler.permanentTags ?? [],
  });
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("missing turn");
  turn.phase = "unlock"; turn.unlockDone = true; turn.unlockAbilitiesDone = false;
  return state;
}
function asking() {
  const engine = new VtesEngine(start(), testRegistry);
  runTrace(engine, [["Alice", ASK]]);
  return engine;
}
const typed = (engine: VtesEngine, text: string): string => freeTextOptionId(engine.decision()!.freeText!, text);
const answered = (state: GameState) => state.eventLog.filter((e) => e.type === "MonocleAnswered");

/** A real transport playing the fixture's table. */
function tableOf(engine: VtesEngine): LocalTransport {
  const decks = engine.state.seats.map((s) => ({ seat: s.id, crypt: [], library: [] }));
  const t = Object.create(LocalTransport.prototype) as LocalTransport;
  Object.assign(t, {
    engine, setup: { decks, seed: 1, maxTurns: null }, agents: {}, listeners: new Set(), autoPass: {},
    omniscient: false, aiDelayMs: 0, passTimeoutMs: 0, openingDelayMs: 0, openingOwed: false, passTimer: null,
    passSeq: null, passDueAt: 0, localSeat: null, results: null, deckLabels: {}, recorded: false, pump: null,
    pendingAgent: null, stopped: false, warnedAgentSeats: new Set(), humanSeat: null, log: null,
    uiNotices: [], botLabels: {},
  });
  return t;
}
const settle = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

describe("Monocle of Clarity — a typed question", () => {
  it("asks exactly what was typed, offers both answers and logs question and answer", () => {
    const engine = asking();
    engine.choose(typed(engine, TEXT));
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toEqual([YES, NO]);
    for (const o of dp.options) {
      expect(o.label).toContain(TEXT);
      expect(o.label).toContain("Alice asks");
      expect(o.label).toContain("truthfully");
    }
    // The answer is a pick, never prose.
    expect(dp.freeText).toBeUndefined();
    engine.choose(NO);
    expect(answered(engine.state)).toMatchObject([{ asker: "Alice", answerer: "Bob", question: TEXT, answer: "no" }]);
    expect(engine.decision()!.options.some((o) => o.id === ASK)).toBe(false);
  });

  it("is beside the menu, never among the options a bot or the fuzz picks from", () => {
    const dp = asking().decision()!;
    expect(dp.options).toHaveLength(6);
    expect(dp.options.some((o) => o.id.startsWith(OWN))).toBe(false);
    expect(dp.freeText).toMatchObject({ id: OWN, reader: "Bob", maxLength: 200 });
  });

  it("accepts 200 characters and refuses 201, empty, malformed and unnormalised text", () => {
    const ok = asking();
    ok.choose(typed(ok, "a".repeat(200)));
    expect(ok.decision()!.seat).toBe("Bob");

    const engine = asking();
    const before = JSON.stringify(engine.state);
    for (const bad of [
      OWN, `${OWN}=`, `${OWN}=%20`, `${OWN}=%E0%A4%A`, `${OWN}=${"a".repeat(201)}`,
      `${OWN}=a%0Ab`, `${OWN}=a%E2%80%AEb`, "choice:Monocle of Clarity:other:question:own=a",
    ]) expect(() => engine.choose(bad), bad).toThrow(/illegal option/);
    expect(JSON.stringify(engine.state)).toBe(before);
  });

  it("normalises what a player pastes: one line, no control or direction characters", () => {
    const engine = asking();
    engine.choose(typed(engine, "  a\n\tb‮c \uD800 d  "));
    engine.choose(YES);
    expect(answered(engine.state)).toMatchObject([{ question: "a b c d" }]);
  });

  it("is refused when no typed answer is being asked for", () => {
    const engine = new VtesEngine(start(), testRegistry);
    expect(() => engine.choose(`${OWN}=a`)).toThrow(/illegal option/);
  });

  it("survives a save mid-question and replays from the command log", () => {
    const engine = asking();
    engine.choose(typed(engine, TEXT));
    const resumed = new VtesEngine(JSON.parse(JSON.stringify(engine.state)) as GameState, testRegistry);
    resumed.choose(YES);
    const replayed = new VtesEngine(start(), testRegistry);
    for (const c of JSON.parse(JSON.stringify(resumed.state.commandLog)) as GameState["commandLog"]) replayed.choose(c.option);
    expect(replayed.state).toEqual(resumed.state);
    expect(answered(replayed.state)).toMatchObject([{ question: TEXT, answer: "yes" }]);
  });
});

describe("Monocle of Clarity — who may type", () => {
  it("two humans at one screen get the box", async () => {
    const t = tableOf(asking());
    const prompt = t.decision()!.freeText!;
    await t.choose(freeTextOptionId(prompt, TEXT));
    expect(t.decision()!.seat).toBe("Bob");
  });

  it("a human asking a bot gets only the menu, and the host refuses a forged typed id", async () => {
    const engine = asking();
    const t = tableOf(engine);
    (t as unknown as { agents: Record<string, HeuristicAgent> }).agents["Bob"] = new HeuristicAgent({ seed: 1 });
    expect(t.decision()!.freeText).toBeUndefined();
    expect(t.decision()!.options).toHaveLength(6);
    await expect(t.choose(`${OWN}=a`)).rejects.toThrow(/played by a bot/);
    await t.choose("choice:Monocle of Clarity:monocle:question:pool");
    expect(answered(engine.state)).toMatchObject([{ answerer: "Bob", answer: "yes" }]);
  });

  it("a bot elsewhere at the table changes nothing; a bot asking is not given the box", () => {
    const t = tableOf(asking());
    const agents = (t as unknown as { agents: Record<string, HeuristicAgent> }).agents;
    agents["Carol"] = new HeuristicAgent({ seed: 1 });
    expect(t.decision()!.freeText).toBeDefined();
    agents["Alice"] = new HeuristicAgent({ seed: 1 });
    expect(t.decision()!.freeText).toBeUndefined();
  });

  it("a remote player reads the host's typed question and answers it", async () => {
    const engine = asking();
    const host = tableOf(engine);
    const session = new HostSession(host);
    const link = loopback();
    session.accept(link.host);
    const bob = new PeerTransport(link.peer, "Bob", "Bob");
    await settle();
    expect(bob.decision()).toBeNull();
    await host.choose(freeTextOptionId(host.decision()!.freeText!, TEXT));
    await settle();
    expect(bob.decision()!.options[0]!.label).toContain(TEXT);
    await bob.choose(NO);
    expect(answered(engine.state)).toMatchObject([{ question: TEXT, answer: "no" }]);
  });

  it("a remote player types a question to the host", async () => {
    const state = start();
    const engine = new VtesEngine(state, testRegistry);
    const host = tableOf(engine);
    const session = new HostSession(host);
    const link = loopback();
    session.accept(link.host);
    const alice = new PeerTransport(link.peer, "Alice", "Alice");
    await settle();
    await alice.choose(ASK);
    await settle();
    await alice.choose(freeTextOptionId(alice.decision()!.freeText!, TEXT));
    expect(host.decision()!.seat).toBe("Bob");
    expect(host.decision()!.options[0]!.label).toContain(TEXT);
  });
});

describe("Monocle of Clarity — on screen", () => {
  const screen = (t: LocalTransport): string => render({
    cardTextPx: 15, seatFaces: {}, localSeat: null, ashOpen: null, canLeave: false, canChat: false,
    canModerate: true, moderation: null, chatColor: "#c9a227", chatSettingsOpen: false, emojiOpen: false,
    emojiCategory: "vtes", state: t.view(), dp: t.decision(), eventFilter: "", canUndo: false, canRewind: true,
    omniscient: false, selectedCard: null, handOrder: [], settingsOpen: false, autoPass: {}, aiSeats: {},
    thinking: false, waitingFor: null, notices: [], finished: null, aiDelayMs: 0, passTimeoutMs: 0,
    passClockMs: null, helpQuery: "", helpOpen: false, helpOpenSections: [],
  });

  it("draws the box beside the menu, and not for the one who answers", async () => {
    const t = tableOf(asking());
    expect(screen(t)).toContain('id="freetext"');
    expect(screen(t)).toContain('maxlength="200"');
    expect(screen(t)).toContain("question:pool");
    await t.choose(freeTextOptionId(t.decision()!.freeText!, TEXT));
    expect(screen(t)).not.toContain('id="freetext"');
  });

  it("shows another player's markup as text, in the buttons and in the log", async () => {
    const t = tableOf(asking());
    const evil = '<img src=x onerror="alert(1)">';
    await t.choose(freeTextOptionId(t.decision()!.freeText!, evil));
    expect(screen(t)).not.toContain("<img src=x");
    expect(screen(t)).toContain("&lt;img src=x");
    await t.choose(YES);
    const event = answered(t.view())[0]!;
    expect(narrate(event, t.view())!.text).toContain(evil);
    expect(screen(t)).not.toContain("<img src=x");
  });
});
