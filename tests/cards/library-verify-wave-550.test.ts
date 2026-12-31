/**
 * Wave 550 — TWDA tier-0 cards: Stone Travel, Invoking the Beast, the two
 * Predator cards, Well-Marked, Thrown Sewer Lid, and the crypt printed
 * abilities of Black Annis, Matata, Jubal and Sanjo. Official text:
 * data/vtes-raw.json.
 *
 * Group rulings of the cancel window that are not specific to these cards
 * (engine-level, exercised by the cancel suites):
 * // G00058 LSJ 20061207, LSJ 20061013, LSJ 20080630, LSJ 20011023,
 * // ANK 20190104, LSJ 19980212, LSJ 20030224, LSJ 20060106: not applicable —
 * // they govern the as-played window, not these cards' own clauses.
 * // G00060 LSJ 20051113 and G00155 ANK 20260216 (frenzy reflex, cost still
 * // paid): library-verify-wave-165.test.ts plays each [REFLEX] mode's spec.
 * // G00086 LSJ 20011204-3 / PIB 20130704 (Stone Travel as a multi-Discipline
 * // card): not applicable — no clause of the card reads it.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentBleed, currentIntercept, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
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
};
const settle = (t: T) => {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t);
};
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  state.seats[2]!.hand = [];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Re-read the state after editing it. */
const rebuild = (t: T) => {
  t.engine = new VtesEngine(t.state, testRegistry);
};
function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}
const combatFrame = (t: T) => {
  const cf = t.state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat");
  return cf;
};
const actionId = (t: T) => {
  const af = t.state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return af.actionId;
};

// ---------------------------------------------------------------------------
describe("Stone Travel (101875)", () => {
  /** V1 bleeds, W blocks with `intercept`, so stealth is needed. */
  function blocking(disciplines: Record<string, "basic" | "superior">, blood = 6, intercept = 0): T {
    const t = board(["Stone Travel"], { disciplines });
    if (intercept) {
      find(t.state, "W").attached.push({
        card: { id: "eye", name: "Sport Bike" }, controller: "Bob", owner: "Bob",
        locked: false, usedThisPhase: false, statics: { intercept }, tags: [],
      });
      rebuild(t);
    }
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    // Set after announcing: a vampire at 0 blood could only hunt (p. 21).
    find(t.state, "V1").blood = blood;
    rebuild(t);
    return t;
  }
  const stone = card("Stone Travel");

  it("G00065 ANK 20210226: [obt] burns exactly 1 blood for +1 stealth", () => {
    const t = blocking({ obt: "basic" });
    take(t, stone);
    until(t, () => currentStealth(t.state, actionId(t)) > 0, 8);
    expect(currentStealth(t.state, actionId(t))).toBe(1);
    expect(find(t.state, "V1").blood).toBe(5);
  });
  it("G00097 ANK 20210226: [obt] is not offered with no blood to burn; [myt] is, and burns nothing", () => {
    expect(until(blocking({ obt: "basic" }, 0), stone, 6)).toBeUndefined();
    expect(until(blocking({ obt: "basic" }, 1), stone, 6)).toBeDefined();
    const t = blocking({ myt: "basic" }, 2);
    take(t, stone);
    until(t, () => currentStealth(t.state, actionId(t)) > 0, 8);
    expect(currentStealth(t.state, actionId(t))).toBe(1);
    expect(find(t.state, "V1").blood).toBe(2);
  });
  it("needs one of the two Disciplines; [MYT] needs superior", () => {
    expect(until(blocking({}), stone, 6)).toBeUndefined();
    const t = blocking({ myt: "basic" });
    until(t, stone, 6);
    expect(ids(t).some((o) => o.startsWith("play:Stone Travel:superior"))).toBe(false);
  });

  it("[MYT]: if blocked, the actor may cancel the combat; the action stays blocked", () => {
    const t = blocking({ myt: "superior" }, 6, 3);
    take(t, (o) => o.startsWith("play:Stone Travel:superior"));
    const yes = until(t, (o) => o.endsWith("cancelBlockCombat:yes"));
    expect(yes).toBeDefined();
    expect(t.engine.decision()!.seat).toBe("Alice");
    runTrace(t.engine, [["Alice", yes!]]);
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "CombatCancelled")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(find(t.state, "W").locked).toBe(true);
    expect(t.state.seats[1]!.pool).toBe(20);
  });
  it("[MYT]: the actor may also fight", () => {
    const t = blocking({ myt: "superior" }, 6, 3);
    take(t, (o) => o.startsWith("play:Stone Travel:superior"));
    take(t, (o) => o.endsWith("cancelBlockCombat:no"));
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "CombatCancelled")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(true);
  });
  it("[myt] offers no cancel", () => {
    const t = blocking({ myt: "basic" }, 6, 3);
    take(t, stone);
    expect(everOffered(t, (o) => o.includes("cancelBlockCombat"))).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Invoking the Beast (101006)", () => {
  const beast = card("Invoking the Beast");
  function fight(disciplines: Record<string, "basic" | "superior">): T {
    const t = board(["Invoking the Beast", "Invoking the Beast"], { disciplines });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  }
  it("[abo] before range: +1 strength, and no press", () => {
    const t = fight({ abo: "basic" });
    take(t, beast);
    until(t, (o) => o === "strike:hand", 20);
    expect(combatFrame(t).strengthBonus.acting).toBe(1);
    expect(combatFrame(t).presses.acting + combatFrame(t).pressesCombat.acting).toBe(0);
    expect(until(fight({}), beast, 8)).toBeUndefined();
  });
  it("only usable before range is determined", () => {
    const t = fight({ abo: "basic" });
    take(t, (o) => o === "strike:hand");
    expect(everOffered(t, beast)).toBe(false);
  });
  it("[ABO] adds an optional press; only one Invoking the Beast each combat", () => {
    const t = fight({ abo: "superior" });
    take(t, (o) => o.startsWith("play:Invoking the Beast:superior"));
    take(t, (o) => o === "press:continue");
    expect(everOffered(t, beast)).toBe(false);
    expect(t.state.seats[0]!.hand.some((c) => c.name === "Invoking the Beast")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Predator's Communion (101477)", () => {
  const pc = card("Predator's Communion");
  function blockedHunt(d: Record<string, "basic" | "superior">, acting: Partial<MinionState> = {}): T {
    const t = board([], acting, { disciplines: d }, ["Predator's Communion"]);
    take(t, (o) => o === "bleed:V1");
    return t;
  }
  it("[abo] +1 intercept", () => {
    const t = board([], {}, { disciplines: { abo: "basic" } }, ["Predator's Communion"]);
    take(t, (o) => o === "hunt:V1");
    take(t, (o) => o === "block:W");
    take(t, pc);
    until(t, () => currentIntercept(t.state, actionId(t), "W") > 0, 8);
    expect(currentIntercept(t.state, actionId(t), "W")).toBe(1);
  });
  it("only usable when a vampire is acting", () => {
    const t = board([], { kind: "ally" }, { disciplines: { abo: "superior" }, locked: true }, ["Predator's Communion"]);
    take(t, (o) => o === "bleed:V1");
    expect(until(t, pc, 8)).toBeUndefined();
  });
  it("[ABO] only by a locked vampire, who unlocks", () => {
    const locked = blockedHunt({ abo: "superior" });
    expect(until(locked, (o) => o.startsWith("play:Predator's Communion:superior"), 8)).toBeUndefined();
    const t = board([], {}, { disciplines: { abo: "superior" }, locked: true }, ["Predator's Communion"]);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("play:Predator's Communion:superior"));
    until(t, () => !find(t.state, "W").locked, 8);
    expect(find(t.state, "W").locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Predator's Mastery (101478)", () => {
  const pm = card("Predator's Mastery");
  function bleeding(level: "basic" | "superior", w: Partial<MinionState> = {}): T {
    const t = board(["Predator's Mastery"], { disciplines: { abo: level } }, w);
    find(t.state, "M").locked = true;
    rebuild(t);
    take(t, (o) => o === "bleed:V1");
    return t;
  }
  it("[abo] +1 bleed, and weak minions can still block", () => {
    const t = bleeding("basic", { capacity: 3, blood: 1 });
    take(t, pm);
    until(t, () => currentBleed(t.state, t.state.frames.find((f) => f.kind === "action") as never) > 1, 8);
    expect(everOffered(t, (o) => o === "block:W")).toBe(true);
    expect(t.state.seats[1]!.pool).toBeLessThanOrEqual(20);
  });
  it("[ABO] bars capacity under 5 and non-mortal allies; mortals and capacity 5 may block", () => {
    const barred = (w: Partial<MinionState>) => {
      const t = bleeding("superior", w);
      take(t, (o) => o.startsWith("play:Predator's Mastery:superior"));
      return !everOffered(t, (o) => o === "block:W");
    };
    expect(barred({ capacity: 4, blood: 1 })).toBe(true);
    expect(barred({ capacity: 5, blood: 1 })).toBe(false);
    expect(barred({ kind: "ally", blood: 2 })).toBe(true);
    const mortal = bleeding("superior", { kind: "ally", blood: 2 });
    find(mortal.state, "W").attached.push({
      card: { id: "W", name: "Sport Bike" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"],
    });
    rebuild(mortal);
    take(mortal, (o) => o.startsWith("play:Predator's Mastery:superior"));
    expect(everOffered(mortal, (o) => o === "block:W")).toBe(true);
  });
  it("only during a bleed action", () => {
    const t = board(["Predator's Mastery"], { disciplines: { abo: "superior" } });
    take(t, (o) => o === "hunt:V1");
    expect(everOffered(t, pm)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Well-Marked (102172)", () => {
  const act = (o: string) => o.startsWith("play:Well-Marked:");
  const laibon = (capacity: number): T =>
    board(["Well-Marked", "Well-Marked"], { sect: "laibon", capacity, blood: 3 });
  const marked = (t: T) => find(t.state, "V1").attached.filter((p) => p.card.name === "Well-Marked");

  it("+1 stealth action; goes on the Laibon; capacity 5 or more unlocks", () => {
    const t = laibon(5);
    take(t, act);
    until(t, () => t.state.frames.some((f) => f.kind === "action"), 4);
    expect(currentStealth(t.state, actionId(t))).toBe(1);
    settle(t);
    expect(marked(t)).toHaveLength(1);
    expect(find(t.state, "V1").locked).toBe(false);
  });
  it("capacity 4 stays locked", () => {
    const t = laibon(4);
    take(t, act);
    settle(t);
    expect(marked(t)).toHaveLength(1);
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("a minion can have only one", () => {
    // Already marked, and no Well-Marked action taken this turn (p. 20
    // would otherwise hide the second copy for its own reason).
    const t = laibon(5);
    expect(ids(t).some(act)).toBe(true);
    find(t.state, "V1").attached.push({
      card: { id: "wm", name: "Well-Marked" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: {}, tags: ["Well-Marked"],
    });
    rebuild(t);
    expect(ids(t)).toContain("bleed:V1");
    expect(ids(t).some(act)).toBe(false);
  });
  it("once each combat: not again in a second round", () => {
    const t = laibon(5);
    take(t, act);
    settle(t);
    find(t.state, "V1").attached.push({
      card: { id: "bike", name: "Sport Bike" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: { pressPerCombat: 1 }, tags: [],
    });
    rebuild(t);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("ability:Well-Marked:"));
    take(t, (o) => o === "press:continue");
    const hits = () => t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1").length;
    const before = hits();
    expect(everOffered(t, (o) => o.startsWith("ability:Well-Marked:"))).toBe(false);
    // The second round did damage V1, so there was something to prevent.
    expect(hits()).toBeGreaterThan(before);
  });
  it("needs a Laibon", () => {
    expect(ids(board(["Well-Marked"], { sect: "sabbat" })).some(act)).toBe(false);
  });
  it("a blocked action puts nothing in play", () => {
    const t = laibon(5);
    find(t.state, "W").attached.push({
      card: { id: "eye", name: "Sport Bike" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [],
    });
    rebuild(t);
    take(t, act);
    // Well-Marked is undirected: Bob, the prey, may block it.
    take(t, (o) => o === "block:W");
    settle(t);
    expect(marked(t)).toHaveLength(0);
  });

  /** A marked V1 bleeds and is blocked; walk to the damage step. */
  function damaged(wStatics: Record<string, unknown> = {}): T {
    const t = laibon(5);
    take(t, act);
    settle(t);
    if (Object.keys(wStatics).length) {
      find(t.state, "W").attached.push({
        card: { id: "claw", name: "Sport Bike" }, controller: "Bob", owner: "Bob",
        locked: false, usedThisPhase: false, statics: wStatics, tags: [],
      });
      rebuild(t);
    }
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  }
  const prevent = (o: string) => o.startsWith("ability:Well-Marked:") && o.endsWith(":preventSelf");

  it("G00033 LSJ 20040812-2 / PIB 20130327: prevents 1 non-aggravated strike damage, once each combat", () => {
    const t = damaged();
    const before = find(t.state, "V1").blood;
    take(t, prevent);
    expect(everOffered(t, prevent)).toBe(false);
    expect(find(t.state, "V1").blood).toBe(before);
  });
  it("only damage from the opponent's strike: not Carrion Crows' environmental damage", () => {
    const t = laibon(5);
    take(t, act);
    settle(t);
    t.state.seats[1]!.hand = [{ id: "crows", name: "Carrion Crows" }];
    find(t.state, "W").disciplines = { ani: "basic" };
    rebuild(t);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, card("Carrion Crows"));
    const seen: { strike: boolean; offered: boolean }[] = [];
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
      const cf = t.state.frames.find((f) => f.kind === "combat");
      const packet = cf?.kind === "combat" ? cf.pendingDamage[0] : undefined;
      if (packet?.minion === "V1") {
        seen.push({ strike: !!packet.fromStrike, offered: ids(t).some(prevent) });
      }
      passive(t);
    }
    // Both kinds of damage reach V1, and only the strike is preventable here.
    expect(seen.some((s) => !s.strike)).toBe(true);
    expect(seen.some((s) => s.strike && s.offered)).toBe(true);
    expect(seen.filter((s) => !s.strike && s.offered)).toEqual([]);
  });
  it("G00033: not offered against aggravated damage", () => {
    const t = damaged({ handStrikesAlwaysAggravated: true });
    expect(everOffered(t, prevent)).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.aggravated)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Black Annis (200200)", () => {
  const N = "Black Annis (G4)";
  function table(blood = 3, hand: string[] = []): T {
    const t = board(hand, { blood, capacity: 9 });
    withAbility(find(t.state, "V1"), N);
    rebuild(t);
    return t;
  }
  const rush = (o: string) => o.startsWith(`act:${N}:`);

  it("prints the ability", () => {
    expect(text(200200)).toContain("Other non-hunt actions cost her an additional blood.");
  });
  it("enters combat with a minion of her predator or prey, +1 stealth, at no extra blood", () => {
    const t = table(1);
    const offered = ids(t).filter(rush);
    expect(offered.some((o) => o.endsWith(":W"))).toBe(true);
    expect(offered.some((o) => o.endsWith(":N"))).toBe(true);
    take(t, (o) => rush(o) && o.endsWith(":W"));
    expect(currentStealth(t.state, actionId(t))).toBe(1);
    expect(find(t.state, "V1").blood).toBe(1);
  });
  it("is not offered against a Methuselah who is neither predator nor prey", () => {
    const t = table();
    t.state.seats.push({
      ...structuredClone(t.state.seats[2]!), id: "Dave",
      // A different name, or the two would be contested.
      minions: [{ ...structuredClone(find(t.state, "N")), id: "X", name: "X", controller: "Dave" }],
    });
    rebuild(t);
    // Alice's prey is Bob, her predator is now Dave.
    const offered = ids(t).filter(rush);
    expect(offered).toContain(`act:${N}:V1-self:rush:V1:X`);
    expect(offered.some((o) => o.endsWith(":N"))).toBe(false);
  });
  it("other non-hunt actions cost 1 blood; hunting does not", () => {
    const t = table(3);
    take(t, (o) => o === "bleed:V1");
    expect(find(t.state, "V1").blood).toBe(2);
    const h = table(3);
    take(h, (o) => o === "hunt:V1");
    expect(find(h.state, "V1").blood).toBe(3);
  });
  it("cannot attempt an action without the extra blood on top of its cost", () => {
    const laibon = (blood: number) => {
      const t = table(blood, ["Well-Marked"]);
      find(t.state, "V1").sect = "laibon";
      rebuild(t);
      return ids(t).some(card("Well-Marked"));
    };
    expect(laibon(1)).toBe(false);
    expect(laibon(2)).toBe(true);
  });
  it("a card that enters combat is an 'other' action too", () => {
    const t = table(3, ["Bum's Rush"]);
    take(t, card("Bum's Rush"));
    for (let i = 0; i < 8 && !t.state.eventLog.some((e) => e.type === "ActionAnnounced"); i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(2);
  });
  it("+1 strength", () => {
    expect(testRegistry[N]!.cryptEntry!().statics.strength).toBe(1);
    const t = table();
    take(t, (o) => rush(o) && o.endsWith(":W"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
});

// ---------------------------------------------------------------------------
describe("Akunanse printed abilities", () => {
  it("Sanjo (201234) prints only 'Laibon.' and grants nothing", () => {
    expect(text(201234)).toBe("Laibon.");
    expect(testRegistry["Sanjo (G3)"]!.cryptEntry!().statics).toEqual({});
    expect(testRegistry["Sanjo (G3)"]!.abilityOptions).toBeUndefined();
  });
  it("Matata (200957): +1 strength and an optional press each combat", () => {
    const run = (matata: boolean) => {
      const t = board([]);
      if (matata) withAbility(find(t.state, "V1"), "Matata (G3)");
      rebuild(t);
      take(t, (o) => o === "bleed:V1");
      take(t, (o) => o === "block:W");
      const pressed = until(t, (o) => o === "press:continue", 20) !== undefined;
      settle(t);
      return { pressed, blood: find(t.state, "W").blood };
    };
    expect(run(true)).toEqual({ pressed: true, blood: 4 });
    expect(run(false)).toEqual({ pressed: false, blood: 5 });
  });
  it("Jubal (200731): +1 intercept only against a Follower of Set (Ministry)", () => {
    const intercept = (clan: string) => {
      const t = board([], { clan });
      withAbility(find(t.state, "W"), "Jubal (G4)");
      rebuild(t);
      take(t, (o) => o === "bleed:V1");
      return currentIntercept(t.state, actionId(t), "W");
    };
    expect(intercept("Ministry")).toBe(1);
    expect(intercept("Brujah")).toBe(0);
  });
});
