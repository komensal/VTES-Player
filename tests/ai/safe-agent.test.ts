/**
 * The safety decorator (docs/ai-safety-guards-design.md §2): what it does
 * to an answer, what it leaves alone, and that EVERY bot kind obeys it.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { viewFor, type Agent, type PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import { createInitialMlModel } from "../../src/ai/ml-agent.ts";
import { OllamaAgent } from "../../src/ai/ollama-agent.ts";
import { drainSafetyNotices, SafeAgent } from "../../src/ai/safe-agent.ts";
import { PLAYSTYLES_LIST } from "../../src/ai/playstyles.ts";
import { mutate, randomWeights, type TunableWeights } from "../../src/ai/trainer.ts";
import { botAgentFor, playstyleOf } from "../../src/ui/botagent.ts";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type UiSettings } from "../../src/ui/settings.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

afterEach(() => vi.unstubAllGlobals());

function aliceView(): PlayerView {
  return viewFor(threeSeatGame(), "Alice") as PlayerView;
}

function bloodHuntOnMine(view: PlayerView): PlayerView {
  view.referendum = {
    caller: "Carol",
    cardName: "",
    variant: "bloodHunt",
    callingMinion: null,
    step: "polling",
    terms: {},
    votesFor: 0,
    votesAgainst: 0,
    usedSources: [],
    bloodHuntTarget: "V1",
  };
  return view;
}

const voteFor: LegalOption = { id: "vote:V1:for", kind: "castVote", label: "FOR", source: "V1", count: 1, inFavor: true, minion: "V1" };
const voteAgainst: LegalOption = { id: "vote:V1:against", kind: "castVote", label: "AGAINST", source: "V1", count: 1, inFavor: false, minion: "V1" };
const pass: LegalOption = { id: "pass", kind: "pass", label: "Pass" };
const ownDiablerie: LegalOption = { id: "act:dia", kind: "takeAction", label: "diablerise V1", minion: "V1", action: "diablerize", targetMinion: "V1" };
const dp = (options: LegalOption[], window: DecisionPoint["window"]): DecisionPoint => ({ seq: 1, seat: "Alice", window, options });

/** An inner agent that always answers with a fixed id and records what it was offered. */
function stub(answer: string, extra: Partial<Agent> & Record<string, unknown> = {}) {
  const offered: string[][] = [];
  const agent = {
    decide: (_dp: DecisionPoint, options: LegalOption[]) => {
      offered.push(options.map((o) => o.id));
      return answer;
    },
    ...extra,
  } as Agent & Record<string, unknown>;
  return { agent, offered };
}

describe("SafeAgent: an answer the rules guard", () => {
  it("replaces a guarded answer with the best unguarded option and queues one notice", () => {
    const view = bloodHuntOnMine(aliceView());
    const options = [voteFor, voteAgainst];
    const { agent } = stub("vote:V1:for");
    const safe = new SafeAgent(agent);
    expect(safe.decide(dp(options, "referendum.polling"), options, view)).toBe("vote:V1:against");
    const notices = safe.drainNotices();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatch(/safety layer replaced "FOR".*AGAINST/);
    expect(safe.drainNotices()).toEqual([]);
  });

  it("offers the inner agent ONLY the unguarded options", () => {
    const view = bloodHuntOnMine(aliceView());
    const options = [voteFor, voteAgainst];
    const { agent, offered } = stub("vote:V1:against");
    new SafeAgent(agent).decide(dp(options, "referendum.polling"), options, view);
    expect(offered).toEqual([["vote:V1:against"]]);
  });

  it("replaces a guarded diablerie with the best of what is left, by the heuristic's score", () => {
    const view = aliceView();
    const end: LegalOption = { id: "end", kind: "endMinionPhase", label: "End" };
    const options = [ownDiablerie, end, pass];
    const safe = new SafeAgent(stub("act:dia").agent);
    // `pass` outscores `endMinionPhase` in the heuristic (pass - 0.1).
    expect(safe.decide(dp(options, "turn.minion"), options, view)).toBe("pass");
  });

  it("hands the inner agent the very same array when nothing is guarded", () => {
    const view = aliceView();
    const options = [pass, voteAgainst];
    let seen: LegalOption[] | null = null;
    const safe = new SafeAgent({ decide: (_d, o) => ((seen = o), "pass") });
    safe.decide(dp(options, "turn.minion"), options, view);
    expect(seen).toBe(options);
    expect(safe.drainNotices()).toEqual([]);
  });

  it("an id the inner agent invents is passed through for the caller to reject", () => {
    const view = aliceView();
    const options = [pass, voteAgainst];
    expect(new SafeAgent(stub("not-an-option").agent).decide(dp(options, "turn.minion"), options, view)).toBe("not-an-option");
  });
});

describe("SafeAgent: a forced choice still resolves", () => {
  it("returns an offered option when EVERY option is guarded, with no notice", () => {
    const view = bloodHuntOnMine(aliceView());
    const only = [voteFor, { ...voteFor, id: "vote:card:grant:for", source: "card:grant" } as LegalOption];
    const { agent, offered } = stub("vote:card:grant:for");
    const safe = new SafeAgent(agent);
    const choice = safe.decide(dp(only, "referendum.polling"), only, view);
    expect(only.map((o) => o.id)).toContain(choice);
    expect(choice).toBe("vote:card:grant:for");
    expect(offered).toEqual([["vote:V1:for", "vote:card:grant:for"]]);
    expect(safe.drainNotices()).toEqual([]);
  });
});

describe("SafeAgent is transparent", () => {
  it("defines decideAsync only when the inner agent has one", () => {
    expect(new SafeAgent(stub("pass").agent).decideAsync).toBeUndefined();
    const withAsync = stub("pass", { decideAsync: async () => "pass" }).agent;
    expect(new SafeAgent(withAsync).decideAsync).toBeTypeOf("function");
  });

  it("forwards telemetry, asyncAlways and reset", () => {
    const reset = vi.fn();
    const inner = stub("pass", { requests: 4, fallbacks: 2, lastError: "boom", maxPromptTokens: 99, asyncAlways: true, reset }).agent;
    const safe = new SafeAgent(inner);
    expect([safe.requests, safe.fallbacks, safe.lastError, safe.maxPromptTokens, safe.asyncAlways]).toEqual([4, 2, "boom", 99, true]);
    safe.reset();
    expect(reset).toHaveBeenCalledTimes(1);
    // A bot with none of it reads as having none of it.
    const bare = new SafeAgent(stub("pass").agent);
    expect([bare.requests, bare.fallbacks, bare.asyncAlways]).toEqual([undefined, undefined, false]);
  });

  it("asks a wrapped asyncAlways bot asynchronously even for a single option, exactly as the bare bot", async () => {
    const seen: number[] = [];
    const inner = stub("pass", {
      asyncAlways: true,
      decideAsync: async (_d: DecisionPoint, options: LegalOption[]) => (seen.push(options.length), options[0]!.id),
    }).agent;
    const safe = new SafeAgent(inner);
    expect(safe.asyncAlways).toBe(true);
    expect(await safe.decideAsync!(dp([pass], "turn.minion"), [pass], aliceView(), new AbortController().signal)).toBe("pass");
    expect(seen).toEqual([1]);
  });

  it("passes the masked state through the async path", async () => {
    const view = aliceView();
    let masked: unknown = "unset";
    const inner = stub("pass", {
      decideAsync: async (_d: DecisionPoint, _o: LegalOption[], _v: PlayerView, _s: AbortSignal, m?: unknown) => ((masked = m), "pass"),
    }).agent;
    const marker = threeSeatGame();
    await new SafeAgent(inner).decideAsync!(dp([pass, voteAgainst], "turn.minion"), [pass, voteAgainst], view, new AbortController().signal, marker);
    expect(masked).toBe(marker);
  });

  it("replaces a guarded async answer too, and notes it", async () => {
    const view = bloodHuntOnMine(aliceView());
    const options = [voteFor, voteAgainst];
    const inner = stub("vote:V1:for", { decideAsync: async () => "vote:V1:for" }).agent;
    const safe = new SafeAgent(inner);
    expect(await safe.decideAsync!(dp(options, "referendum.polling"), options, view, new AbortController().signal)).toBe("vote:V1:against");
    expect(drainSafetyNotices(safe)).toHaveLength(1);
  });

  it("a wrapped Bruiser keeps its playstyle for a save", () => {
    const wrapped = botAgentFor("Alice", { playstyle: "bruiser" });
    expect(wrapped).toBeInstanceOf(SafeAgent);
    expect(playstyleOf(wrapped)).toBe("bruiser");
    // The recorded style rebuilds the same kind of bot, wrapped again.
    const reloaded = botAgentFor("Alice", { playstyle: playstyleOf(wrapped)! });
    expect(playstyleOf(reloaded)).toBe("bruiser");
  });

  it("drainSafetyNotices is total over an agent that queues none", () => {
    expect(drainSafetyNotices({ decide: () => "pass" })).toEqual([]);
    expect(drainSafetyNotices(null)).toEqual([]);
  });
});

describe("one guarded position, every bot kind", () => {
  // Weights that REWARD the move, so the heuristic would pick it if the
  // layer did nothing: an inverted profile of the kind an old save can hold.
  const evilWeights = { voteBurnMyMinion: 500, voteBurnTheirMinion: 500, diablerize: 500, selfOustGuard: 500 };
  const neuralModel = (() => {
    const model = createInitialMlModel(15);
    model.w3.fill(0);
    model.b3 = 10_000;
    model.expertScale = 0;
    return model;
  })();
  const settings: UiSettings = { ...DEFAULT_SETTINGS, trainedBotWeights: evilWeights, trainedMlModel: neuralModel };

  const positions: Array<{ name: string; view: () => PlayerView; options: LegalOption[]; window: DecisionPoint["window"]; guarded: string }> = [
    { name: "a blood hunt on its own diablerist", view: () => bloodHuntOnMine(aliceView()), options: [voteFor, voteAgainst], window: "referendum.polling", guarded: "vote:V1:for" },
    { name: "diablerising its own vampire", view: aliceView, options: [ownDiablerie, pass], window: "turn.minion", guarded: "act:dia" },
  ];

  for (const style of PLAYSTYLES_LIST) {
    for (const position of positions) {
      it(`${style} bot never answers ${position.name} with the guarded option`, async () => {
        // The Ollama model, behind a stub transport, insists on the guarded id.
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: position.guarded }), { status: 200 })));
        const bot = botAgentFor("Alice", { playstyle: style, settings });
        expect(bot).toBeInstanceOf(SafeAgent);
        const view = position.view();
        const dpt = dp(position.options, position.window);
        const id = bot.decideAsync
          ? await bot.decideAsync(dpt, position.options, view, new AbortController().signal)
          : bot.decide(dpt, position.options, view);
        expect(id).not.toBe(position.guarded);
        expect(position.options.map((o) => o.id)).toContain(id);
      });
    }
  }

  it("positive control: the inverted profile DOES vote FOR when the layer is absent", () => {
    // Without this the loop above could pass because the weights never wanted the move.
    const bare = (botAgentFor("Alice", { playstyle: "trained", settings }) as unknown as SafeAgent).inner;
    const view = bloodHuntOnMine(aliceView());
    const options = [voteFor, voteAgainst];
    expect(bare.decide(dp(options, "referendum.polling"), options, view)).toBe("vote:V1:for");
    // …and an agent with no rules of its own is corrected by the wrapper alone.
    const careless = stub("vote:V1:for").agent;
    expect(careless.decide(dp(options, "referendum.polling"), options, view)).toBe("vote:V1:for");
    expect(new SafeAgent(careless).decide(dp(options, "referendum.polling"), options, view)).toBe("vote:V1:against");
  });
});

describe("an Ollama bot's memory belongs to its seat and its game", () => {
  const options: LegalOption[] = [pass, { id: "end", kind: "endMinionPhase", label: "End" }];
  const prompts: Array<{ memory?: { recent: Array<{ chosenId: string }> } }> = [];

  function stubModel() {
    prompts.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { prompt: string; optionIds: string[] };
      prompts.push(JSON.parse(body.prompt));
      return new Response(JSON.stringify({ id: body.optionIds[0] }), { status: 200 });
    }));
  }
  const ask = (bot: Agent) => bot.decideAsync!(dp(options, "turn.minion"), options, aliceView(), new AbortController().signal);
  const ollamaSettings: UiSettings = { ...DEFAULT_SETTINGS, ollamaModel: "qwen3:8b" };

  it("two Ollama seats do not share memory", async () => {
    stubModel();
    const alice = botAgentFor("Alice", { playstyle: "ollama", settings: ollamaSettings });
    const bob = botAgentFor("Bob", { playstyle: "ollama", settings: ollamaSettings });
    await ask(alice);
    await ask(alice);
    await ask(bob);
    expect(prompts[0]!.memory).toBeUndefined();
    expect(prompts[1]!.memory!.recent).toHaveLength(1);
    // Bob's first prompt carries none of Alice's choices.
    expect(prompts[2]!.memory).toBeUndefined();
  });

  it("a new game starts with none, even for the same seat", async () => {
    stubModel();
    await ask(botAgentFor("Alice", { playstyle: "ollama", settings: ollamaSettings }));
    await ask(botAgentFor("Alice", { playstyle: "ollama", settings: ollamaSettings }));
    expect(prompts[1]!.memory).toBeUndefined();
  });

  it("reset() drops the memory, and it travels through the wrapper (positive and negative control)", async () => {
    stubModel();
    const bot = botAgentFor("Alice", { playstyle: "ollama", settings: ollamaSettings });
    await ask(bot);
    await ask(bot);
    expect(prompts[1]!.memory!.recent).toHaveLength(1); // remembered without a reset
    bot.reset!();
    await ask(bot);
    expect(prompts[2]!.memory).toBeUndefined(); // gone after it
  });

  it("an answer that arrives after the agent was aborted is not remembered", async () => {
    const agent = new OllamaAgent("qwen3:8b", 1, true, "Alice");
    const controller = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
      controller.abort();
      return new Response(JSON.stringify({ id: JSON.parse(init.body).optionIds[0] }), { status: 200 });
    }));
    await expect(agent.decideAsync(dp(options, "turn.minion"), options, aliceView(), controller.signal)).rejects.toThrow();
    stubModel();
    await agent.decideAsync(dp(options, "turn.minion"), options, aliceView(), new AbortController().signal);
    expect(prompts[0]!.memory).toBeUndefined();
  });

  it("declares itself asyncAlways", () => {
    expect(new OllamaAgent().asyncAlways).toBe(true);
    expect(botAgentFor("Alice", { playstyle: "ollama", settings: ollamaSettings }).asyncAlways).toBe(true);
    expect(botAgentFor("Alice", { playstyle: "balanced" }).asyncAlways).toBe(false);
  });
});

describe("the tuner cannot invert a safety-carrying weight", () => {
  it("keeps voteBurnMyMinion a penalty across 10,000 seeded mutations", () => {
    const rng = { value: 0x2f6e2b1 };
    let weights: TunableWeights = randomWeights(rng);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 10_000; i++) {
      weights = i % 50 === 0 ? randomWeights(rng) : mutate(weights, rng);
      const w = weights.voteBurnMyMinion!;
      expect(w).toBeLessThan(0);
      min = Math.min(min, w);
      max = Math.max(max, w);
    }
    // The walk really moved (a constant would pass trivially) and reached close to the sign.
    expect(max - min).toBeGreaterThan(20);
    expect(max).toBeGreaterThan(-12);
  });

  it("pulls an inverted parent back onto a penalty", () => {
    expect(mutate({ voteBurnMyMinion: 9 }, { value: 7 }).voteBurnMyMinion).toBeLessThan(0);
  });

  it("clamps a saved profile with +5 back to a penalty when settings load", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    // Write through the real save path so the key is the real one, then
    // patch the stored JSON as an OLD save (before the sign rule) held it.
    const settings = loadSettings();
    settings.trainedBotWeights = { bleedPrey: 7, voteBurnMyMinion: -20 };
    saveSettings(settings);
    const key = [...store.keys()][0]!;
    const raw = JSON.parse(store.get(key)!);
    expect(raw.trainedBotWeights.voteBurnMyMinion).toBe(-20); // the patch below really changes it
    raw.trainedBotWeights = { bleedPrey: 7, voteBurnMyMinion: 5 };
    store.set(key, JSON.stringify(raw));
    const loaded = loadSettings().trainedBotWeights!;
    expect(loaded.voteBurnMyMinion).toBeLessThan(0);
    expect(loaded.bleedPrey).toBe(7); // the rest of the profile is untouched
  });
});
