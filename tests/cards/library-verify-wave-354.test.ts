/**
 * Wave 354 — Nergal (G5): "Once each turn, Nergal can reduce the cost of a
 * card he plays by 1 blood. Infernal. +2 bleed."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, playCostFor, playCostModApplies } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function setup(opts: { nergal: boolean; blood: number; card?: string }) {
  const state = threeSeatGame();
  const v = state.seats[0]!.minions[0]!;
  Object.assign(v, { blood: opts.blood, clan: "Nosferatu antitribu" });
  if (opts.nergal) {
    const self = testRegistry["Nergal (G5)"]!.cryptEntry!();
    v.attached.push({ card: { id: v.id, name: "Nergal (G5)" }, locked: false, usedThisPhase: false,
      statics: self.statics, tags: self.tags });
  }
  state.seats[0]!.hand.push({ id: "vc", name: opts.card ?? "Vermin Channel" });
  return { state, v, engine: new VtesEngine(state, testRegistry) };
}
const offers = (e: VtesEngine, name: string) => e.decision()!.options.find((o) => o.id.startsWith(`play:${name}`));
const asPlayed: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];
const toResolution: Array<[string, string]> = [
  ...asPlayed, ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];
const price = (state: GameState, v: GameState["seats"][number]["minions"][number]) =>
  playCostFor(state, { name: "Vermin Channel", bloodCost: 1, poolCost: 0, types: ["action"], requires: [] }, v, null, null);

describe("Nergal (G5): once each turn, -1 blood on a card he plays", () => {
  it("prints the +2 bleed", () => {
    const s = testRegistry["Nergal (G5)"]!.cryptEntry!().statics as Record<string, unknown>;
    expect(s.bleed).toBe(2);
  });

  it("LSJ 20091021-2: the card is paid with the reduction (blood 1, cost 1: he keeps his blood)", () => {
    const { state, v, engine } = setup({ nergal: true, blood: 1 });
    const opt = offers(engine, "Vermin Channel");
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!.id], ...toResolution]);
    expect(state.seats[1]!.pool).toBe(7); // resolved: 1 bleed + Nergal's +2
    expect(v.blood).toBe(1);
    expect(v.attached[0]!.usedThisTurn).toBe(true);
  });

  it("positive/negative control: a plain vampire with 1 blood pays the full 1 blood", () => {
    const { state, v, engine } = setup({ nergal: false, blood: 1 });
    runTrace(engine, [["Alice", offers(engine, "Vermin Channel")!.id], ...toResolution]);
    expect(state.seats[1]!.pool).toBe(9);
    expect(v.blood).toBe(0);
  });

  it("LSJ 20091021-2: a card not yet paid for spends nothing (cost is paid at resolution, p. 27)", () => {
    const { v, engine } = setup({ nergal: true, blood: 2 });
    runTrace(engine, [["Alice", offers(engine, "Vermin Channel")!.id], ...asPlayed]);
    expect(v.blood).toBe(2);
    expect(v.attached[0]!.usedThisTurn).toBeFalsy();
  });

  it("the discount is spent once: the next 1-blood card costs 1 again", () => {
    const { state, v } = setup({ nergal: true, blood: 2 });
    expect(price(state, v).blood).toBe(0);
    v.attached[0]!.usedThisTurn = true;
    expect(price(state, v).blood).toBe(1);
  });

  it("reduces by exactly 1 blood (a 2-blood card costs 1), and never touches pool", () => {
    const { state, v } = setup({ nergal: true, blood: 3 });
    const base = { name: "X", types: ["action" as const], requires: [] };
    expect(playCostFor(state, { ...base, bloodCost: 2, poolCost: 0 }, v, null, null)).toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, { ...base, bloodCost: 0, poolCost: 2 }, v, null, null)).toEqual({ blood: 0, pool: 2 });
  });

  it("a 0-blood card does not spend it (the reduction did not bite)", () => {
    const { v, engine } = setup({ nergal: true, blood: 2, card: "Computer Hacking" });
    runTrace(engine, [["Alice", offers(engine, "Computer Hacking")!.id], ...toResolution]);
    expect(v.attached[0]!.usedThisTurn).toBeFalsy();
  });

  it("ANK 20180719-4: once during EACH player's turn — the latch clears when the next turn begins", () => {
    const { state, v, engine } = setup({ nergal: true, blood: 2 });
    v.attached[0]!.usedThisTurn = true;
    const n0 = (state.frames.find((f) => f.kind === "turn") as { turnNumber: number }).turnNumber;
    for (let i = 0; i < 300; i++) {
      const f = state.frames.find((x) => x.kind === "turn") as { turnNumber: number } | undefined;
      if (f && f.turnNumber !== n0) break;
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id);
    }
    const f = state.frames.find((x) => x.kind === "turn") as { turnNumber: number };
    expect(f.turnNumber).not.toBe(n0);
    expect(v.attached[0]!.usedThisTurn).toBe(false);
  });
});

describe("Nergal (G5 ADV): reaction tax is keyed to the type the card is PLAYED as", () => {
  const mod = (testRegistry["Nergal (G5 ADV)"]!.cryptEntry!().statics as { playCostMod: Parameters<typeof playCostModApplies>[0] }).playCostMod;
  const card = (types: Array<"reaction" | "actionModifier" | "action">) =>
    ({ name: "X", bloodCost: 0, poolCost: 0, types, requires: [] });

  it("PIB 20150924-2: a Reaction/Action Modifier card played as a reaction pays +1 blood", () => {
    expect(mod.amount).toBe(1);
    expect(mod.pays).toBe("blood");
    expect(playCostModApplies(mod, card(["reaction"]))).toBe(true);
  });

  it("PIB 20150924-2: the same card played as an action modifier (not both types) is not taxed", () => {
    expect(playCostModApplies(mod, card(["actionModifier"]))).toBe(false);
    expect(playCostModApplies(mod, card(["action"]))).toBe(false);
  });
});
