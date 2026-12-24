/**
 * Wave 469 (section 3, 2026-12-24 batch): Esprit de Corps (100663), rebuilt
 * whole (the spec was +strength/+1 stealth combat-style modes).
 *
 * Printed: "+1 stealth action. Unique.
 * [pot][pre] Put this card in play and unlock this vampire. Minions you control
 * get +1 strength. Burn this card during your unlock phase.
 * [POT][PRE] As above, and you can burn this card to cancel an action card
 * requiring Dementation [dem], Dominate [dom] or Presence [pre] that would
 * target you (or a card you control) as it is played."
 *
 * Rulings: G00058 (cancel, LSJ 20061207/20061013/20080630/20011023,
 * ANK 20190104, RBK cancel-a-card, LSJ 19980212, LSJ 20030224, LSJ 20060106),
 * G00061 (RBK cancel-a-card, RTR 20001020, ANK 20200813-2),
 * G00155 (RBK cancel-a-card, ANK 20260216).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { auraBonus } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Esprit de Corps";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function passive(e: VtesEngine): void {
  const dp = e.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(e, [[dp.seat, o.id]]);
}
function until(e: VtesEngine, match: (o: string) => boolean, limit = 200): string | undefined {
  for (let i = 0; i < limit && e.decision(); i++) {
    const hit = ids(e).find(match);
    if (hit) return hit;
    passive(e);
  }
  return undefined;
}
const entry = (controller: string, tags: string[]): PermanentInPlay =>
  ({ card: { id: "esp", name: N }, locked: false, usedThisPhase: false, statics: {}, tags, controller, aura: { scope: "controller", strength: 1 } }) as PermanentInPlay;

/** Alice's V1 plays the action. */
function build(disc: Record<string, "basic" | "superior">, locked = true): { state: GameState; e: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "esp", name: N }];
  Object.assign(find(state, "V1"), { blood: 5, disciplines: disc, locked });
  return { state, e: new VtesEngine(state, testRegistry) };
}
const playIds = (e: VtesEngine) => ids(e).filter((o) => o.startsWith(`play:${N}:`));
const held = (s: GameState) => s.seats[0]!.permanents.find((p) => p.card.name === N);

describe("Esprit de Corps — the action", () => {
  it("[pot][pre] needs BOTH Disciplines: pot alone or pre alone is not offered (positive control: both is)", () => {
    expect(playIds(build({ pot: "basic" }).e)).toEqual([]);
    expect(playIds(build({ pre: "basic" }).e)).toEqual([]);
    expect(playIds(build({ pot: "basic", pre: "basic" }, false).e).length).toBeGreaterThan(0);
  });

  it("basic: puts the card in play at the seat and unlocks the acting vampire; no superior tag", () => {
    const { state, e } = build({ pot: "basic", pre: "basic" }, false);
    const o = playIds(e).find((x) => x.includes(":basic:"))!;
    expect(o).toBeDefined();
    runTrace(e, [["Alice", o]]);
    for (let i = 0; i < 60 && e.decision() && !held(state); i++) passive(e);
    for (let i = 0; i < 12 && e.decision() && find(state, "V1").locked; i++) passive(e);
    const p = held(state);
    expect(p).toBeDefined();
    expect(p!.tags).not.toContain("superior");
    expect(find(state, "V1").locked).toBe(false);
  });

  it("superior [POT][PRE]: the card carries the superior tag", () => {
    const { state, e } = build({ pot: "superior", pre: "superior" }, false);
    const o = playIds(e).find((x) => x.includes(":superior:"))!;
    expect(o).toBeDefined();
    runTrace(e, [["Alice", o]]);
    for (let i = 0; i < 60 && e.decision() && !held(state); i++) passive(e);
    for (let i = 0; i < 12 && e.decision() && find(state, "V1").locked; i++) passive(e);
    expect(held(state)!.tags).toContain("superior");
    expect(find(state, "V1").locked).toBe(false);
  });

  it("is unique: not offered while the controller already has one in play", () => {
    const { state, e } = build({ pot: "basic", pre: "basic" }, false);
    expect(playIds(e).length).toBeGreaterThan(0);
    state.seats[0]!.permanents.push(entry("Alice", []));
    expect(playIds(new VtesEngine(state, testRegistry))).toEqual([]);
  });
});

describe("Esprit de Corps — \"Minions you control get +1 strength\"", () => {
  it("played for real: every minion of the controller gets +1; another Methuselah's do not", () => {
    const { state, e } = build({ pot: "basic", pre: "basic" }, false);
    const mineBefore = auraBonus(state, find(state, "V1"), "strength");
    const bobBefore = auraBonus(state, find(state, "M"), "strength");
    runTrace(e, [["Alice", playIds(e).find((x) => x.includes(":basic:"))!]]);
    for (let i = 0; i < 60 && e.decision() && !held(state); i++) passive(e);
    expect(held(state)).toBeDefined();
    expect(auraBonus(state, find(state, "V1"), "strength")).toBe(mineBefore + 1);
    expect(auraBonus(state, find(state, "M"), "strength")).toBe(bobBefore);
  });
});

/** Alice plays Intimidation (an action requiring [pre]) at Bob, who holds Esprit. */
function standoff(tags: string[], card = "Intimidation", alicePre = true) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "a0", name: card }];
  state.seats[1]!.permanents.push(entry("Bob", tags));
  Object.assign(find(state, "V1"), { blood: 5, disciplines: alicePre ? { pre: "superior" } : { dom: "superior" }, bleedAmount: 1 });
  const e = new VtesEngine(state, testRegistry);
  const o = ids(e).find((x) => x.startsWith(`play:${card}:`));
  if (!o) throw new Error(`${card} not offered: ${ids(e).join(" ")}`);
  runTrace(e, [["Alice", o]]);
  if (e.decision()?.seat === "Alice") runTrace(e, [["Alice", "pass"]]);
  return { state, e };
}
const CANCEL = `ability:${N}:esp:cancel`;

describe("Esprit de Corps — [POT][PRE] cancel (G00058, G00061, G00155)", () => {
  it("G00061: burns the card and cancels the action — no bleed, the minion is free to try again", () => {
    const { state, e } = standoff([N, "superior"]);
    expect(ids(e)).toContain(CANCEL);
    const pool = state.seats[1]!.pool;
    runTrace(e, [["Bob", CANCEL]]);
    for (let i = 0; i < 6 && e.decision(); i++) {
      if (ids(e).includes("bleed:V1")) break;
      passive(e);
    }
    expect(state.seats[1]!.permanents.some((p) => p.card.name === N)).toBe(false);
    expect(state.seats[1]!.pool).toBe(pool);
    expect(find(state, "V1").locked).toBe(false);
    // Free to attempt the same action again (not barred, unlike Denial of Aphrodite's Favor).
    expect(until(e, (o) => o.startsWith("play:Intimidation:") || o === "bleed:V1", 20)).toBeDefined();
  });

  it("negative: the basic card has no cancel", () => {
    const { e } = standoff([N]);
    expect(ids(e)).not.toContain(CANCEL);
  });

  it("[dom] counts too (positive control: Scouting Mission requires Dominate)", () => {
    const { e } = standoff([N, "superior"], "Scouting Mission", false);
    expect(ids(e)).toContain(CANCEL);
  });

  it("negative: not offered against an action card requiring none of [dem], [dom], [pre] (Computer Hacking)", () => {
    const { e } = standoff([N, "superior"], "Computer Hacking");
    expect(ids(e)).not.toContain(CANCEL);
  });

  it("negative: a bleed aimed at someone else does not 'target you' (Carol holds Esprit, Alice bleeds Bob)", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "a0", name: "Intimidation" }];
    state.seats[2]!.permanents.push(entry("Carol", [N, "superior"]));
    Object.assign(find(state, "V1"), { blood: 5, disciplines: { pre: "superior" }, bleedAmount: 1 });
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", ids(e).find((x) => x.startsWith("play:Intimidation:"))!]]);
    for (let i = 0; i < 4 && e.decision(); i++) {
      expect(ids(e)).not.toContain(CANCEL);
      if (state.frames.every((f) => f.kind !== "cardPlay")) break;
      passive(e);
    }
  });

  it("negative: only the controller is offered the cancel", () => {
    const { state, e } = standoff([N, "superior"]);
    const dp = e.decision()!;
    expect(dp.seat).toBe("Bob");
    state.seats[1]!.permanents[0]!.controller = "Carol";
    expect(new VtesEngine(state, testRegistry).decision()?.options.some((o) => o.id === CANCEL)).toBe(false);
  });
});

describe("Esprit de Corps — burn in your unlock phase", () => {
  const BURN = `ability:${N}:esp:burn`;
  it("the controller can burn it in their own unlock phase", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(entry("Alice", []));
    const e = new VtesEngine(state, testRegistry);
    expect(until(e, (o) => o === BURN, 400)).toBe(BURN);
    runTrace(e, [["Alice", BURN]]);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === N)).toBe(false);
  });

  it("not offered in another Methuselah's unlock phase", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(entry("Alice", []));
    const e = new VtesEngine(state, testRegistry);
    let seenOnBobs = false;
    for (let i = 0; i < 500 && e.decision(); i++) {
      const tf = state.frames[0]!;
      if (tf.kind === "turn" && tf.seat !== "Alice" && ids(e).includes(BURN)) seenOnBobs = true;
      passive(e);
    }
    expect(seenOnBobs).toBe(false);
  });
});

// G00058: not applicable here — "cards are not replaced / must be played immediately / the cancelled card was still
//   played" are engine-wide cancel-as-played behaviours pinned by out-of-turn-cancels.test.ts; this card cancels an
//   ACTION card, whose cost is paid only after the window (nothing to refund) and which is not "still played" for reuse.
// G00155 (ANK 20260216): not applicable — "the cost for a canceled NON-action card is still paid"; this card cancels
//   action cards only (negative: Esprit offers no cancel for any other card type, see the play.asAction gate).
// G00061 RTR 20001020, ANK 20200813-2: not applicable — cards not played from hand are not offered a window; political
//   actions are action cards and are covered by the same `asAction` gate.

// No independent reader: the `ctx.seat !== mine` guard in the ability enumerator — the engine itself never offers a
// seat-level permanent's ability to another seat unless the handler sets abilityAnySeat (engine.ts abilityOptionsFor).
