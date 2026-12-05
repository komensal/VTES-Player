/** Equipment bulk specs rewritten to their printed text (wave 13). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
  return p;
}

/** Alice's V1 bleeds, Bob's M blocks. */
function intoCombat(setup: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 9, strength: 1 });
  Object.assign(find(state, "M"), { blood: 6, capacity: 9, strength: 1 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

/** Pass until a window offers `prefix`; false if combat ends first. */
function walkTo(engine: VtesEngine, state: GameState, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(state)) return false;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

function take(engine: VtesEngine, prefix: string) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${dp.options.map((x) => x.id).join(", ")}`);
  runTrace(engine, [[dp.seat, o.id]]);
}

function drain(engine: VtesEngine, state: GameState, limit = 120): void {
  for (let i = 0; i < limit && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  }
}

function damage(state: GameState): string[] {
  return state.eventLog
    .filter((e) => e.type === "DamageInflicted")
    .map((e) => `${e.minion}/${e.amount}/${e.source ?? "environment"}/${e.aggravated ? "agg" : "normal"}`);
}

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

describe("melee weapons", () => {
  it("Black Gloves: strength+1 aggravated, 1 environmental damage to the bearer", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "bg", "Black Gloves"));
    expect(walkTo(engine, state, "ability:Black Gloves:bg:strike")).toBe(true);
    take(engine, "ability:Black Gloves:bg:strike");
    drain(engine, state);
    expect(damage(state)).toContain("M/2/V1/agg");
    expect(damage(state)).toContain("V1/1/environment/normal");
  });

  it("Banshee Ironwail: aggravated against a Kiasyd only", () => {
    for (const [clan, kind] of [["Kiasyd", "agg"], ["Brujah", "normal"]] as const) {
      const { state, engine } = intoCombat((s) => {
        equip(s, "V1", "bi", "Banshee Ironwail");
        find(s, "M").clan = clan;
      });
      expect(walkTo(engine, state, "ability:Banshee Ironwail:bi:strike")).toBe(true);
      take(engine, "ability:Banshee Ironwail:bi:strike");
      drain(engine, state);
      expect(damage(state)).toContain(`M/3/V1/${kind}`);
    }
  });

  it("Banshee Ironwail: -1 stealth, and a blocked actor burns 1 blood", () => {
    const { state } = intoCombat((s) => equip(s, "M", "bi", "Banshee Ironwail"));
    expect(find(state, "V1").blood).toBe(5);
    expect(testRegistry["Banshee Ironwail"]!.permanentStatics?.stealth).toBe(-1);
  });

  it("Sword of Judgment: an additional strike without using the weapon", () => {
    const { state, engine } = intoCombat((s) => {
      find(s, "V1").clan = "Brujah antitribu";
      equip(s, "V1", "sj", "Sword of Judgment");
    });
    expect(walkTo(engine, state, "strike:hand")).toBe(true);
    take(engine, "strike:hand");
    expect(walkTo(engine, state, "ability:Sword of Judgment:sj:additionalStrike")).toBe(true);
  });

  it("Sword of Troile: at close range no other strike is offered to the bearer", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "st", "Sword of Troile"));
    expect(walkTo(engine, state, "ability:Sword of Troile:st:strike")).toBe(true);
    expect(ids(engine)).not.toContain("strike:hand");
    take(engine, "ability:Sword of Troile:st:strike");
    expect(ids(engine)).toContain("strike:hand"); // the foe is free
    drain(engine, state);
    expect(damage(state)).toContain("M/3/V1/normal");
  });
});

describe("guns and thrown weapons", () => {
  it("Beretta 9mm: 1R alone, 2R and a maneuver with a second one", () => {
    for (const pair of [false, true]) {
      const { state, engine } = intoCombat((s) => {
        equip(s, "V1", "b1", "Beretta 9mm");
        if (pair) equip(s, "V1", "b2", "Beretta 9mm");
      });
      expect(walkTo(engine, state, "ability:Beretta 9mm:b1:")).toBe(true);
      expect(ids(engine).includes("ability:Beretta 9mm:b1:maneuver")).toBe(pair);
      expect(walkTo(engine, state, "ability:Beretta 9mm:b1:strike")).toBe(true);
      take(engine, "ability:Beretta 9mm:b1:strike");
      drain(engine, state);
      expect(damage(state)).toContain(`M/${pair ? 2 : 1}/V1/normal`);
    }
  });

  it("Bomb: 5 each way and burns", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "bo", "Bomb"));
    expect(walkTo(engine, state, "ability:Bomb:bo:strike")).toBe(true);
    take(engine, "ability:Bomb:bo:strike");
    drain(engine, state);
    expect(damage(state)).toContain("M/5/V1/normal");
    expect(damage(state)).toContain("V1/5/environment/normal");
    expect(find(state, "V1").attached).toEqual([]);
  });

  it("Bomb: grants a directed action to burn a rival's location", () => {
    const state = threeSeatGame();
    equip(state, "V1", "bo", "Bomb");
    state.seats[1]!.permanents.push({
      card: { id: "loc", name: "Powerbase: Chicago" },
      locked: false, usedThisPhase: false, statics: {}, tags: ["location"],
    });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:Bomb:bo:granted:V1:burn:loc");
  });

  it("Flash Grenade: ends combat; at close range both are locked and miss an unlock", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "fg", "Flash Grenade"));
    expect(walkTo(engine, state, "ability:Flash Grenade:fg:strike")).toBe(true);
    take(engine, "ability:Flash Grenade:fg:strike");
    drain(engine, state);
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "M").skipNextUnlock).toBe(true);
    expect(find(state, "V1").skipNextUnlock).toBe(true);
    expect(find(state, "V1").attached).toEqual([]);
    expect(damage(state)).toEqual([]);
  });

  it("Foldable Machine Gun: no maneuver in the first round", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "mg", "Foldable Machine Gun"));
    expect(walkTo(engine, state, "ability:Foldable Machine Gun:mg:strike")).toBe(true);
    const again = intoCombat((s) => equip(s, "V1", "mg", "Foldable Machine Gun"));
    expect(walkTo(again.engine, again.state, "ability:Foldable Machine Gun:mg:maneuver")).toBe(false);
  });

  it("Kpist m/45: maneuver in the first round", () => {
    const { state, engine } = intoCombat((s) => equip(s, "V1", "kp", "Kpist m/45"));
    expect(walkTo(engine, state, "ability:Kpist m/45:kp:maneuver")).toBe(true);
  });

  it("Improvised Flamethrower: burned by damage taken at long range", () => {
    const { state, engine } = intoCombat((s) => {
      equip(s, "V1", "ft", "Improvised Flamethrower");
      equip(s, "M", "kp", "Kpist m/45");
    });
    expect(walkTo(engine, state, "ability:Kpist m/45:kp:maneuver")).toBe(true);
    take(engine, "ability:Kpist m/45:kp:maneuver");
    expect(walkTo(engine, state, "ability:Kpist m/45:kp:strike")).toBe(true);
    take(engine, "ability:Kpist m/45:kp:strike");
    drain(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ft")).toBe(false);
    expect(damage(state)).toContain("V1/2/environment/agg");
  });

  it("Spike-Thrower: long range only; a damaged vampire misses an unlock", () => {
    const close = intoCombat((s) => equip(s, "V1", "sp", "Spike-Thrower"));
    expect(walkTo(close.engine, close.state, "ability:Spike-Thrower:sp:strike")).toBe(false);
    const { state, engine } = intoCombat((s) => {
      equip(s, "V1", "sp", "Spike-Thrower");
      equip(s, "M", "kp", "Kpist m/45");
    });
    expect(walkTo(engine, state, "ability:Kpist m/45:kp:maneuver")).toBe(true);
    take(engine, "ability:Kpist m/45:kp:maneuver");
    expect(walkTo(engine, state, "ability:Spike-Thrower:sp:strike")).toBe(true);
    take(engine, "ability:Spike-Thrower:sp:strike");
    drain(engine, state);
    expect(find(state, "M").skipNextUnlock).toBe(true);
  });

  it("Flak Jacket: prevents 1 damage once a combat", () => {
    const { state, engine } = intoCombat((s) => equip(s, "M", "fj", "Flak Jacket"));
    expect(walkTo(engine, state, "strike:hand")).toBe(true);
    take(engine, "strike:hand");
    expect(walkTo(engine, state, "ability:Flak Jacket:fj:preventcombat")).toBe(true);
    take(engine, "ability:Flak Jacket:fj:preventcombat");
    drain(engine, state);
    expect(state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "M")).toBe(true);
    expect(find(state, "M").blood).toBe(6);
  });
});

describe("equipment statics", () => {
  function bleeding(minionSetup: (s: GameState) => void) {
    const state = threeSeatGame();
    minionSetup(state);
    const engine = new VtesEngine(state, testRegistry);
    const base = threeSeatGame();
    const plain = new VtesEngine(base, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    runTrace(plain, [["Alice", "bleed:V1"]]);
    return { state, base };
  }
  const af = (s: GameState) => {
    const f = s.frames.find((x) => x.kind === "action");
    if (f?.kind !== "action") throw new Error("no action");
    return f;
  };

  it("Erebus Mask: +1 stealth", () => {
    const { state, base } = bleeding((s) => equip(s, "V1", "e", "Erebus Mask"));
    expect(currentStealth(state, af(state).actionId) - currentStealth(base, af(base).actionId)).toBe(1);
  });

  it("Enchanted Marionette: +1 bleed and +1 stealth on a bleed", () => {
    const { state, base } = bleeding((s) => equip(s, "V1", "e", "Enchanted Marionette"));
    expect(currentStealth(state, af(state).actionId) - currentStealth(base, af(base).actionId)).toBe(1);
    expect(currentBleed(state, af(state)) - currentBleed(base, af(base))).toBe(1);
  });

  it("Dartmoor and the Talisman do nothing on a plain bleed", () => {
    const { state, base } = bleeding((s) => {
      equip(s, "V1", "d", "Dartmoor, England");
      equip(s, "M", "t", "The Ancestor's Talisman");
    });
    expect(currentStealth(state, af(state).actionId)).toBe(currentStealth(base, af(base).actionId));
    expect(currentIntercept(state, af(state).actionId, "M")).toBe(currentIntercept(base, af(base).actionId, "M"));
  });
});
