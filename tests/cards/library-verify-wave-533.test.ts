/**
 * Verification wave 533: Sideslip, Unflinching Persistence, Infernal Pursuit,
 * Coma, Trap, Molotov Cocktail, Ossian, Emerald Legionnaire.
 * Text from data/vtes-raw.json, rulings from rules:lookup.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const cf = (t: T) => t.state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
const window = (t: T) => t.engine.decision()?.window;

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 80): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    if (!t.engine.decision()) return undefined;
    passive(t);
  }
  return undefined;
}
function take(t: T, match: (o: string) => boolean) {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
}
function settle(t: T) {
  for (let i = 0; i < 160 && t.state.frames.length > 1; i++) passive(t);
}
/** Is the option ever offered while passing through the rest of the combat? */
function everOffered(t: T, match: (o: string) => boolean) {
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
}

const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = Array.from({ length: 12 }, (_, n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function reload(t: T) {
  t.engine = new VtesEngine(t.state, testRegistry);
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
function attach(m: MinionState, name: string, extra: Partial<PermanentInPlay> = {}) {
  const h = testRegistry[name]!;
  m.attached.push({
    card: { id: `p-${name}`, name }, controller: m.controller, owner: m.controller, locked: false,
    usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [], ...extra,
  });
}

describe("Sideslip (101779)", () => {
  const at = (disc: "basic" | "superior", strength: number) => {
    const t = fight(["Sideslip"], { disciplines: { cel: disc } }, { strength });
    return everOffered(t, (o) => o.startsWith("play:Sideslip:superior"));
  };
  it("superior needs superior Celerity and prevents exactly 1", () => {
    expect(at("superior", 2)).toBe(true);
    expect(at("basic", 2)).toBe(false);
    const t = fight(["Sideslip"], { disciplines: { cel: "superior" } }, { strength: 3 });
    take(t, (o) => o.startsWith("play:Sideslip:superior"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(4);
  });
  it("LSJ 20001114: not usable with no damage to prevent", () => {
    expect(at("superior", 1)).toBe(true);
    expect(at("superior", 0)).toBe(false);
  });
});

describe("Unflinching Persistence (102071)", () => {
  const basic = (strength: number) =>
    fight(["Unflinching Persistence"], { disciplines: { for: "basic" } }, { strength });
  it("basic prevents exactly 1 damage", () => {
    const t = basic(3);
    take(t, (o) => o.startsWith("play:Unflinching Persistence:basic"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(4);
  });
  it("LSJ 20001114: not usable with no damage to prevent", () => {
    expect(everOffered(basic(1), card("Unflinching Persistence"))).toBe(true);
    expect(everOffered(basic(0), card("Unflinching Persistence"))).toBe(false);
  });
  it("superior is a maneuver plus 1 prevention later in the round", () => {
    const t = fight(["Unflinching Persistence"], { disciplines: { for: "superior" } }, { strength: 3 });
    take(t, (o) => o.startsWith("play:Unflinching Persistence:superior"));
    for (let i = 0; i < 4 && window(t) === "card.asPlayed"; i++) passive(t);
    expect(cf(t)!.range).toBe("long");
    cf(t)!.maneuverCredits.opposing += 1;
    reload(t);
    take(t, (o) => o === "maneuver:credit");
    take(t, (o) => o === "prevent:credit");
    settle(t);
    expect(find(t.state, "V1").blood).toBe(4);
  });
});

describe("Infernal Pursuit (100980)", () => {
  const sup = { disciplines: { cel: "superior" as const } };
  const hand = ["Infernal Pursuit", "Sideslip", "Sermon of Caine", "Sermon of Caine", "Sermon of Caine", "Sermon of Caine", "Sermon of Caine"];
  const discards = (t: T) => ids(t).filter((o) => o.includes(":handSizeDown:"));
  const play = (t: T) => {
    take(t, card("Infernal Pursuit:superior"));
    for (let i = 0; i < 20 && discards(t).length === 0; i++) passive(t);
  };
  const lib = (t: T) => t.state.seats[0]!.library.length;
  type Priv = { drawToReplace(s: string): boolean; discardFromHand(s: string, c: string, r?: boolean): void };
  const priv = (t: T) => t.engine as unknown as Priv;

  it("7762.100980: the discard need not be one of the cards just drawn", () => {
    const t = fight(hand, sup);
    play(t);
    expect(discards(t).some((o) => o.endsWith(":a1"))).toBe(true);
    take(t, (o) => o.includes(":handSizeDown:") && o.endsWith(":a1"));
    expect(t.state.seats[0]!.hand.map((c) => c.id)).not.toContain("a1");
    expect(t.state.seats[0]!.hand).toHaveLength(7);
  });

  it("7763.100980: canceled as it is played, only the one replacement is drawn", () => {
    const t = fight(hand, sup, {}, ["Direct Intervention"]);
    const before = lib(t);
    take(t, card("Infernal Pursuit:superior"));
    take(t, card("Direct Intervention"));
    settle(t);
    expect(before - lib(t)).toBe(1);
    expect(cf(t)?.infernal).toBeUndefined();
  });

  it("7764.100980: a later combat card canceled as played also draws the extra card", () => {
    const t = fight(hand, sup, { strength: 3 }, ["Direct Intervention"]);
    play(t);
    take(t, (o) => o.includes(":handSizeDown:") && o.endsWith(":a2"));
    const before = lib(t);
    take(t, (o) => o.startsWith("play:Sideslip:superior"));
    take(t, card("Direct Intervention"));
    for (let i = 0; i < 20 && discards(t).length === 0; i++) passive(t);
    expect(before - lib(t)).toBe(2);
    expect(discards(t).length).toBeGreaterThan(0);
  });

  it("7765.100980: several replacements go one at a time, discarding after each", () => {
    const t = fight(hand, sup);
    play(t);
    take(t, (o) => o.includes(":handSizeDown:") && o.endsWith(":a2"));
    const seat = t.state.seats[0]!;
    seat.hand.splice(seat.hand.length - 2, 2);
    const before = lib(t);
    priv(t).drawToReplace("Alice");
    priv(t).drawToReplace("Alice");
    // The second waits: one replacement and one extra card so far, and the
    // hand is still under size, yet a card must be discarded.
    expect(before - lib(t)).toBe(2);
    expect(seat.hand).toHaveLength(7);
    take(t, (o) => o.includes(":handSizeDown:"));
    expect(before - lib(t)).toBe(4);
    take(t, (o) => o.includes(":handSizeDown:"));
    expect(seat.hand).toHaveLength(7);
    expect(discards(t)).toEqual([]);
  });

  it("7766.100980: a forced discard is replaced with the extra card too", () => {
    const t = fight(hand, sup);
    play(t);
    take(t, (o) => o.includes(":handSizeDown:") && o.endsWith(":a2"));
    const before = lib(t);
    priv(t).discardFromHand("Alice", "a3", true);
    expect(before - lib(t)).toBe(2);
  });

  it("7767.100980: played twice, each replacement draws both extras, then discards", () => {
    const t = fight(["Infernal Pursuit", ...hand.slice(0, 6)], sup);
    // Answer every discard, keeping the second copy (the last option is
    // never it).
    const toss = () => {
      let n = 0;
      for (; discards(t).length > 0; n++) runTrace(t.engine, [["Alice", discards(t).at(-1)!]]);
      return n;
    };
    play(t);
    expect(toss()).toBe(1);
    take(t, (o) => o.startsWith("play:Infernal Pursuit:superior"));
    for (let i = 0; i < 20 && discards(t).length === 0; i++) passive(t);
    expect(toss()).toBe(2);
    const seat = t.state.seats[0]!;
    expect(seat.hand).toHaveLength(7);
    const before = lib(t);
    priv(t).discardFromHand("Alice", seat.hand[0]!.id, true);
    // The replacement and both extras, then two discards at once.
    expect(before - lib(t)).toBe(3);
    expect(toss()).toBe(2);
    expect(seat.hand).toHaveLength(7);
  });

  it("LSJ 20060620: an empty library draws nothing and asks for no discard", () => {
    const t = fight(hand, sup);
    t.state.seats[0]!.library = [];
    take(t, card("Infernal Pursuit:superior"));
    expect(everOffered(t, (o) => o.includes(":handSizeDown:"))).toBe(false);
  });

  it("basic is a press and draws nothing extra", () => {
    const t = fight(hand, { disciplines: { cel: "basic" } });
    const before = lib(t);
    take(t, (o) => o.startsWith("play:Infernal Pursuit:basic"));
    expect(until(t, (o) => o.includes(":handSizeDown:"), 6)).toBeUndefined();
    expect(before - lib(t)).toBe(1);
  });
});

describe("Coma (100378)", () => {
  const dem = { disciplines: { dem: "basic" as const } };
  it("costs 3 blood and sends the opposing vampire to torpor", () => {
    const t = fight(["Coma"], dem);
    take(t, card("Coma"));
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
    // 6, less the 3 the card costs, less W's hand strike.
    expect(find(t.state, "V1").blood).toBe(2);
  });
  it("7318.100378: the opponent is wounded — Undying Tenacity puts off torpor until after combat", () => {
    const t = fight(["Coma"], dem, { disciplines: { for: "basic" } }, ["Undying Tenacity"]);
    take(t, card("Coma"));
    take(t, card("Undying Tenacity"));
    for (let i = 0; i < 3 && window(t) === "card.asPlayed"; i++) passive(t);
    expect(cf(t)).toBeDefined();
    expect(find(t.state, "W").inTorpor).toBe(false);
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
  });
});

describe("Trap (102012)", () => {
  const rounds = (t: T) => {
    let max = 0;
    for (let i = 0; i < 160 && t.state.frames.length > 1; i++) {
      max = Math.max(max, cf(t)?.round ?? 0);
      passive(t);
    }
    return max;
  };
  const trapped = (v1: Partial<MinionState> = {}, hand: string[] = [], bobHand: string[] = [], w: Partial<MinionState> = {}) => {
    const t = fight(["Trap", ...hand], v1, w, bobHand);
    take(t, card("Trap"));
    for (let i = 0; i < 3 && !cf(t)?.trap; i++) passive(t);
    return t;
  };
  it("starts with 3 counters: three presses, four rounds", () => {
    const t = trapped();
    expect(cf(t)!.trap!.counters).toBe(3);
    expect(rounds(t)).toBe(4);
  });
  it("is only usable before range in the first round", () => {
    expect(until(fight(["Trap"]), card("Trap"), 6)).toBeDefined();
    const later = fight(["Trap"]);
    for (let i = 0; i < 20 && !cf(later); i++) passive(later);
    cf(later)!.round = 2;
    reload(later);
    expect(everOffered(later, card("Trap"))).toBe(false);
  });
  it("a card played resets the counters to 3", () => {
    const t = trapped({ disciplines: { for: "basic" } }, ["Unflinching Persistence"]);
    until(t, card("Unflinching Persistence"));
    cf(t)!.trap!.counters = 1;
    take(t, card("Unflinching Persistence"));
    expect(cf(t)!.trap!.counters).toBe(3);
  });
  it("a card that is not a combat card resets them too", () => {
    const t = trapped({ disciplines: { for: "basic" } }, ["Unflinching Persistence"], ["Direct Intervention"]);
    take(t, card("Unflinching Persistence"));
    until(t, card("Direct Intervention"));
    cf(t)!.trap!.counters = 1;
    take(t, card("Direct Intervention"));
    expect(cf(t)!.trap!.counters).toBe(3);
  });
  it("8497.102012: a minion that cannot use presses can still play it and provides them", () => {
    const t = fight(["Trap"]);
    find(t.state, "V1").attached.push({
      card: { id: "np", name: "np" }, controller: "Alice", owner: "Alice", locked: false,
      usedThisPhase: false, statics: { cannotPress: true }, tags: [],
    });
    reload(t);
    take(t, card("Trap"));
    expect(rounds(t)).toBe(4);
  });
  it("ANK 20200525-1: while the Trap presses, no other press to continue can be added", () => {
    const offered = (trap: boolean) => {
      const t = fight(trap ? ["Trap", "Relentless Reaper"] : ["Relentless Reaper"], { disciplines: { thn: "basic" } });
      if (trap) take(t, card("Trap"));
      for (let i = 0; i < 60 && t.state.frames.length > 1 && (cf(t)?.round ?? 1) === 1; i++) {
        if (ids(t).some(card("Relentless Reaper"))) return true;
        passive(t);
      }
      return false;
    };
    expect(offered(false)).toBe(true);
    expect(offered(true)).toBe(false);
  });
});

describe("Molotov Cocktail (101235)", () => {
  const held = (t: T) => find(t.state, "V1").attached.some((p) => p.card.name === "Molotov Cocktail");
  const run = (bobHand: string[]) => {
    const t = fight(["Molotov Cocktail", "Relentless Reaper"], { disciplines: { thn: "superior" } },
      { disciplines: { pre: "basic" } }, bobHand);
    take(t, card("Molotov Cocktail"));
    if (bobHand.length) take(t, card("Majesty"));
    return t;
  };
  const armed = () => {
    // Undying Tenacity keeps W in the fight after the aggravated strike.
    const t = board([], {}, { disciplines: { for: "basic" } }, ["Undying Tenacity"]);
    attach(find(t.state, "V1"), "Molotov Cocktail");
    reload(t);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  it("strikes for 2 aggravated damage at long range and burns after use", () => {
    const t = armed();
    for (let i = 0; i < 20 && !cf(t); i++) passive(t);
    cf(t)!.maneuverCredits.acting += 1;
    reload(t);
    take(t, (o) => o === "maneuver:credit");
    take(t, (o) => o === "ability:Molotov Cocktail:p-Molotov Cocktail:strike");
    take(t, card("Undying Tenacity"));
    for (let i = 0; i < 10 && window(t) !== "combat.press"; i++) passive(t);
    // Burned after use, with the combat still running.
    expect(cf(t)).toBeDefined();
    expect(held(t)).toBe(false);
  });
  it("is 2 aggravated damage: an unwounded vampire pays 1 and goes to torpor", () => {
    const t = armed();
    for (let i = 0; i < 20 && !cf(t); i++) passive(t);
    t.state.seats[1]!.hand = [];
    reload(t);
    take(t, (o) => o === "ability:Molotov Cocktail:p-Molotov Cocktail:strike");
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
    expect(find(t.state, "W").blood).toBe(5);
  });
  it("burns at the end of combat even if unused", () => {
    const t = armed();
    expect(held(t)).toBe(true);
    settle(t);
    expect(held(t)).toBe(false);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });

  it("7958.101235: an opposing combat ends stops it, even if Relentless Reaper keeps the combat going", () => {
    const control = run([]);
    for (let i = 0; i < 20 && !held(control); i++) passive(control);
    expect(held(control)).toBe(true);

    const t = run(["Majesty"]);
    take(t, (o) => o.startsWith("play:Relentless Reaper:superior"));
    for (let i = 0; i < 6 && window(t) === "card.asPlayed"; i++) passive(t);
    for (let i = 0; i < 20 && (cf(t)?.round ?? 0) < 2; i++) passive(t);
    expect(cf(t)!.round).toBe(2);
    expect(held(t)).toBe(false);
  });
});

/** Put an Ossian ally under `seat`. */
function ossian(t: T, seat: "Alice" | "Bob") {
  const h = testRegistry["Ossian"]!;
  const a = makeAlly("oss", seat, 4);
  Object.assign(a, { name: "Ossian", blood: 4, capacity: 4, strength: 2, bleed: 0, locked: false });
  attach(a, "Ossian", { card: { id: "oss", name: "Ossian" }, statics: h.permanentStatics!, tags: h.permanentTags! });
  t.state.seats.find((s) => s.id === seat)!.minions.push(a);
  reload(t);
}

describe("Ossian (101333)", () => {
  const rush = (o: string) => o.startsWith("act:Ossian:") && o.endsWith(":W");
  const hunting = (w: Partial<MinionState> = {}, bobHand: string[] = []) => {
    const t = board([], {}, w, bobHand);
    ossian(t, "Alice");
    return t;
  };

  it("8031.101333: life goes above his starting 4", () => {
    const t = hunting();
    take(t, rush);
    settle(t);
    // W hits for 1, heals 2 of Ossian's hits: 4 - 1 + 2.
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "oss").blood).toBe(5);
  });

  it("8032.101333: life arrives after the press step, and also if the round ends early", () => {
    const t = hunting();
    take(t, rush);
    for (let i = 0; i < 40 && window(t) !== "combat.press"; i++) passive(t);
    expect(window(t)).toBe("combat.press");
    expect(find(t.state, "oss").blood).toBe(3);
    settle(t);
    expect(find(t.state, "oss").blood).toBe(5);

    const early = hunting({ disciplines: { pre: "basic" } }, ["Majesty"]);
    take(early, rush);
    until(early, card("Majesty"));
    cf(early)!.bloodLostThisRound = { acting: 0, opposing: 2 };
    take(early, card("Majesty"));
    settle(early);
    expect(find(early.state, "oss").blood).toBe(6);
  });

  /** Alice's V1 bleeds, optionally with an Auspex modifier; Bob's Ossian blocks. */
  const blockedBleed = (auspex: boolean) => {
    // Trochomancy's [aus][nec] mode: it removes seven cards of the target's.
    const t = board(["Trochomancy"], { disciplines: { aus: "basic", nec: "basic" } });
    t.state.seats[0]!.ashHeap = [{ id: "ash1", name: "Sermon of Caine" }, { id: "ash2", name: "Sermon of Caine" }];
    t.state.seats[1]!.ashHeap = Array.from({ length: 7 }, (_, i) => ({ id: `junk${i}`, name: `Junk ${i}` }));
    ossian(t, "Bob");
    take(t, (o) => o === "bleed:V1");
    if (auspex) {
      take(t, card("Trochomancy"));
      for (let i = 0; i < 7; i++) take(t, (o) => o.includes("ashPurge"));
    }
    take(t, (o) => o === "block:oss");
    return t;
  };
  it("8033.101333: the Auspex clause covers any action, not only his own", () => {
    expect(everOffered(blockedBleed(false), (o) => o === "strike:hand")).toBe(true);
    const t = blockedBleed(true);
    let struck = false;
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("strike:"))) struck = true;
      passive(t);
    }
    expect(struck).toBe(false);
    // V1 mends Ossian's 2 and Ossian lives on them.
    expect(find(t.state, "oss").blood).toBe(6);
  });

  /** Ossian rushes W; W may add intercept with Auspex first and block. */
  const rushed = (auspex: boolean, rifle: boolean) => {
    const t = board([], {}, { disciplines: { aus: "superior", pre: "superior" } },
      ["Enhanced Senses", "Charismatic Aura"]);
    if (rifle) {
      attach(find(t.state, "W"), "Sniper Rifle");
      // Plain intercept, so the control can block without any Auspex card.
      if (!auspex) find(t.state, "W").attached.push({
        card: { id: "eye", name: "eye" }, controller: "Bob", owner: "Bob", locked: false,
        usedThisPhase: false, statics: { intercept: 1 }, tags: [],
      });
    }
    ossian(t, "Alice");
    take(t, rush);
    if (rifle || auspex) take(t, (o) => o === "block:W");
    if (auspex) take(t, card("Enhanced Senses"));
    return t;
  };
  const wOptions = (t: T) => {
    const seen = new Set<string>();
    for (let i = 0; i < 60 && t.state.frames.length > 1 && (cf(t)?.round ?? 1) === 1; i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Bob") for (const o of dp.options) seen.add(o.id);
      passive(t);
    }
    return [...seen];
  };
  it("8034.101333: an Auspex blocker cannot use a Sniper Rifle to set the range", () => {
    const snipe = "ability:Sniper Rifle:p-Sniper Rifle:snipe";
    expect(wOptions(rushed(false, true))).toContain(snipe);
    const silenced = wOptions(rushed(true, true));
    expect(silenced).not.toContain(snipe);
    expect(silenced.some((o) => o.startsWith("strike:") || o.endsWith(":strike"))).toBe(false);
  });
  it("8034.101333: the same blocker may still set the range with another effect", () => {
    const t = rushed(true, false);
    t.state.seats[1]!.hand.push({ id: "b2", name: "Cold Aura" });
    find(t.state, "W").disciplines.nec = "basic";
    reload(t);
    expect(wOptions(t).some((o) => o.startsWith("play:Cold Aura:"))).toBe(true);
  });
  it("8035.101333: with no Auspex used earlier, an Auspex strike may be used", () => {
    expect(wOptions(rushed(false, false)).some((o) => o.startsWith("play:Charismatic Aura:superior"))).toBe(true);
    expect(wOptions(rushed(true, false)).some((o) => o.startsWith("play:Charismatic Aura:superior"))).toBe(false);
  });
});

describe("Emerald Legionnaire (100634)", () => {
  const name = "Emerald Legionnaire";
  const abilities = (t: T) => ids(t).filter((o) => o.startsWith(`ability:${name}:`));
  const choices = (t: T) => ids(t).filter((o) => o.startsWith(`choice:${name}:`));
  function setup(harbingers: number, inPlay: boolean): T {
    const t = board([]);
    const seat = t.state.seats[0]!;
    find(t.state, "V1").clan = "Harbinger of Skulls";
    for (let i = 1; i < harbingers; i++) {
      seat.minions.push({ ...structuredClone(find(t.state, "V1")), id: `H${i}`, name: `Harbinger ${i}` });
    }
    seat.ashHeap = [
      { id: "e2", name },
      ...Array.from({ length: 14 }, (_, i) => ({ id: `x${i}`, name: "Sermon of Caine" })),
      // Last, so the seven cards removed first are the others.
      { id: "e3", name },
    ];
    if (inPlay) {
      const a = makeAlly("e1", "Alice", 2);
      Object.assign(a, { name, blood: 2, capacity: 2, strength: 2, bleed: 1, locked: false });
      attach(a, name, { card: { id: "e1", name } });
      seat.minions.push(a);
    }
    Object.assign(t.state.frames[0]!, { phase: "unlock", unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [] });
    reload(t);
    return t;
  }
  const muster = (t: T) => {
    runTrace(t.engine, [["Alice", abilities(t)[0]!]]);
    for (let i = 0; i < 7; i++) runTrace(t.engine, [["Alice", choices(t)[0]!]]);
  };
  const copies = (t: T) => t.state.seats[0]!.minions.filter((m) => m.name === name);

  it("7495.100634: only a ready one has the ability, not one in the ash heap", () => {
    expect(abilities(setup(2, true)).length).toBeGreaterThan(0);
    expect(abilities(setup(2, false))).toEqual([]);
  });

  it("7496.100634: the new one costs no pool, can use the ability at once and act this turn", () => {
    const t = setup(3, true);
    muster(t);
    expect(copies(t)).toHaveLength(2);
    expect(t.state.seats[0]!.pool).toBe(20);
    const fresh = copies(t).find((m) => m.id !== "e1")!;
    expect(fresh.blood).toBe(2);
    expect(fresh.locked).toBe(false);
    expect(abilities(t).some((o) => o.includes(fresh.id))).toBe(true);
    muster(t);
    expect(copies(t)).toHaveLength(3);
    expect(until(t, (o) => o === `bleed:${fresh.id}`, 30)).toBeDefined();
  });
});
