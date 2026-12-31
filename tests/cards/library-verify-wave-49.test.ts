/** Masters that had no effect (wave 49). */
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

describe("Curse of Nitocris", () => {
  const name = "Curse of Nitocris";
  it("costs its chosen controller pool and moves with the Edge", () => {
    const t = start(name);
    play(t, plays(t).find((i) => i.includes(":Bob:"))!);
    expect(holder(t.state, name)).toBe("Bob");
    const before = t.state.seats[1]!.pool;
    const bob = phase(t, "Bob", "unlock", { unlockDone: false });
    bob.engine.decision();
    expect(bob.state.seats[1]!.pool).toBe(before - 1);
    bob.state.edge = "Alice";
    const m = phase(bob, "Carol", "minion");
    runTrace(m.engine, [["Carol", "bleed:N"]]);
    for (let i = 0; i < 40 && choices(m, name).length === 0; i++) passive(m);
    expect(m.engine.decision()!.seat).toBe("Bob");
    runTrace(m.engine, [["Bob", choices(m, name).find((i) => i.endsWith(":Carol"))!]]);
    expect(holder(m.state, name)).toBe("Carol");
  });

  it("does not burn below 0 when an earlier unlock drain emptied the pool (self-play gen-11)", () => {
    const t = start(name);
    play(t, plays(t).find((i) => i.includes(":Bob:"))!);
    t.state.seats[1]!.pool = 0;
    const bob = phase(t, "Bob", "unlock", { unlockDone: false });
    bob.engine.decision();
    expect(bob.state.seats[1]!.pool).toBe(0);
    expect(bob.state.seats.every((s) => s.pool >= 0)).toBe(true);
  });
});

describe("Vicissitude Poisoning", () => {
  it("goes only on a Tzimisce", () => {
    expect(plays(start("Vicissitude Poisoning"))).toEqual([]);
    const t = start("Vicissitude Poisoning", (s) => { find(s, "W").clan = "Tzimisce"; });
    expect(plays(t).length).toBe(1);
  });
});

describe("Alternate Personality", () => {
  const name = "Malkavian Derangement: Alternate Personality";
  it("makes an action fail on tails and charges for it", () => {
    const seen = new Set<boolean>();
    for (let seed = 0; seed < 12 && seen.size < 2; seed++) {
      const t = start(name, (s) => { find(s, "V1").clan = "Malkavian"; s.rngState = seed * 7919 + 1; });
      play(t);
      const m = phase(t, "Alice", "minion");
      const pool = m.state.seats[0]!.pool;
      const bob = m.state.seats[1]!.pool;
      runTrace(m.engine, [["Alice", "bleed:V1"]]);
      settle(m);
      const flip = m.state.eventLog.find((e) => e.type === "CoinFlipped");
      if (flip?.type !== "CoinFlipped") throw new Error("no flip");
      seen.add(flip.tails);
      expect(m.state.seats[0]!.pool).toBe(flip.tails ? pool - 1 : pool);
      expect(m.state.seats[1]!.pool).toBe(flip.tails ? bob : bob - 1);
    }
    expect(seen.size).toBe(2);
  });
});

describe("Tragic Love Affair", () => {
  const name = "Tragic Love Affair";
  it("locks a Toreador and can be passed on for 1 pool", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Toreador"; find(s, "W").clan = "Toreador"; });
    play(t, plays(t).find((i) => i.includes(":V1:"))!);
    expect(find(t.state, "V1").locked).toBe(true);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 1 });
    const pool = m.state.seats[0]!.pool;
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":move:W"))!]]);
    expect(find(m.state, "W").attached.map((p) => p.card.name)).toContain(name);
    expect(m.state.seats[0]!.pool).toBe(pool - 1);
  });
});

describe("Steam Tunnels", () => {
  const name = "Steam Tunnels";
  it("shows the top three of the prey's library", () => {
    const t = start(name, (s) => {
      find(s, "V1").clan = "Nosferatu antitribu";
      s.seats[1]!.library = ["a", "b", "c", "d"].map((id) => ({ id, name: "Sermon of Caine" }));
    });
    play(t);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(m.engine.decision()!.options[0]!.label.match(/Sermon of Caine/g)).toHaveLength(3);
  });
});

describe("Prophecies of Gehenna", () => {
  const name = "Prophecies of Gehenna";
  it("passes to the prey after a look, and anyone may burn it by revealing", () => {
    const t = start(name);
    play(t);
    const m = phase(t, "Alice", "master", { masterActionsLeft: 0 });
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":look"))!]]);
    expect(holder(m.state, name)).toBe("Bob");
    const u = phase(m, "Carol", "unlock", { unlockDone: false });
    runTrace(u.engine, [["Carol", abilities(u, name).find((i) => i.endsWith(":reveal"))!]]);
    expect(entries(u.state, name)).toEqual([]);
  });
});

describe("Virolax Facility", () => {
  const name = "Virolax Facility";
  it.each([[8, true], [7, false]] as const)("capacity %i burning calls a small vampire: %s", (capacity, calls) => {
    const t = start(name, (s) => {
      Object.assign(find(s, "V1"), { capacity });
      s.seats[0]!.crypt = [makeMinion("small", "Alice", { capacity: 4 }), makeMinion("big", "Alice", { capacity: 5 })];
      s.seats[0]!.hand.push({ id: "t", name: "Tradition Upheld" });
    });
    play(t, plays(t).find((i) => i.includes("Virolax"))!);
    const m = phase(t, "Alice", "minion");
    m.engine.emit({ type: "MinionBurned", minion: "V1" });
    if (!calls) {
      expect(entries(m.state, name)).toHaveLength(1);
      return;
    }
    const engine = m.engine;
    const options = engine.decision()!.options.map((o) => o.id);
    expect(options).toEqual([`choice:${name}:c:virolax:small`]);
    runTrace(engine, [["Alice", options[0]!]]);
    const small = find(m.state, "small");
    expect(small.blood).toBe(1);
    expect(small.cannotActThisTurn).toBe(true);
    expect(gone(m.state, "big")).toBe(true);
  });
});

describe("The Mithraeum, London", () => {
  const name = "The Mithraeum, London";
  it("searches for Mithras and later feeds him", () => {
    const t = start(name, (s) => { s.seats[0]!.crypt = [makeMinion("mi", "Alice", { name: "Mithras (G3)", capacity: 11 })]; });
    play(t);
    const inf = phase(t, "Alice", "influence", { transfersLeft: 4 });
    runTrace(inf.engine, [["Alice", abilities(inf, name)[0]!]]);
    expect(inf.state.seats[0]!.uncontrolled.map((u) => u.card.id)).toEqual(["mi"]);
    expect(abilities(inf, name)).toEqual([]);
    inf.state.seats[0]!.minions.push(makeMinion("mr", "Alice", { name: "Mithras (G3)", capacity: 11, blood: 2 }));
    const u = phase(inf, "Alice", "unlock", { unlockDone: false });
    runTrace(u.engine, [["Alice", abilities(u, name).find((i) => i.endsWith(":feed:mr"))!]]);
    expect(find(u.state, "mr").blood).toBe(3);
  });
});

describe("Curse of Nitocris — the card left play before its Edge choice resolved (self-play pilot 2026-12-29)", () => {
  it("moves nothing and does not throw; a card still in play does move (control)", async () => {
    const { threeSeatGame: game, testRegistry: reg } = await import("../engine/fixtures.ts");
    const h = reg["Curse of Nitocris"]!;
    const state = game();
    const emitted: unknown[] = [];
    const ops = { state, emit: (e: unknown) => emitted.push(e) } as never;
    const frame = { seat: "Alice", cardName: "Curse of Nitocris", cardId: "gone", key: "curse", params: {} } as never;
    h.applyChoice!(frame, { id: "x", kind: "answerChoice", label: "", params: { to: "Bob" } } as never, ops);
    expect(emitted).toHaveLength(0);
    state.seats[0]!.permanents.push({ card: { id: "here", name: "Curse of Nitocris" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } as never);
    h.applyChoice!({ ...(frame as object), cardId: "here" } as never, { id: "x", kind: "answerChoice", label: "", params: { to: "Bob" } } as never, ops);
    expect(emitted).toHaveLength(1);
  });
});
