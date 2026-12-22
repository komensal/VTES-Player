/**
 * Wave 345 — Big Game (3.159): group G00020 "Action not replaced"
 * (LSJ 20001120, LSJ 20101021), written from the rulings' sentences.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const P3 = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]] as [string, string][];

function bigGame(delayedReplace = true) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.blood = 5;
  state.seats[1]!.minions.find((m) => m.id === "W")!.blood = 5;
  state.seats[0]!.hand = [{ id: "bg", name: "Big Game" }];
  state.seats[0]!.library.unshift({ id: "lib1", name: "Conditioning" });
  const engine = new VtesEngine(state, testRegistry);
  void delayedReplace;
  runTrace(engine, [["Alice", "play:Big Game:basic:V1:W:bg"], ...P3, ...P3]);
  return { state, engine };
}
const hasLib = (s: GameState): boolean => s.seats[0]!.hand.some((c) => c.id === "lib1");
const actionLive = (s: GameState): boolean => s.frames.some((f) => f.kind === "action");

describe("Big Game (100159) — group G00020 'Action not replaced'", () => {
  it("LSJ 20101021: the card is not replaced while the action is live; it is replaced once the action has ended", () => {
    const { state, engine } = bigGame();
    expect(actionLive(state)).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "bg")).toBe(false); // played
    expect(hasLib(state)).toBe(false); // not yet replaced
    for (let i = 0; i < 160 && actionLive(state); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id.startsWith("strike:"))?.id ?? d.options[0]!.id]]);
      if (actionLive(state)) expect(hasLib(state)).toBe(false);
    }
    expect(actionLive(state)).toBe(false);
    expect(hasLib(state)).toBe(true);
  });

  it("LSJ 20001120: when the action is blocked it is not replaced during the combat, only when the action ends", () => {
    const { state, engine } = bigGame();
    let blocked = false;
    let sawCombat = false;
    for (let i = 0; i < 200 && actionLive(state); i++) {
      const d = engine.decision()!;
      const block = d.options.find((o) => o.id.startsWith("block:"));
      if (block && !blocked) {
        blocked = true;
        runTrace(engine, [[d.seat, block.id]]);
        continue;
      }
      if (state.frames.some((f) => f.kind === "combat")) {
        sawCombat = true;
        expect(hasLib(state)).toBe(false);
      }
      runTrace(engine, [[d.seat, d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id.startsWith("strike:"))?.id ?? d.options[0]!.id]]);
    }
    expect(blocked).toBe(true);
    expect(sawCombat).toBe(true);
    expect(hasLib(state)).toBe(true);
  });
});
