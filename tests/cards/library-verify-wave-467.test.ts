/**
 * Wave 467 (section 3, 2026-12-24 batch): Ex Nihilo (100669), rebuilt whole
 * (the spec was only +1 stealth).
 *
 * Printed: "+1 stealth action.
 * [nec] Put this card on this vampire. This vampire gets +1 stealth, inflicts
 * no damage in combat, and is immune to non-aggravated damage. This vampire
 * cannot gain blood (instead, any blood they would gain goes to the blood
 * bank). During your master phase, this vampire burns 1 blood or is burned.
 * You can burn this card during your unlock phase.
 * [NEC] As above, but you can burn this card during any Methuselah's unlock
 * phase."
 *
 * Rulings: ANK 20220503, LSJ 20040120, G00026, G00163 (ANK 20221019-2).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, PermanentStatics } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const CARD = "Ex Nihilo";
const FULL: PermanentStatics = {
  stealth: 1, dealsNoCombatDamage: true, immuneNonAggravated: true, cannotGainBlood: true,
};

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 80): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const held = (t: T, id: string) => find(t.state, id).attached.some((p) => p.card.name === CARD);

function entry(controller: string, statics: PermanentStatics, tags: string[] = [CARD]): PermanentInPlay {
  return { card: { id: "exn", name: CARD }, locked: false, usedThisPhase: false, statics: { ...statics }, tags, controller };
}

/** The action: Alice's V1 plays it for real. */
function build(): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "exn", name: CARD }];
  Object.assign(find(state, "V1"), { blood: 5, disciplines: { nec: "basic" } });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Ex Nihilo — the action", () => {
  it("[nec] a Necromancy vampire plays it and the card goes on that vampire with the printed statics", () => {
    const t = build();
    const hit = until(t, (o) => o.startsWith(`play:${CARD}:`));
    expect(hit).toBeDefined();
    runTrace(t.engine, [["Alice", hit!]]);
    for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision() && !held(t, "V1"); i++) passive(t);
    expect(held(t, "V1")).toBe(true);
    const p = find(t.state, "V1").attached.find((x) => x.card.name === CARD)!;
    expect(p.statics.stealth).toBe(1);
    expect(p.statics.dealsNoCombatDamage).toBe(true);
    expect(p.statics.immuneNonAggravated).toBe(true);
    expect(p.statics.cannotGainBlood).toBe(true);
    expect(p.tags).not.toContain("superior");
  });

  it("negative: a vampire without Necromancy is not offered the card", () => {
    const t = build();
    Object.assign(find(t.state, "V1"), { disciplines: { dom: "basic" } });
    expect(until(t, (o) => o.startsWith(`play:${CARD}:`), 20)).toBeUndefined();
  });
});

/** A combat: Alice's V1 (str 2) bleeds, Bob's M (str 2) blocks, hand strikes. */
function combat(onM: PermanentStatics | null, aggravated = false): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, strength: 2, disciplines: { tha: "superior" } });
  Object.assign(find(state, "M"), { blood: 6, strength: 2 });
  if (onM) find(state, "M").attached.push(entry("Bob", onM));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  if (aggravated) {
    const cf = state.frames.find((f) => f.kind === "combat");
    if (!cf || cf.kind !== "combat") throw new Error("no combat");
    cf.handStrikesAggravated.acting = true;
  }
  runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
  for (let i = 0; i < 30 && engine.decision() && state.frames.some((x) => x.kind === "combat"); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return { state, engine };
}

describe("Ex Nihilo — combat (G00026: immune means not inflicted)", () => {
  it("control: without the card both vampires lose blood to the hand strikes", () => {
    const t = combat(null);
    expect(find(t.state, "V1").blood).toBe(3);
    expect(find(t.state, "M").blood).toBe(3);
  });

  it("\"inflicts no damage in combat\": the bearer's strikes do nothing (only this clause on the card), the foe's still land", () => {
    const t = combat({ dealsNoCombatDamage: true });
    expect(find(t.state, "V1").blood).toBe(5); // M inflicted nothing (5 = 6 less the strike's own 1)
    expect(find(t.state, "M").blood).toBe(3); // M is not immune here
  });

  it("\"immune to non-aggravated damage\": the bearer takes none (only this clause), yet still strikes back", () => {
    const t = combat({ immuneNonAggravated: true });
    expect(find(t.state, "M").blood).toBe(5);
    expect(find(t.state, "V1").blood).toBe(3);
  });

  it("positive control for the immunity: aggravated damage DOES wound the bearer", () => {
    const t = combat({ immuneNonAggravated: true }, true);
    const m = find(t.state, "M");
    expect(m.inTorpor === true || !!m.torporPending || m.blood < 5).toBe(true);
  });

  it("the full card: neither side loses blood from the hand strikes", () => {
    const t = combat(FULL);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "M").blood).toBe(5);
  });

  it("LSJ 20040120: an owner who treats aggravated damage as normal is immune to it too (control: without that, aggravated wounds)", () => {
    const withNormal = combat({ immuneNonAggravated: true, treatsAggravatedAsNormalInCombat: true }, true);
    const m = find(withNormal.state, "M");
    expect(m.blood).toBe(5);
    expect(m.inTorpor === true || !!m.torporPending).toBe(false);
  });
});

describe("Ex Nihilo — cannot gain blood (G00163 ANK 20221019-2)", () => {
  const gain = (withCard: boolean): number => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    v.blood = 2;
    if (withCard) v.attached.push(entry("Alice", { cannotGainBlood: true }));
    const engine = new VtesEngine(state, testRegistry);
    engine.emit({ type: "BloodGained", minion: "V1", amount: 2 });
    return v.blood;
  };
  it("blood the bearer would gain is not gained; control: without the card it is", () => {
    expect(gain(true)).toBe(2);
    expect(gain(false)).toBe(4);
  });
});

/** Alice's V1 carries the card; run turns until a master-phase question or the limit. */
function upkeep(blood: number, tags: string[] = [CARD]): T {
  const state = threeSeatGame();
  const v = find(state, "V1");
  v.blood = blood;
  v.attached.push(entry("Alice", FULL, tags));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const UPKEEP = (o: string) => o.includes(":exNihiloUpkeep:");
const take = (t: T, suffix: string) => {
  const hit = until(t, (o) => o.endsWith(suffix));
  if (!hit) throw new Error(`never offered ${suffix}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};

describe("Ex Nihilo — master phase upkeep (ANK 20220503)", () => {
  it("ANK 20220503: the controller may burn 1 blood — the vampire stays", () => {
    const t = upkeep(3);
    take(t, ":exNihiloUpkeep:blood");
    expect(find(t.state, "V1").blood).toBe(2);
    expect(held(t, "V1")).toBe(true);
  });

  it("ANK 20220503: or have the vampire burned instead — the blood choice is the controller's", () => {
    const t = upkeep(3);
    take(t, ":exNihiloUpkeep:burn");
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
  });

  it("a vampire with no blood has no choice: burned at once, nothing asked", () => {
    const t = upkeep(0);
    for (let i = 0; i < 80 && t.engine.decision() && t.state.seats[0]!.minions.some((m) => m.id === "V1"); i++) {
      expect(ids(t).some(UPKEEP)).toBe(false);
      passive(t);
    }
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
  });

  it("negative: not asked in another Methuselah's master phase (Alice is asked only in hers)", () => {
    const t = upkeep(3);
    const seen: string[] = [];
    for (let i = 0; i < 400 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (dp.options.some((o) => UPKEEP(o.id))) { seen.push(dp.seat); runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.endsWith(":blood"))!.id]]); }
      else passive(t);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["Alice"]));
  });
});

describe("Ex Nihilo — burning the card in an unlock phase", () => {
  const BURN = `ability:${CARD}:exn:burn`;
  it("basic: the controller can burn it in their own unlock phase", () => {
    const t = upkeep(3);
    expect(until(t, (o) => o === BURN, 400)).toBe(BURN);
    runTrace(t.engine, [["Alice", BURN]]);
    expect(held(t, "V1")).toBe(false);
    expect(find(t.state, "V1").blood).toBe(3);
  });

  it("basic: not offered in another Methuselah's unlock phase (positive control: [NEC] is)", () => {
    const offeredToAliceOnBobsTurn = (tags: string[]): boolean => {
      const t = upkeep(3, tags);
      let inBobUnlock = false;
      for (let i = 0; i < 400 && t.engine.decision(); i++) {
        const dp = t.engine.decision()!;
        const tf = t.state.frames[0]!;
        const now = tf.kind === "turn" && tf.seat === "Bob" && tf.phase === "unlock";
        if (inBobUnlock && !now) return false;
        if (now) {
          inBobUnlock = true;
          if (dp.seat === "Alice" && dp.options.some((o) => o.id === BURN)) return true;
        }
        passive(t);
      }
      return false;
    };
    expect(offeredToAliceOnBobsTurn([CARD])).toBe(false);
    expect(offeredToAliceOnBobsTurn([CARD, "superior"])).toBe(true);
  });
});
