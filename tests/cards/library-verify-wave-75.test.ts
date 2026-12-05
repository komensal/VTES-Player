/** Allies (wave 75). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const ally = (t: T, name: string) => t.state.seats[0]!.minions.find((m) => m.name === name);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id.endsWith(":done")) ??
    dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "strike:hand") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function game(hand: string[], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[0]!.pool = 20;
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { nec: "superior", vic: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Recruit, pass until it is in play; answers `feed` choices through `pick`. */
function recruit(t: T, name: string, level: string, pick: string[] = []) {
  const hit = ids(t).find((o) => o.startsWith(`play:${name}:${level}:V1`));
  if (!hit) throw new Error(`not offered ${name} ${level}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", hit]]);
  for (let i = 0; i < 80; i++) {
    const want = pick[0] && ids(t).find((o) => o.includes(`:feed:${pick[0]}`));
    if (want) { pick.shift(); runTrace(t.engine, [["Alice", want]]); continue; }
    if (ally(t, name) && t.state.frames.length === 1) return;
    passive(t);
  }
}

describe("Shambling Hordes", () => {
  const ashed = (s: GameState) => { s.seats[0]!.ashHeap = [{ id: "x1", name: "Shambling Hordes" }]; };
  it("[nec] 3 life, strength equal to life", () => {
    const t = game(["Shambling Hordes"], ashed);
    recruit(t, "Shambling Hordes", "basic");
    expect(ally(t, "Shambling Hordes")?.blood).toBe(3);
  });
  it("[NEC] has 4 life", () => {
    const t = game(["Shambling Hordes"], ashed);
    recruit(t, "Shambling Hordes", "superior");
    expect(ally(t, "Shambling Hordes")?.blood).toBe(4);
  });
});

describe("Corrupt Construction", () => {
  it("gains a life for each card removed from the ash heap or hand", () => {
    const t = game(["Corrupt Construction", "Shambling Hordes"], (s) => {
      s.seats[0]!.ashHeap = [{ id: "x1", name: "Shambling Hordes" }];
    });
    recruit(t, "Corrupt Construction", "basic", ["x1", "a1"]);
    expect(ally(t, "Corrupt Construction")?.blood).toBe(3);
    expect(t.state.seats[0]!.ashHeap?.some((c) => c.id === "x1" || c.id === "a1")).toBe(false);
  });
  it("may remove nothing", () => {
    const t = game(["Corrupt Construction", "Shambling Hordes"]);
    recruit(t, "Corrupt Construction", "superior");
    expect(ally(t, "Corrupt Construction")?.blood).toBe(2);
  });
});

describe("Brigitte Gebauer", () => {
  const put = (): T => {
    const t = game(["Brigitte Gebauer"], (s) => { find(s, "V1").clan = "Giovanni"; });
    recruit(t, "Brigitte Gebauer", "basic");
    const me = ally(t, "Brigitte Gebauer")!;
    me.locked = false;
    find(t.state, "V1").locked = false;
    return t;
  };
  it("locks to add 1 bleed", () => {
    const t = put();
    const before = t.state.seats[1]!.pool;
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    const use = ids(t).find((o) => o.startsWith("ability:Brigitte Gebauer"));
    expect(use).toBeDefined();
    runTrace(t.engine, [["Alice", use!]]);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) passive(t);
    expect(before - t.state.seats[1]!.pool).toBe(2);
  });
  it("loses a life when that bleed is blocked into combat", () => {
    const t = put();
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    runTrace(t.engine, [["Alice", ids(t).find((o) => o.startsWith("ability:Brigitte Gebauer"))!]]);
    for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
    runTrace(t.engine, [["Bob", "block:W"]]);
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t);
    expect(ally(t, "Brigitte Gebauer")?.blood).toBe(2);
  });
});
