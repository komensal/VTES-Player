/**
 * THE BENCH, ON PRECONS AND ON MANY PROCESSES (openspec siec-wartosci, D9, tasks 4.1-4.5).
 *
 * A match between two policies over a list of precons: deal d is played on precon
 * `d mod (number of precons)` as a mirror (the same deck in every seat), once per
 * rotation of the seating (src/ai/bench.ts). A deal is the unit of work, and a
 * FIXED SHARD of consecutive deals is the unit a worker is handed, so the records
 * come out the same whichever process played which shard, and are aggregated in
 * deal order: the verdict is identical for any worker count.
 */

import { fork, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playDeal, summarizeGames, formatMatch, type GameRecord, type MatchOptions, type MatchSummary } from "../../src/ai/bench.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import { buildGame, validateDecks, type DeckDef } from "../../src/ui/decks.ts";
import { effectiveWorkers } from "./selfplay-run.ts";
import { policyFromName } from "./policies.ts";
import { dealDifferences, dealStats } from "./sequential.ts";
import { REPO_ROOT } from "./tables.ts";

export interface BenchSettings {
  /** Precon keys "<set>|<name>"; deal d is played on `precons[d % precons.length]`. */
  precons: string[];
  deals: number;
  seed: number;
  seats: number;
  maxTurns: number;
  /** Policy names (scripts/value/policies.ts). */
  challenger: string;
  baseline: string;
  /** Deals per shard. FIXED: part of the scheme, not of the machine. */
  shardDeals: number;
  detectBlunders: boolean;
  /** Table rule `openDecklists`: every seat's deck list is public (openspec siec-wartosci-v2, V3). */
  openDecklists?: boolean;
  /**
   * The first deal played (default 0): the bench plays deals `firstDeal .. firstDeal + deals - 1`. A look of
   * the sequential bench (openspec siec-wartosci-v3, D2) is a bench over its own range, so look 1 is exactly the
   * first deals of a fixed bench, and a look that was killed is played again over the same deals.
   */
  firstDeal?: number;
  /**
   * Mixed tables (docs/value-search-bot-design.md §12.2): every deal seats `seats` DIFFERENT precons, drawn
   * from `precons` by the deal's seed, instead of one precon mirrored at every seat. The rotation still moves
   * the policies over the seats with the decks held still, so each policy plays every deck of the deal. Mirror
   * tables overweight contests (12 a game) and stall (23% to the turn cap); real tables are mixed.
   * The per-precon split of the report has no meaning here.
   */
  mixedDecks?: boolean;
}

export const DEFAULT_SHARD_DEALS = 2;

export function benchSettings(partial: Partial<BenchSettings> & Pick<BenchSettings, "precons" | "challenger" | "baseline">): BenchSettings {
  return { deals: 40, seed: 1, seats: 5, maxTurns: 60, shardDeals: DEFAULT_SHARD_DEALS, detectBlunders: false, ...partial };
}

export const SEAT_NAMES = (n: number): string[] => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

/** The precon keys of the promotion set (config/promotion-precons.json). */
export function promotionSet(file = path.join(REPO_ROOT, "config", "promotion-precons.json")): { precons: string[]; minDeals: number } {
  const j = JSON.parse(readFileSync(file, "utf-8")) as { precons: string[]; minDeals: number };
  return { precons: j.precons, minDeals: j.minDeals };
}

function preconOf(key: string): { set: string; name: string } {
  const i = key.indexOf("|");
  const found = supportedPrecons().filter((p) => p.playable).find((p) => p.set === key.slice(0, i) && p.name === key.slice(i + 1));
  if (!found) throw new Error(`no playable precon "${key}"`);
  return found;
}

/** The match options of a bench, built the same way in every process. */
export function matchOptions(s: BenchSettings): MatchOptions {
  const seats = SEAT_NAMES(s.seats);
  const decksOf: DeckDef[][] = s.precons.map((key) => {
    const p = preconOf(key);
    const decks = seats.map((seat) => preconDeck(p.set, p.name, seat));
    if (decks.some((d) => d === null)) throw new Error(`could not build the precon deck "${key}"`);
    const list = decks as DeckDef[];
    const check = validateDecks(list);
    if (!check.ok) throw new Error(`the mirror decks of "${key}" are not legal: ${check.illegalDecks.join("; ")}`);
    return list;
  });
  return {
    policies: [policyFromName(s.challenger), policyFromName(s.baseline)],
    seats,
    deals: s.deals,
    seed: s.seed,
    registry: buildHandlerRegistry(),
    detectBlunders: s.detectBlunders,
    // The game seed is `seed + deal`, so the deal (and with it the precon) is read back off the seed.
    buildState: (seed) =>
      buildGame({
        decks: s.mixedDecks ? mixedTable(decksOf, seed, seats.length) : decksOf[(seed - s.seed) % decksOf.length]!,
        seed,
        maxTurns: s.maxTurns,
        ...(s.openDecklists ? { openDecklists: true } : {}),
      }),
  };
}

/**
 * The decks of one mixed table: `n` different precons chosen by `seed` (a seeded Fisher–Yates over the precon
 * indices), seat i getting precon perm[i]'s deck built for seat i. A pure function of the seed, so every worker
 * and every rotation of a deal sees the same table.
 */
export function mixedTable<T>(decksOf: T[][], seed: number, n: number): T[] {
  if (decksOf.length < n) throw new Error(`mixed tables need at least ${n} precons, got ${decksOf.length}`);
  let a = seed >>> 0 || 1;
  const next = (): number => {
    // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const idx = decksOf.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx.slice(0, n).map((k, seat) => decksOf[k]![seat]!);
}

export const benchShardCount = (s: BenchSettings): number => Math.ceil(s.deals / s.shardDeals);

/** The records of one shard, in deal then rotation order. */
export function playBenchShard(opts: MatchOptions, s: BenchSettings, shard: number): GameRecord[] {
  const out: GameRecord[] = [];
  const first = s.firstDeal ?? 0;
  for (let d = shard * s.shardDeals; d < Math.min(s.deals, (shard + 1) * s.shardDeals); d++) out.push(...playDeal(opts, first + d));
  return out;
}

export interface BenchResult {
  settings: BenchSettings;
  names: [string, string];
  overall: MatchSummary;
  perPrecon: Array<{ precon: string; deals: number; summary: MatchSummary }>;
  records: GameRecord[];
  workers: number;
  seconds: number;
}

/** Score all the records of a bench: overall and per precon (in the order the precons were given). */
export function scoreBench(s: BenchSettings, names: [string, string], records: GameRecord[]): Pick<BenchResult, "overall" | "perPrecon"> {
  const seats = SEAT_NAMES(s.seats);
  return {
    overall: summarizeGames(records, names, seats),
    perPrecon: s.precons.map((precon, k) => ({
      precon,
      deals: new Set(records.filter((r) => r.deal % s.precons.length === k).map((r) => r.deal)).size,
      summary: summarizeGames(records.filter((r) => r.deal % s.precons.length === k), names, seats),
    })),
  };
}

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), "bench-worker.mts");

export interface BenchRunOptions {
  workers: number;
  /** Called after each shard with (shards done, shards planned). */
  onProgress?: (done: number, total: number) => void;
}

export async function runBench(s: BenchSettings, run: BenchRunOptions): Promise<BenchResult> {
  const started = Date.now();
  const total = benchShardCount(s);
  const results: Array<GameRecord[] | undefined> = Array.from({ length: total }, () => undefined);
  let done = 0;
  let workers = 0;
  if (run.workers <= 0) {
    const opts = matchOptions(s);
    for (let i = 0; i < total; i++) {
      results[i] = playBenchShard(opts, s, i);
      done++;
      run.onProgress?.(done, total);
    }
  } else {
    workers = effectiveWorkers(run.workers, total).workers;
    await new Promise<void>((resolve, reject) => {
      const children: ChildProcess[] = [];
      let next = 0;
      let failed = false;
      const stop = (): void => {
        for (const c of children) if (c.connected) c.kill();
      };
      const feed = (c: ChildProcess): void => {
        if (next < total) c.send({ type: "shard", shard: next++ });
        else if (c.connected) c.send({ type: "exit" });
      };
      for (let w = 0; w < workers; w++) {
        const c = fork(WORKER, [], { execArgv: ["--import", "tsx"], stdio: ["ignore", "inherit", "inherit", "ipc"] });
        children.push(c);
        c.on("message", (m: { type: string; shard?: number; records?: GameRecord[]; message?: string }) => {
          if (m.type === "ready") feed(c);
          else if (m.type === "done") {
            results[m.shard!] = m.records!;
            done++;
            run.onProgress?.(done, total);
            feed(c);
          } else if (m.type === "error" && !failed) {
            failed = true;
            stop();
            reject(new Error(m.message));
          }
        });
        c.on("exit", () => {
          if (!failed && children.every((x) => x.exitCode !== null || x.killed) && done >= total) resolve();
        });
        c.on("error", (e) => {
          failed = true;
          stop();
          reject(e);
        });
        c.send({ type: "init", settings: s });
      }
    });
  }
  const records = results.flatMap((r) => r ?? []);
  const names: [string, string] = [policyFromName(s.challenger).name, policyFromName(s.baseline).name];
  return { settings: s, names, ...scoreBench(s, names, records), records, workers, seconds: (Date.now() - started) / 1000 };
}

/** The verdict of one summary in plain words, naming the policies. */
export function verdictOf(m: MatchSummary): string {
  const [a, b] = m.policies;
  if (!m.significant) return `no difference proven (gap ${m.difference.toFixed(3)} VP, margin ${m.margin.toFixed(3)})`;
  return `${m.difference > 0 ? a.name : b.name} is ahead by ${Math.abs(m.difference).toFixed(3)} VP (margin ${m.margin.toFixed(3)})`;
}

/**
 * The verdict with the DEAL as the unit (2026-12-28 review): every rotation of a deal plays the same decks and
 * seeds, so a deal's mean difference cancels which decks and seats the challenger drew. The per-game margin
 * above treats those five games as independent and is far wider on mixed tables.
 */
export function perDealLine(records: readonly GameRecord[], names: readonly [string, string]): string {
  const ok = records.filter((r) => r.error === null);
  const { mean, se } = dealStats(dealDifferences(ok));
  const n = new Set(ok.map((r) => r.deal)).size;
  const margin = 1.96 * se;
  const verdict = Math.abs(mean) > margin ? `${mean > 0 ? names[0] : names[1]} is ahead by ${Math.abs(mean).toFixed(3)} VP` : `no difference proven (gap ${mean.toFixed(3)} VP)`;
  return `per deal (${n} deals): ${verdict}, margin ${margin.toFixed(3)}`;
}

export function formatBench(r: BenchResult): string {
  const seats = SEAT_NAMES(r.settings.seats);
  const lines = [
    `bench: ${r.names[0]} against ${r.names[1]}; ${r.settings.deals} deals x ${r.settings.seats} rotations = ${r.records.length} games on ${r.settings.precons.length} precon(s)`,
    ...r.settings.precons.map((p) => `  precon ${p}`),
    "",
    formatMatch(r.overall, seats),
    perDealLine(r.records, r.names),
  ];
  if (r.perPrecon.length > 1) {
    lines.push("", "per precon:");
    for (const p of r.perPrecon) lines.push(`  ${p.precon}: ${p.deals} deals, ${verdictOf(p.summary)}`);
  }
  return lines.join("\n");
}
