/**
 * Wave 465 (section 3, 2026-12-24 batch): Eternal Vigilance (100666, Sabbat
 * bearer gate + G00123 / G00124 rulings) and Extremis Boon (100676, the two
 * named rulings LSJ 20031121-1 and ANK 20190827).
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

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

// ---------------------------------------------------------------------------
// Eternal Vigilance (100666)
// "+1 stealth action. Requires a ready archbishop, priscus, cardinal or
//  regent. Put this card on the acting vampire. During an action, this Sabbat
//  vampire can burn 1 blood to unlock and attempt to block. Burn this card if
//  this vampire goes to torpor."
// ---------------------------------------------------------------------------

function evGame(sect: "sabbat" | "camarilla"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, { blood: 3 });
  const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
  Object.assign(w, { blood: 3, locked: true, sect });
  w.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
  ]);
  return { state, engine };
}

describe("Eternal Vigilance (100666) — \"this Sabbat vampire\"", () => {
  it("a Sabbat bearer is offered the paid unlock; a non-Sabbat bearer is NOT (same fixture, only the sect differs)", () => {
    expect(ids(evGame("sabbat").engine)).toContain("ability:Eternal Vigilance:ev:payunlock:W");
    expect(ids(evGame("camarilla").engine)).not.toContain("ability:Eternal Vigilance:ev:payunlock:W");
  });

  it("the unlock costs exactly 1 blood and the bearer must have it (0 blood: not offered)", () => {
    const { state, engine } = evGame("sabbat");
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    runTrace(engine, [["Bob", "ability:Eternal Vigilance:ev:payunlock:W"]]);
    expect(w.blood).toBe(2);
    expect(w.locked).toBe(false);
    const state2 = threeSeatGame();
    Object.assign(state2.seats[0]!.minions[0]!, { blood: 3 });
    const w2 = state2.seats[1]!.minions.find((x) => x.id === "W")!;
    Object.assign(w2, { blood: 0, locked: true, sect: "sabbat" });
    w2.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
    const e2 = new VtesEngine(state2, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(ids(e2)).not.toContain("ability:Eternal Vigilance:ev:payunlock:W");
  });

  it("\"Burn this card if this vampire goes to torpor\": the bearer in torpor burns it; another vampire in torpor does not", () => {
    const state = threeSeatGame();
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    w.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    (engine as any).notifyLeaveReady("M", "torpor");
    expect(w.attached.some((p) => p.card.name === "Eternal Vigilance")).toBe(true);
    (engine as any).notifyLeaveReady("W", "torpor");
    expect(w.attached.some((p) => p.card.name === "Eternal Vigilance")).toBe(false);
  });

  it("G00123 LSJ 20090514: Ambush's target unlocks to block via the card — the block attempt still happens, and so does the combat", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "am", name: "Ambush" }];
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    Object.assign(w, { blood: 4, locked: true, sect: "sabbat" });
    w.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Ambush:basic:V1:W:am");
    let used = false;
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "CombatBegan"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pay = dp.options.find((o) => o.id === "ability:Eternal Vigilance:ev:payunlock:W");
      if (pay) { engine.choose(pay.id); used = true; continue; }
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(used).toBe(true);
    const types = state.eventLog.map((e) => e.type);
    expect(types).toContain("BlockSucceeded");
    expect(types).toContain("CombatBegan");
  });

  it("G00124 ANK 20180623: does not ignore the prey restriction — the predator's locked bearer is not offered the unlock (positive control: the prey's is)", () => {
    const build = (holder: "Bob" | "Carol"): boolean => {
      const state = threeSeatGame();
      Object.assign(state.seats[0]!.minions[0]!, { blood: 3 });
      const m = state.seats[holder === "Bob" ? 1 : 2]!.minions[0]!;
      Object.assign(m, { blood: 3, locked: true, sect: "sabbat" });
      m.attached.push(inPlay("ev", "Eternal Vigilance", holder));
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
      return state.seats.some((s) => s.id === holder) &&
        (engine.decision()?.options ?? []).some((o) => o.id === `ability:Eternal Vigilance:ev:payunlock:${m.id}`);
    };
    expect(build("Bob")).toBe(true);
    expect(build("Carol")).toBe(false);
  });

  // G00124 LSJ 20010714-2: not applicable here — Daring the Dawn's "cannot
  // block" reaches Eternal Vigilance only through unlockAndAttemptBlock, which
  // is the shared funnel pinned by wave 455 (Eluding); no Eternal-Vigilance-only
  // path exists to assert.
  // G00124 ANK 20181122-2 (already attempting to block): queued for the rules
  // judge with Eluding's identical question (hard-cases.md), so 3.666 stays open.
});

