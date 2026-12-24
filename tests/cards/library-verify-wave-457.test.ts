/**
 * Wave 457 (section 3, 10:40 batch): Ecstatic Agony (100611, rebuilt whole).
 * "+1 stealth action. [aus] Put this card on this acting vampire. Each round
 *  of combat, this vampire gets +X strength, where X is the amount of damage
 *  successfully inflicted on this vampire in the previous round of this
 *  combat. [AUS] As above, and once per combat, this vampire may press to
 *  continue combat if any damage has been successfully inflicted on him or
 *  her in the current round." (no rulings)
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function until(engine: VtesEngine, predicate: () => boolean, max = 200): void {
  for (let i = 0; i < max && !predicate(); i++) {
    const dp = engine.decision();
    if (predicate()) return;
    const option = dp?.options.find((o) => o.id === "pass") ?? dp?.options.find((o) => o.id === "strike:hand");
    if (!option) throw new Error(`no pass or strike at ${dp?.window}`);
    engine.choose(option.id);
  }
  expect(predicate()).toBe(true);
}

function game(level: "basic" | "superior" | null): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = level ? { aus: level } : {};
  v1.blood = 6;
  v1.capacity = 9;
  state.seats[0]!.hand = [{ id: "ea", name: "Ecstatic Agony" }];
  state.seats[0]!.library = [];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const plays = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("play:Ecstatic Agony"));

function attach(level: "basic" | "superior"): { state: GameState; engine: VtesEngine } {
  const g = game(level);
  g.engine.choose(plays(g.engine).find((i) => i.includes(`:${level}:`))!);
  until(g.engine, () => g.state.seats[0]!.minions[0]!.attached.some((p) => p.card.id === "ea"));
  until(g.engine, () => !g.state.frames.some((f) => f.kind === "action"));
  return g;
}

function combat(state: GameState): CombatFrame {
  const cf = state.frames.find((f) => f.kind === "combat");
  if (!cf || cf.kind !== "combat") throw new Error("no combat");
  return cf;
}

function intoCombat(g: { state: GameState; engine: VtesEngine }): void {
  const v1 = g.state.seats[0]!.minions[0]!;
  v1.locked = false;
  v1.cannotRepeat = [];
  v1.playedSinceUnlock = [];
  g.state.seats[1]!.minions.find((m) => m.id === "M")!.strength = 3;
  g.engine.choose("bleed:V1");
  until(g.engine, () => ids(g.engine).includes("block:M"));
  g.engine.choose("block:M");
  until(g.engine, () => g.state.frames.some((f) => f.kind === "combat"));
}
const strengthOf = (e: VtesEngine, cf: CombatFrame): number =>
  (e as unknown as { strikeStrength(cf: CombatFrame, s: "acting" | "opposing"): number }).strikeStrength(cf, "acting");

describe("Ecstatic Agony (100611) — played", () => {
  it("[aus] needs Auspex: basic offers only basic, superior offers both, none offers nothing", () => {
    expect(plays(game("basic").engine).some((i) => i.includes(":basic:"))).toBe(true);
    expect(plays(game("basic").engine).some((i) => i.includes(":superior:"))).toBe(false);
    expect(plays(game("superior").engine).some((i) => i.includes(":superior:"))).toBe(true);
    expect(plays(game(null).engine)).toEqual([]);
  });

  it("+1 stealth and the card stays on the acting vampire", () => {
    const g = attach("basic");
    expect(g.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(g.state.seats[0]!.minions[0]!.attached.map((p) => p.card.name)).toContain("Ecstatic Agony");
  });

  it("basic carries the strength rider only; superior adds the once-per-combat press", () => {
    const b = attach("basic").state.seats[0]!.minions[0]!.attached.find((p) => p.card.id === "ea")!;
    const s = attach("superior").state.seats[0]!.minions[0]!.attached.find((p) => p.card.id === "ea")!;
    expect(b.statics.strengthFromPrevRoundDamage).toBe(true);
    expect(b.statics.pressOnDamagedOncePerCombat).toBeUndefined();
    expect(s.statics.strengthFromPrevRoundDamage).toBe(true);
    expect(s.statics.pressOnDamagedOncePerCombat).toBe(true);
  });
});

describe("Ecstatic Agony (100611) — in combat", () => {
  it("+X strength where X = damage inflicted in the PREVIOUS round (round 1: none; later: the amount)", () => {
    const g = attach("basic");
    intoCombat(g);
    const cf = combat(g.state);
    const base = g.state.seats[0]!.minions[0]!.strength;
    expect(strengthOf(g.engine, cf)).toBe(base); // round 1: nothing inflicted yet
    cf.damagePrevRound = { acting: 2, opposing: 0 };
    expect(strengthOf(g.engine, cf)).toBe(base + 2);
    cf.damagePrevRound = { acting: 0, opposing: 5 }; // damage to the OTHER side does not count
    expect(strengthOf(g.engine, cf)).toBe(base);
  });

  it("a vampire without the card gets no bonus from the same record (positive control above)", () => {
    const g = game("basic");
    intoCombat(g);
    const cf = combat(g.state);
    const base = g.state.seats[0]!.minions[0]!.strength;
    cf.damagePrevRound = { acting: 2, opposing: 0 };
    expect(strengthOf(g.engine, cf)).toBe(base);
  });

  it("the round boundary records the damage of the round that just ended", () => {
    const g = attach("basic");
    intoCombat(g);
    combat(g.state).presses.acting = 3;
    let inflicted = 0;
    let recorded: number | undefined;
    for (let i = 0; i < 300 && recorded === undefined; i++) {
      const cf = g.state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
      if (!cf) break;
      inflicted = Math.max(inflicted, cf.damageTakenThisRound.acting);
      if (cf.round > 1) { recorded = cf.damagePrevRound?.acting; break; }
      const dp = g.engine.decision();
      const o = dp?.options.find((x) => x.id === "press:continue") ?? dp?.options.find((x) => x.id === "pass") ?? dp?.options.find((x) => x.id === "strike:hand");
      if (!o) break;
      g.engine.choose(o.id);
    }
    expect(inflicted).toBeGreaterThan(0);
    expect(recorded).toBe(inflicted);
  });

  it("[AUS] press-to-continue is offered once per combat, only after damage this round", () => {
    const g = attach("superior");
    intoCombat(g);
    const cf = combat(g.state);
    expect(cf.damagePressLeft?.acting).toBe(1);
    cf.step = "press";
    cf.awaiting = "acting";
    cf.willContinue = false;
    cf.damageTakenThisRound = { acting: 0, opposing: 0 };
    expect(ids(g.engine)).not.toContain("press:continue"); // no damage yet: negative
    cf.damageTakenThisRound = { acting: 1, opposing: 0 };
    expect(ids(g.engine)).toContain("press:continue"); // positive control
    g.engine.choose("press:continue");
    expect(combat(g.state).damagePressLeft?.acting).toBe(0);
  });

  it("basic gets no press from the damage", () => {
    const g = attach("basic");
    intoCombat(g);
    const cf = combat(g.state);
    expect(cf.damagePressLeft?.acting).toBe(0);
    cf.step = "press";
    cf.awaiting = "acting";
    cf.willContinue = false;
    cf.damageTakenThisRound = { acting: 2, opposing: 0 };
    expect(ids(g.engine)).not.toContain("press:continue");
  });
});
