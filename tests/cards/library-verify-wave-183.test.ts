/**
 * Wave 183 — the basic "equip from another minion" action (rulebook, Equip):
 * ONE source minion per action, every subset of that source's cards,
 * Helicopter comes locked [LSJ 20100119], Unlicensed Taxicab's extra stealth
 * on an action equipping it [LSJ 20060222], Hag's Wrinkles usable.
 * docs/equip-from-minion-design.md §3
 *
 * // G00086: not applicable — Hag's Wrinkles lists each discipline as its own
 * //   mode (obf, thn); a mode requires only the discipline it uses.
 * // LSJ 20090415: covered in wave-129 (Alastor puts the Helicopter on unlocked).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
function entry(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`${name} is not in the registry`);
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const fromIds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("equipfrom:"));
const holder = (s: GameState, card: string) =>
  s.seats.flatMap((x) => x.minions).find((m) => m.attached.some((p) => p.card.id === card))?.id;

/** Alice: V1 holds `a`, V2 holds `b`, V3 (empty, ready) is the taker. */
function game(a: string[], b: string[] = []) {
  const state = threeSeatGame();
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }), makeMinion("V3", "Alice", { blood: 3 }));
  a.forEach((n, i) => find(state, "V1").attached.push(entry(`a${i}`, n)));
  b.forEach((n, i) => find(state, "V2").attached.push(entry(`b${i}`, n)));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const stealth = (s: GameState) =>
  s.eventLog.filter((e) => e.type === "StealthModified").reduce((n, e) => n + (e as { delta: number }).delta, 0);
function settle(t: { state: GameState; engine: VtesEngine }) {
  for (let i = 0; i < 30 && t.state.frames.some((f) => f.kind === "action"); i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
}

describe("equip from another minion — one source per action", () => {
  it("never mixes cards of two source minions in one announcement", () => {
    const t = game(["Kevlar Vest"], ["Blade of Bellona"]);
    const opts = fromIds(t.engine).filter((o) => o.startsWith("equipfrom:V3:"));
    expect(opts.sort()).toEqual(["equipfrom:V3:a0", "equipfrom:V3:b0"]);
    expect(opts.some((o) => o.includes(","))).toBe(false);
  });
  it("offers every subset of a source's seven cards, e.g. three of seven", () => {
    const t = game(Array.from({ length: 7 }, () => "Blade of Bellona"));
    const opts = fromIds(t.engine).filter((o) => o.startsWith("equipfrom:V3:"));
    expect(opts).toContain("equipfrom:V3:a0,a3,a6");
    expect(opts).toContain("equipfrom:V3:a1,a2,a4");
    expect(opts).toHaveLength(127);
  });
});

describe("equip from another minion — equipped in any fashion", () => {
  it("LSJ 20100119: the Helicopter comes locked when taken from another minion", () => {
    const t = game(["Helicopter"]);
    runTrace(t.engine, [["Alice", "equipfrom:V3:a0"]]);
    settle(t);
    expect(holder(t.state, "a0")).toBe("V3");
    expect(find(t.state, "V3").attached.find((p) => p.card.id === "a0")!.locked).toBe(true);
  });
  it("a card that is not a Helicopter comes unlocked (negative)", () => {
    const t = game(["Blade of Bellona"]);
    runTrace(t.engine, [["Alice", "equipfrom:V3:a0"]]);
    settle(t);
    expect(holder(t.state, "a0")).toBe("V3");
    expect(find(t.state, "V3").attached.find((p) => p.card.id === "a0")!.locked).toBe(false);
  });
  it("LSJ 20060222: Unlicensed Taxicab adds +1 stealth, even with other equipment in the same action", () => {
    const alone = game(["Unlicensed Taxicab"]);
    runTrace(alone.engine, [["Alice", "equipfrom:V3:a0"]]);
    expect(stealth(alone.state)).toBe(2);
    const mixed = game(["Unlicensed Taxicab", "Blade of Bellona"]);
    runTrace(mixed.engine, [["Alice", "equipfrom:V3:a0,a1"]]);
    expect(stealth(mixed.state)).toBe(2);
    const without = game(["Unlicensed Taxicab", "Blade of Bellona"]);
    runTrace(without.engine, [["Alice", "equipfrom:V3:a1"]]);
    expect(stealth(without.state)).toBe(1);
  });
  it("Hag's Wrinkles ('only usable during an equip action') is offered in the move action", () => {
    const t = game(["Blade of Bellona"]);
    find(t.state, "V3").disciplines = { thn: "superior" };
    t.state.seats[0]!.hand = [{ id: "hw", name: "Hag's Wrinkles" }];
    runTrace(t.engine, [["Alice", "equipfrom:V3:a0"]]);
    let offered = false;
    for (let i = 0; i < 8 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Alice" && ids(t.engine).some((o) => o.startsWith("play:Hag's Wrinkles:basic:V3:thn"))) offered = true;
      runTrace(t.engine, [[dp.seat, "pass"]]);
    }
    expect(offered).toBe(true);
  });
  it("Hag's Wrinkles is not offered in a bleed (negative)", () => {
    const t = game([]);
    find(t.state, "V3").disciplines = { thn: "superior" };
    t.state.seats[0]!.hand = [{ id: "hw", name: "Hag's Wrinkles" }];
    runTrace(t.engine, [["Alice", "bleed:V3"]]);
    for (let i = 0; i < 6; i++) {
      const dp = t.engine.decision();
      if (!dp || dp.seat !== "Alice") break;
      expect(ids(t.engine).some((o) => o.startsWith("play:Hag's Wrinkles"))).toBe(false);
      runTrace(t.engine, [[dp.seat, "pass"]]);
    }
  });
});
