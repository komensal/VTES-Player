/**
 * Coagulated Entity (100369).
 * "Choose X other ready Blood Brothers you control who belong to the same
 * circle as this acting vampire.
 * [san] Ⓓ Enter combat with a ready minion controlled by another Methuselah.
 * This acting vampire has +X strength and +X capacity during this action (if
 * this action if successful). Before the combat begins, each chosen vampire
 * must move 1 blood to the acting vampire or this action is canceled.
 * [SAN] As [san] above, and this vampire may prevent up to X damage during
 * that combat."
 *
 * G00003 [LSJ 20020609]: a vampire with no circle designation is in his own
 * unique circle. G00153 [RTR 20041202] [ANK 20200318]: prevention of "up to
 * X" — unused points are not carried over; optional.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, capacityOf } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Coagulated Entity";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()!.options.map((o) => o.id);

interface Opts {
  level?: "basic" | "superior";
  bb2?: Partial<MinionState> | null;
  bb3?: Partial<MinionState> | null;
  actor?: Partial<MinionState>;
  target?: Partial<MinionState>;
}

function setup(o: Opts = {}): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 3, capacity: 6, clan: "Blood Brother", printedCircle: "Chicago",
    disciplines: { san: o.level ?? "superior" }, ...o.actor,
  });
  if (o.bb2 !== null) {
    state.seats[0]!.minions.push(
      makeMinion("BB2", "Alice", { blood: 2, capacity: 6, clan: "Blood Brother", printedCircle: "Chicago", ...o.bb2 }),
    );
  }
  if (o.bb3 !== undefined && o.bb3 !== null) {
    state.seats[0]!.minions.push(
      makeMinion("BB3", "Alice", { blood: 2, capacity: 6, clan: "Blood Brother", printedCircle: "Chicago", ...o.bb3 }),
    );
  }
  Object.assign(find(state, "M"), { blood: 5, ...o.target });
  state.seats[0]!.hand = [{ id: "ce", name: N }];
  return state;
}

/** The play option for V1 against the first enemy target; picks = brothers chosen. */
function start(state: GameState, level: "basic" | "superior", picks: string[], stop = true): VtesEngine {
  const e = new VtesEngine(state, testRegistry);
  const opt = ids(e).find((x) => x.startsWith(`play:${N}:${level}:V1:`));
  if (!opt) throw new Error(`not offered: ${ids(e).join(" | ")}`);
  e.choose(opt);
  for (const p of picks) e.choose(`choice:${N}:ce:prePlayPick:${p}`);
  if (stop && e.decision()?.options.some((x) => x.id === `choice:${N}:ce:prePlayPick:done`)) {
    e.choose(`choice:${N}:ce:prePlayPick:done`);
  }
  return e;
}
function passUntil(e: VtesEngine, state: GameState, done: () => boolean): void {
  for (let i = 0; i < 60 && e.decision() && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
const combat = (s: GameState) => s.frames.find((f) => f.kind === "combat");

describe("Coagulated Entity — gates", () => {
  it("offered to a Blood Brother with [san] against another Methuselah's ready minion; the target is never the actor's own", () => {
    const e = new VtesEngine(setup(), testRegistry);
    const o = ids(e).filter((x) => x.startsWith(`play:${N}`));
    expect(o.length).toBeGreaterThan(0);
    expect(o).toContain(`play:${N}:superior:V1:M:ce`);
    expect(o).toContain(`play:${N}:superior:V1:N:ce`);
    expect(o.some((x) => x.includes(":V1:V1:") || x.includes(":V1:BB2:"))).toBe(false);
  });
  it("positive control: a locked enemy target is still legal (it need only be ready); a torpid one is not", () => {
    const torpid = setup({ target: { inTorpor: true } });
    const e = new VtesEngine(torpid, testRegistry);
    expect(ids(e).some((x) => x === `play:${N}:superior:V1:M:ce`)).toBe(false);
    const locked = new VtesEngine(setup({ target: { locked: true } }), testRegistry);
    expect(ids(locked).some((x) => x === `play:${N}:superior:V1:M:ce`)).toBe(true);
  });
  it("needs [san]: a Blood Brother with no Sanguinus is not offered it", () => {
    const e = new VtesEngine(setup({ actor: { disciplines: {} } }), testRegistry);
    expect(ids(e).some((x) => x.startsWith(`play:${N}`))).toBe(false);
  });
});

describe("Coagulated Entity — choosing X", () => {
  it("offers only OTHER ready Blood Brothers of the SAME circle that you control, and 'done'", () => {
    const state = setup({ bb3: { printedCircle: "Elsewhere" } });
    state.seats[0]!.minions.push(
      makeMinion("BB4", "Alice", { clan: "Blood Brother", printedCircle: "Chicago", locked: true }),
      makeMinion("BB5", "Alice", { clan: "Blood Brother", printedCircle: "Chicago", inTorpor: true }),
      makeMinion("VX", "Alice", { clan: "Brujah", printedCircle: "Chicago" }),
    );
    const e = new VtesEngine(state, testRegistry);
    e.choose(ids(e).find((x) => x.startsWith(`play:${N}:superior:V1:`))!);
    const o = ids(e);
    expect(o).toContain(`choice:${N}:ce:prePlayPick:BB2`);
    expect(o).toContain(`choice:${N}:ce:prePlayPick:done`);
    expect(o.some((x) => x.endsWith(":V1"))).toBe(false);   // not the actor
    expect(o.some((x) => x.endsWith(":BB3"))).toBe(false);  // another circle
    expect(o.some((x) => x.endsWith(":BB5"))).toBe(false);  // torpid, not ready
    expect(o.some((x) => x.endsWith(":VX"))).toBe(false);   // not a Blood Brother
  });
  it("a vampire with no printed circle is a circle of one (G00003): no brothers to choose, the action goes straight to announcement", () => {
    const state = setup();
    delete find(state, "V1").printedCircle;
    const e = start(state, "basic", []);
    expect(e.decision()!.options.some((x) => x.id.startsWith(`choice:${N}:ce:prePlayPick`))).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "ce")).toBe(false);
  });
  it("X = 0 is legal: the vampire enters combat with +0 strength and nobody pays", () => {
    const state = setup();
    const e = start(state, "basic", []);
    passUntil(e, state, () => combat(state) !== undefined);
    const cf = combat(state);
    expect(cf?.kind === "combat" && cf.strengthBonus.acting).toBe(0);
    expect(find(state, "BB2").blood).toBe(2);
    expect(find(state, "V1").blood).toBe(3);
  });
});

describe("Coagulated Entity — [san] basic", () => {
  it("each chosen brother moves 1 blood to the acting vampire before the combat; +X strength; +X capacity during the action", () => {
    const state = setup({ bb3: {} });
    const e = start(state, "basic", ["BB2", "BB3"], false);
    expect(capacityOf(find(state, "V1"))).toBe(6);
    passUntil(e, state, () => combat(state) !== undefined);
    const cf = combat(state);
    expect(cf).toBeDefined();
    expect(cf?.kind === "combat" && cf.strengthBonus.acting).toBe(2);
    expect(find(state, "BB2").blood).toBe(1);
    expect(find(state, "BB3").blood).toBe(1);
    expect(find(state, "V1").blood).toBe(5);
    expect(capacityOf(find(state, "V1"))).toBe(8);
  });
  it("the +X capacity ends with the action (and the blood above capacity drains then)", () => {
    const state = setup({ actor: { capacity: 3, blood: 3 } });
    const e = start(state, "basic", ["BB2"]);
    passUntil(e, state, () => combat(state) !== undefined);
    expect(capacityOf(find(state, "V1"))).toBe(4);
    expect(find(state, "V1").blood).toBe(4);
    passUntil(e, state, () => combat(state) === undefined && find(state, "V1").actionCapacityBonus === undefined);
    expect(find(state, "V1").actionCapacityBonus).toBeUndefined();
    expect(capacityOf(find(state, "V1"))).toBe(3);
  });
  it("[san] gives NO prevention (the [SAN] clause only)", () => {
    const state = setup();
    const e = start(state, "basic", ["BB2"]);
    passUntil(e, state, () => combat(state) !== undefined);
    const cf = combat(state);
    expect(cf?.kind === "combat" && cf.preventCredits.acting).toBe(0);
  });
  it("a chosen brother with no blood cancels the action: no combat, nobody pays, no capacity bonus", () => {
    const state = setup({ bb3: {} });
    const e = start(state, "basic", ["BB2", "BB3"], false);
    // BB2 is bled dry between announcement and resolution: it cannot pay.
    find(state, "BB2").blood = 0;
    passUntil(e, state, () => state.frames.every((f) => f.kind !== "action" && f.kind !== "cardPlay"));
    // The action really ran to its end (not stopped early by the fixture).
    expect(state.frames.map((f) => f.kind)).toEqual(["turn"]);
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.name === N)).toBe(true);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(state, "BB3").blood).toBe(2);
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "V1").actionCapacityBonus).toBeUndefined();
  });
  it("cost control: the chosen brothers' blood, not the acting vampire's, pays (acting vampire loses nothing)", () => {
    const state = setup();
    const e = start(state, "basic", ["BB2"]);
    passUntil(e, state, () => combat(state) !== undefined);
    expect(find(state, "V1").blood).toBeGreaterThanOrEqual(3);
  });
});

describe("Coagulated Entity — [SAN] superior", () => {
  it("may prevent up to X damage during that combat, X = chosen brothers", () => {
    const state = setup({ bb3: {} });
    const e = start(state, "superior", ["BB2", "BB3"], false);
    passUntil(e, state, () => combat(state) !== undefined);
    const cf = combat(state);
    expect(cf?.kind === "combat" && cf.preventCredits.acting).toBe(2);
    expect(cf?.kind === "combat" && cf.strengthBonus.acting).toBe(2);
  });
  it("with X = 0 there is nothing to prevent", () => {
    const state = setup();
    const e = start(state, "superior", []);
    passUntil(e, state, () => combat(state) !== undefined);
    const cf = combat(state);
    expect(cf?.kind === "combat" && cf.preventCredits.acting).toBe(0);
  });
});

// LSJ 20020609 (G00003): covered above by "a vampire with no printed circle is a circle of one".
// RTR 20041202: not applicable — "if fewer points are resolving, the effect prevents all of them" is the
//   engine's generic preventCredits pool (Beast Meld, tested in its own file); this card only fills it (X).
// ANK 20200318 / LSJ 20001114: not applicable — "can/may prevent" credits are optional and unused points
//   are not carried over; "up to X" is the same generic pool, asserted here as `preventCredits.acting === X`.
