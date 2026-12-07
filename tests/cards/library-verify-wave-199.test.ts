/**
 * Wave 199 — missing assertions: Absolution of the Diabolist (100012) and
 * Aching Beauty (100018). Facts: tests/cards/block-taxes.test.ts and
 * tests/cards/blood-hunt-answers.test.ts hold the base cases.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler for ${name}`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
    controller,
  };
}
function offeredNow(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
/** Every option offered until the turn frame is all that is left. */
function allOffered(engine: VtesEngine, state: GameState, limit = 80): string[] {
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    if (state.frames.every((f) => f.kind === "turn")) return seen;
    const dp = engine.decision();
    if (!dp) return seen;
    for (const o of dp.options) seen.push(o.id);
    const pick =
      dp.options.find((o) => o.id.endsWith(":for")) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id.startsWith("choice:"));
    if (!pick) return seen;
    engine.choose(pick.id);
  }
  return seen;
}

// ---------------------------------------------------------------------------

describe("Absolution of the Diabolist (100012) — wave 199", () => {
  function hunt(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { capacity: 6, blood: 4 });
    Object.assign(find(state, "W"), { inTorpor: true, blood: 1, capacity: 3 });
    Object.assign(find(state, "N"), { title: "prince" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const justicar = (state: GameState, seat: string) =>
    seatOf(state, seat).minions.push(makeMinion("J", seat, { title: "justicar", blood: 3, capacity: 7 }));

  it("'playable during your minion phase': the active seat holds it too", () => {
    const { state, engine } = hunt();
    justicar(state, "Alice");
    seatOf(state, "Alice").hand.push({ id: "ab", name: "Absolution of the Diabolist" });
    engine.choose("diablerize:V1:W");
    expect(allOffered(engine, state).some((o) => o.startsWith("play:Absolution"))).toBe(true);
  });

  it("NEGATIVE SPACE: not offered while no vampire is about to burn", () => {
    const { state, engine } = hunt();
    justicar(state, "Carol");
    seatOf(state, "Carol").hand.push({ id: "ab", name: "Absolution of the Diabolist" });
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(allOffered(engine, state).some((o) => o.startsWith("play:Absolution"))).toBe(false);
  });

  it("NEGATIVE SPACE: not offered when the out-of-turn master was already used", () => {
    const { state, engine } = hunt();
    justicar(state, "Carol");
    seatOf(state, "Carol").outOfTurnMasterUsed = true;
    seatOf(state, "Carol").hand.push({ id: "ab", name: "Absolution of the Diabolist" });
    engine.choose("diablerize:V1:W");
    expect(allOffered(engine, state).some((o) => o.startsWith("play:Absolution"))).toBe(false);
  });

  it("NEGATIVE SPACE: not offered with no pool to pay its 1", () => {
    const { state, engine } = hunt();
    justicar(state, "Carol");
    seatOf(state, "Carol").pool = 0;
    seatOf(state, "Carol").hand.push({ id: "ab", name: "Absolution of the Diabolist" });
    engine.choose("diablerize:V1:W");
    expect(allOffered(engine, state).some((o) => o.startsWith("play:Absolution"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------

// ANK 20211207 / ANK 20210627: not applicable — same group ruling as ANK 20220116
// (below); the other "if blocked" effects named there (Mirror Walk, slaves) are other cards.
// Absolution of the Diabolist has no rulings in the snapshot.
describe("Aching Beauty (100018) — wave 199", () => {
  function blockedGame(extra: (s: GameState) => void = () => {}): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Toreador", blood: 5, capacity: 5, sect: "anarch" });
    find(state, "V1").attached.push(inPlay("ab", "Aching Beauty", "Alice"));
    extra(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    return { state, engine };
  }

  it("LSJ 20091125: Horrific Countenance undoing the block does not refund the pool burn", () => {
    const { state, engine } = blockedGame((s) => {
      Object.assign(find(s, "V1"), { disciplines: { pro: "superior" } });
      seatOf(s, "Alice").hand.push({ id: "hc", name: "Horrific Countenance" });
    });
    const bob = seatOf(state, "Bob");
    const start = bob.pool;
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const id = offeredNow(engine).find((o) => o.startsWith("play:Horrific Countenance"));
    expect(id, `not offered: ${offeredNow(engine).join(",")}`).toBeDefined();
    engine.choose(id!);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      const pick = dp?.options.find((o) => o.id === "pass");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(bob.pool).toBe(start - 1);
  });

  it("LSJ 20091125: Obedience ending the action afterwards does not refund the pool burn", () => {
    const { state, engine } = blockedGame((s) => {
      Object.assign(find(s, "M"), { capacity: 8, disciplines: { dom: "basic" } });
      seatOf(s, "Bob").hand.push({ id: "ob", name: "Obedience" });
    });
    const start = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "pass"]]);
    const id = offeredNow(engine).find((o) => o.startsWith("play:Obedience"));
    expect(id, `not offered: ${offeredNow(engine).join(",")}`).toBeDefined();
    runTrace(engine, [["Bob", id!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(seatOf(state, "Bob").pool).toBe(start - 1);
  });

  it("group ruling [ANK 20220116]: the toll is applied before Crypt's Sons may be used, and stays", () => {
    const { state, engine } = blockedGame((s) => {
      const cs = testRegistry["Crypt's Sons"]!.permanentEntry?.("basic");
      find(s, "V1").attached.push({
        card: { id: "cs", name: "Crypt's Sons" },
        locked: false,
        usedThisPhase: false,
        statics: cs?.statics ?? {},
        tags: cs?.tags ?? [],
        ...(cs?.life !== undefined ? { life: cs.life } : {}),
      });
    });
    // Offered only now — and the toll is already on the table.
    expect(offeredNow(engine)).toContain("ability:Crypt's Sons:cs:breakblock");
    const start = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "ability:Crypt's Sons:cs:breakblock"]]);
    for (let i = 0; i < 20 && !offeredNow(engine).some((o) => o.startsWith("block:")); i++) {
      const pick = engine.decision()?.options.find((o) => o.id === "pass");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(seatOf(state, "Bob").pool).toBe(start - 1);
    expect(find(state, "M").locked).toBe(true);
  });

  it("NEGATIVE: Crypt's Sons is not offered before the block exists, so no ordering can precede the toll", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Toreador", sect: "anarch" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(offeredNow(engine).some((o) => o.includes("breakblock"))).toBe(false);
  });
});
