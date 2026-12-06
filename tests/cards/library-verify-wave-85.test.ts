/** Highway Haven: RV, Kaymakli Fragment, Reliquary: Akunanse Remains,
 *  Talbot's Chainsaw, The Book of Going Forth by Night (wave 85). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { capacityOf, disciplinesOf } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function board(hand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "independent", disciplines: { ser: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function give(t: T, name: string, to: string, seat: string, id: string) {
  t.engine.putPermanentInPlay({ card: { id, name }, seat, attachTo: to, statics: { ...testRegistry[name]!.permanentStatics }, tags: [...(testRegistry[name]!.permanentTags ?? [])] });
  t.engine = new VtesEngine(t.state, testRegistry);
}
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

const unlockOf = (t: T, seatBefore = "Carol") => {
  Object.assign(t.state.frames[0]!, { seat: seatBefore, phase: "discard", unlockDone: true });
  t.engine = new VtesEngine(t.state, testRegistry);
};
function bobTurn(t: T) {
  Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
  for (const id of ["V1", "W"]) find(t.state, id).locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
}

describe("Highway Haven: RV", () => {
  const haven = (sect: "anarch" | "camarilla") => {
    const t = board();
    find(t.state, "V1").sect = sect;
    give(t, "Highway Haven: RV", "V1", "Alice", "rv");
    return t;
  };
  it("gives a first-round press to end combat", () => {
    const t = haven("anarch");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    expect(until(t, (o) => o === "strike:hand", 12)).toBeDefined();
    const cf = t.state.frames.find((f) => f.kind === "combat") as unknown as { pressesEndOnlyRound?: { acting: number } };
    expect(cf.pressesEndOnlyRound?.acting).toBe(1);
  });
  it("lets a werewolf burn it and attack, and keeps the attacker of an anarch locked", () => {
    const rushed = (sect: "anarch" | "camarilla") => {
      const t = haven(sect);
      find(t.state, "W").attached.push({ card: { id: "ww", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
      bobTurn(t);
      expect(ids(t).some((o) => o.startsWith("act:Highway Haven: RV:rv:rush:M:"))).toBe(false);
      take(t, (o) => o === "act:Highway Haven: RV:rv:rush:W:V1");
      const flag = find(t.state, "W").skipNextUnlock === true;
      expect(until(t, (o) => o === "strike:hand", 20)).toBeDefined();
      expect(has(t, "V1", "Highway Haven: RV")).toBe(false);
      return flag;
    };
    expect(rushed("anarch")).toBe(true);
    expect(rushed("camarilla")).toBe(false);
  });
});

describe("Kaymakli Fragment", () => {
  const held = (sect: "sabbat" | "camarilla") => {
    const t = board();
    find(t.state, "V1").sect = sect;
    give(t, "Kaymakli Fragment", "V1", "Alice", "kay");
    return t;
  };
  const draw = (o: string) => o.startsWith("act:Kaymakli Fragment") && o.includes("draw");
  it("lets only a Sabbat vampire draw five", () => {
    expect(ids(held("camarilla")).some(draw)).toBe(false);
    const t = held("sabbat");
    const before = t.state.seats[0]!.library.length;
    take(t, draw);
    for (let i = 0; i < 40 && t.state.seats[0]!.library.length === before; i++) passive(t);
    expect(t.state.seats[0]!.library.length).toBeLessThanOrEqual(before - 5);
  });
  it("can be stolen with a strike", () => {
    const t = held("sabbat");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o === "strike:hand");
    take(t, (o) => o === "strike:stealEquipment:kay:foe");
    settle(t);
    expect(has(t, "W", "Kaymakli Fragment")).toBe(true);
  });
});

describe("Reliquary: Akunanse Remains", () => {
  const relic = (clan: string) => {
    const t = board();
    Object.assign(find(t.state, "V1"), { clan, disciplines: {} });
    give(t, "Reliquary: Akunanse Remains", "V1", "Alice", "rel");
    unlockOf(t);
    return t;
  };
  const choice = (o: string) => o.endsWith(":unlockDiscipline:for");
  it("grants the chosen level, bleed and capacity to an Akunanse", () => {
    const t = relic("Akunanse");
    take(t, choice);
    expect(disciplinesOf(find(t.state, "V1"))["for"]).toBe("basic");
    expect(capacityOf(find(t.state, "V1"))).toBe(9);
  });
  it("gives another clan nothing", () => {
    const t = relic("Brujah");
    expect(until(t, choice, 8)).toBeUndefined();
    expect(capacityOf(find(t.state, "V1"))).toBe(8);
  });
});

describe("Talbot's Chainsaw", () => {
  it("cuts a minion its controller picks in their unlock phase", () => {
    const t = board();
    give(t, "Talbot's Chainsaw", "V1", "Alice", "saw");
    unlockOf(t);
    take(t, (o) => o.startsWith("choice:Talbot's Chainsaw") && o.endsWith(":V1"));
    settle(t);
    expect(find(t.state, "V1").blood).toBeLessThan(6);
  });
  it("stops its bearer hunting and offers a rush", () => {
    const t = board();
    give(t, "Talbot's Chainsaw", "V1", "Alice", "saw");
    expect(ids(t)).not.toContain("hunt:V1");
    expect(ids(t).some((o) => o === "act:Talbot's Chainsaw:saw:rush:V1:W")).toBe(true);
  });
});

describe("The Book of Going Forth by Night", () => {
  it("grants superior Serpentis", () => {
    const t = board();
    find(t.state, "V1").disciplines = {};
    give(t, "The Book of Going Forth by Night", "V1", "Alice", "book");
    expect(disciplinesOf(find(t.state, "V1")).ser).toBe("superior");
  });
});
