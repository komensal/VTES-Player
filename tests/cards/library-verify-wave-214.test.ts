/**
 * Wave 214 — Bonecraft (100238).
 *   "[vic] Strike: 1 damage and put this card on the opposing minion. The
 *   attached minion gets -1 strength (after the current strike resolution
 *   step). The attached minion can burn this card as a +1 stealth action that
 *   costs 2 blood (allies cannot pay blood costs). [VIC] As above, but -2."
 *   LSJ 19990106-2: not applicable as a separate assertion beyond the
 *   shared strikeAttachToVictim machinery — see the dodge test below.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const combat = (s: GameState) => s.frames.find((f): f is CombatFrame => f.kind === "combat");
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === to ? [`${e.amount}${e.aggravated ? "a" : ""}`] : []));

function table(setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1, disciplines: { vic: "superior" } });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 3 });
  state.seats[0]!.hand = [{ id: "c1", name: "Bonecraft" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function walkTo(t: { state: GameState; engine: VtesEngine }, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(t.state)) return false;
    runTrace(t.engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
function play(mode: "basic" | "superior", setup?: (s: GameState) => void) {
  const t = table(setup);
  const prefix = `play:Bonecraft:${mode}:V1:`;
  expect(walkTo(t, prefix)).toBe(true);
  const dp = t.engine.decision()!;
  runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith(prefix))!.id]]);
  for (let i = 0; i < 120 && combat(t.state); i++) {
    const d = t.engine.decision();
    if (!d) break;
    runTrace(t.engine, [[d.seat, (d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "press:end") ?? d.options[0]!).id]]);
  }
  return t;
}

describe("Bonecraft (100238)", () => {
  it("basic: 1 damage and attached to the opposing minion with -1 strength", () => {
    const { state } = play("basic");
    expect(dealt(state, "M")).toEqual(["1"]);
    expect(find(state, "M").attached.filter((p) => p.card.name === "Bonecraft").map((p) => p.statics.strength)).toEqual([-1]);
  });
  it("superior: -2 strength", () => {
    const { state } = play("superior");
    expect(find(state, "M").attached.find((p) => p.card.name === "Bonecraft")!.statics.strength).toBe(-2);
  });
  it("the card is on the foe, not on the striker (negative)", () => {
    const { state } = play("basic");
    expect(find(state, "V1").attached.some((p) => p.card.name === "Bonecraft")).toBe(false);
  });
  it("superior is not offered without superior vic; basic is (negative/positive)", () => {
    const t = table((s) => { find(s, "V1").disciplines = { vic: "basic" }; });
    expect(walkTo(t, "play:Bonecraft:basic:V1:")).toBe(true);
    expect(ids(t.engine).some((o) => o.startsWith("play:Bonecraft:superior"))).toBe(false);
  });
  it("the -1 strength does not touch the current strike resolution (foe still strikes with 3)", () => {
    const { state } = play("basic");
    // V1 takes M's strength-3 hand strike or dodges; never a 2 from the penalty.
    expect(dealt(state, "V1")).toEqual(["3"]);
  });
});

describe("LSJ 19990106-2: the rest applies if damage is prevented, not if the strike is dodged", () => {
  function withBobCard(card: string) {
    const t = table((s) => { find(s, "M").disciplines = { for: "basic" }; s.seats[1]!.hand = [{ id: "bob1", name: card }]; });
    expect(walkTo(t, "play:Bonecraft:basic:V1:")).toBe(true);
    const dp = t.engine.decision()!;
    runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith("play:Bonecraft:basic:V1:"))!.id]]);
    for (let i = 0; i < 120 && combat(t.state); i++) {
      const d = t.engine.decision();
      if (!d) break;
      const pick = d.options.find((o) => d.seat === "Bob" && o.id.startsWith(`play:${card}`)) ??
        d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "press:end") ?? d.options[0]!;
      runTrace(t.engine, [[d.seat, pick.id]]);
    }
    expect(t.state.seats[1]!.hand.some((c) => c.id === "bob1")).toBe(false); // Bob really played it
    return t.state;
  }
  const attached = (s: GameState) => find(s, "M").attached.some((p) => p.card.name === "Bonecraft");
  it("dodged: no damage and the card is not attached", () => {
    const s = withBobCard("Dodge");
    expect(dealt(s, "M")).toEqual([]);
    expect(attached(s)).toBe(false);
  });
  it("prevented: the card is still attached", () => {
    const s = withBobCard("Skin of Steel");
    expect(find(s, "M").blood).toBe(7); // 8 − 1 for Skin of Steel; the 1 damage was prevented
    expect(attached(s)).toBe(true);
  });
});

describe("Bonecraft — burn as a +1 stealth action costing 2 blood", () => {
  function bobTurn(setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    find(state, "M").attached.push({
      card: { id: "bc", name: "Bonecraft" }, controller: "Alice", locked: false, usedThisPhase: false,
      statics: { strength: -1 }, tags: ["Bonecraft"],
    });
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("the attached vampire is offered the burn; other minions are not", () => {
    const { engine } = bobTurn();
    const o = ids(engine);
    expect(o.some((x) => x === "act:Bonecraft:bc:burn:M")).toBe(true);
    expect(o.some((x) => x.startsWith("act:Bonecraft:bc:") && x.endsWith(":W"))).toBe(false);
  });
  it("it gives +1 stealth and costs 2 blood at resolution", () => {
    const { state, engine } = bobTurn();
    const before = find(state, "M").blood;
    runTrace(engine, [["Bob", "act:Bonecraft:bc:burn:M"]]);
    const af = state.frames.find((f) => f.kind === "action");
    expect(af && af.kind === "action" ? currentStealth(state, af.actionId) : -1).toBe(1);
    for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision(); if (!d) break;
      runTrace(engine, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    expect(find(state, "M").blood).toBe(before - 2);
    expect(find(state, "M").attached.some((p) => p.card.name === "Bonecraft")).toBe(false);
  });
  it("an ally bearer is not offered the burn (allies cannot pay blood)", () => {
    const { engine } = bobTurn((s) => {
      const bob = s.seats[1]!;
      const m = find(s, "M");
      const ally = makeAlly("M", "Bob", 5, { strength: 1 });
      ally.attached.push(...m.attached);
      bob.minions[bob.minions.findIndex((x) => x.id === "M")] = ally;
    });
    expect(ids(engine).some((x) => x.startsWith("act:Bonecraft"))).toBe(false);
  });
});
