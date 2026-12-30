/**
 * Wave 536 — TWDA tier-0 Giovanni G2 crypt and Lia Milliner: eight
 * "Independent." vampires, Rafaele Giovanni's predator bleed and Marciana
 * Giovanni's two clauses. Official text: data/vtes-raw.json.
 *
 * Rulings (Marciana, 200913):
 * // LSJ 20100604-2: the beneficiary may burn a blood for +1 intercept.
 * // LSJ 20010813-2: her ability can be used in torpor.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const pool = (s: GameState, seat: string) => s.seats.find((x) => x.id === seat)!.pool;
const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function start(state: GameState): VtesEngine {
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  return new VtesEngine(state, testRegistry);
}

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
    o.find((x) => x === "press:end") ?? o.find((x) => x === "end") ?? o[0]!);
}

function walk(e: VtesEngine, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(e);
    if (o.some(want)) return true;
    if (!e.decision() || o.includes("end")) return false;
    step(e);
  }
  return false;
}

/** Resolve the running action, never blocking. */
function finish(e: VtesEngine): void {
  for (let i = 0; i < 80 && e.decision() && !ids(e).includes("end"); i++) step(e);
}

function game(): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) s.hand = [];
  return state;
}

// ---------------------------------------------------------------------------
describe("Independent. and nothing else", () => {
  const VANILLA: Array<[number, string]> = [
    [200834, "Lia Milliner (G3)"],
    [201101, "Paul DiCarlo, The Alpha (G2)"],
    [200474, "Francesca Giovanni (G2)"],
    [200643, "Isabel Giovanni (G2)"],
    [200525, "Gloria Giovanni (G2)"],
    [200932, "Mario Giovanni (G2)"],
    [200301, "Cristofero Giovanni (G2)"],
    [201209, "Rudolfo Giovanni (G2)"],
  ];
  for (const [id, name] of VANILLA) {
    it(`${name}: prints only its sect, grants nothing, bleeds only the prey`, () => {
      expect(text(id)).toBe("Independent.");
      expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
      expect(testRegistry[name]!.abilityOptions).toBeUndefined();
      const state = game();
      withAbility(find(state, "V1"), name);
      const e = start(state);
      expect(ids(e).filter((o) => o.startsWith("bleed:"))).toEqual(["bleed:V1"]);
    });
  }
});

// ---------------------------------------------------------------------------
describe("Rafaele Giovanni (201152)", () => {
  const R = "Rafaele Giovanni (G2)";

  function setup() {
    const state = game();
    withAbility(find(state, "V1"), R);
    return state;
  }

  it("+1 bleed: the prey bleed is worth 2", () => {
    const state = setup();
    const e = start(state);
    e.choose("bleed:V1");
    finish(e);
    expect(pool(state, "Bob")).toBe(8);
    expect(pool(state, "Carol")).toBe(10);
  });

  it("can bleed the predator, a directed action only the predator blocks", () => {
    const state = setup();
    const e = start(state);
    expect(ids(e)).toContain("bleed:V1:Carol");
    e.choose("bleed:V1:Carol");
    const blockers: string[] = [];
    for (let i = 0; i < 80 && e.decision() && !ids(e).includes("end"); i++) {
      blockers.push(...ids(e).filter((o) => o.startsWith("block:")));
      step(e);
    }
    expect([...new Set(blockers)]).toEqual(["block:N"]);
    expect(pool(state, "Carol")).toBe(8);
    expect(pool(state, "Bob")).toBe(10);
  });

  it("still one bleed per turn", () => {
    const state = setup();
    const e = start(state);
    e.choose("bleed:V1:Carol");
    finish(e);
    find(state, "V1").locked = false;
    Object.assign(state.frames[0]!, { phase: "minion" });
    expect(ids(new VtesEngine(state, testRegistry)).filter((o) => o.startsWith("bleed:"))).toEqual([]);
  });

  it("another vampire has no predator bleed", () => {
    const state = game();
    const e = start(state);
    expect(ids(e).filter((o) => o.startsWith("bleed:"))).toEqual(["bleed:V1"]);
  });

  it("with two Methuselahs left the predator is the prey: one option", () => {
    const state = setup();
    state.seats[2]!.ousted = true;
    state.seats[2]!.minions = [];
    const e = start(state);
    expect(ids(e).filter((o) => o.startsWith("bleed:"))).toEqual(["bleed:V1"]);
  });
});

// ---------------------------------------------------------------------------
describe("Marciana Giovanni, Investigator (200913)", () => {
  const M = "Marciana Giovanni, Investigator (G2)";
  const ability = (target: string) => `ability:${M}:W-self:${target}`;

  it("her bleed costs her 1 additional blood", () => {
    const state = game();
    const v = find(state, "V1");
    withAbility(v, M);
    v.blood = 2;
    const e = start(state);
    e.choose("bleed:V1");
    finish(e);
    expect(v.blood).toBe(1);
    expect(pool(state, "Bob")).toBe(9);
  });

  it("another vampire's bleed costs no blood", () => {
    const state = game();
    const e = start(state);
    e.choose("bleed:V1");
    finish(e);
    expect(find(state, "V1").blood).toBe(2);
  });

  /** Alice bleeds at stealth 1; Bob's W is Marciana, M may block. */
  function setup(mutate: (w: MinionState, m: MinionState, state: GameState) => void = () => {}, stealth = 1) {
    const state = game();
    const w = find(state, "W");
    withAbility(w, M);
    find(state, "V1").attached.push({
      card: { id: "s", name: "Sneak" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: { stealth }, tags: [],
    });
    mutate(w, find(state, "M"), state);
    const e = start(state);
    e.choose("bleed:V1");
    return { state, e, w };
  }

  const blockWith = (e: VtesEngine, blocker: string) => {
    expect(walk(e, (i) => i === `block:${blocker}`)).toBe(true);
    e.choose(`block:${blocker}`);
  };

  it("LSJ 20100604-2: locks her, and the chosen vampire buys +1 intercept once", () => {
    const { state, e, w } = setup();
    blockWith(e, "M");
    expect(walk(e, (i) => i === ability("M"))).toBe(true);
    expect(ids(e)).not.toContain("burn:intercept:M");
    e.choose(ability("M"));
    expect(w.locked).toBe(true);
    expect(walk(e, (i) => i === "burn:intercept:M")).toBe(true);
    const before = find(state, "M").blood;
    e.choose("burn:intercept:M");
    expect(find(state, "M").blood).toBe(before - 1);
    expect(ids(e)).not.toContain("burn:intercept:M");
    finish(e);
    // The bought point caught the stealth: the bleed never landed.
    expect(pool(state, "Bob")).toBe(10);
  });

  it("LSJ 20100604-2: one blood, one point — still short at stealth 2", () => {
    const { state, e } = setup(() => {}, 2);
    blockWith(e, "M");
    expect(walk(e, (i) => i === ability("M"))).toBe(true);
    e.choose(ability("M"));
    expect(walk(e, (i) => i === "burn:intercept:M")).toBe(true);
    find(state, "M").blood = 2;
    e.choose("burn:intercept:M");
    expect(walk(e, (i) => i === "burn:intercept:M")).toBe(false);
  });

  it("offers non-Sabbat vampires only, never the acting one", () => {
    const { e } = setup((_w, m, state) => {
      m.sect = "sabbat";
      find(state, "N").sect = "camarilla";
    });
    expect(walk(e, (i) => i.startsWith(`ability:${M}:`))).toBe(true);
    expect(ids(e)).toContain(ability("N"));
    expect(ids(e)).not.toContain(ability("M"));
    expect(ids(e)).not.toContain(ability("V1"));
  });

  it("not offered while she is locked", () => {
    const { e } = setup((w) => { w.locked = true; });
    expect(walk(e, (i) => i.startsWith(`ability:${M}:`))).toBe(false);
  });

  it("LSJ 20010813-2: usable while she is in torpor", () => {
    const { e, w } = setup((x) => { x.inTorpor = true; });
    expect(walk(e, (i) => i === ability("M"))).toBe(true);
    e.choose(ability("M"));
    expect(w.locked).toBe(true);
  });

  it("locking her while she is the attempting blocker fails her block (G00136)", () => {
    const { state, e, w } = setup();
    blockWith(e, "W");
    expect(walk(e, (i) => i === ability("M"))).toBe(true);
    e.choose(ability("M"));
    expect(w.locked).toBe(true);
    finish(e);
    expect(pool(state, "Bob")).toBe(9);
  });

  it("another vampire in her place offers nothing", () => {
    const state = game();
    const e = start(state);
    e.choose("bleed:V1");
    expect(walk(e, (i) => i.startsWith(`ability:${M}:`))).toBe(false);
    expect(makeMinion("x", "Bob").attached).toEqual([]);
  });
});
