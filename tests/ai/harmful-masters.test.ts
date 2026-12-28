/**
 * A master that only hurts the vampire it is put on (Fame, Society of Leopold) goes on a RIVAL's vampire,
 * never on this seat's own (owner report, 2026-12-28: Society of Leopold 12 of 12 and Fame 8 of 31 on the
 * bot's own vampires). Options come from the real engine, so the cards' effect tags are the ones it offers.
 */
import { describe, expect, it } from "vitest";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

const registry = buildHandlerRegistry();

function masterDecision(card: string) {
  const s = threeSeatGame();
  s.seats[0]!.hand = [{ id: "m1", name: card }];
  const turn = s.frames.find((f) => f.kind === "turn")! as { phase: string; masterActionsLeft: number };
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  const engine = new VtesEngine(s, registry);
  const dp = engine.decision()!;
  return { engine, dp, plays: dp.options.filter((o) => o.kind === "playCard" && o.name === card) };
}

describe("harmful masters go on a rival", () => {
  for (const card of ["Society of Leopold", "Fame"]) {
    it(`${card}: offered on own and rival vampires, chosen on a rival's, never refused outright`, () => {
      const { engine, dp, plays } = masterDecision(card);
      const own = plays.filter((o) => (o.params as Record<string, string>)["target"]?.startsWith("V"));
      const rival = plays.filter((o) => !(o.params as Record<string, string>)["target"]?.startsWith("V"));
      // Built, not assumed: both kinds of target are on offer.
      expect(own.length).toBeGreaterThan(0);
      expect(rival.length).toBeGreaterThan(0);
      const agent = new HeuristicAgent({ seed: 7 });
      const view = viewFor(engine.state, dp.seat);
      const pass = dp.options.find((o) => o.kind === "pass")!;
      for (const o of own) expect(agent.score(o, dp, view)).toBeLessThan(agent.score(pass, dp, view));
      for (const o of rival) expect(agent.score(o, dp, view)).toBeGreaterThan(agent.score(own[0]!, dp, view));
      expect(own.some((o) => o.id === agent.decide(dp, dp.options, view))).toBe(false);
    });
  }

  it("a master that helps its holder still goes on the seat's own vampire (negative control)", () => {
    const { engine, dp, plays } = masterDecision("Vessel");
    expect(plays.length).toBeGreaterThan(0);
    const agent = new HeuristicAgent({ seed: 7 });
    const view = viewFor(engine.state, dp.seat);
    const ownScores = plays.filter((o) => (o.params as Record<string, string>)["target"]?.startsWith("V")).map((o) => agent.score(o, dp, view));
    expect(Math.max(...ownScores)).toBeGreaterThan(agent.score(dp.options.find((o) => o.kind === "pass")!, dp, view));
  });
});
