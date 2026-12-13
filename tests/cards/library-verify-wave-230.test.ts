/**
 * Priority-card verification: Tension in the Ranks (101958), Constant
 * Revolution (100416), and Open War (101324).
 *
 * Tension ordering [LSJ 20090208-2] and incapacitated Imbued
 * [LSJ 20060409-2]; Constant Revolution's simultaneous, unreplaced discard
 * [LSJ 20090618] is asserted in unlock-tolls.test.ts. Open War's grant and
 * directedness rulings are pinned beside its master-phase-action fix.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
}

function inPlay(id: string, name: string, counters = 0): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [name],
    counters,
  };
}

function masterPhase(state: GameState, seat: string): void {
  const frame = state.frames.find((f) => f.kind === "turn");
  if (frame?.kind !== "turn") throw new Error("no turn frame");
  frame.seat = seat;
  frame.phase = "master";
  frame.masterActionsLeft = 1;
}

function resolveUnblocked(engine: VtesEngine, play: string): void {
  runTrace(engine, [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolve
  ]);
}

describe("Tension in the Ranks (101958)", () => {
  it("LSJ 20090208-2: the acting Methuselah orders simultaneous pool burns", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(inPlay("tr", "Tension in the Ranks"));
    // Two depleted allies burn in one settle sweep. The drain must not run
    // between those burns, or table order would replace the actor's choice.
    seatOf(state, "Bob").minions.push(makeAlly("BA", "Bob", 0));
    seatOf(state, "Carol").minions.push(makeAlly("CA", "Carol", 0));
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    const options = dp.options.filter((o) => o.id.includes(":leaveReadyDrainOrder:"));
    expect(dp.seat).toBe("Alice");
    expect(dp.window).toBe("choice");
    expect(options).toHaveLength(2);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(seatOf(state, "Carol").pool).toBe(10);
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "BA" || m.id === "CA")).toBe(false);

    const carolFirst = options.find((o) => o.id.endsWith(":tr:CA"));
    expect(carolFirst).toBeDefined();
    engine.choose(carolFirst!.id);
    expect(seatOf(state, "Carol").pool).toBe(9);
    expect(seatOf(state, "Bob").pool).toBe(9);
    expect(
      state.eventLog.filter((e) => e.type === "PoolBurned").map((e) => e.seat),
    ).toEqual(["Carol", "Bob"]);
    expect(state.pendingLeaveReadyDrains).toBeUndefined();
  });

  it("LSJ 20060409-2: an incapacitated Imbued is not a ready minion and pays nothing", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(inPlay("tr", "Tension in the Ranks"));
    seatOf(state, "Bob").minions.push(
      makeAlly("IMB", "Bob", 1, { imbued: true, incapacitated: true }),
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("IMB");
    engine.decision();
    expect(seatOf(state, "Bob").pool).toBe(10);

    // Positive control: burning a READY minion still charges its controller.
    const control = threeSeatGame();
    seatOf(control, "Alice").permanents.push(inPlay("tr", "Tension in the Ranks"));
    seatOf(control, "Bob").minions.push(makeAlly("READY", "Bob", 1, { imbued: true }));
    const controlEngine = new VtesEngine(control, testRegistry);
    controlEngine.burnMinion("READY");
    controlEngine.decision();
    expect(seatOf(control, "Bob").pool).toBe(9);
  });
});

describe("Constant Revolution (100416)", () => {
  it("is a +1 stealth Anarch action that enters play with one counter", () => {
    const state = threeSeatGame();
    find(state, "V1").sect = "anarch";
    seatOf(state, "Alice").hand.push({ id: "cr", name: "Constant Revolution" });
    const engine = new VtesEngine(state, testRegistry);
    resolveUnblocked(engine, "play:Constant Revolution:basic:V1");
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.id === "cr");
    expect(entry?.counters).toBe(1);
    expect(
      state.eventLog.some(
        (e) => e.type === "StealthModified" && e.source === "Constant Revolution" && e.delta === 1,
      ),
    ).toBe(true);
  });

  it("NEGATIVE SPACE: a non-Anarch cannot play it", () => {
    const state = threeSeatGame();
    find(state, "V1").sect = "camarilla";
    seatOf(state, "Alice").hand.push({ id: "cr", name: "Constant Revolution" });
    const engine = new VtesEngine(state, testRegistry);
    expect(
      engine.decision()!.options.some((o) => o.id.startsWith("play:Constant Revolution:")),
    ).toBe(false);
  });
});

describe("Open War (101324)", () => {
  function openWar(counters: number): GameState {
    const state = threeSeatGame();
    const entry = inPlay("ow", "Open War", counters);
    entry.controller = "Alice";
    seatOf(state, "Alice").permanents.push(entry);
    masterPhase(state, "Bob");
    return state;
  }

  it("funding consumes the funder's master phase action and cannot be repeated", () => {
    const state = openWar(0);
    const bob = seatOf(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    const fund = "ability:Open War:ow:fund:Bob";
    expect(engine.decision()!.options.some((o) => o.id === fund)).toBe(true);
    runTrace(engine, [["Bob", fund]]);
    const frame = state.frames.find((f) => f.kind === "turn");
    if (frame?.kind !== "turn") throw new Error("no turn frame");
    expect(frame.masterActionsLeft).toBe(0);
    expect(bob.pool).toBe(9);
    expect(seatOf(state, "Alice").permanents[0]!.counters).toBe(1);
    expect(engine.decision()!.options.some((o) => o.id === fund)).toBe(false);
  });

  it("another Methuselah can fund the fourth counter, but the controller gains 4", () => {
    const state = openWar(3);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Bob", "ability:Open War:ow:fund:Bob"]]);
    expect(seatOf(state, "Bob").pool).toBe(9);
    expect(seatOf(state, "Alice").pool).toBe(14);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "ow")).toBe(false);
  });

  it("LSJ 20100909: the rush and location burn are not cross-restrictive", () => {
    const state = threeSeatGame();
    const entry = inPlay("ow", "Open War");
    seatOf(state, "Alice").permanents.push(entry);
    find(state, "V1").sect = "anarch";
    seatOf(state, "Bob").permanents.push({
      ...inPlay("loc", "Alamut"),
      tags: ["location"],
    });
    const engine = new VtesEngine(state, testRegistry);
    const rush = "act:Open War:ow:rush:V1:W";
    const raze = "act:Open War:ow:raze:V1:loc";

    entry.grantedActionUses = [{ minion: "V1", key: "enterCombat" }];
    let ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).not.toContain(rush);
    expect(ids).toContain(raze);
    entry.grantedActionUses = [{ minion: "V1", key: "raze" }];
    ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain(rush);
    expect(ids).not.toContain(raze);
  });

  // LSJ 20090324: the same directed-at-the-card's-controller rule asserted
  // by the rulebook passage in this test's name.
  it("RBK who-may-attempt-to-block: a location burn is directed at its controller", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(inPlay("ow", "Open War"));
    find(state, "V1").sect = "anarch";
    seatOf(state, "Bob").permanents.push({
      ...inPlay("loc", "Alamut"),
      tags: ["location"],
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("act:Open War:ow:raze:V1:loc");
    const action = state.frames.find((f) => f.kind === "action");
    expect(action).toMatchObject({
      target: "Bob",
      targetPermanent: "loc",
      directed: true,
    });
  });
});

describe("Open War (101324) — who may play it", () => {
  it("LSJ 20080603 / LSJ 20050128: requiring a Baron also requires an Anarch", () => {
    const offered = (sect: "anarch" | "camarilla"): boolean => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { title: "baron", sect });
      seatOf(state, "Alice").hand.push({ id: "ow-hand", name: "Open War" });
      return new VtesEngine(state, testRegistry).decision()!.options.some((o) => o.id.startsWith("play:Open War"));
    };
    expect(offered("anarch")).toBe(true);
    expect(offered("camarilla")).toBe(false);
  });
});

// LSJ 20080604: not applicable as a separate action-requirement payoff —
// no card in the current pool reads a granted action's required sect
// (ActionFrame.grantRequires is deliberately clan-only by owner decision).
// Open War's Anarch-only actor filter has positive and negative scenario
// assertions in permanent-target-actions.test.ts.
