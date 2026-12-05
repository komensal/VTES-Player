/** Locations and passing masters (wave 42). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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
const acts = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`act:${name}:`));
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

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
const holder = (s: GameState, name: string) =>
  s.seats.find((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)].some((p) => p.card.name === name))?.id;
const entries = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).filter((p) => p.card.name === name);

describe("Jungle Hunting Ground", () => {
  const name = "Jungle Hunting Ground";
  const cast = () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { clan: "Akunanse", sect: "laibon", blood: 2 }); });
    play(t);
    return t;
  };
  it("stores blood up to three", () => {
    const t = cast();
    const u = phase(t, "Alice", "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name).find((i) => i.endsWith(":store"))!]]);
    expect(entries(u.state, name)[0]!.counters).toBe(1);
    Object.assign(entries(u.state, name)[0]!, { counters: 3, locked: false });
    const v = phase(u, "Alice", "unlock");
    expect(abilities(v, name).filter((i) => i.endsWith(":store"))).toEqual([]);
    runTrace(v.engine, [["Alice", abilities(v, name).find((i) => i.endsWith(":feed:V1"))!]]);
    expect(find(v.state, "V1").blood).toBe(5);
    expect(find(v.state, "V1").usedHuntingGroundThisTurn).toBe(true);
  });
});

describe("Powerbase: Cape Verde", () => {
  const name = "Powerbase: Cape Verde";
  const cast = () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Giovanni"; });
    play(t);
    return phase(t, "Alice", "master", { masterActionsLeft: 0 });
  };
  it("banks blood both ways", () => {
    const t = cast();
    const pool = t.state.seats[0]!.pool;
    const blood = find(t.state, "V1").blood;
    runTrace(t.engine, [["Alice", abilities(t, name).find((i) => i.endsWith(":toPool:V1"))!]]);
    expect(t.state.seats[0]!.pool).toBe(pool + 1);
    expect(find(t.state, "V1").blood).toBe(blood - 1);
  });
  it("can be stolen only by a Giovanni or Laibon", () => {
    const offered = (clan: string) => {
      const t = cast();
      find(t.state, "W").clan = clan;
      return acts(phase(t, "Bob", "minion"), name).some((i) => i.endsWith(":W"));
    };
    expect(offered("Toreador")).toBe(false);
    expect(offered("Giovanni")).toBe(true);
  });
});

describe("Purchase Pact", () => {
  const name = "Purchase Pact";
  const fight = (otherSect: "sabbat" | "camarilla") => {
    const t = start(name, (s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", title: "archbishop" });
      find(s, "M").sect = otherSect;
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    const windows: string[] = [];
    let used = false;
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) {
      windows.push(m.engine.decision()!.window);
      const a = abilities(m, name).find((x) => x.endsWith(":endCombat"));
      if (a) { used = true; runTrace(m.engine, [["Alice", a]]); } else passive(m);
    }
    return { used, struck: windows.includes("combat.chooseStrike") };
  };
  it("ends a fight between two Sabbat vampires only", () => {
    expect(fight("sabbat")).toEqual({ used: true, struck: false });
    expect(fight("camarilla")).toEqual({ used: false, struck: true });
  });
  it("requires a title", () => {
    expect(plays(start(name, (s) => { find(s, "V1").title = null; }))).toEqual([]);
  });
});

describe("Millicent Smith, Puritan Vampire Hunter", () => {
  const name = "Millicent Smith, Puritan Vampire Hunter";
  it("burns with a blocked vampire, without combat", () => {
    const t = start(name);
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    const windows: string[] = [];
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) {
      windows.push(m.engine.decision()!.window);
      passive(m);
    }
    expect(m.state.seats[0]!.minions.some((x) => x.id === "V1")).toBe(false);
    expect(entries(m.state, name)).toEqual([]);
    expect(windows.some((w) => w.startsWith("combat."))).toBe(false);
  });
  it("passes to the predator in the discard phase", () => {
    const t = start(name);
    play(t);
    const d = phase(t, "Alice", "influence", { transfersLeft: 0 });
    for (let i = 0; i < 6 && holder(d.state, name) === "Alice"; i++) passive(d);
    expect(holder(d.state, name)).toBe("Carol");
  });
});

describe("Smear Campaign", () => {
  const name = "Smear Campaign";
  const run = (tags: string[], sect: "anarch" | "camarilla") => {
    const t = start(name, (s) => { find(s, "V1").sect = "anarch"; });
    play(t);
    Object.assign(find(t.state, "M"), { locked: true, sect });
    find(t.state, "M").attached.push({ card: { id: "x", name: "Sermon of Caine" }, tags, statics: {}, locked: false } as unknown as PermanentInPlay);
    return phase(t, "Alice", "unlock");
  };
  it("burns a card on a locked non-anarch and changes hands", () => {
    const u = run([], "camarilla");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    expect(find(u.state, "M").attached).toEqual([]);
    expect(holder(u.state, name)).toBe("Bob");
  });
  it("spares equipment and anarchs", () => {
    expect(abilities(run(["equipment"], "camarilla"), name)).toEqual([]);
    expect(abilities(run([], "anarch"), name)).toEqual([]);
  });
});

describe("Kindred Society Games", () => {
  const name = "Kindred Society Games";
  const cast = () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { clan: "Toreador", blood: 3 }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    find(t.state, "V1").locked = true;
    return t;
  };
  it("keeps the vampire locked until 1 blood is burned", () => {
    const u = phase(cast(), "Alice", "unlock", { unlockDone: false });
    expect(choices(u, name).length).toBeGreaterThan(0);
    expect(find(u.state, "V1").locked).toBe(true);
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":pay"))!]]);
    expect(find(u.state, "V1")).toMatchObject({ locked: false, blood: 2 });
  });
  it("needs every copy paid for", () => {
    const t = cast();
    const first = entries(t.state, name)[0]!;
    find(t.state, "V1").attached.push({ ...first, card: { id: "c2", name } });
    const u = phase(t, "Alice", "unlock", { unlockDone: false });
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":pay"))!]]);
    expect(find(u.state, "V1").locked).toBe(true);
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":pay"))!]]);
    expect(find(u.state, "V1")).toMatchObject({ locked: false, blood: 1 });
  });
});

describe("Houngan", () => {
  const name = "Houngan";
  const cast = () => {
    const t = start(name, (s) => { Object.assign(find(s, "V1"), { clan: "Samedi", blood: 1 }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    return t;
  };
  it("feeds in the unlock phase and may lock for more", () => {
    const u = phase(cast(), "Alice", "unlock", { unlockDone: false });
    const a = abilities(u, name)[0]!;
    expect(find(u.state, "V1").blood).toBe(2);
    runTrace(u.engine, [["Alice", a]]);
    expect(find(u.state, "V1")).toMatchObject({ locked: true, blood: 3 });
  });
  it("can be claimed by another Samedi", () => {
    const t = cast();
    find(t.state, "M").clan = "Samedi";
    const m = phase(t, "Bob", "minion");
    runTrace(m.engine, [["Bob", acts(m, name).find((i) => i.endsWith(":M"))!]]);
    settle(m);
    expect(find(m.state, "M").attached.some((p) => p.card.name === name)).toBe(true);
    expect(find(m.state, "V1").attached).toEqual([]);
  });
});

describe("The Realm of the Black Sun", () => {
  const name = "The Realm of the Black Sun";
  const gain = (who: string) => {
    const t = start(name, (s) => { find(s, "V1").clan = "Ministry"; });
    play(t);
    const m = phase(t, who, "master", { masterActionsLeft: 1 });
    (m.engine as unknown as { emit(e: object): void }).emit({ type: "PoolGained", seat: who, amount: 2 });
    return m;
  };
  it("echoes pool the prey gains in their master phase", () => {
    const t = gain("Bob");
    const pool = t.state.seats[0]!.pool;
    runTrace(t.engine, [["Alice", choices(t, name).find((i) => i.endsWith(":yes"))!]]);
    expect(t.state.seats[0]!.pool).toBe(pool + 1);
  });
  it("ignores other Methuselahs", () => {
    expect(choices(gain("Carol"), name)).toEqual([]);
  });
});
