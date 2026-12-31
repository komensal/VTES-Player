/**
 * Two hand-rolled cards that printed Disciplines but answered none to `requiresDisciplines`, so every "card
 * requiring X" reader (Powder of Rigidity's ban, Gift of Proteus's store, cost modifiers, ash-heap plays) saw
 * them as Discipline-less (audit 2026-12-30).
 *
 * Hide the Mind: "[obf] [COMBAT] Cancel a combat card requiring Auspex… / [OBF] [ACTION MODIFIER] Cancel a
 * reaction card requiring Auspex…" — it requires Obfuscate.
 * The Platinum Protocol: "More than one Discipline can be used to play this card." [obf] [pre] [pro] — "In the
 * hand, library, or ash heap, the card is considered to require any and/or all Disciplines listed on it"
 * [LSJ 20011204-3] [PIB 20130704].
 */
import { describe, expect, it } from "vitest";
import { cardRequiresDiscipline } from "../../src/engine/derived.ts";
import { testRegistry } from "../engine/fixtures.ts";

describe("bespoke cards answer the Disciplines they print", () => {
  it("Hide the Mind requires Obfuscate, in both modes, and nothing else", () => {
    const h = testRegistry["Hide the Mind"]!;
    expect(h.requiresDisciplines?.("basic")).toEqual(["obf"]);
    expect(h.requiresDisciplines?.("superior")).toEqual(["obf"]);
    expect(cardRequiresDiscipline(testRegistry, "Hide the Mind", ["obf"])).toBe(true);
    // Negative space: it CANCELS cards requiring Auspex; it does not require Auspex.
    expect(cardRequiresDiscipline(testRegistry, "Hide the Mind", ["aus"])).toBe(false);
  });

  it("The Platinum Protocol requires each of obf, pre and pro, and no other Discipline", () => {
    for (const d of ["obf", "pre", "pro"]) {
      expect(cardRequiresDiscipline(testRegistry, "The Platinum Protocol", [d]), d).toBe(true);
    }
    for (const d of ["dom", "aus", "cel", "pot"]) {
      expect(cardRequiresDiscipline(testRegistry, "The Platinum Protocol", [d]), d).toBe(false);
    }
  });

  it("CONTROL: a card with no Discipline still answers none", () => {
    expect(cardRequiresDiscipline(testRegistry, "Govern the Unaligned", ["dom"])).toBe(true);
    expect(cardRequiresDiscipline(testRegistry, "Blood Doll", ["dom", "obf", "pre", "pro"])).toBe(false);
  });
});
