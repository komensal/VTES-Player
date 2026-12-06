/** Attached and table masters (wave 102). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { disciplinesOf, mayAttemptBlock, VtesEngine } from "../../src/engine/index.ts";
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

const inPlay = (t: T, name: string) =>
  [...t.state.seats.flatMap((s) => s.permanents), ...t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))]
    .filter((p) => p.card.name === name);
const reopen = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "minion", unlockDone: true });
  find(t.state, "V1").locked = false;
  find(t.state, "W").locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
};
const unlockPhaseOf = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
function called(name: string, v1: Partial<MinionState> = {}, terms: string | null = null, mode = "", w: Partial<MinionState> = {}): T {
  const t = board([name, name], v1, w);
  take(t, card(mode ? `${name}:${mode}` : name));
  if (terms !== null) take(t, (o) => o === `terms:${terms}`);
  take(t, (o) => o === "vote:caller:for");
  settle(t);
  return t;
}
const termIds = (t: T, name: string) => {
  take(t, card(name));
  expect(until(t, (o) => o.startsWith("terms:"))).toBeDefined();
  return ids(t);
};
const offers = (t: T, name: string) => ids(t).some(card(name));

function master(name: string, v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board([name], v1, w);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
const playOn = (t: T, name: string, id: string) => { take(t, (o) => card(name)(o) && o.includes(`:${id}:`)); settle(t); };
const worn = (t: T, name: string, id: string) => find(t.state, id).attached.find((p) => p.card.name === name);
const attach = (t: T, name: string, id: string, statics = testRegistry[name]!.permanentStatics ?? {}) =>
  t.engine.putPermanentInPlay({ card: { id: `${name}-${id}-${Math.random()}`, name }, seat: "Alice", attachTo: id, statics, tags: [] });
const alice = (t: T, name: string) => ids(t).some(card(name));

describe("Feral Spirit", () => {
  it("makes a Gangrel an Ahrimane of the Sabbat with Spiritus, sterile", () => {
    const t = master("Feral Spirit", { clan: "Gangrel" });
    playOn(t, "Feral Spirit", "V1");
    const v = find(t.state, "V1");
    expect([v.clan, v.sterile, disciplinesOf(v).spi]).toEqual(["Ahrimane", true, "basic"]);
  });
  it("is not offered for a Brujah", () => {
    expect(alice(master("Feral Spirit", { clan: "Brujah" }), "Feral Spirit")).toBe(false);
  });
});

describe("Haven Affinity", () => {
  const swing = (affinity: boolean) => {
    const t = board([], {}, { clan: "Tzimisce", disciplines: { pot: "basic" } }, ["Torn Signpost"]);
    if (affinity) attach(t, "Haven Affinity", "W");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return everOffered(t, (o) => o.startsWith("play:Torn Signpost:superior:W"));
  };
  it("lets a blocking Tzimisce play the superior version", () => expect(swing(true)).toBe(true));
  it("does nothing without the card", () => expect(swing(false)).toBe(false));
});

describe("Infernal Pact", () => {
  it("plays the chosen Discipline at superior without holding it", () => {
    const t = master("Infernal Pact", { clan: "Tremere antitribu" });
    take(t, card("Infernal Pact"));
    take(t, (o) => o.endsWith(":pact:dom"));
    expect(worn(t, "Infernal Pact", "V1")?.statics.playsSuperior).toEqual(["dom"]);
    t.state.seats[0]!.hand = [{ id: "cond", name: "Conditioning" }];
    reopen(t, "Alice");
    take(t, (o) => o === "bleed:V1");
    expect(until(t, (o) => o.startsWith("play:Conditioning:superior:V1"))).toBeDefined();
  });
});

describe("Infamous Insurgent", () => {
  it("needs a Red List Anarch, who turns infernal with 2 votes", () => {
    expect(alice(master("Infamous Insurgent", { sect: "anarch" }), "Infamous Insurgent")).toBe(false);
    const t = master("Infamous Insurgent", { sect: "anarch", redList: true });
    playOn(t, "Infamous Insurgent", "V1");
    expect(worn(t, "Infamous Insurgent", "V1")?.statics).toMatchObject({ infernal: true, votes: 2 });
  });
  it("unlocks a ready Anarch once in the minion phase", () => {
    const t = board([], { sect: "anarch", redList: true });
    attach(t, "Infamous Insurgent", "V1");
    find(t.state, "V1").locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o.startsWith("ability:Infamous Insurgent:"));
    expect(find(t.state, "V1").locked).toBe(false);
  });
});

describe("Island of Yiaros", () => {
  it("adds the striker's votes to strength", () => {
    const t = board([], { title: "prince" });
    t.engine.putPermanentInPlay({ card: { id: "iy", name: "Island of Yiaros" }, seat: "Alice", attachTo: null, statics: {}, tags: ["location"] });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    const before = find(t.state, "W").blood;
    take(t, (o) => o.startsWith("ability:Island of Yiaros:iy:V1"));
    settle(t);
    expect(before - find(t.state, "W").blood).toBe(3);
  });
});

describe("Treaty of Laibach", () => {
  it("mirrors Serpentis and Blood Sorcery, lowering too [LSJ 20080205]", () => {
    const t = board([], { clan: "Ministry", disciplines: { ser: "superior" } }, { clan: "Tremere", disciplines: { tha: "basic", ser: "superior" } });
    t.engine.putPermanentInPlay({ card: { id: "tl", name: "Treaty of Laibach" }, seat: "Alice", attachTo: null, statics: testRegistry["Treaty of Laibach"]!.permanentStatics!, tags: [] });
    expect(disciplinesOf(find(t.state, "V1")).tha).toBe("superior");
    expect(disciplinesOf(find(t.state, "W")).ser).toBe("basic");
    t.engine.burnPermanent("tl");
    expect(disciplinesOf(find(t.state, "V1")).tha).toBeUndefined();
  });
  it("needs both clans", () => {
    expect(alice(master("Treaty of Laibach", { clan: "Ministry" }), "Treaty of Laibach")).toBe(false);
  });
});

describe("True Faith", () => {
  it("costs a vampire 2 more pool and stops infernal blockers", () => {
    const t = master("True Faith", {}, { infernal: true });
    playOn(t, "True Faith", "V1");
    expect(t.state.seats[0]!.pool).toBe(17);
    reopen(t, "Alice");
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(mayAttemptBlock(t.state, af, find(t.state, "W"))).toBe(false);
    expect(mayAttemptBlock(t.state, af, find(t.state, "M"))).toBe(true);
  });
  it("is not put on an infernal minion", () => {
    expect(alice(master("True Faith", { infernal: true }), "True Faith")).toBe(false);
  });
  it("burns if the bearer becomes infernal", () => {
    const t = board([]);
    attach(t, "True Faith", "V1");
    find(t.state, "V1").infernal = true;
    take(t, (o) => o === "bleed:V1");
    expect(worn(t, "True Faith", "V1")).toBeUndefined();
  });
});

describe("Unacceptable Appearance", () => {
  it("makes a Pander that Nosferatu antitribu may attack", () => {
    const t = board([], { clan: "Nosferatu antitribu" }, { clan: "Nosferatu antitribu" });
    attach(t, "Unacceptable Appearance", "W");
    expect(find(t.state, "W").clan).toBe("Pander");
    expect(until(t, (o) => o.startsWith("act:Unacceptable Appearance:"), 2)).toBeDefined();
  });
});

describe("Proxy Kissed", () => {
  const influence = (turn: number | undefined) => {
    const t = board(["Proxy Kissed"], { clan: "Giovanni", blood: 2, ...(turn ? { influencedTurn: turn } : {}) });
    Object.assign(t.state.frames[0]!, { phase: "influence", transfersLeft: 0 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("follows an influence-out of a Giovanni, as an out-of-turn master", () => {
    const t = influence(1);
    take(t, card("Proxy Kissed"));
    settle(t);
    const v = find(t.state, "V1");
    expect(v.blood).toBe(3);
    expect(disciplinesOf(v)).toMatchObject({ pot: "basic", for: "basic" });
    expect(t.state.seats[0]!.outOfTurnMasterUsed).toBe(true);
  });
  it("is not offered for a Giovanni who was already there", () => {
    expect(alice(influence(undefined), "Proxy Kissed")).toBe(false);
  });
});

describe("Transcendent Laibon", () => {
  const laibon = () => {
    const t = board([], { sect: "laibon", capacity: 10, blood: 4 });
    for (const n of ["Aye", "Aye", "Aye", "Orun", "Orun", "Orun"]) attach(t, n, "V1", {});
    attach(t, "Transcendent Laibon", "V1");
    return t;
  };
  it("charges a younger blocker 1 blood", () => {
    const t = laibon();
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    expect(find(t.state, "W").blood).toBeLessThan(6);
  });
  it("feeds the bearer in the unlock phase and burns without the third Aye", () => {
    const t = laibon();
    unlockPhaseOf(t, "Alice");
    ids(t);
    until(t, (o) => o === "bleed:V1", 6);
    expect(find(t.state, "V1").blood).toBe(5);
    t.engine.burnPermanent(find(t.state, "V1").attached.find((p) => p.card.name === "Aye")!.card.id);
    until(t, (o) => o === "nothing", 2);
    expect(worn(t, "Transcendent Laibon", "V1")).toBeUndefined();
  });
});
