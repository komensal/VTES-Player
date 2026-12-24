/**
 * Wave 450 — Earth-Feeder (100603). Rulings: group G00064 "Special hunt
 * action" (RBK): a minion can perform this special hunt only once per turn.
 * "+2 stealth hunt action. Requires a ready Laibon. Hunt. If the hunt is
 * successful, put this card on this acting Laibon. This Laibon gets +1
 * stealth when hunting. A vampire can have only one Earth-Feeder."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function drive(engine: VtesEngine, until: () => boolean, max = 60): void {
  for (let i = 0; i < max && !until(); i++) {
    const d = engine.decision();
    if (!d) return;
    runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
  }
}
function game(over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 8, locked: false, sect: "laibon", ...over });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3, capacity: 8, sect: "laibon" }));
  state.seats[0]!.hand.push({ id: "ef1", name: "Earth-Feeder" }, { id: "ef2", name: "Earth-Feeder" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const playOpt = (g: ReturnType<typeof game>, actor: string, card: string) =>
  ids(g.engine).find((o) => o.startsWith(`play:Earth-Feeder:`) && o.includes(`:${actor}:`) && o.includes(card));
const busy = (s: GameState) => s.frames.some((f) => f.kind === "action" || f.kind === "cardPlay");

describe("Earth-Feeder (100603)", () => {
  it("requires a Laibon: a non-Laibon is not offered it (positive control: a Laibon is)", () => {
    const no = game({ sect: "camarilla" });
    expect(playOpt(no, "V1", "ef1")).toBeUndefined();
    const yes = game();
    expect(playOpt(yes, "V1", "ef1")).toBeDefined();
  });
  it("is a hunt action with +2 stealth", () => {
    const g = game();
    runTrace(g.engine, [["Alice", playOpt(g, "V1", "ef1")!]]);
    drive(g.engine, () => g.state.frames.some((f) => f.kind === "action"));
    const af = g.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(af.actionKind).toBe("hunt");
    expect(currentStealth(g.state, af.actionId)).toBe(2);
  });
  it("success: hunts for blood and goes on the actor; +1 stealth on later hunts; only one per vampire", () => {
    const g = game();
    runTrace(g.engine, [["Alice", playOpt(g, "V1", "ef1")!]]);
    drive(g.engine, () => !busy(g.state));
    const v1 = find(g.state, "V1");
    expect(v1.blood).toBe(4);
    expect(v1.attached.some((p) => p.card.name === "Earth-Feeder")).toBe(true);
    expect(v1.attached[0]!.statics.huntStealthBearer).toBe(1);
    // the second copy is not offered to the same vampire, but is to the other Laibon
    expect(playOpt(g, "V1", "ef2")).toBeUndefined();
    expect(playOpt(g, "V2", "ef2")).toBeDefined();
    // the other Laibon carries no bonus
    expect(find(g.state, "V2").attached).toEqual([]);
  });
  it("failure (blocked): no blood, the card is not put on the actor", () => {
    const g = game();
    find(g.state, "M").attached.push({ card: { id: "radio", name: "KRCG News Radio" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
    runTrace(g.engine, [["Alice", playOpt(g, "V1", "ef1")!]]);
    drive(g.engine, () => ids(g.engine).includes("block:M"));
    runTrace(g.engine, [["Bob", "block:M"]]);
    drive(g.engine, () => !busy(g.state));
    const v1 = find(g.state, "V1");
    expect(v1.attached).toEqual([]);
    expect(v1.blood).toBeLessThanOrEqual(3); // combat may cost blood; no hunt gain
  });
  it("the attached card gives +1 stealth to the bearer's hunts (positive control: a bare Laibon)", () => {
    const g = game();
    runTrace(g.engine, [["Alice", playOpt(g, "V1", "ef1")!]]);
    drive(g.engine, () => !busy(g.state));
    // V1 now carries it; both hunt after the turn's minion phase continues
    const stealthOfHunt = (id: string): number => {
      find(g.state, id).locked = false;
      const hunt = ids(g.engine).find((o) => o === `hunt:${id}`);
      expect(hunt).toBeDefined();
      runTrace(g.engine, [["Alice", hunt!]]);
      const af = g.state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      return currentStealth(g.state, af.actionId);
    };
    const withCard = stealthOfHunt("V1");
    const g2 = game();
    const bare = (() => {
      find(g2.state, "V1").locked = false;
      runTrace(g2.engine, [["Alice", "hunt:V1"]]);
      const af = g2.state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      return currentStealth(g2.state, af.actionId);
    })();
    expect(withCard).toBe(bare + 1);
  });
  it("G00064: a minion performs a card's special hunt only once per turn, even after unlocking and a failed first hunt", () => {
    const g = game();
    find(g.state, "M").attached.push({ card: { id: "radio", name: "KRCG News Radio" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
    expect(playOpt(g, "V1", "ef1")).toBeDefined();
    runTrace(g.engine, [["Alice", playOpt(g, "V1", "ef1")!]]);
    drive(g.engine, () => ids(g.engine).includes("block:M"));
    runTrace(g.engine, [["Bob", "block:M"]]);
    drive(g.engine, () => !busy(g.state));
    const v1 = find(g.state, "V1");
    expect(v1.attached).toEqual([]); // failed hunt: no card on the vampire
    v1.locked = false;
    v1.playedSinceUnlock = [];
    expect(playOpt(g, "V1", "ef2")).toBeUndefined();
    // positive control: the other Laibon has not hunted this turn
    expect(playOpt(g, "V2", "ef2")).toBeDefined();
  });
});
