import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function strikeWith(card: string, discipline: string, level: "basic" | "superior", mode: string, blood: number) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.disciplines = { [discipline]: level };
  state.seats[0]!.minions[0]!.blood = blood;
  state.seats[0]!.minions[0]!.strength = 1;
  state.seats[0]!.hand = [{ id: "c", name: card }];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const ids = engine.decision()!.options.map((o) => o.id);
  const id = ids.find((i) => i.startsWith(`play:${card}:${mode}:`));
  expect(id, `missing ${mode} mode`).toBeDefined();
  runTrace(engine, [["Alice", id!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Bob", "strike:hand"]]);
  for (let i = 0; i < 12 && !state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M"); i++) {
    const dp = engine.decision(); if (!dp) break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M") as { amount: number; aggravated?: boolean } | undefined;
}

// TOM 19960225: pot additional damage inherits the base damage's properties — asserted in audit-manual-06 (Compress pot -> 3, non-aggravated).
// LSJ 20020211: [thn]/[THN] is not a hand strike — strikeDamage, not strikeHandBonus; asserted below (no hand-strike +2 on top).
// LSJ 20011204-3, PIB 20130704 (G00086 multi-discipline): not applicable — the pool offers the mode per discipline; Conflagration level gating asserted in audit-manual-06.
describe("Compress — superior [THN]", () => {
  it("[THN] Strike: 3 aggravated damage (not a hand strike bonus)", () => {
    const d = strikeWith("Compress", "thn", "superior", "superior", 5);
    expect(d?.amount).toBe(3);
    expect(!!d?.aggravated).toBe(true);
  });
  it("control: [thn] basic is 2 aggravated, not 3", () => {
    const d = strikeWith("Compress", "thn", "basic", "basic", 5);
    expect(d?.amount).toBe(2);
    expect(!!d?.aggravated).toBe(true);
  });
});

describe("Conflagration — [pot] ranged strike", () => {
  it("[pot] Strike: 2R damage, not aggravated", () => {
    const d = strikeWith("Conflagration", "pot", "basic", "basic", 4);
    expect(d?.amount).toBe(2);
    expect(!!d?.aggravated).toBe(false);
  });
});
