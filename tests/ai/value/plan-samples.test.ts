/**
 * Policy head stage 1: recording the planner's decisions (docs/policy-head-design.md §1, §2, §5).
 *
 * The planner itself needs a trained model; what is tested here is the RECORDING, with a stand-in planner that
 * exposes `lastPlan` exactly as `PlannerStrategist` does: a fresh plan object on each of its own turns, rated
 * over the very candidates the generator makes from its view.
 */

import { describe, expect, it } from "vitest";
import type { Agent, PlayerView } from "../../../src/engine/agent.ts";
import { viewFor } from "../../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { CANDIDATE_CLASSES, candidateClasses, generateCandidates } from "../../../src/ai/value/candidates.ts";
import { encodingLayout } from "../../../src/ai/value/encode.ts";
import { registryVocabulary } from "../../../src/ai/value/registry-vocab.ts";
import { playValueGame } from "../../../src/ai/value/selfplay-game.ts";
import type { PlanResponse } from "../../../src/ai/value/planner-strategist.ts";
import { planLine } from "../../../scripts/value/shard.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const vocab = registryVocabulary();

describe("candidate classes (§1)", () => {
  it("maps every label the generator makes to its fixed class, build+inf by position", () => {
    const labels = ["empty", "build", "pressure", "defend", "race", "pressure>B", "race>B", "build+inf:A-u3", "build+inf:A-u1",
      "defend+reserve:A-m1", "build+reserve:A-m1", "pressure+reserve:A-m1", "race+reserve:A-m1"];
    expect(candidateClasses(labels)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(CANDIDATE_CLASSES).toBe(13);
    // A list without the prey and influence entries keeps the classes, not the positions.
    expect(candidateClasses(["empty", "race", "build+inf:X", "race+reserve:m"])).toEqual([0, 4, 7, 12]);
  });

  it("refuses a label it has no class for, and a third influence target", () => {
    expect(() => candidateClasses(["empty", "bluff"])).toThrow(/no policy class/);
    expect(() => candidateClasses(["build+inf:a", "build+inf:b", "build+inf:c"])).toThrow(/third/);
  });
});

/** Plays like `inner`, and at the first decision of each of its own turns "plans": rates every generated
 *  candidate by a fixed rule and adopts the second best. */
class StandInPlanner implements Agent {
  lastPlan: { round: number; triggers: []; result: PlanResponse } | null = null;
  made: Array<{ labels: string[]; chosen: string; values: number[] }> = [];
  private lastTurn = -1;
  constructor(readonly inner: Agent, readonly seat: string) {}
  decide(dp: DecisionPoint, options: LegalOption[], view: PlayerView, masked?: GameState): string {
    const turn = masked?.frames.find((f) => f.kind === "turn");
    if (masked && turn?.kind === "turn" && turn.turnNumber !== this.lastTurn && turn.seat === this.seat) {
      this.lastTurn = turn.turnNumber;
      const cands = generateCandidates(viewFor(masked, this.seat));
      const values = cands.map((_, i) => (i * 37) % 11 / 10);
      const order = values.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
      const pick = cands[order[Math.min(1, order.length - 1)]![1]]!;
      // The budget "cut" the last candidate: it is offered but not rated.
      const rated = cands.slice(0, -1).map((c, i) => ({ label: c.label, intent: c.intent, value: values[i]!, orders: 2, survivor: i % 2 === 0 }));
      this.lastPlan = {
        round: turn.turnNumber, triggers: [],
        result: { ok: true, intent: pick.intent, chosen: pick.label, candidates: rated, generated: cands.length, rated: rated.length, cutBy: "budget",
          work: 1, failures: 0, comment: "", say: "", mode: "reactive", opponentCards: 0 },
      };
      this.made.push({ labels: cands.map((c) => c.label), chosen: pick.label, values });
    }
    return this.inner.decide(dp, options, view, masked);
  }
}

function game(record: boolean, alsoV2 = false) {
  const agents = agentsFor(5);
  const planner = new StandInPlanner(agents["A"]!, "A");
  // Wrapped once more, as ExploringAgent wraps a table bot: the recorder follows `inner`.
  const wrapper: Agent = { decide: (dp, o, v, m) => planner.decide(dp, o, v, m), ...({ inner: planner } as object) } as Agent;
  const played = playValueGame({
    index: 3, seed: 5, state: table(5, { maxTurns: 12 }), agents: { ...agents, A: wrapper }, registry, vocab,
    ...(record ? { plans: { alsoV2 } } : {}),
  });
  return { played, planner };
}

describe("plan samples in self-play (§5 stage 1)", () => {
  const { played, planner } = game(true, true);

  it("records one sample per plan the seat made, with the offered classes, values, survivors and the adopted class", () => {
    expect(played.error).toBeUndefined();
    expect(planner.made.length).toBeGreaterThan(2);
    expect(played.plans).toHaveLength(planner.made.length);
    played.plans.forEach((p, i) => {
      const m = planner.made[i]!;
      expect(p.seat).toBe("A");
      expect(p.game).toBe(3);
      expect(p.offered).toEqual(candidateClasses(m.labels));
      // The cut candidate is still offered, with no value.
      expect(p.values).toEqual([...m.values.slice(0, -1), null]);
      expect(p.survivors.slice(0, -1)).toEqual(m.labels.slice(0, -1).map((_, k) => k % 2 === 0));
      expect(p.chosen).toBe(p.offered[m.labels.indexOf(m.chosen)]);
      expect(p.enc.scalars).toHaveLength(encodingLayout(1).scalars);
      expect(p.enc2!.scalars).toHaveLength(encodingLayout(2).scalars);
    });
    // The sample is taken from the planning seat's own view of its turn.
    expect(new Set(played.plans.map((p) => p.turn)).size).toBe(played.plans.length);
  });

  it("is off by default, and recording changes nothing else about the game", () => {
    const off = game(false);
    expect(off.played.plans).toEqual([]);
    expect(off.played.commands).toEqual(played.commands);
    expect(off.played.samples.map((s) => s.enc)).toEqual(played.samples.map((s) => s.enc));
  });

  it("a plan line carries every field the trainer needs", () => {
    const line = JSON.parse(planLine(played.plans[0]!));
    expect(Object.keys(line).sort()).toEqual(["c", "e", "e2", "g", "o", "p", "s", "s2", "sv", "t", "v"]);
    expect(line.o).toEqual(played.plans[0]!.offered);
    expect(line.v.at(-1)).toBeNull();
    expect(line.sv.every((x: number) => x === 0 || x === 1)).toBe(true);
  });
});
