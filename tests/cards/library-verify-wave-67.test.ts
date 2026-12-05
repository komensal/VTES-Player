/** Conditional modifiers (wave 67). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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

function table(card: string, action = "bleed:V1", setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: card }];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 5, clan: "Guruhi", sect: "laibon",
    disciplines: { thn: "superior", obf: "superior", ani: "superior", spi: "superior", mal: "superior", pre: "superior" },
  });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  return t;
}
const alice = (t: T) => until(t, (x) => x.engine.decision()?.seat === "Alice" && mine(x).length > 0);
const play = (t: T, match: string) => {
  const id = mine(t).find((i) => i.includes(match));
  expect(id, mine(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", id!]]);
};
const block = (t: T, who: string) => {
  until(t, (x) => ids(x).includes(`block:${who}`));
  runTrace(t.engine, [["Bob", `block:${who}`]]);
};
const never = (t: T) => {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
    expect(mine(t)).toEqual([]);
    passive(t);
  }
};

describe("The Guruhi Are the Land", () => {
  it("adds blood to a successful hunt and bleed to a bleed", () => {
    const t = table("The Guruhi Are the Land", "hunt:V1", (s) => { find(s, "V1").blood = 3; });
    alice(t);
    expect(mine(t).every((i) => i.includes("hunt"))).toBe(true);
    play(t, ":basic:");
    over(t);
    expect(find(t.state, "V1").blood).toBe(5);
    const b = table("The Guruhi Are the Land");
    alice(b);
    expect(mine(b).length).toBe(1);
    expect(mine(b)[0]).toContain("bleed");
  });
});

describe("Hag's Wrinkles", () => {
  it("is for equip actions only", () => never(table("Hag's Wrinkles")));
});

describe("Mole's Tunneling", () => {
  it("[ani] lowers allies' and younger vampires' intercept against a younger blocker", () => {
    const t = table("Mole's Tunneling");
    block(t, "W");
    alice(t);
    play(t, ":basic:");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "ActionInterceptModified" || e.type === "InterceptModified"));
  });
  it("[ani] is not offered against an older blocker", () => {
    const t = table("Mole's Tunneling");
    block(t, "M");
    expect(mine(t)).not.toContain("play:Mole's Tunneling:basic:V1:a");
  });
});

describe("Make an Example", () => {
  it("hurts both and ends the blocked action", () => {
    const t = table("Make an Example", "bleed:V1", (s) => {
      s.seats[0]!.minions.push(makeMinion("H", "Alice", { clan: "Guruhi", capacity: 6, blood: 4 }));
    });
    block(t, "W");
    alice(t);
    play(t, ":H");
    over(t);
    expect(find(t.state, "V1").blood).toBe(3);
    expect(find(t.state, "W").blood).toBe(2);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
});

describe("Psalm of the Damned", () => {
  it("[pre] pays a pool for a bleed", () => {
    const t = table("Psalm of the Damned");
    alice(t);
    const pool = t.state.seats[0]!.pool;
    play(t, ":basic:V1:a");
    over(t);
    expect(t.state.seats[0]!.pool).toBe(pool - 1 + 0);
  });
  it("[MAL] bars the chosen minion from blocking", () => {
    const t = table("Psalm of the Damned");
    alice(t);
    play(t, ":superior:V1:W:");
    until(t, (x) => ids(x).includes("block:M"));
    expect(ids(t)).not.toContain("block:W");
  });
});
