/**
 * Wave 537 — Sudario Refraction, Mylan Horseed, Repo Man, and TWDA tier-0
 * crypt: Céleste Lamontagne, Dark Selina, Talbot (G5), Joseph Fischer,
 * Henri Lavenant, Andrew Emory, Lord Vauxhall. Official text:
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth, handSizeOf } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import catalog from "../../src/cards/catalog.json";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: SeatId) => s.seats.find((x) => x.id === id)!;
const combat = (s: GameState) => s.frames.find((f): f is CombatFrame => f.kind === "combat");
const action = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;

const printedTraits = (id: number) => {
  const all = Object.values((catalog as unknown as { cards?: unknown }).cards ?? catalog) as Array<{ id: number; sect: string | null; title: string | null }>;
  const c = all.find((x) => x.id === id)!;
  return [c.sect, c.title];
};

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function addAlly(s: GameState, seat: SeatId, name: string, id: string): MinionState {
  const st = testRegistry[name]!.allyEntry!("basic");
  const m = makeAlly(id, seat, st.life, { name, strength: st.strength, bleedAmount: st.bleed });
  m.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: st.statics, tags: st.tags });
  seatOf(s, seat).minions.push(m);
  return m;
}

function game(): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) s.hand = [];
  return state;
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

function finish(e: VtesEngine): void {
  for (let i = 0; i < 80 && e.decision() && !ids(e).includes("end"); i++) step(e);
}

// ---------------------------------------------------------------------------
describe("Sudario Refraction (101895)", () => {
  const NAME = "Sudario Refraction";
  const FILL = ["f1", "f2", "f3", "f4", "f5", "f6"];
  const LIB = Array.from({ length: 10 }, (_, i) => `lib${i}`);
  const CHOSEN = ["Conditioning", "Sport Bike", "Helicopter"];

  function setup(ash: string[], library = LIB, clan = "Giovanni") {
    const state = game();
    find(state, "V1").clan = clan;
    const a = seatOf(state, "Alice");
    a.hand = [{ id: "SR", name: NAME }, ...FILL.map((n) => ({ id: n, name: n }))];
    a.library = library.map((name, i) => ({ id: `L${i}`, name }));
    a.ashHeap = ash.map((name, i) => ({ id: `A${i}`, name }));
    return state;
  }
  const playOption = (e: VtesEngine) => ids(e).find((o) => o.startsWith(`play:${NAME}:`));
  const pick = (e: VtesEngine, name: string) => {
    expect(walk(e, (o) => o === `choice:${NAME}:SR:name:${name}`)).toBe(true);
    e.choose(`choice:${NAME}:SR:name:${name}`);
  };
  function play(state: GameState, names: string[]): VtesEngine {
    const e = start(state);
    e.choose(playOption(e)!);
    for (const n of names) pick(e, n);
    return e;
  }

  it("needs a Giovanni and three library cards in the ash heap", () => {
    expect(playOption(start(setup(CHOSEN)))).toBeDefined();
    expect(playOption(start(setup(CHOSEN.slice(0, 2))))).toBeUndefined();
    expect(playOption(start(setup(CHOSEN, LIB, "Brujah")))).toBeUndefined();
  });

  it("LSJ 20050422: the names are chosen as the action is declared, before anyone reacts", () => {
    const state = setup([...CHOSEN, "Obedience"]);
    const e = start(state);
    e.choose(playOption(e)!);
    for (const n of CHOSEN) {
      expect(walk(e, (o) => o.startsWith(`choice:${NAME}:`))).toBe(true);
      expect(e.decision()!.seat).toBe("Alice");
      // The current Sudario is never a choice.
      expect(ids(e)).not.toContain(`choice:${NAME}:SR:name:${NAME}`);
      expect(ids(e)).not.toContain("block:M");
      pick(e, n);
    }
    expect(JSON.parse(action(state)!.card!.params["chosen"]!)).toEqual(CHOSEN);
    expect(currentStealth(state, action(state)!.actionId)).toBe(1);
  });

  it("moves the three chosen cards to the library, discards three at random, then draws them", () => {
    const state = setup([...CHOSEN, "Obedience"]);
    finish(play(state, CHOSEN));
    const a = seatOf(state, "Alice");
    const hand = a.hand.map((c) => c.name);
    for (const n of CHOSEN) expect(hand).toContain(n);
    expect(a.hand).toHaveLength(7);
    // Obedience, the three discards and the Sudario itself.
    expect(a.ashHeap!.map((c) => c.name)).toContain("Obedience");
    expect(a.ashHeap).toHaveLength(5);
    for (const n of CHOSEN) expect(a.ashHeap!.map((c) => c.name)).not.toContain(n);
  });

  it("a name can be chosen as often as there are copies, and no more", () => {
    const state = setup(["Obedience", "Obedience", "Sport Bike"]);
    const e = play(state, ["Obedience", "Obedience"]);
    expect(walk(e, (o) => o.startsWith(`choice:${NAME}:`))).toBe(true);
    expect(ids(e)).toEqual([`choice:${NAME}:SR:name:Sport Bike`]);
  });

  it("ANK 20230105: any copy of a named card is fetched — another Sudario Refraction too", () => {
    const state = setup([NAME, "Sport Bike", "Helicopter"]);
    finish(play(state, [NAME, "Sport Bike", "Helicopter"]));
    const a = seatOf(state, "Alice");
    expect(a.hand.map((c) => c.id)).toContain("A0");
    // The played one stays in the ash heap.
    expect(a.ashHeap!.map((c) => c.id)).toContain("SR");
  });

  it("LSJ 20090722: a named card gone at resolution is skipped; the rest and the discards happen", () => {
    const state = setup([...CHOSEN]);
    const e = play(state, CHOSEN);
    const a = seatOf(state, "Alice");
    a.ashHeap = a.ashHeap!.filter((c) => c.name !== "Helicopter");
    finish(e);
    const hand = a.hand.map((c) => c.name);
    expect(hand).toContain("Conditioning");
    expect(hand).toContain("Sport Bike");
    expect(hand).not.toContain("Helicopter");
    expect(a.ashHeap!.filter((c) => FILL.includes(c.name) || c.name.startsWith("lib")).length).toBe(3);
  });

  it("LSJ 20080612-2: with an empty library, returned cards are drawn up to hand size before the discard", () => {
    const state = setup(CHOSEN, []);
    finish(play(state, CHOSEN));
    const log = state.eventLog.map((ev) => ev.type);
    const moved = state.eventLog.findIndex((ev) => ev.type === "AshHeapCardToLibrary");
    expect(moved).toBeGreaterThanOrEqual(0);
    const after = log.slice(moved);
    expect(after.indexOf("CardDrawn")).toBeGreaterThanOrEqual(0);
    expect(after.indexOf("CardDrawn")).toBeLessThan(after.indexOf("CardDiscarded"));
    expect(seatOf(state, "Alice").library).toHaveLength(0);
  });

  it("ANK 20230105: the current Sudario is never the copy fetched", () => {
    const state = setup([NAME, "Sport Bike", "Helicopter"]);
    const e = play(state, [NAME, "Sport Bike", "Helicopter"]);
    const a = seatOf(state, "Alice");
    a.ashHeap = a.ashHeap!.filter((c) => c.id !== "A0");
    // The played card waits in the ash heap, a same-named copy all but in name.
    if (!a.ashHeap.some((c) => c.id === "SR")) a.ashHeap.unshift({ id: "SR", name: NAME });
    finish(e);
    expect(a.hand.map((c) => c.id)).not.toContain("SR");
    expect(a.library.map((c) => c.id)).not.toContain("SR");
    expect(a.ashHeap!.map((c) => c.id)).toContain("SR");
  });

  it("a blocked Sudario moves nothing", () => {
    const state = setup(CHOSEN);
    const e = play(state, CHOSEN);
    find(state, "M").attached.push({ card: { id: "i", name: "i" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
    expect(walk(e, (o) => o === "block:M")).toBe(true);
    e.choose("block:M");
    finish(e);
    expect(seatOf(state, "Alice").ashHeap!.map((c) => c.name)).toEqual(expect.arrayContaining(CHOSEN));
  });
});

// ---------------------------------------------------------------------------
describe("Mylan Horseed (101261)", () => {
  const PREFIX = "act:Mylan Horseed:x:";

  function setup(owner: "V1" | "M", patch: Partial<MinionState> = {}) {
    const state = game();
    addAlly(state, "Alice", "Mylan Horseed", "x");
    Object.assign(find(state, owner), { sect: "sabbat", capacity: 8, locked: true, ...patch });
    return state;
  }
  const unlock = (e: VtesEngine) => ids(e).find((o) => o.startsWith(PREFIX));

  it("has 1 life, 0 strength, 1 bleed", () => {
    const m = find(setup("V1"), "x");
    expect([m.blood, m.strength, m.bleedAmount]).toEqual([1, 0, 1]);
  });

  it("PIB 20121028: unlocking his controller's own vampire is undirected, at +1 stealth", () => {
    const state = setup("V1");
    const e = start(state);
    e.choose(unlock(e)!);
    expect(action(state)!.directed).toBe(false);
    expect(currentStealth(state, action(state)!.actionId)).toBe(1);
    finish(e);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("PIB 20121028: unlocking another Methuselah's vampire is directed", () => {
    const state = setup("M");
    const e = start(state);
    e.choose(unlock(e)!);
    expect(action(state)!.directed).toBe(true);
    expect(action(state)!.target).toBe("Bob");
    finish(e);
    expect(find(state, "M").locked).toBe(false);
  });

  it("only a READY, locked, non-Camarilla vampire of capacity 8 or more", () => {
    expect(unlock(start(setup("M")))).toBeDefined();
    expect(unlock(start(setup("M", { inTorpor: true })))).toBeUndefined();
    expect(unlock(start(setup("M", { locked: false })))).toBeUndefined();
    expect(unlock(start(setup("M", { sect: "camarilla" })))).toBeUndefined();
    expect(unlock(start(setup("M", { capacity: 7 })))).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
describe("Repo Man (101605)", () => {
  it("is a unique 1-life ghoul with 0 strength and 0 bleed for 1 blood", () => {
    const h = testRegistry["Repo Man"]!;
    const st = h.allyEntry!("basic");
    expect([st.life, st.strength, st.bleed]).toEqual([1, 0, 0]);
    expect(h.isUnique).toBe(true);
    expect(h.bloodCost).toBe(1);
    expect(st.tags).toContain("ghoul");
  });

  it("retrieves a vehicle as a +2 stealth action", () => {
    const state = game();
    addAlly(state, "Alice", "Repo Man", "RM");
    seatOf(state, "Alice").library = [{ id: "L0", name: "Sport Bike" }];
    const e = start(state);
    e.choose("act:Repo Man:RM:repo:RM");
    expect(currentStealth(state, action(state)!.actionId)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
describe("Céleste Lamontagne (200259)", () => {
  const C = "Céleste Lamontagne (G4)";

  /** V1 (Alice, Camarilla) bleeds Bob; M is Céleste. */
  function setup(opts: { sect?: "camarilla" | "sabbat"; gehenna?: SeatId | null; werewolf?: boolean } = {}) {
    const state = game();
    withAbility(find(state, "M"), C);
    find(state, "V1").sect = opts.sect ?? "camarilla";
    const g = opts.gehenna === undefined ? "Alice" : opts.gehenna;
    if (g) {
      seatOf(state, g).permanents.push({ card: { id: "ge", name: "ge" }, locked: false, usedThisPhase: false, statics: {}, tags: ["gehenna"] });
    }
    if (opts.werewolf) {
      // A minion's own tags sit on the entry that carries its id.
      find(state, "V1").attached.push({ card: { id: "V1", name: "ww" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
    }
    return state;
  }

  function icpt(state: GameState): number {
    const e = start(state);
    e.choose("bleed:V1");
    return currentIntercept(state, action(state)!.actionId, "M");
  }

  it("+1 intercept only against a Camarilla vampire whose controller controls a Gehenna card", () => {
    expect(icpt(setup())).toBe(1);
    expect(icpt(setup({ gehenna: null }))).toBe(0);
    expect(icpt(setup({ gehenna: "Carol" }))).toBe(0);
    expect(icpt(setup({ sect: "sabbat" }))).toBe(0);
  });

  const strike = `ability:${C}:M-self:grantstrike`;
  function fight(state: GameState): VtesEngine {
    const e = start(state);
    e.choose("bleed:V1");
    expect(walk(e, (o) => o === "block:M")).toBe(true);
    e.choose("block:M");
    return e;
  }

  it("can strike: combat ends in combat with a werewolf", () => {
    const state = setup({ werewolf: true });
    const e = fight(state);
    expect(walk(e, (o) => o === strike)).toBe(true);
    const blood = [find(state, "V1").blood, find(state, "M").blood];
    e.choose(strike);
    e.choose("strike:combatEnds");
    finish(e);
    // Combat ended before the hand strikes landed.
    expect(combat(state)).toBeUndefined();
    expect([find(state, "V1").blood, find(state, "M").blood]).toEqual(blood);
  });

  it("has no such strike against anyone else", () => {
    const e = fight(setup());
    expect(walk(e, (o) => o === strike)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Talbot (201336)", () => {
  const T = "Talbot (G5)";
  const PREFIX = `act:${T}:V1-self:`;

  function setup(hand: string[]) {
    const state = game();
    withAbility(find(state, "V1"), T);
    seatOf(state, "Alice").hand = hand.map((name, i) => ({ id: `h${i}`, name }));
    seatOf(state, "Alice").library = [{ id: "L0", name: "Obedience" }];
    return state;
  }

  it("needs a master card to discard", () => {
    expect(ids(start(setup(["Blood Doll"]))).filter((o) => o.startsWith(PREFIX))).toContain(`${PREFIX}M:h0`);
    expect(ids(start(setup(["Obedience"]))).filter((o) => o.startsWith(PREFIX))).toEqual([]);
    expect(ids(start(setup([]))).filter((o) => o.startsWith(PREFIX))).toEqual([]);
  });

  it("discards it, then enters combat as a +1 stealth Ⓓ action", () => {
    const state = setup(["Blood Doll"]);
    const e = start(state);
    e.choose(`${PREFIX}M:h0`);
    const a = seatOf(state, "Alice");
    expect(a.ashHeap!.map((c) => c.name)).toEqual(["Blood Doll"]);
    expect(a.hand.map((c) => c.name)).toEqual(["Obedience"]);
    expect(action(state)!.directed).toBe(true);
    expect(currentStealth(state, action(state)!.actionId)).toBe(1);
    expect(walk(e, (o) => o === "strike:hand")).toBe(true);
    expect(combat(state)!.opposing).toBe("M");
  });

  it("once a turn", () => {
    const state = setup(["Blood Doll", "Blood Doll"]);
    const e = start(state);
    e.choose(`${PREFIX}M:h0`);
    finish(e);
    find(state, "V1").locked = false;
    expect(ids(start(state)).filter((o) => o.startsWith(PREFIX))).toEqual([]);
  });

  it("has no printed stealth of his own", () => {
    expect(testRegistry[T]!.cryptEntry!().statics).toEqual({});
  });
});

// ---------------------------------------------------------------------------
describe("Dark Selina (200321)", () => {
  it("is a Sabbat cardinal with +1 stealth during political actions only", () => {
    expect(text(200321)).toBe("Sabbat cardinal: Selina gets +1 stealth during political actions.");
    expect(printedTraits(200321)).toEqual(["Sabbat", "Cardinal"]);
    const state = game();
    withAbility(find(state, "V1"), "Dark Selina (G5)");
    const e = start(state);
    e.choose("bleed:V1");
    expect(currentStealth(state, action(state)!.actionId)).toBe(0);
    const announced = state.eventLog.find((ev) => ev.type === "ActionAnnounced")!;
    Object.assign(announced, { cardTypes: ["politicalAction"] });
    expect(currentStealth(state, action(state)!.actionId)).toBe(1);
  });
});

describe("trait-only vampires", () => {
  const ROWS: Array<[number, string, string, string, string | null]> = [
    [200723, "Joseph Fischer (G5)", "Anarch.", "Anarch", null],
    [200085, "Andrew Emory (G4)", "Sabbat bishop.", "Sabbat", "Bishop"],
    [200857, "Lord Vauxhall (G4)", "Sabbat.", "Sabbat", null],
  ];
  for (const [id, name, printed, sect, title] of ROWS) {
    it(`${name}: ${printed}`, () => {
      expect(text(id)).toBe(printed);
      const h = testRegistry[name]!;
      const c = h.cryptEntry!();
      expect(printedTraits(id)).toEqual([sect, title]);
      expect(c.statics).toEqual({});
      expect(h.abilityOptions).toBeUndefined();
    });
  }
});

// ---------------------------------------------------------------------------
describe("Henri Lavenant (200589)", () => {
  it("+1 hand size only while he is in combat", () => {
    const state = game();
    withAbility(find(state, "V1"), "Henri Lavenant (G3)");
    const e = start(state);
    expect(handSizeOf(state, "Alice")).toBe(7);
    e.choose("bleed:V1");
    expect(walk(e, (o) => o === "block:M")).toBe(true);
    e.choose("block:M");
    expect(walk(e, (o) => o === "strike:hand")).toBe(true);
    expect(combat(state)).toBeDefined();
    expect(handSizeOf(state, "Alice")).toBe(8);
    expect(handSizeOf(state, "Bob")).toBe(7);
    finish(e);
    expect(combat(state)).toBeUndefined();
    expect(handSizeOf(state, "Alice")).toBe(7);
  });
});
