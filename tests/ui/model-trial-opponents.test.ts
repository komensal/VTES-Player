/** A trial against other opponents than plain Balanced (`TrialDeps.opponent`, scripts/agent-trial.mts --opponents). */
import { describe, expect, it } from "vitest";
import type { Agent } from "../../src/engine/agent.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { runTrial } from "../../src/ui/model-trial.ts";
import { MODEL, balancedStub, memoryStorage } from "./model-trial-helpers.ts";

describe("a trial with its own opponents", () => {
  it("seats them in the four other seats, for the reference and the model alike, and they play", async () => {
    let made = 0;
    let decided = 0;
    const opponent = (seed: number): Agent => {
      made++;
      const inner = new SafeAgent(new HeuristicAgent({ seed }));
      return { decide: (dp, options, view, masked) => { decided++; return inner.decide(dp, options, view, masked); } };
    };
    const run = await runTrial({ models: [MODEL], deals: 1, seed: 7, parallel: 1 }, { transport: balancedStub().factory, storage: memoryStorage(), opponent });
    // One reference game and one model game, four opponents each.
    expect(made).toBe(8);
    expect(decided).toBeGreaterThan(0);
    expect(run.store.reference[0]?.status).toBe("done");
  }, 120_000);
});
