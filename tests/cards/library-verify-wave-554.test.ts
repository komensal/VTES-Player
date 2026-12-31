/**
 * Verification wave 554 — the decided hard cases: Heidelberg Castle between
 * two actions of another turn (7694.100908, docs/between-actions-design.md),
 * and the printed hand-size abilities of Benjamin Rose (200190), Dancin'
 * Dana ADV (200314, 8749), Nahir (201030, 8909, 8910) and Nitidas (201061).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth, handSizeOf } from "../../src/engine/index.ts";
import { cryptSpecs } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const HC = "Heidelberg Castle, Germany";

function perm(id: string, name: string, controller: SeatId): PermanentInPlay {
  return { card: { id, name }, controller, locked: false, tags: ["location"], statics: {} } as PermanentInPlay;
}

function setup(holder: SeatId, mutate: (s: GameState) => void = () => {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const seat = state.seats.find((s) => s.id === holder)!;
  seat.permanents.push(perm("hc", HC, holder));
  seat.minions.push(makeMinion("H2", holder, { blood: 1 }));
  mutate(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const ids = (engine: VtesEngine): string[] => engine.decision()!.options.map((o) => o.id);
const offersHc = (engine: VtesEngine): boolean => ids(engine).some((i) => i.includes(HC));

/** Alice bleeds, everyone declines, until a turn-level decision returns.
 *  Returns whether Heidelberg was offered while the action was running. */
function bleedThrough(engine: VtesEngine): boolean {
  engine.choose("bleed:V1");
  let during = false;
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision()!;
    if (dp.window.startsWith("turn.")) return during;
    during ||= offersHc(engine);
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0])!.id);
  }
  throw new Error("action never ended");
}

describe("7694.100908 [ANK 20210608]: Heidelberg Castle between two actions of another turn", () => {
  it("offers its controller a use after the other Methuselah's action, never before or during it", () => {
    const { state, engine } = setup("Carol");
    expect(engine.decision()!.seat).toBe("Alice");
    expect(offersHc(engine)).toBe(false);
    expect(bleedThrough(engine)).toBe(false);
    const dp = engine.decision()!;
    expect([dp.seat, dp.window]).toEqual(["Carol", "turn.betweenActions"]);
    const use = ids(engine).find((i) => i.includes(HC))!;
    engine.choose(use);
    const before = state.seats[2]!.minions.find((m) => m.id === "H2")!.blood;
    const move = ids(engine).find((i) => i.includes(":blood:H2:"))!;
    engine.choose(move);
    expect(state.seats[2]!.minions.find((m) => m.id === "H2")!.blood).toBe(before - 1);
    engine.choose(ids(engine).find((i) => i.endsWith(":done"))!);
    // Locked now: the active Methuselah's menu is back.
    const after = engine.decision()!;
    expect([after.seat, after.window]).toEqual(["Alice", "turn.minion"]);
    expect(state.seats[2]!.permanents[0]!.locked).toBe(true);
  });

  it("may be declined, and is asked once per action", () => {
    const { engine } = setup("Carol");
    bleedThrough(engine);
    engine.choose("pass");
    const dp = engine.decision()!;
    expect([dp.seat, dp.window]).toEqual(["Alice", "turn.minion"]);
  });

  it("no decision when it is locked", () => {
    const { engine } = setup("Carol", (s) => { s.seats[2]!.permanents[0]!.locked = true; });
    bleedThrough(engine);
    expect(engine.decision()!.seat).toBe("Alice");
  });

  it("no decision with only one ready vampire", () => {
    const { engine } = setup("Carol", (s) => { s.seats[2]!.minions.find((m) => m.id === "H2")!.inTorpor = true; });
    bleedThrough(engine);
    expect(engine.decision()!.window).toBe("turn.minion");
  });

  it("an active Methuselah ousted during the action does not hang the engine", () => {
    const { engine } = setup("Carol", (s) => {
      s.seats[0]!.ousted = true;
      (s.frames[0] as { betweenDue?: boolean }).betweenDue = true;
    });
    expect(engine.decision()?.window).not.toBe("turn.betweenActions");
  });

  it("on its controller's own turn it is an ordinary minion-phase ability", () => {
    const { engine } = setup("Alice");
    bleedThrough(engine);
    const dp = engine.decision()!;
    expect([dp.seat, dp.window]).toEqual(["Alice", "turn.minion"]);
    expect(offersHc(engine)).toBe(true);
  });
});

/** V1 (Alice) is the named vampire, with its self-entry as the game builds it. */
function vamp(name: string, mutate: (s: GameState) => void = () => {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const seat = state.seats[0]!;
  const v = seat.minions[0]!;
  v.name = name;
  v.blood = 4;
  const spec = cryptSpecs.find((c) => c.name === name)!;
  v.attached.push({ card: { id: v.id, name }, controller: "Alice", locked: false, tags: [],
    usedThisPhase: false, statics: spec.permanent!.statics } as unknown as PermanentInPlay);
  seat.library = Array.from({ length: 12 }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
  seat.hand = Array.from({ length: 7 }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }));
  mutate(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const self = (state: GameState): PermanentInPlay => state.seats[0]!.minions[0]!.attached[0]!;
const hand = (state: GameState): number => handSizeOf(state, "Alice");
const inPhase = (phase: "master" | "minion") => (state: GameState): void => {
  const tf = state.frames[0];
  if (tf?.kind !== "turn") throw new Error("no turn frame");
  tf.phase = phase;
  tf.masterActionsLeft = 1;
};
const pick = (engine: VtesEngine, part: string): void => {
  const id = ids(engine).find((i) => i.includes(part));
  if (!id) throw new Error(`no option ${part}: ${ids(engine).join(",")}`);
  engine.choose(id);
};
const passOn = (engine: VtesEngine): void => {
  const dp = engine.decision()!;
  engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0])!.id);
};

describe("6219.200190 Benjamin Rose", () => {
  const act = "act:Benjamin Rose (G5)";
  const run = (vote: boolean): GameState => {
    const { state, engine } = vamp("Benjamin Rose (G5)", (s) => {
      s.seats[0]!.minions[0]!.title = "prince";
    });
    pick(engine, act);
    const action = state.frames.find((f) => f.kind === "action");
    expect(action?.kind === "action" && currentStealth(state, action.actionId)).toBe(1);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (dp.window === "turn.minion") return state;
      const yes = vote && dp.seat === "Alice" ? dp.options.find((o) => o.id.endsWith(":for")) : undefined;
      if (yes) engine.choose(yes.id);
      else passOn(engine);
    }
    throw new Error("referendum never ended");
  };

  it("a passed referendum gives +1 hand size for the rest of the game and draws up", () => {
    const state = run(true);
    expect(hand(state)).toBe(8);
    expect(state.seats[0]!.hand).toHaveLength(8);
  });

  it("a failed referendum gives nothing, and it is one political action a turn", () => {
    const state = run(false);
    expect(hand(state)).toBe(7);
    state.seats[0]!.minions[0]!.locked = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith(act))).toBe(false);
  });

  it("not offered to a locked vampire", () => {
    const { engine } = vamp("Benjamin Rose (G5)", (s) => { s.seats[0]!.minions[0]!.locked = true; });
    expect(ids(engine).some((i) => i.startsWith(act))).toBe(false);
  });

  it("is not a stealth static: his other actions have none", () => {
    expect(cryptSpecs.find((c) => c.name === "Benjamin Rose (G5)")!.permanent!.statics).toEqual({});
  });
});

describe("7111.201061 Nitidas", () => {
  const ab = "ability:Nitidas (G6)";

  it("lock for +1 hand size until the end of the turn", () => {
    const { state, engine } = vamp("Nitidas (G6)");
    expect(hand(state)).toBe(7);
    pick(engine, ab);
    expect(state.seats[0]!.minions[0]!.locked).toBe(true);
    expect(hand(state)).toBe(8);
    expect(state.seats[0]!.hand).toHaveLength(8);
    expect(ids(engine).some((i) => i.startsWith(ab))).toBe(false);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Bob" && dp.window === "turn.unlock") break;
      const tf = state.frames[0];
      if (tf?.kind === "turn" && tf.seat !== "Alice") break;
      const end = dp.options.find((o) => o.id === "end" || o.id === "pass" || o.id.startsWith("discard:"));
      engine.choose((end ?? dp.options[0])!.id);
    }
    expect(hand(state)).toBe(7);
  });

  it("LSJ 20011022: usable in torpor", () => {
    const { engine } = vamp("Nitidas (G6)", (s) => { s.seats[0]!.minions[0]!.inTorpor = true; });
    expect(ids(engine).some((i) => i.startsWith(ab))).toBe(true);
  });

  it("not offered when already locked", () => {
    const { engine } = vamp("Nitidas (G6)", (s) => { s.seats[0]!.minions[0]!.locked = true; });
    expect(ids(engine).some((i) => i.startsWith(ab))).toBe(false);
  });
});

describe("7078.201030 Nahir", () => {
  const ab = "ability:Nahir (G3)";
  const offered = (engine: VtesEngine): boolean => ids(engine).some((i) => i.startsWith(ab));

  it("a master phase action and 1 pool buy a research counter, each +1 hand size", () => {
    const { state, engine } = vamp("Nahir (G3)", inPhase("master"));
    expect(hand(state)).toBe(7);
    pick(engine, ab);
    expect(state.seats[0]!.pool).toBe(9);
    expect(self(state).counters).toBe(1);
    expect(hand(state)).toBe(8);
    expect(state.seats[0]!.hand).toHaveLength(8);
    const tf = state.frames[0];
    expect(tf?.kind === "turn" && tf.masterActionsLeft).toBe(0);
  });

  it("8910.201030 [ANK 20191218]: again with a second master phase action, not without one", () => {
    const { state, engine } = vamp("Nahir (G3)", inPhase("master"));
    (state.frames[0] as { masterActionsLeft: number }).masterActionsLeft = 2;
    pick(engine, ab);
    pick(engine, ab);
    expect(self(state).counters).toBe(2);
    expect(hand(state)).toBe(9);
    expect(offered(engine)).toBe(false);
  });

  it("8909.201030 [ANK 20191218]: the hand size stays in torpor, but the ability needs her ready", () => {
    const { state, engine } = vamp("Nahir (G3)", (s) => {
      inPhase("master")(s);
      s.seats[0]!.minions[0]!.inTorpor = true;
      s.seats[0]!.minions[0]!.attached[0]!.counters = 2;
    });
    expect(hand(state)).toBe(9);
    expect(offered(engine)).toBe(false);
  });

  it("never spends the last pool, and keeps +1 bleed", () => {
    const { engine } = vamp("Nahir (G3)", (s) => { inPhase("master")(s); s.seats[0]!.pool = 1; });
    expect(offered(engine)).toBe(false);
    expect(cryptSpecs.find((c) => c.name === "Nahir (G3)")!.permanent!.statics.bleed).toBe(1);
  });
});

describe("6347.200314 Dancin' Dana ADV", () => {
  const combat = (merged: boolean): { during: number; held: number; state: GameState; engine: VtesEngine } => {
    const { state, engine } = vamp("Dancin' Dana (G1 ADV)", (s) => { s.seats[0]!.minions[0]!.merged = merged; });
    expect(hand(state)).toBe(7);
    engine.choose("bleed:V1");
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (state.frames.some((f) => f.kind === "combat")) {
        return { during: hand(state), held: state.seats[0]!.hand.length, state, engine };
      }
      const block = dp.options.find((o) => o.id === "block:W");
      if (block) engine.choose(block.id);
      else passOn(engine);
    }
    throw new Error("no combat");
  };

  it("[MERGED] +1 hand size while in combat, discarding down afterwards", () => {
    const { during, held, state, engine } = combat(true);
    expect([during, held]).toEqual([8, 8]);
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "combat"); i++) passOn(engine);
    expect(hand(state)).toBe(7);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("choice:"))).toBe(true);
  });

  it("nothing for the advanced card unmerged", () => {
    const { during, held } = combat(false);
    expect([during, held]).toEqual([7, 7]);
  });

  const merge = (baseId: number, incomingId: number): string | null => {
    const state = threeSeatGame();
    const real = (cardId: number, id: string): MinionState => {
      const c = importCryptCard(cardId);
      return makeMinion(id, "Alice", { name: c.name, sect: c.sect, capacity: c.capacity, clan: c.clan });
    };
    state.seats[0]!.minions[0] = real(baseId, "V1");
    const incoming = real(incomingId, "adv");
    incoming.inUncontrolledRegion = true;
    state.seats[0]!.uncontrolled.push({ card: incoming, counters: 0 });
    const tf = state.frames[0];
    if (tf?.kind !== "turn") throw new Error("no turn frame");
    tf.phase = "influence";
    tf.transfersLeft = 4;
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("inf:merge:V1:adv");
    return state.seats[0]!.minions[0]!.sect;
  };

  it("8749.200314 [ANK 20180524]: merging the advanced card onto the base one changes sect to Anarch", () => {
    expect(importCryptCard(200313).sect).toBe("camarilla");
    expect(merge(200313, 200314)).toBe("anarch");
  });

  it("8749.200314: with the advanced card already in play, a base merge leaves it Anarch", () => {
    expect(merge(200314, 200313)).toBe("anarch");
  });
});
