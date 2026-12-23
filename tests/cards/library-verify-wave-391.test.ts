// Wave 391: Chiram's Hold (3.343, 100343) rebuilt whole.
// Printed: "Requires a ready vampire in combat with an acting minion. Only
// usable before range is determined. Give this card to the controller of the
// acting minion and move a combat card from that Methuselah's ash heap to this
// card. The chosen combat card costs that Methuselah's vampires an additional
// blood. That Methuselah may burn this card by discarding a copy of the chosen
// combat card during his or her discard phase. A Methuselah can have only 1
// Chiram's Hold."  Printed blood cost 1.
// Rulings: LSJ 20021128 (G00028 "Cards holding cards": if it leaves play, the
// card on it is burned).
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, playCostFor } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const seat = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const holds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Chiram's Hold:"));

/** Alice's V1 bleeds, Bob's M blocks: M is in combat with the acting V1. */
function blocked(opts: {
  bobHand?: string[]; aliceAsh?: Array<[string, string]>; holdOnAlice?: boolean; mBlood?: number; aliceToAct?: boolean;
} = {}) {
  const state = threeSeatGame();
  find(state, "V1").blood = 4;
  find(state, "M").blood = opts.mBlood ?? 4;
  seat(state, "Bob").hand = (opts.bobHand ?? ["Chiram's Hold"]).map((name, i) => ({ id: `h${i}`, name }));
  seat(state, "Alice").ashHeap = (opts.aliceAsh ?? [["g1", "Mighty Grapple"], ["r1", "Deflection"]]).map(([id, name]) => ({ id, name }));
  if (opts.holdOnAlice) {
    seat(state, "Alice").permanents.push({
      card: { id: "oldhold", name: "Chiram's Hold" }, locked: false, usedThisPhase: false,
      tags: ["Chiram's Hold"], statics: {}, owner: "Bob",
    } as never);
  }
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  // Alice (the acting side) is asked first in combat.beforeRange; Bob after her pass.
  if (!opts.aliceToAct) runTrace(engine, [["Alice", "pass"]]);
  return { state, engine };
}

describe("Chiram's Hold (100343) — playing it", () => {
  it("is offered before range to the vampire in combat with the acting minion, once per combat card in the acting Methuselah's ash heap", () => {
    const { engine } = blocked();
    const offered = holds(engine);
    // Mighty Grapple is a combat card; Deflection is an action modifier / reaction and is not.
    expect(offered).toHaveLength(1);
    expect(offered[0]).toContain(":M:g1:");
  });

  it("gives itself to the acting minion's controller with the chosen combat card on it, face up", () => {
    const { engine, state } = blocked();
    engine.choose(holds(engine)[0]!);
    for (let i = 0; i < 6 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    const alice = seat(state, "Alice");
    const hold = alice.permanents.find((p) => p.card.name === "Chiram's Hold");
    expect(hold).toBeDefined();
    expect(seat(state, "Bob").permanents.some((p) => p.card.name === "Chiram's Hold")).toBe(false);
    expect(hold!.stored?.map((c) => c.name)).toEqual(["Mighty Grapple"]);
    expect((alice.ashHeap ?? []).some((c) => c.name === "Mighty Grapple")).toBe(false);
    expect((alice.ashHeap ?? []).some((c) => c.name === "Deflection")).toBe(true);
    // The card costs 1 blood, paid by the vampire playing it.
    expect(find(state, "M").blood).toBe(3);
  });

  it("negative: not offered when the acting Methuselah's ash heap holds no combat card", () => {
    const { engine } = blocked({ aliceAsh: [["r1", "Deflection"]] });
    expect(holds(engine)).toEqual([]);
  });

  it("positive control: the same fixture with a combat card in that ash heap offers it", () => {
    const { engine } = blocked({ aliceAsh: [["g1", "Mighty Grapple"]] });
    expect(holds(engine)).toHaveLength(1);
  });

  it("negative: a Methuselah can have only 1 Chiram's Hold", () => {
    const { engine } = blocked({ holdOnAlice: true });
    expect(holds(engine)).toEqual([]);
  });

  it("negative: only before range is determined — never offered in a later combat window", () => {
    const { engine } = blocked();
    expect(holds(engine)).toHaveLength(1);
    const seen: string[] = [];
    for (let i = 0; i < 10 && engine.decision()?.window?.startsWith("combat."); i++) {
      const dp = engine.decision()!;
      if (dp.window !== "combat.beforeRange") {
        seen.push(dp.window);
        expect(holds(engine)).toEqual([]);
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(seen.length).toBeGreaterThan(0);
  });

  it("negative: not offered when the vampire cannot pay its 1 blood", () => {
    const { engine } = blocked({ mBlood: 0 });
    expect(holds(engine)).toEqual([]);
  });

  it("negative: not played by the ACTING side (it needs a vampire in combat WITH an acting minion)", () => {
    const { engine, state } = blocked({ bobHand: [], aliceToAct: true });
    // Alice's decision is the first one; her hand is read when options are generated.
    seat(state, "Alice").hand = [{ id: "ah", name: "Chiram's Hold" }];
    seat(state, "Bob").ashHeap = [{ id: "bg", name: "Mighty Grapple" }];
    runTrace(engine, [["Alice", "pass"]]);
    runTrace(engine, [["Bob", "pass"]]);
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    expect(holds(engine)).toEqual([]);
  });
});

describe("Chiram's Hold (100343) — what it does to the holder", () => {
  function played() {
    const g = blocked();
    g.engine.choose(holds(g.engine)[0]!);
    for (let i = 0; i < 6 && g.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      g.engine.choose(g.engine.decision()!.options.find((o) => o.id === "pass")!.id);
    }
    return g;
  }
  const grapple = { name: "Mighty Grapple", bloodCost: 0, poolCost: 0, types: ["combat" as const], requires: [] as string[] };

  it("the chosen combat card costs that Methuselah's vampires an additional blood", () => {
    const { state } = played();
    expect(playCostFor(state, grapple, find(state, "V1"), null, null, null, "Alice").blood).toBe(1);
  });

  it("negative: other combat cards cost nothing extra, and the other Methuselah's vampires pay no extra", () => {
    const { state } = played();
    expect(playCostFor(state, { ...grapple, name: "Immortal Grapple" }, find(state, "V1"), null, null, null, "Alice").blood).toBe(0);
    expect(playCostFor(state, grapple, find(state, "M"), null, null, null, "Bob").blood).toBe(0);
  });

  it("negative space: with no Hold the same card costs its printed 0", () => {
    const { state } = blocked();
    expect(playCostFor(state, grapple, find(state, "V1"), null, null, null, "Alice").blood).toBe(0);
  });
});

describe("Chiram's Hold (100343) — burning it in the discard phase", () => {
  function onAlice(aliceHand: string[]) {
    const state = threeSeatGame();
    seat(state, "Alice").hand = aliceHand.map((name, i) => ({ id: `ah${i}`, name }));
    seat(state, "Alice").library = [{ id: "lib1", name: "Conditioning" }];
    seat(state, "Alice").permanents.push({
      card: { id: "hold", name: "Chiram's Hold" }, locked: false, usedThisPhase: false,
      tags: ["Chiram's Hold"], owner: "Alice",
      statics: { playCostMod: { amount: 1, pays: "blood", cardName: "Mighty Grapple", controllerOnly: true } },
      stored: [{ id: "g1", name: "Mighty Grapple" }],
    } as never);
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 30 && engine.decision()?.window !== "turn.discard"; i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    return { state, engine };
  }
  const BURN = "ability:Chiram's Hold:hold:burn";

  it("offers discarding a copy of the chosen combat card to burn it", () => {
    const { engine } = onAlice(["Mighty Grapple"]);
    expect(engine.decision()?.window).toBe("turn.discard");
    expect(ids(engine)).toContain(BURN);
  });

  it("negative: not offered without a copy of the chosen card in hand (another combat card does not do)", () => {
    const { engine } = onAlice(["Immortal Grapple"]);
    expect(engine.decision()?.window).toBe("turn.discard");
    expect(ids(engine)).not.toContain(BURN);
  });

  it("negative: not offered outside the discard phase, nor once the discard phase action is spent", () => {
    const early = onAlice(["Mighty Grapple"]);
    const g = threeSeatGame();
    seat(g, "Alice").hand = [{ id: "ah0", name: "Mighty Grapple" }];
    seat(g, "Alice").permanents.push({
      card: { id: "hold", name: "Chiram's Hold" }, locked: false, usedThisPhase: false, tags: ["Chiram's Hold"],
      owner: "Alice", statics: { playCostMod: { amount: 1, pays: "blood", cardName: "Mighty Grapple", controllerOnly: true } },
      stored: [{ id: "g1", name: "Mighty Grapple" }],
    } as never);
    const minionPhase = new VtesEngine(g, testRegistry);
    expect(minionPhase.decision()?.window).not.toBe("turn.discard");
    expect(ids(minionPhase)).not.toContain(BURN);
    // Same discard window, action spent.
    const tf = early.state.frames.find((f) => f.kind === "turn");
    if (tf?.kind !== "turn") throw new Error("no turn frame");
    expect(ids(early.engine)).toContain(BURN);
    tf.discardActionsLeft = 0;
    expect(ids(new VtesEngine(early.state, testRegistry))).not.toContain(BURN);
  });

  it("burns the Hold and the card on it, and discards the copy", () => {
    const { engine, state } = onAlice(["Mighty Grapple"]);
    engine.choose(BURN);
    expect(seat(state, "Alice").permanents.some((p) => p.card.name === "Chiram's Hold")).toBe(false);
    expect(seat(state, "Alice").hand.some((c) => c.name === "Mighty Grapple")).toBe(false);
    // LSJ 20021128: the card on it is burned — and a burned card goes to its owner's ash heap (p. 16).
    expect((seat(state, "Alice").ashHeap ?? []).some((c) => c.id === "g1")).toBe(true);
  });

  it("LSJ 20021128: if it leaves play, the card on it is burned", () => {
    const { engine, state } = onAlice([]);
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("hold");
    expect(seat(state, "Alice").permanents.some((p) => p.card.name === "Chiram's Hold")).toBe(false);
    expect((seat(state, "Alice").ashHeap ?? []).some((c) => c.id === "g1")).toBe(true);
  });
});
