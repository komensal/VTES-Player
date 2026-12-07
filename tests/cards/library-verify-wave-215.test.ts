/**
 * Wave 215 — Botched Move (100241).
 *
 *   "Only usable as the opposing minion plays a card that requires a
 *   Discipline. The opposing minion's controller reveals the top two cards of
 *   his or her library (before drawing to replace). If another copy of the
 *   same combat card is revealed, the played card is canceled (cost is still
 *   paid), the opposing minion takes 1 unpreventable damage, and all revealed
 *   copies are burned. A minion may play only one Botched Move each combat."
 *
 *   RTR 19970630: damage is environmental.
 *   LSJ 20070214: playable against any combat card, even at end of round.
 *   LSJ 20081120-2: not affected by Dark Influences in play.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function opts(engine: VtesEngine): Array<{ id: string }> {
  return (engine.decision()?.options ?? []) as Array<{ id: string }>;
}
function ids(engine: VtesEngine): string[] {
  return opts(engine).map((o) => o.id);
}
function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
  return true;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    step(engine);
  }
  return false;
}
function ash(state: GameState, seat: number): string[] {
  return (state.seats[seat]!.ashHeap ?? []).map((c) => c.name);
}

/** Alice's V1 (cel basic) is blocked by Bob's M; Bob holds Botched Move. */
function setup(aliceHand: string[], aliceLibrary: string[], bobHand: string[] = ["Botched Move"]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { cel: "basic" }, blood: 5, capacity: 5, strength: 1 });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5, capacity: 5, strength: 1 });
  state.seats[0]!.hand.push(...aliceHand.map((name, i) => ({ id: `a215h${i}`, name })));
  state.seats[0]!.library.unshift(...aliceLibrary.map((name, i) => ({ id: `a215l${i}`, name })));
  state.seats[1]!.hand.push(...bobHand.map((name, i) => ({ id: `b215h${i}`, name })));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
/** Plays the card for Alice; returns the blood V1 burned as the card's cost. */
function alicePlays(engine: VtesEngine, name: string): number[] {
  expect(walkTo(engine, `play:${name}`)).toBe(true);
  const mark = engine.state.eventLog.length;
  const dp = engine.decision()!;
  expect(dp.seat).toBe("Alice");
  runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith(`play:${name}`))!]]);
  // The player of the card has the first word in its as-played window.
  if (engine.decision()?.seat === "Alice" && engine.decision()!.window === "card.asPlayed") {
    runTrace(engine, [["Alice", "pass"]]);
  }
  return engine.state.eventLog.slice(mark).filter((e) => e.type === "BloodBurned" && e.minion === "V1").map((e) => (e as { amount: number }).amount);
}
/** Bob plays Botched Move and the as-played windows close (everyone passes). */
function bobBotches(engine: VtesEngine): void {
  runTrace(engine, [["Bob", botched(engine)!]]);
  for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) step(engine);
}
const botched = (engine: VtesEngine) => ids(engine).find((o) => o.startsWith("play:Botched Move"));

describe("Botched Move (100241)", () => {
  it("a revealed copy cancels the played card: cost still paid, 1 env damage, copies burned, replaced after the reveal", () => {
    const { state, engine } = setup(["Blur"], ["Dodge", "Blur"]);
    const handBefore = state.seats[0]!.hand.length;
    const paidAtPlay = alicePlays(engine, "Blur");
    // The replacement draw waits for the reveal (before drawing to replace).
    expect(state.seats[0]!.hand.length).toBe(handBefore - 1);
    expect(engine.decision()!.seat).toBe("Bob");
    const b = botched(engine);
    expect(b).toBeDefined();
    bobBotches(engine);
    // Reveal of both top cards.
    expect(state.eventLog.filter((e) => e.type === "LibraryTopRevealed").map((e) => (e as { name: string }).name)).toEqual(["Dodge", "Blur"]);
    // Cancelled; cost (1 blood) still paid, then 1 environmental damage.
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Blur")).toBe(true);
    // Cost still paid: Blur's 1 blood was burned when it was played.
    expect(paidAtPlay).toEqual([1]);
    const env = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null);
    expect(env).toHaveLength(1);
    expect((env[0] as { amount: number }).amount).toBe(1);
    // Both Blurs (the played one and the revealed copy) are burned; the
    // revealed non-copy stays and is then drawn as the replacement.
    expect(ash(state, 0).filter((n) => n === "Blur")).toHaveLength(2);
    expect(state.seats[0]!.library.map((c) => c.name)).not.toContain("Blur");
    expect(state.seats[0]!.hand.map((c) => c.name)).toContain("Dodge");
    expect(state.seats[0]!.hand.length).toBe(handBefore);
    // Botched Move itself was played.
    expect(ash(state, 1)).toContain("Botched Move");
  });

  it("no copy among the top two: nothing is cancelled, nothing burned, the card still works", () => {
    const { state, engine } = setup(["Blur"], ["Dodge", "Dodge"]);
    const paidAtPlay = alicePlays(engine, "Blur");
    bobBotches(engine);
    expect(state.eventLog.filter((e) => e.type === "LibraryTopRevealed")).toHaveLength(2);
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "LibraryTopBurned")).toBe(false);
    // Blur's blood is paid (1) and no damage was inflicted.
    // Cost still paid: Blur's 1 blood was burned when it was played.
    expect(paidAtPlay).toEqual([1]);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null)).toBe(false);
    expect(ash(state, 0)).not.toContain("Dodge");
    expect(ash(state, 1)).toContain("Botched Move");
  });

  it("a copy only in the THIRD place is not revealed", () => {
    const { state, engine } = setup(["Blur"], ["Dodge", "Dodge", "Blur"]);
    alicePlays(engine, "Blur");
    bobBotches(engine);
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "LibraryTopBurned")).toBe(false);
  });

  it("is not offered against a card that requires no Discipline", () => {
    const { state, engine } = setup(["Backstep"], ["Dodge", "Backstep"]);
    alicePlays(engine, "Backstep");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(botched(engine)).toBeUndefined();
    expect(state.eventLog.some((e) => e.type === "LibraryTopRevealed")).toBe(false);
  });

  it("is not offered against a card the controller's own minion plays on the same side (only the OPPOSING minion's)", () => {
    // Bob's M plays Botched Move only against Alice's cards: Alice never
    // holds an offer against her own Blur.
    const { engine } = setup(["Blur", "Botched Move"], ["Dodge", "Blur"], []);
    alicePlays(engine, "Blur");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(botched(engine)).toBeUndefined();
  });

  it("LSJ 20081120-2: is not affected by a Dark Influences in play", () => {
    const { state, engine } = setup(["Blur"], ["Dodge", "Blur"]);
    state.seats[2]!.permanents.push({
      card: { id: "dk0", name: "Dark Influences" },
      locked: false,
      attached: [],
      statics: {},
      tags: [],
    } as never);
    alicePlays(engine, "Blur");
    bobBotches(engine);
    // The cancel stands and Dark Influences is NOT burned.
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Blur")).toBe(true);
    expect(state.seats[2]!.permanents.map((p) => p.card.name)).toContain("Dark Influences");
    expect(ash(state, 1)).toContain("Botched Move");
  });

  it("RTR 19970630: the damage is environmental (no source minion)", () => {
    const { state, engine } = setup(["Blur"], ["Dodge", "Blur"]);
    alicePlays(engine, "Blur");
    bobBotches(engine);
    const dmg = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null);
    expect(dmg).toHaveLength(1);
    expect((dmg[0] as { amount: number; source: unknown }).amount).toBe(1);
    expect((dmg[0] as { source: unknown }).source).toBeNull();
  });

  it("a minion may play only one Botched Move each combat", () => {
    // Increased Strength [pot] first, Body Flare [pro] later in the
    // same combat: both require a Discipline, M holds two Botched Moves.
    const { state, engine } = setup(["Increased Strength", "Body Flare"], ["Dodge", "Dodge", "Dodge", "Dodge"], ["Botched Move", "Botched Move"]);
    Object.assign(find(state, "V1"), { disciplines: { pot: "basic", pro: "basic" }, blood: 50, capacity: 50 });
    Object.assign(find(state, "M"), { blood: 50, capacity: 50 });
    alicePlays(engine, "Increased Strength");
    expect(botched(engine)).toBeDefined();
    bobBotches(engine);
    expect(ash(state, 1).filter((n) => n === "Botched Move")).toHaveLength(1);
    expect(state.seats[1]!.hand.map((c) => c.name)).toContain("Botched Move");
    // Same combat, later window: M may not play the second one.
    expect(walkTo(engine, "play:Body Flare")).toBe(true);
    alicePlays(engine, "Body Flare");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(botched(engine)).toBeUndefined();
    expect(ash(state, 1).filter((n) => n === "Botched Move")).toHaveLength(1);
  });

  it("LSJ 20070214: playable against a combat card played at the end of the round", () => {
    const { state, engine } = setup(["Revelation of Wrath"], ["Dodge", "Revelation of Wrath"]);
    Object.assign(find(state, "V1"), { disciplines: { ser: "basic" }, blood: 50, capacity: 50 });
    Object.assign(find(state, "M"), { blood: 50, capacity: 50 });
    for (let i = 0; i < 60 && engine.decision()?.window !== "combat.endOfRound"; i++) step(engine);
    expect(engine.decision()!.window).toBe("combat.endOfRound");
    // "Only usable if the foe inflicted heavy damage this round": say it did.
    combat(state)!.foeDamageRound = { acting: { total: 2, aggravated: 0 }, opposing: { total: 0, aggravated: 0 } } as never;
    alicePlays(engine, "Revelation of Wrath");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(botched(engine)).toBeDefined();
    bobBotches(engine);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Revelation of Wrath")).toBe(true);
  });
});

// All three rulings (RTR 19970630, LSJ 20070214, LSJ 20081120-2) are named
// in the tests above.
