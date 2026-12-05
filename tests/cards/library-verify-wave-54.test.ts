/** Allies that had no effect (wave 54). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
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
function recruit(name: string, setup: (s: GameState) => void = () => {}): T & { ally: MinionState } {
  const t = start(name, setup);
  runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":V1"))!]]);
  settle(t);
  const ally = t.state.seats.flatMap((s) => s.minions).find((m) => m.name === name);
  if (!ally) throw new Error("not recruited");
  return { ...t, ally };
}
function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const seatOf = (s: GameState, id: string) => s.seats.find((x) => x.minions.some((m) => m.id === id))?.id;
function attack(t: T & { ally: MinionState }, actor: string): T {
  t.ally.locked = false;
  t.ally.cannotActThisTurn = false;
  const m = phase(t, "minion");
  runTrace(m.engine, [["Alice", ids(m).find((i) => i.startsWith(actor))!]]);
  return m;
}

describe("Caiaphas Smith", () => {
  const name = "Caiaphas Smith";
  it("cannot bleed, and leaves for the predator if unlocked at the start of the turn", () => {
    const t = recruit(name);
    t.ally.locked = false;
    expect(ids(phase(t, "minion"))).not.toContain(`bleed:${t.ally.id}`);
    const u = phase(t, "unlock", { unlockDone: false });
    u.engine.decision();
    expect(seatOf(u.state, t.ally.id)).toBe("Carol");
  });
  it("stays if he began the turn locked", () => {
    const t = recruit(name);
    t.ally.locked = true;
    const u = phase(t, "unlock", { unlockDone: false });
    u.engine.decision();
    expect(seatOf(u.state, t.ally.id)).toBe("Alice");
  });
});

describe("Informant", () => {
  const name = "Informant";
  const ishtarri = (s: GameState) => { find(s, "V1").clan = "Ishtarri"; find(s, "W").clan = "Ishtarri"; };
  it("goes to the predator in the discard phase and shows your hand to Ishtarri", () => {
    const t = recruit(name, ishtarri);
    const u = phase(t, "unlock");
    for (let i = 0; i < 6 && !(u.engine.decision()?.seat === "Bob" && abilities(u, name).length); i++) passive(u);
    expect(abilities(u, name).length).toBe(1);
    const d = phase(t, "influence", { transfersLeft: 0 });
    runTrace(d.engine, [["Alice", "pass"]]);
    expect(seatOf(d.state, t.ally.id)).toBe("Carol");
  });
});

describe("Courier", () => {
  const name = "Courier";
  it("may lock to discard the top card of a bled library", () => {
    const t = recruit(name, (s) => { find(s, "V1").clan = "Nosferatu antitribu"; s.seats[1]!.library = [{ id: "top", name: ".44 Magnum" }]; });
    t.ally.locked = false;
    find(t.state, "V1").locked = false;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    settle(m, (x) => choices(x, name).length > 0);
    runTrace(m.engine, [["Alice", choices(m, name)[0]!]]);
    expect(m.state.seats[1]!.library).toEqual([]);
    expect(find(m.state, t.ally.id).locked).toBe(true);
  });
});

describe("Deviki Prasanta", () => {
  const name = "Deviki Prasanta";
  it("locks in the master phase to put a Discipline on an Assamite", () => {
    const t = recruit(name, (s) => {
      find(s, "V1").clan = "Banu Haqim";
      s.seats[0]!.ashHeap = [{ id: "d", name: "Celerity" }];
    });
    t.ally.locked = false;
    const m = phase(t, "master", { masterActionsLeft: 1 });
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(find(m.state, "V1").attached.some((p) => p.card.name === "Celerity")).toBe(true);
    expect(find(m.state, t.ally.id).locked).toBe(true);
  });
});

describe("Grey Thorne", () => {
  const name = "Grey Thorne";
  it("needs an anarch, and a ready anarch can restore his last life", () => {
    expect(plays(start(name))).toEqual([]);
    const t = recruit(name, (s) => { find(s, "V1").sect = "anarch"; });
    t.ally.blood = 1;
    const u = phase(t, "unlock");
    runTrace(u.engine, [["Alice", abilities(u, name)[0]!]]);
    expect(find(u.state, t.ally.id).blood).toBe(2);
  });
});

describe("Escaped Mental Patient", () => {
  const name = "Escaped Mental Patient";
  it("strikes for aggravated damage and is burned after the combat", () => {
    const t = recruit(name, (s) => { find(s, "V1").clan = "Malkavian antitribu"; });
    const m = attack(t, "act:Escaped Mental Patient:c:W");
    settle(m, (x) => x.engine.decision()?.seat === "Alice" && abilities(x, name).some((i) => i.endsWith(":strike")));
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":strike"))!]]);
    settle(m);
    expect(m.state.seats.flatMap((s) => s.minions).some((x) => x.id === t.ally.id)).toBe(false);
    expect(find(m.state, "W").inTorpor).toBe(true);
  });
});

describe("Valerie Diaz", () => {
  const name = "Valerie Diaz, Antigen Commander";
  it("buys immunity to a damage packet from a vampire with pool", () => {
    const t = recruit(name);
    const m = attack(t, `bleed:${t.ally.id}`);
    settle(m, (x) => ids(x).includes("block:W"));
    runTrace(m.engine, [["Bob", "block:W"]]);
    const pool = m.state.seats[0]!.pool;
    settle(m, (x) => abilities(x, name).some((i) => i.endsWith(":ward")));
    runTrace(m.engine, [["Alice", abilities(m, name).find((i) => i.endsWith(":ward"))!]]);
    settle(m);
    expect(m.state.seats[0]!.pool).toBe(pool - 1);
    expect(find(m.state, t.ally.id).blood).toBe(3);
  });
});
