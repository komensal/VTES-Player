import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function addWerewolf(state: GameState, id = "wolf"): MinionState {
  const wolf = makeAlly(id, "Alice", 3, { cannotActThisTurn: true });
  wolf.attached.push({
    card: { id, name: "Test Werewolf" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["werewolf"],
  });
  state.seats[0]!.minions.push(wolf);
  return wolf;
}

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { blood: 5, capacity: 7, locked: false });
  const wolf = addWerewolf(state);
  state.seats[0]!.hand.push({ id: "abom", name: "Abomination" });
  return { state, actor, wolf, engine: new VtesEngine(state, testRegistry) };
}

function resolveAction(engine: VtesEngine, state: GameState, option: string): void {
  engine.choose(option);
  for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "action" || frame.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((candidate) => candidate.id === "pass")!.id);
  }
}

describe("Abomination (100010)", () => {
  it("burns a same-turn werewolf and creates a unique Independent with transferred blood", () => {
    const { state, actor, wolf, engine } = game();
    const option = "play:Abomination:basic:V1:wolf:3:abom";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    resolveAction(engine, state, option);

    expect(state.seats[0]!.minions.some((minion) => minion.id === wolf.id)).toBe(false);
    expect(actor.blood).toBe(2);
    expect(state.seats[0]!.pool).toBe(9);
    const token = state.seats[0]!.minions.find((minion) => minion.id === "abom")!;
    expect(token).toMatchObject({
      kind: "vampire",
      controller: "Alice",
      blood: 3,
      capacity: 4,
      clan: "Abomination",
      sect: "independent",
      nonUnique: false,
    });
    expect(disciplinesOf(token).pro).toBe("superior");
    const self = token.attached.find((entry) => entry.card.id === "abom")!;
    expect(self.statics).toMatchObject({ additionalStrikesPerRound: 1, maneuverPerCombat: 1, strength: 1 });
    expect(token.attached.some((entry) => entry.card.id === "abom" && entry.tags.includes("vampire"))).toBe(true);
  });

  it("gets a mandatory additional strike, a maneuver and its own directed rush", () => {
    const { state, engine } = game();
    resolveAction(engine, state, "play:Abomination:basic:V1:wolf:3:abom");
    expect(engine.decision()!.options.some((option) => option.id === "act:Abomination:abom:M")).toBe(true);

    engine.choose("bleed:abom");
    for (let i = 0; i < 30 && !state.frames.some((frame) => frame.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((option) => option.id === "block:M") ??
        dp.options.find((option) => option.id === "pass");
      if (!pick) throw new Error(`no path to combat in ${dp.window}`);
      engine.choose(pick.id);
    }
    const cf = state.frames.find((frame) => frame.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    expect(cf.additionalStrikes.acting).toBe(1);
    expect(cf.usedLimitedAddl.acting).toBe(true);
    expect(cf.optionalAdditionalStrike?.acting ?? false).toBe(false);
    expect(cf.maneuverCredits.acting).toBe(1);
  });

  it("cannot be announced without a ready unlocked werewolf", () => {
    const { state, wolf, engine } = game();
    wolf.locked = true;
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Abomination:"))).toBe(false);
    wolf.locked = false;
    wolf.attached[0]!.tags = ["mortal"];
    expect(engine.decision()!.options.some((option) => option.id.startsWith("play:Abomination:"))).toBe(false);
  });
});
