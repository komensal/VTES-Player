/** Watchtowers, infernal arts and library masters (wave 37). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { disciplinesOf } from "../../src/engine/derived.ts";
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
const entry = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.name === name);

describe.each([["Maleficia", "mal"], ["Striga", "str"]])("%s", (name, code) => {
  const infernal = (s: GameState) => { find(s, "V1").infernal = true; };
  it("needs an infernal vampire", () => expect(plays(start(name))).toEqual([]));

  it("grants a level per copy and burns when the vampire stops being infernal", () => {
    const t = start(name, (s) => { infernal(s); s.seats[0]!.library = [{ id: "c2", name }]; });
    play(t);
    expect(disciplinesOf(find(t.state, "V1"))[code]).toBe("basic");
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    play(m);
    expect(disciplinesOf(find(m.state, "V1"))[code]).toBe("superior");
    find(m.state, "V1").infernal = false;
    const n = phase(m, "Alice", "minion");
    passive(n);
    expect(find(n.state, "V1").attached).toEqual([]);
  });
});

describe("Drop Point Network", () => {
  const setup = (cards: number) => (s: GameState) => {
    find(s, "V1").blackHand = true;
    s.seats[0]!.ashHeap = Array.from({ length: cards }, (_, i) => ({ id: `a${i}`, name: "Sermon of Caine" }));
    s.seats[0]!.library.push({ id: "w", name: ".44 Magnum" });
  };
  it("needs seven cards in the ash heap", () => expect(plays(start("Drop Point Network", setup(6)))).toEqual([]));

  it("removes seven and fetches a minion card", () => {
    const t = start("Drop Point Network", setup(7));
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 30; i++) {
      const found = ids(t).find((x) => x.endsWith(":ashTutor:w"));
      if (found) {
        expect(ids(t).some((x) => x.endsWith(":ashTutor:f"))).toBe(false);
        runTrace(t.engine, [["Alice", found]]);
        break;
      }
      const price = ids(t).find((x) => x.includes(":ashPrice:a"));
      if (price) runTrace(t.engine, [["Alice", price]]);
      else passive(t);
    }
    settle(t);
    expect(t.state.seats[0]!.hand.map((c) => c.id)).toContain("w");
    expect(t.state.seats[0]!.ashHeap!.filter((c) => c.id.startsWith("a"))).toEqual([]);
  });
});

describe("Tend the Flock", () => {
  const setup = (infernalChild: boolean) => (s: GameState) => {
    Object.assign(find(s, "V1"), { clan: "Baali", infernal: true, capacity: 7 });
    s.seats[0]!.uncontrolled = [{ card: { ...find(s, "M"), id: "u", capacity: 5, infernal: infernalChild }, counters: 0 }];
  };
  it("adds three blood to a younger infernal vampire", () => {
    const t = start("Tend the Flock", setup(true));
    play(t);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBe(3);
  });
  it("ignores a child who is not infernal", () => expect(plays(start("Tend the Flock", setup(false)))).toEqual([]));
});

describe("Khobar Towers", () => {
  const name = "Khobar Towers, Al-Khubar";
  it("trades a ready minion for pool equal to capacity", () => {
    expect(plays(start(name))).toEqual([]);
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { capacity: 4, clan: "Ministry" }); });
    play(t);
    const u = phase(t, "Alice", "unlock");
    const pool = u.state.seats[0]!.pool;
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    expect(u.state.seats[0]!.pool).toBe(pool + 4);
    expect(u.state.seats[0]!.minions).toEqual([]);
  });
});

describe("watchtowers", () => {
  const chosen = "Watchtower: Chosen are Called";
  const four = "Watchtower: Four Ride Forth";
  const seraph = (s: GameState) => {
    Object.assign(find(s, "V1"), { blackHand: true, seraph: true });
    s.seats[0]!.library = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: "Sermon of Caine" }));
    s.seats[0]!.library[0] = { id: "four", name: four };
  };

  it("draws three for a master action and yields to the next watchtower", () => {
    const t = start(chosen, seraph);
    play(t);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    const size = m.state.seats[0]!.library.length;
    runTrace(m.engine, [["Alice", abilities(m, chosen)[0]!]]);
    expect(m.state.seats[0]!.library.length).toBe(size - 3);
    const again = phase(m, "Alice", "master", { masterActionsLeft: 1 });
    play(again, plays(again).find((i) => i.includes("four"))!);
    expect(entry(again.state, chosen)).toBeUndefined();
    expect(entry(again.state, four)).toBeDefined();
  });

  it("unlocks a Black Hand vampire in the discard phase", () => {
    const t = start(four, (s) => { Object.assign(find(s, "V1"), { blackHand: true, seraph: true }); });
    play(t);
    find(t.state, "V1").locked = true;
    const d = phase(t, "Alice", "discard");
    runTrace(d.engine, [["Alice", abilities(d, four)[0]!]]);
    expect(find(d.state, "V1").locked).toBe(false);
  });
});
