/** Table masters and Choir (wave 103). */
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

describe("Betrayer", () => {
  const setup = () => {
    const t = master("Betrayer");
    const name = find(t.state, "W").name;
    t.state.seats[0]!.uncontrolled.push({ card: { id: "twin", name } as never, counters: 0 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return { t, name };
  };
  it("burns 1 pool of the named vampire's controller, and a right guess burns it", () => {
    const { t } = setup();
    take(t, card("Betrayer"));
    settle(t);
    expect(inPlay(t, "Betrayer")).toHaveLength(1);
    phase(t, "unlock", "Bob");
    const guess = until(t, (o) => o.startsWith("choice:Betrayer:"));
    expect(guess).toBeDefined();
    expect(pool(t, 1)).toBe(19);
    take(t, (o) => o === guess);
    expect(pool(t, 1)).toBe(18);
    expect(inPlay(t, "Betrayer")).toHaveLength(0);
  });
  it("cannot name a vampire you do not hold uncontrolled", () => {
    expect(seen(master("Betrayer"), card("Betrayer"))).toBe(false);
  });
});

describe("Choir", () => {
  const sing = (mode: string, held: number) => {
    const t = board(["Choir"], { disciplines: { mel: "superior" } });
    for (let n = 1; n <= held; n++) place(t, "Choir", "Alice", n);
    t.engine = new VtesEngine(t.state, testRegistry);
    return { t, offered: seen(t, (o) => o.startsWith(`play:Choir:${mode}:V1`)) };
  };
  it("[mel] puts itself in play and burns in the influence phase", () => {
    const { t } = sing("basic", 0);
    take(t, card("Choir:basic"));
    settle(t);
    expect(inPlay(t, "Choir")).toHaveLength(1);
    phase(t, "influence");
    leave(t, "influence");
    expect(inPlay(t, "Choir")).toHaveLength(0);
  });
  it("[MEL] burns 2 prey pool per other copy and burns them", () => {
    const { t } = sing("superior", 2);
    take(t, card("Choir:superior"));
    settle(t);
    expect(pool(t, 1)).toBe(16);
    expect(pool(t, 2)).toBe(20);
    expect(inPlay(t, "Choir")).toHaveLength(0);
  });
  it("[MEL] is not offered with no copy in play", () => {
    expect(sing("superior", 0).offered).toBe(false);
  });
});

describe("Hanging Fermata", () => {
  const sit = (barred: boolean) => {
    const t = board(["Hanging Fermata"]);
    place(t, "Choir");
    if (barred) Object.assign(t.state.seats[0]!, { fermataTurn: 3, lastTurnEnded: 3 });
    phase(t, "influence");
    return t;
  };
  it("keeps the Choirs through this influence phase", () => {
    const t = sit(false);
    take(t, card("Hanging Fermata"));
    for (let i = 0; i < 10 && t.state.frames.length > 1; i++) passive(t);
    leave(t, "influence");
    expect(inPlay(t, "Choir")).toHaveLength(1);
  });
  it("is not offered after one played last turn", () => {
    expect(seen(sit(true), card("Hanging Fermata"))).toBe(false);
  });
});

describe("Cracking the Wall", () => {
  it("costs each one card on a tie, or the loser the whole hand", () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = board(["Cracking the Wall"], {}, {}, ["Sermon of Caine", "Sermon of Caine", "Sermon of Caine"]);
      hand(t, 0).push({ id: "k1", name: "Sermon of Caine" }, { id: "k2", name: "Sermon of Caine" });
      Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
      t.state.rngState = seed * 977;
      const before = [hand(t, 0).map((c) => c.id), hand(t, 1).map((c) => c.id)];
      take(t, (o) => card("Cracking the Wall")(o) && o.includes(":Bob:"));
      settle(t);
      const kept = before.map((ids, i) => ids.filter((id) => hand(t, i).some((c) => c.id === id)).length);
      const lost = [2 - kept[0]!, 3 - kept[1]!];
      const key = lost.join(",");
      expect(["1,1", "0,3", "2,0"]).toContain(key);
      outcomes.add(key);
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });
});

describe("Malkavian Game", () => {
  it("moves at least 2 pool from the loser to the winner", () => {
    const t = master("Malkavian Game");
    take(t, (o) => card("Malkavian Game")(o) && o.includes(":Bob:"));
    settle(t);
    const swing = pool(t, 0) - 20;
    expect(Math.abs(swing)).toBeGreaterThanOrEqual(2);
    expect(pool(t, 1)).toBe(20 - swing);
    expect(pool(t, 2)).toBe(20);
  });
});

describe("Last Stand", () => {
  const ousting = (held: boolean) => {
    const t = board([]);
    if (held) place(t, "Last Stand");
    t.state.seats[1]!.pool = 1;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    for (let i = 0; i < 60; i++) {
      const tf = t.state.frames[0]!;
      if (t.state.seats[1]!.ousted && tf.kind === "turn" && tf.turnNumber > 1 && t.state.frames.length === 1) break;
      passive(t);
    }
    return t;
  };
  it("ends the turn on an ousting and gives the next to the predator of the ousted", () => {
    const t = ousting(true);
    const tf = t.state.frames[0]!;
    expect(tf.kind === "turn" && tf.seat).toBe("Alice");
    expect(inPlay(t, "Last Stand")).toHaveLength(0);
  });
});

describe("Leadership Vacuum", () => {
  const fall = (title: string | null) => {
    const t = board(["Leadership Vacuum"], {}, { title: title as never });
    t.engine.sendToTorpor("W");
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("charges the titled vampire's controller its votes each unlock phase", () => {
    const t = fall("prince");
    take(t, (o) => o.startsWith("choice:Leadership Vacuum:"));
    expect(inPlay(t, "Leadership Vacuum")[0]?.counters).toBe(2);
    phase(t, "unlock", "Bob");
    for (let i = 0; i < 20 && pool(t, 1) === 20; i++) passive(t);
    expect(pool(t, 1)).toBe(18);
  });
  it("is burned once they field a vampire of capacity 8", () => {
    const t = fall("prince");
    take(t, (o) => o.startsWith("choice:Leadership Vacuum:"));
    find(t.state, "W").inTorpor = false;
    phase(t, "unlock", "Bob");
    for (let i = 0; i < 20 && inPlay(t, "Leadership Vacuum").length > 0; i++) passive(t);
    expect(inPlay(t, "Leadership Vacuum")).toHaveLength(0);
    expect(pool(t, 1)).toBe(20);
  });
  it("is not offered for an untitled vampire", () => {
    expect(everOffered(fall(null), (o) => o.startsWith("choice:Leadership Vacuum:"))).toBe(false);
  });
});

describe("Père Lachaise, France", () => {
  const open = (blood: number) => {
    const t = master("Père Lachaise, France");
    const dead = { ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "dead", name: "Departed", capacity: 2, attached: [] };
    t.state.seats[0]!.ashHeap = [{ id: "dead", name: "Departed", crypt: true, capacity: 2, burntVampire: dead }];
    take(t, card("Père Lachaise, France"));
    take(t, (o) => o.endsWith(":bury:dead"));
    settle(t);
    const entry = inPlay(t, "Père Lachaise, France")[0]!;
    entry.counters = blood;
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };
  it("raises the buried vampire once fed to capacity", () => {
    const t = open(1);
    take(t, (o) => o.startsWith("ability:Père Lachaise, France:") && o.endsWith(":feed"));
    leave(t, "master");
    expect(find(t.state, "dead").blood).toBe(2);
    expect(inPlay(t, "Père Lachaise, France")).toHaveLength(0);
  });
  it("keeps the vampire buried while underfed", () => {
    const t = open(0);
    leave(t, "master");
    expect(t.state.seats[0]!.minions.some((m) => m.id === "dead")).toBe(false);
    expect(inPlay(t, "Père Lachaise, France")).toHaveLength(1);
  });
});

describe("Research", () => {
  it("sets three library cards aside, once a game", () => {
    const t = master("Research");
    take(t, card("Research"));
    for (let i = 0; i < 3; i++) take(t, (o) => o.startsWith("choice:Research:"));
    settle(t);
    expect(inPlay(t, "Research")[0]?.stored).toHaveLength(3);
    hand(t, 0).push({ id: "again", name: "Research" });
    Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(seen(t, card("Research"))).toBe(false);
  });
});

describe("Ruins of Charizel", () => {
  const bled = (counters: number) => {
    const t = board([]);
    place(t, "Ruins of Charizel", "Bob");
    inPlay(t, "Ruins of Charizel")[0]!.counters = counters;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === "bleed:V1");
    return t;
  };
  it("burns a counter to reduce a bleed against you", () => {
    const t = bled(1);
    take(t, (o) => o.startsWith("ability:Ruins of Charizel:") && o.endsWith(":1"));
    settle(t);
    expect(pool(t, 1)).toBe(20);
  });
  it("offers nothing when empty", () => {
    expect(everOffered(bled(0), (o) => o.startsWith("ability:Ruins of Charizel:"))).toBe(false);
  });
});

describe("Blessing of the Beast", () => {
  const bless = () => {
    const t = master("Blessing of the Beast", { clan: "Ahrimane", disciplines: { spi: "superior" } });
    hand(t, 0).push({ id: "claw", name: "Spirit Claws" });
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, card("Blessing of the Beast"));
    return t;
  };
  const worn = (t: T) => find(t.state, "V1").attached.find((p) => p.card.name === "Blessing of the Beast");
  it("holds the chosen Spiritus cards", () => {
    const t = bless();
    take(t, (o) => o.endsWith(":bless:claw"));
    take(t, (o) => o.endsWith(":bless:done"));
    settle(t);
    expect(worn(t)?.stored?.map((c) => c.name)).toEqual(["Spirit Claws"]);
  });
  it("is burned if nothing goes on it", () => {
    const t = bless();
    take(t, (o) => o.endsWith(":bless:done"));
    settle(t);
    expect(worn(t)).toBeUndefined();
  });
});
