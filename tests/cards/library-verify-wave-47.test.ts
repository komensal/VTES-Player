/** More political actions that had no effect (wave 47). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const gone = (s: GameState, id: string) => !s.seats.some((x) => x.minions.some((m) => m.id === id));

/** Alice's V1 holds the title the card asks for unless the setup says else. */
function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { sect: "camarilla", title: "justicar", blood: 3, capacity: 9 });
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const terms = (t: T) => ids(t).filter((i) => i.startsWith("terms:"));
const choices = (t: T) => ids(t).filter((i) => i.startsWith("choice:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

/** Plays the card and walks to the moment the terms are chosen. */
function call(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 30 && terms(t).length === 0; i++) passive(t);
  expect(terms(t).length).toBeGreaterThan(0);
}

/** Chooses terms, votes everything Alice has in favour, and finishes. Stops at
 *  a choice the referendum asks of somebody. */
function carry(t: T, term: string | undefined = terms(t)[0]) {
  if (term) runTrace(t.engine, [["Alice", term]]);
  for (let i = 0; i < 60 && t.state.frames.length > 1 && choices(t).length === 0; i++) {
    const dp = t.engine.decision()!;
    const yes = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for") && o.id !== "vote:edge:for") : undefined;
    if (yes) runTrace(t.engine, [["Alice", yes.id]]);
    else passive(t);
  }
}
function answer(t: T, suffix: string) {
  const id = choices(t).find((i) => i.endsWith(suffix))!;
  expect(id).toBeDefined();
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
}
const pools = (s: GameState) => s.seats.map((x) => x.pool);
const uncontrolled = (id: string, over: Partial<MinionState> = {}) => ({ card: makeMinion(id, "Bob", over), counters: 0 });

const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
function finish(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1 && choices(t).length === 0; i++) passive(t);
}
const card = (id: string, name: string, tags: string[]) => ({ card: { id, name }, locked: false, usedThisPhase: false, tags, statics: {} });

describe.each([
  ["Giovanni Acceptance", "Giovanni"],
  ["Invitation Accepted", "Ministry"],
  ["Ravnos Acceptance", "Ravnos"],
  ["Revocation of Tyre", "Banu Haqim"],
])("%s", (name, clan) => {
  it(`lets each ${clan} choose to become Camarilla and asks nobody else`, () => {
    const t = start(name, (s) => {
      Object.assign(find(s, "W"), { clan, sect: "independent" });
      Object.assign(find(s, "M"), { clan: "Brujah", sect: "independent" });
    });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    carry(t);
    expect(t.engine.decision()!.seat).toBe("Bob");
    answer(t, ":camarilla");
    finish(t);
    expect(find(t.state, "W").sect).toBe("camarilla");
    expect(find(t.state, "M").sect).toBe("independent");
    expect(t.state.seats[0]!.permanents.map((p) => p.card.name)).toContain(name);
  });
  it("may be refused", () => {
    const t = start(name, (s) => { Object.assign(find(s, "W"), { clan, sect: "sabbat" }); });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    carry(t);
    answer(t, ":keep");
    expect(find(t.state, "W").sect).toBe("sabbat");
  });
});

describe("Confiscation", () => {
  it("hands a chosen equipment to a chosen vampire", () => {
    const bare = start("Confiscation");
    expect(plays(bare)).toEqual([]);
    const t = start("Confiscation", (s) => { find(s, "W").attached.push(card("g", ".44 Magnum", ["equipment"])); });
    call(t);
    expect(terms(t)).not.toContain("terms:g:W");
    carry(t, "terms:g:V1");
    expect(find(t.state, "V1").attached.map((p) => p.card.id)).toContain("g");
    expect(find(t.state, "W").attached).toEqual([]);
  });
});

describe("The Secret Must Be Kept", () => {
  const setup = (title: "magaji" | null) =>
    start("The Secret Must Be Kept", (s) => {
      Object.assign(find(s, "V1"), { sect: "laibon", title });
      find(s, "W").attached.push(card("r1", "Mr. Winthrop", ["retainer"]), card("r2", "Mr. Winthrop", ["retainer"]));
    });
  it("burns one retainer for 1 pool; only a magaji takes two, still for 1 pool", () => {
    const plain = setup(null);
    call(plain);
    expect(terms(plain)).not.toContain("terms:r1,r2");
    const t = setup("magaji");
    call(t);
    const before = t.state.seats[1]!.pool;
    carry(t, "terms:r1,r2");
    expect(find(t.state, "W").attached).toEqual([]);
    expect(t.state.seats[1]!.pool).toBe(before - 1);
  });
});

describe("Patsy", () => {
  const setup = (edge: string) =>
    start("Patsy", (s) => {
      s.edge = edge;
      Object.assign(find(s, "V1"), { sect: "anarch", title: "baron" });
      Object.assign(find(s, "W"), { sect: "camarilla", title: "prince" });
    });
  it("needs the Edge, then burns it to strip a title and 2 pool", () => {
    expect(plays(setup("Bob"))).toEqual([]);
    const t = setup("Alice");
    call(t);
    expect(terms(t)).toEqual(["terms:W"]);
    const before = t.state.seats[1]!.pool;
    carry(t);
    expect(find(t.state, "W").title).toBeNull();
    expect(t.state.edge).toBeNull();
    expect(t.state.seats[1]!.pool).toBe(before - 2);
  });
});

describe("The Peace of Khetamon", () => {
  it("returns a torpid vampire to the uncontrolled region with its blood", () => {
    expect(plays(start("The Peace of Khetamon"))).toEqual([]);
    const t = start("The Peace of Khetamon", (s) => { Object.assign(find(s, "W"), { inTorpor: true, blood: 2 }); });
    call(t);
    carry(t);
    expect(gone(t.state, "W")).toBe(true);
    const u = t.state.seats[1]!.uncontrolled.find((x) => x.card.id === "W")!;
    expect(u.counters).toBe(2);
    expect(u.card.inTorpor).toBe(false);
  });
});

describe("Seraph", () => {
  it("marks a Black Hand vampire above capacity 5 and feeds them", () => {
    const t = start("Seraph", (s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", blackHand: true, capacity: 5 });
      Object.assign(find(s, "W"), { sect: "sabbat", blackHand: true, capacity: 6, blood: 1 });
      Object.assign(find(s, "M"), { sect: "sabbat", capacity: 8 });
    });
    call(t);
    expect(terms(t)).toEqual(["terms:W"]);
    carry(t);
    expect(find(t.state, "W").blood).toBe(3);
    expect(find(t.state, "W").attached.some((p) => p.statics.grantsSeraph)).toBe(true);
  });
});

describe("Hand Intervention", () => {
  it("shrinks a hand until the sufferer burns the Edge", () => {
    const t = start("Hand Intervention", (s) => { Object.assign(find(s, "V1"), { sect: "sabbat", title: "bishop" }); });
    call(t);
    carry(t, "terms:Bob");
    finish(t);
    const held = t.state.seats[1]!.permanents.find((p) => p.card.name === "Hand Intervention")!;
    expect(held.statics.handSize).toBe(-1);
    const turn = (edge: string | null) => {
      t.state.edge = edge;
      Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "master", unlockDone: true, masterActionsLeft: 1 });
      return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    };
    expect(abilities(turn(null), "Hand Intervention")).toEqual([]);
    const b = turn("Bob");
    runTrace(b.engine, [["Bob", abilities(b, "Hand Intervention")[0]!]]);
    expect(b.state.seats[1]!.permanents.map((p) => p.card.name)).not.toContain("Hand Intervention");
    expect(b.state.edge).toBeNull();
  });
});
