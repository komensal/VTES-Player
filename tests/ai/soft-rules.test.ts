// The owner's soft rules and the deeper-search knobs (docs/value-search-bot-design.md §7–8).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { SeatId } from "../../src/engine/state.ts";
import { HeuristicAgent, DEFAULT_WEIGHTS } from "../../src/ai/heuristic.ts";
import { SearchAgent } from "../../src/ai/search.ts";
import { deckType, desperate } from "../../src/ai/soft-rules.ts";
import { parseValueModel } from "../../src/ai/value/load.ts";
import { trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { TRAINING_REGISTRY } from "../../src/ui/training-games.ts";
import { policyFromName } from "../../scripts/value/policies.ts";

const model = parseValueModel(JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "value", "model.json"), "utf-8")));

const tagged = (o: LegalOption, tag: string): boolean => o.kind === "playCard" && (o.effects ?? []).some((e) => e.tag === tag);

/** A trial table (it deals wake reactions) played by plain Balanced; every option scored with the rules off and on. */
function compare(deal: number, limit = 2500): Array<{ dp: DecisionPoint; o: LegalOption; off: number; on: number; desperate: boolean }> {
  const engine = new VtesEngine(trialDealState(trialTableDeal(7, deal)), TRAINING_REGISTRY);
  const off = new HeuristicAgent({ seed: 3 });
  const on = new HeuristicAgent({ seed: 3, weights: { softRules: 1 } });
  const out: Array<{ dp: DecisionPoint; o: LegalOption; off: number; on: number; desperate: boolean }> = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const d = desperate(view);
    for (const o of dp.options) out.push({ dp, o, off: off.score(o, dp, view), on: on.score(o, dp, view), desperate: d });
    engine.choose(off.decide(dp, dp.options, view));
  }
  return out;
}

describe("the owner's soft rules (§7)", () => {
  it("are off by default: the default weights carry softRules 0", () => {
    expect(DEFAULT_WEIGHTS.softRules).toBe(0);
    expect(DEFAULT_WEIGHTS.ruleNudge).toBeGreaterThan(DEFAULT_WEIGHTS.pass);
  });

  it("type a deck from its card types", () => {
    expect(deckType(Array(20).fill("Immortal Grapple").concat(Array(40).fill("Blood Doll")))).toBe("fighter");
    expect(deckType(Array(20).fill("Lost in Crowds").concat(Array(40).fill("Blood Doll")))).toBe("racer");
    expect(deckType(Array(60).fill("Blood Doll"))).toBe("mixed");
    expect(deckType([])).toBe("mixed");
  });

  it("hold a lone wake card that cannot lead to a block, and change no option no rule reads", () => {
    const rows = [0, 1, 2].flatMap((d) => compare(d));
    const ruleReads = (o: LegalOption): boolean =>
      (o.kind === "playCard" && (o.effects ?? []).length > 0) || o.kind === "declareBlock" || o.kind === "castVote" || (o.kind === "useAbility" && o.params["dir"] !== undefined);
    // Negative space: a score moves only on an option some rule reads.
    const moved = rows.filter((r) => r.on !== r.off);
    expect(moved.length).toBeGreaterThan(0);
    for (const r of moved) expect(ruleReads(r.o)).toBe(true);
    // The wake rule: a wake play is marked down, by exactly one nudge, only for a lone wake and a seat not desperate.
    const wakes = rows.filter((r) => tagged(r.o, "wake"));
    expect(wakes.length).toBeGreaterThan(0);
    const held = wakes.filter((r) => r.on < r.off);
    expect(held.length).toBeGreaterThan(0);
    for (const r of held) {
      expect(r.desperate).toBe(false);
      const inHand = new Set(r.dp.options.filter((o) => tagged(o, "wake")).map((o) => o.id.split(":").pop()));
      expect(inHand.size).toBeLessThan(2);
    }
    // And a desperate seat's wake is never marked down.
    for (const r of wakes.filter((x) => x.desperate)) expect(r.on).toBeGreaterThanOrEqual(r.off);
  }, 300_000);

  it("are reachable from the bench names", () => {
    expect(policyFromName("balanced:rules").name).toBe("Balanced+rules");
    expect(() => policyFromName("balanced:nonsense")).toThrow();
  });
});

describe("deeper search (§8)", () => {
  const play = (opts: { samples?: number; replies?: "pass" | "model" }, limit = 300): { chosen: string[]; agent: SearchAgent } => {
    const engine = new VtesEngine(trialDealState(trialTableDeal(7, 0)), TRAINING_REGISTRY);
    const agent = new SearchAgent({ registry: TRAINING_REGISTRY, seed: 4, valueModel: model, ...opts });
    const other = new HeuristicAgent({ seed: 4 });
    const seat: SeatId = engine.state.seats[0]!.id;
    const chosen: string[] = [];
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const id = dp.seat === seat ? agent.decide(dp, dp.options, view, redactFor(engine.state, dp.seat)) : other.decide(dp, dp.options, view);
      if (dp.seat === seat) chosen.push(id);
      engine.choose(id);
    }
    return { chosen, agent };
  };

  it("samples=1 and replies=pass are the plain search", () => {
    const plain = play({});
    const same = play({ samples: 1, replies: "pass" });
    expect(same.chosen).toEqual(plain.chosen);
    expect(same.agent.simulationsRun).toBe(plain.agent.simulationsRun);
  }, 300_000);

  it("samples=2 values every candidate over two decks", () => {
    const plain = play({}, 120);
    const two = play({ samples: 2 }, 120);
    expect(two.agent.simulationsRun).toBeGreaterThan(plain.agent.simulationsRun * 1.5);
  }, 300_000);

  it("replies=model lets the simulated table block, and the plain search never does", () => {
    const plain = play({}, 600);
    const model = play({ replies: "model" }, 600);
    expect(plain.agent.modelledBlocks).toBe(0);
    expect(model.agent.modelledBlocks).toBeGreaterThan(0);
  }, 300_000);

  it("are reachable from the bench names", () => {
    expect(policyFromName("value-search:tests/fixtures/value/model.json,rules,samples=3,replies=model").name).toBe("search(value, rules, samples=3, replies)");
    expect(() => policyFromName("value-search:tests/fixtures/value/model.json,samples=0")).toThrow();
  });
});
