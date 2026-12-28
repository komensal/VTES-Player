/**
 * WHERE THE BOT LOSES ITS GAMES (docs/value-search-bot-design.md §12).
 *
 *   npx tsx scripts/value/loss-review.mts --deals 10 --first 0 --out reports/value/loss-review/part-0.jsonl
 *
 * Plays promotion-set deals with the live bot in every seat (default
 * `value-search:models/value/search.json,replies=model`) and writes one JSON
 * line per game: every decision (seat, window, chosen option), every event,
 * the blunder detectors' hits, the final VP, and — at the start of every
 * turn — the value network's estimate of each standing seat's VP, read from
 * that seat's own masked view (redactFor: no hidden information).
 *
 * Read with scripts/value/loss-review-report.mts. Nothing here changes how the
 * games are played: the observer only reads.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { runGame } from "../../src/ai/batch.ts";
import { BlunderObserver } from "../../src/ai/blunder-observer.ts";
import type { GameObserver } from "../../src/ai/observe.ts";
import type { Agent } from "../../src/engine/agent.ts";
import { predatorOf, preyOf } from "../../src/engine/derived.ts";
import { redactFor } from "../../src/engine/index.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { benchSettings, matchOptions, promotionSet } from "./bench-run.ts";
import { modelOf, policyFromName } from "./policies.ts";

const arg = (n: string, d: string): string => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const policyName = arg("policy", "value-search:models/value/search.json,replies=model");
const modelFile = arg("model", "models/value/search.json");
const deals = Number(arg("deals", "10"));
const first = Number(arg("first", "0"));
const seed = Number(arg("seed", "20261228"));
const out = path.resolve(arg("out", "reports/value/loss-review/part-0.jsonl"));
mkdirSync(path.dirname(out), { recursive: true });

const settings = benchSettings({ precons: promotionSet().precons, challenger: policyName, baseline: policyName, deals: first + deals, seed });
const opts = matchOptions(settings);
const policy = policyFromName(policyName);
const model = modelOf(modelFile);

interface Estimate {
  turn: number;
  /** Whose turn is starting. */
  seat: SeatId;
  /** Estimated final VP per standing seat, each from its own view. */
  est: Record<SeatId, number>;
  prey: Record<SeatId, SeatId>;
  predator: Record<SeatId, SeatId>;
  pool: Record<SeatId, number>;
}

const turnOf = (s: Readonly<GameState>): number => {
  const f = s.frames.find((x) => x.kind === "turn");
  return f && f.kind === "turn" ? f.turnNumber : 0;
};

for (let d = first; d < first + deals; d++) {
  const gameSeed = seed + d;
  const t0 = Date.now();
  const state = opts.buildState(gameSeed);
  const agents: Record<SeatId, Agent> = {};
  opts.seats.forEach((id, i) => (agents[id] = policy.make(gameSeed * 1000 + i)));
  const blunders = new BlunderObserver({ registry: opts.registry });
  const decisions: unknown[] = [];
  const estimates: Estimate[] = [];
  let events: unknown[] = [];
  const estimate = (s: Readonly<GameState>, seat: SeatId): void => {
    const live = s.seats.filter((x) => !x.ousted);
    const e: Estimate = { turn: turnOf(s), seat, est: {}, prey: {}, predator: {}, pool: {} };
    for (const x of live) {
      e.est[x.id] = model.evaluate(redactFor(s as GameState, x.id), x.id).vp;
      e.prey[x.id] = preyOf(s as GameState, x.id);
      e.predator[x.id] = predatorOf(s as GameState, x.id);
      e.pool[x.id] = x.pool;
    }
    estimates.push(e);
  };
  const observer: GameObserver = {
    decision(rec) {
      blunders.decision?.(rec);
      const o = rec.options.find((x) => x.id === rec.chosen);
      decisions.push({
        q: rec.decisionSeq,
        e: rec.eventIndex,
        s: rec.seat,
        t: turnOf(rec.masked),
        w: rec.dp.window,
        c: rec.chosen,
        k: o?.kind ?? "?",
        n: o && "name" in o ? (o as { name?: string }).name : undefined,
        l: o?.label,
        o: rec.options.length,
        // A block was on offer (to read "did not block" without the options).
        b: rec.options.some((x) => x.kind === "declareBlock") ? 1 : 0,
      });
    },
    outcome(rec) {
      blunders.outcome?.(rec);
      for (const ev of rec.events) if (ev.type === "TurnBegan") estimate(rec.state, (ev as { seat: SeatId }).seat);
    },
    end(ctx, s) {
      blunders.end?.(ctx, s);
      events = [...s.eventLog];
    },
  };
  const result = runGame(gameSeed, state, agents, opts.registry, undefined, observer);
  const line = {
    deal: d,
    seed: gameSeed,
    precon: settings.precons[(gameSeed - seed) % settings.precons.length],
    seats: opts.seats,
    vp: result.victoryPoints,
    pool: result.pool,
    winner: result.winner,
    ousted: result.ousted,
    error: result.error ?? null,
    turns: estimates.length,
    estimates,
    decisions,
    events,
    blunders: blunders.blunders.filter((h) => !h.fallback).map((h) => ({ kind: h.kind, severity: h.severity, seat: h.seat, turn: h.turn, message: h.message, chosen: h.chosenLabel })),
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  appendFileSync(out, JSON.stringify(line) + "\n");
  console.log(`deal ${d}: ${line.precon} — winner ${line.winner ?? "none"}, ${line.turns} turns, ${line.seconds} s`);
}
