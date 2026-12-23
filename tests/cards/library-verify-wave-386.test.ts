/**
 * Wave 386 — Charismatic Aura (3.333, 100333): "A vampire can play only
 * one Charismatic Aura at basic each round." The limit is on the BASIC
 * mode only (rules-judge opus SURE 2026-12-23; ANK 20200525-2: a cancelled
 * basic still counts). Basic then superior in a round is legal; basic then
 * basic is not.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((c) => c.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(e: VtesEngine): void {
  const dp = e.decision();
  if (!dp) return;
  e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
}
function walkTo(e: VtesEngine, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    if (!e.decision()) return false;
    if (ids(e).some((id) => id.startsWith(prefix))) return true;
    passive(e);
  }
  return false;
}
function play(e: VtesEngine, prefix: string): void {
  const o = ids(e).find((id) => id.startsWith(prefix));
  expect(o, `missing ${prefix}; offered: ${ids(e).join(", ")}`).toBeDefined();
  e.choose(o!);
  for (let i = 0; i < 8 && e.decision()?.window === "card.asPlayed"; i++) passive(e);
}
function fight(bobHand: string[]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8, strength: 1, disciplines: { pot: "basic", pro: "basic" } });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8, strength: 1, disciplines: { aus: "superior", pre: "superior" } });
  seatOf(state, "Alice").hand.push({ id: "a0", name: "Immortal Grapple" }, { id: "a1", name: "Mighty Grapple" });
  seatOf(state, "Bob").hand.push(...bobHand.map((name, i) => ({ id: `b${i}`, name })));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  expect(combat(state)).toBeDefined();
  return { state, engine };
}

describe("Charismatic Aura (100333)", () => {
  it("printed: the basic limit is a per-mode token, not a card-wide limit", () => {
    const h = testRegistry["Charismatic Aura"]!;
    expect(h.combatLimit).toBeUndefined();
    expect(h.modeCombatLimit?.("basic")).toBe("round");
    expect(h.modeCombatLimit?.("superior")).toBeUndefined();
  });

  it("ANK 20200525-2: a cancelled basic still counts — a second basic in the same round is barred (a second cancellable play is offered)", () => {
    const { state, engine } = fight(["Charismatic Aura", "Charismatic Aura"]);
    expect(walkTo(engine, "play:Immortal Grapple:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Immortal Grapple:basic"))!);
    expect(walkTo(engine, "play:Charismatic Aura:basic", 8)).toBe(true);
    play(engine, "play:Charismatic Aura:basic");
    // Alice plays a strike card (cancellable by the basic) in the same round.
    expect(walkTo(engine, "play:Mighty Grapple:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Mighty Grapple:basic"))!);
    let basicAgain = false;
    for (let i = 0; i < 40 && combat(state)?.round === 1; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Charismatic Aura:basic"))) basicAgain = true;
      passive(engine);
    }
    expect(basicAgain).toBe(false);
  });

  it("basic then superior in the same round is legal: the superior strike is offered after a basic play", () => {
    const { engine } = fight(["Charismatic Aura", "Charismatic Aura"]);
    expect(walkTo(engine, "play:Immortal Grapple:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Immortal Grapple:basic"))!);
    expect(walkTo(engine, "play:Charismatic Aura:basic", 8)).toBe(true);
    play(engine, "play:Charismatic Aura:basic");
    expect(walkTo(engine, "play:Charismatic Aura:superior", 40)).toBe(true);
  });

  it("positive control: a first basic is offered against the grapple", () => {
    const { engine } = fight(["Charismatic Aura"]);
    expect(walkTo(engine, "play:Immortal Grapple:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Immortal Grapple:basic"))!);
    expect(walkTo(engine, "play:Charismatic Aura:basic", 8)).toBe(true);
  });
});
