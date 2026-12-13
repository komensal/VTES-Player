/**
 * The shared safety predicate (docs/ai-safety-guards-design.md §1).
 *
 * Every rule gets a POSITIVE control (the guarded option is guarded) and a
 * NEGATIVE one (the neighbouring option is not), because a predicate that
 * guards everything, or nothing, passes any single-sided test.
 */

import { describe, expect, it } from "vitest";
import { viewFor, type PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import {
  enforceSafetySigns,
  guardReason,
  guardedOptions,
  poolCostOf,
  SAFETY_SIGNS,
  selfOusts,
} from "../../src/ai/safety.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

/** Alice (V1), Bob (W, M), Carol (N). Alice is the deciding seat. */
function aliceView(pool = 10): PlayerView {
  const view = viewFor(threeSeatGame(), "Alice") as PlayerView;
  view.seats.find((s) => s.id === "Alice")!.pool = pool;
  return view;
}

const dp = (options: LegalOption[], window: DecisionPoint["window"] = "turn.minion"): DecisionPoint => ({
  seq: 1,
  seat: "Alice",
  window,
  options,
});

const pass: LegalOption = { id: "pass", kind: "pass", label: "Pass" };

function bloodHunt(view: PlayerView, target: string): PlayerView {
  view.referendum = {
    caller: "Carol",
    cardName: "",
    variant: "bloodHunt",
    callingMinion: null,
    step: "polling",
    terms: {},
    votesFor: 0,
    votesAgainst: 0,
    usedSources: [],
    bloodHuntTarget: target,
  };
  return view;
}

function politics(view: PlayerView, perSeat?: Record<string, number>): PlayerView {
  view.referendum = {
    caller: "Carol",
    cardName: "Kine Resources Contested",
    variant: "political",
    callingMinion: "N",
    step: "polling",
    terms: {},
    votesFor: 0,
    votesAgainst: 0,
    usedSources: [],
    bloodHuntTarget: null,
    ...(perSeat ? { perSeat } : {}),
  };
  return view;
}

const vote = (inFavor: boolean, source = "V1"): LegalOption => ({
  id: `vote:${source}:${inFavor ? "for" : "against"}`,
  kind: "castVote",
  label: inFavor ? "for" : "against",
  source,
  count: 1,
  inFavor,
});

const diablerie = (target: string): LegalOption => ({
  id: `act:diablerize:${target}`,
  kind: "takeAction",
  label: `diablerise ${target}`,
  minion: "V1",
  action: "diablerize",
  targetMinion: target,
});

describe("own-vampire diablerie", () => {
  it("guards diablerising a vampire the seat controls, and nothing else on offer", () => {
    const view = aliceView();
    const own = diablerie("V1");
    const options = [own, pass];
    const guarded = guardedOptions(dp(options), options, view);
    expect([...guarded.keys()]).toEqual([own.id]);
    expect(guarded.get(own.id)).toBe("own-diablerie");
  });

  it("does not guard another seat's torpid vampire", () => {
    const view = aliceView();
    // Bob's minion W is torpid in this position; the rule is about OWNERSHIP.
    view.seats.find((s) => s.id === "Bob")!.minions.find((m) => m.id === "W")!.inTorpor = true;
    expect(guardReason(diablerie("W"), view)).toBeNull();
  });

  it("is total over a target the view does not show", () => {
    expect(guardReason(diablerie("nobody"), aliceView())).toBeNull();
  });
});

describe("a FOR vote that burns the seat's own minion", () => {
  it("guards FOR a blood hunt on its own diablerist, not AGAINST", () => {
    const view = bloodHunt(aliceView(), "V1");
    expect(guardReason(vote(true), view)).toBe("own-burn-vote");
    expect(guardReason(vote(false), view)).toBeNull();
  });

  it("does not guard FOR a blood hunt on somebody else's minion", () => {
    const view = bloodHunt(aliceView(), "W");
    expect(guardReason(vote(true), view)).toBeNull();
  });

  it("guards a directed grant that permits only FOR; the caller decides what happens then", () => {
    const view = bloodHunt(aliceView(), "V1");
    const only = [vote(true, "card:grant")];
    expect([...guardedOptions(dp(only, "referendum.polling"), only, view).keys()]).toEqual(["vote:card:grant:for"]);
  });
});

describe("a FOR vote that takes the seat's own pool to zero", () => {
  it("guards FOR when the declared effect empties the pool, not AGAINST", () => {
    const view = politics(aliceView(2), { Alice: -2, Bob: -2 });
    expect(guardReason(vote(true), view)).toBe("own-oust-vote");
    expect(guardReason(vote(false), view)).toBeNull();
  });

  it("does not guard FOR when the pool survives", () => {
    expect(guardReason(vote(true), politics(aliceView(3), { Alice: -2 }))).toBeNull();
  });

  it("does not guard FOR when the effect names no seat (unknown is not zero)", () => {
    expect(guardReason(vote(true), politics(aliceView(2)))).toBeNull();
  });

  it("does not guard FOR when it ousts somebody else", () => {
    expect(guardReason(vote(true), politics(aliceView(2), { Bob: -10 }))).toBeNull();
  });
});

/**
 * One ousting option of EACH pool-cost shape `LegalOption` carries, with a
 * matching option that costs one pool less (which a 2-pool seat survives).
 */
const SHAPES: Array<{ name: string; ousting: LegalOption; surviving: LegalOption; pool?: number }> = [
  {
    name: "a card's pool cost",
    ousting: { id: "p", kind: "playCard", label: "p", card: "c", name: "X", minion: null, mode: null, params: {}, cost: { blood: 0, pool: 2 } },
    surviving: { id: "p", kind: "playCard", label: "p", card: "c", name: "X", minion: null, mode: null, params: {}, cost: { blood: 0, pool: 1 } },
  },
  {
    name: "a card that pays its pool cost back",
    ousting: { id: "p", kind: "playCard", label: "p", card: "c", name: "X", minion: null, mode: null, params: {}, cost: { blood: 0, pool: 3 }, effects: [{ tag: "poolGain", amount: 1 }] },
    surviving: { id: "p", kind: "playCard", label: "p", card: "c", name: "X", minion: null, mode: null, params: {}, cost: { blood: 0, pool: 3 }, effects: [{ tag: "poolGain", amount: 2 }] },
  },
  {
    name: "an entry action's cost",
    ousting: { id: "e", kind: "useEntryAction", label: "e", source: "s", minion: "V1", params: {}, cost: { pool: 2 } },
    surviving: { id: "e", kind: "useEntryAction", label: "e", source: "s", minion: "V1", params: {}, cost: { pool: 1 } },
  },
  {
    name: "an ability's poolBurn",
    ousting: { id: "a", kind: "useAbility", label: "a", source: "s", params: { poolBurn: "2" } },
    surviving: { id: "a", kind: "useAbility", label: "a", source: "s", params: { poolBurn: "1" } },
  },
  {
    name: "an Infernal unlock",
    pool: 1,
    ousting: { id: "i", kind: "useAbility", label: "i", source: "V1", params: { infernalUnlock: "V1" } },
    // Surviving control: the same option on a seat with more pool is checked below.
    surviving: { id: "i", kind: "useAbility", label: "i", source: "V1", params: {} },
  },
  {
    name: "an answer that burns pool",
    ousting: { id: "c", kind: "answerChoice", label: "c", params: { poolBurn: "2" } },
    surviving: { id: "c", kind: "answerChoice", label: "c", params: { poolBurn: "1" } },
  },
  {
    name: "pool given to another Methuselah",
    ousting: { id: "g", kind: "useAbility", label: "g", source: "s", params: { give: "6" } },
    surviving: { id: "g", kind: "useAbility", label: "g", source: "s", params: { give: "1" } },
  },
  {
    name: "somebody else's bleed paid",
    ousting: { id: "y", kind: "playCard", label: "y", card: "c", name: "Major Boon", minion: null, mode: null, params: { pays: "2", seat: "Bob" } },
    surviving: { id: "y", kind: "playCard", label: "y", card: "c", name: "Major Boon", minion: null, mode: null, params: { pays: "1", seat: "Bob" } },
  },
  {
    name: "an influence transfer to a vampire",
    pool: 1,
    ousting: { id: "t", kind: "transferToVampire", label: "t", minion: "u" },
    surviving: { id: "t", kind: "transferToPool", label: "t", minion: "u" },
  },
  {
    name: "a crypt draw",
    pool: 1,
    ousting: { id: "d", kind: "cryptDraw", label: "d" },
    surviving: { id: "d", kind: "transferToPool", label: "d", minion: "u" },
  },
  {
    name: "a vampire merge",
    pool: 1,
    ousting: { id: "m", kind: "mergeVampire", label: "m", controlled: "V1", uncontrolled: "u" },
    surviving: { id: "m", kind: "transferToPool", label: "m", minion: "u" },
  },
  {
    name: "an influence-out burn",
    ousting: { id: "o", kind: "influenceOut", label: "o", minion: "u", poolBurn: 2 },
    surviving: { id: "o", kind: "influenceOut", label: "o", minion: "u", poolBurn: 1 },
  },
  {
    name: "a payment to cancel",
    ousting: { id: "z", kind: "payToCancel", label: "z", pool: 2 },
    surviving: { id: "z", kind: "payToCancel", label: "z", pool: 1 },
  },
  {
    name: "pool burned for intercept",
    pool: 1,
    ousting: { id: "b", kind: "burnForIntercept", label: "b", minion: "V1", currency: "pool" },
    // A blood burn costs the seat no pool at all.
    surviving: { id: "b", kind: "burnForIntercept", label: "b", minion: "V1" },
  },
  {
    name: "referendum terms aimed at its own pool",
    ousting: { id: "k", kind: "chooseTerms", label: "k", params: {}, perSeat: { Alice: -2 } },
    surviving: { id: "k", kind: "chooseTerms", label: "k", params: {}, perSeat: { Alice: -1 } },
  },
];

describe("self-oust, in every pool-cost shape", () => {
  for (const shape of SHAPES) {
    it(`guards ${shape.name} at ${shape.pool ?? 2} pool, and not the neighbour that leaves pool`, () => {
      const view = aliceView(shape.pool ?? 2);
      expect(poolCostOf(shape.ousting, "Alice")).toBeGreaterThan(0);
      expect(selfOusts(shape.ousting, view)).toBe(true);
      expect(guardReason(shape.ousting, view)).toBe("self-oust");
      // Negative control on the SAME seat: a cheaper (or free) variant is fine.
      expect(selfOusts(shape.surviving, view)).toBe(false);
      expect(guardReason(shape.surviving, view)).toBeNull();
      // And the guard is about the seat's pool, not the option alone.
      expect(guardReason(shape.ousting, aliceView(20))).toBeNull();
    });
  }

  it("a card costing 2 pool is guarded at 2 pool while passing is offered, and not at 3", () => {
    const card = SHAPES[0]!.ousting;
    const options = [card, pass];
    expect([...guardedOptions(dp(options), options, aliceView(2)).keys()]).toEqual(["p"]);
    expect(guardedOptions(dp(options), options, aliceView(3)).size).toBe(0);
  });

  it("an Infernal unlock costs exactly one pool", () => {
    const unlock = SHAPES.find((s) => s.name === "an Infernal unlock")!.ousting;
    expect(selfOusts(unlock, aliceView(1))).toBe(true);
    expect(selfOusts(unlock, aliceView(2))).toBe(false);
  });

  it("an influence transfer, crypt draw and merge cost exactly one pool", () => {
    for (const name of ["an influence transfer to a vampire", "a crypt draw", "a vampire merge"]) {
      const o = SHAPES.find((s) => s.name === name)!.ousting;
      expect(selfOusts(o, aliceView(1))).toBe(true);
      expect(selfOusts(o, aliceView(2))).toBe(false);
    }
  });

  it("an option with no pool cost is never guarded, whatever the pool", () => {
    for (const o of [pass, vote(false), { id: "x", kind: "endMinionPhase", label: "end" } as LegalOption]) {
      expect(guardReason(o, aliceView(1))).toBeNull();
    }
  });
});

describe("the tuner's safety signs", () => {
  it("names the weight that prices voting to burn the bot's own minion", () => {
    expect(SAFETY_SIGNS["voteBurnMyMinion"]).toBe(-1);
  });

  it("pushes an inverted weight back onto a penalty and leaves a penalty alone", () => {
    expect(enforceSafetySigns({ voteBurnMyMinion: 5, hunt: 3 })).toEqual({ voteBurnMyMinion: -1, hunt: 3 });
    expect(enforceSafetySigns({ voteBurnMyMinion: 0 }).voteBurnMyMinion).toBeLessThan(0);
    expect(enforceSafetySigns({ voteBurnMyMinion: -37 }).voteBurnMyMinion).toBe(-37);
    expect(enforceSafetySigns({ hunt: 3 })).toEqual({ hunt: 3 });
  });
});
