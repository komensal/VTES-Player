/**
 * The blunder report (docs/ai-blunder-detection-design.md §5, §6).
 *
 * MASS GAMES — bot against bot, every kind through every seat:
 *
 *   npm run bots:report                                    -- 40 games, the four heuristic kinds
 *   npm run bots:report -- --games 200 --seed 7 --kinds balanced,bruiser,turtle,politician
 *   npm run bots:report -- --decks config/playtest-decks.json --seats 3
 *   npm run bots:report -- --kinds balanced,trained,neural --trained trained.json --neural neural.json
 *   npm run bots:report -- --bare --samples 5 --json hits.json
 *
 * ONE GAME YOU PLAYED — the log the dev server wrote to logs/:
 *
 *   npm run bots:report -- --log logs/2026-12-13-12-00-00-vtes-ab12.log
 *   npm run bots:report -- --log logs/<file> --include-human
 *
 * It is a script, not part of the AI, because it reaches into the deck
 * builder for a real table, which the engine must not do (principle 1).
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatReport, runBlunderReport } from "../src/ai/blunder-report.ts";
import { HEURISTIC_KINDS, kindProblem, type BotProfiles } from "../src/ai/bot-kinds.ts";
import { buildHandlerRegistry } from "../src/cards/effects/cards.ts";
import { isBotExcludedDeck, preconDeck, supportedPrecons } from "../src/ui/deckimport.ts";
import { buildGame, validateDecks, type DeckDef } from "../src/ui/decks.ts";
import { formatLogReport, reportOnLog } from "../src/ui/log-report.ts";
import { parseProfileFile } from "../src/ui/profile-file.ts";

function str(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? null : (process.argv[i + 1] ?? null);
}
function num(name: string, fallback: number): number {
  const v = str(name);
  if (v === null) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} is not a number: "${v}"`);
  return n;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

/** Read a profile file the AI Lab's "download profile" wrote (docs §6). */
async function readProfile(file: string, as: "trained" | "neural"): Promise<BotProfiles> {
  try {
    return parseProfileFile(await readFile(path.resolve(process.cwd(), file), "utf-8"), as);
  } catch (e) {
    throw new Error(`could not use --${as} ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function massReport(): Promise<void> {
  const games = num("games", 40);
  const seed = num("seed", 1);
  const seatCount = num("seats", 4);
  const maxTurns = num("max-turns", 60);
  const samples = num("samples", 0);
  const kinds = (str("kinds") ?? "balanced,bruiser,turtle,politician").split(",").map((k) => k.trim()).filter(Boolean);
  const seats = Array.from({ length: seatCount }, (_, i) => String.fromCharCode(65 + i));

  let profiles: BotProfiles = {};
  const trainedFile = str("trained");
  const neuralFile = str("neural");
  if (trainedFile) profiles = { ...profiles, ...(await readProfile(trainedFile, "trained")) };
  if (neuralFile) profiles = { ...profiles, ...(await readProfile(neuralFile, "neural")) };
  for (const k of kinds) {
    const problem = kindProblem(k, profiles);
    if (problem) {
      console.error(problem);
      console.error(`kinds that need no file: ${HEURISTIC_KINDS.join(", ")}`);
      process.exit(1);
    }
  }

  // The decks of each deal. `precons` cycles the playable preconstructed
  // decks through the table, so a run covers many cards; a file plays the
  // same table every deal, which is what the playtest decks are for.
  const wantDecks = str("decks") ?? "precons";
  let decksFor: (deal: number, seats: string[]) => DeckDef[];
  let decksLabel: string;
  if (wantDecks === "precons") {
    const playable = supportedPrecons().filter((p) => p.playable && !isBotExcludedDeck(p.set));
    decksFor = (deal, ids) =>
      ids.map((seat, i) => {
        const p = playable[(deal * ids.length + i) % playable.length]!;
        return preconDeck(p.set, p.name, seat)!;
      });
    decksLabel = `precons (${playable.length} playable decks cycled)`;
  } else {
    const cfgPath = path.resolve(process.cwd(), wantDecks);
    const config = JSON.parse(await readFile(cfgPath, "utf-8")) as { decks: DeckDef[] };
    if (config.decks.length < seatCount) throw new Error(`${wantDecks} has only ${config.decks.length} decks`);
    const decks = config.decks.slice(0, seatCount);
    const check = validateDecks(decks);
    if (!check.ok) throw new Error(`the decks in ${wantDecks} are not legal; not measuring`);
    decksFor = (_deal, ids) => decks.map((d, i) => ({ ...d, seat: ids[i]! }) as DeckDef);
    decksLabel = path.basename(cfgPath);
  }

  const started = Date.now();
  const result = await runBlunderReport({
    games,
    seed,
    seats,
    kinds,
    decksFor,
    decksLabel,
    registry: buildHandlerRegistry(),
    buildState: buildGame,
    maxTurns,
    profiles,
    bare: flag("bare") || flag("raw"),
    samples,
  });
  console.log(formatReport(result, { samples }));
  const jsonFile = str("json");
  if (jsonFile) {
    await writeFile(jsonFile, JSON.stringify({ config: result.config, rows: result.rows, defects: result.defects, hits: result.hits }, null, 1));
    console.log(`\nwrote ${result.hits.length} hits to ${jsonFile}`);
  }
  console.log(`\n${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (result.errors.length > 0) process.exit(1);
}

async function logReport(file: string): Promise<void> {
  const text = await readFile(path.resolve(process.cwd(), file), "utf-8");
  const report = reportOnLog(text, {
    registry: buildHandlerRegistry(),
    buildState: buildGame,
    includeHuman: flag("include-human"),
  });
  console.log(formatLogReport(report));
}

const logFile = str("log");
(logFile ? logReport(logFile) : massReport()).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
