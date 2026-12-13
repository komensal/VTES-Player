/**
 * The bot KINDS a measurement can name, built outside the browser.
 *
 * `src/ui/botagent.ts` is the one place a bot is built for a table; it reads
 * the owner's settings from local storage, which a Node run does not have.
 * This builds the same bots from explicit inputs — a playstyle name, or a
 * profile file — so the mass report and the post-game report name a kind and
 * get the agent a table would have seated (including the shared safety layer,
 * unless the caller asks for the bare bot).
 *
 * Language-model kinds are not built here: they answer through `decideAsync`
 * against a provider, and are added by the provider bridge (openspec
 * boty-2-liga, stage 2).
 */

import type { Agent } from "../engine/agent.ts";
import { HeuristicAgent, type Weights } from "./heuristic.ts";
import { MlAgent, type MlModel } from "./ml-agent.ts";
import { PLAYSTYLES, PLAYSTYLES_LIST, isPlaystyle, type Playstyle } from "./playstyles.ts";
import { SafeAgent } from "./safe-agent.ts";

/** Kinds that need no file: a playstyle with a weight table of its own. */
export const HEURISTIC_KINDS: readonly Playstyle[] = PLAYSTYLES_LIST.filter(
  (k) => k !== "trained" && k !== "neural" && k !== "ollama",
);

export interface BotProfiles {
  /** Weights of the "trained" kind (a downloaded AI Lab profile). */
  trained?: Partial<Weights> | null;
  /** The "neural" kind's model. */
  neural?: MlModel | null;
}

export interface BotKindOptions extends BotProfiles {
  /** Build the bare bot, without the shared safety layer. A measurement
   *  that wants to see what a bot does when nothing guards it asks for this. */
  bare?: boolean;
}

/** Why `kind` cannot be built from these inputs, or null when it can. */
export function kindProblem(kind: string, profiles: BotProfiles = {}): string | null {
  if (!isPlaystyle(kind)) return `unknown bot kind "${kind}" (known: ${PLAYSTYLES_LIST.join(", ")})`;
  if (kind === "ollama") return `"ollama" needs a provider and is not built here`;
  if (kind === "trained" && !profiles.trained) return `kind "trained" needs a profile file (--trained <file>)`;
  if (kind === "neural" && !profiles.neural) return `kind "neural" needs a model file (--neural <file>)`;
  return null;
}

/** The bot a table would seat for `kind`, seeded with `seed`. */
export function makeBotKind(kind: string, seed: number, opts: BotKindOptions = {}): Agent {
  const problem = kindProblem(kind, opts);
  if (problem !== null) throw new Error(problem);
  const style = kind as Playstyle;
  const inner: Agent =
    style === "neural"
      ? new MlAgent({ model: opts.neural!, seed })
      : new HeuristicAgent({
          seed,
          weights: style === "trained" ? opts.trained! : PLAYSTYLES[style],
        });
  return opts.bare ? inner : new SafeAgent(inner);
}
