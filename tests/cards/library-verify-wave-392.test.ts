// Wave 392: ruling-id tests for the section-3 audit leftovers.
// Channeling the Beast (3.328): G00148 RTR 19960221 / RTR 19970630 / TOM 19960225.
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const entry = (id: string, name: string, tags: string[]): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false,
  statics: testRegistry[name]?.permanentStatics ?? {}, tags,
});
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, prefix: string, limit = 30): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(engine).some((x) => x.startsWith(prefix))) return true;
    const dp = engine.decision();
    if (!dp) return false;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return ids(engine).some((x) => x.startsWith(prefix));
}

/** Alice's V1 bleeds, Bob's M blocks; Channeling the Beast in hand. */
function inCombat(strength: number, withDagger: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength });
  Object.assign(find(state, "M"), { blood: 6, strength: 0 });
  if (withDagger) find(state, "V1").attached.push(entry("axe", "Sengir Dagger", ["weapon", "melee"]));
  state.seats[0]!.hand.push({ id: "ctb", name: "Channeling the Beast" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat");
  cf.range = "close";
  return { state, engine };
}

function strike(engine: VtesEngine, state: GameState, opt: string) {
  expect(walkTo(engine, opt)).toBe(true);
  runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith(opt))!]]);
  for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
}

describe("Channeling the Beast (100328) rulings", () => {
  it("positive control: strength 1 hand strike at +1 deals 2 damage to the blocker", () => {
    const { state, engine } = inCombat(1, false);
    const dmg = strike(engine, state, "play:Channeling the Beast:basic:V1:wave".replace("wave", "ctb"));
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 2)).toBe(true);
  });
  it("RTR 19960221 (rules-judge opus SURE): a strength-0 hand strike still SAYS it deals damage, so the +1 applies", () => {
    const { state, engine } = inCombat(0, false);
    const dmg = strike(engine, state, "play:Channeling the Beast:basic:V1:ctb");
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 1)).toBe(true);
  });
  it("control: the same strength-0 hand strike without the card deals nothing", () => {
    const { state, engine } = inCombat(0, false);
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "strike:hand")?.id ?? "pass"]]);
    }
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
  });
  it("RTR 19970630 / TOM 19960225: the +1 inherits the aggravated property of the base damage", () => {
    const { state, engine } = inCombat(1, true);
    const dmg = strike(engine, state, "play:Channeling the Beast:basic:V1:axe");
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 2 && e.aggravated)).toBe(true);
  });
  it("control for the inheritance: the plain hand strike's +1 is NOT aggravated", () => {
    const { state, engine } = inCombat(1, true);
    const dmg = strike(engine, state, "play:Channeling the Beast:basic:V1:ctb");
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 2 && !e.aggravated)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Charge of the Buffalo (3.330): G00086, G00127, TOM 19960225
// ---------------------------------------------------------------------------


const combatOf = (s: GameState): CombatFrame => {
  const cf = s.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat");
  return cf;
};

function chargeGame(disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, strength: 1, disciplines });
  Object.assign(state.seats[1]!.minions[0]!, { locked: true });
  Object.assign(find(state, "M"), { locked: false, blood: 5 });
  state.seats[0]!.hand = [{ id: "cb", name: "Charge of the Buffalo" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const pass3 = (): [string, string][] => [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];
const rush = (engine: VtesEngine, play: string) =>
  runTrace(engine, [["Alice", play], ...pass3(), ...pass3(), ...pass3(), ...pass3()]);

describe("Charge of the Buffalo (100330) rulings", () => {
  it("LSJ 20011204-3 / PIB 20130704: played, it requires the Discipline being used — [for] only needs [for]", () => {
    const { engine } = chargeGame({ for: "basic" });
    const o = ids(engine);
    expect(o.some((i) => i.startsWith("play:Charge of the Buffalo:basic:V1:for:"))).toBe(true);
    expect(o.some((i) => i.includes("Charge of the Buffalo") && i.includes(":spi:"))).toBe(false);
  });
  it("LSJ 20011204-3 / PIB 20130704: played, it requires the Discipline being used — [spi] only needs [spi]", () => {
    const { engine } = chargeGame({ spi: "basic" });
    const o = ids(engine);
    expect(o.some((i) => i.startsWith("play:Charge of the Buffalo:basic:V1:spi:"))).toBe(true);
    expect(o.some((i) => i.includes("Charge of the Buffalo") && i.includes(":for:"))).toBe(false);
  });
  it("NEGATIVE SPACE: a vampire with neither Discipline is offered neither", () => {
    const { engine } = chargeGame({ cel: "basic" });
    expect(ids(engine).some((i) => i.includes("Charge of the Buffalo"))).toBe(false);
  });

  it("RTR 19970630 / ANK 20180720: once Charge sets the range, no other effect can reset it that round", () => {
    const { state, engine } = chargeGame({ spi: "basic" });
    rush(engine, "play:Charge of the Buffalo:basic:V1:spi:M:cb");
    expect(combatOf(state).range).toBe("close");
    engine.setCombatRange("long");
    expect(combatOf(state).range).toBe("close");
  });
  it("control: with no range set yet, the same call does change the range", () => {
    const { state, engine } = chargeGame({ spi: "basic" });
    rush(engine, "play:Charge of the Buffalo:basic:V1:spi:M:cb");
    combatOf(state).skipRangeNextRound = false;
    engine.setCombatRange("long");
    expect(combatOf(state).range).toBe("long");
  });
  // PIB 20120214: not applicable — Charge ENTERS the combat itself, so no
  // earlier effect (e.g. Neutral Guard, set when a block happens) can have set
  // the first round's range before Charge does.

  function chargeStrike(aggravated: boolean) {
    const { state, engine } = chargeGame({ spi: "basic" });
    rush(engine, "play:Charge of the Buffalo:basic:V1:spi:M:cb");
    if (aggravated) combatOf(state).handStrikesAggravated.acting = true;
    for (let i = 0; i < 12 && engine.decision()!.window !== "combat.chooseStrike"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    for (let i = 0; i < 20 && !state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M"); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.some((o) => o.id === "strike:hand") ? "strike:hand" : "pass"]]);
    }
    return state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
  }
  it("TOM 19960225: the +1 inherits the properties of the base hand strike damage (aggravated)", () => {
    const dmg = chargeStrike(true);
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 2 && e.aggravated)).toBe(true);
  });
  it("control: a normal hand strike's +1 stays non-aggravated", () => {
    const dmg = chargeStrike(false);
    expect(dmg.some((e) => e.type === "DamageInflicted" && e.amount === 2 && !e.aggravated)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Children of Osiris (3.339): G00005 LSJ 20050114
// ---------------------------------------------------------------------------
describe("Children of Osiris (100339) rulings", () => {
  function unlockPhase(infernal: boolean, withCard = true) {
    const state = threeSeatGame();
    if (withCard) state.seats[0]!.permanents.push({
      card: { id: "co", name: "Children of Osiris" }, locked: false, usedThisPhase: false,
      statics: testRegistry["Children of Osiris"]?.permanentStatics ?? {}, tags: [], owner: "Alice",
    } as PermanentInPlay);
    Object.assign(find(state, "W"), { clan: "Ministry", locked: true, blood: 2, infernal });
    state.seats[1]!.pool = 5;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    Object.assign(tf, { seat: "Bob", phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false, unlockOthersDone: [] });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("LSJ 20050114: an infernal Ministry vampire under Children of Osiris can still be unlocked by paying a pool", () => {
    const { state, engine } = unlockPhase(true);
    expect(ids(engine)).toContain("infernal:unlock:W");
    runTrace(engine, [["Bob", "infernal:unlock:W"]]);
    expect(find(state, "W").locked).toBe(false);
    expect(state.seats[1]!.pool).toBe(4);
  });
  it("the bar is what matters: with the card the Ministry vampire is NOT unlocked in the sweep, without it it is", () => {
    for (const withCard of [true, false]) {
      const { state, engine } = unlockPhase(false, withCard);
      const tf = state.frames[0]!;
      Object.assign(tf, { seat: "Alice", phase: "discard" });
      for (let i = 0; i < 160; i++) {
        const cur = state.frames[0]!;
        if (cur.kind === "turn" && cur.seat !== "Alice") break;
        const dp = engine.decision();
        if (!dp) break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
        engine.choose(pick.id);
      }
      expect(find(state, "W").locked).toBe(withCard);
    }
  });
  it("NEGATIVE SPACE: the same non-infernal Ministry vampire (no blood) is not offered the pool unlock", () => {
    const { engine } = unlockPhase(false);
    expect(ids(engine)).not.toContain("infernal:unlock:W");
  });
});
