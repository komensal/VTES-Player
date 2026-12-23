/**
 * Clandestine Contract (100355), docs/clandestine-contract-design.md.
 * "+1 stealth action. Contract. Requires an Assamite with capacity 5 or
 * more. Ⓓ Enter combat with a minion and put this card on the target
 * minion. This Assamite is chosen for this contract. This Assamite can
 * enter combat with the attached minion as a +1 stealth Ⓓ action."
 *
 * ANK 20220910: the action that puts the card in play and the one once it
 * is in play are different actions. LSJ 20080604 (G00138): the granted
 * action counts as one requiring an Assamite.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const played = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("play:Clandestine Contract"));

interface Opts { actor?: Partial<MinionState>; pool?: number; }
function game(o: Opts = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Banu Haqim", capacity: 5, blood: 5, ...o.actor });
  if (o.pool !== undefined) state.seats[0]!.pool = o.pool;
  state.seats[0]!.hand.push({ id: "cc", name: "Clandestine Contract" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Pass until combat finishes / the action frame is gone, ending combat. */
function settle(engine: VtesEngine, state: GameState, pick?: (dp: NonNullable<ReturnType<VtesEngine["decision"]>>) => string | undefined): void {
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp || !state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "blockAttempt")) return;
    const id = pick?.(dp) ??
      (dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!).id;
    runTrace(engine, [[dp.seat, id]]);
  }
}
const lastAction = (state: GameState): string => {
  const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced") as { actionId: string } | undefined;
  if (!ev) throw new Error("no action announced");
  return ev.actionId;
};
/** Pass until the played card's action has been announced. */
function toAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, "pass"]]);
  }
}
const cc = (state: GameState) => find(state, "W").attached.find((a) => a.card.name === "Clandestine Contract");

describe("Clandestine Contract (100355)", () => {
  it("requires an Assamite with capacity 5 or more (positive control + clan + capacity)", () => {
    expect(played(game().engine).length).toBeGreaterThan(0);
    expect(played(game({ actor: { clan: "Brujah" } }).engine)).toEqual([]);
    expect(played(game({ actor: { capacity: 4 } }).engine)).toEqual([]);
  });

  it("pays its 1 pool when it resolves (p. 27), not at announcement", () => {
    const { state, engine } = game({ pool: 6 });
    runTrace(engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
    expect(state.seats[0]!.pool).toBe(6);
    for (let i = 0; i < 60 && !cc(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(state.seats[0]!.pool).toBe(5);
  });

  it("unblocked: enters combat with the target and the card lands on it, controlled by the player", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
    let sawCombat = false;
    for (let i = 0; i < 60 && !cc(state); i++) {
      if (state.frames.some((f) => f.kind === "combat")) sawCombat = true;
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(cc(state)).toBeDefined();
    expect(sawCombat || state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "cc")).toBeFalsy();
  });
});

/** Alice plays it on W and everything passes until the card is on W. */
function attached(o: Opts = {}): { state: GameState; engine: VtesEngine } {
  const g = game(o);
  runTrace(g.engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
  for (let i = 0; i < 60 && !cc(g.state); i++) {
    const dp = g.engine.decision();
    if (!dp) break;
    runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
  }
  for (let i = 0; i < 40 && g.state.frames.some((f) => f.kind === "combat" || f.kind === "action"); i++) {
    const dp = g.engine.decision()!;
    runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!).id]]);
  }
  return g;
}
const granted = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("act:Clandestine Contract"));

describe("Clandestine Contract — the card in play", () => {
  it("'this Assamite is chosen': the acting vampire is recorded on the card", () => {
    const { state } = attached();
    expect((cc(state) as unknown as { chosen?: string }).chosen).toBe("V1");
  });

  it("ANK 20220910: after unlocking, the chosen Assamite may take the granted action the same turn", () => {
    const { state, engine } = attached();
    expect(granted(engine)).toEqual([]); // still locked: the first action locked him
    find(state, "V1").locked = false;
    expect(granted(engine)).toEqual(["act:Clandestine Contract:cc:rush:V1:W"]);
  });

  it("only the chosen Assamite may use it: another Assamite of the same player is not offered it", () => {
    const g = game();
    g.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Banu Haqim", capacity: 5, blood: 5 }));
    runTrace(g.engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
    for (let i = 0; i < 60 && !cc(g.state); i++) {
      const dp = g.engine.decision()!;
      runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    for (let i = 0; i < 40 && g.state.frames.some((f) => f.kind === "combat" || f.kind === "action"); i++) {
      const dp = g.engine.decision()!;
      runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!).id]]);
    }
    find(g.state, "V1").locked = false;
    expect(granted(g.engine)).toEqual(["act:Clandestine Contract:cc:rush:V1:W"]);
    // control: V2 unlocked and ready, yet not offered it
    expect(find(g.state, "V2").locked).toBe(false);
  });

  it("LSJ 20080604: the granted action requires an Assamite — a chosen vampire no longer Banu Haqim is not offered it", () => {
    const { state, engine } = attached();
    find(state, "V1").locked = false;
    expect(granted(engine).length).toBe(1);
    find(state, "V1").clan = "Brujah";
    expect(granted(engine)).toEqual([]);
  });

  it("the granted action targets only the attached minion", () => {
    const { state, engine } = attached();
    find(state, "V1").locked = false;
    expect(granted(engine).every((i) => i.endsWith(":W"))).toBe(true);
  });

  it("the granted action is +1 stealth, the card's first action +1 stealth too", () => {
    const first = game();
    runTrace(first.engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
    toAction(first.engine, first.state);
    expect(currentStealth(first.state, lastAction(first.state))).toBe(1);
    const { state, engine } = attached();
    find(state, "V1").locked = false;
    runTrace(engine, [["Alice", "act:Clandestine Contract:cc:rush:V1:W"]]);
    toAction(engine, state);
    expect(currentStealth(state, lastAction(state))).toBe(1);
  });

  it("blocked: the card is not put in play and its pool cost is not paid (p. 27)", () => {
    const g = game({ pool: 6 });
    find(g.state, "W").attached.push({ card: { id: "sb", name: "Sport Bike" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] } as never);
    runTrace(g.engine, [["Alice", "play:Clandestine Contract:basic:V1:W:cc"]]);
    for (let i = 0; i < 40; i++) {
      const dp = g.engine.decision()!;
      const block = dp.options.find((o) => o.id === "block:W");
      if (block) { runTrace(g.engine, [[dp.seat, block.id]]); break; }
      runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    for (let i = 0; i < 40 && g.state.frames.some((f) => f.kind === "combat" || f.kind === "action" || f.kind === "blockAttempt"); i++) {
      const dp = g.engine.decision()!;
      runTrace(g.engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!).id]]);
    }
    expect(cc(g.state)).toBeUndefined();
    expect(g.state.seats[0]!.pool).toBe(6);
  });

  it("the directed action's attached card keeps its player as controller (p. 16)", () => {
    const { state } = attached();
    expect((cc(state) as unknown as { controller?: string }).controller).toBe("Alice");
  });
});
