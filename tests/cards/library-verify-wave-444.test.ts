/**
 * Diabolic Lure (3.542, 100542):
 * "[aus] Reduce a bleed against you by 1. [dai] Requires an infernal vampire.
 *  Only usable if this vampire blocks, before block resolution. Put 4 pact
 *  counters on the acting minion; if the number of pact counters equals or
 *  exceeds their capacity or cost, burn those counters to make them infernal.
 *  [DAI] As [dai] above, and the acting minion's controller burns 1 pool."
 * Rulings: LSJ 20100205-2 and ANK 20221007 — [DAI] burns the pool whether or
 * not the pact counters reach capacity. G00086 (multi-discipline) — a card
 * counts as requiring only the discipline it is played with.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, isInfernal } from "../../src/engine/index.ts";
import { currentBleed } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const lureIds = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Diabolic Lure:"));

type Att = GameState["seats"][number]["minions"][number]["attached"][number];
const sharp = (n: number) =>
  ({ card: { id: "px", name: "Test Interceptor" }, statics: { intercept: n }, tags: [], counters: 0, locked: false }) as unknown as Att;

function table(o: { aus?: boolean; dai?: boolean; infernal: boolean; actorCap?: number; first: string; intercept?: number }) {
  const state = threeSeatGame();
  state.seats[1]!.hand = [{ id: "b0", name: "Diabolic Lure" }];
  Object.assign(v1(state), { blood: 4, capacity: o.actorCap ?? 6, disciplines: {}, bleedAmount: 1 });
  Object.assign(w(state), {
    blood: 6, capacity: 8, infernal: o.infernal,
    disciplines: { ...(o.aus ? { aus: "basic" } : {}), ...(o.dai ? { dai: "superior" } : {}) },
  });
  w(state).attached = [sharp(o.intercept ?? 2)];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", o.first]]);
  return { state, engine };
}
/** Pass until a Lure is offered (or the game stops asking). */
function untilLure(e: VtesEngine): boolean {
  for (let i = 0; i < 40; i++) {
    if (lureIds(e).length > 0) return true;
    const dp = e.decision();
    if (!dp) return false;
    runTrace(e, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  return false;
}
function blockThenLure(t: ReturnType<typeof table>): boolean {
  for (let i = 0; i < 40 && !ids(t.engine).includes("block:W"); i++) {
    const dp = t.engine.decision();
    if (!dp) return false;
    runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  if (!ids(t.engine).includes("block:W")) return false;
  runTrace(t.engine, [["Bob", "block:W"]]);
  return untilLure(t.engine);
}

/** Play the chosen Lure and let every seat pass so it resolves. */
function playLure(t: ReturnType<typeof table>, id: string) {
  runTrace(t.engine, [["Bob", id]]);
  for (let i = 0; i < 3 && t.engine.decision(); i++) {
    const dp = t.engine.decision()!;
    if (!dp.options.some((o) => o.id === "pass")) break;
    runTrace(t.engine, [[dp.seat, "pass"]]);
  }
}

describe("Diabolic Lure", () => {
  it("[dai] is offered to an infernal blocker before block resolution; not to a non-infernal one", () => {
    const yes = table({ dai: true, infernal: true, first: "hunt:V1" });
    expect(blockThenLure(yes)).toBe(true);
    const no = table({ dai: true, infernal: false, first: "hunt:V1" });
    expect(blockThenLure(no)).toBe(false);
  });

  it("[dai] is not offered when the block would fail (intercept below the hunt's stealth)", () => {
    const t = table({ dai: true, infernal: true, intercept: 0, first: "hunt:V1" });
    expect(blockThenLure(t)).toBe(false);
    const ok = table({ dai: true, infernal: true, intercept: 2, first: "hunt:V1" });
    expect(blockThenLure(ok)).toBe(true); // positive control
  });

  it("[dai] is not offered before the vampire blocks (positive control above)", () => {
    const t = table({ dai: true, infernal: true, first: "hunt:V1" });
    // Walk to the block decision without blocking: no Lure is offered first.
    for (let i = 0; i < 10 && !ids(t.engine).includes("block:W"); i++) {
      expect(lureIds(t.engine)).toEqual([]);
      const dp = t.engine.decision()!;
      runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(ids(t.engine)).toContain("block:W");
    expect(lureIds(t.engine)).toEqual([]);
  });

  it("puts 4 pact counters on the acting minion; below capacity they stay and it is not infernal", () => {
    const t = table({ dai: true, infernal: true, actorCap: 6, first: "hunt:V1" });
    expect(blockThenLure(t)).toBe(true);
    playLure(t, lureIds(t.engine)[0]!);
    expect(v1(t.state).counters?.["pact"]).toBe(4);
    expect(isInfernal(v1(t.state))).toBe(false);
  });

  it("at or above capacity the counters burn and the acting minion becomes infernal", () => {
    for (const cap of [4, 3]) {
      const t = table({ dai: true, infernal: true, actorCap: cap, first: "hunt:V1" });
      expect(blockThenLure(t)).toBe(true);
      playLure(t, lureIds(t.engine)[0]!);
      expect(v1(t.state).counters?.["pact"] ?? 0).toBe(0);
      expect(isInfernal(v1(t.state))).toBe(true);
    }
  });

  it("LSJ 20100205-2 / ANK 20221007: [DAI] burns 1 pool whether or not the counters reach capacity; [dai] does not", () => {
    const run = (superior: boolean, cap: number) => {
      const t = table({ dai: true, infernal: true, actorCap: cap, first: "hunt:V1" });
      expect(blockThenLure(t)).toBe(true);
      const opts = lureIds(t.engine);
      const pick = opts.find((x) => superior ? x.includes("superior") : !x.includes("superior")) ?? opts[0]!;
      const before = t.state.seats[0]!.pool;
      playLure(t, pick);
      return { burnt: before - t.state.seats[0]!.pool, infernal: isInfernal(v1(t.state)) };
    };
    expect(run(true, 6)).toEqual({ burnt: 1, infernal: false }); // below capacity, still burns
    expect(run(true, 4)).toEqual({ burnt: 1, infernal: true });
    expect(run(false, 6).burnt).toBe(0);
  });

  it("[aus] reduces a bleed against you by 1 and is not offered against a non-bleed action", () => {
    const t = table({ aus: true, infernal: false, first: "bleed:V1" });
    expect(untilLure(t.engine)).toBe(true);
    const af = () => {
      const fr = [...t.state.frames].reverse().find((x) => x.kind === "action");
      if (fr?.kind !== "action") throw new Error("no action frame");
      return fr;
    };
    const before = currentBleed(t.state, af());
    expect(before).toBeGreaterThan(0);
    playLure(t, lureIds(t.engine)[0]!);
    expect(currentBleed(t.state, af())).toBe(before - 1);
    // Bob and Carol both hold a Lure; only the bleed's target is offered it.
    const other = threeSeatGame();
    other.seats[1]!.hand = [{ id: "b0", name: "Diabolic Lure" }];
    Object.assign(other.seats[1]!.minions[0]!, { blood: 6, capacity: 8, disciplines: { aus: "basic" } });
    other.seats[2]!.hand = [{ id: "c0", name: "Diabolic Lure" }];
    Object.assign(other.seats[2]!.minions[0]!, { blood: 6, capacity: 8, disciplines: { aus: "basic" } });
    Object.assign(v1(other), { blood: 4, capacity: 6, disciplines: {}, bleedAmount: 1 });
    const eo = new VtesEngine(other, testRegistry);
    runTrace(eo, [["Alice", "bleed:V1"]]);
    const seen: string[] = [];
    for (let i = 0; i < 12 && eo.decision(); i++) {
      const dp = eo.decision()!;
      seen.push(...dp.options.filter((o) => o.id.startsWith("play:Diabolic Lure:")).map((o) => dp.seat));
      runTrace(eo, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(new Set(seen).size).toBe(1); // exactly one of the two is the target
    expect(seen.length).toBeGreaterThan(0);
    const hunt = table({ aus: true, infernal: false, first: "hunt:V1" });
    expect(untilLure(hunt.engine)).toBe(false);
  });
});
