/**
 * The empty-intent control and the "changes nothing" gate
 * (src/ai/intent-tactician.ts, src/ai/one-ply.ts; tasks 5.5 and 5.6 of
 * boty-2-liga; spec bot-turn-intent).
 *
 * The positions are real: found by scanning heuristic games for decisions
 * where a playable card changes nothing, and replayed from the seed.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle needs the transport's side loaded
// before it (see observe.test.ts).
import "../../src/ui/history.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import type { Agent } from "../../src/engine/agent.ts";
import { redactFor, viewFor } from "../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { CardHandler, HandlerRegistry } from "../../src/engine/handlers.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { IntentTactician } from "../../src/ai/intent-tactician.ts";
import { judgePlay } from "../../src/ai/one-ply.ts";
import { SafeAgent } from "../../src/ai/safe-agent.ts";
import { pointlessCardRegistry } from "./pointless-card.ts";
import { buildGame, type DeckDef } from "../../src/ui/decks.ts";

// Forced Vigilance without its printed condition: see pointless-card.ts.
const registry = pointlessCardRegistry();
const cfg = JSON.parse(
  readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8"),
) as { decks: DeckDef[] };

type Play = Extract<LegalOption, { kind: "playCard" }>;

function newGame(seed: number, maxTurns = 40): VtesEngine {
  return new VtesEngine(buildGame({ decks: cfg.decks, seed, maxTurns }), registry);
}

/** Replay the heuristic bots' first `n` commands and stop at the decision they answer next. */
function gameAt(seed: number, n: number): VtesEngine {
  const engine = newGame(seed);
  const agents: Record<string, HeuristicAgent> = {};
  cfg.decks.forEach((d, i) => {
    // Recorded before rushes were priced (docs/ai-rush-design.md): replayed with that policy, or a bot that
    // rushes plays a different game and the recorded position is not there.
    agents[d.seat] = new HeuristicAgent({ seed: i + 1, weights: { rush: 0 } });
  });
  for (let i = 0; i < n; i++) {
    const dp = engine.decision()!;
    engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
  return engine;
}

/** The option ids a table of these agents picks over a whole short game. */
function playIds(seed: number, make: (i: number) => Agent): string[] {
  const engine = newGame(seed, 12);
  const agents: Record<string, Agent> = {};
  cfg.decks.forEach((d, i) => {
    agents[d.seat] = make(i);
  });
  const ids: string[] = [];
  for (let guard = 0; guard < 6000; guard++) {
    const dp = engine.decision();
    if (!dp) break;
    const id = agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat));
    ids.push(`${dp.seat}:${id}`);
    engine.choose(id);
  }
  return ids;
}

describe("the empty-intent control", () => {
  const seeds = [1, 2, 3];
  const heuristic = (seed: number) => playIds(seed, (i) => new HeuristicAgent({ seed: seed * 1000 + i }));

  it("decides exactly as the heuristic does: no intent, gate off, same seed, same draws", () => {
    for (const seed of seeds) {
      const base = heuristic(seed);
      const tactician = playIds(seed, (i) => new SafeAgent(new IntentTactician({ seed: seed * 1000 + i, registry })));
      expect(base.length).toBeGreaterThan(150); // not empty for the wrong reason
      expect(tactician).toEqual(base);
    }
  });

  it("also with an empty intent adopted: it adds nothing", () => {
    const seed = 2;
    const empty = playIds(seed, (i) => {
      const t = new IntentTactician({ seed: seed * 1000 + i, registry, standingIntent: {} });
      return new SafeAgent(t);
    });
    expect(empty).toEqual(heuristic(seed));
  });

  it("is a measurement: a real intent changes the game (negative control)", () => {
    const seed = 2;
    const pressure = playIds(seed, (i) => new SafeAgent(new IntentTactician({ seed: seed * 1000 + i, registry, standingIntent: { posture: "pressure", poolFloor: 12 } })));
    expect(pressure).not.toEqual(heuristic(seed));
  });
});

describe("the gate on real positions", () => {
  // Seed 3, 293 commands in: Bob may play Forced Vigilance out of turn, with a
  // vampire that is already unlocked. Seed 13, 194: Alice's own Aire of
  // Elation in her own bleed (the test makes it inert).
  const OUT_OF_TURN = { seed: 3, at: 293 };
  const IN_TURN = { seed: 13, at: 194 };

  // The heuristic passes in this position on its own (the card's price is more
  // than it is worth to it), so the weight that rewards playing a card is
  // raised: the question is only whether the GATE keeps the bot from a card
  // it is keen to play.
  const KEEN = { playCard: 20 };

  function at(fix: { seed: number; at: number }, opts: { gate?: boolean; reg?: HandlerRegistry; cycling?: Set<string>; fed?: boolean } = {}) {
    const engine = gameAt(fix.seed, fix.at);
    if (opts.fed) {
      // The card costs a blood, and the heuristic will not empty a vampire for it:
      // fill the deciding seat's vampires so that the price is no reason to refuse.
      const seat = engine.state.seats.find((s) => s.id === engine.decision()!.seat)!;
      for (const m of seat.minions) m.blood = m.capacity;
    }
    const dp = engine.decision()!;
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    const t = new IntentTactician({
      seed: 7,
      weights: KEEN,
      registry: opts.reg ?? registry,
      gate: opts.gate ?? true,
      ...(opts.cycling ? { cycling: opts.cycling } : {}),
    });
    return { engine, dp, view, masked, t };
  }
  const plays = (dp: DecisionPoint) => dp.options.filter((o): o is Play => o.kind === "playCard");

  it("passes at once, out of turn, when no playable card would change anything", () => {
    const { dp, view, masked, t } = at(OUT_OF_TURN);
    expect(plays(dp).map((p) => p.name)).toEqual(["Forced Vigilance"]);
    expect(masked.frames.find((f) => f.kind === "turn")).toMatchObject({ seat: expect.not.stringMatching(dp.seat) });
    expect(new SafeAgent(t).decide(dp, dp.options, view, masked)).toBe(dp.options.find((o) => o.kind === "pass")!.id);
    expect(t.gateStats.passes).toBe(1);
  });

  it("(negative control) with the gate off the same seat plays the card", () => {
    const { dp, view, masked } = at(OUT_OF_TURN, { gate: false });
    const off = new SafeAgent(new IntentTactician({ seed: 7 }));
    expect(plays(dp).map((p) => p.id)).toContain(off.decide(dp, dp.options, view, masked));
  });

  it("makes no model request for it: the cheap path answers before a strategist would ask", () => {
    // The stand-in for the strategist (D11): it asks the gate first and
    // counts the requests it would have sent.
    let requests = 0;
    const strategist = (t: IntentTactician, p: ReturnType<typeof at>): string => {
      const quick = t.cheapPass(p.dp, p.dp.options, p.view, p.masked);
      if (quick !== null) return quick;
      requests++;
      return t.decide(p.dp, p.dp.options, p.view, p.masked);
    };
    const quiet = at(OUT_OF_TURN);
    expect(strategist(quiet.t, quiet)).toBe("pass");
    expect(requests).toBe(0);
    // A position where a card matters does ask.
    const busy = at({ seed: 4, at: 653 });
    strategist(busy.t, busy);
    expect(requests).toBe(1);
  });

  it("does not play a modifier that changes nothing in the bot's own action", () => {
    // In this position Aire of Elation is a real +1 bleed (the control below
    // says so); an Aire that resolves to nothing is the card the gate must
    // keep the bot from. The position stays a real one: only the card's
    // effect is taken away, the way pointless-card.ts does for Forced
    // Vigilance. (The recorded position where the printed Aire happened to
    // change nothing moved away when the card line's fixes changed the game.)
    const handler = registry["Aire of Elation"]!;
    const inert: CardHandler = Object.assign(Object.create(Object.getPrototypeOf(handler)) as CardHandler, handler, {
      resolve() {},
    });
    const reg: HandlerRegistry = { ...registry, "Aire of Elation": inert };
    const off = at(IN_TURN, { gate: false, fed: true, reg });
    const card = plays(off.dp).find((p) => p.name === "Aire of Elation")!;
    expect(card).toBeDefined();
    // The control: the heuristic plays it, and the printed card is a change.
    expect(new HeuristicAgent({ seed: 7, weights: KEEN }).decide(off.dp, off.dp.options, off.view)).toBe(card.id);
    expect(judgePlay(off.masked, off.dp, card, registry)).toBe("changed");
    expect(judgePlay(off.masked, off.dp, card, reg)).toBe("nothing");
    const on = at(IN_TURN, { fed: true, reg });
    const answer = on.t.decide(on.dp, on.dp.options, on.view, on.masked);
    expect(answer).not.toBe(card.id);
    expect(on.dp.options.find((o) => o.id === answer)!.kind).toBe("pass");
    expect(on.t.gateStats.nothing).toBeGreaterThan(0);
  });

  it("leaves a card alone when the playbook marks cycling it", () => {
    const { dp, view, masked, t } = at(IN_TURN, { cycling: new Set(["Aire of Elation"]), fed: true });
    const card = plays(dp).find((p) => p.name === "Aire of Elation")!;
    expect(t.decide(dp, dp.options, view, masked)).toBe(card.id);
    const out = at(OUT_OF_TURN, { cycling: new Set(["Forced Vigilance"]) });
    expect(out.t.cheapPass(out.dp, out.dp.options, out.view, out.masked)).toBeNull();
  });

  it("counts a card that only draws two cards as a change", () => {
    const handler = registry["Forced Vigilance"]!;
    const drawing: CardHandler = Object.assign(Object.create(Object.getPrototypeOf(handler)) as CardHandler, handler, {
      resolve(play: Parameters<CardHandler["resolve"]>[0], ops: Parameters<CardHandler["resolve"]>[1]) {
        ops.drawCards(play.seat, 2);
      },
    });
    const reg: HandlerRegistry = { ...registry, "Forced Vigilance": drawing };
    const p = at(OUT_OF_TURN, { reg });
    const card = plays(p.dp)[0]!;
    // The original is no different from passing; the drawing one is.
    expect(judgePlay(p.masked, p.dp, card, registry)).toBe("nothing");
    expect(judgePlay(p.masked, p.dp, card, reg)).toBe("changed");
    expect(p.t.cheapPass(p.dp, p.dp.options, p.view, p.masked)).toBeNull();
  });

  it("never throws away a card the one-ply comparison cannot weigh (stealth and its kind)", () => {
    // Seed 4, 653 (747 before the 2026-12-31 rules fixes): Seduction (a vampire cannot block this action), in an
    // action nobody would have blocked: the all-pass settle cannot see it.
    const p = at({ seed: 4, at: 653 });
    const seduction = plays(p.dp).find((c) => c.name === "Seduction")!;
    expect(seduction).toBeDefined();
    expect(judgePlay(p.masked, p.dp, seduction, registry)).not.toBe("nothing");
    // The control has the same weights and the gate off: only the gate may differ.
    const off = new IntentTactician({ seed: 7, weights: KEEN, registry, gate: false });
    expect(p.t.score(seduction, p.dp, p.view)).toBe(off.score(seduction, p.dp, p.view));
    p.t.decide(p.dp, p.dp.options, p.view, p.masked);
    expect(p.t.score(seduction, p.dp, p.view)).toBe(off.score(seduction, p.dp, p.view));
  });

  it("leaves the game it looks at untouched: state and random stream", () => {
    const p = at(OUT_OF_TURN);
    const before = JSON.stringify(p.engine.state);
    const beforeMasked = JSON.stringify(p.masked);
    p.t.decide(p.dp, p.dp.options, p.view, p.masked);
    const own = at(IN_TURN);
    const ownBefore = JSON.stringify(own.engine.state);
    own.t.decide(own.dp, own.dp.options, own.view, own.masked);
    expect(JSON.stringify(p.engine.state)).toBe(before);
    expect(JSON.stringify(p.masked)).toBe(beforeMasked);
    expect(JSON.stringify(own.engine.state)).toBe(ownBefore);
  });

  it("only gates decisions of pass and cards: a block is never passed by it", () => {
    const p = at(OUT_OF_TURN);
    const block: LegalOption = { id: "block:X", kind: "declareBlock", label: "block", minion: "X", intercept: 1, stealth: 0, wouldSucceed: true, toll: 0 };
    const options = [...p.dp.options, block];
    expect(p.t.cheapPass({ ...p.dp, seq: p.dp.seq + 1000, options }, options, p.view, p.masked)).toBeNull();
  });

  it("reports what it cost", () => {
    const p = at(IN_TURN);
    p.t.decide(p.dp, p.dp.options, p.view, p.masked);
    expect(p.t.gateStats.decisions).toBe(1);
    expect(p.t.gateStats.plays).toBeGreaterThan(0);
    expect(p.t.gateStats.ms).toBeGreaterThan(0);
  });
});
