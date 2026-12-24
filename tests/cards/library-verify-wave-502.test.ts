/**
 * Wave 502 — Go Anarch (100840), 3.840.
 *
 * "+1 stealth action. Requires a ready non-titled, non-Anarch vampire.
 *  Put this card on the acting vampire; they become Anarch and unlock. If this
 *  vampire changes sects, burn this card."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Go Anarch";
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`missing minion ${id}`);
  return m;
}
const actionFrame = (state: GameState) => {
  const f = state.frames.find((c) => c.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
  engine.choose(pick.id);
}
function play(engine: VtesEngine): void {
  const option = ids(engine).find((id) => id.startsWith(`play:${NAME}:`));
  expect(option, `not offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}
function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) passive(engine);
}
function game(over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 8, sect: "camarilla", title: null, locked: false, ...over });
  state.seats[0]!.hand = [{ id: "ga", name: NAME }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offered = (engine: VtesEngine) => ids(engine).some((i) => i.startsWith(`play:${NAME}:`));
const card = (state: GameState) => find(state, "V1").attached.find((p) => p.card.id === "ga");

describe("Go Anarch — requirements", () => {
  it("ready non-titled non-Anarch vampire only", () => {
    expect(offered(game().engine)).toBe(true);
    expect(offered(game({ sect: "sabbat" }).engine)).toBe(true);
    expect(offered(game({ sect: "anarch" }).engine)).toBe(false);
    expect(offered(game({ title: "prince" }).engine)).toBe(false);
    expect(offered(game({ kind: "ally" }).engine)).toBe(false);
  });
});

describe("Go Anarch — resolution", () => {
  it("+1 stealth; the vampire becomes Anarch, gets the card and unlocks", () => {
    const { state, engine } = game();
    play(engine);
    expect(find(state, "V1").locked).toBe(true);
    expect(currentStealth(state, actionFrame(state)!.actionId)).toBe(1);
    expect(find(state, "V1").sect).toBe("camarilla");
    finish(engine, state);
    expect(find(state, "V1").sect).toBe("anarch");
    expect(find(state, "V1").locked).toBe(false);
    expect(card(state)).toBeDefined();
  });
  it("ANK 20181017: no blood is paid to become Anarch", () => {
    const { state, engine } = game();
    play(engine);
    finish(engine, state);
    expect(find(state, "V1").blood).toBe(3);
  });
  it("LSJ 20100811: a change of the actual sect; an overriding temporary sect takes precedence and burns the card", () => {
    const { state, engine } = game();
    play(engine);
    finish(engine, state);
    expect(find(state, "V1").underlyingSect).toBeUndefined();
    find(state, "V1").attached.push({
      card: { id: "wr", name: "Writ of Acceptance" },
      statics: { sectOverride: "camarilla" },
      tags: [],
      locked: false,
      controller: "s1",
    } as unknown as MinionState["attached"][number]);
    passive(engine);
    expect(find(state, "V1").sect).toBe("camarilla");
    expect(card(state)).toBeUndefined();
    expect(find(state, "V1").underlyingSect).toBe("anarch");
  });
});
