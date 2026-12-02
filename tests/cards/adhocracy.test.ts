import { describe, expect, it } from "vitest";
import type { GameState, ReferendumFrame } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Adhocracy";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, {
    sect: "anarch",
    blood: 4,
    disciplines: { ani: "basic", chi: "basic", pot: "basic" },
  });
  state.seats[0]!.hand.push({ id: "ad", name: CARD });
  const engine = new VtesEngine(state, testRegistry);
  return { state, actor, engine };
}

function announceBleed(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function settleModifier(engine: VtesEngine, option: string): void {
  runTrace(engine, [
    ["Alice", option],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
  ]);
}

function referendum(state: GameState): ReferendumFrame {
  const frame = state.frames.find((candidate) => candidate.kind === "referendum");
  if (frame?.kind !== "referendum") throw new Error("no referendum");
  return frame;
}

function announceDomainChallenge(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "play:Domain Challenge:basic:V1:dc"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

describe("Adhocracy (100022)", () => {
  it("[ani] gives +1 bleed only during a bleed and consumes the limited source", () => {
    const { state, engine } = game();
    state.seats[0]!.hand.push({ id: "ad2", name: CARD });
    announceBleed(engine);
    expect(engine.decision()!.options.some((option) => option.id === "play:Adhocracy:basic:V1:bleed:ad")).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id.includes("Adhocracy:basic:V1:votes"))).toBe(false);
    settleModifier(engine, "play:Adhocracy:basic:V1:bleed:ad");
    const action = state.frames.find((frame) => frame.kind === "action");
    if (action?.kind !== "action") throw new Error("no action");
    expect(currentBleed(state, action)).toBe(2);
    expect(engine.decision()!.options.some((option) => option.id === "play:Adhocracy:basic:V1:bleed:ad2")).toBe(false);
    expect(state.eventLog.filter((event) => event.type === "CardPlayed" && event.cardId === "ad").at(-1))
      .toMatchObject({ discipline: "ani" });
  });

  it("[pot] gives no bleed bonus, but gives +1 strength only in the combat caused by a block", () => {
    const { state, engine } = game();
    announceBleed(engine);
    settleModifier(engine, "play:Adhocracy:basic:V1:strength:ad");
    const action = state.frames.find((frame) => frame.kind === "action");
    if (action?.kind !== "action") throw new Error("no action");
    expect(currentBleed(state, action)).toBe(1);
    runTrace(engine, [
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const combat = state.frames.find((frame) => frame.kind === "combat");
    if (combat?.kind !== "combat") throw new Error("no combat");
    expect(combat.strengthBonus.acting).toBe(1);
    expect(state.eventLog.filter((event) => event.type === "CardPlayed" && event.cardId === "ad").at(-1))
      .toMatchObject({ discipline: "pot" });
  });

  it("[chi] grants exactly 3 votes during polling", () => {
    const { state, engine } = game();
    state.seats[0]!.hand.push({ id: "dc", name: "Domain Challenge" });
    announceDomainChallenge(engine);
    const option = "play:Adhocracy:basic:V1:votes:ad";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    runTrace(engine, [
      ["Alice", option],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(referendum(state).minionVoteGrants?.V1).toEqual({ any: 3, for: 0, against: 0 });
    runTrace(engine, [
      ["Alice", "vote:V1:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.filter((event) => event.type === "ReferendumResolved").at(-1))
      .toMatchObject({ passed: true, votesFor: 3 });
    expect(state.eventLog.filter((event) => event.type === "CardPlayed" && event.cardId === "ad").at(-1))
      .toMatchObject({ discipline: "chi" });
  });

  it("[chi] is not usable during an automatically passing referendum [PIB 20150105] [LSJ 19980107]", () => {
    const { state, engine } = game();
    state.seats[0]!.hand.push({ id: "dc", name: "Domain Challenge" });
    announceDomainChallenge(engine);
    const card = state.seats[0]!.hand.find((candidate) => candidate.id === "ad")!;
    const ctx = {
      state,
      seat: "Alice" as const,
      turnSeat: "Alice" as const,
      window: "referendum.polling" as const,
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: referendum(state),
      registry: testRegistry,
    };
    expect(testRegistry[CARD]!.options!(card, ctx).some((option) => option.id.includes(":votes:"))).toBe(true);
    ctx.referendum.autoPass = true;
    expect(testRegistry[CARD]!.options!(card, ctx).some((option) => option.id.includes(":votes:"))).toBe(false);
  });

  it("requires an Anarch and offers only modes whose discipline the actor has", () => {
    const { actor, engine } = game();
    actor.disciplines = { ani: "basic" };
    announceBleed(engine);
    expect(engine.decision()!.options.some((option) => option.id.includes("Adhocracy:basic:V1:bleed"))).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id.includes("Adhocracy:basic:V1:strength"))).toBe(false);
    actor.sect = "camarilla";
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Adhocracy"))).toBe(false);
  });
});
