/**
 * Wave 517 — ten cards the owner plays (openspec change
 * weryfikacja-zasad-i-kart): Matasuntha (G5), Mickey Wheeler (G6), Rosa
 * Hernandez (G4), Murmur of the False Will, Unholy Penance, Saatet-ta,
 * Hell-for-Leather, Skin of Night, Mantle of the Bestial Majesty, Taunt the
 * Caged Beast. Text from data/vtes-raw.json; rulings from rules:lookup.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { combatStrikeStrength } from "../../src/engine/derived.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combatOf = (e: VtesEngine): CombatFrame | undefined =>
  e.state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
const actionId = (s: GameState): string => {
  const af = s.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return af.actionId;
};

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
  return m;
}

/** Alice's V1 bleeds, Bob's W blocks; step to the first combat frame. */
function intoCombat(state: GameState): VtesEngine {
  const e = new VtesEngine(state, testRegistry);
  runTrace(e, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  for (let i = 0; i < 12 && !combatOf(e); i++) e.choose("pass");
  if (!combatOf(e)) throw new Error("no combat");
  return e;
}

// ---------------------------------------------------------------------------
// Matasuntha (G5): "After a minion in combat with Matasuntha leaves the ready
// region, you can gain 1 pool. +2 strength."
// ---------------------------------------------------------------------------
describe("Matasuntha (G5) (200956)", () => {
  const table = (foe: Partial<MinionState>, who: "V1" | "W" = "V1") => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6 });
    Object.assign(find(s, "W"), { blood: 4, capacity: 4, ...foe });
    give(find(s, who), "Matasuntha (G5)");
    return s;
  };

  it("+2 strength in combat, and nothing for the foe", () => {
    const s = table({});
    const e = intoCombat(s);
    const cf = combatOf(e)!;
    expect(combatStrikeStrength(s, cf, "acting")).toBe(find(s, "V1").strength + 2);
    expect(combatStrikeStrength(s, cf, "opposing")).toBe(find(s, "W").strength);
  });

  it("offers 1 pool (optional) when the minion she fights leaves the ready region", () => {
    const s = table({ blood: 0 });
    const e = intoCombat(s);
    let seen: string | undefined;
    for (let i = 0; i < 60 && !seen && e.decision(); i++) {
      seen = ids(e).find((o) => o.startsWith("choice:Matasuntha (G5):"));
      if (!seen) e.choose(ids(e).includes("pass") ? "pass" : ids(e)[0]!);
    }
    expect(seen, "choice offered").toBeDefined();
    const before = s.seats[0]!.pool;
    expect(e.decision()!.seat).toBe("Alice");
    e.choose(seen!);
    expect(s.seats[0]!.pool).toBe(before + 1);
  });

  it("negative space: the pool is optional (declinable) and nothing is offered while both stay ready", () => {
    const s = table({ blood: 0 });
    const e = intoCombat(s);
    let before = s.seats[0]!.pool;
    for (let i = 0; i < 60 && e.decision(); i++) {
      const o = ids(e).find((x) => x.startsWith("choice:Matasuntha (G5):"));
      if (o) {
        expect(ids(e).length).toBeGreaterThan(1); // a decline is available
        break;
      }
      e.choose(ids(e).includes("pass") ? "pass" : ids(e)[0]!);
    }
    expect(s.seats[0]!.pool).toBe(before);
    // Control: W is healthy, so nobody leaves and no choice is ever raised.
    const s2 = table({ blood: 4, strength: 0 });
    find(s2, "V1").strength = 0;
    give(find(s2, "V1"), "Matasuntha (G5)");
    const e2 = intoCombat(s2);
    for (let i = 0; i < 12 && e2.decision() && combatOf(e2); i++) {
      expect(ids(e2).some((x) => x.startsWith("choice:Matasuntha (G5):"))).toBe(false);
      e2.choose(ids(e2).includes("pass") ? "pass" : ids(e2).includes("press:end") ? "press:end" : ids(e2)[0]!);
    }
    before = 0;
  });

  it("the pool goes to Matasuntha's controller even when she is the blocker", () => {
    const s = table({ blood: 4 }, "W");
    Object.assign(find(s, "V1"), { blood: 1, strength: 0 });
    const e = intoCombat(s);
    let seen: string | undefined;
    for (let i = 0; i < 60 && !seen && e.decision(); i++) {
      seen = ids(e).find((o) => o.startsWith("choice:Matasuntha (G5):"));
      if (!seen) e.choose(ids(e).includes("pass") ? "pass" : ids(e)[0]!);
    }
    expect(seen).toBeDefined();
    expect(e.decision()!.seat).toBe("Bob");
    const before = s.seats[1]!.pool;
    e.choose(seen!);
    expect(s.seats[1]!.pool).toBe(before + 1);
  });
});

// ---------------------------------------------------------------------------
// Mickey Wheeler (G6): "Mickey gets +1 strength in combat with an older
// vampire."
// ---------------------------------------------------------------------------
describe("Mickey Wheeler (G6) (201644)", () => {
  const strengths = (foeCap: number, foeKind: "vampire" | "ally" = "vampire") => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 5, strength: 1 });
    give(find(s, "V1"), "Mickey Wheeler (G6)");
    Object.assign(find(s, "W"), { capacity: foeCap, blood: 3, strength: 1, kind: foeKind });
    const e = intoCombat(s);
    return combatStrikeStrength(s, combatOf(e)!, "acting");
  };
  it("+1 strength against an older vampire", () => expect(strengths(6)).toBe(2));
  it("no bonus against a vampire of the same age or a younger one", () => {
    expect(strengths(5)).toBe(1);
    expect(strengths(4)).toBe(1);
  });
  it("no bonus against an ally, however big", () => expect(strengths(9, "ally")).toBe(1));
});

// ---------------------------------------------------------------------------
// Rosa Hernandez (G4): "Rosa gets +1 stealth when employing retainers."
// ---------------------------------------------------------------------------
describe("Rosa Hernández (G4) (201203)", () => {
  const stealthOf = (rosa: boolean, card: string, optId: string) => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, disciplines: { ani: "basic" } });
    if (rosa) give(find(s, "V1"), "Rosa Hernández (G4)");
    s.seats[0]!.hand = [{ id: "r1", name: card }];
    const e = new VtesEngine(s, testRegistry);
    const opt = ids(e).find((o) => o.startsWith(optId));
    expect(opt, `${card} offered in ${ids(e).join(",")}`).toBeDefined();
    runTrace(e, [["Alice", opt!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    return currentStealth(s, actionId(s));
  };
  it("employing a retainer is +1 stealth with Rosa and not without her", () => {
    const base = stealthOf(false, "Raven Spy", "play:Raven Spy:");
    expect(stealthOf(true, "Raven Spy", "play:Raven Spy:")).toBe(base + 1);
  });
  it("another action (a bleed) gets nothing from her", () => {
    const s = threeSeatGame();
    give(find(s, "V1"), "Rosa Hernández (G4)");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    expect(currentStealth(s, actionId(s))).toBe(0);
    void currentBleed;
    void makeAlly;
    void makeMinion;
  });
});

// ---------------------------------------------------------------------------
// shared stepping helpers
// ---------------------------------------------------------------------------
type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (o: Opt[]): Opt =>
  o.find((x) => x.id === "pass") ?? o.find((x) => x.id === "strike:hand") ??
  o.find((x) => x.id === "press:end") ?? o[0]!;

/** Step quietly until `stop` matches an option; take it. Null if none appeared. */
function until(e: VtesEngine, stop: (o: Opt) => boolean, limit = 200): Opt | null {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) return null;
    const hit = dp.options.find(stop);
    if (hit) { e.choose(hit.id); return hit; }
    e.choose(quiet(dp.options).id);
  }
  return null;
}
/** Does an option matching `look` ever appear while stepping quietly `limit` times? */
function appears(e: VtesEngine, look: (o: Opt) => boolean, limit = 200): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) return false;
    if (dp.options.some(look)) return true;
    e.choose(quiet(dp.options).id);
  }
  return false;
}
const settle = (e: VtesEngine, limit = 300): void => {
  for (let i = 0; i < limit && e.decision() && e.state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
    e.choose(quiet(e.decision()!.options).id);
  }
};
const damageTo = (s: GameState, id: string) =>
  s.eventLog.filter((ev) => ev.type === "DamageInflicted" && ev.minion === id) as Array<{ amount: number; aggravated?: boolean }>;

// ---------------------------------------------------------------------------
// Mantle of the Bestial Majesty (101161)
// "[pro] +1 stealth action. The acting vampire unlocks. Until his or her next
// unlock phase, damage from this vampire's hand strikes is aggravated.
// [PRO] As above, and this vampire gets +1 strength until his or her next
// unlock phase."  Blood cost 1.
// ---------------------------------------------------------------------------
describe("Mantle of the Bestial Majesty (101161)", () => {
  function mantleTable(level: "basic" | "superior") {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, strength: 1, disciplines: { pro: level } });
    s.seats[0]!.hand = [{ id: "mb", name: "Mantle of the Bestial Majesty" }];
    return s;
  }
  const play = (e: VtesEngine, level: string) =>
    runTrace(e, [
      ["Alice", `play:Mantle of the Bestial Majesty:${level}:V1`],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ]);
  /** Unblocked: pass everything until the action is gone. */
  const resolveUnblocked = (e: VtesEngine) => {
    for (let i = 0; i < 40 && e.state.frames.some((f) => f.kind === "action") && e.decision(); i++) {
      e.choose(ids(e).includes("pass") ? "pass" : ids(e)[0]!);
    }
  };

  it("is +1 stealth, costs 1 blood, and V1 unlocks once it succeeds (basic)", () => {
    const s = mantleTable("basic");
    const e = new VtesEngine(s, testRegistry);
    play(e, "basic");
    expect(currentStealth(s, actionId(s))).toBe(1);
    expect(find(s, "V1").locked).toBe(true);
    resolveUnblocked(e);
    expect(find(s, "V1").blood).toBe(4);
    expect(find(s, "V1").locked).toBe(false);
    expect(find(s, "V1").handStrikesAggravatedUntilUnlock).toBe(true);
  });

  it("basic does not give +1 strength; superior [PRO] does, until the next unlock phase", () => {
    const sb = mantleTable("basic");
    const eb = new VtesEngine(sb, testRegistry);
    play(eb, "basic");
    resolveUnblocked(eb);
    expect(find(sb, "V1").strengthUntilUnlock ?? 0).toBe(0);

    const ss = mantleTable("superior");
    const es = new VtesEngine(ss, testRegistry);
    play(es, "superior");
    resolveUnblocked(es);
    expect(find(ss, "V1").strengthUntilUnlock).toBe(1);
    expect(find(ss, "V1").handStrikesAggravatedUntilUnlock).toBe(true);
  });

  it("the superior mode is not offered to a vampire with only basic [pro]", () => {
    const s = mantleTable("basic");
    const e = new VtesEngine(s, testRegistry);
    expect(ids(e).some((o) => o.startsWith("play:Mantle of the Bestial Majesty:basic"))).toBe(true);
    expect(ids(e).some((o) => o.startsWith("play:Mantle of the Bestial Majesty:superior"))).toBe(false);
  });

  it("a blocked Mantle does nothing: no unlock, no aggravation, no strength", () => {
    const s = mantleTable("superior");
    // W has +2 intercept, so it beats Mantle's +1 stealth and may block.
    find(s, "W").attached.push({
      card: { id: "ic", name: "Fixture" }, locked: false, usedThisPhase: false, statics: { intercept: 2 }, tags: [],
    });
    const e = new VtesEngine(s, testRegistry);
    play(e, "superior");
    expect(until(e, (o) => o.id === "block:W")).not.toBeNull();
    settle(e);
    expect(find(s, "V1").handStrikesAggravatedUntilUnlock).toBeUndefined();
    expect(find(s, "V1").strengthUntilUnlock).toBeUndefined();
  });

  it("hand-strike damage is aggravated in a later combat this turn; the unlock sweep clears it", () => {
    const s = mantleTable("superior");
    Object.assign(find(s, "W"), { blood: 5, capacity: 6, strength: 0 });
    const e = new VtesEngine(s, testRegistry);
    play(e, "superior");
    resolveUnblocked(e);
    // V1 is unlocked again: bleed, get blocked, strike by hand.
    runTrace(e, [["Alice", "bleed:V1"]]);
    expect(until(e, (o) => o.id === "block:W")).not.toBeNull();
    settle(e);
    const hits = damageTo(s, "W");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.aggravated === true)).toBe(true);
    // strength 1 +1 (superior) is what lands.
    expect(hits[0]!.amount).toBe(2);
  });

  it("control: without Mantle the same hand strike is NOT aggravated", () => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, strength: 1 });
    Object.assign(find(s, "W"), { blood: 5, capacity: 6, strength: 0 });
    const e = intoCombat(s);
    settle(e);
    const hits = damageTo(s, "W");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => !h.aggravated)).toBe(true);
  });

  it("the flag and the strength are cleared in the controller's unlock sweep", () => {
    const s = mantleTable("superior");
    const m = find(s, "V1");
    m.handStrikesAggravatedUntilUnlock = true;
    m.strengthUntilUnlock = 1;
    m.locked = true;
    // Drive to the next Alice turn.
    const e = new VtesEngine(s, testRegistry);
    for (let i = 0; i < 400 && e.decision() && (m.handStrikesAggravatedUntilUnlock || m.strengthUntilUnlock); i++) {
      e.choose(quiet(e.decision()!.options).id);
    }
    expect(m.handStrikesAggravatedUntilUnlock).toBeUndefined();
    expect(m.strengthUntilUnlock).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Taunt the Caged Beast (101947)
// "[ani] Ⓓ Enter combat with any vampire, with an optional maneuver in that
// combat. [ANI] Choose a ready vampire controlled by your predator and
// another controlled by your prey (not usable when only one other Methuselah
// is in the game). The chosen vampires enter combat. If only one is ready at
// the end of that combat, he or she gains 4 blood."
// LSJ 20070319: [ANI] The prey goes first in the combat.
// ---------------------------------------------------------------------------
describe("Taunt the Caged Beast (101947)", () => {
  function tauntTable(tweak?: (s: GameState) => void) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, disciplines: { ani: "superior" } });
    // Alice's prey is Bob (W, M), her predator is Carol (N).
    Object.assign(find(s, "W"), { blood: 3, capacity: 5, strength: 1 });
    Object.assign(find(s, "N"), { blood: 3, capacity: 5, strength: 1 });
    s.seats[0]!.hand = [{ id: "tc", name: "Taunt the Caged Beast" }];
    tweak?.(s);
    return s;
  }
  const taunt = (e: VtesEngine, level: string) => ids(e).filter((o) => o.startsWith(`play:Taunt the Caged Beast:${level}:`));
  const cast = (e: VtesEngine, optId: string) =>
    runTrace(e, [["Alice", optId], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);

  it("[ANI] offers one option per (predator's vampire, prey's vampire) pair", () => {
    const e = new VtesEngine(tauntTable(), testRegistry);
    const sup = taunt(e, "superior");
    // Bob (prey) has W and M, Carol (predator) has N: two pairs.
    expect(sup.length).toBe(2);
    expect(sup.some((o) => o.includes(":W") && o.includes(":N"))).toBe(true);
    expect(sup.some((o) => o.includes(":M") && o.includes(":N"))).toBe(true);
  });

  it("[ANI] the PREY's vampire is the acting side and so goes first [LSJ 20070319]", () => {
    const s = tauntTable();
    const e = new VtesEngine(s, testRegistry);
    cast(e, taunt(e, "superior").find((o) => o.includes(":W"))!);
    for (let i = 0; i < 40 && !combatOf(e) && e.decision(); i++) e.choose(quiet(e.decision()!.options).id);
    const cf = combatOf(e)!;
    expect(cf).toBeDefined();
    expect(cf.acting).toBe("W");
    expect(cf.opposing).toBe("N");
    expect(cf.actingSeat).toBe("Bob");
    expect(cf.opposingSeat).toBe("Carol");
  });

  it("[ANI] if only one is ready at the end, that vampire gains 4 blood", () => {
    const s = tauntTable((st) => {
      Object.assign(find(st, "W"), { blood: 1, strength: 0 });
      Object.assign(find(st, "N"), { blood: 1, strength: 3 });
    });
    const e = new VtesEngine(s, testRegistry);
    cast(e, taunt(e, "superior").find((o) => o.includes(":W"))!);
    settle(e);
    expect(find(s, "W").inTorpor).toBe(true);
    expect(find(s, "N").blood).toBe(1 + 4);
  });

  it("[ANI] no blood when both are still ready at the end of the combat", () => {
    const s = tauntTable((st) => {
      Object.assign(find(st, "W"), { blood: 5, strength: 0 });
      Object.assign(find(st, "N"), { blood: 3, strength: 0 });
    });
    const e = new VtesEngine(s, testRegistry);
    cast(e, taunt(e, "superior").find((o) => o.includes(":W"))!);
    settle(e);
    expect(find(s, "W").inTorpor).toBeFalsy();
    expect(find(s, "N").blood).toBe(3);
    expect(find(s, "W").blood).toBe(5);
  });

  it("[ANI] the acting vampire is not in the combat; it takes no damage and its blood is unchanged", () => {
    const s = tauntTable();
    const e = new VtesEngine(s, testRegistry);
    cast(e, taunt(e, "superior").find((o) => o.includes(":W"))!);
    settle(e);
    expect(find(s, "V1").blood).toBe(5);
    expect(s.eventLog.some((ev) => ev.type === "CombatBegan" && (ev.acting === "V1" || ev.opposing === "V1"))).toBe(false);
  });

  it("[ANI] a vampire in torpor cannot be chosen, and with only one other Methuselah it is not usable", () => {
    const e = new VtesEngine(tauntTable((st) => { Object.assign(find(st, "M"), { inTorpor: true }); }), testRegistry);
    expect(taunt(e, "superior").every((o) => !o.includes(":M"))).toBe(true);
    expect(taunt(e, "superior").length).toBe(1);
    // Two Methuselahs: predator and prey are the same one.
    const two = tauntTable((st) => { st.seats[2]!.ousted = true; });
    expect(taunt(new VtesEngine(two, testRegistry), "superior")).toEqual([]);
    // Control: the basic mode is still there for the two-player table.
    expect(taunt(new VtesEngine(two, testRegistry), "basic").length).toBeGreaterThan(0);
  });

  it("[ani] Ⓓ enters combat with any vampire (not an ally), with an optional maneuver", () => {
    const s = tauntTable((st) => {
      st.seats[1]!.minions.push(makeAlly("AL", "Bob", 3));
    });
    const e = new VtesEngine(s, testRegistry);
    const basic = taunt(e, "basic");
    expect(basic.some((o) => o.includes(":W"))).toBe(true);
    expect(basic.some((o) => o.includes(":N"))).toBe(true);
    expect(basic.some((o) => o.includes(":AL"))).toBe(false);
    cast(e, basic.find((o) => o.includes(":W"))!);
    for (let i = 0; i < 60 && !combatOf(e) && e.decision(); i++) e.choose(quiet(e.decision()!.options).id);
    const cf = combatOf(e)!;
    expect(cf.acting).toBe("V1");
    expect(cf.opposing).toBe("W");
    expect((cf.maneuverCredits?.acting ?? 0) + (cf.maneuverCreditsRound?.acting ?? 0) + ids(e).filter((o) => o.startsWith("maneuver:")).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Unholy Penance (102072), 1 blood
// "[pre] Strike: combat ends. [PRE] As above, and put this card on the
// opposing minion (ranged). The striking vampire gets +1 bleed against this
// minion's controller. This minion may burn this card as a +1 stealth action.
// A minion can have only one Unholy Penance."
// RTR 19970630: the additional effect takes place after the end of combat.
// G00071 (RTR 20020501, LSJ 19980109): if combat continues or a new combat
// begins, the after-combat effect does not happen.
// rules-judge (SURE): the +1 bleed is a lasting static of the attached card,
// for the vampire that struck, against the Methuselah controlling the bearer.
// ---------------------------------------------------------------------------
describe("Unholy Penance (102072)", () => {
  function penanceTable(level: "basic" | "superior", tweak?: (s: GameState) => void) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, strength: 0, disciplines: { pre: level } });
    Object.assign(find(s, "W"), { blood: 5, capacity: 6, strength: 0 });
    s.seats[0]!.hand = [{ id: "up", name: "Unholy Penance" }];
    tweak?.(s);
    return s;
  }
  const strikeIds = (e: VtesEngine, level: string) =>
    ids(e).filter((o) => o.startsWith(`play:Unholy Penance:${level}`));
  /** Into combat, play Unholy Penance at `level` as soon as it is offered, settle. */
  function fight(s: GameState, level: "basic" | "superior"): VtesEngine {
    const e = intoCombat(s);
    expect(until(e, (o) => o.id.startsWith(`play:Unholy Penance:${level}`)), "offered").not.toBeNull();
    return e;
  }
  const penance = (s: GameState) => find(s, "W").attached.find((p) => p.card.name === "Unholy Penance");
  const nextBleed = (s: GameState, e: VtesEngine): number => {
    find(s, "V1").locked = false;
    find(s, "V1").bledThisTurn = false;
    runTrace(e, [["Alice", "bleed:V1"]]);
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    return currentBleed(s, af);
  };

  it("[PRE] ends combat, and AFTER it the card lands on the opposing minion, remembered for the striker", () => {
    const s = penanceTable("superior");
    const e = fight(s, "superior");
    // While combat is still on, it is not yet attached.
    expect(penance(s)).toBeUndefined();
    settle(e);
    expect(s.eventLog.some((ev) => ev.type === "CombatEnded")).toBe(true);
    expect(penance(s)).toBeDefined();
    expect(penance(s)!.playedBy).toBe("V1");
    expect(s.seats[0]!.ashHeap?.some((c) => c.name === "Unholy Penance") ?? false).toBe(false);
    expect(find(s, "V1").blood).toBe(4); // the card's 1 blood
  });

  it("the striking vampire gets +1 bleed against the bearer's controller, for as long as it stays on", () => {
    const s = penanceTable("superior");
    const e = fight(s, "superior");
    settle(e);
    // Back to the minion phase: V1 bleeds Bob again, with +1.
    const withCard = nextBleed(s, e);
    expect(withCard).toBe(find(s, "V1").bleedAmount + 1);
  });

  it("control: the same vampire's bleed is unchanged when nothing is attached (basic mode)", () => {
    const s = penanceTable("basic");
    const e = fight(s, "basic");
    settle(e);
    expect(penance(s)).toBeUndefined();
    expect(s.eventLog.some((ev) => ev.type === "CombatEnded")).toBe(true);
    expect(nextBleed(s, e)).toBe(find(s, "V1").bleedAmount);
  });

  it("negative space: the bonus is for the striker only, not for another vampire of the same Methuselah", () => {
    const s = penanceTable("superior", (st) => {
      st.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 5, capacity: 6 }));
    });
    const e = fight(s, "superior");
    settle(e);
    find(s, "V2").locked = false;
    find(s, "V2").bledThisTurn = false;
    runTrace(e, [["Alice", "bleed:V2"]]);
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentBleed(s, af)).toBe(find(s, "V2").bleedAmount);
  });

  it("A minion can have only one Unholy Penance: a second copy does not attach", () => {
    const s = penanceTable("superior", (st) => {
      find(st, "W").attached.push({
        card: { id: "old", name: "Unholy Penance" }, locked: false, usedThisPhase: false,
        statics: { bleedForPlayedBy: 1 }, tags: ["Unholy Penance"], playedBy: "V1",
      });
    });
    const e = fight(s, "superior");
    settle(e);
    expect(find(s, "W").attached.filter((p) => p.card.name === "Unholy Penance").length).toBe(1);
    expect(find(s, "W").attached.find((p) => p.card.name === "Unholy Penance")!.card.id).toBe("old");
  });

  it("RTR 20020501 / LSJ 19980109: if combat continues into a new combat, nothing is attached", () => {
    const s = penanceTable("superior");
    const e = fight(s, "superior");
    // Step until the strike has been resolved and the rider is on the frame.
    for (let i = 0; i < 60 && combatOf(e) && !combatOf(e)!.afterCombatEnds.some((r) => r.kind === "attachOpposing"); i++) {
      e.choose(quiet(e.decision()!.options).id);
    }
    const cf = combatOf(e)!;
    const rider = cf.afterCombatEnds.find((r) => r.kind === "attachOpposing");
    expect(rider, "the rider is installed with the strike").toBeDefined();
    expect(rider!.lostIfFollowupCombat).toBe(true);
    // A new combat is queued behind this one (Psyche!): the rider is lost.
    cf.queuedFollowupCombat = { acting: "V1", opposing: "W", via: "psyche" };
    settle(e);
    expect(penance(s)).toBeUndefined();
  });

  it("RTR 19970630: nothing is attached while the combat is still going on", () => {
    const s = penanceTable("superior");
    const e = fight(s, "superior");
    expect(combatOf(e)).toBeDefined();
    expect(penance(s)).toBeUndefined();
  });

  it("the bearer may burn it as a +1 stealth action; the bonus is gone with it", () => {
    const s = threeSeatGame();
    const tf = s.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    find(s, "W").attached.push({
      card: { id: "up", name: "Unholy Penance" }, controller: "Alice", locked: false, usedThisPhase: false,
      statics: { bleedForPlayedBy: 1 }, tags: ["Unholy Penance"], playedBy: "V1",
    });
    const e = new VtesEngine(s, testRegistry);
    const burn = ids(e).filter((o) => o.startsWith("act:Unholy Penance:up:"));
    expect(burn.some((o) => o.endsWith(":W"))).toBe(true);
    expect(burn.some((o) => o.endsWith(":M"))).toBe(false);
    runTrace(e, [["Bob", burn.find((o) => o.endsWith(":W"))!]]);
    expect(currentStealth(s, actionId(s))).toBe(1);
    for (let i = 0; i < 40 && s.frames.some((f) => f.kind === "action") && e.decision(); i++) {
      e.choose(ids(e).includes("pass") ? "pass" : ids(e)[0]!);
    }
    expect(find(s, "W").attached.some((p) => p.card.name === "Unholy Penance")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Hell-for-Leather (100910)
// "Requires an Anarch. Only one Hell-for-Leather can be played at a given
// Discipline each combat. [ani] Strike: dodge, with 1 additional strike
// (limited). [cel] Additional strike that does not count against the limit.
// [obt] Only usable if this Anarch is ready and the opposing minion is not.
// The opposing minion's controller burns 2 pool."
// LSJ 20001206 / ANK 20211124: a limited additional strike can be played
// before or after the [cel] one. G00086 (LSJ 20011204-3, PIB 20130704): a
// multi-Discipline card counts as requiring the Discipline it is played at.
// rules-judge: all three are BASIC; the limit is table-wide, per Discipline.
// The [obt] window (End of Round) is UNSURE -> hard-cases.md.
// ---------------------------------------------------------------------------
describe("Hell-for-Leather (100910)", () => {
  function hfl(tweak?: (s: GameState) => void) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), {
      blood: 5, capacity: 6, strength: 1, sect: "anarch",
      disciplines: { ani: "basic", cel: "basic", obt: "basic" },
    });
    Object.assign(find(s, "W"), { blood: 6, capacity: 6, strength: 1, sect: "anarch", disciplines: { ani: "basic", cel: "basic", obt: "basic" } });
    s.seats[0]!.hand = [{ id: "h1", name: "Hell-for-Leather" }, { id: "h2", name: "Hell-for-Leather" }];
    s.seats[1]!.hand = [{ id: "bh", name: "Hell-for-Leather" }];
    tweak?.(s);
    return s;
  }
  const offered = (e: VtesEngine, variant: string, seat?: string) =>
    (e.decision()?.options ?? []).filter((o) => o.id.startsWith("play:Hell-for-Leather:") && o.id.includes(variant) && (!seat || e.decision()!.seat === seat));
  const playedFor = (s: GameState, v: string) =>
    (combatOf({ state: s } as unknown as VtesEngine)?.playedHistory ?? []).filter((h) => h.variant === v);

  it("is offered to an Anarch in combat at the chooseStrike window, not to a non-Anarch", () => {
    const e = intoCombat(hfl());
    expect(until(e, (o) => o.id.startsWith("play:Hell-for-Leather:"))).not.toBeNull();
    const e2 = intoCombat(hfl((s) => { find(s, "V1").sect = "camarilla"; }));
    expect(appears(e2, (o) => o.id.startsWith("play:Hell-for-Leather:") && e2.decision()!.seat === "Alice", 40)).toBe(false);
  });

  it("[ani] Strike: dodge with 1 additional strike (limited); [cel] the extra strike is not limited", () => {
    const e = intoCombat(hfl());
    const o = until(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes("ani"));
    expect(o, "ani offered").not.toBeNull();
    const h = combatOf(e)!.playedHistory!.find((x) => x.name === "Hell-for-Leather")!;
    expect(h.mode).toBe("basic");
    expect(h.variant).toBe("ani");
    expect(h.addlCount).toBe(1);
    expect(h.addlLimited).toBe(true);
    let dodged = false;
    for (let i = 0; i < 20 && combatOf(e) && e.decision() && !dodged; i++) {
      dodged = combatOf(e)!.strikes.acting?.dodge === true;
      if (!dodged) e.choose(quiet(e.decision()!.options).id);
    }
    expect(dodged).toBe(true);

    const e2 = intoCombat(hfl());
    const c = until(e2, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes("cel"));
    expect(c, "cel offered").not.toBeNull();
    const h2 = combatOf(e2)!.playedHistory!.find((x) => x.name === "Hell-for-Leather")!;
    expect(h2.variant).toBe("cel");
    expect(h2.addlCount).toBe(1);
    expect(h2.addlLimited).toBe(false);
  });

  it("only one Hell-for-Leather per Discipline each combat, counting BOTH combatants", () => {
    const s = hfl();
    const e = intoCombat(s);
    expect(until(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes("ani"))).not.toBeNull();
    // Neither V1's second copy nor Bob's copy may be played at [ani] again...
    const anis: string[] = [];
    const cels: string[] = [];
    for (let i = 0; i < 60 && combatOf(e) && e.decision(); i++) {
      const dp = e.decision()!;
      anis.push(...dp.options.filter((o) => o.id.startsWith("play:Hell-for-Leather:") && o.id.includes(":ani")).map((o) => o.id));
      cels.push(...dp.options.filter((o) => o.id.startsWith("play:Hell-for-Leather:") && o.id.includes(":cel")).map((o) => o.id));
      e.choose(quiet(dp.options).id);
    }
    expect(anis).toEqual([]);
    // ...but a different Discipline is still free (positive control).
    expect(cels.length).toBeGreaterThan(0);
    void playedFor;
  });

  it("the limit is per combat: a new combat may play [ani] again", () => {
    const s = hfl();
    const e = intoCombat(s);
    until(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":ani"));
    const first = combatOf(e)!;
    expect(first.playedHistory!.filter((p) => p.variant === "ani").length).toBe(1);
    settle(e);
    // A fresh combat frame has an empty history, so the gate is open again.
    const e2 = intoCombat(hfl());
    expect(appears(e2, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":ani"), 40)).toBe(true);
  });

  it("[obt] is not offered while the opposing minion is still ready", () => {
    const e = intoCombat(hfl());
    expect(appears(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":obt"), 80)).toBe(false);
  });

  it("[obt] after the opposing Anarch left the ready region: its controller burns 2 pool", () => {
    const s = hfl((st) => {
      Object.assign(find(st, "W"), { blood: 1, strength: 0 });
      Object.assign(find(st, "V1"), { strength: 4 });
      st.seats[0]!.hand = [{ id: "h1", name: "Hell-for-Leather" }];
      st.seats[1]!.hand = [];
    });
    const e = intoCombat(s);
    const pool = s.seats[1]!.pool;
    // V1 hits W into torpor; at End of Round V1 is ready and W is not.
    expect(until(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":obt"))).not.toBeNull();
    settle(e);
    expect(find(s, "W").inTorpor).toBe(true);
    expect(s.seats[1]!.pool).toBe(pool - 2);
  });

  it("[obt] negative: not offered when this Anarch is the one who left the ready region", () => {
    const s = hfl((st) => {
      Object.assign(find(st, "V1"), { blood: 1, strength: 0 });
      Object.assign(find(st, "W"), { blood: 6, strength: 4 });
      st.seats[0]!.hand = [{ id: "h1", name: "Hell-for-Leather" }];
      st.seats[1]!.hand = [];
    });
    const e = intoCombat(s);
    expect(appears(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":obt") && e.decision()!.seat === "Alice", 80)).toBe(false);
    expect(find(s, "V1").inTorpor).toBe(true);
  });

  it("LSJ 20001206 / ANK 20211124: a limited additional strike can be played before or after [cel]'s", () => {
    // Not applicable to this card's own gate: the [cel] mode is NOT limited,
    // and [ani]'s is; both orders are free of the table-wide Discipline
    // limit because they are different Disciplines.
    const e = intoCombat(hfl());
    expect(until(e, (x) => x.id.startsWith("play:Hell-for-Leather:") && x.id.includes(":cel"))).not.toBeNull();
    let anisAfterCel = 0;
    for (let i = 0; i < 40 && combatOf(e) && e.decision(); i++) {
      anisAfterCel += e.decision()!.options.filter((o) => o.id.startsWith("play:Hell-for-Leather:") && o.id.includes(":ani")).length;
      e.choose(quiet(e.decision()!.options).id);
    }
    expect(anisAfterCel).toBeGreaterThan(0);
  });

  // LSJ 20011204-3 / PIB 20130704 (multi-Discipline): in play a copy counts as the
  // Discipline it is played at — pinned by `h.variant`/`h.mode` above; the
  // hand/ash heap "requires every Discipline" reading is not applicable (no
  // card in this pool asks what a card in hand requires).
});

// ---------------------------------------------------------------------------
// Skin of Night (101790)
// "[for] This vampire treats aggravated damage as normal damage for the
// remainder of this round. [FOR] As above, and prevent 1 damage."
// LSJ 20001114: [FOR] cannot be used if there is no damage to prevent.
// (The conversion/aggravated interplay is pinned in armour.test.ts and
// library-verify-wave-322/324; this adds the amount, the timing and the round.)
// ---------------------------------------------------------------------------
describe("Skin of Night (101790)", () => {
  function skin(opts: { damage: number; aggravated?: boolean }) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, capacity: 6, disciplines: { for: "superior" } });
    Object.assign(find(s, "M"), { blood: 4 });
    s.seats[0]!.hand.push({ id: "son", name: "Skin of Night" });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const cf = combatOf(e)!;
    cf.strengthBonusRound.opposing += opts.damage - 1;
    if (opts.aggravated) cf.handStrikesAggravated.opposing = true;
    return { s, e, cf };
  }
  function toDamageWindow(e: VtesEngine): string[] {
    for (let i = 0; i < 16; i++) {
      const dp = e.decision();
      if (!dp) return [];
      if (dp.window === "combat.damageResolution") return dp.options.map((o) => o.id);
      e.choose(quiet(dp.options).id);
    }
    return [];
  }

  it("[FOR] prevents exactly 1 damage (3 damage -> 2 land) and also converts aggravated", () => {
    const { s, e, cf } = skin({ damage: 3 });
    const opts = toDamageWindow(e);
    const sup = opts.find((o) => o.startsWith("play:Skin of Night:superior"));
    expect(sup, "offered against normal damage").toBeDefined();
    e.choose(sup!);
    for (let i = 0; i < 12 && !(combatOf(e)?.aggravatedAsNormalRound ?? []).includes("V1"); i++) e.choose(quiet(e.decision()!.options).id);
    expect(combatOf(e)!.aggravatedAsNormalRound).toContain("V1");
    settle(e);
    // 3 damage, 1 prevented: 2 mended with blood (5 -> 3); without Skin of
    // Night it would be 5 -> 2.
    expect(find(s, "V1").blood).toBe(3);
    expect(find(s, "V1").inTorpor).toBeFalsy();
  });

  it("[for] basic prevents nothing: all 3 damage lands, converted from aggravated", () => {
    const { s, e } = skin({ damage: 3, aggravated: true });
    const opts = toDamageWindow(e);
    const basic = opts.find((o) => o.startsWith("play:Skin of Night:basic"));
    expect(basic).toBeDefined();
    e.choose(basic!);
    settle(e);
    expect(damageTo(s, "V1").reduce((n, h) => n + h.amount, 0)).toBe(3);
    expect(find(s, "V1").inTorpor).toBeFalsy();
    expect(find(s, "V1").blood).toBe(2);
  });

  it("LSJ 20001114: the superior is not offered when there is no damage to prevent", () => {
    // A strength-0 strike deals nothing: no damage window ever opens.
    const { e } = skin({ damage: 0 });
    let offered = false;
    for (let i = 0; i < 40 && e.decision() && combatOf(e); i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Skin of Night:superior"))) offered = true;
      e.choose(quiet(dp.options).id);
    }
    expect(offered).toBe(false);
    // Positive control: with damage coming it IS offered (previous tests).
  });

  it("the conversion lasts only for the remainder of THIS round", () => {
    const { e, cf: cf0 } = skin({ damage: 2, aggravated: true });
    const roundNo = cf0.round;
    const opts = toDamageWindow(e);
    e.choose(opts.find((o) => o.startsWith("play:Skin of Night:basic"))!);
    for (let i = 0; i < 12 && !(combatOf(e)?.aggravatedAsNormalRound ?? []).includes("V1"); i++) e.choose(quiet(e.decision()!.options).id);
    expect(combatOf(e)!.aggravatedAsNormalRound).toContain("V1");
    // Step to the next round (or the end of combat): the round list is cleared.
    for (let i = 0; i < 60 && combatOf(e) && combatOf(e)!.round === roundNo && e.decision(); i++) {
      e.choose(quiet(e.decision()!.options).id);
    }
    const now = combatOf(e);
    if (now) expect(now.aggravatedAsNormalRound ?? []).not.toContain("V1");
    expect(((combatOf(e) as unknown as { aggravatedAsNormalCombat?: string[] } | undefined)?.aggravatedAsNormalCombat ?? [])).not.toContain("V1");
  });
});


// ---------------------------------------------------------------------------
// Saatet-ta (101665)
// "Unique mummy with 2 life. 2 strength, 1 bleed. During an action, Saatet-ta
// can lock to give a Follower of Set (Ministry) you control +1 stealth, +1
// intercept, or +1 bleed. If she is burned, shuffle her into her owner's
// library."
// ---------------------------------------------------------------------------
describe("Saatet-ta (101665)", () => {
  function sa(seatId: "Alice" | "Bob", tweak?: (s: GameState) => void) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { clan: "Ministry", blood: 5, capacity: 6 });
    Object.assign(find(s, "W"), { clan: "Ministry", blood: 5, capacity: 6 });
    const stats = testRegistry["Saatet-ta"]!.allyEntry!(null);
    const self = { card: { id: "st", name: "Saatet-ta" }, locked: false, usedThisPhase: false, statics: stats.statics ?? {}, tags: stats.tags ?? [] };
    const ally = makeAlly("st", seatId, 2, { name: "Saatet-ta", attached: [self], strength: 2, bleedAmount: 1 });
    s.seats.find((x) => x.id === seatId)!.minions.push(ally);
    tweak?.(s);
    return s;
  }
  const lockOf = (s: GameState) => find(s, "st").attached.find((p) => p.card.name === "Saatet-ta")!.locked;
  const actionFrame = (s: GameState) => {
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action frame");
    return af;
  };
  /** Alice's V1 bleeds, the announce passes go round, then Bob blocks with W. */
  const toBlockWindow = (e: VtesEngine) =>
    runTrace(e, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
  const walk = (e: VtesEngine, pred: (o: string[], w: string) => boolean, limit = 40): boolean => {
    for (let i = 0; i < limit; i++) {
      const dp = e.decision();
      if (!dp) return false;
      if (pred(dp.options.map((o) => o.id), dp.window)) return true;
      e.choose(quiet(dp.options).id);
    }
    return false;
  };

  it("stealth: when stealth is needed, locks her and gives the acting Follower of Set +1 stealth", () => {
    const s = sa("Alice");
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    runTrace(e, [["Alice", "pass"], ["Bob", "block:W"]]);
    expect(walk(e, (o) => o.includes("ability:Saatet-ta:st:stealth"))).toBe(true);
    const before = currentStealth(s, actionFrame(s).actionId);
    e.choose("ability:Saatet-ta:st:stealth");
    expect(currentStealth(s, actionFrame(s).actionId)).toBe(before + 1);
    expect(lockOf(s)).toBe(true);
    // One lock, one answer: she offers nothing more this action.
    expect(walk(e, (o) => o.some((i) => i.startsWith("ability:Saatet-ta")), 12)).toBe(false);
  });

  it("bleed: +1 bleed on a bleed action", () => {
    const s = sa("Alice");
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    const base = currentBleed(s, actionFrame(s));
    expect(walk(e, (o) => o.includes("ability:Saatet-ta:st:bleed"))).toBe(true);
    e.choose("ability:Saatet-ta:st:bleed");
    expect(currentBleed(s, actionFrame(s))).toBe(base + 1);
    expect(lockOf(s)).toBe(true);
  });

  it("ANK 20231124: the bleed grant is offered only while the bleed is unresolved (never once it has resolved)", () => {
    const s = sa("Alice");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    const seen: string[] = [];
    for (let i = 0; i < 60 && e.decision() && s.frames.some((f) => f.kind === "action"); i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id === "ability:Saatet-ta:st:bleed")) seen.push(dp.window);
      e.choose(quiet(dp.options).id);
    }
    expect(seen.length).toBeGreaterThan(0);
    // The bleed itself resolved with the base amount: she was never used.
    expect(lockOf(s)).toBe(false);
    expect(seen.every((w) => w.startsWith("action."))).toBe(true);
    // After the action is gone, nothing of hers is on the table.
    expect(walk(e, (o) => o.some((i) => i.startsWith("ability:Saatet-ta")), 3)).toBe(false);
  });

  it("negative space: not offered on a hunt (no bleed to add to)", () => {
    const s = sa("Alice");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"]]);
    expect(walk(e, (o) => o.some((i) => i === "ability:Saatet-ta:st:bleed"), 30)).toBe(false);
  });

  it("negative space: nothing for a non-Ministry actor", () => {
    const s = sa("Alice", (st) => { find(st, "V1").clan = "Ventrue"; });
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    expect(walk(e, (o) => o.some((i) => i.startsWith("ability:Saatet-ta")), 12)).toBe(false);
  });

  it("negative space: not for another Methuselah's Ministry vampire (you control)", () => {
    const s = sa("Bob");
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    expect(walk(e, (o) => o.some((i) => i === "ability:Saatet-ta:st:stealth" || i === "ability:Saatet-ta:st:bleed"), 12)).toBe(false);
  });

  it("intercept: gives her controller's Ministry blocker +1 intercept when it is needed", () => {
    const s = sa("Bob", (st) => {
      find(st, "V1").attached.push({ card: { id: "sx", name: "Fixture" }, locked: false, usedThisPhase: false, statics: { stealth: 1 }, tags: [] });
    });
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    runTrace(e, [["Alice", "pass"]]);
    // Bob attempts to block with W (intercept 0 vs stealth 1): she is offered.
    const dp = e.decision()!;
    expect(dp.options.some((o) => o.id === "block:W")).toBe(true);
    e.choose("block:W");
    expect(walk(e, (o) => o.includes("ability:Saatet-ta:st:intercept"))).toBe(true);
    const before = lockOf(s);
    e.choose("ability:Saatet-ta:st:intercept");
    expect(before).toBe(false);
    expect(lockOf(s)).toBe(true);
  });

  it("ANK 20180517: she can lock the turn she was recruited", () => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { clan: "Ministry", blood: 5, capacity: 6 });
    // She is put into play as an ally by the engine, then V1 (Ministry) bleeds.
    const stats = testRegistry["Saatet-ta"]!.allyEntry!(null);
    const self = { card: { id: "st", name: "Saatet-ta" }, locked: false, usedThisPhase: false, statics: stats.statics ?? {}, tags: stats.tags ?? [], enteredThisTurn: true };
    s.seats[0]!.minions.push(makeAlly("st", "Alice", 2, { name: "Saatet-ta", attached: [self as never], strength: 2, bleedAmount: 1 }));
    const e = new VtesEngine(s, testRegistry);
    toBlockWindow(e);
    expect(walk(e, (o) => o.includes("ability:Saatet-ta:st:bleed"))).toBe(true);
  });

  it("ANK 20200813: burned, she is shuffled into her owner's library (not the ash heap)", () => {
    const s = sa("Alice");
    const e = new VtesEngine(s, testRegistry);
    e.burnMinion("st");
    expect(s.seats[0]!.minions.some((m) => m.id === "st")).toBe(false);
    expect(s.seats[0]!.library.some((c) => c.name === "Saatet-ta")).toBe(true);
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.name === "Saatet-ta")).toBe(false);
  });

  it("RTR 20010711: discarded from hand she goes to the ash heap, NOT the library", () => {
    const s = threeSeatGame();
    s.seats[0]!.hand = [{ id: "sh", name: "Saatet-ta" }];
    const e = new VtesEngine(s, testRegistry);
    // Walk to the discard phase and discard her.
    let discarded = false;
    for (let i = 0; i < 20 && e.decision(); i++) {
      const dp = e.decision()!;
      const d = dp.options.find((o) => o.id.startsWith("discard:") && o.id.includes("sh"));
      if (d) { e.choose(d.id); discarded = true; break; }
      e.choose((dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(discarded).toBe(true);
    expect(s.seats[0]!.library.some((c) => c.id === "sh")).toBe(false);
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.id === "sh")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Murmur of the False Will (101256)
// "[dom] +1 bleed. (modifier, only during a bleed; limited)
//  [DOM] Only usable if a younger vampire is bleeding you, after blocks are
//  declined. Lock this vampire. Change the target of the bleed to another
//  Methuselah other than the acting minion's controller."  (reaction)
// Group G00106 (change the target of a bleed) rulings below.
// ---------------------------------------------------------------------------
describe("Murmur of the False Will (101256)", () => {
  const BLEED_TO_MODIFIER: Array<[string, string]> = [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  function table(tweak?: (s: GameState) => void) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { capacity: 3, blood: 3, disciplines: { dom: "superior" } });
    Object.assign(find(s, "W"), { capacity: 6, disciplines: { dom: "superior" } });
    s.seats[0]!.hand = [{ id: "mu", name: "Murmur of the False Will" }, { id: "mu2", name: "Murmur of the False Will" }];
    s.seats[1]!.hand = [{ id: "bm", name: "Murmur of the False Will" }];
    tweak?.(s);
    return s;
  }

  it("[dom] gives the acting minion +1 bleed", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, BLEED_TO_MODIFIER);
    const base = currentBleed(s, actionFrame517(s));
    runTrace(e, [["Alice", "play:Murmur of the False Will:basic:V1:mu"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(currentBleed(s, actionFrame517(s))).toBe(base + 1);
  });

  it("the +1 bleed is LIMITED: a second limited bonus is not offered the same action (p. 10)", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...BLEED_TO_MODIFIER, ["Alice", "play:Murmur of the False Will:basic:V1:mu"]]);
    // Alice gets another go at the modifier window after the pass cycle.
    for (let i = 0; i < 8 && e.decision() && e.decision()!.seat !== "Alice"; i++) e.choose("pass");
    expect(ids(e).some((o) => o.startsWith("play:Murmur of the False Will:basic"))).toBe(false);
  });

  it("[dom] is a modifier only during a bleed: not offered on a hunt", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"]]);
    expect(appears(e, (o) => o.id.startsWith("play:Murmur of the False Will:basic"), 8)).toBe(false);
  });

  it("[DOM] redirects a younger vampire's bleed to another Methuselah, locking the reactor", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...BLEED_TO_MODIFIER, ["Alice", "pass"], ["Bob", "play:Murmur of the False Will:superior:W:Carol"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(s, "W").locked).toBe(true);
    expect(actionFrame517(s).target).toBe("Carol");
  });

  it("LSJ 20061213 / ANK 20211003: only after blocks are declined — not while the block window is open", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    // Bob's block decision: blocking is on the table, Murmur is not.
    expect(ids(e).some((o) => o.startsWith("block:"))).toBe(true);
    expect(ids(e).some((o) => o.includes("Murmur"))).toBe(false);
    // Declining to block opens it (ANK 20211003: after a block attempt fails too).
    e.choose("pass");
    expect(walkFor(e, (o) => o.some((i) => i.startsWith("play:Murmur of the False Will:superior:W:Carol")))).toBe(true);
  });

  it("PIB 20130711: the new target is never the actor's controller, nor the reactor, nor an ousted Methuselah", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...BLEED_TO_MODIFIER, ["Alice", "pass"]]);
    const mu = ids(e).filter((o) => o.startsWith("play:Murmur of the False Will:superior"));
    expect(mu).toEqual(["play:Murmur of the False Will:superior:W:Carol:bm"]);
    // Ousted Carol is an invalid target: nothing is offered (the only other candidate).
    const s2 = table((st) => { st.seats[2]!.ousted = true; });
    const e2 = new VtesEngine(s2, testRegistry);
    runTrace(e2, BLEED_TO_MODIFIER.filter(([w]) => w !== "Carol"));
    runTrace(e2, [["Alice", "pass"]]);
    expect(ids(e2).some((o) => o.includes("Murmur"))).toBe(false);
  });

  it("[DOM] needs the bleeder to be YOUNGER: an equal-age vampire is not redirected", () => {
    const s = table((st) => { find(st, "V1").capacity = 6; });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...BLEED_TO_MODIFIER, ["Alice", "pass"]]);
    expect(ids(e).some((o) => o.includes("Murmur"))).toBe(false);
  });

  it("LSJ 19980105: a redirect after resolution has begun is not possible — once the bleed resolves the card is not offered", () => {
    const s = table();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...BLEED_TO_MODIFIER, ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // The bleed went through unredirected; nothing of the card is left on offer.
    expect(s.frames.some((f) => f.kind === "action")).toBe(false);
    expect(ids(e).some((o) => o.includes("Murmur"))).toBe(false);
  });

  // LSJ 20061211 (cancelled as played -> blocks have been declined): not
  // applicable — Murmur has no cancel clause; it redirects, it does not cancel.
});

function actionFrame517(s: GameState) {
  const af = s.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action frame");
  return af;
}
function walkFor(e: VtesEngine, pred: (o: string[]) => boolean, limit = 20): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) return false;
    if (pred(dp.options.map((o) => o.id))) return true;
    e.choose(quiet(dp.options).id);
  }
  return false;
}
