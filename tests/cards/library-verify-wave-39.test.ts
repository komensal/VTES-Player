/** Weapons, turn-long tricks, locations and passing masters (wave 39). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "master", masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "c", name }];
  // The first card replaces the played one (p. 7).
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}
function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  settle(t);
}
function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const entry = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.name === name);
const holder = (s: GameState, name: string) => s.seats.find((x) => x.permanents.some((p) => p.card.name === name))?.id;
const worn = (id: string, name: string, tags: string[]) =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags });

describe("Illegal Search and Seizure", () => {
  const name = "Illegal Search and Seizure";
  it("ignores a cheap ordinary gun", () => {
    expect(plays(start(name, (s) => { find(s, "M").attached.push(worn("g", ".44 Magnum", ["equipment", "weapon"])); }))).toEqual([]);
  });
  it("burns an aggravated weapon and hurts its bearer", () => {
    const t = start(name, (s) => { find(s, "M").attached.push(worn("g", "Flamethrower", ["equipment", "weapon"])); });
    const blood = find(t.state, "M").blood;
    play(t);
    expect(find(t.state, "M").attached).toEqual([]);
    expect(find(t.state, "M").blood).toBe(blood - 1);
  });
});

describe("Blind Spot", () => {
  const bleed = (cast: boolean) => {
    const t = start("Blind Spot", (s) => { find(s, "V1").capacity = 8; find(s, "M").capacity = 2; find(s, "W").capacity = 9; });
    if (cast) {
      expect(plays(t).every((i) => i.includes(":M:"))).toBe(true);
      play(t, plays(t).find((i) => i.includes(":V1:M:"))!);
    }
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:W"); i++) passive(m);
    return ids(m);
  };
  const reacts = (cast: boolean) => {
    const t = start("Blind Spot", (s) => {
      find(s, "V1").capacity = 8;
      Object.assign(find(s, "M"), { capacity: 2, disciplines: { dom: "superior" } });
      s.seats[1]!.hand = [{ id: "d", name: "Deflection" }];
    });
    if (cast) play(t, plays(t).find((i) => i.includes(":V1:M:"))!);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    let seen = false;
    for (let i = 0; i < 30 && m.state.frames.length > 1; i++) {
      seen ||= ids(m).some((x) => x.startsWith("play:Deflection:") && x.includes(":M:"));
      passive(m);
    }
    return seen;
  };
  it("stops the chosen minion playing reaction cards", () => {
    expect(reacts(false)).toBe(true);
    expect(reacts(true)).toBe(false);
  });
  it("stops the chosen minion blocking while the chosen vampire acts", () => {
    expect(bleed(false)).toContain("block:M");
    const offered = bleed(true);
    expect(offered).toContain("block:W");
    expect(offered).not.toContain("block:M");
  });
});

describe("Danse Macabre", () => {
  const name = "Danse Macabre";
  it("needs a Sabbat vampire", () => expect(plays(start(name))).toEqual([]));
  it("sells one unlock after a successful action", () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { sect: "sabbat", blood: 3 }); });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    const yes = () => ids(m).find((i) => i.includes(":successUnlock:yes"));
    for (let i = 0; i < 30 && !yes(); i++) passive(m);
    runTrace(m.engine, [["Alice", yes()!]]);
    expect(find(m.state, "V1")).toMatchObject({ locked: false, blood: 2 });
    expect((m.state.frames[0] as { successUnlocks?: unknown[] }).successUnlocks).toEqual([]);
  });
});

describe("Conductor", () => {
  const votes = (s: GameState) =>
    vampireVotes(s, { callingMinion: null } as unknown as ReferendumFrame, find(s, "N")).votes;
  it("adds a vote to unlocked Daughters while its bearer is unlocked", () => {
    const t = start("Conductor", (s) => {
      find(s, "V1").clan = "Daughter of Cacophony";
      find(s, "N").clan = "Daughter of Cacophony";
    });
    const before = votes(t.state);
    play(t, plays(t).find((i) => i.includes("V1"))!);
    expect(votes(t.state)).toBe(before + 1);
    find(t.state, "V1").locked = true;
    expect(votes(t.state)).toBe(before);
    find(t.state, "V1").locked = false;
    find(t.state, "N").locked = true;
    expect(votes(t.state)).toBe(before);
  });
});

describe("The Admonitions", () => {
  const name = "The Admonitions";
  it("locks to discard only beside a Sabbat vampire, to draw only beside Black Hand", () => {
    const t = start(name);
    play(t);
    expect(abilities(phase(t, "Alice", "minion"), name)).toEqual([]);
    find(t.state, "V1").sect = "sabbat";
    const offered = abilities(phase(t, "Alice", "minion"), name);
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.some((i) => i.endsWith(":draw"))).toBe(false);
    find(t.state, "V1").blackHand = true;
    expect(abilities(phase(t, "Alice", "minion"), name).some((i) => i.endsWith(":draw"))).toBe(true);
  });
  const discard = (setup: (s: GameState) => void) => {
    const t = start(name, setup);
    play(t);
    const d = phase(t, "Alice", "influence", { transfersLeft: 0 });
    for (let i = 0; i < 20 && (d.state.frames[0] as { phase: string }).phase !== "unlock"; i++) passive(d);
    return d.state;
  };
  it("passes to the predator who has a Sabbat vampire", () => {
    expect(holder(discard((s) => { find(s, "M").sect = "sabbat"; find(s, "N").sect = "sabbat"; }), name)).toBe("Carol");
    expect(holder(discard((s) => { find(s, "M").sect = "sabbat"; }), name)).toBe("Bob");
    expect(holder(discard((s) => { find(s, "V1").sect = "sabbat"; }), name)).toBe("Alice");
  });
  it("burns when nobody has one", () => expect(entry(discard(() => {}), name)).toBeUndefined());
});

describe("Brothers Grimm", () => {
  const name = "Brothers Grimm";
  it("pays five pool on the fifth counter", () => {
    const t = start(name);
    play(t);
    entry(t.state, name)!.counters = 4;
    const pool = t.state.seats[0]!.pool;
    const u = phase(t, "Alice", "unlock", { unlockDone: false });
    u.engine.decision();
    expect(entry(u.state, name)).toBeUndefined();
    expect(u.state.seats[0]!.pool).toBe(pool + 5);
  });
  const take = (keep: boolean) => {
    const t = start(name, (s) => { s.seats[1]!.hand = [{ id: "bm", name: "Mistrust" }]; });
    play(t);
    t.state.seats[0]!.hand = [{ id: "am", name: "Mistrust" }];
    const b = phase(t, "Bob", "master", { masterActionsLeft: 1 });
    runTrace(b.engine, [["Bob", abilities(b, name)[0]!]]);
    const answer = keep ? ids(b).find((i) => i.endsWith(":keep:am"))! : "pass";
    runTrace(b.engine, [["Alice", answer]]);
    return holder(b.state, name);
  };
  it("can be taken with a master action, unless a master card is discarded back", () => {
    expect(take(false)).toBe("Bob");
    expect(take(true)).toBe("Alice");
  });
});

describe("House of Sorrow", () => {
  const name = "House of Sorrow";
  it("unlocks a card and keeps both from the next unlock", () => {
    const t = start(name, (s) => { s.seats[0]!.permanents.push({ ...worn("x", "Dreams of the Sphinx", ["location"]), locked: true }); });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    const other = () => m.state.seats[0]!.permanents.find((p) => p.card.id === "x")!;
    expect(other().locked).toBe(false);
    other().locked = true;
    const u = phase(m, "Alice", "unlock", { unlockDone: false });
    u.engine.decision();
    expect(other().locked).toBe(true);
    expect(entry(u.state, name)!.locked).toBe(true);
  });
});

describe("Heidelberg Castle", () => {
  const name = "Heidelberg Castle, Germany";
  it("moves blood and equipment between your ready vampires", () => {
    const t = start(name, (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1, capacity: 4 }));
      find(s, "V1").attached.push(worn("g", ".44 Magnum", ["equipment", "weapon"]));
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    const blood = find(m.state, "V1").blood;
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    runTrace(m.engine, [["Alice", ids(m).find((i) => i.endsWith(":blood:V1:V2"))!]]);
    runTrace(m.engine, [["Alice", ids(m).find((i) => i.endsWith(":card:g:V2"))!]]);
    runTrace(m.engine, [["Alice", ids(m).find((i) => i.endsWith(":done"))!]]);
    expect(find(m.state, "V1").blood).toBe(blood - 1);
    expect(find(m.state, "V2").blood).toBe(2);
    expect(find(m.state, "V2").attached.map((a) => a.card.id)).toEqual(["g"]);
  });
});
