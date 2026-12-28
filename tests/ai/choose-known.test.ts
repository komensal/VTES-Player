/**
 * VtesEngine.chooseKnown: answering with a decision point computed on an
 * IDENTICAL copy must play exactly the game `choose` plays (value search
 * shares one enumeration across its candidate copies).
 */
import { describe, expect, it } from "vitest";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { GameState } from "../../src/engine/state.ts";
import { simCopy } from "../../src/ai/sim-copy.ts";
import { agentsFor, registry, table } from "./value/helpers.ts";

function positions(seed: number, every: number, count: number): GameState[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: GameState[] = [];
  for (let i = 0; i < 9000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (i > 30 && i % every === 0 && dp.options.length > 1) out.push(structuredClone(engine.state));
    engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
  return out;
}

/** Play on with the first option for 40 decisions; the whole game as text. */
function after(e: VtesEngine): string {
  for (let k = 0; k < 40; k++) {
    const dp = e.decision();
    if (!dp) break;
    e.choose(dp.options[0]!.id);
  }
  return JSON.stringify(e.state) + JSON.stringify(e.decision());
}

describe("chooseKnown", () => {
  const states = [...positions(3, 19, 16), ...positions(8, 23, 16), ...positions(21, 31, 12)];

  it("plays every option byte for byte as choose does", () => {
    expect(states.length).toBeGreaterThanOrEqual(25);
    let compared = 0;
    for (const s of states) {
      const shared = new VtesEngine(simCopy(s), registry).decision()!;
      for (const o of shared.options) {
        const viaChoose = new VtesEngine(simCopy(s), registry);
        viaChoose.choose(o.id);
        const viaKnown = new VtesEngine(simCopy(s), registry);
        viaKnown.chooseKnown(shared, o.id);
        expect(after(viaKnown)).toBe(after(viaChoose));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("refuses an option that was not offered, as choose does (negative control)", () => {
    const s = states[0]!;
    const shared = new VtesEngine(simCopy(s), registry).decision()!;
    expect(() => new VtesEngine(simCopy(s), registry).chooseKnown(shared, "no-such-option")).toThrow(/illegal option/);
  });
});
