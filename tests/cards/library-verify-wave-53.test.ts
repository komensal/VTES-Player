/** More equipment that had no effect (wave 53). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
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
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  state.seats[0]!.pool = 20;
  const v = find(state, "V1");
  v.capacity = 9;
  v.blood = 6;
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T, until: (t: T) => boolean = () => false) {
  for (let i = 0; i < 80 && t.state.frames.length > 1 && !until(t); i++) passive(t);
}
function equip(t: T, name: string, pick?: (id: string) => boolean) {
  runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1") && (pick?.(i) ?? true))!]]);
  settle(t, (x) => choices(x, name).length > 0);
}
function choose(t: T, name: string, suffix = "") {
  runTrace(t.engine, [["Alice", choices(t, name).find((i) => i.endsWith(suffix))!]]);
  settle(t);
}
function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const entry = (t: T, name: string) =>
  t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).find((p) => p.card.name === name);

describe("Weirding Stone", () => {
  const name = "Weirding Stone";
  it("burns a master off the top of the unlocking Methuselah's library", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Tzimisce"; });
    equip(t, name);
    t.state.seats[0]!.library = [{ id: "m", name: "Blood Doll" }];
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    runTrace(u.engine, [["Alice", choices(u, name)[0]!]]);
    expect(u.state.seats[0]!.library).toEqual([]);
    expect(u.state.seats[0]!.ashHeap?.map((c) => c.id)).toContain("m");
    expect(abilities(u, name)).toEqual([]);
  });
  it("offers no burn for a card that is not a master", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Tzimisce"; });
    equip(t, name);
    t.state.seats[0]!.library = [{ id: "n", name: ".44 Magnum" }];
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    expect(choices(u, name)).toEqual([]);
  });
});

describe("Reliquary: Biague", () => {
  const name = "Reliquary: Biague";
  it("lets a Laibon pay to see the hand behind a Discipline-free top card", () => {
    const t = start(name, (s) => { find(s, "V1").sect = "laibon"; });
    equip(t, name);
    t.state.seats[1]!.library = [{ id: "z", name: "Blood Doll" }];
    t.state.seats[1]!.hand = [{ id: "h", name: "Sermon of Caine" }];
    const blood = find(t.state, "V1").blood;
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name).find((i) => i.endsWith(":Bob"))!]]);
    runTrace(u.engine, [["Alice", choices(u, name)[0]!]]);
    expect(find(u.state, "V1").blood).toBe(blood - 1);
  });
  it("does nothing for a non-Laibon", () => {
    const t = start(name);
    equip(t, name);
    t.state.seats[1]!.library = [{ id: "z", name: "Blood Doll" }];
    expect(abilities(phase(t, "unlock"), name)).toEqual([]);
  });
});

describe("Reliquary: Shango Remains", () => {
  const name = "Reliquary: Shango Remains";
  const assamite = (s: GameState) => { find(s, "V1").clan = "Banu Haqim"; };
  it("burns itself when there is no Assamite to give up", () => {
    const t = start(name, assamite);
    equip(t, name);
    expect(choices(t, name).map((i) => i.split(":").pop())).toEqual(["burn"]);
    choose(t, name);
    expect(entry(t, name)).toBeUndefined();
  });
  it("removes an uncontrolled Assamite for a pool, then sells hand size for blood", () => {
    const t = start(name, (s) => {
      assamite(s);
      s.seats[0]!.uncontrolled = [{ card: { ...makeMinion("U", "Alice", { clan: "Banu Haqim" }) }, counters: 0 }];
    });
    equip(t, name);
    const pool = t.state.seats[0]!.pool;
    choose(t, name, ":U");
    expect(t.state.seats[0]!.pool).toBe(pool - 1);
    expect(t.state.seats[0]!.uncontrolled).toEqual([]);
    find(t.state, "V1").locked = false;
    const blood = find(t.state, "V1").blood;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(find(m.state, "V1").blood).toBe(blood - 1);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Nkishi", () => {
  const name = "Nkishi";
  it("puts an Aye from the ash heap on the Laibon for a master phase action", () => {
    const t = start(name, (s) => { find(s, "V1").sect = "laibon"; s.seats[0]!.ashHeap = [{ id: "aye", name: "Aye" }]; });
    equip(t, name);
    const m = phase(t, "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(find(m.state, "V1").attached.some((p) => p.card.name === "Aye")).toBe(true);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Baleful Doll", () => {
  const name = "Baleful Doll";
  const nec = (level: "basic" | "superior") => (s: GameState) => { find(s, "V1").disciplines = { nec: level }; };
  it("basic binds a vampire of the prey, who later loses 3 blood", () => {
    const t = start(name, nec("basic"));
    equip(t, name);
    expect(choices(t, name).every((i) => /:(W|M)$/.test(i))).toBe(true);
    choose(t, name, ":W");
    const before = find(t.state, "W").blood;
    find(t.state, "V1").locked = false;
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    expect(find(u.state, "W").blood).toBe(Math.max(0, before - 3));
    expect(find(u.state, "V1").locked).toBe(true);
    expect(entry(u, name)).toBeUndefined();
  });
  it("superior may bind anyone", () => {
    const t = start(name, nec("superior"));
    equip(t, name);
    expect(choices(t, name).some((i) => i.endsWith(":N"))).toBe(true);
  });
});

describe("Ruins of Villers Abbey", () => {
  const name = "Ruins of Villers Abbey, Belgium";
  it("trades blood for maneuvers before range on the first round", () => {
    const t = start(name);
    equip(t, name);
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && !ids(m).includes("block:W"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:W"]]);
    settle(m, (x) => abilities(x, name).length > 0);
    const blood = find(m.state, "V1").blood;
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":2"))!]]);
    expect(find(m.state, "V1").blood).toBe(blood - 2);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Soul Gem of Etrius", () => {
  const name = "Soul Gem of Etrius";
  function gem(capacity: number) {
    const t = start(name, (s) => { s.seats[0]!.crypt = [makeMinion("heir", "Alice", { name: "Heir", capacity })]; });
    equip(t, name);
    const m = phase(t, "minion");
    m.engine.burnMinion("V1");
    return m;
  }
  it("passes to a younger vampire who arrives full", () => {
    const m = gem(3);
    const heir = find(m.state, "heir");
    expect(heir.blood).toBe(3);
    expect(heir.attached.some((p) => p.card.name === name)).toBe(true);
  });
  it("leaves an older vampire uncontrolled", () => {
    const m = gem(11);
    expect(m.state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("heir");
    expect(entry(m, name)).toBeUndefined();
  });
});
