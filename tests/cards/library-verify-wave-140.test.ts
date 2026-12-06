/** Equipment verify: Drum of Xipe Totec's maneuver and the Drawing Out the
 *  Beast ruling [RTR 20010710]; Codex of the Edenic Groundskeepers' granted
 *  bleed (+3, 1 blood); Changeling Skin Mask's "Unique". */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(s: GameState, id: string): MinionState {
  return s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
}
function equip(s: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push(p);
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function pass(e: VtesEngine): void {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
}

describe("Drum of Xipe Totec (100591)", () => {
  function intoCombat(restrictEquipment: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: {} });
    equip(state, "V1", "drum", "Drum of Xipe Totec");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  const maneuverOffered = (engine: VtesEngine, state: GameState): boolean => {
    for (let i = 0; i < 20 && combat(state) && engine.decision(); i++) {
      if (ids(engine).includes("maneuver:credit")) return true;
      pass(engine);
    }
    return false;
  };

  it("gives one OPTIONAL maneuver each combat (offered, and 'pass' stays available)", () => {
    const { state, engine } = intoCombat(false);
    expect(maneuverOffered(engine, state)).toBe(true);
    expect(ids(engine)).toContain("pass");
    runTrace(engine, [["Alice", "maneuver:credit"]]);
    expect(combat(state)!.range).toBe("long");
  });

  it("NEGATIVE SPACE: a bearer barred from equipment (Drawing Out the Beast) cannot spend the maneuver [RTR 20010710]", () => {
    const { state, engine } = intoCombat(true);
    // Drawing Out the Beast's "cannot use equipment" restriction on the bearer's side.
    const cf = combat(state)!;
    const side = cf.acting === "V1" ? "acting" : "opposing";
    expect(cf.restrict[side]).toBeDefined();
    cf.restrict[side].equipment = true;
    expect(maneuverOffered(engine, state)).toBe(false);
  });
});

describe("Drum of Xipe Totec (100591) — the granted Celerity [RTR 20010710]", () => {
  function run(barred: boolean): { offered: boolean; cel: string | undefined } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: {} });
    equip(state, "V1", "drum", "Drum of Xipe Totec");
    state.seats[0]!.hand.push({ id: "bl", name: "Blur" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const cf = combat(state)!;
    const side = cf.acting === "V1" ? "acting" : "opposing";
    if (barred) cf.restrict[side].equipment = true;
    let offered = false;
    for (let i = 0; i < 20 && combat(state) && engine.decision(); i++) {
      if (ids(engine).some((o) => o.startsWith("play:Blur:superior"))) offered = true;
      pass(engine);
    }
    return { offered, cel: undefined };
  }
  it("a superior [cel] card is offered with the Drum — and not once equipment is barred", () => {
    expect(run(false).offered).toBe(true);
    expect(run(true).offered).toBe(false);
  });
});

describe("Codex of the Edenic Groundskeepers (100374) — the granted bleed", () => {
  const ACT = "act:Codex of the Edenic Groundskeepers:cx:bleed:V1";
  function game(lockTargets: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    equip(state, "V1", "cx", "Codex of the Edenic Groundskeepers");
    if (lockTargets) for (const m of state.seats[1]!.minions) m.locked = true;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function bleedNow(lockTargets: boolean) {
    const { state, engine } = game(lockTargets);
    expect(ids(engine)).toContain(ACT);
    runTrace(engine, [["Alice", ACT]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    return { state, af, engine };
  }

  it("costs 1 blood", () => {
    const { state, engine } = bleedNow(false);
    const before = find(state, "V1").blood;
    for (let i = 0; i < 12 && engine.decision() && state.frames.some((f) => f.kind === "action"); i++) pass(engine);
    const paid = state.eventLog.filter((e) => e.type === "BloodBurned" && (e as { minion?: string }).minion === "V1");
    expect(paid.map((e) => (e as { amount: number }).amount)).toEqual([1]);
    expect(find(state, "V1").blood).toBeLessThan(before + 1);
  });

  it("+3 bleed when the target Methuselah controls no ready UNLOCKED minions — and none while one is", () => {
    const open = bleedNow(false);
    const closed = bleedNow(true);
    expect(currentBleed(closed.state, closed.af)).toBe(currentBleed(open.state, open.af) + 3);
  });

  it("NEGATIVE SPACE: a locked minion who is NOT ready is no reason either way — an unlocked torpid one does not count", () => {
    const { state, engine } = game(true);
    state.seats[1]!.minions[0]!.locked = false;
    state.seats[1]!.minions[0]!.inTorpor = true; // unlocked but not ready
    runTrace(engine, [["Alice", ACT]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    const open = bleedNow(false);
    expect(currentBleed(state, af)).toBe(currentBleed(open.state, open.af) + 3);
  });
});

describe("Codex of the Edenic Groundskeepers (100374) — fizzle [RTR 19960221]", () => {
  const ACT = "act:Codex of the Edenic Groundskeepers:cx:bleed:V1";
  function run(detach: boolean): number {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    equip(state, "V1", "cx", "Codex of the Edenic Groundskeepers");
    const engine = new VtesEngine(state, testRegistry);
    const pool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", ACT]]);
    if (detach) find(state, "V1").attached = [];
    for (let i = 0; i < 30 && engine.decision() && state.frames.some((f) => f.kind === "action"); i++) pass(engine);
    return pool - state.seats[1]!.pool;
  }
  it("the bleed resolves normally while the Codex is attached", () => {
    expect(run(false)).toBeGreaterThan(0);
  });
  it("…and fizzles (no pool lost) when the Codex is no longer attached at resolution", () => {
    expect(run(true)).toBe(0);
  });
});

describe("Changeling Skin Mask (100325) — Unique", () => {
  it("a second copy cannot be put on the same vampire's side: 'Unique' bars another copy in play", () => {
    const state = threeSeatGame();
    equip(state, "V1", "m1", "Changeling Skin Mask");
    state.seats[0]!.hand.push({ id: "m2", name: "Changeling Skin Mask" });
    Object.assign(find(state, "V1"), { blood: 5 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.startsWith("play:Changeling Skin Mask:"))).toBe(false);
    // control: with no copy in play it is offered
    const free = threeSeatGame();
    free.seats[0]!.hand.push({ id: "m2", name: "Changeling Skin Mask" });
    expect(ids(new VtesEngine(free, testRegistry)).some((o) => o.startsWith("play:Changeling Skin Mask:"))).toBe(true);
  });
});
