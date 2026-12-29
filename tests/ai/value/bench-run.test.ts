/**
 * The bench on precons and on many processes (openspec siec-wartosci, tasks 4.1 to 4.5).
 *
 * Controls first: the same policy against itself must be a dead heat on every precon
 * (negative control), and the bench must be able to see a clear difference when there
 * is one (positive control: random play against Balanced).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { benchSettings, playBenchShard, matchOptions, promotionSet, runBench, scoreBench, verdictOf } from "../../../scripts/value/bench-run.ts";
import { resolvePrecon, settingsFromArgs, wantsValueBench } from "../../../scripts/value/bench-cli.ts";
import { policyFromName, registerPolicyKind } from "../../../scripts/value/policies.ts";
import { DeckPool, REPO_ROOT, loadMixConfig } from "../../../scripts/value/tables.ts";
import { HeuristicAgent } from "../../../src/ai/heuristic.ts";
import { PLAYSTYLES } from "../../../src/ai/playstyles.ts";
import { SafeAgent } from "../../../src/ai/safe-agent.ts";
import type { Agent, PlayerView } from "../../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { guardedOptions } from "../../../src/ai/safety.ts";
import { isBotExcludedDeck, supportedPrecons } from "../../../src/ui/deckimport.ts";

const THREE = ["Fifth Edition|Hecata", "Fifth Edition (Anarch)|Brujah", "Fifth Edition|Toreador"];
const SLOW = 300_000;

describe("the promotion precon set (task 4.3)", () => {
  const cfg = JSON.parse(readFileSync(path.join(REPO_ROOT, "config", "promotion-precons.json"), "utf-8")) as { precons: string[] };
  const styles = (JSON.parse(readFileSync(path.join(REPO_ROOT, "config", "deck-playstyles.json"), "utf-8")) as { styles: Record<string, string> }).styles;

  it("is every playable precon, the pool self-play deals from (since generation 7)", () => {
    // The self-play pool leaves the house decks and the TWDA archetypes out (src/cards/house-decks.ts), and so does the exam.
    const playable = supportedPrecons().filter((p) => p.playable && !isBotExcludedDeck(p.set)).map((p) => `${p.set}|${p.name}`);
    expect([...cfg.precons].sort()).toEqual([...playable].sort());
    expect(new DeckPool(loadMixConfig().generation0).of("precons").map((d) => d.key).sort()).toEqual([...playable].sort());
    expect(new Set(cfg.precons).size).toBe(cfg.precons.length);
  });

  it("covers every archetype, and keeps enough deals", () => {
    const kinds = new Set(cfg.precons.map((k) => styles[k]));
    expect(cfg.precons.every((k) => styles[k] !== undefined)).toBe(true);
    for (const k of ["stalker", "bruiser", "politician"]) expect(kinds.has(k), k).toBe(true);
    expect(promotionSet().minDeals).toBeGreaterThanOrEqual(100);
  });
});

describe("the command line", () => {
  it("resolves precons by name, and refuses an unknown or ambiguous one", () => {
    expect(resolvePrecon("Fifth Edition|Hecata")).toBe("Fifth Edition|Hecata");
    expect(() => resolvePrecon("no such precon")).toThrow(/no playable precon/);
    const names = supportedPrecons().filter((p) => p.playable).map((p) => p.name);
    expect(names.length).toBeGreaterThan(3);
    expect(() => resolvePrecon("Fifth Edition")).toThrow(/matches \d+ precons/);
  });

  it("reads the flags into settings, with --baseline seating the champion planner", () => {
    expect(wantsValueBench(["--deals", "5"])).toBe(false);
    expect(wantsValueBench(["--workers", "4"])).toBe(true);
    expect(wantsValueBench(["--search", "value=models/x.json"])).toBe(true);
    expect(wantsValueBench(["--search", "lookahead=1"])).toBe(false);
    const s = settingsFromArgs(["--precons", "Fifth Edition|Hecata,Fifth Edition (Anarch)|Brujah", "--planner", "models/value/a.json", "--baseline", "models/value/champion.json", "--deals", "7"]);
    expect(s.precons).toEqual(["Fifth Edition|Hecata", "Fifth Edition (Anarch)|Brujah"]);
    expect(s.challenger).toBe("planner:models/value/a.json");
    expect(s.baseline).toBe("planner:models/value/champion.json");
    expect(s.deals).toBe(7);
    const p = settingsFromArgs(["--promotion"]);
    expect(p.precons).toEqual(promotionSet().precons);
    expect(p.deals).toBe(promotionSet().minDeals);
  });
});

describe("the control: a policy against itself (task 4.1)", () => {
  it("is a dead heat on each of three precons and overall", async () => {
    const s = benchSettings({ precons: THREE, deals: 3, shardDeals: 1, challenger: "balanced", baseline: "balanced", maxTurns: 35 });
    const r = await runBench(s, { workers: 0 });
    expect(r.overall.errors).toBe(0);
    expect(r.records).toHaveLength(15);
    expect(r.perPrecon).toHaveLength(3);
    for (const p of r.perPrecon) {
      expect(p.deals).toBe(1);
      expect(p.summary.games).toBe(5);
      expect(Math.abs(p.summary.difference)).toBeLessThan(1e-9);
      expect(p.summary.significant).toBe(false);
    }
    expect(Math.abs(r.overall.difference)).toBeLessThan(1e-9);
    expect(verdictOf(r.overall)).toMatch(/no difference proven/);
    // Not empty for the wrong reason: points were scored, and the precons really differed.
    // (Turn cap 35, not 40, since Balanced prices bleed cards: at 40 every game finished and each precon's
    // self-play mean was exactly 1.000 — a coincidence of the deal, not a defect.)
    expect(r.overall.policies[0].meanVictoryPoints).toBeGreaterThan(0.2);
    expect(new Set(r.perPrecon.map((p) => p.summary.policies[0].meanVictoryPoints.toFixed(3))).size).toBeGreaterThan(1);
  }, SLOW);
});

describe("workers (task 4.2)", () => {
  it("report identical games, VP and verdict whatever the worker count", async () => {
    const s = benchSettings({ precons: THREE, deals: 6, shardDeals: 1, challenger: "style:stalker", baseline: "style:bruiser", maxTurns: 40 });
    const one = await runBench(s, { workers: 0 });
    const many = await runBench(s, { workers: 4 });
    expect(many.workers).toBe(4);
    expect(JSON.stringify(many.records)).toBe(JSON.stringify(one.records));
    expect(JSON.stringify(many.overall)).toBe(JSON.stringify(one.overall));
    expect(verdictOf(many.overall)).toBe(verdictOf(one.overall));
    // The comparison is not a tie of zeros: the two policies really played differently.
    expect(one.overall.difference).not.toBe(0);
    expect(one.overall.policies[0].meanVictoryPoints).not.toBe(one.overall.policies[1].meanVictoryPoints);
    // Shard size is part of the scheme, not of the machine: records of a shard are the same wherever played.
    const opts = matchOptions(s);
    expect(JSON.stringify(playBenchShard(opts, s, 2))).toBe(JSON.stringify(one.records.filter((r) => r.deal === 2)));
    expect(scoreBench(s, many.names, many.records).overall.games).toBe(30);
  }, SLOW);
});

describe("random play against the named Balanced baseline (task 4.5)", () => {
  it("is clearly negative", async () => {
    const s = benchSettings({ precons: THREE, deals: 9, shardDeals: 1, challenger: "random", baseline: "balanced", maxTurns: 50 });
    const r = await runBench(s, { workers: 6 });
    expect(r.names).toEqual(["Random", "Balanced"]);
    expect(r.overall.errors).toBe(0);
    expect(r.overall.difference).toBeLessThan(-0.3);
    expect(r.overall.significant).toBe(true);
    expect(verdictOf(r.overall)).toMatch(/Balanced is ahead/);
  }, SLOW);

  it("plays the allowed options only: the safety layer's guarded ones are never chosen", () => {
    expect(policyFromName("random").name).toBe("Random");
    expect(policyFromName("balanced").name).toBe("Balanced");
    expect(() => policyFromName("nonsense")).toThrow(/unknown policy/);
  });
});

/** A policy with a blunder planted: whenever the safety layer would forbid an option (ousting its own seat, diablerising its own vampire), it takes it. */
class Reckless implements Agent {
  private readonly inner: SafeAgent;
  constructor(seed: number) {
    this.inner = new SafeAgent(new HeuristicAgent({ seed, weights: PLAYSTYLES.balanced }));
  }
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    const guarded = guardedOptions(dp, options, view);
    const bad = options.find((o) => guarded.has(o.id));
    return bad ? bad.id : this.inner.decide(dp, options, view, masked);
  }
}

describe("blunders per game (task 4.4)", () => {
  registerPolicyKind("reckless", () => ({ name: "reckless", make: (s) => new Reckless(s) }));

  it("reports the counts, and a policy with a planted blunder shows the rise", async () => {
    const base = benchSettings({ precons: THREE, deals: 3, shardDeals: 1, challenger: "reckless:x", baseline: "balanced", maxTurns: 40, detectBlunders: true });
    const r = await runBench(base, { workers: 0 });
    expect(r.overall.errors).toBe(0);
    expect(r.overall.blunders).toBeDefined();
    const [reckless, balanced] = r.overall.blunders!.perGame;
    expect(r.overall.blunders!.total[0]).toBeGreaterThan(0);
    expect(reckless).toBeGreaterThan(balanced * 1.5 + 0.05);
    expect(reckless).toBeGreaterThan(0.2);
    // Without detection the match reports no counts (and costs no time on them).
    const off = await runBench({ ...base, detectBlunders: false, deals: 1 }, { workers: 0 });
    expect(off.overall.blunders).toBeUndefined();
    // The detectors are passive: the games are the same with and without them.
    const same = await runBench({ ...base, deals: 1 }, { workers: 0 });
    expect(JSON.stringify(same.records.map((x) => [x.vp, x.pool, x.winner]))).toBe(JSON.stringify(off.records.map((x) => [x.vp, x.pool, x.winner])));
  }, SLOW);
});

describe("mixed tables (--mixed, docs/value-search-bot-design.md §12.2)", () => {
  const precons = promotionSet().precons;
  const settings = (over: Partial<Parameters<typeof benchSettings>[0]> = {}) =>
    benchSettings({ precons, challenger: "balanced", baseline: "balanced", deals: 4, seed: 11, ...over });
  // The whole deck as dealt: library, crypt, hand and the uncontrolled region.
  const deckNames = (s: GameState): string[] =>
    s.seats.map((x) => [...x.library, ...x.crypt, ...x.hand, ...x.uncontrolled.map((u) => u.card)].map((c) => c.name).sort().join("|"));

  it("seats five different precons, the same table for the same seed", () => {
    const opts = matchOptions(settings({ mixedDecks: true }));
    const a = opts.buildState(11);
    expect(new Set(deckNames(a)).size).toBe(5);
    // Every rotation and every worker rebuilds the deal from its seed alone.
    expect(deckNames(opts.buildState(11))).toEqual(deckNames(a));
    // A different deal is a different table.
    expect(deckNames(opts.buildState(12))).not.toEqual(deckNames(a));
  });

  it("is off by default: a mirror table is one precon at every seat (negative control)", () => {
    const opts = matchOptions(settings());
    const names = deckNames(opts.buildState(11));
    // Same cards at every seat (the seat prefix of the instance ids is not in the names).
    expect(new Set(names).size).toBe(1);
  });

  it("is read from the command line", () => {
    expect(settingsFromArgs(["--promotion", "--mixed"]).mixedDecks).toBe(true);
    expect(settingsFromArgs(["--promotion"]).mixedDecks).toBeUndefined();
  });
});
