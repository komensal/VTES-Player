import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(cardInHand = true) {
  const state = threeSeatGame();
  const vampire = state.seats[0]!.minions[0]!;
  vampire.disciplines = { dem: "basic" };
  if (cardInHand) state.seats[0]!.hand.push({ id: "atf", name: "Abandoning the Flesh" });
  return { state, vampire, engine: new VtesEngine(state, testRegistry) };
}

function settleCards(engine: VtesEngine, state: GameState, take: boolean): void {
  for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "minionBurn" || frame.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    const play = take ? dp.options.find((option) => option.id.startsWith("play:Abandoning the Flesh")) : undefined;
    const pick = play ?? dp.options.find((option) => option.id === "pass");
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((option) => option.id)}`);
    engine.choose(pick.id);
  }
}

describe("Abandoning the Flesh (100005)", () => {
  it("removes the vampire instead of burning and puts the card in play", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id);
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionBurned")).toBe(false);
    settleCards(engine, state, true);

    expect(state.seats[0]!.minions.some((minion) => minion.id === vampire.id)).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionRemovedFromGame" && event.minion === vampire.id)).toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === vampire.id)).toBe(false);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "atf")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "atf") ?? false).toBe(false);
  });

  it("burns normally when the replacement is declined", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id);
    settleCards(engine, state, false);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === vampire.id)).toBe(true);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "atf")).toBe(false);
  });

  it("offers no replacement without Dementation", () => {
    const { state, vampire, engine } = game();
    vampire.disciplines = {};
    engine.burnMinion(vampire.id);
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === vampire.id)).toBe(true);
  });

  it("LSJ 20070417: does not replace a blood-hunt burn", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id, "bloodHunt");
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === vampire.id)).toBe(true);
    expect(state.seats[0]!.permanents).toHaveLength(0);
  });

  it("cancels diablerie before DiablerieCommitted and removes the victim", () => {
    const { state, engine } = game(false);
    const diablerist = state.seats[0]!.minions[0]!;
    Object.assign(diablerist, { capacity: 6, blood: 4, locked: false });
    const victim = state.seats[1]!.minions.find((minion) => minion.id === "W")!;
    Object.assign(victim, { inTorpor: true, blood: 1, capacity: 3, disciplines: { dem: "basic" } });
    state.seats[1]!.hand.push({ id: "atf", name: "Abandoning the Flesh" });
    engine.choose("diablerize:V1:W");
    for (let i = 0; i < 30 && !state.frames.some((frame) => frame.kind === "minionBurn"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "DiablerieCommitted")).toBe(false);
    settleCards(engine, state, true);

    expect(state.eventLog.some((event) => event.type === "DiablerieCommitted")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "BloodHuntCalled")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === victim.id)).toBe(false);
    expect(state.seats[1]!.permanents.some((entry) => entry.card.id === "atf")).toBe(true);
  });

  it("ANK 20231124 / LSJ 19970718: locks the permanent for +1 bleed only before action resolution", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id);
    settleCards(engine, state, true);
    const bleeder = makeMinion("V2", "Alice", { disciplines: { dem: "basic" }, blood: 2 });
    state.seats[0]!.minions.push(bleeder);
    engine.choose("bleed:V2");
    const ability = "ability:Abandoning the Flesh:atf:bleed";
    for (let i = 0; i < 10 && !engine.decision()!.options.some((option) => option.id === ability); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    expect(engine.decision()!.options.some((option) => option.id === ability)).toBe(true);
    engine.choose(ability);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    expect(state.seats[1]!.pool).toBe(8);
    expect(state.seats[0]!.permanents.find((entry) => entry.card.id === "atf")!.locked).toBe(true);
    expect(state.seats[0]!.permanents.find((entry) => entry.card.id === "atf")!.statics).toEqual({});
  });

  it("does not offer a second copy while one is already in play", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id);
    settleCards(engine, state, true);
    const second = makeMinion("V2", "Alice", { disciplines: { dem: "basic" } });
    state.seats[0]!.minions.push(second);
    state.seats[0]!.hand.push({ id: "atf2", name: "Abandoning the Flesh" });
    engine.burnMinion(second.id);
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === second.id)).toBe(true);
  });

  it("ANK 20231124 / LSJ 19970718 (negative): after action resolution begins the +1 bleed is not offered", () => {
    const { state, vampire, engine } = game();
    engine.burnMinion(vampire.id);
    settleCards(engine, state, true);
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { dem: "basic" }, blood: 2 }));
    engine.choose("bleed:V2");
    const ability = "ability:Abandoning the Flesh:atf:bleed";
    let late = 0;
    for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const af = state.frames.find((frame) => frame.kind === "action");
      const dp = engine.decision()!;
      if (af?.kind === "action" && af.step !== "A" && af.step !== "C") {
        late++;
        expect(dp.options.some((option) => option.id === ability)).toBe(false);
      }
      engine.choose(dp.options.find((option) => option.id === "pass")!.id);
    }
    expect(late).toBeGreaterThan(0);
  });

  it("LSJ 20021010: does not trigger Soul Gem of Etrius, which only reacts to a burn", () => {
    const { state, vampire, engine } = game();
    state.seats[0]!.crypt = [makeMinion("heir", "Alice", { name: "Heir", capacity: 3 })];
    vampire.attached.push({ card: { id: "gem", name: "Soul Gem of Etrius" }, locked: false, usedThisPhase: false, statics: { notTakenInDiablerie: true }, tags: [] });
    engine.burnMinion(vampire.id);
    settleCards(engine, state, true);
    expect(state.seats[0]!.minions.some((minion) => minion.id === "heir")).toBe(false);
    expect(state.seats[0]!.uncontrolled.some((u) => u.card.id === "heir")).toBe(false);
    expect(state.seats[0]!.crypt.some((card) => card.id === "heir")).toBe(true);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "atf")).toBe(true);
  });

  it("control: a plain burn with Soul Gem does bring in the heir", () => {
    const { state, vampire, engine } = game();
    state.seats[0]!.crypt = [makeMinion("heir", "Alice", { name: "Heir", capacity: 3 })];
    vampire.attached.push({ card: { id: "gem", name: "Soul Gem of Etrius" }, locked: false, usedThisPhase: false, statics: { notTakenInDiablerie: true }, tags: [] });
    engine.burnMinion(vampire.id);
    settleCards(engine, state, false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === "heir")).toBe(true);
  });

  it("is usable by a vampire in torpor", () => {
    const { state, vampire, engine } = game();
    Object.assign(vampire, { inTorpor: true, locked: true, blood: 0 });
    engine.burnMinion(vampire.id);
    expect(state.frames.some((frame) => frame.kind === "minionBurn")).toBe(true);
    settleCards(engine, state, true);
    expect(state.seats[0]!.minions.some((minion) => minion.id === vampire.id)).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionRemovedFromGame" && event.minion === vampire.id)).toBe(true);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "atf")).toBe(true);
  });
});
