/**
 * The slow teacher: a search that plays each candidate further out (docs/value-search-bot-design.md §10).
 *
 * What is tested is the plumbing: the default is unchanged, a deeper horizon really plays the game on, it stays
 * deterministic and legal, it never moves the live game, and the bench accepts it.
 */

import path from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor, type PlayerView } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { DecisionPoint } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { SearchAgent, type SearchHorizon } from "../../../src/ai/search.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { policyFromName } from "../../../scripts/value/policies.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const FIXTURE = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(FIXTURE, "utf-8")), registryCardList());

interface Moment {
  dp: DecisionPoint;
  view: PlayerView;
  masked: GameState;
}

function moments(seed: number, count: number): Moment[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: Moment[] = [];
  for (let i = 0; i < 6000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (i > 40 && dp.options.length > 2 && i % 7 === 0) out.push({ dp: structuredClone(dp), view: structuredClone(view), masked: structuredClone(masked) });
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  return out;
}

const agent = (horizon: SearchHorizon | undefined): SearchAgent =>
  new SearchAgent({ registry, seed: 3, valueModel: model(), maxOptions: 4, ...(horizon ? { horizon } : {}) });

describe("the slow teacher's horizon", () => {
  const ms = moments(11, 6);

  it("has real moments to search", () => {
    expect(ms.length).toBe(6);
  });

  it("is off by default: no playout past the action", () => {
    const a = agent(undefined);
    for (const m of ms) a.decide(m.dp, m.dp.options, m.view, m.masked);
    expect(a.simulationsRun).toBeGreaterThan(0);
    expect(a.rolloutDecisions).toBe(0);
  });

  it("plays the game on, further for a round than for a turn, and picks only legal options", () => {
    const turn = agent("turn");
    const round = agent("round");
    for (const m of ms) {
      const ids = new Set(m.dp.options.map((o) => o.id));
      expect(ids.has(turn.decide(m.dp, m.dp.options, m.view, m.masked))).toBe(true);
      expect(ids.has(round.decide(m.dp, m.dp.options, m.view, m.masked))).toBe(true);
    }
    expect(turn.rolloutDecisions).toBeGreaterThan(0);
    expect(round.rolloutDecisions).toBeGreaterThan(turn.rolloutDecisions);
    expect(round.simulationFailures).toBe(0);
  });

  it("is deterministic and never moves the state it was given", () => {
    const before = ms.map((m) => JSON.stringify(m.masked));
    const a = ms.map((m) => agent("round").decide(m.dp, m.dp.options, m.view, m.masked));
    const b = ms.map((m) => agent("round").decide(m.dp, m.dp.options, m.view, m.masked));
    expect(a).toEqual(b);
    expect(ms.map((m) => JSON.stringify(m.masked))).toEqual(before);
  });

  it("stops at its decision limit and says so", () => {
    const a = new SearchAgent({ registry, seed: 3, valueModel: model(), maxOptions: 2, horizon: "round", rolloutLimit: 3 });
    for (const m of ms) a.decide(m.dp, m.dp.options, m.view, m.masked);
    expect(a.rolloutsCut).toBeGreaterThan(0);
    expect(a.rolloutDecisions).toBeLessThanOrEqual(3 * a.simulationsRun);
  });

  it("is offered by the bench, by name", () => {
    expect(policyFromName(`value-search:${FIXTURE},horizon=round,options=6`).name).toBe("search(value, horizon=round, options=6)");
    expect(policyFromName(`value-search:${FIXTURE},horizon=turn,replies=model`).name).toBe("search(value, replies, horizon=turn)");
    expect(() => policyFromName(`value-search:${FIXTURE},horizon=game`)).toThrow();
    expect(() => policyFromName(`value-search:${FIXTURE},options=1`)).toThrow();
  });
});
