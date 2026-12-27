/**
 * PRICING A FIGHT (docs/ai-rush-design.md).
 *
 * Measured 2026-12-27: no bot ever played an enter-combat action — 0 of 134 legal offers in 10 games of
 * the Wild Hunt house deck. A rush at a rival's minion was refused by the "do not give cards away" guard
 * as if it were a gift, and nothing valued the fight itself.
 *
 * Pinned here: the engine says which plays are rushes (per mode), a winnable fight beats a bleed, and —
 * the negative space — a pointless fight, a losing fight and a fight with your own minion are still
 * declined, the gift guard still refuses real gifts, and `rush: 0` is the old policy.
 */

import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, HeuristicAgent, type Weights } from "../../src/ai/heuristic.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { DecisionPoint, LegalOption } from "../../src/engine/options.ts";
import type { GameState, MinionState } from "../../src/engine/state.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const PASS: LegalOption = { id: "pass", kind: "pass", label: "Pass" };

/** Alice's V1 bleeding her prey Bob for 1: the option a rush has to beat. */
const BLEED: LegalOption = { id: "bleed:V1", kind: "takeAction", label: "Bleed", minion: "V1", action: "bleed", bleed: 1 };

/** Bum's Rush from V1 at `target`, as the engine reports it (entersCombat, effects `combat`). */
function rush(target: string, extra: Partial<Extract<LegalOption, { kind: "playCard" }>> = {}): LegalOption {
  return {
    id: `play:Bum's Rush:basic:V1:${target}:br1`,
    kind: "playCard",
    label: `Bum's Rush at ${target}`,
    card: "br1",
    name: "Bum's Rush",
    minion: "V1",
    mode: "basic",
    params: { target },
    cost: { blood: 0, pool: 0 },
    effects: [{ tag: "combat" }],
    entersCombat: true,
    ...extra,
  };
}

/** Alice's V1 (strength and blood given), with `hand` in her hand; Bob's W at `wBlood`. */
function table(opts: {
  v1?: Partial<MinionState>;
  hand?: string[];
  w?: Partial<MinionState>;
} = {}): GameState {
  const s = threeSeatGame();
  Object.assign(s.seats[0]!.minions[0]!, { blood: 4, capacity: 5, strength: 1, disciplines: { pro: "basic" } }, opts.v1 ?? {});
  s.seats[0]!.hand = (opts.hand ?? []).map((name, i) => ({ id: `h${i}`, name }));
  Object.assign(s.seats[1]!.minions[0]!, { blood: 3, capacity: 5, strength: 1 }, opts.w ?? {});
  return s;
}

function scoreOf(state: GameState, o: LegalOption, weights?: Partial<Weights>, others: LegalOption[] = [BLEED, PASS]): number {
  const agent = new HeuristicAgent({ seed: 7, ...(weights ? { weights } : {}) });
  const dp: DecisionPoint = { seq: 1, seat: "Alice", window: "turn.minion", options: [o, ...others] };
  return agent.score(o, dp, viewFor(state, "Alice"));
}

function choice(state: GameState, options: LegalOption[], weights?: Partial<Weights>): string {
  const agent = new HeuristicAgent({ seed: 7, ...(weights ? { weights } : {}) });
  const dp: DecisionPoint = { seq: 1, seat: "Alice", window: "turn.minion", options };
  return agent.decide(dp, options, viewFor(state, "Alice"));
}

const bleedScore = (state: GameState) => scoreOf(state, BLEED);

describe("the engine says which plays enter combat", () => {
  function optionsWith(hand: string[], disciplines: Record<string, "basic" | "superior">): LegalOption[] {
    const s = threeSeatGame();
    s.seats[0]!.hand = hand.map((name, i) => ({ id: `c${i}`, name }));
    s.seats[0]!.minions[0]!.disciplines = disciplines;
    s.seats[0]!.minions[0]!.blood = 4;
    const engine = new VtesEngine(s, testRegistry);
    const dp = engine.decision();
    expect(dp?.window).toBe("turn.minion");
    return dp!.options;
  }

  it("marks Bum's Rush, at every target", () => {
    const plays = optionsWith(["Bum's Rush"], {}).filter((o) => o.kind === "playCard" && o.name === "Bum's Rush");
    // Built, not assumed: a rush offered at nobody would make the next assertion vacuous.
    expect(plays.length).toBeGreaterThan(0);
    for (const o of plays) expect(o.kind === "playCard" && o.entersCombat).toBe(true);
  });

  it("marks Deep Song's superior (a rush) and not its basic (a bleed) — the flag is per MODE", () => {
    const plays = optionsWith(["Deep Song"], { ani: "superior" }).filter(
      (o): o is Extract<LegalOption, { kind: "playCard" }> => o.kind === "playCard" && o.name === "Deep Song",
    );
    const basic = plays.filter((o) => o.mode === "basic");
    const superior = plays.filter((o) => o.mode === "superior");
    expect(basic.length).toBeGreaterThan(0);
    expect(superior.length).toBeGreaterThan(0);
    for (const o of basic) expect(o.entersCombat).toBeUndefined();
    for (const o of superior) expect(o.entersCombat).toBe(true);
  });

  it("leaves a play that does not fight unmarked", () => {
    // An ACTION card, so it is offered in the minion phase like the rushes (a modifier would not be).
    const plays = optionsWith(["Govern the Unaligned"], { dom: "basic" }).filter((o) => o.kind === "playCard");
    expect(plays.length).toBeGreaterThan(0);
    for (const o of plays) expect(o.kind === "playCard" && o.entersCombat).toBeFalsy();
  });
});

describe("a rush is priced by its fight, not refused as a gift", () => {
  it("was refused as a gift before (rush: 0 is the old guard) and is not now", () => {
    const s = table({ hand: ["Wolf Claws"] });
    expect(scoreOf(s, rush("W"), { rush: 0 })).toBe(DEFAULT_WEIGHTS.selfOustGuard);
    expect(scoreOf(s, rush("W"))).toBeGreaterThan(DEFAULT_WEIGHTS.pass);
  });

  // The weights are calibrated so a torpor of a mid-size vampire is worth a little LESS than a 1-bleed
  // (docs/ai-rush-design.md §6.2): the fights that beat a bleed are a big target or a burn.
  it("takes a winnable fight over a bleed: aggravated damage sends the prey's big vampire to torpor (p. 33)", () => {
    const s = table({ hand: ["Wolf Claws"], w: { blood: 3, capacity: 9 } });
    expect(scoreOf(s, rush("W"))).toBeGreaterThan(bleedScore(s));
    expect(choice(s, [BLEED, rush("W"), PASS])).toBe(rush("W").id);
  });

  it("takes it on strength alone when the hit exceeds the target's blood", () => {
    const s = table({ v1: { strength: 3 }, w: { blood: 2, capacity: 9 } });
    expect(choice(s, [BLEED, rush("W"), PASS])).toBe(rush("W").id);
  });

  it("prefers the bleed to torporing a mid-size vampire — a torpor is not worth an action's bleed (§6.1)", () => {
    const s = table({ hand: ["Wolf Claws"], w: { blood: 3, capacity: 5 } });
    expect(scoreOf(s, rush("W"))).toBeGreaterThan(DEFAULT_WEIGHTS.pass);
    expect(choice(s, [BLEED, rush("W"), PASS])).toBe(BLEED.id);
    // …and takes the same fight when it is the best action left (no bleed on offer).
    expect(choice(s, [rush("W"), PASS])).toBe(rush("W").id);
  });

  it("prices a burn above a torpor: aggravated damage beyond the blood burns the vampire (p. 33)", () => {
    const torpor = table({ v1: { strength: 2 }, hand: ["Wolf Claws"], w: { blood: 3 } });
    const burn = table({ v1: { strength: 2 }, hand: ["Wolf Claws"], w: { blood: 0 } });
    expect(scoreOf(burn, rush("W"))).toBeGreaterThan(scoreOf(torpor, rush("W")) + DEFAULT_WEIGHTS.rushBurn / 2);
  });

  it("declines a pointless fight: strength 1, no combat cards, a 6-blood target", () => {
    const s = table({ w: { blood: 6, capacity: 7 } });
    expect(scoreOf(s, rush("W"))).toBeLessThan(bleedScore(s));
    expect(choice(s, [BLEED, rush("W"), PASS])).toBe(BLEED.id);
  });

  it("declines a losing fight — their hands would torpor the actor and it cannot drop them — even over passing", () => {
    const s = table({ v1: { blood: 1 }, w: { strength: 3, blood: 6 } });
    expect(scoreOf(s, rush("W"))).toBeLessThan(DEFAULT_WEIGHTS.pass);
    expect(choice(s, [rush("W"), PASS])).toBe(PASS.id);
  });

  it("uses the strict torpor line: normal damage EQUAL to blood is mended, not torpor (p. 32)", () => {
    const equal = table({ v1: { strength: 3 }, w: { blood: 3 } });
    const beyond = table({ v1: { strength: 3 }, w: { blood: 2 } });
    expect(scoreOf(beyond, rush("W"))).toBeGreaterThan(scoreOf(equal, rush("W")) + DEFAULT_WEIGHTS.rushTorpor / 2);
    expect(choice(equal, [BLEED, rush("W"), PASS])).toBe(BLEED.id);
  });

  it("does not count a combat card this actor cannot play (no Protean, no Wolf Claws)", () => {
    const s = table({ v1: { disciplines: {} }, hand: ["Wolf Claws"], w: { blood: 3 } });
    expect(choice(s, [BLEED, rush("W"), PASS])).toBe(BLEED.id);
  });

  it("does not count an aggravated strike that is 'not usable during the first round' (Walk of Flame) as a torpor", () => {
    // Measured (§6.3): Banu Haqim rushed on Walk of Flame and the fights did not end in torpor.
    const big = { blood: 3, capacity: 9 };
    const flame = table({ v1: { disciplines: { tha: "basic" } }, hand: ["Walk of Flame"], w: big });
    const claws = table({ hand: ["Wolf Claws"], w: big });
    expect(choice(claws, [BLEED, rush("W"), PASS])).toBe(rush("W").id);
    expect(choice(flame, [BLEED, rush("W"), PASS])).toBe(BLEED.id);
    expect(scoreOf(flame, rush("W"))).toBeLessThan(scoreOf(claws, rush("W")) - DEFAULT_WEIGHTS.rushTorpor / 2);
  });

  it("prices burning an ally at 0 life as a kill, and the same ally with life to spare as nothing much", () => {
    const killable = table();
    killable.seats[1]!.minions.push(makeAlly("A1", "Bob", 1, { strength: 1 }));
    const sturdy = table();
    sturdy.seats[1]!.minions.push(makeAlly("A1", "Bob", 3, { strength: 1 }));
    expect(scoreOf(killable, rush("A1"))).toBeGreaterThan(scoreOf(sturdy, rush("A1")) + DEFAULT_WEIGHTS.rushTorpor / 2);
  });

  it("prefers the prey's vampire to the same fight cross-table", () => {
    // Four seats, Alice → Bob → Carol → Dave → Alice: Bob is prey, Carol cross-table. W and N are the same
    // fight (blood 3, capacity 5, strength 1); only whose minion it is differs.
    const s = table({ hand: ["Wolf Claws"] });
    s.seats.push({ ...structuredClone(s.seats[2]!), id: "Dave", minions: [] });
    Object.assign(s.seats[2]!.minions[0]!, { blood: 3, capacity: 5, strength: 1 });
    expect(scoreOf(s, rush("W"))).toBeGreaterThan(scoreOf(s, rush("N")));
    // …and the gap is the weight's, not an accident: at a cross share of 1 the two are the same fight.
    expect(scoreOf(s, rush("N"), { rushRelationCross: 1 })).toBe(scoreOf(s, rush("W"), { rushRelationCross: 1 }));
  });

  it("never fights its own minion", () => {
    const s = table({ hand: ["Wolf Claws"] });
    s.seats[0]!.minions.push({ ...structuredClone(s.seats[0]!.minions[0]!), id: "V2", blood: 1 });
    expect(scoreOf(s, rush("V2"))).toBeLessThan(DEFAULT_WEIGHTS.pass);
  });

  it("keeps the gift guard for a targeted play that is not a rush (Vessel's shape)", () => {
    const s = table();
    const { entersCombat: _notARush, ...rest } = rush("W") as Extract<LegalOption, { kind: "playCard" }>;
    const gift: LegalOption = { ...rest, name: "Vessel", effects: [{ tag: "board" }, { tag: "bloodGain" }] };
    expect(scoreOf(s, gift)).toBe(DEFAULT_WEIGHTS.selfOustGuard);
  });
});

describe("a granted rush is priced the same way", () => {
  const granted = (target: string): LegalOption => ({
    id: `redlist:hunt:V1:${target}`,
    kind: "useEntryAction",
    label: `V1: hunt ${target} (Red List)`,
    source: "redList",
    minion: "V1",
    params: { target },
    entersCombat: true,
    cost: { blood: 1 },
  });

  it("beats the flat price on a winnable fight, and is the flat price at rush: 0", () => {
    const s = table({ hand: ["Wolf Claws"], w: { capacity: 9 } });
    expect(scoreOf(s, granted("W"), { rush: 0 })).toBe(DEFAULT_WEIGHTS.playCard);
    expect(scoreOf(s, granted("W"))).toBeGreaterThan(bleedScore(s));
  });

  it("is declined when it would lose the actor", () => {
    const s = table({ v1: { blood: 2 }, w: { strength: 3, blood: 6 } });
    expect(scoreOf(s, granted("W"))).toBeLessThan(DEFAULT_WEIGHTS.pass);
  });
});
