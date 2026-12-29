/**
 * The three search fixes from the 2026-12-28 review, each behind its own switch until a bench proves it:
 * `ownVotes` (the searching seat votes in its own simulated referendums), `vpFloor` (a live seat is worth at
 * least its banked VP) and `coverCards` (the candidate cap keeps the best option of every card).
 */
import { describe, expect, it } from "vitest";
import { SearchAgent, coverShortlist } from "../../../src/ai/search.ts";
import { buildHandlerRegistry } from "../../../src/cards/effects/cards.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import type { LegalOption } from "../../../src/engine/options.ts";
import { newCycle } from "../../../src/engine/state.ts";
import type { GameState, ReferendumFrame } from "../../../src/engine/state.ts";
import type { ValueModel } from "../../../src/ai/value/model.ts";
import { makeMinion, threeSeatGame } from "../../engine/fixtures.ts";

const registry = buildHandlerRegistry();
const opt = (id: string, kind: string, name?: string): LegalOption => ({ id, kind, label: id, ...(name ? { name } : {}) }) as unknown as LegalOption;

describe("coverShortlist", () => {
  const scored = [
    ...Array.from({ length: 30 }, (_, i) => ({ o: opt(`play:A:${i}`, "playCard", "A"), policy: 100 - i })),
    { o: opt("pass", "pass"), policy: 1 },
    { o: opt("play:B:0", "playCard", "B"), policy: 0 },
  ];
  it("keeps a low-scored card's best option under the cap, in policy order", () => {
    const out = coverShortlist(scored, 5);
    expect(out).toHaveLength(5);
    expect(out.map((x) => x.o.id)).toContain("play:B:0");
    expect(out.map((x) => x.o.id)).toContain("pass");
    expect(out.map((x) => x.policy)).toEqual([...out.map((x) => x.policy)].sort((a, b) => b - a));
  });
  it("is the plain list under the cap (negative control)", () => {
    expect(coverShortlist(scored, 40)).toEqual(scored);
  });
});

describe("vpFloor", () => {
  const zero = { evaluate: () => ({ vp: 0.4, ousted: 0 }) } as unknown as ValueModel;
  const value = (floor: boolean, vp: number, ousted: boolean) => {
    const s = threeSeatGame();
    Object.assign(s.seats[0]!, { victoryPoints: vp, ousted });
    const a = new SearchAgent({ registry, valueModel: zero, vpFloor: floor });
    return (a as unknown as { evaluate: (st: GameState, me: string) => number }).evaluate(s, "Alice");
  };
  it("a live seat with 2 VP is worth 2 VP when the network says less", () => {
    expect(value(true, 2, false)).toBeCloseTo(200);
    expect(value(false, 2, false)).toBeCloseTo(40);
  });
  it("leaves a higher network value and an ousted seat alone", () => {
    expect(value(true, 0, false)).toBeCloseTo(40);
    expect(value(true, 2, true)).toBeCloseTo(40);
  });
});

describe("ownVotes", () => {
  /** Kine Resources Contested mid-polling, burning Bob; Alice holds TWO vote sources and decides first. */
  function polling(): GameState {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.title = "prince";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "primogen" }));
    const frame: ReferendumFrame = {
      kind: "referendum", actionId: "a1", caller: "Carol", cardName: "Kine Resources Contested", variant: "political",
      bloodHuntTarget: null, callingMinion: null, voteGrants: {}, effectKind: "burn", seatMap: { losers: { key: "alloc" } },
      step: "polling", terms: { alloc: "Bob=4" }, votes: [], usedSources: [], cycle: newCycle(["Alice", "Bob", "Carol"]),
    };
    state.frames.push(frame);
    return state;
  }
  const votesModelled = (own: boolean) => {
    const state = polling();
    const dp = new VtesEngine(state, registry).decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.filter((o) => o.kind === "castVote").length).toBeGreaterThanOrEqual(2);
    const a = new SearchAgent({ registry, seed: 3, ownVotes: own });
    a.decide(dp, dp.options, viewFor(state, "Alice"), redactFor(state, "Alice"));
    return a.modelledVotes;
  };
  it("the seat's second vote source is cast inside the simulation", () => {
    expect(votesModelled(true)).toBeGreaterThan(votesModelled(false));
  });
});
