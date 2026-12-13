/**
 * The agent seam at the table (docs/ai-safety-guards-design.md §3):
 * the masked state on the asynchronous path, `asyncAlways` instead of a
 * guess from telemetry, `reset()` on every path that replaces the engine,
 * and the safety layer's notices reaching the game log.
 */

import { describe, expect, it, vi } from "vitest";
import playtestDecks from "../../config/playtest-decks.json";
import { isFaceDown, type Agent } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import { LocalTransport } from "../../src/ui/transport.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { OllamaAgent } from "../../src/ai/ollama-agent.ts";
import { comparisonGame, type ComparisonConfig } from "../../src/ui/bot-comparison.ts";
import type { GameLog } from "../../src/ui/gamelog.ts";
import type { GameSetup, DeckDef } from "../../src/ui/decks.ts";

const cfg = playtestDecks as unknown as { seed: number; decks: DeckDef[] };
const setup: GameSetup = { decks: cfg.decks, seed: cfg.seed, maxTurns: 40 };

/** Play the human seats forward, taking each first option, until `until` holds. */
async function playUntil(t: LocalTransport, until: (dp: DecisionPoint) => boolean): Promise<DecisionPoint> {
  for (let i = 0; i < 400; i++) {
    const dp = t.decision()!;
    if (until(dp)) return dp;
    await t.choose(dp.options[0]!.id);
  }
  throw new Error("no such decision found");
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe("the masked state reaches an asynchronous bot", () => {
  it("passes redactFor(state, seat) to decideAsync, with every other hand face down", async () => {
    const t = new LocalTransport({ setup });
    const dp = await playUntil(t, (d) => d.options.length > 1);
    let masked: Parameters<NonNullable<Agent["decideAsync"]>>[4];
    const agent: Agent = {
      decide: (_d, options) => options[0]!.id,
      decideAsync: (_d, _o, _v, _s, m) => ((masked = m), new Promise<string>(() => {})),
    };
    t.setAgent(dp.seat, agent);
    await tick();
    expect(masked).toBeDefined();
    const others = masked!.seats.filter((s) => s.id !== dp.seat);
    expect(others.length).toBeGreaterThan(0);
    for (const s of others) {
      expect(s.hand.length).toBeGreaterThan(0);
      expect(s.hand.every((c) => isFaceDown(c))).toBe(true);
    }
    // Negative control: it is a seat-specific projection, not the raw state.
    expect(masked!.seats.find((s) => s.id === dp.seat)!.hand.some((c) => !isFaceDown(c))).toBe(true);
    t.setAgent(dp.seat, null);
  });

  it("passes it to the synchronous fallback after a failed async decision", async () => {
    const t = new LocalTransport({ setup });
    const dp = await playUntil(t, (d) => d.options.length > 1);
    let masked: unknown;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    t.setAgent(dp.seat, {
      decide: (_d, options, _v, m) => ((masked = m), options[0]!.id),
      decideAsync: async () => { throw new Error("model down"); },
    });
    await tick();
    expect(masked).toBeDefined();
    warn.mockRestore();
    t.setAgent(dp.seat, null);
  });
});

describe("asyncAlways decides whether a single option goes asynchronous", () => {
  async function singleOption(asyncAlways: boolean): Promise<{ async: number; sync: number }> {
    const t = new LocalTransport({ setup });
    const dp = await playUntil(t, (d) => d.options.length === 1);
    // Only SINGLE-option questions count: the game goes on and asks later, wider ones too.
    const calls = { async: 0, sync: 0 };
    t.setAgent(dp.seat, {
      decide: (_d, options) => (options.length === 1 && calls.sync++, options[0]!.id),
      decideAsync: async (_d, options) => (options.length === 1 && calls.async++, options[0]!.id),
      ...(asyncAlways ? { asyncAlways: true } : {}),
    });
    await tick();
    t.setAgent(dp.seat, null);
    return calls;
  }

  it("an asyncAlways agent is asked asynchronously about a single option", async () => {
    const calls = await singleOption(true);
    expect(calls.async).toBeGreaterThan(0);
  });

  it("an agent that does not say so is asked synchronously, even if it has decideAsync and a requests field", async () => {
    const calls = await singleOption(false);
    expect(calls.async).toBe(0);
    expect(calls.sync).toBeGreaterThan(0);
  });

  it("a requests counter alone no longer implies it", async () => {
    const t = new LocalTransport({ setup });
    const dp = await playUntil(t, (d) => d.options.length === 1);
    let asked = 0;
    t.setAgent(dp.seat, {
      decide: (_d, options) => options[0]!.id,
      decideAsync: async (_d, options) => (options.length === 1 && asked++, options[0]!.id),
      requests: 0,
    } as Agent);
    await tick();
    expect(asked).toBe(0);
    t.setAgent(dp.seat, null);
  });
});

describe("every path that replaces the engine resets every agent", () => {
  it("calls reset on undo, undoToActionStart, restart and load — and not otherwise", async () => {
    const t = new LocalTransport({ setup });
    // Several human moves first, so there is something to undo.
    for (let i = 0; i < 2; i++) {
      const dp = await playUntil(t, (d) => d.options.length > 1);
      await t.choose(dp.options[0]!.id);
    }
    const snapshot = t.history.snapshot();
    expect(snapshot.commands.length).toBeGreaterThan(1);
    // Two agents on seats that are NOT being asked, that never answer, so the game holds still.
    const asked = t.decision()!.seat;
    const [a, b] = t.view().seats.map((s) => s.id).filter((id) => id !== asked);
    const resets = [vi.fn(), vi.fn()];
    const never = (reset: () => void): Agent => ({
      decide: (_d, options) => options[0]!.id,
      decideAsync: () => new Promise<string>(() => {}),
      reset,
    });
    t.setAgent(a!, never(resets[0]!));
    t.setAgent(b!, never(resets[1]!));
    const counts = () => resets.map((r) => r.mock.calls.length);
    const base = counts();

    // Negative control: things that are not rewinds do not reset.
    t.note("a note");
    t.setAutoPass(a!, true);
    expect(counts()).toEqual(base);

    await t.history.undo();
    expect(counts()).toEqual(base.map((n) => n + 1));
    await t.history.undoToActionStart();
    expect(counts()).toEqual(base.map((n) => n + 2));
    await t.history.restart();
    expect(counts()).toEqual(base.map((n) => n + 3));
    await t.history.load(snapshot);
    expect(counts()).toEqual(base.map((n) => n + 4));
    t.setAgent(a!, null);
    t.setAgent(b!, null);
  });
});

describe("the safety layer's notices reach the game log", () => {
  it("writes each queued notice with GameLog.note and drains the queue", async () => {
    const notes: string[] = [];
    const log = { observe: () => {}, finish: () => {}, note: (text: string) => notes.push(text), error: () => {} } as unknown as GameLog;
    const t = new LocalTransport({ setup, log });
    const dp = await playUntil(t, (d) => d.options.length > 1);
    let queued = ["Alice: the safety layer replaced X with Y."];
    const agent = {
      decide: (_d: DecisionPoint, options: LegalOption[]) => options[0]!.id,
      drainNotices: () => {
        const out = queued;
        queued = [];
        return out;
      },
    } as Agent;
    t.setAgent(dp.seat, agent);
    await tick();
    t.setAgent(dp.seat, null);
    expect(notes).toContain("Alice: the safety layer replaced X with Y.");
    // Drained once, not repeated on every later decision.
    expect(notes.filter((n) => n.includes("safety layer replaced"))).toHaveLength(1);
  });
});

describe("the bot comparison gives its bots the masked state on both paths", () => {
  it("synchronous path: every heuristic decision gets one", async () => {
    const decide = vi.spyOn(HeuristicAgent.prototype, "decide");
    const config: ComparisonConfig = { a: "balanced", b: "balanced", deals: 1, seed: 4242, model: "qwen3:8b", neural: null, trained: null };
    await comparisonGame(config, "balanced", 4242, 0);
    expect(decide.mock.calls.length).toBeGreaterThan(100);
    expect(decide.mock.calls.every((c) => (c as unknown[])[3] !== undefined)).toBe(true);
    decide.mockRestore();
  }, 60_000);

  it("asynchronous path: the Ollama candidate gets one", async () => {
    const decideAsync = vi.spyOn(OllamaAgent.prototype, "decideAsync");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "model missing" }), { status: 503 })));
    const config: ComparisonConfig = { a: "ollama", b: "balanced", deals: 1, seed: 4242, model: "missing", neural: null, trained: null };
    await expect(comparisonGame(config, "ollama", 4242, 0)).rejects.toThrow(/fell back/);
    expect(decideAsync).toHaveBeenCalled();
    expect(decideAsync.mock.calls.every((c) => c[4] !== undefined)).toBe(true);
    decideAsync.mockRestore();
    vi.unstubAllGlobals();
  }, 60_000);
});
