/**
 * Wave 560 — tier-0 crypt abilities and two ally rulings.
 * Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, TurnFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth, prospectiveBleed } from "../../src/engine/derived.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const turnOf = (s: GameState) => s.frames[0] as TurnFrame;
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
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

/** Make `m` the named crypt card, with its own printed ability on it. */
function become(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags, ...(c.aura ? { aura: c.aura } : {}) });
}
function start(tweak: (s: GameState) => void, phase: TurnFrame["phase"] = "minion"): T {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(turnOf(state), { phase, unlockDone: phase !== "unlock", unlockAbilitiesDone: phase !== "unlock" });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Etrius (G2)", () => {
  const setup = (clan = "Tremere", blood = 5) =>
    start((s) => {
      become(find(s, "V1"), "Etrius (G2)");
      Object.assign(find(s, "V1"), { capacity: 11, blood: 4 });
      Object.assign(find(s, "W"), { clan, blood });
    });
  const steal = (o: string) => o.includes("Etrius") && o.startsWith("act:") && o.includes("blood:");

  it("may steal from a Tremere vampire of another Methuselah only", () => {
    expect(ids(setup()).filter(steal).map((o) => o.includes("blood:W"))).toEqual([true]);
    expect(ids(setup("Ventrue")).some(steal)).toBe(false);
  });

  it("is a +1 stealth Ⓓ action stealing up to 3, the amount chosen", () => {
    const t = setup();
    take(t, steal);
    const af = () => t.state.frames.find((f) => f.kind === "action")!;
    const action = af() as Extract<ReturnType<typeof af>, { kind: "action" }>;
    expect([action.directed, action.target]).toEqual([true, "Bob"]);
    expect(currentStealth(t.state, action.actionId)).toBe(1);
    until(t, (o) => o.includes("stealUpTo"));
    expect(ids(t).filter((o) => o.includes("stealUpTo")).map((o) => o.split(":").pop())).toEqual(["1", "2", "3"]);
    take(t, (o) => o.endsWith("stealUpTo:3"));
    expect([find(t.state, "V1").blood, find(t.state, "W").blood]).toEqual([7, 2]);
  });

  it("has +2 bleed and no stealth of its own", () => {
    const t = setup();
    expect(prospectiveBleed(t.state, find(t.state, "V1"), "Bob")).toBe(3);
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && currentStealth(t.state, af.actionId)).toBe(0);
  });
});

describe("Esau (G3)", () => {
  const coin = (o: string) => o.includes("Esau") && o.endsWith(":bleedForBlood");
  const setup = (seed = 1) =>
    start((s) => {
      become(find(s, "V1"), "Esau (G3)");
      Object.assign(find(s, "V1"), { capacity: 10, blood: 4 });
      s.rngState = seed;
    });

  it("on declaring a bleed may burn 1 blood; heads is +1 bleed, tails nothing", () => {
    const results = new Set<boolean>();
    for (let seed = 1; seed < 20 && results.size < 2; seed++) {
      const t = setup(seed);
      take(t, (o) => o === "bleed:V1");
      expect(ids(t).some(coin)).toBe(true);
      take(t, coin);
      const flip = t.state.eventLog.find((e) => e.type === "CoinFlipped");
      const tails = flip?.type === "CoinFlipped" && flip.tails;
      results.add(tails);
      expect(find(t.state, "V1").blood).toBe(3);
      expect(ids(t).some(coin)).toBe(false);
      settle(t);
      // Bleed 1 + his +1, and +1 more on heads.
      expect(t.state.seats[1]!.pool).toBe(tails ? 18 : 17);
    }
    expect(results.size).toBe(2);
  });

  it("is offered only while declaring, only for his own bleed", () => {
    const t = setup();
    take(t, (o) => o === "bleed:V1");
    const windows = new Set<string>();
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      if (ids(t).some(coin)) windows.add(t.engine.decision()!.window);
      passive(t);
    }
    expect([...windows]).toEqual(["action.announce"]);
    const hunt = setup();
    find(hunt.state, "V1").blood = 1;
    hunt.engine = new VtesEngine(hunt.state, testRegistry);
    take(hunt, (o) => o.startsWith("hunt:V1"));
    expect(ids(hunt).some(coin)).toBe(false);
  });
});

describe("Leandro (G2)", () => {
  const pick = (o: string) => o.includes("poolOrTransfers");
  /** `actor` seat's unlock phase is next to resolve; Leandro is `owner`'s. */
  function setup(owner = "Bob", torpor = false): T {
    return start((s) => {
      const id = owner === "Bob" ? "W" : "V1";
      become(find(s, id), "Leandro (G2)");
      Object.assign(find(s, id), { capacity: 11, blood: 5, inTorpor: torpor });
      find(s, "V1").disciplines = { dom: "superior" };
      s.seats[0]!.uncontrolled = [{ card: makeAlly("U", "Alice", 1, { kind: "vampire", capacity: 7, blood: 0 }), counters: 0 }];
    }, "unlock");
  }
  /** Run Alice's unlock phase, answering the choice with `answer`. */
  function unlock(t: T, answer: "pool" | "transfers") {
    until(t, pick);
    expect(t.engine.decision()!.seat).toBe("Alice");
    take(t, (o) => o.endsWith(`poolOrTransfers:${answer}`));
  }
  function toInfluence(t: T) {
    for (let i = 0; i < 60 && turnOf(t.state).phase !== "influence"; i++) passive(t);
    expect(turnOf(t.state).phase).toBe("influence");
  }

  it("LSJ 20021210-1: each other Methuselah must choose one of the two, with no default", () => {
    const t = setup();
    until(t, pick);
    expect(t.engine.decision()!.seat).toBe("Alice");
    expect(ids(t).map((o) => o.split(":").pop())).toEqual(["pool", "transfers"]);
  });

  it("burning 1 pool keeps the transfers", () => {
    const t = setup();
    unlock(t, "pool");
    expect(t.state.seats[0]!.pool).toBe(19);
    toInfluence(t);
    expect(turnOf(t.state).transfersLeft).toBeGreaterThan(0);
    expect(ids(t).some((o) => o.startsWith("inf:add:"))).toBe(true);
  });

  it("losing all transfers leaves none in that influence phase", () => {
    const t = setup();
    unlock(t, "transfers");
    expect(t.state.seats[0]!.pool).toBe(20);
    toInfluence(t);
    expect(turnOf(t.state).transfersLeft).toBe(0);
    expect(ids(t).some((o) => o.startsWith("inf:add:") || o.startsWith("inf:crypt"))).toBe(false);
    t.engine.spendTransfers(-1);
    expect(turnOf(t.state).transfersLeft).toBe(0);
  });

  it("LSJ 20100527: other effects still put blood on uncontrolled vampires", () => {
    const t = setup();
    t.state.seats[0]!.hand = [{ id: "g", name: "Govern the Unaligned" }];
    Object.assign(find(t.state, "V1"), { capacity: 9 });
    unlock(t, "transfers");
    take(t, (o) => o.startsWith("play:Govern the Unaligned:superior"));
    settle(t);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBeGreaterThan(0);
  });

  it("asks nobody for its own controller's unlock phase, or from torpor", () => {
    for (const t of [setup("Alice"), setup("Bob", true)]) {
      for (let i = 0; i < 20 && turnOf(t.state).phase === "unlock"; i++) {
        expect(ids(t).some(pick)).toBe(false);
        passive(t);
      }
      expect(turnOf(t.state).phase).not.toBe("unlock");
    }
  });
});

describe("Jacob Fermor (G4)", () => {
  const wolf = (id: string, seat: string, tags: string[]) => {
    const a = makeAlly(id, seat, 2, { name: "Test Wolf", clan: null, sect: null });
    a.attached.push({ card: { id, name: "Test Wolf" }, controller: seat, owner: seat, locked: false,
      usedThisPhase: false, statics: {}, tags });
    return a;
  };
  const setup = () =>
    start((s) => {
      become(find(s, "V1"), "Jacob Fermor (G4)");
      s.seats[0]!.minions.push(wolf("Mine", "Alice", ["werewolf"]), wolf("Dog", "Alice", []));
      s.seats[1]!.minions.push(wolf("Theirs", "Bob", ["werewolf"]));
    });
  const bleed = (t: T, id: string) => prospectiveBleed(t.state, find(t.state, id), "Carol");

  it("gives +1 bleed to werewolves you control, not to him or to others", () => {
    const t = setup();
    expect(["Mine", "Dog", "Theirs", "V1"].map((id) => bleed(t, id))).toEqual([2, 1, 1, 1]);
  });

  it("only while Jacob is ready", () => {
    const t = setup();
    find(t.state, "V1").inTorpor = true;
    expect(bleed(t, "Mine")).toBe(1);
  });

  it("gets an optional press each combat", () => {
    expect(testRegistry["Jacob Fermor (G4)"]!.cryptEntry!().statics.pressPerCombat).toBe(1);
  });
});

describe("vanilla crypt cards print no ability", () => {
  // Meno Ngari "Laibon.", Dolie "Laibon.", Jackson Asher "Camarilla."
  it.each(["Meno Ngari (G4)", "Dolie (G4)", "Jackson Asher (G4)"])("%s adds nothing", (name) => {
    expect(testRegistry[name]!.cryptEntry!()).toEqual({ statics: {}, tags: [] });
  });
});

/** Alice's ally bleeds, Bob's W blocks. */
function allyFight(name: string, tweak: (s: GameState) => void = () => {}): T {
  const t = start((s) => {
    const spec = testRegistry[name]!;
    const me = makeAlly("A", "Alice", 3, { name, clan: null, sect: null });
    const c = spec.allyEntry!("basic");
    me.attached.push({ card: { id: "A", name }, controller: "Alice", owner: "Alice", locked: false,
      usedThisPhase: false, statics: c.statics ?? {}, tags: c.tags ?? [] });
    s.seats[0]!.minions.push(me);
    Object.assign(find(s, "W"), { capacity: 8, blood: 6, disciplines: {} });
    tweak(s);
  });
  take(t, (o) => o === "bleed:A");
  take(t, (o) => o === "block:W");
  return t;
}

describe("Gianna di Canneto rulings", () => {
  const snipe = (o: string) => o.includes("Gianna") && o.endsWith(":snipe");
  const strip = (o: string) => o.includes("Gianna") && o.includes(":strip:");
  const gianna = (tweak: (s: GameState) => void) =>
    start((s) => {
      const g = makeAlly("G", "Alice", 2, { name: "Gianna di Canneto", clan: null, sect: null });
      const c = testRegistry["Gianna di Canneto"]!.allyEntry!("basic");
      g.attached.push({ card: { id: "G", name: g.name }, controller: "Alice", owner: "Alice", locked: false,
        usedThisPhase: false, statics: c.statics ?? {}, tags: c.tags ?? [] });
      s.seats[0]!.minions.push(g);
      Object.assign(find(s, "V1"), { capacity: 8, blood: 6 });
      Object.assign(find(s, "W"), { capacity: 8, blood: 6, disciplines: {} });
      tweak(s);
    });
  const fight = (tweak: (s: GameState) => void = () => {}) => {
    const t = gianna(tweak);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  const armed = () => {
    const t = fight();
    t.engine.putPermanentInPlay({ card: { id: "gun", name: ".44 Magnum" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["equipment", "weapon", "gun"] });
    return t;
  };

  it("ANK 20180517: may lock to use her ability the turn she was recruited", () => {
    const run = (locked: boolean) => {
      const t = fight((s) => { Object.assign(find(s, "G"), { cannotActThisTurn: true, locked }); });
      return until(t, snipe, 30) !== undefined;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });

  it("PIB 20141026: burning a weapon committed by its maneuver leaves that strike with no effect", () => {
    const t = armed();
    take(t, (o) => o.includes("maneuver") && o.includes("gun"));
    take(t, strip);
    const bobStrikes = (x: T) => {
      const out: string[] = [];
      for (let i = 0; i < 40 && x.state.frames.some((f) => f.kind === "combat"); i++) {
        if (x.engine.decision()!.seat === "Bob") out.push(...ids(x).filter((o) => /(^|:)strike(:|$)/.test(o)));
        passive(x);
      }
      return out;
    };
    expect(bobStrikes(t)).toEqual([]);
    // Positive control: without the burn W still strikes with the gun.
    const u = armed();
    take(u, (o) => o.includes("maneuver") && o.includes("gun"));
    expect(bobStrikes(u)).toContain("ability:.44 Magnum:gun:strike");
  });

  it("ANK 20211130: no damage once a combat ends strike is used", () => {
    const run = (majesty: boolean) => {
      const t = fight((s) => {
        find(s, "W").disciplines = { pre: "superior" };
        s.seats[1]!.hand = [{ id: "mj", name: "Majesty" }];
      });
      if (majesty) take(t, (o) => o.startsWith("play:Majesty:basic"));
      else take(t, (o) => o === "strike:hand" && t.engine.decision()!.seat === "Bob");
      const offered: string[] = [];
      for (let i = 0; i < 40 && t.state.frames.some((f) => f.kind === "combat"); i++) {
        offered.push(...ids(t).filter(snipe));
        passive(t);
      }
      return offered.length;
    };
    expect(run(true)).toBe(0);
    expect(run(false)).toBeGreaterThan(0);
  });

  it("ANK 20211130: nor if first strike aggravated damage ends the combat first", () => {
    const run = (aggravated: boolean) => {
      const t = fight((s) => {
        find(s, "W").attached.push({ card: { id: "fs", name: "Test Claws" }, controller: "Bob", owner: "Bob",
          locked: false, usedThisPhase: false, tags: [],
          statics: { firstStrike: true, ...(aggravated ? { handStrikesAlwaysAggravated: true } : {}) } });
      });
      // Aggravated first strike puts V1 in torpor and ends the combat.
      take(t, snipe);
      const before = find(t.state, "W").blood;
      for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
      return before - find(t.state, "W").blood;
    };
    // Without aggravated damage V1 strikes back (1) and Gianna adds 1.
    expect(run(true)).toBe(0);
    expect(run(false)).toBe(2);
  });
});

describe("Tunnel Runner rulings", () => {
  const theft = (tweak: (s: GameState) => void = () => {}) =>
    allyFight("Tunnel Runner", (s) => {
      find(s, "W").disciplines = { tha: "superior" };
      s.seats[1]!.hand = [{ id: "tv", name: "Theft of Vitae" }];
      tweak(s);
    });
  const run = (t: T) => {
    take(t, (o) => o.startsWith("play:Theft of Vitae:basic"));
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
  };

  /** W steals 1 blood; stop at damage resolution. */
  const atDamage = (tweak: (s: GameState) => void = () => {}) => {
    const t = theft(tweak);
    take(t, (o) => o.startsWith("play:Theft of Vitae:basic"));
    for (let i = 0; i < 40; i++) {
      const cf = t.state.frames.find((f) => f.kind === "combat");
      if (cf?.kind === "combat" && cf.step === "damageResolution") break;
      passive(t);
    }
    return t;
  };
  const pending = (t: T) => {
    const cf = t.state.frames.find((f) => f.kind === "combat");
    return cf?.kind === "combat" ? cf.pendingDamage.filter((p) => p.minion === "W") : [];
  };

  it("RTR 19970630: the damage from stealing its blood is environmental (no source)", () => {
    expect(pending(atDamage()).filter((p) => p.source === null).map((p) => p.amount)).toEqual([1]);
  });

  it("ANK 20200517-2: it is pending together with the strike damage", () => {
    // The Runner's 1 strength and the 1 bite, in one damage resolution.
    expect(pending(atDamage()).reduce((n, p) => n + p.amount, 0)).toBe(2);
  });

  it("ANK 20200517-2: a single prevention card (Soak) can prevent both", () => {
    const t = atDamage((s) => {
      find(s, "W").disciplines = { tha: "superior", for: "superior" };
      s.seats[1]!.hand.push({ id: "sk", name: "Soak" });
    });
    const before = find(t.state, "W").blood;
    take(t, (o) => o.startsWith("play:Soak:superior") || o.startsWith("play:Soak:basic"));
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
    expect(find(t.state, "W").blood).toBe(before);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

// Group rulings of "allies who can play as a vampire" printed for Tunnel
// Runner are engine-wide, not this card's clauses:
// G00011 ANK 20180928-1, LSJ 20060409, LSJ 20080512, RTR 19970630,
// LSJ 20080717; G00083 ANK 20180111; G00084 LSJ 20011217, LSJ 20090508;
// G00085 LSJ 19980303, LSJ 20020218, LSJ 20080205-2, LSJ 20060417;
// G00111 LSJ 20020503, LSJ 20060126: not applicable here.
