import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentBleed, currentIntercept, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "The Ailing Spirit";

function game(disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { disciplines, blood: 4 });
  state.seats[0]!.hand.push({ id: "as", name: CARD });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

function play(state: GameState, engine: VtesEngine, target?: string): void {
  const option = engine.decision()!.options.find((candidate) =>
    candidate.kind === "playCard" && candidate.card === "as" &&
    (target === undefined || candidate.params["target"] === target));
  expect(option).toBeDefined();
  runTrace(engine, [
    ["Alice", option!.id],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function resolveAction(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function endTurn(state: GameState, engine: VtesEngine): void {
  const turn = state.frames[0]!;
  if (turn.kind === "turn") turn.phase = "discard";
  engine.choose("pass");
}

function minion(state: GameState, id: string): MinionState {
  const found = state.seats.flatMap((seat) => seat.minions).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no minion ${id}`);
  return found;
}

describe("The Ailing Spirit (100030)", () => {
  it("[dom] is a bleed action with +1 bleed and records the chosen discipline", () => {
    const { state, engine } = game({ dom: "basic" });
    play(state, engine);
    expect(currentBleed(state, action(state))).toBe(2);
    expect(state.eventLog.filter((event) => event.type === "CardPlayed" && event.cardId === "as").at(-1))
      .toMatchObject({ discipline: "dom" });
  });

  it("[obe] gives +1 bleed and -1 intercept only to Dementation, mortals and mages", () => {
    const { state, engine } = game({ obe: "basic" });
    const dem = minion(state, "M");
    dem.disciplines = { dem: "basic" };
    const mortal = makeAlly("mortal", "Bob", 2);
    mortal.attached.push({
      card: { id: "mortal", name: "Mortal" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["mortal"],
    });
    state.seats[1]!.minions.push(mortal);
    play(state, engine);
    const af = action(state);
    expect(currentBleed(state, af)).toBe(2);
    expect(currentIntercept(state, af.actionId, "M")).toBe(-1);
    expect(currentIntercept(state, af.actionId, "mortal")).toBe(-1);
    expect(currentIntercept(state, af.actionId, "W")).toBe(0);
    expect(currentIntercept(state, af.actionId, "N")).toBe(0);
    expect(state.eventLog.filter((event) => event.type === "CardPlayed" && event.cardId === "as").at(-1))
      .toMatchObject({ discipline: "obe" });
  });

  it("[OBE] takes a Malkavian until end of turn with +1 stealth and filters other targets", () => {
    const { state, engine } = game({ obe: "superior" });
    minion(state, "M").clan = "Malkavian";
    minion(state, "W").clan = "Ventrue";
    minion(state, "N").clan = "Malkavian antitribu";
    const mortal = makeAlly("mortal", "Bob", 2);
    mortal.attached.push({ card: { id: "mortal", name: "Mortal" }, locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"] });
    state.seats[1]!.minions.push(mortal);
    const targets = engine.decision()!.options.flatMap((option) =>
      option.kind === "playCard" && option.card === "as" && option.id.includes("takeControl")
        ? [option.params["target"]]
        : []);
    expect(targets.sort()).toEqual(["M", "N", "mortal"]);
    play(state, engine, "M");
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    resolveAction(engine);
    expect(minion(state, "M").controller).toBe("Alice");
    expect(minion(state, "M").controlRevertsTo).toBe("Bob");
    endTurn(state, engine);
    expect(minion(state, "M").controller).toBe("Bob");
  });

  it("removes the borrowed minion if its original owner was ousted [LSJ 20081105]", () => {
    const { state, engine } = game({ obe: "superior" });
    minion(state, "M").clan = "Malkavian";
    play(state, engine, "M");
    resolveAction(engine);
    expect(minion(state, "M").controller).toBe("Alice");
    state.seats[1]!.ousted = true;
    endTurn(state, engine);
    expect(state.seats.flatMap((seat) => seat.minions).some((candidate) => candidate.id === "M")).toBe(false);
  });
});

describe("The Ailing Spirit — multi-discipline group rulings", () => {
  it("LSJ 20011204-3: counts as requiring the discipline being used (dom, not obe)", () => {
    const { state, engine } = game({ dom: "basic", obe: "basic" });
    const option = engine.decision()!.options.find((o) => o.kind === "playCard" && o.card === "as" && o.id.includes("dom"));
    expect(option).toBeDefined();
    engine.choose(option!.id);
    const played = state.eventLog.filter((e) => e.type === "CardPlayed" && e.cardId === "as").at(-1);
    expect(played).toMatchObject({ discipline: "dom" });
    expect(played).not.toMatchObject({ discipline: "obe" });
  });

  it("PIB 20130704: counts as requiring the discipline being used (obe, not dom)", () => {
    const { state, engine } = game({ dom: "basic", obe: "basic" });
    const option = engine.decision()!.options.find((o) => o.kind === "playCard" && o.card === "as" && o.id.includes("obe"));
    expect(option).toBeDefined();
    engine.choose(option!.id);
    const played = state.eventLog.filter((e) => e.type === "CardPlayed" && e.cardId === "as").at(-1);
    expect(played).toMatchObject({ discipline: "obe" });
    expect(played).not.toMatchObject({ discipline: "dom" });
  });
});
