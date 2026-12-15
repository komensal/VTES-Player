/**
 * Verification wave 310 — Obedient Flesh (3.2252), One With the Land
 * (3.2253 + 8659.102256, 8660.102256), Sculpt the Flesh (3.2257),
 * The Vozhd of Sofia (3.2264), G6 Tzimisce crypt Adrino/Angel/Branimira/
 * Clara/Marialena/Neserian/Prentis/Susie/Whisper (4.110...4.136),
 * Conceal (3.391 + 7325.100391), Elder Impersonation (3.617),
 * Forgotten Labyrinth (3.769), Malkavian Justicar (3.1154),
 * No Trace (3.1292), Old Friends (3.1318), Scouting Mission (3.1698),
 * Telepathic Vote Counting (3.1948 + 8463.101951, 8464.101951),
 * Threats (3.1975).
 * Test names begin with the ruling id they close where one exists;
 * "printed:" tests close the card item itself. Every number/clause was
 * break-checked (+1/-1 and clause deletions), recorded in
 * .claude/muse-report.md (not committed).
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, PermanentStatics } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth, vampireVotes } from "../../src/engine/index.ts";
import { buildHandlerRegistry, cardSpecs } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 800; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const lst = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids: lst });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? lst.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else if (dp.window === "combat.chooseStrike") pick = lst.find((id) => id.startsWith("strike:hand")) ?? lst.find((id) => id === "pass") ?? lst[0];
    else pick =
      lst.find((id) => id === "pass") ??
      lst.find((id) => id === "press:end") ??
      lst.find((id) => id.startsWith("strike:hand")) ??
      lst.find((id) => id === "end") ??
      lst[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, seat: string) => state.seats.find((s) => s.id === seat)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const costOf = (o: unknown): unknown =>
  o && typeof o === "object" && "cost" in o ? (o as { cost: unknown }).cost : undefined;
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const combatOf = (state: GameState) => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf : undefined;
};
const refOf = (state: GameState) => {
  const rf = state.frames.find((f) => f.kind === "referendum");
  return rf?.kind === "referendum" ? rf : undefined;
};
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function giveCrypt(m: MinionState, cryptName: string): MinionState {
  const e = handlers[cryptName]?.cryptEntry?.();
  if (!e) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: e.statics,
    tags: e.tags,
  });
  return m;
}
function resolveAction(engine: VtesEngine, state: GameState): void {
  drive(engine, state, [], () => !state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay"));
}
/** Alice's V1 (dom setup replaced by caller) in her effects window after announcing `act`. */
function toEffects(state: GameState, engine: VtesEngine, act = "bleed:V1"): void {
  drive(engine, state, [["Alice", act]], () => {
    const dp = engine.decision();
    return dp?.seat === "Alice" && dp.window === "action.effects";
  });
}
function modifierGame(opts: {
  disc: Record<string, "basic" | "superior">;
  clan?: string | null;
  blood?: number;
  cards: string[];
  tweak?: (s: GameState) => void;
  act?: string;
}) {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { disciplines: opts.disc, blood: opts.blood ?? 5, clan: opts.clan ?? v1.clan });
  opts.tweak?.(state);
  for (const [i, name] of opts.cards.entries()) seatOf(state, "Alice").hand.push({ id: `x${i}`, name });
  const engine = new VtesEngine(state, testRegistry);
  toEffects(state, engine, opts.act ?? "bleed:V1");
  return { state, engine, v1 };
}
function intoCombat(tweak: (s: GameState) => void = () => {}, stopWindow = "combat.beforeRange") {
  const state = threeSeatGame();
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () => engine.decision()?.window === stopWindow);
  return { state, engine };
}
function optOf(engine: VtesEngine, pred: (id: string) => boolean, what: string): string {
  const o = ids(engine).find(pred);
  if (!o) throw new Error(`no option ${what}: ${ids(engine).join(", ")}`);
  return o;
}
/** Pass the as-played cycle until `seat` is asked again in `window` (effects have landed). */
function settleTo(engine: VtesEngine, state: GameState, seat: string, window: string): void {
  drive(engine, state, [], () => {
    const dp = engine.decision();
    return dp?.seat === seat && dp.window === window;
  });
}
function walkTo(engine: VtesEngine, prefix: string, limit = 160): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return false;
}
/** An ally already in play, with its REAL self-entry statics (allyEntry). */
function allyInPlay(state: GameState, seat: string, id: string, name: string, life: number, strength: number): MinionState {
  const stats = testRegistry[name]?.allyEntry?.(null);
  const m = makeAlly(id, seat, life, { name, strength, bleedAmount: 0 });
  m.attached.push({
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: stats?.statics ?? {},
    tags: stats?.tags ?? [],
  });
  if (stats?.disciplines) m.disciplines = { ...stats.disciplines };
  seatOf(state, seat).minions.push(m);
  return m;
}

// ---------------------------------------------------------------------------
// Crypt metadata (9 G6 Tzimisce) + the bare five
// ---------------------------------------------------------------------------

describe("crypt metadata (Adrino ... Whisper, G6 Tzimisce)", () => {
  const cards = [
    [201664, "Adrino Manauara (G6)", 8, "baron", { pot: "basic", ani: "superior", dom: "superior", pro: "superior" }],
    [201665, "Ángel Guerrero (G6)", 7, "baron", { ani: "superior", dom: "superior", pro: "superior" }],
    [201667, "Branimira (G6)", 6, "baron", { dom: "basic", pre: "basic", pro: "basic", ani: "superior" }],
    [201669, "Clara Hjortshøj (G6)", 5, null, { ani: "basic", aus: "basic", dom: "basic", pro: "superior" }],
    [201677, "Marialena (G6)", 5, null, { ani: "basic", dom: "superior", pro: "superior" }],
    [201678, "Neserian (G6)", 6, null, { cel: "basic", pro: "basic", ani: "superior", dom: "superior" }],
    [201682, "Prentis Derby (G6)", 4, null, { ani: "basic", dom: "basic", pro: "basic" }],
    [201688, "Susie Kano (G6)", 3, null, { ani: "basic", dom: "basic" }],
    [201690, "Whisper (G6)", 5, null, { pro: "basic", ani: "superior", dom: "superior" }],
  ] as const;

  it("printed: imports the printed clan, capacity, Anarch sect, title and disciplines", () => {
    for (const [id, name, capacity, title, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan: "Tzimisce", capacity, sect: "anarch", title, disciplines, hasUnimplementedAbility: false });
    }
  });

  it("printed: the bare five (Angel/Clara/Prentis/Susie/Whisper) invent no ability and bleed for exactly 1", () => {
    for (const name of ["Ángel Guerrero (G6)", "Clara Hjortshøj (G6)", "Prentis Derby (G6)", "Susie Kano (G6)", "Whisper (G6)"]) {
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      const v = giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = afOf(state);
      if (!af) throw new Error("no action");
      expect(currentBleed(state, af), name).toBe(1);
      expect(v.blood).toBe(2); // a plain bleed costs no blood
      const seen = drive(engine, state, []);
      expect(seen.some((s) => s.ids.some((i) => i.startsWith(`ability:${name}`) || i.startsWith(`act:${name}`))), name).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Adrino — "1 press (mandatory) each combat, only usable to continue combat"
// Branimira — "While you have 9 or fewer pool, +1 intercept"
// Marialena — "If blocked, burns 1 blood before block resolution"
// Neserian — "no locations -1 bleed; 1+ locations +1 vote"
// ---------------------------------------------------------------------------

describe("Adrino Manauara (G6)", () => {
  it("printed: exactly 1 mandatory continue press — no pass at the first press, pass allowed at the second", () => {
    const state = threeSeatGame();
    const v = giveCrypt(find(state, "V1"), "Adrino Manauara (G6)");
    Object.assign(v, { blood: 10, capacity: 10, strength: 1 });
    Object.assign(find(state, "M"), { blood: 10, capacity: 10, strength: 1 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const cf = combatOf(state)!;
    expect(cf.mandatoryContinuePresses?.acting).toBe(1); // exactly the printed 1
    expect(walkTo(engine, "press:continue")).toBe(true);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.map((o) => o.id)).not.toContain("pass"); // mandatory: cannot end combat yet
    runTrace(engine, [["Alice", "press:continue"]]);
    expect(combatOf(state)?.mandatoryContinuePresses?.acting).toBe(0);
    // Walk to the NEXT press decision for Alice: credit spent, ending is legal, no second continue.
    const seen2: string[][] = [];
    for (let i = 0; i < 160 && combatOf(state); i++) {
      const d = engine.decision();
      if (!d) break;
      seen2.push(d.options.map((o) => o.id));
      if (d.seat === "Alice" && d.window.includes("press")) break;
      const pick = d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id.startsWith("strike:hand")) ?? d.options[0]!;
      runTrace(engine, [[d.seat, pick.id]]);
    }
    const dp2 = engine.decision()!;
    if (combatOf(state)) {
      expect(dp2.window.includes("press")).toBe(true);
      expect(dp2.options.map((o) => o.id)).not.toContain("press:continue");
    }
    expect(state.eventLog.filter((e) => e.type === "PressUsed" && e.seat === "Alice")).toHaveLength(1);
  });

  it("printed: a vampire WITHOUT Adrino's clause may end combat at the first press (positive control)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 10, capacity: 10, strength: 1 });
    Object.assign(find(state, "M"), { blood: 10, capacity: 10, strength: 1 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"]]);
    drive(engine, state, [], () => { const d = engine.decision(); return d?.seat === "Alice" && d.window.includes("press") === true; });
    const offered = ids(engine);
    expect(offered).toContain("pass"); // may simply decline to press / end
    expect(combatOf(state)?.mandatoryContinuePresses?.acting ?? 0).toBe(0);
  });
});

describe("Branimira (G6)", () => {
  function interceptAt(bobPool: number, tweak: (m: MinionState) => void = () => {}) {
    const state = threeSeatGame();
    const w = giveCrypt(find(state, "W"), "Branimira (G6)");
    tweak(w);
    seatOf(state, "Bob").pool = bobPool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    return currentIntercept(state, af.actionId, "W");
  }
  it("printed: exactly +1 intercept at 9 pool, nothing at 10 (the printed boundary)", () => {
    expect(interceptAt(9)).toBe(1);
    expect(interceptAt(10)).toBe(0);
  });
  it("printed: HER controller's pool is read, not the acting Methuselah's", () => {
    // Alice (acting) sits at the fixture's 10; Bob at 9 still gets the bonus.
    expect(interceptAt(9)).toBe(1);
  });
  it("printed: a locked (ready-region) Branimira still intercepts +1", () => {
    expect(interceptAt(9, (m) => { m.locked = true; })).toBe(1);
  });
});

describe("Marialena (G6)", () => {
  function game(block: boolean) {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Marialena (G6)");
    v1.blood = 4;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    drive(engine, state, block ? [["Bob", "block:M"]] : [], () => !afOf(state));
    return { state, v1 };
  }
  it("printed: blocked — burns exactly 1 blood (4 -> 3)", () => {
    const { state, v1 } = game(true);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
    // 4 - 1 toll - 1 (M's strength-1 hand strike) = 2: the toll is exactly 1.
    expect(v1.blood).toBe(2);
  });
  it("printed: unblocked — burns nothing", () => {
    const { state, v1 } = game(false);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1")).toBe(false);
    expect(v1.blood).toBe(4);
  });
});

describe("Neserian (G6)", () => {
  function game(locSeat: "Alice" | "Carol" | null) {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Neserian (G6)");
    if (locSeat) seatOf(state, locSeat).permanents.push(entry(`loc-${locSeat}`, "Art Museum", { controller: locSeat, owner: locSeat, tags: ["location"] }));
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, v1 };
  }
  it("printed: -1 bleed with no locations (bleeds for 0), 1 with her own location, 0 with another Methuselah's", () => {
    const bare = game(null);
    runTrace(bare.engine, [["Alice", "bleed:V1"]]);
    expect(currentBleed(bare.state, afOf(bare.state)!)).toBe(0);
    const own = game("Alice");
    runTrace(own.engine, [["Alice", "bleed:V1"]]);
    expect(currentBleed(own.state, afOf(own.state)!)).toBe(1);
    const foreign = game("Carol");
    runTrace(foreign.engine, [["Alice", "bleed:V1"]]);
    expect(currentBleed(foreign.state, afOf(foreign.state)!)).toBe(0);
  });
  it("printed: +1 vote while controlling 1+ locations, none without", () => {
    for (const [locSeat, want] of [[null, 0], ["Alice", 1], ["Carol", 0]] as const) {
      const { state, engine } = game(locSeat);
      seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" });
      drive(engine, state, [["Alice", "play:Anarchist Uprising"]], () => refOf(state) !== undefined);
      const rf = refOf(state)!;
      expect(vampireVotes(state, rf, find(state, "V1")).votes, String(locSeat)).toBe(want);
    }
  });
});

// ---------------------------------------------------------------------------
// Obedient Flesh — [dom][pro] modifier +1 stealth / allies -1 intercept;
// [DOM][PRO] combat before range: +1 strength, 1 maneuver, prevent 1,
// one per vampire per round. Cost 1.
// ---------------------------------------------------------------------------

describe("Obedient Flesh (102255)", () => {
  it("printed: basic gives exactly +1 stealth and -1 ally intercept for exactly 1 blood, needing BOTH disciplines", () => {
    const { state, engine, v1 } = modifierGame({
      disc: { dom: "basic", pro: "basic" }, cards: ["Obedient Flesh"],
      tweak: (s) => { s.seats[1]!.minions.push(makeAlly("A", "Bob", 3)); },
    });
    const opt = optOf(engine, (i) => i.startsWith("play:Obedient Flesh:basic"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt]]);
    settleTo(engine, state, "Alice", "action.effects");
    expect(v1.blood).toBe(4); // exactly 1
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1); // bleed base 0 + exactly 1
    const ev = state.eventLog.filter((e) => e.type === "ActionInterceptModified");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ delta: -1, appliesTo: "ally" });
    // Neither discipline alone suffices (printed [dom][pro]).
    for (const disc of [{ dom: "basic" }, { pro: "basic" }] as const) {
      const g = modifierGame({ disc, cards: ["Obedient Flesh"] });
      expect(ids(g.engine).some((i) => i.startsWith("play:Obedient Flesh")), JSON.stringify(disc)).toBe(false);
    }
  });

  it("printed: superior combat — +1 strength (exactly 2 damage), 1 maneuver credit, exactly 1 prevented, 1 blood", () => {
    const { state, engine } = intoCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { dom: "superior", pro: "superior" }, blood: 6, capacity: 8, strength: 1 });
      Object.assign(find(s, "M"), { blood: 6, capacity: 8, strength: 1 });
      seatOf(s, "Alice").hand.push({ id: "of1", name: "Obedient Flesh" }, { id: "of2", name: "Obedient Flesh" });
    });
    // Before range: superior offered; basic (the modifier mode) is not a combat play.
    const sup = optOf(engine, (i) => i.startsWith("play:Obedient Flesh:superior"), "superior");
    expect(costOf(engine.decision()!.options.find((o) => o.id === sup))).toMatchObject({ blood: 1 });
    expect(ids(engine).some((i) => i.startsWith("play:Obedient Flesh:basic"))).toBe(false);
    runTrace(engine, [["Alice", sup]]);
    expect(find(state, "V1").blood).toBe(5); // exactly the 1 printed blood
    // One per vampire per round: the second copy is never offered again this round.
    const seen = drive(engine, state, [], () => engine.decision()?.window === "combat.range");
    expect(seen.flatMap((s) => s.ids).some((i) => i.startsWith("play:Obedient Flesh"))).toBe(false);
    expect(ids(engine)).toContain("maneuver:credit"); // the printed 1 maneuver (declined: using it would flip range to long)
    // Exactly ONE maneuver credit and ONE prevention credit were granted (not two):
    const cfNow = combatOf(state)!;
    expect(cfNow.maneuverCredits.acting).toBe(1);
    expect(cfNow.preventCreditsRound?.acting).toHaveLength(1);
    drive(engine, state, [["Alice", "strike:hand"], ["Bob", "strike:hand"], ["Alice", "prevent:credit"]], () =>
      engine.decision()?.window.includes("press") === true || !combatOf(state));
    drive(engine, state, [], () => !combatOf(state));
    // +1 strength: strength-1 hand strike deals exactly 2.
    const toM = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(toM).toHaveLength(1);
    expect(toM[0]).toMatchObject({ amount: 2 });
    // Prevent 1: M's strength-1 strike is entirely prevented (1), nothing lands on V1.
    const prev = state.eventLog.filter((e) => e.type === "DamagePrevented" && e.minion === "V1");
    expect(prev).toHaveLength(1);
    expect(prev[0]).toMatchObject({ amount: 1 });
    expect(find(state, "V1").blood).toBe(5); // cost only: the prevented point never landed or mended
    expect(find(state, "M").blood).toBe(4); // 6 - exactly 2
  });

  it("printed: the combat mode is only usable before range is determined", () => {
    const { state, engine } = intoCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { dom: "superior", pro: "superior" }, blood: 6 });
      seatOf(s, "Alice").hand.push({ id: "of1", name: "Obedient Flesh" });
    });
    expect(ids(engine).some((i) => i.startsWith("play:Obedient Flesh:superior"))).toBe(true); // control: offered before range
    drive(engine, state, [], () => engine.decision()?.window === "combat.chooseStrike");
    expect(ids(engine).some((i) => i.startsWith("play:Obedient Flesh"))).toBe(false);
    void state;
  });
});

// ---------------------------------------------------------------------------
// One With the Land — [pro] +2 intercept directed at you (Tzimisce, 0);
// [PRO] locked only: unlock and block, first round no strikes.
// ---------------------------------------------------------------------------

describe("One With the Land (102256)", () => {
  /** M (Bob's) is set up; Alice acts. With `stealth1`, V1 carries a +1
   *  stealth static so the p.26 intercept-needed gate opens once M blocks. */
  function setup(opts: { clan?: string; disc?: Record<string, "basic" | "superior">; locked?: boolean; stealth1?: boolean }) {
    const state = threeSeatGame();
    const m = find(state, "M");
    Object.assign(m, { disciplines: opts.disc ?? { pro: "basic" }, clan: opts.clan ?? "Tzimisce", locked: opts.locked ?? false, blood: 4 });
    if (opts.stealth1) find(state, "V1").attached.push(entry("st", "test stealth", { statics: { stealth: 1 } }));
    seatOf(state, "Bob").hand.push({ id: "owl", name: "One With the Land" });
    return { state, engine: new VtesEngine(state, testRegistry), m };
  }
  /** Drive until Bob is offered the basic OWL (M is the blocker, stealth > intercept). */
  function toBasicOffer(g: ReturnType<typeof setup>, act = "bleed:V1") {
    drive(g.engine, g.state, [["Alice", act], ["Bob", "block:M"]], () =>
      ids(g.engine).some((i) => i.startsWith("play:One With the Land:basic:M")));
    return g;
  }

  it("printed: basic gives exactly +2 intercept for 0 blood once M is blocking a directed action", () => {
    const g = toBasicOffer(setup({ stealth1: true }));
    const { state, engine, m } = g;
    const opt = optOf(engine, (i) => i.startsWith("play:One With the Land:basic:M"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(currentIntercept(state, af.actionId, "M")).toBe(0);
    runTrace(engine, [["Bob", opt]]);
    expect(m.blood).toBe(4); // zero cost, paid (not) at announcement
    expect(seatOf(state, "Bob").pool).toBe(10);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionInterceptModified"));
    expect(currentIntercept(state, afOf(state)?.actionId ?? af.actionId, "M")).toBe(2);
    // Intercept 2 > stealth 1: the block now succeeds and combat begins.
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "CombatBegan") || !engine.decision());
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("printed: 'directed at you' — on Alice's undirected hunt the basic mode is not offered even mid-block", () => {
    const g = setup({ stealth1: true });
    // Step the whole hunt (bounded) recording whether OWL basic is EVER offered;
    // the positive bleed control (toBasicOffer) proves the same fixture offers it there.
    let offered = false;
    const queue: Array<[string, string]> = [["Alice", "hunt:V1"], ["Bob", "block:M"]];
    let started = false;
    for (let i = 0; i < 80; i++) {
      if (afOf(g.state)) started = true;
      if (started && !afOf(g.state)) break;
      const dp = g.engine.decision();
      if (!dp) break;
      if (ids(g.engine).some((id) => id.startsWith("play:One With the Land"))) offered = true;
      const head = queue[0];
      let pick = head && head[0] === dp.seat ? dp.options.find((o) => o.id.startsWith(head[1])) : undefined;
      if (pick) queue.shift();
      else pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!;
      g.engine.choose(pick.id);
    }
    expect(offered).toBe(false);
  });

  it("printed: a non-Tzimisce with [pro] gets no mode (positive control beside)", () => {
    const wrong = setup({ clan: "Brujah", stealth1: true });
    // Watch the whole bleed/block-attempt cycle: OWL is never offered to Brujah M.
    let offered = false;
    const queue: Array<[string, string]> = [["Alice", "bleed:V1"], ["Bob", "block:M"]];
    let started = false;
    for (let i = 0; i < 80; i++) {
      if (afOf(wrong.state)) started = true;
      if (started && !afOf(wrong.state)) break;
      const dp = wrong.engine.decision();
      if (!dp) break;
      if (ids(wrong.engine).some((id) => id.startsWith("play:One With the Land"))) offered = true;
      const head = queue[0];
      let pick = head && head[0] === dp.seat ? dp.options.find((o) => o.id.startsWith(head[1])) : undefined;
      if (pick) queue.shift();
      else pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!;
      wrong.engine.choose(pick.id);
    }
    expect(offered).toBe(false);
    const right = toBasicOffer(setup({ stealth1: true }));
    expect(ids(right.engine).some((i) => i.startsWith("play:One With the Land:basic:M"))).toBe(true);
  });

  it("printed: superior is locked-only — an unlocked vampire gets basic but not superior", () => {
    const g = toBasicOffer(setup({ disc: { pro: "superior" }, locked: false, stealth1: true }));
    expect(ids(g.engine).some((i) => i.startsWith("play:One With the Land:basic:M"))).toBe(true);
    expect(ids(g.engine).some((i) => i.startsWith("play:One With the Land:superior"))).toBe(false);
  });

  it("printed: superior unlocks the locked vampire and forces the block; neither strikes in round 1, both may in round 2", () => {
    const g = setup({ disc: { pro: "superior" }, locked: true });
    const { state, engine, m } = g;
    // Both combatants carry a press credit so round 2 is reachable.
    find(state, "V1").attached.push(entry("pp1", "test press", { statics: { pressPerCombat: 1 } }));
    m.attached.push(entry("pp2", "test press", { statics: { pressPerCombat: 1 } }));
    drive(engine, state, [["Alice", "bleed:V1"]], () => ids(engine).some((i) => i.startsWith("play:One With the Land:superior:M")));
    const opt = optOf(engine, (i) => i.startsWith("play:One With the Land:superior:M"), "superior");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [["Bob", opt]]);
    drive(engine, state, [], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.window.includes("press") === true;
    });
    // The previously-locked M is in combat: the unlock-and-block happened.
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StrikeChosen")).toBe(false); // round 1 suppressed
    drive(engine, state, [["Alice", "press:continue"]], () => engine.decision()?.window === "combat.chooseStrike");
    expect(ids(engine).some((i) => i.startsWith("strike:"))).toBe(true); // round 2 strikes legal
    expect(m.blood).toBe(4);
  });

  /** OWL superior forced block in play; `lead` arms the acting vampire. */
  function owlCombat(lead: (s: GameState) => void) {
    const g = setup({ disc: { pro: "superior" }, locked: true });
    const { state, engine, m } = g;
    Object.assign(find(state, "V1"), { blood: 6, capacity: 8, strength: 1 });
    Object.assign(m, { blood: 6, capacity: 8, strength: 1 });
    find(state, "V1").attached.push(entry("pp1", "test press", { statics: { pressPerCombat: 1 } }));
    m.attached.push(entry("pp2", "test press", { statics: { pressPerCombat: 1 } }));
    lead(state);
    drive(engine, state, [["Alice", "bleed:V1"]], () => ids(engine).some((i) => i.startsWith("play:One With the Land:superior:M")));
    runTrace(engine, [["Bob", optOf(engine, (i) => i.startsWith("play:One With the Land:superior:M"), "owl sup")]]);
    return { state, engine, m };
  }
  const strikesChosen = (s: GameState) => s.eventLog.filter((e) => e.type === "StrikeChosen").length;
  const combatsBegan = (s: GameState) => s.eventLog.filter((e) => e.type === "CombatBegan").length;

  it("8659.102256: the restriction does not carry to a follow-up combat (Psyche! superior queues one — strikes are legal there)", () => {
    const { state, engine } = owlCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { cel: "superior" } });
      seatOf(s, "Alice").hand.push({ id: "psy", name: "Psyche!" });
    });
    drive(engine, state, [["Alice", "press:continue"]], () => ids(engine).some((i) => i.startsWith("play:Psyche!:superior")));
    expect(strikesChosen(state)).toBe(2); // round 1 suppressed (0), round 2 both struck
    const psy = optOf(engine, (i) => i.startsWith("play:Psyche!:superior"), "psyche sup");
    expect(costOf(engine.decision()!.options.find((o) => o.id === psy))).toMatchObject({ blood: 0 });
    runTrace(engine, [["Alice", psy]]);
    drive(engine, state, [], () => combatsBegan(state) >= 2 && engine.decision()?.window === "combat.chooseStrike");
    expect(combatsBegan(state)).toBe(2);
    // The follow-up combat's first round: strikes are NOT suppressed.
    expect(ids(engine).some((i) => i.startsWith("strike:"))).toBe(true);
  });

  it("8660.102256: the restriction applies again on a SECOND block on the same action (after Form of Mist)", () => {
    const { state, engine } = owlCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { pro: "superior" } });
      seatOf(s, "Alice").hand.push({ id: "fom", name: "Form of Mist" });
      find(s, "W").attached.push(entry("int2", "test intercept", { statics: { intercept: 2 } }));
    });
    drive(engine, state, [["Alice", "press:continue"]], () => ids(engine).some((i) => i.startsWith("play:Form of Mist:superior")));
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Form of Mist:superior"), "form superior")]]);
    // Combat ends, action continues unblocked; Bob blocks again with W (M is locked).
    drive(engine, state, [["Bob", "block:W"]], () => combatsBegan(state) >= 2);
    expect(state.eventLog.filter((e) => e.type === "BlockSucceeded")).toHaveLength(2);
    const strikesAfterFirstCombat = strikesChosen(state);
    expect(strikesAfterFirstCombat).toBe(2); // Form of Mist + M's hand strike, round 2 of combat 1
    drive(engine, state, [], () => engine.decision()?.window.includes("press") === true);
    // Round 1 of the second combat: suppressed again — no new strikes chosen.
    expect(strikesChosen(state)).toBe(strikesAfterFirstCombat);
    expect(find(state, "V1").blood).toBe(5); // 6 - 1 Form of Mist continue cost, no damage taken
  });
});

// ---------------------------------------------------------------------------
// Sculpt the Flesh — [pro] aggravated hand strike; [PRO] hand strike +1
// and attach, unlock burn 1, burnable as +1 stealth. Tzimisce, cost 0.
// ---------------------------------------------------------------------------

describe("Sculpt the Flesh (102260)", () => {
  function combat(lead: (s: GameState) => void) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, clan: "Tzimisce", blood: 6, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "sc1", name: "Sculpt the Flesh" });
    lead(state);
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () => engine.decision()?.window === "combat.chooseStrike");
    return { state, engine };
  }

  it("printed: basic is a hand strike of exactly strength 1, aggravated, and attaches nothing", () => {
    const { state, engine } = combat(() => {});
    const opt = optOf(engine, (i) => i.startsWith("play:Sculpt the Flesh:basic"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0 });
    runTrace(engine, [["Alice", opt]]);
    drive(engine, state, [["Bob", "strike:hand"]], () => engine.decision()?.window.includes("press") === true || !combatOf(state));
    const toM = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(toM).toHaveLength(1);
    expect(toM[0]).toMatchObject({ amount: 1, aggravated: true });
    expect(find(state, "M").attached.some((p) => p.card.name === "Sculpt the Flesh")).toBe(false);
  });

  it("printed: superior deals strength+1 (exactly 2), attaches to the opposing minion under Alice's control", () => {
    const { state, engine } = combat(() => {});
    const opt = optOf(engine, (i) => i.startsWith("play:Sculpt the Flesh:superior"), "superior");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0 });
    runTrace(engine, [["Alice", opt]]);
    drive(engine, state, [["Bob", "strike:hand"]], () => engine.decision()?.window.includes("press") === true || !combatOf(state));
    const toM = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(toM).toHaveLength(1);
    expect(toM[0]).toMatchObject({ amount: 2 });
    const e = find(state, "M").attached.find((p) => p.card.name === "Sculpt the Flesh");
    expect(e).toBeDefined();
    expect(e!.controller).toBe("Alice"); // Alice's card, on Bob's vampire (p. 16)
    // 6 - 1 (M's hand strike lands) = 5: the card itself costs no blood.
    expect(find(state, "V1").blood).toBe(5);
  });

  it("printed: a non-Tzimisce with [pro] gets neither mode (positive control beside)", () => {
    const wrong = combat((s) => { find(s, "V1").clan = "Brujah"; });
    expect(ids(wrong.engine).some((i) => i.startsWith("play:Sculpt the Flesh"))).toBe(false);
    const right = combat(() => {});
    expect(ids(right.engine).some((i) => i.startsWith("play:Sculpt the Flesh:superior"))).toBe(true);
  });

  it("printed: superior attach burns the bearer's controller 1 on unlock, and any minion may burn it as a +1 stealth action", () => {
    const { state, engine } = combat(() => {});
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Sculpt the Flesh:superior"), "superior")]]);
    drive(engine, state, [["Bob", "strike:hand"]], () => !combatOf(state));
    expect(find(state, "M").attached.some((p) => p.card.name === "Sculpt the Flesh")).toBe(true);
    expect(find(state, "M").blood).toBe(4); // 6 - 2 damage
    const combatEndAt = state.eventLog.findIndex((e) => e.type === "CombatEnded");
    // Step through Alice's turn end and Bob's unlock/master phases (pass/withdraw
    // only) until Bob's minion phase.
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp || (dp.seat === "Bob" && dp.window === "turn.minion")) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id === "withdraw") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    // During Bob's unlock the attached minion burned exactly 1 blood.
    expect(state.eventLog.slice(combatEndAt).some((e) => e.type === "BloodBurned" && e.minion === "M" && e.amount === 1)).toBe(true);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "M").attached.some((p) => p.card.name === "Sculpt the Flesh")).toBe(true); // the toll does not burn the card
    // Bob's minion phase: burning Sculpt is offered as a +1 stealth action (here to W).
    const burn = optOf(engine, (i) => i.startsWith("act:Sculpt the Flesh:") && i.includes(":burn:W"), "burn sculpt");
    runTrace(engine, [["Bob", burn]]);
    settleTo(engine, state, "Bob", "action.effects");
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(1); // exactly the printed +1
    expect(find(state, "W").locked).toBe(true); // the acting minion locks
    resolveAction(engine, state);
    expect(find(state, "M").attached.some((p) => p.card.name === "Sculpt the Flesh")).toBe(false); // burned
    expect(find(state, "M").blood).toBe(3); // no further toll
  });
});

// ---------------------------------------------------------------------------
// The Vozhd of Sofia — unique ghoul 5 life, 3R strike 3 damage, rush a
// minion, enter-play burn, unlock discard-for-life 2. Pool 3, Tzimisce.
// (Generic skeleton covered in vozhd-allies.test.ts; the Sofia-specific
// numbers/clauses are pinned here.)
// ---------------------------------------------------------------------------

describe("The Vozhd of Sofia (102267)", () => {
  function game() {
    const state = threeSeatGame();
    find(state, "V1").clan = "Tzimisce";
    seatOf(state, "Alice").hand.push({ id: "vz", name: "The Vozhd of Sofia" });
    const spare = makeAlly("SPARE", "Alice", 2);
    spare.attached.push(entry("sp1", "Political Ally"));
    seatOf(state, "Alice").minions.push(spare);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: 5 life, strength 3, bleed 0, pool cost exactly 3, ghoul tag", () => {
    const { state, engine } = game();
    const opt = optOf(engine, (i) => i.startsWith("play:The Vozhd of Sofia:basic:V1:SPARE"), "play");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ pool: 3 });
    runTrace(engine, [["Alice", opt]]);
    drive(engine, state, [], () => !state.frames.some((f) => f.kind === "cardPlay" || f.kind === "action"));
    const vz = find(state, "vz");
    expect(vz.kind).toBe("ally");
    expect(vz.blood).toBe(5); // 5 life
    expect(vz.strength).toBe(3);
    expect(vz.bleedAmount).toBe(0);
    const own = vz.attached.find((p) => p.card.id === "vz");
    expect(own?.tags).toContain("ghoul");
    expect(seatOf(state, "Alice").pool).toBe(7); // 10 - exactly 3
  });

  it("printed: wrong clan gets no recruit option (positive control beside)", () => {
    const right = game();
    expect(ids(right.engine).some((i) => i.startsWith("play:The Vozhd of Sofia"))).toBe(true);
    const wrongState = threeSeatGame();
    find(wrongState, "V1").clan = "Brujah";
    seatOf(wrongState, "Alice").hand.push({ id: "vz", name: "The Vozhd of Sofia" });
    seatOf(wrongState, "Alice").minions.push(makeAlly("SPARE", "Alice", 2));
    const wrongEngine = new VtesEngine(wrongState, testRegistry);
    expect(ids(wrongEngine).some((i) => i.startsWith("play:The Vozhd of Sofia"))).toBe(false);
  });

  it("printed: its strike deals exactly 3 ranged damage (not its strength 3 by hand)", () => {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VZ", "The Vozhd of Sofia", 5, 3);
    Object.assign(find(state, "W"), { blood: 6, capacity: 8, strength: 1 });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "act:The Vozhd of Sofia:VZ:W"]], () => ids(engine).some((i) => i.startsWith("ability:The Vozhd of Sofia:VZ:strike")));
    runTrace(engine, [["Alice", "ability:The Vozhd of Sofia:VZ:strike"]]);
    const cf = combatOf(state)!;
    const side = cf.acting === "VZ" ? cf.strikes.acting : cf.strikes.opposing;
    expect(side).toMatchObject({ damage: 3, ranged: true });
    // And it lands for exactly 3 (a hand strike at long range would deal 0):
    drive(engine, state, [], () => engine.decision()?.window.includes("press") === true || !combatOf(state));
    drive(engine, state, [], () => !combatOf(state));
    const toW = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "W");
    expect(toW).toHaveLength(1);
    expect(toW[0]).toMatchObject({ amount: 3 });
    expect(find(state, "W").blood).toBe(3); // 6 - exactly 3
  });

  it("printed: rush reaches a MINION (Bob's ally), unlike the vampire-only Vozhd", () => {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VZ", "The Vozhd of Sofia", 5, 3);
    seatOf(state, "Bob").minions.push(makeAlly("BALLY", "Bob", 2));
    const engine = new VtesEngine(state, testRegistry);
    const offered = ids(engine).filter((i) => i.includes("VZ"));
    expect(offered.some((i) => i.includes("BALLY"))).toBe(true);
    expect(offered.some((i) => i.includes(":W"))).toBe(true);
  });

  it("printed: unlock-phase discard of an ally OR retainer card adds exactly 2 life; a plain action card is no cost", () => {
    const mk = (handName: string) => {
      const state = threeSeatGame();
      const vz = allyInPlay(state, "Alice", "VZ", "The Vozhd of Sofia", 5, 3);
      vz.blood = 1;
      seatOf(state, "Alice").hand.push({ id: "hc", name: handName });
      seatOf(state, "Alice").library.push({ id: "lib", name: "Conditioning" });
      const tf = state.frames[0]!;
      if (tf.kind === "turn") { tf.phase = "unlock"; tf.unlockDone = true; tf.unlockAbilitiesDone = false; }
      return { state, engine: new VtesEngine(state, testRegistry), vz };
    };
    const ally = mk("Political Ally");
    expect(ids(ally.engine)).toContain("ability:The Vozhd of Sofia:VZ:life:hc");
    runTrace(ally.engine, [["Alice", "ability:The Vozhd of Sofia:VZ:life:hc"]]);
    expect(ally.vz.blood).toBe(3); // 1 + exactly 2
    const plain = mk("Conditioning");
    expect(ids(plain.engine).some((i) => i.includes(":life:"))).toBe(false);
    expect(plain.vz.blood).toBe(1);
    // A RETAINER card works as the discard too (printed "ally or retainer card").
    const ret = mk("Blood Doll");
    expect(ids(ret.engine)).toContain("ability:The Vozhd of Sofia:VZ:life:hc");
    runTrace(ret.engine, [["Alice", "ability:The Vozhd of Sofia:VZ:life:hc"]]);
    expect(ret.vz.blood).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Conceal — [obf] burn equipment, [OBF] burn location, 0 cost, directed.
// ---------------------------------------------------------------------------

describe("Conceal (100391)", () => {
  function game(disc: Record<string, "basic" | "superior">, tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "cc", name: "Conceal" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function equipOn(w: MinionState, id: string, name: string, over: Partial<PermanentInPlay> = {}) {
    w.attached.push(entry(id, name, { controller: w.controller, owner: w.controller, tags: ["equipment"], ...over }));
  }

  /** Play `opt`, walk the explicit cycles to the block decision, assert it belongs to
   *  `blockSeat` alone, decline it, and resolve. */
  function playDirected(state: GameState, engine: VtesEngine, opt: string, blockSeat: string) {
    drive(engine, state, [["Alice", opt]], () => ids(engine).some((i) => i.startsWith("block:")));
    const dp = engine.decision()!;
    expect(dp.seat).toBe(blockSeat);
    expect(dp.options.some((o) => o.id.startsWith("block:"))).toBe(true);
    runTrace(engine, [[blockSeat, "pass"]]);
    const dp2 = engine.decision();
    if (dp2 && dp2.seat !== "Alice") expect(dp2.options.some((o) => o.id.startsWith("block:"))).toBe(false);
  }

  it("7325.100391: [obf] burns an equipment, directed at its CONTROLLER (Carol) — not its bearer (Bob's W), not its owner (Alice)", () => {
    const { state, engine } = game({ obf: "basic" }, (s) => {
      equipOn(find(s, "W"), "eq1", ".44 Magnum", { owner: "Alice", controller: "Carol" });
      s.seats[1]!.permanents.push(entry("loc1", "Alamut", { controller: "Bob", owner: "Bob", tags: ["location"] }));
    });
    const offered = ids(engine);
    expect(offered.some((i) => i.startsWith("play:Conceal:basic:V1:eq1"))).toBe(true);
    // Basic burns equipment only: Bob's location is not a basic target.
    expect(offered.some((i) => i.startsWith("play:Conceal:basic:V1:loc1"))).toBe(false);
    const opt = optOf(engine, (i) => i.startsWith("play:Conceal:basic:V1:eq1"), "conceal equipment");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    playDirected(state, engine, opt, "Carol");
    resolveAction(engine, state);
    expect(find(state, "W").attached.some((p) => p.card.id === "eq1")).toBe(false); // burned
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "eq1")).toBe(true); // in its OWNER's ash heap: burned, not stolen/transferred
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "loc1")).toBe(true); // location untouched
    expect(find(state, "V1").locked).toBe(true); // the directed action locked her
    expect(find(state, "V1").blood).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("7325.100391: [OBF] burns a location (not equipment), directed at its controller Bob", () => {
    const { state, engine } = game({ obf: "superior" }, (s) => {
      equipOn(find(s, "W"), "eq1", ".44 Magnum");
      s.seats[1]!.permanents.push(entry("loc1", "Alamut", { controller: "Bob", owner: "Bob", tags: ["location"] }));
    });
    const offered = ids(engine);
    expect(offered.some((i) => i.startsWith("play:Conceal:superior:V1:loc1"))).toBe(true);
    expect(offered.some((i) => i.startsWith("play:Conceal:superior:V1:eq1"))).toBe(false);
    const opt = optOf(engine, (i) => i.startsWith("play:Conceal:superior:V1:loc1"), "conceal location");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    playDirected(state, engine, opt, "Bob");
    resolveAction(engine, state);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "loc1")).toBe(false);
    expect(find(state, "W").attached.some((p) => p.card.id === "eq1")).toBe(true);
    expect(find(state, "V1").blood).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: no [obf] — no Conceal option (positive control beside)", () => {
    const none = game({});
    expect(ids(none.engine).some((i) => i.startsWith("play:Conceal"))).toBe(false);
    const some = game({ obf: "basic" }, (s) => equipOn(find(s, "W"), "eq1", ".44 Magnum"));
    expect(ids(some.engine).some((i) => i.startsWith("play:Conceal:basic"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Elder Impersonation — [obf] +1 stealth; [OBF] fail block, bar re-block. 1.
// ---------------------------------------------------------------------------

describe("Elder Impersonation (100617)", () => {
  it("printed: basic gives exactly +1 stealth for exactly 1 blood (played against M's live block attempt)", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { disciplines: { obf: "basic" }, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "ei", name: "Elder Impersonation" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
    const opt = optOf(engine, (i) => i.startsWith("play:Elder Impersonation:basic"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    expect(ids(engine).some((i) => i.includes(":superior:"))).toBe(false); // no superior discipline
    runTrace(engine, [["Alice", opt]]);
    drive(engine, state, [], () => engine.decision()?.seat === "Alice" && engine.decision()!.options.some((o) => o.id.startsWith("play:Elder Impersonation")) === false && state.eventLog.some((e) => e.type === "StealthModified"));
    expect(v1.blood).toBe(4);
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(1); // bleed base 0 + exactly 1
  });

  it("printed: superior is not offered before a block attempt, and fails the attempt when one is underway", () => {
    const early = threeSeatGame();
    Object.assign(find(early, "V1"), { disciplines: { obf: "superior" }, blood: 5 });
    seatOf(early, "Alice").hand.push({ id: "ei", name: "Elder Impersonation" });
    const earlyEngine = new VtesEngine(early, testRegistry);
    runTrace(earlyEngine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ]);
    // State A, playing seat first: no block attempt is underway yet.
    expect(ids(earlyEngine).some((i) => i.includes("Elder Impersonation:superior"))).toBe(false);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "superior" }, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "ei", name: "Elder Impersonation" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () =>
      engine.decision()?.options.some((o) => o.id.startsWith("play:Elder Impersonation:superior")) === true);
    const opt = optOf(engine, (i) => i.startsWith("play:Elder Impersonation:superior"), "superior");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt]]);
    expect(find(state, "V1").blood).toBe(4);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // block attempt cycle
      ["Alice", "pass"], // impulse returns to acting seat first
    ]);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "block:M")).toBe(false); // barred from this action again
    expect(dp.options.some((o) => o.id === "block:W")).toBe(true); // but Bob may try another vampire
    expect(find(state, "M").locked).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Forgotten Labyrinth — not usable during bleed; [obf] +2, [OBF] +3. Cost 1.
// ---------------------------------------------------------------------------

describe("Forgotten Labyrinth (100769)", () => {
  it("printed: +2 at basic and exactly +3 at superior on a hunt (base stealth 1), 1 blood each", () => {
    for (const [disc, mode, want] of [[{ obf: "basic" }, "basic", 3], [{ obf: "superior" }, "superior", 4]] as const) {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      Object.assign(v1, { disciplines: disc, blood: 5 });
      // M carries intercept 1 so the hunt's stealth is genuinely threatened.
      find(state, "M").attached.push(entry("int1", "test intercept", { statics: { intercept: 1 } }));
      seatOf(state, "Alice").hand.push({ id: "fl", name: "Forgotten Labyrinth" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "hunt:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
        ["Alice", "pass"],
        ["Bob", "block:M"],
      ]);
      const opt = optOf(engine, (i) => i.startsWith(`play:Forgotten Labyrinth:${mode}`), "labyrinth");
      expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
      const afId = afOf(state)!.actionId;
      expect(currentStealth(state, afId)).toBe(1); // hunt base
      runTrace(engine, [["Alice", opt]]);
      const stealthEvents = state.eventLog.filter((e) => e.type === "StealthModified").length;
      drive(engine, state, [], () => state.eventLog.filter((e) => e.type === "StealthModified").length > stealthEvents);
      expect(currentStealth(state, afId)).toBe(want);
      expect(v1.blood).toBe(4);
    }
  });
  it("printed: not usable during a bleed action at either level (positive control: the hunt above)", () => {
    for (const disc of [{ obf: "basic" }, { obf: "superior" }] as const) {
      // At M's LIVE block attempt on a bleed — the window where another
      // stealth modifier WOULD be offered (the p.26 needed gate is open:
      // stealth 0 <= intercept 0), so only the printed clause bars it.
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: disc, blood: 5 });
      seatOf(state, "Alice").hand.push({ id: "fl", name: "Forgotten Labyrinth" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
        ["Alice", "pass"],
        ["Bob", "block:M"],
      ]);
      expect(ids(engine).some((i) => i.startsWith("play:Forgotten Labyrinth"))).toBe(false);
    }
    const noDisc = modifierGame({ disc: {}, cards: ["Forgotten Labyrinth"], act: "hunt:V1" });
    expect(ids(noDisc.engine).some((i) => i.startsWith("play:Forgotten Labyrinth"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Malkavian Justicar — title political action; ready Camarilla Malkavian;
// each Malkavian +1 vote in this referendum. Unique, 0 cost.
// ---------------------------------------------------------------------------

describe("Malkavian Justicar (101154)", () => {
  function game(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Malkavian", sect: "camarilla", capacity: 6 });
    seatOf(state, "Alice").hand.push({ id: "mj", name: "Malkavian Justicar" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Malkavian Justicar"]], () => ids(engine).some((i) => i.startsWith("terms:")));
    return { state, engine };
  }
  it("printed: spec is unique (the card contest reads it)", () => {
    const s = cardSpecs.find((x) => x.name === "Malkavian Justicar")!;
    expect(s.unique).toBe(true);
    expect(s.bloodCost).toBe(0);
  });
  it("printed: only a ready CAMARILLA Malkavian is chosen — Sabbat, torpor and wrong-clan are not offered", () => {
    const { engine } = game((s) => {
      Object.assign(find(s, "W"), { clan: "Malkavian", sect: "sabbat" }); // Sabbat: no
      // Torpor is outside the ready region ("ready" in VTES includes locked
      // vampires, so torpor is the correct negative here).
      Object.assign(find(s, "M"), { clan: "Malkavian", sect: "camarilla", locked: true, inTorpor: true }); // torpor: no
      Object.assign(find(s, "N"), { clan: "Brujah", sect: "camarilla" }); // wrong clan: no
    });
    const offered = ids(engine).filter((i) => i.startsWith("terms:"));
    expect(offered).toEqual(["terms:V1"]);
  });
  it("printed: the title lands on the CHOSEN vampire (even another seat's) when the referendum passes, costing 0", () => {
    const { state, engine } = game((s) => {
      Object.assign(find(s, "V1"), { clan: "Brujah" }); // V1 may call but not be chosen
      Object.assign(find(s, "W"), { clan: "Malkavian", sect: "camarilla" });
    });
    runTrace(engine, [["Alice", "terms:W"]]);
    expect(find(state, "V1").blood).toBe(2); // zero cost: fixture blood untouched
    drive(engine, state, [["Alice", "vote:caller:for"]], () => refOf(state) === undefined);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.type === "ReferendumResolved" && e.passed)).toBe(true);
    expect(find(state, "W").title).toBe("justicar");
    expect(find(state, "V1").title).toBeNull();
  });
  it("printed: each Malkavian gets exactly +1 vote in THIS referendum (a lone Malkavian's vote is the rider)", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", "terms:V1"]]);
    const rf = refOf(state)!;
    expect(vampireVotes(state, rf, find(state, "V1")).votes).toBe(1); // untitled: only the rider
    drive(engine, state, [["Alice", "vote:V1:for"]], () => !refOf(state));
    const res = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(res).toMatchObject({ passed: true, votesFor: 1 });
    expect(find(state, "V1").title).toBe("justicar");
  });
  it("printed: a FAILED referendum grants no title", () => {
    const { state, engine } = game((s) => {
      Object.assign(find(s, "W"), { clan: "Brujah", sect: "camarilla", title: "prince" });
    });
    drive(engine, state, [["Alice", "terms:V1"], ["Bob", "vote:W:against"]], () => refOf(state) === undefined);
    const res = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(res).toMatchObject({ passed: false });
    expect(find(state, "V1").title).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// No Trace — [obf] long only strike: combat ends; [OBF] any range. Cost 1.
// ---------------------------------------------------------------------------

describe("No Trace (101292)", () => {
  function game(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "nt", name: "No Trace" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () => engine.decision()?.window === "combat.chooseStrike");
    return { state, engine };
  }
  it("printed: basic ends combat at LONG range for exactly 1 blood, dealing no damage", () => {
    const { state, engine } = game({ obf: "basic" });
    combatOf(state)!.range = "long";
    // Re-derive the strike options at long range.
    const opt = optOf(engine, (i) => i.startsWith("play:No Trace:basic"), "basic at long");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt]]);
    expect(find(state, "V1").blood).toBe(4);
    drive(engine, state, [], () => !combatOf(state));
    expect(state.eventLog.some((e) => e.type === "CombatEnded")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(find(state, "M").blood).toBe(5);
    expect(find(state, "V1").locked).toBe(true); // unlockSelf:false — ending combat does not unlock her
  });
  it("printed: superior ends combat at CLOSE range too (basic is not offered there)", () => {
    const { state, engine } = game({ obf: "superior" });
    expect(combatOf(state)?.range).toBe("close");
    const offered = ids(engine);
    expect(offered.some((i) => i.startsWith("play:No Trace:superior"))).toBe(true);
    expect(offered.some((i) => i.startsWith("play:No Trace:basic"))).toBe(false);
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:No Trace:superior"), "superior")]]);
    drive(engine, state, [], () => !combatOf(state));
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "V1").locked).toBe(true); // unlockSelf:false at superior too
  });

  it("printed: control — Majesty superior (unlockSelf:true) DOES unlock its player when combat ends, unlike No Trace", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { disciplines: { pre: "superior" }, blood: 5, strength: 1 });
    seatOf(state, "Bob").hand.push({ id: "mj", name: "Majesty" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () => ids(engine).some((i) => i.startsWith("play:Majesty:superior")));
    expect(find(state, "M").locked).toBe(true); // locked by blocking
    runTrace(engine, [["Bob", optOf(engine, (i) => i.startsWith("play:Majesty:superior"), "majesty")]]);
    drive(engine, state, [], () => !combatOf(state));
    expect(find(state, "M").locked).toBe(false); // unlockSelf:true unlocks the player
    expect(find(state, "V1").locked).toBe(true); // but not the opponent
  });
});

// ---------------------------------------------------------------------------
// Old Friends — do not replace until next unlock. [obf] bleed only +1
// (limited); [OBF] polling only +2 votes. Cost 1.
// ---------------------------------------------------------------------------

describe("Old Friends (101318)", () => {
  it("printed: basic adds exactly +1 bleed (limited) during a bleed for exactly 1 blood", () => {
    const { state, engine, v1 } = modifierGame({ disc: { obf: "basic" }, cards: ["Old Friends"], blood: 5 });
    const opt = optOf(engine, (i) => i.startsWith("play:Old Friends:basic"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt]]);
    settleTo(engine, state, "Alice", "action.effects");
    expect(currentBleed(state, afOf(state)!)).toBe(2);
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "Old Friends");
    expect(ev).toMatchObject({ limited: true }); // amount pinned exactly by currentBleed above
    expect(v1.blood).toBe(4);
  });
  it("printed: basic is bleed-only — not offered on a hunt, and superior is not a bleed modifier", () => {
    const hunt = modifierGame({ disc: { obf: "superior" }, cards: ["Old Friends"], act: "hunt:V1" });
    expect(ids(hunt.engine).some((i) => i.startsWith("play:Old Friends"))).toBe(false);
    const bleed = modifierGame({ disc: { obf: "superior" }, cards: ["Old Friends"] });
    expect(ids(bleed.engine).some((i) => i.startsWith("play:Old Friends:basic"))).toBe(true);
    expect(ids(bleed.engine).some((i) => i.includes(":superior:"))).toBe(false);
  });
  it("printed: superior is polling-only and gives exactly +2 votes for exactly 1 blood", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "superior" }, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "of", name: "Old Friends" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising"]], () => refOf(state) !== undefined && engine.decision()?.seat === "Alice");
    const rf = refOf(state)!;
    expect(vampireVotes(state, rf, find(state, "V1")).votes).toBe(0); // untitled baseline
    const opt = optOf(engine, (i) => i.startsWith("play:Old Friends:superior"), "superior");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt]]);
    settleTo(engine, state, "Alice", "referendum.polling");
    expect(find(state, "V1").blood).toBe(4);
    expect(vampireVotes(state, refOf(state)!, find(state, "V1")).votes).toBe(2);
    // And the basic mode is not a polling play.
    const basicOnly = threeSeatGame();
    Object.assign(find(basicOnly, "V1"), { disciplines: { obf: "basic" }, blood: 5 });
    seatOf(basicOnly, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "of", name: "Old Friends" });
    const e2 = new VtesEngine(basicOnly, testRegistry);
    drive(e2, stateSafe(basicOnly), [["Alice", "play:Anarchist Uprising"]], () => refOf(basicOnly) !== undefined && e2.decision()?.seat === "Alice");
    expect(ids(e2).some((i) => i.startsWith("play:Old Friends"))).toBe(false);
  });
  it("printed: not replaced until the next unlock phase — library untouched at resolution, replaced at unlock", () => {
    const { state, engine } = modifierGame({ disc: { obf: "basic" }, cards: ["Old Friends"], blood: 5 });
    seatOf(state, "Alice").library = [{ id: "lib1", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }];
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Old Friends:basic"), "basic")]]);
    resolveAction(engine, state);
    // Resolution done, unlock not reached: no replacement yet.
    expect(seatOf(state, "Alice").library).toHaveLength(2);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "lib1")).toBe(false);
    // Step decision-by-decision (never discarding) until the delayed
    // replacement lands in hand at Alice's next unlock.
    for (let i = 0; i < 600 && !seatOf(state, "Alice").hand.some((c) => c.id === "lib1"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options.find((o) => o.id === "withdraw") ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "lib1")).toBe(true);
    expect(seatOf(state, "Alice").library).toHaveLength(1);
  });
});
function stateSafe(s: GameState): GameState { return s; }

// ---------------------------------------------------------------------------
// Scouting Mission — [dom] bleed +1; [DOM] +1 stealth action, add 2 blood
// to a younger uncontrolled vampire. Cost 0.
// ---------------------------------------------------------------------------

describe("Scouting Mission (101698)", () => {
  function game(disc: Record<string, "basic" | "superior">, tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 5, capacity: 6 });
    seatOf(state, "Alice").hand.push({ id: "sm", name: "Scouting Mission" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: basic is a directed bleed with exactly +1 bleed, locking her, costing no blood or pool", () => {
    const { state, engine } = game({ dom: "basic" });
    const opt = optOf(engine, (i) => i.startsWith("play:Scouting Mission:basic:V1"), "basic");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [["Alice", opt]]);
    settleTo(engine, state, "Alice", "action.effects");
    const af = afOf(state)!;
    expect(currentBleed(state, af)).toBe(2);
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "V1").blood).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(10);
    resolveAction(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(8); // bleed of 2 lands unblocked
  });
  it("printed: superior is a +1 stealth action (not a bleed) adding exactly 2 blood to a YOUNGER uncontrolled vampire only", () => {
    const { state, engine } = game({ dom: "superior" }, (s) => {
      s.seats[0]!.uncontrolled.push(
        { card: makeMinion("YG", "Alice", { capacity: 4, blood: 1 }), counters: 0 },
        { card: makeMinion("OG", "Alice", { capacity: 8, blood: 1 }), counters: 0 },
      );
      // A younger vampire she CONTROLS is not in the uncontrolled region.
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { capacity: 3, blood: 1 }));
    });
    const offered = ids(engine);
    const opt = optOf(engine, (i) => i.startsWith("play:Scouting Mission:superior:V1:YG"), "superior younger");
    expect(offered.some((i) => i.startsWith("play:Scouting Mission:superior:V1:OG"))).toBe(false); // older: not offered
    expect(offered.some((i) => i.startsWith("play:Scouting Mission:superior:V1:V9"))).toBe(false); // controlled: not offered
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [["Alice", opt]]);
    settleTo(engine, state, "Alice", "action.effects");
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(find(state, "V1").locked).toBe(true);
    resolveAction(engine, state);
    // Uncontrolled blood lives in `counters` until the vampire enters the ready region.
    const unc = (id: string) => seatOf(state, "Alice").uncontrolled.find((u) => u.card.id === id)!;
    expect(unc("YG").counters).toBe(2); // 0 + exactly 2
    expect(unc("OG").counters).toBe(0);
    expect(state.eventLog.some((e) => e.type === "UncontrolledBloodAdded" && e.minion === "YG" && e.amount === 2)).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(10); // a stealth action, not a bleed
    expect(find(state, "V1").blood).toBe(5);
  });
  it("printed: superior adds exactly 2 counters; entering the ready region caps blood at capacity", () => {
    const { state, engine } = game({ dom: "superior" }, (s) => {
      s.seats[0]!.uncontrolled.push({ card: makeMinion("YG", "Alice", { capacity: 4 }), counters: 3 });
    });
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Scouting Mission:superior:V1:YG"), "capped younger")]]);
    resolveAction(engine, state);
    expect(seatOf(state, "Alice").uncontrolled.find((u) => u.card.id === "YG")!.counters).toBe(5); // 3 + exactly 2 stored
    // Bring her to the ready region in the influence phase: blood caps at capacity 4.
    const poolBefore = seatOf(state, "Alice").pool;
    drive(engine, state, [["Alice", "inf:out:YG"]], () => seatOf(state, "Alice").minions.some((m) => m.id === "YG"));
    void poolBefore;
    expect(find(state, "YG").blood).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Telepathic Vote Counting — polling only. [aus] cancel + return caller
// card; [AUS] force abstain. Cost 0.
// ---------------------------------------------------------------------------

describe("Telepathic Vote Counting (101951)", () => {
  function voting(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { aus: "superior" }, blood: 4 });
    Object.assign(find(state, "W"), { title: "prince" });
    seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "tvc", name: "Telepathic Vote Counting" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising"]], () => refOf(state) !== undefined && engine.decision()?.seat === "Alice");
    return { state, engine };
  }

  it("8463.101951: may be played BEFORE any votes are cast — cancels and returns the calling card to hand", () => {
    const { state, engine } = voting();
    expect(refOf(state)!.votes).toHaveLength(0);
    const opt = optOf(engine, (i) => i.startsWith("play:Telepathic Vote Counting:basic"), "basic before votes");
    expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [["Alice", opt]]);
    drive(engine, state, [], () => !refOf(state) && !state.frames.some((f) => f.kind === "cardPlay"));
    expect(state.eventLog.some((e) => e.type === "ReferendumCancelled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.name === "Anarchist Uprising")).toBe(true);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("8463.101951: may be played DURING polling AFTER votes and ballots have been cast", () => {
    const { state, engine } = voting();
    runTrace(engine, [["Alice", "pass"], ["Bob", "vote:W:against"]]);
    expect(refOf(state)!.votes.length).toBeGreaterThan(0); // ballots are already cast
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Telepathic Vote Counting:basic"), "basic after votes")]]);
    drive(engine, state, [], () => !refOf(state) && !state.frames.some((f) => f.kind === "cardPlay"));
    expect(state.eventLog.some((e) => e.type === "ReferendumCancelled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
  });

  it("8463.101951: superior after the target has voted cancels those votes (and locks nobody)", () => {
    const { state, engine } = voting();
    runTrace(engine, [["Alice", "pass"], ["Bob", "vote:W:against"]]);
    const before = refOf(state)!.votes.filter((v) => v.minion === "W" || v.source === "W").length;
    expect(before).toBeGreaterThan(0);
    const opt = optOf(engine, (i) => i.startsWith("play:Telepathic Vote Counting:superior:V1:W"), "superior abstain");
    runTrace(engine, [["Alice", opt], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const rf = refOf(state)!;
    expect(rf.abstaining).toContain("W");
    expect(rf.votes.filter((v) => v.minion === "W" || v.source === "W")).toHaveLength(0); // cast votes cancelled
    expect(find(state, "W").locked).toBe(false); // TVC superior prints no lock
  });

  it("8464.101951: [aus] cancel means results are NOT tallied — Scorn of Adonis burns no pool", () => {
    const { state, engine } = voting((s) => {
      Object.assign(find(s, "V1"), { clan: "Toreador" });
      seatOf(s, "Alice").hand.push({ id: "soa", name: "Scorn of Adonis" });
    });
    const bobPool = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Scorn of Adonis"), "scorn")],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "vote:W:against"]]);
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Telepathic Vote Counting:basic"), "tvc")]]);
    drive(engine, state, [], () => !refOf(state) && !state.frames.some((f) => f.kind === "cardPlay"));
    expect(state.eventLog.some((e) => e.type === "ReferendumCancelled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(bobPool); // no tally, no Scorn burn
  });

  it("8464.101951: [aus] cancel means Bribes does not collect its voted-for payment (results not tallied)", () => {
    const setupBribes = () => voting((s) => {
      Object.assign(find(s, "V1"), { title: "prince" });
      seatOf(s, "Alice").hand.push({ id: "br", name: "Bribes" });
    });
    // Bribes printed: gain 1 pool; at the tally, any OTHER Methuselah who
    // voted only in favour gains 1 pool. Control (tallied): Bob votes for
    // and DOES gain that 1 at the tally (PoolGained event).
    const control = setupBribes();
    runTrace(control.engine, [["Alice", optOf(control.engine, (i) => i.startsWith("play:Bribes"), "bribes control")],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(seatOf(control.state, "Alice").pool).toBe(11); // printed gain 1, applied as played
    drive(control.engine, control.state, [["Bob", "vote:W:for"]], () => refOf(control.state) === undefined);
    expect(control.state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(true);
    expect(control.state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Bob" && e.amount === 1)).toBe(true);

    // Cancelled: Bob has already voted for when TVC cancels — results are
    // not tallied, so Bribes pays him nothing (and Anarchist Uprising,
    // cancelled, burns nobody either: Bob's pool is untouched).
    const { state, engine } = setupBribes();
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Bribes"), "bribes")],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(seatOf(state, "Alice").pool).toBe(11);
    drive(engine, state, [["Bob", "vote:W:for"]], () =>
      refOf(state)?.votes.some((v) => v.seat === "Bob" && v.inFavor) === true &&
      engine.decision()?.seat === "Alice" && ids(engine).some((i) => i.startsWith("play:Telepathic Vote Counting:basic")));
    runTrace(engine, [["Alice", optOf(engine, (i) => i.startsWith("play:Telepathic Vote Counting:basic"), "tvc")]]);
    drive(engine, state, [], () => !refOf(state) && !state.frames.some((f) => f.kind === "cardPlay"));
    expect(state.eventLog.some((e) => e.type === "ReferendumCancelled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Bob")).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(seatOf(state, "Alice").pool).toBe(11);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed: polling-only — not offered during a bleed; not offered to a non-caller; needs [aus]", () => {
    const bleed = modifierGame({ disc: { aus: "superior" }, cards: ["Telepathic Vote Counting"] });
    expect(ids(bleed.engine).some((i) => i.startsWith("play:Telepathic Vote Counting"))).toBe(false);
    const noAus = voting((s) => { Object.assign(find(s, "V1"), { disciplines: {} }); seatOf(s, "Bob").hand.push({ id: "tvcb", name: "Telepathic Vote Counting" }); Object.assign(find(s, "W"), { disciplines: { aus: "superior" } }); });
    expect(ids(noAus.engine).some((i) => i.startsWith("play:Telepathic Vote Counting"))).toBe(false);
    // A non-caller's vampire is not offered it during polling either (p. 28:
    // polling modifiers belong to the acting minion).
    runTrace(noAus.engine, [["Alice", "pass"]]);
    const dp = noAus.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Vote Counting"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Threats — bleed only, [dom] +1 / [DOM] +2 (limited). Cost 0.
// ---------------------------------------------------------------------------

describe("Threats (101978)", () => {
  it("printed: exactly +1 bleed at basic and +2 at superior, (limited), costing no blood or pool", () => {
    for (const [disc, mode, want] of [[{ dom: "basic" }, "basic", 2], [{ dom: "superior" }, "superior", 3]] as const) {
      const { state, engine, v1 } = modifierGame({ disc, cards: ["Threats", "Threats"], blood: 4 });
      const opt = optOf(engine, (i) => i.startsWith(`play:Threats:${mode}`), mode);
      expect(costOf(engine.decision()!.options.find((o) => o.id === opt))).toMatchObject({ blood: 0, pool: 0 });
      runTrace(engine, [["Alice", opt]]);
      settleTo(engine, state, "Alice", "action.effects");
      expect(currentBleed(state, afOf(state)!)).toBe(want);
      const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "Threats");
      expect(ev).toMatchObject({ limited: true });
      expect(v1.blood).toBe(4);
      expect(seatOf(state, "Alice").pool).toBe(10);
      // (limited): a second copy this action is not offered.
      expect(ids(engine).some((i) => i.startsWith("play:Threats"))).toBe(false);
    }
  });
  it("printed: bleed-only — not offered on a hunt; needs [dom]", () => {
    const hunt = modifierGame({ disc: { dom: "superior" }, cards: ["Threats"], act: "hunt:V1" });
    expect(ids(hunt.engine).some((i) => i.startsWith("play:Threats"))).toBe(false);
    const noDom = modifierGame({ disc: {}, cards: ["Threats"] });
    expect(ids(noDom.engine).some((i) => i.startsWith("play:Threats"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Blood Doll (100199) — review follow-up breaks on fcf909e. Master
// (Retainer), 0 cost: put on a vampire you control; during your master
// phase its bearer moves exactly 1 blood to pool or 1 pool to bearer.
// ---------------------------------------------------------------------------

describe("Blood Doll (100199) — review follow-up", () => {
  function equipReal2(m: MinionState, id: string, name: string): PermanentInPlay {
    const e: PermanentInPlay = {
      card: { id, name },
      controller: m.controller,
      owner: m.controller,
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
    };
    m.attached.push(e);
    return e;
  }
  function masterGame(bearerBlood: number, capacity = 5) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { blood: bearerBlood, capacity });
    equipReal2(v1, "bd1", "Blood Doll");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; }
    return { state, engine: new VtesEngine(state, testRegistry), v1 };
  }

  it("printed: the play option's summary is exactly board + poolGain 1 + bloodGain 1, costing 0/0", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand.push({ id: "bd1", name: "Blood Doll" });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; }
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Blood Doll:-:V1"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 0, pool: 0 });
    expect((opt as { effects?: unknown }).effects).toEqual([
      { tag: "board" },
      { tag: "poolGain", amount: 1 },
      { tag: "bloodGain", amount: 1 },
    ]);
  });

  it("printed: toPool moves exactly 1 blood bearer->pool; toVampire moves exactly 1 pool->bearer", () => {
    const toPool = masterGame(3);
    const o1 = optOf(toPool.engine, (i) => i === "ability:Blood Doll:bd1:toPool", "toPool");
    runTrace(toPool.engine, [["Alice", o1]]);
    expect(toPool.v1.blood).toBe(2); // exactly -1
    expect(seatOf(toPool.state, "Alice").pool).toBe(11); // exactly +1

    const toVamp = masterGame(2);
    const o2 = optOf(toVamp.engine, (i) => i === "ability:Blood Doll:bd1:toVampire", "toVampire");
    runTrace(toVamp.engine, [["Alice", o2]]);
    expect(toVamp.v1.blood).toBe(3); // exactly +1
    expect(seatOf(toVamp.state, "Alice").pool).toBe(9); // exactly -1
  });

  it("printed: a full bearer is not offered toVampire and a bloodless bearer is not offered toPool (controls beside)", () => {
    const full = masterGame(5, 5);
    const offeredFull = ids(full.engine);
    expect(offeredFull).toContain("ability:Blood Doll:bd1:toPool"); // control
    expect(offeredFull).not.toContain("ability:Blood Doll:bd1:toVampire");
    const empty = masterGame(0, 5);
    const offeredEmpty = ids(empty.engine);
    expect(offeredEmpty).toContain("ability:Blood Doll:bd1:toVampire"); // control
    expect(offeredEmpty).not.toContain("ability:Blood Doll:bd1:toPool");
  });

  it("printed: abilityAnySeat — another Methuselah is never offered Alice's Blood Doll move on Bob's turn (own-turn control beside)", () => {
    // Alice's Doll on Alice's V1; it is BOB's master phase. Bob gets no
    // Blood Doll ability option (the bearer's controller decides).
    const { state, engine } = masterGame(3);
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const bobEngine = new VtesEngine(state, testRegistry);
    expect(ids(bobEngine).some((i) => i.startsWith("ability:Blood Doll"))).toBe(false);
    // Positive control: on Alice's own master phase it IS offered.
    const own = masterGame(3);
    expect(ids(own.engine).some((i) => i === "ability:Blood Doll:bd1:toPool")).toBe(true);
    void engine;
  });

  it("printed: Blood Doll IS a retainer — Ambrosius can retrieve it from the ash heap (Homunculus control beside)", () => {
    expect(handlers["Blood Doll"]?.isRetainer).toBe(true);
    const state = threeSeatGame();
    const amb = makeMinion("AMB", "Alice", { name: "Ambrosius, The Ferryman", blood: 3, capacity: 5 });
    amb.attached.push(entry("amb", "Ambrosius, The Ferryman"));
    seatOf(state, "Alice").minions.push(amb);
    seatOf(state, "Alice").ashHeap = [
      { id: "bd1", name: "Blood Doll" },
      { id: "hm1", name: "Homunculus" },
      { id: "cn1", name: "Conditioning" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    const offered = ids(engine);
    expect(offered.some((i) => i.startsWith("act:Ambrosius, The Ferryman:amb:retrieve:bd1:")), JSON.stringify(offered)).toBe(true);
    expect(offered.some((i) => i.startsWith("act:Ambrosius, The Ferryman:amb:retrieve:hm1:"))).toBe(true); // control: a spec retainer
    expect(offered.some((i) => i.includes(":retrieve:cn1:"))).toBe(false); // an action modifier is no retainer
  });
});
