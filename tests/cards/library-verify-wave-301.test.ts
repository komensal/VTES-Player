/**
 * Wave 301 — Form of the Bat (102223), Biothaumaturgic Experiment (100162),
 * Secure Haven (101711), Rutor's Hand (101664), Hunter's Mark (102228).
 *
 * Expectations come from each card's printed text and from the rulings that
 * `npm run rules:lookup` prints, never from what a handler happens to do.
 * Every ruling id (`7130.100162`, `8268.101711`, ...) starts the name of the
 * test that exercises it.
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth, untargetableBy } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const offers = (engine: VtesEngine, frag: string): boolean => ids(engine).some((i) => i.includes(frag));
const action = (state: GameState): ActionFrame => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action frame");
  return f;
};
const combat = (state: GameState): CombatFrame => {
  const f = state.frames.find((x) => x.kind === "combat");
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
};
const hasCombat = (state: GameState): boolean => state.frames.some((f) => f.kind === "combat");
const began = (state: GameState): number => state.eventLog.filter((e) => e.type === "CombatBegan").length;

/** Pass (or the cheapest built-in) until `stop` holds for the open decision. */
function until(engine: VtesEngine, stop: (dp: DecisionPoint) => boolean, limit = 400): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}
const prefix = (text: string) => (o: Option): boolean => o.id.startsWith(text);
function reach(engine: VtesEngine, predicate: (o: Option) => boolean): Option {
  let found: Option | undefined;
  until(engine, (dp) => {
    found = dp.options.find(predicate);
    return found !== undefined;
  });
  return found!;
}
/** Walk to the first offer starting with `text`, then play it and let it resolve. */
function playResolved(engine: VtesEngine, state: GameState, text: string): Option {
  const option = reach(engine, prefix(text));
  if (option.kind !== "playCard") throw new Error(`not a card: ${option.id}`);
  engine.choose(option.id);
  until(engine, () =>
    state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === option.card));
  return option;
}
/** Does walking forward ever offer an option starting with `text`? (Stops when `halt` holds.) */
function everOffers(engine: VtesEngine, text: string, halt: () => boolean, limit = 80): boolean {
  for (let i = 0; i < limit && !halt(); i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some(prefix(text))) return true;
    const choice =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!choice) return false;
    engine.choose(choice.id);
  }
  return false;
}

const entry = (id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over });
const withIntercept = (m: MinionState, amount: number): void => {
  m.attached.push(entry(`${m.id}-eyes`, "eyes", { statics: { intercept: amount } }));
};

// ===========================================================================
// Form of the Bat (102223)
//   "[pro] [ACTION MODIFIER] Only usable if a minion attempts to block. The
//    blocking minion gets -1 intercept. If this action is blocked, this
//    vampire gets 1 optional maneuver and cannot use equipment during the
//    resulting combat.
//    [PRO] [REACTION] +1 intercept. If this vampire blocks, they get 1
//    optional maneuver and cannot use equipment during the resulting combat."
// ===========================================================================

type T = { state: GameState; engine: VtesEngine };

/** Alice's V1 hunts (stealth 1); Bob's M declares a block with `m` intercept. */
function batReaction(opts: { mDisc?: Record<string, "basic" | "superior">; setup?: (s: GameState) => void } = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, strength: 0, disciplines: { pro: "superior", cel: "superior" } });
  Object.assign(find(state, "M"), {
    blood: 6,
    capacity: 7,
    strength: 0,
    disciplines: opts.mDisc ?? { pro: "superior", ani: "superior", cel: "superior", for: "superior" },
  });
  state.seats[1]!.hand.push({ id: "fb", name: "Form of the Bat" });
  opts.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:V1");
  engine.choose(reach(engine, prefix("block:M")).id);
  return { state, engine };
}

/** Alice's V1 (pro basic) bleeds or hunts; Bob's M (intercept `mIntercept`) attempts a block. */
function batModifier(opts: {
  kind?: "bleed" | "hunt";
  v1?: Partial<MinionState>;
  mIntercept?: number;
  setup?: (s: GameState) => void;
} = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, strength: 0, disciplines: { pro: "basic" }, ...opts.v1 });
  Object.assign(find(state, "M"), { blood: 6, capacity: 7, strength: 0 });
  if (opts.mIntercept) withIntercept(find(state, "M"), opts.mIntercept);
  state.seats[0]!.hand.push({ id: "fb", name: "Form of the Bat" });
  opts.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(`${opts.kind ?? "bleed"}:V1`);
  engine.choose(reach(engine, prefix("block:M")).id);
  return { state, engine };
}

describe("Form of the Bat — printed text", () => {
  it("[PRO] reaction: +1 intercept, and ONLY the superior Discipline level offers it", () => {
    const sup = batReaction();
    expect(currentIntercept(sup.state, action(sup.state).actionId, "M")).toBe(0);
    playResolved(sup.engine, sup.state, "play:Form of the Bat:superior:M:fb");
    expect(currentIntercept(sup.state, action(sup.state).actionId, "M")).toBe(1);

    // Positive control above; the same fixture with Protean only at basic.
    const basic = batReaction({ mDisc: { pro: "basic" } });
    expect(ids(basic.engine).some((i) => i.startsWith("play:Form of the Bat:superior"))).toBe(false);
    // …and the basic mode is the ACTING minion's modifier, never the blocker's.
    expect(everOffers(basic.engine, "play:Form of the Bat", () => !basic.state.frames.some((f) => f.kind === "blockAttempt"), 20)).toBe(false);
  });

  it("[PRO] reaction: the blocker gets 1 optional maneuver and cannot use equipment in the resulting combat", () => {
    const t = batReaction();
    playResolved(t.engine, t.state, "play:Form of the Bat:superior:M:fb");
    until(t.engine, () => hasCombat(t.state));
    const cf = combat(t.state);
    expect(cf.maneuverCredits.opposing).toBe(1);
    expect(cf.maneuverCredits.acting).toBe(0);
    expect(cf.restrict.opposing.equipment).toBe(true);
    expect(cf.restrict.acting.equipment).toBe(false);
    // The optional maneuver is real: it can be spent.
    const man = reach(t.engine, prefix("maneuver:credit"));
    const before = cf.range;
    t.engine.choose(man.id);
    expect(combat(t.state).range).not.toBe(before);
    expect(combat(t.state).maneuverCredits.opposing).toBe(0);
  });

  it("[PRO] reaction: a block that fails gives no maneuver and no restriction (no combat at all)", () => {
    // Lost in Crowds (+stealth) beats the +1 intercept, so M's block fails.
    const t = batReaction({
      setup: (s) => {
        s.seats[0]!.hand.push({ id: "crowds", name: "Lost in Crowds" });
        find(s, "V1").disciplines = { obf: "superior" };
      },
    });
    playResolved(t.engine, t.state, "play:Form of the Bat:superior:M:fb");
    playResolved(t.engine, t.state, "play:Lost in Crowds:superior");
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M"));
    expect(hasCombat(t.state)).toBe(false);
    expect(began(t.state)).toBe(0);
  });

  it("[pro] modifier: the BLOCKING minion gets -1 intercept (offered to the acting minion only while a block is attempted)", () => {
    // Hunt: stealth 1. M has 1 intercept, so M's block would succeed…
    const control = batModifier({ kind: "hunt", mIntercept: 1 });
    expect(currentIntercept(control.state, action(control.state).actionId, "M")).toBe(1);
    // …and with the card played its intercept is 0, below the stealth of 1.
    const t = batModifier({ kind: "hunt", mIntercept: 1 });
    playResolved(t.engine, t.state, "play:Form of the Bat:basic:V1:fb");
    expect(currentIntercept(t.state, action(t.state).actionId, "M")).toBe(0);
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M"));
    expect(hasCombat(t.state)).toBe(false);
  });

  it("[pro] modifier: 'only usable if a minion attempts to block' — not offered before an attempt, offered during one", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, disciplines: { pro: "basic" } });
    state.seats[0]!.hand.push({ id: "fb", name: "Form of the Bat" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    // Announced, nobody has attempted a block yet.
    let seenBefore = false;
    until(engine, (dp) => {
      if (dp.options.some(prefix("block:"))) return true;
      seenBefore ||= dp.options.some(prefix("play:Form of the Bat"));
      return false;
    });
    expect(seenBefore).toBe(false);
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(false);
    engine.choose(reach(engine, prefix("block:M")).id);
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(everOffers(engine, "play:Form of the Bat:basic:V1:fb", () => false, 6)).toBe(true);
  });

  it("the two halves go to different players: the modifier to the acting minion, the reaction to the other Methuselah", () => {
    const both = (mIntercept: number): T => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 6, disciplines: { pro: "superior" } });
      Object.assign(find(state, "M"), { blood: 6, capacity: 7, disciplines: { pro: "superior" } });
      if (mIntercept) withIntercept(find(state, "M"), mIntercept);
      state.seats[0]!.hand.push({ id: "fbA", name: "Form of the Bat" });
      state.seats[1]!.hand.push({ id: "fbB", name: "Form of the Bat" });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("hunt:V1");
      engine.choose(reach(engine, prefix("block:M")).id);
      return { state, engine };
    };
    // M can block (1 intercept vs stealth 1): lowering it is worth playing, raising it is not.
    const can = both(1);
    const alice = can.engine.decision()!;
    expect(alice.seat).toBe("Alice");
    expect(alice.options.map((o) => o.id)).toContain("play:Form of the Bat:basic:V1:fbA");
    expect(alice.options.some(prefix("play:Form of the Bat:superior"))).toBe(false);
    runTrace(can.engine, [["Alice", "pass"]]);
    expect(can.engine.decision()!.seat).toBe("Bob");
    expect(ids(can.engine).some((i) => i.startsWith("play:Form of the Bat"))).toBe(false);
    // M cannot block (0 intercept vs stealth 1): raising it is worth playing, lowering it is not.
    const cannot = both(0);
    expect(cannot.engine.decision()!.seat).toBe("Alice");
    expect(ids(cannot.engine).some((i) => i.startsWith("play:Form of the Bat"))).toBe(false);
    runTrace(cannot.engine, [["Alice", "pass"]]);
    expect(cannot.engine.decision()!.seat).toBe("Bob");
    expect(ids(cannot.engine)).toContain("play:Form of the Bat:superior:M:fbB");
    expect(ids(cannot.engine).some((i) => i.startsWith("play:Form of the Bat:basic"))).toBe(false);
  });

  it("[pro] modifier: lowering intercept is offered only while the block would otherwise succeed", () => {
    // Hunt: stealth 1. M with 0 intercept cannot block anyway — nothing to lower.
    const useless = batModifier({ kind: "hunt", mIntercept: 0 });
    expect(everOffers(useless.engine, "play:Form of the Bat", () => !useless.state.frames.some((f) => f.kind === "blockAttempt"), 20)).toBe(false);
    expect(ids(useless.engine)).not.toContain("play:Form of the Bat:basic:V1:fb");
    // Same fixture, M with 1 intercept: the block would succeed, so it is.
    const useful = batModifier({ kind: "hunt", mIntercept: 1 });
    expect(ids(useful.engine)).toContain("play:Form of the Bat:basic:V1:fb");
  });

  it("[pro] modifier: needs Protean — a vampire with none is not offered it", () => {
    const t = batModifier({ v1: { disciplines: { cel: "basic" } } });
    expect(everOffers(t.engine, "play:Form of the Bat", () => !t.state.frames.some((f) => f.kind === "blockAttempt"), 20)).toBe(false);
    const ok = batModifier();
    expect(everOffers(ok.engine, "play:Form of the Bat:basic:V1:fb", () => false, 6)).toBe(true);
  });

  it("[pro] modifier: if blocked, THIS vampire gets 1 optional maneuver and cannot use equipment in the resulting combat", () => {
    const t = batModifier({ mIntercept: 2 }); // bleed (stealth 0): -1 still leaves 1, the block holds
    playResolved(t.engine, t.state, "play:Form of the Bat:basic:V1:fb");
    until(t.engine, () => hasCombat(t.state));
    const cf = combat(t.state);
    expect(cf.maneuverCredits.acting).toBe(1);
    expect(cf.maneuverCredits.opposing).toBe(0);
    expect(cf.restrict.acting.equipment).toBe(true);
    expect(cf.restrict.opposing.equipment).toBe(false);
  });
});

describe("Form of the Bat — rulings", () => {
  it("8636.102223 LSJ 20010813: the maneuver and equipment restriction apply only in the combat from a successful block — a failed block gives none", () => {
    const t = batModifier({ kind: "hunt", mIntercept: 1 });
    playResolved(t.engine, t.state, "play:Form of the Bat:basic:V1:fb");
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M"));
    expect(hasCombat(t.state)).toBe(false);
    expect(ids(t.engine)).not.toContain("maneuver:credit");
  });

  function psycheAfterBlock(side: "reaction" | "modifier"): T {
    if (side === "reaction") {
      return batReaction({
        setup: (s) => {
          s.seats[0]!.hand.push({ id: "majesty", name: "Majesty" });
          s.seats[1]!.hand.push({ id: "psyche", name: "Psyche!" });
          find(s, "M").disciplines = { pro: "superior", cel: "superior", for: "superior", ani: "superior" };
        },
      });
    }
    return batModifier({
      mIntercept: 2,
      setup: (s) => {
        s.seats[1]!.hand.push({ id: "psyche", name: "Psyche!" });
        find(s, "M").disciplines = { cel: "superior" };
        Object.assign(find(s, "V1"), { disciplines: { pro: "basic", cel: "superior" } });
        s.seats[0]!.hand.push({ id: "psyche2", name: "Psyche!" });
      },
    });
  }

  it("8636.102223 LSJ 20010819-2: the blocker's maneuver and equipment ban do not carry into a Psyche! follow-up combat", () => {
    const t = psycheAfterBlock("reaction");
    playResolved(t.engine, t.state, "play:Form of the Bat:superior:M:fb");
    until(t.engine, () => hasCombat(t.state));
    expect(combat(t.state).maneuverCredits.opposing).toBe(1);
    expect(combat(t.state).restrict.opposing.equipment).toBe(true);
    // Bob plays Psyche! (Celerity superior) to queue a second combat.
    playResolved(t.engine, t.state, "play:Psyche!:superior");
    until(t.engine, () => began(t.state) === 2);
    const cf = combat(t.state);
    expect(cf.fromBlock).toBe(false);
    expect(cf.maneuverCredits.opposing).toBe(0);
    expect(cf.restrict.opposing.equipment).toBe(false);
    expect(ids(t.engine)).not.toContain("maneuver:credit");
  });

  it("8636.102223 LSJ 20010819-2: the actor's maneuver and equipment ban do not carry into a Psyche! follow-up combat either", () => {
    const t = psycheAfterBlock("modifier");
    playResolved(t.engine, t.state, "play:Form of the Bat:basic:V1:fb");
    until(t.engine, () => hasCombat(t.state));
    expect(combat(t.state).maneuverCredits.acting).toBe(1);
    expect(combat(t.state).restrict.acting.equipment).toBe(true);
    playResolved(t.engine, t.state, "play:Psyche!:superior:V1");
    until(t.engine, () => began(t.state) === 2);
    const cf = combat(t.state);
    expect(cf.fromBlock).toBe(false);
    expect(cf.maneuverCredits.acting).toBe(0);
    expect(cf.restrict.acting.equipment).toBe(false);
  });

  /**
   * Same action, second block: V1 plays Form of Mist (superior) to continue
   * as if unblocked with +1 stealth; Sense the Savage Way wakes M (the blocker
   * that locked); Cats' Guidance gives the intercept the new stealth needs.
   */
  function secondBlock(side: "reaction" | "modifier"): T {
    const setup = (s: GameState): void => {
      s.seats[0]!.hand.push({ id: "mist", name: "Form of Mist" });
      s.seats[1]!.hand.push({ id: "sense", name: "Sense the Savage Way" }, { id: "cats", name: "Cats' Guidance" });
      Object.assign(find(s, "V1"), { disciplines: { pro: "superior", cel: "superior" } });
    };
    const t = side === "reaction" ? batReaction({ setup }) : batModifier({ mIntercept: 2, setup });
    if (side === "modifier") Object.assign(find(t.state, "M"), { disciplines: { ani: "superior", cel: "superior", for: "superior" } });
    if (side === "modifier") Object.assign(find(t.state, "V1"), { disciplines: { pro: "superior", cel: "superior" } });
    return t;
  }

  it("8637.102223 LSJ 20010814-2: a second block on the same action gives the blocker the maneuver and equipment ban again", () => {
    const t = secondBlock("reaction");
    playResolved(t.engine, t.state, "play:Form of the Bat:superior:M:fb");
    until(t.engine, () => hasCombat(t.state));
    expect(combat(t.state).maneuverCredits.opposing).toBe(1);
    playResolved(t.engine, t.state, "play:Form of Mist:superior");
    playResolved(t.engine, t.state, "play:Sense the Savage Way:superior:M");
    playResolved(t.engine, t.state, "play:Cats' Guidance:superior:M:cats");
    until(t.engine, () => began(t.state) === 2);
    const cf = combat(t.state);
    expect(cf.fromBlock).toBe(true);
    expect(cf.opposing).toBe("M");
    expect(cf.maneuverCredits.opposing).toBe(1);
    expect(cf.restrict.opposing.equipment).toBe(true);
  });

  it("8637.102223 LSJ 20010814-2: a second block on the same action gives the acting vampire the maneuver and equipment ban again", () => {
    const t = secondBlock("modifier");
    playResolved(t.engine, t.state, "play:Form of the Bat:basic:V1:fb");
    until(t.engine, () => hasCombat(t.state));
    expect(combat(t.state).maneuverCredits.acting).toBe(1);
    expect(combat(t.state).restrict.acting.equipment).toBe(true);
    playResolved(t.engine, t.state, "play:Form of Mist:superior");
    playResolved(t.engine, t.state, "play:Sense the Savage Way:superior:M");
    until(t.engine, () => began(t.state) === 2);
    const cf = combat(t.state);
    expect(cf.fromBlock).toBe(true);
    expect(cf.maneuverCredits.acting).toBe(1);
    expect(cf.restrict.acting.equipment).toBe(true);
  });

  // 8638.102223, 8639.102223, 8640.102223 (ANK 20221102-2, ANK 20220502): not
  // applicable — rulings.yaml files all three under "102226|Haqim's Law:
  // Retribution" (once per action, Mask of a Thousand Faces, acting bleeding
  // minion); the task list attached them to the card printed above it.
});

// ===========================================================================
// Hunter's Mark (102228)
//   "[cel][tha] Ⓓ Enter combat with a minion. This acting vampire gets 1
//    optional press during that combat.
//    [CEL][THA] As above, and the opposing minion cannot strike: combat
//    ends during the first round of that combat."
// ===========================================================================

type Level = "basic" | "superior";

/** Alice's V1 rushes Bob's W with a Hunter's Mark; nobody blocks. */
function mark(opts: {
  v1?: Record<string, Level>;
  mode?: Level;
  bob?: Array<{ id: string; name: string }>;
  w?: Partial<MinionState>;
  setup?: (s: GameState) => void;
} = {}): T & { play: string } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, strength: 1, disciplines: opts.v1 ?? { cel: "basic", tha: "basic" } });
  Object.assign(find(state, "W"), { blood: 6, capacity: 8, strength: 1, disciplines: { pre: "superior", pro: "superior" }, ...opts.w });
  state.seats[0]!.hand.push({ id: "hm", name: "Hunter's Mark" });
  state.seats[1]!.hand.push(...(opts.bob ?? []));
  opts.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine, play: `play:Hunter's Mark:${opts.mode ?? "basic"}:V1:W:hm` };
}
function intoMarkCombat(t: T & { play: string }): CombatFrame {
  t.engine.choose(t.play);
  until(t.engine, () => hasCombat(t.state));
  return combat(t.state);
}

describe("Hunter's Mark — printed text", () => {
  it("[cel][tha]: needs BOTH Disciplines — Celerity alone or Thaumaturgy alone is not enough", () => {
    const offered = (v1: Record<string, Level>, mode: Level = "basic"): boolean =>
      ids(mark({ v1 }).engine).includes(`play:Hunter's Mark:${mode}:V1:W:hm`);
    expect(offered({ cel: "basic", tha: "basic" })).toBe(true);
    expect(offered({ cel: "basic" })).toBe(false);
    expect(offered({ tha: "basic" })).toBe(false);
  });

  it("[CEL][THA]: the superior needs BOTH at superior — one superior and one basic gets only the basic", () => {
    const sup = (v1: Record<string, Level>) => ids(mark({ v1 }).engine).includes("play:Hunter's Mark:superior:V1:W:hm");
    expect(sup({ cel: "superior", tha: "superior" })).toBe(true);
    expect(sup({ cel: "superior", tha: "basic" })).toBe(false);
    expect(sup({ cel: "basic", tha: "superior" })).toBe(false);
    expect(ids(mark({ v1: { cel: "superior", tha: "basic" } }).engine)).toContain("play:Hunter's Mark:basic:V1:W:hm");
  });

  it("Ⓓ enter combat with a minion: the target may be any other minion, never the acting vampire itself", () => {
    const t = mark({ setup: (st) => { st.seats[1]!.minions.push(makeAlly("A1", "Bob", 3)); } });
    const hm = ids(t.engine).filter((i) => i.startsWith("play:Hunter's Mark:basic"));
    expect(hm).toContain("play:Hunter's Mark:basic:V1:W:hm");
    expect(hm).toContain("play:Hunter's Mark:basic:V1:M:hm");
    expect(hm).toContain("play:Hunter's Mark:basic:V1:N:hm");
    expect(hm).toContain("play:Hunter's Mark:basic:V1:A1:hm"); // an ally is a minion too
    expect(hm.some((i) => i.includes(":V1:V1:"))).toBe(false);
  });

  it("this acting vampire gets 1 optional press during that combat — the actor's, not the opponent's", () => {
    const cf = intoMarkCombat(mark());
    expect(cf.pressesCombat.acting).toBe(1);
    expect(cf.pressesCombat.opposing).toBe(0);
    const sup = intoMarkCombat(mark({ v1: { cel: "superior", tha: "superior" }, mode: "superior" }));
    expect(sup.pressesCombat.acting).toBe(1);
    expect(sup.pressesCombat.opposing).toBe(0);
  });

  it("basic does NOT bar the opposing minion; superior bars the opposing minion only", () => {
    const basic = intoMarkCombat(mark());
    expect(basic.noCombatEndsFirstRound.opposing).toBe(false);
    expect(basic.noCombatEndsFirstRound.acting).toBe(false);
    const sup = intoMarkCombat(mark({ v1: { cel: "superior", tha: "superior" }, mode: "superior" }));
    expect(sup.noCombatEndsFirstRound.opposing).toBe(true);
    expect(sup.noCombatEndsFirstRound.acting).toBe(false);
  });

  /** Walk Bob's strike choices; true if the combat-ends card is offered in the given round. */
  function bobOffersCatatonic(t: T & { play: string }, round: number): boolean {
    const dp = until(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob" && combat(t.state).round === round);
    return dp.options.some(prefix("play:Catatonic Fear"));
  }

  it("the bar lasts only the FIRST round: Bob may play Catatonic Fear in round 2 (and not in round 1)", () => {
    const t = mark({
      v1: { cel: "superior", tha: "superior" },
      mode: "superior",
      bob: [{ id: "cf", name: "Catatonic Fear" }],
    });
    intoMarkCombat(t);
    expect(bobOffersCatatonic(t, 1)).toBe(false);
    // Round 1 ends with nobody dead; Alice spends her optional press to go on.
    until(t.engine, (d) => d.options.some(prefix("press:continue")));
    t.engine.choose(ids(t.engine).find((i) => i.startsWith("press:continue"))!);
    expect(bobOffersCatatonic(t, 2)).toBe(true);
  });

  it("the basic mode leaves Catatonic Fear available in round 1 — the positive control", () => {
    const t = mark({ bob: [{ id: "cf", name: "Catatonic Fear" }] });
    intoMarkCombat(t);
    expect(bobOffersCatatonic(t, 1)).toBe(true);
  });
});

// ===========================================================================
// Rutor's Hand (101664)
//   "+1 stealth action.
//    [tha] Put this card on this vampire, locked; this vampire takes 1
//    unpreventable environmental aggravated damage. During your minion
//    phase, this vampire can lock this card to unlock. A vampire can have
//    only one Rutor's Hand.
//    [THA] As above, and this vampire can burn 3 blood to be immune to this
//    aggravated damage."
// ===========================================================================

/** Alice's V1 (Thaumaturgy at `level`) plays a Rutor's Hand and the action is left open at announce. */
function playHand(level: Level, blood: number, setup?: (s: GameState) => void): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood, capacity: 12, disciplines: { tha: level } });
  state.seats[0]!.hand.push({ id: "rh", name: "Rutor's Hand" });
  setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(`play:Rutor's Hand:${level}:V1:rh`);
  return { state, engine };
}
/** Let the action resolve unopposed (answering nothing: a choice frame stops the walk). */
function resolveHand(t: T): void {
  until(t.engine, (dp) => t.state.eventLog.some((e) => e.type === "ActionResolved") || dp.options.some(prefix("choice:Rutor's Hand")));
}
const handOf = (state: GameState): PermanentInPlay | undefined =>
  find(state, "V1").attached.find((p) => p.card.id === "rh");
const handDamage = (state: GameState) =>
  state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1");

/** A turn in Alice's minion phase with a Rutor's Hand already on V1. */
function handInPlay(o: { handLocked?: boolean; v1Locked?: boolean; phase?: "minion" | "master" } = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, locked: o.v1Locked ?? true, disciplines: { tha: "basic" } });
  find(state, "V1").attached.push(entry("rh", "Rutor's Hand", { locked: o.handLocked ?? false, tags: ["Rutor's Hand"] }));
  const tf = state.frames[0]!;
  if (tf.kind === "turn") {
    tf.phase = o.phase ?? "minion";
    if (o.phase === "master") tf.masterActionsLeft = 1;
  }
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Rutor's Hand — printed text", () => {
  it("+1 stealth action", () => {
    const t = playHand("basic", 6);
    until(t.engine, () => t.state.frames.some((f) => f.kind === "action"));
    expect(currentStealth(t.state, action(t.state).actionId)).toBe(1);
  });

  it("[tha]: put on this vampire, locked; 1 aggravated environmental damage (no source) — the vampire goes to torpor", () => {
    const t = playHand("basic", 6);
    resolveHand(t);
    expect(handOf(t.state)?.locked).toBe(true);
    const dmg = handDamage(t.state);
    expect(dmg).toHaveLength(1);
    expect(dmg[0]).toMatchObject({ amount: 1, aggravated: true, source: null });
    // Aggravated damage cannot be mended (p. 34): one point is a trip to torpor.
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });

  it("both printed versions carry the unlock ability: after a real play the unlocked card can unlock its vampire", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = playHand(level, 10);
      resolveHand(t);
      if (level === "superior") {
        t.engine.choose(reach(t.engine, (o) => o.id.startsWith("choice:Rutor's Hand") && o.id.endsWith(":pay")).id);
      }
      until(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionResolved"));
      const hand = handOf(t.state)!;
      expect(hand.locked).toBe(true);
      // The vampire has acted (locked) and the Hand sits locked; once the Hand
      // unlocks, the ability is there.
      expect(ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
      hand.locked = false;
      until(t.engine, (dp) => dp.options.some(prefix("ability:Rutor's Hand")), 40);
    }
  });

  it("[tha]: a BLOCKED action puts nothing on the vampire and deals no damage (p. 27)", () => {
    const t = playHand("basic", 6, (s) => { withIntercept(find(s, "M"), 2); });
    until(t.engine, (dp) => dp.options.some(prefix("block:M")));
    t.engine.choose("block:M");
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(handOf(t.state)).toBeUndefined();
    expect(handDamage(t.state).some((e) => e.type === "DamageInflicted" && e.source === null)).toBe(false);
  });

  it("[tha]: the basic mode never asks to burn blood — the damage is simply taken", () => {
    const t = playHand("basic", 6);
    let asked = false;
    until(t.engine, (dp) => {
      asked ||= dp.options.some(prefix("choice:Rutor's Hand"));
      return t.state.eventLog.some((e) => e.type === "ActionResolved");
    });
    expect(asked).toBe(false);
    expect(handDamage(t.state)).toHaveLength(1);
  });

  it("[THA]: may burn exactly 3 blood to be immune (the card itself costs 1 blood)", () => {
    const t = playHand("superior", 6);
    resolveHand(t);
    const pay = reach(t.engine, (o) => o.id.startsWith("choice:Rutor's Hand") && o.id.endsWith(":pay"));
    t.engine.choose(pay.id);
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(handDamage(t.state)).toHaveLength(0);
    expect(find(t.state, "V1").inTorpor).toBe(false);
    expect(find(t.state, "V1").blood).toBe(2); // 6 - 1 (card) - 3 (paid)
  });

  it("[THA]: declining the offer takes the aggravated damage instead", () => {
    const t = playHand("superior", 6);
    resolveHand(t);
    t.engine.choose(reach(t.engine, (o) => o.id.startsWith("choice:Rutor's Hand") && o.id.endsWith(":take")).id);
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(handDamage(t.state)).toHaveLength(1);
    expect(find(t.state, "V1").blood).toBe(5); // only the card's own 1 blood; the damage point is the aggravated hit
  });

  it("[THA]: with fewer than 3 blood the offer is not made (nothing to pay with), and the damage lands", () => {
    const t = playHand("superior", 3); // 3 - 1 (card) = 2 left, short of 3
    let asked = false;
    until(t.engine, (dp) => {
      asked ||= dp.options.some(prefix("choice:Rutor's Hand"));
      return t.state.eventLog.some((e) => e.type === "ActionResolved");
    });
    expect(asked).toBe(false);
    expect(handDamage(t.state)).toHaveLength(1);
    // 3 blood exactly is enough: the control for the case above.
    const exact = playHand("superior", 4); // 4 - 1 (card) = exactly 3 left
    resolveHand(exact);
    expect(ids(exact.engine).some((i) => i.startsWith("choice:Rutor's Hand"))).toBe(true);
  });

  it("a vampire can have only one Rutor's Hand", () => {
    const offeredWith = (carrying: boolean): boolean => {
      const t = handInPlay({ v1Locked: false });
      if (!carrying) find(t.state, "V1").attached = [];
      t.state.seats[0]!.hand = [{ id: "rh2", name: "Rutor's Hand" }];
      return ids(new VtesEngine(t.state, testRegistry)).includes("play:Rutor's Hand:basic:V1:rh2");
    };
    expect(offeredWith(false)).toBe(true);
    expect(offeredWith(true)).toBe(false);
  });
});

describe("Rutor's Hand — the unlock ability", () => {
  const unlockId = "ability:Rutor's Hand:rh:unlock";

  it("during your minion phase, this vampire can lock this card to unlock — the card locks, the vampire unlocks", () => {
    const t = handInPlay();
    expect(ids(t.engine)).toContain(unlockId);
    t.engine.choose(unlockId);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(handOf(t.state)?.locked).toBe(true);
    // Once: the card is locked now.
    expect(ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
  });

  it("not outside the minion phase (the master phase here), same vampire, same card", () => {
    const t = handInPlay({ phase: "master" });
    expect(ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
  });

  it("needs the card unlocked — a locked Hand cannot be locked again", () => {
    const t = handInPlay({ handLocked: true });
    expect(ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
  });

  it("has nothing to do for a vampire that is already unlocked", () => {
    const t = handInPlay({ v1Locked: false });
    expect(ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
  });

  it("is YOUR minion phase: another Methuselah's vampire carrying the Hand does not offer it to you", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { locked: true });
    find(state, "W").attached.push(entry("rh", "Rutor's Hand"));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("ability:Rutor's Hand"))).toBe(false);
  });

  it("8237.101664 LSJ 20031106: a vampire stolen this turn gets no extra unlock until a turn BEGINS with it under her control", () => {
    // Bob's W carries the Hand (unlocked) and is locked. Alice steals it in her own minion phase.
    const stolen = (history: GameState["eventLog"], alreadyAlices: boolean): T => {
      const state = threeSeatGame();
      const w = find(state, "W");
      Object.assign(w, { locked: true, blood: 4, capacity: 8 });
      w.attached.push(entry("rh", "Rutor's Hand", { tags: ["Rutor's Hand"] }));
      if (alreadyAlices) {
        state.seats[1]!.minions = state.seats[1]!.minions.filter((m) => m.id !== "W");
        w.controller = "Alice";
        state.seats[0]!.minions.push(w);
      }
      state.eventLog.push(...history);
      return { state, engine: new VtesEngine(state, testRegistry) };
    };
    const hasOffer = (t: T): boolean => ids(t.engine).some((i) => i.startsWith("ability:Rutor's Hand"));

    // Her turn began; THEN the vampire changed hands.
    const t = stolen([{ type: "TurnBegan", seat: "Alice", turnNumber: 1 }], false);
    expect(hasOffer(t)).toBe(false); // still Bob's
    t.engine.emit({ type: "ControlChanged", target: "minion", id: "W", from: "Bob", to: "Alice" });
    expect(find(t.state, "W").controller).toBe("Alice");
    expect(hasOffer(t)).toBe(false);

    // Control: the same vampire changed hands BEFORE her turn began — she began the turn with it.
    const c = stolen(
      [
        { type: "ControlChanged", target: "minion", id: "W", from: "Bob", to: "Alice" },
        { type: "TurnBegan", seat: "Alice", turnNumber: 1 },
      ],
      true,
    );
    expect(find(c.state, "W").controller).toBe("Alice");
    expect(hasOffer(c)).toBe(true);

    // A theft of a DIFFERENT vampire this turn changes nothing for the Hand's bearer.
    const other = stolen(
      [
        { type: "ControlChanged", target: "minion", id: "W", from: "Bob", to: "Alice" },
        { type: "TurnBegan", seat: "Alice", turnNumber: 1 },
        { type: "ControlChanged", target: "minion", id: "N", from: "Carol", to: "Alice" },
      ],
      true,
    );
    expect(hasOffer(other)).toBe(true);
  });
});

// ===========================================================================
// Biothaumaturgic Experiment (100162)
//   "+1 stealth action.
//    [tha] Employ an animal retainer from your hand ignoring requirements
//    (pay cost as normal).
//    [THA] Put this card on a minion you control. The attached minion gets 1
//    optional maneuver each combat and +1 strength."
// ===========================================================================

const BIO = "play:Biothaumaturgic Experiment";

function bio(opts: {
  v1?: Record<string, Level>;
  v1Over?: Partial<MinionState>;
  hand?: Array<{ id: string; name: string }>;
  setup?: (s: GameState) => void;
} = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, disciplines: opts.v1 ?? { tha: "basic" }, ...opts.v1Over });
  state.seats[0]!.hand.push({ id: "bx", name: "Biothaumaturgic Experiment" }, ...(opts.hand ?? []));
  opts.setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const bioPlays = (t: T): string[] => ids(t.engine).filter((i) => i.startsWith(BIO));
const resolved = (t: T): boolean => t.state.eventLog.some((e) => e.type === "ActionResolved");
const finish = (t: T): void => { until(t.engine, () => resolved(t)); };
const attached = (state: GameState, minion: string, cardId: string): PermanentInPlay | undefined =>
  find(state, minion).attached.find((p) => p.card.id === cardId);

describe("Biothaumaturgic Experiment — printed text", () => {
  it("+1 stealth action, in both printed versions", () => {
    const basic = bio({ hand: [{ id: "rs", name: "Raven Spy" }] });
    basic.engine.choose(bioPlays(basic)[0]!);
    until(basic.engine, () => basic.state.frames.some((f) => f.kind === "action"));
    expect(currentStealth(basic.state, action(basic.state).actionId)).toBe(1);

    const sup = bio({ v1: { tha: "superior" } });
    sup.engine.choose(`${BIO}:superior:V1:V1:bx`);
    until(sup.engine, () => sup.state.frames.some((f) => f.kind === "action"));
    expect(currentStealth(sup.state, action(sup.state).actionId)).toBe(1);
  });

  it("[tha]: employs ANIMAL retainers only — a mortal, a ghoul, an equipment or an ally in hand is not offered", () => {
    const t = bio({
      v1: { tha: "basic", ani: "basic" },
      hand: [
        { id: "rs", name: "Raven Spy" },
        { id: "win", name: "Mr. Winthrop" }, // mortal retainer
        { id: "dh", name: "D'habi Revenant" }, // ghoul retainer
        { id: "mag", name: ".44 Magnum" }, // equipment
        { id: "stray", name: "Underbridge Stray" }, // an ANIMAL, but an ally — not a retainer
      ],
    });
    const plays = bioPlays(t);
    expect(plays.some((i) => i.includes(":rs:"))).toBe(true);
    expect(plays.some((i) => i.includes(":win:"))).toBe(false);
    expect(plays.some((i) => i.includes(":dh:"))).toBe(false);
    expect(plays.some((i) => i.includes(":mag:"))).toBe(false);
    expect(plays.some((i) => i.includes(":stray:"))).toBe(false);
    // The animal card is the only thing offered, so the walk below is not vacuous.
    expect(plays.length).toBeGreaterThan(0);
  });

  it("[tha]: 'ignoring requirements' — Feral Hound (Ravnos only) is employed by a non-Ravnos, but not directly", () => {
    const t = bio({ v1Over: { clan: "Brujah" }, v1: { tha: "basic" }, hand: [{ id: "fh", name: "Feral Hound" }] });
    expect(bioPlays(t).some((i) => i.includes(":fh:"))).toBe(true);
    expect(ids(t.engine).some((i) => i.startsWith("play:Feral Hound"))).toBe(false);
  });

  it("[tha]: 'pay cost as normal' — the retainer's blood is charged, and a retainer the vampire cannot afford is not offered", () => {
    // Raven Spy costs 1 blood, Raptor 2. V1 holds 2 blood after... no: the card itself costs the pool.
    const t = bio({
      v1: { tha: "basic", ani: "basic" },
      v1Over: { blood: 1 },
      hand: [{ id: "rs", name: "Raven Spy" }, { id: "rp", name: "Raptor" }],
    });
    const plays = bioPlays(t);
    expect(plays.some((i) => i.includes(":rs:"))).toBe(true);
    expect(plays.some((i) => i.includes(":rp:"))).toBe(false);
    const rich = bio({
      v1: { tha: "basic", ani: "basic" },
      v1Over: { blood: 2 },
      hand: [{ id: "rs", name: "Raven Spy" }, { id: "rp", name: "Raptor" }],
    });
    expect(bioPlays(rich).some((i) => i.includes(":rp:"))).toBe(true);
    // And it is actually charged: blood 2 -> 0 for the Raptor, the card's own 1 pool on top.
    const pool = rich.state.seats[0]!.pool;
    rich.engine.choose(bioPlays(rich).find((i) => i.includes(":rp:"))!);
    finish(rich);
    expect(find(rich.state, "V1").blood).toBe(0);
    expect(rich.state.seats[0]!.pool).toBe(pool - 1);
    expect(attached(rich.state, "V1", "rp")).toBeDefined();
  });

  it("[tha]: the retainer comes from the HAND, one option per card, and the card leaves the hand", () => {
    const t = bio({ v1: { tha: "basic", ani: "basic" }, hand: [{ id: "rs", name: "Raven Spy" }, { id: "mc", name: "Murder of Crows" }] });
    expect(bioPlays(t).filter((i) => i.includes(":rs:")).length).toBe(1);
    expect(bioPlays(t).filter((i) => i.includes(":mc:")).length).toBe(1);
    t.engine.choose(bioPlays(t).find((i) => i.includes(":mc:"))!);
    finish(t);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "mc")).toBe(false);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "rs")).toBe(true);
  });

  it("[tha]: needs Thaumaturgy — without it neither version is offered", () => {
    const t = bio({ v1: { ani: "basic" }, hand: [{ id: "rs", name: "Raven Spy" }] });
    expect(bioPlays(t)).toEqual([]);
  });

  it("[THA] superior: put on a minion YOU control — each of your own minions, never another Methuselah's", () => {
    const t = bio({
      v1: { tha: "superior" },
      setup: (s) => { s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3)); },
    });
    const sup = bioPlays(t).filter((i) => i.startsWith(`${BIO}:superior`));
    expect(sup).toEqual([`${BIO}:superior:V1:V1:bx`, `${BIO}:superior:V1:A2:bx`]);
    expect(sup.some((i) => i.includes(":W:") || i.includes(":M:") || i.includes(":N:"))).toBe(false);
  });

  it("[THA] superior: the attached minion gets +1 strength and 1 optional maneuver each combat — and the card stays on it", () => {
    const t = bio({
      v1: { tha: "superior" },
      setup: (s) => { s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3)); },
    });
    t.engine.choose(`${BIO}:superior:V1:A2:bx`);
    finish(t);
    const e = attached(t.state, "A2", "bx")!;
    expect(e).toBeDefined();
    expect(e.statics.strength).toBe(1);
    expect(e.statics.maneuverPerCombat).toBe(1);
    expect(attached(t.state, "V1", "bx")).toBeUndefined();
    // Not just a number on the card: the next combat of A2 starts with the credit
    // (and a combat of V1, which carries no Experiment, does not).
    const credit = (minion: string): number => {
      const s2 = threeSeatGame();
      Object.assign(find(s2, "V1"), { blood: 6 });
      s2.seats[0]!.minions.push(makeAlly("A2", "Alice", 3));
      find(s2, minion === "A2" ? "A2" : "V1");
      find(s2, "A2").attached.push(entry("bx", "Biothaumaturgic Experiment", { statics: { strength: 1, maneuverPerCombat: 1 } }));
      const eng = new VtesEngine(s2, testRegistry);
      eng.choose(`bleed:${minion}`);
      eng.choose(reach(eng, prefix("block:M")).id);
      until(eng, () => hasCombat(s2));
      return combat(s2).maneuverCredits.acting;
    };
    expect(credit("A2")).toBe(1);
    expect(credit("V1")).toBe(0);
  });

  it("[THA] superior: the basic mode does not do this and the superior does not employ — one clause per version", () => {
    const t = bio({ v1: { tha: "superior", ani: "superior" }, hand: [{ id: "rs", name: "Raven Spy" }] });
    const plays = bioPlays(t);
    expect(plays.some((i) => i.startsWith(`${BIO}:basic`) && i.includes(":rs:"))).toBe(true);
    expect(plays.some((i) => i.startsWith(`${BIO}:superior`) && i.includes(":rs:"))).toBe(false);
    expect(plays.some((i) => i.startsWith(`${BIO}:basic`) && !i.includes(":rs:"))).toBe(false);
  });

  it("[THA] superior: needs Thaumaturgy at the superior level", () => {
    const t = bio({ v1: { tha: "basic" } });
    expect(bioPlays(t).some((i) => i.startsWith(`${BIO}:superior`))).toBe(false);
  });
});

describe("Biothaumaturgic Experiment — rulings", () => {
  it("7130.100162 ANK 20180817: does not stop the acting vampire playing the retainer directly once he unlocks (not the same action)", () => {
    const t = bio({
      v1: { tha: "basic", ani: "basic" },
      hand: [{ id: "rs", name: "Raven Spy" }, { id: "rs2", name: "Raven Spy" }],
    });
    t.engine.choose(bioPlays(t).find((i) => i.includes(":rs:"))!);
    finish(t);
    expect(attached(t.state, "V1", "rs")).toBeDefined();
    // The employed card is not recorded as PLAYED; only the Experiment is.
    expect(find(t.state, "V1").playedSinceUnlock).toContain("Biothaumaturgic Experiment");
    expect(find(t.state, "V1").playedSinceUnlock).not.toContain("Raven Spy");
    find(t.state, "V1").locked = false; // "if he unlocks"
    until(t.engine, (dp) => dp.options.some(prefix("play:Raven Spy:basic:V1:rs2")), 6);
    // …and the Experiment itself is still once-per-turn for him.
    expect(ids(t.engine).some((i) => i.startsWith(BIO))).toBe(false);

    // Control: employed DIRECTLY (a normal employ action) the same name is once per turn.
    const d = bio({ v1: { ani: "basic" }, hand: [{ id: "rs", name: "Raven Spy" }, { id: "rs2", name: "Raven Spy" }] });
    d.engine.choose("play:Raven Spy:basic:V1:rs");
    finish(d);
    find(d.state, "V1").locked = false;
    expect(find(d.state, "V1").playedSinceUnlock).toContain("Raven Spy");
    expect(ids(d.engine).some((i) => i.startsWith("play:Raven Spy"))).toBe(false);
  });

  it("7131.100162 LSJ 20100725 LSJ 20100303 ANK 20180817: the ignored requirements do not count as requirements for the action", () => {
    // An Anarch with An Anarch Manifesto gets +1 stealth on actions REQUIRING an Anarch.
    const manifesto = entry("man", "Anarch Manifesto, An", {
      statics: { conditional: [{ stealth: 1, bearerSect: "anarch", actionRequiresSect: "anarch" }] },
      tags: ["An Anarch Manifesto"],
    });
    const stealthOf = (name: string, id: string): number => {
      const t = bio({
        v1: { tha: "basic", ani: "basic" },
        v1Over: { sect: "anarch" },
        hand: [{ id, name }],
        setup: (s) => { find(s, "V1").attached.push(manifesto); },
      });
      const play = ids(t.engine).find((i) => (i.startsWith(BIO) ? i.includes(`:${id}:`) : i.startsWith(`play:${name}`)));
      t.engine.choose(play!);
      until(t.engine, () => t.state.frames.some((f) => f.kind === "action"));
      return currentStealth(t.state, action(t.state).actionId);
    };
    // Control: employing Crypt's Sons ("Requires an Anarch") the normal way IS an action requiring an Anarch.
    expect(stealthOf("Crypt's Sons", "cs")).toBe(2);
    // The Experiment employing an animal does not become one, whatever the ignored requirements were.
    expect(stealthOf("Raven Spy", "rs")).toBe(1);
  });

  it("7132.100162 LSJ 20080803: an effect that depends on Discipline level is decided by the employer's own Disciplines, the normal way", () => {
    const spy = (v1: Record<string, Level>) => {
      const t = bio({ v1, hand: [{ id: "rs", name: "Raven Spy" }] });
      const modes = bioPlays(t).filter((i) => i.includes(":rs:")).map((i) => i.split(":")[5]);
      return { t, modes };
    };
    // No Animalism: requirements are ignored, so the BASIC version and never
    // the superior [LSJ 20100302-1] (rules-judge 2026-12-14).
    const none = spy({ tha: "basic" });
    expect(none.modes).toEqual(["basic"]);
    none.t.engine.choose(bioPlays(none.t).find((i) => i.includes(":rs:"))!);
    finish(none.t);
    expect(attached(none.t.state, "V1", "rs")!.life).toBe(1);
    expect(attached(none.t.state, "V1", "rs")!.statics.intercept).toBe(1);
    // Animalism basic: [ani] applies (+1 intercept), still 1 life; the [ANI] version is not his.
    const basic = spy({ tha: "basic", ani: "basic" });
    expect(basic.modes).toEqual(["basic"]);
    basic.t.engine.choose(bioPlays(basic.t).find((i) => i.includes(":rs:"))!);
    finish(basic.t);
    expect(attached(basic.t.state, "V1", "rs")!.life).toBe(1);
    expect(attached(basic.t.state, "V1", "rs")!.statics.intercept).toBe(1);
    // Animalism superior: either version is his to choose; [ANI] gives 2 life.
    const sup = spy({ tha: "basic", ani: "superior" });
    expect(sup.modes).toEqual(["basic", "superior"]);
    sup.t.engine.choose(bioPlays(sup.t).find((i) => i.includes(":rs:superior:"))!);
    finish(sup.t);
    expect(attached(sup.t.state, "V1", "rs")!.life).toBe(2);
    expect(attached(sup.t.state, "V1", "rs")!.statics.intercept).toBe(1);
  });
});

// ===========================================================================
// Secure Haven (101711)
//   "Unique location. Haven.
//    Put this card on a minion you control. This minion cannot be the target
//    of other Methuselahs' actions. Master cards targeting this minion cost 1
//    additional pool. Burn this card after this minion goes to torpor. A
//    minion can have only one haven."
// ===========================================================================

const HAVEN_TAGS = ["Secure Haven", "location", "haven"];
/** A Secure Haven in play on `minion`, with the statics the real card carries. */
function giveHaven(state: GameState, minion: string, id = `sh-${minion}`): PermanentInPlay {
  const e = entry(id, "Secure Haven", {
    statics: { ...testRegistry["Secure Haven"]!.permanentStatics },
    tags: [...HAVEN_TAGS],
  });
  find(state, minion).attached.push(e);
  return e;
}
/** The master phase of `seat`, with `hand` dealt to it. */
function masterTurn(seat: "Alice" | "Bob", hand: Array<{ id: string; name: string }>, setup?: (s: GameState) => void): T {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind === "turn") {
    tf.seat = seat;
    tf.phase = "master";
    tf.masterActionsLeft = 1;
  }
  state.seats[seat === "Alice" ? 0 : 1]!.hand.push(...hand);
  setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const SH = "play:Secure Haven:-:";
const poolOf = (state: GameState, seat: string): number => state.seats.find((s) => s.id === seat)!.pool;

describe("Secure Haven — printed text", () => {
  it("put on a minion YOU control: every own minion is a choice and another Methuselah's never is; it costs 1 pool", () => {
    const t = masterTurn("Alice", [{ id: "sh", name: "Secure Haven" }], (s) => { s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3)); });
    const plays = ids(t.engine).filter((i) => i.startsWith(SH));
    expect(plays).toEqual([`${SH}V1:sh`, `${SH}A2:sh`]);
    const pool = poolOf(t.state, "Alice");
    t.engine.choose(`${SH}V1:sh`);
    until(t.engine, () => find(t.state, "V1").attached.some((p) => p.card.id === "sh"));
    expect(poolOf(t.state, "Alice")).toBe(pool - 1);
    const e = find(t.state, "V1").attached.find((p) => p.card.id === "sh")!;
    expect(e.tags).toEqual(expect.arrayContaining(HAVEN_TAGS));
    expect(e.statics.untargetableByOthers).toBe(true);
    expect(e.statics.playCostMod).toEqual({ amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true });
  });

  it("this minion cannot be the target of OTHER Methuselahs' actions, but its own controller can still target it", () => {
    const e = giveHaven(threeSeatGame(), "W"); // sanity: the helper builds the real statics
    expect(e.statics.untargetableByOthers).toBe(true);
    const state = threeSeatGame();
    giveHaven(state, "W");
    expect(untargetableBy(find(state, "W"), "Alice", find(state, "V1"))).toBe(true);
    expect(untargetableBy(find(state, "W"), "Carol", find(state, "N"))).toBe(true);
    expect(untargetableBy(find(state, "W"), "Bob", find(state, "M"))).toBe(false);
    expect(untargetableBy(find(state, "M"), "Alice", find(state, "V1"))).toBe(false); // no haven on M
    // A real action that targets minions: diablerie on a torpid vampire.
    const dia = (haven: boolean, actor: "Alice" | "Bob"): boolean => {
      const s = threeSeatGame();
      Object.assign(find(s, "W"), { inTorpor: true, blood: 0 });
      Object.assign(find(s, actor === "Alice" ? "V1" : "M"), { blood: 4 });
      if (haven) giveHaven(s, "W");
      const tf = s.frames[0]!;
      if (tf.kind === "turn") tf.seat = actor;
      return ids(new VtesEngine(s, testRegistry)).includes(`diablerize:${actor === "Alice" ? "V1" : "M"}:W`);
    };
    expect(dia(false, "Alice")).toBe(true);
    expect(dia(true, "Alice")).toBe(false); // another Methuselah: refused
    expect(dia(true, "Bob")).toBe(true); // its own controller: allowed
  });

  it("a minion can have only one haven — and a second copy of this unique location is not offered at all", () => {
    // Another haven (any card with the haven tag) already on V1; A2 is free.
    const t = masterTurn("Alice", [{ id: "sh", name: "Secure Haven" }], (s) => {
      s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3));
      find(s, "V1").attached.push(entry("rv", "Highway Haven: RV", { tags: ["haven"] }));
    });
    expect(ids(t.engine).filter((i) => i.startsWith(SH))).toEqual([`${SH}A2:sh`]);
    // Unique: with one already in play, a second copy of the same Methuselah's cannot be played.
    const u = masterTurn("Alice", [{ id: "sh2", name: "Secure Haven" }], (s) => { giveHaven(s, "V1"); s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3)); });
    expect(ids(u.engine).some((i) => i.startsWith("play:Secure Haven"))).toBe(false);
  });

  it("Master cards targeting this minion cost 1 additional pool — and only the targeted minion's", () => {
    const burden = (haven: boolean, target: "W" | "M"): number => {
      const t = masterTurn("Alice", [{ id: "bm", name: "Burden the Mind" }], (s) => { if (haven) giveHaven(s, "W"); });
      const pool = poolOf(t.state, "Alice");
      t.engine.choose(ids(t.engine).find((i) => i.startsWith("play:Burden the Mind") && i.includes(`:${target}:`))!);
      until(t.engine, () => t.state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "bm"));
      return pool - poolOf(t.state, "Alice");
    };
    expect(burden(false, "W")).toBe(1);
    expect(burden(true, "W")).toBe(2);
    expect(burden(true, "M")).toBe(1); // Bob's OTHER minion, no haven on it
  });

  it("the extra pool must be affordable: a master that only just fits without the haven is not offered with it", () => {
    const offered = (haven: boolean, pool: number): boolean => {
      const t = masterTurn("Alice", [{ id: "bm", name: "Burden the Mind" }], (s) => {
        s.seats[0]!.pool = pool;
        if (haven) giveHaven(s, "W");
      });
      return ids(t.engine).some((i) => i.startsWith("play:Burden the Mind") && i.includes(":W:"));
    };
    expect(offered(false, 2)).toBe(true); // 1 pool card, 2 pool in hand
    expect(offered(true, 2)).toBe(false); // costs 2 with the haven: would leave 0 — never oust yourself
    expect(offered(true, 3)).toBe(true);
  });

  it("burn this card after this minion goes to torpor — and not when ANOTHER minion does", () => {
    const t = masterTurn("Alice", [], (s) => {
      giveHaven(s, "V1");
      Object.assign(find(s, "V1"), { blood: 3, capacity: 8 });
      s.seats[0]!.minions.push(makeAlly("A2", "Alice", 3));
      s.seats[0]!.minions.push(makeMinionLike("V2"));
    });
    t.engine.applyEnvironmentalDamage("V2", 9, false);
    expect(find(t.state, "V2").inTorpor).toBe(true);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "sh-V1")).toBe(true);
    t.engine.applyEnvironmentalDamage("V1", 9, false);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "sh-V1")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "sh-V1")).toBe(true);
  });
});

function makeMinionLike(id: string): MinionState {
  return { ...find(threeSeatGame(), "V1"), id, name: id, controller: "Alice", blood: 3, capacity: 8, attached: [] };
}

describe("Secure Haven — rulings", () => {
  const marionette = (havens: string[]) => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, disciplines: { obe: "basic" } });
    state.seats[0]!.hand.push({ id: "sm", name: "Spirit Marionette" });
    for (const h of havens) giveHaven(state, h);
    return { state, engine: new VtesEngine(state, testRegistry) };
  };

  // 8268: master cards cost +1 pool for ALL Methuselahs, the target's controller included.
  it("8268.101711 the target's own controller also pays the extra pool for a master played on it", () => {
    const t = masterTurn("Bob", [{ id: "bm", name: "Burden the Mind" }], (s) => { giveHaven(s, "W"); });
    const pool = poolOf(t.state, "Bob");
    t.engine.choose(ids(t.engine).find((i) => i.startsWith("play:Burden the Mind") && i.includes(":W:"))!);
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "bm"));
    expect(pool - poolOf(t.state, "Bob")).toBe(2);
  });

  // 8269 (part): an action that CHOOSES the vampire cannot be played against it.
  it("8269.101711 (Spirit Marionette) choosing is targeting: the haven vampire is never offered as the lock choice", () => {
    const free = marionette([]);
    free.engine.choose(`play:Spirit Marionette:basic:V1:obe:sm`);
    const open = until(free.engine, (dp) => dp.options.some((o) => o.id.includes(":lockPreyMinion:")));
    expect(open.options.filter((o) => o.id.includes(":lockPreyMinion:")).map((o) => (o as { params: Record<string,string> }).params["minion"]).sort()).toEqual(["M", "W"]);
    const hv = marionette(["W"]);
    hv.engine.choose(`play:Spirit Marionette:basic:V1:obe:sm`);
    const dp = until(hv.engine, (d) => d.options.some((o) => o.id.includes(":lockPreyMinion:")));
    expect(dp.options.filter((o) => o.id.includes(":lockPreyMinion:")).map((o) => (o as { params: Record<string,string> }).params["minion"])).toEqual(["M"]);
  });
  it("8269.101711 (Spirit Marionette) with EVERY candidate havened, the action is not offered", () => {
    expect(ids(marionette([]).engine)).toContain("play:Spirit Marionette:basic:V1:obe:sm");
    expect(ids(marionette(["W"]).engine)).toContain("play:Spirit Marionette:basic:V1:obe:sm");
    expect(ids(marionette(["W", "M"]).engine)).not.toContain("play:Spirit Marionette:basic:V1:obe:sm");
  });

  // 8270: cards ON the minion and cards that merely named it stay targetable.
  it("8270.101711 equipment on the haven vampire can still be targeted (burned) by another Methuselah", () => {
    const offered = (haven: boolean): boolean => {
      const state = threeSeatGame();
      const ally = makeAlly("AI", "Alice", 2);
      ally.attached.push(entry("AI", "Arcanum Investigator", {
        statics: { ...(testRegistry["Arcanum Investigator"]!.permanentStatics ?? {}) },
        tags: [...(testRegistry["Arcanum Investigator"]!.permanentTags ?? [])],
      }));
      state.seats[0]!.minions.push(ally);
      find(state, "W").attached.push(entry("gun", ".44 Magnum", { tags: ["equipment", "weapon"] }));
      if (haven) giveHaven(state, "W");
      return offers(new VtesEngine(state, testRegistry), "burn:gun");
    };
    expect(offered(false)).toBe(true);
    expect(offered(true)).toBe(true);
  });

  // 8272: playable on a torpid vampire.
  it("8272.101711 can be played on a vampire in torpor", () => {
    const t = masterTurn("Alice", [{ id: "sh", name: "Secure Haven" }], (s) => { Object.assign(find(s, "V1"), { inTorpor: true, blood: 0 }); });
    expect(ids(t.engine)).toContain(`${SH}V1:sh`);
    t.engine.choose(`${SH}V1:sh`);
    until(t.engine, () => find(t.state, "V1").attached.some((p) => p.card.id === "sh"));
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });
});
