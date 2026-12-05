/** Seat locations with triggers, Swiss Cut and Sermon of Caine (wave 31). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "master", masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = ReturnType<typeof start>;

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
}

function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: false, unlockAbilitiesDone: false, masterActionsLeft: 1, ...over });
  for (const s of t.state.seats) for (const p of s.permanents) { p.phaseUses = 0; p.usedThisPhase = false; }
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

/** Play passively until `name` offers an ability, then use it. */
function useWhenOffered(t: T, name: string): boolean {
  for (let i = 0; i < 30; i++) {
    const a = abilities(t, name)[0];
    if (a) {
      runTrace(t.engine, [[t.engine.decision()!.seat, a]]);
      return true;
    }
    if (t.state.frames.length === 1) return false;
    passive(t);
  }
  return false;
}

const own = (clan: string) => (s: GameState) => void (find(s, "V1").clan = clan);

describe("The Parthenon", () => {
  it("locks for another master phase action", () => {
    const t = start("The Parthenon");
    play(t);
    const next = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(next.engine, [["Alice", abilities(next, "The Parthenon")[0]!]]);
    expect((next.state.frames[0] as { masterActionsLeft: number }).masterActionsLeft).toBe(1);
    expect(abilities(next, "The Parthenon")).toEqual([]);
  });
});

describe("The Crocodile Temple", () => {
  const bleedBy = (seat: "Alice" | "Bob") => {
    const t = start("The Crocodile Temple", own("Ministry"));
    play(t);
    find(t.state, "M").blood = 3;
    const next = phase(t, seat, "minion");
    runTrace(next.engine, [[seat, seat === "Bob" ? "bleed:M" : "bleed:V1"]]);
    return { next, used: useWhenOffered(next, "The Crocodile Temple") };
  };

  it("punishes a rival's successful action against you only", () => {
    // Bob preys on Carol, so make Alice the target by seating order.
    const own1 = bleedBy("Alice");
    expect(own1.used).toBe(false);
    const t = start("The Crocodile Temple", own("Ministry"));
    play(t);
    find(t.state, "N").blood = 3;
    const next = phase(t, "Carol", "minion");
    runTrace(next.engine, [["Carol", "bleed:N"]]);
    expect(useWhenOffered(next, "The Crocodile Temple")).toBe(true);
    expect(find(next.state, "N").blood).toBe(2);
  });
});

describe("The Secret Library of Alexandria", () => {
  it("may draw after a successful bleed of the prey", () => {
    const t = start("The Secret Library of Alexandria", own("Nosferatu"));
    play(t);
    t.state.seats[0]!.library = [{ id: "d1", name: "The Parthenon" }];
    t.state.seats[0]!.hand = [];
    const next = phase(t, "Alice", "minion");
    runTrace(next.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && !ids(next).some((x) => x.includes(":preyBleedDraw:")); i++) passive(next);
    runTrace(next.engine, [["Alice", ids(next).find((x) => x.includes(":preyBleedDraw:"))!]]);
    expect(next.state.seats[0]!.hand.map((c) => c.id)).toEqual(["d1"]);
  });
});

describe("Tower of London", () => {
  it("is not offered after a plain bleed", () => {
    const t = start("Tower of London", own("Giovanni"));
    play(t);
    const next = phase(t, "Alice", "minion");
    runTrace(next.engine, [["Alice", "bleed:V1"]]);
    expect(useWhenOffered(next, "Tower of London")).toBe(false);
  });
});

describe("Swiss Cut", () => {
  it("starts with 2, pays a Giovanni and grows with another investment", () => {
    const t = start("Swiss Cut", (s) => {
      Object.assign(find(s, "V1"), { clan: "Giovanni", blood: 1, capacity: 8 });
      s.seats[0]!.hand.push({ id: "i", name: "Short-Term Investment" });
    });
    const cut = () => t.state.seats[0]!.permanents.find((p) => p.card.name === "Swiss Cut")!;
    play(t, plays(t).find((i) => i.startsWith("play:Swiss Cut:"))!);
    expect(cut().counters).toBe(2);
    const again = phase(t, "Alice", "master");
    play(again, plays(again).find((i) => i.startsWith("play:Short-Term Investment:"))!);
    expect(cut().counters).toBe(3);
    const next = phase(t, "Alice", "master");
    const feed = abilities(next, "Swiss Cut").find((i) => i.includes("V1"))!;
    runTrace(next.engine, [["Alice", feed]]);
    expect([find(next.state, "V1").blood, cut().counters]).toEqual([2, 2]);
  });
});

describe("Sermon of Caine", () => {
  it("moves blood from one vampire to another until done", () => {
    const t = start("Sermon of Caine", (s) => {
      Object.assign(find(s, "V1"), { blood: 2, capacity: 8 });
      s.seats[0]!.minions.push({ ...find(s, "V1"), id: "V2", name: "V2", blood: 0, attached: [] });
    });
    runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1:"))!]]);
    for (let i = 0; i < 10 && !ids(t).some((x) => x.includes(":sermon:")); i++) passive(t);
    const give = () => ids(t).find((x) => x.endsWith(":sermon:V2"));
    runTrace(t.engine, [["Alice", give()!]]);
    runTrace(t.engine, [["Alice", give()!]]);
    expect(give()).toBeUndefined();
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.endsWith(":sermon:done"))!]]);
    expect([find(t.state, "V1").blood, find(t.state, "V2").blood]).toEqual([0, 2]);
  });

  it("needs a second ready vampire", () => {
    expect(plays(start("Sermon of Caine"))).toEqual([]);
  });
});
