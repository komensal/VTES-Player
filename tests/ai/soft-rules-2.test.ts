// The second batch of soft rules, from the rulebook and card definitions (docs/value-search-bot-design.md §9,
// docs/strategy-rules-candidates.md).
import { describe, expect, it } from "vitest";
import { viewFor, type PlayerView } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { CombatRole, DecisionPoint, LegalOption, WindowId } from "../../src/engine/options.ts";
import type { MinionState, SeatId } from "../../src/engine/state.ts";
import { DEFAULT_WEIGHTS, HeuristicAgent } from "../../src/ai/heuristic.ts";
import { PLAYSTYLES } from "../../src/ai/playstyles.ts";
import { preyOf, predatorOf } from "../../src/ai/seats.ts";
import { cardCombatRoles, cardDisciplines as cardDisciplinesOf } from "../../src/ai/soft-rules.ts";
import { trialDealState, trialTableDeal } from "../../src/ui/model-trial.ts";
import { TRAINING_REGISTRY } from "../../src/ui/training-games.ts";
import { policyFromName } from "../../scripts/value/policies.ts";

const off = new HeuristicAgent({ seed: 3, weights: { softRules: 1, softRules2: 0 } });
const on = new HeuristicAgent({ seed: 3, weights: { softRules: 1, softRules2: 1 } });
const N = DEFAULT_WEIGHTS.ruleNudge;

/** A trial table played by Balanced+rules; every option scored with the second batch off and on. */
function compare(deal: number, limit = 3000) {
  const engine = new VtesEngine(trialDealState(trialTableDeal(7, deal)), TRAINING_REGISTRY);
  const rows: Array<{ dp: DecisionPoint; view: PlayerView; o: LegalOption; off: number; on: number }> = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    for (const o of dp.options) rows.push({ dp, view, o, off: off.score(o, dp, view), on: on.score(o, dp, view) });
    engine.choose(off.decide(dp, dp.options, view));
  }
  return rows;
}

/** A mid-game view with minions on the board, to dress up as a block or a fight. */
function boardView(): PlayerView {
  const engine = new VtesEngine(trialDealState(trialTableDeal(7, 0)), TRAINING_REGISTRY);
  for (let i = 0; i < 4000; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const live = view.seats.filter((s) => !s.ousted);
    if (live.length >= 4 && live.every((s) => s.minions.some((m) => m.kind === "vampire" && !m.inTorpor))) {
      return structuredClone(view);
    }
    engine.choose(off.decide(dp, dp.options, view));
  }
  throw new Error("no board with a vampire on every seat");
}

const card = (id: string, params: Record<string, string>, combat?: CombatRole[], minion: string | null = null): LegalOption => ({
  id, kind: "playCard", label: id, card: id, name: "Test Card", minion, mode: null, params, cost: { blood: 0, pool: 0 },
  effects: [{ tag: "combat" }], ...(combat ? { combat } : {}),
});
const dpOf = (view: PlayerView, window: WindowId, options: LegalOption[]): DecisionPoint =>
  ({ seq: 1, seat: view.you, window, options: [{ id: "pass", kind: "pass", label: "Pass" }, ...options] });
const vampireOf = (view: PlayerView, seat: SeatId): MinionState =>
  view.seats.find((s) => s.id === seat)!.minions.find((m) => m.kind === "vampire" && !m.inTorpor)!;

describe("the second batch (§9)", () => {
  it("is off in the defaults and on in every heuristic playstyle (§9.1, §9.3)", () => {
    expect(DEFAULT_WEIGHTS.softRules2).toBe(0);
    const ruled = new Set(["balanced", "bruiser", "turtle", "politician", "stalker", "builder"]);
    for (const [style, w] of Object.entries(PLAYSTYLES)) {
      expect(w.softRules2 ?? 0, style).toBe(ruled.has(style) ? 1 : 0);
      expect(w.softRules ?? 0, style).toBe(ruled.has(style) ? 1 : 0);
    }
  });

  it("reads each combat card's role from its definition", () => {
    const roles = (n: string) => [...cardCombatRoles(n)].sort();
    expect(roles("Majesty")).toContain("combatEnds");
    expect(roles("Pass Through Shadow")).toContain("combatEnds");
    expect(roles("Quickness")).toEqual(["additionalStrike"]);
    expect(roles("Hunger of Marduk")).toContain("steal");
    expect(roles("Immortal Grapple")).toContain("handStrikesOnly");
    expect(roles("Hidden Strength")).toContain("prevent");
    expect(roles("Rego Motum")).toContain("prevent");
    expect(roles("Flash")).toEqual(expect.arrayContaining(["maneuver", "press"]));
    expect(roles("Taste of Vitae")).toEqual(["bloodGain"]);
    expect(roles("Roundhouse")).toEqual(["strike"]);
    expect(roles("Torn Signpost")).toEqual(["strength"]);
    expect(roles("Second Tradition: Domain")).toEqual(["unlockToBlock"]);
    // Negative space: a card that is not for a fight has none.
    expect(roles("Blood Doll")).toEqual([]);
    expect(roles("Govern the Unaligned")).toEqual([]);
  });

  it("moves only the options it reads, discards only dead cards, and puts the fight's numbers in the view", () => {
    const rows = [0, 1, 2].flatMap((d) => compare(d));
    const reads = new Set(["discard", "transferToVampire", "takeAction", "declareBlock", "chooseStrike", "playCard"]);
    const moved = rows.filter((r) => r.on !== r.off);
    expect(moved.length).toBeGreaterThan(0);
    for (const r of moved) expect(reads.has(r.o.kind)).toBe(true);
    // Every discard option says whether the card is usable; a discard moves only UP.
    const discards = rows.filter((r) => r.o.kind === "discard");
    expect(discards.length).toBeGreaterThan(0);
    for (const r of discards) expect(typeof (r.o as { usable?: boolean }).usable).toBe("boolean");
    for (const r of discards.filter((x) => x.on !== x.off)) expect(r.on).toBeGreaterThan(r.off);
    // In a fight, only a card with a fight role moves.
    for (const r of moved.filter((x) => x.dp.window.startsWith("combat.") && x.o.kind === "playCard")) {
      expect(((r.o as { combat?: CombatRole[] }).combat ?? []).length).toBeGreaterThan(0);
    }
    // And the view of a fight carries its public numbers.
    const fights = rows.filter((r) => r.view.combat);
    expect(fights.length).toBeGreaterThan(0);
    for (const r of fights) {
      const c = r.view.combat!;
      expect(c.strength).toBeDefined();
      expect(c.strikes).toBeDefined();
      expect(Array.isArray(c.pendingDamage)).toBe(true);
      expect(c.bloodLost).toBeDefined();
    }
  }, 600_000);

  it("A1: the engine marks a card no minion of the seat can play as dead, and the dead card beats passing", () => {
    // Precon decks almost never hold a dead card (the uncontrolled region counts too), so make one: swap a
    // hand card for a discipline card none of the seat's vampires has.
    const engine = new VtesEngine(trialDealState(trialTableDeal(7, 0)), TRAINING_REGISTRY);
    let dp = engine.decision();
    while (dp && dp.window !== "turn.discard") {
      engine.choose(off.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
      dp = engine.decision();
    }
    expect(dp).toBeTruthy();
    const seat = engine.state.seats.find((s) => s.id === dp!.seat)!;
    const has = new Set<string>();
    for (const m of [...seat.minions, ...seat.uncontrolled.map((u) => u.card)]) {
      for (const d of Object.keys(m.disciplines)) has.add(d.toLowerCase());
    }
    const dead = ["Majesty", "Immortal Grapple", "Hidden Strength", "Quickness", "Pass Through Shadow", "Hunger of Marduk"]
      .find((n) => !cardDisciplinesOf(n).some((d) => has.has(d)));
    expect(dead).toBeDefined();
    const live = seat.hand[1]!;
    seat.hand[0]!.name = dead!;
    const fresh = engine.decision()!;
    const discardOf = (id: string) => fresh.options.find((o) => o.kind === "discard" && o.card === id) as Extract<LegalOption, { kind: "discard" }>;
    expect(discardOf(seat.hand[0]!.id).usable).toBe(false);
    const view = viewFor(engine.state, fresh.seat);
    expect(on.score(discardOf(seat.hand[0]!.id), fresh, view)).toBeGreaterThan(DEFAULT_WEIGHTS.pass);
    expect(off.score(discardOf(seat.hand[0]!.id), fresh, view)).toBeLessThan(DEFAULT_WEIGHTS.pass);
    // Negative space: a usable single card is not discarded.
    if (discardOf(live.id).usable && seat.hand.filter((c) => c.name === live.name).length < 3) {
      expect(on.score(discardOf(live.id), fresh, view)).toBe(off.score(discardOf(live.id), fresh, view));
    }
  });

  it("D3: bounces a bleed to the prey, never into an oust that pays somebody else", () => {
    const view = boardView();
    const me = view.you;
    const pred = predatorOf(view, me)!;
    const prey = preyOf(view, me)!;
    const cross = view.seats.find((s) => !s.ousted && s.id !== me && s.id !== prey && s.id !== pred)!.id;
    view.action = {
      actionId: "a1", kind: "bleed", acting: vampireOf(view, pred).id, actingSeat: pred, target: me, directed: true,
      stealth: 0, bleed: 3, cardName: null, political: false, intercept: {}, blockedBy: null,
    };
    const opts = [prey, cross].map((t) => card(`play:Deflection:-:x:${t}:c1`, { target: t }));
    const dp = dpOf(view, "action.effects", opts);
    const [toPrey, toCross] = opts.map((o) => on.score(o, dp, view));
    const [offPrey, offCross] = opts.map((o) => off.score(o, dp, view));
    // Without the batch the two targets tie; with it the prey wins.
    expect(offPrey).toBe(offCross);
    expect(toPrey!).toBeGreaterThan(toCross!);
    // A cross-table seat the bleed would oust pays its own predator, not us: the worst target.
    view.seats.find((s) => s.id === cross)!.pool = 2;
    expect(on.score(opts[1]!, dp, view)).toBe(off.score(opts[1]!, dp, view) - 2 * N);
  });

  it("D1+: holds an unlock-to-block reaction unless the block can happen", () => {
    const view = boardView();
    const me = view.you;
    const pred = predatorOf(view, me)!;
    const mine = vampireOf(view, me);
    const unlock = card("play:Second Tradition: Domain:SUPERIOR:m:c4", {}, ["unlockToBlock"], mine.id);
    const dp = dpOf(view, "action.effects", [unlock]);
    const bleedAtMe = (stealth: number): void => {
      view.action = {
        actionId: "a2", kind: "bleed", acting: vampireOf(view, pred).id, actingSeat: pred, target: me, directed: true,
        stealth, bleed: 1, cardName: null, political: false, intercept: { [mine.id]: 0 }, blockedBy: null,
      };
    };
    bleedAtMe(3); // 0 intercept + the card's 2 cannot reach 3 stealth: hold it
    expect(on.score(unlock, dp, view)).toBe(off.score(unlock, dp, view) - N);
    bleedAtMe(2); // it reaches: no nudge
    expect(on.score(unlock, dp, view)).toBe(off.score(unlock, dp, view));
  });

  it("H7: prevents only damage that matters", () => {
    const view = boardView();
    const me = view.you;
    const prey = preyOf(view, me)!;
    const mine = vampireOf(view, me), foe = vampireOf(view, prey);
    mine.blood = 4;
    const fight = (amount: number, aggravated = false): void => {
      view.combat = {
        round: 1, step: "damageResolution", range: "close", acting: mine.id, actingSeat: me, opposing: foe.id,
        opposingSeat: prey, side: "acting", opponent: foe.id, fromBlock: true,
        strength: { acting: 1, opposing: 1 }, strikes: { acting: null, opposing: null },
        pendingDamage: [{ minion: mine.id, amount, aggravated, fromStrike: true }], bloodLost: { acting: 0, opposing: 0 },
      };
    };
    const prevent = card("play:Hidden Strength:-:m:c2", {}, ["prevent"], mine.id);
    const dp = dpOf(view, "combat.damageResolution", [prevent]);
    fight(1); // 1 damage on 4 blood: mend it and keep the card
    expect(on.score(prevent, dp, view)).toBe(off.score(prevent, dp, view) - N);
    fight(4); // 4 on 4 leaves it empty: prevent
    expect(on.score(prevent, dp, view)).toBe(off.score(prevent, dp, view));
    fight(1, true); // aggravated: prevent
    expect(on.score(prevent, dp, view)).toBe(off.score(prevent, dp, view));
  });

  it("H5: reads the first chooser — no strike card into combat ends", () => {
    const view = boardView();
    const me = view.you;
    const pred = predatorOf(view, me)!;
    const mine = vampireOf(view, me), foe = vampireOf(view, pred);
    mine.blood = 5;
    foe.blood = 5;
    const strike = { combatEnds: false, dodge: false, damage: 1, ranged: false, aggravated: false, stealBlood: 0, declined: false };
    const setFoe = (s: typeof strike): void => {
      view.combat = {
        round: 1, step: "chooseStrike", range: "close", acting: foe.id, actingSeat: pred, opposing: mine.id,
        opposingSeat: me, side: "opposing", opponent: foe.id, fromBlock: true,
        strength: { acting: 1, opposing: 1 }, strikes: { acting: s, opposing: null },
        pendingDamage: [], bloodLost: { acting: 0, opposing: 0 },
      };
    };
    const hit = card("play:Roundhouse:-:m:c3", {}, ["strike"], mine.id);
    const dp = dpOf(view, "combat.chooseStrike", [hit]);
    setFoe(strike);
    const plain = on.score(hit, dp, view) - off.score(hit, dp, view);
    setFoe({ ...strike, combatEnds: true });
    expect(on.score(hit, dp, view) - off.score(hit, dp, view)).toBe(-N);
    expect(plain).toBeGreaterThan(-N);
  });

  it("is reachable from the bench names", () => {
    expect(policyFromName("balanced:rules2").name).toBe("Balanced+rules+rules2");
    expect(policyFromName("balanced:rules2only").name).toBe("Balanced+rules2");
    expect(policyFromName("balanced:norules").name).toBe("Balanced (no rules)");
    expect(policyFromName("style:bruiser,rules2").name).toBe("bruiser+rules2");
    expect(() => policyFromName("style:bruiser,nonsense")).toThrow();
    expect(() => policyFromName("balanced:rules3")).toThrow();
  });
});
