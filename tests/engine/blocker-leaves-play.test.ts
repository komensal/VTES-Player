/**
 * A block attempt whose blocker has left play ends at once, and a card that acts on "the blocking minion"
 * re-reads it (openspec siec-wartosci-v2, V5).
 *
 * Self-play: an ally with 1 life paid a "burn 1 blood or life to attempt to block" toll, was burned by it,
 * and the attempt stayed open; Hedonism ("That attempt fails ... Lock this vampire and the blocking minion,
 * and queue a combat between them") was then played and its resolution threw on the missing blocker.
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "./fixtures.ts";

/** Alice's V1 bleeds Bob, carrying a 1 blood-or-life block toll; V2 can play Hedonism (a Sabbat vampire on
 *  the Path of Cathari: Hedonism carries that Path icon); Bob's ally blocks. */
function bleedGame(allyLife: number): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const alice = state.seats.find((s) => s.id === "Alice")!;
  const toll: PermanentInPlay = {
    card: { id: "tollcard", name: "Toll Card" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false,
    statics: { blockToll: { amount: 1, payWith: "bloodOrLife" } }, tags: [],
  };
  alice.minions[0]!.attached.push(toll);
  alice.minions.push(makeMinion("V2", "Alice", { disciplines: { for: "basic" }, blood: 3, sect: "sabbat", path: "Cathari" }));
  alice.hand.push({ id: "hed", name: "Hedonism" });
  const bob = state.seats.find((s) => s.id === "Bob")!;
  bob.minions = [makeAlly("al", "Bob", allyLife, { name: "Gargoyle Slave", owner: "Bob" })];
  bob.minions[0]!.attached.push({ card: { id: "al", name: "Gargoyle Slave" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: [] });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Bleed with V1, pass to Bob's block decision, and declare the ally's block; returns every option offered after. */
function blockAndWatch(engine: VtesEngine, state: GameState): string[] {
  engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("bleed:V1"))!.id);
  const after: string[] = [];
  let blocked = false;
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    if (blocked) after.push(...ids);
    const block = ids.find((id) => id === "block:al");
    if (!blocked && block) {
      engine.choose(block);
      blocked = true;
      continue;
    }
    if (blocked && !state.frames.some((f) => f.kind === "action")) break;
    engine.choose(ids.find((id) => id === "pass") ?? ids.find((id) => id === "end") ?? ids[0]!);
  }
  expect(blocked, "the ally was offered a block").toBe(true);
  return after;
}

describe("a blocker that leaves play during its own attempt", () => {
  it("positive control: an ally that survives the toll is blocking, and Hedonism is offered", () => {
    const { state, engine } = bleedGame(2);
    const after = blockAndWatch(engine, state);
    expect(after.some((id) => id.startsWith("play:Hedonism"))).toBe(true);
  });

  it("an ally burned by the toll: the attempt fails at once, Hedonism is never offered, the bleed goes on", () => {
    const { state, engine } = bleedGame(1);
    const bobPool = state.seats.find((s) => s.id === "Bob")!.pool;
    const after = blockAndWatch(engine, state);
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "al")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "al")).toBe(true);
    expect(after.some((id) => id.startsWith("play:Hedonism"))).toBe(false);
    expect(state.seats.find((s) => s.id === "Bob")!.pool).toBe(bobPool - 1);
  });
});
