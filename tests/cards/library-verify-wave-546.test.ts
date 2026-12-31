/**
 * Wave 546: Off Kilter, The Rising's rulings, Veil of Darkness's rulings,
 * Morgue Hunting Ground (docs/pool-gain-bar-design.md).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const find = (t: T, id: string) => t.state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!;
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, prefix: string): string | undefined {
  for (let i = 0; i < 40; i++) {
    const hit = ids(t).find((o) => o.startsWith(prefix));
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };
const perm = (id: string, name: string, statics: PermanentInPlay["statics"], tags = ["event", "gehenna"]): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics, tags });
const rising = () => perm("ri", "The Rising", { barsPoolGainOnOwnTurn: true });

/** Alice's minion phase, V1 a Samedi holding `hand`. */
function board(hand: string[], v1: Partial<MinionState> = {}, before: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.library = [1, 2, 3, 4].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(state.seats[0]!.minions[0]!, { clan: "Samedi", capacity: 8, blood: 6, ...v1 });
  before(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function playOffKilter(t: T) {
  const o = until(t, "play:Off Kilter:");
  expect(o, ids(t).join(" ")).toBeDefined();
  runTrace(t.engine, [["Alice", o!]]);
}
const BURN = "choice:Off Kilter:a0:edgeForPool:yes";

describe("Off Kilter (101316)", () => {
  it("is a +1 stealth action: gain 1 pool and get the Edge", () => {
    const t = board(["Off Kilter"]);
    playOffKilter(t);
    for (let i = 0; i < 5 && !t.state.frames.some((f) => f.kind === "action"); i++) passive(t);
    const action = t.state.frames.find((f) => f.kind === "action");
    expect(action?.kind === "action" && currentStealth(t.state, action.actionId)).toBe(1);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(11);
    expect(t.state.edge).toBe("Alice");
    expect(find(t, "V1").locked).toBe(true);
  });
  it("gets the Edge from another Methuselah, with no burn offered", () => {
    const t = board(["Off Kilter"], {}, (s) => { s.edge = "Bob"; });
    playOffKilter(t);
    settle(t);
    expect(t.state.edge).toBe("Alice");
    expect(t.state.seats[0]!.pool).toBe(11);
  });
  it("with the Edge, may burn it for 1 additional pool", () => {
    const t = board(["Off Kilter"], {}, (s) => { s.edge = "Alice"; });
    playOffKilter(t);
    expect(until(t, BURN), ids(t).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", BURN]]);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(12);
    expect(t.state.edge).toBeNull();
  });
  it("the burn is optional", () => {
    const t = board(["Off Kilter"], {}, (s) => { s.edge = "Alice"; });
    playOffKilter(t);
    expect(until(t, BURN)).toBeDefined();
    runTrace(t.engine, [["Alice", "pass"]]);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(11);
    expect(t.state.edge).toBe("Alice");
  });
  it("needs a Samedi", () => {
    const t = board(["Off Kilter"], { clan: "Ventrue" });
    expect(ids(t).some((o) => o.startsWith("play:Off Kilter:"))).toBe(false);
    expect(ids(t).some((o) => o.startsWith("bleed:V1"))).toBe(true);
  });
});

describe("The Rising (101640) rulings", () => {
  it("LSJ 20100207: Off Kilter's additional pool cannot be gained without a VP (the Edge burns first)", () => {
    const t = board(["Off Kilter"], {}, (s) => { s.edge = "Alice"; s.seats[2]!.permanents.push(rising()); });
    playOffKilter(t);
    expect(until(t, BURN)).toBeDefined();
    runTrace(t.engine, [["Alice", BURN]]);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(11); // the first pool, gained with the Edge
    expect(t.state.edge).toBeNull();
  });
  it("8216.101640 control: with a VP the additional pool lands; without the Edge the first one does not", () => {
    const withVp = board(["Off Kilter"], {}, (s) => {
      s.edge = "Alice"; s.seats[0]!.victoryPoints = 1; s.seats[2]!.permanents.push(rising());
    });
    playOffKilter(withVp);
    expect(until(withVp, BURN)).toBeDefined();
    runTrace(withVp.engine, [["Alice", BURN]]);
    settle(withVp);
    expect(withVp.state.seats[0]!.pool).toBe(12);
    const noEdge = board(["Off Kilter"], {}, (s) => { s.seats[2]!.permanents.push(rising()); });
    playOffKilter(noEdge);
    settle(noEdge);
    expect(noEdge.state.seats[0]!.pool).toBe(10);
    expect(noEdge.state.edge).toBe("Alice");
  });
  it("ANK 20181105: counters moved back from an uncontrolled vampire are a pool gain", () => {
    const run = (edge: boolean) => {
      const t = board([], {}, (s) => {
        Object.assign(s.frames[0]!, { phase: "influence", transfersLeft: 4 });
        s.seats[0]!.uncontrolled = [{ card: makeMinion("U", "Alice", { capacity: 8 }), counters: 2 }];
        s.seats[2]!.permanents.push(rising());
        if (edge) s.edge = "Alice";
      });
      const out = until(t, "inf:take:U");
      expect(out, ids(t).join(" ")).toBeDefined();
      runTrace(t.engine, [["Alice", out!]]);
      return t.state.seats[0]!;
    };
    const barred = run(false);
    expect(barred.uncontrolled[0]!.counters).toBe(1);
    expect(barred.pool).toBe(10);
    expect(run(true).pool).toBe(11);
  });
  it("ANK 20181105: counters coming back from a returned or unseen-burned vampire are a pool gain", () => {
    for (const type of ["UncontrolledReturnedToCrypt", "UnseenVampireBurned"] as const) {
      for (const [edge, pool] of [[null, 10], ["Alice", 12]] as const) {
        const t = board([], {}, (s) => {
          s.seats[0]!.uncontrolled = [{ card: makeMinion("U", "Alice"), counters: 2 }];
          s.seats[2]!.permanents.push(rising());
          s.edge = edge;
        });
        t.engine.emit(type === "UnseenVampireBurned"
          ? { type, seat: "Alice", minion: "U", from: "uncontrolled" }
          : { type, seat: "Alice", minion: "U" });
        expect(t.state.seats[0]!.uncontrolled).toHaveLength(0);
        expect(t.state.seats[0]!.pool, `${type} ${edge}`).toBe(pool);
      }
    }
  });
  it("LSJ 20100206-2: the pool of a bleed action (Kindred Spirits) is not gained without the Edge or a VP beforehand", () => {
    const run = (withRising: boolean) => {
      const t = board(["Kindred Spirits"], { disciplines: { dem: "basic" } }, (s) => {
        if (withRising) s.seats[2]!.permanents.push(rising());
      });
      const o = until(t, "play:Kindred Spirits:");
      expect(o, ids(t).join(" ")).toBeDefined();
      runTrace(t.engine, [["Alice", o!]]);
      settle(t);
      expect(t.state.edge).toBe("Alice"); // the bleed succeeded
      return t.state.seats[0]!.pool;
    };
    expect(run(false)).toBe(11);
    expect(run(true)).toBe(10);
  });
  // LSJ 20100210-2 (The unnamed gains after the Edge): the-unnamed-audit.test.ts
  // "takes the Edge before the pool gain when The Rising is in play".
  it("LSJ 20100208: ousting the prey, the predator takes the VP first and so gains the 6 pool", () => {
    const t = board([], {}, (s) => { s.seats[1]!.pool = 1; s.seats[2]!.permanents.push(rising()); });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    settle(t);
    expect(t.state.seats[1]!.ousted).toBe(true);
    expect(t.state.seats[0]!.victoryPoints).toBe(1);
    expect(t.state.seats[0]!.pool).toBe(16);
  });
  it("needs 2 other Gehenna events in play", () => {
    for (const [n, expected] of [[1, false], [2, true]] as const) {
      const t = board(["The Rising"], {}, (s) => {
        Object.assign(s.frames[0]!, { phase: "discard", discardActionsLeft: 1 });
        for (let i = 0; i < n; i++) s.seats[1]!.permanents.push(perm(`g${i}`, "Torpid Blood", {}));
      });
      expect(ids(t).some((o) => o.startsWith("play:The Rising:")), `${n}`).toBe(expected);
    }
  });
});

describe("Veil of Darkness (102095) rulings", () => {
  const veil = (hand: string[], v1: Partial<MinionState> = {}, bobHand: string[] = []) =>
    board(hand, { disciplines: { dom: "superior" }, ...v1 }, (s) => {
      s.seats[0]!.permanents.push(perm("vd", "Veil of Darkness", { veilOfDarkness: true }));
      s.seats[0]!.library.unshift({ id: "top", name: "Fortschritt Library" });
      s.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
    });
  it("LSJ 20090323: the cancelled action card counts as played, the vampire stays unlocked and may play it again", () => {
    const t = veil(["Scouting Mission", "Scouting Mission"]);
    const first = until(t, "play:Scouting Mission:")!;
    runTrace(t.engine, [["Alice", first]]);
    settle(t);
    expect(find(t, "V1").locked).toBe(false);
    expect(t.state.seats[0]!.ashHeap?.map((c) => c.name)).toContain("Scouting Mission");
    const again = until(t, "play:Scouting Mission:");
    expect(again, ids(t).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", again!]]);
    settle(t);
    expect(find(t, "V1").locked).toBe(true); // only the first is revealed against
  });
  it("LSJ 20050606: an ally playing a Discipline card as a vampire is not affected", () => {
    const ally = veil(["Scouting Mission"], { kind: "ally", playsAsVampire: true } as Partial<MinionState>);
    const o = until(ally, "play:Scouting Mission:");
    expect(o, ids(ally).join(" ")).toBeDefined();
    runTrace(ally.engine, [["Alice", o!]]);
    expect(ally.state.eventLog.some((e) => e.type === "LibraryTopRevealed")).toBe(false);
  });
  it("LSJ 20100728: the effect applies before anyone can play another cancel (Direct Intervention)", () => {
    const play = (withVeil: boolean) => {
      const t = veil(["Scouting Mission"], {}, ["Direct Intervention"]);
      if (!withVeil) t.state.seats[0]!.permanents = [];
      runTrace(t.engine, [["Alice", until(t, "play:Scouting Mission:")!]]);
      let offered = false;
      for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
        if (ids(t).some((x) => x.startsWith("play:Direct Intervention:"))) offered = true;
        passive(t);
      }
      return offered;
    };
    expect(play(false)).toBe(true);
    expect(play(true)).toBe(false);
  });
});

describe("Morgue Hunting Ground (101243)", () => {
  const master = (clan: string) => {
    const t = board(["Morgue Hunting Ground"], { clan }, (s) => {
      Object.assign(s.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    });
    return t;
  };
  it("needs a ready Giovanni and costs 2 pool", () => {
    expect(ids(master("Ventrue")).some((o) => o.startsWith("play:Morgue Hunting Ground:"))).toBe(false);
    const t = master("Giovanni");
    const o = ids(t).find((x) => x.startsWith("play:Morgue Hunting Ground:"));
    expect(o, ids(t).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(8);
    expect(t.state.seats[0]!.permanents.map((p) => p.card.name)).toContain("Morgue Hunting Ground");
  });
  it("is unique: not offered while its controller has a copy", () => {
    const t = board(["Morgue Hunting Ground"], { clan: "Giovanni" }, (s) => {
      Object.assign(s.frames[0]!, { phase: "master", masterActionsLeft: 1 });
      s.seats[0]!.permanents.push(perm("m0", "Morgue Hunting Ground", {}, ["location", "huntingGround"]));
    });
    expect(ids(t).some((o) => o.startsWith("play:Morgue Hunting Ground:"))).toBe(false);
  });
  it("feeds only its controller's ready vampires with room, in its controller's unlock phase", () => {
    const unlock = (seat: string, v1: Partial<MinionState>) => {
      const t = board([], v1, (s) => {
        Object.assign(s.frames[0]!, { seat, phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
        s.seats[0]!.permanents.push(perm("hg", "Morgue Hunting Ground", {}, ["location", "huntingGround"]));
      });
      const seen: string[] = [];
      for (let i = 0; i < 10; i++) {
        const dp = t.engine.decision();
        if (!dp || (t.state.frames[0] as { phase?: string }).phase !== "unlock") break;
        seen.push(...ids(t));
        passive(t);
      }
      return seen.filter((o) => o.startsWith("ability:Morgue Hunting Ground:hg:"));
    };
    expect(unlock("Alice", { blood: 2 })).toContain("ability:Morgue Hunting Ground:hg:V1");
    expect(unlock("Bob", { blood: 2 })).toEqual([]);
    expect(unlock("Alice", { blood: 8 })).toEqual([]);
    expect(unlock("Alice", { blood: 2, inTorpor: true })).toEqual([]);
  });
});
