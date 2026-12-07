/**
 * Wave 220 — ruling tests for Blood Doll (100199), Blooding by the Code
 * (100221) and Brujah Debate (100260).
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentAura, PermanentInPlay } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function masterGame(hand: string[]): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const f = state.frames[0]!;
  if (f.kind !== "turn") throw new Error("fixture");
  f.phase = "master";
  f.masterActionsLeft = 1;
  hand.forEach((name, i) => state.seats[0]!.hand.push({ id: `mc${i}`, name }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const passAll: Array<["Alice" | "Bob" | "Carol", string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

describe("Blood Doll (ruling tests)", () => {
  it("PIB 20150522: can be used when the vampire is in torpor", () => {
    const { state, engine } = masterGame(["Blood Doll"]);
    state.seats[0]!.minions[0]!.inTorpor = true;
    runTrace(engine, [["Alice", "play:Blood Doll:-:V1"], ...passAll]);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("ability:Blood Doll:mc0:toPool");
    expect(ids).toContain("ability:Blood Doll:mc0:toVampire");
    const before = state.seats[0]!.pool;
    runTrace(engine, [["Alice", "ability:Blood Doll:mc0:toVampire"]]);
    expect(state.seats[0]!.pool).toBe(before - 1);
  });
  it("ANK 20210309-3: the controller chooses whether to use the effect (it is an option, never forced)", () => {
    const { state, engine } = masterGame(["Blood Doll"]);
    runTrace(engine, [["Alice", "play:Blood Doll:-:V1"], ...passAll]);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.startsWith("ability:Blood Doll"))).toBe(true);
    expect(ids).toContain("pass"); // negative: declining is legal, nothing moved
    const before = { pool: state.seats[0]!.pool, blood: state.seats[0]!.minions[0]!.blood };
    runTrace(engine, [["Alice", "pass"]]);
    expect(state.seats[0]!.pool).toBe(before.pool);
    expect(state.seats[0]!.minions[0]!.blood).toBe(before.blood);
  });
});

describe("Blooding by the Code (ruling tests)", () => {
  it("LSJ 20051012: can be played on a vampire with superior Valeren", () => {
    const { state, engine } = masterGame(["Blooding by the Code"]);
    const v = state.seats[0]!.minions[0]!;
    Object.assign(v, { clan: "Salubri antitribu", disciplines: { val: "superior" } });
    expect(engine.decision()!.options.map((o) => o.id)).toContain("play:Blooding by the Code:-:V1:mc0");
    runTrace(engine, [["Alice", "play:Blooding by the Code:-:V1:mc0"], ...passAll]);
    expect(v.attached.some((a) => a.card.name === "Blooding by the Code")).toBe(true);
    expect(disciplinesOf(v).val).toBe("superior");
  });
});

const debateAura: PermanentAura = { scope: "global", clan: "Brujah", strength: 1, maneuverPerCombat: 1 };
function entry(id: string, name: string, aura?: PermanentAura): PermanentInPlay {
  const e: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [] };
  if (aura) e.aura = aura;
  return e;
}
function debate(): GameState {
  const state = threeSeatGame();
  const f = state.frames[0]!;
  if (f.kind !== "turn") throw new Error("fixture");
  f.phase = "unlock"; f.unlockDone = true; f.edgeDone = true; f.unlockAbilitiesDone = true;
  return state;
}
describe("Brujah Debate (ruling tests)", () => {
  it("LSJ 19980224: on a tie for highest capacity the controller chooses which Brujah to lock", () => {
    const state = debate();
    const alice = state.seats[0]!;
    Object.assign(alice.minions[0]!, { clan: "Brujah", capacity: 6 });
    alice.minions.push(makeMinion("B2", "Alice", { clan: "Brujah", capacity: 6 }));
    alice.minions.push(makeMinion("B3", "Alice", { clan: "Brujah", capacity: 3 }));
    alice.permanents.push(entry("bd1", "Brujah Debate", debateAura));
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.map((o) => o.id).sort()).toEqual([
      "choice:Brujah Debate:bd1:lockBrujah:B2",
      "choice:Brujah Debate:bd1:lockBrujah:V1",
    ]); // negative: the younger B3 is not offered
    engine.choose("choice:Brujah Debate:bd1:lockBrujah:B2");
    expect(alice.minions.find((m) => m.id === "B2")!.locked).toBe(true);
    expect(alice.minions.find((m) => m.id === "V1")!.locked).toBe(false);
    expect(alice.minions.find((m) => m.id === "B3")!.locked).toBe(false);
  });
  it("LSJ 20010508: can lock a Brujah that is already locked (it still counts as the oldest)", () => {
    const state = debate();
    const alice = state.seats[0]!;
    Object.assign(alice.minions[0]!, { clan: "Brujah", capacity: 7, locked: true });
    alice.minions.push(makeMinion("B2", "Alice", { clan: "Brujah", capacity: 3 }));
    alice.permanents.push(entry("bd1", "Brujah Debate", debateAura));
    new VtesEngine(state, testRegistry).decision();
    expect(alice.minions[0]!.locked).toBe(true);
    expect(alice.minions.find((m) => m.id === "B2")!.locked).toBe(false); // lock was spent on the locked elder
  });
});
