/**
 * Wave 514 — Gift of Experience (100826). openspec change
 * weryfikacja-zasad-i-kart; docs/gift-of-experience-design.md.
 *
 * "Master. Choose an unlocked vampire you control. Lock that vampire. Search
 * your crypt for an advancement card of that vampire (or the base vampire if
 * an advancement is chosen) and put that card under or over the chosen
 * vampire, as appropriate." No rulings.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const gift = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("play:Gift of Experience:"));

function setup(opts: { actor?: string; inCrypt?: string } = {}) {
  const state: GameState = threeSeatGame();
  const alice = state.seats[0]!;
  const v1 = alice.minions[0]!;
  Object.assign(v1, { name: opts.actor ?? "Foo", locked: false, blood: 3, capacity: 5 });
  for (const m of alice.minions.slice(1)) m.locked = true;
  alice.hand.push({ id: "ge1", name: "Gift of Experience" });
  alice.crypt.length = 0;
  alice.crypt.push(makeMinion("OTHER", "Alice", { name: "Bar (G2 ADV)", capacity: 9 } as never));
  alice.crypt.push(makeMinion("FOOX", "Alice", { name: opts.inCrypt ?? "Foo (G2 ADV)", capacity: 9 } as never));
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "master", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true, masterActionsLeft: 1 });
  return { state, engine: new VtesEngine(state, testRegistry), alice, v1 };
}

function play(engine: VtesEngine): void {
  engine.choose(gift(engine).find((i) => i.includes(":V1:"))!);
  for (let i = 0; i < 20; i++) {
    const dp = engine.decision();
    if (!dp || engine.state.eventLog.some((e) => e.type === "CryptShuffled")) return;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return;
    engine.choose(pass.id);
  }
}

describe("Gift of Experience (100826)", () => {
  it("offers one option per unlocked vampire you control, and none for a locked one", () => {
    const t = setup();
    expect(gift(t.engine)).toHaveLength(1);
    expect(gift(t.engine)[0]).toContain(":V1:");
    const locked = setup();
    locked.v1.locked = true;
    expect(gift(locked.engine)).toEqual([]);
  });

  it("does not offer another Methuselah's vampire", () => {
    const t = setup();
    expect(gift(t.engine).some((i) => i.includes(":W:"))).toBe(false);
  });

  it("locks the vampire and puts the advancement from the crypt over it, free of pool and transfers", () => {
    const { engine, alice, v1, state } = setup();
    const pool = alice.pool;
    play(engine);
    expect(v1.locked).toBe(true);
    expect(v1.name).toBe("Foo (G2 ADV)");
    expect(v1.capacity).toBe(9);
    expect(v1.blood).toBe(3);
    expect(v1.merged).toBe(true);
    expect(alice.crypt.map((c) => c.id)).toEqual(["OTHER"]);
    expect(alice.uncontrolled).toHaveLength(0);
    expect(alice.pool).toBe(pool);
    expect(state.eventLog.some((e) => e.type === "CryptShuffled")).toBe(true);
  });

  it("an advancement chosen: the BASE vampire is put under it, stats unchanged", () => {
    const { engine, alice, v1 } = setup({ actor: "Foo (G2 ADV)", inCrypt: "Foo (G2)" });
    play(engine);
    expect(v1.name).toBe("Foo (G2 ADV)");
    expect(v1.capacity).toBe(5);
    expect(v1.merged).toBe(true);
    expect(alice.crypt.map((c) => c.id)).toEqual(["OTHER"]);
  });

  it("a merged vampire is not offered again (p. 38: one card until burned)", () => {
    const t = setup({ actor: "Foo (G2 ADV)", inCrypt: "Foo (G2)" });
    t.v1.merged = true;
    expect(gift(t.engine)).toEqual([]);
  });

  it("a search can fail: the vampire is locked, nothing moves, the crypt is shuffled", () => {
    const { engine, alice, v1, state } = setup({ inCrypt: "Foo (G2)" }); // same printing, not an advancement
    play(engine);
    expect(v1.locked).toBe(true);
    expect(v1.merged).toBeUndefined();
    expect(alice.crypt).toHaveLength(2);
    expect(state.eventLog.some((e) => e.type === "CryptShuffled")).toBe(true);
  });
});
