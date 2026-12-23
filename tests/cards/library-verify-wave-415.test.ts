/**
 * Wave 415 — test-only leftovers: Corruption's Purge (100431) requirement
 * gate, Crematorium (100445) lock cost.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function phase(state: GameState, seat: string, p: "minion" | "unlock" | "discard"): GameState {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = seat;
  tf.phase = p;
  return state;
}

describe("Corruption's Purge (100431) — 'Requires a prince, justicar, or Inner Circle member'", () => {
  function purgeOffered(title: string | undefined): boolean {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title });
    seatOf(state, "Bob").minions.push(makeMinion("M1", "Bob", { clan: "Ministry", blood: 5 }));
    seatOf(state, "Alice").hand.push({ id: "cp", name: "Corruption's Purge" });
    const engine = new VtesEngine(phase(state, "Alice", "minion"), testRegistry);
    return optionIds(engine).some((i) => i.startsWith("play:Corruption's Purge"));
  }

  it("positive control: offered with a prince", () => {
    expect(purgeOffered("prince")).toBe(true);
  });
  it("positive control: offered with a justicar", () => {
    expect(purgeOffered("justicar")).toBe(true);
  });
  it("NEGATIVE: not offered when no minion holds the required title", () => {
    expect(purgeOffered(undefined)).toBe(false);
  });
  it("NEGATIVE: a lesser title (bishop) does not satisfy it", () => {
    expect(purgeOffered("bishop")).toBe(false);
  });
});

describe("Crematorium (100445) — 'Lock during your unlock phase'", () => {
  function setup(locked: boolean): { engine: VtesEngine; state: GameState } {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push({
      card: { id: "cr", name: "Crematorium" },
      locked,
      usedThisPhase: false,
      statics: {},
      tags: ["Crematorium", "location"],
      controller: "Alice",
    });
    Object.assign(find(state, "W"), { inTorpor: true, blood: 0 });
    phase(state, "Carol", "discard"); // next turn — and unlock — is Alice's
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 160; i++) {
      const tf = state.frames[0]!;
      if (tf.kind === "turn" && tf.seat === "Alice") break;
      const dp = engine.decision();
      if (!dp) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    return { state, engine };
  }
  it("positive control: unlocked Crematorium offers the burn", () => {
    const { engine } = setup(false);
    expect(optionIds(engine).some((i) => i.startsWith("ability:Crematorium:cr:burntorpid:W"))).toBe(true);
  });
  it("NEGATIVE: the lock is the cost — after one burn it is locked and a second torpid vampire is not burnable", () => {
    const { engine, state } = setup(false);
    seatOf(state, "Bob").minions.push(makeMinion("W2", "Bob", { blood: 0 }));
    Object.assign(find(state, "W2"), { inTorpor: true, blood: 0 });
    const id = optionIds(engine).find((i) => i.startsWith("ability:Crematorium:cr:burntorpid:"));
    expect(id).toBeDefined();
    engine.choose(id!);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
    expect(optionIds(engine).some((i) => i.includes("burntorpid"))).toBe(false);
    expect(state.seats.flatMap((s) => s.minions).filter((m) => m.inTorpor && m.blood === 0)).toHaveLength(1);
  });
});
