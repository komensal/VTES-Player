/**
 * The parity fixture of the value network (openspec siec-wartosci, task 3.4).
 *
 *   npx tsx scripts/make-value-fixture.mts           -> writes tests/fixtures/value/positions.json
 *   python scripts/train_value.py make-fixture --positions tests/fixtures/value/positions.json \
 *          --out tests/fixtures/value/model.json --expected tests/fixtures/value/expected.json
 *
 * The positions are encoded from real seeded games with a vocabulary of just the cards that
 * appear in them, so the committed model stays small. The model has random weights: it is
 * there to prove that Python and TypeScript compute the same function, not to play well.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { GameState } from "../src/engine/state.ts";
import { VtesEngine } from "../src/engine/engine.ts";
import { redactFor, viewFor } from "../src/engine/agent.ts";
import { encodePosition, encodingLayout, type EncodingVersion } from "../src/ai/value/encode.ts";
import { registryCardList, registryVocabulary, vocabularyForIds } from "../src/ai/value/registry-vocab.ts";
import { agentsFor, table, SEATS5, registry } from "../tests/ai/value/helpers.ts";
import { REPO_ROOT } from "./value/tables.ts";

// --encoding 2 writes positions-v2.json (docs/value-encoding-v2-design.md §2); the default stays version 1.
const ix = process.argv.indexOf("--encoding");
const version = (ix >= 0 && process.argv[ix + 1] === "2" ? 2 : 1) as EncodingVersion;
const width = encodingLayout(version).entityWidth;
const full = registryVocabulary();
const names = new Map(registryCardList().map((c) => [c.name, c.id]));
const snaps: Array<{ state: GameState; seat: string }> = [];
for (const seed of [3, 11]) {
  const engine = new VtesEngine(table(seed), registry);
  const agents = agentsFor(seed);
  let n = 0;
  for (let dp = engine.decision(); dp; dp = engine.decision(), n++) {
    if (n % 90 === 0 && n > 0) for (const seat of SEATS5) if (snaps.length < 36) snaps.push({ state: structuredClone(engine.state), seat });
    engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
  }
}
const used = new Set<number>();
for (const s of snaps) {
  const e = encodePosition(redactFor(s.state, s.seat), s.seat, full, version);
  for (let i = 0; i < e.entities.length; i += width) for (const k of [1, 2, 3, 4, 5, 6, 7]) {
    const idx = e.entities[i + k]!;
    if (idx >= 3) used.add(full.ids[idx - 3]!);
  }
}
const ids = [...used].sort((a, b) => a - b);
const small = vocabularyForIds(ids);
const positions = snaps.map((s) => encodePosition(redactFor(s.state, s.seat), s.seat, small, version));
void names;
const dir = path.join(REPO_ROOT, "tests", "fixtures", "value");
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, version === 1 ? "positions.json" : "positions-v2.json"), JSON.stringify({ vocabulary: ids, positions }));
console.log(`${positions.length} positions, ${ids.length} cards, ${small.unknownCount} unknown uses`);
