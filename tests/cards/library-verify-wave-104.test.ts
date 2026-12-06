/** Out-of-turn masters and table masters (wave 104). */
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

describe("The Diamond Thunderbolt", () => {
  it("keeps control of a stolen vampire and gives it 1 blood", () => {
    const t = board([], {}, {}, ["The Diamond Thunderbolt"]);
    t.engine.changeMinionControl("W", "Alice");
    const hit = until(t, (o) => o.startsWith("choice:The Diamond Thunderbolt:"));
    expect(hit).toBeDefined();
    take(t, (o) => o === hit);
    settle(t);
    const w = find(t.state, "W");
    expect([w.controller, w.blood]).toEqual(["Bob", 7]);
    expect(t.state.seats[1]!.hand.some((c) => c.name === "The Diamond Thunderbolt")).toBe(false);
  });
  it("is not offered to the Methuselah gaining the vampire", () => {
    const t = board([], {}, {}, []);
    t.state.seats[0]!.hand.push({ id: "tb", name: "The Diamond Thunderbolt" });
    t.engine = new VtesEngine(t.state, testRegistry);
    t.engine.changeMinionControl("W", "Alice");
    expect(everOffered(t, (o) => o.startsWith("choice:The Diamond Thunderbolt:"))).toBe(false);
  });
  it("gives a vampire about to enter combat 1 blood", () => {
    const t = board([], {}, {}, ["The Diamond Thunderbolt"]);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("choice:The Diamond Thunderbolt:"));
    expect(t.state.eventLog.some((e) => e.type === "BloodGained" && e.minion === "W" && e.amount === 1)).toBe(true);
  });
});

describe("Malkavian Prank", () => {
  const prank = (seed: number) => {
    const t = master("Malkavian Prank");
    t.state.rngState = seed * 977;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, card("Malkavian Prank"));
    for (let i = 0; i < 2; i++) take(t, (o) => o.startsWith("choice:Malkavian Prank:") && o.endsWith(":1"));
    settle(t);
    return t;
  };
  it("moves pool by the hidden count: stolen when right, granted when wrong", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const t = prank(seed);
      for (const i of [1, 2]) {
        const d = pool(t, i) - 20;
        expect(d).not.toBe(0);
        seen.add(d > 0 ? "granted" : "stolen");
      }
      expect(pool(t, 0)).toBeGreaterThanOrEqual(20);
    }
    expect([...seen].sort()).toEqual(["granted", "stolen"]);
  });
});

describe("Powerbase: Tshwane", () => {
  const set = (hand: string[], sect = "laibon") => {
    const t = master(hand[0]!, { sect: sect as never, clan: "Ventrue" });
    t.state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
    place(t, "Powerbase: Tshwane");
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 2 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("locks to take 1 pool off a card you play", () => {
    const t = set(["Island of Yiaros"]);
    take(t, (o) => o.startsWith("ability:Powerbase: Tshwane:"));
    take(t, card("Island of Yiaros"));
    settle(t);
    expect(pool(t, 0)).toBe(19);
    expect(inPlay(t, "Powerbase: Tshwane")[0]!.locked).toBe(true);
  });
  it("is not offered for a card with no pool cost", () => {
    expect(seen(set(["Research"]), (o) => o.startsWith("ability:Powerbase: Tshwane:"))).toBe(false);
  });
  it("can be stolen by a Laibon, and by no one else", () => {
    const offered = (sect: string) => {
      const t = board([], { sect: sect as never });
      place(t, "Powerbase: Tshwane", "Bob");
      t.engine = new VtesEngine(t.state, testRegistry);
      return seen(t, (o) => o.includes("Powerbase: Tshwane"));
    };
    expect(offered("laibon")).toBe(true);
    expect(offered("camarilla")).toBe(false);
  });
});

describe("Regarhagan's Hold", () => {
  const setup = (reactions: string[]) => {
    const t = board(["Regarhagan's Hold"]);
    t.state.seats[1]!.ashHeap = reactions.map((name, i) => ({ id: `r${i}`, name }));
    phase(t, "unlock", "Bob");
    return t;
  };
  it("holds a reaction from the unlocking Methuselah's ash heap and taxes it", () => {
    const t = setup(["Falcon's Eye"]);
    take(t, (o) => o.startsWith("choice:Regarhagan's Hold:") && o.endsWith(":hand:r0"));
    const hold = t.state.seats[1]!.permanents.find((p) => p.card.name === "Regarhagan's Hold")!;
    expect(hold.stored?.map((c) => c.name)).toEqual(["Falcon's Eye"]);
    expect(hold.statics.playCostMod).toMatchObject({ amount: 1, pays: "blood", cardName: "Falcon's Eye" });
    expect(t.state.seats[1]!.ashHeap).toHaveLength(0);
    expect(pool(t, 0)).toBe(18);
  });
  it("is not offered without a reaction in the ash heap", () => {
    expect(everOffered(setup(["Sermon of Caine"]), (o) => o.startsWith("choice:Regarhagan's Hold:"))).toBe(false);
  });
  it("burns at two pool counters", () => {
    const t = setup(["Falcon's Eye"]);
    take(t, (o) => o.startsWith("choice:Regarhagan's Hold:"));
    phase(t, "master", "Bob");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 3 });
    t.engine = new VtesEngine(t.state, testRegistry);
    for (let i = 0; i < 2; i++) take(t, (o) => o.startsWith("ability:Regarhagan's Hold:") && o.endsWith(":pool"));
    expect(inPlay(t, "Regarhagan's Hold")).toHaveLength(0);
    expect(pool(t, 1)).toBe(18);
  });
});

describe("Subdued by the Blood", () => {
  const diablerize = (cap: number) => {
    const t = board(["Subdued by the Blood"], { capacity: cap, blood: 2 }, { inTorpor: true, locked: true, capacity: 8, blood: 1 });
    take(t, (o) => o === "diablerize:V1:W");
    return t;
  };
  it("returns the victim, removes the diablerist and calls off the blood hunt", () => {
    const t = diablerize(3);
    take(t, (o) => o.startsWith("choice:Subdued by the Blood:"));
    settle(t);
    expect(t.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(true);
    expect(t.state.seats.flatMap((s) => s.minions).some((m) => m.id === "V1")).toBe(false);
    expect(t.state.frames.some((f) => f.kind === "referendum")).toBe(false);
  });
  it("is not offered when the victim is no more than twice the capacity", () => {
    expect(everOffered(diablerize(4), (o) => o.startsWith("choice:Subdued by the Blood:"))).toBe(false);
  });
});

describe("Political Seizure", () => {
  const seized = () => {
    const t = master("Political Seizure", { clan: "Lasombra" });
    place(t, "Island of Yiaros", "Bob");
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => card("Political Seizure")(o) && o.includes("Island of Yiaros"));
    settle(t);
    return t;
  };
  it("sets both locations aside as one contest", () => {
    const t = seized();
    expect(t.state.seats[0]!.contested?.map((c) => c.card.name)).toEqual(["Political Seizure"]);
    expect(t.state.seats[1]!.contested?.map((c) => c.card.name)).toEqual(["Island of Yiaros"]);
  });
  it("burns itself and hands over the location when the location is yielded", () => {
    const t = seized();
    phase(t, "unlock", "Bob");
    take(t, (o) => o.startsWith("choice:contest:") && o.includes("yield"));
    settle(t);
    expect(t.state.seats[0]!.permanents.some((p) => p.card.name === "Island of Yiaros")).toBe(true);
    expect(t.state.seats[0]!.permanents.some((p) => p.card.name === "Political Seizure")).toBe(false);
    expect(t.state.seats[0]!.contested ?? []).toHaveLength(0);
    expect(t.state.seats[1]!.contested ?? []).toHaveLength(0);
  });
  it("returns the location to its holder when the seizure is yielded", () => {
    const t = seized();
    phase(t, "unlock", "Alice");
    take(t, (o) => o.startsWith("choice:contest:") && o.includes("yield"));
    phase(t, "unlock", "Bob");
    for (let i = 0; i < 20 && !t.state.seats[1]!.permanents.some((p) => p.card.name === "Island of Yiaros"); i++) passive(t);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.name === "Island of Yiaros")).toBe(true);
  });
});

describe("Madness Network", () => {
  const net = (w: Partial<MinionState>, inPlayNetwork = true) => {
    const t = board([], {}, { clan: "Malkavian", ...w });
    if (inPlayNetwork) place(t, "Madness Network", "Alice");
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("lets an unlocked Malkavian act after another Methuselah's minion phase", () => {
    const t = net({});
    take(t, (o) => o === "end");
    expect(t.engine.decision()?.seat).toBe("Bob");
    expect(ids(t)).toContain("bleed:W");
    take(t, (o) => o === "bleed:W");
    settle(t);
    take(t, (o) => o === "end");
    const tf = t.state.frames[0]!;
    expect(tf.kind === "turn" && tf.phase).toBe("influence");
  });
  it("offers nothing without the card, to a locked Malkavian or to another clan", () => {
    for (const t of [net({}, false), net({ locked: true }), net({ clan: "Brujah" })]) {
      take(t, (o) => o === "end");
      expect(t.engine.decision()?.seat).toBe("Alice");
    }
  });
  it("may be burned by any minion as an action", () => {
    const t = net({});
    expect(ids(t).some((o) => o.includes("Madness Network"))).toBe(true);
  });
});
