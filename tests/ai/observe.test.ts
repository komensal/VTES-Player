/**
 * The game observer (src/ai/observe.ts, task 2.1 of boty-2-liga).
 *
 * What these pin: an observer is a TAP. It sees every decision with exactly
 * what the deciding seat was shown, a record can be replayed to the same
 * decision, and attaching one changes nothing about the game — the batch
 * output is byte-identical with and without it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// Before anything that imports the heuristic: the pre-existing import cycle
// (heuristic -> playstyles -> engine) needs the transport's side first.
import { replay } from "../../src/ui/history.ts";
import { runBatch, runGame, runGameAsync, type GameResult } from "../../src/ai/batch.ts";
import { prefixOf, positionOf, type DecisionRecord, type GameContext, type GameObserver } from "../../src/ai/observe.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { isFaceDown, redactFor, type Agent } from "../../src/engine/agent.ts";
import type { SeatId } from "../../src/engine/index.ts";
import { buildGame, type DeckDef, type GameSetup } from "../../src/ui/decks.ts";

const registry = buildHandlerRegistry();
const cfg = JSON.parse(
  readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8"),
) as { decks: DeckDef[]; maxTurns: number | null };

const setupFor = (seed: number): GameSetup => ({ decks: cfg.decks, seed, maxTurns: 20 });

function agentsFor(seed: number): Record<SeatId, Agent> {
  const out: Record<SeatId, Agent> = {};
  cfg.decks.forEach((d, i) => {
    out[d.seat] = new HeuristicAgent({ seed: seed * 1000 + i });
  });
  return out;
}

/** Keeps what each decision showed, as text, at the moment it was made. */
class Recorder implements GameObserver {
  records: DecisionRecord[] = [];
  maskedAt: string[] = [];
  outcomes = 0;
  ended: GameContext | null = null;
  decision(rec: DecisionRecord): void {
    this.records.push(rec);
    // `masked` shares live objects with the game, so it is read NOW.
    this.maskedAt.push(JSON.stringify(rec.masked));
  }
  outcome(): void {
    this.outcomes++;
  }
  end(context: GameContext): void {
    this.ended = context;
  }
}

describe("the observer sees every decision", () => {
  const seed = 7;
  const setup = setupFor(seed);
  const rec = new Recorder();
  const result = runGame(seed, buildGame(setup), agentsFor(seed), registry, 20000, rec, { seed, setup });

  it("once, before it is applied, with its outcome after", () => {
    expect(result.error).toBeUndefined();
    expect(rec.records.length).toBe(result.decisions);
    expect(rec.outcomes).toBe(result.decisions);
    expect(rec.ended).toEqual({ seed, setup });
    // Command indexes count up from zero, one per decision.
    expect(rec.records.map((r) => r.commandIndex)).toEqual(rec.records.map((_, i) => i));
  });

  it("hands over the seat's MASKED state: another seat's hand is face down, its own is not", () => {
    let ownCards = 0;
    for (const r of rec.records) {
      for (const s of r.masked.seats) {
        if (s.id === r.seat) {
          ownCards += s.hand.length;
          expect(s.hand.every((c) => !isFaceDown(c))).toBe(true);
        } else {
          expect(s.hand.every((c) => isFaceDown(c))).toBe(true);
        }
      }
    }
    // Negative space: the check above must have had hands to look at.
    expect(ownCards).toBeGreaterThan(0);
    // The view and the masked state are the same information.
    for (const r of rec.records.slice(0, 50)) expect(r.view.you).toBe(r.seat);
  });

  it("a record's setup and command prefix replay to the same decision", () => {
    const sampled = rec.records.filter((_, i) => i % 89 === 0);
    expect(sampled.length).toBeGreaterThan(3);
    for (const r of sampled) {
      const pos = positionOf(r);
      expect(pos.setup).toEqual(setup);
      const engine = replay(pos.setup!, prefixOf(pos));
      const dp = engine.decision()!;
      expect(dp.seat).toBe(r.seat);
      expect(dp.seq).toBe(r.decisionSeq);
      expect(dp.options.map((o) => o.id)).toEqual(r.options.map((o) => o.id));
      expect(dp.options.some((o) => o.id === pos.chosen)).toBe(true);
      // …and the seat is shown the same board there.
      expect(JSON.stringify(redactFor(engine.state, r.seat))).toBe(rec.maskedAt[r.commandIndex]);
    }
  });
});

describe("observing changes nothing", () => {
  const batch = (observe: boolean) =>
    runBatch({
      games: 3,
      seed: 11,
      registry,
      buildState: (s) => buildGame(setupFor(s)),
      agents: agentsFor,
      ...(observe ? { observer: new Recorder(), setup: setupFor } : {}),
    });

  it("runBatch output is byte-identical with and without an observer", () => {
    const without = batch(false);
    const withObserver = batch(true);
    expect(JSON.stringify(withObserver)).toBe(JSON.stringify(without));
    // Negative space: they played real games.
    expect(without.results.every((r) => r.decisions > 100)).toBe(true);
  });

  it("an observer that throws is reported beside the result and never touches the game", () => {
    const angry: GameObserver = {
      decision(r) {
        if (r.commandIndex === 30) throw new Error("detector bug");
      },
    };
    const plain = runGame(5, buildGame(setupFor(5)), agentsFor(5), registry);
    const tapped = runGame(5, buildGame(setupFor(5)), agentsFor(5), registry, 20000, angry);
    expect(tapped.observerError).toContain("detector bug");
    const { observerError: _gone, ...rest } = tapped;
    expect(rest).toEqual(plain);
  });
});

describe("the asynchronous twin", () => {
  it("plays exactly the game runGame plays, for synchronous and asynchronous agents alike", async () => {
    const seed = 3;
    const sync = runGame(seed, buildGame(setupFor(seed)), agentsFor(seed), registry);
    const viaAsync = await runGameAsync(seed, buildGame(setupFor(seed)), agentsFor(seed), registry);
    expect(viaAsync).toEqual(sync);

    // An agent that answers through decideAsync, as an LLM bot would.
    let asked = 0;
    const asyncAgents: Record<SeatId, Agent> = {};
    for (const [seat, inner] of Object.entries(agentsFor(seed))) {
      asyncAgents[seat] = {
        decide: (dp, options, view, masked) => inner.decide(dp, options, view, masked),
        decideAsync: async (dp, options, view, _signal, masked) => {
          asked++;
          return inner.decide(dp, options, view, masked);
        },
      };
    }
    const rec = new Recorder();
    const viaAgents = await runGameAsync(seed, buildGame(setupFor(seed)), asyncAgents, registry, 20000, rec);
    expect(viaAgents).toEqual(sync);
    expect(asked).toBeGreaterThan(0);
    expect(rec.records.length).toBe(sync.decisions);
  });

  it("falls back to the agent's own decide when the asynchronous answer fails, and says so", async () => {
    const seed = 3;
    let fallbacks = 0;
    const agents: Record<SeatId, Agent> = {};
    for (const [seat, inner] of Object.entries(agentsFor(seed))) {
      const agent: Agent & { fallbacks: number } = {
        fallbacks: 0,
        decide: (dp, options, view, masked) => {
          // The fallback is what counts itself, as the Ollama bot does.
          if (seat === "Alice" && dp.options.length > 1) {
            agent.fallbacks++;
            fallbacks++;
          }
          return inner.decide(dp, options, view, masked);
        },
        decideAsync: async () => {
          throw new Error("provider down");
        },
      };
      agents[seat] = agent;
    }
    const rec = new Recorder();
    const r = await runGameAsync(seed, buildGame(setupFor(seed)), agents, registry, 20000, rec);
    expect(r.error).toBeUndefined();
    expect(fallbacks).toBeGreaterThan(0);
    const flagged = rec.records.filter((x) => x.fallback);
    expect(flagged.length).toBe(fallbacks);
    expect(flagged.every((x) => x.seat === "Alice")).toBe(true);
    // Negative space: other seats' decisions are not fallbacks.
    expect(rec.records.some((x) => !x.fallback)).toBe(true);
  });
});

describe("a finished result", () => {
  it("has the shape it had before observers existed", () => {
    const r: GameResult = runGame(1, buildGame(setupFor(1)), agentsFor(1), registry);
    expect(Object.keys(r).sort()).toEqual(
      ["decisions", "events", "ousted", "pool", "seed", "turns", "victoryPoints", "winner"].sort(),
    );
  });
});
