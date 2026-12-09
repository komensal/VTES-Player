import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(withGehenna = true) {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn");
  tf.phase = "discard";
  tf.discardActionsLeft = 1;
  if (withGehenna) {
    state.seats[1]!.permanents.push({
      card: { id: "other-gehenna", name: "Other Gehenna" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["event", "gehenna"],
    });
  }
  state.seats[0]!.hand.push({ id: "army", name: "Absimiliard's Army" });
  state.seats[0]!.library.push({ id: "library-ghoul", name: "Conditioning" });
  state.seats[1]!.library.push({ id: "bob-ghoul", name: "Deflection" });
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function playArmy(engine: VtesEngine, state: GameState): void {
  const play = engine.decision()!.options.find((option) => option.id.startsWith("play:Absimiliard's Army"));
  expect(play).toBeDefined();
  engine.choose(play!.id);
  for (let i = 0; i < 20 && state.frames.some((frame) => frame.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((option) => option.id === "pass")!.id);
  }
  expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "army")).toBe(true);
}

function unlock(state: GameState, seat: "Alice" | "Bob", turnNumber: number): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.turnNumber = turnNumber;
  tf.unlockAbilitiesDone = false;
}

describe("Absimiliard's Army (100011)", () => {
  it("requires another Gehenna only at play and delays replacement until an oust", () => {
    const { state, engine } = game(false);
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Absimiliard's Army"))).toBe(false);
    state.seats[1]!.permanents.push({
      card: { id: "other-gehenna", name: "Other Gehenna" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["event", "gehenna"],
    });
    playArmy(engine, state);
    expect(state.drawWhenCondition).toEqual([{ seat: "Alice", until: "anyMethuselahOusted" }]);
    state.seats[1]!.permanents = [];
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "army")).toBe(true);
  });

  it("creates one nameless, textless, non-unique ghoul per Methuselah per unlock without playing the card", () => {
    const { state, engine } = game();
    playArmy(engine, state);
    unlock(state, "Alice", 1);
    const option = "ability:Absimiliard's Army:army:ghoul:Alice";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    engine.choose(option);
    const ghoul = state.seats[0]!.minions.find((minion) => minion.id === "library-ghoul")!;
    expect(ghoul).toMatchObject({ name: "Ghoul", kind: "ally", blood: 2, strength: 2, bleedAmount: 1, nonUnique: true });
    expect(ghoul.attached[0]!.tags).toEqual(expect.arrayContaining(["ghoul", "nameless", "textless"]));
    expect(state.eventLog.some((event) => event.type === "CardPlayed" && event.cardId === "library-ghoul")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "ContestBegan" && event.cardId === "library-ghoul")).toBe(false);
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(false);

    unlock(state, "Bob", 2);
    const bobOption = "ability:Absimiliard's Army:army:ghoul:Bob";
    expect(engine.decision()!.options.some((candidate) => candidate.id === bobOption)).toBe(true);
    engine.choose(bobOption);
    expect(state.seats[1]!.minions.some((minion) => minion.id === "bob-ghoul" && minion.name === "Ghoul")).toBe(true);
  });

  it("LSJ 20090920: removes a burned ghoul from the game but still triggers the burn and Tension", () => {
    const { state, engine } = game();
    playArmy(engine, state);
    unlock(state, "Alice", 1);
    engine.choose("ability:Absimiliard's Army:army:ghoul:Alice");
    state.seats[0]!.permanents.push({
      card: { id: "tension", name: "Tension in the Ranks" },
      locked: false,
      usedThisPhase: false,
      statics: testRegistry["Tension in the Ranks"]!.permanentStatics!,
      tags: ["Tension in the Ranks"],
    });
    const before = state.seats[0]!.pool;
    engine.burnMinion("library-ghoul");
    engine.decision(); // Tension pays after the burn, at the settle boundary
    expect(state.seats[0]!.pool).toBe(before - 1);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === "library-ghoul")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionRemovedFromGame" && event.minion === "library-ghoul")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "library-ghoul") ?? false).toBe(false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === "library-ghoul")).toBe(false);
  });

  it("removes ghouls without burning when the event leaves play, and burns itself after an oust", () => {
    const { state, engine } = game();
    playArmy(engine, state);
    unlock(state, "Alice", 1);
    engine.choose("ability:Absimiliard's Army:army:ghoul:Alice");
    const before = state.seats[0]!.pool;
    engine.burnPermanent("army");
    expect(state.seats[0]!.pool).toBe(before);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === "library-ghoul")).toBe(false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === "library-ghoul")).toBe(false);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "army")).toBe(false);
    // Burning the event does NOT release the replacement [LSJ 20080805].
    expect(state.drawWhenCondition).toEqual([{ seat: "Alice", until: "anyMethuselahOusted" }]);
  });

  it("burns after any Methuselah is ousted and releases the delayed replacement", () => {
    const { state, engine } = game();
    playArmy(engine, state);
    expect(state.drawWhenCondition).toHaveLength(1);
    engine.emit({ type: "PoolBurned", seat: "Bob", amount: 10 });
    engine.decision();
    expect(state.seats[1]!.ousted).toBe(true);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "army")).toBe(false);
    expect(state.drawWhenCondition ?? []).toEqual([]);
  });
});

describe("Absimiliard's Army — named rulings", () => {
  function ghoulOnBoard() {
    const { state, engine } = game();
    playArmy(engine, state);
    unlock(state, "Alice", 1);
    engine.choose("ability:Absimiliard's Army:army:ghoul:Alice");
    return { state, engine, ghoul: state.seats[0]!.minions.find((m) => m.id === "library-ghoul")! };
  }
  it("LSJ 20040531: putting the top card in play as a ghoul is not playing the card", () => {
    const { state } = ghoulOnBoard();
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "library-ghoul")).toBe(false);
    expect(state.seats[0]!.library.some((c) => c.id === "library-ghoul")).toBe(false);
  });
  it("LSJ 20040623 / LSJ 20071003: the ghoul's name is the nameless one, not the card's, and it does not contest", () => {
    const { state, ghoul } = ghoulOnBoard();
    expect(ghoul.name).toBe("Ghoul");
    expect(ghoul.name).not.toBe("Conditioning");
    expect(state.eventLog.some((e) => e.type === "ContestBegan")).toBe(false);
  });
  it("ANK 20200203-2 / LSJ 20060515: ghouls are monsters, not mortal", () => {
    const { ghoul } = ghoulOnBoard();
    const tags = ghoul.attached[0]!.tags;
    expect(tags).toContain("ghoul");
    expect(tags).not.toContain("mortal");
  });
});
