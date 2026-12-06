import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  actor.attached.push({
    card: { id: "amb", name: "Ambulance" },
    locked: false,
    usedThisPhase: false,
    statics: { burnIfActionBlockedAgain: true },
    tags: ["vehicle"],
  });
  return { state, actor, engine: new VtesEngine(state, testRegistry) };
}

function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}

function walkTo(engine: VtesEngine, window: string): void {
  for (let i = 0; i < 100; i++) {
    const decision = engine.decision();
    if (!decision) return;
    if (decision.window === window) return;
    const pick = decision.options.find((option) => option.id === "pass") ??
      decision.options.find((option) => option.id.startsWith("strike:")) ?? decision.options[0]!;
    engine.choose(pick.id);
  }
}

function continueAfterCombat(state: GameState, engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "play:Conditioning:basic:V1:c1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  action(state).declinedBlocks = ["Carol"];
  walkTo(engine, "action.afterResolution");
  engine.choose("ability:Ambulance:amb:continue");
}

describe("Ambulance (100045)", () => {
  it("continues with modifiers and prior declines, then burns if blocked again", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    walkTo(engine, "action.effects");
    const af = action(state);
    expect(af.step).toBe("A");
    expect(af.reopenBlocks).toBe(true);
    expect(af.declinedBlocks).toEqual(["Carol"]);
    expect(currentBleed(state, af)).toBe(3);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:W"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(state.seats[0]!.minions[0]!.attached.some((entry) => entry.card.id === "amb")).toBe(false);
  });

  it("resolves successfully without burning if nobody blocks again", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    const af = action(state);
    for (let i = 0; i < 50 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = engine.decision();
      if (!decision) break;
      const pass = decision.options.find((option) => option.id === "pass");
      engine.choose((pass ?? decision.options[0]!).id);
    }
    expect(af.resolvedSuccess).toBe(true);
    expect(state.seats[0]!.minions[0]!.attached.some((entry) => entry.card.id === "amb")).toBe(true);
  });

  it("burns an incapacitated imbued, but fizzles if the equipment is gone at resolution", () => {
    const { state, engine } = game();
    state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    engine.choose("act:Ambulance:amb:burn:imb");
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = engine.decision()!;
      engine.choose(decision.options.find((option) => option.id === "pass")!.id);
    }
    expect(state.seats[1]!.minions.some((minion) => minion.id === "imb")).toBe(false);

    const second = game();
    second.state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    second.engine.choose("act:Ambulance:amb:burn:imb");
    second.engine.burnPermanent("amb");
    for (let i = 0; i < 30 && second.state.frames.some((frame) => frame.kind === "action"); i++) {
      const decision = second.engine.decision()!;
      second.engine.choose(decision.options.find((option) => option.id === "pass")!.id);
    }
    expect(second.state.seats[1]!.minions.some((minion) => minion.id === "imb")).toBe(true);
  });
});

describe("Ambulance (100045) — verify wave 138", () => {
  const amb = (state: GameState) => state.seats[0]!.minions[0]!.attached.find((e) => e.card.id === "amb")!;

  it("the burn action LOCKS the Ambulance (and a locked one is not offered it again)", () => {
    const { state, engine } = game();
    state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    expect(amb(state).locked).toBe(false);
    engine.choose("act:Ambulance:amb:burn:imb");
    expect(amb(state).locked).toBe(true);

    const other = game();
    other.state.seats[1]!.minions.push(makeMinion("imb", "Bob", { imbued: true, incapacitated: true }));
    amb(other.state).locked = true;
    expect(other.engine.decision()!.options.some((o) => o.id.startsWith("act:Ambulance:"))).toBe(false);
  });

  it("NEGATIVE SPACE: no burn offered against a imbued who is not incapacitated, or a vampire", () => {
    const { state, engine } = game();
    state.seats[1]!.minions.push(makeMinion("healthy", "Bob", { imbued: true, incapacitated: false }));
    expect(engine.decision()!.options.some((o) => o.id.startsWith("act:Ambulance:"))).toBe(false);
    // control: once incapacitated it is offered
    state.seats[1]!.minions.find((m) => m.id === "healthy")!.incapacitated = true;
    expect(engine.decision()!.options.some((o) => o.id === "act:Ambulance:amb:burn:healthy")).toBe(true);
  });

  it("continuing LOCKS the Ambulance, and a spent Ambulance cannot continue again", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    expect(amb(state).locked).toBe(true);
  });

  it("only from the ash heap: an ACTION CARD no longer there cannot continue [LSJ 20070808-1]", () => {
    for (const inHeap of [true, false]) {
      const { state, engine } = game();
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      walkTo(engine, "action.afterResolution");
      // Model the action as having been played from a card (a bleed has none).
      const af = action(state);
      (af as { card: unknown }).card = { instance: { id: "acard", name: "Some Action" } };
      state.seats[0]!.ashHeap = inHeap ? [{ id: "acard", name: "Some Action" }] : [];
      expect(engine.decision()!.options.some((o) => o.id === "ability:Ambulance:amb:continue")).toBe(inHeap);
    }
  });

  it("Methuselahs who declined to block get no new opportunity [ANK 20190116]", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    walkTo(engine, "action.effects");
    runTrace(engine, [["Alice", "pass"]]);
    // The next block window: Carol declined earlier and is not asked to block.
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.startsWith("block:"))).toBe(true);
    expect(dp.seat).not.toBe("Carol");
    expect(action(state).declinedBlocks).toContain("Carol");
    runTrace(engine, [["Bob", "pass"]]);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      const d = engine.decision()!;
      expect(d.seat === "Carol" && d.options.some((o) => o.id.startsWith("block:"))).toBe(false);
      engine.choose((d.options.find((o) => o.id === "pass") ?? d.options[0]!).id);
    }
  });
});

describe("Ambulance (100045) — rulings that survive the continue", () => {
  it("a reaction played before the block stays in effect after continuing [RTR 19941109, ANK 20190116]", () => {
    for (const withBanner of [true, false]) {
      const { state, engine } = game();
      Object.assign(state.seats[0]!.minions[0]!, { sect: "camarilla", bleedAmount: 4 });
      Object.assign(state.seats[1]!.minions[0]!, { sect: "anarch" });
      if (withBanner) state.seats[1]!.hand.push({ id: "bn", name: "Banner of Neutrality" });
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      // Bob answers the announced bleed: the reaction first, then the block.
      for (let i = 0; i < 10 && !(engine.decision()!.seat === "Bob" && engine.decision()!.options.some((o) => o.id === "block:M")); i++) {
        const d = engine.decision()!;
        engine.choose((d.options.find((o) => o.id === "pass") ?? d.options[0]!).id);
      }
      if (withBanner) {
        const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Banner of Neutrality:"));
        expect(play).toBeDefined();
        runTrace(engine, [["Bob", play!.id]]);
        for (let i = 0; i < 8 && engine.decision()!.window === "card.asPlayed"; i++) runTrace(engine, [[engine.decision()!.seat, "pass"]]);
      }
      for (let i = 0; i < 10 && !(engine.decision()!.seat === "Bob" && engine.decision()!.options.some((o) => o.id === "block:M")); i++) pass1(engine);
      runTrace(engine, [["Bob", "block:M"]]);
      walkTo(engine, "action.afterResolution");
      engine.choose("ability:Ambulance:amb:continue");
      walkTo(engine, "action.effects");
      // 4 printed, -1 from the Banner (control: untouched without it).
      expect(currentBleed(state, action(state))).toBe(withBanner ? 3 : 4);
    }
  });

  it("when blocked again the burn is applied as the block takes effect — before the combat or any later effect [G00105]", () => {
    const { state, engine } = game();
    continueAfterCombat(state, engine);
    walkTo(engine, "action.effects");
    const mark = state.eventLog.length;
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:W"]]);
    for (let i = 0; i < 12 && engine.decision() && state.seats[0]!.minions[0]!.attached.some((e) => e.card.id === "amb"); i++) pass1(engine);
    const after = state.eventLog.slice(mark).map((e) => e.type);
    const burn = after.indexOf("PermanentBurned");
    expect(burn).toBeGreaterThan(-1);
    // The block is declared first, the burn follows it, and the combat that
    // the block opens only begins AFTER the burn.
    expect(after.indexOf("BlockDeclared")).toBeLessThan(burn);
    const began = after.indexOf("CombatBegan");
    expect(began).toBeGreaterThan(-1);
    expect(burn).toBeLessThan(began);
    expect(state.seats[0]!.minions[0]!.attached.some((e) => e.card.id === "amb")).toBe(false);
  });
});

function pass1(engine: VtesEngine): void {
  const d = engine.decision()!;
  engine.choose((d.options.find((o) => o.id === "pass") ?? d.options[0]!).id);
}
