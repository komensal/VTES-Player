/**
 * Wave 547: Hafsa, Basir, Layla bint-Nadr, Louis de Maisonneuve, Juanita
 * Santiago, The Siamese, Howler's rulings, Legacy of Pander's ruling.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { canCommitDiablerie, isSterile } from "../../src/engine/derived.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
function asVampire(m: MinionState, name: string) {
  const self = handlers[name]?.cryptEntry?.();
  if (!self) throw new Error(`missing ${name}`);
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller, locked: false, usedThisPhase: false, statics: self.statics, tags: self.tags });
  return m;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function passive(e: VtesEngine) {
  const dp = e.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(e, [[dp.seat, o.id]]);
}
function until(e: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (ids(e).some((o) => o.startsWith(prefix))) return true;
    passive(e);
  }
  return false;
}
const settle = (s: GameState, e: VtesEngine) => { for (let i = 0; i < 80 && s.frames.length > 1; i++) passive(e); };

/** Alice's minion phase; V1 bleeds Bob, whose minion is M. */
function table(setup: (v1: MinionState, m: MinionState, s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  setup(find(state, "V1"), find(state, "M"), state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function poolLostToBleed(setup: Parameters<typeof table>[0]): number {
  const t = table(setup);
  const before = t.state.seats[1]!.pool;
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  settle(t.state, t.engine);
  return before - t.state.seats[1]!.pool;
}

describe("Hafsa, The Watcher (200559)", () => {
  const hafsa = "Hafsa, The Watcher (G5)";
  function blockBoard(blocker: Partial<MinionState>, named = true) {
    const t = table((v1, m) => {
      if (named) asVampire(v1, hafsa);
      Object.assign(m, blocker);
    });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    return t;
  }
  it.each([["camarilla", true, 1], ["sabbat", true, 0], ["camarilla", false, 0]] as const)(
    "a %s blocker (ability present: %s) burns %i blood to attempt",
    (sect, named, toll) => {
      const t = blockBoard({ sect, blood: 3 }, named);
      expect(until(t.engine, "block:M")).toBe(true);
      runTrace(t.engine, [["Bob", "block:M"]]);
      expect(find(t.state, "M").blood).toBe(3 - toll);
    },
  );
  it("a Camarilla vampire with no blood cannot attempt the block", () => {
    expect(until(blockBoard({ sect: "camarilla", blood: 0 }).engine, "block:M")).toBe(false);
    expect(until(blockBoard({ sect: "sabbat", blood: 0 }).engine, "block:M")).toBe(true);
  });
  it("has no bleed bonus of her own", () => {
    expect(poolLostToBleed((v1) => asVampire(v1, hafsa))).toBe(1);
  });
  it.each([["Banu Haqim", 2], ["Brujah", 1]] as const)("a %s bleeding her controller bleeds for %i", (clan, lost) => {
    expect(poolLostToBleed((v1, m) => { v1.clan = clan; asVampire(m, hafsa); })).toBe(lost);
  });
  it("gives no bonus from torpor, nor against another Methuselah", () => {
    expect(poolLostToBleed((v1, m) => { v1.clan = "Banu Haqim"; asVampire(m, hafsa); m.inTorpor = true; })).toBe(1);
    expect(poolLostToBleed((v1, _m, s) => { v1.clan = "Banu Haqim"; asVampire(s.seats[2]!.minions[0]!, hafsa); })).toBe(1);
  });
});

describe("Basir (200175)", () => {
  const basir = "Basir (G4)";
  function masterPhase(onto: "V1" | "M", named = true) {
    const t = table((v1, _m, s) => {
      Object.assign(v1, { capacity: 1, blood: 0 });
      if (named) asVampire(v1, basir);
      Object.assign(s.frames[0]!, { phase: "master", masterActionsLeft: 1 });
      s.seats[0]!.hand = [{ id: "q", name: "Quietus" }];
    });
    const play = ids(t.engine).find((o) => o.startsWith("play:Quietus:") && o.includes(`:${onto}:`));
    expect(play, ids(t.engine).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", play!]]);
    for (let i = 0; i < 20 && t.state.seats[0]!.hand.some((c) => c.id === "q"); i++) passive(t.engine);
    for (let i = 0; i < 6 && t.state.frames.length > 1; i++) passive(t.engine);
    return t;
  }
  it("gains 1 blood after you put a master Discipline card on him", () => {
    expect(find(masterPhase("V1").state, "V1").blood).toBe(1);
  });
  it("gains nothing without the ability, or when the card goes elsewhere", () => {
    expect(find(masterPhase("V1", false).state, "V1").blood).toBe(0);
    expect(find(masterPhase("M").state, "V1").blood).toBe(0);
  });
  it.each([[true, false], [false, true]] as const)("cannot block (ability: %s → block offered: %s)", (named, offered) => {
    const t = table((_v1, m) => { if (named) asVampire(m, basir); });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(until(t.engine, "block:M")).toBe(offered);
  });
  it.each([[true, false], [false, true]] as const)("cannot play reaction cards (ability: %s → offered: %s)", (named, offered) => {
    const t = table((_v1, m, s) => {
      if (named) asVampire(m, basir);
      m.disciplines = { dom: "superior" };
      s.seats[1]!.hand = [{ id: "d", name: "Deflection" }];
    });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(until(t.engine, "play:Deflection:")).toBe(true);
    expect(ids(t.engine).some((id) => id.startsWith("play:Deflection:") && id.includes(":M:"))).toBe(offered);
  });
});

describe("Layla bint-Nadr, Louis de Maisonneuve, Juanita Santiago, The Siamese", () => {
  it("Layla (200818): Independent and Blood cursed — no diablerie, no statics", () => {
    const c = importCryptCard(200818);
    expect([c.sect, c.bloodCursed]).toEqual(["independent", true]);
    expect(handlers[c.name]!.cryptEntry!().statics).toEqual({});
    const s = threeSeatGame();
    const m = makeMinion("L", "Alice", { clan: "Banu Haqim" });
    expect(canCommitDiablerie(s, m)).toBe(true);
    expect(canCommitDiablerie(s, { ...m, bloodCursed: true })).toBe(false);
  });
  it("Louis (200861): Sabbat and nothing else", () => {
    const c = importCryptCard(200861);
    expect([c.sect, !!c.sterile, !!c.bloodCursed]).toEqual(["sabbat", false, false]);
    expect(handlers[c.name]!.cryptEntry!().statics).toEqual({});
  });
  it("Juanita (200730): Sabbat, sterile", () => {
    const c = importCryptCard(200730);
    expect([c.sect, c.sterile]).toEqual(["sabbat", true]);
    expect(isSterile(makeMinion("J", "Alice", { sterile: c.sterile }))).toBe(true);
    expect(handlers[c.name]!.cryptEntry!().statics).toEqual({});
  });
  it("The Siamese (201285): Sabbat, sterile, +1 bleed", () => {
    const c = importCryptCard(201285);
    expect([c.sect, c.sterile]).toEqual(["sabbat", true]);
    expect(poolLostToBleed((v1) => asVampire(v1, c.name))).toBe(2);
    expect(poolLostToBleed(() => {})).toBe(1);
  });
});

describe("Howler (200607)", () => {
  function combat(howler: boolean, retainer: boolean) {
    const t = table((v1) => {
      if (howler) asVampire(v1, "Howler (G2)");
      v1.blood = 6;
      v1.attached.push({ card: { id: "gun", name: ".44 Magnum" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon", "gun"] });
      if (retainer) v1.attached.push({ card: { id: "gr", name: "Ghoul Retainer" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: testRegistry["Ghoul Retainer"]!.permanentStatics ?? {}, tags: ["retainer", "ghoul"], life: 2 });
    });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(until(t.engine, "block:M")).toBe(true);
    runTrace(t.engine, [["Bob", "block:M"]]);
    return t;
  }
  it("LSJ 20100321: has a weapon she cannot strike with", () => {
    const t = combat(true, false);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "gun")).toBe(true);
    expect(until(t.engine, "ability:.44 Magnum:gun:")).toBe(false);
    expect(until(combat(false, false).engine, "ability:.44 Magnum:gun:")).toBe(true);
  });
  it("LSJ 20040607: a Ghoul Retainer on her can use the weapon she holds", () => {
    const t = combat(true, true);
    expect(until(t.engine, "choice:Ghoul Retainer:gr:wield:gun")).toBe(true);
  });
});

describe("\"cannot play reaction cards\" and combined cards", () => {
  function referendum(barred: "V1" | "M", name: "Basir (G4)" | null) {
    const t = table((v1, m, s) => {
      Object.assign(v1, { sect: "sabbat", clan: "Lasombra" });
      m.clan = "Lasombra";
      if (name) asVampire(barred === "V1" ? v1 : m, name);
      s.seats[0]!.hand = [{ id: "lp", name: "Legacy of Pander" }, { id: "oa", name: "Ominous Chorus" }];
      s.seats[1]!.hand = [{ id: "ob", name: "Ominous Chorus" }];
    });
    const offered = new Set<string>();
    const call = ids(t.engine).find((o) => o.startsWith("play:Legacy of Pander:"));
    expect(call, ids(t.engine).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", call!]]);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      for (const o of ids(t.engine)) if (o.startsWith("play:Ominous Chorus:")) offered.add(o.split(":")[3]!);
      passive(t.engine);
    }
    return offered;
  }
  it("bars the reaction half for a barred voter who is not acting", () => {
    expect(referendum("M", null).has("M")).toBe(true);
    expect(referendum("M", "Basir (G4)").has("M")).toBe(false);
  });
  it("leaves the modifier half to the acting vampire", () => {
    expect(referendum("V1", "Basir (G4)").has("V1")).toBe(true);
  });
});
