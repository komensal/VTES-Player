/**
 * Wave 361 — Blade Clot (100174). openspec change weryfikacja-zasad-i-kart.
 *
 * "Requires an anarch. Only usable when this anarch diablerizes a vampire
 *  with capacity 7 or more. Put this card in play with 3 clot counters. When
 *  an anarch you control inflicts hand or melee weapon damage, you may move a
 *  clot counter from this card to the opposing minion. A minion with a clot
 *  counter goes to torpor or is burned during his or her unlock phase. If an
 *  older vampire rescues the vampire, burn the clot counter."
 * docs/blade-clot-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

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
function until(t: T, match: (o: string) => boolean, limit = 80): string | undefined {
  for (let i = 0; i < limit; i++) {
    if (!t.engine.decision()) return undefined;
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
const settle = (t: T) => { for (let i = 0; i < 160 && t.state.frames.length > 1; i++) passive(t); };

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "anarch", disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const clotCard = (t: T) => t.state.seats.flatMap((s) => s.permanents).filter((p) => p.card.name === "Blade Clot");
const place = (t: T, seat: string, counters: number, id = "bc1") =>
  t.engine.putPermanentInPlay({ card: { id, name: "Blade Clot" }, seat, attachTo: null, statics: {}, tags: ["clot"], counters });
const phaseOf = (t: T, seat: string, phase: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase, unlockDone: phase !== "unlock", skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const clots = (m: MinionState) => m.counters?.["clot"] ?? 0;

describe("Blade Clot — only usable when the anarch diablerizes a vampire of capacity 7+", () => {
  const diablerize = (cap: number, v1: Partial<MinionState> = {}, hand = ["Blade Clot"]) => {
    const t = board(hand, v1, { inTorpor: true, locked: true, capacity: cap, blood: 1 });
    take(t, (o) => o === "diablerize:V1:W");
    return t;
  };
  const offered = (t: T) => {
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      if (ids(t).some((o) => o.startsWith("choice:Blade Clot:"))) return true;
      passive(t);
    }
    return false;
  };
  it("positive control: capacity 7 by an anarch puts it in play with 3 clot counters", () => {
    const t = diablerize(7);
    take(t, (o) => o.startsWith("choice:Blade Clot:"));
    expect(clotCard(t)).toHaveLength(1);
    expect(clotCard(t)[0]!.counters).toBe(3);
    expect(t.state.seats[0]!.hand.some((c) => c.name === "Blade Clot")).toBe(false);
  });
  it("capacity 6 is not enough", () => {
    expect(offered(diablerize(6))).toBe(false);
  });
  it("a diablerist who is not an anarch is not offered it", () => {
    expect(offered(diablerize(7, { sect: "camarilla" }))).toBe(false);
  });
  it("the card in another Methuselah's hand is not offered to them", () => {
    const t = diablerize(7, {}, []);
    t.state.seats[1]!.hand.push({ id: "bobclot", name: "Blade Clot" });
    expect(offered(t)).toBe(false);
  });
  it("is not blocked by the out-of-turn master limit (it is not a master)", () => {
    const t = board(["Blade Clot"], {}, { inTorpor: true, locked: true, capacity: 9, blood: 1 });
    t.state.seats[0]!.outOfTurnMasterUsed = true;
    take(t, (o) => o === "diablerize:V1:W");
    expect(offered(t)).toBe(true);
  });
});

describe("Blade Clot — moving a clot counter on hand damage", () => {
  const fight = (v1: Partial<MinionState> = {}, owner = "Alice", counters = 3) => {
    const t = board([], { strength: 2, ...v1 });
    place(t, owner, counters);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  const ability = (o: string) => o.startsWith("ability:Blade Clot:");
  it("positive control: an anarch's hand damage lets it move a counter to the opposing minion", () => {
    const t = fight();
    take(t, ability);
    expect(clotCard(t)[0]!.counters).toBe(2);
    expect(clots(find(t.state, "W"))).toBe(1);
    // Once per hit and card: the same packet does not offer it again.
    expect(ids(t).some(ability)).toBe(false);
  });
  it("PIB 20150122: clot counters stack on the same vampire when it is hit more than once", () => {
    const t = board([], { strength: 2 });
    place(t, "Alice", 3, "bc1");
    place(t, "Alice", 3, "bc2");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("ability:Blade Clot:bc1:"));
    take(t, (o) => o.startsWith("ability:Blade Clot:bc2:"));
    expect(clots(find(t.state, "W"))).toBe(2);
    expect(clotCard(t).map((p) => p.counters)).toEqual([2, 2]);
  });
  it("is only a 'may': declining leaves every counter on the card", () => {
    const t = fight();
    expect(until(t, ability)).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    expect(clotCard(t)[0]!.counters).toBe(3);
    expect(clots(find(t.state, "W"))).toBe(0);
  });
  it("a striker who is not an anarch does not qualify", () => {
    const t = fight({ sect: "camarilla" });
    expect(until(t, ability)).toBeUndefined();
  });
  it("a card with no counters left offers nothing", () => {
    const t = fight({}, "Alice", 0);
    expect(until(t, ability)).toBeUndefined();
  });
  it("another Methuselah's card is not offered to the striker's controller", () => {
    const t = fight({}, "Bob");
    expect(until(t, ability)).toBeUndefined();
  });
});

describe("Blade Clot — torpor or burn in the unlock phase", () => {
  const unlock = (t: T, seat = "Alice") => {
    phaseOf(t, seat, "unlock");
    for (let i = 0; i < 40; i++) {
      const dp = t.engine.decision();
      if (!dp || t.state.frames[0]?.kind !== "turn" || (t.state.frames[0] as { phase: string }).phase !== "unlock") break;
      if (dp.options.some((o) => o.id.includes(":clotUnlock:"))) break;
      passive(t);
    }
  };
  it("a ready vampire with a clot counter goes to torpor", () => {
    const t = board([]);
    find(t.state, "V1").counters = { clot: 1 };
    unlock(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });
  it("control: a vampire with no clot counter stays ready", () => {
    const t = board([]);
    unlock(t);
    expect(find(t.state, "V1").inTorpor).toBe(false);
  });
  it("only the unlocking Methuselah's minions are swept", () => {
    const t = board([]);
    find(t.state, "W").counters = { clot: 1 };
    unlock(t, "Alice");
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
  it("LSJ 20080612-3: a vampire already in torpor — its controller chooses to stay", () => {
    const t = board([], { inTorpor: true, locked: true, counters: { clot: 1 } });
    unlock(t);
    take(t, (o) => o.includes(":clotUnlock:stay"));
    settle(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(clots(find(t.state, "V1"))).toBe(1);
  });
  it("LSJ 20080612-3: …or to burn", () => {
    const t = board([], { inTorpor: true, locked: true, counters: { clot: 1 } });
    unlock(t);
    take(t, (o) => o.includes(":clotUnlock:burn"));
    settle(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
  });
  it("LSJ 20080612-3: allies cannot go to torpor, so they burn", () => {
    const t = board([]);
    t.state.seats[0]!.minions.push(makeAlly("AL", "Alice", 4, { counters: { clot: 1 } }));
    unlock(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "AL")).toBe(false);
  });
  it("control: an ally with no clot counter is untouched", () => {
    const t = board([]);
    t.state.seats[0]!.minions.push(makeAlly("AL", "Alice", 4));
    unlock(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "AL")).toBe(true);
  });
});

describe("Blade Clot — rescue", () => {
  const rescue = (rescuerCap: number, victimCap: number, n = 2) => {
    const t = board([], { capacity: rescuerCap, blood: Math.min(rescuerCap, 6) });
    const victim = find(t.state, "N");
    Object.assign(victim, { inTorpor: true, locked: true, capacity: victimCap, blood: 1, counters: { clot: n } });
    take(t, (o) => o.startsWith("rescue:V1:N:2"));
    settle(t);
    return victim;
  };
  it("PIB 20150122: an older vampire's rescue burns ALL the clot counters", () => {
    const v = rescue(8, 6, 2);
    expect(v.inTorpor).toBe(false);
    expect(clots(v)).toBe(0);
  });
  it("a younger rescuer leaves the counters", () => {
    const v = rescue(6, 8, 2);
    expect(v.inTorpor).toBe(false);
    expect(clots(v)).toBe(2);
  });
  it("an equal-capacity rescuer is not older: the counters stay", () => {
    expect(clots(rescue(7, 7, 1))).toBe(1);
  });
});

// PIB 20150122 (stacking): the damage tests above move one counter per hit;
// "multiple clot counters can be placed on the same vampire if he is hit
// multiple times" is the counters record itself, which the unlock tests read
// as `> 0` and the rescue test burns at 2.
