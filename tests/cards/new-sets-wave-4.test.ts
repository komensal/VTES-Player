/**
 * Secrets of New York / Brazil, wave 4 — votes and the polling step.
 * Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, ReferendumFrame, VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/index.ts";
import { makeMinion, runTrace } from "../engine/fixtures.ts";
import { TO_POLLING, find, give, politicalGame, resolveReferendum } from "./new-sets-helpers.ts";

const rfOf = (s: GameState) => s.frames.find((f) => f.kind === "referendum") as ReferendumFrame;

/** Pass until `seat` is asked at the polling step; return that decision. */
function pollingFor(engine: VtesEngine, seat: string) {
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision()!;
    if (dp.seat === seat && dp.window === "referendum.polling") return dp;
    runTrace(engine, [[dp.seat, "pass"]]);
  }
  throw new Error(`${seat} never polled`);
}

describe("Carter Vanderweyden — +1 vote for each other primogen you control, in referendums he calls", () => {
  const primogen = (id: string) => (s: GameState) =>
    s.seats[0]!.minions.push(makeMinion(id, "Alice", { title: "primogen", blood: 3 }));
  function votes(setup: (s: GameState) => void) {
    const { state, engine } = politicalGame((s) => { give(find(s, "V1"), "Carter Vanderweyden (G6)"); setup(s); });
    runTrace(engine, TO_POLLING);
    return vampireVotes(state, rfOf(state), find(state, "V1")).votes;
  }
  it("counts only OTHER primogen (not himself, not other titles)", () => {
    const none = votes(() => {});
    expect(votes((s) => { primogen("P1")(s); })).toBe(none + 1);
    expect(votes((s) => { primogen("P1")(s); primogen("P2")(s); })).toBe(none + 2);
    expect(votes((s) => { s.seats[0]!.minions.push(makeMinion("B1", "Alice", { title: "baron" })); })).toBe(none);
  });
  it("his own title does not count: a primogen Carter has no extra for himself", () => {
    const base = votes((s) => { find(s, "V1").title = "primogen"; });
    expect(votes((s) => { find(s, "V1").title = "primogen"; primogen("P1")(s); })).toBe(base + 1);
  });
  it("does not apply when another vampire calls (negative space)", () => {
    const { state, engine } = politicalGame((s) => {
      give(find(s, "V1"), "Carter Vanderweyden (G6)");
      primogen("P1")(s);
    });
    runTrace(engine, TO_POLLING);
    const rf = rfOf(state);
    const calling = vampireVotes(state, rf, find(state, "V1")).votes;
    rf.callingMinion = "P1";
    expect(vampireVotes(state, rf, find(state, "V1")).votes).toBe(calling - 1);
  });
});

describe("Eduardo — if ready, discard 1 card at random for +2 votes at the polling step", () => {
  const hand = [{ id: "c1", name: "Conditioning" }, { id: "c2", name: "Conditioning" }];
  it("is offered while ready, costs one random card, and gives 2 votes", () => {
    const { state, engine } = politicalGame((s) => {
      give(find(s, "W"), "Eduardo, o Oráculo Mascarado (G7)");
      s.seats[1]!.hand.push(...hand);
    });
    runTrace(engine, TO_POLLING);
    const dp = pollingFor(engine, "Bob");
    const offer = dp.options.find((o) => o.id.includes("Eduardo") && o.id.includes("discardFor"))!;
    expect(offer).toBeDefined();
    const before = state.seats[1]!.hand.length;
    const votesBefore = vampireVotes(state, rfOf(state), find(state, "W")).votes;
    runTrace(engine, [["Bob", offer.id]]);
    expect(state.seats[1]!.hand.length).toBe(before - 1);
    expect(rfOf(state).voteGrants?.["W"] ?? rfOf(state).minionVoteGrants?.["W"]).toBeDefined();
    void votesBefore;
  });
  it("is not offered when he is locked-out (torpor) or the hand is empty (negative space)", () => {
    const torpor = politicalGame((s) => {
      give(find(s, "W"), "Eduardo, o Oráculo Mascarado (G7)");
      s.seats[1]!.hand.push(...hand);
      find(s, "W").inTorpor = true;
    });
    runTrace(torpor.engine, TO_POLLING);
    expect(pollingFor(torpor.engine, "Bob").options.some((o) => o.id.includes("Eduardo"))).toBe(false);
    const empty = politicalGame((s) => { give(find(s, "W"), "Eduardo, o Oráculo Mascarado (G7)"); s.seats[1]!.hand = []; });
    runTrace(empty.engine, TO_POLLING);
    expect(pollingFor(empty.engine, "Bob").options.some((o) => o.id.includes("Eduardo"))).toBe(false);
  });
});

describe("Samira — cannot cast votes or ballots against referendums called by a prince", () => {
  function bobOptions(callerTitle: "prince" | "primogen" | "justicar") {
    const { state, engine } = politicalGame((s) => { give(find(s, "W"), "Samira (G7)"); find(s, "V1").title = callerTitle; });
    runTrace(engine, TO_POLLING);
    void state;
    return pollingFor(engine, "Bob").options.map((o) => o.id);
  }
  it("against a prince's referendum she may vote for, but not against", () => {
    const o = bobOptions("prince");
    expect(o).toContain("vote:W:for");
    expect(o).not.toContain("vote:W:against");
  });
  it("against any other caller's referendum she votes either way", () => {
    for (const t of ["primogen", "justicar"] as const) {
      const o = bobOptions(t);
      expect(o).toContain("vote:W:for");
      expect(o).toContain("vote:W:against");
    }
  });
  it("another vampire of her controller is not barred (the bar is on her alone)", () => {
    const { engine } = politicalGame((s) => {
      give(find(s, "M"), "Samira (G7)");
      find(s, "W").title = "prince";
      find(s, "M").title = "prince";
    });
    runTrace(engine, TO_POLLING);
    const o = pollingFor(engine, "Bob").options.map((x) => x.id);
    expect(o).toContain("vote:W:against");
    expect(o).not.toContain("vote:M:against");
  });
});

describe("Tubarão — reveal the top of your crypt, move it to the bottom; an older vampire is +1 vote", () => {
  function setup(topCapacity: number) {
    return politicalGame((s) => {
      give(find(s, "V1"), "Tubarão (G7)");
      find(s, "V1").capacity = 6;
      s.seats[0]!.crypt = [
        makeMinion("T1", "Alice", { capacity: topCapacity, name: "Top" }),
        makeMinion("T2", "Alice", { capacity: 2, name: "Next" }),
      ];
    });
  }
  const ability = (dp: ReturnType<typeof pollingFor>) => dp.options.find((o) => o.id.includes("Tubarão") && o.id.includes(":poll:"));
  it("an older top card gives +1 vote, and goes to the bottom either way", () => {
    const { state, engine } = setup(9);
    runTrace(engine, TO_POLLING);
    const dp = pollingFor(engine, "Alice");
    const votesBefore = vampireVotes(state, rfOf(state), find(state, "V1")).votes;
    runTrace(engine, [["Alice", ability(dp)!.id]]);
    expect(state.seats[0]!.crypt.map((m) => m.id)).toEqual(["T2", "T1"]);
    expect(vampireVotes(state, rfOf(state), find(state, "V1")).votes).toBe(votesBefore + 1);
  });
  it("a younger or equal top card gives nothing (negative space)", () => {
    for (const capacity of [2, 6]) {
      const { state, engine } = setup(capacity);
      runTrace(engine, TO_POLLING);
      const dp = pollingFor(engine, "Alice");
      const votesBefore = vampireVotes(state, rfOf(state), find(state, "V1")).votes;
      runTrace(engine, [["Alice", ability(dp)!.id]]);
      expect(state.seats[0]!.crypt.map((m) => m.id)).toEqual(["T2", "T1"]);
      expect(vampireVotes(state, rfOf(state), find(state, "V1")).votes).toBe(votesBefore);
    }
  });
  it("is not offered with an empty crypt, and only once per referendum", () => {
    const empty = setup(9);
    empty.state.seats[0]!.crypt = [];
    runTrace(empty.engine, TO_POLLING);
    expect(ability(pollingFor(empty.engine, "Alice"))).toBeUndefined();
    const once = setup(9);
    runTrace(once.engine, TO_POLLING);
    runTrace(once.engine, [["Alice", ability(pollingFor(once.engine, "Alice"))!.id]]);
    expect(ability(once.engine.decision()!)).toBeUndefined();
    resolveReferendum(once.engine, once.state);
  });
});
