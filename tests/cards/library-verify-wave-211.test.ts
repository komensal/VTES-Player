/**
 * Wave 211 — Beast Meld (100146) ruling tests (item 3.146).
 *
 *   LSJ 20010813 / LSJ 20010819-2: the prevention exists only in the combat
 *     a SUCCESSFUL block produces — never in a follow-up combat (Psyche!).
 *   LSJ 20010814-2: a second block on the same action (after Form of Mist)
 *     gives the prevention again.
 *   ANK 20190425 / ANK 20181208: sequencing of "as announced" cards and
 *     replacing the action card — not applicable to Beast Meld's basic
 *     mode (an action modifier that is not played as announced); the
 *     superior "only as announced" gate is pinned in actor-riders.test.ts.
 */
import { describe, expect, it } from "vitest";
import { VtesEngine, type GameState } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function setup() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, {
    strength: 0,
    blood: 6,
    disciplines: { ani: "basic", pro: "superior", pre: "superior" },
  });
  for (const id of ["M", "W"]) {
    const m = state.seats[1]!.minions.find((x) => x.id === id)!;
    Object.assign(m, { strength: 0, blood: 5, disciplines: { cel: "superior", ani: "superior" } });
    m.attached.push({
      card: { id: `scope${id}`, name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 2 },
      tags: [],
    });
  }
  state.seats[0]!.hand.push({ id: "bm", name: "Beast Meld" });
  return { state, actor };
}

function advance(e: VtesEngine, pred: () => boolean, max = 200): void {
  for (let i = 0; i < max && !pred(); i++) {
    const d = e.decision();
    if (!d) throw new Error("missing decision");
    const p = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "strike:hand");
    if (!p) throw new Error(`${d.window} ${d.seat} ${d.options.map((o) => o.id)}`);
    e.choose(p.id);
  }
  expect(pred()).toBe(true);
}

const combat = (s: GameState) => s.frames.find((f) => f.kind === "combat");
const has = (e: VtesEngine, prefix: string) =>
  e.decision()?.options.some((o) => o.id.startsWith(prefix)) === true;
const pick = (e: VtesEngine, prefix: string) =>
  e.choose(e.decision()!.options.find((o) => o.id.startsWith(prefix))!.id);

function bleedWithMeld(state: GameState): VtesEngine {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "play:Beast Meld:basic:V1:bm"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
  ]);
  return engine;
}

describe("Beast Meld — ruling tests (wave 211)", () => {
  it("LSJ 20010813: the prevention is only in the block-induced combat — a Psyche! follow-up combat has none", () => {
    const { state, actor } = setup();
    state.seats[0]!.hand.push({ id: "maj", name: "Majesty" });
    state.seats[1]!.hand = [{ id: "psy", name: "Psyche!" }];
    const engine = bleedWithMeld(state);
    runTrace(engine, [["Bob", "block:M"]]);
    advance(engine, () => combat(state) !== undefined);
    // Positive: the block-induced combat holds the credit.
    expect(combat(state)!.kind === "combat" && combat(state)!.preventCredits.acting).toBe(1);

    advance(engine, () => has(engine, "play:Majesty:"));
    pick(engine, "play:Majesty:");
    advance(engine, () => has(engine, "play:Psyche!:superior"));
    pick(engine, "play:Psyche!:superior");
    advance(engine, () => state.eventLog.filter((e) => e.type === "CombatBegan").length === 2);
    // Negative: the second combat carries no prevention for the actor.
    const second = combat(state)!;
    expect(second.kind === "combat" && second.preventCredits.acting).toBe(0);
    expect(engine.decision()?.options.some((o) => o.id === "prevent:credit")).toBe(false);
    expect(actor.blood).toBeGreaterThan(0);
  });

  it("LSJ 20010819-2: no block, no combat, no prevention (only if the block is successful)", () => {
    const { state } = setup();
    const engine = bleedWithMeld(state);
    expect(engine.decision()!.options.some((o) => o.id === "block:M")).toBe(true);
    runTrace(engine, [["Bob", "pass"], ["Carol", "pass"]]);
    advance(engine, () => state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(combat(state)).toBeUndefined();
  });

  it("LSJ 20010814-2: a second block on the same action (after Form of Mist) gives the prevention again", () => {
    const { state } = setup();
    state.seats[0]!.hand.push({ id: "mist", name: "Form of Mist" });
    const engine = bleedWithMeld(state);
    runTrace(engine, [["Bob", "block:M"]]);
    advance(engine, () => combat(state) !== undefined);
    const first = combat(state)!;
    expect(first.kind === "combat" && first.preventCredits.acting).toBe(1);

    advance(engine, () => has(engine, "play:Form of Mist:superior"));
    pick(engine, "play:Form of Mist:superior");
    // Un-blocked: the action is back where a block may be declared again.
    advance(engine, () => state.frames.every((f) => f.kind !== "combat") && has(engine, "block:W"));
    runTrace(engine, [["Bob", "block:W"]]);
    advance(engine, () => combat(state) !== undefined);
    const second = combat(state)!;
    expect(second.kind === "combat" && second.acting).toBe("V1");
    expect(second.kind === "combat" && second.preventCredits.acting).toBe(1);
  });

  // ANK 20190425: generic as-announced ordering, pinned in wave-167 (line 248); Beast Meld basic is a plain action
  //   modifier; only the superior mode is "as announced", pinned by the
  //   "only as the action is announced" tests in actor-riders.test.ts.
  // ANK 20181208: not applicable — Beast Meld is an action modifier, there is
  //   no action card of its own to replace.
});
