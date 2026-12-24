/**
 * Wave 497 — The Framing (100786), 3.786. docs/the-framing-design.md
 *
 * "+1 stealth action. Requires an anarch. Ⓓ Put this card on the acting
 *  anarch and choose a ready minion. If the anarch with this card is
 *  blocked, this card is burned. Then the blocking minion enters combat with
 *  the chosen minion instead of this anarch (or the action ends with no
 *  combat if that combat cannot occur)."
 * No rulings exist for this card (rules:lookup, raw record).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "The Framing";
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`missing minion ${id}`);
  return m;
}
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const began = (state: GameState) => state.eventLog.filter((e) => e.type === "CombatBegan");
const combat = (state: GameState) => state.frames.find((f) => f.kind === "combat");
const actionFrame = (state: GameState) => state.frames.find((f) => f.kind === "action");
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
}
function game(sect: string = "anarch") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, sect });
  find(state, "M").attached.push({ card: { id: "eyes", name: "test intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] } as never);
  state.seats[0]!.hand = [{ id: "fr", name: NAME }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Plays The Framing on V1 naming `chosen`, lets it resolve unblocked (the card lands then),
 *  unlocks V1, then V1 bleeds Bob and Bob's M blocks. */
function toBlock(chosen: string, sect = "anarch") {
  const g = game(sect);
  const opt = ids(g.engine).find((i) => i.startsWith(`play:${NAME}:basic:V1:${chosen}:`));
  expect(opt, `offered: ${ids(g.engine).join(", ")}`).toBeDefined();
  g.engine.choose(opt!);
  for (let i = 0; i < 60 && g.engine.decision() && (actionFrame(g.state) || g.engine.decision()!.window === "card.asPlayed"); i++) passive(g.engine);
  expect(find(g.state, "V1").attached.some((p) => p.card.id === "fr"), "card landed on the anarch").toBe(true);
  find(g.state, "V1").locked = false;
  const bleed = ids(g.engine).find((i) => i.startsWith("bleed:V1"));
  expect(bleed, `offered: ${ids(g.engine).join(", ")}`).toBeDefined();
  g.engine.choose(bleed!);
  for (let i = 0; i < 30 && !ids(g.engine).includes("block:M"); i++) passive(g.engine);
  expect(ids(g.engine)).toContain("block:M");
  return g;
}

describe("The Framing (100786)", () => {
  it("requires an anarch: offered to an anarch, not to a non-anarch (positive control)", () => {
    const yes = game("anarch");
    expect(ids(yes.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(true);
    const no = game("camarilla");
    expect(ids(no.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(false);
  });
  it("blocked: the card burns and the BLOCKER fights the chosen minion, not the anarch", () => {
    const { state, engine } = toBlock("W");
    engine.choose("block:M");
    for (let i = 0; i < 30 && !combat(state) && engine.decision(); i++) passive(engine);
    const c = combat(state);
    expect(c).toBeDefined();
    if (c?.kind !== "combat") throw new Error("no combat");
    expect([c.acting, c.opposing].sort()).toEqual(["M", "W"]);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fr")).toBe(false);
    expect((state.seats[0]!.ashHeap ?? []).some((x) => x.id === "fr")).toBe(true);
  });
  it("chosen minion IS the blocker: the card burns and there is no combat", () => {
    const { state, engine } = toBlock("M");
    engine.choose("block:M");
    for (let i = 0; i < 30 && actionFrame(state) && engine.decision(); i++) passive(engine);
    expect(combat(state)).toBeUndefined();
    expect(began(state)).toHaveLength(0);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fr")).toBe(false);
  });
  it("chosen minion in torpor by then: no combat", () => {
    const { state, engine } = toBlock("W");
    Object.assign(find(state, "W"), { inTorpor: true });
    engine.choose("block:M");
    for (let i = 0; i < 30 && actionFrame(state) && engine.decision(); i++) passive(engine);
    expect(combat(state)).toBeUndefined();
    expect(began(state)).toHaveLength(0);
  });
  it("an unblocked later action: the card stays on the anarch (positive control for the burn)", () => {
    const { state, engine } = toBlock("W");
    for (let i = 0; i < 60 && actionFrame(state) && engine.decision(); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(find(state, "V1").attached.some((p) => p.card.id === "fr")).toBe(true);
    expect(combat(state)).toBeUndefined();
  });
});
