/**
 * Wave 541 — TWDA tier-0 crypt: seven "Independent." Ravnos, Randel
 * ("Sabbat."), Khalil Ravana, and three abilities that were empty: Lázár
 * Dobrescu, João Bilé and Katherine Stoddard. Official text:
 * data/vtes-raw.json. docs/uncontrolled-siphon-design.md
 *
 * // Katherine Stoddard, G00012 [LSJ 20070322]: Black Hand is a trait —
 * // covered by black-hand-traits.test.ts.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
const announced = (s: GameState) => {
  const e = [...s.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (!e || e.type !== "ActionAnnounced") throw new Error("no action");
  return e;
};

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function game(): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) s.hand = [];
  return state;
}

/** Pass (never block) until the action is over. */
function finish(e: VtesEngine, s: GameState): void {
  for (let i = 0; i < 60 && s.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const o = ids(e);
    if (o.length === 0) return;
    e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
  }
}

// ---------------------------------------------------------------------------
describe("nothing but a sect", () => {
  const VANILLA: Array<[number, string, string]> = [
    [201224, "Salbatore Bokkengro (G2)", "Independent."],
    [200084, "Andrei Puxon (G2)", "Independent."],
    [201620, "Ashlesha (G2)", "Independent."],
    [201246, "Sasha Miklos (G2)", "Independent."],
    [201264, "Sennuwy, The Promoter (G2)", "Independent."],
    [200513, "Ghivran Dalaal, The Dead God (G2)", "Independent."],
    [201432, "Vedel Esbreno (G2)", "Independent."],
    [201161, "Randel, The Coward (G4)", "Sabbat."],
  ];
  for (const [id, name, printed] of VANILLA) {
    it(`${name}: prints only "${printed}", grants nothing`, () => {
      expect(text(id)).toBe(printed);
      expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
      expect(testRegistry[name]!.abilityOptions).toBeUndefined();
      const state = game();
      withAbility(find(state, "V1"), name);
      const e = new VtesEngine(state, testRegistry);
      expect(ids(e).filter((o) => o.startsWith("bleed:"))).toEqual(["bleed:V1"]);
      expect(ids(e).filter((o) => o.includes(name))).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
describe("Khalil Ravana (200778)", () => {
  const K = "Khalil Ravana (G2)";
  function table() {
    const state = game();
    withAbility(find(state, "V1"), K);
    const w = find(state, "W");
    w.inTorpor = true;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("+1 stealth on a diablerie action", () => {
    const { state, engine } = table();
    const o = ids(engine).find((x) => x.startsWith("diablerize:"))!;
    expect(o).toBeDefined();
    runTrace(engine, [["Alice", o]]);
    const a = announced(state);
    // The diablerie action's own +1, and Khalil's.
    const plain = game();
    find(plain, "W").inTorpor = true;
    const pe = new VtesEngine(plain, testRegistry);
    runTrace(pe, [["Alice", ids(pe).find((x) => x.startsWith("diablerize:"))!]]);
    expect(currentStealth(state, a.actionId)).toBe(currentStealth(plain, announced(plain).actionId) + 1);
  });

  it("no stealth on a bleed", () => {
    const { state, engine } = table();
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(currentStealth(state, announced(state).actionId)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("Lázár Dobrescu (200819)", () => {
  const L = "Lázár Dobrescu (G2)";
  function table(tweak: (s: GameState) => void = () => {}) {
    const state = game();
    withAbility(find(state, "V1"), L);
    const u = (id: string, seat: string, counters: number) => ({
      card: makeMinion(id, seat, { capacity: 5 }), counters,
    });
    state.seats[0]!.uncontrolled = [u("a", "Alice", 1)];
    state.seats[1]!.uncontrolled = [u("b", "Bob", 2)];
    state.seats[2]!.uncontrolled = [u("c", "Carol", 2)];
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const acts = (e: VtesEngine) => ids(e).filter((o) => o.startsWith(`act:${L}:`));

  it("moves 1 blood from the prey's uncontrolled card to his controller's, as a Ⓓ action", () => {
    const { state, engine } = table();
    expect(acts(engine)).toEqual([`act:${L}:V1-self:siphon:b:a:V1`]);
    runTrace(engine, [["Alice", acts(engine)[0]!]]);
    const a = announced(state);
    expect(a.directed).toBe(true);
    expect(a.target).toBe("Bob");
    finish(engine, state);
    expect(state.seats[1]!.uncontrolled[0]!.counters).toBe(1);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(2);
    expect(state.seats[2]!.uncontrolled[0]!.counters).toBe(2);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("a blocked action moves nothing", () => {
    const { state, engine } = table();
    runTrace(engine, [["Alice", acts(engine)[0]!]]);
    let blocked = false;
    for (let i = 0; i < 60 && state.frames.length > 1; i++) {
      const o = ids(engine);
      const b = blocked ? undefined : o.find((x) => x.startsWith("block:"));
      if (b) blocked = true;
      engine.choose(b ?? o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
        o.find((x) => x === "press:end") ?? o.find((x) => x === "end") ?? o[0]!);
    }
    expect(blocked).toBe(true);
    expect(state.seats[1]!.uncontrolled[0]!.counters).toBe(2);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(1);
  });

  it("LSJ 19990215: not usable with no vampire in his controller's uncontrolled region", () => {
    expect(acts(table((s) => { s.seats[0]!.uncontrolled = []; }).engine)).toEqual([]);
  });

  it("needs blood on a crypt card of the prey (not of another Methuselah), and a ready unlocked Lázár", () => {
    expect(acts(table((s) => { s.seats[1]!.uncontrolled[0]!.counters = 0; }).engine)).toEqual([]);
    expect(acts(table((s) => { s.seats[1]!.uncontrolled = []; }).engine)).toEqual([]);
    expect(acts(table((s) => { find(s, "V1").locked = true; }).engine)).toEqual([]);
    expect(acts(table((s) => { find(s, "V1").inTorpor = true; }).engine)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("João Bilé (200707)", () => {
  const J = "João Bilé (G4)";
  function canBlock(actorTitle: MinionState["title"], ownTitle: MinionState["title"] = null) {
    const state = game();
    withAbility(find(state, "M"), J);
    find(state, "M").title = ownTitle;
    find(state, "V1").title = actorTitle;
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 10 && !ids(e).some((o) => o.startsWith("block:")); i++) e.choose("pass");
    expect(ids(e)).toContain("block:W");
    return ids(e).includes("block:M");
  }

  it("untitled: cannot block a titled vampire", () => {
    expect(canBlock("prince")).toBe(false);
  });
  it("untitled: blocks an untitled vampire", () => {
    expect(canBlock(null)).toBe(true);
  });
  it("with a title of his own he blocks titled vampires", () => {
    expect(canBlock("prince", "primogen")).toBe(true);
  });

  function embraceStealth(joao: boolean): number {
    const state = game();
    const v = find(state, "V1");
    Object.assign(v, { capacity: 6, blood: 5, clan: "Ventrue", sect: "camarilla" });
    if (joao) withAbility(v, J);
    state.seats[0]!.hand = [{ id: "em", name: "The Embrace" }];
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", ids(e).find((o) => o.startsWith("play:The Embrace"))!]]);
    for (let i = 0; i < 10 && !state.frames.some((f) => f.kind === "action"); i++) e.choose("pass");
    const a = announced(state);
    expect(a.putsVampireInPlay).toBe(true);
    return currentStealth(state, a.actionId);
  }

  it("+1 stealth on an action that puts a vampire in play", () => {
    expect(embraceStealth(true)).toBe(embraceStealth(false) + 1);
  });

  it("no stealth on a bleed", () => {
    const state = game();
    withAbility(find(state, "V1"), J);
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    expect(announced(state).putsVampireInPlay).toBeUndefined();
    expect(currentStealth(state, announced(state).actionId)).toBe(0);
  });

  it("knows which cards put vampires in play, by mode and target", () => {
    const state = game();
    state.seats[1]!.ashHeap = [
      { id: "v", name: "x", crypt: true },
      { id: "al", name: "y" },
    ] as never;
    const puts = (name: string, mode: "basic" | "superior", params: Record<string, string> = {}) =>
      testRegistry[name]!.putsVampireInPlay?.(mode, params, state) ?? false;
    expect(puts("Chain of Command", "basic")).toBe(true);
    expect(puts("Third Tradition: Progeny", "basic")).toBe(true);
    expect(puts("Abomination", "basic")).toBe(true);
    expect(puts("The Eternal Mask", "superior")).toBe(true);
    expect(puts("The Eternal Mask", "basic")).toBe(false);
    expect(puts("Daemonic Possession", "basic", { from: "Bob", ash: "v" })).toBe(true);
    expect(puts("Daemonic Possession", "basic", { from: "Bob", ash: "al" })).toBe(false);
    expect(puts("Govern the Unaligned", "superior")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Katherine Stoddard (200764)", () => {
  const K = "Katherine Stoddard (G3)";
  const AUS = "Telepathic Misdirection";
  function table(holder = "V1", tweak: (s: GameState) => void = () => {}) {
    const state = game();
    withAbility(find(state, holder), K);
    const seat = state.seats.find((s) => s.id === find(state, holder).controller)!;
    seat.hand = [{ id: "h1", name: AUS }, { id: "h2", name: "Conditioning" }];
    seat.library = Array.from({ length: 10 }, (_, i) => ({ id: `l${i}`, name: "Conditioning" }));
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const offers = (e: VtesEngine) => ids(e).filter((o) => o.startsWith(`ability:${K}:`));

  it("discards an Auspex card and draws back up to her hand size", () => {
    const { state, engine } = table();
    expect(offers(engine)).toEqual([`ability:${K}:V1-self:discardFor:redraw:h1`]);
    runTrace(engine, [["Alice", offers(engine)[0]!]]);
    const seat = state.seats[0]!;
    expect(seat.hand).toHaveLength(7);
    expect(seat.hand.some((c) => c.id === "h1")).toBe(false);
    expect(seat.ashHeap?.some((c) => c.id === "h1")).toBe(true);
  });

  it("is used once during a turn, even with another Auspex card in hand", () => {
    const { state, engine } = table();
    state.seats[0]!.hand.push({ id: "h3", name: AUS });
    runTrace(engine, [["Alice", offers(engine)[0]!]]);
    expect(state.seats[0]!.hand.some((c) => c.id === "h3")).toBe(true);
    expect(offers(engine)).toEqual([]);
  });

  it("needs her to be ready", () => {
    expect(offers(table("V1", (s) => { find(s, "V1").inTorpor = true; }).engine)).toEqual([]);
  });

  it("is not offered during another Methuselah's turn", () => {
    const { state, engine } = table("M");
    runTrace(engine, [["Alice", "bleed:V1"]]);
    let asked = false;
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
      if (engine.decision()?.seat === "Bob") {
        asked = true;
        expect(offers(engine)).toEqual([]);
      }
      engine.choose(ids(engine).find((o) => o === "pass") ?? ids(engine)[0]!);
    }
    expect(asked).toBe(true);
  });
});
