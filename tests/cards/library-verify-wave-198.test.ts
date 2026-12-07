/**
 * Archon Investigation (100085) — ruling tests. Wave 198.
 *
 *   LSJ 19980105 — played before any "as the action would be successful"
 *                  modifier (Spying Mission).
 *   LSJ 20010817 — targets the bleeding vampire: Secure Haven costs one more.
 *   PIB 20131013 — cannot be played on Mimir.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function seat(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function archonOffered(engine: VtesEngine, limit = 40): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith("play:Archon Investigation"))) return true;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

/** Carol's N bleeds Alice for 4; Alice holds Archon Investigation. */
function setup(tweak: (s: GameState) => void = () => {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  seat(state, "Alice").hand.push({ id: "ai", name: "Archon Investigation" });
  Object.assign(find(state, "N"), { bleedAmount: 4 });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const bleed = dp.options.find((o) => o.id === "bleed:N");
    if (bleed) { runTrace(engine, [[dp.seat, bleed.id]]); break; }
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return { state, engine };
}

function giveHaven(s: GameState): void {
  find(s, "N").attached.push({
    card: { id: "sh", name: "Secure Haven" },
    locked: false,
    usedThisPhase: false,
    statics: {
      untargetableByOthers: true,
      playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
    },
    tags: ["Secure Haven", "location", "haven"],
  });
}

function giveMimirAbility(s: GameState, minion: string): void {
  find(s, minion).attached.push({
    card: { id: `mimir-${minion}`, name: "Mimir (G5)" },
    locked: false,
    usedThisPhase: false,
    statics: { mastersCannotTargetByOthers: true },
    tags: [],
  });
}

describe("Archon Investigation — rulings", () => {
  it("LSJ 19980105: offered before Spying Mission is played, and then Spying Mission never resolves", () => {
    const { state, engine } = setup((s) => {
      find(s, "N").disciplines = { obf: "superior" };
      seat(s, "Carol").hand.push({ id: "sm", name: "Spying Mission" });
    });
    // Carol (the actor) is asked first in state C and passes; Alice then
    // holds the only window in which the bleed is still unmodified.
    expect(archonOffered(engine)).toBe(true);
    const id = ids(engine).find((o) => o.startsWith("play:Archon Investigation"))!;
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 20 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.window === "turn.minion") break;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "N")).toBe(false);
    // The modifier was never played: it is still in Carol's hand.
    expect(seat(state, "Carol").hand.map((c) => c.name)).toContain("Spying Mission");
  });

  it("LSJ 19980105 (negative): once Spying Mission has been played, Archon Investigation is no longer offered", () => {
    const { engine } = setup((s) => {
      find(s, "N").disciplines = { obf: "superior" };
      seat(s, "Carol").hand.push({ id: "sm", name: "Spying Mission" });
    });
    let played = false;
    let offeredAfter = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (played && dp.options.some((o) => o.id.startsWith("play:Archon Investigation"))) offeredAfter = true;
      const sm = dp.options.find((o) => o.id.startsWith("play:Spying Mission:superior"));
      if (sm) played = true;
      runTrace(engine, [[dp.seat, (sm ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
      if (dp.window === "turn.minion") break;
    }
    expect(played).toBe(true);
    expect(offeredAfter).toBe(false);
  });

  it("printed text (negative): not offered before blocks are declined, offered after", () => {
    const { engine } = setup();
    let earlyOffer = false;
    let sawEarly = false;
    let late = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const has = dp.options.some((o) => o.id.startsWith("play:Archon Investigation"));
      if (has) { late = true; break; }
      if (dp.seat === "Alice") sawEarly = true;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(sawEarly).toBe(true); // Alice was asked earlier and was not offered it
    expect(earlyOffer).toBe(false);
    expect(late).toBe(true);
  });

  it("LSJ 20010817: against Secure Haven the card costs one more pool", () => {
    const { state, engine } = setup(giveHaven);
    expect(archonOffered(engine)).toBe(true);
    const before = seat(state, "Alice").pool;
    const id = ids(engine).find((o) => o.startsWith("play:Archon Investigation"))!;
    runTrace(engine, [["Alice", id]]);
    expect(seat(state, "Alice").pool).toBe(before - 4);
  });

  it("LSJ 20010817 (negative): without a haven it costs the printed 3", () => {
    const { state, engine } = setup();
    expect(archonOffered(engine)).toBe(true);
    const before = seat(state, "Alice").pool;
    const id = ids(engine).find((o) => o.startsWith("play:Archon Investigation"))!;
    runTrace(engine, [["Alice", id]]);
    expect(seat(state, "Alice").pool).toBe(before - 3);
  });

  it("LSJ 20010817: the surcharge counts toward 'never oust yourself' (4 pool: playable vs a plain bleeder, not vs a haven)", () => {
    const plain = setup((s) => { seat(s, "Alice").pool = 4; });
    expect(archonOffered(plain.engine)).toBe(true);
    const havened = setup((s) => { seat(s, "Alice").pool = 4; giveHaven(s); });
    expect(archonOffered(havened.engine)).toBe(false);
  });

  it("PIB 20131013: cannot be played on Mimir (others' masters cannot target it)", () => {
    const { engine } = setup((s) => giveMimirAbility(s, "N"));
    expect(archonOffered(engine)).toBe(false);
  });

  it("PIB 20131013 (control): the same ability on a bystander does not bar the card", () => {
    const { engine } = setup((s) => giveMimirAbility(s, "M"));
    expect(archonOffered(engine)).toBe(true);
  });
});

describe("Mimir (200991) — other Methuselahs cannot play master cards targeting Mimir", () => {
  it("PIB 20131013: Giant's Blood on Mimir is not offered to another Methuselah, but is on a plain vampire", () => {
    const state = threeSeatGame();
    seat(state, "Alice").hand.push({ id: "gb", name: "Giant's Blood" });
    Object.assign(find(state, "M"), { blood: 1, capacity: 5 });
    Object.assign(find(state, "W"), { blood: 1, capacity: 5 });
    giveMimirAbility(state, "M");
    const engine = new VtesEngine(state, testRegistry);
    let opts: string[] = [];
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const p = dp.options.filter((o) => o.id.startsWith("play:Giant's Blood"));
      if (p.length > 0) { opts = p.map((o) => o.id); break; }
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(opts.some((o) => o.includes(":W:"))).toBe(true);
    expect(opts.some((o) => o.includes(":M:"))).toBe(false);
  });
});
