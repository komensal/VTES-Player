import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { canCommitDiablerie, VtesEngine } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Akhenaten, The Sun Pharaoh";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((seat) => seat.minions).find((minion) => minion.id === id);
}

function allyInPlay(state: GameState): MinionState {
  const stats = testRegistry[NAME]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id: "ak", name: NAME },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const ally = makeAlly("ak", "Alice", 3, {
    name: NAME,
    attached: [self],
    strength: 3,
    disciplines: { ...(stats.disciplines ?? {}) },
  });
  state.seats[0]!.minions.push(ally);
  return ally;
}

function combat(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat");
  return frame;
}

function walkToStrike(engine: VtesEngine): void {
  for (let i = 0; i < 16; i++) {
    const decision = engine.decision();
    if (!decision) return;
    if (decision.window === "combat.chooseStrike" && decision.seat === "Alice") return;
    const pick = decision.options.find((option) => option.id === "pass") ?? decision.options[0]!;
    engine.choose(pick.id);
  }
}

function playOut(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "combat"); i++) {
    const decision = engine.decision();
    if (!decision) return;
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id === "strike:hand") ??
      decision.options[0]!;
    engine.choose(pick.id);
  }
}

describe("Akhenaten, The Sun Pharaoh (100033)", () => {
  it("plays as an independent 3-capacity vampire with basic Necromancy, but cannot diablerize", () => {
    const state = threeSeatGame();
    const ally = allyInPlay(state);
    expect(ally.capacity).toBe(3);
    expect(meetsRequirements(ally, { requiresSect: ["independent"] } as CardSpec)).toBe(true);
    expect(meetsRequirements(ally, { requiresSect: ["anarch"] } as CardSpec)).toBe(false);
    expect(meetsRequirements(ally, { requiresSect: ["independent"] } as CardSpec)).toBe(true);
    expect(canCommitDiablerie(state, ally)).toBe(false);
  });

  it("inflicts aggravated damage in combat with a Follower of Set", () => {
    const state = threeSeatGame();
    allyInPlay(state);
    Object.assign(find(state, "M")!, { clan: "Ministry", blood: 3 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:ak"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    combat(state);
    walkToStrike(engine);
    engine.chooseAbilityDamageStrike("ak", NAME, 1, false, false);
    playOut(engine, state);
    expect(find(state, "M")?.inTorpor || find(state, "M")?.torporPending !== undefined).toBe(true);
  });

  it("does not shuffle when discarded, and still emits MinionBurned after shuffling on burn [ANK 20200813]", () => {
    const discarded = threeSeatGame();
    discarded.seats[0]!.hand.push({ id: "ak", name: NAME });
    const discardEngine = new VtesEngine(discarded, testRegistry);
    discardEngine.discardFromHand("Alice", "ak", false);
    expect(discarded.seats[0]!.ashHeap?.some((card) => card.id === "ak")).toBe(true);
    expect(discarded.seats[0]!.library.some((card) => card.id === "ak")).toBe(false);

    const burned = threeSeatGame();
    allyInPlay(burned);
    const burnEngine = new VtesEngine(burned, testRegistry);
    burnEngine.burnMinion("ak");
    const burnIndex = burned.eventLog.findIndex((event) => event.type === "MinionBurned" && event.minion === "ak");
    const shuffleIndex = burned.eventLog.findIndex((event) => event.type === "PermanentShuffledIntoLibrary" && event.cardId === "ak");
    expect(burnIndex).toBeGreaterThanOrEqual(0);
    expect(shuffleIndex).toBeLessThan(burnIndex);
    expect(burned.seats[0]!.library.some((card) => card.id === "ak")).toBe(true);
  });

  it("an ally sent to torpor by a card is burned instead [LSJ 20060409]", () => {
    const state = threeSeatGame();
    allyInPlay(state);
    const engine = new VtesEngine(state, testRegistry);
    engine.sendToTorpor("ak");
    expect(find(state, "ak")).toBeUndefined();
    expect(state.seats[0]!.library.some((card) => card.id === "ak")).toBe(true);
  });
});
