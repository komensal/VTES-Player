import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function setup() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { clan: "Tremere", blood: 3 });
  state.seats[0]!.permanents.push({
    card: { id: "alv", name: "Alvusia" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["Alvusia"],
    counters: 1,
  });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

describe("Alvusia (100041)", () => {
  it("starts with one counter per Tremere and slave Gargoyle", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Tremere";
    state.seats[0]!.minions.push(makeAlly("Gargoyle Slave", "Alice", 3));
    state.seats[0]!.hand.push({ id: "alv", name: "Alvusia" });
    const turn = state.frames[0]!;
    if (turn.kind === "turn") {
      turn.phase = "master";
      turn.masterActionsLeft = 1;
    }
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Alvusia"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.permanents.find((entry) => entry.card.id === "alv")?.counters).toBe(2);
  });

  it("burns a counter for +1 bleed only before resolution and burns when empty", () => {
    const { state, engine } = setup();
    const slave = makeAlly("Gargoyle Slave", "Alice", 3);
    state.seats[0]!.minions.push(slave);
    runTrace(engine, [
      ["Alice", "bleed:Gargoyle Slave"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    engine.choose("ability:Alvusia:alv:bleed:Gargoyle Slave");
    expect(currentBleed(state, action(state))).toBe(2);
    expect(state.seats[0]!.permanents.some((entry) => entry.card.id === "alv")).toBe(false);
    expect(engine.decision()!.options.some((option) => option.id.startsWith("ability:Alvusia"))).toBe(false);
  });

  it("adds +1 strength to the slave Gargoyle in the resulting combat", () => {
    const { state, actor, engine } = setup();
    actor.name = "Gargoyle Slave";
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    engine.choose("ability:Alvusia:alv:strength:V1");
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const combat = state.frames.find((frame) => frame.kind === "combat");
    if (combat?.kind !== "combat") throw new Error("no combat");
    expect(combat.strengthBonus.acting).toBe(1);
  });

  it("adds a counter when a Tremere enters play during its controller's influence phase", () => {
    const { state, engine } = setup();
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.phase = "influence";
    state.seats[0]!.minions.push(makeMinion("newT", "Alice", { clan: "Tremere" }));
    engine.putPermanentInPlay({
      card: { id: "newT", name: "New Tremere" },
      seat: "Alice",
      attachTo: "newT",
      statics: {},
      tags: [],
    });
    expect(state.seats[0]!.permanents.find((entry) => entry.card.id === "alv")?.counters).toBe(2);
  });
});
