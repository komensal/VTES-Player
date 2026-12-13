/** Rulebook p. 20: a minion cannot perform each action via the same copy of
 *  a card in play more than once each turn, even if they unlock
 *  (docs/once-per-turn-actions-design.md). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const settle = (t: T) => {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) {
    const dp = t.engine.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(t.engine, [[dp.seat, o.id]]);
  }
};

/** Alice's minion phase, with V1 and V2 both ready vampires of hers. */
function board(card: string, copies = 1): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6 });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 8, blood: 6 }));
  const engine = new VtesEngine(state, testRegistry);
  for (let n = 1; n <= copies; n++) {
    engine.putPermanentInPlay({
      card: { id: `c${n}`, name: card }, seat: "Alice", attachTo: null,
      statics: testRegistry[card]!.permanentStatics ?? {}, tags: testRegistry[card]!.permanentTags ?? [],
    });
  }
  return { state, engine };
}
function act(t: T, prefix: string): void {
  const o = ids(t).find((x) => x.startsWith(prefix));
  expect(o, ids(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", o!]]);
  settle(t);
}
/** Unlock V1 again in the same turn. */
function unlockV1(t: T): void {
  find(t.state, "V1").locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
}
const offered = (t: T, prefix: string, suffix = "") => ids(t).some((x) => x.startsWith(prefix) && x.endsWith(suffix));

describe("once per turn per copy: Guide and Mentor", () => {
  const guide = "act:Guide and Mentor:";

  it("is closed to the vampire that used it, even once unlocked; open to another", () => {
    const t = board("Guide and Mentor");
    act(t, `${guide}c1:guide:V1`);
    unlockV1(t);
    expect(offered(t, guide, ":V1")).toBe(false);
    expect(offered(t, guide, ":V2")).toBe(true);
  });

  it("a second copy in play is a different copy", () => {
    const t = board("Guide and Mentor", 2);
    act(t, `${guide}c1:guide:V1`);
    unlockV1(t);
    expect(offered(t, `${guide}c1:`, ":V1")).toBe(false);
    expect(offered(t, `${guide}c2:`, ":V1")).toBe(true);
  });

  it("counts at announcement: a blocked action is spent too", () => {
    const t = board("Guide and Mentor");
    runTrace(t.engine, [["Alice", `${guide}c1:guide:V1`]]);
    for (let i = 0; i < 20 && !ids(t).includes("block:W"); i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    expect(ids(t)).toContain("block:W");
    runTrace(t.engine, [[t.engine.decision()!.seat, "block:W"]]);
    settle(t);
    unlockV1(t);
    expect(offered(t, guide, ":V1")).toBe(false);
  });

  it("opens again in the next turn", () => {
    const t = board("Guide and Mentor");
    act(t, `${guide}c1:guide:V1`);
    (t.engine as any).emit({ type: "TurnBegan", seat: "Alice", turnNumber: 2 });
    unlockV1(t);
    expect(offered(t, guide, ":V1")).toBe(true);
  });
});

describe("once per turn per copy: other grants that never asked", () => {
  it("Rise of the Nephtali: a blocked vampire cannot try again", () => {
    const t = board("Rise of the Nephtali");
    find(t.state, "V1").sect = "independent";
    t.engine = new VtesEngine(t.state, testRegistry);
    runTrace(t.engine, [["Alice", "act:Rise of the Nephtali:c1:V1"]]);
    for (let i = 0; i < 20 && !ids(t).includes("block:W"); i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    runTrace(t.engine, [[t.engine.decision()!.seat, "block:W"]]);
    settle(t);
    expect(find(t.state, "V1").title).toBeNull();
    unlockV1(t);
    expect(offered(t, "act:Rise of the Nephtali:", ":V1")).toBe(false);
  });
});

describe("once per turn per copy: two actions of one copy are two actions", () => {
  const gate = "act:The Gate of Acheron:";
  const withGate = () => {
    const t = board("The Gate of Acheron");
    Object.assign(find(t.state, "V1"), { clan: "Hecata" });
    t.engine = new VtesEngine(t.state, testRegistry);
    return t;
  };

  it("adding a counter does not spend the burn action, and is itself spent", () => {
    const t = withGate();
    const both = ids(t).filter((x) => x.startsWith(gate) && x.includes("V1"));
    const counter = both.find((x) => x.includes(":counter:"));
    const burn = both.find((x) => !x.includes(":counter:"));
    expect(counter, both.join(" ")).toBeDefined();
    expect(burn, both.join(" ")).toBeDefined();
    act(t, counter!);
    unlockV1(t);
    expect(ids(t)).not.toContain(counter);
    expect(ids(t)).toContain(burn);
  });
});

describe("once per turn per copy: cards on uncontrolled minions", () => {
  it("their record is cleared when a turn begins", () => {
    const t = board("Guide and Mentor");
    const entry = {
      card: { id: "u1", name: "Guide and Mentor" }, locked: false, usedThisPhase: false, statics: {}, tags: [],
      performedActions: [{ minion: "V1", key: "" }],
      grantedActionUses: [{ minion: "V1", key: "x" }],
    } as PermanentInPlay;
    t.state.seats[0]!.uncontrolled.push({ card: { ...makeMinion("U", "Alice"), attached: [entry] }, counters: 0 });
    (t.engine as any).emit({ type: "TurnBegan", seat: "Alice", turnNumber: 2 });
    expect(entry.performedActions).toEqual([]);
    expect(entry.grantedActionUses).toEqual([]);
  });
});
