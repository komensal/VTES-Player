/**
 * Wave 154 — Basilisk's Touch (100138), rebuilt from the printed text
 * (docs/basilisk-touch-design.md). The spec was a stub: +1 strength on
 * both modes, no [MYT], no ally/younger gate, no before-range gate.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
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
  for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const present = (t: T, id: string) => t.state.seats.flatMap((s) => s.minions).some((m) => m.id === id);

function fight(v1: Partial<MinionState>, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = [{ id: "bt", name: "Basilisk's Touch" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 2, disciplines: { myt: "basic", pot: "basic" }, ...v1 });
  Object.assign(find(state, "W"), { capacity: 5, blood: 6, strength: 0, locked: false, disciplines: {}, ...w });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  // The block resolves through the action windows; stop at the first combat window.
  for (let i = 0; i < 12 && t.engine.decision()?.window !== "combat.beforeRange"; i++) passive(t);
  return t;
}

describe("Basilisk's Touch — who it can be used against", () => {
  it("is offered against a younger vampire", () => {
    expect(ids(fight({})).some(card("Basilisk's Touch"))).toBe(true);
  });
  it("is not offered against an older vampire or one of equal capacity", () => {
    expect(everOffered(fight({}, { capacity: 8 }), card("Basilisk's Touch"))).toBe(false);
    expect(everOffered(fight({}, { capacity: 11 }), card("Basilisk's Touch"))).toBe(false);
  });
  it("is offered against an ally whatever its size", () => {
    const t = fight({}, { kind: "ally", capacity: 11 } as Partial<MinionState>);
    expect(ids(t).some(card("Basilisk's Touch"))).toBe(true);
  });
});

describe("Basilisk's Touch — only before range is determined", () => {
  it("is offered at combat.beforeRange and never in a later window", () => {
    const t = fight({});
    expect(t.engine.decision()!.window).toBe("combat.beforeRange");
    expect(ids(t).some(card("Basilisk's Touch"))).toBe(true);
    for (let i = 0; i < 12 && t.engine.decision()!.window === "combat.beforeRange"; i++) passive(t);
    expect(t.engine.decision()!.window).not.toBe("combat.beforeRange");
    expect(everOffered(t, card("Basilisk's Touch"))).toBe(false);
  });
});

describe("Basilisk's Touch [pot] — +1 strength for the remainder of combat", () => {
  it("adds 1 strength: the hand strike deals 3, not 2", () => {
    const t = fight({ disciplines: { pot: "basic" } });
    expect(ids(t).some(card("Basilisk's Touch:basic"))).toBe(true);
    const start = find(t.state, "W").blood;
    take(t, (o) => o.startsWith("play:Basilisk's Touch:basic") && !o.includes(":myt:"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 3);
  });
  it("does not torpor the opposing vampire", () => {
    const t = fight({ disciplines: { pot: "basic" } });
    take(t, (o) => o.startsWith("play:Basilisk's Touch:basic") && !o.includes(":myt:"));
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

describe("Basilisk's Touch [myt] — torpor/burn after hand-strike damage", () => {
  const myt = (o: string) => o.startsWith("play:Basilisk's Touch:basic") && o.includes(":myt:");
  it("sends the opposing vampire to torpor when the hand strike lands", () => {
    const t = fight({ disciplines: { myt: "basic" } });
    take(t, myt);
    settle(t);
    expect(find(t.state, "W")).toMatchObject({ inTorpor: true });
  });
  it("[myt] burns no blood beyond the 2 damage", () => {
    const t = fight({ disciplines: { myt: "basic" } });
    const start = find(t.state, "W").blood;
    take(t, myt);
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 2);
  });
  it("burns the opposing ALLY instead", () => {
    const t = fight({ disciplines: { myt: "basic" } }, { kind: "ally", blood: 6, capacity: 6 } as Partial<MinionState>);
    take(t, myt);
    settle(t);
    expect(present(t, "W")).toBe(false);
  });
  it("does nothing if no damage is inflicted (strength 0 hand strike)", () => {
    const t = fight({ disciplines: { myt: "basic" }, strength: 0 });
    const start = find(t.state, "W").blood;
    take(t, myt);
    settle(t);
    expect(find(t.state, "W")).toMatchObject({ inTorpor: false });
    expect(find(t.state, "W").blood).toBe(start);
    expect(present(t, "W")).toBe(true);
  });
  it("does nothing when the card is not played (control)", () => {
    const t = fight({ disciplines: { myt: "basic" } });
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
  it("the opposing vampire's own damage does not trigger it", () => {
    const t = fight({ disciplines: { myt: "basic" }, strength: 0 }, { strength: 2 });
    take(t, myt);
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

describe("Basilisk's Touch [MYT] — and the vampire burns 1 blood", () => {
  const MYT = (o: string) => o.startsWith("play:Basilisk's Touch:superior");
  it("torpors and burns 1 blood", () => {
    const t = fight({ disciplines: { myt: "superior" } });
    const start = find(t.state, "W").blood;
    take(t, MYT);
    settle(t);
    expect(find(t.state, "W")).toMatchObject({ inTorpor: true, blood: start - 3 });
  });
  it("burns no blood when no damage is inflicted", () => {
    const t = fight({ disciplines: { myt: "superior" }, strength: 0 });
    const start = find(t.state, "W").blood;
    take(t, MYT);
    settle(t);
    expect(find(t.state, "W")).toMatchObject({ inTorpor: false, blood: start });
  });
  it("an ally is simply burned", () => {
    const t = fight({ disciplines: { myt: "superior" } }, { kind: "ally", blood: 6, capacity: 6 } as Partial<MinionState>);
    take(t, MYT);
    settle(t);
    expect(present(t, "W")).toBe(false);
  });
});
