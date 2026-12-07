/**
 * Wave 180 — frenzy cancels see EVERY frenzy card, not only combat ones.
 * Bliss (100189), Tranquility (102008), Bollix (100232) and the [abo]
 * [REFLEX] cards ("Cancel a frenzy card played on this vampire as it is
 * played"). Frenzy (Master, out-of-turn) is no combat card, so the old
 * `isCombat` gate never offered a cancel against it.
 * Rulings: RBK cancel-a-card, LSJ 20051113 (reflex: a frenzy card that
 * targets/chooses the minion is played ON it), LSJ 20061207.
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
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const combat = (t: T) => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  if (!f || f.kind !== "combat") throw new Error("no combat");
  return f;
};

/** Alice's V1 bleeds, Bob's W blocks; Bob holds Frenzy (a Master, played
 *  out of turn). Alice's hand, Carol's hand: the cancels. Carol's N is the
 *  vampire outside the combat. */
function fight(aliceHand: string[], carolHand: string[], v1: Partial<MinionState> = {}, n: Partial<MinionState> = {},
  bobHand: string[] = ["Frenzy"]): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => ({ id: `${s.id}f${k}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = aliceHand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  state.seats[2]!.hand = carolHand.map((name, i) => ({ id: `c${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  Object.assign(find(state, "N"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...n });
  const t: T = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
/** Bob plays Frenzy on `target`; stop at the first as-played decision. */
function frenzyOn(target: string, aliceHand: string[], carolHand: string[],
  v1: Partial<MinionState> = {}, n: Partial<MinionState> = {}): T {
  const t = fight(aliceHand, carolHand, v1, n);
  take(t, (o) => o.startsWith(`play:Frenzy:-:${target}:`));
  return t;
}
const resolveWindow = (t: T) => {
  for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
};
/** Is `name` offered to anyone while the card is still being played? */
const offered = (t: T, name: string): boolean => {
  for (let i = 0; i < 12 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
    if (ids(t).some(card(name))) return true;
    passive(t);
  }
  return false;
};
const cancelWith = (t: T, name: string) => {
  take(t, card(name));
  resolveWindow(t);
};

describe("Bliss vs a Master frenzy card", () => {
  const both = { disciplines: { dom: "basic", pre: "basic" } } as Partial<MinionState>;
  it("is offered to an outside vampire and cancels Frenzy as it is played", () => {
    const t = frenzyOn("V1", [], ["Bliss"], {}, both);
    cancelWith(t, "Bliss:basic");
    // Frenzy would have barred V1's equipment and ending presses this round.
    expect(combat(t).equipmentBarRound?.acting).toBeFalsy();
    expect(combat(t).frenzyEndBarRound?.acting).toBeFalsy();
  });
  it("lets Frenzy resolve when nobody cancels it (control)", () => {
    const t = frenzyOn("V1", [], ["Bliss"], {}, both);
    resolveWindow(t);
    expect(combat(t).equipmentBarRound?.acting).toBe(true);
  });
  it("is not offered without both disciplines", () => {
    const t = frenzyOn("V1", [], ["Bliss"], {}, { disciplines: { dom: "basic" } });
    expect(offered(t, "Bliss")).toBe(false);
  });
});

describe("Tranquility vs a Master frenzy card", () => {
  it("is offered to an outside [dom] vampire and cancels Frenzy", () => {
    const t = frenzyOn("V1", [], ["Tranquility"], {}, { disciplines: { dom: "basic" } });
    cancelWith(t, "Tranquility:basic");
    expect(combat(t).equipmentBarRound?.acting).toBeFalsy();
  });
  it("superior: the TARGET of the cancelled Master frenzy gets the ending-only press", () => {
    const t = frenzyOn("V1", [], ["Tranquility"], {}, { disciplines: { dom: "superior" } });
    cancelWith(t, "Tranquility:superior");
    expect(combat(t).pressesEndOnlyRound?.acting).toBe(1);
    expect(combat(t).pressesEndOnlyRound?.opposing ?? 0).toBe(0);
  });
  it("is not offered without [dom]", () => {
    const t = frenzyOn("V1", [], ["Tranquility"], {}, {});
    expect(offered(t, "Tranquility")).toBe(false);
  });
});

describe("[abo] REFLEX — Taming the Beast vs a Master frenzy card", () => {
  const abo = { disciplines: { abo: "basic" } } as Partial<MinionState>;
  it("is offered to the vampire the Master frenzy is played ON, and cancels it", () => {
    const t = frenzyOn("V1", ["Taming the Beast"], [], abo);
    cancelWith(t, "Taming the Beast");
    expect(combat(t).equipmentBarRound?.acting).toBeFalsy();
  });
  it("is NOT offered when the frenzy is played on the other combatant", () => {
    const t = frenzyOn("W", ["Taming the Beast"], [], abo);
    expect(offered(t, "Taming the Beast")).toBe(false);
  });
  it("is NOT offered without [abo]", () => {
    const t = frenzyOn("V1", ["Taming the Beast"], [], {});
    expect(offered(t, "Taming the Beast")).toBe(false);
  });
});

describe("Bollix vs a Master frenzy card [ANK 20260424]", () => {
  it("cannot cancel Frenzy: a Master is not played by the opposing minion", () => {
    const state = fight(["Bollix"], [], { disciplines: { pre: "basic" }, sect: "anarch" } as Partial<MinionState>);
    take(state, (o) => o.startsWith("play:Frenzy:-:V1:"));
    expect(offered(state, "Bollix")).toBe(false);
  });
});
