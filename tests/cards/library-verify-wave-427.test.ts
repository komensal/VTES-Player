/**
 * Din of the Damned (3.544, 100544): "Only usable on an undirected action as
 * the action is announced. Equipment and conviction cards cannot grant
 * intercept this action (any intercept they grant is lost). Reaction cards
 * (and powers) that grant intercept for this action cost an additional blood
 * or life."
 * Rulings: G00052 ANK 20190425 — an "as the action is announced" modifier is
 * played before modifiers that are not; ANK 20181208 — replace the action
 * card (if any) before playing it (not applicable: the hunt is a built-in
 * action, there is no action card to replace). docs/din-of-the-damned-design.md
 *
 * Conviction cards: the Imbued are not in the engine yet (parked change), so
 * "conviction cards cannot grant intercept" has no card to read it. Powers:
 * no power in the pool grants intercept as a play.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;
type Att = GameState["seats"][number]["minions"][number]["attached"][number];
const bike = (tags: string[]) =>
  ({ card: { id: "px", name: "Test Interceptor" }, statics: { intercept: 2 }, tags, counters: 0, locked: false }) as unknown as Att;

function table(opts: { mine?: string[]; theirs?: string[]; wAttached?: Att[]; first: string }) {
  const state = threeSeatGame();
  state.seats[0]!.hand = (opts.mine ?? []).map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = (opts.theirs ?? []).map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(v1(state), { blood: 2, capacity: 5, disciplines: {}, clan: testRegistry["Din of the Damned"]!.requiresClans?.()?.[0] ?? null });
  Object.assign(w(state), { blood: 6, capacity: 8, disciplines: { aus: "basic" } });
  w(state).attached = opts.wAttached ?? [];
  const engine = new VtesEngine(state, testRegistry);
  // An action modifier is offered in the effects window that follows the
  // announce cycle, not at the moment of announcement.
  runTrace(engine, [[ "Alice", opts.first], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
  return { state, engine };
}
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const dinId = (e: VtesEngine) => ids(e).find((i) => i.startsWith("play:Din of the Damned:"));
/** Play Din and let the play resolve: every seat passes on it. */
function playDin(e: VtesEngine) {
  runTrace(e, [["Alice", dinId(e)!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
}
/** Pass (never block) until `want` is offered; the seat is whoever is asked. */
function until(e: VtesEngine, want: string): boolean {
  for (let i = 0; i < 40; i++) {
    if (ids(e).includes(want)) return true;
    const dp = e.decision();
    if (!dp) return false;
    runTrace(e, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  return false;
}
const actionId = (s: GameState) => {
  const f = [...s.frames].reverse().find((x) => x.kind === "action");
  return f?.kind === "action" ? f.actionId : "";
};

describe("Din of the Damned", () => {
  it("is offered as an undirected hunt is announced, not on a directed bleed", () => {
    const hunt = table({ mine: ["Din of the Damned"], first: "hunt:V1" });
    expect(dinId(hunt.engine)).toBeDefined(); // positive control
    const bleed = table({ mine: ["Din of the Damned"], first: "bleed:V1" });
    expect(dinId(bleed.engine)).toBeUndefined();
  });

  it("is not offered once a block has been declared (positive control: offered before)", () => {
    const { engine } = table({ mine: ["Din of the Damned"], wAttached: [bike([])], first: "hunt:V1" });
    expect(dinId(engine)).toBeDefined();
    expect(until(engine, "block:W")).toBe(true);
    runTrace(engine, [["Bob", "block:W"]]);
    for (let i = 0; i < 15 && engine.decision(); i++) {
      expect(dinId(engine)).toBeUndefined();
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "strike:hand")?.id ?? dp.options.find((o) => o.id === "press:end")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id]]);
    }
  });

  it("equipment intercept is lost; the same intercept on a non-equipment card is not", () => {
    const withBike = (tags: string[], din: boolean) => {
      const t = table({ mine: din ? ["Din of the Damned"] : [], wAttached: [bike(tags)], first: "hunt:V1" });
      if (din) playDin(t.engine);
      return currentIntercept(t.state, actionId(t.state), "W");
    };
    expect(withBike(["equipment"], false)).toBe(2); // control: equipment counts without Din
    expect(withBike(["equipment"], true)).toBe(0); // lost with Din
    expect(withBike([], true)).toBe(2); // not equipment: Din does not touch it
  });

  it("a reaction that grants intercept costs 1 more blood; a non-granting one and a non-reaction do not", () => {
    const priceOf = (engine: VtesEngine, state: GameState, name: string, mode: "basic" | "superior" = "basic") =>
      engine.priceOf(testRegistry[name]!, mode, undefined, w(state)).blood;
    const base = table({ mine: [], first: "hunt:V1" });
    const lure = priceOf(base.engine, base.state, "Spirit's Touch");
    const din = table({ mine: ["Din of the Damned"], first: "hunt:V1" });
    playDin(din.engine);
    expect(priceOf(din.engine, din.state, "Spirit's Touch")).toBe(lure + 1);
    // negative space: a reaction that does not grant intercept, and a combat card
    expect(priceOf(din.engine, din.state, "Delaying Tactics")).toBe(priceOf(base.engine, base.state, "Delaying Tactics"));
    expect(priceOf(din.engine, din.state, "Torn Signpost")).toBe(priceOf(base.engine, base.state, "Torn Signpost"));
  });

  it("conditional equipment intercept is lost too; the same static on a non-equipment card is not", () => {
    const cond = (tags: string[]) =>
      ({ card: { id: "pc", name: "Test Conditional" }, statics: { conditional: [{ intercept: 2 }] }, tags, counters: 0, locked: false }) as unknown as Att;
    const run = (tags: string[], din: boolean) => {
      const t = table({ mine: din ? ["Din of the Damned"] : [], wAttached: [cond(tags)], first: "hunt:V1" });
      if (din) playDin(t.engine);
      return currentIntercept(t.state, actionId(t.state), "W");
    };
    expect(run(["equipment"], false)).toBe(2); // control
    expect(run(["equipment"], true)).toBe(0);
    expect(run([], true)).toBe(2);
  });

  it("a reaction played under Din really takes the extra blood (Spirit's Touch: 0 -> 1)", () => {
    const blockerBlood = (din: boolean) => {
      const t = table({ mine: din ? ["Din of the Damned"] : [], theirs: ["Spirit's Touch"], wAttached: [], first: "hunt:V1" });
      if (din) playDin(t.engine);
      expect(until(t.engine, "block:W")).toBe(true);
      runTrace(t.engine, [["Bob", "block:W"]]);
      const lure = (): string | undefined => ids(t.engine).find((x) => x.startsWith("play:Spirit's Touch:"));
      for (let k = 0; k < 20 && !lure() && t.engine.decision(); k++) {
        const dp = t.engine.decision()!;
        runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
      }
      const id = lure();
      expect(id).toBeDefined(); // stealth beats W's 0 intercept, so the Lure is needed
      const before = w(t.state).blood;
      runTrace(t.engine, [["Bob", id!]]);
      return before - w(t.state).blood;
    };
    expect(blockerBlood(true) - blockerBlood(false)).toBe(1);
  });
});
