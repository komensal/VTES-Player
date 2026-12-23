/**
 * PLANNER + SEARCH: the tactician that plays a planner seat's decisions with value search
 * (docs/value-search-bot-design.md §5).
 *
 * The planner strategist adopts a round intent on its tactician. This tactician holds an `IntentTactician` as
 * the SEARCH's policy, so the intent's terms reach the search through the policy score (the blended opinion and
 * the candidate order), and the value network's lookahead is added on top. It forwards `adopt` / `clearIntent`
 * to that policy, which is what makes it intent-aware to the strategist.
 */

import type { Agent, PlayerView } from "../../engine/agent.ts";
import type { HandlerRegistry } from "../../engine/handlers.ts";
import type { DecisionPoint, LegalOption } from "../../engine/options.ts";
import type { GameState } from "../../engine/state.ts";
import { IntentTactician } from "../intent-tactician.ts";
import type { Intent } from "../intent.ts";
import { SearchAgent } from "../search.ts";
import type { ValueModel } from "./model.ts";

export class IntentSearchTactician implements Agent {
  readonly policy: IntentTactician;
  readonly search: SearchAgent;

  constructor(opts: { registry: HandlerRegistry; seed: number; model: ValueModel }) {
    this.policy = new IntentTactician({ seed: opts.seed, registry: opts.registry, gate: false });
    this.search = new SearchAgent({ registry: opts.registry, seed: opts.seed, valueModel: opts.model, policy: this.policy });
  }

  /** The intent policy tracks the round at every decision, so a single option is never skipped. */
  get singleOptionPure(): boolean {
    return false;
  }

  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    return this.search.decide(dp, options, view, masked);
  }

  adopt(intent: Intent, masked?: GameState): void {
    this.policy.adopt(intent, masked);
  }

  clearIntent(): void {
    this.policy.clearIntent();
  }

  /** The intent in force on the policy, or null (read by tests and logs). */
  get intent(): Intent | null {
    return this.policy.intent;
  }
}
