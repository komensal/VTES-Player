/**
 * Wave 535 — TWDA archetype tier 0: Lessons in the Steel, Trochomancy, The
 * Slow Withering and eight G3/G4 crypt cards (Mina Grotius, Solomon Batanea,
 * Babalawo Alafin, Nicomedes, Erlik, Selena, Carna, Ladislas Toth).
 * Official text: data/vtes-raw.json.
 *
 * Rulings:
 * // ANK 20190625 (8336.101807): the additional cost is paid with the normal one.
 * // LSJ 20080805 (G00008): not replaced until the condition is met, even if burned.
 * // PIB 20121031 (G00009): the Gehenna requirement is checked only when played.
 * // LSJ 20090710 (8506.102026): the player picks the cards to remove.
 * // PIB 20120525 (8507.102026): the cards are removed immediately.
 * // tasks 8508 / 8510 / 8511.102026 are not Trochomancy rulings
 * //   (rules:lookup prints only the two above): not applicable.
 * // LSJ 20080526, LSJ 20100902, ANK 20180626-1 (8773.200434): Erlik's
 * //   distribution comes before he enters a contest.
 * // LSJ 20070322, ANK 20180807 (G00012): Black Hand is a trait, not a title —
 * //   black-hand-traits.test.ts.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const has = (e: VtesEngine, part: string) => ids(e).some((o) => o.includes(part));
const pick = (e: VtesEngine, part: string) => {
  const o = ids(e).find((x) => x.includes(part));
  if (!o) throw new Error(`no option ${part} in ${ids(e).join(", ")}`);
  e.choose(o);
};
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function entry(id: string, name: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay {
  const h = testRegistry[name];
  return {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h?.permanentStatics ?? {}, tags: h?.permanentTags ?? [], ...extra,
  };
}

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

type Phase = "minion" | "unlock" | "influence" | "master" | "discard";
function phase(state: GameState, name: Phase, transfers = 4): VtesEngine {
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

const cards = (prefix: string, names: string[]) => names.map((name, i) => ({ id: `${prefix}${i}`, name }));

// ---------------------------------------------------------------------------
describe("Lessons in the Steel (101096)", () => {
  function fight(opts: { disciplines?: MinionState["disciplines"]; foeStrength?: number } = {}) {
    const state = threeSeatGame();
    state.seats[0]!.hand = cards("l", ["Lessons in the Steel", "Lessons in the Steel"]);
    state.seats[1]!.hand = cards("b", ["Deflection", "Conditioning"]);
    const v = find(state, "V1");
    v.disciplines = opts.disciplines ?? { aus: "superior", for: "superior" };
    v.blood = 4;
    find(state, "W").strength = opts.foeStrength ?? 1;
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    expect(walk(e, (id) => id === "block:W")).toBe(true);
    e.choose("block:W");
    return { state, e };
  }
  const play = (mode: string) => `play:Lessons in the Steel:${mode}`;
  const combat = (s: GameState) => s.frames.find((f) => f.kind === "combat") as
    Extract<GameState["frames"][number], { kind: "combat" }>;

  it("is offered to the damaged vampire's controller: hand looked at, press gained", () => {
    const { state, e } = fight();
    expect(walk(e, (id) => id.startsWith(play("basic")))).toBe(true);
    expect(e.decision()!.seat).toBe("Alice");
    expect(e.decision()!.window).toBe("combat.afterDamageTaken");
    pick(e, play("basic"));
    for (let i = 0; i < 6 && !state.eventLog.some((x) => x.type === "CardsRevealed"); i++) step(e);
    const seen = state.eventLog.find((x) => x.type === "CardsRevealed");
    expect(seen).toMatchObject({ to: "Alice", cards: ["b0", "b1"] });
    expect(combat(state).presses.acting).toBe(1);
    // Basic discards nothing.
    expect(state.seats[1]!.hand).toHaveLength(2);
    // "only one Lessons in the Steel each round"
    expect(has(e, "play:Lessons in the Steel")).toBe(false);
  });

  it("superior: that Methuselah discards the card of your choice", () => {
    const { state, e } = fight();
    expect(walk(e, (id) => id.startsWith(play("superior")))).toBe(true);
    pick(e, play("superior"));
    expect(walk(e, (id) => id.includes("handLesson"))).toBe(true);
    expect(e.decision()!.seat).toBe("Alice");
    expect(ids(e)).toHaveLength(2);
    pick(e, "handLesson:b1");
    expect(state.seats[1]!.hand.map((c) => c.id)).toEqual(["b0"]);
    expect(combat(state).presses.acting).toBe(1);
  });

  it("needs both Auspex and Fortitude; superior needs both superior", () => {
    for (const d of [{ aus: "superior" }, { for: "superior" }] as MinionState["disciplines"][]) {
      const { e } = fight({ disciplines: d });
      expect(walk(e, (id) => id.startsWith("play:Lessons in the Steel"))).toBe(false);
    }
    const { e } = fight({ disciplines: { aus: "basic", for: "superior" } });
    expect(walk(e, (id) => id.startsWith(play("basic")))).toBe(true);
    expect(has(e, play("superior"))).toBe(false);
  });

  it("is not offered when all the damage is prevented", () => {
    const { state, e } = fight();
    state.seats[0]!.hand.push({ id: "skin", name: "Skin of Steel" });
    expect(walk(e, (id) => id.startsWith("play:Skin of Steel"))).toBe(true);
    pick(e, "play:Skin of Steel:basic");
    expect(walk(e, (id) => id.startsWith("play:Lessons in the Steel"))).toBe(false);
    expect(find(state, "V1").blood).toBe(4 - 1); // Skin of Steel's own cost only
  });

  it("is not offered when no damage is inflicted", () => {
    const { e } = fight({ foeStrength: 0 });
    expect(walk(e, (id) => id.startsWith("play:Lessons in the Steel"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Trochomancy (102026)", () => {
  function bleed(ash: number, disciplines: MinionState["disciplines"]) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "t", name: "Trochomancy" }, { id: "c1", name: "Conditioning" }];
    state.seats[1]!.hand = [];
    state.seats[1]!.ashHeap = cards("a", Array.from({ length: ash }, (_, i) => `Junk ${i}`));
    const v = find(state, "V1");
    v.disciplines = { dom: "basic", ...disciplines };
    v.blood = 4;
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    walk(e, (id) => id.startsWith("play:Trochomancy") || id.startsWith("play:Conditioning") || id === "block:W");
    return { state, e };
  }
  const offered = (e: VtesEngine) => ids(e).filter((o) => o.startsWith("play:Trochomancy"));
  const amount = (s: GameState) => s.eventLog.filter((x) => x.type === "BleedAmountModified")
    .reduce((n, x) => n + (x.type === "BleedAmountModified" ? x.delta : 0), 0);

  function purge(e: VtesEngine): number {
    expect(walk(e, (id) => id.includes("ashPurge"))).toBe(true);
    let n = 0;
    for (; has(e, "ashPurge"); n++) pick(e, "ashPurge");
    return n;
  }

  it("[nec] removes thirteen cards of the player's choice, at once, for +1 (LSJ 20090710, PIB 20120525)", () => {
    const { state, e } = bleed(15, { nec: "basic" });
    expect(offered(e)).toHaveLength(1);
    pick(e, "play:Trochomancy:basic");
    expect(walk(e, (id) => id.includes("ashPurge"))).toBe(true);
    expect(e.decision()!.seat).toBe("Alice");
    expect(ids(e)).toHaveLength(15);
    pick(e, "ashPurge:a14");
    expect(state.seats[1]!.ashHeap!.some((c) => c.id === "a14")).toBe(false);
    for (let i = 1; i < 13; i++) pick(e, "ashPurge");
    expect(has(e, "ashPurge")).toBe(false);
    expect(state.seats[1]!.ashHeap).toHaveLength(2);
    expect(amount(state)).toBe(1);
    expect(state.seats[1]!.pool).toBe(10); // removed before the bleed resolves
    // limited: Conditioning cannot add a second limited bonus
    expect(walk(e, (id) => id.startsWith("play:Conditioning"))).toBe(false);
  });

  it("[aus][nec] needs only seven; [AUS][NEC] is +2 for seven", () => {
    const basic = bleed(7, { aus: "basic", nec: "basic" });
    expect(offered(basic.e)).toHaveLength(1);
    expect(offered(basic.e)[0]).toContain("basic");
    pick(basic.e, "play:Trochomancy");
    expect(purge(basic.e)).toBe(7);
    expect(amount(basic.state)).toBe(1);

    const sup = bleed(9, { aus: "superior", nec: "superior" });
    pick(sup.e, "play:Trochomancy:superior");
    expect(purge(sup.e)).toBe(7);
    expect(amount(sup.state)).toBe(2);
    expect(sup.state.seats[1]!.ashHeap).toHaveLength(2);
  });

  it("is not offered with too few cards, without Necromancy, or outside a bleed", () => {
    expect(offered(bleed(12, { nec: "superior" }).e)).toHaveLength(0);
    expect(offered(bleed(6, { aus: "superior", nec: "superior" }).e)).toHaveLength(0);
    expect(offered(bleed(13, { aus: "superior" }).e)).toHaveLength(0);
    expect(offered(bleed(13, { nec: "basic" }).e)).toHaveLength(1);
    const { state } = bleed(13, { nec: "basic" });
    state.seats[0]!.ashHeap = [];
    const fresh = threeSeatGame();
    fresh.seats[0]!.hand = [{ id: "t", name: "Trochomancy" }];
    fresh.seats[1]!.ashHeap = cards("a", Array.from({ length: 13 }, (_, i) => `Junk ${i}`));
    Object.assign(find(fresh, "V1"), { disciplines: { nec: "basic" }, blood: 1 });
    const e = new VtesEngine(fresh, testRegistry);
    e.choose("hunt:V1");
    expect(walk(e, (id) => id.startsWith("play:Trochomancy"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("The Slow Withering (101807)", () => {
  const SW = "The Slow Withering";
  function master(other: boolean) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "sw", name: SW }];
    state.seats[0]!.library = [{ id: "next", name: "Conditioning" }];
    if (other) state.seats[1]!.permanents.push(entry("g", "Dragonbound"));
    Object.assign(state.frames[0]!, { discardActionsLeft: 1 });
    return { state, e: phase(state, "discard") };
  }

  it("needs another Gehenna event to be played, and stays when that one leaves (PIB 20121031)", () => {
    expect(has(master(false).e, `play:${SW}`)).toBe(false);
    const { state, e } = master(true);
    pick(e, `play:${SW}`);
    for (let i = 0; i < 6 && !state.seats[0]!.permanents.some((p) => p.card.name === SW); i++) step(e);
    e.emit({ type: "PermanentBurned", cardId: "g", name: "Dragonbound" });
    expect(state.seats[0]!.permanents.some((p) => p.card.name === SW)).toBe(true);
  });

  it("is not replaced until a diablerie, even if burned first (LSJ 20080805)", () => {
    const { state, e } = master(true);
    pick(e, `play:${SW}`);
    for (let i = 0; i < 6 && !state.seats[0]!.permanents.some((p) => p.card.name === SW); i++) step(e);
    expect(state.seats[0]!.library).toHaveLength(1);
    e.emit({ type: "PermanentBurned", cardId: "sw", name: SW });
    expect(state.seats[0]!.library).toHaveLength(1);
    e.emit({ type: "DiablerieCommitted", diablerist: "V1", victim: "M" } as never);
    expect(state.seats[0]!.library).toHaveLength(0);
  });

  it("a diablerist ignores it only until a Gehenna event is played", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "db", name: "Dragonbound" }];
    state.seats[2]!.permanents.push(entry("sw", SW));
    find(state, "V1").ignoresGehennaTax = true;
    Object.assign(state.frames[0]!, { discardActionsLeft: 1 });
    const e = phase(state, "discard");
    expect(find(state, "V1").ignoresGehennaTax).toBe(true);
    pick(e, "play:Dragonbound");
    for (let i = 0; i < 6 && find(state, "V1").ignoresGehennaTax; i++) step(e);
    expect(find(state, "V1").ignoresGehennaTax).toBe(false);
  });

  function deflect(blood: number, superior: boolean, withering: boolean) {
    const state = threeSeatGame();
    if (withering) state.seats[2]!.permanents.push(entry("sw", SW));
    const w = find(state, "W");
    w.blood = blood;
    w.disciplines = { dom: superior ? "superior" : "basic" };
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    walk(e, (id) => id.startsWith("play:Deflection"));
    return { state, e };
  }

  it("superior-Discipline cards cost +1 blood, paid with the normal cost (ANK 20190625)", () => {
    // Deflection costs 1: superior under Withering needs 2.
    expect(has(deflect(1, true, false).e, "play:Deflection:superior")).toBe(true);
    expect(has(deflect(1, true, true).e, "play:Deflection:superior")).toBe(false);
    const { state, e } = deflect(3, true, true);
    pick(e, "play:Deflection:superior");
    for (let i = 0; i < 4 && find(state, "W").blood === 3; i++) step(e);
    expect(find(state, "W").blood).toBe(1);
  });

  it("basic-level cards are not taxed", () => {
    expect(has(deflect(1, false, true).e, "play:Deflection:basic")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Carna, The Princess Witch (200248)", () => {
  const C = "Carna, The Princess Witch (G3)";
  const burn = `ability:${C}:W-self:phase:0`;
  function unlock(opts: { torpor?: boolean; retainer?: boolean } = {}) {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Bob" });
    const w = find(state, "W");
    withAbility(w, C);
    Object.assign(w, { blood: 2, inTorpor: opts.torpor === true });
    w.attached.push(entry("eq", ".44 Magnum", { controller: "Bob" }));
    if (opts.retainer !== false) w.attached.push(entry("ret", "Raven Spy", { controller: "Bob", life: 1 }));
    return { state, e: phase(state, "unlock") };
  }

  it("burns one of her retainers in her unlock phase to gain 2 blood, once", () => {
    const { state, e } = unlock();
    expect(ids(e).filter((o) => o.startsWith(burn))).toEqual([`${burn}:ret`]);
    pick(e, `${burn}:ret`);
    expect(find(state, "W").blood).toBe(4);
    expect(find(state, "W").attached.some((p) => p.card.id === "ret")).toBe(false);
    expect(find(state, "W").attached.some((p) => p.card.id === "eq")).toBe(true);
    expect(has(e, burn)).toBe(false);
  });

  it("not without a retainer, and not from torpor", () => {
    expect(has(unlock({ retainer: false }).e, burn)).toBe(false);
    expect(has(unlock({ torpor: true }).e, burn)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Solomon Batanea (201305)", () => {
  const S = "Solomon Batanea (G4)";
  const move = `ability:${S}:V1-self:phase:0`;
  function influence(transfers: number, torpor = false) {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, S);
    v.inTorpor = torpor;
    state.seats[1]!.uncontrolled = [
      { card: makeMinion("U", "Bob", { capacity: 6 }), counters: 3 },
      { card: makeMinion("E", "Bob", { capacity: 6 }), counters: 0 },
    ];
    state.seats[2]!.uncontrolled = [{ card: makeMinion("P", "Carol", { capacity: 6 }), counters: 3 }];
    return { state, e: phase(state, "influence", transfers) };
  }

  it("moves prey uncontrolled blood to the prey's pool, two transfers each, repeatedly", () => {
    const { state, e } = influence(4);
    // Only the prey's, only those holding blood, and never by name.
    expect(ids(e).filter((o) => o.startsWith(move))).toEqual([`${move}:U`]);
    expect(e.decision()!.options.find((o) => o.id === `${move}:U`)!.label).not.toContain("uncontrolled vampire U");
    pick(e, `${move}:U`);
    expect(state.seats[1]!.uncontrolled[0]!.counters).toBe(2);
    expect(state.seats[1]!.pool).toBe(11);
    pick(e, `${move}:U`);
    expect(state.seats[1]!.pool).toBe(12);
    expect(state.seats[0]!.pool).toBe(10);
    expect(has(e, move)).toBe(false); // transfers spent
  });

  it("not with one transfer, and not from torpor", () => {
    expect(has(influence(1).e, move)).toBe(false);
    expect(has(influence(2).e, move)).toBe(true);
    expect(has(influence(4, true).e, move)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Babalawo Alafin (200158)", () => {
  const B = "Babalawo Alafin (G4)";
  const act = `ability:${B}:V1-self:phase:0`;
  const seven = (p: string, names: string[]) =>
    cards(p, [...names, ...Array.from({ length: 7 - names.length }, (_, i) => `Filler ${i}`)]);
  function unlock(names: string[], torpor = false) {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, B);
    v.inTorpor = torpor;
    state.seats[0]!.hand = seven("a", names);
    state.seats[1]!.hand = seven("b", []);
    state.seats[2]!.hand = seven("c", []);
    state.seats[0]!.library = cards("lib", ["X", "Y", "Z"]);
    return { state, e: phase(state, "unlock") };
  }

  it("two identical cards: draw two, others' hands shrink until their unlock phase", () => {
    const { state, e } = unlock(["Deflection", "Deflection"]);
    pick(e, `${act}:a0`);
    pick(e, "discardSecond:a1");
    expect(state.seats[0]!.hand).toHaveLength(7);
    expect(state.seats[0]!.library).toHaveLength(1);
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(handSizeOf(state, "Bob")).toBe(6);
    expect(handSizeOf(state, "Carol")).toBe(6);
    // Discard down at once (p. 7).
    for (let i = 0; i < 4 && has(e, "choice:"); i++) pick(e, "choice:");
    expect(state.seats[1]!.hand).toHaveLength(6);
    expect(state.seats[2]!.hand).toHaveLength(6);
    expect(has(e, act)).toBe(false); // once per unlock phase
    // Bob's next unlock phase ends it for Bob only.
    for (let i = 0; i < 200; i++) {
      const tf = state.frames[0]!;
      if (tf.kind === "turn" && tf.seat === "Bob" && tf.phase !== "unlock") break;
      step(e);
    }
    expect(handSizeOf(state, "Bob")).toBe(7);
    expect(handSizeOf(state, "Carol")).toBe(6);
  });

  it("two different cards: just the cycle", () => {
    const { state, e } = unlock(["Deflection", "Conditioning"]);
    pick(e, `${act}:a0`);
    pick(e, "discardSecond:a1");
    expect(state.seats[0]!.hand).toHaveLength(7);
    expect(state.seats[0]!.library).toHaveLength(1);
    expect(handSizeOf(state, "Bob")).toBe(7);
  });

  it("not from torpor", () => {
    expect(has(unlock([], true).e, act)).toBe(false);
    expect(has(unlock([]).e, act)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Nicomedes (201057)", () => {
  const N = "Nicomedes (G4)";
  const act = `ability:${N}:V1-self:phase:0:shuffle`;
  function at(name: Phase, opts: { blood?: number; seat?: string } = {}) {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, N);
    v.blood = opts.blood ?? 3;
    state.seats[0]!.hand = cards("h", ["Deflection", "Conditioning"]);
    state.seats[0]!.library = cards("l", ["1", "2", "3", "4", "5", "6"]);
    if (opts.seat) Object.assign(state.frames[0]!, { seat: opts.seat });
    return { state, e: phase(state, name) };
  }

  it("burns 1 blood, shuffles the hand in and draws up, again if wanted", () => {
    const { state, e } = at("minion");
    pick(e, act);
    expect(find(state, "V1").blood).toBe(2);
    expect(state.seats[0]!.hand).toHaveLength(7);
    expect(state.seats[0]!.library).toHaveLength(1);
    const total = [...state.seats[0]!.hand, ...state.seats[0]!.library].map((c) => c.id).sort();
    expect(total).toEqual(["h0", "h1", "l0", "l1", "l2", "l3", "l4", "l5"]);
    // The whole hand went into the library before the shuffle.
    expect(state.eventLog.flatMap((x) => (x.type === "CardPlacedOnLibraryTop" ? [x.cardId] : []))).toEqual(["h0", "h1"]);
    expect(has(e, act)).toBe(true);
  });

  it("also in the middle of an action on your turn", () => {
    const { e } = at("minion");
    e.choose("bleed:V1");
    expect(walk(e, (id) => id === act)).toBe(true);
    expect(e.decision()!.window.startsWith("action.")).toBe(true);
  });

  it("any phase of your turn, never another's, and not without blood", () => {
    expect(has(at("master").e, act)).toBe(true);
    expect(has(at("influence").e, act)).toBe(true);
    expect(has(at("minion", { blood: 0 }).e, act)).toBe(false);
    expect(walk(at("minion", { seat: "Bob" }).e, (id) => id === act)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Erlik (200434)", () => {
  const E = "Erlik (G3)";
  const HoS = "Harbinger of Skulls";
  function enter(opts: { rival?: boolean } = {}) {
    const state = threeSeatGame();
    const erlik = makeMinion("K", "Alice", { capacity: 10, clan: HoS });
    withAbility(erlik, E);
    state.seats[0]!.uncontrolled = [
      { card: erlik, counters: 10 },
      { card: makeMinion("H", "Alice", { capacity: 8, clan: HoS }), counters: 0 },
      { card: makeMinion("O", "Alice", { capacity: 8, clan: "Ventrue" }), counters: 0 },
    ];
    if (opts.rival) {
      const other = makeMinion("K2", "Bob", { capacity: 10, clan: HoS });
      withAbility(other, E);
      state.seats[1]!.minions.push(other);
    }
    const e = phase(state, "influence");
    e.choose("inf:out:K");
    return { state, e };
  }
  const counters = (s: GameState, id: string) => s.seats[0]!.uncontrolled.find((u) => u.card.id === id)!.counters;

  it("moves up to 5 of his blood to your uncontrolled Harbingers only", () => {
    const { state, e } = enter();
    expect(ids(e).filter((o) => o.includes("entryBlood")).map((o) => o.split(":").at(-1))).toEqual(["H", "done"]);
    for (let i = 0; i < 5; i++) pick(e, "entryBlood:H");
    expect(has(e, "entryBlood")).toBe(false);
    expect(counters(state, "H")).toBe(5);
    expect(counters(state, "O")).toBe(0);
    expect(find(state, "K").blood).toBe(5);
    expect(state.seats[0]!.pool).toBe(10);
  });

  it("may stop early", () => {
    const { state, e } = enter();
    pick(e, "entryBlood:H");
    pick(e, "entryBlood:done");
    expect(has(e, "entryBlood")).toBe(false);
    expect(find(state, "K").blood).toBe(9);
  });

  it("is used before he enters contest (LSJ 20080526, LSJ 20100902, ANK 20180626-1)", () => {
    const { state, e } = enter({ rival: true });
    expect(has(e, "entryBlood:H")).toBe(true);
    for (let i = 0; i < 5; i++) pick(e, "entryBlood:H");
    expect(counters(state, "H")).toBe(5);
    expect(state.seats[0]!.minions.some((m) => m.id === "K")).toBe(false); // now contested
  });

  it("keeps +1 bleed and +1 hand size", () => {
    expect(testRegistry[E]!.cryptEntry!().statics).toMatchObject({ bleed: 1, handSize: 1 });
  });
});

// ---------------------------------------------------------------------------
describe("Mina Grotius (200992)", () => {
  const M = "Mina Grotius (G3)";
  function mina() {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, M);
    Object.assign(v, { capacity: 10, blood: 1 });
    return { state, e: new VtesEngine(state, testRegistry) };
  }

  it("gains 3 blood when a prey's or predator's vampire is burned", () => {
    const { state, e } = mina();
    e.emit({ type: "MinionBurned", minion: "M" });
    expect(find(state, "V1").blood).toBe(4);
    e.emit({ type: "MinionBurned", minion: "N" });
    expect(find(state, "V1").blood).toBe(7);
  });

  it("not for your own vampire or an ally", () => {
    const { state, e } = mina();
    state.seats[0]!.minions.push(makeMinion("own", "Alice"));
    find(state, "M").kind = "ally";
    e.emit({ type: "MinionBurned", minion: "own" });
    e.emit({ type: "MinionBurned", minion: "M" });
    expect(find(state, "V1").blood).toBe(1);
  });

  it("once each action may burn 1 blood for +1 bleed", () => {
    const { state, e } = mina();
    find(state, "V1").blood = 3;
    e.choose("bleed:V1");
    expect(walk(e, (id) => id.includes("bleedForBlood"))).toBe(true);
    pick(e, "bleedForBlood");
    expect(find(state, "V1").blood).toBe(2);
    expect(walk(e, (id) => id.includes("bleedForBlood"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Selena (201261)", () => {
  function hit(werewolf: boolean, selena = true) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    state.seats[1]!.hand = [];
    const v = find(state, "V1");
    if (selena) withAbility(v, "Selena (G3)");
    v.blood = 5;
    const w = find(state, "W");
    w.kind = "ally";
    w.blood = 4;
    w.attached.push({ card: { id: w.id, name: "wolf body" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: {}, tags: werewolf ? ["werewolf"] : ["animal"] });
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    expect(walk(e, (id) => id === "block:W")).toBe(true);
    e.choose("block:W");
    for (let i = 0; i < 40 && e.decision() && !ids(e).includes("end"); i++) step(e);
    return find(state, "V1");
  }

  it("damage from a werewolf is aggravated: 1 aggravated damage sends her to torpor", () => {
    expect(hit(true).inTorpor).toBe(true);
  });

  it("from anyone else it is normal, and a werewolf hurts others normally", () => {
    expect(hit(false).inTorpor).toBe(false);
    expect(hit(true, false).inTorpor).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Ladislas Toth, The Torch (200803)", () => {
  it("prints only his title: an archbishop with no ability", () => {
    const card = (raw as unknown as Array<{ id: number; title?: string; card_text: string }>)
      .find((c) => c.id === 200803)!;
    expect(card.title).toBe("Archbishop");
    expect(card.card_text).toBe("Sabbat Archbishop of Frankfurt.");
    expect(testRegistry["Ladislas Toth, The Torch (G3)"]!.cryptEntry!().statics).toEqual({});
  });
});
