/**
 * Wave 428 — Devil-Channel: Throat (100540).
 * "[abo] [REFLEX] Cancel a frenzy card played on this vampire as it is
 * played. [abo] Frenzy (played on this acting vampire). Only usable when a
 * non-werewolf ally or younger vampire attempts to block. That minion's
 * blocking attempt fails (do not lock that minion). That minion cannot
 * attempt to block this action again. [ABO] As above, but lock that
 * blocking minion."
 * Rulings: G00058 (cancel), G00060 (reflex), G00155 (cost still paid).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Kind = "younger" | "older" | "ally" | "werewolf";

function game(level: "basic" | "superior", blocker: Kind): GameState {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, { disciplines: { abo: level }, blood: 4, capacity: 6 });
  state.seats[0]!.hand.push({ id: "c", name: "Devil-Channel: Throat" });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  if (blocker === "younger") m.capacity = 3;
  if (blocker === "older") m.capacity = 9;
  if (blocker === "ally" || blocker === "werewolf") {
    Object.assign(m, { kind: "ally", capacity: 0, disciplines: {} });
    if (blocker === "werewolf") {
      m.attached.push({ card: { id: "M", name: "M" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
    }
  }
  return state;
}

function find(state: GameState, id: string): MinionState {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id)!;
}

function upToBlockAttempt(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
  ]);
}

const offered = (engine: VtesEngine, mode: string): boolean =>
  engine.decision()!.options.some((o) => o.id.startsWith(`play:Devil-Channel: Throat:${mode}`));

describe("Devil-Channel: Throat — block-failing mode", () => {
  it.each<Kind>(["younger", "ally"])("offered when a %s attempts to block; attempt fails, blocker unlocked, barred", (kind) => {
    const state = game("basic", kind);
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    expect(offered(engine, "basic")).toBe(true);
    expect(offered(engine, "superior")).toBe(false); // positive control: only [abo] basic held
    runTrace(engine, [
      ["Alice", "play:Devil-Channel: Throat:basic:V1:c"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "block:M")).toBe(false);
    expect(find(state, "M").locked).toBe(false); // "do not lock that minion"
  });

  it.each<Kind>(["older", "werewolf"])("negative: not offered when an %s attempts to block", (kind) => {
    const state = game("basic", kind);
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    expect(offered(engine, "basic")).toBe(false);
  });

  it.each<Kind>(["older", "werewolf"])("[ABO] negative: not offered when an %s attempts to block", (kind) => {
    const state = game("superior", kind);
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    expect(offered(engine, "superior")).toBe(false);
    expect(offered(engine, "basic")).toBe(false);
  });

  it("[ABO] locks the blocking minion", () => {
    const state = game("superior", "younger");
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    runTrace(engine, [
      ["Alice", "play:Devil-Channel: Throat:superior:V1:c"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(find(state, "M").locked).toBe(true);
  });

  it("not offered with no block attempt underway", () => {
    const state = game("basic", "younger");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(engine.decision()!.options.some((o) => o.id.includes("Devil-Channel: Throat"))).toBe(false);
  });
});

describe("Devil-Channel: Throat — it is a frenzy card (G00060)", () => {
  it("another [abo] reflex can cancel it as it is played, cost still paid (G00058, G00155)", () => {
    const state = game("basic", "younger");
    state.seats[0]!.hand.push({ id: "r", name: "Devil-Channel: Back" });
    state.seats[0]!.minions.push(Object.assign({}, state.seats[0]!.minions[0]!, { id: "V9", name: "V9", blood: 4 }));
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    runTrace(engine, [["Alice", "play:Devil-Channel: Throat:basic:V1:c"]]);
    const cancel = engine.decision()!.options.find((o) => o.id.startsWith("play:Devil-Channel: Back"));
    expect(cancel, "frenzy cancel offered against the action modifier").toBeDefined();
  });


  it("cancelled, Throat does nothing: the block attempt goes through to combat", () => {
    const state = game("basic", "younger");
    state.seats[0]!.hand.push({ id: "r", name: "Devil-Channel: Back" });
    state.seats[0]!.minions.push(Object.assign({}, state.seats[0]!.minions[0]!, { id: "V9", name: "V9", blood: 4 }));
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    runTrace(engine, [["Alice", "play:Devil-Channel: Throat:basic:V1:c"]]);
    const cancel = engine.decision()!.options.find((o) => o.id.startsWith("play:Devil-Channel: Back"))!;
    runTrace(engine, [["Alice", cancel.id]]);
    for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
  });
});
