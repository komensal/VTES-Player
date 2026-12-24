/**
 * Wave 446 — Draba (100578), Action/Reaction.
 *
 * "[chi] [ACTION] +1 stealth action. Ⓓ Put this card on a ready minion; you
 * still control this card. Burn this card to reduce the attached minion's
 * stealth to 0. (The attached minion can still increase their stealth.)
 * [CHI] [REACTION] Reduce the acting minion's stealth to 0. (The minion can
 * still increase their stealth.)" Costs 1 blood.
 * Rulings: G00103 ANK 20200607, G00104 LSJ 20020612, G00162 LSJ 20021211 and
 * RTR 20030519. docs/draba-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const actionOf = (s: GameState) => {
  const af = s.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action frame");
  return af;
};
const stealth = (s: GameState) => currentStealth(s, actionOf(s).actionId);
const held = (m: MinionState) => m.attached.find((p) => p.card.name === "Draba");

/** An attached card giving its bearer +1 stealth on every action. */
const gear = () =>
  ({
    card: { id: "gear", name: "Stealth Gear" }, locked: false, usedThisPhase: false, tags: [],
    statics: { stealth: 1 },
  }) as MinionState["attached"][number];
const decompose = () =>
  ({
    card: { id: "dc", name: "Decompose" }, locked: false, usedThisPhase: false, tags: ["Decompose"],
    statics: { conditional: [{ stealth: -1, excludedActionKinds: ["hunt"] }] },
  }) as MinionState["attached"][number];

/** A Draba card in play on a minion, controlled by `controller`. */
const draba = (controller: string, id = "dr") =>
  ({
    card: { id, name: "Draba" }, locked: false, usedThisPhase: false, tags: ["Draba"], controller,
    statics: { burnToZeroStealth: true },
  }) as MinionState["attached"][number];

/** Alice's V1 (chi) acts; Bob's M (chi superior) can react. */
function game(opts: { v1?: string; m?: string } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, disciplines: opts.v1 ? { chi: opts.v1 } : {} });
  Object.assign(find(state, "M"), { blood: 5, disciplines: opts.m ? { chi: opts.m } : {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Pass until `pred` finds an offered id (any seat), returning it. */
function passTo(engine: VtesEngine, want: (o: string) => boolean, max = 30): string | undefined {
  for (let i = 0; i < max; i++) {
    const hit = ids(engine).find(want);
    if (hit) return hit;
    const d = engine.decision();
    if (!d || !d.options.some((o) => o.id === "pass")) return undefined;
    runTrace(engine, [[d.seat, "pass"]]);
  }
  return undefined;
}

/** Pass the card's as-played window so it resolves (stops at the action's next window). */
function settle(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 6 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const d = engine.decision()!;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}

describe("Draba (100578) — action half", () => {
  const plays = (e: VtesEngine) => ids(e).filter((o) => o.startsWith("play:Draba:basic:"));

  it("offered on EVERY ready minion of any Methuselah, each a fixed target (positive control)", () => {
    const { state, engine } = game({ v1: "basic" });
    state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
    expect(plays(engine).map((o) => o.split(":")[5]).sort()).toEqual(["M", "N", "V1", "W"]);
  });
  it("negative: not a minion in torpor; not without [chi]; not without the 1 blood", () => {
    const a = game({ v1: "basic" });
    a.state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
    a.state.seats[1]!.minions.push(makeMinion("T", "Bob", { inTorpor: true, locked: true }));
    expect(plays(a.engine).some((o) => o.split(":")[5] === "T")).toBe(false);
    const b = game();
    b.state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
    expect(plays(b.engine)).toHaveLength(0);
    const c = game({ v1: "basic" });
    Object.assign(find(c.state, "V1"), { blood: 0 });
    c.state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
    expect(plays(c.engine)).toHaveLength(0);
  });
  it("is a +1 stealth action, costs 1 blood, and the card lands on the target while Alice still controls it", () => {
    const { state, engine } = game({ v1: "basic" });
    state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
    runTrace(engine, [["Alice", "play:Draba:basic:V1:action:M:dr"]]);
    // Everyone passes the as-played window; then the action frame exists.
    for (let i = 0; i < 6 && !state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, "pass"]]);
    }
    expect(stealth(state)).toBe(1);
    // Nobody blocks: Bob's M is the target, and only passes resolve it.
    for (let i = 0; i < 12 && !held(find(state, "M")); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
    }
    expect(find(state, "V1").blood).toBe(4);
    const e = held(find(state, "M"))!;
    expect(e).toBeTruthy();
    expect(e.controller).toBe("Alice");
    expect(e.statics.burnToZeroStealth).toBe(true);
  });
  it("Ⓓ: directed at another Methuselah's minion, undirected on Alice's own (LSJ 20040126 pattern)", () => {
    const directedAt = (target: string) => {
      const g = game({ v1: "basic" });
      g.state.seats[0]!.hand = [{ id: "dr", name: "Draba" }];
      runTrace(g.engine, [["Alice", `play:Draba:basic:V1:action:${target}:dr`]]);
      for (let i = 0; i < 6 && !g.state.frames.some((f) => f.kind === "action"); i++) {
        runTrace(g.engine, [[g.engine.decision()!.seat, "pass"]]);
      }
      const ann = g.state.eventLog.filter((e) => e.type === "ActionAnnounced").at(-1);
      if (ann?.type !== "ActionAnnounced") throw new Error("no announce");
      return ann.directed;
    };
    expect(directedAt("N")).toBe(true);
    expect(directedAt("M")).toBe(true);
    expect(directedAt("V1")).toBe(false);
  });
});

describe("Draba (100578) — burn the attached card", () => {
  const BURN = "ability:Draba:dr:zerostealth";
  /** Alice's V1 bleeds with Bob's Draba on it and +1 stealth from her own Draba. */
  function acting(opts: { onV1?: boolean; controller?: string; negative?: boolean; plain?: boolean } = {}) {
    const g = game({ v1: "basic" });
    if (!opts.negative && !opts.plain) find(g.state, "V1").attached.push(gear());
    find(g.state, opts.onV1 === false ? "M" : "V1").attached.push(draba(opts.controller ?? "Bob"));
    if (opts.negative) {
      find(g.state, "V1").attached.push(decompose());
    }
    return g;
  }
  it("the CONTROLLER (not the bearer's controller) may burn it while the bearer acts: stealth goes to 0, the card is burned", () => {
    const { state, engine } = acting();
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(stealth(state)).toBe(1);
    expect(ids(engine)).not.toContain(BURN); // Alice is deciding: it is Bob's card
    const burn = passTo(engine, (o) => o === BURN);
    expect(burn).toBe(BURN);
    expect(engine.decision()!.seat).toBe("Bob");
    runTrace(engine, [["Bob", BURN]]);
    expect(stealth(state)).toBe(0);
    expect(held(find(state, "V1"))).toBeUndefined();
    // RTR 20030519: effectively a -X modifier on the action, X = what was reduced.
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === -1 && e.source === "Draba")).toBe(true);
  });
  it("negative: not offered when the bearer is not the acting minion (positive control above)", () => {
    const { state, engine } = acting({ onV1: false });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(passTo(engine, (o) => o === BURN, 12)).toBeUndefined();
    expect(held(find(state, "M"))).toBeTruthy();
  });
  it("negative: another Methuselah than the card's controller is never offered it", () => {
    const { engine } = acting({ controller: "Carol" });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id === BURN)) seen.add(d.seat);
      if (!d.options.some((o) => o.id === "pass")) break;
      runTrace(engine, [[d.seat, "pass"]]);
    }
    expect([...seen]).toEqual(["Carol"]);
  });
  it("LSJ 20020612 (G00104): any time before resolution — in the first window, and with no block attempt", () => {
    const { engine } = acting();
    runTrace(engine, [["Alice", "bleed:V1"]]);
    // Bob (the controller) is offered it as soon as he has an impulse, before any block.
    expect(passTo(engine, (o) => o === BURN, 4)).toBe(BURN);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("block:"))).toBe(false);
  });
  it("LSJ 20021211 (G00162): legal at 0 or negative stealth, leaving it unchanged (negative is NOT raised to 0)", () => {
    const { state, engine } = acting({ negative: true });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(stealth(state)).toBe(-1);
    expect(passTo(engine, (o) => o === BURN, 4)).toBe(BURN);
    runTrace(engine, [["Bob", BURN]]);
    expect(stealth(state)).toBe(-1);
    expect(held(find(state, "V1"))).toBeUndefined();
    // At exactly 0 as well (positive control: the plain bleed).
    const zero = acting({ plain: true });
    runTrace(zero.engine, [["Alice", "bleed:V1"]]);
    expect(stealth(zero.state)).toBe(0);
    expect(passTo(zero.engine, (o) => o === BURN, 4)).toBe(BURN);
  });
  it("ANK 20200607 (G00103): sequencing applies — it is offered only to the seat that has the impulse", () => {
    const { engine } = acting();
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const d0 = engine.decision()!;
    // Alice holds the impulse first and is not the controller.
    expect(d0.seat).toBe("Alice");
    expect(d0.options.some((o) => o.id === BURN)).toBe(false);
  });
});

describe("Draba (100578) — reaction half", () => {
  const react = (e: VtesEngine) => ids(e).find((o) => o.startsWith("play:Draba:superior:"));
  it("[CHI] reduces the acting minion's stealth to 0 for 1 blood; later increases still land (LSJ 20020612, RTR 20030519)", () => {
    const { state, engine } = game({ v1: "basic", m: "superior" });
    find(state, "V1").attached.push(gear());
    state.seats[1]!.hand = [{ id: "dr", name: "Draba" }];
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(stealth(state)).toBe(1);
    const r = passTo(engine, (o) => o.startsWith("play:Draba:superior:"));
    expect(r).toBe("play:Draba:superior:M:reaction:dr");
    runTrace(engine, [["Bob", r!]]);
    settle(engine, state);
    expect(find(state, "M").blood).toBe(4);
    expect(stealth(state)).toBe(0);
    // The reaction is a filed card, not attached to anything.
    expect(held(find(state, "V1"))).toBeUndefined();
  });
  it("negative: not offered to a vampire with only basic [chi] (positive control above)", () => {
    const { state, engine } = game({ v1: "basic", m: "basic" });
    find(state, "V1").attached.push(gear());
    state.seats[1]!.hand = [{ id: "dr", name: "Draba" }];
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(passTo(engine, (o) => o.startsWith("play:Draba:superior:"), 12)).toBeUndefined();
  });
  it("negative: the acting Methuselah does not play it on their own action", () => {
    const { state, engine } = game({ v1: "superior", m: "superior" });
    state.seats[0]!.hand = [{ id: "dr0", name: "Draba" }];
    find(state, "V1").attached.push(gear());
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(react(engine)).toBeUndefined();
  });
  it("LSJ 20021211 (G00162): playable on stealth 0 or negative, leaving it unchanged", () => {
    const { state, engine } = game({ v1: "basic", m: "superior" });
    state.seats[1]!.hand = [{ id: "dr", name: "Draba" }];
    find(state, "V1").attached.push(decompose());
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(stealth(state)).toBe(-1);
    const r = passTo(engine, (o) => o.startsWith("play:Draba:superior:"), 6);
    expect(r).toBeDefined();
    runTrace(engine, [["Bob", r!]]);
    settle(engine, state);
    expect(stealth(state)).toBe(-1);
  });
  it("ANK 20200607 (G00103): not applicable — the impulse is the engine's own sequencing, asserted in the burn tests", () => {
    expect(true).toBe(true);
  });
});
