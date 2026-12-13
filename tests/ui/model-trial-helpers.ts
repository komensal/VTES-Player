/** Shared fixtures for the model-trial tests: stub models, in-memory storage, synthetic records. */
import { VtesEngine } from "../../src/engine/engine.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { llmFailure, type LlmChatRequest, type LlmChatResult, type LlmTransport } from "../../src/ai/llm-types.ts";
import type { TrialGameContext } from "../../src/ui/model-trial.ts";
import { emptyStore, serializeStore, type TrialGame, type TrialPlayed, type TrialStorage, type TrialStore } from "../../src/ui/model-trial-store.ts";
import { seatSeed } from "../../src/ui/settings.ts";

void VtesEngine; // import order: the engine before the bots (a known import cycle)

export const MODEL = "stub/model";
export const idsOf = (req: LlmChatRequest): string[] => (req.schema.schema as { properties: { id: { enum: string[] } } }).properties.id.enum;

export const okAnswer = (id: string, model = MODEL, latencyMs = 2000): LlmChatResult => ({
  ok: true, value: { id }, model, latencyMs, attempts: [{ model, ok: true, retries: 0, latencyMs }],
});
export const failedAnswer = (error: "timeout" | "overloaded" = "timeout", model = MODEL): LlmChatResult =>
  llmFailure(error, model, [{ model, ok: false, error, retries: 3, latencyMs: 600_000 }], 600_000);

/** What a stub does for one request: its context, the request, and the 0-based number of requests so far in this run. */
export type StubRule = (ctx: TrialGameContext, req: LlmChatRequest, n: number, balanced: string) => LlmChatResult | undefined;

/**
 * A stub model that answers as Balanced would: its own HeuristicAgent, seeded
 * as the reference's seat is, decides over the options the request offers.
 * `rule` may replace one answer (a failure, a cancel).
 *
 * A real model keeps no stream of dice between answers, so the `stateless`
 * stub decides each request with a fresh Balanced seeded by the decision's
 * own number: the same decision always gets the same answer, however many
 * answers came before it (what a resume test needs). The default stub
 * keeps one stream, as the reference's seat does, and so scores exactly 0.
 */
export function balancedStub(rule?: StubRule, options: { stateless?: boolean } = {}): { factory: (ctx: TrialGameContext) => LlmTransport; requests: Array<{ model: string; deal: number; prompt: string; n: number }> } {
  const requests: Array<{ model: string; deal: number; prompt: string; n: number }> = [];
  const factory = (ctx: TrialGameContext): LlmTransport => {
    const stream = new HeuristicAgent({ seed: ctx.seed ^ seatSeed(ctx.seat) });
    let n = 0;
    return async (req) => {
      // A whole game is CPU work; giving the loop a turn now and then lets the test runner's messages through under load.
      if (n % 6 === 0) await new Promise<void>((r) => setImmediate(r));
      const cur = ctx.current()!;
      const ids = idsOf(req);
      const heur = options.stateless ? new HeuristicAgent({ seed: ctx.seed ^ Math.imul(cur.dp.seq + 1, 0x9e3779b1) }) : stream;
      const id = heur.decide(cur.dp, cur.options.filter((o) => ids.includes(o.id)), cur.view);
      requests.push({ model: ctx.model, deal: ctx.deal, prompt: req.prompt, n });
      const replaced = rule?.(ctx, req, n, id);
      n++;
      return replaced ?? okAnswer(id, ctx.model);
    };
  };
  return { factory, requests };
}

/** A stub whose answer to a decision does not depend on the answers before it. */
export const replayStub = (rule?: StubRule): ReturnType<typeof balancedStub> => balancedStub(rule, { stateless: true });

export function memoryStorage(initial: string | null = null): TrialStorage & { text: string | null; saves: number } {
  const s = {
    text: initial, saves: 0,
    load: () => s.text,
    save: (t: string) => { s.text = t; s.saves++; },
  };
  return s;
}

export function played(deal: number, over: Partial<TrialPlayed> = {}): TrialPlayed {
  return { status: "done", deal, seat: "Lab 1", asked: 80, usage: [], wallMs: 1000, vp: 2, win: false, ousted: false, choices: 80, replaced: 0, blunders: 1, suspicious: 2, ...over };
}

export function aside(deal: number, status: "over-cap" | "error" = "over-cap"): TrialGame {
  return { status, deal, seat: "Lab 1", asked: 401, usage: [], wallMs: 1000, reason: "x" };
}

/** A store whose reference games are already played (synthetic), so a test does not pay for them. */
export function storeWithReference(seed: number, version: string, deals: number, vp = (d: number): number => d % 4): TrialStore {
  const store = emptyStore(seed, version);
  for (let d = 0; d < deals; d++) store.reference[d] = played(d, { vp: vp(d), blunders: 1 });
  return store;
}

export const text = (store: TrialStore): string => serializeStore(store);
