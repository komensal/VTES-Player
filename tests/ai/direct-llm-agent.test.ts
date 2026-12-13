import { describe, expect, it } from "vitest";
import { VtesEngine, viewFor, redactFor } from "../../src/engine/index.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { buildTrainingState, TRAINING_SEATS } from "../../src/ui/ai-lab.ts";
import { comparisonGame, type ComparisonConfig } from "../../src/ui/bot-comparison.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { DIRECT_TASK, DirectLlmAgent } from "../../src/ai/direct-llm-agent.ts";
import { OllamaContextTooLargeError, ollamaPrompt } from "../../src/ai/ollama-agent.ts";
import { guardedOptions } from "../../src/ai/safety.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { llmFailure, type LlmChatRequest, type LlmChatResult, type LlmTransport } from "../../src/ai/llm-types.ts";
import { LlmUsage } from "../../src/ai/llm-usage.ts";
import { llmUsageTable } from "../../src/ui/llm-usage-view.ts";

const registry = buildHandlerRegistry();
const idsOf = (req: LlmChatRequest): string[] => (req.schema.schema as { properties: { id: { enum: string[] } } }).properties.id.enum;
const okResult = (id: string, model = "stub/model"): LlmChatResult => ({
  ok: true, value: { id }, model, latencyMs: 2000,
  attempts: [{ model, ok: true, retries: 0, latencyMs: 2000, promptTokens: 900, completionTokens: 120 }],
});

/** A scripted transport: records requests and answers with `choose`. */
function stub(choose: (req: LlmChatRequest, n: number) => LlmChatResult | Promise<LlmChatResult>) {
  const requests: LlmChatRequest[] = [];
  const transport: LlmTransport = async (req) => { requests.push(req); return choose(req, requests.length - 1); };
  return { requests, transport };
}

interface Seen { window: string; kinds: string[]; options: number; requested: number; reduced: boolean }

/** Play whole games with one seat run by the direct bot, and note what each of its decisions sent. */
async function playGames(seeds: number[], until?: (seen: Seen[]) => boolean) {
  const seen: Seen[] = [];
  const prompts: string[] = [];
  const bots: DirectLlmAgent[] = [];
  for (const seed of seeds) {
    const engine = new VtesEngine(buildTrainingState(seed), registry);
    const me = TRAINING_SEATS[0]!;
    const heur = new HeuristicAgent({ seed });
    let now: { dp: DecisionPoint; view: ReturnType<typeof viewFor> } | null = null;
    // The stub model plays like Balanced, so the game goes on; what is under test is WHEN it is asked.
    const s = stub((req) => {
      const ids = idsOf(req);
      return okResult(heur.decide(now!.dp, now!.dp.options.filter((o) => ids.includes(o.id)), now!.view));
    });
    const direct = new DirectLlmAgent({ transport: s.transport, cardTexts: async () => ({}), seed, seat: me });
    bots.push(direct);
    const agent = new SafeAgent(direct);
    let steps = 0;
    for (;;) {
      const dp = engine.decision();
      if (!dp || ++steps > 20_000) break;
      const view = viewFor(engine.state, dp.seat);
      let id: string;
      if (dp.seat === me) {
        now = { dp, view };
        const before = s.requests.length;
        // asked even for a lone option, as a transport that wanted `asyncAlways` would: still no request
        id = await agent.decideAsync!(dp, dp.options, view, new AbortController().signal, redactFor(engine.state, dp.seat));
        const requested = s.requests.length - before;
        const guarded = guardedOptions(dp, dp.options, view);
        seen.push({
          window: dp.window, kinds: [...new Set(dp.options.map((o: LegalOption) => o.kind))], options: dp.options.length, requested,
          reduced: dp.options.length - guarded.size <= 1 && dp.options.length > 1,
        });
        prompts.push(...s.requests.slice(before).map((r) => r.prompt));
      } else id = heur.decide(dp, dp.options, view);
      engine.choose(id);
    }
    if (until?.(seen)) break;
  }
  return { seen, prompts, bots };
}

const has = (seen: Seen[], test: (d: Seen) => boolean): boolean => seen.some((d) => d.requested === 1 && d.options > 1 && test(d));
const categories: Record<string, (d: Seen) => boolean> = {
  influence: (d) => d.window === "turn.influence",
  "influence with a free vampire to bring out": (d) => d.window === "turn.influence" && d.kinds.includes("influenceOut"),
  "action modifier": (d) => d.window.startsWith("action.") && d.kinds.includes("playCard") && d.kinds.includes("pass"),
  reaction: (d) => d.kinds.includes("declareBlock"),
  strike: (d) => d.window === "combat.chooseStrike" && d.kinds.includes("chooseStrike"),
  vote: (d) => d.window === "referendum.polling" && d.kinds.includes("castVote"),
  discard: (d) => d.window === "turn.discard" && d.kinds.includes("discard"),
};

describe("direct LLM bot over a whole game", () => {
  it("asks the model at every decision with more than one option, and never for a forced choice", async () => {
    const { seen } = await playGames(Array.from({ length: 40 }, (_, i) => i + 1), (s) => Object.values(categories).every((t) => has(s, t)));
    // positive: each kind of decision sent exactly one request. A category that never came up is a failure, not a pass.
    for (const [name, test] of Object.entries(categories)) {
      expect(has(seen, test), `no ${name} decision was met in the games played`).toBe(true);
      for (const d of seen.filter(test)) if (d.options > 1 && !d.reduced) expect(d.requested, `${name}: ${d.window}`).toBe(1);
    }
    // negative: a forced choice sent nothing, and there were forced choices to prove it
    const forced = seen.filter((d) => d.options === 1);
    expect(forced.length).toBeGreaterThan(0);
    expect(forced.every((d) => d.requested === 0)).toBe(true);
    // never more than one request per decision, and none that is not a real choice
    expect(seen.every((d) => d.requested <= 1)).toBe(true);
    expect(seen.filter((d) => d.requested === 1).every((d) => d.options > 1)).toBe(true);
    // the only decisions that went unasked despite several options are those the safety layer left with one
    for (const d of seen.filter((x) => x.options > 1 && x.requested === 0)) expect(d.reduced, d.window).toBe(true);
  }, 120_000);

  it("sends the Ollama context and no card of another seat's hand", async () => {
    const engine = new VtesEngine(buildTrainingState(5), registry);
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const enemy = engine.state.seats.find((s) => s.id !== dp.seat)!;
    enemy.hand[0]!.name = "PRIVATE-OPPONENT-CARD-SENTINEL";
    const options: LegalOption[] = dp.options.length > 1 ? dp.options : [dp.options[0]!, { id: "test-extra", kind: "pass", label: "Pass" }];
    const s = stub((req) => okResult(idsOf(req)[0]!));
    const agent = new DirectLlmAgent({ transport: s.transport, model: "trial/model", cardTexts: async (names) => Object.fromEntries(names.map((n) => [n, `TEXT OF ${n}`])) });
    expect(await agent.decideAsync(dp, options, redactedView(engine, dp), new AbortController().signal)).toBe(options[0]!.id);
    const request = s.requests[0]!;
    const prompt = JSON.parse(request.prompt);
    expect(request).toMatchObject({ role: "strategist", noBackup: true, model: "trial/model", kind: "direct" });
    expect(request.system).toMatch(/Choose only an offered option ID/);
    expect(prompt.task).toBe(DIRECT_TASK);
    expect(prompt.options).toEqual(options);
    expect(Object.keys(prompt.relevantCardTexts).length).toBeGreaterThan(0); // card text, as the Ollama bot sends it
    expect(prompt.rules.length).toBeGreaterThan(0); // rules context too
    expect(request.prompt).not.toContain("PRIVATE-OPPONENT-CARD-SENTINEL");
    expect(idsOf(request)).toEqual(options.map((o) => o.id));
    expect(request.schema.schema).toMatchObject({ required: ["id"], additionalProperties: false });
    void view;
  });

  it("sends a wide decision the local bot's budget would refuse, every option in it", async () => {
    const engine = new VtesEngine(buildTrainingState(1), registry);
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const wide: LegalOption[] = Array.from({ length: 130 }, (_, i) => ({ ...dp.options[0]!, id: `wide-${i}`, label: "a long label ".repeat(30) }));
    expect(() => ollamaPrompt(dp, wide, view)).toThrow(OllamaContextTooLargeError);
    const s = stub(() => okResult("wide-129"));
    const direct = new DirectLlmAgent({ transport: s.transport, cardTexts: async () => ({}), seed: 1, seat: dp.seat });
    expect(await direct.decideAsync!(dp, wide, view, new AbortController().signal)).toBe("wide-129");
    expect(direct.fallbacks).toBe(0);
    expect((JSON.parse(s.requests[0]!.prompt) as { options: unknown[] }).options).toHaveLength(130);
  });

  it("plays Balanced for a decision the model fails, says so, and counts it", async () => {
    const engine = new VtesEngine(buildTrainingState(5), registry);
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const options: LegalOption[] = dp.options.length > 1 ? dp.options : [dp.options[0]!, { id: "test-extra", kind: "pass", label: "Pass" }];
    for (const bad of [llmFailure("timeout", "stub/model", [{ model: "stub/model", ok: false, error: "timeout", retries: 1, latencyMs: 9000 }]), okResult("not-an-offered-id")]) {
      const s = stub(() => bad);
      const agent = new DirectLlmAgent({ transport: s.transport, cardTexts: async () => ({}) });
      const id = await agent.decideAsync(dp, options, view, new AbortController().signal);
      expect(options.some((o) => o.id === id)).toBe(true);
      expect(agent.fallbacks).toBe(1);
      expect(agent.lastError).not.toBe("");
      expect(agent.requests).toBe(1);
      expect(agent.usage.snapshot()[0]).toMatchObject({ kind: "direct", role: "strategist", model: "stub/model", requests: 1, fallbacks: 1 });
    }
    // a transport that throws is a fallback too, with a fixed message
    const boom = new DirectLlmAgent({ transport: async () => { throw new Error("provider said: secret-token-123"); }, cardTexts: async () => ({}) });
    await boom.decideAsync(dp, options, view, new AbortController().signal);
    expect(boom.fallbacks).toBe(1);
    expect(boom.lastError).not.toContain("secret-token-123");
  });

  it("does not adopt an answer that lands after the game moved on", async () => {
    const engine = new VtesEngine(buildTrainingState(5), registry);
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const options: LegalOption[] = dp.options.length > 1 ? dp.options : [dp.options[0]!, { id: "test-extra", kind: "pass", label: "Pass" }];
    const controller = new AbortController();
    const agent = new DirectLlmAgent({ transport: async (req) => { controller.abort(); return okResult(idsOf(req)[0]!); }, cardTexts: async () => ({}) });
    await expect(agent.decideAsync(dp, options, view, controller.signal)).rejects.toBeDefined();
    expect(agent.fallbacks).toBe(0);
  });

  it("is wrapped by the safety layer, which forwards its counters and keeps the lone-option rule", () => {
    const usage = new LlmUsage();
    const direct = new DirectLlmAgent({ transport: stub(() => okResult("x")).transport, usage });
    const wrapped = new SafeAgent(direct);
    expect(wrapped.usage).toBe(usage);
    expect(wrapped.asyncAlways).toBe(false); // a lone option is taken without a request
    expect(new SafeAgent(new HeuristicAgent({ seed: 1 })).usage).toBeUndefined();
  });
});

function redactedView(engine: VtesEngine, dp: DecisionPoint) {
  return viewFor(engine.state, dp.seat);
}

describe("bot comparison carries the usage counters", () => {
  const config: ComparisonConfig = { a: "direct", b: "balanced", deals: 1, seed: 4242, model: "qwen3:8b", llmModel: "trial/model", neural: null, trained: null };

  it("shows requests, failures, retries, latency and tokens from a stubbed LLM game", async () => {
    let n = 0;
    const s = stub((req) => {
      n++;
      const ids = idsOf(req);
      // every 7th answer needed a retry; the pick is deterministic so the game ends the same way each time
      const model = "trial/model";
      const result = okResult(ids[n % ids.length]!, model);
      if (n % 7 === 0 && result.ok) result.attempts[0]!.retries = 1;
      return result;
    });
    const game = await comparisonGame(config, "direct", 4242, 0, { llmTransport: s.transport });
    expect(s.requests.length).toBeGreaterThan(10);
    expect(s.requests.every((r) => r.model === "trial/model" && r.noBackup === true)).toBe(true);
    expect(game.ollamaRequests).toBe(s.requests.length);
    expect(game.fallbacks).toBe(0);
    expect(game.llmUsage).toHaveLength(1);
    const row = game.llmUsage[0]!;
    expect(row).toMatchObject({ kind: "direct", role: "strategist", model: "trial/model", requests: s.requests.length, failures: 0, fallbacks: 0, answered: s.requests.length });
    expect(row.retries).toBe(Math.floor(s.requests.length / 7));
    expect(row.latencyMs / row.answered).toBe(2000);
    expect(row.promptTokens).toBe(900 * s.requests.length);
    expect(row.completionTokens).toBe(120 * s.requests.length);
    // and the report the lab shows is built from exactly these rows
    const table = llmUsageTable(game.llmUsage);
    expect(table).toContain(`<td>trial/model</td><td>${s.requests.length}</td><td>0</td><td>${row.retries}</td><td>0</td><td>2.0 s</td>`);
    // negative control: a bot that asks no provider has no counters
    expect((await comparisonGame(config, "balanced", 4242, 0)).llmUsage).toEqual([]);
  }, 120_000);

  it("refuses to score a game in which the model failed", async () => {
    const s = stub(() => llmFailure("overloaded", "trial/model", [{ model: "trial/model", ok: false, error: "overloaded", retries: 3, latencyMs: 40000 }]));
    await expect(comparisonGame(config, "direct", 4242, 0, { llmTransport: s.transport })).rejects.toThrow(/LLM bot fell back to Balanced/);
    expect(s.requests).toHaveLength(1);
  }, 60_000);
});
