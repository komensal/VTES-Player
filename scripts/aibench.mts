/**
 * Compare two AI policies on a fair table (docs/ai-bench-design.md).
 *
 *   npm run bench                          -- the control: A vs A
 *   npm run bench -- --deals 100
 *   npm run bench -- --weights bleedPrey=12,hunt=3
 *   npm run bench -- --precon "Hecata" --seats 5
 *
 * `--weights` builds the CHALLENGER by overriding those weights on the
 * default policy; with none given, both sides are the default policy and
 * the run is a control that must come out a dead heat.
 *
 * A mirror match: the same precon in every seat, dealt fresh, with the
 * policy assignment rotated through every seat (see src/ai/bench.ts).
 * It is a script rather than part of the AI, because it reaches into the
 * deck builder for a real table and the engine must not (principle 1).
 */

import { formatMatch, runMatch, type PolicySpec } from "../src/ai/bench.ts";
import { DEFAULT_SEARCH_WEIGHTS, SearchAgent, type SearchWeights } from "../src/ai/search.ts";
import { DEFAULT_WEIGHTS, HeuristicAgent, type Weights } from "../src/ai/heuristic.ts";
import { SafeAgent } from "../src/ai/safe-agent.ts";
import { validateIntent, type Intent } from "../src/ai/intent.ts";
import { IntentTactician } from "../src/ai/intent-tactician.ts";
import { PLAYSTYLES, PLAYSTYLES_LIST, isPlaystyle, type Playstyle } from "../src/ai/playstyles.ts";
import { buildHandlerRegistry } from "../src/cards/effects/cards.ts";
import { runValueBench, wantsValueBench } from "./value/bench-cli.ts";
import { preconDeck, supportedPrecons } from "../src/ui/deckimport.ts";
import { buildGame, validateDecks } from "../src/ui/decks.ts";

function num(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : fallback;
}
function str(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? null : (process.argv[i + 1] ?? null);
}

/** `--weights bleedPrey=12,hunt=3` → a partial override, with every name
 *  checked against the real table so a typo is an error rather than a
 *  silently ignored setting.
 *
 *  `effectValue` is a table rather than a number, so one of its families
 *  is named with a dot: `--weights effectValue.bleed=5`. Same check, one
 *  level down — a typo in the family is an error too. */
function parseWeights(spec: string): Partial<Weights> {
  const out: Partial<Weights> = {};
  const effects: Partial<Record<string, number>> = {};
  for (const pair of spec.split(",")) {
    const [k, v] = pair.split("=");
    if (!k || v === undefined) throw new Error(`bad --weights entry: "${pair}"`);
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`weight "${k}" is not a number: "${v}"`);
    if (k.startsWith("effectValue.")) {
      const tag = k.slice("effectValue.".length);
      if (!(tag in DEFAULT_WEIGHTS.effectValue)) {
        const known = Object.keys(DEFAULT_WEIGHTS.effectValue).join(", ");
        throw new Error(`unknown effect family "${tag}"; known: ${known}`);
      }
      effects[tag] = n;
      continue;
    }
    if (!(k in DEFAULT_WEIGHTS)) {
      throw new Error(`unknown weight "${k}"; known: ${Object.keys(DEFAULT_WEIGHTS).join(", ")}`);
    }
    if (typeof DEFAULT_WEIGHTS[k as keyof Weights] !== "number") {
      throw new Error(`weight "${k}" is a table — name one family, e.g. "${k}.bleed=5"`);
    }
    (out as Record<string, number>)[k] = n;
  }
  if (Object.keys(effects).length > 0) {
    out.effectValue = { ...DEFAULT_WEIGHTS.effectValue, ...effects };
  }
  return out;
}

/** `--search lookahead=1,pool=4` → the search agent's value weights. A
 *  bare `--search 1` means "defaults", which is the common case. */
function parseSearchWeights(spec: string): Partial<SearchWeights> {
  const out: Partial<SearchWeights> = {};
  if (spec === "" || spec === "1" || spec === "on") return out;
  for (const pair of spec.split(",")) {
    const [k, v] = pair.split("=");
    if (!k || v === undefined) throw new Error(`bad --search entry: "${pair}"`);
    if (!(k in DEFAULT_SEARCH_WEIGHTS)) {
      const known = Object.keys(DEFAULT_SEARCH_WEIGHTS).join(", ");
      throw new Error(`unknown search weight "${k}"; known: ${known}`);
    }
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`search weight "${k}" is not a number: "${v}"`);
    (out as Record<string, number>)[k] = n;
  }
  return out;
}

/** Hand-written standing intents for the bench: none can name a minion or a card
 *  (they differ in every deal), so they are postures, a pool floor and a block policy. */
const INTENT_PRESETS: Record<string, Intent> = {
  build: { posture: "build", poolFloor: 6, reason: "bench preset" },
  defend: { posture: "defend", poolFloor: 4, blockPolicy: { from: "predator" }, reason: "bench preset" },
  pressure: { posture: "pressure", reason: "bench preset" },
  race: { posture: "race", reason: "bench preset" },
};

/** `--intent defend` or `--intent '{"posture":"race"}'`, validated like a model's answer. */
function parseIntent(spec: string): Intent {
  const raw: unknown = spec.trim().startsWith("{") ? JSON.parse(spec) : INTENT_PRESETS[spec];
  if (raw === undefined) throw new Error(`unknown intent preset "${spec}"; known: ${Object.keys(INTENT_PRESETS).join(", ")}`);
  const { intent, dropped } = validateIntent(raw);
  if (!intent) throw new Error("the intent is not an object");
  if (dropped.length > 0) console.error(`intent: ${dropped.join("; ")}`);
  return intent;
}

function main(): void {
  const deals = num("deals", 40);
  const seed = num("seed", 1);
  const seatCount = num("seats", 4);
  const maxTurns = num("max-turns", 60);
  const wantPrecon = str("precon");
  const weightSpec = str("weights");

  const playable = supportedPrecons().filter((p) => p.playable);
  const precon = wantPrecon
    ? playable.find((p) => p.name.toLowerCase().includes(wantPrecon.toLowerCase()))
    : playable[0];
  if (!precon) {
    console.error(`no playable precon matching "${wantPrecon ?? ""}"`);
    console.error(`available: ${playable.map((p) => p.name).join(", ")}`);
    process.exit(1);
  }

  const seats = Array.from({ length: seatCount }, (_, i) => String.fromCharCode(65 + i));
  const decks = seats.map((s) => preconDeck(precon.set, precon.name, s));
  if (decks.some((d) => d === null)) {
    console.error("could not build the precon deck");
    process.exit(1);
  }
  const deckList = decks as NonNullable<(typeof decks)[number]>[];

  // Refuse to measure against an illegal table — the simulate script's
  // own rule, and it matters more here, since the whole point is that the
  // number means something.
  const check = validateDecks(deckList);
  if (!check.ok) {
    console.error("the mirror decks are not legal; not benchmarking:");
    for (const p of check.illegalDecks) console.error(`  ${p}`);
    process.exit(1);
  }

  // BOTH sides can be overridden, and the second flag is not symmetry for
  // its own sake: the question that actually comes up is "is the new
  // DEFAULT better than the old one", which needs the baseline turned
  // back rather than the challenger turned forward.
  const againstSpec = str("against");
  // `--search` puts the LOOKAHEAD agent in the challenger seat. It is much
  // slower per decision than a policy (it plays every candidate move), so
  // expect to want fewer `--deals` and a wider margin.
  const searchSpec = str("search");
  // `--style stalker` puts a PLAYSTYLE in the challenger seat against the
  // tuned default. The design doc promised a style was one line from
  // being measurable, on the grounds that it is only a weight overlay;
  // this is that line. `--against-style` does the same for the baseline,
  // so two styles can be played off against each other.
  const styleSpec = str("style");
  const againstStyleSpec = str("against-style");
  for (const [flag, value] of [
    ["--style", styleSpec],
    ["--against-style", againstStyleSpec],
  ] as const) {
    if (value !== null && !isPlaystyle(value)) {
      console.error(`${flag}: unknown playstyle "${value}" — expected one of ${PLAYSTYLES_LIST.join(", ")}`);
      process.exit(1);
    }
  }
  // `--safe` puts the challenger behind the shared safety layer. With no
  // other flag it is the SAFETY CONTROL: SafeAgent(heuristic) against the
  // bare heuristic must come out a dead heat, 0.000
  // (docs/ai-safety-guards-design.md §5). The lookahead agent is always
  // wrapped, because nothing else makes it obey the same rules.
  const safeFlag = process.argv.includes("--safe");
  // `--tactician` seats the intent tactician (behind the safety layer) with no
  // intent and the gate off: the EMPTY-INTENT CONTROL, which must come out
  // 0.000 against the bare heuristic (openspec boty-2-liga, task 5.5).
  // `--gate` switches the "changes nothing" gate on; `--intent defend` adopts a
  // hand-written standing intent every turn. `--against-tactician` seats the
  // gate-off tactician as the baseline, so `--gate --against-tactician` is the
  // gate's own effect (task 5.6).
  const intentSpec = str("intent");
  const gateFlag = process.argv.includes("--gate");
  const tacticianFlag = process.argv.includes("--tactician") || gateFlag || intentSpec !== null;
  const againstTactician = process.argv.includes("--against-tactician");
  const intent = intentSpec !== null ? parseIntent(intentSpec) : undefined;
  const registry = buildHandlerRegistry();
  const tacticians: IntentTactician[] = [];
  const rawChallenger: PolicySpec = tacticianFlag
    ? {
        name: `tactician${gateFlag ? "+gate" : ""}${intentSpec ? `+intent(${intentSpec})` : ""}`,
        make: (s) => {
          const t = new IntentTactician({ seed: s, registry, gate: gateFlag, ...(intent ? { standingIntent: intent } : {}) });
          tacticians.push(t);
          return t;
        },
      }
    : styleSpec
    ? {
        name: styleSpec,
        make: (s) => new HeuristicAgent({ seed: s, weights: PLAYSTYLES[styleSpec as Playstyle] }),
      }
    : searchSpec
    ? {
        name: `search(${searchSpec})`,
        make: (s) =>
          new SearchAgent({
            registry: buildHandlerRegistry(),
            seed: s,
            weights: parseSearchWeights(searchSpec),
            ...(weightSpec ? { policyWeights: parseWeights(weightSpec) } : {}),
          }),
      }
    : weightSpec
      ? {
          name: "challenger",
          make: (s) => new HeuristicAgent({ seed: s, weights: parseWeights(weightSpec) }),
        }
      : { name: "current default", make: (s) => new HeuristicAgent({ seed: s }) };
  const challenger: PolicySpec =
    safeFlag || searchSpec || tacticianFlag
      ? { name: `${rawChallenger.name} (safe)`, make: (s) => new SafeAgent(rawChallenger.make(s)) }
      : rawChallenger;
  const baseline: PolicySpec = againstTactician
    ? {
        name: "tactician (gate off)",
        make: (s) => {
          const t = new IntentTactician({ seed: s, registry, gate: false });
          tacticians.push(t);
          return new SafeAgent(t);
        },
      }
    : againstStyleSpec
    ? {
        name: againstStyleSpec,
        make: (s) =>
          new HeuristicAgent({ seed: s, weights: PLAYSTYLES[againstStyleSpec as Playstyle] }),
      }
    : againstSpec
      ? {
          name: "against",
          make: (s) => new HeuristicAgent({ seed: s, weights: parseWeights(againstSpec) }),
        }
      : { name: "current default", make: (s) => new HeuristicAgent({ seed: s }) };

  console.log(
    `mirror match: ${precon.set} / ${precon.name}, ${seatCount} seats\n` +
      `${deals} deals x ${seatCount} rotations = ${deals * seatCount} games` +
      // Say which run this IS. The label read "CONTROL RUN" whenever the
      // challenger was left at its default, which was wrong the moment
      // `--against` existed — and a run labelled as its own opposite is
      // exactly the sort of thing that poisons a reading weeks later.
      (searchSpec ? `\nchallenger: SEARCH agent (${searchSpec})` : "") +
      (weightSpec ? `\nchallenger weights: ${weightSpec}` : "") +
      (againstSpec ? `\nagainst:    ${againstSpec}` : "") +
      (safeFlag ? `\nchallenger: behind the safety layer (SafeAgent)` : "") +
      (tacticianFlag ? `\nchallenger: intent tactician, gate ${gateFlag ? "ON" : "off"}${intentSpec ? `, standing intent ${intentSpec}` : ", no intent"}` : "") +
      (againstTactician ? `\nbaseline: intent tactician, gate off, no intent` : "") +
      (weightSpec || againstSpec || searchSpec || styleSpec || againstStyleSpec || safeFlag || tacticianFlag || againstTactician
        ? ""
        : `\nCONTROL RUN: both sides are the default policy`),
  );

  const started = Date.now();
  const summary = runMatch({
    policies: [challenger, baseline],
    seats,
    deals,
    seed,
    registry,
    buildState: (s) => buildGame({ decks: deckList, seed: s, maxTurns }),
  });
  const secs = (Date.now() - started) / 1000;

  console.log();
  console.log(formatMatch(summary, seats));
  console.log();
  console.log(`${secs.toFixed(1)}s  (${(summary.games / secs).toFixed(1)} games/sec)`);
  if (gateFlag) {
    // What the gate cost, from the tacticians that had it on.
    const on = tacticians.filter((t) => t.gateEnabled);
    const sum = (f: (t: IntentTactician) => number): number => on.reduce((a, t) => a + f(t), 0);
    const asked = sum((t) => t.gateStats.asked);
    const looked = sum((t) => t.gateStats.decisions);
    const ms = sum((t) => t.gateStats.ms);
    console.log(
      `gate: ${asked} decisions asked, ${looked} with a playable card looked at (${sum((t) => t.gateStats.plays)} plays), ` +
        `${sum((t) => t.gateStats.passes)} out-of-turn passes, ${sum((t) => t.gateStats.nothing)} plays scored below pass, ` +
        `${sum((t) => t.gateStats.unknown)} plays unknown\n` +
        `gate cost: ${ms.toFixed(0)} ms in all = ${(ms / Math.max(1, asked)).toFixed(3)} ms per decision asked, ` +
        `${(ms / Math.max(1, looked)).toFixed(2)} ms per decision looked at, ` +
        `${(ms / Math.max(1, on.length)).toFixed(0)} ms per seat per game (${on.length} seat-games) ` +
        `(${((ms / 1000 / secs) * 100).toFixed(1)}% of the run)`,
    );
  }

  // An erroring run is a failing run, the same rule `simulate` follows:
  // the harness exists to find those, not to average over them.
  if (summary.errors > 0) process.exit(1);
}

// The value-network flags (--precons, --workers, --promotion, --challenger, --vs, --planner, --baseline,
// --detect) are handled by scripts/value/bench-cli.ts; everything above is the classic mirror bench.
if (wantsValueBench(process.argv.slice(2))) process.exit(await runValueBench(process.argv.slice(2)));
else main();
