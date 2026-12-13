import { describe, expect, it } from "vitest";
import { MODEL, memoryStorage, storeWithReference, text } from "../ui/model-trial-helpers.ts";
import { runTrial, trialDealsVersion, type TrialGameContext } from "../../src/ui/model-trial.ts";
import { loadCatalog } from "../../src/cards/catalog.ts";
import { LlmClient } from "../../scripts/llm/client.ts";
import { clientTransport } from "../../scripts/llm/transport.ts";
import type { LlmTransport } from "../../src/ai/llm-types.ts";
import { FakeClock, answer, config, stubFetch } from "./helpers.ts";

/** The first option the request offers: any answer will do, the pacing is what is measured. */
const firstOption = (call: { body: Record<string, unknown> }): string =>
  (call.body as { response_format: { json_schema: { schema: { properties: { id: { enum: string[] } } } } } }).response_format.json_schema.schema.properties.id.enum[0]!;

async function play(share: boolean) {
  await loadCatalog(); // so the games wait on the clock, not on a file
  const clock = new FakeClock();
  const { fn, calls } = stubFetch((c) => answer(firstOption(c)), clock);
  const make = () => new LlmClient({ config: config({ rpm: 60 }), fetch: fn, clock, random: () => 0.5 });
  const one = make();
  const stamps: Array<{ deal: number; at: number }> = [];
  const factory = (ctx: TrialGameContext): LlmTransport => {
    const inner = clientTransport(share ? one : make());
    return (request, signal) => { stamps.push({ deal: ctx.deal, at: clock.now() }); return inner(request, signal); };
  };
  const storage = memoryStorage(text(storeWithReference(3, trialDealsVersion(), 2)));
  await clock.settle(runTrial({ models: [MODEL], deals: 2, seed: 3, parallel: 2, maxChoices: 6 }, { transport: factory, storage }));
  return { calls, stamps };
}

describe("model trial: pacing holds across the games of a run", () => {
  it("spaces every request of every parallel game by the model's request limit when one client serves them all", async () => {
    const { calls, stamps } = await play(true);
    expect(calls).toHaveLength(12); // two games, six requests each
    expect(new Set(stamps.map((s) => s.deal))).toEqual(new Set([0, 1])); // both games asked, at the same time
    const times = calls.map((c) => c.at).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1000); // 60 per minute
  }, 120_000);

  it("would not, with a client per game: the negative control", async () => {
    const { calls } = await play(false);
    const times = calls.map((c) => c.at).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(Math.min(...gaps)).toBeLessThan(1000);
  }, 120_000);
});
