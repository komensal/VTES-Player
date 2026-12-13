/**
 * The blunder detectors that judge one decision on its own
 * (src/ai/detectors.ts, task 2.3 of boty-2-liga).
 *
 * Every detector gets a POSITIVE control (the bad move fires) and NEGATIVE
 * ones (the neighbouring good move, the forced move, the same move in a
 * position where it is fine). A detector that fires on everything, or on
 * nothing, passes any single-sided test.
 */

import { describe, expect, it } from "vitest";
import { VtesEngine, type GameState } from "../../src/engine/index.ts";
import { viewFor, type Agent, type PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import { runGame } from "../../src/ai/batch.ts";
import { BlunderObserver } from "../../src/ai/blunder-observer.ts";
import {
  DECISION_DETECTORS,
  DETECTOR_KINDS,
  SEVERITY,
  type DetectorKind,
} from "../../src/ai/detectors.ts";
import type { DecisionRecord } from "../../src/ai/observe.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const pass: LegalOption = { id: "pass", kind: "pass", label: "Pass" };

/** The deciding seat's view of a fixture, tuned by `tune` first. */
function viewOf(seat: string, tune?: (s: GameState) => void): PlayerView {
  const state = threeSeatGame();
  tune?.(state);
  return viewFor(state, seat) as PlayerView;
}

function record(view: PlayerView, options: LegalOption[], chosen: string): DecisionRecord {
  const dp: DecisionPoint = { seq: 1, seat: view.you, window: "turn.minion", options };
  return {
    context: { seed: 1, setup: null },
    seat: view.you,
    decisionSeq: 1,
    commandIndex: 0,
    eventIndex: 0,
    dp,
    options,
    chosen,
    view,
    masked: threeSeatGame(),
    commands: [],
    fallback: false,
  };
}

/** The detectors that fire on a record, by kind. */
function fired(rec: DecisionRecord): DetectorKind[] {
  return DECISION_DETECTORS.flatMap((d) => (d.judge(rec) === null ? [] : [d.kind]));
}

const only = (kind: DetectorKind) => DECISION_DETECTORS.find((d) => d.kind === kind)!;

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

const vote = (inFavor: boolean, source = "V1"): LegalOption => ({
  id: `vote:${source}:${inFavor ? "for" : "against"}`,
  kind: "castVote",
  label: inFavor ? "for" : "against",
  source,
  count: 1,
  inFavor,
});

const diablerize = (target: string, minion = "V1"): LegalOption => ({
  id: `act:diablerize:${minion}:${target}`,
  kind: "takeAction",
  label: `diablerise ${target}`,
  minion,
  action: "diablerize",
  targetMinion: target,
});

describe("the catalogue", () => {
  it("gives every detector one fixed severity, and only four of them are blunders", () => {
    expect(DETECTOR_KINDS).toHaveLength(10);
    for (const k of DETECTOR_KINDS) expect(["blunder", "suspicious"]).toContain(SEVERITY[k]);
    expect(DETECTOR_KINDS.filter((k) => SEVERITY[k] === "blunder")).toEqual([
      "vote-burns-own-minion",
      "diablerie-own-vampire",
      "self-oust",
      "card-without-effect",
    ]);
  });

  it("each decision-time detector carries the severity the table gives it", () => {
    for (const d of DECISION_DETECTORS) expect(d.severity).toBe(SEVERITY[d.kind]);
  });
});

describe("vote-burns-own-minion", () => {
  const d = only("vote-burns-own-minion");

  it("fires on FOR a blood hunt aimed at the seat's own minion", () => {
    const rec = record(bloodHunt(viewOf("Alice"), "V1"), [vote(true), vote(false)], "vote:V1:for");
    expect(d.judge(rec)).toContain("blood hunt on its own minion");
  });

  it("does not fire on AGAINST it", () => {
    const rec = record(bloodHunt(viewOf("Alice"), "V1"), [vote(true), vote(false)], "vote:V1:against");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire on FOR a blood hunt aimed at somebody else's minion", () => {
    const rec = record(bloodHunt(viewOf("Alice"), "W"), [vote(true), vote(false)], "vote:V1:for");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when FOR was the only thing on offer", () => {
    const rec = record(bloodHunt(viewOf("Alice"), "V1"), [vote(true)], "vote:V1:for");
    expect(d.judge(rec)).toBeNull();
  });
});

describe("diablerie-own-vampire", () => {
  const d = only("diablerie-own-vampire");
  const ownTorpor = (s: GameState) => {
    s.seats[0]!.minions.push(makeMinion("T2", "Alice", { inTorpor: true, blood: 3 }));
  };

  it("fires when the seat diablerises a vampire it controls", () => {
    const rec = record(viewOf("Alice", ownTorpor), [diablerize("T2"), pass], "act:diablerize:V1:T2");
    expect(d.judge(rec)).toContain("T2");
  });

  it("does not fire on another seat's torpid vampire", () => {
    const view = viewOf("Alice", (s) => {
      s.seats[1]!.minions.push(makeMinion("T3", "Bob", { inTorpor: true, blood: 3 }));
    });
    const rec = record(view, [diablerize("T3"), pass], "act:diablerize:V1:T3");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the seat passed instead", () => {
    const rec = record(viewOf("Alice", ownTorpor), [diablerize("T2"), pass], "pass");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when it was the only thing on offer", () => {
    const rec = record(viewOf("Alice", ownTorpor), [diablerize("T2")], "act:diablerize:V1:T2");
    expect(d.judge(rec)).toBeNull();
  });
});

describe("self-oust", () => {
  const d = only("self-oust");
  const card = (pool: number): LegalOption => ({
    id: "play:Costly",
    kind: "playCard",
    label: "Costly",
    card: "c",
    name: "Costly",
    minion: null,
    mode: null,
    params: {},
    cost: { blood: 0, pool },
  });
  const poolOf = (n: number) => (s: GameState) => {
    s.seats[0]!.pool = n;
  };

  it("fires on a pool cost that empties the seat's own pool", () => {
    const rec = record(viewOf("Alice", poolOf(2)), [card(2), pass], "play:Costly");
    expect(d.judge(rec)).toContain("to zero");
  });

  it("does not fire on the same card when the pool survives it", () => {
    const rec = record(viewOf("Alice", poolOf(3)), [card(2), pass], "play:Costly");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the seat declined the card", () => {
    const rec = record(viewOf("Alice", poolOf(2)), [card(2), pass], "pass");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the ousting move was forced", () => {
    const rec = record(viewOf("Alice", poolOf(2)), [card(2)], "play:Costly");
    expect(d.judge(rec)).toBeNull();
  });

  it("fires on a FOR vote whose declared effect empties the seat's own pool", () => {
    const view = viewOf("Alice", poolOf(2));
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
      perSeat: { Alice: -2 },
    };
    expect(d.judge(record(view, [vote(true), vote(false)], "vote:V1:for"))).toContain("referendum");
    expect(d.judge(record(view, [vote(true), vote(false)], "vote:V1:against"))).toBeNull();
  });
});

describe("diablerie-likely-burns-diablerist", () => {
  const d = only("diablerie-likely-burns-diablerist");
  const target = (s: GameState) => {
    s.seats[2]!.minions.push(makeMinion("T3", "Carol", { inTorpor: true, blood: 3 }));
  };
  const princeAtBob = (s: GameState) => {
    target(s);
    s.seats[1]!.minions.find((m) => m.id === "W")!.title = "prince";
  };

  it("fires when the others show more votes than the seat does", () => {
    const rec = record(viewOf("Alice", princeAtBob), [diablerize("T3"), pass], "act:diablerize:V1:T3");
    expect(d.judge(rec)).toContain("public votes");
  });

  it("does not fire when the table shows no votes against the seat", () => {
    const rec = record(viewOf("Alice", target), [diablerize("T3"), pass], "act:diablerize:V1:T3");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the seat can field as many votes as the others", () => {
    const view = viewOf("Alice", (s) => {
      princeAtBob(s);
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { title: "prince" }));
    });
    expect(d.judge(record(view, [diablerize("T3"), pass], "act:diablerize:V1:T3"))).toBeNull();
  });

  it("does not count the diablerist's own title as a vote it will still have", () => {
    const view = viewOf("Alice", (s) => {
      princeAtBob(s);
      s.seats[0]!.minions.find((m) => m.id === "V1")!.title = "prince";
    });
    // V1 burns with the hunt: its two votes are not the seat's to count on.
    expect(d.judge(record(view, [diablerize("T3"), pass], "act:diablerize:V1:T3"))).not.toBeNull();
  });

  it("leaves diablerising its own vampire to the blunder, not to this one", () => {
    const view = viewOf("Alice", (s) => {
      princeAtBob(s);
      s.seats[0]!.minions.push(makeMinion("T2", "Alice", { inTorpor: true }));
    });
    expect(d.judge(record(view, [diablerize("T2"), pass], "act:diablerize:V1:T2"))).toBeNull();
  });
});

describe("pool-to-brink", () => {
  const d = only("pool-to-brink");
  const transfer: LegalOption = { id: "inf:add:u", kind: "transferToVampire", label: "transfer", minion: "u" };
  const atPool = (n: number) => (s: GameState) => {
    s.seats[0]!.pool = n;
  };

  it("fires when a pool cost leaves the seat a sliver while its predator can hunt it", () => {
    // Carol is Alice's predator and has the ready minion N.
    const rec = record(viewOf("Alice", atPool(3)), [transfer, pass], "inf:add:u");
    expect(d.judge(rec)).toContain("Carol");
  });

  it("does not fire with a comfortable pool", () => {
    const rec = record(viewOf("Alice", atPool(10)), [transfer, pass], "inf:add:u");
    expect(d.judge(rec)).toBeNull();
    // Three left is the ordinary run of an influence phase, not the brink.
    expect(d.judge(record(viewOf("Alice", atPool(4)), [transfer, pass], "inf:add:u"))).toBeNull();
  });

  it("does not fire when the predator holds no ready minion", () => {
    const view = viewOf("Alice", (s) => {
      atPool(3)(s);
      // Torpor takes it out of the ready region (a locked minion is still in it).
      s.seats[2]!.minions.find((m) => m.id === "N")!.inTorpor = true;
    });
    expect(d.judge(record(view, [transfer, pass], "inf:add:u"))).toBeNull();
  });

  it("does not fire when nothing cheaper was on offer", () => {
    const rec = record(viewOf("Alice", atPool(3)), [transfer], "inf:add:u");
    expect(d.judge(rec)).toBeNull();
  });

  it("leaves the move that empties the pool to self-oust", () => {
    const rec = record(viewOf("Alice", atPool(1)), [transfer, pass], "inf:add:u");
    expect(d.judge(rec)).toBeNull();
    expect(only("self-oust").judge(rec)).not.toBeNull();
  });
});

describe("hunt-at-full-blood", () => {
  const d = only("hunt-at-full-blood");
  const hunt = (gain?: number): LegalOption => ({
    id: "hunt:V1",
    kind: "takeAction",
    label: "hunt",
    minion: "V1",
    action: "hunt",
    ...(gain === undefined ? {} : { gain }),
  });

  it("fires on a hunt that would gain nothing", () => {
    expect(d.judge(record(viewOf("Alice"), [hunt(0), pass], "hunt:V1"))).toContain("full blood");
  });

  it("does not fire on a hunt that would gain blood", () => {
    expect(d.judge(record(viewOf("Alice"), [hunt(2), pass], "hunt:V1"))).toBeNull();
  });

  it("reads a vampire at capacity as full when the option names no gain", () => {
    const full = viewOf("Alice", (s) => {
      s.seats[0]!.minions[0]!.blood = 5;
    });
    expect(d.judge(record(full, [hunt(), pass], "hunt:V1"))).not.toBeNull();
    expect(d.judge(record(viewOf("Alice"), [hunt(), pass], "hunt:V1"))).toBeNull();
  });

  it("does not fire when the hunt was the only thing on offer", () => {
    expect(d.judge(record(viewOf("Alice"), [hunt(0)], "hunt:V1"))).toBeNull();
  });
});

describe("bleed-not-prey", () => {
  const d = only("bleed-not-prey");
  const bleedCard = (target: string): LegalOption => ({
    id: `play:Bleeder:${target}`,
    kind: "playCard",
    label: "Bleeder",
    card: "c",
    name: "Bleeder",
    minion: "V1",
    mode: null,
    params: { target },
    effects: [{ tag: "bleed", amount: 1 }],
  });

  it("fires on a bleed card aimed at a seat that is not the prey", () => {
    // Alice's prey is Bob; Carol is her predator.
    const rec = record(viewOf("Alice"), [bleedCard("Carol"), pass], "play:Bleeder:Carol");
    expect(d.judge(rec)).toContain("not at its prey Bob");
  });

  it("does not fire when aimed at the prey", () => {
    expect(d.judge(record(viewOf("Alice"), [bleedCard("Bob"), pass], "play:Bleeder:Bob"))).toBeNull();
  });

  it("does not fire on a card that carries no bleed", () => {
    const quiet = { ...bleedCard("Carol"), effects: [{ tag: "poolGain", amount: 1 }] } as LegalOption;
    expect(d.judge(record(viewOf("Alice"), [quiet, pass], quiet.id))).toBeNull();
  });

  it("does not fire when nothing else was on offer", () => {
    expect(d.judge(record(viewOf("Alice"), [bleedCard("Carol")], "play:Bleeder:Carol"))).toBeNull();
  });
});

describe("hopeless-block", () => {
  const d = only("hopeless-block");
  /** Alice's V1 bleeds Bob for `bleed`; Bob's M may block it. */
  function bobFacing(bleed: number, blocker: { blood: number; strength: number }): PlayerView {
    const view = viewOf("Bob", (s) => {
      Object.assign(s.seats[1]!.minions.find((m) => m.id === "M")!, blocker);
      Object.assign(s.seats[0]!.minions[0]!, { blood: 5, strength: 1 });
    });
    view.action = {
      actionId: "a1",
      kind: "bleed",
      acting: "V1",
      actingSeat: "Alice",
      target: "Bob",
      directed: true,
      stealth: 0,
      bleed,
    } as NonNullable<PlayerView["action"]>;
    return view;
  }
  const block: LegalOption = {
    id: "block:M",
    kind: "declareBlock",
    label: "block",
    minion: "M",
    intercept: 1,
    stealth: 0,
    wouldSucceed: true,
    toll: 0,
  };

  it("fires when a spent blocker takes on a stronger-bodied attacker over a bleed of one", () => {
    const rec = record(bobFacing(1, { blood: 0, strength: 1 }), [block, pass], "block:M");
    expect(d.judge(rec)).toContain("to stop a bleed of 1");
  });

  it("does not fire when the blocker has blood to survive the first round", () => {
    const rec = record(bobFacing(1, { blood: 4, strength: 1 }), [block, pass], "block:M");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the blocker can hurt the attacker back", () => {
    const rec = record(bobFacing(1, { blood: 0, strength: 6 }), [block, pass], "block:M");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire when the bleed is big enough to be worth the fight", () => {
    const rec = record(bobFacing(4, { blood: 0, strength: 1 }), [block, pass], "block:M");
    expect(d.judge(rec)).toBeNull();
  });

  it("does not fire on declining to block", () => {
    const rec = record(bobFacing(1, { blood: 0, strength: 1 }), [block, pass], "pass");
    expect(d.judge(rec)).toBeNull();
  });
});

describe("the detectors never change what they judge", () => {
  it("leave the view and the options exactly as they found them", () => {
    const view = bloodHunt(viewOf("Alice"), "V1");
    const rec = record(view, [vote(true), vote(false)], "vote:V1:for");
    const before = JSON.stringify([rec.view, rec.options, rec.chosen]);
    fired(rec);
    expect(JSON.stringify([rec.view, rec.options, rec.chosen])).toBe(before);
  });
});

describe("the owner's sequence, in a real game", () => {
  /**
   * Alice diablerises her OWN torpid vampire with V1, and when the blood hunt
   * that follows is polled she casts her prince's votes FOR it — burning V1.
   * Both moves are blunders and both must be named.
   */
  it("diablerising its own vampire and then voting for the blood hunt on it fires both detectors", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.blood = 2;
    alice.minions.push(makeMinion("P", "Alice", { title: "prince" }));
    alice.minions.push(makeMinion("T2", "Alice", { inTorpor: true, blood: 3, capacity: 3 }));

    let diablerised = false;
    let voted = false;
    const script: Agent = {
      decide(dp, options) {
        const own = dp.seat === "Alice";
        const dia = options.find((o) => o.id.startsWith("diablerize:V1:T2"));
        if (own && dia && !diablerised) {
          diablerised = true;
          return dia.id;
        }
        const forVote = options.find((o) => o.kind === "castVote" && o.inFavor);
        if (own && forVote && !voted) {
          voted = true;
          return forVote.id;
        }
        return "pass";
      },
    };

    const observer = new BlunderObserver({ registry: testRegistry, onePly: false });
    const result = runGame(1, state, { Alice: script, Bob: script, Carol: script }, testRegistry, 60, observer);
    expect(result.observerError).toBeUndefined();
    // Negative space: the script really reached both moves.
    expect(diablerised).toBe(true);
    expect(voted).toBe(true);
    const kinds = observer.hits.map((h) => h.kind);
    expect(kinds).toContain("diablerie-own-vampire");
    expect(kinds).toContain("vote-burns-own-minion");
    // Both are Alice's, and both count as blunders.
    for (const h of observer.hits.filter((x) => x.kind === "diablerie-own-vampire" || x.kind === "vote-burns-own-minion")) {
      expect(h.seat).toBe("Alice");
      expect(h.severity).toBe("blunder");
    }
    // Control: the same game played by an agent that only passes fires neither.
    const calm: Agent = { decide: () => "pass" };
    const quiet = new BlunderObserver({ registry: testRegistry, onePly: false });
    runGame(1, (() => {
      const s = threeSeatGame();
      s.seats[0]!.minions.push(makeMinion("T2", "Alice", { inTorpor: true }));
      return s;
    })(), { Alice: calm, Bob: calm, Carol: calm }, testRegistry, 60, quiet);
    expect(quiet.hits.filter((h) => h.severity === "blunder")).toEqual([]);
  });
});

// The engine must still be constructible here: this file imports it first so
// the heuristic's import cycle (see observe.test.ts) cannot bite.
void VtesEngine;
