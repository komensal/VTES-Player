/** Contracts, Shakar and Blessed Resilience (wave 32). */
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

function phase(t: T, seat: string, name: string): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: false, unlockAbilitiesDone: false });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const rushes = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`act:${name}:`));

describe("Shakar", () => {
  it("lets its Black Hand vampire rush only younger non-Black Hand vampires", () => {
    expect(plays(start("Shakar"))).toEqual([]);
    const t = start("Shakar", (s) => {
      Object.assign(find(s, "V1"), { blackHand: true, capacity: 6 });
      find(s, "M").capacity = 5;
      find(s, "N").capacity = 7;
    });
    play(t);
    const next = phase(t, "Alice", "minion");
    const offered = rushes(next, "Shakar");
    expect(offered.some((i) => i.endsWith(":M"))).toBe(true);
    expect(offered.some((i) => i.endsWith(":N"))).toBe(false);
    find(next.state, "M").blackHand = true;
    expect(rushes(phase(next, "Alice", "minion"), "Shakar").some((i) => i.endsWith(":M"))).toBe(false);
  });
});

describe("Shakar: the Hunt", () => {
  it("needs a Black Hand vampire and lets any of them hunt the target", () => {
    expect(plays(start("Shakar: the Hunt"))).toEqual([]);
    const t = start("Shakar: the Hunt", (s) => void (find(s, "V1").blackHand = true));
    play(t, plays(t).find((i) => i.includes(":M:"))!);
    const next = phase(t, "Alice", "minion");
    expect(rushes(next, "Shakar: the Hunt").some((i) => i.endsWith(":V1:M"))).toBe(true);
  });
});

describe("Hand Contract and Dirty Contract", () => {
  it("Hand Contract grants the rush to the chosen hunter against a rival", () => {
    const t = start("Hand Contract", (s) => void (find(s, "V1").blackHand = true));
    const rival = plays(t).find((i) => i.includes(":M:V1:"))!;
    expect(rival).toBeDefined();
    play(t, rival);
    expect(rushes(phase(t, "Alice", "minion"), "Hand Contract").some((i) => i.endsWith(":V1:M"))).toBe(true);
  });

  it("Dirty Contract needs a Samedi and refuses Giovanni targets", () => {
    const t = start("Dirty Contract", (s) => {
      find(s, "V1").clan = "Samedi";
      find(s, "M").clan = "Giovanni";
    });
    expect(plays(t).some((i) => i.includes(":M:V1:"))).toBe(false);
    play(t, plays(t).find((i) => i.includes(":N:V1:"))!);
    expect(rushes(phase(t, "Alice", "minion"), "Dirty Contract").some((i) => i.endsWith(":V1:N"))).toBe(true);
  });
});

describe("Blessed Resilience", () => {
  const ash = (d: Record<string, "basic" | "superior">) => (s: GameState) => {
    const v = { ...find(s, "V1"), id: "g", name: "Ghost", disciplines: d, attached: [] };
    s.seats[0]!.ashHeap = [{ id: "g", name: "Ghost", crypt: true, burntVampire: v }];
  };

  it("needs both superiors", () => {
    expect(plays(start("Blessed Resilience", ash({ for: "superior", nec: "basic" })))).toEqual([]);
  });

  it("returns the vampire with no blood", () => {
    const t = start("Blessed Resilience", ash({ for: "superior", nec: "superior" }));
    play(t);
    expect(find(t.state, "g").blood).toBe(0);
  });
});
