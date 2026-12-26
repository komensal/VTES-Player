/**
 * The pass margin (docs/value-search-bot-design.md §11): the search passes unless its best candidate beats pass by
 * more than the margin. Off by default; a huge margin passes wherever pass is offered; the bench accepts it.
 */

import path from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor, type PlayerView } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { DecisionPoint } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { SearchAgent } from "../../../src/ai/search.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { policyFromName } from "../../../scripts/value/policies.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const FIXTURE = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(FIXTURE, "utf-8")), registryCardList());

interface Moment { dp: DecisionPoint; view: PlayerView; masked: GameState }

/** Decisions where pass is offered beside at least two other options. */
function moments(seed: number, count: number): Moment[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: Moment[] = [];
  for (let i = 0; i < 8000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (i > 40 && dp.options.length > 2 && dp.options.some((o) => o.kind === "pass") && i % 5 === 0) {
      out.push({ dp: structuredClone(dp), view: structuredClone(view), masked: structuredClone(masked) });
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  return out;
}

const agent = (passMargin?: number): SearchAgent =>
  new SearchAgent({ registry, seed: 3, valueModel: model(), maxOptions: 4, ...(passMargin !== undefined ? { passMargin } : {}) });

describe("the pass margin", () => {
  const ms = moments(11, 8);

  it("has real moments with pass offered", () => {
    expect(ms.length).toBe(8);
  });

  it("is off by default: the plain argmax, never counted", () => {
    const plain = agent();
    const zero = agent(0);
    for (const m of ms) expect(zero.decide(m.dp, m.dp.options, m.view, m.masked)).toBe(plain.decide(m.dp, m.dp.options, m.view, m.masked));
    expect(plain.passMarginTaken).toBe(0);
    expect(zero.passMarginTaken).toBe(0);
  });

  it("with a margin no move can beat, passes wherever pass is offered", () => {
    const plain = agent();
    const huge = agent(1e9);
    let differed = 0;
    for (const m of ms) {
      if (plain.decide(m.dp, m.dp.options, m.view, m.masked) !== "pass") differed++;
      expect(huge.decide(m.dp, m.dp.options, m.view, m.masked)).toBe("pass");
    }
    // Negative space: the margin really changed some choices, and counted exactly those.
    expect(differed).toBeGreaterThan(0);
    expect(huge.passMarginTaken).toBe(differed);
  });

  it("is offered by the bench, by name", () => {
    expect(policyFromName(`value-search:${FIXTURE},replies=model,pass=10`).name).toBe("search(value, replies, pass=10)");
    expect(() => policyFromName(`value-search:${FIXTURE},pass=0`)).toThrow();
    expect(() => policyFromName(`value-search:${FIXTURE},pass=x`)).toThrow();
  });
});
