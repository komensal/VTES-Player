/**
 * Wave 504 — Form of Corruption (100770), 3.770.
 *
 * "[ser] Put this card in play. If your prey gets the Edge anew, you can add 1
 *  counter to this card. If the number of counters on this card equals or
 *  exceeds the amount of blood on a vampire controlled by your prey during your
 *  master phase, you can burn this card to steal that vampire. A Methuselah can
 *  have only one Form of Corruption.
 *  [SER] As above, and your prey burns 1 pool after you burn this card."
 * No rulings.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Form of Corruption";
const actionFrame = (state: GameState) => {
  const f = state.frames.find((c) => c.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
  engine.choose(pick.id);
}
const offers = (engine: VtesEngine) => ids(engine).filter((i) => i.startsWith(`play:${NAME}:`));
const inPlay = (s: GameState) => s.seats[0]!.permanents.filter((p) => p.card.name === NAME);

function handGame(level: "inferior" | "superior", setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions.find((m) => m.id === "V1")!;
  Object.assign(v1, { blood: 3, locked: false, disciplines: { ser: level } });
  state.seats[0]!.hand = [{ id: "fc", name: NAME }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function play(engine: VtesEngine, state: GameState, mode: "basic" | "superior"): void {
  const option = offers(engine).find((i) => i.startsWith(`play:${NAME}:${mode}:`));
  expect(option, `offered: ${offers(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
  expect(currentStealth(state, actionFrame(state)!.actionId)).toBe(0);
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) passive(engine);
}

/** A table with the card already in play, at seat 0's master phase. */
function abilityGame(opts: { counters: number; blood: number; ser?: boolean }) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [];
  state.seats[0]!.permanents.push({
    card: { id: "fc", name: NAME },
    statics: {},
    tags: opts.ser ? [NAME, "SER"] : [NAME],
    locked: false,
    counters: opts.counters,
  } as GameState["seats"][number]["permanents"][number]);
  const prey = state.seats[1]!;
  prey.minions.splice(1);
  Object.assign(prey.minions[0]!, { blood: opts.blood });
  const frame = state.frames[0]!;
  if (frame.kind === "turn") {
    frame.phase = "master";
    frame.masterActionsLeft = 1;
  }
  return { state, engine: new VtesEngine(state, testRegistry), target: prey.minions[0]!.id };
}
const steal = (engine: VtesEngine) => ids(engine).filter((i) => i.startsWith(`ability:${NAME}:`));

describe("Form of Corruption — the action", () => {
  it("needs Serpentis; no stealth; puts the card in play, [SER] marked", () => {
    expect(offers(handGame("inferior").engine).length).toBeGreaterThan(0);
    expect(offers(handGame("inferior").engine).some((i) => i.startsWith(`play:${NAME}:superior:`))).toBe(false);
    for (const [lvl, mode] of [["inferior", "basic"], ["superior", "superior"]] as const) {
      const { state, engine } = handGame(lvl);
      play(engine, state, mode);
      expect(inPlay(state)).toHaveLength(1);
      expect(inPlay(state)[0]!.tags.includes("SER")).toBe(mode === "superior");
    }
  });
  it("A Methuselah can have only one", () => {
    const { engine } = handGame("superior", (s) => {
      s.seats[0]!.permanents.push({ card: { id: "old", name: NAME }, statics: {}, tags: [NAME], locked: false } as GameState["seats"][number]["permanents"][number]);
    });
    expect(offers(engine)).toEqual([]);
  });
});

describe("Form of Corruption — the Edge counters", () => {
  function edgeGame(edgeSeat: 1 | 2) {
    const g = abilityGame({ counters: 0, blood: 5 });
    g.engine.emit({ type: "EdgeTaken", seat: g.state.seats[edgeSeat]!.id });
    return g;
  }
  it("the prey getting the Edge anew: you may add 1 counter", () => {
    const { state, engine } = edgeGame(1);
    const yes = ids(engine).find((i) => i.endsWith(":formCounter:yes"))!;
    expect(yes).toBeDefined();
    expect(ids(engine).some((i) => i.endsWith(":formCounter:no"))).toBe(true);
    engine.choose(yes);
    expect(inPlay(state)[0]!.counters).toBe(1);
  });
  it("'you can': declining adds nothing", () => {
    const { state, engine } = edgeGame(1);
    engine.choose(ids(engine).find((i) => i.endsWith(":formCounter:no"))!);
    expect(inPlay(state)[0]!.counters).toBe(0);
  });
  it("another Methuselah (not the prey) getting the Edge gives nothing", () => {
    const { engine } = edgeGame(2);
    expect(ids(engine).some((i) => i.includes(":formCounter:"))).toBe(false);
  });
  it("the prey keeping the Edge is not 'anew'", () => {
    const { state, engine } = edgeGame(1);
    engine.choose(ids(engine).find((i) => i.endsWith(":formCounter:yes"))!);
    engine.emit({ type: "EdgeTaken", seat: state.seats[1]!.id });
    expect(ids(engine).some((i) => i.includes(":formCounter:"))).toBe(false);
  });
});

describe("Form of Corruption — the steal", () => {
  it("offered when counters equal or exceed the blood, not below", () => {
    expect(steal(abilityGame({ counters: 2, blood: 2 }).engine)).toHaveLength(1);
    expect(steal(abilityGame({ counters: 3, blood: 2 }).engine)).toHaveLength(1);
    expect(steal(abilityGame({ counters: 1, blood: 2 }).engine)).toHaveLength(0);
  });
  it("only during your master phase", () => {
    const g = abilityGame({ counters: 2, blood: 2 });
    const frame = g.state.frames[0]!;
    if (frame.kind === "turn") frame.phase = "discard";
    expect(steal(new VtesEngine(g.state, testRegistry))).toHaveLength(0);
  });
  it("burns the card and steals the vampire; [ser] costs the prey no pool, [SER] 1", () => {
    for (const ser of [false, true]) {
      const { state, engine, target } = abilityGame({ counters: 2, blood: 2, ser });
      const pool = state.seats[1]!.pool;
      engine.choose(steal(engine)[0]!);
      expect(inPlay(state)).toHaveLength(0);
      expect(state.seats[0]!.minions.map((m: MinionState) => m.id)).toContain(target);
      expect(state.seats[1]!.pool).toBe(ser ? pool - 1 : pool);
    }
  });
});
