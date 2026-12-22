/**
 * Wave 365 — Brutal Influence (100263). openspec change weryfikacja-zasad-i-kart.
 *
 * "[pot] Ⓓ Bleed at +1 bleed. When the action is announced, this vampire may
 * lock X Orun on him or her to get an additional +X bleed.
 * [POT] +1 stealth action. Lock X Orun on this vampire to move X blood from
 * the bank to a younger Laibon in your uncontrolled region."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const BI = "Brutal Influence";
const orun = (id: string, locked = false): never =>
  ({ card: { id, name: "Orun" }, statics: {}, tags: ["Orun"], locked, usedThisPhase: false }) as never;

function setup(opts: { level?: "basic" | "superior"; sect?: "laibon" | null; locked?: number; orun?: number } = {}) {
  const state: GameState = threeSeatGame();
  const alice = state.seats[0]!;
  const v1 = alice.minions[0]!;
  Object.assign(v1, { disciplines: { pot: opts.level ?? "basic" }, sect: opts.sect ?? null, capacity: 6, blood: 5 });
  const n = opts.orun ?? 3;
  for (let i = 0; i < n; i++) v1.attached.push(orun(`or${i}`, i < (opts.locked ?? 0)));
  alice.hand.push({ id: "bi1", name: BI });
  alice.uncontrolled.push(
    { card: makeMinion("YL", "Alice", { clan: null, sect: "laibon", blood: 0, capacity: 3 }), counters: 0 },
    { card: makeMinion("OL", "Alice", { clan: null, sect: "laibon", blood: 0, capacity: 8 }), counters: 0 },
    { card: makeMinion("YN", "Alice", { clan: null, sect: "camarilla", blood: 0, capacity: 3 }), counters: 0 },
  );
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];


function playAndPass(engine: VtesEngine, id: string): void {
  engine.choose(id);
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || engine.state.eventLog.some((e) => e.type === "MinionActionSucceeded")) return;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}
const actionStealth = (state: GameState): number => {
  const f = state.frames.find((x) => x.kind === "action");
  if (!f || f.kind !== "action") throw new Error("no action frame");
  return currentStealth(state, f.actionId);
};
const poolLost = (state: GameState): number => 10 - state.seats[1]!.pool;
const lockedOrun = (state: GameState): number =>
  state.seats[0]!.minions[0]!.attached.filter((p) => (p.card as { name: string }).name === "Orun" && p.locked).length;

describe("Brutal Influence (100263) [pot] — +1 bleed, lock X Orun for +X bleed", () => {
  it("X = 0: bleed is the vampire's 1 + 1, nothing locked", () => {
    const { state, engine } = setup();
    playAndPass(engine, `play:${BI}:basic:V1:0:bi1`);
    expect(poolLost(state)).toBe(2);
    expect(lockedOrun(state)).toBe(0);
  });
  it("X = 2: locks two Orun at announcement and bleeds for 1 + 1 + 2", () => {
    const { state, engine } = setup();
    playAndPass(engine, `play:${BI}:basic:V1:2:bi1`);
    expect(poolLost(state)).toBe(4);
    expect(lockedOrun(state)).toBe(2);
  });
  it("ANK 20221208: a non-Laibon may lock Orun; none burns because of the bleed (bleed 4 > 2)", () => {
    const { state, engine } = setup({ sect: null });
    playAndPass(engine, `play:${BI}:basic:V1:3:bi1`);
    expect(poolLost(state)).toBe(5);
    expect(state.seats[0]!.minions[0]!.attached.length).toBe(3);
  });
  it("only UNLOCKED Orun count: with two of three already locked, X is offered only up to 1 (positive control: 3 free offers X=3)", () => {
    const a = ids(setup({ locked: 2 }).engine).filter((i) => i.includes(":basic:"));
    expect(a.some((i) => i.includes(":1:bi1"))).toBe(true);
    expect(a.some((i) => i.includes(":2:bi1"))).toBe(false);
    const b = ids(setup().engine).filter((i) => i.includes(":basic:"));
    expect(b.some((i) => i.includes(":3:bi1"))).toBe(true);
  });
  it("no Orun at all: the plain +1 bleed is still offered, with X = 0 only", () => {
    const a = ids(setup({ orun: 0 }).engine).filter((i) => i.includes(BI));
    expect(a).toEqual([`play:${BI}:basic:V1:0:bi1`]);
  });
  it("the basic mode carries no stealth of its own (only the [POT] mode is a +1 stealth action)", () => {
    const { state, engine } = setup();
    engine.choose(`play:${BI}:basic:V1:0:bi1`);
    for (let i = 0; i < 8 && !state.frames.some((x) => x.kind === "action"); i++) engine.choose("pass");
    expect(actionStealth(state)).toBe(0);
  });
});

describe("Brutal Influence (100263) [POT] — +1 stealth; lock X Orun to move X blood to a younger Laibon", () => {
  it("offered only with a [POT] vampire, and only for a younger LAIBON uncontrolled (not older, not another sect)", () => {
    const sup = ids(setup({ level: "superior" }).engine).filter((i) => i.includes(":superior:"));
    expect(sup.length).toBeGreaterThan(0);
    expect(sup.every((i) => i.includes(":YL:"))).toBe(true);
    expect(ids(setup({ level: "basic" }).engine).some((i) => i.includes(":superior:"))).toBe(false);
  });
  it("X = 2: locks two Orun and puts 2 blood on the target", () => {
    const { state, engine } = setup({ level: "superior" });
    playAndPass(engine, `play:${BI}:superior:V1:YL:2:bi1`);
    expect(lockedOrun(state)).toBe(2);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(2);
    expect(poolLost(state)).toBe(0); // not a bleed
  });
  it("+1 stealth action: the announced [POT] action has stealth 1", () => {
    const { state, engine } = setup({ level: "superior" });
    engine.choose(`play:${BI}:superior:V1:YL:1:bi1`);
    for (let i = 0; i < 8 && !state.frames.some((x) => x.kind === "action"); i++) engine.choose("pass");
    expect(actionStealth(state)).toBe(1);
  });
  it("only as many Orun as are unlocked can be offered (one free -> X = 1 only)", () => {
    const sup = ids(setup({ level: "superior", locked: 2 }).engine).filter((i) => i.includes(":superior:"));
    expect(sup).toEqual([`play:${BI}:superior:V1:YL:1:bi1`]);
  });
  it("no Orun: the [POT] mode is not offered (X must be at least 1)", () => {
    expect(ids(setup({ level: "superior", orun: 0 }).engine).some((i) => i.includes(":superior:"))).toBe(false);
  });
});

describe("Brutal Influence (100263) × Orun — ANK 20221208", () => {
  it("ANK 20221208: a LAIBON who bleeds for more than 2 burns exactly one Orun (positive control for the non-Laibon case)", () => {
    const { state, engine } = setup({ sect: "laibon" });
    playAndPass(engine, `play:${BI}:basic:V1:3:bi1`);
    expect(poolLost(state)).toBe(5);
    expect(state.seats[0]!.minions[0]!.attached.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Draw-up audit (p. 7): an effect that removes cards from a hand draws it back
// up to hand size at once, unless the card says "do not replace".
// ---------------------------------------------------------------------------
describe("Border Skirmish (100240) — the discarded cards are drawn back up (p. 7)", () => {
  function skirmish(libraryCards: number) {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "anarch" });
    state.seats[0]!.hand.push({ id: "bs1", name: "Border Skirmish" });
    for (const i of [1, 2]) {
      const s = state.seats[i]!;
      // A full hand (7), so "draw back up" has exactly one card to draw.
      s.hand.length = 0;
      for (let k = 0; k < 7; k++) s.hand.push({ id: `h${i}${k}`, name: "Blood Doll" });
      for (let k = 0; k < libraryCards; k++) s.library.push({ id: `l${i}${k}`, name: "Blood Doll" });
    }
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const run = (engine: VtesEngine): void => {
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Border Skirmish"))!.id);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp || engine.state.eventLog.some((e) => e.type === "MinionActionSucceeded")) return;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
  };
  it("each other Methuselah discards one at random and draws one back: hand size unchanged, library one shorter", () => {
    const { state, engine } = skirmish(3);
    const before = [1, 2].map((i) => state.seats[i]!.hand.length);
    run(engine);
    [1, 2].forEach((i, k) => {
      expect(state.seats[i]!.hand.length).toBe(before[k]);
      expect(state.seats[i]!.library.length).toBe(2);
      expect(state.seats[i]!.ashHeap?.length).toBe(1);
    });
  });
  it("with an empty library the hand just shrinks (positive control of the draw above)", () => {
    const { state, engine } = skirmish(0);
    const before = state.seats[1]!.hand.length;
    run(engine);
    expect(state.seats[1]!.hand.length).toBe(before - 1);
  });
});

describe("The Death of My Conscience (100507) — burn up to four, +strength each, replaced after combat", () => {
  function combat(level: "basic" | "superior") {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { capacity: 6, blood: 6, strength: 1, disciplines: { pot: level } });
    state.seats[0]!.hand.push({ id: "dom", name: "The Death of My Conscience" });
    for (const id of ["x1", "x2", "x3", "x4", "x5"]) state.seats[0]!.hand.push({ id, name: "Blood Doll" });
    for (let k = 0; k < 6; k++) state.seats[0]!.library.push({ id: `lib${k}`, name: "Blood Doll" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === "block:M")) { engine.choose("block:M"); break; }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const o = dp.options.find((x) => x.id.includes(`The Death of My Conscience:${level}:`));
      if (dp.window === "combat.beforeStrikes" && o) return { state, engine, v1, opt: o.id };
      const p = dp.options.find((x) => x.id === "pass");
      if (!p) break;
      engine.choose(p.id);
    }
    throw new Error("Death of My Conscience not offered");
  }
  const bonus = (st: GameState): number => {
    const cf = st.frames.find((x) => x.kind === "combat");
    if (!cf || cf.kind !== "combat") throw new Error("no combat");
    return cf.strengthBonus.acting;
  };
  const start = (e: VtesEngine, opt: string): void => {
    e.choose(opt);
    for (let i = 0; i < 6 && !(e.decision()?.options ?? []).some((o) => o.id.includes(":burnHandPick:")); i++) {
      const dp = e.decision();
      if (!dp) break;
      e.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
  };
  const picks = (e: VtesEngine) => (e.decision()?.options ?? []).filter((o) => o.id.includes(":burnHandPick:"));

  it("[pot]: the player CHOOSES which cards; each gives +1 strength; 'done' stops early", () => {
    const { state, engine, opt } = combat("basic");
    start(engine, opt);
    const first = picks(engine);
    expect(first.some((o) => o.id.endsWith(":done"))).toBe(true);
    expect(first.filter((o) => !o.id.endsWith(":done")).length).toBeGreaterThanOrEqual(5);
    engine.choose(first.find((o) => o.id.endsWith(":x3"))!.id); // chosen, not "the first"
    engine.choose(picks(engine).find((o) => o.id.endsWith(":x5"))!.id);
    expect(state.seats[0]!.hand.some((c) => c.id === "x3")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "x1")).toBe(true);
    engine.choose(picks(engine).find((o) => o.id.endsWith(":done"))!.id);
    expect(bonus(state)).toBe(2);
  });
  it("requires a vampire with capacity above 5: capacity 5 is not offered (positive control: 6 is, above)", () => {
    expect(() => {
      const st = threeSeatGame();
      Object.assign(st.seats[0]!.minions[0]!, { capacity: 5, blood: 6, disciplines: { pot: "basic" } });
      st.seats[0]!.hand.push({ id: "dom", name: "The Death of My Conscience" });
      const engine = new VtesEngine(st, testRegistry);
      engine.choose("bleed:V1");
      for (let i = 0; i < 40; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.options.some((o) => o.id.includes("Death of My Conscience"))) throw new Error("offered");
        if (dp.options.some((o) => o.id === "block:M")) { engine.choose("block:M"); continue; }
        engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
      }
    }).not.toThrow();
    expect(combat("basic").opt).toContain("Death of My Conscience");
  });
  it("costs 3 blood", () => {
    const { v1, engine, opt } = combat("basic");
    const before = v1.blood;
    start(engine, opt);
    expect(v1.blood).toBe(before - 3);
  });
  it("[POT]: +2 strength per card burned", () => {
    const { state, engine, opt } = combat("superior");
    start(engine, opt);
    const o = picks(engine).find((x) => !x.id.endsWith(":done"))!;
    engine.choose(o.id);
    engine.choose(picks(engine).find((x) => x.id.endsWith(":done"))!.id);
    expect(bonus(state)).toBe(2);
  });
  it("at most four cards: the fifth pick is not offered after four burns", () => {
    const { state, engine, v1, opt } = combat("basic");
    start(engine, opt);
    for (const id of ["x1", "x2", "x3", "x4"]) engine.choose(picks(engine).find((o) => o.id.endsWith(`:${id}`))!.id);
    expect(picks(engine)).toEqual([]);
    expect(bonus(state)).toBe(4);
    expect(state.seats[0]!.hand.some((c) => c.id === "x5")).toBe(true);
  });
  it("'Do not replace these cards until after combat': hand is short during combat, drawn back up when it ends", () => {
    const { state, engine, opt } = combat("basic");
    start(engine, opt);
    const libStart = state.seats[0]!.library.length;
    engine.choose(picks(engine).find((o) => o.id.endsWith(":x1"))!.id);
    engine.choose(picks(engine).find((o) => o.id.endsWith(":x2"))!.id);
    engine.choose(picks(engine).find((o) => o.id.endsWith(":done"))!.id);
    const libDuring = state.seats[0]!.library.length;
    expect(libDuring).toBe(libStart); // nothing drawn while combat runs
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(state.seats[0]!.library.length).toBeLessThan(libDuring);
  });
});
