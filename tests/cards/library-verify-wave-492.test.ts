/**
 * Wave 492 — Founders of the Ebony Kingdom (100780).
 *
 * "+1 stealth action. Put this card on a younger Laibon in your uncontrolled
 * region and move 4 blood from the blood bank to that vampire. (This card
 * remains in play.) A vampire may have only one Founders of the Ebony
 * Kingdom. Burn this card if the vampire leaves the uncontrolled region."
 * `npm run rules:lookup` lists no ruling for the card — nothing to name.
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Founders of the Ebony Kingdom";

function game(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { clan: "Guruhi", sect: "laibon", blood: 5, capacity: 6 });
  state.seats[0]!.hand = [{ id: "fk", name: NAME }];
  state.seats[0]!.uncontrolled = [
    { card: makeMinion("U1", "Alice", { sect: "laibon", capacity: 3 }), counters: 0 },
    { card: makeMinion("U2", "Alice", { sect: "laibon", capacity: 9 }), counters: 0 }, // older
    { card: makeMinion("U3", "Alice", { sect: "camarilla", capacity: 2 }), counters: 0 }, // not a Laibon
  ];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function playIds(engine: VtesEngine): string[] {
  return (engine.decision()?.options ?? []).map((o) => o.id).filter((i) => i.startsWith(`play:${NAME}`));
}

function resolveUnblocked(engine: VtesEngine, play: string): void {
  runTrace(engine, [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolve
  ]);
}

describe("Founders of the Ebony Kingdom (100780)", () => {
  it("offers only a younger Laibon of the acting Methuselah's uncontrolled region", () => {
    const { engine } = game();
    const ids = playIds(engine);
    expect(ids.some((i) => i.includes(":U1:"))).toBe(true); // positive control
    expect(ids.some((i) => i.includes(":U2:"))).toBe(false); // older
    expect(ids.some((i) => i.includes(":U3:"))).toBe(false); // not a Laibon
    expect(ids.some((i) => i.includes(":V1:V1:"))).toBe(false); // not a controlled minion
  });

  it("a clan icon is a requirement: a non-Guruhi vampire is not offered the card", () => {
    const { state, engine } = game();
    state.seats[0]!.minions[0]!.clan = "Toreador";
    expect(playIds(engine)).toHaveLength(0);
  });

  it("is not offered with no Laibon in the uncontrolled region", () => {
    const { state, engine } = game();
    state.seats[0]!.uncontrolled = [state.seats[0]!.uncontrolled[2]!];
    expect(playIds(engine)).toHaveLength(0);
  });

  it("on success: card stays on the Laibon, who gains 4 blood from the bank", () => {
    const { state, engine } = game();
    const play = playIds(engine).find((i) => i.includes(":U1:"))!;
    resolveUnblocked(engine, play);
    const u = state.seats[0]!.uncontrolled.find((x) => x.card.id === "U1")!;
    expect(u.counters).toBe(4);
    expect((u.card.attached ?? []).map((p) => p.card.name)).toEqual([NAME]);
    expect(state.seats[0]!.uncontrolled.find((x) => x.card.id === "U2")!.counters).toBe(0);
  });

  it("a vampire may have only one: not offered on a bearer already holding it", () => {
    const { state } = game();
    state.seats[0]!.uncontrolled.push({
      card: makeMinion("U4", "Alice", { sect: "laibon", capacity: 4 }),
      counters: 0,
    });
    const u1 = state.seats[0]!.uncontrolled.find((x) => x.card.id === "U1")!;
    (u1.card.attached ??= []).push({
      card: { id: "old", name: NAME },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [NAME],
    });
    const engine = new VtesEngine(state, testRegistry);
    const ids = playIds(engine);
    expect(ids.some((i) => i.includes(":U4:"))).toBe(true); // positive control
    expect(ids.some((i) => i.includes(":U1:"))).toBe(false);
  });

  it("burned when the Laibon leaves the uncontrolled region", () => {
    const { state, engine } = game();
    const play = playIds(engine).find((i) => i.includes(":U1:"))!;
    resolveUnblocked(engine, play);
    const u = state.seats[0]!.uncontrolled.find((x) => x.card.id === "U1")!;
    expect((u.card.attached ?? []).length).toBe(1);
    engine.moveUncontrolledToReady("Alice", "U1", false, true);
    const arrived = state.seats[0]!.minions.find((m) => m.id === "U1")!;
    expect(arrived.attached.some((p) => p.card.name === NAME)).toBe(false);
    expect(arrived.blood).toBe(3); // 4 counters capped at capacity 3
  });

  it("control: the card stays while the Laibon remains uncontrolled", () => {
    const { state, engine } = game();
    const play = playIds(engine).find((i) => i.includes(":U1:"))!;
    resolveUnblocked(engine, play);
    const u = state.seats[0]!.uncontrolled.find((x) => x.card.id === "U1")!;
    expect((u.card.attached ?? []).some((p) => p.card.name === NAME)).toBe(true);
  });
});
