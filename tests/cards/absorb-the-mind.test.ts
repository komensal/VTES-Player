import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function discipline(m: MinionState, id: string, code: string): void {
  m.attached.push({
    card: { id, name: code === "dom" ? "Dominate" : "Protean" },
    locked: false,
    usedThisPhase: false,
    statics: { disciplineBoost: code, capacityBonus: 1 },
    tags: ["discipline"],
  });
}

function game(blood = 1, setup?: (actor: MinionState, victim: MinionState) => void) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { disciplines: { myt: "superior" }, blood: 4, locked: false });
  const victim = state.seats[1]!.minions.find((minion) => minion.id === "M")!;
  victim.blood = blood;
  setup?.(actor, victim);
  state.seats[0]!.hand.push({ id: "absorb", name: "Absorb the Mind" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  for (let i = 0; i < 20 && engine.decision()!.window !== "combat.chooseStrike"; i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((option) => option.id === "pass")!.id);
  }
  const absorb = engine.decision()!.options.find((option) => option.id === "play:Absorb the Mind:superior:V1:myt:absorb");
  expect(absorb).toBeDefined();
  engine.choose(absorb!.id);
  for (let i = 0; i < 3 && engine.decision()!.window === "card.asPlayed"; i++) engine.choose("pass");
  engine.choose("strike:hand");
  return { state, actor, victim, engine };
}

function settle(engine: VtesEngine, state: GameState, take?: string): void {
  for (let i = 0; i < 80 && state.frames.some((frame) => frame.kind !== "turn"); i++) {
    const dp = engine.decision()!;
    const wanted = take ? dp.options.find((option) => option.id.endsWith(`:${take}`)) : undefined;
    const pick = wanted ?? dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "strike:hand");
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((option) => option.id)}`);
    engine.choose(pick.id);
  }
}

describe("Absorb the Mind (100013), superior Mytherceria", () => {
  it("steals blood and a legal Discipline even when the opposing vampire has no blood", () => {
    const { state, actor, victim, engine } = game(0, (_, m) => discipline(m, "dom", "dom"));
    settle(engine, state);

    expect(actor.blood).toBe(3);
    expect(victim.blood).toBe(0);
    expect(victim.attached.some((entry) => entry.card.id === "dom")).toBe(false);
    expect(actor.attached.some((entry) => entry.card.id === "dom" && entry.controller === "Alice")).toBe(true);
    expect(disciplinesOf(actor).dom).toBe("basic");
  });

  it("cannot steal a Discipline the striker already has at superior", () => {
    const { state, actor, victim, engine } = game(1, (a, m) => {
      a.disciplines.dom = "superior";
      discipline(m, "dom", "dom");
    });
    settle(engine, state);

    expect(actor.blood).toBe(4);
    expect(victim.blood).toBe(0);
    expect(victim.attached.some((entry) => entry.card.id === "dom")).toBe(true);
    expect(actor.attached.some((entry) => entry.card.id === "dom")).toBe(false);
    expect(disciplinesOf(actor).dom).toBe("superior");
  });

  it("raises a choice when several Discipline cards are legal", () => {
    const { state, actor, victim, engine } = game(1, (_, m) => {
      discipline(m, "dom", "dom");
      discipline(m, "pro", "pro");
    });
    let sawChoice = false;
    for (let i = 0; i < 80 && state.frames.some((frame) => frame.kind !== "turn"); i++) {
      const dp = engine.decision()!;
      if (dp.window === "choice" && dp.options.some((option) => option.id.endsWith(":pro"))) sawChoice = true;
      const pick = dp.options.find((option) => option.id.endsWith(":pro")) ??
        dp.options.find((option) => option.id === "pass") ??
        dp.options.find((option) => option.id === "strike:hand");
      if (!pick) throw new Error(`no response in ${dp.window}`);
      engine.choose(pick.id);
    }
    expect(sawChoice).toBe(true);
    expect(actor.attached.some((entry) => entry.card.id === "pro")).toBe(true);
    expect(victim.attached.some((entry) => entry.card.id === "pro")).toBe(false);
    expect(victim.attached.some((entry) => entry.card.id === "dom")).toBe(true);
    expect(disciplinesOf(actor).pro).toBe("basic");
  });
});
