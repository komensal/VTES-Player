/** Aye, Orun, Pallid (wave 108). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { capacityOf } from "../../src/engine/derived.ts";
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
const place = (t: T, name: string, seat = "Alice", n = 1) =>
  t.engine.putPermanentInPlay({ card: { id: `${name}-${n}`, name }, seat, attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [] });
function master(name: string, v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board([name], v1, w);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
const phase = (t: T, p: string, seat = "Alice") => {
  Object.assign(t.state.frames[0]!, { seat, phase: p, unlockDone: p !== "unlock", skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const leave = (t: T, p: string) => {
  for (let i = 0; i < 30; i++) {
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn" && tf.phase !== p) return;
    passive(t);
  }
};
const hand = (t: T, i: number) => t.state.seats[i]!.hand;
const pool = (t: T, i: number) => t.state.seats[i]!.pool;
const seen = (t: T, match: (o: string) => boolean) => ids(t).some(match);
const attach = (t: T, name: string, minion: string, n: number, seat = "Alice") => {
  const h = testRegistry[name]!;
  find(t.state, minion).attached.push({
    card: { id: `${name}-${n}`, name }, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [], controller: seat,
  } as never);
};
const combat = (t: T) => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  if (!f || f.kind !== "combat") throw new Error("no combat");
  return f;
};
function duel(hand: string[] = [], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = fight(hand, v1, w, bobHand);
  for (let i = 0; i < 12 && !(t.engine.decision()?.window === "combat.beforeRange" && t.engine.decision()?.seat === "Bob"); i++) passive(t);
  return t;
}
const playOf = (t: T, name: string, minion: string) =>
  ids(t).find((o) => o.startsWith(`play:${name}:-:${minion}:`));
/** Alice announces; park at Bob's first look at it. */
const toBob = (t: T) => { for (let i = 0; i < 12 && !(t.engine.decision()?.seat === "Bob" && t.engine.decision()?.window === "action.effects"); i++) passive(t); };
const names = (t: T, minion: string, name: string) => find(t.state, minion).attached.filter((p) => p.card.name === name);

describe("Aye", () => {
  it("cancels a Frenzy card played on its Laibon, and only on its Laibon", () => {
    const t = duel([], { sect: "laibon" }, {}, ["Frenzy"]);
    attach(t, "Aye", "V1", 1);
    take(t, (o) => o === playOf(t, "Frenzy", "V1"));
    const cancel = until(t, (o) => o.startsWith("ability:Aye:"));
    expect(cancel).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, cancel!]]);
    for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
    expect(combat(t).frenzyPressRound).toBeUndefined();
    expect(names(t, "V1", "Aye")[0]!.locked).toBe(true);
  });

  it("offers nothing against a Frenzy on another vampire, or on a bearer who is not a Laibon", () => {
    const t = duel([], { sect: "laibon" }, {}, ["Frenzy"]);
    attach(t, "Aye", "V1", 1);
    take(t, (o) => o === playOf(t, "Frenzy", "W"));
    expect(until(t, (o) => o.startsWith("ability:Aye:"), 6)).toBeUndefined();
    const u = duel([], { sect: "camarilla" }, {}, ["Frenzy"]);
    attach(u, "Aye", "V1", 1);
    take(u, (o) => o === playOf(u, "Frenzy", "V1"));
    expect(until(u, (o) => o.startsWith("ability:Aye:"), 6)).toBeUndefined();
  });

  const wakeBoard = (aye: number) => {
    const t = board([], {}, { sect: "laibon", locked: true });
    for (let i = 1; i <= aye; i++) attach(t, "Aye", "W", i, "Bob");
    take(t, (o) => o === "bleed:V1");
    toBob(t);
    return t;
  };

  it("burns a blood and locks three Aye so a locked Laibon may block", () => {
    const t = wakeBoard(3);
    expect(seen(t, (o) => o === "block:W")).toBe(false);
    const before = find(t.state, "W").blood;
    const wake = ids(t).find((o) => o.startsWith("ability:Aye:") && o.endsWith(":wake"));
    expect(wake).toBeDefined();
    runTrace(t.engine, [["Bob", wake!]]);
    toBob(t);
    expect(seen(t, (o) => o === "block:W")).toBe(true);
    expect(find(t.state, "W").blood).toBe(before - 1);
    expect(names(t, "W", "Aye").every((p) => p.locked)).toBe(true);
  });

  it("is not offered with only two Aye, with no blood, or to a Laibon who is already unlocked", () => {
    expect(ids(wakeBoard(2)).some((o) => o.startsWith("ability:Aye:"))).toBe(false);
    const dry = board([], {}, { sect: "laibon", locked: true, blood: 0 });
    for (let i = 1; i <= 3; i++) attach(dry, "Aye", "W", i, "Bob");
    take(dry, (o) => o === "bleed:V1");
    toBob(dry);
    expect(ids(dry).some((o) => o.startsWith("ability:Aye:"))).toBe(false);
    const free = board([], {}, { sect: "laibon", locked: false });
    for (let i = 1; i <= 3; i++) attach(free, "Aye", "W", i, "Bob");
    take(free, (o) => o === "bleed:V1");
    toBob(free);
    expect(ids(free).some((o) => o.startsWith("ability:Aye:"))).toBe(false);
  });

  it("burns one Aye when its Laibon burns a location, and not when someone else does", () => {
    const t = board(["Goblinism"], { sect: "laibon", disciplines: { pot: "basic" } });
    place(t, "Powerbase: Chicago", "Bob");
    attach(t, "Aye", "V1", 1);
    attach(t, "Aye", "V1", 2);
    const g = ids(t).find((o) => o.startsWith("play:Goblinism:") && o.includes("Powerbase: Chicago-1"));
    expect(g).toBeDefined();
    runTrace(t.engine, [["Alice", g!]]);
    for (let i = 0; i < 40 && names(t, "V1", "Aye").length === 2 && t.state.frames.length > 1; i++) {
      const pick = ids(t).find((o) => o.startsWith("choice:"));
      if (pick) runTrace(t.engine, [[t.engine.decision()!.seat, pick]]); else passive(t);
    }
    expect(inPlay(t, "Powerbase: Chicago").length).toBe(0);
    expect(names(t, "V1", "Aye").length).toBe(1);
  });

  it("burns itself when the Laibon holds more Aye and Orun than its capacity", () => {
    const t = board([], { sect: "laibon", capacity: 2 });
    attach(t, "Aye", "V1", 1);
    attach(t, "Orun", "V1", 2);
    expect(names(t, "V1", "Aye").length + names(t, "V1", "Orun").length).toBe(2);
    attach(t, "Orun", "V1", 3);
    ids(t);
    expect(names(t, "V1", "Aye").length + names(t, "V1", "Orun").length).toBe(2);
  });
});

const bleedBonus = (t: T, n: number) => find(t.state, "V1").attached.push({
  card: { id: `bonus${n}`, name: "Bleed bonus" }, locked: false, usedThisPhase: false, statics: { bleed: n }, tags: [], controller: "Alice",
} as never);

describe("Orun", () => {
  const laibonWith = (bonus: number) => {
    const t = board([], { sect: "laibon", capacity: 8 });
    for (let i = 1; i <= 3; i++) attach(t, "Orun", "V1", i);
    bleedBonus(t, bonus);
    take(t, (o) => o === "bleed:V1");
    settle(t);
    return t;
  };

  it("burns one Orun after a successful bleed of more than 2", () => {
    const t = laibonWith(2);
    expect(find(t.state, "V1").attached.filter((p) => p.card.name === "Orun").length).toBe(2);
  });

  it("burns nothing after a bleed of exactly 2", () => {
    const t = laibonWith(1);
    expect(find(t.state, "V1").attached.filter((p) => p.card.name === "Orun").length).toBe(3);
  });

  it("counts as 2 larger only against another Methuselah's non-Orun cards", () => {
    const t = board([], { sect: "laibon", capacity: 4 });
    attach(t, "Orun", "V1", 1);
    const eng = t.engine as unknown as { withOrunView<R>(seat: string, name: string, fn: () => R): R };
    const seenBy = (seat: string, name: string) => eng.withOrunView(seat, name, () => capacityOf(find(t.state, "V1")));
    expect(seenBy("Bob", "Sermon of Caine")).toBe(6);
    expect(seenBy("Alice", "Sermon of Caine")).toBe(4);
    expect(seenBy("Bob", "Orun")).toBe(4);
    expect(find(t.state, "V1").orunBoost).toBeUndefined();
  });
});

describe("Pallid", () => {
  it("goes on a Laibon with no Aye and no Pallid, for -1 stealth", () => {
    const t = master("Pallid", { sect: "laibon" });
    const o = ids(t).find((x) => x.startsWith("play:Pallid:") && x.includes(":V1:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    settle(t);
    expect(names(t, "V1", "Pallid").length).toBe(1);
    const u = master("Pallid", { sect: "laibon" });
    attach(u, "Aye", "V1", 1);
    expect(ids(u).some((x) => x.startsWith("play:Pallid:") && x.includes(":V1:"))).toBe(false);
    const w = master("Pallid", { sect: "laibon" });
    attach(w, "Pallid", "V1", 1);
    expect(ids(w).some((x) => x.startsWith("play:Pallid:") && x.includes(":V1:"))).toBe(false);
    const x = master("Pallid", { sect: "camarilla" });
    expect(ids(x).some((y) => y.startsWith("play:Pallid:") && y.includes(":V1:"))).toBe(false);
  });

  it("burns when its vampire gets an Aye", () => {
    const t = board([], { sect: "laibon" });
    attach(t, "Pallid", "V1", 1);
    attach(t, "Aye", "V1", 2);
    ids(t);
    t.engine.decision();
    expect(names(t, "V1", "Pallid").length).toBe(0);
  });

  it("is an out-of-turn +1 intercept for a blocker you control when the acting vampire has no Aye", () => {
    const t = board([], {}, {}, ["Pallid"]);
    take(t, (o) => o === "hunt:V1");
    toBob(t);
    expect(ids(t).some((o) => o.startsWith("play:Pallid:") && o.includes(":intercept:"))).toBe(false);
    take(t, (o) => o === "block:W");
    const alt = until(t, (o) => o.startsWith("play:Pallid:") && o.includes(":intercept:"), 6);
    expect(alt).toBeDefined();
    runTrace(t.engine, [["Bob", alt!]]);
    for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
    expect(t.state.seats[1]!.ashHeap?.some((c) => c.name === "Pallid")).toBe(true);
    const u = board([], { sect: "laibon" }, {}, ["Pallid"]);
    attach(u, "Aye", "V1", 1);
    take(u, (o) => o === "hunt:V1");
    toBob(u);
    take(u, (o) => o === "block:W");
    expect(until(u, (o) => o.startsWith("play:Pallid:") && o.includes(":intercept:"), 6)).toBeUndefined();
  });
});

describe("Goblinism", () => {
  const locationInLibrary = (t: T, name: string) => {
    t.state.seats[0]!.library.push({ id: "libloc", name });
  };
  it("[pot] burns a chosen location, and [myt] does not offer to burn", () => {
    const t = board(["Goblinism"], { disciplines: { myt: "basic" } });
    place(t, "Powerbase: Chicago", "Bob");
    expect(ids(t).some((o) => o.startsWith("play:Goblinism:") && o.includes("Powerbase: Chicago-1"))).toBe(false);
  });

  it("[myt] searches the library for a location and puts it in the hand", () => {
    const t = board(["Goblinism"], { disciplines: { myt: "basic" } });
    locationInLibrary(t, "Powerbase: Chicago");
    take(t, card("Goblinism"));
    const pick = until(t, (o) => o.includes("searchLibraryLocation:libloc"), 30);
    expect(pick).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, pick!]]);
    settle(t);
    expect(hand(t, 0).some((c) => c.name === "Powerbase: Chicago")).toBe(true);
    expect(t.state.seats[0]!.library.some((c) => c.id === "libloc")).toBe(false);
  });

  it("only [MYT] may put a haven on the vampire instead, paying its cost", () => {
    const basic = board(["Goblinism"], { clan: "Lasombra", disciplines: { myt: "basic" } });
    locationInLibrary(basic, "Zaire River Ferry");
    take(basic, card("Goblinism"));
    expect(until(basic, (o) => o.includes("searchLibraryLocation:libloc"), 30)).toBeDefined();
    expect(ids(basic).some((o) => o.endsWith(":put"))).toBe(false);
    const sup = board(["Goblinism"], { clan: "Lasombra", disciplines: { myt: "superior" } });
    locationInLibrary(sup, "Zaire River Ferry");
    take(sup, (o) => o.startsWith("play:Goblinism:superior:"));
    const put = until(sup, (o) => o.endsWith("searchLibraryLocation:libloc:put"), 30);
    expect(put).toBeDefined();
    const before = find(sup.state, "V1").blood;
    runTrace(sup.engine, [[sup.engine.decision()!.seat, put!]]);
    settle(sup);
    expect(find(sup.state, "V1").attached.some((p) => p.card.name === "Zaire River Ferry")).toBe(true);
    expect(find(sup.state, "V1").blood).toBe(before - 2);
    expect(hand(sup, 0).some((c) => c.name === "Zaire River Ferry")).toBe(false);
  });
});
