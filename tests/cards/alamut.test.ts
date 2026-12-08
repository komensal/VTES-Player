/**
 * Alamut (100037) — a counter location. Accumulate: after a Banu Haqim you
 * control successfully bleeds, add the pool lost as counters. Spend: during
 * polling, burn X counters for +X votes.
 */

import { describe, expect, it } from "vitest";
import type { PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function alamut(counters: number): PermanentInPlay {
  return { card: { id: "al1", name: "Alamut" }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"], counters };
}

function politicalActionTrace(prefix: string): Array<[string, string]> {
  return [
    ["Alice", prefix],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}

describe("Alamut (100037)", () => {
  it("gains counters equal to the pool lost when a Banu Haqim bleeds", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    v1.clan = "Banu Haqim";
    v1.bleedAmount = 2;
    state.seats[0]!.permanents.push(alamut(0));
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // effects
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // resolve
    ]);

    expect(state.seats[0]!.permanents.find((p) => p.card.id === "al1")!.counters).toBe(2);
  });

  it("burns counters during polling to give a LOCKED vampire votes", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.locked = true;
    state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    state.seats[0]!.permanents.push(alamut(3));
    state.seats[0]!.hand.push({ id: "krc1", name: "Kine Resources Contested" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ...politicalActionTrace("play:Kine Resources Contested"),
      ["Alice", "terms:Bob=2,Carol=2"],
      ["Alice", "ability:Alamut:al1:votes:V1:2"], // burn 2 → V1 gets +2 votes
      ["Alice", "vote:V1:for"], // V1's own votes (p. 28)
      ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"],
    ]);

    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 2 });
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "al1")!.counters).toBe(1); // 3 − 2
  });

  it("offers the master at 1 pool: the printed text has no survival guard", () => {
    const state = threeSeatGame();
    state.seats[0]!.pool = 1;
    state.seats[0]!.minions[0]!.clan = "Banu Haqim";
    state.seats[0]!.hand.push({ id: "al", name: "Alamut" });
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Alamut"))).toBe(true);
  });

  it("does not gain counters for another clan's successful bleed", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Ventrue";
    state.seats[0]!.permanents.push(alamut(0));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "al1")!.counters).toBe(0);
  });

  it("offers X only up to the available counters and nothing at zero", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(alamut(2));
    state.seats[0]!.hand.push({ id: "krc1", name: "Kine Resources Contested" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ...politicalActionTrace("play:Kine Resources Contested"),
      ["Alice", "terms:Bob=2,Carol=2"],
    ]);
    const ids = engine.decision()!.options.map((option) => option.id);
    expect(ids).toContain("ability:Alamut:al1:votes:V1:1");
    expect(ids).toContain("ability:Alamut:al1:votes:V1:2");
    expect(ids).not.toContain("ability:Alamut:al1:votes:V1:3");

    const empty = threeSeatGame();
    empty.seats[0]!.permanents.push(alamut(0));
    empty.seats[0]!.hand.push({ id: "krc1", name: "Kine Resources Contested" });
    const emptyEngine = new VtesEngine(empty, testRegistry);
    runTrace(emptyEngine, [
      ...politicalActionTrace("play:Kine Resources Contested"),
      ["Alice", "terms:Bob=2,Carol=2"],
    ]);
    expect(emptyEngine.decision()!.options.some((option) => option.id.startsWith("ability:Alamut"))).toBe(false);
  });
});
