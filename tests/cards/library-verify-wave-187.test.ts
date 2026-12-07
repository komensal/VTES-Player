/**
 * Wave 187 — Target Hand / Head / Leg (101938-101940), rulings:
 *  - PIB 20121031: "If it is canceled, any blood cost (eg. Terror Frenzy)
 *    has to be paid."
 *  - RTR 19960221: an aim "can be played on a strike that does no damage,
 *    even a dodge or a combat ends, but has no effect in that case."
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
function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function walkTo(engine: VtesEngine, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
function walkUntil(engine: VtesEngine, pred: () => boolean, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    if (pred()) return true;
    const dp = engine.decision();
    if (!dp) return pred();
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return pred();
}

/** Alice's V1 (aim player) vs Bob's M; Bob may hold Terror Frenzy at superior. */
function setup(aim: string, opts: { frenzy?: boolean; bobCards?: string[]; strength?: number; mDisc?: Record<string, "basic" | "superior"> }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: {}, blood: 5, capacity: 8, strength: opts.strength ?? 1 });
  Object.assign(find(state, "M"), {
    disciplines: opts.mDisc ?? (opts.frenzy ? { ani: "superior" } : {}),
    blood: 5, capacity: 8, strength: 1,
  });
  state.seats[0]!.hand.push({ id: "a0", name: aim });
  const bob = state.seats[1]!;
  bob.hand = [];
  if (opts.frenzy) bob.hand.push({ id: "fr", name: "Terror Frenzy" });
  (opts.bobCards ?? []).forEach((n, i) => bob.hand.push({ id: `b${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("PIB 20121031: a canceled aim still costs its blood (Terror Frenzy +1)", () => {
  for (const [name, n] of [["Target Hand", 2], ["Target Head", 1], ["Target Leg", 2]] as const) {
    it(`PIB 20121031: ${name} canceled under Terror Frenzy — the +1 blood is still paid; control without it pays nothing`, () => {
      const run = (frenzy: boolean) => {
        const g = setup(name, {
          frenzy,
          bobCards: Array.from({ length: n }, () => "Soak"),
        });
        if (frenzy) {
          expect(walkTo(g.engine, "play:Terror Frenzy:superior")).toBe(true);
          const dp = g.engine.decision()!;
          runTrace(g.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith("play:Terror Frenzy:superior"))!.id]]);
          // Alice (the aim player) is the one Frenzy taxes.
        }
        expect(walkTo(g.engine, `play:${name}`)).toBe(true);
        const before = find(g.state, "V1").blood;
        const dpA = g.engine.decision()!;
        expect(dpA.seat).toBe("Alice");
        runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith(`play:${name}`))!]]);
        expect(walkTo(g.engine, "cancelpay:", 8)).toBe(true);
        runTrace(g.engine, [["Bob", ids(g.engine).find((o) => o.startsWith("cancelpay:"))!]]);
        walkUntil(g.engine, () => combat(g.state)?.step === "press" || !combat(g.state));
        // Canceled: no aim effect either way.
        expect(combat(g.state)?.aimRiders?.acting.length ?? 0).toBe(0);
        return before - find(g.state, "V1").blood;
      };
      // Both runs include M's own 1-damage hand strike on V1; the DIFFERENCE
      // is exactly the +1 blood Terror Frenzy put on the canceled aim.
      const control = run(false);
      expect(run(true) - control).toBe(1);
    });
  }
});

describe("RTR 19960221: an aim on a strike that does no damage has no effect", () => {
  for (const name of ["Target Hand", "Target Leg"]) {
    it(`RTR 19960221: ${name} is playable on a zero-damage strike and does nothing`, () => {
      const g = setup(name, { strength: 0 });
      expect(walkTo(g.engine, `play:${name}`)).toBe(true);
      runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith(`play:${name}`))!]]);
      walkUntil(g.engine, () => combat(g.state)?.step === "press" || !combat(g.state));
      const cf = combat(g.state);
      // negative space: no -1 strength, no maneuver/press restriction, M untouched
      expect(cf?.strengthBonus?.opposing ?? 0).toBe(0);
      expect(cf?.moveDisciplines?.opposing ?? null).toBeNull();
      expect(find(g.state, "M").blood).toBe(5);
    });
  }

  it("RTR 19960221: Target Head on a dodged strike — the +2 and the riders (no press bar, no range) never fire", () => {
    const g = setup("Target Head", { bobCards: ["Vampiric Speed"], mDisc: { cel: "basic" } });
    expect(walkTo(g.engine, "play:Target Head")).toBe(true);
    runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith("play:Target Head"))!]]);
    // Bob dodges when strikes are chosen.
    expect(walkTo(g.engine, "play:Vampiric Speed")).toBe(true);
    const dp = g.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    runTrace(g.engine, [["Bob", dp.options.find((o) => o.id.startsWith("play:Vampiric Speed"))!.id]]);
    walkUntil(g.engine, () => combat(g.state)?.step === "press" || !combat(g.state));
    expect(find(g.state, "M").blood).toBe(5);
    const cf = combat(g.state);
    expect(cf?.noAdditionalStrikes?.opposing ?? false).toBe(false);
    expect(cf?.pendingSetRange?.length ?? 0).toBe(0);
  });

  it("RTR 19960221: CONTROL — Target Head with no dodge does damage (+2) and bars the victim", () => {
    const g = setup("Target Head", {});
    expect(walkTo(g.engine, "play:Target Head")).toBe(true);
    runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith("play:Target Head"))!]]);
    walkUntil(g.engine, () => find(g.state, "M").blood < 5);
    expect(find(g.state, "M").blood).toBe(2);
  });
});
