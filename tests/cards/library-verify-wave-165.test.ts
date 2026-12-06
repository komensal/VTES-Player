/**
 * Wave 165 — the cancelCombatCard / cancelStrikeCard cost sweep.
 *
 * A cancelled non-action card's cost IS still paid [RBK cancel-a-card]
 * [ANK 20260216] unless the cancelling card prints "its cost is not
 * paid" / "(no cost is paid)". The default used to refund; every spec now
 * follows its printed text. Terror Frenzy (1 blood) is the probe: Bob's
 * blocker W plays it on Alice's V1, V1 cancels it, and W's blood tells
 * whether the cost came back.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function combat(state: GameState): VtesEngine {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 30; i++) {
    if (state.frames.some((f) => f.kind === "combat")) break;
    const dp = engine.decision();
    if (!dp) break;
    const want =
      dp.options.find((o) => o.id === "bleed:V1") ??
      dp.options.find((o) => o.id === "block:W") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, want.id]]);
  }
  return engine;
}

function settle(engine: VtesEngine, stop: () => boolean, limit = 40): void {
  for (let i = 0; i < limit; i++) {
    if (stop()) return;
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
}

/**
 * Bob's W plays Terror Frenzy; Alice's V1 holds `canceller`. Returns W's
 * blood before the play, after the cancel, and whether the canceller was
 * offered.
 */
function frenzyCancel(canceller: string, v1Disc: Record<string, string>): { before: number; after: number; offered: boolean } {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "cx", name: canceller });
  state.seats[1]!.hand.push({ id: "fx", name: "Terror Frenzy" });
  const v1 = state.seats[0]!.minions.find((m) => m.id === "V1")!;
  Object.assign(v1, { disciplines: { ...v1.disciplines, ...v1Disc }, sect: "anarch", clan: "Salubri antitribu" });
  const w = state.seats[1]!.minions.find((m) => m.id === "W")!;
  Object.assign(w, { disciplines: { ...w.disciplines, ani: "basic" } });
  const engine = combat(state);
  settle(engine, () => ids(engine).some((i) => i.startsWith("play:Terror Frenzy")), 12);
  const play = ids(engine).find((i) => i.startsWith("play:Terror Frenzy"));
  expect(play, "Terror Frenzy was never offered").toBeDefined();
  const before = w.blood;
  runTrace(engine, [["Bob", play!]]);
  const cancel = ids(engine).find((i) => i.startsWith(`play:${canceller}`));
  if (!cancel) return { before, after: w.blood, offered: false };
  runTrace(engine, [["Alice", cancel]]);
  // Let the cancelling card resolve: the refund (or not) lands at resolution.
  settle(engine, () => !state.frames.some((f) => f.kind === "cardPlay"), 10);
  expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(false);
  return { before, after: w.blood, offered: true };
}

describe("cancelling a frenzy card: whose cost is paid", () => {
  it("Death Seeker prints 'its cost is not paid' — control: the cost comes back", () => {
    const r = frenzyCancel("Death Seeker", {});
    expect(r.offered).toBe(true);
    expect(r.after).toBe(r.before);
  });

  it.each([
    "Devil-Channel: Back",
    "Invoking the Beast",
    "Taming the Beast",
    "Whistling Up the Beast",
  ])("%s [REFLEX] prints no refund — the frenzy card's cost is still paid", (name) => {
    const r = frenzyCancel(name, { abo: "basic" });
    expect(r.offered).toBe(true);
    expect(r.after).toBe(r.before - 1);
  });

  it("negative space: without Abomination the reflex is not offered at all", () => {
    const r = frenzyCancel("Devil-Channel: Back", {});
    expect(r.offered).toBe(false);
  });
});

describe("spec-level sweep: the printed text decides", () => {
  const frenzyReflexes = [
    "Devil-Channel: Back",
    "Devil-Channel: Feet",
    "Devil-Channel: Hands",
    "Invoke Poison Glands",
    "Invoking the Beast",
    "Predator's Communion",
    "Predator's Mastery",
    "Taking the Skin: Vulture",
    "Taming the Beast",
    "Unseen Hibernation",
    "Whistling Up the Beast",
  ];
  const effectsOf = (name: string) =>
    cardSpecs
      .filter((s) => s.name === name)
      .flatMap((s) => s.modes.flatMap((m) => m.effects as { kind: string; costIsStillPaid?: boolean }[]));

  it.each(frenzyReflexes)("%s: every frenzy cancel keeps the cost paid", (name) => {
    const cancels = effectsOf(name).filter((e) => e.kind === "cancelCombatCard");
    expect(cancels.length).toBeGreaterThan(0);
    for (const c of cancels) expect(c.costIsStillPaid).toBe(true);
  });

  it.each(["Bliss", "Supernatural Resistance"])("%s: cost still paid (nothing printed)", (name) => {
    const cancels = effectsOf(name).filter((e) => e.kind === "cancelCombatCard" || e.kind === "cancelStrikeCard");
    expect(cancels.length).toBeGreaterThan(0);
    for (const c of cancels) expect(c.costIsStillPaid).toBe(true);
  });

  it.each(["Death Seeker", "Bollix", "Tranquility", "Fae Contortion", "Disengage", "Charismatic Aura", "Anticipation", "Hall of Mirrors", "The Jones", "Evil Eye"])(
    "%s: prints 'cost is not paid' — the refund stays",
    (name) => {
      const cancels = effectsOf(name).filter((e) => e.kind === "cancelCombatCard" || e.kind === "cancelStrikeCard");
      expect(cancels.length).toBeGreaterThan(0);
      for (const c of cancels) expect(c.costIsStillPaid ?? false).toBe(false);
    },
  );
});
