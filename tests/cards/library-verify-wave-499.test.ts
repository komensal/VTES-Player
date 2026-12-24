/**
 * Wave 499 — Ghoul Escort (100817), 3.817.
 *
 * "Ghoul with 4 life. Requires a ready vampire. When this vampire is
 *  blocked, he or she may burn this retainer and unlock instead of entering
 *  combat. (This does not unlock the blocker.)"
 * Rulings: ANK 20181122-1 (cannot be used if blocked when leaving torpor, as
 * no combat would happen); ANK 20200203-2 / LSJ 20060515 (Ghoul G00044:
 * ghouls are monsters, not mortal).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState =>
  state.seats.flatMap((s) => s.minions).find((x) => x.id === id)!;
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const optionIds = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
function escort(): PermanentInPlay {
  const h = testRegistry["Ghoul Escort"]!;
  return {
    card: { id: "ge", name: "Ghoul Escort" }, locked: false, usedThisPhase: false, life: 4,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  } as PermanentInPlay;
}
const ESC = "ability:Ghoul Escort:ge:escort";
/** Passes until `prefix` is offered, or the decision ends; every option seen is returned. */
function walk(engine: VtesEngine, prefix: string, limit = 14): { found: boolean; seen: string[] } {
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    const ids = optionIds(engine);
    seen.push(...ids);
    if (ids.some((x) => x.startsWith(prefix))) return { found: true, seen };
    const dp = engine.decision();
    if (!dp) break;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return { found: false, seen };
}

describe("Ghoul Escort", () => {
  it("ANK 20181122-1: not usable when blocked while leaving torpor (no combat happens) — and the same blocker blocking a bleed DOES offer it", () => {
    // Positive control: a blocked bleed.
    const ctl = threeSeatGame();
    Object.assign(find(ctl, "V1"), { blood: 5 });
    find(ctl, "V1").attached.push(escort());
    const ce = new VtesEngine(ctl, testRegistry);
    runTrace(ce, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:W"]]);
    expect(walk(ce, ESC).found).toBe(true);

    // Leaving torpor, blocked.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { inTorpor: true, blood: 3 });
    find(state, "V1").attached.push(escort());
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "leave:V1"]]);
    const seen: string[] = [];
    for (let i = 0; i < 20 && engine.decision(); i++) {
      const ids = optionIds(engine);
      seen.push(...ids);
      const block = ids.find((x) => x.startsWith("block:"));
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, block ?? (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(seen.some((x) => x.startsWith("block:")), `no block was ever offered: ${seen.join(",")}`).toBe(true);
    expect(seen.some((x) => x === ESC)).toBe(false);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("burning it unlocks the blocked vampire only (the blocker stays locked) and the retainer leaves play", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5 });
    Object.assign(find(state, "W"), { blood: 5 });
    find(state, "V1").attached.push(escort());
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:W"]]);
    expect(walk(engine, ESC).found).toBe(true);
    runTrace(engine, [["Alice", ESC]]);
    expect(combat(state)).toBeUndefined();
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "W").locked).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ge")).toBe(false);
  });

  it("is offered only to the BLOCKED vampire's side, never to the blocker's retainer (negative space)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5 });
    Object.assign(find(state, "W"), { blood: 5 });
    find(state, "W").attached.push(escort());
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:W"]]);
    expect(walk(engine, ESC).found).toBe(false);
  });

  // ANK 20200203-2 / LSJ 20060515: not applicable — "ghouls are monsters, not
  // mortal" matters to cards that name mortals (the tag is pinned by
  // printed-subtypes.test.ts: permanentTags contains "ghoul").
  it("ANK 20200203-2: the retainer carries the ghoul tag, not mortal", () => {
    const h = testRegistry["Ghoul Escort"]!;
    expect(h.permanentTags).toContain("ghoul");
    expect(h.permanentTags).not.toContain("mortal");
  });
});
