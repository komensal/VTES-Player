/**
 * Wave 528 — TWDA archetype crypt: Adana de Sforza (8675.200011), Joseph
 * O'Grady, Lutz von Hohenzollern (8870/8871.200890), Aksinya Daclau
 * (8685.200034), Cybele, Edward Neally (8766.200402), and the three
 * vanilla / flat cards Ulrike Rothbart, Jefferson Foster, Neighbor John.
 * Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentBleed, handSizeOf, playCostFor, VtesEngine } from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function minionPhase(state: GameState): VtesEngine {
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  return new VtesEngine(state, testRegistry);
}

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
    o.find((x) => x === "press:end") ?? o[0]!);
}

/** Pass until `want` is offered; false once the turn has nothing left. */
function walk(e: VtesEngine, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(e);
    if (o.some(want)) return true;
    if (!e.decision() || o.includes("end")) return false;
    step(e);
  }
  return false;
}

/** Pass everything until the action and referendum frames are gone. */
function finish(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 100 && state.frames.length > 1; i++) step(e);
}

// ---------------------------------------------------------------------------
// Adana de Sforza
// ---------------------------------------------------------------------------

describe("Adana de Sforza (200011)", () => {
  function blur(ability: boolean): { paid: number; bleed: number } {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { capacity: 11, blood: 6, disciplines: { cel: "superior" } });
    if (ability) withAbility(v, "Adana de Sforza (G4)");
    state.seats[0]!.hand = [{ id: "bl", name: "Blur" }];
    const engine = minionPhase(state);
    engine.choose("bleed:V1");
    expect(walk(engine, (i) => i === "block:W")).toBe(true);
    const bleed = currentBleed(state, state.frames.find((f) => f.kind === "action") as never);
    engine.choose("block:W");
    expect(walk(engine, (i) => i.startsWith("play:Blur:"))).toBe(true);
    const before = find(state, "V1").blood;
    engine.choose(ids(engine).find((i) => i.startsWith("play:Blur:"))!);
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) engine.choose("pass");
    return { paid: before - find(state, "V1").blood, bleed };
  }

  it("a combat card costs her 1 fewer blood (Blur: 0 instead of 1)", () => {
    expect(blur(false).paid).toBe(1);
    expect(blur(true).paid).toBe(0);
  });

  it("+2 bleed", () => {
    expect(blur(false).bleed).toBe(1);
    expect(blur(true).bleed).toBe(3);
  });

  it("PIB 20150924-2 (8675.200011): a Combat/Action Modifier card counts only as the type it is played as", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, "Adana de Sforza (G4)");
    const dual = { name: "x", bloodCost: 2, poolCost: 0, types: ["combat" as const, "actionModifier" as const], requires: [] };
    expect(playCostFor(state, dual, v, null, {} as never).blood).toBe(1);
    expect(playCostFor(state, dual, v, null, null).blood).toBe(2);
    // Only HER cards: a stablemate pays in full.
    const other = makeMinion("V2", "Alice");
    state.seats[0]!.minions.push(other);
    expect(playCostFor(state, dual, other, null, {} as never).blood).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Joseph O'Grady
// ---------------------------------------------------------------------------

const JOSEPH = "Joseph O'Grady (G3)";
const mine = (e: VtesEngine) => ids(e).filter((i) => i.endsWith(":oneVote"));

function polling(setup: (m: MinionState, s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const v = find(state, "V1");
  Object.assign(v, { blood: 3 });
  withAbility(v, JOSEPH);
  state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
  setup(v, state);
  const engine = minionPhase(state);
  engine.choose(ids(engine).find((i) => i.startsWith("play:Anarchist Uprising"))!);
  return { state, engine };
}

describe("Joseph O'Grady (200724)", () => {
  it("ANK 20220705 (G00040): burns 1 blood for 1 vote while locked, once per referendum", () => {
    const { state, engine } = polling();
    expect(walk(engine, (i) => i.endsWith(":oneVote"))).toBe(true);
    expect(find(state, "V1").locked).toBe(true);
    engine.choose(mine(engine)[0]!);
    expect(find(state, "V1").blood).toBe(2);
    const rf = state.frames.find((f) => f.kind === "referendum");
    expect(rf?.kind === "referendum" && rf.minionVoteGrants?.["V1"]?.any).toBe(1);
    expect(walk(engine, (i) => i.endsWith(":oneVote"))).toBe(false);
  });

  it("not offered in torpor or without blood", () => {
    const torpor = polling();
    find(torpor.state, "V1").blood = 0;
    expect(walk(torpor.engine, (i) => i.endsWith(":oneVote"))).toBe(false);
    const down = polling();
    // In torpor after calling: the vote could not be cast (p. 28).
    for (let i = 0; i < 40 && !down.state.frames.some((f) => f.kind === "referendum"); i++) step(down.engine);
    find(down.state, "V1").inTorpor = true;
    expect(walk(down.engine, (i) => i.endsWith(":oneVote"))).toBe(false);
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): not in an automatically passing referendum", () => {
    const { engine } = polling((_m, s) => {
      (s as unknown as { autoPassNextReferendum?: boolean }).autoPassNextReferendum = true;
    });
    expect(walk(engine, (i) => i.endsWith(":oneVote"))).toBe(false);
  });

  it("+1 strength", () => {
    expect(testRegistry[JOSEPH]!.cryptEntry!().statics.strength).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Lutz von Hohenzollern
// ---------------------------------------------------------------------------

const LUTZ = "Lutz von Hohenzollern (G4)";

function uprising(setup: (lutz: MinionState, s: GameState) => void = () => {}, ability = true) {
  const state = threeSeatGame();
  const lutz = makeMinion("L", "Alice", { capacity: 11, locked: true });
  state.seats[0]!.minions.push(lutz);
  if (ability) withAbility(lutz, LUTZ);
  state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
  setup(lutz, state);
  (state as unknown as { autoPassNextReferendum?: boolean }).autoPassNextReferendum = true;
  const engine = minionPhase(state);
  engine.choose(ids(engine).find((i) => i.startsWith("play:Anarchist Uprising"))!);
  finish(engine, state);
  expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
  return state;
}

describe("Lutz von Hohenzollern (200890)", () => {
  it("your prey burns 1 pool after a political action's referendum passes", () => {
    const without = uprising(undefined, false);
    const with_ = uprising();
    expect(with_.seats[1]!.pool).toBe(without.seats[1]!.pool - 1);
    expect(with_.seats[2]!.pool).toBe(without.seats[2]!.pool);
  });

  it("ANK 20220808 (8870.200890): applied after the referendum effects", () => {
    const events = uprising().eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob");
    expect(events.map((e) => e.type === "PoolBurned" && e.amount)).toEqual([2, 1]);
  });

  it("not while Lutz is in torpor", () => {
    const without = uprising(undefined, false);
    const down = uprising((lutz) => { lutz.inTorpor = true; });
    // In torpor he is still a minion for the Uprising's count.
    expect(down.seats[1]!.pool).toBe(without.seats[1]!.pool);
  });

  it("ANK 20220808 (8871.200890): not applied if his controller is ousted by the effects", () => {
    const state = uprising((_l, s) => { s.seats[0]!.pool = 1; });
    expect(state.seats[0]!.ousted).toBe(true);
    expect(state.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob")).toHaveLength(1);
  });

  it("+2 bleed", () => {
    expect(testRegistry[LUTZ]!.cryptEntry!().statics.bleed).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Aksinya Daclau
// ---------------------------------------------------------------------------

const AKSINYA = "Aksinya Daclau (G4)";
const redirects = (e: VtesEngine) => ids(e).filter((i) => i.includes(":redirect:"));
const isRedirect = (i: string) => i.includes(":redirect:");

function aksinya(setup: (w: MinionState, s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  withAbility(find(state, "W"), AKSINYA);
  state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
  state.seats[1]!.hand = [{ id: "bd", name: "Blood Doll" }, { id: "bd2", name: "Blood Doll" }, { id: "d1", name: "Deflection" }];
  state.seats[1]!.library = [{ id: "n1", name: "Conditioning" }, { id: "n2", name: "Conditioning" }];
  setup(find(state, "W"), state);
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Aksinya Daclau (200034)", () => {
  it("LSJ 20000507 (8685.200034): only after blocks are declined", () => {
    const { engine } = aksinya();
    expect(walk(engine, (i) => i === "block:W")).toBe(true);
    expect(redirects(engine)).toEqual([]);
    expect(walk(engine, isRedirect)).toBe(true);
  });

  it("PIB 20130711: discards a master card and redirects, never to the actor's", () => {
    const { state, engine } = aksinya();
    expect(walk(engine, isRedirect)).toBe(true);
    // Only master cards pay (not Deflection), only Carol can be bled.
    expect(redirects(engine).every((i) => i.includes(":Carol:bd"))).toBe(true);
    engine.choose(redirects(engine)[0]!);
    expect(state.seats[1]!.hand.map((c) => c.id)).toContain("n1");
    finish(engine, state);
    expect(state.seats[2]!.pool).toBe(9);
    expect(state.seats[1]!.pool).toBe(10);
  });

  it("ANK 20180719-4 (G00014): once each turn", () => {
    const { state, engine } = aksinya();
    expect(walk(engine, isRedirect)).toBe(true);
    engine.choose(redirects(engine)[0]!);
    finish(engine, state);
    engine.choose("bleed:V2");
    expect(walk(engine, isRedirect)).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("not while locked, in torpor, or without a master card", () => {
    const locked = aksinya((w) => { w.locked = true; w.awake = true; });
    expect(walk(locked.engine, isRedirect)).toBe(false);
    const torpid = aksinya((w) => { w.inTorpor = true; });
    expect(walk(torpid.engine, isRedirect)).toBe(false);
    const empty = aksinya((_w, s) => { s.seats[1]!.hand = [{ id: "d1", name: "Deflection" }]; });
    expect(walk(empty.engine, isRedirect)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Cybele
// ---------------------------------------------------------------------------

const CYBELE = "Cybele (G4)";

describe("Cybele (200305)", () => {
  function bleeds() {
    const state = threeSeatGame();
    withAbility(find(state, "V1"), CYBELE);
    const engine = minionPhase(state);
    return { state, engine };
  }

  it("bleeds with +2 bleed as a Ⓓ action costing 1 blood", () => {
    const { state, engine } = bleeds();
    engine.choose(ids(engine).find((i) => i.startsWith(`act:${CYBELE}:`) && i.includes(":bleed:"))!);
    finish(engine, state);
    expect(state.seats[1]!.pool).toBe(7);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("her ordinary bleed has no bonus", () => {
    const { state, engine } = bleeds();
    engine.choose("bleed:V1");
    finish(engine, state);
    expect(state.seats[1]!.pool).toBe(9);
    expect(find(state, "V1").blood).toBe(2);
  });

  function masterActions(skipUnlock: boolean, ability = true): number {
    const state = threeSeatGame();
    const v = find(state, "V1");
    if (ability) withAbility(v, CYBELE);
    Object.assign(v, { locked: true, ...(skipUnlock ? { skipNextUnlock: true } : {}) });
    state.seats[0]!.hand = [{ id: "bd", name: "Blood Doll" }];
    Object.assign(state.frames[0]!, { phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false });
    const engine = new VtesEngine(state, testRegistry);
    const tf = () => state.frames[0] as { phase: string; masterActionsLeft: number };
    for (let i = 0; i < 20 && tf().phase !== "master"; i++) step(engine);
    expect(tf().phase).toBe("master");
    return tf().masterActionsLeft;
  }

  it("+1 master phase action only if unlocked at the start of your master phase", () => {
    expect(masterActions(false)).toBe(2);
    expect(masterActions(true)).toBe(1);
    expect(masterActions(false, false)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Edward Neally
// ---------------------------------------------------------------------------

const EDWARD = "Edward Neally (G3)";
const grow = (i: string) => i.startsWith(`ability:${EDWARD}:`) && i.endsWith(":handSize");

describe("Edward Neally (200402)", () => {
  function master(setup: (m: MinionState) => void = () => {}, actions = 2) {
    const state = threeSeatGame();
    const v = find(state, "V1");
    withAbility(v, EDWARD);
    setup(v);
    state.seats[0]!.library = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: "Conditioning" }));
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: actions });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }

  it("LSJ 20020814 (8766.200402): each master phase action adds 1 to the hand size, more than once a turn", () => {
    const { state, engine } = master();
    const base = handSizeOf(state, "Alice");
    engine.choose(ids(engine).find(grow)!);
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
    engine.choose(ids(engine).find(grow)!);
    expect(handSizeOf(state, "Alice")).toBe(base + 2);
    expect((state.frames[0] as { masterActionsLeft: number }).masterActionsLeft).toBe(0);
  });

  it("needs a ready Edward and a master phase action", () => {
    expect(ids(master((m) => { m.inTorpor = true; }).engine).some(grow)).toBe(false);
    expect(ids(master(undefined, 0).engine).some(grow)).toBe(false);
  });

  it("looks at the prey's hand as a +1 stealth Ⓓ action costing 1 blood", () => {
    const state = threeSeatGame();
    withAbility(find(state, "V1"), EDWARD);
    const engine = minionPhase(state);
    const look = ids(engine).find((i) => i.startsWith(`act:${EDWARD}:`) && i.endsWith(":lookHand"))!;
    expect(look).toBeDefined();
    engine.choose(look);
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.target).toBe("Bob");
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    finish(engine, state);
    const seen = state.eventLog.filter((e) => e.type === "CardsRevealed");
    expect(seen).toEqual([{ type: "CardsRevealed", to: "Alice", cards: ["d1"] }]);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("has no unconditional stealth", () => {
    expect(testRegistry[EDWARD]!.cryptEntry!().statics.stealth).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Ulrike Rothbart, Jefferson Foster, Neighbor John
// ---------------------------------------------------------------------------

describe("Ventrue antitribu vanilla and flat crypt", () => {
  it("Ulrike Rothbart (201403): Sabbat, nothing else", () => {
    expect(importCryptCard(201403)).toMatchObject({ sect: "sabbat", capacity: 3, title: null });
    expect(testRegistry["Ulrike Rothbart (G4)"]!.cryptEntry!().statics).toEqual({});
  });

  it("Jefferson Foster (200686): Sabbat bishop", () => {
    expect(importCryptCard(200686)).toMatchObject({ sect: "sabbat", capacity: 6, title: "bishop" });
    expect(testRegistry["Jefferson Foster (G4)"]!.cryptEntry!().statics).toEqual({});
  });

  it("Neighbor John (201046): Sabbat, +1 intercept", () => {
    expect(importCryptCard(201046)).toMatchObject({ sect: "sabbat", capacity: 5 });
    const offered = (ability: boolean): number => {
      const state = threeSeatGame();
      if (ability) withAbility(find(state, "W"), "Neighbor John (G4)");
      const engine = minionPhase(state);
      engine.choose("bleed:V1");
      expect(walk(engine, (i) => i === "block:W")).toBe(true);
      const o = engine.decision()!.options.find((x) => x.id === "block:W")!;
      return o.kind === "declareBlock" ? o.intercept : -99;
    };
    expect(offered(false)).toBe(0);
    expect(offered(true)).toBe(1);
  });
});
