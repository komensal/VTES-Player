/** Intercept reactions rewritten to their text (wave 59). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const of = (t: T, minion: string) => plays(t).filter((i) => i.split(":")[3] === minion);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 80 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}

/** Alice's V1 acts and Bob's W declares a block; Bob holds one reaction. */
function blocked(name: string, setup: (s: GameState) => void, action = "hunt:V1"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[1]!.hand = [{ id: "r", name }];
  state.seats[1]!.library = [{ id: "f", name: "Sermon of Caine" }, { id: "g", name: "Sermon of Caine" }];
  find(state, "V1").capacity = 9;
  find(state, "V1").blood = 5;
  for (const id of ["W", "M"]) Object.assign(find(state, id), { capacity: 9, blood: 5, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  until(t, (x) => ids(x).includes("block:W"));
  runTrace(t.engine, [["Bob", "block:W"]]);
  return t;
}
const bobPlays = (t: T) => until(t, (x) => x.engine.decision()?.seat === "Bob" && plays(x).length > 0);
function neverOffered(t: T) {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    expect(plays(t)).toEqual([]);
    passive(t);
  }
}
const combat = (t: T) => t.state.frames.some((f) => f.kind === "combat");
const intercept = (t: T) =>
  t.state.eventLog.flatMap((e) => (e.type === "InterceptModified" ? [`${e.minion}:${e.delta}`] : []));

describe("Quicken Sight", () => {
  const name = "Quicken Sight";
  it("needs both Disciplines", () => {
    neverOffered(blocked(name, (s) => { find(s, "W").disciplines = { aus: "superior" }; }));
  });
  it("gives intercept and a maneuver in the combat", () => {
    const t = blocked(name, (s) => { find(s, "W").disciplines = { aus: "basic", cel: "basic" }; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "W")[0]!]]);
    until(t, combat);
    until(t, (x) => x.engine.decision()?.seat === "Bob" && ids(x).some((i) => i.startsWith("maneuver")));
  });
});

describe("Read the Winds", () => {
  const name = "Read the Winds";
  it("blocks without locking", () => {
    const t = blocked(name, (s) => { find(s, "W").disciplines = { ani: "basic", aus: "basic" }; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "W")[0]!]]);
    until(t, combat);
    expect(find(t.state, "W").locked).toBe(false);
  });
});

describe("Ministry", () => {
  const name = "Ministry";
  it("gives more against a Sabbat vampire and registers its price", () => {
    const t = blocked(name, (s) => { find(s, "W").blackHand = true; find(s, "V1").sect = "sabbat"; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "W")[0]!]]);
    until(t, (x) => intercept(x).length > 0);
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentIntercept(t.state, af.actionId, "W")).toBe(3);
    expect(af.blockPenalties).toEqual([{ minion: "W", kind: "lock" }]);
  });
  it("is for the Black Hand only", () => {
    neverOffered(blocked(name, () => {}));
  });
});

describe("Tourette's Voice", () => {
  const name = "Tourette's Voice";
  it("lends intercept to the blocker from another minion", () => {
    const t = blocked(name, (s) => { find(s, "M").disciplines = { mel: "basic" }; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "M")[0]!]]);
    until(t, combat);
    expect(intercept(t)).toEqual(["W:1"]);
  });
});

describe("Speak with Spirits", () => {
  const name = "Speak with Spirits";
  it("its Animalism half is for bleeds only", () => {
    neverOffered(blocked(name, (s) => { find(s, "W").disciplines = { ani: "basic" }; }));
  });
  it("superior wakes a locked vampire and sells it one more intercept", () => {
    const t = blocked(name, (s) => {
      find(s, "M").disciplines = { spi: "superior" };
      find(s, "M").locked = true;
    });
    until(t, (x) => x.engine.decision()?.seat === "Bob" && of(x, "M").length > 0);
    runTrace(t.engine, [["Bob", of(t, "M")[0]!]]);
    until(t, (x) => !find(x.state, "M").locked);
    const af = t.state.frames.find((f) => f.kind === "action") as { interceptBurnGrants: { once: boolean }[] };
    expect(af.interceptBurnGrants.map((g) => g.once)).toEqual([true]);
  });
});

describe("Eyes of the Beast", () => {
  const name = "Eyes of the Beast";
  it("stays on the vampire until their controller's discard phase", () => {
    const t = blocked(name, (s) => { find(s, "W").disciplines = { pro: "basic" }; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "W")[0]!]]);
    until(t, (x) => find(x.state, "W").attached.length > 0);
    expect(find(t.state, "W").attached[0]!.statics.stealth).toBe(-1);
    until(t, (x) => x.state.frames.length === 1);
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "influence", transfersLeft: 0, unlockDone: true });
    const b = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    until(b, (x) => find(x.state, "W").attached.length === 0);
  });
});

describe("Savannah Runner", () => {
  const name = "Savannah Runner";
  const laibon = (s: GameState) => {
    for (const id of ["W", "M"]) Object.assign(find(s, id), { sect: "laibon" });
  };
  it("buys intercept with blood", () => {
    const t = blocked(name, (s) => { laibon(s); find(s, "W").disciplines = { cel: "basic" }; });
    bobPlays(t);
    runTrace(t.engine, [["Bob", of(t, "W")[0]!]]);
    until(t, combat);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("superior may lock an Aye instead of the Laibon", () => {
    const t = blocked(name, (s) => {
      laibon(s);
      s.seats[1]!.minions.push({ ...find(s, "M"), id: "Q", name: "Q", locked: true, attached: [], disciplines: {} });
      Object.assign(find(s, "M"), { disciplines: { cel: "superior" }, locked: true });
      find(s, "M").attached.push({ card: { id: "aye", name: "Aye" }, tags: ["retainer", "Aye"], statics: {}, locked: false, counters: 0 } as never);
    });
    until(t, (x) => x.engine.decision()?.seat === "Bob" && of(x, "M").some((i) => i.includes("retainer=") || i.includes("aye")));
    runTrace(t.engine, [["Bob", of(t, "M").find((i) => i.includes("aye") && i.includes("Q"))!]]);
    until(t, (x) => !find(x.state, "Q").locked);
    expect(find(t.state, "M").attached[0]!.locked).toBe(true);
  });
});
