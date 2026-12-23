/** Contagion (wave 413): "+1 stealth action. Requires an infernal vampire.
 *  Unique. [dai] Put this card on this vampire. During each other
 *  Methuselah's unlock phase, they burn 1 pool if this vampire is ready.
 *  [DAI] As [dai] above, and once each combat, this vampire can strike: put
 *  1 corruption counter on the opposing minion; if the number of your
 *  corruption counters on the minion equals or exceeds their capacity or
 *  cost, you can burn those counters to steal the opposing minion after the
 *  resolution of this strike (ending combat)."
 *  docs/contagion-design.md */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Contagion";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

function setup(disc: Record<string, "inferior" | "superior">, infernal: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: disc, infernal });
  state.seats[0]!.hand = [{ id: "ct", name: N }];
  return state;
}
function run(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
const attached = (state: GameState) => find(state, "V1").attached.find((p) => p.card.name === N);
function played(disc: "inferior" | "superior") {
  const state = setup({ dai: disc }, true);
  const e = new VtesEngine(state, testRegistry);
  e.choose(plays(e).find((x) => x.includes(`:${disc === "superior" ? "superior" : "basic"}:`))!);
  run(e, state);
  return attached(state);
}

describe("Contagion — play and attach", () => {
  it("requires an infernal vampire (positive control: same fixture, infernal)", () => {
    expect(plays(new VtesEngine(setup({ dai: "inferior" }, false), testRegistry))).toEqual([]);
    expect(plays(new VtesEngine(setup({ dai: "inferior" }, true), testRegistry)).length).toBeGreaterThan(0);
  });
  it("[dai] puts the card on the vampire with the unlock-phase pool burn, and no strike", () => {
    const p = played("inferior")!;
    expect(p).toBeDefined();
    expect(p.statics.othersUnlockBurnPool).toBe(1);
    expect(p.statics.corruptionStrike).toBeUndefined();
  });
  it("[DAI] adds the corruption strike", () => {
    const p = played("superior")!;
    expect(p.statics.othersUnlockBurnPool).toBe(1);
    expect(p.statics.corruptionStrike).toBe(true);
  });
});

describe("Contagion — other Methuselahs burn 1 pool in their unlock phase while this vampire is ready", () => {
  function unlockOf(seat: string, mutate: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, capacity: 6 });
    find(state, "V1").attached.push({
      card: { id: "ct", name: N }, controller: "Alice", locked: false, usedThisPhase: false,
      statics: { othersUnlockBurnPool: 1 }, tags: [N],
    });
    const tf = state.frames[0]!;
    Object.assign(tf, { seat, phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false });
    mutate(state);
    const e = new VtesEngine(state, testRegistry);
    e.decision();
    return state;
  }
  const pool = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!.pool;

  it("Bob's unlock phase: Bob burns 1 pool", () => {
    expect(pool(unlockOf("Bob"), "Bob")).toBe(9);
  });
  it("Carol's unlock phase: Carol burns 1 pool, Bob does not", () => {
    const s = unlockOf("Carol");
    expect(pool(s, "Carol")).toBe(9);
    expect(pool(s, "Bob")).toBe(10);
  });
  it("the card's own controller burns nothing in their own unlock phase", () => {
    expect(pool(unlockOf("Alice"), "Alice")).toBe(10);
  });
  it("not while the vampire is in torpor (positive control above: ready)", () => {
    const s = unlockOf("Bob", (st) => { find(st, "V1").inTorpor = true; });
    expect(pool(s, "Bob")).toBe(10);
  });
  it("a LOCKED vampire is still ready (ready region), so the burn applies", () => {
    const s = unlockOf("Bob", (st) => { find(st, "V1").locked = true; });
    expect(pool(s, "Bob")).toBe(9);
  });
});

describe("Contagion [DAI] — the corruption strike", () => {
  /** V1 (Alice, acting, Contagion on it) bleeds Bob; M (Bob) blocks → combat. */
  function combat(opts: { statics?: object; mCapacity?: number; corruption?: Record<string, number>; ally?: boolean } = {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { blood: 5, capacity: 6 });
    v1.attached.push({
      card: { id: "ct", name: N }, controller: "Alice", locked: false, usedThisPhase: false,
      statics: { othersUnlockBurnPool: 1, corruptionStrike: true, ...(opts.statics ?? {}) }, tags: [N],
    });
    const bob = state.seats[1]!;
    const idx = bob.minions.findIndex((m) => m.id === "M");
    const m: MinionState = opts.ally
      ? makeAlly("M", "Bob", 2, { name: 'Felix "Fix" Hessian', blood: 2, capacity: 2 })
      : makeMinion("M", "Bob", { blood: 4, capacity: opts.mCapacity ?? 5 });
    if (opts.corruption) m.corruption = { ...opts.corruption };
    bob.minions[idx] = m;
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, e };
  }
  const corrupt = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("strike:corrupt:"));
  const cf = (s: GameState) => {
    const f = s.frames.find((x) => x.kind === "combat");
    return f?.kind === "combat" ? f : null;
  };
  /** Alice takes the corruption strike; Bob answers with `bobStrike`; resolve. */
  function strike(e: VtesEngine, s: GameState, bobStrike = "strike:hand") {
    e.choose(corrupt(e)[0]!);
    for (let i = 0; i < 6 && e.decision() && !ids(e).includes(bobStrike); i++) e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
    if (ids(e).includes(bobStrike)) e.choose(bobStrike);
    for (let i = 0; i < 30 && cf(s) && e.decision() && !ids(e).includes("press:end"); i++) {
      e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
    }
  }
  /** The rest of `strike` once Alice's strike is already chosen. */
  function strike2(e: VtesEngine, s: GameState) {
    for (let i = 0; i < 6 && e.decision() && !ids(e).includes("strike:hand"); i++) e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
    if (ids(e).includes("strike:hand")) e.choose("strike:hand");
    for (let i = 0; i < 30 && cf(s) && e.decision() && !ids(e).includes("press:end"); i++) e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
  }
  const corr = (s: GameState, who = "Alice") => find(s, "M").corruption?.[who] ?? 0;

  it("is offered at the choose-strike step (positive control for the cases below)", () => {
    const { e } = combat();
    expect(corrupt(e)).toEqual(["strike:corrupt:ct"]);
  });
  it("is not offered when the card carries only the [dai] clause", () => {
    const { e } = combat({ statics: { corruptionStrike: undefined } });
    expect(corrupt(e)).toEqual([]);
  });
  it("is not offered once it has been used this combat (once each combat)", () => {
    const { e, state } = combat();
    cf(state)!.usedThisCombat.push("ct");
    expect(corrupt(e)).toEqual([]);
  });
  it("is not offered when strikes other than hand strikes cannot be used", () => {
    const { e, state } = combat();
    cf(state)!.handStrikesOnly = true;
    expect(corrupt(e)).toEqual([]);
  });
  it("puts 1 of the card controller's corruption counters on the opposing minion, and spends the use", () => {
    const { e, state } = combat({ mCapacity: 5 });
    e.choose(corrupt(e)[0]!);
    expect(cf(state)!.usedThisCombat).toContain("ct");
    expect(corr(state)).toBe(0); // nothing happens until the strike resolves
    strike2(e, state);
    expect(corr(state)).toBe(1);
    expect(find(state, "M").controller).toBe("Bob");
  });
  it("counters below capacity: no steal, the combat goes on", () => {
    const { e, state } = combat({ mCapacity: 3, corruption: { Alice: 1 } });
    strike(e, state);
    expect(corr(state)).toBe(2);
    expect(find(state, "M").controller).toBe("Bob");
  });
  it("counters equal to capacity: steals the minion, burns the counters and ends combat", () => {
    const { e, state } = combat({ mCapacity: 2, corruption: { Alice: 1 } });
    strike(e, state);
    expect(find(state, "M").controller).toBe("Alice");
    expect(corr(state)).toBe(0);
    expect(cf(state)).toBeNull();
  });
  it("counters above capacity also steal", () => {
    const { e, state } = combat({ mCapacity: 1 });
    strike(e, state);
    expect(find(state, "M").controller).toBe("Alice");
    expect(cf(state)).toBeNull();
  });
  it("only YOUR counters count: another Methuselah's do not reach capacity", () => {
    const { e, state } = combat({ mCapacity: 2, corruption: { Carol: 1 } });
    strike(e, state);
    expect(corr(state)).toBe(1);
    expect(corr(state, "Carol")).toBe(1);
    expect(find(state, "M").controller).toBe("Bob");
  });
  it("an ally is stolen at its COST (pool cost 2), not its life", () => {
    const low = combat({ ally: true });
    strike(low.e, low.state);
    expect(find(low.state, "M").controller).toBe("Bob");
    const enough = combat({ ally: true, corruption: { Alice: 1 } });
    strike(enough.e, enough.state);
    expect(find(enough.state, "M").controller).toBe("Alice");
  });
  it("ANK 20200909 / LSJ 20040130: a dodged strike places no counter and steals nothing", () => {
    const { e, state } = combat({ mCapacity: 1 });
    cf(state)!.grantedStrikes = { acting: [], opposing: [{ kind: "dodge" }] };
    strike(e, state, "strike:dodge");
    expect(corr(state)).toBe(0);
    expect(find(state, "M").controller).toBe("Bob");
  });
  it("ANK 20200909 / LSJ 20040130: not selected — a hand strike instead places no counter", () => {
    const { e, state } = combat({ mCapacity: 1 });
    e.choose("strike:hand");
    for (let i = 0; i < 6 && ids(e).includes("strike:hand"); i++) e.choose("strike:hand");
    expect(corr(state)).toBe(0);
    expect(find(state, "M").controller).toBe("Bob");
  });
});
