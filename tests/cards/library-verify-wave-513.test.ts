/**
 * Grasp the Ghostly (3.851, 100851): "+1 stealth action. [nec] Move a
 * non-unique non-location equipment card from another Methuselah's ash heap to
 * this minion and put 3 pathos counters on that equipment. During your unlock
 * phase, burn 1 pathos counter from that equipment. Remove the equipment from
 * the game if it has no pathos counters. [NEC] As above, but the equipment can
 * be unique."
 * Rulings: LSJ 20060209 (burned early: owner's ash heap, not removed), G00110
 * (put in play ignoring requirements and cost), G00122 (undirected; not
 * playable with no target).
 * Per ruling id:
 * LSJ 20100204, LSJ 20040518-2, LSJ 20100302-1: covered by the G00110 test
 *   (requirements do not apply); the X-cost and ally-acts-this-turn halves are
 *   not applicable — equipment only.
 * RBK equip, RBK recruit-ally, RBK employ-retainer: the card enters at its
 *   inferior version (mode "basic" in equipFromForeignAshHeap).
 * LSJ 20010627, ANK 20180202: covered by the "undirected" test.
 * ANK 20200420-3: covered by the "offered only for" test.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const grasps = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Grasp the Ghostly:"));

function table(o: { bobHeap?: string[]; aliceHeap?: string[]; level?: "basic" | "superior" | null } = {}) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "g", name: "Grasp the Ghostly" }];
  Object.assign(v1(state), { disciplines: o.level === null ? {} : { nec: o.level ?? "basic" } });
  state.seats[0]!.ashHeap = (o.aliceHeap ?? []).map((name, i) => ({ id: `mine${i}`, name }));
  state.seats[1]!.ashHeap = (o.bobHeap ?? ["Camera Phone"]).map((name, i) => ({ id: `eq${i}`, name }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Play the Grasp and pass everything until the action has resolved. */
function resolve(t: ReturnType<typeof table>) {
  runTrace(t.engine, [["Alice", grasps(t.engine)[0]!]]);
  for (let i = 0; i < 40 && t.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const dp = t.engine.decision()!;
    runTrace(t.engine, [[dp.seat, "pass"]]);
  }
}

const onV1 = (s: GameState) => v1(s).attached.find((p) => p.card.id === "eq0");

/** End turns until Alice's next unlock phase has been swept. */
function aliceUnlockPhase(t: ReturnType<typeof table>) {
  const before = onV1(t.state)?.pathos?.counters;
  for (let i = 0; i < 400; i++) {
    if (onV1(t.state)?.pathos?.counters !== before) return;
    const dp = t.engine.decision();
    if (!dp) throw new Error("no decision");
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(t.engine, [[dp.seat, o.id]]);
  }
  throw new Error("Alice never unlocked again");
}

describe("Grasp the Ghostly (100851)", () => {
  it("moves another Methuselah's equipment to the acting minion with 3 pathos counters, at +1 stealth and no cost", () => {
    const t = table();
    const pool = t.state.seats[0]!.pool;
    resolve(t);
    expect(onV1(t.state)?.pathos).toEqual({ seat: "Alice", counters: 3 });
    expect(onV1(t.state)?.owner).toBe("Bob");
    expect(t.state.seats[1]!.ashHeap!.some((c) => c.id === "eq0")).toBe(false);
    expect(t.state.seats[0]!.pool).toBe(pool);
  });

  it("G00122: offered only for another Methuselah's non-location equipment", () => {
    expect(grasps(table().engine)).not.toEqual([]); // positive control
    expect(grasps(table({ bobHeap: [] }).engine)).toEqual([]);
    expect(grasps(table({ bobHeap: [], aliceHeap: ["Camera Phone"] }).engine)).toEqual([]);
    expect(grasps(table({ bobHeap: ["Deflection"] }).engine)).toEqual([]);
    expect(grasps(table({ level: null }).engine)).toEqual([]);
  });

  it("is a +1 stealth action", () => {
    const t = table();
    runTrace(t.engine, [["Alice", grasps(t.engine)[0]!]]);
    for (let i = 0; i < 10 && !t.state.frames.some((f) => f.kind === "action"); i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(t.state, af.actionId)).toBe(1);
  });

  it("never a location", () => {
    expect(grasps(table({ bobHeap: ["Catacombs"], level: "superior" }).engine)).toEqual([]);
  });

  it("G00110: the equipment's requirements do not apply", () => {
    const t = table({ bobHeap: ["Righteous Blade"] });
    expect(v1(t.state).clan).toBeNull();
    resolve(t);
    expect(onV1(t.state)?.card.name).toBe("Righteous Blade");
  });

  it("basic takes no unique equipment; superior may", () => {
    expect(grasps(table({ bobHeap: ["Ivory Bow"] }).engine)).toEqual([]);
    expect(grasps(table({ bobHeap: ["Ivory Bow"], level: "superior" }).engine)).not.toEqual([]);
  });

  it("burns a counter in your unlock phase and removes the equipment from the game at zero", () => {
    const t = table();
    resolve(t);
    aliceUnlockPhase(t);
    expect(onV1(t.state)?.pathos?.counters).toBe(2);
    aliceUnlockPhase(t);
    expect(onV1(t.state)?.pathos?.counters).toBe(1);
    aliceUnlockPhase(t);
    expect(onV1(t.state)).toBeUndefined();
    expect(t.state.seats.some((s) => (s.ashHeap ?? []).some((c) => c.id === "eq0"))).toBe(false);
  });

  it("LSJ 20060209: burned before the counters run out, it goes to its owner's ash heap", () => {
    const t = table();
    resolve(t);
    (t.engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eq0");
    expect(t.state.seats[1]!.ashHeap!.some((c) => c.id === "eq0")).toBe(true);
    expect(t.state.seats[0]!.ashHeap!.some((c) => c.id === "eq0")).toBe(false);
  });

  it("G00122: the action is undirected — the owner of the heap gets no block priority", () => {
    const t = table();
    runTrace(t.engine, [["Alice", grasps(t.engine)[0]!]]);
    for (let i = 0; i < 10 && !t.state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    const ev = t.state.eventLog.find((x) => x.type === "ActionAnnounced");
    expect(ev && ev.type === "ActionAnnounced" && ev.directed).toBe(false);
  });
});
