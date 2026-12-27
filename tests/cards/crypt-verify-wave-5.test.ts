/**
 * "During your <phase> …" clauses on vampires that did nothing.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, TurnPhase } from "../../src/engine/index.ts";
import { VtesEngine, blockTollFor } from "../../src/engine/index.ts";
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

const friend = (s: GameState, id: string, extra: Partial<MinionState> = {}) => {
  const m = Object.assign(makeMinion(id, "Alice"), { blood: 2, capacity: 6 }, extra);
  s.seats[0]!.minions.push(m);
  return m;
};

/** A table paused in one of Alice's phases. */
function at(name: string, phase: TurnPhase, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(give(actorOf(state), name), { blood: 4, capacity: 8 });
  Object.assign(bobOf(state), { blood: 3, capacity: 4 });
  const tf = state.frames[0];
  if (tf?.kind !== "turn") throw new Error("no turn");
  tf.phase = phase;
  tf.unlockDone = phase !== "unlock";
  tf.contestsDone = phase !== "unlock";
  tf.unlockAbilitiesDone = phase !== "unlock";
  if (phase === "master") tf.masterActionsLeft = 1;
  if (phase === "influence") tf.transfersLeft = 4;
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  const find = () => {
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision()!;
      const mine = dp.options.filter((o) => o.id.startsWith(`ability:${name}:`));
      if (mine.length > 0) return mine.map((o) => o.id);
      if (dp.window === `turn.${phase}`) return [];
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("choice:"));
      if (!pick) return [];
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return [];
  };
  const ids = find();
  const use = (id: string | undefined) => {
    runTrace(engine, [["Alice", id!]]);
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision()!;
      const c = dp.options.find((o) => o.id.startsWith("choice:"));
      if (!c) break;
      runTrace(engine, [[dp.seat, c.id]]);
    }
  };
  const again = () => engine.decision()!.options.filter((o) => o.id.startsWith(`ability:${name}:`)).map((o) => o.id);
  return { state, engine, ids, use, again };
}

describe("moving blood in the unlock phase", () => {
  it.each([
    ["Kassiym Malikhair (G2)", { clan: "Pander" }, { clan: "Brujah" }],
    ["Kyle Strathcona, Cardinal of Canada (G2)", { sect: "sabbat" as const }, { sect: "camarilla" as const }],
    ["Pavlo (G5)", { clan: "Blood Brother", printedCircle: "Kiev" }, { clan: "Blood Brother", printedCircle: "Serbian" }],
    ["Sabine Lafitte (G1)", { clan: "Tremere" }, { clan: "Brujah" }],
    ["Miriam Benyona (G2)", {}, { blood: 6 }],
  ])("%s gives 1 blood to the right vampire only", (name, yes, no) => {
    expect(at(name, "unlock", (s) => friend(s, "F", no)).ids.filter((i) => i.endsWith(":F"))).toHaveLength(0);
    const t = at(name, "unlock", (s) => friend(s, "F", yes));
    t.use(t.ids.find((i) => i.endsWith(`:${actorOf(t.state).id}:F`)));
    expect(actorOf(t.state).blood).toBe(3);
    expect(t.state.seats[0]!.minions[1]!.blood).toBe(3);
    // Once per phase.
    expect(t.again()).toHaveLength(0);
  });

  it.each([
    ["Ramona (G2)", { clan: "Gangrel" }],
    ["Tabitha Fisk (G3)", { title: "archbishop" as const }],
    ["Thomasso Ghiberti (G4)", { sect: "laibon" as const }],
    ["Silvian Popescu (G7)", { title: "prince" as const }],
  ])("%s takes 1 blood from the right vampire only", (name, yes) => {
    expect(at(name, "unlock", (s) => friend(s, "F")).ids).toHaveLength(0);
    const t = at(name, "unlock", (s) => friend(s, "F", yes));
    t.use(t.ids[0]);
    expect(actorOf(t.state).blood).toBe(5);
    expect(t.state.seats[0]!.minions[1]!.blood).toBe(1);
  });

  it("Lupo feeds another Giovanni from the bank", () => {
    const t = at("Lupo Giovanni (G6)", "unlock", (s) => friend(s, "F", { clan: "Giovanni" }));
    t.use(t.ids[0]);
    expect(actorOf(t.state).blood).toBe(4);
    expect(t.state.seats[0]!.minions[1]!.blood).toBe(3);
  });

  it("Nikolaus (G2) seeds an uncontrolled Nosferatu", () => {
    const t = at("Nikolaus Vermeulen (G2)", "unlock", (s) => {
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Nosferatu" }), counters: 0 });
    });
    t.use(t.ids[0]);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBe(1);
    expect(actorOf(t.state).blood).toBe(3);
  });

  it("John burns 2 blood to burn a prey pool; not with 1 blood", () => {
    const t = at("John Paleologus (G3)", "unlock");
    t.use(t.ids[0]);
    expect(t.state.seats[1]!.pool).toBe(9);
    expect(actorOf(t.state).blood).toBe(2);
    expect(at("John Paleologus (G3)", "unlock", (s) => { actorOf(s).blood = 1; }).ids).toHaveLength(0);
  });

  it("Matthew locks only a younger vampire of the prey outside Independent and Anarch", () => {
    expect(at("Matthew Romans (G4)", "unlock", (s) => { bobOf(s).sect = "anarch"; s.seats[1]!.minions.length = 1; }).ids).toHaveLength(0);
    const t = at("Matthew Romans (G4)", "unlock");
    t.use(t.ids.find((i) => i.endsWith(":W")));
    expect(bobOf(t.state).locked).toBe(true);
  });

  it("Intisar needs the Edge to pay for a lock", () => {
    expect(at("Intisar (G2)", "unlock").ids).toHaveLength(0);
    const t = at("Intisar (G2)", "unlock", (s) => { s.edge = "Alice"; });
    const id = t.ids.find((i) => i.endsWith(":W"));
    t.use(id);
    expect(t.state.seats[1]!.pool).toBe(11);
    expect(bobOf(t.state).locked).toBe(true);
  });

  it("Philippe leaves for 6 pool only while a Gehenna card is out", () => {
    expect(at("Philippe de Marseilles (G5)", "unlock").ids).toHaveLength(0);
    const gehenna: PermanentInPlay = { card: { id: "g", name: "G" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: ["gehenna"] };
    const t = at("Philippe de Marseilles (G5)", "unlock", (s) => s.seats[1]!.permanents.push(gehenna));
    const pool = t.state.seats[0]!.pool;
    t.use(t.ids[0]);
    expect(t.state.seats[0]!.minions).toHaveLength(0);
    expect(t.state.seats[0]!.pool).toBe(pool + 6);
  });

  it("Venere leaves torpor for 1 blood, only from torpor", () => {
    expect(at("Venere Carboni (G3)", "unlock").ids).toHaveLength(0);
    const t = at("Venere Carboni (G3)", "unlock", (s) => { actorOf(s).inTorpor = true; });
    t.use(t.ids[0]);
    expect(actorOf(t.state).inTorpor).toBe(false);
    expect(actorOf(t.state).blood).toBe(3);
  });
});

describe("forced unlock clauses", () => {
  const run = (name: string, tweak: (s: GameState) => void = () => {}) => at(name, "unlock", (s) => {
    const tf = s.frames[0];
    if (tf?.kind === "turn") { tf.unlockDone = false; tf.contestsDone = false; }
    tweak(s);
  });

  it("Danielle refills only when empty", () => {
    expect(actorOf(run("Danielle Diron (G3)", (s) => { actorOf(s).blood = 0; }).state).blood).toBe(2);
    expect(actorOf(run("Danielle Diron (G3)").state).blood).toBe(4);
  });

  it("Jeremy reads the pool's parity", () => {
    expect(actorOf(run("Jeremy Talbot (G3)").state).blood).toBe(5);
    expect(actorOf(run("Jeremy Talbot (G3)", (s) => { s.seats[0]!.pool = 9; }).state).blood).toBe(3);
  });

  it("Claudio costs a pool without Gehenna cards", () => {
    expect(run("Claudio Severino (G5)").state.seats[0]!.pool).toBe(9);
  });

  it("Uriah defects to a richer prey only", () => {
    expect(run("Uriah Winter (G1)").state.seats[0]!.minions).toHaveLength(1);
    expect(run("Uriah Winter (G1)", (s) => { s.seats[1]!.pool = 20; }).state.seats[0]!.minions).toHaveLength(0);
  });

  it("Egothha mills the prey", () => {
    const t = run("Egothha (G2)", (s) => s.seats[1]!.library.push({ id: "L1", name: "Conditioning" }));
    expect(t.state.seats[1]!.library).toHaveLength(0);
    expect(actorOf(t.state).blood).toBe(4);
  });
});

describe("discard, master and influence phases", () => {
  it.each(["Gunther, Beast Lord (G1)", "Pherydima (G4)", "Emily Carson (G5)", "Isouda de Blaise (G4)"])("%s unlocks in the discard phase", (name) => {
    const t = at(name, "discard", (s) => { actorOf(s).locked = true; s.edge = "Alice"; });
    t.use(t.ids[0]);
    expect(actorOf(t.state).locked).toBe(false);
    expect(at(name, "discard", (s) => { s.edge = "Alice"; }).ids).toHaveLength(0);
  });

  it("William unlocks another minion, Saul only the Black Hand", () => {
    const w = at("William Thorbecke (G5)", "discard", (s) => friend(s, "F", { locked: true }));
    expect(w.ids).toHaveLength(1);
    expect(at("Saul Meira (G5)", "discard", (s) => friend(s, "F", { locked: true })).ids).toHaveLength(0);
    expect(at("Saul Meira (G5)", "discard", (s) => friend(s, "F", { locked: true, blackHand: true })).ids).toHaveLength(1);
  });

  it("Ayse spends the discard phase action", () => {
    const t = at("Ayse Dhanial (G6)", "discard");
    t.use(t.ids[0]);
    expect(actorOf(t.state).blood).toBe(5);
    expect(t.again()).toHaveLength(0);
  });

  it("Victoria trades the Edge for 2 pool", () => {
    expect(at("Victoria (G2)", "master").ids).toHaveLength(0);
    const t = at("Victoria (G2)", "master", (s) => { s.edge = "Alice"; });
    t.use(t.ids[0]);
    expect(t.state.seats[0]!.pool).toBe(12);
  });

  it.each(["Sarrasine (G2)", "Isanwayen (G4)"])("%s earns a master phase action", (name) => {
    const t = at(name, "master", (s) => { s.edge = "Alice"; });
    t.use(t.ids[0]);
    const tf = t.state.frames[0];
    expect(tf?.kind === "turn" && tf.masterActionsLeft).toBe(2);
  });

  it("Uchenna burns a hand card for 1 blood", () => {
    const t = at("Uchenna (G4)", "master");
    t.use(t.ids[0]);
    expect(t.state.seats[0]!.hand).toHaveLength(0);
    expect(actorOf(t.state).blood).toBe(3);
  });

  it("Kendrick discards only a political card", () => {
    const t = at("Kendrick (G2)", "master");
    t.use(t.ids[0]);
    expect(t.state.seats[1]!.hand).toHaveLength(1);
  });

  it("Angela locks to unlock another vampire, and pays to block an older one", () => {
    const t = at("Angela Preston (G2)", "influence", (s) => { bobOf(s).locked = true; });
    t.use(t.ids.find((i) => i.endsWith(":W")));
    expect(bobOf(t.state).locked).toBe(false);
    expect(actorOf(t.state).locked).toBe(true);
    const angela = actorOf(t.state);
    const af = { blockCosts: [] } as never;
    expect(blockTollFor(af, angela, Object.assign(bobOf(t.state), { capacity: 11 }))).toBe(1);
    expect(blockTollFor(af, angela, Object.assign(bobOf(t.state), { capacity: 2 }))).toBe(0);
  });

  it.each([["Ingrid Rossler (G2)", 2], ["Tarbaby Jack (G3)", 1], ["Len Konopka (G3)", 1]])("%s adds transfers", (name, n) => {
    const state = threeSeatGame();
    give(actorOf(state), name);
    const tf = state.frames[0];
    if (tf?.kind !== "turn") throw new Error("no turn");
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 60 && tf.phase !== "influence"; i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(tf.transfersLeft).toBe(Math.min(tf.turnNumber, 4) + n);
  });
});

describe("the rest of the wave", () => {
  it.each([["Gerard Rafin (G3)", "unlock"], ["Alonzo Guillen (G3)", "unlock"], ["Alonzo Guillen (G3)", "discard"]] as const)("%s looks at a hand (%s)", (name, phase) => {
    const t = at(name, phase, (s) => { s.edge = "Alice"; });
    t.use(t.ids.find((i) => i.endsWith(":Bob")));
    expect(t.state.eventLog.some((e) => e.type === "CardsRevealed" && e.to === "Alice" && e.cards.includes("d1"))).toBe(true);
  });

  it("Tiberius looks at the prey's top card", () => {
    const t = at("Tiberius, The Scandalmonger (G1)", "unlock", (s) => s.seats[1]!.library.push({ id: "L1", name: "Conditioning" }));
    t.use(t.ids[0]);
    expect(t.state.eventLog.some((e) => e.type === "CardsRevealed" && e.cards.includes("L1"))).toBe(true);
  });

  it("Callirus burns a card on himself, never his own ability", () => {
    expect(at("Callirus (G4)", "unlock").ids).toHaveLength(0);
    const t = at("Callirus (G4)", "unlock", (s) => actorOf(s).attached.push({ card: { id: "x", name: "X" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: [] }));
    t.use(t.ids[0]);
    expect(actorOf(t.state).attached.map((p) => p.card.id)).toEqual(["V1"]);
  });

  it("Sri trades blood with a mortal ally either way", () => {
    const t = at("Sri Sansa (G6)", "unlock", (s) => {
      const a = friend(s, "A", { kind: "ally", clan: null, blood: 1, capacity: 3 });
      a.attached.push({ card: { id: "A", name: "A" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"] });
    });
    expect(t.ids.some((i) => i.endsWith(":V1:A"))).toBe(true);
    expect(t.ids.some((i) => i.endsWith(":A:V1"))).toBe(true);
  });

  it("Nikolaus (G6) buys an uncontrolled blood with the Edge", () => {
    const t = at("Nikolaus Vermeulen (G6)", "influence", (s) => {
      s.edge = "Alice";
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Nosferatu" }), counters: 0 });
    });
    t.use(t.ids[0]);
    expect(t.state.seats[0]!.uncontrolled[0]!.counters).toBe(1);
    expect(t.state.edge).toBeNull();
  });

  it("Shiloh's other vampire takes 1 damage as you unlock", () => {
    const t = at("Shiloh Marie, Vengeance (G5)", "unlock", (s) => friend(s, "F"));
    expect(t.state.seats[0]!.minions[1]!.blood).toBe(1);
    expect(actorOf(t.state).blood).toBe(4);
  });

  const minionPhase = (name: string, tweak: (s: GameState) => void) => {
    const state = threeSeatGame();
    Object.assign(give(actorOf(state), name), { blood: 4, capacity: 8 });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, ids: engine.decision()!.options.map((o) => o.id) };
  };

  it("Rescuing Isanwayen costs 3 in all", () => {
    const { ids } = minionPhase("Isanwayen (G4)", (s) => {
      const m = friend(s, "F", { blood: 5 });
      expect(m).toBeDefined();
      Object.assign(actorOf(s), { inTorpor: true, blood: 1 });
    });
    const rescues = ids.filter((i) => i.startsWith("rescue:F:V1:"));
    expect(rescues).toEqual(["rescue:F:V1:2", "rescue:F:V1:3"]);
  });

  it("Miriam rescues for 1 less", () => {
    const { ids } = minionPhase("Miriam Benyona (G2)", (s) => {
      friend(s, "F", { inTorpor: true, blood: 0 });
      actorOf(s).blood = 1;
    });
    expect(ids).toContain("rescue:V1:F:2");
  });

  it("Haakon's action feeds any unlocked vampire", () => {
    const { ids } = minionPhase("Haakon Mortensen (G2)", (s) => Object.assign(bobOf(s), { blood: 1, capacity: 4 }));
    expect(ids.some((i) => i.startsWith("act:Haakon Mortensen (G2):") && i.endsWith(":blood:W"))).toBe(true);
  });

  it("Idalia unlocks in the discard phase after equipping", () => {
    const { state, engine, ids } = minionPhase("Idalia, Prophet of Guadalajara (G2)", (s) => {
      s.seats[0]!.hand = [{ id: "e1", name: "Leather Jacket" }];
    });
    runTrace(engine, [["Alice", ids.find((i) => i.startsWith("play:Leather Jacket:"))!]]);
    const tf = state.frames[0];
    for (let i = 0; i < 80 && tf?.kind === "turn" && !(tf.phase === "discard" && !actorOf(state).locked); i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "discard").toBe(true);
    expect(actorOf(state).locked).toBe(false);
  });
});

// "The ability can be used when in torpor" [LSJ 20011022, group G00027].
describe("phase abilities that work from torpor (G00027)", () => {
  const torpid = (s: GameState) => { actorOf(s).inTorpor = true; };
  const cases: Array<[string, TurnPhase, (s: GameState) => void]> = [
    ["Gunther, Beast Lord (G1)", "discard", (s) => { actorOf(s).locked = true; }],
    ["Matthew Romans (G4)", "unlock", () => {}],
    ["Sabine Lafitte (G1)", "unlock", (s) => { friend(s, "F", { clan: "Tremere" }); }],
    ["Silvian Popescu (G7)", "unlock", (s) => { friend(s, "F", { title: "prince" }); }],
    ["Angela Preston (G2)", "influence", (s) => { bobOf(s).locked = true; }],
    ["Nikolaus Vermeulen (G6)", "influence", (s) => {
      s.edge = "Alice";
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Nosferatu" }), counters: 0 });
    }],
    ["Sri Sansa (G6)", "unlock", (s) => {
      const a = friend(s, "A", { kind: "ally", clan: null, blood: 1, capacity: 3 });
      a.attached.push({ card: { id: "A", name: "A" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"] });
    }],
  ];
  it.each(cases)("%s is offered its ability while in torpor", (name, phase, setup) => {
    const t = at(name, phase, (s) => { setup(s); torpid(s); });
    expect(t.ids.length).toBeGreaterThan(0);
    t.use(t.ids[0]);
    expect(t.again()).toHaveLength(0);
  });

  it("negative control: a phase ability outside G00027 still needs a ready vampire", () => {
    // Pherydima unlocks in the discard phase like Gunther, but is not named
    // by the ruling group.
    const ready = at("Pherydima (G4)", "discard", (s) => { actorOf(s).locked = true; s.edge = "Alice"; });
    expect(ready.ids.length).toBeGreaterThan(0);
    const t = at("Pherydima (G4)", "discard", (s) => { actorOf(s).locked = true; s.edge = "Alice"; torpid(s); });
    expect(t.ids).toHaveLength(0);
  });
});

// "another VAMPIRE" / "a ready VAMPIRE" admit no allies; "a minion you
// control" names the bearer too.
describe("phase-ability selectors: vampire vs minion, self included", () => {
  const ally = (s: GameState, id: string, extra: Partial<MinionState> = {}) =>
    friend(s, id, { kind: "ally", clan: null, blood: 1, capacity: 3, ...extra });

  it("Angela unlocks another vampire, never an ally", () => {
    const t = at("Angela Preston (G2)", "influence", (s) => { ally(s, "A", { locked: true }); bobOf(s).locked = true; });
    expect(t.ids.some((i) => i.endsWith(":W"))).toBe(true);
    expect(t.ids.some((i) => i.endsWith(":A"))).toBe(false);
  });

  it("Miriam gives blood to any ready vampire (another Methuselah's too), never an ally", () => {
    const t = at("Miriam Benyona (G2)", "unlock", (s) => { ally(s, "A"); });
    expect(t.ids.some((i) => i.endsWith(":A"))).toBe(false);
    const toBob = t.ids.find((i) => i.endsWith(":V1:W"));
    expect(toBob).toBeDefined();
    t.use(toBob);
    expect(bobOf(t.state).blood).toBe(4);
    expect(actorOf(t.state).blood).toBe(3);
  });

  it("William can unlock himself — he is a minion you control", () => {
    const t = at("William Thorbecke (G5)", "discard", (s) => { actorOf(s).locked = true; });
    const self = t.ids.find((i) => i.endsWith(":V1"));
    expect(self).toBeDefined();
    t.use(self);
    expect(actorOf(t.state).locked).toBe(false);
    expect(actorOf(t.state).blood).toBe(2);
    // An ally he controls is a minion too.
    expect(at("William Thorbecke (G5)", "discard", (s) => { ally(s, "A", { locked: true }); }).ids.some((i) => i.endsWith(":A"))).toBe(true);
  });
});
