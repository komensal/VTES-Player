/**
 * Wave 495 — Frozen Object (100795), 3.795. docs/frozen-object-design.md
 *
 * "+1 stealth action. A Methuselah can have only one Frozen Object.
 *  [ser] Ⓓ Look at a Methuselah's hand and discard all equipment cards from it.
 *  [tem] Put this card on this vampire. If this vampire blocks a directed
 *        action, you can burn this card to inflict 2 unpreventable
 *        environmental damage on the acting minion before block resolution.
 *  [TEM] Put this card in play. You can burn this card after a minion
 *        successfully bleeds you to inflict 2 unpreventable environmental
 *        damage on them."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Frozen Object";
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`missing minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const actionFrame = (state: GameState) => {
  const f = state.frames.find((c) => c.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
  engine.choose(pick.id);
}
function play(engine: VtesEngine, prefix: string): void {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  expect(option, `missing ${prefix}; offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}
function finish(engine: VtesEngine, state: GameState): { seat: string; id: string; window: string }[] {
  const seen: { seat: string; id: string; window: string }[] = [];
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) {
    const dp = engine.decision()!;
    seen.push(...dp.options.map((o) => ({ seat: dp.seat, id: o.id, window: dp.window })));
    passive(engine);
  }
  return seen;
}
const entry = (id: string): PermanentInPlay => ({
  card: { id, name: NAME }, locked: false, usedThisPhase: false, statics: {}, tags: [NAME],
} as PermanentInPlay);
const inAsh = (state: GameState, seat: string, cardId: string) =>
  (seatOf(state, seat).ashHeap ?? []).some((c) => c.id === cardId);

function mainGame(setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, disciplines: { tem: "superior", ser: "superior" } });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  state.seats[0]!.hand = [{ id: "fo", name: NAME }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const SER = (b: string) => `play:${NAME}:basic:V1:${b}:`;

describe("Frozen Object [ser] (100795)", () => {
  it("looks at the hand and discards ONLY the equipment, gaining no blood", () => {
    const { state, engine } = mainGame((s) => {
      s.seats[1]!.hand = [{ id: "mg", name: ".44 Magnum" }, { id: "cg", name: "Cloak the Gathering" }];
    });
    const before = find(state, "V1").blood;
    play(engine, SER("Bob"));
    finish(engine, state);
    const bob = seatOf(state, "Bob");
    expect(bob.hand.map((c) => c.id)).toContain("cg");
    expect(bob.hand.map((c) => c.id)).not.toContain("mg");
    expect(inAsh(state, "Bob", "mg")).toBe(true);
    expect(find(state, "V1").blood).toBe(before);
    expect(state.eventLog.some((e) => e.type === "CardsRevealed")).toBe(true);
  });
  it("is directed: another Methuselah only (Bob and Carol offered, not oneself)", () => {
    const { engine } = mainGame();
    expect(ids(engine).some((i) => i.startsWith(SER("Bob")))).toBe(true);
    expect(ids(engine).some((i) => i.startsWith(SER("Carol")))).toBe(true);
    expect(ids(engine).some((i) => i.startsWith(SER("Alice")))).toBe(false);
  });
  it("A Methuselah can have only one: not offered once one is in play (positive control before)", () => {
    const { engine } = mainGame();
    expect(ids(engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(true);
    const held = mainGame((s) => { find(s, "V1").attached.push(entry("fo0")); });
    expect(ids(held.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(false);
  });
});

describe("Frozen Object [tem] / [TEM] play", () => {
  it("[tem] puts the card ON this vampire", () => {
    const { state, engine } = mainGame();
    play(engine, `play:${NAME}:basic:V1:tem:`);
    finish(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fo")).toBe(true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "fo")).toBe(false);
  });
  it("[TEM] puts the card in play at the seat, not on the vampire", () => {
    const { state, engine } = mainGame();
    play(engine, `play:${NAME}:superior:V1:`);
    finish(engine, state);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "fo")).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fo")).toBe(false);
  });
});

/** Alice's V1 bleeds Bob; Bob's M (intercept) blocks. */
function blocked(setup: (s: GameState) => void, action = "bleed:V1") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  find(state, "M").attached.push({ card: { id: "eyes", name: "test intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] } as PermanentInPlay);
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  play(engine, action);
  for (let i = 0; i < 20 && !ids(engine).includes("block:M"); i++) passive(engine);
  engine.choose("block:M");
  return { state, engine };
}
const BURN_BLOCK = `ability:${NAME}:fo:burnBlock`;
const onM = (s: GameState) => { find(s, "M").attached.push(entry("fo")); };

/** Walk the block attempt; return every (seat, id) offered, stopping at `stopAt`. */
function scanBlock(engine: VtesEngine, state: GameState, stopAt?: string): { seat: string; id: string }[] {
  const seen: { seat: string; id: string }[] = [];
  for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "blockAttempt") && engine.decision(); i++) {
    const dp = engine.decision()!;
    seen.push(...dp.options.map((o) => ({ seat: dp.seat, id: o.id })));
    if (stopAt && dp.options.some((o) => o.id === stopAt)) return seen;
    passive(engine);
  }
  return seen;
}

describe("Frozen Object [tem]: the blocker burns it before block resolution", () => {
  it("offered to the blocker's controller; burning inflicts 2 unpreventable environmental damage on the acting minion", () => {
    const { state, engine } = blocked(onM);
    const seen = scanBlock(engine, state, BURN_BLOCK);
    expect(seen.find((x) => x.id === BURN_BLOCK)?.seat).toBe("Bob");
    const before = find(state, "V1").blood;
    engine.choose(BURN_BLOCK);
    expect(find(state, "V1").blood).toBe(before - 2);
    expect(find(state, "M").attached.some((p) => p.card.id === "fo")).toBe(false);
    expect(inAsh(state, "Bob", "fo")).toBe(true);
  });
  it("G00116: the acting minion leaving the ready region ends the action and the blocker is not locked", () => {
    const { state, engine } = blocked((s) => { onM(s); find(s, "V1").blood = 1; });
    scanBlock(engine, state, BURN_BLOCK);
    engine.choose(BURN_BLOCK);
    expect(find(state, "V1").inTorpor || find(state, "V1").torporPending !== undefined).toBe(true);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt") && engine.decision(); i++) passive(engine);
    expect(find(state, "M").locked).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
  it("G00116 positive control: an actor who stays ready (mends the damage) still fights the block", () => {
    const { state, engine } = blocked((s) => { onM(s); find(s, "V1").blood = 3; });
    scanBlock(engine, state, BURN_BLOCK);
    engine.choose(BURN_BLOCK);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt") && engine.decision(); i++) passive(engine);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });
  // G00086 (LSJ 20011204-3, PIB 20130704): not applicable — [ser] and [tem]
  // are separate single-discipline modes, none is a multi-discipline card.
  it("NEGATIVE: only a DIRECTED action — an undirected one (a hunt) blocked by the same vampire does not offer it", () => {
    const { state, engine } = blocked(onM, "hunt:V1");
    expect(actionFrame(state)?.directed).toBe(false);
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(scanBlock(engine, state).some((x) => x.id === BURN_BLOCK)).toBe(false);
  });
  it("NEGATIVE: not offered when the card sits on a minion that is not the blocker", () => {
    const { state, engine } = blocked((s) => {
      s.seats[1]!.minions.push(makeMinion("W2", "Bob", { blood: 5, capacity: 8 }));
      find(s, "W2").attached.push(entry("fo"));
    });
    expect(scanBlock(engine, state).some((x) => x.id === BURN_BLOCK)).toBe(false);
  });
  it("NEGATIVE: not offered for the acting Methuselah's own copy, nor for the seat variant", () => {
    const own = blocked((s) => { find(s, "V1").attached.push(entry("fo")); });
    expect(scanBlock(own.engine, own.state).some((x) => x.id === BURN_BLOCK)).toBe(false);
    const seatLevel = blocked((s) => { seatOf(s, "Bob").permanents.push(entry("fo")); });
    expect(scanBlock(seatLevel.engine, seatLevel.state).filter((x) => x.id.startsWith(`ability:${NAME}`))).toEqual([]);
  });
});

describe("Frozen Object [TEM]: burn after a minion successfully bleeds you", () => {
  const BURN_BLEED = `ability:${NAME}:fo:burnBleed`;
  function bled(setup: (s: GameState) => void, bleed = 1) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 8, capacity: 8, bleedAmount: bleed });
    seatOf(state, "Bob").permanents.push(entry("fo"));
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "bleed:V1");
    const seen = finish(engine, state);
    return { state, engine, seen };
  }
  it("is offered to the bled Methuselah in the after-resolution window", () => {
    const { seen } = bled(() => {});
    const o = seen.find((x) => x.id === BURN_BLEED);
    expect(o).toBeDefined();
    expect(o!.seat).toBe("Bob");
    expect(o!.window).toBe("action.afterResolution");
  });
  it("burns the card and inflicts 2 environmental damage on the bleeder", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 8, capacity: 8 });
    seatOf(state, "Bob").permanents.push(entry("fo"));
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "bleed:V1");
    for (let i = 0; i < 40 && !ids(engine).includes(BURN_BLEED); i++) passive(engine);
    expect(ids(engine)).toContain(BURN_BLEED);
    const before = find(state, "V1").blood;
    engine.choose(BURN_BLEED);
    expect(find(state, "V1").blood).toBe(before - 2);
    expect(seatOf(state, "Bob").permanents.some((p) => p.card.id === "fo")).toBe(false);
    expect(inAsh(state, "Bob", "fo")).toBe(true);
  });
  it("NEGATIVE: not offered when the bleed was aimed at another Methuselah", () => {
    const { seen } = bled((s) => { seatOf(s, "Bob").permanents.pop(); seatOf(s, "Carol").permanents.push(entry("fo")); });
    expect(seen.some((x) => x.id === BURN_BLEED)).toBe(false);
  });
  it("NEGATIVE: not offered when the bleed was for zero (not a successful bleed, p. 21)", () => {
    const { seen } = bled(() => {}, 0);
    expect(seen.some((x) => x.id === BURN_BLEED)).toBe(false);
  });
});
