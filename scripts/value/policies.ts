/**
 * The policies the bench can seat, by a name that fits on a command line and
 * crosses a process boundary (openspec siec-wartosci, tasks 4.x, 5.x, 6.x).
 *
 *   default            the tuned heuristic, bare (the old bench control)
 *   balanced           the NAMED baseline: the Balanced playstyle behind the safety layer
 *   random             uniform among the options the safety layer allows
 *   tactician          the intent tactician, no intent, behind the safety layer
 *   style:<name>       a playstyle behind the safety layer
 *   intent:<preset>    the tactician with a hand-written standing intent
 *   value-search:<model>  the lookahead agent valuing positions with a learned model
 *   planner:<model>[,name=<label>][,opponents=passive|reactive]
 *                      the planner strategist over the tactician (D7); `passive` is the old planner
 *                      (passive opponents, K = 2 flat), `reactive` (the default) the v2 planner (V3)
 *
 * A name is all a worker process is sent: it builds the policy itself.
 */

import type { Agent } from "../../src/engine/agent.ts";
import type { PolicySpec } from "../../src/ai/bench.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician } from "../../src/ai/intent-tactician.ts";
import { validateIntent, type Intent } from "../../src/ai/intent.ts";
import { PLAYSTYLES, isPlaystyle, type Playstyle } from "../../src/ai/playstyles.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { RandomPolicyAgent } from "../../src/ai/value/random-agent.ts";
import type { ValueModel } from "../../src/ai/value/model.ts";
import { makePlannerBot } from "../../src/ai/value/planner-host.ts";
import { loadModelFile } from "./model-file.ts";
import type { GameState, SeatId } from "../../src/engine/state.ts";
import { predatorOf, preyOf } from "../../src/ai/seats.ts";
import type { LegalOption } from "../../src/engine/options.ts";
import registryJson from "../../src/cards/registry.json" with { type: "json" };

/** Hand-written standing intents (none can name a minion or card: they differ in every deal). */
export const INTENT_PRESETS: Record<string, Intent> = {
  build: { posture: "build", poolFloor: 6, reason: "bench preset" },
  defend: { posture: "defend", poolFloor: 4, blockPolicy: { from: "predator" }, reason: "bench preset" },
  pressure: { posture: "pressure", reason: "bench preset" },
  race: { posture: "race", reason: "bench preset" },
};

/** Builders for the kinds other modules add (value search, planner): name prefix to factory. */
export type PolicyFactory = (arg: string) => PolicySpec;
const EXTRA = new Map<string, PolicyFactory>();

/** Register a `<prefix>:<arg>` policy kind. */
export function registerPolicyKind(prefix: string, factory: PolicyFactory): void {
  EXTRA.set(prefix, factory);
}

const registry = buildHandlerRegistry();

const models = new Map<string, ValueModel>();
/** The same file as a SEPARATE instance that asks the network about ousted seats (bench `ousted=net`, §12.1). */
function oustedNetModel(file: string): ValueModel {
  const key = `${file}#ousted=net`;
  let m = models.get(key);
  if (!m) {
    m = loadModelFile(file);
    m.oustedFromNetwork = true;
    models.set(key, m);
  }
  return m;
}

/** A model file, read once per process. */
export function modelOf(file: string): ValueModel {
  let m = models.get(file);
  if (!m) {
    m = loadModelFile(file);
    models.set(file, m);
  }
  return m;
}

export function policyFromName(name: string): PolicySpec {
  const colon = name.indexOf(":");
  const head = colon < 0 ? name : name.slice(0, colon);
  const arg = colon < 0 ? "" : name.slice(colon + 1);
  const extra = EXTRA.get(head);
  if (extra) return extra(arg);
  switch (head) {
    case "default":
      return { name: "default", make: (s) => new HeuristicAgent({ seed: s }) };
    case "balanced": {
      // The Balanced playstyle carries both soft-rule batches since §9.1 (owner 2026-12-24). `balanced:norules` is
      // the old Balanced; `rules` the first batch alone (§7); `rules2only` the second alone (§9); `rules2` both,
      // the same as plain `balanced`.
      // `norush` is Balanced as it was before enter-combat actions were priced (docs/ai-rush-design.md §6).
      // `bleedcards`: bleed action cards priced as the bleeds they are — part of plain `balanced` since 2026-12-29
      // (+0.328 VP, 400 deals); `norules` is the tuned defaults, so it has it off.
      const BAL: Record<string, { name: string; extra: { softRules?: number; softRules2?: number; rush?: number; bleedActionCards?: number } }> = {
        "": { name: "Balanced", extra: {} },
        bleedcards: { name: "Balanced+bleedcards", extra: { bleedActionCards: 1 } },
        // `nobleedcards`: Balanced as it was before 2026-12-29 (bleed cards priced as plain actions).
        nobleedcards: { name: "Balanced (no bleed-card pricing)", extra: { bleedActionCards: 0 } },
        norush: { name: "Balanced (no rush pricing)", extra: { rush: 0 } },
        norules: { name: "Balanced (no rules)", extra: { softRules: 0, softRules2: 0, bleedActionCards: 0 } },
        rules: { name: "Balanced+rules", extra: { softRules: 1, softRules2: 0 } },
        rules2: { name: "Balanced+rules+rules2", extra: { softRules: 1, softRules2: 1 } },
        rules2only: { name: "Balanced+rules2", extra: { softRules: 0, softRules2: 1 } },
      };
      const pick = BAL[arg];
      if (!pick) throw new Error(`bad balanced option "${arg}"`);
      const weights = { ...PLAYSTYLES.balanced, ...pick.extra };
      return { name: pick.name, make: (s) => new SafeAgent(new HeuristicAgent({ seed: s, weights })) };
    }
    case "random":
      return { name: "Random", make: (s) => new RandomPolicyAgent(s) };
    case "tactician":
      return { name: "tactician", make: (s): Agent => new SafeAgent(new IntentTactician({ seed: s, registry, gate: false })) };
    case "style": {
      // `style:<name>,rules2`: the style with both soft-rule batches on (docs/value-search-bot-design.md §9).
      const [styleName, opt] = arg.split(",");
      if (!isPlaystyle(styleName!)) throw new Error(`unknown playstyle "${styleName}"`);
      if (opt !== undefined && opt !== "rules2") throw new Error(`bad style option "${opt}"`);
      const weights = { ...PLAYSTYLES[styleName as Playstyle], ...(opt ? { softRules: 1, softRules2: 1 } : {}) };
      return { name: opt ? `${styleName}+rules2` : styleName!, make: (s) => new SafeAgent(new HeuristicAgent({ seed: s, weights })) };
    }
    case "intent": {
      const raw = INTENT_PRESETS[arg];
      if (!raw) throw new Error(`unknown intent preset "${arg}"; known: ${Object.keys(INTENT_PRESETS).join(", ")}`);
      const { intent } = validateIntent(raw);
      return { name: `intent(${arg})`, make: (s) => new SafeAgent(new IntentTactician({ seed: s, registry, gate: false, standingIntent: intent! })) };
    }
    case "value-search": {
      // The lookahead agent with the learned value in place of the weight sum (D8). Slow: it plays every candidate move.
      if (arg === "") throw new Error("value-search needs a model file: value-search:<file>");
      // `value-search:<file>` or `value-search:<file>,lookahead=0` (the control: no lookahead, so the policy alone decides).
      const [file, ...opts] = arg.split(",");
      // Diagnostics (docs/value-search-bot-design.md §4): `politics=policy` leaves every referendum window to the
      // policy; `defer=a+b` leaves these to it: `referendum` (the referendum windows), `political` (a political
      // action card the policy chooses is played), `discard` (the discard phase).
      const weights: { lookahead?: number } = {};
      const defer = new Set<string>();
      // §7–8: `rules` (the owner's soft rules in the policy), `samples=K`, `replies=model`.
      let rules = false;
      let rules2 = false;
      let samples = 1;
      let replies: "pass" | "model" = "pass";
      // §10, the slow teacher: `horizon=turn|round` plays each candidate further out; `options=K` caps candidates.
      let horizon: "action" | "turn" | "round" = "action";
      let maxOptions: number | null = null;
      // §11: `pass=N` passes unless the best candidate beats pass by more than N score units (100 = one VP).
      let passMargin = 0;
      // §12.1: `ousted=net` is the search as it was before the fix — the network is asked about an ousted seat.
      let oustedNet = false;
      // Stage B (docs/deep-search-design.md §5): `tree=N` simulations per own-turn decision, `treeC=X` its exploration bonus.
      let treeSims = 0;
      let treeC: number | undefined;
      // `worlds=K`: the tree on K worlds, gains averaged; `belief`: the worlds guess the other seats' hands (§6).
      let treeWorlds = 1;
      let treeBelief = false;
      let ownVotes = false;
      let vpFloor = false;
      let coverCards = false;
      // `bleedcards`: the policy prices bleed action cards as bleeds (balanced:bleedcards, +0.310 VP on the bench).
      let bleedCards = false;
      // `votecost`: burning a hand card or the Edge for a vote is not free (Antigravity exam, 2027-01-01).
      let voteCost = false;
      // `bleedzero`: a bleed for 0 scores like a futile hunt (Antigravity trial, 2027-01-01).
      let bleedZero = false;
      // `wakewaste`: a wake / intercept card that cannot lead to a block scores as futile.
      let wakeWaste = false;
      // `convert`: Anarch Convert is brought out for its as-enter ability, not as a body.
      let convertRule = false;
      for (const o of opts) {
        const [k, v] = o.split("=");
        if (k === "politics" && v === "policy") defer.add("referendum");
        else if (k === "politics" && v === "search") continue;
        else if (k === "defer" && v !== undefined && v.split("+").every((d) => ["referendum", "political", "discard", "idle"].includes(d))) v.split("+").forEach((d) => defer.add(d));
        else if (k === "lookahead" && v !== undefined && Number.isFinite(Number(v))) weights.lookahead = Number(v);
        else if (k === "rules" && v === undefined) rules = true;
        else if (k === "rules2" && v === undefined) rules2 = true;
        else if (k === "samples" && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 1) samples = Number(v);
        else if (k === "replies" && (v === "model" || v === "pass")) replies = v;
        else if (k === "horizon" && (v === "action" || v === "turn" || v === "round")) horizon = v;
        else if (k === "options" && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 2) maxOptions = Number(v);
        else if (k === "pass" && v !== undefined && Number.isFinite(Number(v)) && Number(v) > 0) passMargin = Number(v);
        else if (k === "ousted" && v === "net") oustedNet = true;
        else if (k === "bleedcards" && v === undefined) bleedCards = true;
        else if (k === "votecost" && v === undefined) voteCost = true;
        else if (k === "bleedzero" && v === undefined) bleedZero = true;
        else if (k === "wakewaste" && v === undefined) wakeWaste = true;
        else if (k === "convert" && v === undefined) convertRule = true;
        // 2026-12-28 review fixes: `ownvotes`, `vpfloor`, `cover`, or `fixes` for all three.
        else if (k === "ownvotes" && v === undefined) ownVotes = true;
        else if (k === "vpfloor" && v === undefined) vpFloor = true;
        else if (k === "cover" && v === undefined) coverCards = true;
        else if (k === "fixes" && v === undefined) { ownVotes = true; vpFloor = true; coverCards = true; }
        else if (k === "tree" && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 1) treeSims = Number(v);
        else if (k === "worlds" && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= 1) treeWorlds = Number(v);
        else if (k === "belief" && v === undefined) treeBelief = true;
        else if (k === "treeC" && v !== undefined && Number.isFinite(Number(v)) && Number(v) >= 0) treeC = Number(v);
        else throw new Error(`bad value-search option "${o}"`);
      }
      const model = oustedNet ? oustedNetModel(file!) : modelOf(file!);
      const policyWindow = defer.has("referendum") || defer.has("discard")
        ? (dp: { window: string }) => (defer.has("referendum") && dp.window.startsWith("referendum.")) || (defer.has("discard") && dp.window === "turn.discard")
        : undefined;
      const keepPolicyChoice = defer.has("political") ? (o: LegalOption) => o.kind === "playCard" && politicalActions().has(o.name) : undefined;
      // `idle` (§6): in another seat's action that is not aimed at this seat and that it cannot block, pass.
      const forcePass = defer.has("idle") ? idleInAction : undefined;
      const tags = [...(defer.size > 0 ? [`${[...defer].sort().join("+")} by policy`] : []), ...(rules ? ["rules"] : []), ...(rules2 ? ["rules2"] : []), ...(samples > 1 ? [`samples=${samples}`] : []), ...(replies === "model" ? ["replies"] : []), ...(horizon !== "action" ? [`horizon=${horizon}`] : []), ...(maxOptions !== null ? [`options=${maxOptions}`] : []), ...(passMargin > 0 ? [`pass=${passMargin}`] : []), ...(oustedNet ? ["ousted=net"] : []), ...(treeSims > 0 ? [`tree=${treeSims}`] : []), ...(treeC !== undefined ? [`treeC=${treeC}`] : []), ...(treeWorlds > 1 ? [`worlds=${treeWorlds}`] : []), ...(treeBelief ? ["belief"] : []), ...(bleedCards ? ["bleedcards"] : []), ...(voteCost ? ["votecost"] : []), ...(bleedZero ? ["bleedzero"] : []), ...(wakeWaste ? ["wakewaste"] : []), ...(convertRule ? ["convert"] : []), ...(ownVotes ? ["ownvotes"] : []), ...(vpFloor ? ["vpfloor"] : []), ...(coverCards ? ["cover"] : [])];
      const name = tags.length > 0 ? `search(value, ${tags.join(", ")})` : "search(value)";
      // `rules2` (§9) is the second batch on top of the first.
      const baseWeights = rules2 ? { softRules: 1, softRules2: 1 } : rules ? { softRules: 1 } : null;
      const withBleed = bleedCards ? { ...(baseWeights ?? {}), bleedActionCards: 1 } : baseWeights;
      const withVotes = voteCost ? { ...(withBleed ?? {}), voteBurnCardCost: 2, voteBurnEdgeCost: 2.5 } : withBleed;
      const withZero = bleedZero ? { ...(withVotes ?? {}), bleedZero: -0.5 } : withVotes;
      const withWake = wakeWaste ? { ...(withZero ?? {}), wakeWaste: -0.5 } : withZero;
      const policyWeights = convertRule ? { ...(withWake ?? {}), convertRule: 3 } : withWake;
      const extra = { ...(policyWeights ? { policyWeights } : {}), ...(samples > 1 ? { samples } : {}), ...(replies === "model" ? { replies } : {}), ...(horizon !== "action" ? { horizon } : {}), ...(maxOptions !== null ? { maxOptions } : {}), ...(passMargin > 0 ? { passMargin } : {}), ...(treeSims > 0 ? { treeSims } : {}), ...(treeC !== undefined ? { treeC } : {}), ...(treeWorlds > 1 ? { treeWorlds } : {}), ...(treeBelief ? { treeBelief } : {}), ...(ownVotes ? { ownVotes } : {}), ...(vpFloor ? { vpFloor } : {}), ...(coverCards ? { coverCards } : {}) };
      return { name, make: (s) => new SafeAgent(new SearchAgent({ registry, seed: s, weights, valueModel: model, ...extra, ...(policyWindow ? { policyWindow } : {}), ...(keepPolicyChoice ? { keepPolicyChoice } : {}), ...(forcePass ? { forcePass } : {}) })) };
    }
    case "planner": {
      // The planner over an intent tactician, behind the safety layer; synchronous, for bench and self-play.
      if (arg === "") throw new Error("planner needs a model file: planner:<file>");
      // `planner:<file>[,name=<label>][,opponents=passive|reactive]`: the label tells two planners apart in one
      // bench (candidate and champion); `opponents=passive` is the old planner (openspec siec-wartosci-v2, V3.5).
      const [file, ...opts] = arg.split(",");
      let label = "planner";
      let opponents: "passive" | "reactive" | undefined;
      // `tactician=search[,eval=<file>]`: value search plays the decisions under the planner's intent (docs/value-search-bot-design.md §5).
      let tactician: "heuristic" | "search" = "heuristic";
      let evalFile: string | undefined;
      for (const o of opts) {
        if (o.startsWith("name=") && o.length > 5) label = o.slice(5);
        else if (o === "opponents=passive" || o === "opponents=reactive") opponents = o.slice(10) as "passive" | "reactive";
        else if (o === "tactician=search" || o === "tactician=heuristic") tactician = o.slice(10) as "heuristic" | "search";
        else if (o.startsWith("eval=") && o.length > 5) evalFile = o.slice(5);
        else throw new Error(`bad planner option "${o}"`);
      }
      if (evalFile !== undefined && tactician !== "search") throw new Error("eval=<file> needs tactician=search");
      const model = modelOf(file!);
      const searchModel = evalFile !== undefined ? modelOf(evalFile) : undefined;
      if (tactician === "search" && label === "planner") label = "planner+search";
      return { name: label, make: (s) => makePlannerBot({ registry, model, seed: s, ...(opponents ? { opponents } : {}), ...(tactician === "search" ? { tactician, ...(searchModel ? { searchModel } : {}) } : {}) }) };
    }
    default:
      throw new Error(`unknown policy "${name}"`);
  }
}

/** The names of the political action cards in the registry, read once. */
let politicalNames: Set<string> | null = null;
function politicalActions(): Set<string> {
  if (politicalNames) return politicalNames;
  const reg = registryJson as unknown as { entries: Record<string, { card?: { name: string; types?: string[] } }> };
  politicalNames = new Set(Object.values(reg.entries).filter((e) => e.card?.types?.includes("Political Action")).map((e) => e.card!.name));
  return politicalNames;
}

/** The windows of an action in flight where a reaction or modifier may be played. */
const ACTION_WINDOWS = new Set(["action.effects", "action.afterResolution", "card.asPlayed"]);

/**
 * True when the deciding seat has no stake in the action in flight (docs/value-search-bot-design.md §6): it is
 * not acting, not a target, and, for an undirected action, neither the acting seat's prey nor its predator (the
 * seats that may block it, p. 26).
 */
export function idleInAction(dp: { window: string; seat: SeatId }, masked: GameState): boolean {
  if (!ACTION_WINDOWS.has(dp.window)) return false;
  const action = [...masked.frames].reverse().find((f) => f.kind === "action");
  if (!action || action.kind !== "action") return false;
  const me = dp.seat;
  if (action.actingSeat === me || action.target === me || action.targetSeats?.includes(me)) return false;
  if (!action.directed && (preyOf(masked, action.actingSeat) === me || predatorOf(masked, action.actingSeat) === me)) return false;
  return true;
}

