/**
 * Concealed Weapon (100392) — rulings 7326-7330, plus the cost-modifier and
 * timing clauses (docs/armed-mid-combat-design.md §4).
 *
 * "Only usable before range is determined. ... The weapon cannot cost 3 or
 * more pool or inflict (with a regular strike) aggravated damage or 4 or
 * more damage."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function minion(state: GameState, id: string): MinionState {
  return state.seats.flatMap((s) => s.minions).find((m) => m.id === id)!;
}

/** Alice's V1 bleeds Bob, Bob's W blocks: a real combat, at beforeRange. */
function combat(state: GameState): VtesEngine {
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 30; i++) {
    if (state.frames.some((f) => f.kind === "combat")) break;
    const dp = engine.decision();
    if (!dp) break;
    const want =
      dp.options.find((o) => o.id === "bleed:V1") ??
      dp.options.find((o) => o.id === "block:W") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, want.id]]);
  }
  return engine;
}

/** The weapon card ids Concealed Weapon would reach right now. */
function reach(engine: VtesEngine, candidates: string[]): Set<string> {
  const ids = engine.decision()?.options.map((o) => o.id) ?? [];
  return new Set(
    ids
      .filter((i) => i.startsWith("play:Concealed Weapon"))
      .map((i) => i.split(":").find((p) => candidates.includes(p)))
      .filter((x): x is string => x !== undefined),
  );
}

function inPlay(state: GameState, seat: number, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
  state.seats[seat]!.permanents.push(p);
}

describe("Concealed Weapon (100392) rulings", () => {
  it("RTR 19980623: a weapon's current damage is its strike against a generic opponent", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push(
      { id: "cw", name: "Concealed Weapon" },
      { id: "sword", name: "Bastard Sword" }, // strength weapon: 1 + 1 = 2, legal
      { id: "mark", name: "Mark V" }, // 4 damage: barred (control)
    );
    const got = reach(combat(state), ["sword", "mark"]);
    expect(got.has("sword")).toBe(true);
    expect(got.has("mark")).toBe(false);
  });

  it("LSJ 20020821 / LSJ 20020904: strength and other bonuses are not counted for the damage limit", () => {
    // A bearer with +3 strength still reaches a 3-damage weapon (Chainsaw),
    // and a strong bearer does not unlock a 4-damage one.
    const state = threeSeatGame();
    minion(state, "V1").strength += 3;
    state.seats[0]!.hand.push(
      { id: "cw", name: "Concealed Weapon" },
      { id: "saw", name: "Chainsaw" },
      { id: "sword", name: "Bastard Sword" },
      { id: "mark", name: "Mark V" },
    );
    const got = reach(combat(state), ["saw", "sword", "mark"]);
    expect(got).toEqual(new Set(["saw", "sword"]));
  });

  it("LSJ 20040701 / LSJ 20080125 / ANK 20181216: a cost modification not limited to cards 'played' counts", () => {
    // Combat Shotgun prints 3 pool: barred. Chainsaw prints 2: reached.
    const base = threeSeatGame();
    base.seats[0]!.hand.push(
      { id: "cw", name: "Concealed Weapon" },
      { id: "gun", name: "Combat Shotgun" },
      { id: "saw", name: "Chainsaw" },
    );
    expect(reach(combat(base), ["gun", "saw"])).toEqual(new Set(["saw"]));

    // Centralized Background Check (+1 pool on weapons) lifts Chainsaw to 3:
    // now barred. Positive control above is the same fixture without it.
    const taxed = threeSeatGame();
    inPlay(taxed, 1, "cbc", "Centralized Background Check");
    taxed.seats[0]!.hand.push(
      { id: "cw", name: "Concealed Weapon" },
      { id: "gun", name: "Combat Shotgun" },
      { id: "saw", name: "Chainsaw" },
    );
    expect(reach(combat(taxed), ["gun", "saw"])).toEqual(new Set());
  });

  it("LSJ 20040701: a pool reduction brings a 3-pool weapon under the limit (Black Cat)", () => {
    const state = threeSeatGame();
    const v1 = minion(state, "V1");
    const entry = testRegistry["Black Cat (G1)"]!.cryptEntry!();
    v1.attached.push({
      card: { id: v1.id, name: "Black Cat (G1)" },
      controller: v1.controller,
      owner: v1.controller,
      locked: false,
      usedThisPhase: false,
      statics: entry.statics,
      tags: entry.tags,
    });
    state.seats[0]!.hand.push({ id: "cw", name: "Concealed Weapon" }, { id: "gun", name: "Combat Shotgun" });
    expect(reach(combat(state), ["gun"])).toEqual(new Set(["gun"]));
  });

  it("LSJ 20020729: conditional damage (Poker's aggravated vs Kiasyd) is not a regular strike", () => {
    // Dagger is aggravated only against Kiasyd; the opponent here is Kiasyd
    // and Concealed Weapon still reaches it.
    const state = threeSeatGame();
    minion(state, "W").clan = "Kiasyd";
    state.seats[0]!.hand.push({ id: "cw", name: "Concealed Weapon" }, { id: "dagger", name: "Dagger" }, { id: "torch", name: "Blow Torch" });
    expect(reach(combat(state), ["dagger", "torch"])).toEqual(new Set(["dagger"]));
  });

  it("only usable before range is determined: not offered once range has been determined", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "cw", name: "Concealed Weapon" }, { id: "dagger", name: "Dagger" });
    const engine = combat(state);
    expect(reach(engine, ["dagger"]).has("dagger")).toBe(true);
    // Walk on, always passing, until the combat leaves its first step.
    let later = false;
    for (let i = 0; i < 20; i++) {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (!cf || cf.kind !== "combat") break;
      if (cf.step !== "beforeRange") {
        later = true;
        expect(reach(engine, ["dagger"]).size).toBe(0);
        break;
      }
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(later, "the walk must reach a later combat step").toBe(true);
  });

  // LSJ 20080125 (Alan Sovereign): not applicable — paying from another
  // source changes who pays, not the cost Concealed Weapon reads (the gate
  // measures playCostFor, which has no payer).
  // G00128 / G00131 (equip from hand, outside an action): "must be named, in
  // hand" is the playFromHand source (hand only); the rest is play-from-hand
  // coverage in tests/cards/play-from-hand.test.ts.
});

describe("Computer Hacking (100390)", () => {
  function play(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.blood = 3;
    state.seats[0]!.hand.push({ id: "ch", name: "Computer Hacking" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("Ⓓ Bleed with +1 bleed: bleeds the prey for 2 and prints no stealth", () => {
    const { state, engine } = play();
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Computer Hacking"))!;
    runTrace(engine, [
      ["Alice", opt.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[1]!.pool).toBe(8); // positive: 1 base + 1 bonus
    expect(state.eventLog.some((e) => e.type === "StealthModified")).toBe(false); // negative: no stealth clause
  });
  it("is an action card: not offered outside the minion phase's action window as a master", () => {
    const { state } = play();
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") tf.phase = "master";
    const ids = new VtesEngine(state, testRegistry).decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.startsWith("play:Computer Hacking"))).toBe(false);
  });
});
