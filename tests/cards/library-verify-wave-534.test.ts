/**
 * Wave 534 — TWDA archetype crypt (tier 0): Persia, Marta, Keith Moody,
 * Midget, Tupdog, Antonio d'Erlette, ten trait-only vampires, and
 * Approximation of Loyalty's two timing rulings. Official text:
 * data/vtes-raw.json.
 *
 * Rulings:
 * // LSJ 20090920-2 / RTR 20070707 (8711.200116): cost reductions apply
 * // unless they require an action.
 * // PIB 20150924-2 (9001.201393): a dual card is the Discipline it is
 * // played as.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function phase(state: GameState, name: "minion" | "unlock" | "influence", transfers = 4): VtesEngine {
  Object.assign(state.frames[0]!, {
    phase: name, unlockDone: true, edgeDone: true, unlockAbilitiesDone: name !== "unlock",
    ...(name === "influence" ? { transfersLeft: transfers } : {}),
  });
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

const retainer = (s: GameState, minion: string, name: string, id = `${name}-1`) => {
  const h = testRegistry[name]!;
  const entry = h.permanentEntry?.("basic") ?? { statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push({
    card: { id, name }, controller: find(s, minion).controller, owner: find(s, minion).controller,
    locked: false, usedThisPhase: false, statics: { ...entry.statics }, tags: [...entry.tags], life: 2,
  });
};

// ---------------------------------------------------------------------------
describe("Persia, The Beautiful Statue (201111)", () => {
  const P = "Persia, The Beautiful Statue (G3)";
  const paid = `ability:${P}:W-self:intercept`;

  /** V1 bleeds with `stealth`, W (Persia) blocks. */
  function block(stealth: number, blood = 3) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    state.seats[1]!.hand = [];
    const w = find(state, "W");
    withAbility(w, P);
    w.blood = blood;
    if (stealth > 0) find(state, "V1").attached.push({
      card: { id: "s", name: "Sneak" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: { stealth }, tags: [],
    });
    const e = phase(state, "minion");
    e.choose("bleed:V1");
    expect(walk(e, (i) => i === "block:W")).toBe(true);
    e.choose("block:W");
    return { state, e };
  }

  it("no permanent intercept: the +1 is bought", () => {
    expect(testRegistry[P]!.cryptEntry!().statics.intercept).toBeUndefined();
  });

  it("burns 1 blood for +1 intercept, once each action", () => {
    const { state, e } = block(2);
    expect(walk(e, (i) => i === paid)).toBe(true);
    e.choose(paid);
    expect(find(state, "W").blood).toBe(2);
    // Still one short of stealth 2, but the once-per-action use is spent.
    expect(walk(e, (i) => i.startsWith(`ability:${P}:`))).toBe(false);
  });

  it("the bought intercept makes a stealth-1 block succeed", () => {
    const { state, e } = block(1);
    expect(walk(e, (i) => i === paid)).toBe(true);
    e.choose(paid);
    for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat"); i++) step(e);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
  });

  it("not offered when intercept already suffices, or with no blood", () => {
    expect(walk(block(0).e, (i) => i === paid)).toBe(false);
    expect(walk(block(1, 0).e, (i) => i === paid)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Marta (200941)", () => {
  function eat(victimCap: number, diablerist = "V1") {
    const state = threeSeatGame();
    const marta = find(state, "V1");
    withAbility(marta, "Marta (G4)");
    Object.assign(marta, { capacity: 4, blood: 1 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 4, blood: 1 }));
    Object.assign(find(state, "W"), { capacity: victimCap, blood: 0, inTorpor: true });
    const e = phase(state, "minion");
    e.commitDiablerie(diablerist, "W");
    return { state, marta };
  }

  it("gains 1 blood after diablerizing an older vampire", () => {
    expect(eat(7).marta.blood).toBe(2);
  });

  it("not for an equal or younger victim", () => {
    expect(eat(4).marta.blood).toBe(1);
    expect(eat(3).marta.blood).toBe(1);
  });

  it("not when another vampire is the diablerist", () => {
    const { marta } = eat(7, "V2");
    expect(marta.blood).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe("Keith Moody (200767)", () => {
  const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("ability:Keith Moody"));
  /** Alice's unlock phase, Alice controls Keith; Bob is the prey. */
  function unlock(edge: string | null, blood = 2, keithAt = "V1") {
    const state = threeSeatGame();
    const k = find(state, keithAt);
    withAbility(k, "Keith Moody (G4)");
    k.blood = blood;
    state.edge = edge;
    const e = phase(state, "unlock");
    for (let i = 0; i < 6 && offers(e).length === 0 && ids(e).includes("pass"); i++) e.choose("pass");
    return { state, k, e };
  }

  it("the prey burns the Edge to burn 1 blood from Keith", () => {
    const { state, k, e } = unlock("Bob");
    expect(e.decision()!.seat).toBe("Bob");
    expect(offers(e)).toEqual(["ability:Keith Moody (G4):V1-self:burnedge:Bob"]);
    e.choose(offers(e)[0]!);
    expect(k.blood).toBe(1);
    expect(state.edge).toBe(null);
  });

  it("needs the Edge, and blood on Keith", () => {
    expect(offers(unlock(null).e)).toEqual([]);
    expect(offers(unlock("Carol").e)).toEqual([]);
    expect(offers(unlock("Bob", 0).e)).toEqual([]);
  });

  it("not during another Methuselah's unlock phase", () => {
    // Bob's Keith in Alice's unlock phase; Carol (his prey) holds the Edge.
    expect(offers(unlock("Carol", 2, "W").e)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("Midget (200985)", () => {
  const ANIMAL = "Raven Spy";
  const statics = (s: GameState, id: string) =>
    s.seats.flatMap((x) => x.minions).flatMap((m) => m.attached).find((p) => p.card.id === id)!;

  function table(midgetId: string) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    state.seats[1]!.hand = [];
    withAbility(find(state, midgetId), "Midget (G3)");
    retainer(state, "M", ANIMAL, "animal");
    retainer(state, "M", "J. S. Simmons, Esq.", "human");
    return { state, e: phase(state, "minion") };
  }

  it("every animal retainer card carries the animal tag", () => {
    const animals = ["Dog Pack", "Dread Mastiff", "Duma Rafiki", "Elephant Guardian", "Feral Hound",
      "Ilomba", "Jackal", "Murder of Crows", "Owl Companion", "Raptor", "Raven Spy", "Swarm", "Wolf Companion"];
    for (const name of animals) {
      const h = testRegistry[name]!;
      expect(h.permanentEntry?.("basic").tags ?? h.permanentTags, name).toContain("animal");
    }
  });

  it("while Midget acts, animal retainers lose their abilities, others keep theirs", () => {
    const { state, e } = table("V1");
    const before = { ...statics(state, "animal").statics };
    const human = { ...statics(state, "human").statics };
    expect(Object.keys(before).length).toBeGreaterThan(0);
    e.choose("bleed:V1");
    expect(statics(state, "animal").statics).toEqual({});
    expect(statics(state, "human").statics).toEqual(human);
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action"); i++) step(e);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(statics(state, "animal").statics).toEqual(before);
  });

  it("while Midget is in combat as the blocker too, not before", () => {
    const { state, e } = table("W");
    e.choose("bleed:V1");
    expect(statics(state, "animal").statics).not.toEqual({});
    expect(walk(e, (i) => i === "block:W")).toBe(true);
    e.choose("block:W");
    for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat"); i++) step(e);
    expect(statics(state, "animal").statics).toEqual({});
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) step(e);
    expect(statics(state, "animal").statics).not.toEqual({});
  });

  it("nothing is silenced when somebody else acts alone", () => {
    const { state, e } = table("W");
    e.choose("bleed:V1");
    expect(statics(state, "animal").statics).not.toEqual({});
  });
});

// ---------------------------------------------------------------------------
describe("Tupdog (201393)", () => {
  const T = "Tupdog (G3)";

  function table(phaseName: "minion" = "minion") {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    state.seats[1]!.hand = [];
    withAbility(find(state, "V1"), T);
    state.seats[0]!.crypt = [{ id: "c1", name: "Next Vampire", crypt: true, capacity: 3 } as never];
    return { state, e: phase(state, phaseName) };
  }

  it("may enter combat with any minion as a Ⓓ action", () => {
    const { e } = table();
    expect(ids(e).some((i) => i.startsWith(`act:${T}:`) && i.includes("W"))).toBe(true);
  });

  it("is not unique: two Tupdogs are never contested", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "V1"), T);
    withAbility(find(state, "W"), T);
    const e = phase(state, "minion");
    e.choose("bleed:V1");
    expect(find(state, "V1")).toBeDefined();
    expect(find(state, "W")).toBeDefined();
    // Control: an ordinary vampire name on two seats is contested.
    const s2 = threeSeatGame();
    s2.seats[0]!.hand = [];
    find(s2, "V1").name = "Persia, The Beautiful Statue (G3)";
    find(s2, "W").name = "Persia, The Beautiful Statue (G3)";
    const e2 = phase(s2, "minion");
    e2.decision();
    expect(s2.seats.flatMap((x) => x.minions).filter((m) => m.id === "V1" || m.id === "W")).toHaveLength(0);
  });

  it("burns after the end of your minion phase and draws from your crypt", () => {
    const { state, e } = table();
    e.choose("end");
    expect(find(state, "V1")).toBeUndefined();
    expect(state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("c1");
    expect(state.seats[0]!.crypt).toHaveLength(0);
  });

  it("another Methuselah's minion phase leaves Tupdog alone", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "W"), T);
    const e = phase(state, "minion");
    e.choose("end");
    expect(find(state, "W")).toBeDefined();
  });

  it("PIB 20150924-2 (9001.201393): [vis] cards cost Tupdog 1 less blood, others do not", () => {
    const { state, e } = table();
    const m = find(state, "V1");
    const price = (requires: string) => e.priceOf(
      { name: "x", bloodCost: 2, requiresDisciplines: () => [requires] } as never, null, undefined, m).blood;
    expect(price("vis")).toBe(1);
    expect(price("tha")).toBe(2);
    const other = find(state, "W");
    expect(e.priceOf({ name: "x", bloodCost: 2, requiresDisciplines: () => ["vis"] } as never, null, undefined, other).blood).toBe(2);
  });
});

// ---------------------------------------------------------------------------
describe("Antonio d'Erlette (200116)", () => {
  const A = "Antonio d'Erlette (G4)";
  const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`ability:${A}:`));
  const card = (name: string, id: string) => ({ id, name });

  function influence(setup: (s: GameState, a: MinionState) => void = () => {}, transfers = 4) {
    const state = threeSeatGame();
    const a = find(state, "V1");
    withAbility(a, A);
    Object.assign(a, { clan: "Tremere antitribu", capacity: 5, blood: 3 });
    state.seats[0]!.hand = [card("Nephandus", "neph"), card("Tara, The Hollow One", "tara")];
    state.seats[0]!.library = [card("Outcast Mage", "out"), card("Mehemet of the Ahl-i-Batin", "meh"),
      card("Govern the Unaligned", "gov")];
    state.seats[0]!.pool = 20;
    setup(state, a);
    return { state, a, e: phase(state, "influence", transfers) };
  }

  it("offers mage allies he could play, from hand and library", () => {
    const { e } = influence();
    const o = offers(e);
    expect(o).toContain(`ability:${A}:V1-self:hand:neph`);
    expect(o).toContain(`ability:${A}:V1-self:library:meh`);
    // Tara requires a Ravnos, Outcast Mage a Tremere; Govern is no ally.
    expect(o.some((i) => i.endsWith(":tara") || i.endsWith(":out") || i.endsWith(":gov"))).toBe(false);
  });

  it("puts the ally in play with its starting life and pays its cost and 4 transfers", () => {
    const { state, e } = influence();
    const cost = testRegistry["Mehemet of the Ahl-i-Batin"]!.poolCost!;
    e.choose(`ability:${A}:V1-self:library:meh`);
    const ally = find(state, "meh");
    expect(ally.kind).toBe("ally");
    expect(ally.blood).toBe(testRegistry["Mehemet of the Ahl-i-Batin"]!.allyEntry!(null).life);
    expect(state.seats[0]!.pool).toBe(20 - cost);
    expect(state.seats[0]!.library.map((c) => c.id).sort()).toEqual(["gov", "out"]);
    expect(offers(e)).toEqual([]);
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" && tf.transfersLeft).toBe(0);
  });

  it("from hand: the card leaves the hand", () => {
    const { state, e } = influence();
    e.choose(`ability:${A}:V1-self:hand:neph`);
    expect(find(state, "neph").kind).toBe("ally");
    expect(state.seats[0]!.hand.some((c) => c.id === "neph")).toBe(false);
  });

  it("needs 4 transfers, a ready Antonio and pool to survive the cost", () => {
    expect(offers(influence(() => {}, 3).e)).toEqual([]);
    expect(offers(influence((_s, a) => { a.inTorpor = true; }).e)).toEqual([]);
    const cheapest = Math.min(testRegistry["Nephandus"]!.poolCost!, testRegistry["Mehemet of the Ahl-i-Batin"]!.poolCost!);
    expect(offers(influence((s) => { s.seats[0]!.pool = cheapest; }).e)).toEqual([]);
  });

  it("LSJ 20090920-2 (8711.200116): a cost reduction needing no action applies", () => {
    const { state, e } = influence((s) => {
      s.seats[0]!.playCostMods = [{ amount: -1, pays: "pool", once: true }];
    });
    const cost = testRegistry["Nephandus"]!.poolCost!;
    e.choose(`ability:${A}:V1-self:hand:neph`);
    expect(state.seats[0]!.pool).toBe(20 - cost + 1);
    expect(state.seats[0]!.playCostMods).toEqual([]);
  });

  it("LSJ 20090920-2 (8711.200116): one that requires an action does not", () => {
    const { state, e } = influence((s) => {
      s.seats[0]!.playCostMods = [{ amount: -1, pays: "pool", actionOnly: true }];
    });
    const cost = testRegistry["Nephandus"]!.poolCost!;
    e.choose(`ability:${A}:V1-self:hand:neph`);
    expect(state.seats[0]!.pool).toBe(20 - cost);
  });
});

// ---------------------------------------------------------------------------
describe("wave 534 — trait-only vampires print no ability", () => {
  const vanilla: Array<[number, string]> = [
    [200211, "Independent."], [200468, "Laibon."], [201507, "Sabbat."], [201318, "Sabbat."],
    [200185, "Camarilla."], [201222, "Sabbat."], [200122, "Sabbat."], [200254, "Camarilla."],
    [201408, "Sabbat."], [200658, "Sabbat."],
  ];
  const all = raw as unknown as Array<{ id: number; name: string; card_text: string }>;
  for (const [id, text] of vanilla) {
    const card = all.find((c) => c.id === id)!;
    it(`${card.name} (${id}): text is "${text}" and the entry has no statics`, () => {
      expect(card.card_text).toBe(text);
      const handler = testRegistry[card.name]!;
      expect(handler.cryptEntry!().statics).toEqual({});
      expect(handler.abilityOptions).toBeUndefined();
    });
  }
});

// ---------------------------------------------------------------------------
describe("Approximation of Loyalty (100078) — announcement timing", () => {
  function announced() {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "apx", name: "Approximation of Loyalty" }, { id: "cond", name: "Conditioning" }];
    state.seats[0]!.library = [{ id: "new", name: "Sermon of Caine" }, { id: "new2", name: "Sermon of Caine" }];
    state.seats[1]!.hand = [];
    Object.assign(find(state, "V1"), { capacity: 8, blood: 5, disciplines: { pre: "basic", dom: "basic" } });
    Object.assign(find(state, "W"), { capacity: 5 });
    const e = phase(state, "minion");
    e.choose("bleed:V1");
    return { state, e };
  }
  const apx = (i: string) => i.startsWith("play:Approximation of Loyalty:basic");
  const cond = (i: string) => i.startsWith("play:Conditioning:basic");

  it("ANK 20190425 (7058.100078): as-announced, so not after a regular modifier", () => {
    const control = announced();
    expect(walk(control.e, apx)).toBe(true);
    const { e } = announced();
    expect(walk(e, cond)).toBe(true);
    e.choose(ids(e).find(cond)!);
    let offered = false;
    for (let i = 0; i < 30 && e.decision() && !ids(e).includes("end"); i++) {
      offered ||= ids(e).some(apx);
      step(e);
    }
    expect(offered).toBe(false);
  });

  it("ANK 20181208 (7059.100078): a played card is replaced before the next is offered", () => {
    const { state, e } = announced();
    expect(walk(e, apx)).toBe(true);
    e.choose(ids(e).find(apx)!);
    expect(walk(e, cond)).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "new")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "apx")).toBe(false);
  });
});
