/**
 * Wave 503 — Gramle (100846), 3.846.
 *
 * "+1 stealth action. Do not replace until after this action. Choose a card in
 *  play or in any ash heap by name. Search your library or crypt for the chosen
 *  card, show it to all Methuselahs, and move it to your hand (discard
 *  afterward) or uncontrolled region."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Gramle";
const actionFrame = (state: GameState) => {
  const f = state.frames.find((c) => c.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
  engine.choose(pick.id);
}
/** Walk to the search choice (or to the end of the action). */
function toChoice(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) {
    if (ids(engine).some((o) => o.includes(":namedFind:"))) return;
    passive(engine);
  }
}
function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) passive(engine);
}
function game(setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const me = state.seats[0]!;
  const v1 = me.minions.find((m) => m.id === "V1")!;
  Object.assign(v1, { blood: 3, locked: false });
  me.hand = [{ id: "gr", name: NAME }];
  const crypt: MinionState = { ...structuredClone(v1), id: "C9", name: "Hidden Elder", attached: [] };
  me.crypt = [crypt];
  me.library = [
    { id: "l1", name: "Cloak the Gathering" },
    { id: "l2", name: "Not Anywhere" },
    { id: "l3", name: "Filler" },
  ];
  state.seats[1]!.ashHeap = [{ id: "a1", name: "Cloak the Gathering" }, { id: "a2", name: "Hidden Elder" }, { id: "a3", name: "Not In My Deck" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offers = (engine: VtesEngine) => ids(engine).filter((i) => i.startsWith(`play:${NAME}:`));
function play(engine: VtesEngine, named: string): void {
  const option = offers(engine).find((i) => i.includes(`:${named}:`));
  expect(option, `missing ${named}; offered: ${offers(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}

describe("Gramle", () => {
  it("names come from cards in play or ash heaps, and only ones your library or crypt holds", () => {
    const { engine } = game();
    const names = offers(engine).map((i) => i.split(":")[4]).sort();
    expect(names).toEqual(["Cloak the Gathering", "Hidden Elder"]);
  });
  it("+1 stealth action costing 1 pool; a library card goes to hand and the library is shuffled", () => {
    const { state, engine } = game();
    const pool = state.seats[0]!.pool;
    play(engine, "Cloak the Gathering");
    expect(currentStealth(state, actionFrame(state)!.actionId)).toBe(1);
    toChoice(engine, state);
    const pick = ids(engine).find((i) => i.endsWith(":namedFind:l1"))!;
    expect(pick).toBeDefined();
    engine.choose(pick);
    finish(engine, state);
    expect(state.seats[0]!.hand.map((c) => c.id)).toContain("l1");
    expect(state.seats[0]!.library.map((c) => c.id)).not.toContain("l1");
    expect(state.seats[0]!.pool).toBe(pool - 1);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled" && e.seat === state.seats[0]!.id)).toBe(true);
  });
  it("discard afterward: a full hand is brought back to size", () => {
    const { state, engine } = game((s) => {
      for (let i = 0; i < 7; i++) s.seats[0]!.hand.push({ id: `h${i}`, name: "Filler" });
    });
    play(engine, "Cloak the Gathering");
    toChoice(engine, state);
    engine.choose(ids(engine).find((i) => i.endsWith(":namedFind:l1"))!);
    finish(engine, state);
    for (let i = 0; i < 5 && state.seats[0]!.hand.length > 7; i++) passive(engine);
    expect(state.seats[0]!.hand).toHaveLength(7);
  });
  it("a crypt card goes to the uncontrolled region, shown to all", () => {
    const { state, engine } = game();
    play(engine, "Hidden Elder");
    toChoice(engine, state);
    engine.choose(ids(engine).find((i) => i.endsWith(":namedFind:C9"))!);
    expect(state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("C9");
    expect(state.seats[0]!.crypt).toHaveLength(0);
    expect(state.knowledge?.[state.seats[1]!.id]).toContain("C9");
    expect(state.knowledge?.[state.seats[2]!.id]).toContain("C9");
  });
  it("LSJ 20001120: not replaced until the action ends", () => {
    const { state, engine } = game();
    play(engine, "Cloak the Gathering");
    expect(state.seats[0]!.hand.map((c) => c.id)).toEqual([]);
    toChoice(engine, state);
    // Still unreplaced while the action is live.
    expect(state.seats[0]!.hand.map((c) => c.id)).toEqual([]);
    engine.choose(ids(engine).find((i) => i.endsWith(":namedFind:none"))!);
    finish(engine, state);
    expect(state.seats[0]!.hand.length).toBeGreaterThan(0);
  });
  it("LSJ 20101021: replaced only once the action has ended", () => {
    const { state, engine } = game();
    play(engine, "Cloak the Gathering");
    let checked = 0;
    for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) {
      expect(state.seats[0]!.hand).toHaveLength(0);
      checked++;
      passive(engine);
    }
    expect(checked).toBeGreaterThan(1);
    expect(state.seats[0]!.hand.length).toBeGreaterThan(0);
  });
  it("LSJ 20001120: a blocked action replaces it too, but only after the combat", () => {
    const { state, engine } = game((s) => {
      const b = s.seats[1]!.minions[0]!;
      b.locked = false;
      b.attached.push({ card: { id: "ic", name: "Test Intercept" }, statics: { intercept: 2 }, tags: [], locked: false } as unknown as MinionState["attached"][number]);
    });
    play(engine, "Cloak the Gathering");
    let blocked = false;
    for (let i = 0; i < 300 && actionFrame(state) && engine.decision(); i++) {
      // The +1 stealth needs intercept: give it to the blocker.
      expect(state.seats[0]!.hand).toHaveLength(0);
      const block = ids(engine).find((o) => o.startsWith("block:"));
      if (block && !blocked) { blocked = true; engine.choose(block); } else passive(engine);
    }
    expect(blocked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    // Replaced, and no search happened: only the one replacement draw.
    expect(state.seats[0]!.hand.map((c) => c.id)).toEqual(["l1"]);
    expect(state.seats[0]!.library.map((c) => c.id)).toEqual(["l2", "l3"]);
  });
});
