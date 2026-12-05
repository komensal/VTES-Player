/** "Only usable as the action is announced" modifiers (wave 64). */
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
const mineFor = (t: T, card: string) => ids(t).filter((i) => i.startsWith("play:") && i.includes(`:${card}`) && i.endsWith(card));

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
const combat = (t: T) => t.state.frames.find((f) => f.kind === "combat") as unknown as {
  range: string; rangeLocked?: string; strengthBonus: { acting: number }; preventCredits: { acting: number };
} | undefined;

function table(card: string, setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: card }, { id: "b", name: card }];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 5, sect: "anarch",
    disciplines: { obt: "superior", pre: "superior", tem: "superior", ser: "superior", obe: "superior", for: "superior", ani: "superior", vic: "superior", dem: "superior", obf: "superior" },
  });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false, title: null });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false, title: null });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  return t;
}
const alice = (t: T, card = "a") => until(t, (x) => x.engine.decision()?.seat === "Alice" && mineFor(x, card).length > 0);
const play = (t: T, match: string, card = "a") => {
  const id = mineFor(t, card).find((i) => i.includes(match));
  expect(id, mineFor(t, card).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", id!]]);
};
const block = (t: T, who: string) => {
  until(t, (x) => ids(x).includes(`block:${who}`));
  runTrace(t.engine, [["Bob", `block:${who}`]]);
};
const intercepts = (t: T) => t.state.eventLog.flatMap((e) => (e.type === "InterceptModified" ? [[e.minion, e.delta]] : []));
const blockers = (t: T) => ids(t).filter((i) => i.startsWith("block:"));

describe("Nightshades", () => {
  it("[obt] penalizes a younger minion only", () => {
    const t = table("Nightshades");
    alice(t);
    expect(mineFor(t, "a").some((i) => i.includes(":M:"))).toBe(false);
    play(t, ":basic:V1:W:");
    until(t, () => intercepts(t).length > 0);
    expect(intercepts(t)).toEqual([["W", -1]]);
  });
  it("[OBT] is also usable on a block attempt", () => {
    const t = table("Nightshades");
    alice(t);
    expect(mineFor(t, "a").some((i) => i.includes(":superior:"))).toBe(false);
    block(t, "W");
    alice(t);
    play(t, ":superior:V1:W:");
    until(t, () => intercepts(t).length > 0);
  });
});

describe("Recurring Contemplation", () => {
  it("[TEM] bars and locks the chosen minion, once a turn", () => {
    const t = table("Recurring Contemplation");
    alice(t);
    play(t, ":superior:V1:W:");
    until(t, (x) => find(x.state, "W").locked);
    expect(find(t.state, "V1").blood).toBe(4);
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      expect(mineFor(t, "b")).toEqual([]);
      expect(blockers(t)).not.toContain("block:W");
      passive(t);
    }
  });
});

describe("Divine Image", () => {
  it("[SER] trades stealth for bleed, strength and prevention", () => {
    const t = table("Divine Image");
    alice(t);
    play(t, ":superior:");
    block(t, "M");
    until(t, (x) => !!combat(x));
    expect(combat(t)!.strengthBonus.acting).toBe(1);
    expect(combat(t)!.preventCredits.acting).toBe(1);
    expect(t.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === -1)).toBe(true);
  });
});

describe("Neutral Guard", () => {
  it("[OBE] bars the younger blocker and keeps the combat at long range", () => {
    const t = table("Neutral Guard");
    alice(t);
    play(t, ":superior:");
    block(t, "M");
    expect(blockers(t)).not.toContain("block:W");
    until(t, (x) => !!combat(x));
    expect(combat(t)!.range).toBe("long");
    expect(combat(t)!.rangeLocked).toBe("long");
  });
});

describe("Ni Dieu ni Maître", () => {
  it("offers every combination of the Disciplines", () => {
    const t = table("Ni Dieu ni Maître");
    alice(t);
    expect(mineFor(t, "a").length).toBe(7);
    play(t, "ani+vic");
    block(t, "W");
    until(t, (x) => !!combat(x));
    expect(combat(t)!.strengthBonus.acting).toBe(1);
    expect((combat(t) as unknown as { restrict: { opposing: { maneuver?: boolean } } }).restrict.opposing.maneuver).toBe(true);
  });
});

describe("Memory Rift", () => {
  it("[dem] chooses a titled or younger vampire", () => {
    const t = table("Memory Rift");
    alice(t);
    const dem = mineFor(t, "a").filter((i) => i.startsWith("play:Memory Rift:basic:V1:W:"));
    expect(dem.length).toBeGreaterThan(0);
    expect(mineFor(t, "a").some((i) => i.includes(":M:"))).toBe(false);
  });
});
