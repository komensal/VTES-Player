/**
 * Wave 424 - ruling-id coverage for Glaser Rounds (100836), Disengage
 * (100554), Death Seeker (100510).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function cframe(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function walkWhile(engine: VtesEngine, want: (ids: string[]) => boolean, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    const o = dp.options.map((x) => x.id);
    if (want(o)) return true;
    runTrace(engine, [[dp.seat, o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!]]);
  }
  return false;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  return walkWhile(engine, (o) => o.some((x) => x.startsWith(prefix)), limit);
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h?.permanentStatics ?? {}, tags: h?.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
  return p;
}
const isGunStrike = (o: string): boolean => o.startsWith("ability:") && o.endsWith(":strike");

function gunFight(gun: string, hand: string[]): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 10, capacity: 20, strength: 1, clan: "Toreador" });
  equip(state, "V1", "gun1", gun);
  hand.forEach((n, i) => state.seats[0]!.hand.push({ id: `h${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
/** Gun strike for V1, hand strike for M; stops at the before-resolution window. */
function bothStrike(engine: VtesEngine): void {
  expect(walkWhile(engine, (o) => o.some(isGunStrike)), "no gun strike offered").toBe(true);
  runTrace(engine, [["Alice", ids(engine).find(isGunStrike)!]]);
  expect(walkTo(engine, "strike:hand"), "blocker never asked").toBe(true);
  runTrace(engine, [["Bob", "strike:hand"]]);
}

/** Answer everything until this combat is over (not into the next turn). */
function drainTo(engine: VtesEngine, stop: () => boolean): void {
  expect(walkWhile(engine, stop, 40), "never reached the strike choice").toBe(true);
}
function drain(engine: VtesEngine, limit = 60): void {
  walkWhile(engine, () => cframe(engine.state) === undefined, limit);
}
function mOf(state: GameState): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === "M");
}
/** Strike with the gun having been used `prior` times earlier in this combat. */
function glaserFight(gun: string, prior: number, hand = ["Glaser Rounds"]): { state: GameState; engine: VtesEngine } {
  const f = gunFight(gun, hand);
  cframe(f.state)!.gunUses["gun1"] = prior;
  bothStrike(f.engine);
  return f;
}
const glaserPlay = (engine: VtesEngine): string | undefined =>
  ids(engine).find((o) => o.startsWith("play:Glaser Rounds"));

describe("Glaser Rounds (100836)", () => {
  it("RTR 19941109: playable only from the second use of a gun in a combat (control: second use offered)", () => {
    expect(glaserPlay(glaserFight(".44 Magnum", 1).engine)).toBeDefined();
    expect(glaserPlay(glaserFight(".44 Magnum", 0).engine)).toBeUndefined();
  });

  it("TOM 19960225: the additional damage is normal when the base is normal", () => {
    const { state, engine } = glaserFight(".44 Magnum", 1);
    runTrace(engine, [["Alice", glaserPlay(engine)!]]);
    drain(engine);
    // 2R + 2 = 4 normal: 4 blood burned, still ready.
    expect(10 - (mOf(state)?.blood ?? 0)).toBe(4);
    expect(mOf(state)?.inTorpor ?? true).toBe(false);
  });

  it("TOM 19960225: the additional damage is AGGRAVATED when the base is aggravated", () => {
    // No printed gun is aggravated, so the base is made aggravated by the
    // bearer's "damage X inflicts on <clan> is aggravated" static (the
    // flag rides the strike's damage). With Glaser it is 2+2 aggravated,
    // not 2 aggravated + 2 normal.
    const run = (hand: string[]) => {
      const f = gunFight(".44 Magnum", hand);
      const m = mOf(f.state)!;
      equip(f.state, "V1", "agg1", "Bracers of Agony");
      find(f.state, "V1").attached.find((p) => p.card.id === "agg1")!.statics = { allDamageAggravatedVsClans: [m.clan ?? "Toreador"] };
      cframe(f.state)!.gunUses["gun1"] = 1;
      bothStrike(f.engine);
      if (hand.length) runTrace(f.engine, [["Alice", glaserPlay(f.engine)!]]);
      drain(f.engine);
      return f.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1");
    };
    const dmg = (evs: any[], agg: boolean): number =>
      evs.filter((e) => Boolean(e.aggravated) === agg).reduce((n, e) => n + e.amount, 0);
    const withGlaser = run(["Glaser Rounds"]);
    expect(dmg(withGlaser, true)).toBe(4);
    expect(dmg(withGlaser, false)).toBe(0);
    // Control: without Glaser the gun deals its own 2 aggravated.
    const without = run([]);
    expect(dmg(without, true)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Disengage (100554) / Death Seeker (100510): cancelling a card as it is played
// ---------------------------------------------------------------------------

/** Alice's V1 bleeds Bob, Bob's W blocks: a real combat at beforeRange. */
function combatFrom(state: GameState): VtesEngine {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 30; i++) {
    if (state.frames.some((f) => f.kind === "combat")) break;
    const dp = engine.decision();
    if (!dp) break;
    const want =
      dp.options.find((o) => o.id === "bleed:V1") ??
      dp.options.find((o) => o.id === "block:W") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, want.id]]);
  }
  return engine;
}

/** Bob's W plays `played`; returns the engine inside its as-played window. */
function asPlayed(
  canceller: string,
  played: string,
  tweak?: (state: GameState) => void,
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "cx", name: canceller });
  state.seats[1]!.hand.push({ id: "px", name: played });
  const w = find(state, "W");
  Object.assign(w, { disciplines: { ...w.disciplines, pot: "basic", ser: "basic" } });
  tweak?.(state);
  const engine = combatFrom(state);
  if (played === "Grasp of the Python") cframe(state)!.range = "close";
  expect(
    walkTo(engine, `play:${played}`, 14),
    `${played} was never offered to Bob`,
  ).toBe(true);
  runTrace(engine, [["Bob", ids(engine).find((i) => i.startsWith(`play:${played}`))!]]);
  return { state, engine };
}

describe("Disengage (100554) - cancel a grapple by burning 1 blood", () => {
  const cancelId = (engine: VtesEngine): string | undefined =>
    ids(engine).find((i) => i.startsWith("play:Disengage"));

  it("burns exactly 1 blood from the canceller and nothing is paid for the cancelled card", () => {
    const { state, engine } = asPlayed("Disengage", "Grasp of the Python", (s) => {
      find(s, "V1").blood = 3;
      find(s, "W").blood = 5;
    });
    const before = find(state, "V1").blood;
    // Grasp of the Python costs its player 1 blood; the control below
    // shows the cost is really charged when nobody cancels.
    // The cost is charged as the card is played (5 -> 4)...
    expect(find(state, "W").blood).toBe(4);
    expect(cancelId(engine)).toBeDefined();
    runTrace(engine, [["Alice", cancelId(engine)!]]);
    // Everyone else lets the cancellation stand.
    walkWhile(engine, () => find(state, "V1").blood !== before, 10);
    expect(find(state, "V1").blood).toBe(before - 1);
    // "(no cost is paid for that card)": the 1 blood is refunded, so the
    // blocker is not poorer for having played it.
    expect(find(state, "W").blood).toBe(5);
    // Control: the same play, nobody cancels - the blood cost is paid.
    const ctl = asPlayed("Disengage", "Grasp of the Python", (s) => {
      find(s, "V1").blood = 3;
      find(s, "W").blood = 5;
    });
    walkWhile(ctl.engine, () => ids(ctl.engine).includes("pass") && cframe(ctl.state)?.step !== "beforeRange", 12);
    expect(find(ctl.state, "W").blood).toBe(4);
  });

  it("ANK 20210226: cannot be played if the minion cannot afford to burn the blood (control: 1 blood is enough)", () => {
    const afford = asPlayed("Disengage", "Immortal Grapple");
    find(afford.state, "V1").blood = 1;
    expect(cancelId(afford.engine)).toBeDefined();
    const broke = asPlayed("Disengage", "Immortal Grapple");
    find(broke.state, "V1").blood = 0;
    expect(cancelId(broke.engine)).toBeUndefined();
  });

  // ANK 20210226 (burn is not reduced by cost-reducing effects): not
  // applicable - the burn is the printed constant bloodCost 1 of the
  // cancel mode; no effect in the engine reads it as a card cost.
});

describe("Death Seeker (100510) - ruling ids", () => {
  /** Alice's V1 (Protean + Potence) fights Bob's M, who holds Death Seeker. */
  function fight(alicePlays: string): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "basic", pot: "basic" }, blood: 6, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 20, strength: 1, clan: "Salubri antitribu" });
    state.seats[0]!.hand.push({ id: "a0", name: alicePlays });
    state.seats[1]!.hand.push({ id: "b0", name: "Death Seeker" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  const deathSeeker = (engine: VtesEngine): string | undefined =>
    ids(engine).find((i) => i.startsWith("play:Death Seeker"));

  it("LSJ 20100206: cancelling a strike card leaves the strike unchosen, so another strike is chosen", () => {
    const { state, engine } = fight("Body Flare");
    expect(walkTo(engine, "play:Body Flare")).toBe(true);
    const flare = ids(engine).find((i) => i.startsWith("play:Body Flare"))!;
    const mBefore = find(state, "M").blood;
    runTrace(engine, [["Alice", flare]]);
    expect(walkTo(engine, "play:Death Seeker", 6), "Death Seeker not offered in the as-played window").toBe(true);
    runTrace(engine, [["Bob", deathSeeker(engine)!]]);
    walkWhile(engine, () => ids(engine).some((i) => i.startsWith("strike:") || isGunStrike(i)) && engine.decision()?.seat === "Alice", 20);
    // The strike slot was never filled: Alice is asked to choose a strike again.
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.some((o) => o.id.startsWith("strike:"))).toBe(true);
    expect(cframe(state)?.strikes.acting ?? null).toBeNull();
    // The cancelled card dealt no damage: M paid only Death Seeker's 1 blood.
    expect(find(state, "M").blood).toBe(mBefore - 1);
  });

  it("ANK 20180910-2/3: cancels an end-of-round card (Disarm); it still counts as played that round", () => {
    const { state, engine } = fight("Disarm");
    const cf = cframe(state)!;
    cf.range = "close";
    cf.damageTakenThisRound = { acting: 0, opposing: 2 };
    expect(walkTo(engine, "play:Disarm")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Disarm"))!]]);
    expect(walkTo(engine, "play:Death Seeker", 6), "Death Seeker not offered against an end-of-round card").toBe(true);
    runTrace(engine, [["Bob", deathSeeker(engine)!]]);
    // Resolve the window (everyone passes) while the combat is still live.
    for (let i = 0; i < 4; i++) {
      const dp = engine.decision();
      if (!dp || !dp.options.some((o) => o.id === "pass")) break;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    expect(cframe(state)?.playedHistory?.some((h) => h.name === "Disarm" && h.minion === "V1"), "cancelled card still counts as played").toBe(true);
    expect(find(state, "M").inTorpor).toBe(false);
    expect(find(state, "M").attached.some((p) => p.card.name === "Disarm")).toBe(false);
  });
});

describe("Disengage (100554) - press, only usable to end combat", () => {
  function pressFight(alicePresses: boolean): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 20, strength: 1 });
    state.seats[1]!.hand.push({ id: "b0", name: "Disengage" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    cframe(state)!.presses = { acting: 1, opposing: 0 };
    expect(walkWhile(engine, (o) => o.includes("press:continue")), "no press window").toBe(true);
    runTrace(engine, [["Alice", alicePresses ? "press:continue" : "pass"]]);
    return { state, engine };
  }
  const disengage = (engine: VtesEngine): string | undefined =>
    ids(engine).find((i) => i.startsWith("play:Disengage"));

  it("is offered against a standing press to continue, and playing it ends the combat (control: no press standing, not offered)", () => {
    const a = pressFight(true);
    expect(a.engine.decision()?.seat).toBe("Bob");
    expect(disengage(a.engine), "Disengage not offered against a standing press").toBeDefined();
    expect(cframe(a.state)?.willContinue).toBe(true);
    runTrace(a.engine, [["Bob", disengage(a.engine)!]]);
    // The play passes through its as-played window first.
    walkWhile(a.engine, () => cframe(a.state)?.willContinue !== true, 6);
    expect(cframe(a.state)?.willContinue).not.toBe(true);
    const b = pressFight(false);
    expect(disengage(b.engine)).toBeUndefined();
  });
});
