/**
 * Wave 358 — Cry Wolf ruling tests (LSJ 20100212, LSJ 20031014);
 * Drawing Out the Beast ruling tests (RTR 19970630, PIB 20121028, LSJ 20010312/20001027).
 * No src change needed.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import type { DecisionPoint } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const entry = (tags: string[]): PermanentInPlay => ({
  card: { id: "CW", name: "Cry Wolf" }, locked: false, usedThisPhase: false,
  statics: testRegistry["Cry Wolf"]!.permanentStatics ?? {}, tags,
});
const optionIds = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function board(opts: { werewolf: boolean; locked?: boolean; phase?: "unlock" }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "anarch", blood: 5 });
  const cw = makeAlly("CW", "Alice", 3, { name: "Cry Wolf", strength: 2, attached: [entry(opts.werewolf ? ["werewolf"] : [])] });
  cw.locked = opts.locked ?? false;
  state.seats[0]!.minions.push(cw);
  if (opts.phase) {
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
  }
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Cry Wolf rulings", () => {
  it("LSJ 20100212: not a werewolf (e.g. Pressing Flesh), his compelled rush still applies fully", () => {
    const { engine } = board({ werewolf: false });
    const ids = optionIds(engine);
    expect(ids.some((id) => id.startsWith("act:Cry Wolf:"))).toBe(true);
    expect(ids.every((id) => id.startsWith("act:Cry Wolf:"))).toBe(true);
  });
  it("LSJ 20100212: not a werewolf, he is still burned when locked in the unlock phase", () => {
    const { state, engine } = board({ werewolf: false, locked: true, phase: "unlock" });
    engine.decision();
    expect(state.seats[0]!.minions.some((m) => m.id === "CW")).toBe(false);
  });
  it("LSJ 20031014: unlocked during the unlock phase (by another effect), he does not burn", () => {
    const { state, engine } = board({ werewolf: true, locked: false, phase: "unlock" });
    engine.decision();
    expect(state.seats[0]!.minions.some((m) => m.id === "CW")).toBe(true);
  });
  it("LSJ 20031014 control: the same fixture left locked IS burned", () => {
    const { state, engine } = board({ werewolf: true, locked: true, phase: "unlock" });
    engine.decision();
    expect(state.seats[0]!.minions.some((m) => m.id === "CW")).toBe(false);
  });
  // G00105 (ANK 20220116 / LSJ 20091125 …, "if blocked" ordering): not applicable —
  // Cry Wolf has one "if blocked" effect; the generic ordering is pinned in
  // block-taxes.test.ts / library-verify-wave-176.test.ts.
});

// ---- Drawing Out the Beast -------------------------------------------------
function runUntil(engine: VtesEngine, stop: (dp: DecisionPoint) => boolean): DecisionPoint {
  for (let i = 0; i < 300; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("no decision pending");
    if (stop(dp)) return dp;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return dp;
    engine.choose(pass.id);
  }
  throw new Error("decision loop did not settle");
}
function pick(engine: VtesEngine, prefix: string): void {
  const dp = engine.decision()!;
  const opt = dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`${prefix} not offered; legal: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
}
function toBeforeRange(engine: VtesEngine): void {
  pick(engine, "bleed:V1");
  runUntil(engine, (dp) => dp.window === "action.effects" && dp.seat === "Bob");
  pick(engine, "block:M");
  runUntil(engine, (dp) => dp.window === "combat.beforeRange" && dp.seat === "Alice");
}
function finishCombat(engine: VtesEngine): void {
  for (let i = 0; i < 200; i++) {
    const dp = engine.decision();
    if (!dp) return;
    const p = dp.options.find((o) => o.id === "pass");
    if (!p) return;
    if (!dp.window.startsWith("combat.") && dp.window !== "card.asPlayed") return;
    engine.choose(p.id);
  }
}
function dotb(over: { mBlood: number; mStrength: number; v1Strength?: number; ally?: boolean }) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { disciplines: { ani: "superior" }, blood: 8, strength: over.v1Strength ?? 0 });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  Object.assign(m, { blood: over.mBlood, strength: over.mStrength });
  if (over.ally) Object.assign(m, makeAlly("M", "Bob", 5));
  state.seats[0]!.hand.push({ id: "k", name: "Drawing Out the Beast" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function playAndStrike(engine: VtesEngine) {
  toBeforeRange(engine);
  pick(engine, "play:Drawing Out the Beast:superior");
  runUntil(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
  pick(engine, "strike:hand");
  runUntil(engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Bob");
  pick(engine, "strike:hand");
  finishCombat(engine);
}
const pressDamage = (state: GameState) =>
  state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === null && e.amount === 1);

describe("Drawing Out the Beast rulings", () => {
  it("RTR 19970630: the [ANI] press-step damage is environmental (no source)", () => {
    const { state, engine } = dotb({ mBlood: 6, mStrength: 1 });
    playAndStrike(engine);
    expect(pressDamage(state)).toBe(true);
  });
  it("PIB 20121028: cannot be played against an ally (control: offered against a vampire)", () => {
    const vs = dotb({ mBlood: 6, mStrength: 1 });
    toBeforeRange(vs.engine);
    expect(vs.engine.decision()!.options.some((o) => o.id.startsWith("play:Drawing Out the Beast"))).toBe(true);
    const ally = dotb({ mBlood: 6, mStrength: 1, ally: true });
    toBeforeRange(ally.engine);
    expect(ally.engine.decision()!.options.some((o) => o.id.startsWith("play:Drawing Out the Beast"))).toBe(false);
  });
  it("LSJ 20010312 / LSJ 20001027: no press-step damage when combat ends early (foe sent to torpor)", () => {
    const { state, engine } = dotb({ mBlood: 1, mStrength: 0, v1Strength: 4 });
    playAndStrike(engine);
    expect(state.seats[1]!.minions.find((x) => x.id === "M")!.inTorpor).toBe(true);
    expect(pressDamage(state)).toBe(false);
  });
  it("LSJ 20010312 control: the foe survives the strike, so the press-step damage IS dealt", () => {
    const { state, engine } = dotb({ mBlood: 6, mStrength: 1 });
    playAndStrike(engine);
    expect(state.seats[1]!.minions.find((x) => x.id === "M")!.inTorpor).toBeFalsy();
    expect(pressDamage(state)).toBe(true);
  });
});

// ---- Reins of Power --------------------------------------------------------

const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;

/** Alice (prince V1, cap 6) calls Reins; Bob W cap 4; Carol N cap 9. Alice's predator is Carol. */
function reinsGame(extra?: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla", capacity: 6, blood: 4 });
  Object.assign(find(state, "W"), { sect: "sabbat", capacity: 4, blood: 2 });
  seatOf(state, "Bob").minions = seatOf(state, "Bob").minions.filter((m) => m.id === "W");
  Object.assign(find(state, "N"), { sect: "camarilla", capacity: 9, blood: 3 });
  seatOf(state, "Alice").hand.push({ id: "r1", name: "Reins of Power" });
  extra?.(state);
  const tf = state.frames[0]!;
  if (tf.kind === "turn") tf.phase = "minion";
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function callReins(engine: VtesEngine, state: GameState, pickFor: (seat: string) => string, preferPrefix?: string) {
  engine.choose(optionIds(engine).find((o) => o.startsWith("play:Reins of Power"))!);
  let played = preferPrefix === undefined;
  for (let i = 0; i < 80; i++) {
    if (state.frames.every((f) => f.kind === "turn")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pre = preferPrefix ? dp.options.find((o) => o.id.startsWith(preferPrefix)) : undefined;
    const want = pickFor(dp.seat);
    if (pre) played = true;
    const wait = !played && dp.window === "referendum.polling" ? dp.options.find((o) => o.id === "pass") : undefined;
    const chosen = pre ?? wait ?? dp.options.find((o) => o.id.includes(want)) ?? dp.options.find((o) => o.id.endsWith(":for"))
      ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end");
    if (!chosen) return;
    engine.choose(chosen.id);
  }
}
const picks = (seat: string) =>
  seat === "Alice" ? "tableVampireChoice:V1" : seat === "Bob" ? "tableVampireChoice:W" : "tableVampireChoice:N";

describe("Reins of Power rulings", () => {
  it("ANK 20180813: Poison Pill mirrors only the pool LOSS (Bob gains 6, burns 6: net 0, loss 6)", () => {
    const base = reinsGame();
    const a0 = seatOf(base.state, "Alice").pool;
    callReins(base.engine, base.state, picks);
    const without = seatOf(base.state, "Alice").pool - a0; // +6 - 9 (Carol picked N) = -3

    const pp = reinsGame((s) => seatOf(s, "Bob").hand.push({ id: "pp", name: "Poison Pill" }));
    const a1 = seatOf(pp.state, "Alice").pool;
    // Poison Pill is Bob's: only Bob may play it.
    callReins(pp.engine, pp.state, picks, "play:Poison Pill");
    const withPill = seatOf(pp.state, "Alice").pool - a1;
    expect(without).toBe(-3);
    // Bob's loss = his predator Alice's pick (V1, 6) → Alice loses 6 more. A net-based mirror would add 0.
    expect(withPill).toBe(-9);
  });
  it("ANK 20210309-2: burning a copy for a vote is not playing it — another copy is still playable", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { title: "prince" });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 5, blood: 3 }));
    // Called by a card IN PLAY (Anarch Revolt), so Alice's one political-card vote is free for the burned copy:
    // a referendum called by a political card from hand already gives its caller that vote (p. 28).
    state.seats[0]!.permanents.push({ card: { id: "ar", name: "Anarch Revolt" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: {}, tags: [] });
    state.seats[0]!.hand.push({ id: "r1", name: "Reins of Power" });
    state.seats[0]!.hand.push({ id: "r2", name: "Reins of Power" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "act:Anarch Revolt:ar:"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "vote:card:r1:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "r1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Reins of Power")).toBe(false);
    expect(optionIds(engine).some((o) => o.startsWith("play:Reins of Power"))).toBe(true);
  });
});
// LSJ 20000309 (G00015): not applicable to Reins' own tests — simultaneous-oust payouts are the
// shared referendum machinery, pinned in library-verify-wave-318.test.ts / wave-235 / wave-190.

// ---- Spirit Marionette (rest of the rulings) ------------------------------
const findAny = (state: GameState, id: string) => state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!;
function smLoan(setup?: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(findAny(state, "V1"), { blood: 6, disciplines: { obe: "superior", dom: "basic" } });
  state.seats[0]!.hand.push({ id: "sm", name: "Spirit Marionette" });
  setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
function toLoan(engine: VtesEngine): DecisionPoint {
  engine.choose("play:Spirit Marionette:superior:V1:W:sm");
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision()!;
    if (dp.window === "turn.minion" && dp.seat === "Alice") return dp;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  throw new Error("no loan phase");
}

describe("Spirit Marionette rulings (rest)", () => {
  it("LSJ 20021121-2: the mandatory bleed can be performed by playing a card (Computer Hacking)", () => {
    const { state, engine } = smLoan((s) => s.seats[0]!.hand.push({ id: "ch", name: "Computer Hacking" }));
    const dp = toLoan(engine);
    const plays = dp.options.filter((o) => o.id.startsWith("play:Computer Hacking") && o.id.includes(":W:"));
    expect(plays.length).toBeGreaterThan(0);
    engine.choose(plays[0]!.id);
    // The card played IS the bleed: W has bled (one bleed per minion per turn), the card was played.
    for (let i = 0; i < 30 && !findAny(state, "W").bledThisTurn; i++) {
      const d = engine.decision()!;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(findAny(state, "W").bledThisTurn).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Computer Hacking")).toBe(true);
  });
  it("LSJ 20021121-2 control: a card played by ANOTHER of Alice's minions is not offered while the bleed is owed", () => {
    const { engine } = smLoan((s) => s.seats[0]!.hand.push({ id: "ch", name: "Computer Hacking" }));
    const dp = toLoan(engine);
    expect(dp.options.some((o) => o.id.startsWith("play:Computer Hacking") && o.id.includes(":V1:"))).toBe(false);
  });
});

describe("Spirit Marionette: after-resolution order", () => {
  it("LSJ 20030219: 'after resolution' effects are applied before the vampire returns to its controller", () => {
    const { state, engine } = smLoan((s) => {
      Object.assign(findAny(s, "W"), { disciplines: { for: "basic" }, blood: 5 });
      s.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    });
    toLoan(engine);
    engine.choose("bleed:W");
    let seenAfterResolution = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "action.afterResolution") {
        seenAfterResolution = true;
        // The window is open and W is STILL Alice's: the effect is applied first.
        expect(findAny(state, "W").controller).toBe("Alice");
        break;
      }
      if (findAny(state, "W").controller === "Bob") break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(seenAfterResolution).toBe(true);
    // …and once the window is passed, W goes home.
    for (let i = 0; i < 20 && findAny(state, "W").controller !== "Bob"; i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(findAny(state, "W").controller).toBe("Bob");
  });
});

describe("Spirit Marionette: a really canceled bleed", () => {
  it("RTR 20020501: if the bleed is canceled (Direct Intervention on the card), the minion still returns to its owner", () => {
    const { state, engine } = smLoan((s) => {
      s.seats[0]!.hand.push({ id: "ch", name: "Computer Hacking" });
      s.seats[2]!.hand.push({ id: "di1", name: "Direct Intervention" });
    });
    const dp = toLoan(engine);
    engine.choose(dp.options.find((o) => o.id.startsWith("play:Computer Hacking") && o.id.includes(":W:"))!.id);
    for (let i = 0; i < 6; i++) {
      const d = engine.decision()!;
      if (d.seat === "Carol" && d.options.some((o) => o.id.startsWith("play:Direct Intervention"))) break;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Direct Intervention"))!.id);
    for (let i = 0; i < 60 && findAny(state, "W").controller !== "Bob"; i++) {
      const d = engine.decision();
      if (!d) break;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Computer Hacking")).toBe(true);
    expect(findAny(state, "W").controller).toBe("Bob");
  });
});

describe("Spirit Marionette: loan conditions (break-check gaps)", () => {
  it("'ready': a minion in torpor cannot be taken (control: the same minion ready is offered)", () => {
    const ready = smLoan();
    expect(ready.engine.decision()!.options.some((o) => o.id.startsWith("play:Spirit Marionette:superior:V1:W:"))).toBe(true);
    const torpid = smLoan((s) => { findAny(s, "W").inTorpor = true; });
    expect(torpid.engine.decision()!.options.some((o) => o.id.startsWith("play:Spirit Marionette:superior:V1:W:"))).toBe(false);
  });
  it("'must bleed your prey': the borrowed minion is compelled — the bleed is the ONLY option offered (control: free minion has more)", () => {
    const { engine } = smLoan();
    const dp = toLoan(engine);
    expect(dp.options.map((o) => o.id)).toEqual(["bleed:W"]);
    const free = smLoan();
    expect(free.engine.decision()!.options.length).toBeGreaterThan(1);
  });
});
