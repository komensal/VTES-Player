/** Hatchling, Jake Washington, Island of Yiaros, Powerbase: Savannah and
 *  Barranquilla (wave 523). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { capacityOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const has = (state: GameState, id: string) => state.seats.some((s) => s.minions.some((m) => m.id === id));
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function take(t: T, match: (o: string) => boolean, limit = 60) {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) { runTrace(t.engine, [[t.engine.decision()!.seat, hit]]); return hit; }
    passive(t);
  }
  throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
}
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
/** Offered to ANY seat before the current action is over. */
function ever(t: T, prefix: string): boolean {
  for (let i = 0; i < 60; i++) {
    if (ids(t).some((o) => o.startsWith(prefix))) return true;
    if (t.state.frames.length <= 1) return false;
    passive(t);
  }
  return false;
}

function game(phase: "unlock" | "master" | "minion" = "minion", seat = "Alice"): GameState {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { seat, phase, unlockDone: phase !== "unlock", skipAsked: false, unlockAbilitiesDone: false, masterActionsLeft: 1 });
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  return state;
}
const start = (state: GameState): T => ({ state, engine: new VtesEngine(state, testRegistry) });
function entry(id: string, name: string, controller: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay {
  const h = testRegistry[name]!;
  return {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) }, tags: [...(h.permanentTags ?? [])], controller, ...extra,
  };
}

// ---------------------------------------------------------------------------
describe("Hatchling (100892)", () => {
  function hatch(actor: Partial<MinionState> = {}) {
    const state = game();
    Object.assign(find(state, "V1"), { clan: "Gargoyle", sect: "camarilla", blood: 4, ...actor });
    state.seats[0]!.hand = [{ id: "h1", name: "Hatchling" }];
    return start(state);
  }
  const offered = (t: T) => ids(t).some((o) => o.startsWith("play:Hatchling"));
  const born = () => {
    const t = hatch();
    take(t, (o) => o.startsWith("play:Hatchling"));
    settle(t);
    return t;
  };

  it("requires a non-sterile Gargoyle", () => {
    expect(offered(hatch())).toBe(true);
    expect(offered(hatch({ clan: "Tremere" }))).toBe(false);
    expect(offered(hatch({ sterile: true }))).toBe(false);
  });

  it("puts a 1-capacity Gargoyle of the same sect in play with [vis], 1 blood from the bank, unable to act", () => {
    const t = born();
    const g = find(t.state, "h1");
    expect([g.kind, g.clan, g.sect, capacityOf(g), g.blood]).toEqual(["vampire", "Gargoyle", "camarilla", 1, 1]);
    expect(g.disciplines).toEqual({ vis: "basic" });
    // From the bank, not from the actor: only the card's own 2 blood is spent.
    expect(find(t.state, "V1").blood).toBe(2);
    expect(g.cannotActThisTurn).toBe(true);
    expect(ids(t).some((o) => o === "bleed:h1")).toBe(false);
  });

  it("7679.100892 LSJ 20100221: the created vampire is not unique", () => {
    expect(find(born().state, "h1").nonUnique).toBe(true);
  });

  const unlockPhase = (t: T, seat: string) => {
    Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false, unlockAbilitiesDone: false });
    t.engine = new VtesEngine(t.state, testRegistry);
  };
  const flight = (t: T) => ids(t).find((o) => o.startsWith("ability:Hatchling:h1:flight"));

  it("burns 1 blood in its controller's unlock phase to gain flight, once", () => {
    const t = born();
    unlockPhase(t, "Alice");
    const o = flight(t)!;
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o]]);
    expect(find(t.state, "h1").blood).toBe(0);
    expect(find(t.state, "h1").disciplines["flight"]).toBeDefined();
    find(t.state, "h1").blood = 1;
    unlockPhase(t, "Alice");
    expect(flight(t)).toBeUndefined();
  });

  it("offers no flight without blood or in another Methuselah's unlock phase", () => {
    const t = born();
    unlockPhase(t, "Bob");
    expect(flight(t)).toBeUndefined();
    find(t.state, "h1").blood = 0;
    unlockPhase(t, "Alice");
    expect(flight(t)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
describe("Jake Washington (101019)", () => {
  function inPlay() {
    const state = game("master");
    state.seats[0]!.hand = [{ id: "jw", name: "Jake Washington" }];
    const t = start(state);
    take(t, (o) => o.startsWith("play:Jake Washington"));
    for (let i = 0; i < 8 && !has(t.state, "jw"); i++) passive(t);
    return t;
  }
  const unlockPhase = (t: T, seat = "Alice") => {
    Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false, unlockAbilitiesDone: false });
    t.engine = new VtesEngine(t.state, testRegistry);
  };
  const burns = (t: T) => ids(t).filter((o) => o.startsWith("ability:Jake Washington:"));

  it("becomes a mortal ally with 1 life, 0 strength and 0 bleed", () => {
    const t = inPlay();
    const j = find(t.state, "jw");
    expect([j.kind, j.blood, j.strength, j.bleedAmount]).toEqual(["ally", 1, 0, 0]);
    expect(j.attached.some((p) => p.tags.includes("mortal"))).toBe(true);
    expect((t.state.seats[0]!.ashHeap ?? []).some((c) => c.id === "jw")).toBe(false);
  });

  it("is burned in the unlock phase to give up to 4 blood to any ready vampire with no blood", () => {
    const t = inPlay();
    Object.assign(find(t.state, "M"), { capacity: 6, blood: 0 });
    Object.assign(find(t.state, "V1"), { capacity: 6, blood: 1 });
    unlockPhase(t);
    expect(burns(t)).toEqual(["ability:Jake Washington:jw:feed:M"]);
    take(t, (o) => o === "ability:Jake Washington:jw:feed:M", 1);
    expect(find(t.state, "M").blood).toBe(4);
    expect(has(t.state, "jw")).toBe(false);
    expect(t.state.seats[0]!.ashHeap!.some((c) => c.id === "jw")).toBe(true);
  });

  it("is not burnable in another Methuselah's unlock phase", () => {
    const t = inPlay();
    Object.assign(find(t.state, "M"), { capacity: 6, blood: 0 });
    unlockPhase(t, "Bob");
    expect(burns(t)).toEqual([]);
  });

  it("7787.101019 LSJ 20071014 / LSJ 20020115: is not an ally in the ash heap", () => {
    const h = testRegistry["Jake Washington"]!;
    // Every ash-heap ally reader asks for one of these two.
    expect(h.isAlly).not.toBe(true);
    expect(h.allyEntry).toBeUndefined();
    // Positive control: an ally card answers both.
    expect(testRegistry["War Ghoul"]!.isAlly).toBe(true);
  });

  it("7788.101019 LSJ 20030520-2: starting life is 1", () => {
    expect(find(inPlay().state, "jw").capacity).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe("Island of Yiaros (101013)", () => {
  function blocked(v1: Partial<MinionState> = {}) {
    const state = game();
    Object.assign(find(state, "V1"), { title: "prince", blood: 6, capacity: 8, ...v1 });
    Object.assign(find(state, "W"), { blood: 6, capacity: 8 });
    state.seats[0]!.permanents.push(entry("iy", "Island of Yiaros", "Alice"));
    const t = start(state);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  }

  it("requires a ready Ventrue to put in play", () => {
    const offered = (clan: string) => {
      const state = game("master");
      find(state, "V1").clan = clan;
      state.seats[0]!.hand = [{ id: "iy", name: "Island of Yiaros" }];
      return ids(start(state)).some((o) => o.startsWith("play:Island of Yiaros"));
    };
    expect(offered("Ventrue")).toBe(true);
    expect(offered("Brujah")).toBe(false);
  });

  it("gives +X strength for that strike only", () => {
    const t = blocked();
    take(t, (o) => o.startsWith("ability:Island of Yiaros:iy:V1"));
    const cf = () => t.state.frames.find((f) => f.kind === "combat") as { strengthBonusStrike?: unknown } | undefined;
    expect(cf()!.strengthBonusStrike).toEqual({ acting: 2, opposing: 0 });
    const step = () => (cf() as { step?: string } | undefined)?.step;
    for (let i = 0; i < 20 && step() !== "damageResolution"; i++) passive(t);
    // The strike is dealt and the combat is still on: the bonus is gone.
    expect(step()).toBe("damageResolution");
    expect(cf()!.strengthBonusStrike).toBeUndefined();
    settle(t);
    expect(find(t.state, "W").blood).toBe(3); // 1 strength + 2 votes
  });

  it("is not offered for a vampire with no votes", () => {
    expect(ever(blocked({ title: null }), "ability:Island of Yiaros")).toBe(false);
  });

  it("7786.101013 RTR 19970630: a Priscus gets no strength for ballots", () => {
    expect(ever(blocked({ title: "priscus", sect: "sabbat" }), "ability:Island of Yiaros")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Powerbase: Savannah (101442)", () => {
  function board(actor: "vampire" | "ally") {
    const state = game();
    if (actor === "ally") Object.assign(find(state, "V1"), { kind: "ally", clan: null });
    state.seats[0]!.permanents.push(
      entry("ps", "Powerbase: Savannah", "Alice"),
      entry("ar", "Elysium: The Arboretum", "Alice"),
    );
    const t = start(state);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:M");
    return t;
  }

  it("ends combat for an acting VAMPIRE you control, not for an acting ally", () => {
    expect(ever(board("vampire"), "ability:Powerbase: Savannah:ps:endcombat:ar")).toBe(true);
    expect(ever(board("ally"), "ability:Powerbase: Savannah")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Powerbase: Barranquilla (101431)", () => {
  function drain(church: Partial<PermanentInPlay> | null, counters = 1, lockChurch = false) {
    const state = game("unlock");
    state.seats[0]!.permanents.push(entry("pb", "Powerbase: Barranquilla", "Alice", { counters }));
    if (church) state.seats[0]!.permanents.push(entry("ch", "Church of the Order of St. Blaise", "Alice", church));
    const t = start(state);
    // Locked after the unlock step, which would otherwise unlock it.
    t.engine.decision();
    if (lockChurch) state.seats[0]!.permanents[1]!.locked = true;
    take(t, (o) => o.startsWith("ability:Powerbase: Barranquilla:pb"), 1);
    return t;
  }
  const entryOf = (t: T, id: string) => t.state.seats[0]!.permanents.find((p) => p.card.id === id);

  it("moves 1 blood to the pool and burns when it has none", () => {
    const t = drain(null);
    expect(t.state.seats[0]!.pool).toBe(21);
    expect(entryOf(t, "pb")).toBeUndefined();
  });

  it("LSJ 20050105-1: the Church may add a counter before it burns", () => {
    const t = drain({});
    expect(ids(t)).toContain("choice:Powerbase: Barranquilla:pb:saveStore:lock");
    take(t, (o) => o.endsWith(":saveStore:lock"), 1);
    expect(entryOf(t, "pb")!.counters).toBe(1);
    expect(entryOf(t, "ch")!.locked).toBe(true);
  });

  it("LSJ 20050105-1: declining lets it burn", () => {
    const t = drain({});
    take(t, (o) => o.endsWith(":saveStore:burn"), 1);
    expect(entryOf(t, "pb")).toBeUndefined();
    expect(entryOf(t, "ch")!.locked).toBe(false);
  });

  it("asks nothing with a locked Church, or with blood left", () => {
    expect(entryOf(drain({}, 1, true), "pb")).toBeUndefined();
    const t = drain({}, 2);
    expect(ids(t).some((o) => o.includes("saveStore"))).toBe(false);
    expect(entryOf(t, "pb")!.counters).toBe(1);
  });
});
