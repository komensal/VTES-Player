/**
 * Wave 184 — Unlicensed Taxicab's "if blocked by a prince or archbishop, burn"
 * against group ruling G00105 ("if blocked" effects are applied, ordered by
 * the acting Methuselah, before any other card or effect can be used).
 * The other "if blocked" effect here is Rebel on the blocker (gains 1 blood
 * "before block resolution"): both land at the block declaration, before any
 * decision of any seat and before the combat that the block opens.
 *
 * // G00105 ordering by the acting Methuselah: not applicable as a choice — the
 * //   effects here (a burn of the Taxicab, Rebel's blood gain) do not change
 * //   each other's outcome, so every order gives the same state; what the
 * //   ruling fixes (all applied before any other card or effect) is asserted.
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function entry(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`${name} is not in the registry`);
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
}
const taxi = (s: GameState) => s.seats[0]!.minions[0]!.attached.some((p) => p.card.id === "tx");

function game(title: "prince" | "archbishop" | null) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.attached.push(entry("tx", "Unlicensed Taxicab"));
  state.seats[0]!.minions[0]!.title = "primogen"; // Rebel fires on a titled actor
  const w = state.seats[1]!.minions.find((m) => m.id === "W")!;
  w.title = title;
  w.blood = 2;
  w.attached.push(entry("rb", "Rebel"));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function toBlock(t: ReturnType<typeof game>, kind: string, blocker = "block:W"): number {
  runTrace(t.engine, [["Alice", kind]]);
  for (let i = 0; i < 20; i++) {
    const dp = t.engine.decision();
    if (!dp) throw new Error("no decision before the block");
    const block = dp.options.find((o) => o.id === blocker);
    if (block) {
      const mark = t.state.eventLog.length;
      t.engine.choose(block.id);
      return mark;
    }
    t.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  throw new Error("block never offered");
}

describe("Unlicensed Taxicab — G00105 if-blocked ordering", () => {
  it("G00105: blocked by a prince, the burn is applied at the block, before any decision and before combat", () => {
    const t = game("prince");
    const mark = toBlock(t, "bleed:V1");
    const types = t.state.eventLog.slice(mark).map((e) => e.type);
    expect(taxi(t.state)).toBe(false);
    // Rebel's "before block resolution" blood is the other if-blocked effect
    // and it landed as well, in the same step.
    expect(t.state.seats[1]!.minions.find((m) => m.id === "W")!.blood).toBe(3);
    const burn = types.indexOf("PermanentBurned");
    expect(burn).toBeGreaterThan(-1);
    expect(types.indexOf("BlockDeclared")).toBeLessThan(burn);
    const began = types.indexOf("CombatBegan");
    if (began > -1) expect(burn).toBeLessThan(began);
  });
  it("blocked by an archbishop burns it during ANY action (a bleed here)", () => {
    const t = game("archbishop");
    toBlock(t, "bleed:V1");
    expect(taxi(t.state)).toBe(false);
  });
  it("NEGATIVE: blocked by an untitled vampire, the Taxicab stays", () => {
    const t = game(null);
    toBlock(t, "bleed:V1");
    expect(taxi(t.state)).toBe(true);
  });
  it("NEGATIVE: a block of a different minion does not burn it", () => {
    const t = game("prince");
    t.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    // the Taxicab rides on V1; only V1 being blocked burns it
    toBlock(t, "bleed:V2");
    expect(taxi(t.state)).toBe(true);
  });
});
