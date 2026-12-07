/**
 * Verify wave 189 — ruling tests for Blood Fury / Blood Rage / Soul Burn.
 *
 * TOM 19960225: additional damage inherits the properties of the base damage.
 * LSJ 19980216: no protection from self-inflicted damage from a weapon.
 * LSJ 20040928 (first strike half): a foe's FIRST-STRIKE weapon strike is
 *   unaffected unless Soul Burn also has first strike; a later one is not.
 * ANK 20170519: nullifies only when the strike resolves (Rötschreck/Ivory Bow).
 * LSJ 20050628: the opponent cannot play prevention of that discipline.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const entry = (id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over });
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};

function game(aliceCards: string[], bobCards: string[] = []): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { tha: "superior" }, blood: 4, strength: 2 });
  Object.assign(find(state, "M"), { disciplines: { for: "superior", tha: "superior" }, blood: 4, strength: 0 });
  aliceCards.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
  bobCards.forEach((n, i) => state.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  return state;
}
function intoStrikes(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}
function playStrike(engine: VtesEngine, id: string): void {
  runTrace(engine, [["Alice", id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
}
const dmg = (state: GameState): string[] =>
  state.eventLog.filter((e) => e.type === "DamageInflicted")
    .map((e) => `${e.minion}/${e.amount}/${e.source ?? "environment"}`);
const offers = (engine: VtesEngine, frag: string): boolean =>
  engine.decision()!.options.some((o) => o.id.includes(frag));

describe("Blood Fury / Blood Rage — TOM 19960225: additional damage inherits the properties", () => {
  for (const [name, mode, total] of [["Blood Fury", "superior", 4], ["Blood Rage", "superior", 3]] as const) {
    it(`TOM 19960225: ${name} ${mode} — the +bonus damage is as unpreventable by [for] as the base`, () => {
      const state = game([name], ["Soak", "Rego Motum"]);
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, `play:${name}:${mode}:V1:a0`);
      runTrace(engine, [["Bob", "strike:hand"]]);
      expect(engine.decision()!.window).toBe("combat.damageResolution");
      // negative: the whole packet (base + additional) cannot be Soaked
      expect(offers(engine, "Soak")).toBe(false);
      // positive: a non-[for] prevention is still offered against it
      expect(offers(engine, "Rego Motum")).toBe(true);
      // the packet is the full base + additional amount
      expect(engine.decision()!.options.length).toBeGreaterThan(1);
      engine.choose("pass");
      expect(dmg(state)).toContain(`M/${total}/V1`);
    });
  }
  // TOM 19960225: Soul Burn — not applicable: it prints fixed 1R/2R, no additional damage.
});

describe("LSJ 19980216: no protection from self-inflicted weapon damage", () => {
  for (const name of ["Blood Fury", "Blood Rage", "Soul Burn"]) {
    it(`LSJ 19980216: ${name} nullifies the foe's Grenade damage but the bearer still takes its own 1`, () => {
      const state = game([name]);
      find(state, "M").attached.push(entry("g", "Grenade", { tags: ["weapon"] }));
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      const id = name === "Soul Burn" ? "play:Soul Burn:superior:V1:a0" : `play:${name}:superior:V1:a0`;
      playStrike(engine, id);
      runTrace(engine, [["Bob", "ability:Grenade:g:strike"]]);
      for (let i = 0; i < 40 && combat(state); i++) {
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      const d = dmg(state);
      // the grenade's 3 to V1 inflicted nothing…
      expect(d.some((x) => x.startsWith("V1/"))).toBe(false);
      // …but its close-range self damage to the bearer (environmental) landed
      expect(d).toContain("M/1/environment");
    });
  }
});

describe("LSJ 20040928: a first-strike weapon strike is unaffected unless Soul Burn has first strike too", () => {
  function run(foeFirst: boolean, burnFirst: boolean): string[] {
    const state = game(["Soul Burn"]);
    find(state, "M").attached.push(entry("gun1", ".44 Magnum", { tags: ["weapon", "gun"] }));
    const engine = new VtesEngine(state, testRegistry);
    intoStrikes(engine);
    combat(state)!.firstStrikeRound = { acting: burnFirst, opposing: foeFirst };
    playStrike(engine, "play:Soul Burn:superior:V1:a0");
    runTrace(engine, [["Bob", "ability:.44 Magnum:gun1:strike"]]);
    for (let i = 0; i < 40 && combat(state); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    return dmg(state);
  }
  it("LSJ 20040928: foe's FIRST-STRIKE weapon strike is unaffected — its damage lands", () => {
    expect(run(true, false)).toContain("V1/2/M");
  });
  it("LSJ 20040928: unless Soul Burn is also first strike — then the weapon is nullified", () => {
    expect(run(true, true).some((x) => x.startsWith("V1/"))).toBe(false);
  });
  it("LSJ 20040928: control — an ordinary (simultaneous) weapon strike IS nullified", () => {
    expect(run(false, false).some((x) => x.startsWith("V1/"))).toBe(false);
  });
});

describe("LSJ 20050628 / ANK 20170519 — all three cards", () => {
  for (const name of ["Blood Fury", "Blood Rage", "Soul Burn"]) {
    it(`LSJ 20050628: ${name} — no [for] prevention is offered at all (play or cycle); others and the control are`, () => {
      const state = game([name], ["Soak", "Rego Motum"]);
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, `play:${name}:superior:V1:a0`);
      runTrace(engine, [["Bob", "strike:hand"]]);
      expect(engine.decision()!.window).toBe("combat.damageResolution");
      const ids = engine.decision()!.options.map((o) => o.id);
      expect(ids.some((i) => i.includes("Soak"))).toBe(false); // no play, no cycle
      expect(ids.some((i) => i.includes("Rego Motum"))).toBe(true);
    });
    it(`ANK 20170519: ${name} — playing it nullifies nothing yet; the flag rides the strike`, () => {
      const state = game([name]);
      const engine = new VtesEngine(state, testRegistry);
      intoStrikes(engine);
      playStrike(engine, `play:${name}:superior:V1:a0`);
      const cf = combat(state)!;
      expect(cf.weaponDamageNullified.opposing).toBe(false);
      expect(cf.strikes.acting?.nullifyFoeWeapons).toBe(true);
    });
  }
});
