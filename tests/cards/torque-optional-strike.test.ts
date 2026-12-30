/**
 * An optional limited additional strike holds no limited slot until it is used (owner report 2026-12-30: Torque
 * blocking could not play Dust Up [cel], only [pot]).
 *
 * Torque (G7): "Torque gets 1 optional additional strike (limited) each combat." Rulebook, "Limited": "a minion
 * cannot USE more than one card or effect (a source) to gain additional strikes per round of combat". Dust Up
 * [cel]: "Strike: dodge, with 1 additional strike (limited)" — and that strike is not optional [ANK 20220204], so
 * the card is unplayable once a limited source has been used. Torque's strike is optional: until it is used,
 * Dust Up takes its place.
 */
import { describe, expect, it } from "vitest";
import { combatOf, fight, give, until } from "./new-sets-helpers.ts";

/** Torque blocking (Bob's side), an Anarch with Celerity holding Dust Up, at his first strike choice. */
function torqueAtStrike() {
  const f = fight((_a, b, s) => {
    give(b, "Torque (G7)");
    Object.assign(b, { sect: "anarch", disciplines: { cel: "superior", pot: "superior" } });
    s.seats[1]!.hand = [{ id: "du1", name: "Dust Up" }];
  });
  const dp = until(f.engine, (d) => d.seat === "Bob" && d.window === "combat.chooseStrike");
  return { ...f, dp };
}

describe("Torque's optional limited strike gives way to a limited strike card", () => {
  it("Dust Up [cel] is offered to Torque in the first strike choice", () => {
    const { dp, cf } = torqueAtStrike();
    expect(dp, "Torque reaches his strike choice").not.toBeNull();
    // Torque's strike is granted...
    expect(cf.additionalStrikes.opposing).toBe(1);
    // ...but the slot is free, so the dodge-with-a-strike mode is there, beside [pot].
    const ids = dp!.options.map((o) => o.id);
    expect(ids.some((id) => id.startsWith("play:Dust Up:basic:") && id.includes(":cel"))).toBe(true);
    expect(ids.some((id) => id.startsWith("play:Dust Up:basic:") && id.includes(":pot"))).toBe(true);
  });

  it("playing it replaces Torque's strike: one additional strike in all, not two", () => {
    const { dp, engine, state } = torqueAtStrike();
    const cel = dp!.options.find((o) => o.id.startsWith("play:Dust Up:basic:") && o.id.includes(":cel"))!;
    engine.choose(cel.id);
    // Drive to the additional sub-round and count Torque's strikes this round.
    for (let i = 0; i < 80 && combatOf(state) && combatOf(state)!.strikeRound !== "additional"; i++) {
      const d = engine.decision()!;
      engine.choose((d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "strike:hand") ?? d.options[0]!).id);
    }
    const cf = combatOf(state)!;
    expect(cf.strikeRound).toBe("additional");
    expect(cf.additionalStrikes.opposing).toBe(1);
    expect(cf.usedLimitedAddl.opposing).toBe(true);
    // The optional flag went with Torque's strike: this one is Dust Up's, which cannot be declined.
    expect(cf.optionalAdditionalStrike?.opposing ?? false).toBe(false);
  });

  it("CONTROL: without Dust Up, Torque's own strike is still his, and still optional, in the additional sub-round", () => {
    const f = fight((_a, b, s) => {
      give(b, "Torque (G7)");
      Object.assign(b, { sect: "anarch", disciplines: { cel: "superior", pot: "superior" } });
      s.seats[1]!.hand = [];
    });
    const d = until(f.engine, (x) => x.seat === "Bob" && x.window === "combat.chooseStrike" && combatOf(f.state)?.strikeRound === "additional");
    expect(d, "Torque strikes again in the additional sub-round").not.toBeNull();
    expect(d!.options.some((o) => o.id === "strike:decline")).toBe(true);
    expect(combatOf(f.state)!.usedLimitedAddl.opposing).toBe(true);
  });
});
