/**
 * The search agent with a learned value (openspec siec-wartosci, D8, tasks 5.1 and 5.2).
 *
 * The model is the committed fixture (random weights): what is tested is the PLUMBING, that
 * the value reaches the search, that the old controls still hold, and that nothing the seat
 * cannot see reaches the model.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import type { PlayerView } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { DecisionPoint } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { SearchAgent } from "../../../src/ai/search.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { benchSettings, runBench } from "../../../scripts/value/bench-run.ts";
import { settingsFromArgs } from "../../../scripts/value/bench-cli.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const FIXTURE = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(FIXTURE, "utf-8")), registryCardList());

interface Moment {
  dp: DecisionPoint;
  view: PlayerView;
  masked: GameState;
}

/** Decisions with real choices from a seeded game played by the heuristic: the same moments for every agent. */
function moments(seed: number, count: number, every = 2): Moment[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: Moment[] = [];
  for (let i = 0; i < 6000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (i > 40 && dp.options.length > 2 && i % every === 0) out.push({ dp: structuredClone(dp), view: structuredClone(view), masked: structuredClone(masked) });
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  return out;
}

function choices(make: () => SearchAgent, ms: Moment[]): { picks: string[]; agent: SearchAgent } {
  const agent = make();
  return { picks: ms.map((m) => agent.decide(m.dp, m.dp.options, m.view, m.masked)), agent };
}

describe("a value model in the search agent", () => {
  it("is consulted: positions are valued by the model, and the choices differ from the weight sum's", () => {
    const m = model();
    const ms = moments(5, 40);
    expect(ms.length).toBeGreaterThanOrEqual(30);
    const withModel = choices(() => new SearchAgent({ registry, seed: 3, valueModel: m }), ms);
    const without = choices(() => new SearchAgent({ registry, seed: 3 }), ms);
    expect(m.evaluations).toBeGreaterThan(100);
    expect(withModel.agent.simulationFailures).toBe(0);
    // Not the same agent with a different label: somewhere the learned value decided otherwise.
    expect(withModel.picks.join("|")).not.toBe(without.picks.join("|"));
  }, 120_000);

  it("with the lookahead off, reproduces the plain agent's choices exactly (the control)", () => {
    const m = model();
    const ms = moments(5, 40);
    const a = choices(() => new SearchAgent({ registry, seed: 3, weights: { lookahead: 0 }, valueModel: m }), ms);
    const b = choices(() => new SearchAgent({ registry, seed: 3, weights: { lookahead: 0 } }), ms);
    expect(a.picks).toEqual(b.picks);
    // The model still ran (the "before" value is read), so equal is not "never consulted".
    expect(m.evaluations).toBeGreaterThan(50);
  }, 120_000);

  it("does not change its choice when what the seat cannot see is changed, and the model does see what the seat can", () => {
    let compared = 0;
    for (const { dp, view, masked } of moments(9, 14, 5)) {
      // Every other seat's secrets, rewritten: deck lists, and the hidden names of library cards.
      const perturbed: GameState = structuredClone(masked);
      for (const s of perturbed.seats) {
        if (s.id === dp.seat) continue;
        s.deckList = { library: ["Bogus Card", "Another Bogus Card"], crypt: ["Nobody"] } as NonNullable<typeof s.deckList>;
        s.library = s.library.map((c, k) => ({ ...c, name: k % 2 === 0 ? "Bogus Card" : c.name }));
      }
      const m = model();
      const a = new SearchAgent({ registry, seed: 11, valueModel: m }).decide(dp, dp.options, view, masked);
      const b = new SearchAgent({ registry, seed: 11, valueModel: m }).decide(dp, dp.options, view, perturbed);
      expect(b, `decision ${compared}`).toBe(a);
      // The model's reading of the position is unchanged by those secrets...
      expect(m.evaluate(redactFor(perturbed, dp.seat), dp.seat)).toEqual(m.evaluate(masked, dp.seat));
      // ...and POSITIVE CONTROL: it does change when something the seat CAN see (its own library composition) does.
      const mine = structuredClone(masked);
      const own = mine.seats.find((x) => x.id === dp.seat)!;
      expect(own.deckList, "the seat knows its own deck").toBeDefined();
      own.deckList = { ...own.deckList!, library: own.deckList!.library.slice(0, 3) } as NonNullable<typeof own.deckList>;
      expect(m.evaluate(redactFor(mine, dp.seat), dp.seat)).not.toEqual(m.evaluate(masked, dp.seat));
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(10);
  }, 120_000);
});

describe("the bench flag", () => {
  it("--search value=<model> seats the value-search agent as the challenger", () => {
    expect(settingsFromArgs(["--search", "value=models/value/x.json"]).challenger).toBe("value-search:models/value/x.json");
  });

  it("with lookahead 0 benches as a dead heat against the policy, labelled as value search", async () => {
    const s = benchSettings({ precons: ["Fifth Edition|Malkavian"], deals: 1, shardDeals: 1, challenger: `value-search:${FIXTURE},lookahead=0`, baseline: "balanced:norules", maxTurns: 60, seats: 5 });
    const r = await runBench(s, { workers: 0 });
    expect(r.overall.errors).toBe(0);
    expect(r.names[0]).toBe("search(value)");
    expect(r.overall.games).toBe(5);
    expect(Math.abs(r.overall.difference)).toBeLessThan(1e-9);
    expect(r.overall.significant).toBe(false);
    // Not empty for the wrong reason: points were scored.
    expect(r.overall.policies[0].meanVictoryPoints + r.overall.policies[1].meanVictoryPoints).toBeGreaterThan(0);
  }, 280_000);

  it("plays a short bench with the fixture model without an error", async () => {
    const s = benchSettings({ precons: ["Fifth Edition|Hecata"], deals: 1, shardDeals: 1, challenger: `value-search:${FIXTURE}`, baseline: "balanced", maxTurns: 6, seats: 4 });
    const r = await runBench(s, { workers: 0 });
    expect(r.overall.errors).toBe(0);
    expect(r.names).toEqual(["search(value)", "Balanced"]);
    expect(r.records).toHaveLength(4);
  }, 280_000);
});
