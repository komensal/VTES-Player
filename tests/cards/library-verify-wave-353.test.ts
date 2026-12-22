import { describe, expect, it } from "vitest";
import { testRegistry } from "../engine/fixtures.ts";

// Wave 353: Mariel St. John (G4) prints only "Sabbat." — nothing to implement.
describe("Mariel St. John (G4) prints only 'Sabbat.'", () => {
  it("has no printed bonuses, tags or abilities (positive control: Hardestadt has them)", () => {
    const mariel = testRegistry["Mariel St. John (G4)"]!.cryptEntry!();
    const s = mariel.statics as Record<string, unknown>;
    for (const k of ["bleed", "strength", "stealth", "intercept", "pressPerCombat", "maneuverPerCombat", "conditional", "playCostMod", "forceTitleContestYield"]) {
      expect(s[k], k).toBeUndefined();
    }
    expect(mariel.tags ?? []).toEqual([]);
    const control = testRegistry["Hardestadt (G4)"]!.cryptEntry!();
    expect((control.statics as Record<string, unknown>).strength).toBe(2);
  });
});
