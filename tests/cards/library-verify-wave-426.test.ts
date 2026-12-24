/**
 * Dusk Work (3.595, 100595): "Requires a Laibon with three or more Aye. Play
 * after resolving an action (successfully or not). Lock three Aye on this
 * Laibon to unlock him or her."
 * Rulings: G00006 PIB 20150915 / LSJ 19981028 / ANK 20190425 — played after
 * resolution; G00007 LSJ 20030130 / ANK 20181219 / ANK 20180906 — not applicable
 * (a modifier-after-combat timing note; the card uses the shared window).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const perm = (id: string, name: string, locked = false): PermanentInPlay =>
  ({ card: { id, name }, locked, controller: "Alice", owner: "Alice", usedThisPhase: false, statics: {}, tags: [name] });
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function afterBleed(aye: PermanentInPlay[], sect = "laibon") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect, capacity: 8, blood: 3 });
  find(state, "V1").attached = aye;
  state.seats[0]!.hand.push({ id: "dw", name: "Dusk Work" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
const offered = (e: VtesEngine) =>
  e.decision()?.window === "action.afterResolution" &&
  e.decision()!.options.some((o) => o.id.startsWith("play:Dusk Work"));

describe("Dusk Work", () => {
  it("G00006: offered after resolution; locks three Aye and unlocks the Laibon", () => {
    const { state, engine } = afterBleed([perm("a", "Aye"), perm("b", "Aye"), perm("c", "Aye")]);
    expect(find(state, "V1").locked).toBe(true);
    expect(offered(engine)).toBe(true);
    const o = engine.decision()!.options.find((x) => x.id.startsWith("play:Dusk Work"))!;
    runTrace(engine, [["Alice", o.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const v = find(state, "V1");
    expect(v.attached.every((p) => p.locked)).toBe(true);
    expect(v.locked).toBe(false);
  });

  it("not offered with only two unlocked Aye (positive control above)", () => {
    const { engine } = afterBleed([perm("a", "Aye"), perm("b", "Aye"), perm("c", "Aye", true)]);
    expect(offered(engine)).toBe(false);
  });

  it("not offered to a non-Laibon even with three Aye", () => {
    const { engine } = afterBleed([perm("a", "Aye"), perm("b", "Aye"), perm("c", "Aye")], "sabbat");
    expect(offered(engine)).toBe(false);
  });

  it("not playable on an Orun-only Laibon", () => {
    const v = makeMinion("v", "Alice", { sect: "laibon", capacity: 9 });
    v.attached = [perm("a", "Orun"), perm("b", "Orun"), perm("c", "Orun")];
    expect(testRegistry["Dusk Work"]!.modesPlayableBy!(v)).toEqual([]);
  });
});
