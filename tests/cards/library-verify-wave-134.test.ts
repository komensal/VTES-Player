/**
 * Talbot's Chainsaw (101931) — strike 3, the +1 stealth Ⓓ rush, not forced
 * to strike [LSJ 19971215], the fizzle when detached [RTR 19960221].
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const pass = (e: VtesEngine) => {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
};
function walkTo(engine: VtesEngine, prefix: string, seat?: string): boolean {
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if ((!seat || dp.seat === seat) && dp.options.some((o) => o.id.startsWith(prefix))) return true;
    pass(engine);
  }
  return false;
}
const SAW = "act:Talbot's Chainsaw:cs:rush:V1:";
/** Alice's minion phase, Chainsaw on V1. */
function atMinionPhase(setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, strength: 1 });
  Object.assign(find(state, "M"), { blood: 6, strength: 1 });
  equip(state, "V1", "cs", "Talbot's Chainsaw");
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision()!;
    if (dp.window === "turn.minion" && dp.seat === "Alice") break;
    pass(engine);
  }
  return { state, engine };
}
/** Announce the rush on a Bob minion (any), return the option id. */
const rushOpt = (e: VtesEngine) => ids(e).find((o) => o.startsWith(SAW))!;

describe("Talbot's Chainsaw — rush, strike, fizzle", () => {
  it("the rush is a +1 stealth action", () => {
    const { state, engine } = atMinionPhase();
    runTrace(engine, [["Alice", rushOpt(engine)]]);
    const ev = state.eventLog.filter((e) => e.type === "StealthModified");
    expect(ev.some((e) => e.delta === 1)).toBe(true);
    expect(ev.every((e) => e.delta === 1)).toBe(true);
  });

  it("unblocked, the rush enters combat; the bearer is NOT forced to strike with the Chainsaw [LSJ 19971215]", () => {
    const { state, engine } = atMinionPhase();
    runTrace(engine, [["Alice", rushOpt(engine)]]);
    for (let i = 0; i < 30 && !combat(state); i++) pass(engine);
    expect(combat(state)).toBeDefined();
    const side = combat(state)!.acting === "V1" ? "acting" : "opposing";
    expect(combat(state)!.committedStrike[side]).toBeNull();
    // At the strike menu the hand strike is on offer beside the saw.
    expect(walkTo(engine, "strike:", "Alice")).toBe(true);
    expect(ids(engine)).toContain("strike:hand");
    expect(ids(engine)).toContain("ability:Talbot's Chainsaw:cs:strike");
  });

  it("its strike does 3 damage (not strength-based, not aggravated)", () => {
    const { state, engine } = atMinionPhase((s) => { find(s, "V1").strength = 1; });
    runTrace(engine, [["Alice", rushOpt(engine)]]);
    expect(walkTo(engine, "ability:Talbot's Chainsaw:cs:strike", "Alice")).toBe(true);
    const victim = combat(state)!.opposing;
    runTrace(engine, [["Alice", "ability:Talbot's Chainsaw:cs:strike"]]);
    for (let i = 0; i < 80 && combat(state) && combat(state)!.round === 1; i++) pass(engine);
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === victim);
    expect(hit).toMatchObject({ amount: 3, aggravated: false });
  });

  it("RTR 19960221: if the Chainsaw is no longer attached when the action resolves, it fizzles — no combat", () => {
    const { state, engine } = atMinionPhase();
    runTrace(engine, [["Alice", rushOpt(engine)]]);
    // The weapon leaves the bearer before the action resolves.
    find(state, "V1").attached = find(state, "V1").attached.filter((p) => p.card.id !== "cs");
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) pass(engine);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("control: still attached, the same rush DOES enter combat", () => {
    const { state, engine } = atMinionPhase();
    runTrace(engine, [["Alice", rushOpt(engine)]]);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) pass(engine);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });
});
