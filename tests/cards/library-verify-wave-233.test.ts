/**
 * Wave 233 — priority combat verification: Decapitate, Disarm and Psyche!.
 * Ruling assertions are named after the official ruling, not after the code.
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

const has = (engine: VtesEngine, prefix: string): boolean =>
  engine.decision()?.options.some((option) => option.id.startsWith(prefix)) ?? false;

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
  aliceEquipment?: Array<readonly [id: string, name: string]>;
}

/** Alice's V1 bleeds into Bob's W; stop at the combat's first window. */
function fight(options: FightOptions = {}): T {
  const state = threeSeatGame();
  const turn = state.frames.find((frame) => frame.kind === "turn");
  if (turn?.kind === "turn") turn.phase = "minion";
  Object.assign(find(state, "V1"), {
    blood: 6,
    capacity: 10,
    strength: 1,
    disciplines: {},
  }, options.v1);
  Object.assign(find(state, "W"), {
    blood: 6,
    capacity: 10,
    strength: 0,
    locked: false,
    disciplines: {},
  }, options.w);
  state.seats[0]!.hand = (options.aliceHand ?? []).map(([id, name]) => ({ id, name }));
  state.seats[1]!.hand = (options.bobHand ?? []).map(([id, name]) => ({ id, name }));
  for (const [id, name] of options.aliceEquipment ?? []) attach(state, "V1", id, name);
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
  limit = 250,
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

function choose(engine: VtesEngine, predicate: (option: Option) => boolean): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const option = dp.options.find(predicate);
  if (!option) throw new Error(`option not offered: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(option.id);
}

const named = (name: string, mode?: string) => (option: Option): boolean =>
  option.kind === "playCard" && option.name === name && (mode === undefined || option.mode === mode);

describe("Decapitate (100511)", () => {
  it("basic: pays 2 blood and inflicts strength + 2 as one hand-strike packet", () => {
    const { state, engine } = fight({
      aliceHand: [["dec", "Decapitate"]],
      v1: { blood: 4, disciplines: { pot: "basic" } },
    });
    until(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(engine, named("Decapitate", "basic"));
    expect(find(state, "V1").blood).toBe(2);
    until(engine, () => state.eventLog.some((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1"));
    const hits = state.eventLog.filter((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: 3, aggravated: false });
  });

  it("basic: uses a damaging melee weapon's own strike and adds 2", () => {
    const { state, engine } = fight({
      aliceHand: [["dec", "Decapitate"]],
      aliceEquipment: [["cleaver", "Meat Cleaver"]],
      v1: { blood: 4, disciplines: { pot: "basic" } },
    });
    until(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(engine, (option) => option.kind === "playCard" && named("Decapitate", "basic")(option) && option.params["weapon"] === "cleaver");
    expect(find(state, "V1").blood).toBe(2);
    until(engine, () => state.eventLog.some((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1"));
    const hits = state.eventLog.filter((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1");
    expect(hits).toHaveLength(1);
    // Strength 1 + Meat Cleaver 1 + Decapitate 2.
    expect(hits[0]).toMatchObject({ amount: 4, aggravated: false });
  });

  it("TOM 19960225 / RTR 19970630: the +2 inherits the hand strike's aggravated property", () => {
    const { state, engine } = fight({
      aliceHand: [["claws", "Claws of the Dead"], ["dec", "Decapitate"]],
      v1: { disciplines: { pro: "basic", pot: "basic" } },
    });
    until(engine, (dp) => dp.options.some(named("Claws of the Dead", "basic")));
    choose(engine, named("Claws of the Dead", "basic"));
    until(engine, (dp) => dp.options.some(named("Decapitate", "basic")));
    choose(engine, named("Decapitate", "basic"));
    until(engine, () => state.eventLog.some((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1"));
    const hits = state.eventLog.filter((event) =>
      event.type === "DamageInflicted" && event.minion === "W" && event.source === "V1");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("RTR 19960221: Rowan Ring still deals no damage, but torpors and moves with the victim", () => {
    const { state, engine } = fight({
      aliceHand: [["dec", "Decapitate"]],
      aliceEquipment: [["ring", "Rowan Ring"]],
      v1: { blood: 4, disciplines: { pot: "basic" } },
    });
    until(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    choose(engine, (option) => option.kind === "playCard" && named("Decapitate", "basic")(option) && option.params["weapon"] === "ring");
    expect(find(state, "V1").blood).toBe(2);
    until(engine, () => find(state, "W").inTorpor);
    expect(state.eventLog.some((event) => event.type === "DamageInflicted" && event.minion === "W")).toBe(false);
    expect(find(state, "W").blood).toBe(6);
    expect(find(state, "W").attached.some((entry) => entry.card.id === "ring")).toBe(true);
    expect(find(state, "V1").attached.some((entry) => entry.card.id === "ring")).toBe(false);
  });

  it("RTR 20010711: Undead Persistence played first precludes superior Decapitate", () => {
    const { state, engine } = fight({
      aliceHand: [["dec", "Decapitate"]],
      bobHand: [["up", "Undead Persistence"]],
      v1: { strength: 3, disciplines: { pot: "superior" } },
      w: { blood: 1, capacity: 1, disciplines: { for: "basic" } },
    });
    let persistencePlayed = false;
    let decapitateOffered = false;
    until(
      engine,
      () => find(state, "W").inTorpor,
      (dp) => {
        if (dp.options.some(named("Decapitate", "superior"))) decapitateOffered = true;
        const persistence = dp.options.find(named("Undead Persistence", "basic"));
        if (persistence) {
          persistencePlayed = true;
          return persistence;
        }
        return undefined;
      },
    );
    expect(persistencePlayed).toBe(true);
    expect(decapitateOffered).toBe(false);
    expect((state.seats[1]!.ashHeap ?? []).some((card) => card.id === "W")).toBe(false);
  });
});

function armDisarmAtPress(state: GameState): void {
  combat(state).range = "close";
  combat(state).damageTakenThisRound = { acting: 0, opposing: 2 };
  combat(state).environmentalDamageTakenThisRound = { acting: 0, opposing: 0 };
}

function toDisarmWindow(engine: VtesEngine, state: GameState): DecisionPoint {
  let armed = false;
  return until(engine, (dp) => {
    if (!armed && dp.window === "combat.press") {
      armDisarmAtPress(state);
      armed = true;
    }
    return dp.window === "combat.endOfRound" && dp.seat === "Alice";
  });
}

describe("Disarm (100549)", () => {
  it("RTR 20030519: is not offered during presses, then is offered after they are handled", () => {
    const { state, engine } = fight({
      aliceHand: [["disarm", "Disarm"]],
      v1: { disciplines: { pot: "basic" } },
    });
    let pressChecked = false;
    until(engine, (dp) => {
      if (dp.window === "combat.press" && !pressChecked) {
        armDisarmAtPress(state);
        pressChecked = true;
        expect(dp.options.some(named("Disarm"))).toBe(false);
      }
      return dp.window === "combat.endOfRound" && dp.seat === "Alice";
    });
    expect(pressChecked).toBe(true);
    expect(has(engine, "play:Disarm:basic")).toBe(true);
  });

  it("RTR 20030519: remains playable when a strike ends the round prematurely", () => {
    const { state, engine } = fight({
      aliceHand: [["majesty", "Majesty"], ["disarm", "Disarm"]],
      v1: { disciplines: { pre: "basic", pot: "basic" } },
    });
    until(engine, (dp) => dp.options.some(named("Majesty", "basic")));
    armDisarmAtPress(state);
    choose(engine, named("Majesty", "basic"));
    until(engine, (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice");
    expect(combat(state).endedPrematurely).toBe(true);
    expect(has(engine, "play:Disarm:basic")).toBe(true);
  });

  function crowsCase(strength: number): boolean {
    const { engine } = fight({
      aliceHand: [["crows", "Carrion Crows"], ["disarm", "Disarm"]],
      v1: { strength, disciplines: { ani: "basic", pot: "basic" } },
      w: { blood: 8, strength: 1 },
    });
    until(engine, (dp) => dp.options.some(named("Carrion Crows", "basic")));
    choose(engine, named("Carrion Crows", "basic"));
    until(engine, (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice");
    return has(engine, "play:Disarm:basic");
  }

  it("LSJ 20010812: Carrion Crows counts on neither side, with a positive control", () => {
    // At strength 1 the raw totals are 2–1 only because of the Crows; the
    // combatants' own outputs are tied 1–1, so Disarm is illegal.
    expect(crowsCase(1)).toBe(false);
    // At strength 2 the vampire itself wins 2–1 even after removing the Crows.
    expect(crowsCase(2)).toBe(true);
  });

  it("LSJ 20100709: an early-ended round assumes default close range, not a range set to long", () => {
    const run = (range: "close" | "long"): boolean => {
      const { state, engine } = fight({
        aliceHand: [["alpha", "Alpha Glint"], ["disarm", "Disarm"]],
        v1: { disciplines: { ani: "superior", for: "superior", pot: "basic" } },
      });
      expect(combat(state).step).toBe("beforeRange");
      combat(state).range = range;
      combat(state).damageTakenThisRound = { acting: 0, opposing: 2 };
      choose(engine, named("Alpha Glint", "superior"));
      until(engine, (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice");
      return has(engine, "play:Disarm:basic");
    };
    expect(run("close")).toBe(true);
    expect(run("long")).toBe(false);
  });

  it.each([
    ["basic", -1],
    ["superior", -2],
  ] as const)("%s attaches the printed strength penalty", (level, penalty) => {
    const { state, engine } = fight({
      aliceHand: [["disarm", "Disarm"]],
      v1: { disciplines: { pot: level } },
    });
    toDisarmWindow(engine, state);
    choose(engine, named("Disarm", level));
    until(engine, () => find(state, "W").attached.some((entry) => entry.card.name === "Disarm"));
    const attached = find(state, "W").attached.find((entry) => entry.card.name === "Disarm")!;
    expect(attached.statics.strength).toBe(penalty);
    expect(find(state, "W").inTorpor).toBe(true);
  });

  it("printed 'only one Disarm': a second copy is not offered on the same vampire", () => {
    const { state, engine } = fight({
      aliceHand: [["second", "Disarm"]],
      v1: { disciplines: { pot: "basic" } },
    });
    attach(state, "W", "first", "Disarm");
    let offered = false;
    for (let i = 0; i < 200 && state.frames.some((frame) => frame.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some(named("Disarm"))) offered = true;
      const choice = dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand") ?? dp.options[0];
      if (!choice) break;
      engine.choose(choice.id);
    }
    expect(offered).toBe(false);
  });
});

describe("Disarm / Psyche! shared end-of-round impulses", () => {
  function board(): T {
    return fight({
      aliceHand: [["disarm", "Disarm"], ["psyche", "Psyche!"]],
      v1: { disciplines: { pot: "basic", cel: "superior" } },
    });
  }

  it("LSJ 20021113 / ANK 20191219 / ANK 20180910-1: either may be played first; Disarm remains legal after Psyche!", () => {
    const before = board();
    toDisarmWindow(before.engine, before.state);
    expect(has(before.engine, "play:Disarm:basic")).toBe(true);
    expect(has(before.engine, "play:Psyche!:superior")).toBe(true);
    choose(before.engine, named("Disarm", "basic"));
    until(before.engine, () => find(before.state, "W").inTorpor);
    expect(has(before.engine, "play:Psyche!:superior")).toBe(false);

    const after = board();
    toDisarmWindow(after.engine, after.state);
    choose(after.engine, named("Psyche!", "superior"));
    until(after.engine, (dp) => dp.window === "combat.endOfRound" && dp.seat === "Alice");
    expect(combat(after.state).queuedFollowupCombat?.via).toBe("psyche");
    expect(has(after.engine, "play:Disarm:basic")).toBe(true);
    choose(after.engine, named("Disarm", "basic"));
    until(after.engine, () => find(after.state, "W").inTorpor);
    expect(find(after.state, "W").attached.some((entry) => entry.card.name === "Disarm")).toBe(true);
  });
});

describe("Psyche! (101507)", () => {
  it("LSJ 20001122: Lucky Blow is replaced after the first combat and before the queued combat", () => {
    const { state, engine } = fight({
      aliceHand: [["lucky", "Lucky Blow"], ["psyche", "Psyche!"]],
      v1: { disciplines: { cel: "superior" } },
    });
    state.seats[0]!.library = [
      { id: "immediate", name: "Sermon of Caine" },
      { id: "delayed", name: "Sermon of Caine" },
    ];
    let luckyPlayed = false;
    let psychePlayed = false;
    for (let i = 0; i < 300; i++) {
      const began = state.eventLog.filter((event) => event.type === "CombatBegan").length;
      if (began >= 2) break;
      const dp = engine.decision();
      if (!dp) break;
      if (!luckyPlayed) {
        const lucky = dp.options.find(named("Lucky Blow", "basic"));
        if (lucky) {
          luckyPlayed = true;
          engine.choose(lucky.id);
          continue;
        }
      }
      if (luckyPlayed && !psychePlayed) {
        const psyche = dp.options.find(named("Psyche!", "superior"));
        if (psyche) {
          psychePlayed = true;
          engine.choose(psyche.id);
          continue;
        }
      }
      const choice = dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand") ?? dp.options[0];
      if (!choice) break;
      engine.choose(choice.id);
    }
    expect(luckyPlayed && psychePlayed).toBe(true);
    const ended = state.eventLog.findIndex((event) => event.type === "CombatEnded");
    const immediate = state.eventLog.findIndex((event) => event.type === "CardDrawn" && event.cardId === "immediate");
    const delayed = state.eventLog.findIndex((event) => event.type === "CardDrawn" && event.cardId === "delayed");
    const secondBegan = state.eventLog.findIndex((event, index) => event.type === "CombatBegan" && index > ended);
    expect(ended).toBeGreaterThanOrEqual(0);
    // Psyche! itself replaces normally at once; only Lucky Blow waits.
    expect(immediate).toBeGreaterThanOrEqual(0);
    expect(immediate).toBeLessThan(ended);
    expect(delayed).toBeGreaterThan(ended);
    expect(secondBegan).toBeGreaterThan(delayed);
    expect(state.seats[0]!.hand.some((card) => card.id === "delayed")).toBe(true);
  });
});
