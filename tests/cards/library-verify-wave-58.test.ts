/** Events that had no effect (wave 58). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { capacityOf, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

type T = { state: GameState; engine: VtesEngine };

function phase(t: T, name: string, over: object = {}, seat = "Alice"): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, unlockOthersDone: [], ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const choices = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`choice:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T, until: (t: T) => boolean) {
  for (let i = 0; i < 80 && !until(t); i++) passive(t);
}
const inPlay = (t: T, name: string) => t.state.seats.flatMap((s) => s.permanents).find((p) => p.card.name === name);
const holder = (t: T, name: string) => t.state.seats.find((s) => s.permanents.some((p) => p.card.name === name))?.id;

/** Alice plays the event from her discard phase. */
function event(name: string, setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }, { id: "g", name: "Sermon of Caine" }];
  state.seats[0]!.pool = 20;
  state.seats[1]!.pool = 20;
  const v = find(state, "V1");
  v.capacity = 9;
  v.blood = 6;
  setup(state);
  const t = phase({ state, engine: new VtesEngine(state, testRegistry) }, "discard", { discardActionsLeft: 1 });
  const id = ids(t).find((i) => i.startsWith(`play:${name}:`));
  if (!id) throw new Error(`not offered: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", id]]);
  settle(t, (x) => !!inPlay(x, name));
  return t;
}

/** A fresh discard phase for `seat`, entered the way the game enters it. */
function toDiscard(t: T, seat = "Alice"): T {
  const i = phase(t, "influence", { transfersLeft: 0, discardActionsLeft: 1 }, seat);
  settle(i, (x) => {
    const f = x.state.frames[0]!;
    return f.kind === "turn" && f.phase === "discard";
  });
  return i;
}

const gehenna = (s: GameState, name: string) =>
  s.seats[2]!.permanents.push({ card: { id: "other", name }, tags: ["event", "gehenna"], statics: {}, counters: 0, locked: false } as never);

describe("Anthelios, The Red Star", () => {
  const name = "Anthelios, The Red Star";
  it("trades a master card with the ash heap for a master phase action, once a phase", () => {
    const t = event(name);
    t.state.seats[0]!.hand = [{ id: "h", name: "Blood Doll" }];
    t.state.seats[0]!.ashHeap = [{ id: "a", name: "Dreams of the Sphinx" }, { id: "x", name: ".44 Magnum" }];
    const m = phase(t, "master", { masterActionsLeft: 2 });
    expect(abilities(m, name)).toEqual([`ability:${name}:c:swap:h:a`]);
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    expect(m.state.seats[0]!.hand.map((c) => c.id)).toEqual(["a"]);
    expect(m.state.seats[0]!.ashHeap!.map((c) => c.id).sort()).toEqual(["h", "x"]);
    expect(abilities(m, name)).toEqual([]);
  });
});

describe("NSA Trio", () => {
  const name = "NSA Trio";
  it("bars combat ends in the first round of the first block combat only", () => {
    const t = event(name);
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    settle(m, (x) => ids(x).includes("block:W"));
    runTrace(m.engine, [["Bob", "block:W"]]);
    settle(m, (x) => ids(x).includes("strike:hand"));
    const combat = () => m.state.frames.find((f) => f.kind === "combat") as { noCombatEndsFirstRound?: unknown };
    expect(combat().noCombatEndsFirstRound).toEqual({ acting: true, opposing: true });
    expect((m.state.frames[0] as { hadBlockCombat?: boolean }).hadBlockCombat).toBe(true);
  });
  it("can be burned with a discard phase action by a Methuselah who did not act", () => {
    const t = event(name);
    const d = toDiscard(t, "Bob");
    runTrace(d.engine, [["Bob", abilities(d, name)[0]!]]);
    expect(inPlay(d, name)).toBeUndefined();
  });
});

describe("Scourge of the Enochians", () => {
  const name = "Scourge of the Enochians";
  const small = (s: GameState) => { s.seats[1]!.minions.push(makeMinion("Y", "Bob", { capacity: 2, blood: 1 })); };
  it("may burn a small vampire and passes to the predator either way", () => {
    for (const burn of [true, false]) {
      const d = toDiscard(event(name, small));
      expect(choices(d, name).map((i) => i.split(":").pop()).sort()).toEqual(["Y", "none"]);
      runTrace(d.engine, [["Alice", choices(d, name).find((i) => i.endsWith(burn ? ":Y" : ":none"))!]]);
      expect(d.state.seats[1]!.minions.some((m) => m.id === "Y")).toBe(!burn);
      expect(holder(d, name)).toBe("Carol");
    }
  });
});

describe("The Uncoiling", () => {
  const name = "The Uncoiling";
  it("burns another event, and others pay to be rid of it", () => {
    const t = event(name, (s) => gehenna(s, "Anthelios, The Red Star"));
    const d = toDiscard(t);
    expect(inPlay(d, "Anthelios, The Red Star")).toBeUndefined();
    const b = toDiscard(d, "Bob");
    const pool = b.state.seats[1]!.pool;
    runTrace(b.engine, [["Bob", abilities(b, name)[0]!]]);
    expect(inPlay(b, name)).toBeUndefined();
    expect(b.state.seats[1]!.pool).toBe(pool);
  });
});

describe("Waiting Game", () => {
  const name = "Waiting Game";
  it("counts non-anarch actions and taxes anarchs and allies", () => {
    const t = event(name, (s) => {
      s.seats[0]!.minions.push(
        makeMinion("AN", "Alice", { capacity: 4, blood: 2, sect: "anarch" }),
        makeMinion("A", "Alice", { kind: "ally", capacity: 2, blood: 2 }),
      );
    });
    expect(inPlay(t, name)!.counters).toBe(10);
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    expect(inPlay(m, name)!.counters).toBe(9);
    settle(m, (x) => x.state.frames.length === 1);
    const u = phase(m, "unlock", { unlockDone: false });
    settle(u, (x) => choices(x, name).length > 0);
    expect(find(u.state, "A").blood).toBe(1);
    runTrace(u.engine, [["Alice", choices(u, name).find((i) => i.endsWith(":camarilla"))!]]);
    expect(find(u.state, "AN").sect).toBe("camarilla");
  });
});

describe("White Nights Massacre", () => {
  const name = "White Nights Massacre";
  const sleepers = (s: GameState) => {
    s.seats[1]!.minions.push(makeMinion("S1", "Bob", { capacity: 5, inTorpor: true }), makeMinion("S2", "Bob", { capacity: 5, inTorpor: true }));
  };
  it("burns one torpid vampire, or all of them for a spare copy", () => {
    const one = toDiscard(event(name, sleepers));
    expect(choices(one, name).some((i) => i.includes(":all:"))).toBe(false);
    runTrace(one.engine, [["Alice", choices(one, name).find((i) => i.endsWith(":S1"))!]]);
    expect(one.state.seats[1]!.minions.some((m) => m.id === "S2")).toBe(true);
    expect(inPlay(one, name)).toBeUndefined();

    const t = event(name, sleepers);
    t.state.seats[0]!.hand = [{ id: "w2", name }];
    const all = toDiscard(t);
    runTrace(all.engine, [["Alice", choices(all, name).find((i) => i.endsWith(":all:w2"))!]]);
    expect(all.state.seats[1]!.minions.filter((m) => m.inTorpor)).toEqual([]);
  });
});

describe("Wormwood", () => {
  const name = "Wormwood";
  it("needs another Gehenna event, then lowers every capacity to its counters", () => {
    expect(() => event(name)).toThrow(/not offered/);
    const t = event(name, (s) => gehenna(s, "Anthelios, The Red Star"));
    expect(inPlay(t, name)!.counters).toBe(10);
    inPlay(t, name)!.counters = 3;
    const m = phase(t, "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    expect(capacityOf(find(m.state, "V1"))).toBe(3);
    expect(find(m.state, "V1").blood).toBe(3);
  });
});
