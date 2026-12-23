import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { hasFlight } from "../../src/engine/derived.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Concordance (3.395): "+1 stealth action. [ser] Ⓓ Bleed. If more than 1 pool is bled with this
// action, ignore the excess. [dai] Requires an infernal vampire. Put this card on this vampire. This
// vampire treats aggravated damage as normal damage and gets +1 strength and -1 stealth. [DAI] As
// [dai] above, and this vampire gets flight. During your influence phase, this vampire can burn 1
// blood to unlock."  LSJ 20090207: once played, [dai]/[DAI] keep applying if the vampire stops
// being infernal.

const N = "Concordance";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));
function setup(disc: Record<string, "inferior" | "superior">, infernal: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: disc, infernal });
  state.seats[0]!.hand = [{ id: "cc", name: N }];
  return state;
}
function run(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
const attached = (state: GameState) => find(state, "V1").attached.find((p) => p.card.name === N);

describe("Concordance (100395)", () => {
  it("[dai] requires an infernal vampire (positive control: same fixture, infernal)", () => {
    const no = plays(new VtesEngine(setup({ dai: "inferior" }, false), testRegistry));
    const yes = plays(new VtesEngine(setup({ dai: "inferior" }, true), testRegistry));
    expect(no).toEqual([]);
    expect(yes.length).toBeGreaterThan(0);
  });
  it("[dai] puts the card on the vampire: +1 strength, -1 stealth, aggravated as normal; no flight, no influence unlock", () => {
    const state = setup({ dai: "inferior" }, true);
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e)[0]!);
    run(e, state);
    const p = attached(state)!;
    expect(p).toBeDefined();
    expect(p.statics.strength).toBe(1);
    expect(p.statics.stealth).toBe(-1);
    expect(p.statics.treatsAggravatedAsNormalInCombat).toBe(true);
    expect(hasFlight(find(state, "V1"))).toBe(false);
    expect(p.statics.influenceUnlockForBlood).toBeUndefined();
    expect(find(state, "V1").blood).toBe(4); // blood cost 1
  });
  it("[DAI] adds flight and the influence unlock", () => {
    const state = setup({ dai: "superior" }, true);
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e).find((x) => x.includes(":superior:")) ?? plays(e)[0]!);
    run(e, state);
    const p = attached(state)!;
    expect(p.statics).toMatchObject({ strength: 1, stealth: -1, grantsFlight: true, influenceUnlockForBlood: 1 });
    expect(hasFlight(find(state, "V1"))).toBe(true);
  });
  it("LSJ 20090207: once played, the statics stay when the vampire stops being infernal", () => {
    const state = setup({ dai: "inferior" }, true);
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e)[0]!);
    run(e, state);
    find(state, "V1").infernal = false;
    const p = attached(state)!;
    expect(p.statics.strength).toBe(1);
    expect(p.statics.treatsAggravatedAsNormalInCombat).toBe(true);
  });
  it("[ser] is a +1 stealth bleed capped at 1, needs no infernal, and attaches nothing and gives no strength", () => {
    const state = setup({ ser: "inferior" }, false);
    const e = new VtesEngine(state, testRegistry);
    const before = state.seats[1]!.pool;
    const p = plays(e);
    expect(p.length).toBeGreaterThan(0);
    e.choose(p[0]!);
    for (let i = 0; i < 80 && e.decision() && !state.eventLog.some((x) => x.type === "ActionResolved"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    const ann = state.eventLog.find((x) => x.type === "ActionAnnounced");
    expect(ann).toMatchObject({ directed: true });
    expect(attached(state)).toBeUndefined();
    expect(state.seats[1]!.pool).toBe(before - 1); // bleed 1 only, the cap holds
  });
  it("[ser] ignores the excess: a +2 bleed bonus on the vampire still bleeds only 1 pool", () => {
    const state = setup({ ser: "inferior" }, false);
    find(state, "V1").attached.push({ card: { id: "bz", name: "Bonus" }, controller: "Alice", locked: false, usedThisPhase: false, statics: { bleed: 2 }, tags: [] });
    const e = new VtesEngine(state, testRegistry);
    const before = state.seats[1]!.pool;
    e.choose(plays(e)[0]!);
    for (let i = 0; i < 80 && e.decision() && !state.eventLog.some((x) => x.type === "ActionResolved"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(state.seats[1]!.pool).toBe(before - 1);
  });
});

describe("Concordance [DAI] influence-phase unlock", () => {
  function influence(locked: boolean, blood: number, ready = true) {
    const state = setup({ dai: "superior" }, true);
    state.seats[0]!.hand = [];
    const v = find(state, "V1");
    v.attached.push({ card: { id: "cc1", name: N }, controller: "Alice", locked: false, usedThisPhase: false,
      statics: { influenceUnlockForBlood: 1 }, tags: [N] });
    Object.assign(v, { locked, blood, inTorpor: !ready });
    return state;
  }
  function toInfluence(e: VtesEngine, state: GameState): boolean {
    for (let i = 0; i < 60 && e.decision(); i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id.includes("influenceUnlock"))) return true;
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && (tf.phase === "discard" || tf.seat !== "Alice")) return false;
      e.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id);
    }
    return false;
  }
  it("offers the unlock to a locked ready bearer with blood, burns 1 blood and unlocks", () => {
    const state = influence(true, 3);
    const e = new VtesEngine(state, testRegistry);
    expect(toInfluence(e, state)).toBe(true);
    e.choose(ids(e).find((x) => x.includes("influenceUnlock"))!);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(2);
  });
  it("not offered when unlocked, bloodless, or in torpor (negative space)", () => {
    for (const [locked, blood, ready] of [[false, 3, true], [true, 0, true], [true, 3, false]] as const) {
      const state = influence(locked, blood, ready);
      expect(toInfluence(new VtesEngine(state, testRegistry), state), `${locked}/${blood}/${ready}`).toBe(false);
    }
  });
});
