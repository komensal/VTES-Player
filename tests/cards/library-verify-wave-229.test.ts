/**
 * Wave 229 — Society of Leopold's complete attachment/upkeep/action text,
 * Show of Force's optional strength, and the priority Presence action family.
 */

import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentBleed, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import {
  makeAlly,
  makeMinion,
  runTrace,
  testRegistry,
  threeSeatGame,
  type TraceStep,
} from "../engine/fixtures.ts";

const passAll: TraceStep[] = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
}

function minion(state: GameState, id: string) {
  const found = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!found) throw new Error(`no minion ${id}`);
  return found;
}

function action(state: GameState): ActionFrame {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
}

function entry(id: string, name: string, controller?: string): PermanentInPlay {
  return {
    card: { id, name },
    ...(controller ? { controller, owner: controller } : {}),
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [name],
  };
}

function masterGame(name: string): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn frame");
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  seatOf(state, "Alice").hand.push({ id: "played", name });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function actionGame(name: string, disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  const actor = minion(state, "V1");
  Object.assign(actor, { disciplines, blood: 4 });
  seatOf(state, "Alice").hand.push({ id: "played", name });
  return { state, engine: new VtesEngine(state, testRegistry), actor };
}

/** Card as-played, announcement, A and C: an unopposed action resolves. */
function resolvePlayedAction(engine: VtesEngine, play: string): void {
  runTrace(engine, [["Alice", play], ...passAll, ...passAll, ...passAll, ...passAll]);
}

/** A Show of Force bleed blocked by M, through the block attempt. */
function showOfForceBeforeRange(mode: "basic" | "superior" = "superior") {
  const fixture = actionGame("Show of Force", { pot: mode, pre: mode });
  runTrace(fixture.engine, [
    ["Alice", `play:Show of Force:${mode}`],
    ...passAll,
    ...passAll,
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ...passAll,
  ]);
  return fixture;
}

function societyUnlock(blood: number, unlocking = "Bob") {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn frame");
  Object.assign(turn, {
    seat: unlocking,
    phase: "unlock",
    unlockDone: false,
    edgeDone: true,
    unlockAbilitiesDone: false,
    unlockOthersDone: [],
  });
  const bearer = minion(state, "M");
  bearer.inTorpor = true;
  bearer.blood = blood;
  bearer.attached.push(entry("sol", "Society of Leopold", "Alice"));
  return { state, engine: new VtesEngine(state, testRegistry), bearer };
}

describe("Society of Leopold (101822)", () => {
  it("attaches to any vampire, including a torpid vampire of another Methuselah, but not an ally", () => {
    const { state, engine } = masterGame("Society of Leopold");
    minion(state, "M").inTorpor = true;
    seatOf(state, "Alice").minions.push(makeAlly("A1", "Alice", 2));
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("play:Society of Leopold:-:M:played");
    expect(ids).toContain("play:Society of Leopold:-:N:played");
    expect(ids.some((id) => id.includes(":A1:"))).toBe(false);

    runTrace(engine, [["Alice", "play:Society of Leopold:-:M:played"], ...passAll]);
    const attached = minion(state, "M").attached.find((p) => p.card.id === "played");
    expect(attached).toBeDefined();
    expect(attached!.controller).toBe("Alice");
  });

  it("makes the bearer's controller order and answer mandatory upkeep, burning 1 blood by choice", () => {
    const { state, engine, bearer } = societyUnlock(2);
    const first = engine.decision()!;
    expect(first.seat).toBe("Bob");
    expect(first.options.some((o) => o.id === "unlockEffect:sol:upkeep")).toBe(true);
    expect(first.options.some((o) => o.id === "pass")).toBe(false);

    engine.choose("unlockEffect:sol:upkeep");
    const choice = engine.decision()!;
    expect(choice).toMatchObject({ seat: "Bob", window: "choice" });
    expect(choice.options.some((o) => o.id.endsWith(":upkeep:pay"))).toBe(true);
    expect(choice.options.some((o) => o.id.endsWith(":upkeep:burn"))).toBe(true);
    expect(choice.options.some((o) => o.id === "pass")).toBe(false);
    engine.choose("choice:Society of Leopold:sol:upkeep:pay");
    expect(bearer.blood).toBe(1);
    expect(seatOf(state, "Bob").minions.some((m) => m.id === "M")).toBe(true);
    expect(bearer.attached.some((p) => p.card.id === "sol")).toBe(true);
  });

  it("offers only burning the vampire when its blood is empty, including in torpor", () => {
    const { state, engine } = societyUnlock(0);
    engine.choose("unlockEffect:sol:upkeep");
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((id) => id.endsWith(":upkeep:pay"))).toBe(false);
    expect(ids).toContain("choice:Society of Leopold:sol:upkeep:burn");
    engine.choose("choice:Society of Leopold:sol:upkeep:burn");
    expect(seatOf(state, "Bob").minions.some((m) => m.id === "M")).toBe(false);
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "sol")).toBe(true);
  });

  it("does not trigger during anybody except the bearer's controller's unlock phase", () => {
    const { engine } = societyUnlock(2, "Alice");
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.some((o) => o.id === "unlockEffect:sol:upkeep")).toBe(false);
    expect(dp.options.some((o) => o.id === "pass")).toBe(true);
  });

  it("grants the bearer a +1 stealth directed relocation action to another vampire, even in torpor", () => {
    const state = threeSeatGame();
    const actor = minion(state, "V1");
    actor.attached.push(entry("sol", "Society of Leopold", "Alice"));
    minion(state, "M").inTorpor = true;
    seatOf(state, "Alice").minions.push(makeAlly("A1", "Alice", 2));
    const engine = new VtesEngine(state, testRegistry);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("act:Society of Leopold:sol:M:V1");
    expect(ids).toContain("act:Society of Leopold:sol:N:V1");
    expect(ids.some((id) => id.endsWith(":V1:V1"))).toBe(false);
    expect(ids.some((id) => id.includes(":A1:"))).toBe(false);

    engine.choose("act:Society of Leopold:sol:M:V1");
    expect(actor.locked).toBe(true);
    const af = action(state);
    expect(af).toMatchObject({ directed: true, target: "Bob", targetMinion: "M" });
    expect(currentStealth(state, af.actionId)).toBe(1);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) throw new Error(`unexpected ${dp.window} options`);
      engine.choose(pass.id);
    }
    expect(actor.attached.some((p) => p.card.id === "sol")).toBe(false);
    const moved = minion(state, "M").attached.find((p) => p.card.id === "sol");
    expect(moved).toBeDefined();
    expect(moved!.controller).toBe("Alice");
  });
});

describe("Show of Force (101772)", () => {
  it("basic offers +1 strength before range, and requires both Potence and Presence", () => {
    const { state, engine } = showOfForceBeforeRange("basic");
    const combat = state.frames.find((f) => f.kind === "combat");
    if (combat?.kind !== "combat") throw new Error("no combat");
    expect(engine.decision()!.options.some((o) => o.id === "strength:actorRider")).toBe(true);
    engine.choose("strength:actorRider");
    expect(combat.strengthBonus.acting).toBe(1);

    const missing = actionGame("Show of Force", { pot: "basic" });
    expect(missing.engine.decision()!.options.some((o) => o.id.startsWith("play:Show of Force"))).toBe(false);
  });

  it("printed 'can gain': declining the first before-range offer leaves strength unchanged", () => {
    const { state, engine } = showOfForceBeforeRange();
    const combat = state.frames.find((f) => f.kind === "combat");
    if (combat?.kind !== "combat") throw new Error("no combat");
    expect(combat.strengthBonus.acting).toBe(0);
    expect(engine.decision()!.options.some((o) => o.id === "strength:actorRider")).toBe(true);
    runTrace(engine, passAll);
    expect(combat.step).toBe("range");
    expect(combat.strengthBonus.acting).toBe(0);
    expect(engine.decision()!.options.some((o) => o.id === "strength:actorRider")).toBe(false);
  });
});

describe("Intimidation (100999)", () => {
  for (const [mode, amount] of [["basic", 2], ["superior", 3]] as const) {
    it(`${mode} bleeds at +${amount - 1} and costs no blood`, () => {
      const { state, engine, actor } = actionGame("Intimidation", { pre: "superior" });
      const pool = seatOf(state, "Bob").pool;
      resolvePlayedAction(engine, `play:Intimidation:${mode}`);
      expect(seatOf(state, "Bob").pool).toBe(pool - amount);
      expect(actor.blood).toBe(4);
    });
  }

  it("requires Presence", () => {
    const { engine } = actionGame("Intimidation", {});
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Intimidation"))).toBe(false);
  });
});

describe("Enchant Kindred (100640)", () => {
  it("basic is a free directed bleed at +1", () => {
    const { state, engine, actor } = actionGame("Enchant Kindred", { pre: "superior" });
    const pool = seatOf(state, "Bob").pool;
    resolvePlayedAction(engine, "play:Enchant Kindred:basic");
    expect(seatOf(state, "Bob").pool).toBe(pool - 2);
    expect(actor.blood).toBe(4);
  });

  it("superior is +1 stealth, undirected, and adds 2 blood only to the announced younger target", () => {
    const { state, engine, actor } = actionGame("Enchant Kindred", { pre: "superior" });
    for (const [id, capacity] of [["Z3", 3], ["Z5", 5], ["Z7", 7]] as const) {
      seatOf(state, "Alice").uncontrolled.push({
        card: makeMinion(id, "Alice", { capacity, blood: 0 }),
        counters: 0,
      });
    }
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((id) => id.startsWith("play:Enchant Kindred:superior") && id.includes(":Z3:"))).toBe(true);
    expect(ids.some((id) => id.startsWith("play:Enchant Kindred:superior") && id.includes(":Z5:"))).toBe(false);
    expect(ids.some((id) => id.startsWith("play:Enchant Kindred:superior") && id.includes(":Z7:"))).toBe(false);

    runTrace(engine, [["Alice", "play:Enchant Kindred:superior:V1:Z3"], ...passAll]);
    const af = action(state);
    expect(af.directed).toBe(false);
    expect(af.card?.params["target"]).toBe("Z3");
    expect(currentStealth(state, af.actionId)).toBe(1);
    runTrace(engine, [...passAll, ...passAll, ...passAll]);
    const uncontrolled = seatOf(state, "Alice").uncontrolled;
    expect(uncontrolled.find((u) => u.card.id === "Z3")!.counters).toBe(2);
    expect(uncontrolled.find((u) => u.card.id === "Z5")!.counters).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(actor.blood).toBe(4);
  });
});

describe("Heart of the City (100904)", () => {
  for (const [mode, bonus] of [["basic", 1], ["superior", 2]] as const) {
    it(`${mode} is +1 stealth, costs 2 blood, and attaches +${bonus} bleed`, () => {
      const { state, engine, actor } = actionGame("Heart of the City", { pre: "superior" });
      runTrace(engine, [["Alice", `play:Heart of the City:${mode}`], ...passAll]);
      expect(currentStealth(state, action(state).actionId)).toBe(1);
      runTrace(engine, [...passAll, ...passAll, ...passAll]);
      expect(actor.blood).toBe(2);
      expect(actor.attached.find((p) => p.card.id === "played")?.statics.bleed).toBe(bonus);

      actor.locked = false;
      const pool = seatOf(state, "Bob").pool;
      runTrace(engine, [["Alice", "bleed:V1"], ...passAll, ...passAll, ...passAll]);
      expect(seatOf(state, "Bob").pool).toBe(pool - 1 - bonus);
    });
  }
});

describe("Preternatural Strength (101483)", () => {
  for (const [mode, bonus] of [["basic", 1], ["superior", 2]] as const) {
    it(`${mode} is +2 stealth, costs 1 blood, and attaches +${bonus} strength plus the Torn Signpost bar`, () => {
      const { state, engine, actor } = actionGame("Preternatural Strength", { pot: "superior" });
      runTrace(engine, [["Alice", `play:Preternatural Strength:${mode}`], ...passAll]);
      expect(currentStealth(state, action(state).actionId)).toBe(2);
      runTrace(engine, [...passAll, ...passAll, ...passAll]);
      expect(actor.blood).toBe(3);
      const attached = actor.attached.find((p) => p.card.id === "played");
      expect(attached?.statics.strength).toBe(bonus);
      expect(attached?.statics.cannotPlayCardNames).toEqual(["Torn Signpost"]);
    });
  }

  it("does not offer either mode when the vampire already has one", () => {
    const { engine, actor } = actionGame("Preternatural Strength", { pot: "superior" });
    actor.attached.push(entry("old", "Preternatural Strength", "Alice"));
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Preternatural Strength"))).toBe(false);
  });
});

describe("Legal Manipulations (101089)", () => {
  it("a bleed reduced to zero gains no pool and no Edge", () => {
    const { state, engine } = actionGame("Legal Manipulations", { pre: "superior" });
    const alicePool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", "play:Legal Manipulations:superior"], ...passAll, ...passAll, ...passAll]);
    const af = action(state);
    engine.emit({ type: "BleedAmountModified", actionId: af.actionId, delta: -3, source: "test reduction", limited: false });
    expect(currentBleed(state, af)).toBe(0);
    runTrace(engine, passAll);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(seatOf(state, "Alice").pool).toBe(alicePool);
    expect(state.edge).toBeNull();
  });
});

// ANK 20240118-2: not applicable in the current pool — the group effect
// requires a ready imbued with Blood Cult Awareness Network; Imbued is parked.
// LSJ 20060414: not applicable in the current pool for the same BCAN reason.
describe("Public Trust (101513)", () => {
  it("ANK 20240706: the uncontrolled target is fixed on declaration and receives 1 blood on success", () => {
    const { state, engine, actor } = actionGame("Public Trust", { pre: "superior" });
    for (const id of ["Z3", "Z4"]) {
      seatOf(state, "Alice").uncontrolled.push({
        card: makeMinion(id, "Alice", { capacity: 4, blood: 0 }),
        counters: 0,
      });
    }
    runTrace(engine, [["Alice", "play:Public Trust:superior:V1:Z4"], ...passAll]);
    expect(action(state).card?.params["target"]).toBe("Z4");
    runTrace(engine, [...passAll, ...passAll, ...passAll]);
    const uncontrolled = seatOf(state, "Alice").uncontrolled;
    expect(uncontrolled.find((u) => u.card.id === "Z4")!.counters).toBe(1);
    expect(uncontrolled.find((u) => u.card.id === "Z3")!.counters).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(7);
    expect(actor.blood).toBe(3);
  });

  it("basic bleeds at +2 but never adds blood to an uncontrolled vampire", () => {
    const { state, engine } = actionGame("Public Trust", { pre: "superior" });
    seatOf(state, "Alice").uncontrolled.push({
      card: makeMinion("Z3", "Alice", { capacity: 3, blood: 0 }),
      counters: 0,
    });
    resolvePlayedAction(engine, "play:Public Trust:basic");
    expect(seatOf(state, "Bob").pool).toBe(7);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(0);
  });

  it("a superior bleed reduced to zero adds no blood and no Edge", () => {
    const { state, engine } = actionGame("Public Trust", { pre: "superior" });
    seatOf(state, "Alice").uncontrolled.push({
      card: makeMinion("Z3", "Alice", { capacity: 3, blood: 0 }),
      counters: 0,
    });
    runTrace(engine, [["Alice", "play:Public Trust:superior:V1:Z3"], ...passAll, ...passAll, ...passAll]);
    const af = action(state);
    engine.emit({ type: "BleedAmountModified", actionId: af.actionId, delta: -3, source: "test reduction", limited: false });
    expect(currentBleed(state, af)).toBe(0);
    runTrace(engine, passAll);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(state.edge).toBeNull();
  });
});
