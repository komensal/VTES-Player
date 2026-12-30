/**
 * Policy head use 1: the prior of the reactive planner (docs/policy-head-design.md §3).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import { turnOfState } from "../../../src/ai/intent-tactician.ts";
import { candidateClasses, generateCandidates } from "../../../src/ai/value/candidates.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { planTurn, priorOrder, type SimTrace } from "../../../src/ai/value/planner.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const fixture = (f: string): ValueModel => ValueModel.parse(JSON.parse(readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "value", f), "utf-8")), registryCardList());

/** The masked state of a seat at the start of one of its turns, from turn 3 on, with all 12 candidates. */
function turnStart(seed: number) {
  const engine = new VtesEngine(table(seed, { maxTurns: 60 }), registry);
  const players = agentsFor(seed);
  let last = 0;
  for (let i = 0; i < 20000; i++) {
    const dp = engine.decision()!;
    const t = turnOfState(engine.state);
    if (t && t.turn >= 3 && t.turn > last && t.seat === dp.seat) {
      last = t.turn;
      const masked = redactFor(engine.state, dp.seat);
      if (generateCandidates(viewFor(masked, dp.seat)).length >= 10) return { masked, seat: dp.seat };
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
  }
  throw new Error("no turn start with 10+ candidates");
}

describe("the policy head as the planner's prior", () => {
  const withHead = fixture("policy-model.json");
  const without = fixture("model.json");
  const { masked, seat } = turnStart(11);
  const cands = generateCandidates(viewFor(masked, seat));

  it("orders the empty intent first, then the policyTop others by logit", () => {
    const order = priorOrder(masked, seat, cands, { model: withHead, policyTop: 3 });
    expect(order).toHaveLength(4);
    expect(order[0]).toBe(0);
    const logits = withHead.evaluate(masked, seat).policy!;
    const classes = candidateClasses(cands.map((c) => c.label));
    const score = (i: number) => logits[classes[i]!]!;
    // The three kept are the three best others, best first, and nothing left out beats the worst kept.
    expect(score(order[1]!)).toBeGreaterThanOrEqual(score(order[2]!));
    expect(score(order[2]!)).toBeGreaterThanOrEqual(score(order[3]!));
    for (let i = 1; i < cands.length; i++) if (!order.includes(i)) expect(score(i)).toBeLessThanOrEqual(score(order[3]!));
    // The order is not just the generator's (the fixture's random head has opinions).
    expect(order).not.toEqual([0, 1, 2, 3]);
  });

  it("is the generator's order without policyTop, or with a model that has no head", () => {
    const all = cands.map((_, i) => i);
    expect(priorOrder(masked, seat, cands, { model: withHead })).toEqual(all);
    expect(priorOrder(masked, seat, cands, { model: without, policyTop: 3 })).toEqual(all);
  });

  it("the planner rates exactly those candidates, runs them in that order, and reports them in the generator's order", () => {
    const seen: SimTrace[] = [];
    const r = planTurn(masked, seat, { registry, model: withHead, seed: 3, now: () => 0, policyTop: 3, trace: (e) => seen.push(e) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const order = priorOrder(masked, seat, cands, { model: withHead, policyTop: 3 });
    const stage1 = [...new Set(seen.filter((e) => e.world === 0).map((e) => e.candidate))];
    expect(stage1).toEqual(order);
    expect(r.candidates.map((c) => c.label)).toEqual([...order].sort((a, b) => a - b).map((i) => cands[i]!.label));
    expect(r.generated).toBe(cands.length);
    // Control: without the option the same model rates every candidate.
    const plain = planTurn(masked, seat, { registry, model: withHead, seed: 3, now: () => 0 });
    expect(plain.ok && plain.rated).toBe(cands.length);
  }, 300_000);
});
