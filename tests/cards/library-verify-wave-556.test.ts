/**
 * Wave 556 — TWDA tier-0: François Villon (G2 and G6), Marcos Belegrad,
 * Little Tailor of Prague, Loup, NSA Trio's once-a-turn ruling, Corine
 * Marcón and five trait-only Tzimisce. Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function withAbility(m: MinionState, name: string): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  t.engine.choose(o.id);
}
/** Passes until an option matches; false when the turn menu returns first. */
function until(t: T, match: (o: string) => boolean, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(t).some(match)) return true;
    if (i > 0 && t.state.frames.length === 1) return false;
    passive(t);
  }
  return false;
}
const take = (t: T, match: (o: string) => boolean) => {
  if (!until(t, match)) throw new Error(`never offered; ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  t.engine.choose(ids(t).find(match)!);
};
const settle = (t: T) => {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t);
};
function game(tweak: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 10, blood: 6 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6 });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const starts = (p: string) => (o: string) => o.startsWith(p);

describe("François Villon (G2): steal up to 2 blood from a younger vampire", () => {
  const act = starts("act:François Villon (G2)");
  const villon = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      withAbility(find(s, "V1"), "François Villon (G2)");
      find(s, "V1").blood = 3;
      tweak(s);
    });
  it("a +1 stealth directed action that moves the chosen amount", () => {
    for (const n of [1, 2]) {
      const t = villon();
      take(t, act);
      const af = t.state.frames.find((f) => f.kind === "action") as { actionId: string; directed: boolean };
      expect(af.directed).toBe(true);
      expect(currentStealth(t.state, af.actionId as never)).toBe(1);
      take(t, (o) => o.endsWith(`:stealUpTo:${n}`));
      expect(ids(t).some(starts("choice:"))).toBe(false);
      expect(find(t.state, "W").blood).toBe(6 - n);
      expect(find(t.state, "V1").blood).toBe(3 + n);
    }
  });
  it("never more than 2, and only 1 from a vampire with 1 blood", () => {
    const t = villon();
    take(t, act);
    expect(until(t, starts("choice:"))).toBe(true);
    expect(ids(t).map((o) => o.split(":").pop())).toEqual(["1", "2"]);
    const low = villon((s) => (find(s, "W").blood = 1));
    take(low, act);
    settle(low);
    expect(find(low.state, "W").blood).toBe(0);
    expect(find(low.state, "V1").blood).toBe(4);
  });
  it("not against a vampire of equal or greater capacity", () => {
    expect(ids(villon()).some(act)).toBe(true);
    const none = villon((s) => {
      for (const m of s.seats.slice(1).flatMap((x) => x.minions)) m.capacity = 10;
    });
    expect(ids(none).some(act)).toBe(false);
  });
  it("+1 bleed, and no stealth on other actions", () => {
    const statics = testRegistry["François Villon (G2)"]!.cryptEntry!().statics;
    expect(statics.bleed).toBe(1);
    expect(statics.stealth).toBeUndefined();
  });
});

describe("François Villon (G6): burn 2 blood to lock a younger vampire", () => {
  const lock = starts("ability:François Villon (G6)");
  function unlock(tweak: (s: GameState) => void = () => {}, seat = "Alice"): T {
    const t = game((s) => {
      withAbility(find(s, "V1"), "François Villon (G6)");
      tweak(s);
    });
    Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [] });
    return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
  }
  it("burns 2 blood and locks the chosen vampire, once a phase", () => {
    const t = unlock();
    take(t, (o) => lock(o) && o.endsWith(":W"));
    expect(find(t.state, "V1").blood).toBe(4);
    expect(find(t.state, "W").locked).toBe(true);
    expect(ids(t).some(lock)).toBe(false);
  });
  it("only a younger vampire, with 2 blood, while ready, in his own unlock phase", () => {
    expect(ids(unlock()).some(lock)).toBe(true);
    expect(ids(unlock((s) => (find(s, "W").capacity = 10))).some((o) => lock(o) && o.endsWith(":W"))).toBe(false);
    expect(ids(unlock((s) => (find(s, "V1").blood = 1))).some(lock)).toBe(false);
    expect(ids(unlock((s) => (find(s, "V1").inTorpor = true))).some(lock)).toBe(false);
    expect(ids(unlock(() => {}, "Bob")).some(lock)).toBe(false);
  });
  it("+1 bleed", () => {
    expect(testRegistry["François Villon (G6)"]!.cryptEntry!().statics.bleed).toBe(1);
  });
});

describe("Marcos Belegrad: voting against his referendum costs 1 pool", () => {
  function poll(marcos: boolean) {
    const t = game((s) => {
      Object.assign(find(s, "V1"), { title: "prince", sect: "camarilla" });
      if (marcos) withAbility(find(s, "V1"), "Marcos Belegrad (G7)");
      Object.assign(find(s, "W"), { title: "primogen", sect: "camarilla" });
      s.seats[1]!.minions.push(makeMinion("W2", "Bob", { title: "primogen", sect: "camarilla" }));
      s.seats[0]!.hand = [{ id: "kr", name: "Kine Resources Contested" }];
    });
    take(t, (o) => o.startsWith("play:Kine Resources Contested"));
    take(t, (o) => o === "terms:Bob=2,Carol=2");
    take(t, (o) => o === "vote:V1:for");
    take(t, (o) => o === "vote:W:against");
    take(t, (o) => o === "vote:W2:against");
    settle(t);
    return t.state.seats.map((s) => s.pool);
  }
  it("each Methuselah who voted against burns 1 pool, once; the others nothing", () => {
    const [a, b, c] = poll(false);
    expect(poll(true)).toEqual([a, b! - 1, c]);
  });
});

describe("Little Tailor of Prague: Tzimisce or [vic] allies and retainers cost 1 less", () => {
  function costs(tailor: boolean, card: string): { blood: number; pool: number } {
    const t = game((s) => {
      Object.assign(find(s, "V1"), { clan: "Tzimisce", sect: "sabbat", disciplines: { vic: "superior", ani: "superior" } });
      if (tailor) withAbility(find(s, "V1"), "Little Tailor of Prague (G2)");
      s.seats[0]!.hand = [{ id: "x", name: card }];
    });
    const o = t.engine.decision()!.options.find((x) => x.id.startsWith(`play:${card}:`) && x.id.includes(":V1")) as
      | { cost: { blood: number; pool: number } } | undefined;
    if (!o) throw new Error(`${card} not offered: ${ids(t).join(" ")}`);
    return o.cost;
  }
  it.each(["War Ghoul", "Guardian Ghoul", "Revenant", "Corrupt Construction"])("%s is 1 cheaper", (card) => {
    const full = costs(false, card);
    const cut = costs(true, card);
    expect(cut.blood + cut.pool).toBe(full.blood + full.pool - 1);
  });
  it("another ally is not discounted", () => {
    expect(costs(true, "Underbridge Stray")).toEqual(costs(false, "Underbridge Stray"));
  });
  it("ANK 20210913, LSJ 20090116 (8855.200844): also when recruited without an action (Piper)", () => {
    const paid = (tailor: boolean) => {
      const t = game((s) => {
        Object.assign(find(s, "V1"), { clan: "Tzimisce", sect: "anarch" });
        if (tailor) withAbility(find(s, "V1"), "Little Tailor of Prague (G2)");
        s.seats[0]!.hand = [{ id: "p", name: "Piper" }, { id: "g", name: "Guardian Ghoul" }];
      });
      Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
      t.engine = new VtesEngine(t.state, testRegistry);
      take(t, (o) => o.startsWith("play:Piper") && o.includes("V1"));
      settle(t);
      expect(t.state.seats[0]!.minions.some((m) => m.name === "Guardian Ghoul")).toBe(true);
      return 20 - t.state.seats[0]!.pool;
    };
    expect(paid(true)).toBe(paid(false) - 1);
  });
  it("+1 bleed", () => {
    expect(testRegistry["Little Tailor of Prague (G2)"]!.cryptEntry!().statics.bleed).toBe(1);
  });
});

describe("Loup", () => {
  const loup = starts("play:Loup:");
  const inPlay = (t: T) => t.state.seats.some((s) => s.permanents.some((p) => p.card.name === "Loup"));
  const stealth = (t: T) =>
    currentStealth(t.state, (t.state.frames.find((f) => f.kind === "action") as unknown as { actionId: never }).actionId);
  const setup = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      find(s, "V1").clan = "Toreador";
      s.seats[0]!.minions.push(
        makeMinion("T2", "Alice", { clan: "Toreador", blood: 3 }),
        makeMinion("Br", "Alice", { clan: "Brujah", blood: 3 }),
      );
      s.seats[0]!.hand = [{ id: "l1", name: "Loup" }, { id: "l2", name: "Loup" }];
      // W can block through one point of stealth.
      find(s, "W").attached.push({ card: { id: "i", name: "eyes" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
      tweak(s);
    });
  /** Plays Loup and passes its as-played window. */
  const playLoup = (t: T) => {
    take(t, loup);
    for (let i = 0; i < 6 && !inPlay(t); i++) passive(t);
  };
  const blocked = (t: T) => {
    take(t, (o) => o === "bleed:V1");
    playLoup(t);
    take(t, (o) => o === "block:W");
    settle(t);
  };
  it("LSJ 20011214-2 (8663.102273): usable when the stealth is not needed; +1 stealth, burned after a Toreador's success", () => {
    const t = setup();
    take(t, (o) => o === "bleed:V1");
    expect(stealth(t)).toBe(0);
    playLoup(t);
    expect(inPlay(t)).toBe(true);
    expect(stealth(t)).toBe(1);
    settle(t);
    expect(inPlay(t)).toBe(false);
  });
  it("stays after an unsuccessful action and gives every Toreador, only Toreador, +1 stealth", () => {
    for (const [id, expected] of [["T2", 1], ["Br", 0]] as const) {
      const t = setup();
      blocked(t);
      expect(inPlay(t)).toBe(true);
      take(t, (o) => o === `bleed:${id}`);
      expect(stealth(t)).toBe(expected);
      // Only one Loup can be played each turn.
      expect(until(t, loup, 4)).toBe(false);
      settle(t);
      expect(inPlay(t)).toBe(id === "Br");
    }
  });
  it("only one each turn: the second copy is offered when no Loup was played", () => {
    const t = setup();
    take(t, (o) => o === "bleed:T2");
    expect(until(t, loup, 4)).toBe(true);
  });
  it("a non-Toreador cannot play it", () => {
    const t = setup();
    take(t, (o) => o === "bleed:Br");
    expect(until(t, loup)).toBe(false);
  });
  it("burned at the end of the turn", () => {
    const t = setup();
    blocked(t);
    const turn = (t.state.frames[0] as { turnNumber: number }).turnNumber;
    for (let i = 0; i < 80 && (t.state.frames[0] as { turnNumber: number }).turnNumber === turn; i++) passive(t);
    expect(inPlay(t)).toBe(false);
  });
});

describe("NSA Trio", () => {
  it("LSJ 20050215 (8013.101306): only the first eligible combat of the turn", () => {
    const t = game((s) => {
      s.seats[2]!.permanents.push({
        card: { id: "nsa", name: "NSA Trio" }, tags: ["event", "government"],
        statics: { firstBlockCombatNoCombatEnds: true }, counters: 0, locked: false,
      } as never);
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }), makeMinion("V3", "Alice", { blood: 3 }));
      s.seats[1]!.minions.push(
        makeMinion("A", "Bob", { kind: "ally", blood: 3 }),
        makeMinion("W2", "Bob", { blood: 3 }),
      );
    });
    const barred = (actor: string, blocker: string) => {
      take(t, (o) => o === `bleed:${actor}`);
      take(t, (o) => o === `block:${blocker}`);
      expect(until(t, (o) => o === "strike:hand")).toBe(true);
      const cf = t.state.frames.find((f) => f.kind === "combat") as { noCombatEndsFirstRound: { acting: boolean; opposing: boolean } };
      const value = { ...cf.noCombatEndsFirstRound };
      settle(t);
      return value;
    };
    // An ally's block is not an eligible combat and does not use up the turn's one.
    expect(barred("V1", "A")).toEqual({ acting: false, opposing: false });
    expect(barred("V2", "W")).toEqual({ acting: true, opposing: true });
    expect(barred("V3", "W2")).toEqual({ acting: false, opposing: false });
  });
});

describe("Corine Marcón and the trait-only Tzimisce", () => {
  it("Corine: +1 strength", () => {
    expect(text(200290)).toBe("Sabbat: +1 strength.");
    expect(testRegistry["Corine Marcón (G2)"]!.cryptEntry!().statics).toEqual({ strength: 1 });
  });
  it.each([
    [200850, "Lolita Houston (G2)"],
    [200339, "Devin Bisley (G2)"],
    [200603, "Horatio (G2)"],
    [200236, "Caliban (G2)"],
    [200415, "Elizabeth Westcott (G3)"],
  ] as const)("%s %s prints no ability", (id, name) => {
    expect(text(id)).toBe("Sabbat.");
    expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
    expect(testRegistry[name]!.abilityOptions).toBeUndefined();
  });
});
