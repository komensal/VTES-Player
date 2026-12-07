/**
 * Wave 168 — Horseshoes (100937) as a directed action burning an ally
 * [ANK 20220507]: "If used on an ally and it burns as a result, this counts as
 * a directed action burning an ally (eg. Trophies, Predator's Transformation)."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision(); i++) passive(t); };

const PT = (o: string) => o.startsWith("play:Predator's Transformation:superior");
const HORSE = (target: string, lvl = "basic") => (o: string) => o.startsWith(`play:Horseshoes:${lvl}`) && o.includes(target);

function build(foe: Partial<MinionState>): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "hs1", name: "Horseshoes" }, { id: "pt1", name: "Predator's Transformation" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { abo: "superior", pot: "basic" } });
  Object.assign(find(state, "W"), { kind: "ally", capacity: 3, blood: 1, strength: 0, locked: false, disciplines: {}, ...foe });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Horseshoes burning an ally counts as a directed action burning it", () => {
  it("1 damage burns a 1-life ally of the prey: Predator's Transformation is offered and works", () => {
    const t = build({});
    const before = t.state.seats[1]!.pool;
    take(t, HORSE(":W"));
    take(t, PT);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(before - 2);
  });

  it("negative: a 3-life ally survives 1 damage — nothing burned, no Transformation", () => {
    const t = build({ blood: 3 });
    take(t, HORSE(":W"));
    expect(until(t, PT, 30)).toBeUndefined();
    expect(find(t.state, "W").blood).toBe(2);
  });

  it("negative: the burned ally belongs to Alice's predator, not her prey", () => {
    const t = build({ controller: "Carol" });
    take(t, HORSE(":W"));
    expect(until(t, PT, 30)).toBeUndefined();
  });
});
