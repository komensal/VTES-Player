/**
 * Secrets of New York / Brazil, wave 1 — flat traits, the per-combat credits
 * and the aggravated-only prevent. Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import { combatStrikeStrength, handSizeOf } from "../../src/engine/index.ts";
import registry from "../../src/cards/registry.json";
import type { CardRegistry } from "../../src/cards/types.ts";
import { combatOf, fight, give, ids, inWindow, step, until } from "./new-sets-helpers.ts";

describe("flat traits", () => {
  it("Luana do Lago: +1 hand size, and only while she is in play", () => {
    const { state } = fight(() => {});
    const base = handSizeOf(state, "Alice");
    const withLuana = fight((a) => give(a, "Luana do Lago (G7)"));
    expect(handSizeOf(withLuana.state, "Alice")).toBe(base + 1);
    expect(handSizeOf(withLuana.state, "Bob")).toBe(handSizeOf(state, "Bob"));
  });

  it.each(["Rey, o Mentor (G6)", "Tereza Rossi (G6)"])("%s: +1 strength", (name) => {
    const plain = fight(() => {});
    const strong = fight((a) => give(a, name));
    expect(combatStrikeStrength(strong.state, strong.cf, "acting")).toBe(combatStrikeStrength(plain.state, plain.cf, "acting") + 1);
    expect(combatStrikeStrength(strong.state, strong.cf, "opposing")).toBe(combatStrikeStrength(plain.state, plain.cf, "opposing"));
  });
});

describe("Maria Quitéria — 1 optional additional strike (limited) each combat", () => {
  it("grants exactly one optional additional strike, to her side only", () => {
    const { cf } = fight((a) => give(a, "Maria Quitéria (G6)"));
    expect(cf.additionalStrikes.acting).toBe(1);
    expect(cf.optionalAdditionalStrike?.acting).toBe(true);
    expect(cf.additionalStrikes.opposing).toBe(0);
  });
  it("grants it when she blocks, too", () => {
    const { cf } = fight((_a, b) => give(b, "Maria Quitéria (G6)"));
    expect(cf.additionalStrikes.opposing).toBe(1);
    expect(cf.additionalStrikes.acting).toBe(0);
  });
  it("a vampire without her gets nothing", () => {
    const { cf } = fight(() => {});
    expect(cf.additionalStrikes).toEqual({ acting: 0, opposing: 0 });
  });
});

describe("Tharmas — once each combat, burn 1 blood for 1 optional maneuver", () => {
  it("offers it at the range step, takes the blood, grants the credit, once", () => {
    const { engine, a, state } = fight((x) => give(x, "Tharmas (G6)"));
    const dp = until(engine, inWindow("Alice", "combat.range"))!;
    const offer = ids(dp).find((i) => i.endsWith(":paid:0"))!;
    expect(offer).toBeDefined();
    const before = a.blood;
    step(engine, offer);
    expect(a.blood).toBe(before - 1);
    expect(combatOf(state)!.maneuverCredits.acting).toBe(1);
    expect(ids(engine.decision()!)).not.toContain(offer);
  });
  it("is not offered with no blood to burn, or for the other side", () => {
    const empty = fight((x) => give(x, "Tharmas (G6)"));
    empty.a.blood = 0;
    expect(ids(until(empty.engine, inWindow("Alice", "combat.range"))!).some((i) => i.endsWith(":paid:0"))).toBe(false);
    const other = fight((_x, y) => give(y, "Tharmas (G6)"));
    const dp = until(other.engine, inWindow("Alice", "combat.range"));
    expect(dp === null || !ids(dp).some((i) => i.endsWith(":paid:0"))).toBe(true);
  });
});

describe("O Encourado — can prevent 1 aggravated damage each round", () => {
  function atDamage(aggravated: boolean) {
    const f = fight((a, b) => { give(b, "O Encourado (G7)"); a.strength = 2; b.strength = 0; });
    const cf = combatOf(f.state)!;
    if (aggravated) cf.handStrikesAggravated.acting = true;
    until(f.engine, () => {
      const c = combatOf(f.state);
      return c?.step === "damageResolution" && c.pendingDamage[0]?.minion === f.b.id;
    });
    return { ...f, damage: combatOf(f.state)!.pendingDamage[0]! };
  }
  it("offers the prevent against aggravated damage, and it removes 1", () => {
    const { engine, b, damage } = atDamage(true);
    expect(damage.aggravated).toBe(true);
    const offer = `ability:O Encourado (G7):${b.id}:preventSelf`;
    expect(ids(engine.decision()!)).toContain(offer);
    const amount = damage.amount;
    step(engine, offer);
    expect(engine.state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === b.id && e.amount === 1)).toBe(true);
    void amount;
  });
  it("does not offer it against non-aggravated damage (negative space)", () => {
    const { engine, b, damage } = atDamage(false);
    expect(damage.aggravated).toBeFalsy();
    expect(ids(engine.decision()!)).not.toContain(`ability:O Encourado (G7):${b.id}:preventSelf`);
  });
});

describe("vanilla vampires of the two products are whole by their text", () => {
  it.each(["Marcela (G6)", "Caçador de Raposas (G7)", "Luíza (G6)"])("%s prints only a sect/title clause", (name) => {
    const entry = Object.values((registry as unknown as CardRegistry).entries).find((e) => e.card.name === name)!;
    expect(entry.card.cardText).toMatch(/^[^.:]*\.\s*$/);
  });
});

