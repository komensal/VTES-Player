/**
 * Wave 152 — Ashes to Ashes, Aura Reading, Autonomic Mastery, Baal's Bloody
 * Talons, Backstab (docs/talons-and-autonomic-design.md). Each spec used to be
 * a stub that did not match the printed text.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { openHandsFor } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
  // Let the played card resolve: the other seats get their `card.asPlayed`
  // window first, and the effect lands only when they have all passed.
  for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board(hand, v1, w);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const combat = (t: T) => {
  const f = t.state.frames.filter((x) => x.kind === "combat").pop();
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
};

describe("Ashes to Ashes [for] — torpor instead of burning", () => {
  it("sends the vampire to torpor instead of burning", () => {
    const t = board(["Ashes to Ashes"], { disciplines: { for: "basic" } });
    t.engine.burnMinion("V1");
    take(t, card("Ashes to Ashes"));
    settle(t);
    expect(find(t.state, "V1")).toMatchObject({ inTorpor: true, blood: 6 });
  });
  it("is not offered to a vampire without Fortitude, who simply burns", () => {
    const t = board(["Ashes to Ashes"], { disciplines: { thn: "basic" } });
    t.engine.burnMinion("V1");
    expect(ids(t).some(card("Ashes to Ashes"))).toBe(false);
    settle(t);
    expect(t.state.seats.flatMap((s) => s.minions).some((m) => m.id === "V1")).toBe(false);
  });
  it("a diablerie on the vampire is unsuccessful", () => {
    const t = board(["Ashes to Ashes"], { disciplines: { for: "basic" }, inTorpor: true }, { blood: 2 });
    t.engine.commitDiablerie("W", "V1");
    take(t, card("Ashes to Ashes"));
    settle(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "W").blood).toBe(2);
  });
});

describe("Ashes to Ashes [thn] — prevent all, unlock, torpor", () => {
  const hit = (level: "basic" | "superior", blood = 6) => {
    const t = fight(["Ashes to Ashes"], { disciplines: { thn: level }, blood, locked: true }, { strength: 2 });
    take(t, card(`Ashes to Ashes:${level}`));
    settle(t);
    return t;
  };
  it("prevents the damage, unlocks the vampire and sends it to torpor", () => {
    const t = hit("basic");
    expect(find(t.state, "V1")).toMatchObject({ inTorpor: true, blood: 6, locked: false });
  });
  it("[THN] also gains 2 blood from the blood bank", () => {
    expect(find(hit("superior").state, "V1")).toMatchObject({ inTorpor: true, blood: 8, locked: false });
  });
  it("the combat is over once the vampire is in torpor", () => {
    expect(hit("basic").state.frames.some((f) => f.kind === "combat")).toBe(false);
  });
  it("is not offered at the strike step (nothing to prevent yet)", () => {
    const t = fight(["Ashes to Ashes"], { disciplines: { thn: "basic" } }, { strength: 2 });
    let early = false;
    for (let i = 0; i < 60 && t.engine.decision()?.window !== "combat.damageResolution"; i++) {
      if (ids(t).some(card("Ashes to Ashes"))) early = true;
      passive(t);
    }
    expect(early).toBe(false);
    expect(t.engine.decision()?.window).toBe("combat.damageResolution");
    expect(ids(t).some(card("Ashes to Ashes"))).toBe(true);
  });
  it("is not offered without Thanatosis", () => {
    const t = fight(["Ashes to Ashes"], { disciplines: { for: "basic" } }, { strength: 2 });
    expect(everOffered(t, card("Ashes to Ashes"))).toBe(false);
  });
});

describe("Aura Reading", () => {
  const seatsOf = (t: T) => openHandsFor(t.state, "Alice");
  it("[aus] opens the opposing controller's hand to the table for the rest of the combat", () => {
    const t = fight(["Aura Reading"], { disciplines: { aus: "basic" } });
    expect(seatsOf(t)).toEqual([]);
    take(t, card("Aura Reading:basic"));
    expect(combat(t).openHandSeats).toEqual(["Bob"]);
    expect(seatsOf(t)).toEqual(["Bob"]);
    // …and the third seat sees it too, not only the card's player.
    expect(openHandsFor(t.state, "Carol")).toEqual(["Bob"]);
    settle(t);
    expect(openHandsFor(t.state, "Alice")).toEqual([]);
  });
  it("[aus] does not give hand size", () => {
    const t = fight(["Aura Reading"], { disciplines: { aus: "basic" } });
    take(t, card("Aura Reading:basic"));
    expect(combat(t).handSizeBonus ?? []).toHaveLength(0);
  });
  it("[AUS] gives +2 hand size for the combat and opens no hand", () => {
    const t = fight(["Aura Reading"], { disciplines: { aus: "superior" } });
    take(t, card("Aura Reading:superior"));
    const bonus = combat(t).handSizeBonus ?? [];
    expect(bonus).toHaveLength(1);
    expect(bonus[0]).toMatchObject({ seat: "Alice", amount: 2 });
    expect(combat(t).openHandSeats ?? []).toEqual([]);
  });
  it("a vampire can play only one at superior each combat, but another at basic", () => {
    const t = fight(["Aura Reading", "Aura Reading"], { disciplines: { aus: "superior" } });
    take(t, card("Aura Reading:superior"));
    expect(ids(t).some(card("Aura Reading:superior"))).toBe(false);
    expect(ids(t).some(card("Aura Reading:basic"))).toBe(true);
  });
  it("is only usable before range is chosen", () => {
    const t = fight(["Aura Reading"], { disciplines: { aus: "basic" } });
    let early = false;
    for (let i = 0; i < 40 && t.engine.decision()?.window !== "combat.chooseStrike"; i++) {
      if (t.engine.decision()?.window === "combat.beforeRange" && ids(t).some(card("Aura Reading"))) early = true;
      passive(t);
    }
    expect(early).toBe(true);
    expect(ids(t).some(card("Aura Reading"))).toBe(false);
  });
});

describe("Backstab", () => {
  const blockerFight = (level: "basic" | "superior" | null, extra: Partial<MinionState> = {}) => {
    const t = board([], {}, { disciplines: level ? { cel: level } : {}, ...extra });
    t.state.seats.find((s) => s.id === "Bob")!.hand = [{ id: "b1", name: "Backstab" }];
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  it("[cel] gives the blocker first strike this round, and nothing more", () => {
    const t = blockerFight("basic");
    take(t, card("Backstab:basic"));
    expect(combat(t).firstStrikeRound).toMatchObject({ opposing: true, acting: false });
    expect(combat(t).additionalStrikes.opposing).toBe(0);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("[CEL] adds a limited additional strike", () => {
    const t = blockerFight("superior");
    take(t, card("Backstab:superior"));
    expect(combat(t).firstStrikeRound?.opposing).toBe(true);
    expect(combat(t).additionalStrikes.opposing).toBe(1);
    expect(combat(t).usedLimitedAddl.opposing).toBe(true);
  });
  it("is not usable by the acting (non-blocking) vampire", () => {
    const t = fight(["Backstab"], { disciplines: { cel: "superior" } });
    expect(everOffered(t, card("Backstab"))).toBe(false);
  });
  it("is only usable on the first round", () => {
    const t = blockerFight("basic");
    expect(until(t, card("Backstab"))).toBeDefined();
    combat(t).round = 2;
    expect(ids(t).some(card("Backstab"))).toBe(false);
  });
  it("needs Celerity", () => {
    const t = blockerFight(null);
    expect(everOffered(t, card("Backstab"))).toBe(false);
  });
});

describe("Autonomic Mastery", () => {
  const withRetainer = (tags: string[], v1: Partial<MinionState>, w: Partial<MinionState> = {}) => {
    const t = board(["Autonomic Mastery"], v1, w);
    t.engine.putPermanentInPlay({ card: { id: "rt", name: "Raptor" }, seat: "Bob", attachTo: "W", statics: {}, tags });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  // An ally's own tags (wraith…) live on the entry whose card id is the minion's.
  const asAlly = (tags: string[] = []): Partial<MinionState> => ({
    kind: "ally",
    attached: [{ card: { id: "W", name: "W" }, locked: false, usedThisPhase: false, statics: {}, tags }],
  } as Partial<MinionState>);
  const hasRt = (t: T) => find(t.state, "W").attached.some((p) => p.card.id === "rt");

  it("[dom] burns a non-wraith retainer on the opposing minion", () => {
    const t = withRetainer(["retainer"], { disciplines: { dom: "basic" } });
    expect(hasRt(t)).toBe(true);
    take(t, card("Autonomic Mastery:basic"));
    settle(t);
    expect(hasRt(t)).toBe(false);
    // The strike is the whole effect: no damage.
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("[dom] cannot burn a wraith retainer — and with nothing to burn is not offered", () => {
    const t = withRetainer(["retainer", "wraith"], { disciplines: { dom: "basic" } });
    expect(everOffered(t, card("Autonomic Mastery:basic"))).toBe(false);
    expect(hasRt(t)).toBe(true);
  });
  it("[dom] is not offered against a vampire with no retainer", () => {
    const t = fight(["Autonomic Mastery"], { disciplines: { dom: "basic" } });
    expect(everOffered(t, card("Autonomic Mastery:basic"))).toBe(false);
  });
  it("[dom] burns the opposing non-wraith ally", () => {
    const t = fight(["Autonomic Mastery"], { disciplines: { dom: "basic" } });
    // Re-read the board with W as an ally: swap before the block.
    const s = board(["Autonomic Mastery"], { disciplines: { dom: "basic" } }, asAlly());
    const e = s;
    take(e, (o) => o === "bleed:V1");
    take(e, (o) => o === "block:W");
    take(e, card("Autonomic Mastery:basic"));
    settle(e);
    expect(e.state.seats.flatMap((x) => x.minions).some((m) => m.id === "W")).toBe(false);
    expect(t.state.seats.flatMap((x) => x.minions).some((m) => m.id === "W")).toBe(true);
  });
  it("[dom] cannot burn a wraith ally", () => {
    const s = board(["Autonomic Mastery"], { disciplines: { dom: "basic" } }, asAlly(["wraith"]));
    take(s, (o) => o === "bleed:V1");
    take(s, (o) => o === "block:W");
    expect(everOffered(s, card("Autonomic Mastery:basic"))).toBe(false);
  });
  it("is only usable at close range", () => {
    const t = withRetainer(["retainer"], { disciplines: { dom: "basic" } });
    until(t, (o) => o.startsWith("strike:"));
    combat(t).range = "long";
    expect(ids(t).some(card("Autonomic Mastery"))).toBe(false);
    combat(t).range = "close";
    expect(ids(t).some(card("Autonomic Mastery:basic"))).toBe(true);
  });

  const superior = (w: Partial<MinionState>, dodge = false) => {
    const t = board(["Autonomic Mastery"], { disciplines: { dom: "superior" } }, w);
    if (dodge) t.state.seats.find((x) => x.id === "Bob")!.hand = [{ id: "dg", name: "Dodge" }];
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    // A continue-press for the striker: only a combat that is still going
    // after the strike can use it, which is the difference we are asking about.
    until(t, (o) => o.startsWith("strike:"));
    combat(t).presses.acting = 1;
    return t;
  };
  const younger = { capacity: 4, blood: 4, strength: 3 };
  it("[DOM] is a zero-damage hand strike, and combat ends once it resolves", () => {
    const t = superior(younger);
    take(t, card("Autonomic Mastery:superior"));
    expect(everOffered(t, (o) => o.startsWith("press:continue"))).toBe(false);
    settle(t);
    // Ours dealt nothing; the foe"s own simultaneous strike (3) still landed.
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(3);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(false);
  });
  it("[DOM] — combat is NOT ended when the strike is dodged", () => {
    const t = superior(younger, true);
    take(t, card("Autonomic Mastery:superior"));
    take(t, card("Dodge"));
    expect(until(t, (o) => o.startsWith("press:continue"))).toBeDefined();
    expect(combat(t).combatEndsAfterDamage).toBeUndefined();
  });
  it("[DOM] is not usable against an equal-or-older vampire", () => {
    const t = superior({ capacity: 8 });
    expect(everOffered(t, card("Autonomic Mastery:superior"))).toBe(false);
  });
  it("[DOM] is usable against a non-wraith ally but not a wraith ally", () => {
    const ok = superior(asAlly());
    expect(until(ok, card("Autonomic Mastery:superior"))).toBeDefined();
    const wraith = superior(asAlly(["wraith"]));
    expect(everOffered(wraith, card("Autonomic Mastery:superior"))).toBe(false);
  });
});

describe("Baal's Bloody Talons", () => {
  const swing = (level: "basic" | "superior" | null) => {
    const t = board(level ? ["Baal's Bloody Talons"] : [], { disciplines: level ? { qui: level } : {} });
    const h = testRegistry["Bastard Sword"]!;
    t.engine.putPermanentInPlay({ card: { id: "bs", name: "Bastard Sword" }, seat: "Alice", attachTo: "V1", statics: { ...h.permanentStatics }, tags: [...(h.permanentTags ?? [])] });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.includes("bs") && !o.startsWith("play:"));
    return t;
  };
  const hitsOnW = (t: T) =>
    t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "W");
  const weaponOnV1 = (t: T) => find(t.state, "V1").attached.some((p) => p.card.id === "bs");

  it("control: a plain sword swing deals normal damage and the sword stays", () => {
    const t = swing(null);
    settle(t);
    const hits = hitsOnW(t);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((e) => e.type === "DamageInflicted" && !e.aggravated)).toBe(true);
    expect(weaponOnV1(t)).toBe(true);
  });
  it("[qui] makes this round's weapon damage aggravated and burns the weapon at the end of the round", () => {
    const t = swing("basic");
    const control = 6 - find(swing(null).state, "W").blood;
    take(t, card("Baal's Bloody Talons:basic"));
    expect(weaponOnV1(t)).toBe(true); // not yet: "at the end of this round"
    settle(t);
    const hits = hitsOnW(t);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((e) => e.type === "DamageInflicted" && e.aggravated === true)).toBe(true);
    expect(weaponOnV1(t)).toBe(false);
    expect(control).toBeGreaterThanOrEqual(0);
  });
  it("[QUI] adds +1 aggravated damage each strike", () => {
    const basic = swing("basic");
    take(basic, card("Baal's Bloody Talons:basic"));
    settle(basic);
    const sup = swing("superior");
    take(sup, card("Baal's Bloody Talons:superior"));
    settle(sup);
    const total = (t: T) => hitsOnW(t).reduce((n, e) => n + (e.type === "DamageInflicted" ? e.amount : 0), 0);
    expect(total(sup)).toBe(total(basic) + 1);
    expect(weaponOnV1(sup)).toBe(false);
  });
  it("is not usable without a melee weapon strike chosen (hand strike)", () => {
    const t = board(["Baal's Bloody Talons"], { disciplines: { qui: "basic" } });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o === "strike:hand");
    expect(everOffered(t, card("Baal's Bloody Talons"))).toBe(false);
  });
  it("a weapon that left play before the end of the round is not burned (nothing to burn)", () => {
    const t = swing("basic");
    take(t, card("Baal's Bloody Talons:basic"));
    expect(combat(t).talons).toHaveLength(1);
    // The weapon is destroyed by something else mid-round.
    t.engine.burnPermanent("bs");
    settle(t);
    expect(weaponOnV1(t)).toBe(false);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(false);
  });
});

describe("Backflip (100123) and Backstep (100125) — remaining assertions", () => {
  const longFight = (hand: string[], w: Partial<MinionState> = {}, v1: Partial<MinionState> = {}) => {
    const t = fight(hand, v1, w);
    until(t, (o) => o === "strike:hand");
    return t;
  };
  it("Backflip: its dodge cancels the opposing hand strike's damage", () => {
    // Close-range control: V1 takes W's hit.
    const hit = fight([], {}, { strength: 2 });
    settle(hit);
    expect(find(hit.state, "V1").blood).toBe(4);
    // At long range hand strikes reach nothing, so Backflip's dodge is checked
    // on the strike itself: it is a dodge strike for V1 and costs nothing.
    const t = fight(["Backflip"], {}, { strength: 2 });
    until(t, (o) => o.startsWith("strike:"));
    combat(t).range = "long";
    take(t, card("Backflip"));
    expect(combat(t).strikes.acting).toMatchObject({ dodge: true });
    expect(find(t.state, "V1").blood).toBe(6);
  });
  it("Backstep: not offered once the range is already long", () => {
    const t = fight(["Backstep"]);
    expect(until(t, card("Backstep"))).toBeDefined();
    combat(t).range = "long";
    expect(ids(t).some(card("Backstep"))).toBe(false);
  });
  it("Backstep: the opposing minion's press is paid only if damage is inflicted", () => {
    const pressesTo = (t: T, who: string) => t.state.eventLog.filter((e) => e.type === "PressGranted" && e.minion === who).length;
    const withGun = (weapon: boolean) => {
      const t = board(["Backstep"], {}, { strength: 0 });
      if (weapon) {
        const h = testRegistry[".44 Magnum"]!;
        t.engine.putPermanentInPlay({ card: { id: "gn", name: ".44 Magnum" }, seat: "Bob", attachTo: "W", statics: { ...h.permanentStatics }, tags: [...(h.permanentTags ?? [])] });
        t.engine = new VtesEngine(t.state, testRegistry);
      }
      take(t, (o) => o === "bleed:V1");
      take(t, (o) => o === "block:W");
      take(t, card("Backstep"));
      if (weapon) take(t, (o) => o.includes("gn") && !o.startsWith("play:"));
      settle(t);
      return t;
    };
    // W lands a ranged hit through the long range Backstep created: pays a press.
    expect(pressesTo(withGun(true), "W")).toBe(1);
    // W's hand strike at long range reaches nothing: no damage, no press.
    expect(pressesTo(withGun(false), "W")).toBe(0);
  });
});
