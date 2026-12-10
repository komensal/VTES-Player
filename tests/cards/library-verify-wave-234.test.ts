/**
 * Wave 234 — priority combat verification: Pursuit, Slam, Taste of Vitae
 * and Torn Signpost. Ruling assertions are derived from the official text.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};

const combat = (state: GameState): CombatFrame => {
  const frame = state.frames.find((f) => f.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat frame");
  return frame;
};

const named = (name: string, mode?: string) => (option: Option): boolean =>
  option.kind === "playCard" && option.name === name &&
  (mode === undefined || option.mode === mode);

const has = (engine: VtesEngine, name: string, mode?: string): boolean =>
  engine.decision()?.options.some(named(name, mode)) ?? false;

function attach(state: GameState, minion: string, id: string, name: string): void {
  const handler = testRegistry[name];
  if (!handler) throw new Error(`no registry handler for ${name}`);
  const permanent: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: handler.permanentStatics ?? {},
    tags: [name, ...(handler.permanentTags ?? [])],
  };
  find(state, minion).attached.push(permanent);
}

interface FightOptions {
  aliceHand?: Array<readonly [id: string, name: string]>;
  bobHand?: Array<readonly [id: string, name: string]>;
  v1?: Partial<MinionState>;
  w?: Partial<MinionState>;
  aliceAttachments?: Array<readonly [id: string, name: string]>;
}

/** Alice's V1 bleeds into Bob's W; stop at the combat's first window. */
function fight(options: FightOptions = {}): T {
  const state = threeSeatGame();
  const turn = state.frames.find((frame) => frame.kind === "turn");
  if (turn?.kind === "turn") turn.phase = "minion";
  Object.assign(find(state, "V1"), {
    blood: 8,
    capacity: 10,
    strength: 1,
    disciplines: {},
  }, options.v1);
  Object.assign(find(state, "W"), {
    blood: 8,
    capacity: 10,
    strength: 0,
    locked: false,
    disciplines: {},
  }, options.w);
  state.seats[0]!.hand = (options.aliceHand ?? []).map(([id, name]) => ({ id, name }));
  state.seats[1]!.hand = (options.bobHand ?? []).map(([id, name]) => ({ id, name }));
  for (const [id, name] of options.aliceAttachments ?? []) attach(state, "V1", id, name);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  for (let i = 0; i < 30 && !state.frames.some((frame) => frame.kind === "combat"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
  }
  if (!state.frames.some((frame) => frame.kind === "combat")) throw new Error("no combat");
  return { state, engine };
}

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 300,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice = prefer(dp) ??
      dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "strike:hand") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error("condition not reached");
}

/** Play the named card now and finish its as-played window. */
function take(engine: VtesEngine, state: GameState, name: string, mode?: string): string {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const option = dp.options.find(named(name, mode));
  if (!option || option.kind !== "playCard") {
    throw new Error(`option not offered: ${name}; got ${dp.options.map((o) => o.id).join(", ")}`);
  }
  engine.choose(option.id);
  until(engine, () => state.eventLog.some((event) =>
    event.type === "CardResolved" && event.cardId === option.card));
  return option.card;
}

const toEnd = (engine: VtesEngine): DecisionPoint =>
  until(engine, (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice");

const hits = (state: GameState, minion = "W") => state.eventLog.filter((event) =>
  event.type === "DamageInflicted" && event.minion === minion && event.source === "V1");

describe("Pursuit (101523)", () => {
  it("printed [cel]: maneuvers during determine range", () => {
    const { state, engine } = fight({
      aliceHand: [["pursuit", "Pursuit"]],
      v1: { disciplines: { cel: "basic" } },
    });
    until(engine, (dp) => dp.window === "combat.range" && dp.seat === "Alice");
    expect(has(engine, "Pursuit", "basic")).toBe(true);
    take(engine, state, "Pursuit", "basic");
    expect(state.eventLog.some((event) => event.type === "RangeSet" && event.range === "long")).toBe(true);
  });

  it("printed [CEL]: grants one limited additional strike after the first pair, never as the initial strike", () => {
    const { state, engine } = fight({
      aliceHand: [["p1", "Pursuit"], ["p2", "Pursuit"]],
      v1: { disciplines: { cel: "superior" } },
    });
    until(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(has(engine, "Pursuit", "superior")).toBe(false);
    until(engine, (dp) => dp.window === "combat.grantAdditionalStrikes" && dp.seat === "Alice");
    take(engine, state, "Pursuit", "superior");
    expect(combat(state).additionalStrikes.acting).toBe(1);
    expect(combat(state).usedLimitedAddl.acting).toBe(true);
    until(engine, (dp) => dp.window === "combat.grantAdditionalStrikes" && dp.seat === "Alice");
    // The printed (limited) reminder bars a second source this round.
    expect(has(engine, "Pursuit", "superior")).toBe(false);
    until(engine, (dp) => dp.window === "combat.press");
    expect(state.eventLog.filter((event) => event.type === "StrikeChosen" && event.minion === "V1")).toHaveLength(2);
  });
});

describe("Slam (101798)", () => {
  it("TOM 19960225: the +2 inherits the hand strike's aggravated property in one packet", () => {
    const { state, engine } = fight({
      aliceHand: [["claws", "Claws of the Dead"], ["slam", "Slam"]],
      v1: { disciplines: { pro: "basic", pot: "basic" } },
    });
    until(engine, (dp) => dp.options.some(named("Claws of the Dead", "basic")));
    take(engine, state, "Claws of the Dead", "basic");
    until(engine, (dp) => dp.options.some(named("Slam", "basic")));
    const before = find(state, "V1").blood;
    take(engine, state, "Slam", "basic");
    expect(find(state, "V1").blood).toBe(before - 1);
    until(engine, () => hits(state).length > 0);
    expect(hits(state)).toHaveLength(1);
    expect(hits(state)[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("LSJ 20021028: a barred strike cannot be played merely for its optional maneuver", () => {
    const run = (barred: boolean): { offered: boolean; credits: number } => {
      const { state, engine } = fight({
        aliceHand: [["slam", "Slam"]],
        v1: { disciplines: { pot: "superior" } },
      });
      if (barred) combat(state).noStrikeCards = { acting: true, opposing: false };
      until(engine, (dp) => dp.window === "combat.range" && dp.seat === "Alice");
      return {
        offered: has(engine, "Slam", "superior"),
        credits: combat(state).closeManeuvers.acting,
      };
    };
    expect(run(false)).toEqual({ offered: true, credits: 0 });
    expect(run(true)).toEqual({ offered: false, credits: 0 });
  });
});

describe("Taste of Vitae (101945)", () => {
  it("printed clauses: waits for end of round, pays damage loss only (not card cost), and allows only one copy", () => {
    const { state, engine } = fight({
      aliceHand: [["taste1", "Taste of Vitae"], ["taste2", "Taste of Vitae"]],
      bobHand: [["slam", "Slam"]],
      w: { disciplines: { pot: "basic" } },
    });
    let offeredEarly = false;
    until(
      engine,
      (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice",
      (dp) => {
        if (dp.window !== "combat.endOfRound" && dp.options.some(named("Taste of Vitae"))) offeredEarly = true;
        return dp.options.find(named("Slam", "basic"));
      },
    );
    expect(offeredEarly).toBe(false);
    expect(combat(state).bloodLostThisRound?.opposing).toBe(1);
    expect(find(state, "W").blood).toBe(6); // 1 paid for Slam + 1 mended
    const before = find(state, "V1").blood;
    take(engine, state, "Taste of Vitae");
    expect(state.eventLog.filter((event) => event.type === "BloodGained" && event.minion === "V1"))
      .toEqual([{ type: "BloodGained", minion: "V1", amount: 1 }]);
    expect(find(state, "V1").blood).toBe(before + 1);
    toEnd(engine);
    expect(has(engine, "Taste of Vitae")).toBe(false);
  });

  it("printed 'not usable by a vampire being burned or going to torpor': a torpid actor gets no offer", () => {
    const { state, engine } = fight({ aliceHand: [["taste", "Taste of Vitae"]] });
    let torpored = false;
    let sawEndOfRound = false;
    let offered = false;
    for (let i = 0; i < 300 && state.frames.some((frame) => frame.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "combat.press" && !torpored) {
        find(state, "V1").inTorpor = true;
        torpored = true;
      }
      if (dp.window === "combat.endOfRound") sawEndOfRound = true;
      if (dp.options.some(named("Taste of Vitae"))) offered = true;
      const choice = dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand") ?? dp.options[0];
      if (!choice) break;
      engine.choose(choice.id);
    }
    expect(torpored).toBe(true);
    expect(sawEndOfRound).toBe(true);
    expect(offered).toBe(false);
  });

  it("PIB 20121028: cannot be played against an ally, even one burned before end of round", () => {
    const live = fight({ aliceHand: [["taste", "Taste of Vitae"]], w: { kind: "ally" } });
    toEnd(live.engine);
    expect(has(live.engine, "Taste of Vitae")).toBe(false);

    const burned = fight({ aliceHand: [["taste", "Taste of Vitae"]], w: { kind: "ally" } });
    burned.engine.burnMinion("W");
    toEnd(burned.engine);
    expect(has(burned.engine, "Taste of Vitae")).toBe(false);
  });

  it("RTR 20001020 / LSJ 20001024 / RTR 20030519: is not offered during presses, then is offered after they are handled", () => {
    const { engine } = fight({ aliceHand: [["taste", "Taste of Vitae"]] });
    until(engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    expect(has(engine, "Taste of Vitae")).toBe(false);
    toEnd(engine);
    expect(has(engine, "Taste of Vitae")).toBe(true);
  });

  it("RTR 20001020 / LSJ 20001024 / RTR 20030519: remains playable when Majesty ends the round prematurely", () => {
    const { state, engine } = fight({
      aliceHand: [["majesty", "Majesty"], ["taste", "Taste of Vitae"]],
      v1: { disciplines: { pre: "basic" } },
    });
    until(engine, (dp) => dp.options.some(named("Majesty", "basic")));
    take(engine, state, "Majesty", "basic");
    toEnd(engine);
    expect(combat(state).endedPrematurely).toBe(true);
    expect(has(engine, "Taste of Vitae")).toBe(true);
  });

  it("LSJ 20021113 / ANK 20191219 / ANK 20180910-1: shares end-of-round impulses before or after Tracking and after Psyche!", () => {
    const board = () => fight({
      aliceHand: [["taste", "Taste of Vitae"], ["tracking", "Telepathic Tracking"], ["psyche", "Psyche!"]],
      v1: { disciplines: { aus: "superior", cel: "superior" } },
    });

    const before = board();
    toEnd(before.engine);
    take(before.engine, before.state, "Taste of Vitae");
    toEnd(before.engine);
    expect(has(before.engine, "Telepathic Tracking", "superior")).toBe(true);
    take(before.engine, before.state, "Telepathic Tracking", "superior");
    expect(combat(before.state).willContinue).toBe(true);

    const after = board();
    toEnd(after.engine);
    take(after.engine, after.state, "Telepathic Tracking", "superior");
    toEnd(after.engine);
    expect(has(after.engine, "Taste of Vitae")).toBe(true);

    const psyche = board();
    toEnd(psyche.engine);
    take(psyche.engine, psyche.state, "Psyche!", "superior");
    toEnd(psyche.engine);
    expect(combat(psyche.state).queuedFollowupCombat?.via).toBe("psyche");
    expect(has(psyche.engine, "Taste of Vitae")).toBe(true);
  });

  it("LSJ 20031201-2: can be played and resolves if the opposing vampire was burned", () => {
    const { state, engine } = fight({ aliceHand: [["taste", "Taste of Vitae"]] });
    engine.burnMinion("W");
    toEnd(engine);
    expect(has(engine, "Taste of Vitae")).toBe(true);
    take(engine, state, "Taste of Vitae");
    expect(state.eventLog.some((event) => event.type === "CardResolved" && event.cardId === "taste")).toBe(true);
  });
});

describe("Torn Signpost (101993)", () => {
  it("PIB 20130303: sets base strength, reducing Rock Cat from 3 to 2", () => {
    const run = (withSignpost: boolean): number => {
      const { state, engine } = fight({
        aliceHand: withSignpost ? [["signpost", "Torn Signpost"]] : [],
        v1: { name: "Rock Cat", kind: "ally", strength: 3, disciplines: { pot: "basic" } },
      });
      if (withSignpost) take(engine, state, "Torn Signpost", "basic");
      until(engine, () => hits(state).length > 0);
      const hit = hits(state)[0]!;
      return hit.type === "DamageInflicted" ? hit.amount : 0;
    };
    expect(run(false)).toBe(3);
    expect(run(true)).toBe(2);
  });

  it("LSJ 20100813: attached and combat-card +X strength effects add to the set base", () => {
    const { state, engine } = fight({
      aliceHand: [["signpost", "Torn Signpost"], ["form", "Form of the Wolf"]],
      aliceAttachments: [["depravity", "Depravity"]],
      v1: { disciplines: { pot: "basic", pro: "basic" } },
    });
    take(engine, state, "Torn Signpost", "basic");
    until(engine, (dp) => dp.options.some(named("Form of the Wolf", "basic")));
    take(engine, state, "Form of the Wolf", "basic");
    until(engine, () => hits(state).length > 0);
    // Set base 2 + Depravity 1 + Form of the Wolf 1.
    expect(hits(state)).toHaveLength(1);
    expect(hits(state)[0]).toMatchObject({ amount: 4 });
  });

  it("printed superior and timing: strength 3 lasts the whole combat and the card is only offered before range", () => {
    const { state, engine } = fight({
      aliceHand: [["signpost", "Torn Signpost"]],
      v1: { disciplines: { pot: "superior" } },
    });
    expect(combat(state).step).toBe("beforeRange");
    take(engine, state, "Torn Signpost", "superior");
    expect(state.eventLog.some((event) => event.type === "StrengthSet" && event.minion === "V1" && event.value === 3)).toBe(true);
    let offeredAfterBeforeRange = false;
    until(engine, (dp) => {
      if (dp.window !== "combat.beforeRange" && dp.options.some(named("Torn Signpost"))) offeredAfterBeforeRange = true;
      if (dp.window === "combat.press") {
        combat(state).presses.acting = 1;
        return true;
      }
      return false;
    });
    expect(offeredAfterBeforeRange).toBe(false);
    const continued = engine.decision()!.options.find((option) => option.id === "press:continue");
    expect(continued).toBeDefined();
    engine.choose(continued!.id);
    until(engine, (dp) => combat(state).round === 2 && dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(combat(state).strengthOverride.acting).toBe(3);
    engine.choose("strike:hand");
    until(engine, () => hits(state).length === 2);
    expect(hits(state).map((event) => event.type === "DamageInflicted" ? event.amount : 0)).toEqual([3, 3]);
  });
});
