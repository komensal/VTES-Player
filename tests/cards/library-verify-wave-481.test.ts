/**
 * Wave 481 — Firebrand (100736) torpor clause, Flurry of Action (100752)
 * LSJ 20060620 (group G00160).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler for ${name}`);
  return {
    card: { id, name },
    locked: false,
    controller,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
  };
}

describe("Firebrand (100736) — 'Burn this card if this anarch goes to torpor'", () => {
  function game(): GameState {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 6, blood: 3 });
    find(state, "V1").attached.push(inPlay("fb", "Firebrand", "Alice"));
    return state;
  }

  it("burns when its bearer goes to torpor", () => {
    const state = game();
    const engine = new VtesEngine(state, testRegistry);
    expect(find(state, "V1").attached.map((p) => p.card.id)).toContain("fb");
    (engine as unknown as { sendToTorpor(id: string): void }).sendToTorpor("V1");
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(find(state, "V1").attached.map((p) => p.card.id)).not.toContain("fb");
  });

  it("CONTROL: another vampire going to torpor leaves it in place", () => {
    const state = game();
    Object.assign(state.seats[0]!.minions[0]!, {});
    state.seats[0]!.minions.push(makeMinion("Y", "Alice", { sect: "anarch", capacity: 4 }));
    const engine = new VtesEngine(state, testRegistry);
    (engine as unknown as { sendToTorpor(id: string): void }).sendToTorpor("Y");
    expect(find(state, "Y").inTorpor).toBe(true);
    expect(find(state, "V1").attached.map((p) => p.card.id)).toContain("fb");
  });
});

describe("Flurry of Action (100752) — LSJ 20060620: draw as much as you can", () => {
  function setup(libSize: number): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blood: 4, capacity: 4, disciplines: { cel: "superior" } });
    state.seats[0]!.library = Array.from({ length: libSize }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
    state.seats[0]!.hand.push({ id: "fl1", name: "Flurry of Action" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function run(engine: VtesEngine): void {
    for (let i = 0; i < 8; i++) {
      const dp = engine.decision();
      if (!dp) return;
      const hit = dp.options.find((o) => o.id.startsWith("play:Flurry of Action:basic"));
      if (hit) { runTrace(engine, [["Alice", hit.id]]); break; }
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) return;
      engine.choose(pass.id);
    }
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp || dp.window === "turn.minion") return;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand");
      if (!pick) return;
      engine.choose(pick.id);
    }
  }

  it("an empty library draws nothing and the bleed still succeeds", () => {
    const { state, engine } = setup(0);
    const bob = state.seats[1]!.pool;
    const h0 = state.seats[0]!.hand.length;
    run(engine);
    expect(bob - state.seats[1]!.pool).toBe(1);
    expect(state.seats[0]!.hand.length).toBe(h0 - 1);
  });

  it("a one-card library draws that one card, not two", () => {
    const { state, engine } = setup(1);
    const h0 = state.seats[0]!.hand.length;
    run(engine);
    expect(state.seats[0]!.library.length).toBe(0);
    expect(state.seats[0]!.hand.length).toBe(h0);
  });

  it("CONTROL: a deep library draws the replacement plus two", () => {
    const { state, engine } = setup(10);
    const h0 = state.seats[0]!.hand.length;
    run(engine);
    expect(state.seats[0]!.library.length).toBe(7);
    expect(state.seats[0]!.hand.length).toBe(h0 + 2);
  });
});
