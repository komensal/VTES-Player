/**
 * Wave 432 — Dark Influences (100493): one named test per ruling id that
 * `rules:lookup` prints for it (G00058 Cancel, G00061 Cancel an action).
 * The base behaviour is in out-of-turn-cancels.test.ts; this file adds the
 * ruling-named assertions, each with a positive control.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { makeMinion } from "../engine/fixtures.ts";

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const ash = (state: GameState, seat: number): string[] =>
  (state.seats[seat]!.ashHeap ?? []).map((c) => c.name);
const turn = (state: GameState) => {
  const t = state.frames[0]!;
  if (t.kind !== "turn") throw new Error("fixture");
  return t;
};
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  return true;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    step(engine);
  }
  return false;
}

/** Alice (V1) bleeds Bob; Bob blocks with M; the table is in combat. */
function intoCombat(dark: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: {}, blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5, strength: 1 });
  state.seats[0]!.hand.push({ id: "x0", name: "Dodge" }, { id: "x1", name: "Dodge" });
  state.seats[0]!.library.push({ id: "lib1", name: "Conditioning" });
  if (dark) state.seats[2]!.hand.push({ id: "dk1", name: "Dark Influences" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

/** Alice plays Dodge; stops where Carol may play Dark Influences. */
function dodgeToCancelWindow(dark: boolean) {
  const g = intoCombat(dark);
  expect(walkTo(g.engine, "play:Dodge")).toBe(true);
  g.engine.choose(g.engine.decision()!.options.find((o) => o.id.startsWith("play:Dodge"))!.id);
  return g;
}

describe("Dark Influences (100493) — rulings", () => {
  it("LSJ 20061207 / LSJ 20061013: the cancel is offered at once in the as-played window — only pass and the cancel, nothing else", () => {
    const { engine } = dodgeToCancelWindow(true);
    expect(walkTo(engine, "play:Dark Influences")).toBe(true);
    const dp = engine.decision()!;
    expect(dp.window).toBe("card.asPlayed");
    expect(dp.seat).toBe("Carol");
    expect(dp.options.map((o) => o.id).filter((o) => o !== "pass")).toEqual(["play:Dark Influences:-:dk1"]);
    // Control: without the card in hand Carol is offered only pass.
    const bare = dodgeToCancelWindow(false);
    for (let i = 0; i < 6 && bare.engine.decision()?.window === "card.asPlayed"; i++) {
      if (bare.engine.decision()!.seat === "Carol") expect(ids(bare.engine)).toEqual(["pass"]);
      step(bare.engine);
    }
  });

  it("LSJ 20080630 / LSJ 20011023: a canceled Dodge loses its 'do not replace until after combat' — it is replaced normally, at once", () => {
    const { state, engine } = dodgeToCancelWindow(true);
    const before = state.seats[0]!.hand.length;
    expect(walkTo(engine, "play:Dark Influences")).toBe(true);
    engine.choose("play:Dark Influences:-:dk1");
    for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) step(engine);
    expect(state.seats[0]!.hand.length).toBeGreaterThanOrEqual(before);
    // Nothing is held for after combat; the library card is already drawn.
    expect(combat(state)?.drawAfterCombat ?? []).toEqual([]);
    expect(state.seats[0]!.library.map((c) => c.id)).toEqual([]);
    expect(state.seats[0]!.hand.map((c) => c.id)).toContain("lib1");
    expect(ash(state, 0)).toContain("Dodge");
    // Positive control (wave 431): an UNcanceled Dodge holds the draw on the combat frame.
    const ok = dodgeToCancelWindow(false);
    for (let i = 0; i < 6 && combat(ok.state)?.drawAfterCombat?.length !== 1; i++) step(ok.engine);
    expect(combat(ok.state)!.drawAfterCombat).toEqual(["Alice"]);
    expect(ok.state.seats[0]!.library.map((c) => c.id)).toContain("lib1");
  });

  it("ANK 20190104 / LSJ 19980212: the canceled card has still been played — in the ash heap, and not offered again this turn", () => {
    const { state, engine } = dodgeToCancelWindow(true);
    expect(walkTo(engine, "play:Dark Influences")).toBe(true);
    engine.choose("play:Dark Influences:-:dk1");
    for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) step(engine);
    expect(ash(state, 0)).toContain("Dodge");
    expect(turn(state).barredNames).toEqual(["Dodge"]);
    // The second Dodge in Alice's hand is never offered again this turn.
    for (let i = 0; i < 60 && engine.decision(); i++) {
      expect(ids(engine).some((o) => o.startsWith("play:Dodge"))).toBe(false);
      step(engine);
    }
    // Control: with no cancel, the first Dodge is offered at all.
    const ok = intoCombat(false);
    expect(walkTo(ok.engine, "play:Dodge")).toBe(true);
  });

  it("LSJ 20030224: a canceled limited bleed bonus does not trigger the limit — another limited bonus can still be played", () => {
    const bleed: Array<[string, string]> = [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ];
    const mk = (cancel: boolean) => {
      const state = threeSeatGame();
      state.seats[0]!.hand.push({ id: "bd", name: "Bonding" });
      if (cancel) state.seats[2]!.hand.push({ id: "dk1", name: "Dark Influences" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [...bleed, ["Alice", "play:Conditioning:basic:V1:c1"]]);
      return { state, engine };
    };
    const limited = (engine: VtesEngine) => ids(engine).some((o) => o.startsWith("play:Bonding"));
    // Canceled: the limit is not spent, Bonding is offered afterwards.
    const c = mk(true);
    runTrace(c.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "play:Dark Influences:-:dk1"]]);
    let offered = false;
    for (let i = 0; i < 12 && c.engine.decision(); i++) {
      if (c.engine.decision()!.seat === "Alice" && limited(c.engine)) offered = true;
      step(c.engine);
    }
    expect(offered).toBe(true);
    // Control: a resolved Conditioning spends the limit, Bonding is never offered.
    const r = mk(false);
    let seen = false;
    for (let i = 0; i < 12 && r.engine.decision(); i++) {
      if (limited(r.engine)) seen = true;
      step(r.engine);
    }
    expect(seen).toBe(false);
  });

  it("LSJ 20060106: a card played as if from hand (a vampire's Echo store) can be canceled as played", () => {
    const state = threeSeatGame();
    const v2 = makeMinion("V2", "Alice", { disciplines: {}, blood: 5 });
    v2.capacity = 10;
    v2.stored = [{ id: "au", name: "Anarchist Uprising", owner: "Alice" }];
    state.seats[0]!.minions.push(v2);
    state.seats[2]!.hand.push({ id: "dk1", name: "Dark Influences" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Anarchist Uprising:basic:V2:au");
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(walkTo(engine, "play:Dark Influences", 6)).toBe(true);
    engine.choose("play:Dark Influences:-:dk1");
    for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) step(engine);
    expect(ash(state, 0)).toContain("Anarchist Uprising");
    expect(state.seats[2]!.pool).toBe(8);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Anarchist Uprising")).toBe(true);
  });

  // G00061 RTR 20001020 / ANK 20200813-2 / "If an action is canceled": not applicable —
  // Dark Influences cancels a minion CARD as it is played (Dodge, a stored card above),
  // not an action; it is not an "action cancel" card.
});
