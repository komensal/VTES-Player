/**
 * Wave 544 — TWDA tier-0: Beast, The Leatherface of Detroit, Undead Strength,
 * NRA PAC, the rulings of Pulled Fangs and The Sargon Fragment, and six
 * vampires who print only a sect or title. Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
const has = (s: GameState, id: string, name: string) => find(s, id).attached.some((p) => p.card.name === name);
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

const perm = (name: string, id: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false,
  statics: testRegistry[name]?.permanentStatics ?? {}, tags: ["equipment", "weapon"], ...extra,
});

/** Alice to act in her minion phase. */
function game(setup: (s: GameState) => void = () => {}): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.hand = [];
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  setup(state);
  return state;
}
const engineOf = (s: GameState) => new VtesEngine(s, testRegistry);

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(["pass", "press:end", "strike:hand", "end"].find((x) => o.includes(x)) ?? o[0]!);
}
function walk(e: VtesEngine, want: (id: string) => boolean, limit = 80): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(e).find(want);
    if (hit) return hit;
    if (!e.decision() || ids(e).includes("end")) return undefined;
    step(e);
  }
  return undefined;
}
function take(e: VtesEngine, want: (id: string) => boolean): void {
  const hit = walk(e, want);
  if (!hit) throw new Error(`never offered; now ${ids(e).join(" ")}`);
  e.choose(hit);
}
/** Run the current action out. */
function finish(e: VtesEngine, s: GameState): void {
  for (let i = 0; i < 100 && s.frames.length > 1; i++) step(e);
}

/** Alice's V1 bleeds, Bob's W blocks. */
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, prep?: (s: GameState) => void) {
  const state = game((s) => {
    s.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
    Object.assign(find(s, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
    Object.assign(find(s, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
    prep?.(s);
  });
  const e = engineOf(state);
  take(e, (o) => o === "bleed:V1");
  take(e, (o) => o === "block:W");
  return { state, e };
}

// ---------------------------------------------------------------------------
describe("Beast, The Leatherface of Detroit (200179)", () => {
  const B = "Beast, The Leatherface of Detroit (G2)";
  const beast = (hand: string[], isBeast = true, prep?: (s: GameState) => void) => {
    const state = game((s) => {
      s.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
      const v = find(s, "V1");
      Object.assign(v, { capacity: 7, blood: 7, clan: "Nosferatu antitribu", disciplines: { ani: "basic", cel: "basic", obf: "superior", pot: "superior" } });
      if (isBeast) withAbility(v, B);
      prep?.(s);
    });
    return { state, e: engineOf(state) };
  };
  const offered = (hand: string, isBeast: boolean, prep?: (s: GameState) => void) =>
    ids(beast([hand], isBeast, prep).e).some(card(hand));

  it("prints what is built", () => {
    expect(text(200179)).toBe(
      "Sabbat: Beast cannot play action cards. He cannot have or use equipment or retainers. Beast may enter combat with any ready minion controlled by another Methuselah as a Ⓓ action. +1 strength.",
    );
  });

  it("cannot play action, equipment, retainer or ally cards", () => {
    for (const name of ["Computer Hacking", ".44 Magnum", "Raven Spy", "Carlton Van Wyk"]) {
      expect(offered(name, false), `${name} control`).toBe(true);
      expect(offered(name, true), name).toBe(false);
    }
  });

  it("LSJ 20050315: cannot attempt an action to equip or employ, nor strike to steal an equipment or retainer", () => {
    // Equip and employ from hand: the previous test. Provided equip actions:
    const provided = (isBeast: boolean) => {
      const t = beast([], isBeast, (s) => {
        find(s, "V1").attached.push(perm("Vast Wealth", "vw", { tags: ["Vast Wealth"] }));
        s.seats[0]!.library.unshift({ id: "gun", name: ".44 Magnum" });
      });
      take(t.e, (o) => o.startsWith("act:Vast Wealth:"));
      for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
        const o = ids(t.e);
        t.e.choose(o.find((x) => x.includes("gun")) ?? o.find((x) => x === "pass") ?? o[0]!);
      }
      return has(t.state, "V1", ".44 Magnum");
    };
    expect(provided(false)).toBe(true);
    expect(provided(true)).toBe(false);
    // Stealing with a strike.
    const steal = (isBeast: boolean) => {
      const t = fight(["Fast Hands"], { disciplines: { cel: "basic" } }, {}, (s) => {
        if (isBeast) withAbility(find(s, "V1"), B);
        find(s, "W").attached.push(perm(".44 Magnum", "wg"));
      });
      return walk(t.e, card("Fast Hands")) !== undefined;
    };
    expect(steal(false)).toBe(true);
    expect(steal(true)).toBe(false);
  });

  it("LSJ 20050413: gets a location equipment through Vast Wealth, but not by playing the card", () => {
    const C = "Sacré-Cœur Cathedral, France";
    const setup = (s: GameState) => {
      find(s, "V1").attached.push(perm("Vast Wealth", "vw", { tags: ["Vast Wealth"] }));
      s.seats[0]!.library.unshift({ id: "cathedral", name: C });
    };
    expect(offered(C, false, setup)).toBe(true);
    expect(offered(C, true, setup)).toBe(false);
    const t = beast([], true, setup);
    take(t.e, (o) => o.startsWith("act:Vast Wealth:"));
    for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
      const o = ids(t.e);
      t.e.choose(o.find((x) => x.includes("cathedral")) ?? o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(has(t.state, "V1", C)).toBe(true);
  });

  it("enters combat with another Methuselah's ready minion, locked or not, never his own", () => {
    const rushes = (isBeast: boolean) => {
      const t = beast([], isBeast, (s) => {
        find(s, "W").locked = false;
        s.seats[0]!.minions.push({ ...structuredClone(find(s, "V1")), id: "V2", attached: [] });
      });
      return ids(t.e).filter((o) => o.startsWith(`act:${B}:`));
    };
    expect(rushes(false)).toEqual([]);
    const got = rushes(true);
    expect(got.some((o) => o.includes(":W"))).toBe(true);
    expect(got.some((o) => o.includes(":M"))).toBe(true);
    expect(got.some((o) => o.includes(":V2"))).toBe(false);
    const t = beast([]);
    take(t.e, (o) => o.startsWith(`act:${B}:`) && o.includes(":W"));
    for (let i = 0; i < 40 && !t.state.frames.some((f) => f.kind === "combat"); i++) step(t.e);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(true);
  });

  it("has +1 strength", () => {
    const damage = (isBeast: boolean) => {
      const t = fight([], { strength: 1 }, {}, (s) => { if (isBeast) withAbility(find(s, "V1"), B); });
      finish(t.e, t.state);
      return 6 - find(t.state, "W").blood;
    };
    expect(damage(false)).toBe(1);
    expect(damage(true)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
describe("Undead Strength (102061)", () => {
  const U = "Undead Strength";
  const damage = (level: "basic" | "superior" | null, prep?: (s: GameState) => void) => {
    const t = fight(level ? [U] : [], { strength: 1, disciplines: { pot: level ?? "basic" } }, {}, prep);
    if (level) take(t.e, (o) => o.startsWith(`play:${U}:${level}:`));
    finish(t.e, t.state);
    return 6 - find(t.state, "W").blood;
  };
  it("is a hand strike at +1, or +2 at superior", () => {
    expect(damage(null)).toBe(1);
    expect(damage("basic")).toBe(2);
    expect(damage("superior")).toBe(3);
  });
  it("may use a melee weapon strike instead, never a ranged one", () => {
    const offered = (weapon: string) => {
      const t = fight([U], { strength: 1, disciplines: { pot: "basic" } }, {}, (s) => {
        const h = testRegistry[weapon]!;
        find(s, "V1").attached.push(perm(weapon, "wpn", { tags: h.permanentTags ?? [] }));
      });
      expect(walk(t.e, card(U))).toBeDefined();
      return ids(t.e).some((o) => o.startsWith(`play:${U}:`) && o.includes("wpn"));
    };
    expect(offered("Bastard Sword")).toBe(true);
    expect(offered(".44 Magnum")).toBe(false);
  });
  it("needs Potence", () => {
    const t = fight([U], { disciplines: {} });
    expect(walk(t.e, card(U))).toBeUndefined();
  });
  it("RTR 19970630: the added damage inherits the base damage's properties (aggravated)", () => {
    const t = fight([U], { strength: 1, disciplines: { pot: "basic" } }, {}, (s) => {
      find(s, "V1").attached.push({ card: { id: "claws", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: { handStrikesAlwaysAggravated: true }, tags: [] });
    });
    take(t.e, card(U));
    finish(t.e, t.state);
    // Two aggravated points: torpor. One normal point would only cost blood.
    expect(find(t.state, "W").inTorpor).toBe(true);
  });
  // RTR 19960221 (G00148): not applicable — the card only offers hand and
  // melee weapon strikes, both of which deal damage.
});

// ---------------------------------------------------------------------------
describe("NRA PAC (101305)", () => {
  const nra = (): PermanentInPlay => ({ card: { id: "nra", name: "NRA PAC" }, locked: false, usedThisPhase: false, statics: testRegistry["NRA PAC"]!.permanentStatics ?? {}, tags: ["event"] });
  const afterTurn = (inPlayBeforeEquip: boolean, leaves = false) => {
    const state = game((s) => {
      s.seats[0]!.hand = [{ id: "a0", name: ".44 Magnum" }];
      find(s, "V1").blood = 6;
      if (inPlayBeforeEquip) s.seats[1]!.permanents.push(nra());
    });
    const e = engineOf(state);
    take(e, card(".44 Magnum"));
    finish(e, state);
    if (!inPlayBeforeEquip) state.seats[1]!.permanents.push(nra());
    if (leaves) state.seats[1]!.permanents = [];
    for (let i = 0; i < 200; i++) {
      const turn = state.frames[0]!;
      if (turn.kind === "turn" && turn.seat !== "Alice") break;
      step(e);
    }
    return find(state, "V1").locked;
  };
  it("unlocks any Methuselah's equipping minion at the end of the turn", () => {
    expect(afterTurn(true)).toBe(false);
  });
  it("LSJ 20061218: does not affect equip actions performed before it arrived", () => {
    expect(afterTurn(false)).toBe(true);
  });
  it("leaves a minion that performed another action locked", () => {
    const state = game((s) => { s.seats[1]!.permanents.push(nra()); });
    const e = engineOf(state);
    take(e, (o) => o === "bleed:V1");
    for (let i = 0; i < 200; i++) {
      const turn = state.frames[0]!;
      if (turn.kind === "turn" && turn.seat !== "Alice") break;
      step(e);
    }
    expect(find(state, "V1").locked).toBe(true);
  });
  it("LSJ 20080619: still unlocks at the end of the turn if NRA PAC has left play", () => {
    expect(afterTurn(true, true)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Pulled Fangs (101515)", () => {
  const PF = "Pulled Fangs";
  const retainer = (vid: string) => (s: GameState) => {
    find(s, vid).attached.push({
      card: { id: "rt", name: "Sermon of Caine" }, locked: false, usedThisPhase: false,
      statics: { combatRoundDamage: { amount: 2, ranged: false } }, tags: ["retainer"], life: 1,
    });
  };

  it("LSJ 20010812: retainer damage does not count towards damage inflicted", () => {
    const t = fight([PF], { strength: 0 }, { strength: 0 }, retainer("V1"));
    expect(walk(t.e, card(PF))).toBeUndefined();
    expect(find(t.state, "W").blood).toBe(4);
    const c = fight([PF], { strength: 1 }, { strength: 0 }, retainer("V1"));
    expect(walk(c.e, card(PF))).toBeDefined();
    // ...and the opposing retainer's damage does not count against him either.
    const d = fight([PF], { strength: 1 }, { strength: 0 }, retainer("W"));
    expect(walk(d.e, card(PF))).toBeDefined();
  });

  it("RTR 20030519: played after the press step, not before it", () => {
    const t = fight([PF], { strength: 1 }, { strength: 0 }, (s) => {
      find(s, "V1").attached.push({ card: { id: "pr", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: { pressPerCombat: 1 }, tags: [] });
    });
    let sawPress = false;
    for (let i = 0; i < 60 && !ids(t.e).some(card(PF)); i++) {
      if (ids(t.e).includes("press:continue")) sawPress = true;
      step(t.e);
    }
    expect(sawPress).toBe(true);
    expect(ids(t.e).some(card(PF))).toBe(true);
  });

  it("RTR 20030519: can be played when the round ends prematurely (the victim goes to torpor)", () => {
    const t = fight([PF], { strength: 1 }, { strength: 0, blood: 0 });
    take(t.e, card(PF));
    finish(t.e, t.state);
    expect(find(t.state, "W").inTorpor).toBe(true);
    expect(has(t.state, "W", PF)).toBe(true);
  });

  it("LSJ 20021113: can be played before or after other end-of-round cards", () => {
    const run = (first: string, second: string) => {
      const t = fight([PF, "Taste of Vitae"], { strength: 1, blood: 3 }, { strength: 0 });
      take(t.e, card(first));
      return walk(t.e, card(second)) !== undefined;
    };
    expect(run(PF, "Taste of Vitae")).toBe(true);
    expect(run("Taste of Vitae", PF)).toBe(true);
  });

  // LSJ 20100709 (G00129, default range when a round ends before range is set):
  // not applicable — Pulled Fangs needs damage inflicted this round, which only
  // happens after range is determined.
  it("a vampire can have only one", () => {
    const t = fight([PF], { strength: 1 }, { strength: 0 }, (s) => {
      find(s, "W").attached.push({ card: { id: "old", name: PF }, locked: false, usedThisPhase: false, statics: {}, tags: [PF] });
    });
    expect(walk(t.e, card(PF))).toBeUndefined();
  });

  it("ANK 20170202-2: two actions, by different vampires, burn it", () => {
    const t = fight([PF], { strength: 1 }, { strength: 0 });
    take(t.e, card(PF));
    finish(t.e, t.state);
    const s = t.state;
    Object.assign(s.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    find(s, "W").locked = false;
    s.seats[1]!.minions.push({ ...structuredClone(find(s, "W")), id: "W2", attached: [] });
    const e = engineOf(s);
    take(e, (o) => o.startsWith(`act:${PF}:`) && o.endsWith(":W"));
    finish(e, s);
    expect(has(s, "W", PF)).toBe(true);
    Object.assign(s.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    const e2 = engineOf(s);
    take(e2, (o) => o.startsWith(`act:${PF}:`) && o.endsWith(":W2"));
    finish(e2, s);
    expect(has(s, "W", PF)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("The Sargon Fragment (101681)", () => {
  const S = "The Sargon Fragment";
  const sargon = (ash: string[], hand: string[] = []) => {
    const state = game((s) => {
      find(s, "V1").attached.push(perm(S, "frag", {
        statics: testRegistry[S]!.permanentStatics ?? {}, tags: ["equipment"],
      }));
      find(s, "V1").blood = 5;
      s.seats[0]!.ashHeap = ash.map((name, i) => ({ id: `ash${i}`, name }));
      s.seats[0]!.hand = hand.map((name, i) => ({ id: `h${i}`, name }));
    });
    return { state, e: engineOf(state) };
  };
  const act = (o: string) => o.startsWith(`act:${S}:`);

  it("LSJ 20010627: the card is named when the action is declared", () => {
    const t = sargon(["Sermon of Caine", "Taste of Vitae"]);
    const acts = ids(t.e).filter(act);
    expect(acts.length).toBe(2);
    expect(new Set(acts).size).toBe(2);
  });
  it("LSJ 20050228: on resolution any copy of the named card is fetched", () => {
    const t = sargon(["Taste of Vitae", "Taste of Vitae"]);
    const acts = ids(t.e).filter(act);
    expect(acts.length).toBe(1);
    t.e.choose(acts[0]!);
    // The first copy leaves the ash heap while the action is pending.
    t.state.seats[0]!.ashHeap!.shift();
    finish(t.e, t.state);
    expect(t.state.seats[0]!.hand.map((c) => c.id)).toContain("ash1");
  });
  it("costs 1 blood and discards down afterwards", () => {
    const t = sargon(["Taste of Vitae"], Array(7).fill("Sermon of Caine"));
    take(t.e, act);
    for (let i = 0; i < 100 && t.state.frames.length > 1; i++) step(t.e);
    expect(find(t.state, "V1").blood).toBe(4);
    expect(t.state.seats[0]!.hand.length).toBe(7);
    expect(t.state.seats[0]!.ashHeap!.length).toBe(1);
  });
  it("G00139: the action fizzles if the Fragment is gone when it resolves", () => {
    const t = sargon(["Taste of Vitae"]);
    take(t.e, act);
    const v = find(t.state, "V1");
    v.attached = v.attached.filter((p) => p.card.id !== "frag");
    finish(t.e, t.state);
    expect(t.state.seats[0]!.ashHeap!.map((c) => c.id)).toContain("ash0");
  });
});

// ---------------------------------------------------------------------------
describe("vampires who print only a sect or title", () => {
  const VANILLA: Array<[number, string, string]> = [
    [200887, "Lupo (G1)", "Camarilla."],
    [200392, "Duck (G1)", "Camarilla."],
    [200020, "Agatha (G2)", "Sabbat."],
    [200789, "KoKo (G1)", "Camarilla."],
    [201058, "Nigel the Shunned (G2)", "Sabbat."],
    [201077, "Olivia (G2)", "Sabbat bishop."],
  ];
  for (const [id, name, printed] of VANILLA) {
    it(`${name}: grants nothing and bleeds only the prey`, () => {
      expect(text(id)).toBe(printed);
      expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
      expect(testRegistry[name]!.abilityOptions).toBeUndefined();
      const state = game((s) => withAbility(find(s, "V1"), name));
      expect(ids(engineOf(state)).filter((o) => o.startsWith("bleed:"))).toEqual(["bleed:V1"]);
    });
  }
});
