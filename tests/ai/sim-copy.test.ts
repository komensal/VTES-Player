/**
 * simCopy (src/ai/sim-copy.ts): the cheaper private copy value search makes per
 * candidate move must be the SAME game as a full structuredClone, and private.
 */
import { describe, expect, it } from "vitest";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { GameState } from "../../src/engine/state.ts";
import { simCopy } from "../../src/ai/sim-copy.ts";
import { agentsFor, registry, table } from "./value/helpers.ts";

/** Positions with real choices from a seeded heuristic game, early to late. */
function positions(seed: number, every: number, count: number): GameState[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: GameState[] = [];
  for (let i = 0; i < 8000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (i > 30 && i % every === 0 && dp.options.length > 1) out.push(structuredClone(engine.state));
    engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
  return out;
}

/** Choose `id` on a copy and run on with the first option for 40 decisions: the whole resulting game. */
function runOn(state: GameState, id: string): string {
  const e = new VtesEngine(state, registry);
  e.choose(id);
  for (let k = 0; k < 40; k++) {
    const dp = e.decision();
    if (!dp) break;
    e.choose(dp.options[0]!.id);
  }
  return JSON.stringify(e.state) + JSON.stringify(e.decision());
}

describe("simCopy", () => {
  const states = [...positions(3, 37, 12), ...positions(8, 53, 12)];

  it("plays every option exactly as a full structuredClone does", () => {
    expect(states.length).toBeGreaterThanOrEqual(20);
    let compared = 0;
    for (const s of states) {
      const dp = new VtesEngine(structuredClone(s), registry).decision()!;
      for (const o of dp.options.slice(0, 6)) {
        // Byte for byte: the same game, the same key order.
        expect(runOn(simCopy(s), o.id)).toBe(runOn(structuredClone(s), o.id));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(40);
  });

  it("is private: a simulation on the copy never reaches the original", () => {
    const s = states.at(-1)!;
    const before = JSON.stringify(s);
    const logLength = s.eventLog.length;
    const c = simCopy(s);
    // Own arrays for the logs, the same old entries in them.
    expect(c.eventLog).not.toBe(s.eventLog);
    expect(c.eventLog[0]).toBe(s.eventLog[0]);
    // Everything else is a deep copy.
    expect(c.seats[0]).not.toBe(s.seats[0]);
    expect(c.frames).not.toBe(s.frames);
    const e = new VtesEngine(c, registry);
    const dp = e.decision()!;
    e.choose(dp.options.at(-1)!.id);
    for (let k = 0; k < 60 && e.decision(); k++) e.choose(e.decision()!.options[0]!.id);
    expect(e.state.eventLog.length).toBeGreaterThan(logLength);
    expect(s.eventLog.length).toBe(logLength);
    expect(JSON.stringify(s)).toBe(before);
  });
});
