/**
 * Wave 460 (section 3, 2026-12-24 11:30 batch): Emissary (100638).
 * "Requires a ready baron. Only usable during a referendum before votes and
 *  ballots are cast. Choose a ready unlocked anarch you control. Lock the
 *  chosen anarch. That anarch gains 3 votes. Any Camarilla vampire older
 *  than that anarch can lock to cancel that anarch's votes and ballots."
 * G00022 PIB 20150105 / LSJ 19980107: not usable in an automatically passing
 *  referendum. G00037 LSJ 20080603 / LSJ 20050128: requiring a baron also
 *  requires an Anarch.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const pass3: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function game(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "anarch", title: "baron" });
  state.seats[0]!.minions.push(makeMinion("A2", "Alice", { sect: "anarch", capacity: 4 }));
  state.seats[0]!.hand.push({ id: "em1", name: "Emissary" }, { id: "au1", name: "Anarchist Uprising" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Anarchist Uprising"], ...pass3, ...pass3, ...pass3, ...pass3]);
  return { state, engine };
}
const offered = (e: VtesEngine) => e.decision()!.options.some((o) => o.id.startsWith("play:Emissary"));
const frame = (s: GameState) => s.frames.find((f) => f.kind === "referendum") as ReferendumFrame;

describe("Emissary (100638) — rulings", () => {
  it("positive control: offered with an anarch baron before votes", () => {
    expect(offered(game().engine)).toBe(true);
  });
  it("PIB 20150105 / LSJ 19980107: not offered in an automatically passing referendum", () => {
    const { state, engine } = game();
    frame(state).autoPass = true;
    expect(offered(engine)).toBe(false);
  });
  it("LSJ 20080603 / LSJ 20050128: a baron who is not an Anarch does not satisfy the requirement", () => {
    const { state, engine } = game();
    find(state, "V1").sect = "camarilla";
    expect(offered(engine)).toBe(false);
    find(state, "V1").sect = "anarch";
    expect(offered(engine)).toBe(true);
  });
});
