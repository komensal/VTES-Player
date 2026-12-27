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
import { botAgentFor, defaultPlaystyle, learnedAgent, playstyleFor, playstyleOf } from "../../src/ui/botagent.ts";
import { refreshSearchModel, setPlannerState, setSearchModelState } from "../../src/ui/planner-engine.ts";
import { DEFAULT_SETTINGS, type UiSettings } from "../../src/ui/settings.ts";
import type { DeckSource } from "../../src/ui/newgame.ts";

const modelJson = (): unknown => JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "value", "model.json"), "utf-8"));
const inner = (a: unknown): unknown => (a as SafeAgent).inner;

afterEach(() => {
  setPlannerState({ state: "loading" });
  setSearchModelState({ state: "loading" });
});

const bruiserPrecon = { kind: "precon", set: "Fifth Edition (Anarch)", name: "Brujah" } as unknown as DeckSource;
const withOverride = (styles: string[]): UiSettings => ({ ...DEFAULT_SETTINGS, autoPass: {}, aiSeats: {}, botNames: [], botPlaystyles: styles });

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

  it("reads its own model file before the champion's, and the champion's when its own is missing", () => {
    const own = modelJson();
    const champion = modelJson();
    setPlannerState({ state: "ready", model: champion });
    const fromChampion = Reflect.get(learnedAgent("A")!, "valueModel");
    setSearchModelState({ state: "ready", model: own });
    const fromOwn = Reflect.get(learnedAgent("A")!, "valueModel");
    expect(fromOwn).not.toBe(fromChampion);
    setPlannerState({ state: "none", why: "no trained value model" });
    expect(learnedAgent("A")).not.toBeNull();
    setSearchModelState({ state: "none", why: "no trained value model" });
    expect(learnedAgent("A")).toBeNull();
  });

  it("looks for models/value/search.json and accepts only a valid model", async () => {
    const asked: string[] = [];
    const fetcher = (body: unknown, ok = true) => (async (url: string) => {
      asked.push(url);
      return { ok, json: async () => body } as Response;
    }) as unknown as typeof fetch;
    expect((await refreshSearchModel(true, fetcher(modelJson()))).state).toBe("ready");
    expect(asked.at(-1)).toMatch(/models\/value\/search\.json$/);
    expect((await refreshSearchModel(true, fetcher({ not: "a model" }))).state).toBe("none");
    expect((await refreshSearchModel(true, fetcher(null, false))).state).toBe("none");
  });
});

describe("the default bot (owner decision 2026-12-23)", () => {
  it("with a model present, a seat nobody chose for is the learned bot, even on a precon with its own style", () => {
    expect(defaultPlaystyle(bruiserPrecon)).toBe("bruiser");
    setSearchModelState({ state: "ready", model: modelJson() });
    expect(defaultPlaystyle(bruiserPrecon)).toBe("learned");
    expect(defaultPlaystyle(null)).toBe("learned");
    expect(playstyleFor(withOverride([]), 1, bruiserPrecon)).toBe("learned");
    expect(playstyleOf(botAgentFor("Alice", { deck: bruiserPrecon }))).toBe("learned");
  });

  it("a choice in the Profile still wins over the learned default", () => {
    setSearchModelState({ state: "ready", model: modelJson() });
    expect(playstyleFor(withOverride(["turtle"]), 1, bruiserPrecon)).toBe("turtle");
  });

  it("with no model at all, the old rule stands: deck style, else Balanced", () => {
    setPlannerState({ state: "none", why: "no trained value model" });
    setSearchModelState({ state: "none", why: "no trained value model" });
    expect(defaultPlaystyle(bruiserPrecon)).toBe("bruiser");
    expect(defaultPlaystyle(null)).toBe("balanced");
  });
});
