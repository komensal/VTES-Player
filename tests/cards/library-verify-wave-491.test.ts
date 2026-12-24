/**
 * Wave 491 — Form of the Ghost (100772), Fortschritt Library (100775),
 * Fortune Teller (100776): negative space and positive controls for cards
 * whose specs already matched the print. None has a ruling entry
 * (`npm run rules:lookup` lists none) — nothing to name.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function enterCombat(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function ghostCombat(pro: "basic" | "superior"): VtesEngine {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 4, capacity: 4, disciplines: { pro } });
  state.seats[1]!.minions.find((x) => x.id === "M")!.blood = 4;
  state.seats[0]!.hand.push({ id: "pos1", name: "Form of the Ghost" });
  const engine = new VtesEngine(state, testRegistry);
  enterCombat(engine);
  return engine;
}

function optionIds(engine: VtesEngine, steps = 16): string[] {
  const seen: string[] = [];
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp) break;
    for (const o of dp.options) seen.push(o.id);
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id.startsWith("strike:"));
    if (!pick) break;
    engine.choose(pick.id);
  }
  return seen;
}

describe("Form of the Ghost (100772) — [pro] Maneuver. [PRO] Press.", () => {
  it("basic [pro]: the maneuver is offered, the superior press never is", () => {
    const seen = optionIds(ghostCombat("basic"));
    expect(seen.some((i) => i.startsWith("play:Form of the Ghost:basic"))).toBe(true);
    expect(seen.some((i) => i.startsWith("play:Form of the Ghost:superior"))).toBe(false);
  });
  it("superior [PRO]: the press mode IS offered (positive control)", () => {
    const seen = optionIds(ghostCombat("superior"));
    expect(seen.some((i) => i.startsWith("play:Form of the Ghost:superior"))).toBe(true);
  });
  it("without Protean neither mode is offered", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 4, capacity: 4, disciplines: {} });
    state.seats[0]!.hand.push({ id: "pos1", name: "Form of the Ghost" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    const seen = optionIds(engine);
    expect(seen.some((i) => i.startsWith("play:Form of the Ghost"))).toBe(false);
  });
});

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function employ(state: GameState, minionId: string): void {
  const h = testRegistry["Fortune Teller"]!;
  const e: PermanentInPlay = {
    card: { id: "ft", name: "Fortune Teller" },
    locked: false,
    usedThisPhase: false,
    life: 1,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
  find(state, minionId).attached.push(e);
}

const PEEK = "ability:Fortune Teller:ft:peek";
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

describe("Fortune Teller (100776) — only during your minion phase, only with a card to see", () => {
  it("positive control: offered in Alice's minion phase when her prey holds a card", () => {
    const state = threeSeatGame();
    employ(state, "V1");
    expect(ids(new VtesEngine(state, testRegistry))).toContain(PEEK);
  });
  it("not offered in the master phase", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("turn frame");
    tf.phase = "master";
    employ(state, "V1");
    expect(ids(new VtesEngine(state, testRegistry))).not.toContain(PEEK);
  });
  it("not offered when the prey's hand is empty", () => {
    const state = threeSeatGame();
    state.seats[1]!.hand = [];
    employ(state, "V1");
    expect(ids(new VtesEngine(state, testRegistry))).not.toContain(PEEK);
  });
  it("a random pick among several cards is deterministic for the seed", () => {
    const run = (): string[] | undefined => {
      const state = threeSeatGame();
      state.seats[1]!.hand = [
        { id: "a", name: "Conditioning" },
        { id: "b", name: "Conditioning" },
        { id: "c", name: "Conditioning" },
      ];
      employ(state, "V1");
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", PEEK]]);
      return engine.state.knowledge?.["Alice"];
    };
    const first = run();
    expect(first).toHaveLength(1);
    expect(run()).toEqual(first);
  });
});
