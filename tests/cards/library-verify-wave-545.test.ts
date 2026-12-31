/**
 * Wave 545 — TWDA tier-0: Possession and ten weak Pander / Banu Haqim
 * vampires (Gillespi Giovanni, Jimmy Dunn, Feo Ramos, Christine Boscacci, Rex,
 * Royce, Basil, Olga Triminov, Lena Rowe, Michael diCarlo).
 * Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, CardInstance, GameState, MinionState } from "../../src/engine/index.ts";
import {
  VtesEngine,
  combatStrikeStrength,
  currentBleed,
  currentIntercept,
  currentStealth,
  playCostFor,
} from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
const engineOf = (s: GameState) => new VtesEngine(s, testRegistry);

function withAbility(m: MinionState, name: string, extra: Partial<MinionState> = {}): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  Object.assign(m, { name }, extra);
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
  return m;
}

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

/** A burned vampire card as it lies in an ash heap. */
function burnt(id: string, name: string, extra: Partial<MinionState> = {}): CardInstance {
  const was = makeMinion(id, "Alice", { name, capacity: 5, ...extra });
  return { id, name, crypt: true, capacity: was.capacity, burnedAt: 0, burntVampire: was };
}

describe("Possession (101423)", () => {
  const play = (o: string) => o.startsWith("play:Possession:");
  function setup(discipline: "basic" | "superior", heap: CardInstance[], extra: (s: GameState) => void = () => {}) {
    return game((s) => {
      s.seats[0]!.hand = [{ id: "po", name: "Possession" }];
      s.seats[0]!.ashHeap = heap;
      Object.assign(find(s, "V1"), { blood: 4, capacity: 6, disciplines: { nec: discipline } });
      extra(s);
    });
  }

  it("prints both modes and no stealth", () => {
    expect(text(101423)).toBe(
      "[nec] Move a vampire from your ash heap to your uncontrolled region.\n" +
        "[NEC] Move a vampire from your ash heap to your ready region with 1 blood.");
  });

  it("[nec] moves it to the uncontrolled region with no blood, for 2 blood and at no stealth", () => {
    const s = setup("basic", [burnt("X", "Royce (G2)")]);
    const e = engineOf(s);
    expect(ids(e).filter(play).every((o) => o.includes(":basic:"))).toBe(true);
    take(e, play);
    for (let i = 0; i < 10 && !s.frames.some((f) => f.kind === "action"); i++) step(e);
    expect(currentStealth(s, (s.frames.find((f) => f.kind === "action") as ActionFrame).actionId)).toBe(0);
    finish(e, s);
    const u = s.seats[0]!.uncontrolled.find((x) => x.card.id === "X")!;
    expect(u.counters).toBe(0);
    expect(u.card.attached.map((p) => p.card.name), "its own printed ability returns").toEqual(["Royce (G2)"]);
    expect(s.seats[0]!.ashHeap!.map((c) => c.id)).not.toContain("X");
    expect(s.seats[0]!.minions.some((m) => m.id === "X")).toBe(false);
    expect(find(s, "V1").blood).toBe(2);
  });

  it("[NEC] puts it in the ready region with 1 blood", () => {
    const s = setup("superior", [burnt("X", "Royce (G2)")]);
    const e = engineOf(s);
    take(e, (o) => play(o) && o.includes(":superior:"));
    finish(e, s);
    expect(find(s, "X").blood).toBe(1);
    expect(find(s, "X").locked).toBe(false);
    expect(s.seats[0]!.uncontrolled).toHaveLength(0);
  });

  it("8079.101423 LSJ 20040726: what had been applied to the vampire is lost", () => {
    const printed = { title: null, sect: "sabbat" as const, clan: "Pander", flight: false };
    const s = setup("superior", [burnt("X", "Royce (G2)", {
      printed, title: "prince", sect: "camarilla", clan: "Ventrue", strengthUntilUnlock: 3,
    })]);
    const e = engineOf(s);
    take(e, (o) => play(o) && o.includes(":superior:"));
    finish(e, s);
    const x = find(s, "X");
    expect([x.title, x.sect, x.clan, x.strengthUntilUnlock]).toEqual([null, "sabbat", "Pander", undefined]);
  });

  it("needs a vampire card in YOUR ash heap", () => {
    const notVampire = { id: "lib", name: "Sermon of Caine" };
    expect(walk(engineOf(setup("superior", [notVampire])), play)).toBeUndefined();
    const s = setup("superior", [], (st) => { st.seats[1]!.ashHeap = [burnt("Y", "Royce (G2)")]; });
    expect(walk(engineOf(s), play)).toBeUndefined();
    expect(walk(engineOf(setup("superior", [burnt("X", "Royce (G2)")])), play)).toBeDefined();
  });

  it("[NEC] does not offer a copy of a vampire you already have in play", () => {
    const s = setup("superior", [burnt("X", "Royce (G2)")], (st) => {
      st.seats[0]!.minions.push(makeMinion("V2", "Alice", { name: "Royce (G2)" }));
    });
    const offered = ids(engineOf(s)).filter(play);
    expect(offered.some((o) => o.includes(":superior:"))).toBe(false);
    expect(offered.some((o) => o.includes(":basic:"))).toBe(true);
  });

  it("is not offered without Necromancy", () => {
    const s = setup("basic", [burnt("X", "Royce (G2)")]);
    find(s, "V1").disciplines = {};
    expect(walk(engineOf(s), play)).toBeUndefined();
  });
});

describe("conditional drawbacks and bonuses", () => {
  /** Alice's V1 announces; returns the live action frame. */
  function acting(name: string, kind: "bleed" | "hunt", extra: (s: GameState) => void = () => {}) {
    const s = game((st) => {
      withAbility(find(st, "V1"), name, { capacity: 7 });
      if (kind === "hunt") find(st, "V1").blood = 0;
      extra(st);
    });
    const e = engineOf(s);
    e.choose(`${kind}:V1`);
    return { s, af: s.frames.find((f) => f.kind === "action") as ActionFrame };
  }

  it("Gillespi: +1 bleed only against a prey with a ready Camarilla vampire", () => {
    expect(text(200518)).toContain("against a Methuselah who controls a ready Camarilla vampire");
    const bleed = (bob: Partial<MinionState>, carol: Partial<MinionState> = {}) => {
      const { s, af } = acting("Gillespi Giovanni (G2)", "bleed", (st) => {
        Object.assign(find(st, "W"), bob);
        Object.assign(find(st, "N"), carol);
      });
      return currentBleed(s, af);
    };
    expect(bleed({ sect: "camarilla" })).toBe(2);
    expect(bleed({ sect: "sabbat" })).toBe(1);
    expect(bleed({ sect: "camarilla", inTorpor: true })).toBe(1);
    expect(bleed({}, { sect: "camarilla" }), "a third Methuselah's does not count").toBe(1);
  });

  it("Christine: -1 intercept during bleed actions only", () => {
    expect(text(200273)).toContain("-1 intercept during bleed actions");
    const icpt = (kind: "bleed" | "hunt") => {
      const s = game((st) => {
        withAbility(find(st, "W"), "Christine Boscacci (G2)");
        if (kind === "hunt") find(st, "V1").blood = 0;
      });
      engineOf(s).choose(`${kind}:V1`);
      return currentIntercept(s, (s.frames.find((f) => f.kind === "action") as ActionFrame).actionId, "W");
    };
    expect(icpt("bleed")).toBe(-1);
    expect(icpt("hunt")).toBe(0);
  });

  it("Royce: -1 stealth when bleeding only", () => {
    expect(text(201208)).toContain("-1 stealth when bleeding");
    const bleeding = acting("Royce (G2)", "bleed");
    expect(currentStealth(bleeding.s, bleeding.af.actionId)).toBe(-1);
    const hunting = acting("Royce (G2)", "hunt");
    expect(currentStealth(hunting.s, hunting.af.actionId)).toBe(1); // a hunt is +1 stealth
  });
});

describe("Rex, The Necronomist (201184)", () => {
  it("8952.201184 PIB 20150924-2: a dual card is taxed only as the combat card it is played as", () => {
    const s = game((st) => { withAbility(find(st, "V1"), "Rex, The Necronomist (G2)"); });
    const price = (types: Array<"combat" | "reaction">) =>
      playCostFor(s, { name: "x", bloodCost: 1, poolCost: 0, types, requires: [], tags: [] },
        find(s, "V1"), null, null, null, "Alice").blood;
    expect(price(["combat"])).toBe(2);
    expect(price(["reaction"])).toBe(1);
  });

  // Rapid Change is Action Modifier/Combat and costs 1: with exactly 1 blood
  // Rex can play its stealth half (it would cost 2 if it counted as combat
  // too), but not its combat half.
  it("8952.201184: Rex pays the surcharge only for the half that is a combat card", () => {
    const offered = (blood: number, level: "basic" | "superior") => {
      const s = game((st) => {
        withAbility(find(st, "V1"), "Rex, The Necronomist (G2)", { blood, disciplines: { pro: "superior" } });
        st.seats[0]!.hand = [{ id: "rc", name: "Rapid Change" }];
      });
      const e = engineOf(s);
      e.choose("bleed:V1");
      take(e, (o) => o === "block:W");
      return walk(e, (o) => o.startsWith(`play:Rapid Change:${level}:`), 30) !== undefined;
    };
    expect(offered(1, "basic")).toBe(true);
    expect(offered(1, "superior"), "the combat half costs 2").toBe(false);
    expect(offered(2, "superior")).toBe(true);
  });
});

/** Alice's V1 rushes nobody: V1 bleeds, Bob's W blocks, combat begins. */
function blocked(prep: (s: GameState) => void): { s: GameState; e: VtesEngine } {
  const s = game(prep);
  const e = engineOf(s);
  e.choose("bleed:V1");
  take(e, (o) => o === "block:W");
  for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "combat"); i++) step(e);
  return { s, e };
}

describe("Basil (200173)", () => {
  const strength = (foeCapacity: number) => {
    const { s } = blocked((st) => {
      withAbility(find(st, "V1"), "Basil (G2)", { capacity: 1, blood: 1 });
      find(st, "W").capacity = foeCapacity;
    });
    const cf = s.frames.find((f) => f.kind === "combat") as never;
    return [combatStrikeStrength(s, cf, "acting"), combatStrikeStrength(s, cf, "opposing")];
  };

  it("gives OLDER vampires +1 strength in combat with him, and himself nothing", () => {
    expect(text(200173)).toBe("Sabbat: Older vampires get +1 strength in combat with Basil.");
    expect(strength(5)).toEqual([1, 2]);
    expect(strength(1), "a vampire no older gets nothing").toEqual([1, 1]);
  });
});

describe("Jimmy Dunn (200705)", () => {
  const JIMMY = "Jimmy Dunn (G2)";
  function ready(prep: (s: GameState) => void): GameState {
    return game((s) => {
      const card = withAbility(makeMinion("J2", "Alice", { capacity: 4, blood: 0 }), JIMMY);
      s.seats[0]!.uncontrolled = [{ card, counters: 4 }];
      Object.assign(s.frames[0]!, { phase: "influence", transfersLeft: 4 });
      prep(s);
    });
  }
  const out = (o: string) => o === "inf:out:J2";
  const jimmys = (s: GameState) => s.seats.flatMap((x) => x.minions).filter((m) => m.name === JIMMY).map((m) => m.id);

  it("8826.200705 RTR 20180303: may be influenced out over your own, burning the first", () => {
    const s = ready((st) => { withAbility(find(st, "V1"), JIMMY); });
    const e = engineOf(s);
    e.choose("inf:out:J2");
    expect(jimmys(s)).toEqual(["J2"]);
    expect(s.seats[0]!.ashHeap!.map((c) => c.id)).toContain("V1");
  });

  it("any other unique vampire of yours still bars a second copy", () => {
    const s = game((st) => {
      find(st, "V1").name = "Royce (G2)";
      const card = withAbility(makeMinion("R2", "Alice", { capacity: 1 }), "Royce (G2)");
      st.seats[0]!.uncontrolled = [{ card, counters: 1 }];
      Object.assign(st.frames[0]!, { phase: "influence", transfersLeft: 4 });
    });
    expect(ids(engineOf(s))).not.toContain("inf:out:R2");
  });

  it("another Methuselah's Jimmy is burned, not contested", () => {
    const s = ready((st) => { withAbility(find(st, "W"), JIMMY); });
    const e = engineOf(s);
    expect(ids(e).some(out)).toBe(true);
    e.choose("inf:out:J2");
    expect(jimmys(s)).toEqual(["J2"]);
    expect(s.seats.flatMap((x) => x.contested ?? [])).toHaveLength(0);
    // 8828.200705: the newcomer does not burn him — it is his own controller's loss.
    expect(s.seats[1]!.ashHeap!.find((c) => c.id === "W")!.burnedBy).toBe("Bob");
  });

  it("8827.200705 LSJ 19990719: a first Jimmy in torpor is burned all the same", () => {
    const s = ready((st) => { withAbility(find(st, "W"), JIMMY, { inTorpor: true }); });
    engineOf(s).choose("inf:out:J2");
    expect(jimmys(s)).toEqual(["J2"]);
  });

  // 8828.200705: see "another Methuselah's Jimmy is burned, not contested".
  it("8828.200705: the incoming player is not the one burning the first", () => {
    const s = ready((st) => { withAbility(find(st, "W"), JIMMY); });
    engineOf(s).choose("inf:out:J2");
    expect(s.eventLog.some((ev) => ev.type === "MinionBurned" && ev.minion === "W")).toBe(true);
    expect(s.seats[1]!.ashHeap!.find((c) => c.id === "W")!.burnedBy).not.toBe("Alice");
  });

  it("8829.200705 LSJ 19991110: a non-contesting second copy burns nobody", () => {
    const s = ready((st) => {
      withAbility(find(st, "W"), JIMMY);
      st.seats[0]!.uncontrolled[0]!.card.nonUnique = true;
    });
    engineOf(s).choose("inf:out:J2");
    expect(jimmys(s).sort()).toEqual(["J2", "W"]);
  });
});

describe("Lena Rowe (200830)", () => {
  const LENA = "Lena Rowe (G2)";

  it("cannot receive any title, whatever grants it", () => {
    const s = game((st) => { withAbility(find(st, "V1"), LENA); });
    const e = engineOf(s);
    e.putTitle("V1", "primogen");
    e.putTitle("W", "primogen");
    expect(find(s, "V1").title).toBeNull();
    expect(find(s, "W").title, "positive control").toBe("primogen");
  });

  it("is not offered as the bearer of a title card", () => {
    const offered = (lena: boolean) => {
      const s = game((st) => {
        const v = find(st, "V1");
        Object.assign(v, { capacity: 8, sect: "sabbat" });
        if (lena) withAbility(v, LENA);
        st.seats[0]!.hand = [{ id: "rr", name: "Regent" }];
        Object.assign(st.frames[0]!, { phase: "master", masterActionsLeft: 1 });
      });
      return ids(engineOf(s)).some((o) => o.startsWith("play:Regent:"));
    };
    expect(offered(false), "positive control").toBe(true);
    expect(offered(true)).toBe(false);
  });
});

describe("Feo Ramos (200462)", () => {
  const FEO = "Feo Ramos (G3)";
  const lock = (o: string) => o.startsWith(`ability:${FEO}:`);
  /** Bob's unlock phase; Bob controls Feo, Alice holds the would-be payer. */
  function setup(payer: Partial<MinionState> = {}, turn = "Bob", feo: Partial<MinionState> = {}) {
    const s = game((st) => {
      withAbility(find(st, "W"), FEO, { capacity: 1, sect: "sabbat", ...feo });
      Object.assign(find(st, "V1"), { sect: "sabbat", capacity: 4, blood: 2, ...payer });
      Object.assign(st.frames[0]!, { seat: turn, phase: "unlock", unlockAbilitiesDone: false });
    });
    return { s, e: engineOf(s) };
  }
  const offered = (payer: Partial<MinionState> = {}, turn = "Bob", feo: Partial<MinionState> = {}) => {
    const { e } = setup(payer, turn, feo);
    for (let i = 0; i < 12; i++) {
      if (e.decision()?.seat === "Alice" && ids(e).some(lock)) return true;
      if (e.decision()?.window !== "turn.unlock") return false;
      step(e);
    }
    return false;
  };

  it("an older Sabbat vampire of another Methuselah burns 1 blood to lock him", () => {
    expect(text(200462)).toContain("older Sabbat vampires controlled by other Methuselahs can burn 1 blood to lock Feo");
    const { s, e } = setup();
    for (let i = 0; i < 12 && !ids(e).some(lock); i++) step(e);
    expect(e.decision()!.seat).toBe("Alice");
    e.choose(ids(e).find(lock)!);
    expect(find(s, "W").locked).toBe(true);
    expect(find(s, "V1").blood).toBe(1);
    expect(ids(e).some(lock), "a locked Feo cannot be locked again").toBe(false);
  });

  it("is offered only to an older, ready, Sabbat vampire with blood, in Feo's unlock phase", () => {
    expect(offered()).toBe(true);
    expect(offered({ capacity: 1 }), "not older").toBe(false);
    expect(offered({ sect: "camarilla" })).toBe(false);
    expect(offered({ blood: 0 })).toBe(false);
    expect(offered({ inTorpor: true })).toBe(false);
    expect(offered({}, "Alice"), "not during the payer's own unlock phase").toBe(false);
  });
});

describe("Olga Triminov (201075)", () => {
  const OLGA = "Olga Triminov (G3)";
  const steal = (o: string) => o.startsWith("act:Olga Triminov:");
  const setup = (actor: Partial<MinionState>, pool = 20, olgaSeat = "W") => game((st) => {
    withAbility(find(st, olgaSeat), OLGA, { capacity: 1, blood: 1 });
    Object.assign(find(st, "V1"), actor);
    st.seats[0]!.pool = pool;
  });

  it("a Black Hand vampire steals her with a directed action that costs 1 pool", () => {
    expect(text(201075)).toContain("Black Hand vampires can steal Olga as a Ⓓ action that costs 1 pool");
    const s = setup({ blackHand: true });
    const e = engineOf(s);
    take(e, steal);
    finish(e, s);
    expect(find(s, "W").controller).toBe("Alice");
    expect(s.seats[0]!.minions.map((m) => m.id)).toContain("W");
    expect(s.seats[0]!.pool).toBe(19);
  });

  it("a blocked attempt steals nothing and costs nothing", () => {
    const s = setup({ blackHand: true });
    const e = engineOf(s);
    take(e, steal);
    take(e, (o) => o.startsWith("block:"));
    finish(e, s);
    expect(find(s, "W").controller).toBe("Bob");
    expect(s.seats[0]!.pool).toBe(20);
  });

  it("is offered only to another Methuselah's Black Hand vampire", () => {
    expect(walk(engineOf(setup({ blackHand: true })), steal)).toBeDefined();
    expect(walk(engineOf(setup({})), steal)).toBeUndefined();
    const own = setup({ blackHand: true }, 20, "V1");
    own.seats[0]!.minions.push(makeMinion("V2", "Alice", { blackHand: true }));
    expect(ids(engineOf(own)).some(steal)).toBe(false);
  });
});

describe("Michael diCarlo (200981)", () => {
  const MIKE = "Michael diCarlo (G4)";
  const long = (o: string) => o.startsWith("ability:Michael diCarlo:");
  /** Michael enters combat with W by Bum's Rush. */
  function rush() {
    const s = game((st) => {
      withAbility(find(st, "V1"), MIKE, { capacity: 5, blood: 5 });
      st.seats[0]!.hand = [{ id: "br", name: "Bum's Rush" }];
    });
    const e = engineOf(s);
    take(e, (o) => o.startsWith("play:Bum's Rush:") && o.includes(":W"));
    return { s, e };
  }
  const range = (s: GameState) => (s.frames.find((f) => f.kind === "combat") as { range?: string } | undefined)?.range;

  it("after his successful rush he may set the first round to long", () => {
    expect(text(200981)).toContain("set the range for the first round of the resulting combat to long");
    const { s, e } = rush();
    take(e, long);
    expect(range(s)).toBe("long");
    expect(ids(e).some(long)).toBe(false);
  });

  it("8898.200981 RTR 19970630: once set, a later effect cannot reset the range", () => {
    const { s, e } = rush();
    take(e, long);
    e.setCombatRange("close");
    expect(range(s)).toBe("long");
  });

  it("only the first round", () => {
    const { s, e } = rush();
    for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "combat"); i++) step(e);
    (s.frames.find((f) => f.kind === "combat") as { round: number }).round = 2;
    expect(walk(e, long, 6)).toBeUndefined();
  });

  it("not in a combat from a block", () => {
    const { s, e } = blocked((st) => { withAbility(find(st, "V1"), MIKE, { capacity: 5, blood: 5 }); });
    expect(s.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(walk(e, long, 8)).toBeUndefined();
  });
});
