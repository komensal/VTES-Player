/**
 * Melange (101195) — superior: +1 intercept, and if the vampire blocks,
 * put the card on the acting minion (you keep control); later, during a
 * bleed against the controller of that minion, burn it for +1 bleed.
 * Modeled seat-level on the controller, tagged with the actor.
 */

import { describe, expect, it } from "vitest";
import type { PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

describe("Melange (101195)", () => {
  it("attaches to the blocker's seat (tagged with the actor) on a successful block", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    v1.disciplines = { dom: "basic", obf: "basic" };
    state.seats[0]!.hand.push({ id: "lic1", name: "Lost in Crowds" });
    const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
    m.disciplines = { aus: "superior" };
    state.seats[1]!.hand.push({ id: "mel1", name: "Melange" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "play:Lost in Crowds:basic"], // stealth 1
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // LiC as-played
      ["Alice", "pass"],
      ["Bob", "play:Melange:superior:M"], // +1 intercept (→ block succeeds) + attach
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // Melange as-played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // block attempt → success
    ]);

    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M")).toBe(true);
    const mel = state.seats[1]!.permanents.find((p) => p.card.name === "Melange");
    expect(mel).toBeDefined();
    expect(mel!.tags.includes("melangeOn:V1")).toBe(true);
  });

  it("burns for +1 bleed during the original reacting vampire's bleed against the attached controller", () => {
    const state = threeSeatGame();
    // Two seats make Alice Bob's prey as well as V1's controller, so M (the
    // vampire that played Melange) can legally make this later bleed.
    state.seats = state.seats.slice(0, 2);
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const mel: PermanentInPlay = {
      card: { id: "mel1", name: "Melange" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Melange", "melangeOn:V1", "melangeReactor:M"],
    };
    state.seats[1]!.permanents.push(mel);
    const aliceStart = state.seats[0]!.pool;
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:M");
    const ability = "ability:Melange:mel1:bleed";
    for (let i = 0; i < 30 && !engine.decision()!.options.some((option) => option.id === ability); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(engine.decision()!.options.some((option) => option.id === ability)).toBe(true);
    engine.choose(ability);
    for (let i = 0; i < 40 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }

    expect(state.seats[0]!.pool).toBe(aliceStart - 2); // base 1 + Melange 1
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "mel1")).toBe(false); // burned
  });
});
