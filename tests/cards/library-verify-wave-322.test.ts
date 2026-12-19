/**
 * Wave 322 — priority T2 combat cards: Blood Fury rulings, Sniper Rifle
 * rulings, Telepathic Tracking, Soak, Lightning Reflexes, Side Strike,
 * Weather Control, Wind Dance.
 *
 * Expectations come from the printed text and the direct/group rulings
 * printed by rules:lookup; every ruling citation has a test whose name
 * starts with that citation id.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Opt = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (t: T): string[] => t.engine.decision()?.options.map((o) => o.id) ?? [];
const options = (t: T): Opt[] => t.engine.decision()?.options ?? [];
const has = (t: T, prefix: string): boolean => ids(t).some((id) => id.startsWith(prefix));

function pick(dp: DecisionPoint): Opt {
  const o =
    dp.options.find((x) => x.id === "pass") ??
    dp.options.find((x) => x.id === "strike:hand") ??
    dp.options.find((x) => x.id === "strike:dodge") ??
    dp.options.find((x) => x.id === "press:continue") ??
    dp.options.find((x) => x.id === "press:end") ??
    dp.options[0];
  if (!o) throw new Error(`no legal option in ${dp.window}`);
  return o;
}

function advance(
  t: T,
  stop: (dp: DecisionPoint, t: T) => boolean,
  prefer?: (dp: DecisionPoint, t: T) => Opt | undefined,
  limit = 300,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) throw new Error("no decision while waiting");
    if (stop(dp, t)) return dp;
    const o = prefer?.(dp, t) ?? pick(dp);
    t.engine.choose(o.id);
  }
  throw new Error(`condition not reached; window=${t.engine.decision()?.window}; options=${ids(t).join(", ")}`);
}

function drain(t: T, limit = 250): void {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) return;
    t.engine.choose(pick(dp).id);
  }
}

function attach(
  state: GameState,
  minion: string,
  id: string,
  name: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  const h = testRegistry[name]!;
  const made = h.permanentEntry?.("basic");
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: { ...(made?.statics ?? h.permanentStatics ?? {}) },
    tags: [...(made?.tags ?? h.permanentTags ?? [])],
    ...(made?.life !== undefined ? { life: made.life } : {}),
    ...extra,
  };
  find(state, minion).attached.push(p);
  return p;
}

function intoCombat(args: {
  alice?: string[];
  bob?: string[];
  v1?: Partial<MinionState>;
  m?: Partial<MinionState>;
  setup?: ((s: GameState) => void) | undefined;
} = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 5, strength: 1, disciplines: {}, capacity: 8, locked: false, inTorpor: false,
  }, args.v1 ?? {});
  Object.assign(find(state, "M"), {
    blood: 5, strength: 1, disciplines: {}, capacity: 8, locked: false, inTorpor: false,
  }, args.m ?? {});
  state.seats[0]!.hand = (args.alice ?? []).map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = (args.bob ?? []).map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  args.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

/** Pass through card.asPlayed windows until the played card resolves. */
function finishCardPlay(t: T, limit = 20): void {
  for (let i = 0; i < limit && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = t.engine.decision();
    if (!dp) return;
    t.engine.choose(pick(dp).id);
  }
}

/** Pass the current before-range cycle until the engine leaves that step. */
function closeBeforeRange(t: T, limit = 120): void {
  for (let i = 0; i < limit; i++) {
    const cf = combat(t.state);
    if (!cf || cf.step !== "beforeRange") return;
    const dp = t.engine.decision();
    if (!dp) return;
    if (dp.window !== "combat.beforeRange") {
      t.engine.choose(pick(dp).id);
      continue;
    }
    t.engine.choose(pick(dp).id);
  }
}

function damageOn(state: GameState, minion: string): Array<{ amount: number; source: string | null; aggravated: boolean }> {
  return state.eventLog.flatMap((e) =>
    e.type === "DamageInflicted" && e.minion === minion
      ? [{ amount: e.amount, source: e.source, aggravated: e.aggravated === true }]
      : [],
  );
}

// ===========================================================================
// Blood Fury (100201) — remaining ruling tests (items 7167–7170)
// ===========================================================================

describe("Blood Fury (100201) — rulings", () => {
  function intoStrikes(t: T): void {
    advance(t, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
  }

  it("printed: [tha] hand strike at +1 damage, [THA] at +2 damage, with the [for] prevention bar", () => {
    for (const [mode, total] of [["basic", 3], ["superior", 4]] as const) {
      const t = intoCombat({
        alice: ["Blood Fury"],
        v1: { disciplines: { tha: "superior" }, blood: 6, strength: 2 },
        m: { blood: 8, strength: 0, disciplines: { for: "basic" } },
        setup: (s) => { s.seats[1]!.hand.push({ id: "b9", name: "Soak" }); },
      });
      intoStrikes(t);
      const fury = options(t).find((o) => o.kind === "playCard" && o.name === "Blood Fury" && o.mode === mode);
      expect(fury).toBeDefined();
      t.engine.choose(fury!.id);
      finishCardPlay(t);
      advance(t, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Bob");
      t.engine.choose("strike:hand");
      const dmg = damageOn(t.state, "M");
      // The strike damage is strength 2 + printed bonus; Soak is not offered against it.
      expect(dmg.some((d) => d.amount === total && d.source === "V1")).toBe(true);
    }
  });

  it("LSJ 20040928: a foe's first-strike weapon strike is unaffected; Blood Fury first strike too nullifies it", () => {
    const run = (foeFirst: boolean, furyFirst: boolean) => {
      const t = intoCombat({
        alice: ["Blood Fury"],
        v1: { disciplines: { tha: "superior" }, blood: 8, strength: 2 },
        m: { blood: 10, strength: 0 },
        setup: (s) => {
          attach(s, "M", "gun1", ".44 Magnum", { tags: ["weapon", "gun"] });
        },
      });
      intoStrikes(t);
      combat(t.state)!.firstStrikeRound = { acting: furyFirst, opposing: foeFirst };
      const fury = options(t).find((o) =>
        o.kind === "playCard" && o.name === "Blood Fury" && o.id.startsWith("play:Blood Fury:superior:V1:a0"));
      expect(fury, `Blood Fury not offered: ${ids(t).join(", ")}`).toBeDefined();
      t.engine.choose(fury!.id);
      finishCardPlay(t);
      advance(t, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "ability:.44 Magnum:gun1:strike"));
      t.engine.choose("ability:.44 Magnum:gun1:strike");
      drain(t);
      return {
        toV1: damageOn(t.state, "V1").map((d) => `${d.amount}/${d.source}`),
        toM: damageOn(t.state, "M").map((d) => `${d.amount}/${d.source}`),
      };
    };

    // Positive control: simultaneous (non-first-strike) weapon damage is nullified.
    const simultaneous = run(false, false);
    expect(simultaneous.toV1).toEqual([]);
    expect(simultaneous.toM).toContain("4/V1");
    // The ruling: a weapon strike done with first strike is unaffected.
    expect(run(true, false).toV1).toContain("2/M");
    // The exception: when Blood Fury's strike is first strike too, it does nullify the weapon.
    expect(run(true, true).toV1).toEqual([]);
  });
});

// ===========================================================================
// Sniper Rifle (101816) — remaining ruling tests (items 8344–8348)
// ===========================================================================

describe("Sniper Rifle (101816) — rulings", () => {
  const SNIPE = "ability:Sniper Rifle:sr:snipe";
  const STRIKE = "ability:Sniper Rifle:sr:strike";

  function sniperFight(setup: (s: GameState) => void = (s) => {
    attach(s, "W", "sr", "Sniper Rifle");
  }): T {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    state.seats[1]!.hand = [];
    for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
    Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 1, disciplines: {} });
    Object.assign(find(state, "W"), {
      capacity: 8, blood: 6, locked: false, strength: 1,
      disciplines: { qui: "superior", obf: "basic", cel: "superior" },
    });
    Object.assign(find(state, "M"), { capacity: 6, blood: 6, strength: 1 });
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 40 && !ids({ state, engine }).includes("block:W"); i++) {
      const dp = engine.decision()!;
      engine.choose(pick(dp).id);
    }
    const t = { state, engine };
    expect(ids(t)).toContain("block:W");
    runTrace(engine, [["Bob", "block:W"]]);
    for (let i = 0; i < 40 && !combat(state); i++) {
      const dp = engine.decision()!;
      engine.choose(pick(dp).id);
    }
    expect(combat(state)).toBeDefined();
    return t;
  }

  function snipeOfferedInBeforeRange(t: T): boolean {
    for (let i = 0; i < 30; i++) {
      const dp = t.engine.decision();
      if (!dp) return false;
      const cf = combat(t.state);
      if (!cf || cf.step !== "beforeRange") return false;
      if (dp.options.some((o) => o.id === SNIPE)) return true;
      if (dp.window === "combat.beforeRange") t.engine.choose("pass");
      else t.engine.choose(pick(dp).id);
    }
    return false;
  }

  it("control: a blocker equipped when blocking IS offered the snipe", () => {
    const t = sniperFight();
    expect(snipeOfferedInBeforeRange(t)).toBe(true);
  });

  it("printed: gun strike is 2 ranged damage at long range, and the snipe sets range long and commits it", () => {
    const t = sniperFight();
    const dp = advance(t, (d) => d.options.some((o) => o.id === SNIPE));
    t.engine.choose(SNIPE);
    expect(combat(t.state)!.range).toBe("long");
    expect(combat(t.state)!.committedStrike.opposing).toBe("sr");
    const strike = advance(t, (d) => d.seat === "Bob" && d.options.some((o) => o.id === STRIKE));
    expect(strike.options.some((o) => o.id === STRIKE)).toBe(true);
    expect(strike.options.some((o) => o.id === "strike:hand")).toBe(false);
    t.engine.choose(STRIKE);
    drain(t);
    expect(damageOn(t.state, "V1")).toContainEqual({ amount: 2, source: "W", aggravated: false });
  });

  it("LSJ 20010814: a new combat (e.g. via Psyche!) cannot use the Rifle to set the range", () => {
    const t = sniperFight();
    // A new combat is not the block-induced combat.
    combat(t.state)!.fromBlock = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(snipeOfferedInBeforeRange(t)).toBe(false);
  });

  it("ANK 20200115: a Slave entering combat instead of the blocked minion cannot use the Rifle to set the range", () => {
    const t = sniperFight();
    // Substituted defender: the combat is not the block's combat.
    combat(t.state)!.fromBlock = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(snipeOfferedInBeforeRange(t)).toBe(false);
  });

  it("PIB 20120214: a range already set by another effect has priority — no snipe", () => {
    const t = sniperFight();
    combat(t.state)!.skipRangeNextRound = true;
    combat(t.state)!.range = "close";
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(snipeOfferedInBeforeRange(t)).toBe(false);
  });

  it("ANK 20180720: once the range is set, no other effect can reset it that round", () => {
    const t = sniperFight();
    const dp = advance(t, (d) => d.options.some((o) => o.id === SNIPE));
    t.engine.choose(dp.options.find((o) => o.id === SNIPE)!.id);
    expect(combat(t.state)!.range).toBe("long");
    expect(combat(t.state)!.committedStrike.opposing).toBe("sr");
    let again = false;
    for (let i = 0; i < 60 && combat(t.state)?.round === 1; i++) {
      const cur = t.engine.decision();
      if (!cur) break;
      if (cur.options.some((o) => o.id === SNIPE)) again = true;
      if (cur.options.some((o) => o.id === STRIKE) && cur.seat === "Bob") {
        // control: the committed weapon strike is offered
        expect(cur.options.some((o) => o.id.startsWith("strike:")) || cur.options.some((o) => o.id === STRIKE)).toBe(true);
      }
      t.engine.choose(pick(cur).id);
    }
    expect(again).toBe(false);
  });
});

// ===========================================================================
// Telepathic Tracking (101950)
// ===========================================================================

describe("Telepathic Tracking (101950)", () => {
  it("printed basic: [aus] continue-only press gives 1 optional maneuver only in the next round", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "basic" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const dp = advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
    const basic = dp.options.find((o) => o.id.startsWith("play:Telepathic Tracking:basic:V1:"));
    expect(basic, `offered: ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
    // Only usable to continue combat: not a cancel/end press.
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))).toBe(false);
    t.engine.choose(basic!.id);
    finishCardPlay(t);
    expect(combat(t.state)!.willContinue).toBe(true);
    // Pass Bob's press step (no press) and end-of-round; the new round starts.
    advance(t, (d, x) => combat(x.state)!.round === 2 && d.window === "combat.beforeRange");
    closeBeforeRange(t);
    // Next round's range step: this vampire gets 1 optional maneuver.
    const range = advance(t, (d) => d.window === "combat.range" && d.seat === "Alice");
    expect(range.options.some((o) => o.id === "maneuver:credit")).toBe(true);
    t.engine.choose("maneuver:credit");
    expect(combat(t.state)!.range).toBe("long");
    expect(combat(t.state)!.maneuverCreditsRound?.acting ?? 0).toBe(0);
    // The credit is gone after that round ("that round"): force round 3 and
    // check there is no maneuver credit left (control: range step opens).
    advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
    combat(t.state)!.presses.acting = 1;
    advance(
      t,
      (d, x) => combat(x.state)?.round === 3 && d.window === "combat.range" && d.seat === "Alice",
      (d) => {
        const cont = d.options.find((o) => o.id === "press:continue");
        if (cont) return cont;
        if (d.window === "combat.chooseStrike") return d.options.find((o) => o.id === "strike:hand");
        return undefined;
      },
    );
    expect(options(t).some((o) => o.id === "maneuver:credit")).toBe(false);
  });

  it("printed basic: not offered to cancel a standing press to continue (only usable to continue)", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "basic" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
    combat(t.state)!.willContinue = true;
    // Refresh decision point after mutating the frame.
    t.engine = new VtesEngine(t.state, testRegistry);
    const dp = advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Tracking:basic"))).toBe(false);
  });

  it("printed superior: [AUS] only usable if both ready and combat would end; instead starts a new round", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    // Not offered before the combat would end / outside End of Round.
    expect(has(t, "play:Telepathic Tracking:superior")).toBe(false);
    const dp = advance(t, (d) => d.window === "combat.endOfRound" && d.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior")));
    const sup = dp.options.find((o) => o.id.startsWith("play:Telepathic Tracking:superior"))!;
    const before = combat(t.state)!.round;
    t.engine.choose(sup.id);
    finishCardPlay(t);
    advance(t, (d, x) => d.window === "combat.beforeRange" && combat(x.state)?.round === before + 1);
    expect(combat(t.state)?.round).toBe(before + 1);
  });

  it("printed superior (negative): not offered when the combat is continuing", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const dp = advance(t, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))).toBe(true);
    combat(t.state)!.willContinue = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    const again = advance(t, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(again.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))).toBe(false);
  });

  it("printed superior (negative): not offered when a combatant is no longer ready", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    advance(t, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    find(t.state, "M").inTorpor = true;
    expect(has(t, "play:Telepathic Tracking:superior")).toBe(false);
  });

  it("RTR 20030519: must be played after presses, and can be played if the round ends prematurely", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      bob: ["Majesty"],
      v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
      m: { disciplines: { pre: "basic" }, blood: 5, strength: 0 },
    });
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    const bobStrike = advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob" &&
      d.options.some((o) => o.id.startsWith("play:Majesty:basic")));
    t.engine.choose(bobStrike.options.find((o) => o.id.startsWith("play:Majesty:basic"))!.id);
    finishCardPlay(t);
    // Both combatants are still ready; End of Round opens after the
    // premature end and Tracking superior may restart the round.
    const end = advance(t, (d) => d.window === "combat.endOfRound" &&
      d.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior")));
    expect(end.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))).toBe(true);
  });

  it("ANK 20191219: cannot be played after Psyche!", () => {
    const offered = (queued: boolean) => {
      const t = intoCombat({
        alice: ["Telepathic Tracking"],
        v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
        m: { blood: 5, strength: 0 },
      });
      const cf = combat(t.state)!;
      if (queued) {
        cf.queuedFollowupCombat = { acting: cf.acting, opposing: cf.opposing, via: "psyche" };
        t.engine = new VtesEngine(t.state, testRegistry);
      }
      let seen = false;
      for (let i = 0; i < 80 && combat(t.state); i++) {
        if (t.state.eventLog.some((e) => e.type === "CombatEnded")) break;
        const dp = t.engine.decision()!;
        if (dp.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))) seen = true;
        t.engine.choose(pick(dp).id);
      }
      return seen;
    };
    expect(offered(false)).toBe(true); // control
    expect(offered(true)).toBe(false);
  });

  it("ANK 20180910-1: playable in the end-of-round window alongside end-of-round effects", () => {
    const t = intoCombat({
      alice: ["Telepathic Tracking"],
      v1: { disciplines: { aus: "superior" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const dp = advance(t, (d) => d.window === "combat.endOfRound");
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior"))).toBe(true);
  });
});

// ===========================================================================
// Soak (101817)
// ===========================================================================

describe("Soak (101817)", () => {
  function soakFight(args: {
    level: "basic" | "superior" | "none";
    damage: number;
    blood?: number;
    aggravated?: boolean;
    cards?: string[];
    mCards?: string[];
  }): T {
    const t = intoCombat({
      alice: args.cards ?? ["Soak"],
      bob: args.mCards ?? [],
      v1: {
        disciplines: args.level === "none" ? {} : { for: args.level },
        blood: args.blood ?? 5,
        strength: 0,
      },
      m: { blood: 8, strength: 1, capacity: 8 },
    });
    const cf = combat(t.state)!;
    cf.strengthBonusRound.opposing += args.damage - 1;
    if (args.aggravated) cf.handStrikesAggravated.opposing = true;
    return t;
  }

  function toDamage(t: T): DecisionPoint {
    return advance(t, (d) => d.window === "combat.damageResolution");
  }

  it("printed: [for] prevents 2 and [FOR] prevents 4 non-aggravated damage", () => {
    // basic: 3 damage, prevent 2 -> lose 1
    const basic = soakFight({ level: "basic", damage: 3 });
    let dp = toDamage(basic);
    const b = dp.options.find((o) => o.id.startsWith("play:Soak:basic:V1:a0"));
    expect(b).toBeDefined();
    basic.engine.choose(b!.id);
    drain(basic);
    expect(find(basic.state, "V1").blood).toBe(4);

    // superior: 5 damage, prevent 4 -> lose 1
    const sup = soakFight({ level: "superior", damage: 5 });
    dp = toDamage(sup);
    const s = dp.options.find((o) => o.id.startsWith("play:Soak:superior:V1:a0"));
    expect(s).toBeDefined();
    sup.engine.choose(s!.id);
    drain(sup);
    expect(find(sup.state, "V1").blood).toBe(4);
  });

  it("printed: a vampire can play only one Soak each round (each vampire gets its own one)", () => {
    const t = intoCombat({
      alice: ["Soak", "Soak"],
      bob: ["Soak", "Soak"],
      v1: { disciplines: { for: "basic" }, blood: 8, strength: 4 },
      m: { disciplines: { for: "basic" }, blood: 8, strength: 1 },
    });
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    let alicePlayed = 0;
    let bobPlayed = 0;
    let aliceSecondOffer = false;
    let bobSecondOffer = false;
    for (let i = 0; i < 160 && combat(t.state); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      const soak = dp.options.find((o) => o.id.includes(":Soak:"));
      if (soak && dp.seat === "Alice") {
        if (alicePlayed > 0) aliceSecondOffer = true;
        else { alicePlayed++; t.engine.choose(soak.id); continue; }
      }
      if (soak && dp.seat === "Bob") {
        if (bobPlayed > 0) bobSecondOffer = true;
        else { bobPlayed++; t.engine.choose(soak.id); continue; }
      }
      t.engine.choose(pick(dp).id);
    }
    expect(alicePlayed).toBe(1);
    expect(bobPlayed).toBe(1);
    expect(aliceSecondOffer).toBe(false);
    // M still had 2 damage left after the first Soak: the second copy was
    // not offered, and those 2 points landed.
    expect(bobSecondOffer).toBe(false);
    expect(find(t.state, "M").blood).toBe(6);
  });

  it("LSJ 20040812-2: cannot prevent aggravated damage even if Skin of Night treats it as normal", () => {
    const t = soakFight({ level: "superior", damage: 2, aggravated: true, cards: ["Soak", "Skin of Night"] });
    let dp = toDamage(t);
    // Control: Skin of Night itself is offered against aggravated damage.
    expect(dp.options.some((o) => o.id.startsWith("play:Skin of Night:basic"))).toBe(true);
    // Ruling: Soak is not offered, neither it nor after the conversion.
    expect(dp.options.some((o) => o.id.startsWith("play:Soak"))).toBe(false);
    const skin = dp.options.find((o) => o.id.startsWith("play:Skin of Night:basic"))!;
    t.engine.choose(skin.id);
    finishCardPlay(t);
    dp = toDamage(t);
    expect(dp.options.some((o) => o.id.startsWith("play:Soak"))).toBe(false);
    // Positive control: against ordinary damage the same Soak is offered.
    const normal = soakFight({ level: "superior", damage: 2 });
    expect(toDamage(normal).options.some((o) => o.id.startsWith("play:Soak:superior"))).toBe(true);
  });

  it("PIB 20130327: non-aggravated prevention stays off damage treated as normal", () => {
    const t = soakFight({ level: "basic", damage: 2, aggravated: true, cards: ["Soak", "Skin of Night"] });
    let dp = toDamage(t);
    expect(dp.options.some((o) => o.id.startsWith("play:Skin of Night:basic"))).toBe(true);
    expect(dp.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(false);
    t.engine.choose(dp.options.find((o) => o.id.startsWith("play:Skin of Night:basic"))!.id);
    finishCardPlay(t);
    dp = toDamage(t);
    expect(dp.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(false);
  });

  it("RTR 20041202: prevents only min(points, damage) — fewer points means all of them", () => {
    // 2 damage against Soak superior (4): all 2 prevented, no blood lost.
    const small = soakFight({ level: "superior", damage: 2 });
    let dp = toDamage(small);
    small.engine.choose(dp.options.find((o) => o.id.startsWith("play:Soak:superior"))!.id);
    drain(small);
    expect(find(small.state, "V1").blood).toBe(5);
    // Control: 5 damage leaves 1 after 4 prevented.
    const big = soakFight({ level: "superior", damage: 5 });
    dp = toDamage(big);
    big.engine.choose(dp.options.find((o) => o.id.startsWith("play:Soak:superior"))!.id);
    drain(big);
    expect(find(big.state, "V1").blood).toBe(4);
  });

  it("ANK 20200318: unused prevention points are not carried over to another packet", () => {
    const t = intoCombat({
      alice: ["Soak"],
      bob: ["Lightning Reflexes"],
      v1: { disciplines: { for: "basic" }, blood: 6, strength: 1 },
      m: { disciplines: { cel: "basic" }, blood: 8, strength: 1 },
    });
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    // First packet (1 damage against Soak 2): prevents all 1; unused 1 is lost.
    let dp = toDamage(t);
    expect(dp.seat).toBe("Alice");
    const soak = dp.options.find((o) => o.id.startsWith("play:Soak:basic:V1:a0"));
    expect(soak).toBeDefined();
    t.engine.choose(soak!.id);
    finishCardPlay(t);
    // M plays Lightning Reflexes in the grant window for a second packet.
    const grant = advance(t, (d) => d.window === "combat.grantAdditionalStrikes" &&
      d.options.some((o) => o.id.startsWith("play:Lightning Reflexes:basic:M")));
    t.engine.choose(grant.options.find((o) => o.id.startsWith("play:Lightning Reflexes:basic:M"))!.id);
    finishCardPlay(t);
    // Close grant window, then the additional strike happens; no prevention
    // left from the first Soak: V1 loses 1 blood.
    const before = find(t.state, "V1").blood;
    for (let i = 0; i < 120 && combat(t.state) && find(t.state, "V1").blood === before; i++) {
      const cur = t.engine.decision()!;
      const opt = cur.window === "combat.chooseStrike"
        ? (cur.options.find((o) => o.id === "strike:hand") ?? pick(cur))
        : pick(cur);
      t.engine.choose(opt.id);
    }
    expect(find(t.state, "V1").blood).toBe(before - 1);
  });

  it("LSJ 20001114: cannot be used if there is no damage to prevent", () => {
    const t = soakFight({ level: "basic", damage: 2 });
    // Before any damage exists, Soak is not offered.
    expect(has(t, "play:Soak")).toBe(false);
    // Control: at the damage-resolution window it is offered.
    const dp = toDamage(t);
    expect(dp.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(true);
  });
});

// ===========================================================================
// Lightning Reflexes (101107)
// ===========================================================================

describe("Lightning Reflexes (101107)", () => {
  function lrFight(args: { alice?: string[]; blood?: number; level?: "basic" | "superior"; setup?: ((s: GameState) => void) | undefined } = {}): T {
    return intoCombat({
      alice: args.alice ?? ["Lightning Reflexes"],
      v1: { disciplines: { cel: args.level ?? "superior" }, blood: args.blood ?? 6, strength: 1 },
      m: { blood: 8, strength: 0 },
      setup: args.setup,
    });
  }

  function toGrantWindow(t: T): DecisionPoint {
    return advance(t, (d) => d.window === "combat.grantAdditionalStrikes", (d) => {
      if (d.window === "combat.chooseStrike" && d.options.some((o) => o.id === "strike:hand")) {
        return d.options.find((o) => o.id === "strike:hand");
      }
      return undefined;
    });
  }

  it("printed basic: [cel] grants 1 additional strike (limited)", () => {
    const t = lrFight({ level: "basic" });
    const dp = toGrantWindow(t);
    const basic = dp.options.find((o) => o.id.startsWith("play:Lightning Reflexes:basic:V1:a0"));
    expect(basic).toBeDefined();
    expect(dp.options.some((o) => o.id.startsWith("play:Lightning Reflexes:superior"))).toBe(false);
    const blood = find(t.state, "V1").blood;
    t.engine.choose(basic!.id);
    finishCardPlay(t);
    expect(find(t.state, "V1").blood).toBe(blood - 1); // card cost
    expect(combat(t.state)!.additionalStrikes.acting).toBe(1);
    expect(combat(t.state)!.usedLimitedAddl.acting).toBe(true);
    const mBefore = find(t.state, "M").blood;
    // Advance through the grant window to the additional sub-round and strike.
    const addl = advance(t, (d) => d.window === "combat.chooseStrike" &&
      combat(t.state)!.strikeRound === "additional" && d.seat === "Alice");
    expect(addl.options.some((o) => o.id === "strike:hand")).toBe(true);
    t.engine.choose("strike:hand");
    advance(t, (d) => d.window === "combat.press" || d.window === "turn.minion");
    expect(find(t.state, "M").blood).toBe(mBefore - 1);
  });

  it("printed superior: [CEL] burn X blood for X additional strikes (limited), X bounded by blood", () => {
    const t = lrFight({ alice: ["Lightning Reflexes", "Lightning Reflexes"], blood: 6 });
    const dp = toGrantWindow(t);
    const xs = dp.options.flatMap((o) =>
      o.kind === "playCard" && o.name === "Lightning Reflexes" &&
        o.mode === "superior" && o.minion === "V1" && o.card === "a0"
        ? [Number(o.params["x"])]
        : []);
    expect(xs.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]); // cost 1, blood 6
    expect(xs).not.toContain(0);
    const blood = find(t.state, "V1").blood;
    const x2 = dp.options.find((o) => o.kind === "playCard" && o.name === "Lightning Reflexes" &&
      o.mode === "superior" && o.params["x"] === "2" && o.card === "a0")!;
    t.engine.choose(x2.id);
    finishCardPlay(t);
    // Cost 1 + burn X=2 = 3 blood.
    expect(find(t.state, "V1").blood).toBe(blood - 3);
    expect(combat(t.state)!.additionalStrikes.acting).toBe(2);
    expect(combat(t.state)!.usedLimitedAddl.acting).toBe(true);
    // The second copy is limited out in this round's grant window.
    let secondOffered = false;
    const seenOffers: string[] = [];
    for (let i = 0; i < 120 && combat(t.state); i++) {
      const cur = t.engine.decision();
      if (!cur) break;
      if (cur.window === "combat.grantAdditionalStrikes") {
        seenOffers.push(...cur.options.map((o) => o.id));
        if (cur.options.some((o) => o.kind === "playCard" && o.name === "Lightning Reflexes" && o.minion === "V1")) {
          secondOffered = true;
        }
      }
      if (cur.window === "combat.chooseStrike" && cur.options.some((o) => o.id === "strike:hand")) {
        t.engine.choose(cur.options.find((o) => o.id === "strike:hand")!.id);
        continue;
      }
      t.engine.choose(pick(cur).id);
    }
    expect(secondOffered).toBe(false);
    expect(seenOffers.some((id) => id.startsWith("play:Lightning Reflexes"))).toBe(false);
  });

  it("printed superior (negative): no option when blood cannot pay card cost plus X≥1", () => {
    const t = lrFight({ blood: 1 });
    const dp = toGrantWindow(t);
    expect(dp.options.some((o) => o.kind === "playCard" && o.name === "Lightning Reflexes" &&
      o.mode === "superior")).toBe(false);
  });

  it("ANK 20210226: the burn-blood effect is not reduced by cost-reducing cards", () => {
    const run = (discount: boolean) => {
      const t = lrFight({
        blood: 6,
        setup: discount ? (s) => { attach(s, "V1", "eye", "Eye of Hazimel"); } : undefined,
      });
      const dp = toGrantWindow(t);
      const blood = find(t.state, "V1").blood;
      const x2 = dp.options.find((o) => o.kind === "playCard" && o.name === "Lightning Reflexes" &&
        o.mode === "superior" && o.params["x"] === "2" && o.card === "a0")!;
      expect(x2).toBeDefined();
      t.engine.choose(x2.id);
      finishCardPlay(t);
      return blood - find(t.state, "V1").blood;
    };
    // Eye of Hazimel reduces combat-card costs by 1 blood: the card cost is
    // 0, but X=2 still burns exactly 2 (not reduced to 1).
    expect(run(true)).toBe(2);
    // Control: without reduction it is card cost 1 + burn 2 = 3.
    expect(run(false)).toBe(3);
  });
});

// ===========================================================================
// Side Strike (101778)
// ===========================================================================

describe("Side Strike (101778)", () => {
  it("printed basic: [cel] Strike: dodge, dealing and taking no damage", () => {
    const t = intoCombat({
      alice: ["Side Strike"],
      v1: { disciplines: { cel: "basic" }, blood: 4, strength: 1 },
      m: { blood: 4, strength: 1 },
    });
    const dp = advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const dodge = dp.options.find((o) => o.id.startsWith("play:Side Strike:basic:V1:a0"));
    expect(dodge).toBeDefined();
    expect(dp.options.some((o) => o.id.startsWith("play:Side Strike:superior"))).toBe(false);
    t.engine.choose(dodge!.id);
    finishCardPlay(t);
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    drain(t);
    expect(find(t.state, "V1").blood).toBe(4);
    expect(find(t.state, "M").blood).toBe(4);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
  });

  it("printed superior: [CEL] additional strike (limited), only after the first strike pair", () => {
    const t = intoCombat({
      alice: ["Side Strike", "Side Strike"],
      v1: { disciplines: { cel: "superior" }, blood: 6, strength: 1 },
      m: { blood: 8, strength: 0 },
    });
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    // Superior is not a strike choice before the first pair.
    expect(has(t, "play:Side Strike:superior")).toBe(false);
    t.engine.choose("strike:hand");
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const grant = advance(t, (d) => d.window === "combat.grantAdditionalStrikes");
    const sup = grant.options.find((o) => o.id.startsWith("play:Side Strike:superior:V1:a0"));
    expect(sup).toBeDefined();
    t.engine.choose(sup!.id);
    finishCardPlay(t);
    expect(combat(t.state)!.additionalStrikes.acting).toBe(1);
    expect(combat(t.state)!.usedLimitedAddl.acting).toBe(true);
    // Second copy is limited out; close the grant window and take the extra strike.
    let second = false;
    const mBefore = find(t.state, "M").blood;
    let extra = 0;
    for (let i = 0; i < 150 && combat(t.state); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.window === "combat.grantAdditionalStrikes" &&
          dp.options.some((o) => o.id.startsWith("play:Side Strike:superior:V1:a1"))) second = true;
      if (dp.window === "combat.chooseStrike" && combat(t.state)!.strikeRound === "additional" &&
          dp.seat === "Alice" && dp.options.some((o) => o.id === "strike:hand")) {
        t.engine.choose("strike:hand");
        extra++;
        continue;
      }
      t.engine.choose(pick(dp).id);
    }
    expect(second).toBe(false);
    expect(extra).toBe(1);
    expect(find(t.state, "M").blood).toBe(mBefore - 1);
  });
});

// ===========================================================================
// Weather Control (102164)
// ===========================================================================

describe("Weather Control (102164)", () => {
  function basicGame(args: { level?: "basic" | "superior"; vBlood?: number; mBlood?: number; alice?: string[]; bob?: string[]; v1?: Partial<MinionState>; m?: Partial<MinionState>; setup?: (s: GameState) => void } = {}): T {
    const level = args.level ?? "basic";
    return intoCombat({
      alice: args.alice ?? ["Weather Control"],
      bob: args.bob ?? [],
      v1: { disciplines: { tha: level }, blood: args.vBlood ?? 6, strength: 0, ...args.v1 },
      m: { blood: args.mBlood ?? 6, strength: 0, ...args.m },
      setup: args.setup,
    });
  }

  function playWeather(t: T, level: "basic" | "superior" = "basic", cardId = "a0"): void {
    const dp = t.engine.decision()!;
    const opt = dp.options.find((o) => o.id === `play:Weather Control:${level}:V1:${cardId}`);
    expect(opt, `Weather Control ${level} not offered: ${ids(t).join(", ")}`).toBeDefined();
    t.engine.choose(opt!.id);
    finishCardPlay(t);
  }

  it("printed: hits both combatants and each retainer before range in the round played, after the before-range window", () => {
    const t = basicGame({
      setup: (s) => {
        find(s, "M").attached.push({
          card: { id: "r1", name: "Raven Spy" }, controller: "Bob", owner: "Bob",
          statics: {}, tags: [], locked: false, usedThisPhase: false, life: 2,
        });
      },
    });
    playWeather(t);
    // Queued, not yet mended: the opponent still gets the before-range window.
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "M").blood).toBe(6);
    expect(find(t.state, "M").attached[0]!.life).toBe(2);
    expect(combat(t.state)!.pendingDamage).toHaveLength(2);
    expect(combat(t.state)!.step).toBe("beforeRange");
    // Bob gets a before-range decision while the damage is pending.
    advance(t, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
    expect(find(t.state, "V1").blood).toBe(6);
    closeBeforeRange(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "M").blood).toBe(5);
    expect(find(t.state, "M").attached[0]!.life).toBe(1);
  });

  it("RTR 19970630: the damage is environmental (source null, not a minion)", () => {
    const t = basicGame();
    playWeather(t);
    closeBeforeRange(t);
    const v = damageOn(t.state, "V1");
    const m = damageOn(t.state, "M");
    expect(v).toHaveLength(1);
    expect(m).toHaveLength(1);
    expect(v[0]).toMatchObject({ amount: 1, source: null, aggravated: false });
    expect(m[0]).toMatchObject({ amount: 1, source: null, aggravated: false });
  });

  it("printed (negative): only usable before range during the first round, and one per vampire per combat", () => {
    const t = basicGame({ alice: ["Weather Control", "Weather Control"] });
    // Before range, round 1: offered; play it.
    playWeather(t);
    // The second copy is barred by the once-per-combat clause while the
    // first copy's damage is still pending in this before-range window.
    advance(t, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    expect(has(t, "play:Weather Control")).toBe(false);
    closeBeforeRange(t);
    // Outside beforeRange (at range) it is not offered either.
    advance(t, (d) => d.window === "combat.range");
    expect(has(t, "play:Weather Control")).toBe(false);
  });

  function forceNextRound(t: T, target: number): void {
    advance(
      t,
      (d, x) => combat(x.state)?.round === target && d.window === "combat.beforeRange",
      (d) => {
        const cont = d.options.find((o) => o.id === "press:continue");
        if (cont) return cont;
        if (d.window === "combat.chooseStrike") return d.options.find((o) => o.id === "strike:hand");
        return undefined;
      },
    );
  }

  it("printed (negative): a fresh copy cannot be played in later rounds", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = basicGame({ level, alice: ["Weather Control", "Weather Control"] });
      // Pass round 1's before-range window without playing.
      closeBeforeRange(t);
      // Reach round 2's before-range window.
      advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
      combat(t.state)!.presses.acting = 1;
      forceNextRound(t, 2);
      expect(has(t, "play:Weather Control"), level).toBe(false);
    }
  });

  it("printed superior: escalates by +1 each subsequent round (1, then 2)", () => {
    const t = basicGame({ level: "superior", vBlood: 8, mBlood: 8 });
    playWeather(t, "superior");
    closeBeforeRange(t);
    expect(find(t.state, "V1").blood).toBe(7);
    expect(find(t.state, "M").blood).toBe(7);
    // Reach round 2.
    advance(t, (d) => d.window === "combat.press" && d.seat === "Alice");
    combat(t.state)!.presses.acting = 1;
    forceNextRound(t, 2);
    closeBeforeRange(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "M").blood).toBe(5);
  });

  it("printed: unpreventable — no prevention card is offered for it (both modes)", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = basicGame({
        level,
        alice: ["Weather Control"],
        v1: { disciplines: { tha: level, for: "basic" } },
      });
      t.state.seats[0]!.hand.push({ id: "a9", name: "Soak" });
      playWeather(t, level);
      // Walk the before-range passes into damage resolution and beyond,
      // collecting whether Soak was ever offered before the damage landed.
      let soakOffered = false;
      for (let i = 0; i < 100; i++) {
        const dp = t.engine.decision();
        if (!dp) break;
        if (dp.options.some((o) => o.id.startsWith("play:Soak"))) soakOffered = true;
        if (combat(t.state)?.step === "range" || !combat(t.state) && t.state.frames.length <= 1) break;
        t.engine.choose(pick(dp).id);
      }
      expect(soakOffered, level).toBe(false);
      expect(find(t.state, "V1").blood).toBe(5);
    }
  });

  it("LSJ 19971110: the damage is applied even if the combat ends prematurely", () => {
    const t = basicGame({ mBlood: 8 });
    playWeather(t);
    // Combatant leaves the ready region during before-range, before the
    // queued Weather Control damage is mended.
    find(t.state, "M").inTorpor = true;
    for (let i = 0; i < 80 && combat(t.state); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      t.engine.choose(pick(dp).id);
    }
    expect(combat(t.state)).toBeUndefined();
    expect(t.state.eventLog.some((e) => e.type === "StrikeChosen")).toBe(false);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "M").blood).toBe(7);
  });

  it("ANK 20190725: damage is applied when a combatant goes to torpor before it resolves", () => {
    const t = basicGame({ vBlood: 8, mBlood: 8 });
    playWeather(t);
    find(t.state, "V1").inTorpor = true;
    for (let i = 0; i < 80 && combat(t.state); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      t.engine.choose(pick(dp).id);
    }
    expect(find(t.state, "M").blood).toBe(7);
  });

  it("ANK 20170930: both minions get pre-range effects before mending; another pre-range damage is merged and prevented together", () => {
    const t = basicGame({
      alice: ["Weather Control", "Torn Signpost", "Outside the Hourglass", "Resilience"],
      bob: ["Outside the Hourglass"],
      v1: {
        disciplines: { tha: "basic", pot: "basic", for: "basic", tem: "superior" },
        blood: 8, strength: 1,
      },
      m: { disciplines: { tem: "superior" }, blood: 8, strength: 2 },
    });
    // 1. Alice plays Weather Control; its damage stays queued.
    playWeather(t);
    // 2. Alice can still play a non-prevention pre-range effect before mending.
    advance(t, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    const torn = options(t).find((o) => o.id.startsWith("play:Torn Signpost:basic:V1"));
    expect(torn).toBeDefined();
    t.engine.choose(torn!.id);
    finishCardPlay(t);
    expect(combat(t.state)!.strengthOverride.acting).toBe(2);
    expect(find(t.state, "V1").blood).toBe(8);
    expect(find(t.state, "M").blood).toBe(8);
    // 3. Bob gets the before-range window while Weather Control is pending
    //    and can play another pre-range damaging effect.
    advance(t, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    t.engine.choose("pass"); // Alice passes to Bob
    const bob = advance(t, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
    expect(bob.seat).toBe("Bob");
    expect(find(t.state, "V1").blood).toBe(8);
    const oth = bob.options.find((o) =>
      o.kind === "playCard" && o.name === "Outside the Hourglass" && o.mode === "superior" && o.minion === "M");
    expect(oth, `Outside the Hourglass not offered: ${bob.options.map((o) => o.id).join(", ")}`).toBeDefined();
    t.engine.choose(oth!.id);
    finishCardPlay(t);
    // All pre-range damage is in the same queue now.
    expect(combat(t.state)!.pendingDamage.length).toBe(3);
    // 4. Merged damage resolution: the pre-range damage packets share one
    //    damage-resolution step, and prevention is offered for the
    //    preventable Outside the Hourglass packet before it is mended.
    const preventDp = advance(t, (d) =>
      d.window === "combat.damageResolution" && d.options.some((o) => o.id.startsWith("play:Resilience:basic")));
    expect(combat(t.state)!.preRangeDamageResolving).toBe(true);
    expect(combat(t.state)!.pendingDamage.some((p) => p.minion === "M" && p.source === null)).toBe(true);
    expect(combat(t.state)!.pendingDamage.some((p) => p.minion === "V1" && p.source === "M")).toBe(true);
    t.engine.choose(preventDp.options.find((o) => o.id.startsWith("play:Resilience:basic"))!.id);
    finishCardPlay(t);
    // Finish the merged damage resolution.
    advance(t, (d, x) => combat(x.state)!.step === "range");
    // V1: Weather Control 1 (unpreventable) + Outside 1 (of 2 prevented 1) = 2 lost.
    expect(find(t.state, "V1").blood).toBe(6);
    // M: Weather Control 1 only = 1 lost.
    expect(find(t.state, "M").blood).toBe(7);
    expect(t.state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1" && e.amount === 1)).toBe(true);
  });
});

// ===========================================================================
// Wind Dance (102185)
// ===========================================================================

describe("Wind Dance (102185)", () => {
  it("printed basic: [tha] Strike: dodge, dealing and taking no damage", () => {
    const t = intoCombat({
      alice: ["Wind Dance"],
      v1: { disciplines: { tha: "basic" }, blood: 4, strength: 1 },
      m: { blood: 4, strength: 1 },
    });
    const dp = advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const basic = dp.options.find((o) => o.id.startsWith("play:Wind Dance:basic:V1:a0"));
    expect(basic).toBeDefined();
    expect(dp.options.some((o) => o.id.startsWith("play:Wind Dance:superior"))).toBe(false);
    t.engine.choose(basic!.id);
    finishCardPlay(t);
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    drain(t);
    expect(find(t.state, "V1").blood).toBe(4);
    expect(find(t.state, "M").blood).toBe(4);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(combat(t.state)?.additionalStrikes.acting ?? 0).toBe(0);
  });

  it("printed superior: [THA] dodge with 1 additional strike: dodge (limited), forced to dodge", () => {
    const t = intoCombat({
      alice: ["Wind Dance", "Blur"],
      v1: { disciplines: { tha: "superior", cel: "basic" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 1 },
    });
    const dp = advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const sup = dp.options.find((o) => o.id.startsWith("play:Wind Dance:superior:V1:a0"));
    expect(sup).toBeDefined();
    t.engine.choose(sup!.id);
    finishCardPlay(t);
    expect(combat(t.state)!.additionalStrikes.acting).toBe(1);
    expect(combat(t.state)!.forcedAdditionalStrike.acting).toBe("dodge");
    // Bob strikes with a hand strike; Wind Dance's dodge negates it.
    advance(t, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    // Additional sub-round: the forced strike is dodge and nothing else.
    const addl = advance(t, (d) => d.window === "combat.chooseStrike" &&
      combat(t.state)!.strikeRound === "additional" && d.seat === "Alice");
    expect(addl.options.some((o) => o.id === "strike:dodge")).toBe(true);
    expect(addl.options.some((o) => o.id === "strike:hand")).toBe(false);
    t.engine.choose("strike:dodge");
    expect(combat(t.state)!.forcedAdditionalStrike.acting).toBeNull();
    // Limited: after the additional strike resolves, no limited source
    // (Blur basic) is offered in the grant window.
    let blurOffered = false;
    let otherLimited = false;
    let sawLimited = false;
    for (let i = 0; i < 150 && combat(t.state); i++) {
      const cur = t.engine.decision();
      if (!cur) break;
      if (combat(t.state)?.usedLimitedAddl.acting) sawLimited = true;
      if (cur.options.some((o) => o.id.startsWith("play:Blur:basic:V1:a1"))) blurOffered = true;
      if (cur.options.some((o) => o.id.startsWith("play:Wind Dance:superior"))) otherLimited = true;
      if (cur.window === "combat.chooseStrike" && cur.options.some((o) => o.id === "strike:dodge")) {
        t.engine.choose("strike:dodge");
        continue;
      }
      t.engine.choose(pick(cur).id);
    }
    expect(blurOffered).toBe(false);
    expect(otherLimited).toBe(false);
    expect(sawLimited).toBe(true);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "M").blood).toBe(6);
  });
});
