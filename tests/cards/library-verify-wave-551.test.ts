/**
 * Wave 551 — TWDA tier-0 cards: Xeper, The Horde, Annazir, Saulot, the
 * burn option of Veneficti, and the open rulings of Tend the Flock,
 * Arishat and I am Legion. Official text: data/vtes-raw.json.
 *
 * I am Legion's cancel-window rulings are engine-level:
 * // G00058 LSJ 20061207, LSJ 20061013, LSJ 20080630, LSJ 20011023,
 * // ANK 20190104, LSJ 19980212, LSJ 20030224, LSJ 20060106: not applicable —
 * // they govern the as-played window, not this card's own clauses.
 * // G00155 RBK cancel-a-card, ANK 20260216 (cost still paid) is asserted below.
 * // Arishat G00068 and Annazir G00068 LSJ 20010714 (personal title survives a
 * // sect change): not applicable — tests/ui/crypt-personal-title.test.ts.
 * // Saulot G00043 LSJ 20011015 (Scarce by apparent clan): not applicable —
 * // tests/ui/crypt-scarce.test.ts.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/derived.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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

function withAbility(m: MinionState, name: string): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
  return m;
}

function game(tweak: (s: GameState) => void = () => {}, phase = "minion"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, phase === "unlock"
    ? { phase, unlockDone: false, unlockAbilitiesDone: false, edgeDone: true }
    : { phase, unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const equipment = (m: MinionState, id: string, controller = m.controller) =>
  m.attached.push({
    card: { id, name: "Sport Bike" }, controller, owner: controller,
    locked: false, usedThisPhase: false, statics: {}, tags: ["equipment"],
  });
const location = (s: GameState, seat: number, id: string) =>
  s.seats[seat]!.permanents.push({
    card: { id, name: "Barrens, The" }, controller: s.seats[seat]!.id, owner: s.seats[seat]!.id,
    locked: false, usedThisPhase: false, statics: {}, tags: ["location"],
  });
const ally = (id: string, controller: string) =>
  makeMinion(id, controller, { kind: "ally", name: "War Ghoul", blood: 2, capacity: 2, clan: null, sect: null });

// ---------------------------------------------------------------------------
describe("Xeper, Sultan of Lepers (201480)", () => {
  const rf = { variant: "political", votes: [], usedSources: [] } as unknown as ReferendumFrame;
  function court(tweak: (s: GameState) => void = () => {}) {
    return game((s) => {
      withAbility(find(s, "V1"), "Xeper, Sultan of Lepers (G6)").infernal = true;
      const mine = s.seats[0]!.minions;
      mine.push(makeMinion("I", "Alice", { infernal: true }));
      mine.push(makeMinion("P", "Alice", {}));
      mine.push(makeMinion("H", "Alice", { infernal: true, nonUnique: true }));
      mine.push(makeMinion("T", "Alice", { infernal: true, inTorpor: true }));
      find(s, "W").infernal = true;
      tweak(s);
    });
  }
  const votes = (t: T) => vampireVotes(t.state, rf, find(t.state, "V1")).votes;

  it("printed text", () => {
    expect(text(201480)).toBe(
      "Independent: Xeper gets +1 vote for each ready unique infernal vampire you control. He can steal an ally controlled by another Methuselah as a Ⓓ action. Infernal.");
  });
  it("+1 vote per ready unique infernal vampire you control, himself included", () => {
    // Xeper and I; not the pure P, the non-unique H, the torpid T or Bob's W.
    expect(votes(court())).toBe(2);
    expect(votes(court((s) => { find(s, "I").infernal = false; }))).toBe(1);
    expect(votes(court((s) => { find(s, "P").infernal = true; }))).toBe(3);
  });
  it("LSJ 20100601: not titled; a title's votes are added to these", () => {
    const t = court();
    expect(find(t.state, "V1").title).toBeNull();
    expect(votes(court((s) => { find(s, "V1").title = "prince"; }))).toBe(4);
  });

  const raid = (o: string) => o.startsWith("act:Xeper");
  it("steals another Methuselah's ally as a directed action", () => {
    const t = game((s) => {
      withAbility(find(s, "V1"), "Xeper, Sultan of Lepers (G6)");
      s.seats[1]!.minions.push(ally("G", "Bob"));
      s.seats[0]!.minions.push(ally("Mine", "Alice"));
    });
    const offered = ids(t).filter(raid);
    expect(offered).toHaveLength(1);
    expect(offered[0]).toContain("steal:G");
    runTrace(t.engine, [["Alice", offered[0]!]]);
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed && af.target).toBe("Bob");
    settle(t);
    expect(t.state.seats[0]!.minions.map((m) => m.id)).toContain("G");
    expect(t.state.seats[1]!.minions.map((m) => m.id)).not.toContain("G");
  });
});

// ---------------------------------------------------------------------------
describe("The Horde (200605)", () => {
  const horde = (o: string) => o.startsWith("ability:The Horde");
  /** V1 (Alice) bleeds; The Horde is Bob's W unless said otherwise. */
  function bleed(tweak: (s: GameState) => void = () => {}, action = "bleed:V1") {
    const t = game((s) => {
      find(s, "V1").infernal = true;
      withAbility(find(s, "W"), "The Horde (G6)").nonUnique = true;
      tweak(s);
    });
    take(t, (o) => o === action);
    return t;
  }
  const amount = (t: T) => {
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    return currentBleed(t.state, af);
  };

  it("printed text", () => {
    expect(text(200605)).toBe(
      "Independent: During a bleed action, The Horde can lock to give another acting infernal minion +1 bleed. Infernal. Non-unique.");
  });
  it("locks to give another acting infernal minion +1 bleed, once per Horde", () => {
    const t = bleed();
    const before = amount(t);
    take(t, horde);
    expect(amount(t)).toBe(before + 1);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(6);
    expect(everOffered(t, horde)).toBe(false);
  });
  it("not for a non-infernal actor, a locked Horde, or a hunt", () => {
    expect(everOffered(bleed((s) => { find(s, "V1").infernal = false; }), horde)).toBe(false);
    expect(everOffered(bleed((s) => { find(s, "W").locked = true; }), horde)).toBe(false);
    expect(everOffered(bleed(() => {}, "hunt:V1"), horde)).toBe(false);
  });
  it("not for The Horde's own bleed (another minion only)", () => {
    const t = game((s) => {
      withAbility(find(s, "V1"), "The Horde (G6)").infernal = true;
    });
    take(t, (o) => o === "bleed:V1");
    expect(everOffered(t, horde)).toBe(false);
  });
  it("G00027 LSJ 20011022: usable while in torpor", () => {
    expect(everOffered(bleed((s) => { find(s, "W").inTorpor = true; }), horde)).toBe(true);
  });
  it("G00117 ANK 20231124, LSJ 19970718: only during a bleed action, before resolution", () => {
    const t = bleed();
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
      const af = t.state.frames.find((f) => f.kind === "action");
      if (af?.kind === "action" && af.step === "afterResolution") expect(ids(t).some(horde)).toBe(false);
      passive(t);
    }
    expect(ids(t).some(horde)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Annazir (200104)", () => {
  const act = (o: string) => o.startsWith("act:Annazir");
  function annazir(tweak: (s: GameState) => void = () => {}) {
    return game((s) => {
      withAbility(find(s, "V1"), "Annazir (G5)");
      location(s, 1, "bobloc");
      location(s, 0, "myloc");
      equipment(find(s, "W"), "bike");
      // Carol's equipment carried by Bob's minion (LSJ 20090324).
      equipment(find(s, "M"), "loan", "Carol");
      equipment(find(s, "V1"), "mine");
      tweak(s);
    });
  }
  const directedAt = (t: T) => {
    const af = t.state.frames.find((f) => f.kind === "action");
    return af?.kind === "action" && af.directed ? af.target : null;
  };

  it("printed text and +1 bleed", () => {
    expect(text(200104)).toBe(
      "Independent. 2 votes (titled): Annazir can burn a location or steal an equipment as a Ⓓ action. Infernal. +1 bleed.");
    expect(testRegistry["Annazir (G5)"]!.cryptEntry!().statics.bleed).toBe(1);
  });
  it("offers another Methuselah's locations and equipment, never its own", () => {
    const offered = ids(annazir()).filter(act).join(" ");
    expect(offered).toContain("burn:bobloc");
    expect(offered).toContain("equip:bike");
    expect(offered).toContain("equip:loan");
    expect(offered).not.toContain("myloc");
    expect(offered).not.toContain("equip:mine");
  });
  it("burns a location", () => {
    const t = annazir();
    take(t, (o) => act(o) && o.endsWith("burn:bobloc"));
    expect(directedAt(t)).toBe("Bob");
    settle(t);
    expect(t.state.seats[1]!.permanents.map((p) => p.card.id)).not.toContain("bobloc");
  });
  it("LSJ 20090324: directed against the card's controller, not the minion's", () => {
    const t = annazir();
    take(t, (o) => act(o) && o.endsWith("equip:loan"));
    expect(directedAt(t)).toBe("Carol");
    settle(t);
    expect(find(t.state, "V1").attached.map((p) => p.card.id)).toContain("loan");
  });
  it("ANK 20220615: not twice in a turn, even by the other half", () => {
    for (const first of ["burn:bobloc", "equip:bike"]) {
      const t = annazir();
      take(t, (o) => act(o) && o.endsWith(first));
      settle(t);
      find(t.state, "V1").locked = false;
      t.engine = new VtesEngine(t.state, testRegistry);
      expect(ids(t)).toContain("bleed:V1");
      expect(ids(t).filter(act)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
describe("Saulot, The Wanderer (201248)", () => {
  const give = (o: string) => o.startsWith("ability:Saulot");
  function unlock(blood: number, tweak: (s: GameState) => void = () => {}) {
    return game((s) => {
      withAbility(find(s, "V1"), "Saulot, The Wanderer (G4)").blood = blood;
      find(s, "W").blood = 3;
      s.seats[0]!.uncontrolled = [{ card: makeMinion("u1", "Alice", { capacity: 6, blood: 0 }), counters: 0 }];
      s.seats[1]!.uncontrolled = [{ card: makeMinion("u2", "Bob", { capacity: 6, blood: 0 }), counters: 0 }];
      tweak(s);
    }, "unlock");
  }

  it("printed text, +1 bleed and +1 strength", () => {
    expect(text(201248)).toBe(
      "Independent: Damage Baali inflict on Saulot is reduced to 0. During your unlock phase, you can move 2 blood from him to a vampire in play or in your uncontrolled region. Scarce. +1 bleed. +1 strength.");
    const s = testRegistry["Saulot, The Wanderer (G4)"]!.cryptEntry!().statics;
    expect([s.bleed, s.strength]).toEqual([1, 1]);
  });
  it("moves 2 blood to any vampire in play or one in your uncontrolled region, once a phase", () => {
    const t = unlock(6);
    const offered = ids(t).filter(give).join(" ");
    expect(offered).toContain("give:W");
    expect(offered).toContain("give:u1");
    expect(offered).not.toContain("give:u2");
    expect(offered).not.toContain("give:V1");
    take(t, (o) => give(o) && o.endsWith("give:W"));
    expect([find(t.state, "V1").blood, find(t.state, "W").blood]).toEqual([4, 5]);
    expect(ids(t).filter(give)).toEqual([]);
  });
  it("to the uncontrolled region", () => {
    const t = unlock(6);
    take(t, (o) => give(o) && o.endsWith("give:u1"));
    expect(find(t.state, "V1").blood).toBe(4);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBe(2);
  });
  it("with 1 blood moves 1; with none nothing is offered", () => {
    const t = unlock(1);
    take(t, (o) => give(o) && o.endsWith("give:W"));
    expect([find(t.state, "V1").blood, find(t.state, "W").blood]).toEqual([0, 4]);
    expect(ids(unlock(0)).filter(give)).toEqual([]);
  });
  it("only in your unlock phase", () => {
    const t = game((s) => { withAbility(find(s, "V1"), "Saulot, The Wanderer (G4)"); });
    expect(ids(t).filter(give)).toEqual([]);
  });

  it("a Baali's strikes do him no damage; another clan's do", () => {
    const hurt = (clan: string) => {
      const t = game((s) => {
        find(s, "V1").clan = clan;
        withAbility(find(s, "W"), "Saulot, The Wanderer (G4)");
      });
      take(t, (o) => o === "bleed:V1");
      take(t, (o) => o === "block:W");
      settle(t);
      return 6 - find(t.state, "W").blood + (find(t.state, "W").inTorpor ? 10 : 0);
    };
    expect(hurt("Baali")).toBe(0);
    expect(hurt("Brujah")).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
describe("Veneficti burn option (102103)", () => {
  const burn = (o: string) => o.startsWith("burnOption:");
  const holding = (v1: Partial<MinionState>, copy = false) =>
    game((s) => {
      s.seats[0]!.hand = [{ id: "ven", name: "Veneficti" }];
      Object.assign(find(s, "V1"), { clan: "Baali", ...v1 });
      if (copy) s.seats[0]!.minions.push({ ...ally("Ven", "Alice"), name: "Veneficti" });
    }, "unlock");
  const offered = (t: T) => ids(t).some(burn);

  it("LSJ 20091203: usable if all your infernal vampires are in torpor", () => {
    expect(offered(holding({ infernal: true, inTorpor: true }))).toBe(true);
    expect(offered(holding({}))).toBe(true);
    expect(offered(holding({ infernal: true }))).toBe(false);
  });
  it("G00092 LSJ 20100203-2: a copy already in play does not open it", () => {
    expect(offered(holding({ infernal: true }, true))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Tend the Flock (101956)", () => {
  it("ANK 20190311: the blood comes from the blood bank", () => {
    const t = game((s) => {
      Object.assign(find(s, "V1"), { clan: "Baali", infernal: true });
      s.seats[0]!.hand = [{ id: "tend", name: "Tend the Flock" }];
      s.seats[0]!.uncontrolled = [{ card: makeMinion("kid", "Alice", { infernal: true, capacity: 5, blood: 0 }), counters: 0 }];
      Object.assign(s.frames[0]!, { masterActionsLeft: 1 });
    }, "master");
    take(t, (o) => o.startsWith("play:Tend the Flock"));
    settle(t);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBe(3);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(t.state.seats[0]!.pool).toBe(20);
  });
});

// ---------------------------------------------------------------------------
describe("Arishat (200136)", () => {
  const force = (o: string) => o.startsWith("ability:Arishat") && o.includes(":poll:");
  /** Alice's prince calls; Bob has Arishat and his own priscus M. */
  function polling(tweak: (s: GameState) => void = () => {}) {
    const t = game((s) => {
      find(s, "V1").title = "prince";
      s.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
      withAbility(find(s, "W"), "Arishat (G6)").title = "prince";
      find(s, "M").title = "priscus";
      find(s, "N").title = "prince";
      tweak(s);
    });
    take(t, (o) => o.startsWith("play:Anarchist Uprising"));
    return t;
  }
  const rf = (t: T) => t.state.frames.find((f) => f.kind === "referendum") as ReferendumFrame;
  const bobPolls = (t: T) => {
    for (let i = 0; i < 60; i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Bob" && dp.window === "referendum.polling") return;
      passive(t);
    }
    throw new Error("Bob never polled");
  };

  it("LSJ 19971001: applies to Priscus ballots", () => {
    const t = polling();
    bobPolls(t);
    expect(ids(t).some((o) => force(o) && o.endsWith(":M"))).toBe(true);
  });
  it("LSJ 20100311: forcing an abstention cancels votes already cast", () => {
    const t = polling();
    take(t, (o) => o === "vote:V1:for");
    bobPolls(t);
    expect(rf(t).votes.some((v) => v.minion === "V1")).toBe(true);
    take(t, (o) => force(o) && o.endsWith(":V1"));
    expect(rf(t).votes.some((v) => v.minion === "V1")).toBe(false);
  });
  it("G00039 ANK 20220705, LSJ 20100705, LSJ 20011022, LSJ 20100902-2, ANK 20180307-2: locked or in torpor, once per referendum", () => {
    for (const state of [{ locked: true }, { inTorpor: true }]) {
      const t = polling((s) => Object.assign(find(s, "W"), state));
      bobPolls(t);
      take(t, force);
      expect(everOffered(t, force)).toBe(false);
    }
  });
  it("G00022 PIB 20150105, LSJ 19980107: not during an automatically passing referendum", () => {
    const t = polling();
    bobPolls(t);
    expect(ids(t).some(force)).toBe(true);
    rf(t).autoPass = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(everOffered(t, force)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("I am Legion (100947)", () => {
  const legion = (o: string) => o.startsWith("play:I am Legion") && o.includes("pool");
  function bleed(reaction = false) {
    const t = game((s) => {
      s.seats[0]!.hand = [{ id: "a", name: "I am Legion" }];
      if (reaction) s.seats[1]!.hand = [{ id: "r", name: "Telepathic Misdirection" }];
      Object.assign(find(s, "V1"), { disciplines: { dai: "superior", obf: "superior" } });
      Object.assign(find(s, "W"), { disciplines: { aus: "superior" } });
    });
    take(t, (o) => o === "bleed:V1");
    return t;
  }

  it("LSJ 20100902-2: [DAI][OBF] may just gain the pool, with no [aus] card to cancel", () => {
    const t = bleed();
    take(t, legion);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(21);
  });
  it("gains nothing when the action is blocked", () => {
    const t = bleed();
    take(t, legion);
    take(t, (o) => o === "block:W");
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(20);
  });
  it("G00155 RBK cancel-a-card, ANK 20260216: the canceled card's cost is still paid", () => {
    const t = bleed(true);
    take(t, (o) => o.startsWith("play:Telepathic Misdirection"));
    take(t, (o) => o.startsWith("play:I am Legion") && o.includes("cancel"));
    until(t, () => t.state.eventLog.some((e) => e.type === "CardCanceled"), 20);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled" && e.cardId === "r")).toBe(true);
    expect(find(t.state, "W").blood).toBe(5);
  });
});
