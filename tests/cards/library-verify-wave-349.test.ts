/**
 * Verification wave 349 — Direct Intervention (100545) cancel-group rulings.
 *
 * G00061 "Cancel an action": RTR 20001020, ANK 20200813-2 (an action card, a
 * recruit-ally action and an employ-retainer action can all be canceled).
 * G00058 "Cancel": ANK 20190104 / LSJ 19980212 (a canceled card has still
 * been played), LSJ 20011023 / LSJ 20080630 (held replacement released).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (engine: VtesEngine): string[] => engine.decision()!.options.map((o) => o.id);
function pick(engine: VtesEngine, prefix: string): void {
  const o = engine.decision()!.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix}; legal: ${ids(engine).join(", ")}`);
  engine.choose(o.id);
}
/** Alice plays `prefix`, everyone passes until Carol may cancel, Carol cancels, then pass out. */
function cancelIt(engine: VtesEngine, prefix: string, cancel: boolean): void {
  pick(engine, prefix);
  for (let i = 0; i < 6; i++) {
    const dp = engine.decision()!;
    if (dp.seat === "Carol" && dp.options.some((o) => o.id.startsWith("play:Direct Intervention"))) break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  if (cancel) pick(engine, "play:Direct Intervention");
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision();
    if (!dp || dp.window === "turn.minion" && dp.seat === "Alice") break;
    if (!cancel && dp.window !== "card.asPlayed") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("Direct Intervention cancels action-type cards (RTR 20001020 / ANK 20200813-2)", () => {
  function game(card: { id: string; name: string }, tweak: (v1: MinionState) => void) {
    const state = threeSeatGame();
    state.seats[0]!.hand.push(card);
    state.seats[2]!.hand.push({ id: "di1", name: "Direct Intervention" });
    tweak(find(state, "V1"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("ANK 20200813-2: an action card (Govern the Unaligned) is canceled — the acting minion does not lock, no bleed", () => {
    const g = game({ id: "g1", name: "Govern the Unaligned" }, (v) => Object.assign(v, { blood: 5 }));
    const pool = g.state.seats[1]!.pool;
    cancelIt(g.engine, "play:Govern the Unaligned:basic", true);
    expect(g.state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Govern the Unaligned")).toBe(true);
    expect(find(g.state, "V1").locked).toBe(false);
    expect(g.state.seats[1]!.pool).toBe(pool);
  });

  it("control: left uncanceled the same Govern locks the acting minion", () => {
    const g = game({ id: "g1", name: "Govern the Unaligned" }, (v) => Object.assign(v, { blood: 5 }));
    cancelIt(g.engine, "play:Govern the Unaligned:basic", false);
    expect(g.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(find(g.state, "V1").locked).toBe(true);
  });

  it("ANK 20200813-2: an employ-retainer action (Feral Hound) is canceled — the retainer does not enter play and the employer does not lock", () => {
    const g = game({ id: "fh", name: "Feral Hound" }, (v) =>
      Object.assign(v, { clan: "Ravnos", disciplines: { ani: "basic" }, blood: 5 }));
    cancelIt(g.engine, "play:Feral Hound:basic", true);
    expect(find(g.state, "V1").attached.some((p) => p.card.id === "fh")).toBe(false);
    expect(find(g.state, "V1").locked).toBe(false);
    expect((g.state.seats[0]!.ashHeap ?? []).map((c) => c.id)).toContain("fh");
  });

  it("control: uncanceled, the Feral Hound is employed", () => {
    const g = game({ id: "fh", name: "Feral Hound" }, (v) =>
      Object.assign(v, { clan: "Ravnos", disciplines: { ani: "basic" }, blood: 5 }));
    cancelIt(g.engine, "play:Feral Hound:basic", false);
    for (let i = 0; i < 40 && g.engine.decision() && !find(g.state, "V1").attached.some((p) => p.card.id === "fh"); i++) {
      const dp = g.engine.decision()!;
      g.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(g.state, "V1").attached.some((p) => p.card.id === "fh")).toBe(true);
  });

  it("RTR 20001020: Direct Intervention is offered against a recruit-ally action (Cry Wolf) and cancels it", () => {
    const g = game({ id: "cw", name: "Cry Wolf" }, (v) =>
      Object.assign(v, { clan: "Brujah", sect: "anarch", blood: 5, disciplines: { dom: "basic" } }));
    const play = ids(g.engine).find((o) => o.startsWith("play:Cry Wolf"));
    expect(play).toBeDefined();
    cancelIt(g.engine, play!.split(":").slice(0, 3).join(":"), true);
    expect(g.state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Cry Wolf")).toBe(true);
    expect(g.state.seats[0]!.minions.some((m) => m.id === "cw")).toBe(false);
    expect(find(g.state, "V1").locked).toBe(false);
  });

  it("control: uncanceled, Cry Wolf is recruited and the recruiter locks", () => {
    const g = game({ id: "cw", name: "Cry Wolf" }, (v) =>
      Object.assign(v, { clan: "Brujah", sect: "anarch", blood: 5, disciplines: { dom: "basic" } }));
    const play = ids(g.engine).find((o) => o.startsWith("play:Cry Wolf"))!;
    cancelIt(g.engine, play.split(":").slice(0, 3).join(":"), false);
    expect(g.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(find(g.state, "V1").locked).toBe(true);
  });
});
