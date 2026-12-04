import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Ambrosius, The Ferryman";

function game() {
  const state = threeSeatGame();
  const stats = testRegistry[NAME]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id: "amb", name: NAME },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const ally = makeAlly("amb", "Alice", 2, { name: NAME, attached: [self] });
  state.seats[0]!.minions.push(ally);
  state.seats[0]!.ashHeap = [{ id: "raven", name: "Raven Spy" }];
  return { state, ally, engine: new VtesEngine(state, testRegistry) };
}

function unlock(state: GameState, engine: VtesEngine, _turnNumber: number): void {
  for (let i = 0; i < 6; i++) {
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.phase = "discard";
    engine.choose("pass");
    const current = state.frames[0]!;
    if (current.kind === "turn" && current.seat === "Alice" && current.phase === "unlock") break;
  }
}

describe("Ambrosius, The Ferryman (100044)", () => {
  it("retrieves a retainer with 3 pathos, burns one per unlock and removes it at zero", () => {
    const { state, engine } = game();
    engine.choose("act:Ambrosius, The Ferryman:amb:retrieve:raven:V1");
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const bearer = state.seats[0]!.minions[0]!;
    const raven = bearer.attached.find((entry) => entry.card.id === "raven")!;
    expect(raven.counters).toBe(3);
    expect(raven.statics.pathos).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "raven")).toBe(false);
    const turn = state.frames[0]!;
    if (turn.kind === "turn") {
      turn.unlockDone = false;
      turn.unlockAbilitiesDone = false;
    }
    unlock(state, engine, 2);
    expect(raven.counters).toBe(2);
    unlock(state, engine, 3);
    expect(raven.counters).toBe(1);
    unlock(state, engine, 4);
    expect(bearer.attached.some((entry) => entry.card.id === "raven")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "PermanentBurned" && event.cardId === "raven" && event.removed)).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((card) => card.id === "raven")).toBe(false);
  });

  it("is immune to non-aggravated damage, including environmental, but not aggravated", () => {
    const { ally, engine } = game();
    engine.applyEnvironmentalDamage(ally.id, 2, false);
    expect(ally.blood).toBe(2);
    engine.applyEnvironmentalDamage(ally.id, 1, true);
    expect(ally.blood).toBe(1);
    expect(ally.inTorpor).toBe(false);
  });
});
