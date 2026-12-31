/**
 * Agent of Power (100025): "Master: Discipline. Trifle. Unique. Put this card
 * on a vampire you control and choose a Discipline. This vampire gains 1 level
 * of that Discipline. Burn this card during your discard phase."
 */
import { describe, expect, it } from "vitest";
import type { CardPlayFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { auraBlocksPolitical, cannotAttemptBleed, VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function setup(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("turn fixture");
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  Object.assign(find(state, "V1"), { blood: 4, capacity: 5 });
  state.seats[0]!.hand = [{ id: "ap", name: "Agent of Power" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function passUntil(engine: VtesEngine, pred: (ids: string[]) => boolean, max = 120): boolean {
  for (let i = 0; i < max; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    const ids = dp.options.map((o) => o.id);
    if (pred(ids)) return true;
    engine.choose(ids.includes("pass") ? "pass" : ids.includes("end") ? "end" : ids[0]!);
  }
  return false;
}

describe("Agent of Power (100025)", () => {
  it("is put only on a vampire its controller controls, with a chosen Discipline", () => {
    const { engine } = setup();
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("play:Agent of Power:-:V1:ap:ani");
    expect(ids.some((o) => o.startsWith("play:Agent of Power") && o.includes(":W:"))).toBe(false);
  });

  it("gives the vampire one level of the chosen Discipline", () => {
    const { state, engine } = setup();
    engine.choose("play:Agent of Power:-:V1:ap:ani");
    expect(passUntil(engine, (ids) => ids.includes("bleed:V1"))).toBe(true);
    const v1 = find(state, "V1");
    expect(disciplinesOf(v1).ani).toBe("basic");
    const card = v1.attached.find((p) => p.card.name === "Agent of Power");
    expect(card?.tags).toContain("discipline");
  });

  it("is burned during its controller's discard phase", () => {
    const { state, engine } = setup();
    engine.choose("play:Agent of Power:-:V1:ap:ani");
    expect(passUntil(engine, (ids) => ids.includes("bleed:V1"))).toBe(true);
    expect(passUntil(engine, (ids) => ids.includes("ability:Agent of Power:ap:burn"))).toBe(true);
    engine.choose("ability:Agent of Power:ap:burn");
    expect(find(state, "V1").attached.some((p) => p.card.name === "Agent of Power")).toBe(false);
  });

  it("7026.100025 keeps its Discipline and uniqueness when put into play outside the normal master play [LSJ 20071001-1]", () => {
    const { state, engine } = setup();
    const play = {
      card: { id: "ap", name: "Agent of Power" },
      seat: "Alice",
      minion: null,
      mode: null,
      params: { target: "V1", discipline: "ani" },
    } as unknown as CardPlayFrame;
    testRegistry["Agent of Power"]!.resolve!(play, engine);
    expect(testRegistry["Agent of Power"]!.isUnique).toBe(true);
    expect(disciplinesOf(find(state, "V1")).ani).toBe("basic");
  });

  it("7026.100025 LSJ 20100422: provides its Discipline and is unique when put into play by Bima-style effects", () => {
    const { state, engine } = setup();
    const play = {
      card: { id: "ap", name: "Agent of Power" },
      seat: "Alice",
      minion: null,
      mode: null,
      params: { target: "V1", discipline: "cel" },
    } as unknown as CardPlayFrame;
    testRegistry["Agent of Power"]!.resolve!(play, engine);
    expect(testRegistry["Agent of Power"]!.isUnique).toBe(true);
    expect(disciplinesOf(find(state, "V1")).cel).toBe("basic");
    // negative space: the discipline not chosen is not granted
    expect(disciplinesOf(find(state, "V1")).ani).toBeUndefined();
  });

  it("7028.100025 Dual Form keeps the copied Discipline after Agent of Power burns [LSJ 20071005-1]", () => {
    const { state, engine } = setup();
    engine.choose("play:Agent of Power:-:V1:ap:ani");
    expect(passUntil(engine, (ids) => ids.includes("bleed:V1"))).toBe(true);
    const actor = find(state, "V1");
    actor.disciplines = { pro: "superior" };
    state.seats[0]!.hand.push({ id: "df", name: "Dual Form" });
    engine.choose("play:Dual Form:superior:V1:0:df");
    expect(passUntil(engine, () => state.seats[0]!.minions.some((m) => m.id === "df"))).toBe(true);
    const copy = find(state, "df");
    expect(copy.locked).toBe(true);
    expect(disciplinesOf(copy).ani).toBe("basic");
    expect(disciplinesOf(copy).pro).toBe("superior");
    engine.burnPermanent("ap");
    expect(disciplinesOf(copy).ani).toBe("basic");
    expect(disciplinesOf(actor).ani).toBeUndefined();
  });

  it("7027.100025 is only a placeholder for Shock Troops: no Discipline, unique text or discard burn [LSJ 20071001-1]", () => {
    const { state, engine } = setup();
    find(state, "V1").title = "archbishop";
    state.seats[0]!.hand.push({ id: "st", name: "Shock Troops" });
    const play = engine.decision()!.options.find((option) =>
      option.kind === "playCard" && option.card === "st" && option.params["cards"] === "ap");
    expect(play).toBeDefined();
    runTrace(engine, [
      ["Alice", play!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const token = find(state, "ap");
    expect(token).toMatchObject({ capacity: 1, clan: null, sect: "sabbat", nonUnique: true });
    expect(disciplinesOf(token)).toEqual({});
    expect(cannotAttemptBleed(state, token)).toBe(true);
    expect(auraBlocksPolitical(state, token)).toBe(true);
    const entry = token.attached.find((p) => p.card.id === "ap")!;
    const options = testRegistry["Agent of Power"]!.abilityOptions!(entry, { seat: "Alice", minion: token.id }, {
      state,
      seat: "Alice",
      turnSeat: "Alice",
      window: "turn.discard",
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: null,
      registry: testRegistry,
    });
    expect(options).toEqual([]);
  });

  it("still grants the trifle master action when it contests [RBK contested-cards]", () => {
    const { state, engine } = setup();
    engine.putPermanentInPlay({
      card: { id: "other-ap", name: "Agent of Power" },
      seat: "Bob",
      attachTo: "W",
      statics: { disciplineBoost: "dom" },
      tags: ["discipline"],
    });
    engine.choose("play:Agent of Power:-:V1:ap:ani");
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("turn fixture");
    expect(turn.masterActionsLeft).toBe(1);
    expect(turn.trifleGained).toBe(true);
  });
});
