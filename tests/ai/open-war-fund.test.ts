/**
 * Open War: "Methuselahs can use a master phase action to move 1 counter from their pool to this card. If
 * this card has 4 counters, burn it and gain 4 pool." The 4 pool goes to the card's CONTROLLER (owner
 * decision on record). A rival funding it gives pool away; funding the last pool is an oust
 * (owner review, 2026-12-28: funded by non-controllers, and SafeAgent saw no cost).
 */
import { describe, expect, it } from "vitest";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { poolCostOf, selfOusts } from "../../src/ai/safety.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import type { PermanentInPlay } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

const registry = buildHandlerRegistry();

function fundDecision(controller: string, pool = 20) {
  const s = threeSeatGame();
  const ow: PermanentInPlay = { card: { id: "ow", name: "Open War" }, controller, owner: controller, locked: false, usedThisPhase: false, statics: {}, tags: ["Open War"] };
  s.seats.find((x) => x.id === controller)!.permanents.push(ow);
  s.seats[0]!.pool = pool;
  const turn = s.frames.find((f) => f.kind === "turn")! as { phase: string; masterActionsLeft: number };
  turn.phase = "master";
  turn.masterActionsLeft = 1;
  const engine = new VtesEngine(s, registry);
  const dp = engine.decision()!;
  const fund = dp.options.find((o) => o.id.startsWith("ability:Open War:ow:fund"));
  return { engine, dp, fund };
}

describe("Open War funding", () => {
  it("the fund option carries its 1 pool, so funding the last pool reads as an oust", () => {
    const { engine, dp, fund } = fundDecision("Alice", 1);
    expect(fund).toBeDefined();
    expect(poolCostOf(fund!, dp.seat)).toBe(1);
    expect(selfOusts(fund!, viewFor(engine.state, dp.seat))).toBe(true);
  });

  it("a rival's Open War is not funded; the seat's own still is (control)", () => {
    const agent = new HeuristicAgent({ seed: 7 });
    const rival = fundDecision("Bob");
    expect(rival.fund).toBeDefined();
    const rv = viewFor(rival.engine.state, rival.dp.seat);
    const pass = rival.dp.options.find((o) => o.kind === "pass")!;
    expect(agent.score(rival.fund!, rival.dp, rv)).toBeLessThan(agent.score(pass, rival.dp, rv));
    const own = fundDecision("Alice");
    const ov = viewFor(own.engine.state, own.dp.seat);
    const opass = own.dp.options.find((o) => o.kind === "pass")!;
    expect(agent.score(own.fund!, own.dp, ov)).toBeGreaterThan(agent.score(opass, own.dp, ov));
  });
});
