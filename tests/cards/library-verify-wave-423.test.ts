/**
 * Wave 423 - ruling-id coverage for Death Seeker (100510), Disengage
 * (100554), Glaser Rounds (100836), Dragon's Breath Rounds (100580).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function cframe(state: GameState): CombatFrame {
  const f = state.frames.find((x) => x.kind === "combat");
  if (f?.kind !== "combat") throw new Error("no combat frame");
  return f;
}
function settle(engine: VtesEngine, stop: () => boolean, limit = 40): void {
  for (let i = 0; i < limit; i++) {
    if (stop()) return;
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
}
function toCombat(state: GameState): VtesEngine {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return engine;
}

describe("Death Seeker (100510)", () => {
  function setup(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    find(state, "V1").blood = 5;
    find(state, "W").blood = 5;
    find(state, "V1").clan = "Gangrel antitribu";
    find(state, "W").clan = "Salubri antitribu";
    state.seats[0]!.hand = [{ id: "a1", name: "Leathery Hide" }];
    state.seats[1]!.hand = [{ id: "b1", name: "Death Seeker" }];
    return { state, engine: toCombat(state) };
  }
  function walkTo(engine: VtesEngine, prefix: string): boolean {
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return false;
  }
  function offeredAfterHide(mutate?: (cf: CombatFrame) => void): boolean {
    const { state, engine } = setup();
    expect(walkTo(engine, "play:Leathery Hide")).toBe(true);
    if (mutate) mutate(cframe(state));
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Leathery Hide"))!]]);
    return walkTo(engine, "play:Death Seeker");
  }

  it("prints 'a vampire can play only one Death Seeker each round': positive control", () => {
    expect(offeredAfterHide()).toBe(true);
  });

  it("only one each round: a vampire that already played one is not offered a second", () => {
    expect(
      offeredAfterHide((cf) => {
        cf.playedHistory = [{ name: "Death Seeker", minion: "W", round: cf.round }];
      }),
    ).toBe(false);
  });

  it("the limit is per vampire and per round: another vampire's, or an earlier round's, does not bar it", () => {
    expect(
      offeredAfterHide((cf) => {
        cf.playedHistory = [{ name: "Death Seeker", minion: "V1", round: cf.round }];
      }),
    ).toBe(true);
    expect(
      offeredAfterHide((cf) => {
        cf.playedHistory = [{ name: "Death Seeker", minion: "W", round: cf.round - 1 }];
      }),
    ).toBe(true);
  });
  // LSJ 20100206 (a cancelled strike -> another strike is chosen): NOT asserted here - fixture never reached a live strike choice; left open.
});

describe("Dragon's Breath Rounds (100580) - ruling ids", () => {
  function equipGun(state: GameState): void {
    const h = testRegistry[".44 Magnum"]!;
    find(state, "V1").attached.push({
      card: { id: "gun1", name: ".44 Magnum" }, locked: false, usedThisPhase: false,
      statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
    });
  }
  function setupFight(holder: number, card: string): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 10, strength: 1 });
    equipGun(state);
    state.seats[holder]!.hand.push({ id: "db1", name: card });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const isGun = (o: string): boolean => o.startsWith("ability:") && o.endsWith(":strike");
    for (let i = 0; i < 60 && !ids(engine).some(isGun); i++) {
      const dp = engine.decision(); if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    runTrace(engine, [["Alice", ids(engine).find(isGun)!]]);
    for (let i = 0; i < 60 && !ids(engine).includes("strike:hand"); i++) {
      const dp = engine.decision(); if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    runTrace(engine, [["Bob", "strike:hand"]]);
    return { state, engine };
  }
  function offered(holder: number): boolean {
    return ids(setupFight(holder, "Dragon's Breath Rounds").engine).some((o) => o.startsWith("play:Dragon's Breath Rounds"));
  }
  it("LSJ 20020425: not playable on an opponent's weapon (control: owner's hand is offered it)", () => {
    expect(offered(0)).toBe(true);
    expect(offered(1)).toBe(false);
  });
});

describe("Caseless Rounds (100304) - printed cost", () => {
  it("costs 1 pool (and nothing else): the pool drops by exactly 1 when played", () => {
    const { state, engine } = (() => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
      Object.assign(find(state, "M"), { blood: 30, strength: 1 });
      const h = testRegistry[".44 Magnum"]!;
      find(state, "V1").attached.push({
        card: { id: "gun1", name: ".44 Magnum" }, locked: false, usedThisPhase: false,
        statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
      });
      state.seats[0]!.hand.push({ id: "cr1", name: "Caseless Rounds" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      return { state, engine };
    })();
    const isGun = (o: string): boolean => o.startsWith("ability:") && o.endsWith(":strike");
    const walk = (want: (i: string[]) => boolean): void => {
      for (let i = 0; i < 60 && !want(ids(engine)); i++) {
        const dp = engine.decision(); if (!dp) break;
        runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      }
    };
    walk((i) => i.some(isGun));
    runTrace(engine, [["Alice", ids(engine).find(isGun)!]]);
    walk((i) => i.includes("strike:hand"));
    runTrace(engine, [["Bob", "strike:hand"]]);
    const play = ids(engine).find((o) => o.startsWith("play:Caseless Rounds"))!;
    const poolBefore = state.seats[0]!.pool;
    const bloodBefore = find(state, "V1").blood;
    runTrace(engine, [["Alice", play]]);
    expect(state.seats[0]!.pool).toBe(poolBefore - 1);
    expect(find(state, "V1").blood).toBe(bloodBefore);
  });
});
