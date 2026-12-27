/**
 * Planner + search: value search as the planner's tactician (docs/value-search-bot-design.md §5).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { SeatId } from "../../../src/engine/state.ts";
import { buildHandlerRegistry } from "../../../src/cards/effects/cards.ts";
import { IntentTactician } from "../../../src/ai/intent-tactician.ts";
import { isIntentAware } from "../../../src/ai/strategist-agent.ts";
import { SearchAgent } from "../../../src/ai/search.ts";
import { parseValueModel } from "../../../src/ai/value/load.ts";
import { IntentSearchTactician } from "../../../src/ai/value/intent-search.ts";
import { makePlannerBot } from "../../../src/ai/value/planner-host.ts";
import { preconDeck, supportedPrecons } from "../../../src/ui/deckimport.ts";
import { buildGame } from "../../../src/ui/decks.ts";

const registry = buildHandlerRegistry();
const model = parseValueModel(JSON.parse(readFileSync(path.join(__dirname, "..", "..", "fixtures", "value", "model.json"), "utf-8")));
const SEATS: SeatId[] = ["A", "B", "C", "D"];
const precon = supportedPrecons().filter((p) => p.playable)[0]!;
const game = (seed: number) => new VtesEngine(buildGame({ decks: SEATS.map((s) => preconDeck(precon.set, precon.name, s)!), seed, maxTurns: 25 }), registry);

describe("the intent-search tactician", () => {
  it("is intent-aware and hands the intent to its policy; clearing it clears the policy's", () => {
    const t = new IntentSearchTactician({ registry, seed: 3, model });
    expect(isIntentAware(t)).toBe(true);
    expect(t.singleOptionPure).toBe(false);
    t.adopt({ posture: "pressure", reason: "test" });
    expect(t.policy.intent?.posture).toBe("pressure");
    expect(t.intent?.posture).toBe("pressure");
    t.clearIntent();
    expect(t.policy.intent).toBeNull();
  });

  it("with the lookahead off it is its intent policy, decision for decision, intent in force (the control)", () => {
    const engine = game(9);
    const intent = { posture: "pressure" as const, reason: "test" };
    const policy = new IntentTactician({ seed: 4, registry, gate: false });
    const search = new SearchAgent({ registry, seed: 4, valueModel: model, weights: { lookahead: 0 }, policy: new IntentTactician({ seed: 4, registry, gate: false }) });
    policy.adopt(intent);
    (Reflect.get(search, "policy") as IntentTactician).adopt(intent);
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const masked = redactFor(engine.state, dp.seat);
      const a = search.decide(dp, dp.options, view, masked);
      const b = policy.decide(dp, dp.options, view, masked);
      expect(a).toBe(b);
      if (dp.options.length > 1) checked++;
      engine.choose(b);
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("the intent reaches the search through the policy score: at a small lookahead the postures play differently", () => {
    // The test fixture's model is not a trained one, so at full lookahead its noise swamps any overlay; a small
    // lookahead weight keeps the search searching while the intent's terms can still decide (the measured
    // effect with a trained model is the bench's job, §5).
    const play = (posture: "build" | "race", seed: number): string[] => {
      const engine = game(seed);
      const policy = new IntentTactician({ seed: 5, registry, gate: false });
      const search = new SearchAgent({ registry, seed: 5, valueModel: model, weights: { lookahead: 0.05 }, policy });
      const chosen: string[] = [];
      for (let i = 0; i < 700; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.seat === "A") policy.adopt({ posture, reason: "test" }, redactFor(engine.state, "A"));
        const view = viewFor(engine.state, dp.seat);
        const id = dp.seat === "A" ? search.decide(dp, dp.options, view, redactFor(engine.state, dp.seat)) : dp.options.find((o) => o.kind === "pass")?.id ?? dp.options[0]!.id;
        if (dp.seat === "A") chosen.push(id);
        engine.choose(id);
      }
      expect(search.simulationsRun).toBeGreaterThan(0);
      return chosen;
    };
    const parted = [21, 22, 23].filter((seed) => JSON.stringify(play("build", seed)) !== JSON.stringify(play("race", seed)));
    expect(parted.length).toBeGreaterThan(0);
  });

  it("a modelled opponent's vote is scored by plain Balanced, never by our intent policy", () => {
    const intentPolicy = new IntentTactician({ seed: 4, registry, gate: false });
    const s = new SearchAgent({ registry, seed: 4, valueModel: model, policy: intentPolicy });
    expect(Reflect.get(s, "policy")).toBe(intentPolicy);
    const opp = Reflect.get(s, "opponentPolicy");
    expect(opp).not.toBe(intentPolicy);
    expect(opp).not.toBeInstanceOf(IntentTactician);
    // Without a policy given, both are the same Balanced policy, as before.
    const plain = new SearchAgent({ registry, seed: 4 });
    expect(Reflect.get(plain, "opponentPolicy")).toBe(Reflect.get(plain, "policy"));
  });

  it("makePlannerBot builds the planner over the search tactician only when asked", () => {
    const hybrid = makePlannerBot({ registry, model, seed: 1, tactician: "search" });
    const plain = makePlannerBot({ registry, model, seed: 1 });
    expect(Reflect.get(hybrid.inner, "tactician")).toBeInstanceOf(IntentSearchTactician);
    expect(Reflect.get(plain.inner, "tactician")).toBeInstanceOf(IntentTactician);
    expect(Reflect.get(plain.inner, "tactician")).not.toBeInstanceOf(IntentSearchTactician);
  });
});
