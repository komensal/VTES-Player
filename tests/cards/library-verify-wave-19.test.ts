/** Retainers rewritten to their printed text (wave 19). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";

const handlers = buildHandlerRegistry();

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

/** Attach a retainer's compiled entry for the given mode. */
function employ(state: GameState, minion: string, name: string, mode: "basic" | "superior" = "basic") {
  const entry = handlers[name]?.permanentEntry?.(mode);
  if (!entry) throw new Error(`no retainer entry for ${name}`);
  find(state, minion).attached.push({
    card: { id: `r-${name}`, name },
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
    life: entry.life,
  } as never);
  return entry;
}

const combat = (state: GameState) => state.frames.find((f): f is CombatFrame => f.kind === "combat");
const action = (state: GameState) => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action");
  return f;
};
const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function take(engine: VtesEngine, id: string) {
  runTrace(engine, [[engine.decision()!.seat, id]]);
}

/** V1 bleeds, M blocks, then play out the combat. */
function fight(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  for (let i = 0; i < 120 && combat(state); i++) {
    const dp = engine.decision()!;
    take(engine, (dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
  }
  return state;
}

const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === to ? [e.amount] : []));

describe("combat retainers", () => {
  it("Wolf Companion and Shade each add 1 damage at close range", () => {
    for (const name of ["Wolf Companion", "Shade"]) {
      expect(dealt(fight((s) => employ(s, "V1", name)), "M")).toEqual([1, 1]);
    }
    expect(handlers["Wolf Companion"]!.permanentEntry!("superior").life).toBe(3);
    expect(handlers["Shade"]!.permanentEntry!("basic").life).toBe(2);
  });

  it("Elephant Guardian only strikes an acting minion, for 2", () => {
    expect(dealt(fight((s) => employ(s, "M", "Elephant Guardian")), "V1")).toEqual([1, 2]);
    expect(dealt(fight((s) => employ(s, "V1", "Elephant Guardian")), "M")).toEqual([1]);
  });

  it("Razor Bat deals 1 ranged damage", () => {
    expect(dealt(fight((s) => employ(s, "V1", "Razor Bat")), "M")).toEqual([1, 1]);
  });

  it("Stone Dog grants a rush and 1 close damage", () => {
    const state = threeSeatGame();
    employ(state, "V1", "Stone Dog");
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("act:Stone Dog:"))).toBe(true);
    expect(dealt(fight((s) => employ(s, "V1", "Stone Dog")), "M")).toEqual([1, 1]);
  });
});

describe("static retainers", () => {
  it("D'habi Revenant: +1 bleed", () => {
    const state = threeSeatGame();
    employ(state, "V1", "D'habi Revenant");
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "bleed:V1");
    expect(currentBleed(state, action(state))).toBe(find(state, "V1").bleedAmount + 1);
  });

  it("Giuseppe: no stealth on a plain bleed", () => {
    const state = threeSeatGame();
    employ(state, "V1", "Giuseppe, Gravedigger");
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "bleed:V1");
    expect(currentStealth(state, action(state).actionId)).toBe(0);
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced");
    if (announced?.type === "ActionAnnounced") announced.cardDisciplines = ["nec"];
    expect(currentStealth(state, action(state).actionId)).toBe(1);
  });

  it("Jackal: stealth only while the prey controls a ready Ministry or Banu Haqim; superior gives 2", () => {
    const run = (mode: "basic" | "superior", clan: string) => {
      const state = threeSeatGame();
      employ(state, "V1", "Jackal", mode);
      find(state, "W").clan = clan;
      const engine = new VtesEngine(state, testRegistry);
      take(engine, "bleed:V1");
      return currentStealth(state, action(state).actionId);
    };
    expect(run("basic", "Brujah")).toBe(0);
    expect(run("basic", "Ministry")).toBe(1);
    expect(run("superior", "Banu Haqim")).toBe(2);
  });

  it("Priestess of Sekhmet: bleed bonus and Camarilla -1 intercept while bleeding", () => {
    const state = threeSeatGame();
    employ(state, "V1", "Priestess of Sekhmet");
    Object.assign(find(state, "M"), { sect: "camarilla" });
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "bleed:V1");
    expect(currentBleed(state, action(state))).toBe(find(state, "V1").bleedAmount + 1);
    expect(currentIntercept(state, action(state).actionId, "M")).toBe(-1);

    const hunt = threeSeatGame();
    employ(hunt, "V1", "Priestess of Sekhmet");
    Object.assign(find(hunt, "M"), { sect: "camarilla" });
    const e2 = new VtesEngine(hunt, testRegistry);
    take(e2, "hunt:V1");
    expect(currentIntercept(hunt, action(hunt).actionId, "M")).toBe(0);
  });
});
