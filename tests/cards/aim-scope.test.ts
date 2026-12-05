/**
 * How LONG each aim clause lasts, and which strike it belongs to.
 *
 * Printed text (data/vtes-raw.json):
 * - Target Head (101939): "THE STRIKE does +2 damage ... cannot use any
 *   additional strikes or presses THIS ROUND ... A minion may play only one
 *   aim EACH STRIKE."
 * - Target Hand (101938): "If any damage from THIS STRIKE is successfully
 *   inflicted ..., he or she gets -1 strength THIS ACTION".
 * - Target Leg (101940): "... may use maneuvers or presses only if they
 *   require [obf], [tha] or [FLIGHT] THIS ACTION."
 * - Target Vitals (101942): "... they cannot press THIS ROUND".
 */

import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, canUseCombatPress } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function combat(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function step(engine: VtesEngine): boolean {
  const dp = engine.decision();
  if (!dp) return false;
  runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  return true;
}

function walkUntil(engine: VtesEngine, pred: () => boolean, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    if (pred()) return true;
    if (!step(engine)) break;
  }
  return pred();
}

function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  return walkUntil(engine, () => optionIds(engine).some((o) => o.startsWith(prefix)), limit);
}

function intoCombat(names: string[], strength = 1) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: {}, blood: 8, capacity: 8, strength });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 8, capacity: 8, strength: 1 });
  const alice = state.seats.find((s) => s.id === "Alice")!;
  names.forEach((name, i) => alice.hand.push({ id: `a${i}`, name }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

function playAim(engine: VtesEngine, name: string): void {
  expect(walkTo(engine, `play:${name}`)).toBe(true);
  runTrace(engine, [["Alice", optionIds(engine).find((o) => o.startsWith(`play:${name}`))!]]);
}

const sides = (cf: CombatFrame) => {
  const mine = cf.acting === "V1" ? ("acting" as const) : ("opposing" as const);
  return { mine, victim: mine === "acting" ? ("opposing" as const) : ("acting" as const) };
};

describe("an aim belongs to ONE strike", () => {
  it("Target Head's +2 does not carry to an additional strike", () => {
    const { state, engine } = intoCombat(["Target Head"]);
    playAim(engine, "Target Head");
    const cf = combat(state)!;
    const { mine } = sides(cf);
    expect(walkUntil(engine, () => combat(state)?.aimStrikeBonus?.[mine] === 2)).toBe(true);
    cf.additionalStrikes[mine] = 1;
    expect(walkUntil(engine, () => combat(state)?.strikeRound === "additional")).toBe(true);
    // First strike: 1 + 2.
    expect(find(state, "M").blood).toBe(5);
    walkUntil(engine, () => combat(state)?.step === "press" || !combat(state));
    // Second strike: the bare hand strike, 1.
    expect(find(state, "M").blood).toBe(4);
  });

  it("an aim whose strike inflicted nothing does not wait for the next one", () => {
    const { state, engine } = intoCombat(["Target Vitals"], 0);
    playAim(engine, "Target Vitals");
    const cf = combat(state)!;
    const { mine } = sides(cf);
    expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1)).toBe(true);
    cf.additionalStrikes[mine] = 1;
    expect(walkUntil(engine, () => combat(state)?.strikeRound === "additional")).toBe(true);
    expect(combat(state)!.aimRiders?.[mine]).toHaveLength(0);
  });

  it("'one aim each STRIKE': an additional strike may be aimed again", () => {
    const { state, engine } = intoCombat(["Target Vitals", "Target Head"]);
    playAim(engine, "Target Vitals");
    const cf = combat(state)!;
    const { mine } = sides(cf);
    cf.additionalStrikes[mine] = 1;
    // Not a second aim on the same strike.
    walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1);
    expect(optionIds(engine).some((o) => o.startsWith("play:Target Head"))).toBe(false);
    expect(walkUntil(engine, () => combat(state)?.strikeRound === "additional")).toBe(true);
    expect(walkTo(engine, "play:Target Head", 10)).toBe(true);
  });
});

describe("'cannot press THIS ROUND'", () => {
  for (const name of ["Target Head", "Target Vitals"]) {
    it(`${name}: the press bar is gone in the next round`, () => {
      const { state, engine } = intoCombat([name]);
      playAim(engine, name);
      const cf = combat(state)!;
      const { mine, victim } = sides(cf);
      expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1)).toBe(true);
      expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 0)).toBe(true);
      expect(canUseCombatPress(combat(state)!, victim, true)).toBe(false);
      // The aiming minion presses to continue.
      combat(state)!.presses[mine] = 1;
      expect(walkTo(engine, "press:continue", 30)).toBe(true);
      runTrace(engine, [[engine.decision()!.seat, "press:continue"]]);
      expect(walkUntil(engine, () => combat(state)?.round === 2)).toBe(true);
      expect(canUseCombatPress(combat(state)!, victim, true)).toBe(true);
    });
  }
});

describe("'THIS ACTION' outlives the combat it was earned in", () => {
  function followUp(name: string) {
    const { state, engine } = intoCombat([name]);
    playAim(engine, name);
    const first = combat(state)!;
    const { mine } = sides(first);
    expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1)).toBe(true);
    expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 0)).toBe(true);
    combat(state)!.queuedFollowupCombat = { acting: first.acting, opposing: first.opposing };
    expect(walkUntil(engine, () => combat(state) !== undefined && combat(state) !== first)).toBe(true);
    const next = combat(state)!;
    return { state, engine, next, victim: sides(next).victim };
  }

  it("Target Hand: -1 strength in the second combat of the same action", () => {
    const { next, victim } = followUp("Target Hand");
    expect(next.strengthBonus[victim]).toBe(-1);
  });

  it("Target Leg: the maneuver/press restriction holds in the second combat", () => {
    const { next, victim } = followUp("Target Leg");
    expect(next.moveDisciplines?.[victim]).toEqual(["obf", "tha", "flight"]);
  });

  it("NEGATIVE SPACE: an aim that inflicted nothing carries nothing over", () => {
    const { state, engine } = intoCombat(["Target Hand"], 0);
    playAim(engine, "Target Hand");
    const first = combat(state)!;
    const { mine } = sides(first);
    expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1)).toBe(true);
    first.queuedFollowupCombat = { acting: first.acting, opposing: first.opposing };
    expect(walkUntil(engine, () => combat(state) !== undefined && combat(state) !== first)).toBe(true);
    expect(combat(state)!.strengthBonus[sides(combat(state)!).victim]).toBe(0);
  });
});

describe("[LSJ 20080409] a strike committed in the Determine Range step", () => {
  for (const name of ["Target Hand", "Target Head", "Target Leg", "Target Vitals"]) {
    it(`${name} is still playable in the Strike phase`, () => {
      const { state, engine } = intoCombat(["Thrown Gate", name]);
      find(state, "V1").disciplines = { pot: "basic" };
      expect(walkTo(engine, "play:Thrown Gate", 20)).toBe(true);
      runTrace(engine, [["Alice", optionIds(engine).find((o) => o.startsWith("play:Thrown Gate"))!]]);
      expect(walkTo(engine, `play:${name}`, 30)).toBe(true);
      expect(combat(state)!.step).toBe("chooseStrike");
    });
  }
});

describe("Target Head: 'you may set the range for the next round'", () => {
  it("asks at the next round, and the answer skips the range step [RTR 19970630]", () => {
    const { state, engine } = intoCombat(["Target Head"]);
    playAim(engine, "Target Head");
    const { mine } = sides(combat(state)!);
    expect(walkUntil(engine, () => combat(state)?.noAdditionalStrikes !== undefined &&
      combat(state)?.aimRiders?.[mine].length === 0 && combat(state)?.pendingSetRange?.length === 1)).toBe(true);
    combat(state)!.presses[mine] = 1;
    expect(walkTo(engine, "press:continue", 30)).toBe(true);
    runTrace(engine, [[engine.decision()!.seat, "press:continue"]]);
    expect(walkTo(engine, "choice:Target Head", 30)).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    runTrace(engine, [["Alice", optionIds(engine).find((o) => o.endsWith(":long"))!]]);
    expect(combat(state)!.range).toBe("long");
    expect(walkUntil(engine, () => combat(state)?.step !== "beforeRange")).toBe(true);
    expect(combat(state)!.step).not.toBe("range");
  });
});

describe("the opposing minion may discard combat cards to cancel", () => {
  const cost: Array<[string, number]> = [
    ["Target Hand", 2], ["Target Head", 1], ["Target Leg", 2],
  ];
  function withBobCards(name: string, count: number) {
    const game = intoCombat([name]);
    const bob = game.state.seats.find((s) => s.id === "Bob")!;
    bob.hand = Array.from({ length: count }, (_, i) => ({ id: `b${i}`, name: "Soak" }));
    playAim(game.engine, name);
    return game;
  }
  for (const [name, n] of cost) {
    it(`${name}: ${n} combat card(s) cancel it, and nothing is aimed`, () => {
      const { state, engine } = withBobCards(name, n);
      expect(walkTo(engine, "cancelpay:", 6)).toBe(true);
      expect(engine.decision()!.seat).toBe("Bob");
      const pay = optionIds(engine).find((o) => o.startsWith("cancelpay:"))!;
      expect(pay.split(":")[2]!.split(",")).toHaveLength(n);
      runTrace(engine, [["Bob", pay]]);
      walkUntil(engine, () => combat(state)?.step === "press" || !combat(state));
      expect(combat(state)?.aimRiders?.acting.length ?? 0).toBe(0);
      expect(combat(state)?.aimStrikeBonus?.acting ?? 0).toBe(0);
    });

    it(`${name}: NEGATIVE SPACE — ${n - 1} combat card(s) cannot cancel it`, () => {
      const { engine } = withBobCards(name, n - 1);
      expect(walkTo(engine, "cancelpay:", 6)).toBe(false);
    });
  }
});

describe("what counts as this strike, and as an aim played", () => {
  it("damage that is not strike damage fires no rider", () => {
    const { state, engine } = intoCombat(["Target Vitals"], 0);
    playAim(engine, "Target Vitals");
    const cf = combat(state)!;
    const { mine, victim } = sides(cf);
    expect(walkUntil(engine, () => combat(state)?.aimRiders?.[mine].length === 1)).toBe(true);
    cf.pendingDamage.push({ minion: "M", amount: 1, source: "V1", aggravated: false });
    cf.step = "damageResolution";
    expect(walkUntil(engine, () => find(state, "M").blood === 7)).toBe(true);
    expect(combat(state)?.aimRiders?.[mine]).toHaveLength(1);
    expect(combat(state)?.pressBarRound?.[victim] ?? false).toBe(false);
  });

  it("[ANK 20190104] a canceled aim has still been played: no second aim", () => {
    const { state, engine } = intoCombat(["Target Vitals", "Target Head"]);
    const bob = state.seats.find((s) => s.id === "Bob")!;
    bob.hand = [{ id: "b0", name: "Soak" }, { id: "b1", name: "Soak" }];
    playAim(engine, "Target Vitals");
    expect(walkTo(engine, "cancelpay:", 6)).toBe(true);
    runTrace(engine, [["Bob", optionIds(engine).find((o) => o.startsWith("cancelpay:"))!]]);
    expect(walkTo(engine, "strike:hand", 10)).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(optionIds(engine).some((o) => o.startsWith("play:Target Head"))).toBe(false);
  });

  it("[LSJ 20080409] not offered once the strike cannot be chosen (Immortal Grapple)", () => {
    const { state, engine } = intoCombat(["Target Head"]);
    expect(walkTo(engine, "play:Target Head")).toBe(true);
    combat(state)!.handStrikesOnly = true;
    expect(optionIds(engine).some((o) => o.startsWith("play:Target Head"))).toBe(false);
  });
});
