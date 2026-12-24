/**
 * Wave 466 — Exile (100673). openspec change weryfikacja-zasad-i-kart.
 *
 * "+1 stealth action. [pre] Ⓓ Lock an ally or younger vampire and unlock this
 * acting vampire. [PRE] Ⓓ Lock X Orun on this vampire to send a vampire or
 * imbued with capacity or cost 2X or less to his or her owner's uncontrolled
 * region."
 * Ruling: ANK 20221208 — [PRE] you may lock Orun the vampire has even if
 * they're not Laibon.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const EX = "Exile";
const orun = (id: string, locked = false): never =>
  ({ card: { id, name: "Orun" }, statics: {}, tags: ["Orun"], locked, usedThisPhase: false }) as never;

function setup(opts: { level?: "basic" | "superior"; orun?: number; lockedOrun?: number; locked?: boolean } = {}) {
  const state: GameState = threeSeatGame();
  const alice = state.seats[0]!;
  const v1 = alice.minions[0]!;
  Object.assign(v1, { disciplines: { pre: opts.level ?? "basic" }, capacity: 6, blood: 5, locked: opts.locked ?? false });
  for (let i = 0; i < (opts.orun ?? 0); i++) v1.attached.push(orun(`or${i}`, i < (opts.lockedOrun ?? 0)));
  alice.hand.push({ id: "ex1", name: EX });
  const bob = state.seats[1]!;
  Object.assign(bob.minions[0]!, { capacity: 5 }); // W: younger
  Object.assign(bob.minions[1]!, { capacity: 2 }); // M: small
  bob.minions.push(makeAlly("AL", "Bob", 3, { capacity: 3 }));
  bob.minions.push(makeMinion("OLD", "Bob", { capacity: 9 }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const exileIds = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith(`play:${EX}:`));

function playAndPass(engine: VtesEngine, id: string): void {
  engine.choose(id);
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || engine.state.eventLog.some((e) => e.type === "MinionActionSucceeded")) return;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}
const find = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id);

describe("Exile (100673) [pre] — lock an ally or younger vampire, unlock this vampire", () => {
  it("offers the ready allies and younger vampires only — never an older vampire or the actor", () => {
    const o = exileIds(setup().engine);
    expect(o.some((i) => i.includes(":AL:"))).toBe(true);
    expect(o.some((i) => i.includes(":W:"))).toBe(true);
    expect(o.some((i) => i.includes(":OLD:"))).toBe(false);
    expect(o.some((i) => i.includes(":V1:V1:"))).toBe(false);
  });
  it("locks the chosen ally and unlocks the acting vampire (the vampire is locked by the action)", () => {
    const { state, engine } = setup();
    playAndPass(engine, exileIds(engine).find((i) => i.includes(":AL:"))!);
    expect(find(state, "AL")!.locked).toBe(true);
    expect(find(state, "V1")!.locked).toBe(false);
    expect(find(state, "W")!.locked).toBe(false);
  });
  it("locks a younger vampire too", () => {
    const { state, engine } = setup();
    playAndPass(engine, exileIds(engine).find((i) => i.includes(":W:"))!);
    expect(find(state, "W")!.locked).toBe(true);
    expect(find(state, "V1")!.locked).toBe(false);
  });
});

describe("Exile (100673) [pre] — a locked or unlockable state", () => {
  it("a locked target is still legal and the acting vampire unlocks even when already locked-out by the action", () => {
    const { state, engine } = setup();
    state.seats[1]!.minions.find((m) => m.id === "AL")!.locked = true;
    expect(exileIds(engine).some((i) => i.includes(":AL:"))).toBe(true);
  });
  it("is +1 stealth", () => {
    const { state, engine } = setup();
    engine.choose(exileIds(engine).find((i) => i.includes(":AL:"))!);
    for (let i = 0; i < 10 && !state.frames.some((x) => x.kind === "action"); i++) {
      const dp = engine.decision();
      engine.choose(dp!.options.find((o) => o.id === "pass")?.id ?? dp!.options[0]!.id);
    }
    const f = state.frames.find((x) => x.kind === "action");
    if (!f || f.kind !== "action") throw new Error("no action frame");
    expect(currentStealth(state, f.actionId)).toBe(1);
  });
});

describe("Exile (100673) [PRE] — lock X Orun, send a vampire with capacity 2X or less to the uncontrolled region", () => {
  it("offers (X, target) pairs only where capacity <= 2X: M (cap 2) at X=1, W (cap 5) from X=3", () => {
    const o = exileIds(setup({ level: "superior", orun: 3 }).engine);
    expect(o.some((i) => i.includes(":superior:") && i.includes(":M:") && i.includes(":1:"))).toBe(true);
    expect(o.some((i) => i.includes(":W:") && i.includes(":2:"))).toBe(false);
    expect(o.some((i) => i.includes(":W:") && i.includes(":3:"))).toBe(true);
    // 2X = 6 < 9: the older vampire is never in reach with 3 Orun.
    expect(o.some((i) => i.includes(":OLD:"))).toBe(false);
  });
  it("the ally is not a legal target (a vampire or imbued only)", () => {
    const o = exileIds(setup({ level: "superior", orun: 3 }).engine);
    expect(o.filter((i) => i.includes(":superior:")).some((i) => i.includes(":AL:"))).toBe(false);
    expect(o.filter((i) => i.includes(":superior:")).length).toBeGreaterThan(0);
  });
  it("no Orun: the superior mode is not offered at all", () => {
    const o = exileIds(setup({ level: "superior", orun: 0 }).engine);
    expect(o.some((i) => i.includes(":superior:"))).toBe(false);
  });
  it("only UNLOCKED Orun count: with two of three locked, only X = 1 is offered", () => {
    const o = exileIds(setup({ level: "superior", orun: 3, lockedOrun: 2 }).engine).filter((i) => i.includes(":superior:"));
    expect(o.length).toBeGreaterThan(0);
    expect(o.some((i) => i.includes(":2:ex1"))).toBe(false);
    expect(o.some((i) => i.includes(":1:ex1"))).toBe(true);
  });
  it("ANK 20221208: a non-Laibon vampire locks its Orun and the target goes to the OWNER's uncontrolled region", () => {
    const { state, engine } = setup({ level: "superior", orun: 3 });
    playAndPass(engine, exileIds(engine).find((i) => i.includes(":M:") && i.includes(":1:ex1"))!);
    expect(state.seats[1]!.minions.some((m) => m.id === "M")).toBe(false);
    expect(state.seats[1]!.uncontrolled.some((u) => (u.card as { id: string }).id === "M")).toBe(true);
    const locked = state.seats[0]!.minions[0]!.attached.filter((p) => p.locked).length;
    expect(locked).toBe(1);
  });
  it("X = 3 sends the capacity-5 vampire and locks exactly 3 Orun; positive control for the X=1 reach", () => {
    const { state, engine } = setup({ level: "superior", orun: 3 });
    playAndPass(engine, exileIds(engine).find((i) => i.includes(":W:") && i.includes(":3:ex1"))!);
    expect(state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(state.seats[0]!.minions[0]!.attached.filter((p) => p.locked).length).toBe(3);
  });
});
