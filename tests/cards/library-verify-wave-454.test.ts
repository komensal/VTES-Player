/**
 * Wave 454: Elder Kindred Network (100619) ruling G00022
 * (PIB 20150105 / LSJ 19980107: cannot be used during a referendum that is
 * automatically passing).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(autoPass: boolean): GameState {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.title = "prince";
  state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
  state.seats[1]!.minions[0]!.title = "prince";
  state.seats[1]!.minions[0]!.clan = "Ventrue";
  state.seats[1]!.hand.push({ id: "ekn", name: "Elder Kindred Network" });
  if (autoPass) state.autoPassNextReferendum = true;
  return state;
}

/** Alice plays the referendum, then everybody passes; true if Bob is ever
 *  offered the card. Returns the windows seen so the test can pin the
 *  referendum really resolved. */
function bobEverOffered(state: GameState): { offered: boolean; resolved: boolean } {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
  let offered = false;
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Elder Kindred Network"))) {
      offered = true;
      break;
    }
    if (dp.window === "turn.minion") break;
    engine.choose(dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id);
  }
  return { offered, resolved: state.eventLog.some((e) => e.type === "ReferendumResolved") };
}

describe("Elder Kindred Network (100619)", () => {
  it("G00022 PIB 20150105: offered in an ordinary referendum (positive control)", () => {
    expect(bobEverOffered(game(false)).offered).toBe(true);
  });

  it("G00022 PIB 20150105 / LSJ 19980107: NOT offered in an automatically passing referendum", () => {
    const r = bobEverOffered(game(true));
    expect(r.offered).toBe(false);
    expect(r.resolved).toBe(true); // the referendum did run (and passed by itself)
  });
});
