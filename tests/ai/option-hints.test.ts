import { describe, expect, it } from "vitest";
import { optionHints } from "../../src/ai/option-hints.ts";
import { decisionsBody, enumSchema } from "../../scripts/llm/decisions.ts";
import type { PlayerView } from "../../src/engine/agent.ts";
import type { LegalOption } from "../../src/engine/options.ts";

const minion = (id: string, bleedAmount = 1, locked = false) => ({ id, name: id, bleedAmount, locked, inTorpor: false });
const seat = (id: string, pool: number, minions: ReturnType<typeof minion>[] = [], uncontrolled: unknown[] = []) => ({ id, pool, ousted: false, minions, uncontrolled });
const vampire = (id: string, capacity: number) => ({ id, name: id, capacity, kind: "vampire", attached: [], statics: {} });

/** Turn order A → B → C: B is A's prey, C is A's predator. */
const view = (pool: number, preyPool: number) => ({
  you: "A",
  seats: [
    seat("A", pool, [minion("a1")], [{ counters: 3, card: vampire("Near", 5) }, { counters: 0, card: vampire("Far", 8) }]),
    seat("B", preyPool),
    seat("C", 20, [minion("c1", 2), minion("c2", 1, true)]),
  ],
}) as unknown as PlayerView;

const bleed: LegalOption = { id: "bleed:a1", kind: "takeAction", label: "bleed", minion: "a1", action: "bleed", bleed: 1 };
const add: LegalOption = { id: "inf:add:Far", kind: "transferToVampire", label: "transfer", minion: "Far" };
const pass: LegalOption = { id: "pass", kind: "pass", label: "Pass" };

describe("computed facts on options", () => {
  it("says when a bleed ousts the prey, and only then", () => {
    expect(optionHints([bleed], view(20, 1))["bleed:a1"]).toContain("OUSTS your prey");
    expect(optionHints([bleed], view(20, 5))["bleed:a1"]).toContain("from 5 to 4");
    expect(optionHints([bleed], view(20, 5))["bleed:a1"]).not.toContain("OUSTS");
  });

  it("warns about the pool the predator can take, and names the closer vampire", () => {
    const low = optionHints([add], view(3, 10))["inf:add:Far"]!;
    expect(low).toContain("1 of 8 counters");
    expect(low).toContain("WARNING");
    expect(low).toContain("Near is closer to finished (needs 2)");
    expect(optionHints([add], view(20, 10))["inf:add:Far"]).not.toContain("WARNING");
  });

  it("adds nothing to an option it has no fact about", () => {
    expect(optionHints([pass], view(3, 1))).toEqual({});
  });

  it("sends the words as option descriptions, and none when there are none", () => {
    const schema = enumSchema("choice", [{ name: "id", values: ["pass", "bleed:a1"] }]);
    const criteria = (labels?: Record<string, string>) =>
      (decisionsBody("m", { role: "strategist", prompt: "p", schema, ...(labels ? { labels } : {}) })["questions"] as { id: { criteria: unknown } }).id.criteria;
    expect(criteria({ pass: "Pass the turn" })).toEqual({ pass: "Pass the turn", "bleed:a1": "" });
    expect(criteria()).toEqual({ pass: "", "bleed:a1": "" });
  });
});
