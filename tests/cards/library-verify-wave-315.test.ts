/**
 * Wave 315 — Discipline masters. Official text: "Put this card on a
 * vampire", "+1 level" / "gains 1 level", "+1 capacity" / "one generation
 * older", and "Cannot be put/placed on a vampire with superior <D>".
 * Capacity and generation are the same derived value (rulebook p. 11).
 * rules:lookup has no card-specific or group rulings for these twelve cards.
 */

import { describe, expect, it } from "vitest";
import { capacityOf, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import type { GameState } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const cards = [
  { id: 100342, name: "Chimerstry", code: "chi" },
  { id: 100521, name: "Dementation", code: "dem" },
  { id: 100572, name: "Dominate", code: "dom" },
  { id: 100774, name: "Fortitude", code: "for" },
  { id: 101267, name: "Necromancy", code: "nec" },
  { id: 101310, name: "Obfuscate", code: "obf" },
  { id: 101312, name: "Obtenebration", code: "obt" },
  { id: 101424, name: "Potence", code: "pot" },
  { id: 101480, name: "Presence", code: "pre" },
  { id: 101498, name: "Protean", code: "pro" },
  { id: 101534, name: "Quietus", code: "qui" },
  { id: 101728, name: "Serpentis", code: "ser" },
] as const;

function masterGame(name: string): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("fixture: no turn frame");
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  state.seats[0]!.hand = [{ id: "master", name }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function playMaster(engine: VtesEngine, name: string, target: string): void {
  runTrace(engine, [
    ["Alice", `play:${name}:-:${target}:master`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

describe("wave 315 — Discipline masters", () => {
  it.each(cards)("$id $name targets any vampire, including an opponent's vampire in torpor, but never an ally or superior bearer", ({ name, code }) => {
    const { state, engine } = masterGame(name);
    const opponent = state.seats[1]!.minions[0]!;
    opponent.inTorpor = true;
    opponent.disciplines = {};
    state.seats[0]!.minions.push(
      makeMinion("basic", "Alice", { disciplines: { [code]: "basic" } }),
      makeMinion("superior", "Alice", { disciplines: { [code]: "superior" } }),
      makeAlly("ally", "Alice", 2),
    );

    const options = engine.decision()!.options.map((option) => option.id);
    expect(options).toContain(`play:${name}:-:basic:master`);
    expect(options).toContain(`play:${name}:-:W:master`);
    expect(options).not.toContain(`play:${name}:-:superior:master`);
    expect(options).not.toContain(`play:${name}:-:ally:master`);

    const printedCapacity = opponent.capacity;
    playMaster(engine, name, "W");
    expect(disciplinesOf(opponent)[code]).toBe("basic");
    expect(capacityOf(opponent)).toBe(printedCapacity + 1);
    const attached = opponent.attached.find((entry) => entry.card.id === "master");
    expect(attached?.controller).toBe("Alice");
    expect(attached?.tags).toContain("discipline");
  });

  it.each(cards)("$id $name raises a basic Discipline to superior and increases capacity by exactly one", ({ name, code }) => {
    const { state, engine } = masterGame(name);
    const target = state.seats[0]!.minions[0]!;
    target.disciplines = { [code]: "basic" };
    const oldCapacity = capacityOf(target);

    playMaster(engine, name, "V1");
    expect(disciplinesOf(target)[code]).toBe("superior");
    expect(capacityOf(target)).toBe(oldCapacity + 1);
  });
});
