import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentIntercept, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function addCarlton(state: GameState, controller: "Alice" | "Bob"): MinionState {
  const stats = testRegistry["Carlton Van Wyk"]!.allyEntry!(null);
  const carlton = makeAlly("carlton", controller, stats.life, {
    strength: stats.strength,
    bleedAmount: stats.bleed,
  });
  carlton.attached.push({
    card: { id: carlton.id, name: "Carlton Van Wyk" },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  });
  state.seats.find((seat) => seat.id === controller)!.minions.push(carlton);
  return carlton;
}

function enterCombat(state: GameState, engine: VtesEngine): void {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision()!;
    if (state.frames.some((frame) => frame.kind === "combat")) return;
    const block = dp.options.find((option) => option.id === "block:carlton");
    const pick = block ?? dp.options.find((option) => option.id === "pass");
    if (!pick) throw new Error(`no path to combat in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error("no combat");
}

function driveTo(engine: VtesEngine, predicate: () => boolean): void {
  for (let i = 0; i < 80 && !predicate(); i++) {
    const dp = engine.decision()!;
    const pick = dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "strike:hand");
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((option) => option.id)}`);
    engine.choose(pick.id);
  }
  expect(predicate()).toBe(true);
}

describe("Carlton Van Wyk (100298)", () => {
  it("gets +1 intercept only against vampires", () => {
    for (const [kind, expected] of [["vampire", 1], ["ally", 0]] as const) {
      const state = threeSeatGame();
      const actor = state.seats[0]!.minions[0]!;
      actor.kind = kind;
      addCarlton(state, "Bob");
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      const af = state.frames.find((frame) => frame.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      expect(currentIntercept(state, af.actionId, "carlton")).toBe(expected);
    }
  });

  it("strikes for 1R damage", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.blood = 5;
    addCarlton(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    enterCombat(state, engine);
    driveTo(engine, () => engine.decision()?.options.some((option) =>
      option.id === "ability:Carlton Van Wyk:carlton:strike") === true);
    engine.choose("ability:Carlton Van Wyk:carlton:strike");
    driveTo(engine, () => state.eventLog.some((event) =>
      event.type === "DamageInflicted" && event.minion === "V1"));
    const damage = state.eventLog.find((event) => event.type === "DamageInflicted" && event.minion === "V1");
    expect(damage).toMatchObject({ amount: 1, aggravated: false });
  });

  it("offers dodge only once each combat", () => {
    const state = threeSeatGame();
    addCarlton(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    enterCombat(state, engine);
    driveTo(engine, () => engine.decision()?.options.some((option) =>
      option.id === "ability:Carlton Van Wyk:carlton:dodge") === true);
    engine.choose("ability:Carlton Van Wyk:carlton:dodge");
    const cf = state.frames.find((frame) => frame.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    expect(cf.strikes.opposing).toMatchObject({ dodge: true, damage: 0 });
    expect(cf.usedThisCombat).toContain("carlton");

    // Force another declaration in the same combat: the damage strike stays
    // legal, but the once-per-combat dodge cannot be selected again.
    cf.step = "chooseStrike";
    cf.strikes.acting = null;
    cf.strikes.opposing = null;
    engine.choose("strike:hand");
    const dp = engine.decision()!;
    expect(dp).toMatchObject({ seat: "Bob", window: "combat.chooseStrike" });
    expect(dp.options.some((option) => option.id === "ability:Carlton Van Wyk:carlton:dodge")).toBe(false);
    expect(dp.options.some((option) => option.id === "ability:Carlton Van Wyk:carlton:strike")).toBe(true);
  });

  it("ANK 20180517: burns a vampire who diablerized since the controller's last turn, without spending the discard action (recruitment does not suppress it)", () => {
    const state = threeSeatGame();
    const carlton = addCarlton(state, "Alice");
    // Recruitment does not suppress this non-action ability [ANK 20180517].
    carlton.cannotActThisTurn = true;
    const target = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
    target.lastDiablerieTurn = 1;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    const option = "ability:Carlton Van Wyk:carlton:burn:M";
    expect(engine.decision()!.options.some((candidate) => candidate.id === option)).toBe(true);
    engine.choose(option);

    expect(state.seats[1]!.minions.some((minion) => minion.id === target.id)).toBe(false);
    expect(state.seats[0]!.minions.some((minion) => minion.id === carlton.id)).toBe(false);
    // rules-judge opus SURE: a free "during your discard phase" ability, not a discard phase action.
    expect(tf.discardActionsLeft).toBe(1);
  });

  it("offers no discard burn without a qualifying diablerie and spends nothing", () => {
    const state = threeSeatGame();
    addCarlton(state, "Alice");
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((option) =>
      option.id.startsWith("ability:Carlton Van Wyk:carlton:burn:"))).toBe(false);
    expect(tf.discardActionsLeft).toBe(1);
  });

  it("LSJ 20020429: 'since your last turn' = between the end of your last turn and now — your last turn does not qualify, the current one does", () => {
    const offered = (diablerieTurn: number): boolean => {
      const state = threeSeatGame();
      addCarlton(state, "Alice");
      state.seats[0]!.lastTurnEnded = 1;
      state.seats[1]!.minions.find((minion) => minion.id === "M")!.lastDiablerieTurn = diablerieTurn;
      const tf = state.frames[0]!;
      if (tf.kind !== "turn") throw new Error("no turn");
      tf.turnNumber = 4;
      tf.phase = "discard";
      tf.discardActionsLeft = 1;
      const engine = new VtesEngine(state, testRegistry);
      return engine.decision()!.options.some((o) => o.id === "ability:Carlton Van Wyk:carlton:burn:M");
    };
    expect(offered(1)).toBe(false); // the controller's last turn (ended at 1): does not qualify
    expect(offered(2)).toBe(true); // another Methuselah's turn since then
    expect(offered(4)).toBe(true); // the current turn qualifies
  });
});

describe("Carlton Van Wyk (100298) — discard-phase action budget (wave 394)", () => {
  const burnOffered = (actionsLeft: number): boolean => {
    const state = threeSeatGame();
    addCarlton(state, "Alice");
    state.seats[1]!.minions.find((minion) => minion.id === "M")!.lastDiablerieTurn = 1;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = actionsLeft;
    const engine = new VtesEngine(state, testRegistry);
    return engine.decision()!.options.some((option) => option.id === "ability:Carlton Van Wyk:carlton:burn:M");
  };

  it("printed text: 'During your discard phase, you can burn Carlton' is free — still offered after the discard action is spent", () => {
    expect(burnOffered(1)).toBe(true); // positive control: same fixture
    expect(burnOffered(0)).toBe(true);
  });
});
