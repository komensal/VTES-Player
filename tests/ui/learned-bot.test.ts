/**
 * The learned bot: value search over the champion value model (docs/value-search-bot-design.md).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import "../../src/engine/index.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { PLAYSTYLES, PLAYSTYLES_LIST, isWholeBotStyle } from "../../src/ai/playstyles.ts";
import { DEFAULT_WEIGHTS } from "../../src/ai/heuristic.ts";
import { botAgentFor, learnedAgent, playstyleOf } from "../../src/ui/botagent.ts";
import { setPlannerState } from "../../src/ui/planner-engine.ts";

const modelJson = (): unknown => JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "value", "model.json"), "utf-8"));
const inner = (a: unknown): unknown => (a as SafeAgent).inner;

afterEach(() => void setPlannerState({ state: "loading" }));

describe("the learned bot", () => {
  it("with the champion model ready, is value search reading that model, behind the safety layer", () => {
    setPlannerState({ state: "ready", model: modelJson() });
    const agent = botAgentFor("Alice", { playstyle: "learned" });
    expect(playstyleOf(agent)).toBe("learned");
    expect(agent).toBeInstanceOf(SafeAgent);
    const search = inner(agent);
    expect(search).toBeInstanceOf(SearchAgent);
    expect(Reflect.get(search as object, "valueModel")).toBeDefined();
  });

  it("with no model, or while it loads, plays Balanced and keeps the style (a missing model never stops a game)", () => {
    for (const state of [{ state: "loading" as const }, { state: "none" as const, why: "no trained value model" }]) {
      setPlannerState(state);
      expect(learnedAgent("Alice")).toBeNull();
      const agent = botAgentFor("Alice", { playstyle: "learned" });
      expect(playstyleOf(agent)).toBe("learned");
      expect(inner(agent)).toBeInstanceOf(HeuristicAgent);
      expect(inner(agent)).not.toBeInstanceOf(SearchAgent);
    }
  });

  it("parses the model once and reuses it for every seat; a new model is parsed afresh", () => {
    const first = modelJson();
    setPlannerState({ state: "ready", model: first });
    const a = Reflect.get(learnedAgent("A")!, "valueModel");
    const b = Reflect.get(learnedAgent("B")!, "valueModel");
    expect(a).toBe(b);
    setPlannerState({ state: "ready", model: modelJson() });
    expect(Reflect.get(learnedAgent("A")!, "valueModel")).not.toBe(a);
  });

  it("plays Balanced's weights: the survival trio stated at the defaults, nothing else", () => {
    expect(PLAYSTYLES.learned).toEqual({ poolFloor: DEFAULT_WEIGHTS.poolFloor, lowPoolThreshold: DEFAULT_WEIGHTS.lowPoolThreshold, lowPoolCaution: DEFAULT_WEIGHTS.lowPoolCaution });
  });

  it("is a whole bot like neural and Ollama, so a strategist seat does not offer it; weight styles stay plannable", () => {
    expect(PLAYSTYLES_LIST.filter(isWholeBotStyle)).toEqual(["neural", "ollama", "learned"]);
    expect(isWholeBotStyle("balanced")).toBe(false);
    expect(isWholeBotStyle("trained")).toBe(false);
  });
});
