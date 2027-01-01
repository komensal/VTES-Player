/**
 * Verification wave 532: Wash, Not to Be, The Bitter and Sweet Story, Gran
 * Madre di Dio, Narrow Minds; Elena Gutierrez, Lana Butcher, Black Cat,
 * Anson, Nana Buruku, Dónal O'Connor, Constanza Vinti.
 * Text from data/vtes-raw.json, rulings from rules:lookup.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, SeatState, TurnFrame } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, handSizeOf, playCostFor } from "../../src/engine/index.ts";
import { equipmentPoolCostOn } from "../../src/engine/derived.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const turn = (s: GameState) => s.frames[0] as TurnFrame;
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function inPlay(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
}

/** Put a crypt card's printed ability on a vampire, as deck building does. */
function give(m: MinionState, name: string): MinionState {
  const e = testRegistry[name]!.cryptEntry!();
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller, locked: false, usedThisPhase: false, statics: e.statics, tags: e.tags });
  return m;
}

function step(e: VtesEngine) {
  const dp = e.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(e, [[dp.seat, o.id]]);
}

function fourSeats(): GameState {
  const state = threeSeatGame();
  const dave: SeatState = { ...state.seats[2]!, id: "Dave", minions: [makeMinion("D", "Dave")], hand: [], library: [], uncontrolled: [], crypt: [], permanents: [] };
  state.seats.push(dave);
  return state;
}

describe("Wash (102151)", () => {
  function game(card: string): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(turn(state), { phase: "master", masterActionsLeft: 1, trifleGained: false });
    state.seats[0]!.hand = [{ id: "v1", name: card }, { id: "v2", name: card }];
    state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    state.seats[1]!.hand = [{ id: "w1", name: "Wash" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const playVillein = (engine: VtesEngine) => {
    const id = ids(engine).find((i) => i.startsWith("play:Villein:"))!;
    expect(id).toBeDefined();
    runTrace(engine, [["Alice", id]]);
  };
  const washIt = (state: GameState, engine: VtesEngine) => {
    for (let i = 0; i < 10 && !ids(engine).some((o) => o.startsWith("play:Wash")); i++) step(engine);
    runTrace(engine, [[engine.decision()!.seat, ids(engine).find((o) => o.startsWith("play:Wash"))!]]);
    for (let i = 0; i < 10 && state.frames.length > 1; i++) step(engine);
  };

  it("8587.102151: a canceled Trifle gives no trifle bonus; only Wash's +1 arrives", () => {
    const { state, engine } = game("Villein");
    playVillein(engine);
    washIt(state, engine);
    expect(state.seats[0]!.permanents).toEqual([]);
    expect(find(state, "V1").attached).toEqual([]);
    // Spent 1, Wash's 1 back; a trifle bonus on top would read 2.
    expect(turn(state).masterActionsLeft).toBe(1);
    expect(turn(state).trifleGained).toBe(false);
  });

  it("8588.102151: Wash's action is not the trifle bonus — a later Trifle still grants one", () => {
    const { state, engine } = game("Villein");
    playVillein(engine);
    washIt(state, engine);
    playVillein(engine);
    for (let i = 0; i < 10 && state.frames.length > 1; i++) step(engine);
    expect(turn(state).masterActionsLeft).toBe(1);
    expect(turn(state).trifleGained).toBe(true);
  });

  it("8589.102151: a canceled out-of-turn master still spent that seat's out-of-turn budget", () => {
    const state = threeSeatGame();
    Object.assign(turn(state), { phase: "master", masterActionsLeft: 1 });
    state.seats[0]!.hand = [{ id: "mc0", name: "Misdirection" }];
    state.seats[1]!.hand = [{ id: "w1", name: "Wash" }];
    state.seats[2]!.hand = [{ id: "sr1", name: "Sudden Reversal" }, { id: "sr2", name: "Sudden Reversal" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Misdirection:-:M"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Carol", "play:Sudden Reversal"],
      ["Alice", "pass"],
      ["Bob", "play:Wash"],
    ]);
    for (let i = 0; i < 20 && state.frames.length > 1; i++) {
      expect(ids(engine).some((o) => o.startsWith("play:Sudden Reversal"))).toBe(false);
      step(engine);
    }
    expect(state.seats[2]!.outOfTurnMasterUsed).toBe(true);
    expect(state.seats[2]!.masterActionsNext).toBe(1);
  });
});

describe("Not to Be (101303)", () => {
  function game(pool: number): VtesEngine {
    const state = threeSeatGame();
    Object.assign(turn(state), { phase: "discard", discardActionsLeft: 1 });
    state.seats[0]!.hand = [{ id: "ev", name: "Hunger Moon" }];
    state.seats[1]!.hand = [{ id: "n", name: "Not to Be" }];
    state.seats[1]!.pool = pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.includes("Hunger Moon"))!], ["Alice", "pass"]]);
    return engine;
  }
  it("costs 1 pool, and is never offered when that would oust its player", () => {
    const rich = game(2);
    expect(rich.decision()!.seat).toBe("Bob");
    runTrace(rich, [["Bob", ids(rich).find((i) => i.startsWith("play:Not to Be"))!]]);
    for (let i = 0; i < 10 && rich.state.frames.length > 1; i++) step(rich);
    expect(rich.state.seats[1]!.pool).toBe(1);
    expect(ids(game(1)).some((i) => i.startsWith("play:Not to Be"))).toBe(false);
  });
});

describe("The Bitter and Sweet Story (100163)", () => {
  function oust(controller: number) {
    const state = threeSeatGame();
    state.seats[controller]!.permanents.push(inPlay("bs", "The Bitter and Sweet Story"));
    state.seats[0]!.hand = [];
    state.seats[0]!.library = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: "Conditioning" }));
    state.seats[1]!.hand = [];
    state.seats[1]!.pool = 1;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 40 && !state.seats[1]!.ousted; i++) step(engine);
    expect(state.seats[1]!.ousted).toBe(true);
    engine.decision();
    return state;
  }
  it("7133.100163: when its controller is ousted, the predator draws no cards for it", () => {
    const own = oust(1);
    expect(own.seats[0]!.victoryPoints).toBe(1);
    expect(handSizeOf(own, "Alice")).toBe(7);
    expect(own.seats[0]!.library).toHaveLength(12);
    // Control: the same ousting with the Story elsewhere does give +2 and the draws.
    const other = oust(2);
    expect(handSizeOf(other, "Alice")).toBe(9);
    expect(other.seats[0]!.library.length).toBeLessThan(12);
  });
});

describe("The Bitter and Sweet Story: hand size follows the card (p. 7)", () => {
  it("draws up when it counts and discards down when the card leaves", () => {
    const state = threeSeatGame();
    state.seats[0]!.victoryPoints = 1;
    state.seats[0]!.hand = [];
    state.seats[0]!.library = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: "Conditioning" }));
    state.seats[1]!.permanents.push(inPlay("bs", "The Bitter and Sweet Story"));
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    expect(state.seats[0]!.hand).toHaveLength(9);
    state.seats[1]!.permanents = [];
    expect(ids(engine).every((i) => i.startsWith("choice:"))).toBe(true);
    for (let i = 0; i < 2; i++) engine.choose(ids(engine)[0]!);
    expect(state.seats[0]!.hand).toHaveLength(7);
  });
});

describe("Gran Madre di Dio, Italy (100847)", () => {
  /** Alice controls Gran Madre on V1 (capacity 6); `seat` influences out a
   *  vampire of the given capacity. */
  function out(seat: number, capacity: number, phase = "influence"): MinionState {
    const state = fourSeats();
    const v1 = find(state, "V1");
    v1.capacity = 6;
    v1.attached.push(inPlay("gm", "Gran Madre di Dio, Italy"));
    const owner = state.seats[seat]!;
    owner.uncontrolled = [{ counters: capacity, card: makeMinion("NEW", owner.id, { capacity, blood: 0 }) }];
    Object.assign(turn(state), { seat: owner.id, phase, transfersLeft: 4, unlockDone: true });
    const engine = new VtesEngine(state, testRegistry);
    if (phase === "influence") runTrace(engine, [[owner.id, "inf:out:NEW"]]);
    return find(state, "NEW");
  }
  it("locks the prey's and the predator's new vampire; a younger one burns 1 blood", () => {
    for (const seat of [1, 3]) {
      const young = out(seat, 5);
      expect([young.locked, young.blood]).toEqual([true, 4]);
    }
    const peer = out(1, 6);
    expect([peer.locked, peer.blood]).toEqual([true, 6]);
  });
  it("ignores a Methuselah who is neither predator nor prey, and its own controller", () => {
    for (const seat of [2, 0]) {
      const n = out(seat, 5);
      expect([n.locked, n.blood]).toEqual([false, 5]);
    }
  });
  it("RTR 19960112: a new controller puts it on any of their minions; with none it is burned", () => {
    for (const none of [false, true]) {
      const state = threeSeatGame();
      find(state, "V1").attached.push(inPlay("gm", "Gran Madre di Dio, Italy"));
      if (none) state.seats[1]!.minions = [];
      const engine = new VtesEngine(state, testRegistry);
      engine.changePermanentControl("gm", "Bob");
      if (none) {
        expect(state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))).toEqual([]);
      } else {
        expect(ids(engine)).toEqual([
          "choice:Gran Madre di Dio, Italy:gm:relocate:W",
          "choice:Gran Madre di Dio, Italy:gm:relocate:M",
        ]);
      }
    }
  });
  // LSJ 20090324: an action targeting a card is directed at its controller —
  // engine-wide, asserted in destroyer-allies.test.ts ("LSJ 20090324").
  // LSJ 20080114: equipment in hand, location in play — asserted below.
  // G00025 (ANK 20200629-2, LSJ 20091208, RTR 19951017), Narrow Minds and
  // Wash "replace next unlock": engine-wide delayed replacement, not
  // applicable per card (Wash's held draw is in out-of-turn-cancels.test.ts).
  // G00058 (LSJ 20061207, LSJ 20080630, LSJ 20011023, ANK 20190104,
  // LSJ 19980212, LSJ 20030224, LSJ 20060106, LSJ 20061013), the cancel
  // group of Wash and Not to Be: asserted in out-of-turn-cancels.test.ts and
  // library-verify-wave-246.test.ts.

  it("7645.100847: a unique equipment in hand, a location rather than equipment in play", () => {
    const h = testRegistry["Gran Madre di Dio, Italy"]!;
    expect(h.isUnique).toBe(true);
    expect(h.permanentTags).toEqual(expect.arrayContaining(["location", "notEquipment"]));
  });
});

describe("Narrow Minds (101265)", () => {
  const priced = (redirect: boolean) => ({ name: "x", bloodCost: 0, poolCost: 0, types: ["reaction" as const], requires: [], tags: [], ...(redirect ? { redirectsBleed: true } : {}) });
  it("taxes a redirecting minion card 1 blood or life, and nothing else", () => {
    const state = threeSeatGame();
    state.seats[2]!.permanents.push(inPlay("nm", "Narrow Minds"));
    const vamp = find(state, "W");
    const ally = makeAlly("A", "Bob", 2);
    state.seats[1]!.minions.push(ally);
    for (const m of [vamp, ally]) {
      expect(playCostFor(state, priced(true), m, null, null).blood).toBe(1);
      expect(playCostFor(state, priced(false), m, null, null).blood).toBe(0);
    }
    expect(testRegistry["Narrow Minds"]!.delayedReplace).toBe("unlock");
  });
});

describe("vanilla Camarilla vampires", () => {
  it.each([["Elena Gutierrez (G3)", 200407], ["Lana Butcher (G3)", 200812]] as const)("%s prints its sect and nothing else", (name, id) => {
    expect(importCryptCard(id).sect).toBe("camarilla");
    const e = testRegistry[name]!.cryptEntry!();
    expect(e.statics).toEqual({});
    expect(e.tags).toEqual([]);
  });
});

describe("Black Cat (G1)", () => {
  const equipment = (poolCost: number) => ({ name: "x", bloodCost: 0, poolCost, types: ["equipment" as const], requires: [], tags: [] });
  it("equipment costs her 1 less pool, never below 0", () => {
    const state = threeSeatGame();
    const cat = give(find(state, "V1"), "Black Cat (G1)");
    expect(playCostFor(state, equipment(2), cat, null, null).pool).toBe(1);
    expect(playCostFor(state, equipment(0), cat, null, null).pool).toBe(0);
    expect(playCostFor(state, equipment(2), find(state, "W"), null, null).pool).toBe(2);
  });
  it("8734.200201: the cost on a minion follows the bearer — reduced on her, normal on another", () => {
    const state = threeSeatGame();
    const cat = give(find(state, "V1"), "Black Cat (G1)");
    expect(equipmentPoolCostOn(cat, 2)).toBe(1);
    expect(equipmentPoolCostOn(cat, 0)).toBe(0);
    expect(equipmentPoolCostOn(find(state, "W"), 2)).toBe(2);
  });
  function peace(catOnW: boolean): string[] {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.sect = "independent";
    const w = find(state, "W");
    if (catOnW) give(w, "Black Cat (G1)");
    w.attached.push({ card: { id: "g", name: ".44 Magnum" }, locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon"] });
    state.seats[0]!.hand = [{ id: "pt", name: "Peace Treaty" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Peace Treaty"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "vote:caller:for"],
    ]);
    for (let i = 0; i < 40 && !ids(engine).some((o) => o.includes(":keepOrBurn:")); i++) step(engine);
    return engine.decision()!.options.map((o) => o.label);
  }
  it("8733.200201: Peace Treaty's ransom for a weapon on her is 1 pool lower", () => {
    const printed = testRegistry[".44 Magnum"]!.poolCost!;
    expect(peace(false).some((l) => l.includes(`pay ${printed} pool`))).toBe(true);
    expect(peace(true).some((l) => l.includes(`pay ${printed - 1} pool`))).toBe(true);
  });
});

describe.each(["Anson (G1)", "Nana Buruku (G4)"])("%s: two master phase actions while ready", (name) => {
  function actions(setup: (s: GameState, m: MinionState) => void = () => {}): number {
    const state = threeSeatGame();
    const m = give(find(state, "V1"), name);
    setup(state, m);
    Object.assign(turn(state), { phase: "master", masterActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    engine.decision();
    return turn(state).masterActionsLeft;
  }
  it("gives two instead of one, while locked too", () => {
    expect(actions()).toBe(2);
    expect(actions((_s, m) => { m.locked = true; })).toBe(2);
  });
  it("gives one in torpor, or for another Methuselah's vampire", () => {
    expect(actions((_s, m) => { m.inTorpor = true; })).toBe(1);
    expect(actions((s, m) => { m.inTorpor = true; give(find(s, "W"), name); })).toBe(1);
  });
  it("does not stack with another 'two instead of one' (Rumors of Gehenna)", () => {
    expect(actions((s) => { s.seats[1]!.permanents.push({ card: { id: "r", name: "x" }, locked: false, usedThisPhase: false, statics: { masterActionsFor: ["Alice"] }, tags: [] }); })).toBe(2);
  });
  it("counts a vampire who becomes ready during the phase, once", () => {
    const state = threeSeatGame();
    const m = give(find(state, "V1"), name);
    m.inTorpor = true;
    Object.assign(turn(state), { phase: "master", masterActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    expect(turn(state).masterActionsLeft).toBe(1);
    m.inTorpor = false;
    engine.decision();
    engine.decision();
    expect(turn(state).masterActionsLeft).toBe(2);
  });
  it("is given as the next master phase opens, after the out-of-turn debt", () => {
    const state = threeSeatGame();
    give(find(state, "W"), name);
    state.seats[1]!.outOfTurnMasterUsed = true;
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 20 && !(turn(state).seat === "Bob" && turn(state).phase === "master"); i++) step(engine);
    expect(turn(state).masterActionsLeft).toBe(1);
  });
});

describe("Nana Buruku (G4)", () => {
  it("+1 hand size while ready, none in torpor", () => {
    const state = threeSeatGame();
    const m = give(find(state, "V1"), "Nana Buruku (G4)");
    expect(handSizeOf(state, "Alice")).toBe(8);
    m.inTorpor = true;
    expect(handSizeOf(state, "Alice")).toBe(7);
  });
});

describe("Dónal O'Connor (G2)", () => {
  function blocked(blood: number, changeOfTarget = false): GameState {
    const state = threeSeatGame();
    give(find(state, "V1"), "Dónal O'Connor (G2)");
    find(state, "V1").blood = 4;
    find(state, "M").blood = blood;
    if (changeOfTarget) state.seats[0]!.hand.push({ id: "ct", name: "Change of Target" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    if (changeOfTarget) runTrace(engine, [["Alice", "play:Change of Target:basic:V1:ct"]]);
    for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat") && state.frames.length > 1; i++) step(engine);
    return state;
  }
  it("8757.200364: an empty vampire may still block him, and burns nothing", () => {
    const state = blocked(0);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(find(state, "M").blood).toBe(0);
  });
  it("8758.200364: the blocker burns 1 blood on the successful block even if no combat begins", () => {
    const state = blocked(2, true);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(state, "M").blood).toBe(1);
  });
});

describe("Constanza Vinti (G2)", () => {
  function bleed(setup: (s: GameState) => void): number {
    const state = threeSeatGame();
    give(find(state, "V1"), "Constanza Vinti (G2)");
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = state.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    return currentBleed(state, af);
  }
  const ventrue = (s: GameState, seat: number) => { s.seats[seat]!.minions[0]!.clan = "Ventrue"; };
  it("+2 bleed against a Methuselah with a ready Ventrue", () => {
    const base = bleed(() => {});
    expect(bleed((s) => ventrue(s, 1))).toBe(base + 2);
    expect(bleed((s) => { ventrue(s, 1); find(s, "W").locked = true; })).toBe(base + 2);
  });
  it("nothing for a torpid Ventrue, a Ventrue antitribu, or one controlled by someone else", () => {
    const base = bleed(() => {});
    expect(bleed((s) => { ventrue(s, 1); find(s, "W").inTorpor = true; })).toBe(base);
    expect(bleed((s) => { find(s, "W").clan = "Ventrue antitribu"; })).toBe(base);
    expect(bleed((s) => ventrue(s, 2))).toBe(base);
  });
});

describe("The Bitter and Sweet Story: no discard down after the final oust (Antigravity trial, table 2)", () => {
  function lastOust(carolStanding: boolean) {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(inPlay("bs", "The Bitter and Sweet Story"));
    state.seats[0]!.victoryPoints = 1;
    state.seats[0]!.hand = Array.from({ length: 9 }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }));
    state.seats[0]!.library = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: "Conditioning" }));
    state.seats[1]!.hand = [];
    state.seats[1]!.pool = 1;
    if (!carolStanding) state.seats[2]!.ousted = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const seen: string[] = [];
    for (let i = 0; i < 40 && !state.seats[1]!.ousted; i++) step(engine);
    expect(state.seats[1]!.ousted).toBe(true);
    for (let i = 0; i < 10; i++) {
      const dp = engine.decision();
      if (!dp) break;
      seen.push(...dp.options.map((o) => o.id));
      if (dp.options.some((o) => o.id.includes(":handSizeDown:"))) break;
      step(engine);
    }
    return seen;
  }
  it("the last rival ousted: the game is over, no handSizeDown choice", () => {
    expect(lastOust(false).some((i) => i.includes(":handSizeDown:"))).toBe(false);
  });
  it("control: with a rival still standing, the card leaving play does ask for the discard down", () => {
    expect(lastOust(true).some((i) => i.includes(":handSizeDown:"))).toBe(true);
  });
});
