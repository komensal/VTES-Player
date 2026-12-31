/** More masters that had no effect (wave 50). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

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
const holder = (s: GameState, name: string) =>
  s.seats.find((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)].some((p) => p.card.name === name))?.id;
const entries = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).filter((p) => p.card.name === name);

const gone = (s: GameState, id: string) => !s.seats.some((x) => x.minions.some((m) => m.id === id));

const answer = (t: T, name: string, suffix: string) => {
  const id = choices(t, name).find((i) => i.endsWith(suffix))!;
  expect(id).toBeDefined();
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
};

describe("Path of Death and the Soul", () => {
  const name = "Path of Death and the Soul";
  it("locks for 1 blood and a Discipline card when another's minion burns", () => {
    const t = start(name, (s) => { s.seats[0]!.hand.push({ id: "d", name: "Potence" }); Object.assign(find(s, "V1"), { blood: 1, capacity: 8 }); });
    play(t, plays(t).find((i) => i.includes(name))!);
    const m = phase(t, "Alice", "minion");
    m.engine.emit({ type: "MinionBurned", minion: "W" });
    answer(m, name, ":hand:d:V1");
    const v = find(m.state, "V1");
    expect(v.blood).toBe(2);
    expect(v.attached.map((p) => p.card.name)).toContain("Potence");
    expect(entries(m.state, name)[0]!.locked).toBe(true);
  });
  it("is silent when your own minion burns", () => {
    const t = start(name);
    play(t);
    const m = phase(t, "Alice", "minion");
    m.engine.emit({ type: "MinionBurned", minion: "V1" });
    expect(choices(m, name)).toEqual([]);
  });
});

describe("The Path of Lilith", () => {
  const name = "The Path of Lilith";
  it("in ITS CONTROLLER's unlock phase every Methuselah holding a tortured vampire burns 1 pool", () => {
    const t = start(name);
    play(t);
    find(t.state, "W").counters = { torture: 1 };
    const before = t.state.seats.map((s) => s.pool);
    // Bob's own unlock phase: the card says "your", so nothing happens.
    const bob = phase(t, "Bob", "unlock", { unlockDone: false });
    bob.engine.decision();
    expect(bob.state.seats[1]!.pool).toBe(before[1]);
    const alice = phase(bob, "Alice", "unlock", { unlockDone: false });
    alice.engine.decision();
    expect(alice.state.seats[1]!.pool).toBe(before[1]! - 1);
    expect(alice.state.seats[0]!.pool).toBe(before[0]);
    expect(alice.state.seats[2]!.pool).toBe(before[2]);
    alice.engine.burnPermanent("c");
    expect(find(alice.state, "W").counters?.["torture"] ?? 0).toBe(0);
  });

  it("does not burn below 0 when the tortured vampire's controller has no pool left (self-play gen-11)", () => {
    const t = start(name);
    play(t);
    find(t.state, "W").counters = { torture: 1 };
    t.state.seats[1]!.pool = 0;
    const alice = phase(t, "Alice", "unlock", { unlockDone: false });
    alice.engine.decision();
    expect(alice.state.seats[1]!.pool).toBe(0);
    expect(alice.state.seats.every((s) => s.pool >= 0)).toBe(true);
  });
});

describe("Thicker than Blood", () => {
  const name = "Thicker than Blood";
  it("brings out a Blood Brother of the same circle only", () => {
    const kin = (id: string, circle: string) => ({ card: makeMinion(id, "Alice", { name: id, clan: "Blood Brother", printedCircle: circle }), counters: 0 });
    const t = start(name, (s) => {
      Object.assign(find(s, "V1"), { clan: "Blood Brother", printedCircle: "A" });
      s.seats[0]!.uncontrolled = [kin("same", "A"), kin("other", "B")];
    });
    expect(plays(t).some((i) => i.includes(":other:"))).toBe(false);
    play(t, plays(t).find((i) => i.includes(":same:"))!);
    expect(find(t.state, "same").controller).toBe("Alice");
  });
});

describe("Nosferatu Hosting", () => {
  const name = "Nosferatu Hosting";
  it("spends a master action to look, without naming the card in the option", () => {
    const t = start(name, (s) => {
      find(s, "V1").clan = "Nosferatu";
      s.seats[1]!.uncontrolled = [{ card: makeMinion("u", "Bob", { name: "Secret Vampire" }), counters: 0 }];
    });
    play(t);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    const look = abilities(m, name)[0]!;
    expect(m.engine.decision()!.options.find((o) => o.id === look)!.label).not.toContain("Secret");
    runTrace(m.engine, [["Alice", look]]);
    expect(m.engine.decision()!.options[0]!.label).toContain("Secret Vampire");
    answer(m, name, ":ok");
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Kaymakli Nightmares", () => {
  const name = "Kaymakli Nightmares";
  it("turns uncontrolled counters into pool and redeals as many", () => {
    const t = start(name, (s) => {
      s.seats[1]!.uncontrolled = [{ card: makeMinion("u1", "Bob"), counters: 3 }];
      s.seats[1]!.crypt = [makeMinion("u2", "Bob")];
    });
    const before = t.state.seats[1]!.pool;
    play(t);
    expect(t.state.seats[1]!.pool).toBe(before + 3);
    expect(t.state.seats[1]!.uncontrolled).toHaveLength(1);
    expect(t.state.seats[1]!.uncontrolled[0]!.counters).toBe(0);
    expect(t.state.seats[1]!.crypt).toHaveLength(1);
  });
});

describe("Jake Washington", () => {
  const name = "Jake Washington";
  it("is an ally you burn to refill an empty vampire", () => {
    const t = start(name);
    play(t);
    const jake = find(t.state, "c");
    expect([jake.kind, jake.blood]).toEqual(["ally", 1]);
    Object.assign(find(t.state, "W"), { blood: 0, capacity: 6 });
    const u = phase(t, "Alice", "unlock", { unlockDone: false });
    runTrace(u.engine, [["Alice", abilities(u, name).find((i) => i.endsWith(":feed:W"))!]]);
    expect(find(u.state, "W").blood).toBe(4);
    expect(u.state.seats[0]!.minions.some((x) => x.id === "c")).toBe(false);
  });
});

describe("Nod", () => {
  it("lets each Methuselah move equipment between their ready vampires", () => {
    const t = start("Nod", (s) => {
      s.seats[0]!.minions.push(makeMinion("X", "Alice"));
      find(s, "V1").attached.push({ card: { id: "g", name: ".44 Magnum" }, locked: false, usedThisPhase: false, tags: ["equipment"], statics: {} });
    });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 20 && choices(t, "Nod").length === 0; i++) passive(t);
    answer(t, "Nod", ":g:X");
    expect(find(t.state, "X").attached.map((p) => p.card.id)).toEqual(["g"]);
  });
});
