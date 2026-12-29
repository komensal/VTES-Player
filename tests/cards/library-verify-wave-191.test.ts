/**
 * Wave 191 — Anarch family: The Anarch Free Press 3.52, Anarch Railroad
 * 3.54, Anarch Revolt 3.55, Anarch Troublemaker 3.58.
 *
 * Ruling ids are the first words of the test names.
 */

import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const loc = (id: string, name: string): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"],
});
const find = (state: GameState, id: string) => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

const toBlockAttempt: Array<[string, string]> = [
  ["Alice", "hunt:V1"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"],
  ["Bob", "block:M"],
];

function unlockPhase(state: GameState, seat: string): Record<string, number> {
  const before = Object.fromEntries(state.seats.map((s) => [s.id, s.pool]));
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.unlockDone = false;
  new VtesEngine(state, testRegistry).decision();
  return Object.fromEntries(state.seats.map((s) => [s.id, (before[s.id] ?? 0) - s.pool]));
}

describe("The Anarch Free Press (100052) — intercept and hunt clauses", () => {
  it("lock: +1 intercept for an Anarch you control, and it locks the card", () => {
    const state = threeSeatGame();
    const bob = state.seats[1]!;
    find(state, "M").sect = "anarch";
    bob.permanents.push(loc("afp", "The Anarch Free Press"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [...toBlockAttempt, ["Alice", "pass"]]);
    const opt = ids(engine).find((i) => i.startsWith("ability:The Anarch Free Press"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Bob", opt!]]);
    expect(bob.permanents[0]!.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "InterceptModified" || e.type === "BlockSucceeded")).toBe(true);
  });

  it("lock: not offered for a non-Anarch blocker (negative)", () => {
    const state = threeSeatGame();
    find(state, "M").sect = "camarilla";
    state.seats[1]!.permanents.push(loc("afp", "The Anarch Free Press"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [...toBlockAttempt, ["Alice", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:The Anarch Free Press"))).toBe(false);
  });

  it("lock: 'an Anarch you control' — not offered to help another Methuselah's Anarch (negative)", () => {
    const state = threeSeatGame();
    find(state, "M").sect = "anarch"; // Bob's Anarch blocks
    state.seats[2]!.permanents.push(loc("afp", "The Anarch Free Press")); // Carol's card
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [...toBlockAttempt, ["Alice", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:The Anarch Free Press"))).toBe(false);
  });

  it("LSJ 20050720-2: a hunt that gains no blood is not successful, so no hunt clause", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    const v = alice.minions[0]!;
    // A full vampire's hunt still succeeds (docs/hunt-success-design.md §1);
    // a disease counter is what stops the hunter gaining blood at all.
    Object.assign(v, { sect: "anarch", capacity: 3, blood: 1, counters: { disease: 1 } });
    alice.permanents.push(loc("afp", "The Anarch Free Press"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(v.blood).toBe(1);
    expect(ids(engine).some((i) => i.startsWith("choice:The Anarch Free Press"))).toBe(false);
    expect(alice.permanents[0]!.locked).toBe(false);
  });

  it("ANK 20220317: using it for the hunt bonus is not an action requiring an Anarch", () => {
    // "Requires an Anarch" is read from the announced action's cardSects
    // (derived.ts actionRequiresSect). The hunt, with the card in play and
    // an Anarch hunting, must not carry the Anarch requirement.
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.sect = "anarch";
    alice.permanents.push(loc("afp", "The Anarch Free Press"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "hunt:V1"]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action frame");
    expect(af.actionKind).toBe("hunt");
    expect((af as { cardSects?: string[] }).cardSects ?? []).not.toContain("anarch");
  });
});

describe("Anarch Railroad (100054) — +1 stealth", () => {
  function game(sect: string) {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.sect = sect as never;
    state.seats[0]!.permanents.push(loc("rr", "Anarch Railroad"));
    // Bob's KRCG News Radio gives M +1 intercept, so the hunt's stealth is 'needed' (p. 26).
    state.seats[1]!.permanents.push(loc("krcg", "KRCG News Radio"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function boost(engine: VtesEngine): void {
    runTrace(engine, [...toBlockAttempt, ["Alice", "pass"]]);
    const k = ids(engine).find((i) => i.startsWith("ability:KRCG") && !i.endsWith(":other"));
    if (!k) throw new Error("KRCG boost not offered");
    runTrace(engine, [["Bob", k]]);
  }

  it("lock: gives an Anarch +1 stealth against a live block attempt", () => {
    const { state, engine } = game("anarch");
    boost(engine);
    const opt = ids(engine).find((i) => i.startsWith("ability:Anarch Railroad"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    expect(
      state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Anarch Railroad"),
    ).toBe(true);
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "rr")!.locked).toBe(true);
  });

  it("lock: not offered for a non-Anarch (negative)", () => {
    const { engine } = game("camarilla");
    boost(engine);
    expect(ids(engine).some((i) => i.startsWith("ability:Anarch Railroad"))).toBe(false);
  });
});

describe("Anarch Revolt (100055) — rulings", () => {
  const inPlay = (id: string): PermanentInPlay => ({
    card: { id, name: "Anarch Revolt" }, locked: false, usedThisPhase: false, statics: {}, tags: ["Anarch Revolt"],
  });

  it("LSJ 19980225: the cost is cumulative with multiple copies in play", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("ar1"), inPlay("ar2"));
    expect(unlockPhase(state, "Carol")["Carol"]).toBe(2);
  });

  it("two copies at 1 pool burn the last pool and oust; the pool never goes below 0 (self-play gen-11)", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("ar1"), inPlay("ar2"));
    const carol = state.seats.find((s) => s.id === "Carol")!;
    carol.pool = 1;
    expect(unlockPhase(state, "Carol")["Carol"]).toBe(1);
    expect(carol.pool).toBe(0);
    expect(state.seats.every((s) => s.pool >= 0)).toBe(true);
  });

  it("LSJ 19980225: a single copy still costs exactly 1 (negative)", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("ar1"));
    expect(unlockPhase(state, "Carol")["Carol"]).toBe(1);
  });

  function heldUnlock(state: GameState): VtesEngine {
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.seat = "Bob";
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.edgeDone = false;
    tf.unlockAbilitiesDone = false;
    state.edge = "Bob"; // keep the phase open so the early state is observable
    return new VtesEngine(state, testRegistry);
  }

  function finishUnlock(engine: VtesEngine, state: GameState): void {
    for (let i = 0; i < 12; i++) {
      const tf = state.frames[0]!;
      if (tf.kind !== "turn" || tf.phase !== "unlock") return;
      const dp = engine.decision();
      if (!dp) return;
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) throw new Error(`no pass in ${dp.window}`);
      engine.choose(pass.id);
    }
    throw new Error("unlock did not finish");
  }

  it("LSJ 20080106: no ready Anarch at the END of the unlock phase burns 1 even if one was ready earlier", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("ar1"));
    Object.assign(find(state, "W"), { sect: "anarch", inTorpor: false });
    const before = state.seats[1]!.pool;
    const engine = heldUnlock(state);
    expect(engine.decision()!.window).toBe("turn.unlock");
    expect(state.seats[1]!.pool).toBe(before); // not at the START of the phase
    find(state, "W").inTorpor = true; // lost before the end-of-phase read
    finishUnlock(engine, state);
    expect(state.seats[1]!.pool).toBe(before - 1);
  });

  it("LSJ 20080106: gaining a ready Anarch before the end prevents the burn (negative)", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("ar1"));
    find(state, "W").sect = "camarilla";
    const before = state.seats[1]!.pool;
    const engine = heldUnlock(state);
    expect(engine.decision()!.window).toBe("turn.unlock");
    expect(state.seats[1]!.pool).toBe(before);
    Object.assign(find(state, "W"), { sect: "anarch", inTorpor: false });
    finishUnlock(engine, state);
    expect(state.seats[1]!.pool).toBe(before);
  });
});

describe("Anarch Troublemaker (100058) — rulings", () => {
  function setup() {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("turn fixture");
    turn.phase = "unlock";
    turn.unlockAbilitiesDone = false;
    turn.unlockDone = false;
    state.seats[0]!.permanents.push({
      card: { id: "trouble", name: "Anarch Troublemaker" },
      locked: false, usedThisPhase: false, statics: {}, tags: [],
    });
    state.seats[1]!.minions = [
      makeMinion("locked", "Bob", { locked: true }),
      makeMinion("ready", "Bob"),
    ];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("PIB 20121031: can lock a vampire that is already locked", () => {
    const { state, engine } = setup();
    expect(ids(engine)).toContain("ability:Anarch Troublemaker:trouble:lock:locked");
    engine.choose("ability:Anarch Troublemaker:trouble:lock:locked");
    expect(state.seats[1]!.minions.find((m) => m.id === "locked")!.locked).toBe(true);
    // The card was still handed to the prey: the lock was a legal choice.
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "trouble")).toBe(true);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "trouble")).toBe(false);
  });

  it("locks up to two: three vampires cannot be chosen (negative)", () => {
    const { state } = setup();
    state.seats[1]!.minions.push(makeMinion("third", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.split(":lock:")[1]?.split(":").length === 3)).toBe(false);
    expect(ids(engine).some((i) => i.split(":lock:")[1]?.split(":").length === 2)).toBe(true);
  });
});
