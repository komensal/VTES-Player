/**
 * The planner core (openspec siec-wartosci, tasks 6.1 to 6.3; docs/value-network-design.md §9).
 *
 * The model is the committed fixture (random weights): the tests are about what is simulated,
 * what the simulation may know, the budget and the determinism, not about playing strength.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { LegalOption } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { turnOfState } from "../../../src/ai/intent-tactician.ts";
import { validateIntent } from "../../../src/ai/intent.ts";
import { generateCandidates, MAX_CANDIDATES } from "../../../src/ai/value/candidates.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { OPPONENT_KINDS, OpponentModel, planTurn, simulateTurn } from "../../../src/ai/value/planner.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, positions, registry, table } from "./helpers.ts";

const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json"), "utf-8")), registryCardList());

interface Turn {
  seat: string;
  masked: GameState;
  turn: number;
}

/** The first decision of several turns of a seeded game, with the masked state the seat sees there. */
function turnStarts(seed: number, from: number, count: number): Turn[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 60 }), registry);
  const players = agentsFor(seed);
  const out: Turn[] = [];
  let last = 0;
  for (let i = 0; i < 20000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const t = turnOfState(engine.state);
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (t && t.turn > last && t.seat === dp.seat) {
      last = t.turn;
      if (t.turn >= from) out.push({ seat: dp.seat, masked: structuredClone(masked), turn: t.turn });
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  return out;
}

describe("the candidate list (task 6.1)", () => {
  const states = positions(17, [300, 900, 1400]);
  const labels = (i: number, seat: string): string[] => generateCandidates(viewFor(states[i]!, seat)).map((c) => c.label);

  it("is pinned on fixture positions: the empty intent first, then the postures, targets and reserves", () => {
    expect(labels(0, "A")).toEqual(["empty", "build", "pressure", "defend", "race", "pressure>B", "race>B", "build+inf:A-c6", "build+inf:A-c7"]);
    expect(labels(0, "C")).toEqual([
      "empty", "build", "pressure", "defend", "race", "pressure>D", "race>D", "build+inf:C-c4", "build+inf:C-c9",
      "defend+reserve:C-c3", "build+reserve:C-c3", "pressure+reserve:C-c3",
    ]);
    expect(labels(1, "C")).toEqual([
      "empty", "build", "pressure", "defend", "race", "pressure>D", "race>D", "build+inf:C-c9",
      "defend+reserve:C-c4", "build+reserve:C-c4", "pressure+reserve:C-c4", "race+reserve:C-c4",
    ]);
    expect(labels(2, "C")).toEqual([
      "empty", "build", "pressure", "defend", "race", "pressure>D", "race>D",
      "defend+reserve:C-c9", "build+reserve:C-c9", "pressure+reserve:C-c9", "race+reserve:C-c9",
    ]);
  });

  it("holds at most twelve, every candidate passes validateIntent whole, and labels are unique", () => {
    for (let i = 0; i < states.length; i++) {
      for (const seat of ["A", "B", "C", "D", "E"]) {
        const cands = generateCandidates(viewFor(states[i]!, seat));
        expect(cands.length).toBeGreaterThanOrEqual(5);
        expect(cands.length).toBeLessThanOrEqual(MAX_CANDIDATES);
        expect(cands[0]!.label).toBe("empty");
        expect(new Set(cands.map((c) => c.label)).size).toBe(cands.length);
        for (const c of cands) {
          const v = validateIntent(c.intent);
          expect(v.dropped, `${c.label}`).toEqual([]);
          expect(v.intent).toEqual(c.intent);
        }
      }
    }
  });
});

describe("the simulated turn and its opponents (task 6.2)", () => {
  const starts = turnStarts(5, 4, 22);

  it("runs a turn out to the start of the next turn on a copy, leaving the real state untouched", () => {
    const t = starts[0]!;
    const before = JSON.stringify(t.masked);
    const sim = simulateTurn(t.masked, t.seat, { reason: "x" }, { registry }, 1, 2);
    expect(JSON.stringify(t.masked)).toBe(before);
    expect(sim.decisions).toBeGreaterThan(5);
    expect(sim.reachedNextTurn).toBe(true);
    expect(turnOfState(sim.state)!.turn).toBeGreaterThan(t.turn);
  });

  it("never lets an opponent play a card from hand, and does let a ready prey minion attempt a block", () => {
    let blocks = 0;
    let passes = 0;
    for (const t of starts) {
      // The PASSIVE model (the old planner); the reacting one has its own tests (planner-reactive.test.ts).
      const sim = simulateTurn(t.masked, t.seat, { posture: "race", reason: "x" }, { registry, opponents: "passive" }, 1, 2);
      expect(sim.opponent.cardsPlayed).toBe(0);
      blocks += sim.opponent.blocks;
      passes += sim.opponent.passes;
      // Negative space on the log itself: every card played in the simulated turn was played by the planning seat.
      const played = sim.state.eventLog.slice(t.masked.eventLog.length).filter((e) => (e as { type: string }).type === "CardPlayed");
      for (const e of played) expect((e as unknown as { seat?: string }).seat ?? t.seat).toBe(t.seat);
    }
    // POSITIVE CONTROL: the model is not a fixture that does nothing. Blocks were attempted, and passes made.
    expect(blocks).toBeGreaterThan(3);
    expect(passes).toBeGreaterThan(20);
  }, 120_000);

  it("answers only the kinds a seat can judge from what is face up, whatever the options offer", () => {
    expect([...OPPONENT_KINDS].sort()).toEqual(["castVote", "chooseStrike", "declareBlock"]);
    // A decision that offers a card from hand and a pass: it passes, even though the card scores well.
    const model = new OpponentModel(3);
    const t = starts[3]!;
    const engine = new VtesEngine(structuredClone(t.masked), registry);
    let tested = 0;
    for (let i = 0; i < 400 && tested < 15; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const hasCard = dp.options.some((o) => o.kind === "playCard");
      const hasPass = dp.options.some((o) => o.kind === "pass");
      const id = model.decide(dp, dp.options, view);
      const chosen = dp.options.find((o: LegalOption) => o.id === id)!;
      if (hasCard && hasPass) {
        expect(chosen.kind).not.toBe("playCard");
        tested++;
      }
      engine.choose(id);
    }
    expect(tested).toBeGreaterThan(3);
  });
});

describe("rating, budget and determinism (task 6.3)", () => {
  const starts = turnStarts(5, 6, 4);
  const m = model();

  it("gives the same intent and the same candidate log for the same state, seed and model", () => {
    for (const t of starts) {
      const a = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, now: () => 0 });
      const b = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, now: () => 0 });
      expect(a.ok && b.ok).toBe(true);
      if (!a.ok || !b.ok) return;
      expect(b.intent).toEqual(a.intent);
      expect(b.comment).toBe(a.comment);
      expect(b.candidates).toEqual(a.candidates);
      expect(a.rated).toBe(a.generated);
      expect(a.cutBy).toBe("none");
    }
    // The seed matters: the library orders differ, so the estimates do.
    const t = starts[0]!;
    const x = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, now: () => 0 });
    const y = planTurn(t.masked, t.seat, { registry, model: m, seed: 8, now: () => 0 });
    expect(x.ok && y.ok && x.comment !== y.comment).toBe(true);
  }, 120_000);

  it("rates the empty intent first and keeps it on a tie", () => {
    const t = starts[0]!;
    const r = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, now: () => 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.candidates[0]!.label).toBe("empty");
    // A model that rates every position alike: nothing beats the empty intent.
    const flat = ValueModel.parse(JSON.parse(readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json"), "utf-8")), registryCardList());
    (flat as unknown as { evaluate: () => { vp: number; ousted: number } }).evaluate = () => ({ vp: 1.5, ousted: 0.1 });
    const tie = planTurn(t.masked, t.seat, { registry, model: flat, seed: 7, now: () => 0 });
    expect(tie.ok && tie.chosen).toBe("empty");
    // POSITIVE CONTROL: a model that prefers a later candidate does move the choice off the empty intent.
    let n = 0;
    const lean = ValueModel.parse(JSON.parse(readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json"), "utf-8")), registryCardList());
    (lean as unknown as { evaluate: () => { vp: number; ousted: number } }).evaluate = () => ({ vp: 1 + (n++ >= 2 ? 1 : 0), ousted: 0.1 });
    const moved = planTurn(t.masked, t.seat, { registry, model: lean, seed: 7, now: () => 0 });
    expect(moved.ok && moved.chosen).not.toBe("empty");
  }, 120_000);

  it("adopts the best so far when the work budget runs out, and says how many were rated", () => {
    const t = starts[1]!;
    const r = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, workBudget: 60, now: () => 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cutBy).toBe("budget");
    expect(r.rated).toBeLessThan(r.generated);
    expect(r.rated).toBeGreaterThanOrEqual(1);
    expect(r.candidates[0]!.label).toBe("empty");
    expect(r.comment).toContain(`rated ${r.rated}/${r.generated}`);
    expect(r.comment).toContain("cut by budget");
    // What it adopted is the best of what it rated.
    const best = Math.max(...r.candidates.filter((c) => c.value !== null).map((c) => c.value!));
    expect(r.candidates.find((c) => c.label === r.chosen)!.value).toBe(best);
  }, 120_000);

  it("stops at the wall-clock cap, adopts the best so far and marks the plan as cut by the clock", () => {
    const t = starts[1]!;
    let tick = 0;
    // The clock jumps 900 ms at every reading: the cap (2 s) is reached after a few simulations.
    const r = planTurn(t.masked, t.seat, { registry, model: m, seed: 7, now: () => (tick += 900) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cutBy).toBe("clock");
    expect(r.comment).toContain("cut by clock");
    expect(r.rated).toBeLessThan(r.generated);
    expect(r.candidates[0]!.value).not.toBeNull();
  }, 120_000);

  it("reports a failure, with the counts, when every simulation throws", () => {
    const t = starts[0]!;
    const broken = model();
    (broken as unknown as { evaluate: () => never }).evaluate = () => {
      throw new Error("engine error in the simulated turn");
    };
    const r = planTurn(t.masked, t.seat, { registry, model: broken, seed: 7, now: () => 0 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.failures).toBeGreaterThan(0);
    expect(r.reason).toMatch(/every simulation/);
  }, 120_000);
});

describe("what the planner may know (boundary)", () => {
  const m = model();
  // The PASSIVE planner reads no other seat's cards at all, so even names written into the masked copy are
  // ignored. The reacting planner treats a named hand card as one it was shown; its boundary test changes the
  // LIVE state and redacts it (planner-reactive.test.ts).
  it("adopts the same intent when another seat's hand, library and deck list are changed", () => {
    for (const t of turnStarts(5, 7, 3)) {
      const perturbed = structuredClone(t.masked);
      for (const s of perturbed.seats) {
        if (s.id === t.seat) continue;
        s.deckList = { library: ["Bogus Card", "Another Bogus Card"], crypt: ["Nobody"] } as NonNullable<typeof s.deckList>;
        s.library = s.library.map((c, k) => ({ ...c, name: k % 2 === 0 ? "Bogus Card" : c.name }));
        s.hand = s.hand.map((c) => ({ ...c, name: "Bogus Card" }));
      }
      const a = planTurn(t.masked, t.seat, { registry, model: m, seed: 3, now: () => 0, opponents: "passive" });
      const b = planTurn(perturbed, t.seat, { registry, model: m, seed: 3, now: () => 0, opponents: "passive" });
      expect(a.ok && b.ok).toBe(true);
      if (!a.ok || !b.ok) return;
      expect(b.intent).toEqual(a.intent);
      expect(b.comment).toBe(a.comment);
    }
  }, 120_000);
});

describe("a plan never changes the live game (openspec siec-wartosci-v2, V0)", () => {
  const m = model();
  /** The live state at the first decision of `seat`'s turn `turn` or later, and the engine holding it. */
  function liveTurnStart(seed: number, from: number): { engine: VtesEngine; seat: string } {
    const engine = new VtesEngine(table(seed, { maxTurns: 60 }), registry);
    const players = agentsFor(seed);
    for (let i = 0; i < 20000; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const t = turnOfState(engine.state);
      if (t && t.turn >= from && t.seat === dp.seat) return { engine, seat: dp.seat };
      engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
    }
    throw new Error("no turn start found");
  }

  it("leaves the live state byte-identical when the planning seat has no deck list (a snapshot deck)", () => {
    const { engine, seat } = liveTurnStart(5, 6);
    // A snapshot deck has no deck list: this is the case that used to hand the live projection to the simulation.
    const own = engine.state.seats.find((s) => s.id === seat)!;
    delete own.deckList;
    const before = JSON.stringify(engine.state);
    const r = planTurn(redactFor(engine.state, seat), seat, { registry, model: m, seed: 11, workBudget: 400, now: () => 0 });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(engine.state)).toBe(before);
    // …and the game goes on from where it was.
    expect(engine.decision()?.seat).toBe(seat);
  }, 120_000);

  it("leaves the live state byte-identical with a deck list too", () => {
    const { engine, seat } = liveTurnStart(9, 5);
    const before = JSON.stringify(engine.state);
    const r = planTurn(redactFor(engine.state, seat), seat, { registry, model: m, seed: 11, workBudget: 400, now: () => 0 });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(engine.state)).toBe(before);
  }, 120_000);
});
