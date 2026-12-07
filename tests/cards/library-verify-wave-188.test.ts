/**
 * Verify wave 188 — Blood Fury / Blood Rage / Soul Burn timing of the
 * weapon nullification, and Abandoning the Flesh vs diablerie.
 *
 * LSJ 20040928: "If the opponent dodges this strike, his weapons are
 * unaffected and do damage this round." ANK 20170519: "Only nullify the
 * weapon damage when it resolves." p. 34: the steps of diablerie are one
 * unit; effects played when the vampire "would be burned" come before all of
 * it [LSJ 20020311].
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const combat = (state: GameState): CombatFrame => {
  const f = state.frames.find((x) => x.kind === "combat");
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
};

function intoStrikes(bobCards: string[]): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { tha: "superior" }, blood: 4, strength: 2 });
  Object.assign(find(state, "M"), { disciplines: { dom: "basic", tha: "basic" }, blood: 4, strength: 0 });
  state.seats[0]!.hand.push({ id: "a0", name: "Blood Fury" });
  bobCards.forEach((n, i) => state.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "play:Blood Fury:superior:V1:a0"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Blood Fury — LSJ 20040928 / ANK 20170519: nullifies only when its strike resolves", () => {
  it("ANK 20170519: playing the card does not nullify anything yet — the strike carries it", () => {
    const { state } = intoStrikes([]);
    const cf = combat(state);
    expect(cf.weaponDamageNullified.opposing).toBe(false);
    expect(cf.strikes.acting?.nullifyFoeWeapons).toBe(true);
  });

  it("LSJ 20040928: a dodged Blood Fury leaves the foe's weapons unaffected this round", () => {
    const { state, engine } = intoStrikes(["Absorb the Mind"]);
    runTrace(engine, [["Bob", "play:Absorb the Mind:basic:M:dom:b0"]]);
    const seen: boolean[] = [];
    for (let i = 0; i < 20 && state.frames.some((x) => x.kind === "combat"); i++) {
      seen.push(combat(state).weaponDamageNullified.opposing);
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    // Blood Fury was dodged: no damage to M, and the flag never went up.
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.every((v) => v === false)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
  });

  it("control: an undodged Blood Fury raises the flag at resolution", () => {
    const { state, engine } = intoStrikes([]);
    runTrace(engine, [["Bob", "strike:hand"]]);
    expect(combat(state).weaponDamageNullified.opposing).toBe(true);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M" && e.amount === 4)).toBe(true);
  });
});

describe("Abandoning the Flesh — p. 34 / LSJ 20020311: diablerie is canceled before any step", () => {
  function diablerie(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dem: "basic" } });
    const diablerist = state.seats[0]!.minions[0]!;
    Object.assign(diablerist, { capacity: 6, blood: 4, locked: false });
    const victim = find(state, "W");
    Object.assign(victim, { inTorpor: true, blood: 1, capacity: 3, disciplines: { dem: "basic" } });
    state.seats[1]!.hand.push({ id: "atf", name: "Abandoning the Flesh" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("diablerize:V1:W");
    for (let i = 0; i < 30 && !state.frames.some((f) => f.kind === "minionBurn"); i++) {
      engine.choose(engine.decision()!.options.find((o) => o.id === "pass")!.id);
    }
    return { state, engine };
  }
  const settle = (engine: VtesEngine, state: GameState, take: boolean): void => {
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "minionBurn" || f.kind === "cardPlay"); i++) {
      const dp = engine.decision()!;
      const play = take ? dp.options.find((o) => o.id.startsWith("play:Abandoning the Flesh")) : undefined;
      engine.choose((play ?? dp.options.find((o) => o.id === "pass")!).id);
    }
  };

  it("the offer comes before blood moves", () => {
    const { state } = diablerie();
    expect(find(state, "V1").blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")).toBe(false);
  });

  it("played: the diablerist gains no blood, and no blood hunt follows", () => {
    const { state, engine } = diablerie();
    settle(engine, state, true);
    expect(find(state, "V1").blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BloodHuntCalled")).toBe(false);
  });

  it("declined: diablerie proceeds from step 1 — blood moves and it is committed", () => {
    const { state, engine } = diablerie();
    settle(engine, state, false);
    expect(find(state, "V1").blood).toBe(5);
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// ANK 20180719-3: equipment can be moved to a minion that does not meet its
// requirements (requirements govern PLAYING it). A clause that says "this
// <clan/sect>" then does nothing for that bearer; "the bearer" clauses stay.
// ---------------------------------------------------------------------------
import type { PermanentInPlay } from "../../src/engine/index.ts";

function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
  return p;
}

describe("ANK 20180719-3 — 'this <clan/sect>' clauses need that bearer", () => {
  const walk = (engine: VtesEngine, prefix: string): boolean => {
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    return false;
  };
  const swordCancelOffered = (clan: string): boolean => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: { pot: "basic" } });
    Object.assign(find(state, "M"), { blood: 5, strength: 1, clan });
    equip(state, "M", "sw", "Sword of the Archangel");
    state.seats[0]!.hand.push({ id: "ig", name: "Immortal Grapple" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    if (!walk(engine, "play:Immortal Grapple:basic")) throw new Error("grapple never offered");
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.startsWith("play:Immortal Grapple:basic"))!.id]]);
    return walk(engine, "ability:Sword of the Archangel:sw:cancelkw");
  };

  it("Sword of the Archangel: a Salubri bearer can cancel a grapple (control)", () => {
    expect(swordCancelOffered("Salubri")).toBe(true);
  });
  it("Sword of the Archangel: 'this Salubri' — a bearer of another clan cannot", () => {
    expect(swordCancelOffered("Brujah")).toBe(false);
  });

  it("Shilmulo Tarot: 'While this Ravnos is ready' — a ready non-Ravnos bearer cannot redirect the draw", () => {
    for (const [clan, expected] of [["Ravnos", true], ["Brujah", false]] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { clan, locked: false });
      const p = equip(state, "V1", "st", "Shilmulo Tarot");
      const h = testRegistry["Shilmulo Tarot"]!;
      expect(h.canRedirectDraw?.(p, { seat: "Alice", minion: "V1" } as never, state)).toBe(expected);
    }
  });

  const cruiser = (sect: string) => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect });
    equip(state, "V1", "spc", "Stolen Police Cruiser");
    return state;
  };
  const poolAfterBleed = (state: GameState): number => {
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return state.seats[1]!.pool;
  };
  it("Stolen Police Cruiser: 'This Anarch gets +1 bleed' — an Anarch drains one more, a Camarilla bearer does not", () => {
    const bare = threeSeatGame();
    find(bare, "V1").sect = "camarilla";
    const base = poolAfterBleed(bare);
    expect(base - poolAfterBleed(cruiser("anarch"))).toBe(1);
    expect(base - poolAfterBleed(cruiser("camarilla"))).toBe(0);
  });
});

// RTR 20010711 (Drum of Xipe Totec): barring equipment removes the maneuver
// PROVIDED BY that equipment — not a maneuver from another card.
describe("RTR 20010711 — barred equipment loses only its own maneuver", () => {
  function barredCombat(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: {} });
    // A non-equipment source of "1 optional maneuver each combat"
    // (Biothaumaturgic Experiment superior): a master attached to V1.
    expect(testRegistry["Biothaumaturgic Experiment"]?.isEquipment ?? false).toBe(false);
    find(state, "V1").attached.push({
      card: { id: "bx", name: "Biothaumaturgic Experiment" }, locked: false, usedThisPhase: false,
      statics: { maneuverPerCombat: 1 }, tags: [],
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  const offered = (engine: VtesEngine, state: GameState): boolean => {
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "combat") && engine.decision(); i++) {
      if (engine.decision()!.options.some((o) => o.id === "maneuver:credit")) return true;
      engine.choose(engine.decision()!.options.find((o) => o.id === "pass")?.id ?? engine.decision()!.options[0]!.id);
    }
    return false;
  };
  it("control: the non-equipment maneuver is offered when equipment is not barred", () => {
    const { state, engine } = barredCombat();
    expect(offered(engine, state)).toBe(true);
  });
  it("equipment barred (Drawing Out the Beast): the non-equipment card's maneuver is still offered", () => {
    const { state, engine } = barredCombat();
    const cf = combat(state);
    cf.restrict.acting.equipment = true;
    expect(offered(engine, state)).toBe(true);
  });
});
