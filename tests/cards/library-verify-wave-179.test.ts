/**
 * Wave 179 — combat-window widening for three cards whose rulings name the
 * windows explicitly (external review 2026-12-07).
 *
 *   Backstab 100124      LSJ 20000215 — any time before strike resolution,
 *                        including after both minions selected strikes.
 *   Blood to Water 100214 ANK 20200703 / LSJ 20031008 — after range is
 *                        chosen; before or after strikes are chosen.
 *   Apparition 100076    LSJ 20010315 — any time in combat (now including
 *                        the end of the round and right after strike damage).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const combatOf = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};

interface Seen { window: string; seat: string; offered: boolean; round: number }

/** Walk the combat with passes / hand strikes, recording where `prefix` is
 *  offered. Stops when the combat ends, `round` exceeds `maxRound`, or after
 *  `play` was taken (when given). */
function walk(
  engine: VtesEngine, state: GameState, prefix: string, who: string,
  opts: { maxRound?: number; stopAt?: (w: string, seat: string) => boolean } = {},
): Seen[] {
  const seen: Seen[] = [];
  let entered = false;
  for (let i = 0; i < 120; i++) {
    const cf = combatOf(state);
    if (cf) entered = true;
    else if (entered) break;
    if (cf && cf.round > (opts.maxRound ?? 1)) break;
    const dp = engine.decision();
    if (!dp) break;
    if (!cf) {
      // Post-block action windows before the combat frame opens.
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      continue;
    }
    const offered = dp.seat === who && dp.options.some((o) => o.id.startsWith(prefix));
    seen.push({ window: dp.window, seat: dp.seat, offered, round: cf.round });
    if (opts.stopAt?.(dp.window, dp.seat)) break;
    const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return seen;
}
const windowsOffered = (seen: Seen[]) => new Set(seen.filter((s) => s.offered).map((s) => s.window));

function settleCard(engine: VtesEngine) {
  for (let i = 0; i < 10 && engine.decision()?.window === "card.asPlayed"; i++) {
    runTrace(engine, [[engine.decision()!.seat, "pass"]]);
  }
}

// ---------------------------------------------------------------- Backstab
function backstabFight(level: "basic" | "superior" | null = "basic") {
  const state = threeSeatGame();
  const w = state.seats[1]!.minions.find((m) => m.id === "M")!;
  w.disciplines = level ? { cel: level } : {};
  w.blood = 6;
  state.seats[1]!.hand.push({ id: "bs", name: "Backstab" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Backstab — any time before strike resolution (LSJ 20000215)", () => {
  it("LSJ 20000215: offered to the blocker in every window from before range to before resolution", () => {
    const { state, engine } = backstabFight("basic");
    const seen = walk(engine, state, "play:Backstab:basic", "Bob");
    const w = windowsOffered(seen);
    expect(w.has("combat.beforeRange")).toBe(true);
    expect(w.has("combat.beforeStrikes")).toBe(true);
    expect(w.has("combat.chooseStrike")).toBe(true);
    // Strikes selected, none resolved yet: the before-resolution window
    // opens because Backstab is playable in it.
    expect(w.has("combat.beforeResolution")).toBe(true);
  });

  it("LSJ 20000215: played AFTER both minions selected strikes, it still gives first strike", () => {
    const { state, engine } = backstabFight("basic");
    walk(engine, state, "play:Backstab:basic", "Bob", {
      stopAt: (win, seat) => win === "combat.beforeResolution" && seat === "Bob",
    });
    const cf = combatOf(state)!;
    expect(cf.strikes.acting).not.toBeNull();
    expect(cf.strikes.opposing).not.toBeNull();
    expect(cf.firstStrikeRound?.opposing).toBeFalsy();
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Backstab:basic"))!.id;
    runTrace(engine, [["Bob", id]]);
    settleCard(engine);
    expect(combatOf(state)!.firstStrikeRound).toMatchObject({ opposing: true, acting: false });
  });

  it("LSJ 20000215: played while choosing strikes (before the strike is chosen) works too", () => {
    const { state, engine } = backstabFight("superior");
    walk(engine, state, "play:Backstab:superior", "Bob", {
      stopAt: (win, seat) => win === "combat.chooseStrike" && seat === "Bob",
    });
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Backstab:superior"))!.id;
    runTrace(engine, [["Bob", id]]);
    settleCard(engine);
    const cf = combatOf(state)!;
    expect(cf.firstStrikeRound?.opposing).toBe(true);
    expect(cf.additionalStrikes.opposing).toBe(1);
  });

  it("negative: not offered after strikes resolve (damage, after-damage, end of round)", () => {
    const { state, engine } = backstabFight("basic");
    const seen = walk(engine, state, "play:Backstab", "Bob");
    const late = seen.filter((s) =>
      ["combat.damageResolution", "combat.afterStrikeDamage", "combat.endOfRound", "combat.press",
        "combat.wouldGoTorpor"].includes(s.window));
    expect(late.length).toBeGreaterThan(0); // fixture reaches the late windows
    expect(late.some((s) => s.offered)).toBe(false);
  });

  it("negative: still first round only (round 2 offers nothing)", () => {
    const { state, engine } = backstabFight("basic");
    const cf = combatOf(state)!;
    cf.round = 2;
    const seen = walk(engine, state, "play:Backstab", "Bob", { maxRound: 2 });
    expect(seen.some((s) => s.offered)).toBe(false);
  });

  it("negative: not offered to the acting (non-blocking) minion", () => {
    const { state, engine } = backstabFight("basic");
    state.seats[0]!.minions[0]!.disciplines = { cel: "superior" };
    state.seats[0]!.hand.push({ id: "bs2", name: "Backstab" });
    const seen = walk(engine, state, "play:Backstab", "Alice");
    expect(seen.some((s) => s.offered)).toBe(false);
  });
});

// ----------------------------------------------------------- Blood to Water
function btwFight(round = 2) {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  const vampire = alice.minions[0]!;
  vampire.disciplines = { tha: "superior" };
  vampire.blood = 5;
  alice.hand.push({ id: "btw", name: "Blood to Water" });
  const target = state.seats[1]!.minions.find((m) => m.id === "M")!;
  target.blood = 5;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  combatOf(state)!.round = round;
  combatOf(state)!.range = "close";
  return { state, engine, target };
}

describe("Blood to Water — after range is chosen, before or after strikes (ANK 20200703, LSJ 20031008)", () => {
  it("ANK 20200703: offered before strikes are chosen, while choosing, and after both are chosen", () => {
    const { state, engine } = btwFight();
    const seen = walk(engine, state, "play:Blood to Water", "Alice", { maxRound: 2 });
    const w = windowsOffered(seen);
    expect(w.has("combat.beforeStrikes")).toBe(true);
    expect(w.has("combat.chooseStrike")).toBe(true);
    expect(w.has("combat.beforeResolution")).toBe(true);
  });

  it("LSJ 20031008: played BEFORE strikes are chosen, it burns the blood", () => {
    const { state, engine, target } = btwFight();
    walk(engine, state, "play:Blood to Water", "Alice", {
      maxRound: 2, stopAt: (win, seat) => win === "combat.beforeStrikes" && seat === "Alice",
    });
    expect(combatOf(state)!.strikes.acting).toBeNull();
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Blood to Water:basic"))!.id;
    runTrace(engine, [["Alice", id]]);
    settleCard(engine);
    expect(target.blood).toBe(2);
  });

  it("LSJ 20031008: played AFTER strikes are chosen, it burns the blood", () => {
    const { state, engine, target } = btwFight();
    walk(engine, state, "play:Blood to Water", "Alice", {
      maxRound: 2, stopAt: (win, seat) => win === "combat.beforeResolution" && seat === "Alice",
    });
    expect(combatOf(state)!.strikes.acting).not.toBeNull();
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Blood to Water:basic"))!.id;
    runTrace(engine, [["Alice", id]]);
    settleCard(engine);
    expect(target.blood).toBe(2);
  });

  it("ANK 20200703: negative — not offered before range is chosen", () => {
    const { state, engine } = btwFight();
    const cf = combatOf(state)!;
    // Rewind the frame to the pre-range step of round 2.
    cf.step = "beforeRange";
    const seen = walk(engine, state, "play:Blood to Water", "Alice", { maxRound: 2 });
    const before = seen.filter((s) => s.window === "combat.beforeRange" || s.window === "combat.range");
    expect(before.length).toBeGreaterThan(0);
    expect(before.some((s) => s.offered)).toBe(false);
  });

  it("negative: not offered after strikes resolve (damage, end of round)", () => {
    const { state, engine } = btwFight();
    const seen = walk(engine, state, "play:Blood to Water", "Alice", { maxRound: 2 });
    const late = seen.filter((s) => ["combat.damageResolution", "combat.afterStrikeDamage", "combat.endOfRound"].includes(s.window));
    expect(late.length).toBeGreaterThan(0);
    expect(late.some((s) => s.offered)).toBe(false);
  });

  it("negative: still needs round 2 and close range", () => {
    const first = btwFight(1);
    expect(walk(first.engine, first.state, "play:Blood to Water", "Alice", { maxRound: 1 }).some((s) => s.offered)).toBe(false);
    const far = btwFight(2);
    combatOf(far.state)!.range = "long";
    expect(walk(far.engine, far.state, "play:Blood to Water", "Alice", { maxRound: 2 }).some((s) => s.offered)).toBe(false);
  });
});

// ---------------------------------------------------------------- Apparition
function apparitionFight(level: "basic" | "superior") {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.blood = 8;
  v1.disciplines = { chi: level };
  state.seats[1]!.minions.find((x) => x.id === "M")!.strength = 3;
  state.seats[0]!.hand.push({ id: "k", name: "Apparition" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Apparition — end of round and after strike damage (LSJ 20010315)", () => {
  it("LSJ 20010315: offered at the end of the round", () => {
    const { state, engine } = apparitionFight("basic");
    const seen = walk(engine, state, "play:Apparition:basic", "Alice", { maxRound: 2 });
    const end = seen.filter((s) => s.window === "combat.endOfRound" && s.seat === "Alice");
    expect(end.length).toBeGreaterThan(0);
    expect(end.every((s) => s.offered)).toBe(true);
  });

  it("LSJ 20010315: offered right after strike damage, and it takes effect", () => {
    const { state, engine } = apparitionFight("superior");
    const seen = walk(engine, state, "play:Apparition:superior", "Alice", {
      maxRound: 2,
      stopAt: (win, seat) => win === "combat.afterStrikeDamage" && seat === "Alice",
    });
    // Alice's hand strike must have inflicted damage for this window to
    // open to her; if the fixture reached it, play the card there.
    const last = seen.at(-1)!;
    expect(last.window).toBe("combat.afterStrikeDamage");
    expect(last.offered).toBe(true);
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Apparition:superior"))!.id;
    runTrace(engine, [["Alice", id]]);
    settleCard(engine);
    expect(combatOf(state)!.preventPerRound.acting).toBe(2);
  });

  it("LSJ 20010315: also offered to the OPPOSING seat in a cycle window", () => {
    const state = threeSeatGame();
    const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
    m.disciplines = { chi: "basic" };
    m.blood = 6;
    state.seats[1]!.hand.push({ id: "k2", name: "Apparition" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const seen = walk(engine, state, "play:Apparition:basic", "Bob");
    expect(seen.some((s) => s.window === "combat.beforeStrikes" && s.seat === "Bob" && s.offered)).toBe(true);
  });

  it("negative: without [chi] it is never offered, end of round included", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.disciplines = {};
    state.seats[0]!.hand.push({ id: "k", name: "Apparition" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const seen = walk(engine, state, "play:Apparition", "Alice", { maxRound: 2 });
    expect(seen.some((s) => s.window === "combat.endOfRound")).toBe(true);
    expect(seen.some((s) => s.offered)).toBe(false);
  });
});

// ------------------------------------------- Apparition prevention rulings
function prevent(engine: VtesEngine, state: GameState) {
  for (let i = 0; i < 60 && combatOf(state); i++) {
    const dp = engine.decision()!;
    const pv = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("prevent:")) : undefined;
    if (pv) { runTrace(engine, [["Alice", pv.id]]); return pv.id; }
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "strike:hand")?.id ??
      dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
  return null;
}

describe("Apparition — prevention rulings", () => {
  const setup = (strength: number) => {
    const { state, engine } = apparitionFight("superior");
    state.seats[1]!.minions.find((x) => x.id === "M")!.strength = strength;
    const id = engine.decision()!.options.find((o) => o.id.startsWith("play:Apparition:superior"))!.id;
    runTrace(engine, [["Alice", id]]);
    settleCard(engine);
    return { state, engine };
  };

  it("RTR 20041202: fewer points of damage than the prevention — all of them are prevented", () => {
    const { state, engine } = setup(1);
    const v1 = state.seats[0]!.minions[0]!;
    const before = v1.blood;
    const id = prevent(engine, state);
    expect(id).not.toBeNull();
    expect(state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1")).toBe(true);
    expect(v1.blood).toBe(before);
  });

  it("ANK 20200318 / LSJ 20001114: unused prevention points do not carry over to the next round", () => {
    const { state, engine } = setup(1);
    // Nothing is spent in round 1; the rate stays 2 per round, never 4.
    const cf = combatOf(state)!;
    expect(cf.preventPerRound.acting).toBe(2);
    expect(cf.preventPerRoundUsed.acting).toBe(0);
    cf.preventPerRoundUsed.acting = 1; // one spent, one unused
    cf.pressesCombat.acting = 1; // a press, so a round 2 exists to carry into
    for (let i = 0; i < 80 && combatOf(state) && combatOf(state)!.round < 2; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "press:continue")?.id ??
        dp.options.find((o) => o.id === "strike:hand")?.id ??
        dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    const next = combatOf(state);
    expect(next).toBeDefined();
    expect(next!.round).toBe(2);
    expect(next!.preventPerRound.acting).toBe(2); // still the rate, not 3
    expect(next!.preventPerRoundUsed.acting).toBe(0);
  });
});
