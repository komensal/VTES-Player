// Wave 473: Extortion (3.675, 100675) rebuilt whole.
// "Only usable by a vampire who has blocked, after block resolution. Usable by
// a locked vampire. [ser] Put this card on the acting minion. The attached
// minion burns 1 additional blood to unlock during their unlock phase (allies
// cannot burn blood). A Methuselah can burn the Edge to burn all Extortion
// cards they have. [SER] Put this card in play under the control of the acting
// minion's controller. The controller of this card burns 1 pool during their
// unlock phase. They can burn the Edge to burn all Extortion cards they have."
// Ruling G00006 (PIB 20150915, LSJ 19981028, ANK 20190425): played after
// resolution, after all combats. rules-judge (opus): an ally cannot pay the
// extra blood, so it does not unlock (LSJ 20011004).
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const ext = (e: VtesEngine, level = "basic"): string | undefined => ids(e).find((o) => o.startsWith(`play:Extortion:${level}:`));

function until(e: VtesEngine, stop: (dp: DecisionPoint) => boolean, limit = 600): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
    if (!c) break;
    e.choose(c.id);
  }
  throw new Error(`not reached; options: ${ids(e).join(", ")}`);
}

/** Alice's V1 bleeds Bob; W (Bob) blocks, combat runs, we stop where Extortion is offered. */
function blocked(level: "basic" | "superior", opts: { noBlock?: boolean } = {}) {
  const state = threeSeatGame();
  find(state, "V1").blood = 6;
  find(state, "V1").strength = 1;
  Object.assign(find(state, "W"), { blood: 5, disciplines: { ser: level }, strength: 1 });
  state.seats[1]!.hand = [{ id: "ex", name: "Extortion" }];
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  if (!opts.noBlock) {
    until(engine, (dp) => dp.seat === "Bob" && ids(engine).some((o) => o.startsWith("block:")));
    engine.choose(ids(engine).find((o) => o.startsWith("block:W"))!);
  }
  return { state, engine };
}

describe("Extortion (100675) — when it is offered", () => {
  it("G00006: offered to the blocker AFTER resolution (after combat), not before combat", () => {
    const { state, engine } = blocked("basic");
    // Walk the whole combat; Extortion is never offered before combat ends.
    let seenBeforeEnd = false;
    for (let i = 0; i < 600; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (ext(engine)) {
        expect(dp.window).toBe("action.afterResolution");
        expect(dp.seat).toBe("Bob");
        seenBeforeEnd = true;
        break;
      }
      const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      engine.choose(c!.id);
    }
    expect(seenBeforeEnd).toBe(true);
    expect(state.seats[1]!.hand.some((c) => c.id === "ex")).toBe(true);
  });

  it("negative: not offered when nobody blocked", () => {
    const { engine } = blocked("basic", { noBlock: true });
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(ext(engine)).toBeUndefined();
      const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      engine.choose(c!.id);
      if (dp.window === "turn.unlock") break;
    }
  });
});

describe("Extortion — [ser] attached to the acting minion", () => {
  it("attaches to V1 and charges 1 additional blood to unlock in V1's unlock phase", () => {
    const { state, engine } = blocked("basic");
    until(engine, () => ext(engine) !== undefined);
    engine.choose(ext(engine)!);
    until(engine, () => find(state, "V1").attached.some((p) => p.card.name === "Extortion"));
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Extortion")).toBe(false);
    // Reach Alice's next unlock phase with V1 locked and holding 3 blood.
    Object.assign(find(state, "V1"), { locked: true, blood: 3 });
    const mark = state.eventLog.length;
    until(engine, (dp) => dp.seat === "Alice" && dp.window === "turn.minion" && state.eventLog.slice(mark).some((e) => e.type === "TurnBegan" && e.seat === "Alice"), 3000);
    const after = state.eventLog.slice(mark);
    expect(after.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(true);
    expect(after.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "V1").locked).toBe(false);
    expect(state.seats[0]!.pool).toBe(10); // basic never burns pool
  });
});

describe("Extortion — [SER] in play under the acting minion's controller", () => {
  it("enters ALICE's play area (not on V1) and burns 1 pool in Alice's unlock phase", () => {
    const { state, engine } = blocked("superior");
    until(engine, () => ext(engine, "superior") !== undefined);
    engine.choose(ext(engine, "superior")!);
    until(engine, () => state.seats[0]!.permanents.some((p) => p.card.name === "Extortion"));
    expect(find(state, "V1").attached.some((p) => p.card.name === "Extortion")).toBe(false);
    const entry = state.seats[0]!.permanents.find((p) => p.card.name === "Extortion")!;
    expect(entry.controller).toBe("Alice");
    const pool = state.seats[0]!.pool;
    until(engine, () => state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1), 2000);
    expect(state.seats[0]!.pool).toBeLessThanOrEqual(pool - 1);
  });
});

describe("Extortion — burn the Edge to burn all of them", () => {
  it("offered to the Edge holder who controls a copy; burns the Edge and every copy", () => {
    const { state, engine } = blocked("superior");
    until(engine, () => ext(engine, "superior") !== undefined);
    engine.choose(ext(engine, "superior")!);
    until(engine, () => state.seats[0]!.permanents.some((p) => p.card.name === "Extortion"));
    // Alice controls the copy, but nobody holds the Edge: no offer.
    state.edge = null;
    const offered = (): string | undefined => ids(engine).find((o) => o.includes(":edgeBurnAll"));
    until(engine, (dp) => dp.seat === "Alice" && dp.window?.startsWith("turn.") === true, 2000);
    expect(offered()).toBeUndefined();
    // Positive control: Alice holds the Edge.
    state.edge = "Alice";
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    // Re-read the decision (options are derived per call).
    const id = offered();
    expect(id).toBeDefined();
    engine.choose(id!);
    expect(state.edge).toBeNull();
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Extortion")).toBe(false);
  });

  it("negative: a Methuselah who holds the Edge but controls no copy is offered nothing", () => {
    const { state, engine } = blocked("superior");
    until(engine, () => ext(engine, "superior") !== undefined);
    engine.choose(ext(engine, "superior")!);
    until(engine, () => state.seats[0]!.permanents.some((p) => p.card.name === "Extortion"));
    state.edge = "Bob";
    for (let i = 0; i < 300; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(ids(engine).some((o) => o.includes(":edgeBurnAll"))).toBe(false);
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0])!.id);
    }
  });
});

describe("Extortion — an ally cannot pay (LSJ 20011004, rules-judge SURE)", () => {
  it("an ally bearer stays locked in its unlock phase; the vampire control unlocks", () => {
    const { state, engine } = blocked("basic");
    until(engine, () => ext(engine) !== undefined);
    engine.choose(ext(engine)!);
    until(engine, () => find(state, "V1").attached.some((p) => p.card.name === "Extortion"));
    Object.assign(find(state, "V1"), { kind: "ally", locked: true });
    const mark = state.eventLog.length;
    until(engine, (dp) => dp.seat === "Alice" && dp.window === "turn.minion" && state.eventLog.slice(mark).some((e) => e.type === "TurnBegan" && e.seat === "Alice"), 3000);
    expect(find(state, "V1").locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(false);
  });
});
