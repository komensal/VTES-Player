/**
 * Wave 251 — priority block reactions: Cats' Guidance (100308),
 * Guard Dogs (100863) and Instinctive Reaction (100995).
 * Expectations come from the printed cards and the direct rulings printed by
 * rules:lookup, not from the current handlers.
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
} from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];
type ReactionName = "Cats' Guidance" | "Guard Dogs" | "Instinctive Reaction";

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame => {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
};
const combat = (state: GameState): CombatFrame => {
  const frame = state.frames.find((f) => f.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat frame");
  return frame;
};

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  limit = 400,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice = dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

const prefix = (text: string) => (option: Option): boolean => option.id.startsWith(text);

function reach(engine: VtesEngine, predicate: (option: Option) => boolean): Option {
  let found: Option | undefined;
  until(engine, (dp) => {
    found = dp.options.find(predicate);
    return found !== undefined;
  });
  return found!;
}

function playResolved(engine: VtesEngine, state: GameState, text: string): Option {
  const option = reach(engine, prefix(text));
  if (option.kind !== "playCard") throw new Error(`not a card: ${option.id}`);
  engine.choose(option.id);
  until(engine, () => state.eventLog.some((event) =>
    event.type === "CardResolved" && event.cardId === option.card));
  return option;
}

function stateA(engine: VtesEngine, state: GameState, seat: string): DecisionPoint {
  return until(engine, (dp) => dp.seat === seat && dp.window === "action.effects" && action(state).step === "A");
}

/**
 * Announce a bleed or hunt, declare M's block and play the reaction at its
 * printed point. Returns before the remaining impulses resolve the attempt,
 * so a test can still add stealth and make that attempt fail.
 */
function reactingBlock(
  name: ReactionName,
  mode: "basic" | "superior",
  actionKind: "bleed" | "hunt" = name === "Guard Dogs" ? "bleed" : "hunt",
  setup: (state: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 6,
    strength: 0,
    disciplines: { obf: "superior", pre: "superior", pro: "superior" },
  });
  Object.assign(find(state, "M"), {
    blood: 6,
    capacity: 7,
    strength: 0,
    locked: name === "Guard Dogs",
    disciplines: { ani: "superior", cel: "superior", for: "superior" },
  });
  state.seats[1]!.hand.push({ id: "reaction", name });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(actionKind === "bleed" ? "bleed:V1" : "hunt:V1");
  if (name === "Guard Dogs") {
    playResolved(engine, state, `play:${name}:${mode}:M:reaction`);
    engine.choose(reach(engine, prefix("block:M")).id);
  } else {
    engine.choose(reach(engine, prefix("block:M")).id);
    playResolved(engine, state, `play:${name}:${mode}:M:reaction`);
  }
  return { state, engine };
}

function intoCombat(t: T): CombatFrame {
  until(t.engine, () => t.state.frames.some((frame) => frame.kind === "combat"));
  return combat(t.state);
}

function noManeuverAfterFailedBlock(name: "Guard Dogs" | "Instinctive Reaction"): void {
  const t = reactingBlock(name, "superior", undefined, (state) => {
    state.seats[0]!.hand.push({ id: "crowds", name: "Lost in Crowds" });
  });
  playResolved(t.engine, t.state, "play:Lost in Crowds:superior");
  until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));
  expect(t.state.eventLog.some((event) => event.type === "CombatBegan")).toBe(false);
  expect(t.state.frames.some((frame) => frame.kind === "combat")).toBe(false);
  expect(ids(t.engine)).not.toContain("maneuver:credit");
}

function noManeuverInPsycheCombat(name: "Guard Dogs" | "Instinctive Reaction"): void {
  const t = reactingBlock(name, "superior", undefined, (state) => {
    state.seats[0]!.hand.push({ id: "majesty", name: "Majesty" });
    state.seats[1]!.hand.push({ id: "psyche", name: "Psyche!" });
  });
  expect(intoCombat(t).maneuverCredits.opposing).toBe(1);
  playResolved(t.engine, t.state, "play:Majesty:superior");
  playResolved(t.engine, t.state, "play:Psyche!:superior");
  until(t.engine, () => t.state.eventLog.filter((event) => event.type === "CombatBegan").length === 2);
  expect(combat(t.state).fromBlock).toBe(false);
  expect(combat(t.state).maneuverCredits.opposing).toBe(0);
  expect(ids(t.engine)).not.toContain("maneuver:credit");
}

/**
 * The original superior reaction remains in effect for a second BLOCK on the
 * same action. Sense the Savage Way wakes the locked blocker; Cats' Guidance
 * supplies only the extra intercept needed after Form of Mist, never a maneuver.
 */
function maneuverAgainAfterSecondBlock(name: "Guard Dogs" | "Instinctive Reaction"): void {
  const t = reactingBlock(name, "superior", undefined, (state) => {
    state.seats[0]!.hand.push({ id: "mist", name: "Form of Mist" });
    state.seats[1]!.hand.push(
      { id: "sense", name: "Sense the Savage Way" },
      { id: "cats", name: "Cats' Guidance" },
    );
  });
  expect(intoCombat(t).maneuverCredits.opposing).toBe(1);
  playResolved(t.engine, t.state, "play:Form of Mist:superior");
  playResolved(t.engine, t.state, "play:Sense the Savage Way:superior:M");
  playResolved(t.engine, t.state, "play:Cats' Guidance:superior:M:cats");
  until(t.engine, () => t.state.eventLog.filter((event) => event.type === "CombatBegan").length === 2);
  expect(combat(t.state).fromBlock).toBe(true);
  expect(combat(t.state).opposing).toBe("M");
  expect(combat(t.state).maneuverCredits.opposing).toBe(1);
}

// ---------------------------------------------------------------------------
// Cats' Guidance (100308)
// ---------------------------------------------------------------------------

describe("Cats' Guidance — printed modes and rulings", () => {
  it("printed [ani]/[ANI]: superior is +1 intercept; basic is not an intercept reaction", () => {
    const superior = reactingBlock("Cats' Guidance", "superior");
    expect(currentIntercept(superior.state, action(superior.state).actionId, "M")).toBe(1);
    expect(intoCombat(superior).maneuverCredits.opposing).toBe(0);
    expect(ids(superior.engine).some((id) => id.startsWith("play:Cats' Guidance:basic"))).toBe(false);
  });

  it("printed (negative): basic requires the vampire who actually blocked", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "M"), { locked: true, disciplines: { ani: "basic" } });
    state.seats[1]!.hand.push({ id: "cats", name: "Cats' Guidance" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let offered = false;
    for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      offered ||= dp.options.some((option) => option.id.startsWith("play:Cats' Guidance:basic:M"));
      const choice = dp.options.find((option) => option.id === "pass") ?? dp.options[0];
      if (!choice) break;
      engine.choose(choice.id);
    }
    expect(state.eventLog.some((event) => event.type === "CombatBegan")).toBe(false);
    expect(offered).toBe(false);
  });

  it("RTR 19980623 / LSJ 20040219 / ANK 20221130 (7256.100308): basic unlock waits for all block combats", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 0, disciplines: { pre: "superior" } });
    Object.assign(find(state, "M"), {
      blood: 5,
      strength: 0,
      disciplines: { ani: "superior", cel: "superior" },
    });
    state.seats[0]!.hand.push({ id: "majesty", name: "Majesty" });
    state.seats[1]!.hand.push(
      { id: "cats", name: "Cats' Guidance" },
      { id: "psyche", name: "Psyche!" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    intoCombat({ state, engine });
    expect(ids(engine).some((id) => id.startsWith("play:Cats' Guidance:basic"))).toBe(false);
    playResolved(engine, state, "play:Majesty:superior");
    playResolved(engine, state, "play:Psyche!:superior");
    until(engine, () => state.eventLog.filter((event) => event.type === "CombatBegan").length === 2);
    expect(state.eventLog.filter((event) => event.type === "CombatEnded")).toHaveLength(1);
    expect(ids(engine).some((id) => id.startsWith("play:Cats' Guidance:basic"))).toBe(false);
    until(engine, (dp) => dp.window === "action.afterResolution" && dp.seat === "Bob");
    expect(state.eventLog.filter((event) => event.type === "CombatEnded")).toHaveLength(2);
    const unlock = reach(engine, prefix("play:Cats' Guidance:basic:M"));
    engine.choose(unlock.id);
    until(engine, () => !find(state, "M").locked);
    expect(find(state, "M").locked).toBe(false);
  });

  it("RBK reaction-cards (7257.100308): a blocker in torpor cannot play the basic unlock", () => {
    // Same game twice, walked to Bob's after-resolution window. Freak Drive
    // keeps that window open for the table whether or not Cats is playable.
    const offeredAfterBlock = (inTorpor: boolean): boolean => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, strength: 0, disciplines: { for: "superior" } });
      Object.assign(find(state, "M"), { blood: 5, strength: 0, disciplines: { ani: "basic" } });
      state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
      state.seats[1]!.hand.push({ id: "cats", name: "Cats' Guidance" });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      engine.choose(reach(engine, prefix("block:M")).id);
      intoCombat({ state, engine });
      find(state, "M").inTorpor = inTorpor;
      let reached = false;
      let offered = false;
      for (let i = 0; i < 60 && state.frames.some((frame) => frame.kind === "action"); i++) {
        const dp = engine.decision()!;
        reached ||= dp.window === "action.afterResolution";
        offered ||= dp.options.some((o) => o.id.startsWith("play:Cats' Guidance:basic:M"));
        engine.choose((dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id === "strike:hand") ??
          dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
      }
      expect(reached).toBe(true);
      return offered;
    };
    expect(offeredAfterBlock(false)).toBe(true);
    expect(offeredAfterBlock(true)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Guard Dogs (100863)
// ---------------------------------------------------------------------------

describe("Guard Dogs — printed modes and rulings", () => {
  it("printed [ani]/[ANI]: both unlock; only superior grants the resulting-combat maneuver", () => {
    const basic = reactingBlock("Guard Dogs", "basic");
    expect(find(basic.state, "M").locked).toBe(false);
    expect(intoCombat(basic).maneuverCredits.opposing).toBe(0);
    until(basic.engine, (dp) => dp.window === "combat.range" && dp.seat === "Bob");
    expect(ids(basic.engine)).not.toContain("maneuver:credit");

    const superior = reactingBlock("Guard Dogs", "superior");
    expect(find(superior.state, "M").locked).toBe(false);
    expect(intoCombat(superior).maneuverCredits.opposing).toBe(1);
    const maneuver = reach(superior.engine, prefix("maneuver:credit"));
    const range = combat(superior.state).range;
    superior.engine.choose(maneuver.id);
    expect(combat(superior.state).range).not.toBe(range);
    expect(combat(superior.state).maneuverCredits.opposing).toBe(0);
  });

  it("printed (negative): requires a locked vampire and a bleed directed at that vampire's controller", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "M"), { locked: true, disciplines: { ani: "basic" } });
    Object.assign(find(state, "N"), { locked: true, disciplines: { ani: "basic" } });
    state.seats[1]!.hand.push({ id: "dogs-m", name: "Guard Dogs" });
    state.seats[2]!.hand.push({ id: "dogs-n", name: "Guard Dogs" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Guard Dogs:basic:M"))).toBe(true);
    stateA(engine, state, "Carol");
    expect(ids(engine).some((id) => id.startsWith("play:Guard Dogs:basic:N"))).toBe(false);

    const unlocked = threeSeatGame();
    Object.assign(find(unlocked, "M"), { locked: false, disciplines: { ani: "basic" } });
    unlocked.seats[1]!.hand.push({ id: "dogs", name: "Guard Dogs" });
    const ue = new VtesEngine(unlocked, testRegistry);
    ue.choose("bleed:V1");
    stateA(ue, unlocked, "Bob");
    expect(ids(ue).some((id) => id.startsWith("play:Guard Dogs"))).toBe(false);

    const hunt = threeSeatGame();
    Object.assign(find(hunt, "M"), { locked: true, disciplines: { ani: "basic" } });
    hunt.seats[1]!.hand.push({ id: "dogs", name: "Guard Dogs" });
    const he = new VtesEngine(hunt, testRegistry);
    he.choose("hunt:V1");
    stateA(he, hunt, "Bob");
    expect(ids(he).some((id) => id.startsWith("play:Guard Dogs"))).toBe(false);
  });

  it("LSJ 20010813 (7664.100863): no successful block means no maneuver", () => {
    noManeuverAfterFailedBlock("Guard Dogs");
  });

  it("LSJ 20010819-2 (7664.100863): the maneuver does not carry into a Psyche! follow-up", () => {
    noManeuverInPsycheCombat("Guard Dogs");
  });

  it("LSJ 20010814-2 (7665.100863): a second block after Form of Mist supplies the maneuver again", () => {
    maneuverAgainAfterSecondBlock("Guard Dogs");
  });
});

// ---------------------------------------------------------------------------
// Instinctive Reaction (100995)
// ---------------------------------------------------------------------------

describe("Instinctive Reaction — printed modes and rulings", () => {
  it("printed [ani]/[ANI]: both give +1 intercept; only superior grants a maneuver", () => {
    const basic = reactingBlock("Instinctive Reaction", "basic");
    expect(currentIntercept(basic.state, action(basic.state).actionId, "M")).toBe(1);
    expect(intoCombat(basic).maneuverCredits.opposing).toBe(0);
    until(basic.engine, (dp) => dp.window === "combat.range" && dp.seat === "Bob");
    expect(ids(basic.engine)).not.toContain("maneuver:credit");

    const superior = reactingBlock("Instinctive Reaction", "superior");
    expect(currentIntercept(superior.state, action(superior.state).actionId, "M")).toBe(1);
    expect(intoCombat(superior).maneuverCredits.opposing).toBe(1);
    const maneuver = reach(superior.engine, prefix("maneuver:credit"));
    const range = combat(superior.state).range;
    superior.engine.choose(maneuver.id);
    expect(combat(superior.state).range).not.toBe(range);
    expect(combat(superior.state).maneuverCredits.opposing).toBe(0);
  });

  it("printed (negative): a minion controlled by your predator must be acting", () => {
    // Carol's predator is Bob. In both games CAROL is the one blocking, at
    // 0 intercept against 1 stealth: the only difference is who acts. (With a
    // non-blocking Carol the card is absent whatever its condition says.)
    const offeredToBlockingCarol = (actingSeat: "Alice" | "Bob"): boolean => {
      const state = threeSeatGame();
      Object.assign(state.frames[0]!, { seat: actingSeat });
      Object.assign(find(state, "N"), { disciplines: { ani: "basic" } });
      state.seats[2]!.hand.push({ id: "ir-n", name: "Instinctive Reaction" });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose(reach(engine, prefix(actingSeat === "Alice" ? "hunt:V1" : "hunt:M")).id);
      engine.choose(reach(engine, prefix("block:N")).id);
      const dp = until(engine, (d) => d.seat === "Carol" && d.window !== "card.asPlayed");
      expect(action(state).actingSeat).toBe(actingSeat);
      expect(state.frames.find((f) => f.kind === "blockAttempt")).toMatchObject({ blocker: "N" });
      return dp.options.some((o) => o.id.startsWith("play:Instinctive Reaction:basic:N"));
    };
    expect(offeredToBlockingCarol("Bob")).toBe(true);
    expect(offeredToBlockingCarol("Alice")).toBe(false);
  });

  it("LSJ 20010813 (7778.100995): no successful block means no maneuver", () => {
    noManeuverAfterFailedBlock("Instinctive Reaction");
  });

  it("LSJ 20010819-2 (7778.100995): the maneuver does not carry into a Psyche! follow-up", () => {
    noManeuverInPsycheCombat("Instinctive Reaction");
  });

  it("LSJ 20010814-2 (7779.100995): a second block after Form of Mist supplies the maneuver again", () => {
    maneuverAgainAfterSecondBlock("Instinctive Reaction");
  });
});
