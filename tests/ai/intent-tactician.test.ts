/**
 * The intent overlay, one scenario per requirement of `bot-turn-intent`
 * (src/ai/intent-tactician.ts; tasks 5.3, 5.4 of boty-2-liga).
 *
 * Every scenario puts the SAME position to the tactician twice: without the
 * intent (the heuristic's own answer) and with it, and shows the decision
 * changed because of the intent. Options are the ones the engine offers in
 * shape; the position is a real three-seat fixture.
 */

import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle needs the transport's side loaded
// before it (see observe.test.ts).
import "../../src/ui/history.ts";
import { redactFor, viewFor, type PlayerView } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { GameState } from "../../src/engine/state.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician, intentTerm, INTENT_TERMS } from "../../src/ai/intent-tactician.ts";
import { resolveIntent, type Intent } from "../../src/ai/intent.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

/** Alice (V1, V2; prey Bob, predator Carol) at the start of her minion phase. */
function position(edit?: (s: GameState) => void): { state: GameState; view: PlayerView; masked: GameState } {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  alice.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
  alice.hand.push({ id: "c2", name: "Deflection" });
  edit?.(state);
  return { state, view: viewFor(state, "Alice") as PlayerView, masked: redactFor(state, "Alice") };
}

const dpOf = (options: LegalOption[], window: DecisionPoint["window"] = "turn.minion"): DecisionPoint => ({ seq: 1, seat: "Alice", window, options });
const pass: LegalOption = { id: "pass", kind: "pass", label: "Pass" };
const end: LegalOption = { id: "end", kind: "endMinionPhase", label: "End minion phase" };
const bleed = (minion: string): LegalOption => ({ id: `act:bleed:${minion}`, kind: "takeAction", label: `${minion} bleeds`, minion, action: "bleed", bleed: 1 });
const hunt = (minion: string): LegalOption => ({ id: `act:hunt:${minion}`, kind: "takeAction", label: `${minion} hunts`, minion, action: "hunt" });

/** What a tactician with `intent` decides, and what one without decides. */
function decide(
  options: LegalOption[],
  intent: Intent | null,
  pos = position(),
  window: DecisionPoint["window"] = "turn.minion",
  seed = 1,
): string {
  const t = new IntentTactician({ seed });
  if (intent) t.adopt(intent, pos.masked);
  return new SafeAgent(t).decide(dpOf(options, window), options, pos.view, pos.masked);
}

const resolved = (intent: Intent, view: PlayerView) => resolveIntent(intent, view);

describe("reserve minions stay unlocked to block", () => {
  it("takes no action with a reserve minion in the minion phase; without the intent it bleeds", () => {
    const options = [bleed("V1"), end];
    expect(decide(options, null)).toBe("act:bleed:V1");
    expect(decide(options, { posture: "defend", reserve: ["V1"] })).toBe("end");
  });

  it("holds back an action CARD played by a reserve minion too, since it would lock it", () => {
    const card: LegalOption = {
      id: "play:Govern", kind: "playCard", label: "Govern", card: "c9", name: "Govern the Unaligned",
      minion: "V1", mode: null, params: {}, effects: [{ tag: "bleed", amount: 2 }],
    };
    const pos = position((s) => s.seats[0]!.hand.push({ id: "c9", name: "Govern the Unaligned" }));
    const options = [card, end];
    expect(decide(options, null, pos)).toBe("play:Govern");
    expect(decide(options, { reserve: ["V1"] }, pos)).toBe("end");
  });

  it("still lets the reserve minion block: a block is no action of its own turn", () => {
    const { view } = position();
    const block: LegalOption = { id: "block:V1", kind: "declareBlock", label: "block", minion: "V1", intercept: 1, stealth: 0, wouldSucceed: true, toll: 0 };
    const r = resolved({ reserve: ["V1"] }, view);
    expect(intentTerm(block, dpOf([block], "action.announce"), view, r)).toBe(0);
  });

  it("picks the reserve minion's action when it is all that is left (the only way forward)", () => {
    // The heuristic's choice stands when the engine offers nothing else.
    expect(decide([bleed("V1")], { reserve: ["V1"] })).toBe("act:bleed:V1");
  });
});

describe("acting minions and preferred actions are favoured", () => {
  it("chooses the bleed by the designated bleeder, whichever seed breaks the tie", () => {
    const options = [bleed("V1"), bleed("V2"), end];
    const twins = () => position((s) => {
      s.seats[0]!.minions[1]!.blood = 2; // V2 is V1's twin
    });
    const without = new Set<string>();
    // (Small seeds all draw the same parity from the engine's xorshift.)
    for (let i = 1; i <= 12; i++) {
      const seed = i * 104729;
      without.add(decide(options, null, twins(), "turn.minion", seed));
      expect(decide(options, { actors: [{ minion: "V2", action: "bleed" }] }, twins(), "turn.minion", seed)).toBe("act:bleed:V2");
    }
    // Negative control: with no intent the tie is broken both ways.
    expect([...without].sort()).toEqual(["act:bleed:V1", "act:bleed:V2"]);
  });

  it("prefers the preferred kind (+6) over any other action by the actor (+2)", () => {
    const { view } = position();
    const r = resolved({ actors: [{ minion: "V1", action: "hunt" }] }, view);
    const d = dpOf([]);
    expect(intentTerm(hunt("V1"), d, view, r)).toBe(INTENT_TERMS.actorPreferred);
    expect(intentTerm(bleed("V1"), d, view, r)).toBe(INTENT_TERMS.actorAny);
    expect(intentTerm(bleed("V2"), d, view, r)).toBe(0);
  });

  it("ignores an actor that is also in reserve (reserve only)", () => {
    const { view } = position();
    const r = resolved({ actors: [{ minion: "V1", action: "bleed" }], reserve: ["V1"] }, view);
    expect(intentTerm(bleed("V1"), dpOf([]), view, r)).toBe(INTENT_TERMS.reserve);
  });
});

describe("the pool floor beats the influence target", () => {
  const transfer = (minion: string): LegalOption => ({ id: `inf:add:${minion}`, kind: "transferToVampire", label: `transfer to ${minion}`, minion });
  const withU = (pool: number) =>
    position((s) => {
      s.seats[0]!.pool = pool;
      s.seats[0]!.uncontrolled = [
        { card: makeMinion("U1", "Alice", { blood: 0, capacity: 6 }), counters: 0 },
        { card: makeMinion("U2", "Alice", { blood: 0, capacity: 6 }), counters: 0 },
      ] as never;
    });

  it("favours the influence target when the pool stays at or above the floor", () => {
    const pos = withU(12);
    const options = [transfer("U1"), transfer("U2"), pass];
    const base = decide(options, null, pos, "turn.influence");
    expect(base).not.toBe("pass");
    expect(decide(options, { influenceTarget: "U2" }, pos, "turn.influence")).toBe("inf:add:U2");
    // Seven pool and a floor of six: one transfer leaves six, which is not below it.
    const seven = withU(7);
    const r = resolved({ influenceTarget: "U1", poolFloor: 6 }, seven.view);
    expect(intentTerm(transfer("U1"), dpOf([], "turn.influence"), seven.view, r)).toBe(INTENT_TERMS.influenceTarget);
  });

  it("penalises the transfer at 6 pool with a floor of 6 (it would leave 5), as the spec scenario says", () => {
    const six = withU(6);
    const r = resolved({ influenceTarget: "U1", poolFloor: 6 }, six.view);
    expect(intentTerm(transfer("U1"), dpOf([], "turn.influence"), six.view, r)).toBe(INTENT_TERMS.poolFloor);
  });

  it("does not transfer when it would leave the pool below the floor, target or not", () => {
    const pos = withU(12);
    const options = [transfer("U1"), transfer("U2"), pass];
    const intent: Intent = { influenceTarget: "U1", poolFloor: 12 };
    expect(decide(options, { influenceTarget: "U1" }, pos, "turn.influence")).toBe("inf:add:U1");
    expect(decide(options, intent, pos, "turn.influence")).toBe("pass");
    // The target's bonus is ignored, not added to the penalty.
    const r = resolved(intent, pos.view);
    expect(intentTerm(transfer("U1"), dpOf([], "turn.influence"), pos.view, r)).toBe(INTENT_TERMS.poolFloor);
    expect(intentTerm(transfer("U2"), dpOf([], "turn.influence"), pos.view, r)).toBe(INTENT_TERMS.poolFloor);
  });
});

describe("hold versus avoid", () => {
  const card = (effects: NonNullable<Extract<LegalOption, { kind: "playCard" }>["effects"]>): LegalOption => ({
    id: "play:Cond", kind: "playCard", label: "Conditioning", card: "c1", name: "Conditioning",
    minion: "V1", mode: null, params: {}, effects,
  });
  const bleedBy = (n: number) => card([{ tag: "bleed", amount: n }]);

  it("does not play an avoided card; without the intent it plays it", () => {
    const options = [bleedBy(2), pass];
    expect(decide(options, null, position(), "action.effects")).toBe("play:Cond");
    expect(decide(options, { avoid: ["Conditioning"] }, position(), "action.effects")).toBe("pass");
  });

  it("plays an avoided card when it is needed to stop the seat's own oust", () => {
    const pos = position((s) => {
      s.seats[0]!.pool = 2;
    });
    // A bleed of 3 at Alice, who has 2 pool.
    pos.view.action = {
      actionId: "a1", kind: "bleed", acting: "N", actingSeat: "Carol", target: "Alice", directed: true,
      stealth: 0, bleed: 3, cardName: null, political: false, intercept: {}, blockedBy: null,
    };
    const options = [bleedBy(2), pass];
    expect(decide(options, { avoid: ["Conditioning"] }, pos, "action.effects")).toBe("play:Cond");
  });

  it("disfavours a held card but still plays it when it is clearly the best option", () => {
    const { view } = position();
    const r = resolved({ hold: ["Conditioning"] }, view);
    expect(intentTerm(bleedBy(1), dpOf([], "action.effects"), view, r)).toBe(INTENT_TERMS.hold);
    // A strong play stays ahead of passing; a weak one does not.
    const strong = card([{ tag: "bleed", amount: 4 }, { tag: "poolDrain", amount: 4 }]);
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ hold: ["Conditioning"] }, position().masked);
    expect(new SafeAgent(t).decide(dpOf([strong, pass], "action.effects"), [strong, pass], view, position().masked)).toBe("play:Cond");
  });

  it("leaves a held card free against another seat's action, and disfavours it on the bot's own", () => {
    const r = resolved({ hold: ["Conditioning"] }, position().view);
    const during = (actingSeat: string): PlayerView =>
      ({ ...position().view, action: { actionId: "a", kind: "bleed", acting: "N", actingSeat, target: "Alice", directed: true, stealth: 0, bleed: 1, cardName: null, political: false, intercept: {}, blockedBy: null } }) as unknown as PlayerView;
    expect(intentTerm(bleedBy(1), dpOf([], "action.effects"), during("Carol"), r)).toBe(0);
    expect(intentTerm(bleedBy(1), dpOf([], "action.effects"), during("Alice"), r)).toBe(INTENT_TERMS.hold);
  });

  it("plays a held card that ousts the prey (the hold term is ignored)", () => {
    const pos = position((s) => {
      s.seats[1]!.pool = 3; // Bob, Alice's prey
    });
    const r = resolved({ hold: ["Conditioning"] }, pos.view);
    expect(intentTerm(bleedBy(3), dpOf([], "action.effects"), pos.view, r)).toBe(0);
    expect(intentTerm(bleedBy(2), dpOf([], "action.effects"), pos.view, r)).toBe(INTENT_TERMS.hold);
  });
});

describe("the pressure target, block policy and politics stance", () => {
  const referendum = (perSeat: Record<string, number>): NonNullable<PlayerView["referendum"]> => ({
    caller: "Carol", cardName: "Anarch Salon", variant: "political", callingMinion: "N", step: "polling",
    terms: {}, votesFor: 0, votesAgainst: 0, usedSources: [], bloodHuntTarget: null, effectKind: "other", perSeat,
  });
  const vote = (inFavor: boolean): LegalOption => ({
    id: `vote:V1:${inFavor ? "for" : "against"}`, kind: "castVote", label: inFavor ? "FOR" : "AGAINST", source: "V1", count: 1, inFavor, minion: "V1",
  });
  const polling = (perSeat: Record<string, number>) => {
    const pos = position();
    pos.view.referendum = referendum(perSeat);
    return pos;
  };

  it("favours voting for a referendum that costs the pressure target pool", () => {
    // Costs Bob (the pressure target) 1 and gains Carol 3: on its own the
    // heuristic votes against it.
    const pos = polling({ Carol: 3, Bob: -1 });
    const options = [vote(true), vote(false)];
    const r = resolved({ pressureTarget: "Bob" }, pos.view);
    expect(intentTerm(vote(true), dpOf([], "referendum.polling"), pos.view, r)).toBe(INTENT_TERMS.pressure);
    expect(intentTerm(vote(false), dpOf([], "referendum.polling"), pos.view, r)).toBe(0);
    expect(decide(options, null, pos, "referendum.polling")).toBe("vote:V1:against");
    expect(decide(options, { pressureTarget: "Bob" }, pos, "referendum.polling")).toBe("vote:V1:for");
  });

  it("has no effect on an option that names no target seat (the pressure target is ignored)", () => {
    const { view } = position();
    const r = resolved({ pressureTarget: "Bob" }, view);
    expect(intentTerm(hunt("V1"), dpOf([]), view, r)).toBe(0);
    expect(intentTerm(vote(true), dpOf([]), view, r)).toBe(0); // no referendum in view
  });

  it("favours the bleed at the pressure target seat: the prey is where a bleed goes", () => {
    const { view } = position();
    expect(intentTerm(bleed("V1"), dpOf([]), view, resolved({ pressureTarget: "Bob" }, view))).toBe(INTENT_TERMS.pressure);
    expect(intentTerm(bleed("V1"), dpOf([]), view, resolved({ pressureTarget: "Carol" }, view))).toBe(0);
  });

  it("opposes the predator: favours voting against the predator's referendum that gains it pool", () => {
    // Gains Carol 2 and costs Bob 2: on its own the heuristic votes for it.
    const pos = polling({ Carol: 2, Bob: -2 });
    const options = [vote(true), vote(false)];
    const intent: Intent = { politics: [{ seat: "Carol", stance: "oppose" }] };
    const r = resolved(intent, pos.view);
    expect(intentTerm(vote(true), dpOf([], "referendum.polling"), pos.view, r)).toBe(-INTENT_TERMS.vote);
    expect(intentTerm(vote(false), dpOf([], "referendum.polling"), pos.view, r)).toBe(0);
    expect(decide(options, null, pos, "referendum.polling")).toBe("vote:V1:for");
    expect(decide(options, intent, pos, "referendum.polling")).toBe("vote:V1:against");
  });

  it("supports a seat: favours the vote that helps it, and the stance leaves an unknown effect alone", () => {
    const pos = polling({ Bob: 3 });
    const r = resolved({ politics: [{ seat: "Bob", stance: "support" }] }, pos.view);
    expect(intentTerm(vote(true), dpOf([], "referendum.polling"), pos.view, r)).toBe(INTENT_TERMS.vote);
    expect(intentTerm(vote(false), dpOf([], "referendum.polling"), pos.view, r)).toBe(0);
    delete pos.view.referendum!.perSeat;
    expect(intentTerm(vote(true), dpOf([], "referendum.polling"), pos.view, r)).toBe(0);
  });

  describe("block policy", () => {
    const block: LegalOption = { id: "block:V1", kind: "declareBlock", label: "block", minion: "V1", intercept: 1, stealth: 0, wouldSucceed: true, toll: 0 };
    const actionBy = (seat: string, bleedAmount: number, target = "Bob"): NonNullable<PlayerView["action"]> => ({
      actionId: "a1", kind: "bleed", acting: seat === "Carol" ? "N" : "M", actingSeat: seat, target, directed: true,
      stealth: 0, bleed: bleedAmount, cardName: null, political: false, intercept: { V1: 1 }, blockedBy: null,
    });
    const term = (intent: Intent, action: NonNullable<PlayerView["action"]>) => {
      const { view } = position();
      view.action = action;
      return intentTerm(block, dpOf([block], "action.announce"), view, resolved(intent, view));
    };

    it("favours blocking the predator and disfavours blocking a non-adjacent seat under 'predator only'", () => {
      // Alice's predator is Carol, her prey Bob.
      expect(term({ blockPolicy: { from: "predator" } }, actionBy("Carol", 2))).toBe(INTENT_TERMS.blockAllowed);
      expect(term({ blockPolicy: { from: "predator" } }, actionBy("Bob", 2))).toBe(INTENT_TERMS.blockExcluded);
    });

    it("favours no bleed below the minimum, and still disfavours an excluded seat's", () => {
      expect(term({ blockPolicy: { from: "predator", minBleed: 3 } }, actionBy("Carol", 2))).toBe(0);
      expect(term({ blockPolicy: { from: "predator", minBleed: 3 } }, actionBy("Carol", 3))).toBe(INTENT_TERMS.blockAllowed);
      expect(term({ blockPolicy: { from: "predator", minBleed: 3 } }, actionBy("Bob", 2))).toBe(INTENT_TERMS.blockExcluded);
    });

    it("lets the policy name both neighbours, everyone, or nobody", () => {
      expect(term({ blockPolicy: { from: "neighbours" } }, actionBy("Bob", 1))).toBe(INTENT_TERMS.blockAllowed);
      expect(term({ blockPolicy: { from: "any" } }, actionBy("Bob", 1))).toBe(INTENT_TERMS.blockAllowed);
      expect(term({ blockPolicy: { from: "none" } }, actionBy("Carol", 1))).toBe(INTENT_TERMS.blockExcluded);
    });

    it("never vetoes the block that stops the seat's own oust", () => {
      const own = actionBy("Carol", 10, "Alice");
      expect(term({ blockPolicy: { from: "none" } }, own)).toBe(0);
    });
  });
});

describe("the intent is advice, not a command", () => {
  it("chooses among the actions actually offered when the preferred one is not there", () => {
    // The intent prefers a bleed by V1, which is locked and so not offered.
    const options = [hunt("V2"), end];
    const intent: Intent = { actors: [{ minion: "V1", action: "bleed" }] };
    const answer = decide(options, intent);
    expect(options.map((o) => o.id)).toContain(answer);
    expect(answer).toBe(decide(options, null));
  });

  it("never lifts an option the safety layer guards", () => {
    const pos = position();
    pos.view.referendum = {
      caller: "Carol", cardName: "", variant: "bloodHunt", callingMinion: null, step: "polling", terms: {},
      votesFor: 0, votesAgainst: 0, usedSources: [], bloodHuntTarget: "V1",
    };
    const forVote: LegalOption = { id: "vote:V1:for", kind: "castVote", label: "FOR", source: "V1", count: 1, inFavor: true, minion: "V1" };
    const againstVote: LegalOption = { ...forVote, id: "vote:V1:against", label: "AGAINST", inFavor: false };
    const intent: Intent = { pressureTarget: "Carol", politics: [{ seat: "Bob", stance: "support" }] };
    const answer = new SafeAgent(new IntentTactician({ seed: 1 })).decide(
      dpOf([forVote, againstVote], "referendum.polling"),
      [forVote, againstVote],
      pos.view,
      pos.masked,
    );
    expect(answer).toBe("vote:V1:against");
    const t = new IntentTactician({ seed: 1 });
    t.adopt(intent, pos.masked);
    expect(intentTerm(forVote, dpOf([], "referendum.polling"), pos.view, resolved(intent, pos.view))).toBe(0);
  });
});

describe("precedence", () => {
  it("lets reserve (-50) outrank a heuristic bleed that ousts, and the safety layer outrank both", () => {
    const { view } = position();
    // Reserve is a soft prohibition above every preference: an actor listed
    // for V1 cannot lift a V1 that is also in reserve.
    const r = resolved({ reserve: ["V1"], actors: [{ minion: "V1", action: "bleed" }], pressureTarget: "Bob" }, view);
    expect(intentTerm(bleed("V1"), dpOf([]), view, r)).toBe(INTENT_TERMS.reserve + INTENT_TERMS.pressure);
    expect(INTENT_TERMS.reserve).toBeLessThanOrEqual(INTENT_TERMS.poolFloor);
    expect(Math.abs(INTENT_TERMS.poolFloor)).toBeGreaterThan(Math.abs(INTENT_TERMS.hold));
    expect(Math.abs(INTENT_TERMS.hold)).toBeGreaterThan(INTENT_TERMS.actorPreferred);
  });
});

describe("intent lifetime", () => {
  /** The same position with the turn frame moved to `seat`'s turn number `turn`. */
  const at = (seat: string, turn: number) =>
    position((s) => {
      const f = s.frames.find((x) => x.kind === "turn")!;
      f.seat = seat;
      f.turnNumber = turn;
    });
  const options = [bleed("V1"), end];

  it("stays in force through the round and until the seat's next turn starts", () => {
    const t = new IntentTactician({ seed: 1 });
    const own = at("Alice", 1);
    t.adopt({ reserve: ["V1"] }, own.masked);
    const ask = (p: ReturnType<typeof at>) => t.decide(dpOf(options), options, p.view, p.masked);
    expect(ask(own)).toBe("end");
    expect(ask(at("Bob", 2))).toBe("end");
    expect(ask(at("Carol", 3))).toBe("end");
    expect(t.intent).not.toBeNull();
  });

  it("changes no decision once the seat's next turn has started", () => {
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ reserve: ["V1"] }, at("Alice", 1).masked);
    const next = at("Alice", 4);
    expect(t.decide(dpOf(options), options, next.view, next.masked)).toBe("act:bleed:V1");
    expect(t.intent).toBeNull();
    // And it matches the heuristic's own answer.
    expect(new HeuristicAgent({ seed: 1 }).decide(dpOf(options), options, next.view)).toBe("act:bleed:V1");
  });

  it("is replaced by a new intent adopted in between", () => {
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ reserve: ["V1"] }, at("Alice", 1).masked);
    const other = at("Bob", 2);
    t.adopt({ posture: "pressure" }, other.masked);
    expect(t.decide(dpOf(options), options, other.view, other.masked)).toBe("act:bleed:V1");
  });

  it("an intent adopted during another seat's turn ends where the seat's own turn begins", () => {
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ reserve: ["V1"] }, at("Bob", 2).masked);
    const mine = at("Alice", 3);
    expect(t.decide(dpOf(options), options, mine.view, mine.masked)).toBe("act:bleed:V1");
  });

  it("an intent adopted without a masked state is stamped by the first decision that has one, and then expires", () => {
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ reserve: ["V1"] });
    const first = at("Alice", 1);
    expect(t.decide(dpOf(options), options, first.view, first.masked)).toBe("end");
    const later = at("Bob", 2);
    expect(t.decide(dpOf(options), options, later.view, later.masked)).toBe("end");
    const next = at("Alice", 4);
    expect(t.decide(dpOf(options), options, next.view, next.masked)).toBe("act:bleed:V1");
    expect(t.intent).toBeNull();
  });
});

describe("a reserve blocker survives a predator's bleed (the engine, end to end)", () => {
  /** Alice's decisions against Carol's bleed: did she ever have V1 to block with? */
  function blockOffered(intent: Intent | null): { offered: boolean; v1Locked: boolean } {
    const engine = new VtesEngine(threeSeatGame(), testRegistry);
    const alice = new IntentTactician({ seed: 1 });
    if (intent) alice.adopt(intent, redactFor(engine.state, "Alice"));
    const aliceAgent = new SafeAgent(alice);
    let offered = false;
    let v1Locked = false;
    for (let guard = 0; guard < 400; guard++) {
      const dp = engine.decision();
      if (!dp) break;
      const turn = engine.state.frames.find((f) => f.kind === "turn");
      if (turn?.kind === "turn" && turn.seat === "Carol" && dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("block:V1"))) {
        offered = true;
        break;
      }
      if (turn?.kind === "turn" && turn.seat === "Carol" && dp.window === "action.announce") {
        v1Locked = engine.state.seats[0]!.minions.find((m) => m.id === "V1")!.locked;
      }
      let id: string;
      if (dp.seat === "Alice") id = aliceAgent.decide(dp, dp.options, viewFor(engine.state, "Alice") as PlayerView, redactFor(engine.state, "Alice"));
      else if (dp.seat === "Carol") id = (dp.options.find((o) => o.id === "bleed:N") ?? dp.options.find((o) => o.kind === "pass") ?? dp.options.find((o) => o.kind === "endMinionPhase") ?? dp.options[0]!).id;
      else id = (dp.options.find((o) => o.kind === "endMinionPhase") ?? dp.options.find((o) => o.kind === "pass") ?? dp.options[0]!).id;
      engine.choose(id);
    }
    return { offered, v1Locked };
  }

  it("keeps V1 unlocked and able to block when it is in reserve", () => {
    expect(blockOffered({ posture: "defend", reserve: ["V1"] })).toEqual({ offered: true, v1Locked: false });
  });

  it("(negative control) without the intent V1 bleeds first, is locked, and cannot block", () => {
    const r = blockOffered(null);
    expect(r.offered).toBe(false);
    expect(r.v1Locked).toBe(true);
  });
});

describe("D9 'ignored when' rules", () => {
  const card: LegalOption = {
    id: "play:Cond", kind: "playCard", label: "Conditioning", card: "c1", name: "Conditioning",
    minion: "V1", mode: null, params: {}, effects: [{ tag: "bleed", amount: 1 }],
  };

  it("reserve: the reserve minion's action is taken when the only other option is guarded", () => {
    const pos = position();
    const ownDiablerie: LegalOption = { id: "act:dia", kind: "takeAction", label: "diablerise V2", minion: "V2", action: "diablerize", targetMinion: "V2" };
    const options = [bleed("V1"), ownDiablerie];
    const answer = new SafeAgent(new IntentTactician({ seed: 1 })).decide(dpOf(options), options, pos.view, pos.masked);
    expect(answer).toBe("act:bleed:V1");
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ reserve: ["V1"] }, pos.masked);
    expect(new SafeAgent(t).decide(dpOf(options), options, pos.view, pos.masked)).toBe("act:bleed:V1");
  });

  it("pool floor: a transfer below the floor is still made when it is the only way forward", () => {
    const pos = position((s) => {
      s.seats[0]!.pool = 8;
      s.seats[0]!.uncontrolled = [{ card: makeMinion("U1", "Alice", { blood: 0, capacity: 6 }), counters: 0 }] as never;
    });
    const only: LegalOption = { id: "inf:add:U1", kind: "transferToVampire", label: "transfer", minion: "U1" };
    const t = new IntentTactician({ seed: 1 });
    t.adopt({ poolFloor: 8 }, pos.masked);
    expect(t.decide(dpOf([only], "turn.influence"), [only], pos.view, pos.masked)).toBe("inf:add:U1");
  });

  it("hold and avoid: a diablerie at the seat's own minion is an imminent loss, a blood hunt on it too", () => {
    const pos = position();
    pos.view.action = {
      actionId: "a1", kind: "diablerize", acting: "N", actingSeat: "Carol", target: "Alice", directed: true,
      stealth: 0, cardName: null, political: false, intercept: {}, blockedBy: null,
    };
    const r = resolved({ hold: ["Conditioning"], avoid: ["Conditioning"] }, pos.view);
    expect(r.avoid.has("conditioning")).toBe(true);
    expect(intentTerm(card, dpOf([], "action.effects"), pos.view, r)).toBe(0);
    const held = resolved({ hold: ["Conditioning"] }, pos.view);
    expect(intentTerm(card, dpOf([], "action.effects"), pos.view, held)).toBe(0);
    // Negative control: with nothing at the seat, the card is held back.
    const calm = position().view;
    expect(intentTerm(card, dpOf([], "action.effects"), calm, resolved({ hold: ["Conditioning"] }, calm))).toBe(INTENT_TERMS.hold);
  });
});
