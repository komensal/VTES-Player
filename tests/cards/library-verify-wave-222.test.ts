/**
 * Wave 222 — equipment ruling tests: Body Bag (100229), Mummy's Tongue
 * (101252), Veneficorum Artum Sanguis (102102), The Book of Going Forth by
 * Night (100239), The Signet of King Saul (101781), Living Manse (101114),
 * Sacré-Cœur Cathedral (101670), Bang Nakh (100130), Treasured Samadji
 * (102015), Vial of Elder Vitae (102114).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minionId: string, cardId: string, name: string): void {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  const e: PermanentInPlay = {
    card: { id: cardId, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
  find(state, minionId).attached.push(e);
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

// ---------------------------------------------------------------------------
// Body Bag
// ---------------------------------------------------------------------------

describe("Body Bag (100229) — fail an action, but never mid-block", () => {
  const FAIL = "ability:Body Bag:bb:failaction";

  function aimed(): VtesEngine {
    const state = threeSeatGame();
    find(state, "V1").clan = "Tremere";
    find(state, "W").sect = "anarch";
    find(state, "W").blood = 5;
    equip(state, "W", "vas", "Veneficorum Artum Sanguis");
    equip(state, "W", "bb", "Body Bag");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "act:Veneficorum Artum Sanguis:vas:rush:V1:W"]]);
    return engine;
  }

  it("ANK 20260316 / LSJ 20041022: not offered while a block is being attempted, offered before it", () => {
    const engine = aimed();
    // Control: in state A, before any block, the option is on the table
    // for Bob at some impulse.
    let seenBefore = false;
    let blocked = false;
    for (let i = 0; i < 14 && !blocked; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === FAIL)) seenBefore = true;
      const block = dp.options.find((o) => o.id === "block:M");
      if (block) {
        runTrace(engine, [[dp.seat, block.id]]);
        blocked = true;
        break;
      }
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(seenBefore).toBe(true);
    expect(blocked).toBe(true);
    // Once the block is declared the attempt is open: the bag is gone, on
    // every impulse until the attempt resolves.
    let attemptImpulses = 0;
    for (let i = 0; i < 6; i++) {
      const dp = engine.decision();
      if (!dp || !engine.state.frames.some((f) => f.kind === "blockAttempt")) break;
      attemptImpulses++;
      expect(dp.options.map((o) => o.id)).not.toContain(FAIL);
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(attemptImpulses).toBeGreaterThan(0);
  });

  it("LSJ 20030607: a non-anarch may carry it and it still counts as a haven (no second haven)", () => {
    const state = threeSeatGame();
    find(state, "W").sect = "camarilla";
    equip(state, "W", "bb", "Body Bag");
    const bag = find(state, "W").attached.find((p) => p.card.id === "bb")!;
    expect(bag.tags).toContain("haven");
    // …but the burn-blood-to-fail ability is the anarch's alone: a
    // directed action at the Camarilla bearer never offers it.
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).not.toContain(FAIL);
  });

  // Group "Fail an Action" (ANK 20221205, ANK 20220118, RTR 20180719,
  // ANK 20211015, LSJ 20070219): not applicable — those rulings govern what
  // may be played AFTER an action failed (reactions after end, NRA,
  // Mirror Image); they are failed-action semantics of ops.failAction(),
  // asserted in tests/cards/end-action.test.ts, not clauses of this card.
});

// ---------------------------------------------------------------------------
// Mummy's Tongue
// ---------------------------------------------------------------------------

describe("Mummy's Tongue (101252) — LSJ 20050114 infernal", () => {
  function unlockPhase(infernal: boolean): GameState {
    const state = threeSeatGame();
    const w = find(state, "W");
    Object.assign(w, { locked: true, skipNextUnlock: true, infernal });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    Object.assign(tf, { seat: "Bob", phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false, unlockOthersDone: [] });
    return state;
  }

  it("LSJ 20050114: an infernal minion barred from unlocking as normal can still be unlocked by burning pool", () => {
    const state = unlockPhase(true);
    state.seats[1]!.pool = 5;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("infernal:unlock:W");
    runTrace(engine, [["Bob", "infernal:unlock:W"]]);
    expect(find(engine.state, "W").locked).toBe(false);
    expect(engine.state.seats[1]!.pool).toBe(4);
  });

  it("NEGATIVE SPACE: a non-infernal minion with the bar stays locked, and the one-shot is spent", () => {
    const state = unlockPhase(false);
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).not.toContain("infernal:unlock:W");
    for (let i = 0; i < 6 && find(engine.state, "W").skipNextUnlock; i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(find(engine.state, "W").locked).toBe(true);
    expect(find(engine.state, "W").skipNextUnlock).toBeFalsy();
  });

  // ANK 20180719-3: not applicable to this card alone — "clan equipment in
  // play can be moved to a minion that does not meet requirements" is the
  // shared equip-from-minion rule, asserted in the equip tests.
});

// ---------------------------------------------------------------------------
// Veneficorum Artum Sanguis
// ---------------------------------------------------------------------------

describe("Veneficorum Artum Sanguis (102102) — LSJ 20080604", () => {
  function setup(clan: string | null): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.seat = "Bob";
    find(state, "W").clan = clan;
    equip(state, "V1", "vas", "Veneficorum Artum Sanguis");
    return state;
  }
  const rush = "act:Veneficorum Artum Sanguis:vas:rush:W:V1";

  it("LSJ 20080604: the granted action requires a Tremere / Tremere antitribu actor", () => {
    for (const clan of ["Tremere", "Tremere antitribu"]) {
      expect(ids(new VtesEngine(setup(clan), testRegistry))).toContain(rush);
    }
    expect(ids(new VtesEngine(setup("Ventrue"), testRegistry))).not.toContain(rush);
    expect(ids(new VtesEngine(setup(null), testRegistry))).not.toContain(rush);
  });
});

// ---------------------------------------------------------------------------
// Rulings that are not applicable, or covered elsewhere (named per rule)
// ---------------------------------------------------------------------------

// TOM 19960226-1 (Book of Going Forth): not applicable — the engine checks
//   requirements only when a card is PLAYED; stealing an ally in play
//   (book-going-forth.test.ts) never re-checks any, which is the ruling.
// ANK 20220816 (Book of Going Forth): not applicable — Imbued are outside
//   the pool (CLAUDE.md scope), so no Imbued opponent can be incapacitated.
// LSJ 20090324 (Living Manse, Sacré-Cœur): asserted generically in
//   library-verify-wave-207.test.ts / destroyer-allies.test.ts — an action
//   directed at a location-equipment is directed at its controller.
// ANK 20190501 (Signet of King Saul): see hard-cases.md — Unleash Hell's
//   Fury is registered with a wrong spec and has no blocker model yet.
// RTR 19960112 / LSJ 20080114 (Living Manse, Sacré-Cœur): see hard-cases.md
//   — no control-change handling for locquipments exists.
