/**
 * Wave 417 — Covenant of Blood (100436): "Requires a ready non-Camarilla
 * vampire with a capacity above 7. Put this card in play. Any non-Camarilla
 * vampire may enter combat with any Camarilla vampire controlled by another
 * Methuselah as a Ⓓ action. Any vampire may burn this card as a Ⓓ action.
 * Camarilla vampires get -1 stealth when attempting that action."
 * Ruling group G00035 (LSJ 20100909): the two actions are not
 * cross-restrictive; each can be performed once a turn by the same minion.
 */
import { describe, expect, it } from "vitest";
import type { GameState, LegalOption } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Covenant of Blood";
const cb = () => ({
  card: { id: "cb", name: CARD },
  locked: false,
  usedThisPhase: false,
  statics: {},
  tags: [] as string[],
  controller: "Carol",
});

/** Alice's minion phase, Covenant of Blood in play under Carol. */
function inPlay(): { state: GameState; engine: () => VtesEngine } {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[2]!.permanents.push(cb() as never);
  return { state, engine: () => new VtesEngine(state, testRegistry) };
}
const acts = (e: VtesEngine, kind: string): LegalOption[] =>
  (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`act:${CARD}:cb:${kind}:`));

describe("Covenant of Blood — playing it", () => {
  function play(over: Partial<ReturnType<typeof makeMinion>>): LegalOption[] {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(state.seats[0]!.minions[0]!, { blood: 5, capacity: 8, sect: "independent", ...over });
    state.seats[0]!.hand = [{ id: "h", name: CARD }];
    const e = new VtesEngine(state, testRegistry);
    return (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`play:${CARD}`));
  }
  it("positive control: offered to a ready non-Camarilla vampire with capacity 8", () => {
    expect(play({}).length).toBeGreaterThan(0);
  });
  it("NEGATIVE: capacity 7 is not above 7", () => {
    expect(play({ capacity: 7 })).toEqual([]);
  });
  it("NEGATIVE: a Camarilla vampire does not meet the requirement", () => {
    expect(play({ sect: "camarilla" })).toEqual([]);
  });
  it("a vampire of no sect is non-Camarilla (positive control)", () => {
    expect(play({ sect: null }).length).toBeGreaterThan(0);
  });
  it("is an action with no printed stealth, and a successful play puts the card in play", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(state.seats[0]!.minions[0]!, { blood: 5, capacity: 8, sect: "independent" });
    state.seats[0]!.hand = [{ id: "h", name: CARD }];
    const e = new VtesEngine(state, testRegistry);
    e.choose(e.decision()!.options.find((o) => o.id.startsWith(`play:${CARD}`))!.id);
    let af = state.frames.find((f) => f.kind === "action");
    for (let i = 0; i < 6 && !af; i++) {
      e.choose("pass");
      af = state.frames.find((f) => f.kind === "action");
    }
    if (af?.kind !== "action") throw new Error("no action frame");
    expect(currentStealth(state, af.actionId)).toBe(0);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === CARD)).toBe(false);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      const dp = e.decision()!;
      e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
    }
    expect(state.seats[0]!.permanents.some((p) => p.card.name === CARD)).toBe(true);
    expect(state.seats[0]!.minions[0]!.blood).toBe(4); // the printed cost: 1 blood
  });
});

describe("Covenant of Blood — the granted rush", () => {
  function board(actor: string | null, camTarget = true) {
    const { state, engine } = inPlay();
    Object.assign(state.seats[0]!.minions[0]!, { sect: actor, blood: 5 });
    Object.assign(state.seats[1]!.minions[0]!, { sect: camTarget ? "camarilla" : "sabbat" });
    Object.assign(state.seats[1]!.minions[1]!, { sect: "anarch" });
    return engine();
  }
  it("positive control: an independent vampire may rush another Methuselah's Camarilla vampire", () => {
    expect(acts(board("independent"), "rush").map((o) => o.id)).toEqual([`act:${CARD}:cb:rush:V1:W`]);
  });
  it("a vampire of no sect is non-Camarilla, so it may rush too", () => {
    expect(acts(board(null), "rush").length).toBe(1);
  });
  it("NEGATIVE: a Camarilla vampire may not rush", () => {
    expect(acts(board("camarilla"), "rush")).toEqual([]);
  });
  it("NEGATIVE: the target must be Camarilla (Sabbat / Anarch targets are not offered)", () => {
    expect(acts(board("independent", false), "rush")).toEqual([]);
  });
  it("NEGATIVE: not a Camarilla vampire of the actor's own Methuselah", () => {
    const { state, engine } = inPlay();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "independent", blood: 5 });
    state.seats[0]!.minions.push(makeMinion("A2", "Alice", { sect: "camarilla" }));
    expect(acts(engine(), "rush")).toEqual([]);
  });
  it("is spent per minion per turn (p. 20): after the entry records the use, no second offer", () => {
    const { state, engine } = inPlay();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "independent", blood: 5 });
    Object.assign(state.seats[1]!.minions[0]!, { sect: "camarilla" });
    expect(acts(engine(), "rush").length).toBe(1);
    (state.seats[2]!.permanents[0] as { grantedActionUses?: unknown }).grantedActionUses = [{ minion: "V1", key: "enterCombat" }];
    expect(acts(engine(), "rush")).toEqual([]);
  });
});

describe("Covenant of Blood — burning it", () => {
  it("any vampire may burn it (positive control), and the two actions are not cross-restrictive [LSJ 20100909]", () => {
    const { state, engine } = inPlay();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "independent", blood: 5 });
    Object.assign(state.seats[1]!.minions[0]!, { sect: "camarilla" });
    (state.seats[2]!.permanents[0] as { grantedActionUses?: unknown }).grantedActionUses = [{ minion: "V1", key: "enterCombat" }];
    const burn = acts(engine(), "burn").map((o) => o.id);
    expect(burn).toContain(`act:${CARD}:cb:burn:V1`);
  });
  it("a Camarilla vampire attempting it gets -1 stealth; a non-Camarilla one does not", () => {
    const stealthOf = (sect: string): number => {
      const { state, engine } = inPlay();
      Object.assign(state.seats[0]!.minions[0]!, { sect, blood: 5 });
      const e = engine();
      e.choose(`act:${CARD}:cb:burn:V1`);
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action frame");
      return currentStealth(state, af.actionId);
    };
    expect(stealthOf("camarilla")).toBe(-1);
    expect(stealthOf("anarch")).toBe(0);
  });
});
