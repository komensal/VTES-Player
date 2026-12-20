/**
 * The value-network flags of `npm run bench` (openspec siec-wartosci, D9).
 *
 *   npm run bench -- --precons "Hecata,Brujah" --deals 20 --workers 8
 *   npm run bench -- --promotion --challenger planner:models/value/gen-1.json --baseline models/value/champion.json
 *   npm run bench -- --challenger random --vs balanced --deals 100
 *   npm run bench -- --detect                  (count blunders per policy)
 *   npm run bench -- ... --open-decklists      (table rule: every deck list is public)
 *
 * `--challenger` and `--vs` name policies (scripts/value/policies.ts); `--planner <model>` is
 * `--challenger planner:<model>`, `--search value=<model>` is the value-search challenger, and
 * `--baseline <model>` seats the champion planner as the comparison side (`--vs planner:<model>`).
 * `aibench.mts` hands over to this module when any of these flags is present.
 */

import { writeFileSync } from "node:fs";
import { supportedPrecons } from "../../src/ui/deckimport.ts";
import { benchSettings, formatBench, promotionSet, runBench, type BenchSettings } from "./bench-run.ts";

const FLAGS = ["--precons", "--workers", "--promotion", "--challenger", "--vs", "--planner", "--baseline", "--detect", "--json"];

/** True when the command line asks for the value-network bench. */
export function wantsValueBench(argv: readonly string[]): boolean {
  return FLAGS.some((f) => argv.includes(f)) || (argv.includes("--search") && argv[argv.indexOf("--search") + 1]?.startsWith("value=") === true);
}

function flag(argv: readonly string[], name: string): string | null {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? null : (argv[i + 1] ?? null);
}

/** `Hecata` or `Fifth Edition|Hecata` to the one playable precon key it names. */
export function resolvePrecon(text: string): string {
  const all = supportedPrecons().filter((p) => p.playable).map((p) => `${p.set}|${p.name}`);
  const t = text.trim().toLowerCase();
  const exact = all.filter((k) => k.toLowerCase() === t);
  if (exact.length === 1) return exact[0]!;
  const some = all.filter((k) => k.toLowerCase().includes(t));
  if (some.length === 1) return some[0]!;
  throw new Error(some.length === 0 ? `no playable precon matches "${text}"` : `"${text}" matches ${some.length} precons (${some.slice(0, 4).join("; ")} ...): name the set too, e.g. "Fifth Edition|${text}"`);
}

/** The bench settings a command line asks for. Throws a plain message for a bad one. */
export function settingsFromArgs(argv: readonly string[]): BenchSettings {
  const num = (name: string, fallback: number): number => {
    const v = flag(argv, name);
    if (v === null) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`--${name} needs a number, got "${v}"`);
    return n;
  };
  let precons: string[];
  const list = flag(argv, "precons");
  if (argv.includes("--promotion")) precons = promotionSet().precons;
  else if (list !== null) precons = list.split(",").filter((x) => x.trim() !== "").map(resolvePrecon);
  else precons = [resolvePrecon("Fifth Edition|Malkavian")];

  let challenger = flag(argv, "challenger") ?? "default";
  const planner = flag(argv, "planner");
  if (planner !== null) challenger = `planner:${planner}`;
  const search = flag(argv, "search");
  if (search !== null && search.startsWith("value=")) challenger = `value-search:${search.slice("value=".length)}`;
  let baseline = flag(argv, "vs") ?? "default";
  const champion = flag(argv, "baseline");
  if (champion !== null) baseline = `planner:${champion}`;

  return benchSettings({
    precons,
    challenger,
    baseline,
    deals: num("deals", argv.includes("--promotion") ? promotionSet().minDeals : 40),
    seed: num("seed", 1),
    seats: num("seats", 5),
    maxTurns: num("max-turns", 60),
    detectBlunders: argv.includes("--detect"),
    ...(argv.includes("--open-decklists") ? { openDecklists: true } : {}),
  });
}

export async function runValueBench(argv: readonly string[]): Promise<number> {
  let settings: BenchSettings;
  try {
    settings = settingsFromArgs(argv);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
  const workers = Number(flag(argv, "workers") ?? 0);
  console.log(`${settings.deals} deals on ${settings.precons.length} precon(s), ${settings.seats} seats, ${workers > 0 ? `${workers} workers` : "one process"}`);
  const t0 = Date.now();
  const result = await runBench(settings, {
    workers,
    onProgress: (done, total) => {
      if (done === total || done % Math.max(1, Math.floor(total / 10)) === 0) console.log(`  shard ${done}/${total}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    },
  });
  console.log();
  console.log(formatBench(result));
  console.log();
  console.log(`${result.seconds.toFixed(1)} s, ${(result.records.length / result.seconds).toFixed(2)} games/s, ${result.workers || 1} worker(s)`);
  const json = flag(argv, "json");
  if (json) writeFileSync(json, JSON.stringify({ settings, names: result.names, overall: result.overall, perPrecon: result.perPrecon }, null, 2));
  return result.overall.errors > 0 ? 1 : 0;
}
