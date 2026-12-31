/** Heaven's Gate, Shotgun Ritual, Target Retainer, Fata Amria (wave 92). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, handSizeOf, vampireVotes, VtesEngine } from "../../src/engine/index.ts";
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
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false });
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

describe("Year of Fortune", () => {
  it("gives the chosen Methuselah +1 hand size, once", () => {
    const t = called("Year of Fortune", {}, "Bob");
    expect(handSizeOf(t.state, "Bob")).toBe(8);
    expect(handSizeOf(t.state, "Alice")).toBe(7);
    reopen(t, "Alice");
    expect(termIds(t, "Year of Fortune").some((o) => o.includes("Bob"))).toBe(false);
  });
});

describe("The Meddling of Semsith", () => {
  it("costs the caller a card and holds the chosen seat's replacements", () => {
    const t = called("The Meddling of Semsith", {}, "Bob");
    expect(handSizeOf(t.state, "Alice")).toBe(6);
    t.state.seats[1]!.hand = [{ id: "b9", name: "Trap" }];
    reopen(t, "Alice");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    const library = t.state.seats[1]!.library.length;
    take(t, card("Trap"));
    settle(t);
    expect(t.state.seats[1]!.library.length).toBe(library);
    take(t, (o) => o === "end");
    expect(t.state.seats[1]!.library.length).toBe(library - 1);
  });
  it("cannot choose the caller", () => {
    expect(termIds(board(["The Meddling of Semsith"]), "The Meddling of Semsith")).not.toContain("terms:Alice");
  });
});

describe("National Guard Support", () => {
  it("lowers stealth on directed actions", () => {
    const t = called("National Guard Support", { title: "prince" });
    expect(inPlay(t, "National Guard Support")).toHaveLength(1);
    reopen(t, "Alice");
    expect(ids(t).some(card("National Guard Support"))).toBe(false);
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && currentStealth(t.state, af.actionId)).toBe(-1);
  });
  it("counts its counters for burning it", () => {
    const t = called("National Guard Support", { title: "prince" });
    inPlay(t, "National Guard Support")[0]!.counters = 2;
    reopen(t, "Bob");
    take(t, (o) => o.startsWith("act:National Guard Support"));
    settle(t);
    expect(inPlay(t, "National Guard Support")).toHaveLength(0);
  });
});

describe("Rumors of Gehenna", () => {
  it("gives the chosen Methuselah two master phase actions", () => {
    const t = called("Rumors of Gehenna", {}, "Bob");
    t.state.seats[1]!.hand = [{ id: "bd", name: "Blood Doll" }];
    unlockPhaseOf(t, "Bob");
    for (let i = 0; i < 20; i++) {
      t.engine.decision();
      const tf = t.state.frames[0]!;
      if (tf.kind === "turn" && tf.phase === "master") break;
      passive(t);
    }
    const tf = t.state.frames[0]!;
    expect(tf.kind === "turn" && tf.masterActionsLeft).toBe(2);
  });
});

describe("Kuta", () => {
  it("stops the marked vampire blocking an older one", () => {
    const t = called("Kuta", { sect: "laibon" }, "W", "", { capacity: 5, blood: 4 });
    expect(inPlay(t, "Kuta")).toHaveLength(1);
    expect(find(t.state, "W").attached[0]!.statics.directedActionBloodTax).toBe(1);
    reopen(t, "Alice");
    take(t, (o) => o === "bleed:V1");
    expect(everOffered(t, (o) => o === "block:W")).toBe(false);
  });
  it("is not playable without a younger vampire", () => {
    expect(ids(board(["Kuta"], { sect: "laibon", capacity: 2, blood: 2 })).some(card("Kuta"))).toBe(false);
  });
});

describe("Hiding in the Open", () => {
  it("adds bleed, and a vampire holds only one", () => {
    const t = called("Hiding in the Open", { sect: "laibon" });
    expect(inPlay(t, "Hiding in the Open")).toHaveLength(1);
    reopen(t, "Alice");
    expect(ids(t).some(card("Hiding in the Open"))).toBe(false);
    const pool = t.state.seats[1]!.pool;
    take(t, (o) => o === "bleed:V1");
    settle(t);
    expect(pool - t.state.seats[1]!.pool).toBe(2);
  });
});

describe("Legacy of Pander", () => {
  it("LSJ 20010819: multiple copies give an untitled Pander only one vote [PIB 20130723]", () => {
    const t = called("Legacy of Pander", { sect: "sabbat" });
    const w = find(t.state, "W");
    Object.assign(w, { clan: "Pander", title: null });
    const rf = { kind: "referendum", callingMinion: null, voteGrants: {} } as never;
    expect(vampireVotes(t.state, rf, w).votes).toBe(1);
    reopen(t, "Alice");
    take(t, card("Legacy of Pander"));
    take(t, (o) => o === "vote:caller:for");
    settle(t);
    expect(inPlay(t, "Legacy of Pander").length).toBe(2);
    expect(vampireVotes(t.state, rf, find(t.state, "W")).votes).toBe(1);
    expect(vampireVotes(t.state, rf, find(t.state, "M")).votes).toBe(0);
  });
});

describe("Trumped-Up Charges", () => {
  it("puts the chosen minion on the Red List while the card lasts", () => {
    const t = called("Trumped-Up Charges", { title: "prince" }, "W");
    expect(find(t.state, "W").redList).toBe(true);
    t.engine.burnPermanent(inPlay(t, "Trumped-Up Charges")[0]!.card.id);
    expect(find(t.state, "W").redList).toBe(false);
  });
  it("gives the chosen minion's controller votes for Red List minions", () => {
    const t = board(["Trumped-Up Charges"], { title: "prince" });
    find(t.state, "M").redList = true;
    take(t, card("Trumped-Up Charges"));
    take(t, (o) => o === "terms:W");
    expect(until(t, (o) => o.startsWith("vote:grant:"))).toBeDefined();
    expect(t.engine.decision()!.seat).toBe("Bob");
  });
});

describe("Fanfare for Elysium", () => {
  it("feeds older vampires, and only the superior stays in play", () => {
    for (const [mode, count] of [["basic", 0], ["superior", 1]] as const) {
      const t = called("Fanfare for Elysium", { disciplines: { mel: mode } }, "W", mode, { capacity: 10 });
      expect(find(t.state, "W").blood).toBe(7);
      expect(inPlay(t, "Fanfare for Elysium")).toHaveLength(count);
      if (!count) continue;
      reopen(t, "Alice");
      take(t, (o) => o === "bleed:V1");
      take(t, (o) => o === "block:W");
      take(t, (o) => o.startsWith("ability:Fanfare"));
      settle(t);
      expect(find(t.state, "V1").blood).toBe(6);
      expect(inPlay(t, "Fanfare for Elysium")).toHaveLength(0);
    }
  });
  it("needs an older vampire", () => {
    expect(ids(board(["Fanfare for Elysium"], { disciplines: { mel: "basic" } })).some(card("Fanfare"))).toBe(false);
  });
});

describe("Dogs of War", () => {
  const dogs = () => called("Dogs of War", { clan: "Brujah antitribu" });
  it("lets a Brujah antitribu enter combat", () => {
    const t = dogs();
    reopen(t, "Alice");
    expect(ids(t).some((o) => o.startsWith("act:Dogs of War") && o.includes("W"))).toBe(true);
    find(t.state, "V1").clan = "Brujah";
    reopen(t, "Alice");
    expect(ids(t).some((o) => o.startsWith("act:Dogs of War") && o.includes("W"))).toBe(false);
  });
  it("burns to cancel a blood hunt on a Brujah antitribu", () => {
    const t = dogs();
    reopen(t, "Alice");
    Object.assign(find(t.state, "W"), { inTorpor: true });
    Object.assign(find(t.state, "M"), { title: "prince" });
    t.engine.commitDiablerie("V1", "W");
    take(t, (o) => o.startsWith("vote:M:for"));
    take(t, (o) => o.startsWith("ability:Dogs of War") && o.includes("cancelhunt"));
    settle(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(true);
  });
});

describe("Deploy the Hand", () => {
  const marked = () => called("Deploy the Hand", { sect: "sabbat", title: "archbishop" }, "Bob");
  it("wounds a ready minion of the marked Methuselah in each unlock phase", () => {
    const t = marked();
    unlockPhaseOf(t, "Bob");
    take(t, (o) => o.startsWith("choice:Deploy the Hand") && o.endsWith(":W"));
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("is escaped by burning the Edge", () => {
    const t = marked();
    t.state.edge = "Bob";
    unlockPhaseOf(t, "Bob");
    take(t, (o) => o.startsWith("choice:Deploy the Hand") && o.endsWith(":edge"));
    expect(t.state.seats[1]!.targetCounter).toBe(false);
    expect(find(t.state, "W").blood).toBe(6);
  });
});
