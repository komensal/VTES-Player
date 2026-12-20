/**
 * Writes the fixed card traits for a self-play run's vocabulary (openspec siec-wartosci-v2, V4), the file
 * `train_value.py --traits` reads. The generation runner writes it by itself; this is for a manual training.
 *
 *   npx tsx scripts/value/card-traits.mts --run data/value/gen-2/selfplay --out data/value/card-traits.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { traitsForVocabulary } from "../../src/ai/value/card-traits.ts";

const argv = process.argv.slice(2);
const flag = (name: string): string | null => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? (argv[i + 1] ?? null) : null;
};
const run = flag("run");
const out = flag("out");
if (!run || !out) {
  console.error("usage: npx tsx scripts/value/card-traits.mts --run <self-play folder> --out <file>");
  process.exit(2);
}
const vocabulary = (JSON.parse(readFileSync(path.join(run, "run.json"), "utf-8")) as { settings: { vocabulary: number[] } }).settings.vocabulary;
const traits = traitsForVocabulary(vocabulary);
writeFileSync(out, JSON.stringify({ format: "vtes-card-traits-v1", ...traits }));
console.log(`${out}: ${traits.rows.length} rows (${vocabulary.length} cards and 3 specials), ${traits.features.length} features, version ${traits.version}`);
