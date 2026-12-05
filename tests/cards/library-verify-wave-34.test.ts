/** Bamba and more seat masters (wave 34). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, setup: (s: GameState) => void = () => {}, phaseName = "master") {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: phaseName, masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "c", name }];
  // The first card replaces the played one (p. 7).
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function settle(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}

function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  settle(t);
}

function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

/** Passes until some option contains `part`. */
function until(t: T, part: string): string {
  for (let i = 0; i < 40; i++) {
    const hit = ids(t).find((x) => x.includes(part));
    if (hit) return hit;
    passive(t);
  }
  throw new Error(`never offered ${part}: ${ids(t).join(" ")}`);
}

const entry = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.name === name);

describe("Bamba", () => {
  const laibon = (magaji: boolean) => (s: GameState) => {
    Object.assign(find(s, "V1"), { sect: "laibon", clan: "Akunanse", capacity: 5, blood: 4, title: magaji ? "magaji" : null });
    s.seats[0]!.library.push({ id: "for", name: "Fortitude" });
  };

  it("lets a magaji play a Discipline master (they are free) and move 1 blood", () => {
    const t = start("Bamba", laibon(true), "minion");
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    const found = until(t, ":searchDiscipline:library:for");
    const pool = t.state.seats[0]!.pool;
    runTrace(t.engine, [["Alice", found]]);
    expect(t.state.seats[0]!.pool).toBe(pool);
    expect(entry(t.state, "Fortitude")).toBeDefined();
    runTrace(t.engine, [["Alice", until(t, ":tokenBlood:1")]]);
    settle(t);
    const token = t.state.seats[0]!.minions.find((m) => m.name === "Bamba")!;
    expect(token).toMatchObject({ clan: "Akunanse", sect: "laibon", blood: 1 });
    expect(find(t.state, "V1").blood).toBe(2);
  });

  it("asks a non-magaji nothing", () => {
    const t = start("Bamba", laibon(false), "minion");
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      expect(ids(t).some((x) => x.includes(":searchDiscipline:") || x.includes(":tokenBlood:"))).toBe(false);
      passive(t);
    }
    expect(t.state.seats[0]!.minions.some((m) => m.name === "Bamba")).toBe(true);
    expect(find(t.state, "V1").blood).toBe(3);
  });
});

describe("Glutton", () => {
  const ishtarri = (s: GameState) => { Object.assign(find(s, "V1"), { clan: "Ishtarri", blood: 2 }); };

  it("costs a pool per Glutton in the ash heap, then unlocks and drains", () => {
    const t = start("Glutton", (s) => {
      ishtarri(s);
      s.seats[0]!.ashHeap = [{ id: "g1", name: "Glutton" }, { id: "g2", name: "Glutton" }];
    });
    play(t);
    expect(t.state.seats[0]!.pool).toBe(8);
    find(t.state, "V1").locked = true;
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, "Glutton")[0]!]]);
    expect(find(m.state, "V1")).toMatchObject({ locked: false, blood: 1 });
  });

  it("offers nothing for an unlocked Ishtarri", () => {
    const t = start("Glutton", ishtarri);
    play(t);
    expect(t.state.seats[0]!.pool).toBe(10);
    expect(abilities(phase(t, "Alice", "minion"), "Glutton")).toEqual([]);
  });
});

describe("Goodnight, Sweet Prince", () => {
  const ravnos = (s: GameState) => {
    Object.assign(find(s, "V1"), { clan: "Ravnos" });
    s.seats[1]!.crypt = [{ ...find(s, "M"), id: "p", title: "prince" }];
  };

  it("burns a prince off a crypt for 2 pool", () => {
    const t = start("Goodnight, Sweet Prince", ravnos);
    play(t, plays(t).find((i) => i.includes("Bob"))!);
    expect(t.state.seats[1]!.crypt).toEqual([]);
    expect(t.state.seats[0]!.pool).toBe(10);
    expect(find(t.state, "V1").locked).toBe(true);
  });

  it("is not playable with an empty crypt", () => {
    expect(plays(start("Goodnight, Sweet Prince", (s) => { Object.assign(find(s, "V1"), { clan: "Ravnos" }); }))).toEqual([]);
  });
});

describe("Antediluvian Awakening", () => {
  it("asks for pool or a big vampire in each unlock phase", () => {
    const t = start("Antediluvian Awakening", (s) => { find(s, "N").capacity = 5; find(s, "V1").capacity = 3; });
    play(t);
    const c = phase(t, "Carol", "influence", { transfersLeft: 0 });
    // Carol's turn ends; Alice's unlock phase begins.
    const pick = until(c, ":awakening:pool");
    expect(c.engine.decision()!.seat).toBe("Alice");
    expect(ids(c).filter((i) => i.includes(":awakening:"))).toHaveLength(1);
    const pool = c.state.seats[0]!.pool;
    runTrace(c.engine, [["Alice", pick]]);
    expect(c.state.seats[0]!.pool).toBe(pool - 1);
  });
});

describe("Loner", () => {
  const run = (second: boolean) => {
    const t = start("Loner", (s) => {
      find(s, "V1").blood = 1;
      s.seats[0]!.minions.push({ ...JSON.parse(JSON.stringify(find(s, "V1"))), id: "V2", name: "Other" });
    });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    settle(m);
    if (second) { runTrace(m.engine, [["Alice", "bleed:V2"]]); settle(m); }
    const blood = find(m.state, "V1").blood;
    for (let i = 0; i < 20; i++) {
      const f = m.state.frames[0]!;
      if (f.kind === "turn" && f.seat === "Alice" && f.phase === "discard") break;
      passive(m);
    }
    return find(m.state, "V1").blood - blood;
  };

  it("feeds a lone successful actor", () => expect(run(false)).toBe(1));
  it("not when another minion acted", () => expect(run(true)).toBe(0));
});

describe("Blessings of the Loa", () => {
  const bleed = (torpid: boolean) => {
    const t = start("Blessings of the Loa", (s) => {
      Object.assign(find(s, "V1"), { clan: "Samedi", capacity: 5 });
      if (torpid) Object.assign(find(s, "W"), { inTorpor: true });
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    const pool = m.state.seats[1]!.pool;
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    settle(m);
    return pool - m.state.seats[1]!.pool;
  };
  it("adds one per vampire in the prey's torpor", () => expect(bleed(true)).toBe(bleed(false) + 1));
});

describe("referendum locks", () => {
  /** Alice calls a referendum and we stop at polling. */
  function polling(name: string, setup: (s: GameState) => void) {
    const t = start(name, setup);
    play(t);
    t.state.seats[0]!.hand = [{ id: "k", name: "Kine Resources Contested" }];
    Object.assign(find(t.state, "V1"), { title: "prince", sect: "camarilla" });
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", plays(m).find((i) => i.includes("Kine"))!]]);
    until(m, `ability:${name}:`);
    return m;
  }

  it("Demonstration silences a vampire", () => {
    const m = polling("Demonstration", (s) => { Object.assign(find(s, "V1"), { clan: "Ventrue antitribu" }); });
    runTrace(m.engine, [["Alice", until(m, "ability:Demonstration:" ).replace(/:[^:]*$/, ":V1")]]);
    expect(entry(m.state, "Demonstration")!.locked).toBe(true);
    expect(ids(m).some((i) => i.startsWith("vote:V1:"))).toBe(false);
  });

  it("Esgrima gives votes only to a vampire of capacity above 6, then moves on", () => {
    const m = polling("Esgrima", (s) => { find(s, "V1").capacity = 7; find(s, "M").capacity = 6; });
    const offered = abilities(m, "Esgrima");
    expect(offered).toHaveLength(1);
    expect(offered[0]!.endsWith(":V1")).toBe(true);
    runTrace(m.engine, [["Alice", offered[0]!]]);
    settle(m);
    const i = phase(m, "Alice", "influence", { transfersLeft: 0 });
    for (let n = 0; n < 10 && entry(i.state, "Esgrima") && i.state.seats[0]!.permanents.length > 0; n++) passive(i);
    expect(i.state.seats[2]!.permanents.map((p) => p.card.name)).toContain("Esgrima");
  });

  it("Bastille Opera House with no Daughter burns for one vote", () => {
    const m = polling("Bastille Opera House", () => {});
    runTrace(m.engine, [["Alice", abilities(m, "Bastille Opera House")[0]!]]);
    expect(entry(m.state, "Bastille Opera House")).toBeUndefined();
  });
});
