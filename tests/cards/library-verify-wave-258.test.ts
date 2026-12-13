/** Priority precon masters and political actions (wave 258). */
import { describe, expect, it } from "vitest";
import type {
  GameState,
  MinionState,
  PermanentInPlay,
  ReferendumFrame,
} from "../../src/engine/index.ts";
import { vampireVotes, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seat = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const loc = (id: string, name: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"], ...extra,
});
function passive(t: T): void {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T): void {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) passive(t);
}

/** Alice's turn, `card` in hand (with a card to replace it). */
function start(card: string | null, setup: (s: GameState) => void = () => {}, phase = "master"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase, unlockDone: true, masterActionsLeft: 1 });
  state.seats[0]!.hand = card ? [{ id: "c", name: card }] : [];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function playFirst(t: T, part = ""): void {
  const o = plays(t).find((i) => i.includes(part));
  expect(o, ids(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", o!]]);
  settle(t);
}
const refFrame = (s: GameState): ReferendumFrame | undefined =>
  s.frames.find((f): f is ReferendumFrame => f.kind === "referendum");
function toPolling(t: T, term?: string): void {
  for (let i = 0; i < 30; i++) {
    if (refFrame(t.state)?.step === "polling") return;
    const dp = t.engine.decision()!;
    const o = term ? dp.options.find((x) => x.id === `terms:${term}`) : undefined;
    if (o) runTrace(t.engine, [[dp.seat, o.id]]);
    else if (dp.options.some((x) => x.id.startsWith("terms:"))) runTrace(t.engine, [[dp.seat, dp.options[0]!.id]]);
    else passive(t);
  }
  throw new Error("no polling step");
}

/** Alice (caller V1) is polling a political action. */
function political(setup: (s: GameState) => void): T {
  const t = start("Kine Resources Contested", (s) => {
    Object.assign(find(s, "V1"), { title: "prince", sect: "camarilla", blood: 4 });
    setup(s);
  }, "minion");
  runTrace(t.engine, [["Alice", plays(t)[0]!]]);
  toPolling(t);
  return t;
}
/** A blood hunt referendum on one of Alice's vampires: a referendum that is
 *  not a political action. */
function bloodHunt(setup: (s: GameState) => void): T {
  const t = start(null, (s) => {
    Object.assign(find(s, "V1"), { title: "prince", sect: "camarilla" });
    s.seats[0]!.minions.push(makeMinion("H", "Alice"));
    setup(s);
  }, "minion");
  (t.engine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
  expect(refFrame(t.state)?.variant).toBe("bloodHunt");
  expect(t.engine.decision()?.seat).toBe("Alice");
  return t;
}

describe("Elysium: The Palace of Versailles (100632)", () => {
  const name = "Elysium: The Palace of Versailles";
  const setup = (s: GameState) => {
    seat(s, "Alice").permanents.push(loc("e", name));
    seat(s, "Alice").minions.push(
      makeMinion("V2", "Alice", { title: "primogen", sect: "camarilla" }),
      makeMinion("T", "Alice", { title: "prince", sect: "camarilla", inTorpor: true }),
      makeMinion("V3", "Alice", { sect: "camarilla" }), // untitled
      makeMinion("V4", "Alice", { title: "baron", sect: "anarch" }),
    );
    Object.assign(find(s, "W"), { title: "prince", sect: "camarilla" });
  };

  it("counts only titled Camarilla vampires YOU control that are ready, and locks", () => {
    const t = political(setup);
    runTrace(t.engine, [["Alice", abilities(t, name)[0]!]]);
    const one = { any: 1, for: 0, against: 0 };
    expect(refFrame(t.state)!.minionVoteGrants).toEqual({ V1: one, V2: one });
    expect(seat(t.state, "Alice").permanents[0]!.locked).toBe(true);
    expect(abilities(t, name)).toEqual([]);
  });

  it("is for a political action only, not a blood hunt referendum", () => {
    expect(abilities(political(setup), name)).toHaveLength(1);
    expect(abilities(bloodHunt(setup), name)).toEqual([]);
  });

  it("costs 2 pool and is unique", () => {
    const t = start(name);
    playFirst(t);
    expect(seat(t.state, "Alice").pool).toBe(8);
    expect(plays(start(name, (s) => seat(s, "Alice").permanents.push(loc("e0", name))))).toEqual([]);
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Ventrue Headquarters (102109)", () => {
  const name = "Ventrue Headquarters";
  const setup = (s: GameState) => { seat(s, "Alice").permanents.push(loc("h", name)); };

  it("gives +3 votes in ANY referendum, a blood hunt included, once per lock", () => {
    for (const t of [political(setup), bloodHunt(setup)]) {
      expect(abilities(t, name)).toHaveLength(1);
      expect(t.engine.decision()!.options.find((o) => o.id.startsWith(`ability:${name}`))!.label).toContain("+3 votes");
      runTrace(t.engine, [["Alice", abilities(t, name)[0]!]]);
      expect(Object.values(refFrame(t.state)!.voteGrants).map((v) => v.any)).toEqual([3]);
      expect(seat(t.state, "Alice").permanents[0]!.locked).toBe(true);
      expect(abilities(t, name)).toEqual([]);
    }
  });

  it("costs 1 pool, needs a Ventrue, and is unique", () => {
    const ventrue = (s: GameState) => { find(s, "V1").clan = "Ventrue"; };
    const t = start(name, ventrue);
    playFirst(t);
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(plays(start(name, (s) => { find(s, "V1").clan = "Brujah"; }))).toEqual([]);
    expect(plays(start(name, (s) => { ventrue(s); setup(s); }))).toEqual([]);
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Oxford University / Bastille Opera House: a political action only", () => {
  it("is not offered during a blood hunt", () => {
    for (const name of ["Oxford University, England", "Bastille Opera House"]) {
      const setup = (s: GameState) => { seat(s, "Alice").permanents.push(loc("x", name)); };
      expect(abilities(political(setup), name).length).toBeGreaterThan(0);
      expect(abilities(bloodHunt(setup), name)).toEqual([]);
    }
  });
});

describe("Misdirection (101225)", () => {
  const name = "Misdirection";

  it("locks a minion, in torpor or an ally too, for 1 pool", () => {
    const setup = (s: GameState) => {
      find(s, "W").inTorpor = true;
      seat(s, "Carol").minions.push(makeMinion("A", "Carol", { kind: "ally", clan: null }));
    };
    for (const target of ["W", "M", "A"]) {
      const t = start(name, setup);
      playFirst(t, `:${target}:`);
      expect(find(t.state, target).locked).toBe(true);
      expect(seat(t.state, "Alice").pool).toBe(9);
    }
  });

  it("cannot choose a minion that is already locked", () => {
    const t = start(name, (s) => { find(s, "W").locked = true; });
    expect(plays(t).some((i) => i.includes(":M:"))).toBe(true);
    expect(plays(t).some((i) => i.includes(":W:"))).toBe(false);
  });
});

describe("Pentex™ Subversion (101384)", () => {
  const name = "Pentex™ Subversion";

  it("goes on a READY minion only, for 2 pool", () => {
    const t = start(name, (s) => { find(s, "W").inTorpor = true; });
    expect(plays(t).some((i) => i.includes(":M:"))).toBe(true);
    expect(plays(t).some((i) => i.includes(":W:"))).toBe(false);
    playFirst(t, ":M:");
    expect(seat(t.state, "Alice").pool).toBe(8);
    expect(find(t.state, "M").attached.map((p) => p.card.name)).toContain(name);
  });

  it("is unique: you cannot play a second one", () => {
    const t = start(name, (s) => {
      find(s, "W").attached.push(loc("p0", name, { controller: "Alice", tags: [name] }));
    });
    expect(plays(t)).toEqual([]);
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Chantry (100329)", () => {
  const name = "Chantry";
  const board = (tweak: (s: GameState) => void = () => {}, phase = "master") =>
    start(null, (s) => {
      seat(s, "Alice").permanents.push(loc("ch", name));
      Object.assign(find(s, "V1"), { clan: "Tremere", blood: 2 });
      Object.assign(find(s, "W"), { clan: "Tremere", inTorpor: true });
      Object.assign(find(s, "M"), { clan: "Ventrue", inTorpor: true });
      tweak(s);
    }, phase);
  const rescues = (t: T) => abilities(t, name).map((i) => i.split(":").slice(-2).join(":")).sort();

  it("pays 1 pool or 1 blood from a ready Tremere, only to free a Tremere", () => {
    expect(rescues(board())).toEqual(["W:V1", "W:pool"]);
    for (const [pay, pool, blood] of [["pool", 9, 2], ["V1", 10, 1]] as const) {
      const t = board();
      runTrace(t.engine, [["Alice", abilities(t, name).find((i) => i.endsWith(`:${pay}`))!]]);
      expect(find(t.state, "W").inTorpor).toBe(false);
      expect(find(t.state, "W").controller).toBe("Bob");
      expect(seat(t.state, "Bob").minions.map((m) => m.id)).toContain("W");
      expect(seat(t.state, "Alice").pool).toBe(pool);
      expect(find(t.state, "V1").blood).toBe(blood);
      expect(seat(t.state, "Alice").permanents[0]!.locked).toBe(true);
    }
  });

  it("takes blood only from a ready Tremere with blood", () => {
    expect(rescues(board((s) => { find(s, "V1").clan = "Ventrue"; }))).toEqual(["W:pool"]);
    expect(rescues(board((s) => { find(s, "V1").blood = 0; }))).toEqual(["W:pool"]);
    expect(rescues(board((s) => { find(s, "V1").inTorpor = true; }))).toEqual(["V1:pool", "W:pool"]);
  });

  it("is for your own master phase, and only while unlocked", () => {
    expect(abilities(board(() => {}, "minion"), name)).toEqual([]);
    expect(abilities(board((s) => { seat(s, "Alice").permanents[0]!.locked = true; }), name)).toEqual([]);
    const other = board((s) => { Object.assign(s.frames[0]!, { seat: "Bob" }); });
    expect(abilities(other, name)).toEqual([]);
  });

  it("is not an ability in another Methuselah's master phase", () => {
    const t = board();
    const entry = seat(t.state, "Alice").permanents[0]!;
    const offer = (turnSeat: string) => testRegistry[name]!.abilityOptions!(
      entry, { seat: "Alice", minion: null },
      { state: t.state, seat: "Alice", window: "turn.master", turnSeat } as never,
    ).length;
    expect(offer("Alice")).toBe(2);
    expect(offer("Bob")).toBe(0);
  });

  it("needs a Tremere to play, costs nothing, and is unique", () => {
    const tremere = (s: GameState) => { find(s, "V1").clan = "Tremere"; };
    const t = start(name, tremere);
    playFirst(t);
    expect(seat(t.state, "Alice").pool).toBe(10);
    expect(plays(start(name, (s) => { find(s, "V1").clan = "Ventrue"; }))).toEqual([]);
    expect(plays(start(name, (s) => { tremere(s); seat(s, "Alice").permanents.push(loc("c0", name)); }))).toEqual([]);
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Wasserschloss Anif, Austria (102152)", () => {
  const name = "Wasserschloss Anif, Austria";
  const board = (tweak: (s: GameState) => void = () => {}, phase = "master", counters = 0) =>
    start(null, (s) => {
      seat(s, "Alice").permanents.push(loc("w", name, { counters }));
      Object.assign(find(s, "V1"), { clan: "Tremere", blood: 3 });
      seat(s, "Alice").uncontrolled = [
        { card: makeMinion("u1", "Alice", { clan: "Tremere" }), counters: 0 },
        { card: makeMinion("u2", "Alice", { clan: "Ventrue" }), counters: 0 },
      ] as never;
      tweak(s);
    }, phase);

  it("takes 1 blood from a Tremere you control during your master phase", () => {
    const t = board((s) => { Object.assign(find(s, "W"), { clan: "Tremere" }); });
    expect(abilities(t, name)).toEqual([`ability:${name}:w:feed:V1`]);
    runTrace(t.engine, [["Alice", abilities(t, name)[0]!]]);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(seat(t.state, "Alice").permanents[0]!.counters).toBe(1);
    expect(abilities(board((s) => { find(s, "V1").clan = "Ventrue"; }), name)).toEqual([]);
    expect(abilities(board((s) => { find(s, "V1").blood = 0; }), name)).toEqual([]);
    expect(abilities(board(() => {}, "minion"), name)).toEqual([]);
  });

  it("RTR 19960221: one Tremere a turn, and one in torpor may be it", () => {
    const t = board((s) => { find(s, "V1").inTorpor = true; });
    expect(abilities(t, name)).toEqual([`ability:${name}:w:feed:V1`]);
    runTrace(t.engine, [["Alice", abilities(t, name)[0]!]]);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(abilities(t, name)).toEqual([]);
  });

  it("locks in the influence phase to move ALL counters to an uncontrolled Tremere", () => {
    const t = board(() => {}, "influence", 3);
    expect(abilities(t, name)).toEqual([`ability:${name}:w:move:u1`]);
    runTrace(t.engine, [["Alice", abilities(t, name)[0]!]]);
    expect(seat(t.state, "Alice").permanents[0]!.counters).toBe(0);
    expect(seat(t.state, "Alice").permanents[0]!.locked).toBe(true);
    expect(seat(t.state, "Alice").uncontrolled.find((u) => u.card.id === "u1")!.counters).toBe(3);
    expect(abilities(board(() => {}, "influence", 0), name)).toEqual([]);
    expect(abilities(board((s) => { seat(s, "Alice").permanents[0]!.locked = true; }, "influence", 3), name)).toEqual([]);
  });

  it("needs a Tremere to play, costs nothing, and is a unique location", () => {
    const tremere = (s: GameState) => { find(s, "V1").clan = "Tremere"; };
    const t = start(name, tremere);
    playFirst(t);
    expect(seat(t.state, "Alice").pool).toBe(10);
    expect(plays(start(name, (s) => { find(s, "V1").clan = "Ventrue"; }))).toEqual([]);
    expect(plays(start(name, (s) => { tremere(s); seat(s, "Alice").permanents.push(loc("w0", name)); }))).toEqual([]);
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Visit from the Capuchin (102126)", () => {
  const name = "Visit from the Capuchin";
  const copy = loc("v0", name, { counters: 1, tags: [name] });

  it("enters free with 4 counters and does not spend one on its own replacement", () => {
    const t = start(name);
    playFirst(t);
    expect(seat(t.state, "Alice").pool).toBe(10);
    expect(seat(t.state, "Alice").permanents[0]!.counters).toBe(4);
  });

  it("PIB 20121031: cannot be played if you have another, even with one counter left", () => {
    expect(plays(start(name))).toHaveLength(1);
    expect(plays(start(name, (s) => seat(s, "Alice").permanents.push({ ...copy })))).toEqual([]);
  });

  it("is unique: another Methuselah's copy does not stop the play, they contest", () => {
    const t = start(name, (s) => seat(s, "Bob").permanents.push({ ...copy }));
    playFirst(t);
    expect(t.state.eventLog.filter((e) => e.type === "ContestBegan")).toHaveLength(2);
  });
});

describe("Toreador Grand Ball (101989)", () => {
  const name = "Toreador Grand Ball";
  // G00005 LSJ 20050114: not applicable — it only says the "does not unlock"
  // effect is redundant with being infernal; nothing here to exercise.
  const toreador = (s: GameState) => {
    find(s, "V1").clan = "Toreador";
    seat(s, "Alice").minions.push(
      makeMinion("T2", "Alice", { clan: "Toreador" }),
      makeMinion("T3", "Alice", { clan: "Toreador" }),
    );
  };

  it("needs two ready Toreador of yours and costs 1 pool", () => {
    const t = start(name, (s) => {
      toreador(s);
      find(s, "T3").inTorpor = true;
      find(s, "W").clan = "Toreador";
      seat(s, "Alice").minions.push(makeMinion("B", "Alice", { clan: "Brujah" }));
    });
    expect(plays(t).map((i) => i.split(":").slice(-3, -1).join("+")).sort()).toEqual(["T2+V1", "V1+T2"]);
    playFirst(t, ":V1:T2:");
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(plays(start(name, (s) => { find(s, "V1").clan = "Toreador"; }))).toEqual([]);
  });

  it("may pick an already locked Toreador in either role (ready is not unlocked)", () => {
    const t = start(name, (s) => { toreador(s); find(s, "V1").locked = true; });
    expect(plays(t).some((i) => i.includes(":V1:T2:"))).toBe(true);
    expect(plays(t).some((i) => i.includes(":T2:V1:"))).toBe(true);
  });

  it("TOM 19960528: one vampire can be the second Toreador for several Balls", () => {
    const t = start(name, (s) => {
      toreador(s);
      seat(s, "Alice").permanents.push(loc("b0", name, { tags: [], unblockable: { minion: "T3", exceptBleed: true }, preventsUnlock: "T2" }));
      find(s, "T2").locked = true;
    });
    expect(plays(t).some((i) => i.includes(":V1:T3:"))).toBe(true);
    playFirst(t, ":V1:T3:");
    expect(seat(t.state, "Alice").permanents.map((p) => p.unblockable?.minion)).toEqual(["T3", "T3"]);
  });

  it("LSJ 19970814: still unblockable on non-bleed actions after it has bled", () => {
    const t = start(name, toreador);
    playFirst(t, ":T2:V1:");
    Object.assign(t.state.frames[0]!, { phase: "minion" });
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    const blocks = () => {
      const seen: string[] = [];
      for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
        seen.push(...ids(t).filter((x) => x.startsWith("block:")));
        passive(t);
      }
      return seen;
    };
    expect(blocks()).not.toEqual([]); // a bleed CAN be blocked
    Object.assign(find(t.state, "V1"), { locked: false, blood: 0 });
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", "hunt:V1"]]);
    expect(blocks()).toEqual([]);
  });
});

describe("Toreador Justicar (101990)", () => {
  const name = "Toreador Justicar";
  const cam = (clan: string, extra: Partial<MinionState> = {}) => ({ clan, sect: "camarilla" as const, ...extra });
  const board = (tweak: (s: GameState) => void = () => {}) =>
    start(name, (s) => {
      Object.assign(find(s, "V1"), cam("Brujah", { title: "prince" }));
      Object.assign(find(s, "W"), cam("Toreador"));
      Object.assign(find(s, "M"), { clan: "Toreador", sect: "anarch" });
      Object.assign(find(s, "N"), cam("Toreador", { inTorpor: true }));
      seat(s, "Alice").minions.push(makeMinion("V2", "Alice", cam("Ventrue")));
      tweak(s);
    }, "minion");

  it("G00034 LSJ 20041026: only a ready Camarilla Toreador can be chosen", () => {
    const t = board();
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 12 && !ids(t).some((x) => x.startsWith("terms:")); i++) passive(t);
    expect(ids(t).filter((x) => x.startsWith("terms:"))).toEqual(["terms:W"]);
  });

  it("G00158 LSJ 20100129 ANK 20191228: not playable without a legal choice", () => {
    expect(plays(board())).not.toEqual([]);
    expect(plays(board((s) => { find(s, "W").clan = "Ventrue"; }))).toEqual([]);
  });

  it("gives each ready Toreador +1 vote and nobody else", () => {
    const t = board();
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    toPolling(t, "W");
    const rf = refFrame(t.state)!;
    const total = (id: string) => vampireVotes(t.state, rf, find(t.state, id)).votes;
    expect(total("W")).toBe(1);
    expect(total("M")).toBe(1); // "each ready Toreador", any sect
    expect(total("V2")).toBe(0);
  });
});

describe("Consanguineous Boon (100410)", () => {
  // LSJ 20040531-2 (filed under Blood Trade) is tested in
  // batch-11-discrepancies.test.ts.
  const game = (tweak: (s: GameState) => void = () => {}) =>
    start("Consanguineous Boon", (s) => {
      Object.assign(find(s, "V1"), { title: "prince", clan: "Brujah", sect: "camarilla" });
      Object.assign(find(s, "W"), { clan: "Brujah", inTorpor: true });
      Object.assign(find(s, "N"), { clan: "Ventrue" });
      seat(s, "Carol").uncontrolled = [{ card: makeMinion("u", "Carol", { clan: "Brujah" }), counters: 0 }] as never;
      tweak(s);
    }, "minion");
  const run = (t: T, vote: "for" | "against") => {
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    toPolling(t, "Brujah");
    runTrace(t.engine, [["Alice", `vote:V1:${vote}`]]);
    settle(t);
    return t.state.seats.map((s) => s.pool);
  };

  it("counts vampires you control, torpor included, never the uncontrolled", () => {
    expect(run(game(), "for")).toEqual([11, 11, 10]);
  });

  it("does nothing when the referendum fails", () => {
    expect(run(game(), "against")).toEqual([10, 10, 10]);
  });
});
