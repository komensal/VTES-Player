/** Blood hunt answers and the next batch of masters (wave 38). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/derived.ts";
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
const acts = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`act:${name}:`));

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
const cards = (...names: string[]) => names.map((id) => ({ id, name: "Sermon of Caine" }));

/** V1 diablerizes the torpid W; Carol's prince passes the blood hunt. */
function hunt(setup: (s: GameState) => void, seat: string, name: string) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 6, blood: 4 });
  Object.assign(find(state, "W"), { inTorpor: true, blood: 1, capacity: 3 });
  Object.assign(find(state, "N"), { title: "prince" });
  state.seats.find((s) => s.id === seat)!.hand = [{ id: "h", name }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("diablerize:V1:W");
  let offered = false;
  for (let i = 0; i < 80 && state.frames.some((f) => f.kind !== "turn"); i++) {
    const dp = engine.decision()!;
    const mine = dp.options.find((o) => o.id.startsWith(`play:${name}:`));
    if (mine) offered = true;
    const pick = mine ?? dp.options.find((o) => o.id.endsWith(":for")) ??
      dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return { state, offered, alive: state.seats[0]!.minions.some((m) => m.id === "V1") };
}

describe("Ebony Fox Hunt", () => {
  it("cancels the hunt on your Black Hand vampire during your turn", () => {
    const r = hunt((s) => { find(s, "V1").blackHand = true; }, "Alice", "Ebony Fox Hunt");
    expect(r).toMatchObject({ offered: true, alive: true });
  });
  it("does not cover other vampires or another Methuselah", () => {
    expect(hunt(() => {}, "Alice", "Ebony Fox Hunt")).toMatchObject({ offered: false, alive: false });
    const r = hunt((s) => { find(s, "V1").blackHand = true; }, "Carol", "Ebony Fox Hunt");
    expect(r.offered).toBe(false);
  });
});

describe("Gangrel Conspiracy", () => {
  const gangrel = (s: GameState) => {
    find(s, "V1").clan = "Gangrel antitribu";
    find(s, "N").clan = "Gangrel antitribu";
  };
  it("lets another Gangrel antitribu player cancel", () => {
    expect(hunt(gangrel, "Carol", "Gangrel Conspiracy")).toMatchObject({ offered: true, alive: true });
  });
  it("needs a ready Gangrel antitribu of your own and a Gangrel antitribu target", () => {
    expect(hunt((s) => { find(s, "V1").clan = "Gangrel antitribu"; }, "Carol", "Gangrel Conspiracy").offered).toBe(false);
    expect(hunt((s) => { find(s, "N").clan = "Gangrel antitribu"; }, "Carol", "Gangrel Conspiracy").offered).toBe(false);
  });
});

describe("Mistrust", () => {
  it("offers only scarce vampires", () => expect(plays(start("Mistrust"))).toEqual([]));
  it("burns a torpid scarce vampire", () => {
    const t = start("Mistrust", (s) => { Object.assign(find(s, "W"), { scarce: true, inTorpor: true }); });
    play(t);
    expect(t.state.seats[1]!.minions.map((m) => m.id)).toEqual(["M"]);
    expect(t.state.seats[1]!.uncontrolled).toEqual([]);
  });
  it("sends a ready scarce vampire back to the uncontrolled region", () => {
    const t = start("Mistrust", (s) => { Object.assign(find(s, "M"), { scarce: true, blood: 2 }); });
    play(t);
    expect(t.state.seats[1]!.minions.map((m) => m.id)).toEqual(["W"]);
    expect(t.state.seats[1]!.uncontrolled[0]).toMatchObject({ counters: 2 });
  });
});

describe("Great Symposium", () => {
  const name = "Great Symposium";
  const setup = (s: GameState) => {
    find(s, "V1").clan = "Kiasyd";
    s.seats[0]!.crypt = [{ ...find(s, "M"), id: "k", clan: "Kiasyd" }, { ...find(s, "M"), id: "x", clan: "Brujah" }];
  };
  it("fetches one Kiasyd and distributes 3 blood", () => {
    const t = start(name, setup);
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 30 && !ids(t).some((x) => x.includes(":kinFind:")); i++) passive(t);
    expect(ids(t).some((x) => x.endsWith(":kinFind:x"))).toBe(false);
    runTrace(t.engine, [["Alice", ids(t).find((x) => x.endsWith(":kinFind:k"))!]]);
    for (let i = 0; i < 3; i++) runTrace(t.engine, [["Alice", ids(t).find((x) => x.endsWith(":kinFeed:k"))!]]);
    settle(t);
    expect(t.state.seats[0]!.uncontrolled).toMatchObject([{ counters: 3 }]);
  });
});

describe("Secret Horde", () => {
  const name = "Secret Horde";
  it("pays X pool for 2X blood and drains it with master actions", () => {
    const t = start(name);
    const pool = t.state.seats[0]!.pool;
    play(t, plays(t).find((i) => i.endsWith(":2:c"))!);
    expect(t.state.seats[0]!.pool).toBe(pool - 2);
    expect(entry(t.state, name)!.counters).toBe(4);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(m.state.seats[0]!.pool).toBe(pool - 1);
    expect(entry(m.state, name)!.counters).toBe(3);
  });
  it("burns at once for X = 0", () => {
    const t = start(name);
    play(t, plays(t).find((i) => i.endsWith(":0:c"))!);
    expect(entry(t.state, name)).toBeUndefined();
  });
});

describe("The Marrakesh Codex", () => {
  const name = "The Marrakesh Codex";
  it("locks to reorder the top four cards", () => {
    const t = start(name, (s) => { s.seats[0]!.library = cards("f", "a", "b", "c", "d", "e"); });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    for (const want of ["d", "c", "b"]) runTrace(m.engine, [["Alice", ids(m).find((x) => x.endsWith(`:codexOrder:${want}`))!]]);
    expect(m.state.seats[0]!.library.map((c) => c.id)).toEqual(["d", "c", "b", "a", "e"]);
    expect(abilities(m, name)).toEqual([]);
  });
  it("can be stolen by a vampire", () => {
    const t = start(name);
    play(t);
    const b = phase(t, "Bob", "minion");
    runTrace(b.engine, [["Bob", acts(b, name)[0]!]]);
    settle(b);
    expect(entry(b.state, name)!.controller ?? "Bob").toBe("Bob");
    expect(b.state.seats[1]!.permanents.map((p) => p.card.name)).toContain(name);
  });
});

describe("Dis Pater", () => {
  const setup = (ash: number) => (s: GameState) => {
    find(s, "V1").clan = "Giovanni";
    s.seats[0]!.ashHeap = cards(...Array.from({ length: ash }, (_, i) => `a${i}`));
  };
  const bleed = (ash: number) => {
    const t = start("Dis Pater", setup(ash));
    play(t);
    const m = phase(t, "Alice", "minion");
    const pool = m.state.seats[1]!.pool;
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    let uses = 0;
    for (let i = 0; i < 60 && m.state.frames.length > 1; i++) {
      const a = abilities(m, "Dis Pater")[0];
      const price = ids(m).find((x) => x.includes(":ashBleed:a"));
      if (a) { uses++; runTrace(m.engine, [["Alice", a]]); }
      else if (price) runTrace(m.engine, [["Alice", price]]);
      else passive(m);
    }
    return { uses, lost: pool - m.state.seats[1]!.pool, ash: m.state.seats[0]!.ashHeap!.length };
  };
  it("buys +1 bleed once for seven ash heap cards", () => {
    const r = bleed(15);
    expect(r).toMatchObject({ uses: 1, lost: 2 });
    expect(r.ash).toBeLessThanOrEqual(9);
  });
  it("needs seven cards", () => expect(bleed(5)).toMatchObject({ uses: 0, lost: 1 }));
});

describe("Camarilla Conclave", () => {
  const name = "Camarilla Conclave";
  const setup = (s: GameState) => {
    Object.assign(find(s, "V1"), { sect: "camarilla", title: "justicar" });
    Object.assign(find(s, "N"), { sect: "sabbat", title: "prince" });
    s.seats[0]!.library.push({ id: "p", name: "Kine Resources Contested" });
  };
  it("buys -1 vote against non-Camarilla vampires in polling", () => {
    const t = start(name, setup);
    play(t);
    t.state.seats[0]!.hand = [{ id: "p", name: "Kine Resources Contested" }];
    t.state.seats[0]!.library = [{ id: "f2", name: "Sermon of Caine" }];
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", ids(m).find((i) => i.startsWith("play:Kine Resources Contested:") && i.includes(":V1:"))!]]);
    for (let i = 0; i < 60 && !abilities(m, name).some((a) => a.endsWith(":votes")); i++) {
      const terms = ids(m).find((x) => x.startsWith("terms:"));
      if (terms) runTrace(m.engine, [["Alice", terms]]);
      else passive(m);
    }
    const votes = () => vampireVotes(m.state, m.state.frames.find((f) => f.kind === "referendum") as ReferendumFrame, find(m.state, "N")).votes;
    const before = votes();
    runTrace(m.engine, [["Alice", abilities(m, name).find((a) => a.endsWith(":votes"))!]]);
    expect(votes()).toBe(before - 1);
    expect(entry(m.state, name)!.counters).toBe(3);
  });
  it("buys stealth only once a block needs it", () => {
    const t = start(name, setup);
    play(t);
    // Enough intercept to catch a political action's inherent stealth.
    find(t.state, "N").attached.push({ card: { id: "i", name: "Sermon of Caine" }, locked: false,
      usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
    t.state.seats[0]!.hand = [{ id: "p", name: "Kine Resources Contested" }];
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", ids(m).find((i) => i.startsWith("play:Kine Resources Contested:") && i.includes(":V1:"))!]]);
    for (let i = 0; i < 20 && !ids(m).includes("block:N"); i++) {
      expect(abilities(m, name)).toEqual([]);
      passive(m);
    }
    runTrace(m.engine, [["Carol", "block:N"]]);
    for (let i = 0; i < 12 && abilities(m, name).length === 0; i++) passive(m);
    runTrace(m.engine, [["Alice", abilities(m, name).find((a) => a.endsWith(":stealth"))!]]);
    expect(m.state.eventLog.some((e) => e.type === "StealthModified" && e.source === name)).toBe(true);
  });
});
