import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { canCommitDiablerie, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function setup(equipment?: { id: string; name: string }) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { title: "justicar", sect: "camarilla", blood: 3 });
  state.seats[0]!.hand.push({ id: "al", name: "Alastor" });
  state.seats[0]!.library.push({ id: "filler", name: "Conditioning" });
  if (equipment) state.seats[0]!.library.push(equipment);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "play:Alastor:basic:V1:al"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "terms:V1"],
    ["Alice", "vote:caller:for"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, engine };
}

function attached(state: GameState, id: string): boolean {
  return state.seats[0]!.minions[0]!.attached.some((entry) => entry.card.id === id);
}

describe("Alastor (100038)", () => {
  it("requires a justicar/Inner Circle and a legal ready Camarilla target", () => {
    const noTitle = threeSeatGame();
    noTitle.seats[0]!.minions[0]!.sect = "camarilla";
    noTitle.seats[0]!.hand.push({ id: "al", name: "Alastor" });
    expect(new VtesEngine(noTitle, testRegistry).decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "al")).toBe(false);

    const noTarget = threeSeatGame();
    noTarget.seats[0]!.minions[0]!.title = "justicar";
    noTarget.seats[0]!.hand.push({ id: "al", name: "Alastor" });
    expect(new VtesEngine(noTarget, testRegistry).decision()!.options.some((option) =>
      option.kind === "playCard" && option.card === "al")).toBe(false);
  });

  it("pays half the equipment's blood cost with the chosen vampire [LSJ 20040518]", () => {
    const { state, actor, engine } = setup({ id: "ankara", name: "The Ankara Citadel, Turkey" });
    engine.choose("choice:Alastor:al:searchEquipment:ankara");
    expect(actor.blood).toBe(2);
    expect(state.seats[0]!.pool).toBe(10);
    expect(attached(state, "ankara")).toBe(true);
    expect(attached(state, "al")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);
  });

  it("pays half the pool cost rounded down", () => {
    const { state, actor, engine } = setup({ id: "ak", name: "AK-47" });
    engine.choose("choice:Alastor:al:searchEquipment:ak");
    expect(state.seats[0]!.pool).toBe(8);
    expect(actor.blood).toBe(3);
    expect(attached(state, "ak")).toBe(true);
  });

  it("stays attached with rush and no diablerie when finding nothing [LSJ 20050331-2]", () => {
    const { state, actor, engine } = setup();
    engine.choose("choice:Alastor:al:searchEquipment:none");
    expect(attached(state, "al")).toBe(true);
    expect(canCommitDiablerie(state, actor)).toBe(false);
    expect(state.eventLog.some((event) => event.type === "LibraryShuffled" && event.seat === "Alice")).toBe(true);
    actor.locked = false;
    expect(engine.decision()!.options.some((option) => option.id.startsWith("act:Alastor"))).toBe(true);
    expect(engine.decision()!.options.some((option) => option.id === "terms:V1")).toBe(false);
  });
});
