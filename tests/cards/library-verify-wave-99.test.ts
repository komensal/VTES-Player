/** Empty political actions made real (wave 99). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, preyOf, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

const inPlay = (t: T, name: string) =>
  [...t.state.seats.flatMap((s) => s.permanents), ...t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))]
    .filter((p) => p.card.name === name);
const reopen = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "minion", unlockDone: true });
  find(t.state, "V1").locked = false;
  find(t.state, "W").locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
};
const unlockPhaseOf = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
function called(name: string, v1: Partial<MinionState> = {}, terms: string | null = null, mode = "", w: Partial<MinionState> = {}): T {
  const t = board([name, name], v1, w);
  take(t, card(mode ? `${name}:${mode}` : name));
  if (terms !== null) take(t, (o) => o === `terms:${terms}`);
  take(t, (o) => o === "vote:caller:for");
  settle(t);
  return t;
}
const termIds = (t: T, name: string) => {
  take(t, card(name));
  expect(until(t, (o) => o.startsWith("terms:"))).toBeDefined();
  return ids(t);
};
const offers = (t: T, name: string) => ids(t).some(card(name));

describe("ante cards", () => {
  it("are never playable", () => {
    for (const name of ["Cunctator Motion", "High Stakes"]) expect(offers(board([name]), name)).toBe(false);
  });
});

describe("Reinforcements", () => {
  it("returns library cards and leaves the game", () => {
    const t = board(["Reinforcements"], { title: "prince" });
    t.state.seats[1]!.ashHeap = [{ id: "x1", name: "Trap" }];
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, card("Reinforcements"));
    take(t, (o) => o === "terms:Bob");
    take(t, (o) => o === "vote:caller:for");
    take(t, (o) => o.startsWith("choice:Reinforcements") && o.endsWith(":x1"));
    settle(t);
    expect(t.state.seats[1]!.library.some((c) => c.id === "x1")).toBe(true);
    expect((t.state.seats[0]!.ashHeap ?? []).some((c) => c.name === "Reinforcements")).toBe(false);
  });
});

describe("Sabbat Threat", () => {
  const threatened = () => called("Sabbat Threat", { title: "prince" }, "Bob");
  it("burns pool in the chosen unlock phase", () => {
    const t = threatened();
    const pool = t.state.seats[1]!.pool;
    unlockPhaseOf(t, "Bob");
    t.engine.decision();
    expect(t.state.seats[1]!.pool).toBe(pool - 1);
  });
  it("can be burned away with the Edge", () => {
    const t = threatened();
    t.state.edge = "Bob";
    unlockPhaseOf(t, "Bob");
    take(t, (o) => o.startsWith("choice:Sabbat Threat") && o.endsWith(":edge"));
    expect(t.state.seats[1]!.threatCounters).toBe(0);
  });
});

describe("Persona Non Grata", () => {
  it("costs directed stealth and bars a Camarilla title", () => {
    const t = called("Persona Non Grata", { title: "prince" }, "W");
    expect(inPlay(t, "Persona Non Grata")).toHaveLength(1);
    t.engine.emit({ type: "TitleGranted", minion: "W", title: "prince" });
    expect(find(t.state, "W").title).toBeNull();
    t.engine.emit({ type: "TitleGranted", minion: "W", title: "baron" });
    expect(find(t.state, "W").title).toBe("baron");
  });
  it("cannot be put on a titled Camarilla vampire", () => {
    expect(termIds(board(["Persona Non Grata"], { title: "prince" }), "Persona Non Grata")).not.toContain("terms:V1");
  });
});

describe("My Kin Against the World", () => {
  it("unlocks the caller and younger kin, once a turn", () => {
    const t = board(["My Kin Against the World", "My Kin Against the World"], { clan: "Brujah" }, { clan: "Brujah", capacity: 3, blood: 1 });
    find(t.state, "W").locked = true;
    take(t, card("My Kin Against the World"));
    take(t, (o) => o === "terms:W");
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "W").locked).toBe(false);
    expect(offers(t, "My Kin Against the World")).toBe(false);
  });
});

describe("Public Vilification", () => {
  it("moves three blood from a younger vampire", () => {
    const t = board(["Public Vilification"], { title: "bishop", sect: "sabbat" }, { capacity: 5, blood: 4 });
    take(t, card("Public Vilification"));
    take(t, (o) => o === "terms:W:M");
    take(t, (o) => o === "terms:W:M+V1");
    take(t, (o) => o === "terms:W:M+V1+V1");
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(find(t.state, "W").blood).toBe(1);
    expect(find(t.state, "V1").blood).toBe(8);
  });
});

describe("Free States Rant", () => {
  it("burns half capacity in points, three at most on one vampire", () => {
    const t = board(["Free States Rant"], { sect: "anarch" });
    take(t, card("Free States Rant"));
    for (let i = 1; i <= 3; i++) take(t, (o) => o === `terms:${Array(i).fill("W").join("+")}`);
    expect(ids(t).some((o) => o === "terms:W+W+W+W")).toBe(false);
    take(t, (o) => o === "terms:W+W+W+M");
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(find(t.state, "W").blood).toBe(3);
  });
});

describe("Veles' Hunt", () => {
  it("burns a younger prey minion, and is barred after a failure", () => {
    const t = called("Veles' Hunt", { clan: "Gangrel" }, "W", "", { capacity: 5, blood: 4, title: null });
    expect(t.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    const f = board(["Veles' Hunt", "Veles' Hunt"], { clan: "Gangrel" }, { capacity: 5, blood: 4, title: null });
    take(f, card("Veles' Hunt"));
    take(f, (o) => o === "terms:W");
    settle(f);
    find(f.state, "V1").locked = false;
    f.engine = new VtesEngine(f.state, testRegistry);
    expect(offers(f, "Veles' Hunt")).toBe(false);
  });
});

describe("seating cards", () => {
  it("Dramatic Upheaval swaps places", () => {
    const t = called("Dramatic Upheaval", {}, "Carol");
    expect(t.state.seats.map((s) => s.id)).toEqual(["Carol", "Bob", "Alice"]);
    expect(preyOf(t.state, "Alice")).toBe("Carol");
  });
  it("Kindred Restructure seats the table anew", () => {
    const t = called("Kindred Restructure", { title: "prince" }, "Alice>Carol>Bob");
    expect(preyOf(t.state, "Alice")).toBe("Carol");
  });
  it("Reversal of Fortunes passes turns to the predator", () => {
    const t = called("Reversal of Fortunes", {}, "reverse");
    for (let i = 0; i < 60; i++) {
      t.engine.decision();
      const tf = t.state.frames[0]!;
      if (tf.kind === "turn" && tf.seat !== "Alice") break;
      passive(t);
    }
    const tf = t.state.frames[0]!;
    expect(tf.kind === "turn" && tf.seat).toBe("Carol");
    expect(preyOf(t.state, "Alice")).toBe("Bob");
  });
});

describe("The Eldest Command Undeath", () => {
  it("pays X blood to burn a smaller prey vampire", () => {
    const t = board(["The Eldest Command Undeath"], { sect: "laibon" }, { capacity: 3, blood: 2 });
    take(t, (o) => card("The Eldest Command Undeath")(o) && o.endsWith(":x4"));
    take(t, (o) => o === "terms:W");
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(t.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(find(t.state, "V1").blood).toBe(2);
  });
  it("needs X above the target's capacity", () => {
    const t = board(["The Eldest Command Undeath"], { sect: "laibon" }, { capacity: 3, blood: 2 });
    expect(ids(t).some((o) => card("The Eldest Command Undeath")(o) && o.endsWith(":x3"))).toBe(false);
  });
});
