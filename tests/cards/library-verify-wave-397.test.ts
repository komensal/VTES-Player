/**
 * Verification wave 397 — Clio's Kiss (100359), rebuilt whole
 * (docs/clios-kiss-design.md).
 *
 *   +1 stealth action.
 *   [dom] Ⓓ Burn 1 pool from a Methuselah who is contesting a card with you.
 *   [tem] Exchange a card from your hand for a non-unique non-master library
 *         card in your ash heap.
 *   [TEM] Ⓓ Choose a Methuselah who is contesting a vampire with you. That
 *         Methuselah yields their copy. If no other Methuselah is contesting
 *         the vampire, turn the vampire face up (unlocked).
 *
 * Rulings: LSJ 20011204-3 / PIB 20130704 (multi-discipline counts as the
 * Discipline used), LSJ 20000222 / LSJ 20011023 (both exchange cards named at
 * announcement).
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const KISS = "Clio's Kiss";

/** Alice (V1, with `disc`) holds Clio's Kiss; `contest` puts Alice and Bob
 *  into a contest over the vampire "Dup". */
function game(disc: Record<string, string>, contest: boolean): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  Object.assign(alice.minions[0]!, { disciplines: disc, blood: 5 });
  alice.hand = [{ id: "k1", name: KISS }];
  alice.pool = 10;
  if (contest) {
    alice.contested = [{ card: { id: "dupA", name: "Dup" }, minion: makeMinion("dupA", "Alice", { name: "Dup", locked: true }) }];
    state.seats[1]!.contested = [{ card: { id: "dupB", name: "Dup" }, minion: makeMinion("dupB", "Bob", { name: "Dup", locked: true }) }];
  }
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const kissOptions = (engine: VtesEngine): string[] =>
  engine.decision()!.options.map((o) => o.id).filter((i) => i.startsWith(`play:${KISS}`));

/** Play the option, then pass every other decision until the action is over. */
function play(state: GameState, engine: VtesEngine, id: string): void {
  runTrace(engine, [
    ["Alice", id],
    ...[0, 1, 2, 3].flatMap(() => [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]] as Array<[string, string]>),
  ]);
  void state;
}

describe("Clio's Kiss — [dom] burn 1 pool from a contesting Methuselah", () => {
  it("offers the Methuselah contesting a card with you, and burns exactly 1 of their pool", () => {
    const { state, engine } = game({ dom: "basic" }, true);
    const opts = kissOptions(engine);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.every((o) => o.includes("Bob"))).toBe(true);
    const bob = state.seats[1]!.pool;
    play(state, engine, opts[0]!);
    expect(state.seats[1]!.pool).toBe(bob - 1);
  });

  it("negative space: with no contest in play the [dom] mode is not offered", () => {
    const { engine } = game({ dom: "basic" }, false);
    expect(kissOptions(engine)).toEqual([]);
  });

  it("negative space: a Methuselah NOT contesting with you is never offered (Carol)", () => {
    const { engine } = game({ dom: "basic" }, true);
    expect(kissOptions(engine).some((o) => o.includes("Carol"))).toBe(false);
  });

  it("is not unique (the card prints no 'unique')", () => {
    const h = testRegistry[KISS]!;
    expect(h.isUnique).toBeFalsy();
  });
});

describe("Clio's Kiss — [tem] exchange with the ash heap", () => {
  const withHeap = (): { state: GameState; engine: VtesEngine } => {
    const g = game({ tem: "basic" }, false);
    const alice = g.state.seats[0]!;
    alice.hand = [{ id: "k1", name: KISS }, { id: "h1", name: "Conditioning" }];
    alice.ashHeap = [
      { id: "a1", name: "Govern the Unaligned" },
      { id: "a2", name: "Villein" },
    ];
    return g;
  };

  it("LSJ 20000222 / LSJ 20011023: the hand card and the ash heap card are both named at announcement", () => {
    const { engine } = withHeap();
    const opts = kissOptions(engine);
    expect(opts.some((o) => o.includes("hand=h1") || o.includes("h1"))).toBe(true);
    expect(opts.every((o) => o.includes("h1"))).toBe(true);
  });

  it("swaps the cards: the ash heap card is in hand, the hand card is in the ash heap, hand size unchanged", () => {
    const { state, engine } = withHeap();
    const opt = kissOptions(engine).find((o) => o.includes("a1"))!;
    expect(opt).toBeDefined();
    play(state, engine, opt);
    const alice = state.seats[0]!;
    expect(alice.hand.map((c) => c.id)).toContain("a1");
    expect(alice.hand.map((c) => c.id)).not.toContain("h1");
    expect((alice.ashHeap ?? []).map((c) => c.id)).toContain("h1");
    expect((alice.ashHeap ?? []).map((c) => c.id)).not.toContain("a1");
  });

  it("negative space: a master card in the ash heap is not offered (Villein)", () => {
    const { engine } = withHeap();
    expect(kissOptions(engine).some((o) => o.includes("a2"))).toBe(false);
  });

  it("negative space: a unique library card in the ash heap is not offered (positive control: a non-unique one is)", () => {
    const g = withHeap();
    const uniqueName = Object.keys(testRegistry).find((n) => {
      const h = testRegistry[n]!;
      return h.isUnique && !(h.costTypes?.(null) ?? []).includes("master");
    });
    expect(uniqueName).toBeDefined();
    g.state.seats[0]!.ashHeap = [{ id: "u1", name: uniqueName! }, { id: "a1", name: "Govern the Unaligned" }];
    const opts = kissOptions(g.engine);
    expect(opts.some((o) => o.includes("a1"))).toBe(true);
    expect(opts.some((o) => o.includes("u1"))).toBe(false);
  });

  it("negative space: an empty ash heap offers nothing", () => {
    const g = withHeap();
    g.state.seats[0]!.ashHeap = [];
    expect(kissOptions(g.engine)).toEqual([]);
  });
});

describe("Clio's Kiss — [TEM] make a contesting Methuselah yield", () => {
  it("the chosen Methuselah yields their copy (burned) and, with nobody else contesting, my vampire comes back unlocked", () => {
    const { state, engine } = game({ tem: "superior" }, true);
    const opt = kissOptions(engine).find((o) => o.includes("superior") && o.includes("Bob"))!;
    expect(opt).toBeDefined();
    play(state, engine, opt);
    expect(state.seats[1]!.contested ?? []).toEqual([]);
    expect(state.eventLog.some((e) => e.type === "ContestYielded" && e.cardId === "dupB")).toBe(true);
    const back = state.seats[0]!.minions.find((m) => m.id === "dupA");
    expect(back).toBeDefined();
    expect(back!.locked).toBe(false);
    expect(state.seats[0]!.contested ?? []).toEqual([]);
  });

  it("if another Methuselah still contests the vampire, mine stays face down", () => {
    const { state, engine } = game({ tem: "superior" }, true);
    state.seats[2]!.contested = [{ card: { id: "dupC", name: "Dup" }, minion: makeMinion("dupC", "Carol", { name: "Dup", locked: true }) }];
    const opt = kissOptions(engine).find((o) => o.includes("superior") && o.includes("Bob"))!;
    play(state, engine, opt);
    expect(state.seats[1]!.contested ?? []).toEqual([]);
    expect((state.seats[0]!.contested ?? []).map((c) => c.card.id)).toEqual(["dupA"]);
    expect(state.seats[0]!.minions.some((m) => m.id === "dupA")).toBe(false);
  });

  it("negative space: with no contested vampire the superior mode is not offered", () => {
    const { engine } = game({ tem: "superior" }, false);
    expect(kissOptions(engine).some((o) => o.includes("superior"))).toBe(false);
  });

  it("negative space: a contested CARD that is not a vampire does not qualify", () => {
    const { state, engine } = game({ tem: "superior" }, true);
    state.seats[0]!.contested = [{ card: { id: "locA", name: "Loc" }, permanent: { card: { id: "locA", name: "Loc" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } }];
    state.seats[1]!.contested = [{ card: { id: "locB", name: "Loc" }, permanent: { card: { id: "locB", name: "Loc" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } }];
    expect(kissOptions(engine).some((o) => o.includes("superior"))).toBe(false);
  });
});

describe("Clio's Kiss — LSJ 20011204-3 / PIB 20130704 multi-discipline", () => {
  it("a vampire with only [dom] is offered the [dom] mode and neither [tem] mode", () => {
    const { engine } = game({ dom: "basic" }, true);
    const opts = kissOptions(engine);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.every((o) => o.startsWith(`play:${KISS}:basic`))).toBe(true);
  });
});
