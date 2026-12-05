/** Equipment that had no effect (wave 51), and the Inquisitor's look. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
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
  Object.assign(turn, { phase: "minion", unlockDone: true });
  const v = find(state, "V1");
  v.clan = "Salubri";
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  state.seats[0]!.pool = 20;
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
function settle(t: T, until: (t: T) => boolean = () => false) {
  for (let i = 0; i < 60 && t.state.frames.length > 1 && !until(t); i++) passive(t);
}
/** Plays the card on V1 and lets the equip action resolve. */
function equip(t: T, until?: (t: T) => boolean) {
  const id = plays(t).find((i) => i.includes(":V1"))!;
  runTrace(t.engine, [["Alice", id]]);
  settle(t, until);
}
function phase(t: T, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat: "Alice", phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const entry = (t: T, name: string) =>
  t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).find((p) => p.card.name === name);

describe("Shaal Fragment", () => {
  it("needs a Harbinger of Skulls, and raises the hand size", () => {
    expect(plays(start("Shaal Fragment"))).toEqual([]);
    const t = start("Shaal Fragment", (s) => { find(s, "V1").clan = "Harbinger of Skulls"; });
    equip(t);
    expect(entry(t, "Shaal Fragment")?.statics.handSize).toBe(2);
  });
});

describe("Incriminating Videotape", () => {
  const name = "Incriminating Videotape";
  it("bars the chosen minion of the prey from blocking the bearer", () => {
    const t = start(name);
    equip(t, (x) => choices(x, name).length > 0);
    expect(choices(t, name).every((i) => /:(W|M)$/.test(i))).toBe(true);
    runTrace(t.engine, [["Alice", choices(t, name).find((i) => i.endsWith(":W"))!]]);
    settle(t);
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    const offered: string[] = [];
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) { offered.push(...ids(m).filter((x) => x.startsWith("block:"))); passive(m); }
    expect(offered).not.toContain("block:W");
    expect(offered).toContain("block:M");
  });
});

describe("Concoction of Vitality", () => {
  const name = "Concoction of Vitality";
  it("is burned at announcement and leaves no vampire able to block", () => {
    const t = start(name);
    equip(t);
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(entry(m, name)).toBeUndefined();
    const offered: string[] = [];
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) { offered.push(...ids(m).filter((x) => x.startsWith("block:"))); passive(m); }
    expect(offered).toEqual([]);
  });
});

describe("Hand of Conrad", () => {
  const name = "Hand of Conrad";
  it("grants superior Potence and returns a burnt vampire to the uncontrolled region", () => {
    const t = start(name, (s) => {
      const burnt = { ...structuredClone(find(s, "V1")), id: "dead", name: "Dead One" };
      s.seats[0]!.ashHeap = [{ id: "dead", name: "Dead One", crypt: true, burntVampire: burnt }];
    });
    equip(t);
    expect(disciplinesOf(find(t.state, "V1"))["pot"]).toBe("superior");
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", acts(m, name)[0]!]]);
    settle(m);
    expect(m.state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("dead");
    expect(m.state.seats[0]!.ashHeap).toEqual([]);
  });
  it("offers no such action with no vampire in the ash heap", () => {
    const t = start(name);
    equip(t);
    find(t.state, "V1").locked = false;
    expect(acts(phase(t, "minion"), name)).toEqual([]);
  });
});

describe("The Sargon Fragment", () => {
  const name = "The Sargon Fragment";
  it("fetches the named library card for 1 blood", () => {
    const t = start(name, (s) => { s.seats[0]!.ashHeap = [{ id: "a", name: "Sermon of Caine" }]; });
    equip(t);
    expect(disciplinesOf(find(t.state, "V1"))["nec"]).toBe("superior");
    find(t.state, "V1").locked = false;
    const blood = find(t.state, "V1").blood;
    const m = phase(t, "minion");
    expect(acts(m, name).length).toBe(1);
    runTrace(m.engine, [["Alice", acts(m, name)[0]!]]);
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) passive(m);
    expect(find(m.state, "V1").blood).toBe(blood - 1);
    expect((m.state.seats[0]!.ashHeap ?? []).some((c) => c.id === "a")).toBe(false);
  });
});

describe("Winchester Mansion", () => {
  const name = "Winchester Mansion";
  function house() {
    const t = start(name);
    equip(t);
    return t;
  }
  it("drains its vampire when the master phase ends with no master from hand", () => {
    const t = house();
    const blood = find(t.state, "V1").blood;
    const m = phase(t, "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", "pass"]]);
    expect(find(m.state, "V1").blood).toBe(blood - 1);
    expect(disciplinesOf(find(m.state, "V1"))["dem"]).toBe("superior");
  });
  it("does not when a master was played", () => {
    const t = house();
    const blood = find(t.state, "V1").blood;
    const m = phase(t, "master", { masterActionsLeft: 0, playedMasterFromHand: true });
    runTrace(m.engine, [["Alice", "pass"]]);
    expect(find(m.state, "V1").blood).toBe(blood);
  });
});

describe("The Textbook Damnation", () => {
  const name = "The Textbook Damnation";
  it("burns itself if the bearer is locked in the master phase", () => {
    const t = start(name);
    equip(t);
    expect(disciplinesOf(find(t.state, "V1"))["dai"]).toBe("superior");
    expect(find(t.state, "V1").locked).toBe(true);
    const m = phase(t, "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", "pass"]]);
    expect(entry(m, name)).toBeUndefined();
  });
  it("stays on an unlocked bearer", () => {
    const t = start(name);
    equip(t);
    find(t.state, "V1").locked = false;
    const m = phase(t, "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", "pass"]]);
    expect(entry(m, name)).toBeDefined();
  });
});

describe("Ritual Goblet", () => {
  const name = "Ritual Goblet";
  it("takes 1 off a rescue and lets the rescuer unlock", () => {
    const t = start(name, (s) => { s.seats[0]!.minions.push({ ...structuredClone(find(s, "V1")), id: "T", name: "Torpid", inTorpor: true, blood: 3 }); });
    equip(t);
    find(t.state, "V1").locked = false;
    const blood = find(t.state, "V1").blood;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", ids(m).find((i) => i === "rescue:V1:T:0")!]]);
    settle(m, (x) => choices(x, name).length > 0);
    // The rescuer's share is nothing, so the discount comes off the victim's.
    expect(find(m.state, "T").blood).toBe(2);
    expect(find(m.state, "V1").blood).toBe(blood);
    runTrace(m.engine, [["Alice", choices(m, name)[0]!]]);
    expect(find(m.state, "V1").locked).toBe(false);
  });
});

describe("Cooler", () => {
  const name = "Cooler";
  it("moves one blood to the bearer in the unlock phase", () => {
    const t = start(name, (s) => { find(s, "V1").blood = 2; });
    equip(t);
    expect(entry(t, name)?.counters).toBe(4);
    const m = phase(t, "unlock");
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(find(m.state, "V1").blood).toBe(3);
    expect(entry(m, name)?.counters).toBe(3);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("Journal of Hrorsh", () => {
  const name = "Journal of Hrorsh";
  it("counts successful actions, not the equip, and can be cashed in", () => {
    const t = start(name);
    equip(t);
    expect(entry(t, name)?.counters ?? 0).toBe(0);
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    expect(abilities(m, name)).toEqual([]);
    settle(m);
    expect(entry(m, name)?.counters).toBe(1);
    const pool = m.state.seats[0]!.pool;
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(m.state.seats[0]!.pool).toBe(pool + 1);
    expect(m.state.seats[0]!.minions.some((x) => x.id === "V1")).toBe(false);
  });
});

describe("Sire's Index Finger", () => {
  it("marks its bearer immune to frenzy cards", () => {
    const t = start("Sire's Index Finger");
    equip(t);
    expect(entry(t, "Sire's Index Finger")?.statics.frenzyImmune).toBe(true);
  });
});
