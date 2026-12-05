/** Modifiers played when blocked, before block resolution (wave 65). */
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
const mine = (t: T) => ids(t).filter((i) => i.startsWith("play:") && i.endsWith(":a"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}
const over = (t: T) => until(t, (x) => x.state.frames.length === 1);
const fought = (t: T) => t.state.eventLog.some((e) => e.type === "CombatBegan");

function table(card: string, blocker = "W", action?: string): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: card }, ...(action ? [{ id: "x", name: action }] : [])];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 5, sect: "anarch",
    disciplines: { chi: "superior", pot: "superior", tem: "superior", dai: "superior", mel: "superior", obt: "superior", pre: "superior", dom: "superior" },
  });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  const first = action ? ids(t).find((i) => i.startsWith(`play:${action}:`))! : "bleed:V1";
  runTrace(t.engine, [["Alice", first]]);
  until(t, (x) => ids(x).includes(`block:${blocker}`));
  runTrace(t.engine, [["Bob", `block:${blocker}`]]);
  return t;
}
const alice = (t: T) => until(t, (x) => x.engine.decision()?.seat === "Alice" && mine(x).length > 0);
const play = (t: T, match: string) => {
  const id = mine(t).find((i) => i.includes(match));
  expect(id, mine(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", id!]]);
};
const notOffered = (t: T) => {
  for (let i = 0; i < 6 && t.state.frames.some((f) => f.kind === "blockAttempt"); i++) {
    expect(mine(t)).toEqual([]);
    passive(t);
  }
};

describe("Mirror's Visage", () => {
  it("[chi] ends the action, locks the blocker and bars further actions", () => {
    const t = table("Mirror's Visage");
    alice(t);
    play(t, ":basic:");
    over(t);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V1").cannotActThisTurn).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
    expect(fought(t)).toBe(false);
  });
});

describe("Red Herring", () => {
  it("[chi] returns the action card and leaves the blocker unlocked", () => {
    const t = table("Red Herring", "W", "Govern the Unaligned");
    alice(t);
    play(t, ":basic:");
    over(t);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "x")).toBe(true);
    expect(find(t.state, "W").locked).toBe(false);
  });
});

describe("Tangle Atropos' Hand", () => {
  it("[TEM] cancels without combat and owes stealth to the next action", () => {
    const t = table("Tangle Atropos' Hand");
    alice(t);
    play(t, ":superior:");
    over(t);
    expect(fought(t)).toBe(false);
    expect(find(t.state, "V1").nextActionStealth?.amount).toBe(1);
    runTrace(t.engine, [["Alice", "hunt:V1"]]);
    expect(find(t.state, "V1").nextActionStealth).toBeUndefined();
    expect(t.state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Tangle Atropos' Hand")).toBe(true);
  });
});

describe("Psychomachia", () => {
  it("[DAI] fails a younger block and hurts the blocker", () => {
    const t = table("Psychomachia");
    alice(t);
    play(t, ":superior:");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "BlockFailed"));
    expect(find(t.state, "W").blood).toBe(3);
  });
  it("is not for an older blocker", () => notOffered(table("Psychomachia", "M")));
});

describe("Phantom Speaker", () => {
  it("[MEL] locks the failed blocker once the action succeeds", () => {
    const t = table("Phantom Speaker");
    alice(t);
    play(t, ":superior:");
    over(t);
    expect(find(t.state, "W").locked).toBe(true);
  });
});

describe("Power of One", () => {
  it("[obt] burns two blood from the blocker, who still blocks", () => {
    const t = table("Power of One");
    alice(t);
    play(t, ":basic:");
    until(t, fought);
    expect(find(t.state, "W").blood).toBe(2);
  });
});
