/**
 * Wave 218 — Gehenna events, group ruling G00009 (PIB 20121031):
 * "Require Gehenna" is checked only when the card is PLAYED.
 *   Becoming of Ennoia (100148), Conquest of Humanity (100409)
 * plus Blood Trade LSJ 20040531-2 (in blood-and-gear.test.ts).
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function entry(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h?.permanentStatics ?? {},
    tags: h?.permanentTags ?? [],
  };
}
function atUnlock(state: GameState): VtesEngine {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") {
    tf.phase = "unlock";
    tf.unlockDone = false;
  }
  return new VtesEngine(state, testRegistry);
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

describe("Becoming of Ennoia (100148)", () => {
  it("PIB 20121031: the Gehenna requirement is checked only when played — it still bites with no other Gehenna in play", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(entry("be", "Becoming of Ennoia")); // alone in play
    const opts = ids(atUnlock(state));
    expect(opts).toContain("choice:Becoming of Ennoia:be:gehennaPickVampire:V1");
  });
  it("PIB 20121031: the requirement IS checked at play (negative control)", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "ev", name: "Becoming of Ennoia" });
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") {
      tf.phase = "discard";
      tf.discardActionsLeft = 1;
    }
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.includes("Becoming"))).toBe(false);
  });
});

describe("Conquest of Humanity (100409)", () => {
  it("PIB 20121031: the requirement is checked only when played — it still fires with no other Gehenna in play", () => {
    const state = threeSeatGame();
    state.seats[2]!.permanents.push(entry("cq", "Conquest of Humanity")); // alone
    state.seats[1]!.permanents.push(entry("loc", "Therbold Realty"));
    const engine = atUnlock(state);
    runTrace(engine, [
      ["Alice", "choice:Conquest of Humanity:cq:gehennaPickLocation:loc"],
      ["Bob", "choice:Conquest of Humanity:cq:gehennaRansom:burn"],
    ]);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "loc")).toBe(false);
  });
});
