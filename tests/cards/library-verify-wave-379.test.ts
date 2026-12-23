/**
 * Verification wave 379 — Blood of Sandman (3.204; groups G00078, G00155).
 *
 * Printed: "[tha] +1 stealth action. Ⓓ Burn an ally. [THA] +6 stealth action.
 * Ⓓ Put this card on a ready locked younger vampire. Reaction cards the
 * attached vampire plays while locked are canceled as they are played (their
 * cost must be paid still). Burn this card if the attached vampire is in torpor."
 *
 * G00078 [ANK 20210124] [LSJ 20070411] [LSJ 20090514]: an unblocked action whose
 * locked target is unlocked at resolution fizzles (cost paid, successful, no effect).
 * G00155 [RBK cancel-a-card] [ANK 20260216]: the cost of a canceled card is still paid.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const has = (s: GameState, id: string) => s.seats.some((x) => x.minions.some((m) => m.id === id));
const sandman = (m: MinionState) => m.attached.some((e) => e.card.name === "Blood of Sandman");

function arrange(level: "basic" | "superior") {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = true;
  turn.edgeDone = true;
  turn.unlockAbilitiesDone = true;
  Object.assign(find(state, "V1"), { disciplines: { tha: level }, locked: false, blood: 5, capacity: 6 });
  state.seats[0]!.hand = [{ id: "bs", name: "Blood of Sandman" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
function settle(e: VtesEngine, done: () => boolean) {
  for (let i = 0; i < 80 && !done(); i++) {
    const dp = e.decision()!;
    e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
}

function stealthOf(level: "basic" | "superior"): number {
  const a = arrange(level);
  a.state.seats[1]!.minions.push(makeAlly("A1", "Bob", 3));
  Object.assign(find(a.state, "W"), { locked: true, capacity: 4 });
  a.engine.choose(ids(a.engine).find((i) => i.startsWith(`play:Blood of Sandman:${level}:V1:`))!);
  for (let i = 0; i < 8 && !a.state.frames.some((f) => f.kind === "action"); i++) {
    const dp = a.engine.decision();
    if (!dp) break;
    a.engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
  }
  const af = a.state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return currentStealth(a.state, af.actionId);
}
describe("Blood of Sandman — stealth", () => {
  it("printed: [tha] is a +1 stealth action, [THA] a +6 stealth action", () => {
    expect(stealthOf("basic")).toBe(1);
    expect(stealthOf("superior")).toBe(6);
  });
});

describe("Blood of Sandman [tha] — Ⓓ burn an ally", () => {
  it("offers every ally of every Methuselah as a target, and no vampire (positive control: two allies)", () => {
    const a = arrange("basic");
    a.state.seats[1]!.minions.push(makeAlly("A1", "Bob", 3));
    a.state.seats[2]!.minions.push(makeAlly("A2", "Carol", 2));
    const o = ids(a.engine).filter((i) => i.startsWith("play:Blood of Sandman:basic:V1:"));
    expect(o.some((i) => i.startsWith("play:Blood of Sandman:basic:V1:A1:"))).toBe(true);
    expect(o.some((i) => i.startsWith("play:Blood of Sandman:basic:V1:A2:"))).toBe(true);
    expect(o.some((i) => i.includes(":W:") || i.includes(":M:") || i.includes(":N:"))).toBe(false);
  });

  it("burns the chosen ally when the action is not blocked (the other ally survives)", () => {
    const a = arrange("basic");
    a.state.seats[1]!.minions.push(makeAlly("A1", "Bob", 3));
    a.state.seats[2]!.minions.push(makeAlly("A2", "Carol", 2));
    a.engine.choose(ids(a.engine).find((i) => i.startsWith("play:Blood of Sandman:basic:V1:A1:"))!);
    settle(a.engine, () => !has(a.state, "A1"));
    expect(has(a.state, "A1")).toBe(false);
    expect(has(a.state, "A2")).toBe(true);
    expect(find(a.state, "V1").blood).toBe(3); // cost 2 blood paid
  });

  it("with no ally in play the [tha] mode offers no target (negative space)", () => {
    const a = arrange("basic");
    expect(ids(a.engine).some((i) => i.startsWith("play:Blood of Sandman:basic:"))).toBe(false);
  });
});

describe("Blood of Sandman [THA] — Ⓓ put on a ready locked younger vampire", () => {
  function superior() {
    const a = arrange("superior");
    // W: younger (capacity 4), locked, ready. M: younger but UNLOCKED. N: older, locked.
    Object.assign(find(a.state, "W"), { locked: true, capacity: 4 });
    Object.assign(find(a.state, "M"), { locked: false, capacity: 4 });
    Object.assign(find(a.state, "N"), { locked: true, capacity: 8 });
    return a;
  }
  const mine = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Blood of Sandman:superior:V1:"));

  it("offers only READY, LOCKED, YOUNGER vampires (unlocked and older ones are excluded; positive control: W)", () => {
    const a = superior();
    const o = mine(a.engine);
    expect(o.some((i) => i.includes(":W:"))).toBe(true);
    expect(o.some((i) => i.includes(":M:"))).toBe(false); // unlocked
    expect(o.some((i) => i.includes(":N:"))).toBe(false); // older
    Object.assign(find(a.state, "W"), { inTorpor: true }); // not ready
    expect(mine(a.engine).some((i) => i.includes(":W:"))).toBe(false);
  });

  it("offers an own locked younger vampire too, never the actor itself", () => {
    const a = superior();
    a.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { locked: true, capacity: 3 }));
    const o = mine(a.engine);
    expect(o.some((i) => i.includes(":V2:"))).toBe(true);
    expect(o.some((i) => i.includes(":V1:V1:"))).toBe(false);
  });

  it("puts the card on the chosen vampire (successful, unblocked)", () => {
    const a = superior();
    a.engine.choose(mine(a.engine).find((i) => i.includes(":W:"))!);
    settle(a.engine, () => sandman(find(a.state, "W")));
    expect(sandman(find(a.state, "W"))).toBe(true);
    expect(sandman(find(a.state, "M"))).toBe(false);
    const st = find(a.state, "W").attached.find((e) => e.card.name === "Blood of Sandman")!.statics;
    expect(st.cancelsBearerReactionsWhileLocked).toBe(true);
    expect(st.burnOnTorpor).toBe(true);
  });

  it("G00078 [ANK 20210124]: a target unlocked by resolution fizzles — cost paid, no card in play", () => {
    const a = superior();
    a.engine.choose(mine(a.engine).find((i) => i.includes(":W:"))!);
    find(a.state, "W").locked = false; // unlocked before the action resolves
    settle(a.engine, () => find(a.state, "V1").locked && a.engine.decision()?.window === "turn.minion");
    expect(sandman(find(a.state, "W"))).toBe(false);
    expect(find(a.state, "V1").blood).toBe(3); // 2 blood paid, action still successful
  });

  it("burns the card (not the vampire) when the attached vampire goes to torpor; it stays while ready", () => {
    const a = superior();
    a.engine.choose(mine(a.engine).find((i) => i.includes(":W:"))!);
    settle(a.engine, () => sandman(find(a.state, "W")));
    expect(sandman(find(a.state, "W"))).toBe(true);
    a.engine.emit({ type: "WentToTorpor", minion: "W" });
    a.engine["applyTorporPenalties"]("W");
    expect(sandman(find(a.state, "W"))).toBe(false);
    expect(has(a.state, "W")).toBe(true); // the card burns, never the vampire
  });
});

describe("Blood of Sandman — reactions of the attached vampire (G00155)", () => {
  function bled() {
    const a = arrange("superior");
    const w = find(a.state, "W");
    Object.assign(w, { locked: true, awake: true, capacity: 4, blood: 4, disciplines: { dom: "superior" } });
    w.attached.push({
      card: { id: "bs0", name: "Blood of Sandman" },
      tags: ["Blood of Sandman"],
      statics: { cancelsBearerReactionsWhileLocked: true, burnOnTorpor: true },
      locked: false,
    } as never);
    a.state.seats[0]!.hand = [];
    a.state.seats[1]!.hand = [{ id: "d", name: "Deflection" }];
    return a;
  }
  const reach = (a: ReturnType<typeof bled>) =>
    runTrace(a.engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);

  it("the bearer's reaction played while LOCKED is canceled (the bleed is not redirected)", () => {
    const a = bled();
    reach(a);
    const play = ids(a.engine).find((i) => i.startsWith("play:Deflection:superior:W:Carol:d"))!;
    expect(play).toBeTruthy();
    a.engine.choose(play);
    settle(a.engine, () => a.engine.decision()?.window === "turn.minion");
    expect(a.state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Deflection")).toBe(true);
    expect(find(a.state, "W").blood).toBe(3); // the cost (1 blood) is still paid
    expect(a.state.seats[2]!.pool).toBe(10);
    expect(a.state.seats[1]!.pool).toBe(9);
  });

  it("positive control: the same reaction by an UNLOCKED bearer takes effect (bleed goes to Carol)", () => {
    const a = bled();
    find(a.state, "W").locked = false;
    reach(a);
    const play = ids(a.engine).find((i) => i.startsWith("play:Deflection:superior:W:Carol:d"))!;
    a.engine.choose(play);
    settle(a.engine, () => a.engine.decision()?.window === "turn.minion");
    expect(a.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(a.state.seats[2]!.pool).toBe(9);
    expect(a.state.seats[1]!.pool).toBe(10);
  });
});
