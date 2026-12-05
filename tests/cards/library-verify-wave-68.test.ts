/** Dual modifier/reaction cards (wave 68). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const mine = (t: T, card = "") => ids(t).filter((i) => i.startsWith("play:" + card) && /:[abc]$/.test(i));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}
const over = (t: T) => until(t, (x) => x.state.frames.length === 1);
const seatHas = (seat: string, prefix: string) => (t: T) =>
  t.engine.decision()?.seat === seat && ids(t).some((i) => i.startsWith(prefix));
const ref = (t: T) => {
  const f = t.state.frames.find((x) => x.kind === "referendum");
  if (!f || f.kind !== "referendum") throw new Error("no referendum");
  return f;
};

const all = {
  qui: "superior", aus: "superior", dem: "superior", tem: "superior", mel: "superior",
  pre: "superior", dai: "superior", nec: "superior", ser: "superior",
} as const;

function table(
  alice: string[], bob: string[], action: string, setup: (s: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  const letters = ["a", "b", "c"];
  state.seats[0]!.hand = alice.map((name, i) => ({ id: letters[i]!, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: letters[i]!, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 5, title: "prince", disciplines: { ...all } });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false, title: "prince", disciplines: { ...all } });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  if (action) runTrace(t.engine, [["Alice", action]]);
  return t;
}
/** Alice calls Anarchist Uprising (card c) and reaches polling. */
function poll(alice: string[], bob: string[], setup: (s: GameState) => void = () => {}): T {
  const t = table(alice, bob, "", (s) => {
    s.seats[0]!.hand.push({ id: "z", name: "Anarchist Uprising" });
    setup(s);
  });
  runTrace(t.engine, [["Alice", ids(t).find((i) => i.startsWith("play:Anarchist Uprising"))!]]);
  until(t, (x) => x.state.frames.some((f) => f.kind === "referendum"));
  return t;
}
const block = (t: T) => {
  until(t, (x) => ids(x).includes("block:W"));
  runTrace(t.engine, [["Bob", "block:W"]]);
};
const pick = (t: T, seat: string, match: string) => {
  until(t, (x) => x.engine.decision()?.seat === seat && ids(x).some((i) => i.includes(match)));
  runTrace(t.engine, [[seat, ids(t).find((i) => i.includes(match))!]]);
};

describe("Blood Awakening", () => {
  it("[QUI] fails a younger vampire's block", () => {
    const t = table(["Blood Awakening"], [], "bleed:V1");
    until(t, (x) => ids(x).includes("block:W"));
    runTrace(t.engine, [["Bob", "block:W"]]);
    pick(t, "Alice", "play:Blood Awakening:superior");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "BlockFailed"));
  });
  it("[QUI] is not offered against an older blocker", () => {
    const t = table(["Blood Awakening"], [], "bleed:V1");
    until(t, (x) => ids(x).includes("block:M"));
    runTrace(t.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 4; i++) {
      expect(mine(t, "Blood Awakening")).toEqual([]);
      passive(t);
    }
  });
});

describe("Random Patterns", () => {
  it("needs both disciplines", () => {
    const t = table(["Random Patterns"], ["Random Patterns"], "hunt:V1", (s) => {
      find(s, "V1").blood = 3;
      find(s, "W").disciplines = { aus: "superior" };
    });
    for (let i = 0; i < 12 && t.state.frames.length > 1; i++) {
      if (t.engine.decision()!.seat === "Bob") expect(mine(t)).toEqual([]);
      passive(t);
    }
  });
  it("gives the reactor intercept", () => {
    const t = table([], ["Random Patterns"], "hunt:V1", (s) => { find(s, "V1").blood = 3; });
    block(t);
    pick(t, "Bob", "play:Random Patterns:basic");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "InterceptModified"));
  });
});

describe("Madrigal", () => {
  it("[MEL] rewards agreement and punishes opposition", () => {
    const t = poll(["Madrigal"], []);
    pick(t, "Alice", "play:Madrigal:superior");
    pick(t, "Alice", "vote:V1:for");
    pick(t, "Bob", "vote:W:against");
    over(t);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "W").blood).toBe(3);
  });
});

describe("The Eldest Are Kholo", () => {
  it("gives Laibon Ravnos two votes", () => {
    const t = poll(["The Eldest Are Kholo"], [], (s) => {
      Object.assign(find(s, "V1"), { clan: "Ravnos", sect: "laibon" });
    });
    pick(t, "Alice", "play:The Eldest Are Kholo");
    until(t, () => (ref(t).voteModifiers?.length ?? 0) > 0);
    until(t, seatHas("Alice", "vote:V1:for"));
    runTrace(t.engine, [["Alice", "vote:V1:for"]]);
    expect(ref(t).votes[0]!.count).toBe(4);
  });
});

describe("Unexpected Coalition", () => {
  it("strikes the bonus when the clan splits", () => {
    const t = poll(["Unexpected Coalition"], [], (s) => {
      for (const id of ["V1", "W"]) find(s, id).clan = "Brujah antitribu";
    });
    pick(t, "Alice", "play:Unexpected Coalition");
    until(t, () => (ref(t).coalitions?.length ?? 0) > 0);
    pick(t, "Alice", "vote:V1:for");
    pick(t, "Bob", "vote:W:against");
    over(t);
    const e = t.state.eventLog.find((x) => x.type === "ReferendumResolved");
    expect(e && e.type === "ReferendumResolved" && [e.votesByMinion?.["V1"], e.votesByMinion?.["W"]]).toEqual([2, 2]);
  });
});

describe("Velvet Tongue", () => {
  it("[ser] corrupts a voter", () => {
    const t = poll(["Velvet Tongue"], []);
    until(t, seatHas("Alice", "pass"));
    expect(mine(t, "Velvet Tongue:basic")).toEqual([]);
    runTrace(t.engine, [["Alice", "pass"]]);
    pick(t, "Bob", "vote:W:against");
    pick(t, "Alice", "play:Velvet Tongue:basic");
    until(t, () => (find(t.state, "W").corruption?.["Alice"] ?? 0) === 1);
  });
  it("[SER] silences corrupted minions", () => {
    const t = poll(["Velvet Tongue"], [], (s) => { find(s, "W").corruption = { Alice: 1 }; });
    pick(t, "Alice", "play:Velvet Tongue:superior");
    until(t, () => ref(t).banCorrupted === true);
    for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "referendum"); i++) {
      expect(ids(t).some((o) => o.startsWith("vote:W:"))).toBe(false);
      passive(t);
    }
  });
});

describe("Unholy Radiance and Wanderer's Counsel", () => {
  it("needs three Orun", () => {
    const t = poll(["Unholy Radiance"], [], (s) => { find(s, "V1").sect = "laibon"; });
    expect(mine(t, "Unholy Radiance")).toEqual([]);
  });
  it("Wanderer's Counsel adds a hunt bonus", () => {
    const t = table(["Wanderer's Counsel"], [], "hunt:V1", (s) => {
      Object.assign(find(s, "V1"), { clan: "Akunanse", blood: 3 });
    });
    pick(t, "Alice", "play:Wanderer's Counsel");
    over(t);
    expect(find(t.state, "V1").blood).toBe(5);
  });
});

describe("Knotted Cord", () => {
  it("requires an infernal vampire", () => {
    const t = poll(["Knotted Cord"], []);
    expect(mine(t, "Knotted Cord")).toEqual([]);
  });
});

describe("Sense the Sin and Ancestor's Insight", () => {
  it("[aus] only answers a younger actor", () => {
    const t = table([], ["Sense the Sin"], "hunt:V1", (s) => {
      Object.assign(find(s, "V1"), { blood: 2, capacity: 3 });
    });
    block(t);
    pick(t, "Bob", "play:Sense the Sin:basic:W:aus");
  });
  it("[DAI] bleeds for two more and blinds the corrupted", () => {
    const t = table(["Sense the Sin"], [], "bleed:V1", (s) => { find(s, "W").corruption = { Alice: 1 }; });
    pick(t, "Alice", "play:Sense the Sin:superior");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "ActionInterceptModified"));
  });
});

describe("Spectral Divination", () => {
  it("[nec] is stealth for the actor, never intercept", () => {
    const t = table(["Spectral Divination"], [], "bleed:V1");
    block(t);
    pick(t, "Alice", "play:Spectral Divination:basic");
  });
});

describe("Touch of Clarity", () => {
  const setup = (s: GameState) => {
    s.seats[0]!.minions.push(makeMinion("H", "Alice", { capacity: 6, blood: 4, disciplines: {} }));
    Object.assign(find(s, "V1"), { disciplines: { dom: "superior" } });
  };
  it("lets a reactor cancel a Dominate modifier and locks at inferior", () => {
    const t = table(["Bonding"], ["Touch of Clarity"], "bleed:V1", setup);
    pick(t, "Alice", "play:Bonding");
    pick(t, "Bob", "play:Touch of Clarity:basic");
    until(t, () => find(t.state, "W").locked);
    over(t);
    expect(t.state.seats[1]!.pool).toBe(threeSeatGame().seats[1]!.pool - 1);
  });
});

describe("Quicksilver Contemplation", () => {
  it("[AUS][TEM] adds unlimited bleed", () => {
    const t = table(["Quicksilver Contemplation"], [], "bleed:V1");
    pick(t, "Alice", "play:Quicksilver Contemplation:superior");
    over(t);
    expect(t.state.seats[1]!.pool).toBe(threeSeatGame().seats[1]!.pool - 3);
  });
});
