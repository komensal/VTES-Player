/**
 * Wave 344 — Summon History ruling ids (8413, 8414 and group rulings
 * G00032 / G00110), written from the rulings' sentences.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}

function game(blood: number, extraLibrary: Array<{ id: string; name: string }>) {
  const state = threeSeatGame();
  const alice = state.seats.find((s) => s.id === "Alice")!;
  const v1 = makeMinion("V1", "Alice");
  Object.assign(v1, { blood, disciplines: { tem: "basic" } });
  alice.minions.push(v1);
  alice.hand.push({ id: "sh", name: "Summon History" });
  alice.library.push({ id: "filler", name: "Conditioning" }, ...extraLibrary);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const searchIds = (engine: VtesEngine): string[] =>
  (engine.decision()?.options ?? []).map((o) => o.id).filter((id) => id.includes(":searchCostX:"));
const xs = (engine: VtesEngine): string[] =>
  (engine.decision()?.options ?? [])
    .filter((o) => o.kind === "playCard" && o.name === "Summon History")
    .map((o) => (o.kind === "playCard" ? (o.params["xBlood"] ?? "") : ""));
function toSearch(engine: VtesEngine, x: number): void {
  const option = engine.decision()!.options.find(
    (o) => o.kind === "playCard" && o.name === "Summon History" && o.params["xBlood"] === String(x),
  )!;
  engine.choose(option.id);
  for (let i = 0; i < 60 && !searchIds(engine).length; i++) {
    const dp = engine.decision();
    if (!dp) break;
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
}

describe("Summon History (101897) rulings", () => {
  it("LSJ 20100314: X is decided when the card is played (one play option per X, in the option id)", () => {
    const { engine } = game(2, []);
    expect(xs(engine)).toEqual(["0", "1", "2"]);
    // Positive control: with 1 blood X=2 cannot be chosen.
    expect(xs(game(1, []).engine)).toEqual(["0", "1"]);
  });

  it("PIB 20111101 / LSJ 20071015: a variable-X card (Reanimated Corpse) is fetched at X=0, so it enters play with no pathos counters and burns at once", () => {
    const { state, engine } = game(2, [{ id: "rc", name: "Reanimated Corpse" }]);
    toSearch(engine, 2); // X=2 was announced and paid, yet the Corpse's own X is zero
    expect(searchIds(engine)).toContain("choice:Summon History:sh:searchCostX:library:rc");
    runTrace(engine, [["Alice", "choice:Summon History:sh:searchCostX:library:rc"]]);
    expect(state.eventLog.some((e) => e.type === "AllyEnteredPlay" && e.cardId === "rc")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === "rc")).toBe(true);
    expect(find(state, "rc")).toBeUndefined();
  });

  it("PIB 20111101: also offered with X=0 (its variable cost counts as zero)", () => {
    const { engine } = game(2, [{ id: "rc", name: "Reanimated Corpse" }]);
    toSearch(engine, 0);
    expect(searchIds(engine)).toContain("choice:Summon History:sh:searchCostX:library:rc");
  });

  it("G00032 / LSJ 20030502: X can be zero but not less than zero", () => {
    const { engine } = game(2, [{ id: "mag", name: ".44 Magnum" }]);
    expect(xs(engine)).toContain("0");
    expect(xs(engine).some((x) => Number(x) < 0)).toBe(false);
    toSearch(engine, 0);
    // Positive control above (X=2 offers the 2-pool Magnum); at X=0 only "find nothing".
    expect(searchIds(engine)).toEqual(["choice:Summon History:sh:searchCostX:none"]);
  });

  it("G00110 / LSJ 20040518-2: requirements are ignored — a requirement-laden retainer/ally within X is still offered", () => {
    const { engine } = game(1, [{ id: "cai", name: "Caiaphas Smith" }]);
    toSearch(engine, 1);
    expect(searchIds(engine)).toContain("choice:Summon History:sh:searchCostX:library:cai");
  });

  it("G00110 / LSJ 20100302-1: a minion put into the ready region is unlocked and can act this turn", () => {
    const { state, engine } = game(1, [{ id: "cai", name: "Caiaphas Smith" }]);
    toSearch(engine, 1);
    runTrace(engine, [["Alice", "choice:Summon History:sh:searchCostX:library:cai"]]);
    const ally = find(state, "cai");
    expect(ally).toBeDefined();
    expect(ally!.locked).toBe(false);
  });
});
