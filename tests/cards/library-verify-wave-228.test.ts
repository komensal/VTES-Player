/**
 * Fame (100698) and [LSJ 20110121]: the acting Methuselah orders mandatory
 * unlock effects with their other unlock effects, cannot pass them, and
 * finishes them before another Methuselah receives an unlock window.
 */

import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function entry(id: string, name: string, controller?: string): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [name],
    ...(controller ? { controller } : {}),
  };
}

function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
}

function minion(state: GameState, id: string) {
  const found = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!found) throw new Error(`no minion ${id}`);
  return found;
}

/** Bob's unlock phase, with Alice's Fame on his vampire M in torpor. */
function famedUnlock(): GameState {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn frame");
  Object.assign(turn, {
    seat: "Bob",
    phase: "unlock",
    unlockDone: false,
    edgeDone: true,
    unlockAbilitiesDone: false,
    unlockOthersDone: [],
  });
  minion(state, "M").inTorpor = true;
  minion(state, "M").attached.push(entry("fa", "Fame", "Alice"));
  return state;
}

function pendingIds(engine: VtesEngine): string[] {
  return engine.decision()!.options
    .filter((o) => o.id.startsWith("unlockEffect:"))
    .map((o) => o.id);
}

describe("Fame (100698) — unlock-effect sequencing", () => {
  it("LSJ 20110121: orders Vessel, Fame and a Hunting Ground across a save/load", () => {
    const state = famedUnlock();
    const vesselBearer = minion(state, "W");
    vesselBearer.blood = 1;
    vesselBearer.attached.push(entry("ve", "Vessel"));
    seatOf(state, "Bob").permanents.push(entry("hg", "Academic Hunting Ground"));

    const original = new VtesEngine(state, testRegistry);
    const first = original.decision()!;
    expect(first.seat).toBe("Bob");
    expect(pendingIds(original)).toEqual(["unlockEffect:fa:unlockDrain"]);
    expect(first.options.some((o) => o.id === "ability:Vessel:ve:toPool")).toBe(true);
    expect(first.options.some((o) => o.id === "ability:Academic Hunting Ground:hg:gain:W")).toBe(true);
    expect(first.options.some((o) => o.id === "pass")).toBe(false);

    // The pending descriptor is plain serializable state, not a closure.
    const restored = JSON.parse(JSON.stringify(state)) as GameState;
    const engine = new VtesEngine(restored, testRegistry);
    expect(pendingIds(engine)).toEqual(["unlockEffect:fa:unlockDrain"]);

    // This is the ordering in the ruling's example: take blood with Vessel,
    // handle the mandatory payment while empty, then use the Hunting Ground.
    engine.choose("ability:Vessel:ve:toPool");
    expect(seatOf(restored, "Bob").pool).toBe(11);
    expect(minion(restored, "W").blood).toBe(0);
    expect(engine.decision()!.options.some((o) => o.id === "pass")).toBe(false);

    engine.choose("unlockEffect:fa:unlockDrain");
    expect(seatOf(restored, "Bob").pool).toBe(10);
    const afterFame = engine.decision()!;
    expect(afterFame.seat).toBe("Bob");
    expect(afterFame.options.some((o) => o.id === "pass")).toBe(true);
    engine.choose("ability:Academic Hunting Ground:hg:gain:W");
    expect(minion(restored, "W").blood).toBe(1);

    const relevant = restored.eventLog.filter((e) =>
      (e.type === "BloodBurned" && e.minion === "W") ||
      (e.type === "PoolGained" && e.seat === "Bob") ||
      (e.type === "PoolBurned" && e.seat === "Bob") ||
      (e.type === "BloodGained" && e.minion === "W"));
    expect(relevant.map((e) => e.type)).toEqual([
      "BloodBurned", // Vessel: W to pool
      "PoolGained",
      "PoolBurned", // Fame, before the other seats' windows
      "BloodGained", // Hunting Ground
    ]);
  });

  it("LSJ 20110121: acting Methuselah orders two mandatory unlock effects in either order", () => {
    for (const order of [["ad", "fa"], ["fa", "ad"]] as const) {
      const state = famedUnlock();
      // Alice's Augury charges her prey Bob for both of his vampires in
      // torpor. Its 2-pool event is distinguishable from Fame's 1-pool one.
      minion(state, "W").inTorpor = true;
      seatOf(state, "Alice").permanents.push(entry("ad", "Augury of Doom"));
      const engine = new VtesEngine(state, testRegistry);

      const dp = engine.decision()!;
      expect(dp.seat).toBe("Bob");
      expect(pendingIds(engine).sort()).toEqual([
        "unlockEffect:ad:unlockDrain",
        "unlockEffect:fa:unlockDrain",
      ]);
      expect(dp.options.some((o) => o.id === "pass")).toBe(false);

      engine.choose(`unlockEffect:${order[0]}:unlockDrain`);
      expect(engine.decision()!.options.some((o) => o.id === "pass")).toBe(false);
      engine.choose(`unlockEffect:${order[1]}:unlockDrain`);

      expect(seatOf(state, "Bob").pool).toBe(7);
      const drains = state.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob");
      expect(drains.map((e) => e.type === "PoolBurned" ? e.amount : 0)).toEqual(
        order[0] === "ad" ? [2, 1] : [1, 2],
      );
      expect(engine.decision()!.options.some((o) => o.id === "pass")).toBe(true);
    }
  });

  it("LSJ 20110121: handles Fame before another Methuselah can use Homunculus", () => {
    const state = famedUnlock();
    const employer = minion(state, "V1");
    employer.locked = true;
    employer.attached.push(entry("ho", "Homunculus"));
    const engine = new VtesEngine(state, testRegistry);

    const bob = engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id.includes("Homunculus"))).toBe(false);
    expect(bob.options.some((o) => o.id === "pass")).toBe(false);
    engine.choose("unlockEffect:fa:unlockDrain");
    expect(seatOf(state, "Bob").pool).toBe(9);

    // Bob may now close his own window. Only then does Alice's "during any
    // Methuselah's unlock phase" ability become available.
    const close = engine.decision()!;
    expect(close.seat).toBe("Bob");
    engine.choose("pass");
    const alice = engine.decision()!;
    expect(alice.seat).toBe("Alice");
    expect(alice.options.some((o) => o.id === "ability:Homunculus:ho:unlock")).toBe(true);
    engine.choose("ability:Homunculus:ho:unlock");
    expect(employer.blood).toBe(1);
    expect(employer.locked).toBe(false);
  });

  it("LSJ 20110121: a ready Fame bearer creates no pending mandatory effect", () => {
    const state = famedUnlock();
    minion(state, "M").inTorpor = false;
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(pendingIds(engine)).toEqual([]);
    expect(dp.options.some((o) => o.id === "pass")).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });
});
