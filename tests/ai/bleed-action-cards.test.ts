/**
 * A bleed action card is priced as the bleed it is (owner report, 2026-12-28: Show of Force offered 731 times
 * and chosen 0; 58 "Ⓓ Bleed with +N" cards were dead in the bot's hand). Options from the real engine.
 */
import { describe, expect, it } from "vitest";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { viewFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/engine.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { policyFromName } from "../../scripts/value/policies.ts";
import { threeSeatGame } from "../engine/fixtures.ts";
import path from "node:path";
import { REPO_ROOT } from "../../scripts/value/tables.ts";

const registry = buildHandlerRegistry();

function minionPhase(hand: string[]) {
  const s = threeSeatGame();
  s.seats[0]!.hand = hand.map((name, i) => ({ id: `h${i}`, name }));
  Object.assign(s.seats[0]!.minions[0]!, { blood: 4, disciplines: { pot: "superior", pre: "superior" } });
  const engine = new VtesEngine(s, registry);
  const dp = engine.decision()!;
  return { dp, view: viewFor(engine.state, dp.seat) };
}

describe("bleed action cards", () => {
  it("Show of Force beats the plain bleed, superior above basic, and is chosen", () => {
    const { dp, view } = minionPhase(["Show of Force"]);
    const a = new HeuristicAgent({ seed: 7, weights: { bleedActionCards: 1 } });
    const sc = (pre: string) => a.score(dp.options.find((o) => o.id.startsWith(pre))!, dp, view);
    expect(sc("play:Show of Force:basic")).toBeGreaterThan(sc("bleed:V1"));
    expect(sc("play:Show of Force:superior")).toBeGreaterThan(sc("play:Show of Force:basic"));
    expect(a.decide(dp, dp.options, view)).toMatch(/^play:Show of Force:superior/);
  });

  it("off by default: the old pricing, where the plain bleed won (negative control)", () => {
    const { dp, view } = minionPhase(["Show of Force"]);
    const old = new HeuristicAgent({ seed: 7 });
    expect(old.decide(dp, dp.options, view)).toBe("bleed:V1");
  });

  it("a card that is not a bleed is priced as before", () => {
    const { dp, view } = minionPhase(["Conditioning"]);
    const on = new HeuristicAgent({ seed: 7, weights: { bleedActionCards: 1 } });
    const off = new HeuristicAgent({ seed: 7 });
    for (const o of dp.options) expect(on.score(o, dp, view)).toBe(off.score(o, dp, view));
  });

  it("the bench offers it by name", () => {
    expect(policyFromName("balanced:bleedcards").name).toBe("Balanced+bleedcards");
    const model = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
    expect(policyFromName(`value-search:${model},replies=model,bleedcards`).name).toBe("search(value, replies, bleedcards)");
  });
});
