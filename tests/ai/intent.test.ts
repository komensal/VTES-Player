/**
 * The turn intent's shape, validator and reference checks
 * (src/ai/intent.ts; tasks 5.1 and 5.2 of boty-2-liga; spec bot-turn-intent).
 */

import { describe, expect, it } from "vitest";
import { viewFor, type PlayerView } from "../../src/engine/agent.ts";
import { INTENT_SCHEMA, resolveIntent, validateIntent, type Intent } from "../../src/ai/intent.ts";
import { validateJson } from "../../src/ai/llm-types.ts";
import { makeMinion, threeSeatGame } from "../engine/fixtures.ts";

const full: Intent = {
  posture: "defend",
  pressureTarget: "Carol",
  actors: [{ minion: "V1", action: "bleed" }],
  reserve: ["V2"],
  blockPolicy: { from: "predator", minBleed: 2 },
  influenceTarget: "U1",
  poolFloor: 6,
  hold: ["Conditioning"],
  avoid: ["Deflection"],
  politics: [{ seat: "Bob", stance: "support" }],
  reason: "hold the line",
};

describe("the intent definition: one source, two outputs", () => {
  it("accepts a valid intent whole, and the schema the model sees accepts it too", () => {
    const { intent, dropped } = validateIntent(full);
    expect(dropped).toEqual([]);
    expect(intent).toEqual(full);
    expect(validateJson(full, INTENT_SCHEMA.schema)).toBeNull();
  });

  it("asks the model for a posture and a reason, and for nothing outside the fields", () => {
    const schema = INTENT_SCHEMA.schema as { required: string[]; additionalProperties: boolean; properties: Record<string, unknown> };
    expect(schema.required.sort()).toEqual(["posture", "reason"]);
    expect(schema.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties).sort()).toEqual(
      ["actors", "avoid", "blockPolicy", "hold", "influenceTarget", "pressureTarget", "politics", "poolFloor", "posture", "reason", "reserve"].sort(),
    );
    // The schema rejects what the validator would drop (negative control).
    expect(validateJson({ ...full, posture: "banana" }, INTENT_SCHEMA.schema)).not.toBeNull();
  });

  it("keeps a valid posture and drops a block policy with an unknown value", () => {
    const { intent, dropped } = validateIntent({ posture: "pressure", blockPolicy: { from: "everyone" }, reason: "x" });
    expect(intent).toEqual({ posture: "pressure", reason: "x" });
    expect(dropped).toEqual(["blockPolicy is invalid and was dropped"]);
  });

  it("drops an unknown enum value, a wrong type and an out-of-range number, and ignores an unknown field", () => {
    const { intent, dropped } = validateIntent({
      posture: "banana",
      poolFloor: 99,
      pressureTarget: 7,
      reserve: ["V1", 5, ""],
      mood: "grim",
      reason: "r",
    });
    expect(intent).toEqual({ reserve: ["V1"], reason: "r" });
    expect(dropped.sort()).toEqual(
      ["mood is not an intent field", "poolFloor is invalid and was dropped", "posture is invalid and was dropped", "pressureTarget is invalid and was dropped"].sort(),
    );
  });

  it("drops an actor whose action kind is not one the engine has, and keeps the others", () => {
    const { intent } = validateIntent({
      actors: [{ minion: "V1", action: "teleport" }, { minion: "V2", action: "hunt" }],
    });
    expect(intent?.actors).toEqual([{ minion: "V2", action: "hunt" }]);
  });

  it("gives back no intent for something that is not an object", () => {
    expect(validateIntent("defend").intent).toBeNull();
    expect(validateIntent(null).intent).toBeNull();
    expect(validateIntent([]).intent).toBeNull();
  });

  it("counts a minion that is both an actor and in reserve as reserve only", () => {
    const { intent, dropped } = validateIntent({
      actors: [{ minion: "V1", action: "bleed" }, { minion: "V2", action: "hunt" }],
      reserve: ["V1"],
    });
    expect(intent?.reserve).toEqual(["V1"]);
    expect(intent?.actors).toEqual([{ minion: "V2", action: "hunt" }]);
    expect(dropped).toContain("an actor that is also in reserve counts as reserve only");
  });

  it("counts a card that is both held and avoided as avoided only (spelling aside)", () => {
    const { intent } = validateIntent({ hold: ["Conditioning", "Deflection"], avoid: ["conditioning"] });
    expect(intent?.avoid).toEqual(["conditioning"]);
    expect(intent?.hold).toEqual(["Deflection"]);
  });

  it("keeps the first entry when a minion or seat is named twice", () => {
    const { intent } = validateIntent({
      actors: [{ minion: "V1", action: "bleed" }, { minion: "V1", action: "hunt" }],
      politics: [{ seat: "Bob", stance: "support" }, { seat: "Bob", stance: "oppose" }],
    });
    expect(intent?.actors).toEqual([{ minion: "V1", action: "bleed" }]);
    expect(intent?.politics).toEqual([{ seat: "Bob", stance: "support" }]);
  });
});

function aliceView(): PlayerView {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  alice.minions.push(makeMinion("V2", "Alice"));
  alice.hand.push({ id: "c2", name: "Deflection" });
  alice.uncontrolled = [{ card: makeMinion("U1", "Alice", { blood: 0 }), counters: 1 }] as never;
  return viewFor(state, "Alice") as PlayerView;
}

describe("references are checked against the seat's own view, at the time of use", () => {
  it("keeps every reference that is real", () => {
    const view = aliceView();
    const r = resolveIntent({ ...full, hold: ["Conditioning"], avoid: ["Deflection"], posture: "defend" }, view);
    expect(r.dropped).toEqual([]);
    expect([...r.reserve]).toEqual(["V2"]);
    expect([...r.actors.keys()]).toEqual(["V1"]);
    expect(r.pressureTarget).toBe("Carol");
    expect(r.influenceTarget).toBe("U1");
    expect([...r.avoid]).toEqual(["deflection"]);
    expect([...r.hold]).toEqual(["conditioning"]);
    expect([...r.support]).toEqual(["Bob"]);
  });

  it("reads an id with the name written after it, and never a name alone or a longer id", () => {
    const r = resolveIntent({ actors: [{ minion: "V1 Ryan (G6)", action: "bleed" }], reserve: ["V2 Wauneka", "V22", "Wauneka"], influenceTarget: "U1 The Dowager", reason: "x" }, aliceView());
    expect([...r.actors.keys()]).toEqual(["V1"]);
    expect([...r.reserve]).toEqual(["V2"]);
    expect(r.influenceTarget).toBe("U1");
    expect(r.dropped).toHaveLength(2);
  });

  it("drops a minion that has been burned, and the rest still applies", () => {
    const view = aliceView();
    const intent: Intent = { actors: [{ minion: "V1", action: "bleed" }], reserve: ["V2"], pressureTarget: "Carol" };
    expect([...resolveIntent(intent, view).reserve]).toEqual(["V2"]);
    // V2 burns between two decisions.
    view.seats[0]!.minions = view.seats[0]!.minions.filter((m) => m.id !== "V2");
    const r = resolveIntent(intent, view);
    expect(r.reserve.size).toBe(0);
    expect(r.dropped).toEqual(["reserve minion V2 is not one of this seat's minions any more"]);
    expect([...r.actors.keys()]).toEqual(["V1"]);
    expect(r.pressureTarget).toBe("Carol");
  });

  it("drops a minion of another seat, a card it cannot see, a seat that is gone and a vampire it does not hold", () => {
    const view = aliceView();
    view.seats.find((s) => s.id === "Carol")!.ousted = true;
    const r = resolveIntent(
      {
        reserve: ["W"],
        avoid: ["Govern the Unaligned"],
        hold: ["Conditioning"],
        pressureTarget: "Carol",
        influenceTarget: "NOPE",
        politics: [{ seat: "Carol", stance: "oppose" }, { seat: "Bob", stance: "oppose" }],
      },
      view,
    );
    expect(r.reserve.size).toBe(0);
    expect(r.avoid.size).toBe(0);
    expect([...r.hold]).toEqual(["conditioning"]);
    expect(r.pressureTarget).toBeNull();
    expect(r.influenceTarget).toBeNull();
    expect([...r.oppose]).toEqual(["Bob"]);
    expect(r.dropped).toHaveLength(5);
  });

  it("knows a card of its own deck list that it has not drawn yet", () => {
    const view = aliceView();
    view.seats[0]!.deckList = { crypt: [], library: ["Govern the Unaligned"] };
    expect([...resolveIntent({ avoid: ["Govern the Unaligned"] }, view).avoid]).toEqual(["govern the unaligned"]);
  });
});
