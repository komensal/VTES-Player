/**
 * Wave 468 (section 3, 2026-12-24 batch): The Eternal Mask (100665), rebuilt
 * whole (the spec had only the [ser] bleed; unprinted `unique`).
 *
 * Printed: "+1 stealth action.
 * [ser] Ⓓ Bleed with +1 bleed.
 * [SER] Put this card on this vampire and move a unique vampire from any ash
 * heap to your ready region with any amount of blood from this acting vampire.
 * The attached minion cannot perform actions, block, play reaction cards or
 * cast votes or ballots. You can burn this card and the chosen vampire during
 * any unlock phase."
 *
 * Rulings: LSJ 20070928-1, LSJ 20040726, ANK 20191031, LSJ 20071206,
 * LSJ 20090725, G00122 (LSJ 20010627, ANK 20180202, ANK 20200420-3).
 */
import { describe, expect, it } from "vitest";
import type { CardInstance, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { canAct } from "../../src/engine/state.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "The Eternal Mask";
const find = (s: GameState, id: string): MinionState | undefined => s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

const dead = (id: string, name: string, nonUnique = false): CardInstance =>
  ({
    id, name, crypt: true, capacity: 6, burnedAt: 1, burnedBy: "Bob",
    burntVampire: makeMinion(id, "Bob", { name, capacity: 6, owner: "Bob", ...(nonUnique ? { nonUnique: true } : {}) }),
  }) as CardInstance;

function setup(disc: "basic" | "superior" | null, heap: CardInstance[] = [dead("BV", "Old Guy")], blood = 5): GameState {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  Object.assign(find(state, "V1")!, { blood, capacity: 8, disciplines: disc ? { ser: disc } : {} });
  state.seats[0]!.hand = [{ id: "em", name: N }];
  state.seats[1]!.ashHeap = heap;
  return state;
}
function resolve(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function play(state: GameState, pick: (o: string) => boolean): VtesEngine {
  const e = new VtesEngine(state, testRegistry);
  const o = plays(e).find(pick);
  if (!o) throw new Error(`no such play among ${plays(e).join(" | ")}`);
  e.choose(o);
  resolve(e, state);
  return e;
}
const mask = (s: GameState) => find(s, "V1")!.attached.find((p) => p.card.name === N);
const withBlood = (n: number) => (o: string) => o.includes(":BV:") && o.includes(`:${n}:`) && o.includes(":superior:");

describe("The Eternal Mask — [SER] (100665)", () => {
  it("moves the unique vampire from ANY ash heap to the actor's ready region with the chosen blood, taken from the actor", () => {
    const state = setup("superior");
    play(state, withBlood(3));
    const back = find(state, "BV");
    expect(back).toBeDefined();
    expect(back!.controller).toBe("Alice");
    expect(back!.blood).toBe(3);
    expect(back!.inUncontrolledRegion).not.toBe(true);
    expect(find(state, "V1")!.blood).toBe(1); // 5 - 1 (the card's cost) - 3
    expect((state.seats[1]!.ashHeap ?? []).some((c) => c.id === "BV")).toBe(false);
  });

  it("\"any amount\": 0 is offered and works; the amount cannot exceed the actor's blood (positive control: 4 is offered, 5 is not)", () => {
    const state = setup("superior");
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e).filter((o) => o.includes(":BV:") && o.includes(":superior:"));
    expect(p.some(withBlood(0))).toBe(true);
    expect(p.some(withBlood(4))).toBe(true); // 5 blood less the card's own cost of 1
    expect(p.some(withBlood(5))).toBe(false);
    const s2 = setup("superior");
    play(s2, withBlood(0));
    expect(find(s2, "BV")!.blood).toBe(0);
    expect(find(s2, "V1")!.blood).toBe(4);
  });

  it("the Mask goes on the ACTING vampire with the printed bars, and records the chosen vampire", () => {
    const state = setup("superior");
    play(state, withBlood(2));
    const m = mask(state)!;
    expect(m).toBeDefined();
    expect(m.chosenMinion).toBe("BV");
    expect(m.statics.cannotTakeActions).toBe(true);
    expect(m.statics.cannotBlock).toBe(true);
    expect(m.statics.cannotCastVotes).toBe(true);
    expect(m.statics.cannotPlayCardTypes).toContain("reaction");
    expect(canAct(find(state, "V1")!)).toBe(false);
    // The returned vampire is NOT barred (positive control for the bars).
    expect(canAct(find(state, "BV")!)).toBe(true);
    expect(find(state, "BV")!.attached.some((p) => p.card.name === N)).toBe(false);
  });

  it("G00122 LSJ 20010627, ANK 20180202: the action is undirected, even when it targets another Methuselah's ash heap", () => {
    const state = setup("superior");
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e).find(withBlood(1))!);
    for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(state.eventLog.find((x) => x.type === "ActionAnnounced")).toMatchObject({ directed: false });
  });

  it("G00122 ANK 20200420-3: with no unique vampire in any heap, [SER] is not offered (positive control: with one it is)", () => {
    const e1 = new VtesEngine(setup("superior", []), testRegistry);
    expect(plays(e1).some((o) => o.includes(":superior:"))).toBe(false);
    const e2 = new VtesEngine(setup("superior"), testRegistry);
    expect(plays(e2).some((o) => o.includes(":superior:"))).toBe(true);
  });

  it("\"a unique vampire\": a non-unique vampire in the heap is not a target; one whose copy the actor already controls is not either", () => {
    const e1 = new VtesEngine(setup("superior", [dead("NU", "Common Guy", true)]), testRegistry);
    expect(plays(e1).some((o) => o.includes(":superior:"))).toBe(false);
    const s2 = setup("superior");
    s2.seats[0]!.minions.push(makeMinion("BV2", "Alice", { name: "Old Guy", owner: "Alice" }));
    expect(plays(new VtesEngine(s2, testRegistry)).some((o) => o.includes(":superior:"))).toBe(false);
  });

  it("any ash heap, not only another Methuselah's: the actor's own heap and an older burn count", () => {
    const state = setup("superior", []);
    state.seats[0]!.ashHeap = [{ ...dead("AV", "Own Guy"), burnedAt: 0 }];
    const e = new VtesEngine(state, testRegistry);
    expect(plays(e).some((o) => o.includes(":AV:") && o.includes(":superior:"))).toBe(true);
  });

  it("basic [ser] stays a +1 bleed action and puts nothing in play (positive control for the split)", () => {
    const state = setup("basic");
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e);
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((o) => o.includes(":basic:") || o.includes(":-:"))).toBe(true);
    expect(p.some((o) => o.includes(":superior:"))).toBe(false);
    expect(mask(state)).toBeUndefined();
  });

  it("not printed unique: the registry entry carries no `unique`", () => {
    expect(testRegistry[N]?.isUnique).not.toBe(true);
  });
});

/** The Mask in play: V1 wears it, BV is the chosen vampire. */
function worn(): { state: GameState; e: VtesEngine } {
  const state = setup("superior");
  const e = new VtesEngine(state, testRegistry);
  e.choose(plays(e).find(withBlood(2))!);
  resolve(e, state);
  return { state, e };
}
function untilOpt(e: VtesEngine, match: (o: string) => boolean, limit = 400): string | undefined {
  for (let i = 0; i < limit && e.decision(); i++) {
    const hit = ids(e).find(match);
    if (hit) return hit;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
  }
  return undefined;
}
const BURN = `ability:${N}:em:burn`;

describe("The Eternal Mask — burning (any unlock phase)", () => {
  it("burns the Mask AND the chosen vampire", () => {
    const { state, e } = worn();
    const hit = untilOpt(e, (o) => o === BURN);
    expect(hit).toBe(BURN);
    runTrace(e, [[e.decision()!.seat, BURN]]);
    expect(mask(state)).toBeUndefined();
    expect(find(state, "BV")).toBeUndefined();
    expect(find(state, "V1")).toBeDefined();
  });

  it("LSJ 20070928-1: not offered when the chosen vampire is no longer in play", () => {
    const { state, e } = worn();
    // Positive control: with the vampire in play the option exists.
    expect(untilOpt(e, (o) => o === BURN, 5) ?? ids(e).find((o) => o === BURN)).toBeDefined();
    const s2 = worn();
    s2.state.seats.forEach((s) => (s.minions = s.minions.filter((m) => m.id !== "BV")));
    expect(untilOpt(s2.e, (o) => o === BURN, 300)).toBeUndefined();
    void state;
  });

  it("LSJ 20040726, ANK 20191031: a chosen vampire that was burned and later returned cannot be burned with it", () => {
    const { state, e } = worn();
    const bv = find(state, "BV")!;
    // The vampire leaves play by burning (the engine forgets the choice) ...
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "MinionBurned", minion: bv.id });
    expect(mask(state)!.chosenMinion).toBeUndefined();
    // ... and comes back (a Summon History-style return).
    state.seats[1]!.ashHeap = [{ ...dead("BV", "Old Guy") }];
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "AshVampireSummoned", seat: "Alice", cardId: "BV", from: "Bob" });
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "VampireEnteredPlay", seat: "Alice", minion: "BV", blood: 1 });
    expect(find(state, "BV")).toBeDefined();
    expect(untilOpt(e, (o) => o === BURN, 300)).toBeUndefined();
  });

  it("LSJ 20071206, LSJ 20090725: if the Mask is burned by anything else (even with its bearer), the brought-back vampire is unaffected", () => {
    const { state, e } = worn();
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "MinionBurned", minion: "V1" });
    expect(find(state, "V1")).toBeUndefined();
    expect(find(state, "BV")).toBeDefined();
    expect(find(state, "BV")!.blood).toBe(2);
  });

  it("burning is offered only to the Mask's controller", () => {
    const { e } = worn();
    for (let i = 0; i < 300 && e.decision(); i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id === BURN)) expect(dp.seat).toBe("Alice");
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
    }
  });
});
