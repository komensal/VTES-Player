/**
 * Vampires whose printed action had an empty implementation.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, capacityOf } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

const thing = (id: string, name: string, seat: "Alice" | "Bob", tags: string[]): PermanentInPlay =>
  ({ card: { id, name }, controller: seat, owner: seat, locked: false, usedThisPhase: false, statics: {}, tags });

function setup(name: string, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(give(actorOf(state), name), { blood: 5, capacity: 6 });
  Object.assign(bobOf(state), { blood: 4, capacity: 4 });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  const offers = engine.decision()!.options.filter((o) => o.id.startsWith(`act:${name}:`));
  return { state, engine, offers, ids: offers.map((o) => o.id) };
}

/** Take an offered action and let it resolve unblocked. */
function perform(engine: VtesEngine, id: string) {
  runTrace(engine, [["Alice", id]]);
  for (let i = 0; i < 60 && engine.state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision()!;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("choice:")) ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
}

describe("locking, burning and damaging", () => {
  const offersBob = (name: string, tweak: (b: MinionState) => void) =>
    setup(name, (s) => tweak(bobOf(s))).ids.some((i) => i.endsWith(`:${bobOf(threeSeatGame()).id}`));

  it("Amisa locks only a vampire of capacity 8 or more", () => {
    expect(offersBob("Amisa (G2)", (b) => Object.assign(b, { capacity: 8, blood: 4 }))).toBe(true);
    expect(offersBob("Amisa (G2)", (b) => Object.assign(b, { capacity: 7 }))).toBe(false);
  });

  it("Yitzak locks a younger vampire and keeps them locked", () => {
    const { state, engine, ids } = setup("Yitzak (G3)");
    perform(engine, ids[0]!);
    expect(bobOf(state).locked).toBe(true);
    expect(bobOf(state).skipNextUnlock).toBe(true);
    expect(offersBob("Yitzak (G3)", (b) => Object.assign(b, { capacity: 9 }))).toBe(false);
  });

  it("Anisa pays 1 pool to burn a small neighbouring vampire", () => {
    const { state, engine, ids } = setup("Anisa Marianna Lopez (G2)", (s) => Object.assign(bobOf(s), { capacity: 3, blood: 3 }));
    const pool = state.seats[0]!.pool;
    perform(engine, ids[0]!);
    expect(state.seats[1]!.minions.map((m) => m.id)).toEqual(["M"]);
    expect(state.seats[0]!.pool).toBe(pool - 1);
    expect(setup("Anisa Marianna Lopez (G2)").ids).toHaveLength(0);
  });

  it.each([
    ["Apolonia Czarnecki (G5)", 1, () => {}],
    ["Hannibal (G2)", 2, (b: MinionState) => { b.sect = "sabbat"; }],
    ["Petru Sipos (G2)", 1, (b: MinionState) => { b.inTorpor = true; }],
  ])("%s steals blood", (name, amount, tweak) => {
    const { state, engine, ids } = setup(name, (s) => tweak(bobOf(s)));
    perform(engine, ids.find((i) => i.endsWith(`:blood:${bobOf(state).id}`))!);
    expect(bobOf(state).blood).toBe(4 - amount);
    expect(actorOf(state).blood).toBe(Math.min(6, 5 + amount));
  });

  it("Pieter reaches only a Tremere", () => {
    expect(offersBob("Pieter van Dorn (G3)", (b) => { b.clan = "Tremere"; })).toBe(true);
    expect(offersBob("Pieter van Dorn (G3)", (b) => { b.clan = "Brujah"; })).toBe(false);
  });

  it("Nostoket inflicts 2 damage", () => {
    const { state, engine, ids } = setup("Nostoket (G4)");
    perform(engine, ids[0]!);
    expect(bobOf(state).blood).toBe(2);
  });

  it("Eurayle unlocks a locked minion", () => {
    expect(setup("Eurayle Gelasia Mylonas (G4)").ids).toHaveLength(0);
    const { state, engine, ids } = setup("Eurayle Gelasia Mylonas (G4)", (s) => { bobOf(s).locked = true; });
    perform(engine, ids[0]!);
    expect(bobOf(state).locked).toBe(false);
  });
});

describe("taking things", () => {
  it("Tereza steals the Edge for 2 blood", () => {
    expect(setup("Tereza Rostas (G2)", (s) => { s.edge = "Alice"; }).ids).toHaveLength(0);
    const { state, engine, ids } = setup("Tereza Rostas (G2)", (s) => { s.edge = "Bob"; });
    perform(engine, ids[0]!);
    expect(state.edge).toBe("Alice");
    expect(actorOf(state).blood).toBe(3);
  });

  it("Yong-Sun burns the top of the prey's crypt", () => {
    const { state, engine, ids } = setup("Yong-Sun, Harmonist (G2)", (s) => {
      s.seats[1]!.crypt.push(makeMinion("C1", "Bob", {}), makeMinion("C2", "Bob", {}));
    });
    perform(engine, ids[0]!);
    expect(state.seats[1]!.crypt.map((c) => c.id)).toEqual(["C2"]);
    expect(state.seats[1]!.ashHeap!.some((c) => c.id === "C1")).toBe(true);
  });

  it("Gisela burns an uncontrolled vampire; its blood returns to pool", () => {
    const { state, engine, ids } = setup("Gisela Harden, The Winnower (G2)", (s) => {
      s.seats[1]!.uncontrolled.push({ card: makeMinion("U1", "Bob", {}), counters: 2 });
    });
    const pool = state.seats[1]!.pool;
    perform(engine, ids[0]!);
    expect(state.seats[1]!.uncontrolled).toHaveLength(0);
    expect(state.seats[1]!.pool).toBe(pool + 2);
    expect(actorOf(state).blood).toBe(3);
  });

  it.each([
    ["Darvag, The Butcher of Rus (G4)", ["location"], ["equipment"], 0],
    ["Diego Giovanni (G5)", ["location"], ["equipment"], 2],
    ["Themistocles (G5)", ["location"], ["retainer"], 1],
    ["Karmenita Yoryari (G6)", ["equipment"], ["retainer"], 1],
    ["Vassily Taltos (G4)", ["location", "huntingGround"], ["location"], 0],
  ])("%s burns the right kind of card", (name, yes, no, cost) => {
    expect(setup(name, (s) => s.seats[1]!.permanents.push(thing("t1", "Thing", "Bob", no))).ids).toHaveLength(0);
    const { state, engine, ids } = setup(name, (s) => s.seats[1]!.permanents.push(thing("t1", "Thing", "Bob", yes)));
    perform(engine, ids[0]!);
    expect(state.seats[1]!.permanents).toHaveLength(0);
    expect(actorOf(state).blood).toBe(5 - cost);
  });

  it("Darius Shirazi leaves weapons alone", () => {
    const on = (tags: string[]) => setup("Darius Shirazi (G5)", (s) => bobOf(s).attached.push(thing("e1", "Gear", "Bob", tags))).ids;
    expect(on(["equipment"])).toHaveLength(1);
    expect(on(["equipment", "weapon"])).toHaveLength(0);
    // Never from the actor's own Methuselah.
    expect(setup("Darius Shirazi (G5)", (s) => actorOf(s).attached.push(thing("e2", "Gear", "Alice", ["equipment"]))).ids).toHaveLength(0);
  });
});

describe("rushes and passives", () => {
  it("Adisa rushes allies and younger vampires only", () => {
    const atW = (tweak: (s: GameState) => void) => setup("Adisa (G6)", tweak).ids.some((i) => i.endsWith(":W"));
    expect(atW(() => {})).toBe(true);
    expect(atW((s) => Object.assign(bobOf(s), { capacity: 9 }))).toBe(false);
  });

  it.each(["Theo Bell (G2)", "Uta Kovacs (G4)", "Tariq, The Silent (G2)"])("%s may rush another Methuselah's vampire", (name) => {
    expect(setup(name).ids.length).toBeGreaterThan(0);
  });

  it("Tariq has 4 less capacity while controlled", () => {
    const { state } = setup("Tariq, The Silent (G2)");
    expect(capacityOf(actorOf(state))).toBe(2);
  });

  it("Maskini burns a blood when his action is blocked, not when it succeeds", () => {
    const run = (block: boolean) => {
      const state = threeSeatGame();
      Object.assign(give(actorOf(state), "Maskini (G4)"), { blood: 5, capacity: 6 });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", `bleed:${actorOf(state).id}`]]);
      let combat = false;
      for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action"); i++) {
        const dp = engine.decision()!;
        const b = block ? dp.options.find((o) => o.id === `block:${bobOf(state).id}`) : undefined;
        combat ||= state.frames.some((f) => f.kind === "combat");
        const pick = b ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:dodge") ?? dp.options[0]!;
        runTrace(engine, [[dp.seat, pick.id]]);
      }
      return state.eventLog.filter((e) => e.type === "BloodBurned" && e.minion === actorOf(state).id && e.amount === 1).length;
    };
    expect(run(true)).toBeGreaterThanOrEqual(1);
    expect(run(false)).toBe(0);
  });
});
