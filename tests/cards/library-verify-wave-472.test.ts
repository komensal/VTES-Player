// Wave 472: Elder Michaelis's Hold (3.621, 100621) rebuilt whole.
// Printed (reaction, 1 blood): "Lock this reacting vampire. Give this card to
// the controller of the acting minion and move an action modifier from that
// Methuselah's ash heap to this card. The chosen action modifier costs that
// Methuselah's vampires an additional blood. That Methuselah may burn this card
// by discarding a copy of the chosen action modifier card during his or her
// discard phase. A Methuselah can have only 1 Elder Michaelis's Hold."
// Rulings: G00028 LSJ 20021128 (a card holding cards: if it leaves play, the
// card on it is burned), G00136 LSJ 20010702 / RTR 19941006 / LSJ 19991025 /
// LSJ 20100527 (a minion attempting to block who is locked fails the block,
// unless they woke earlier during the action).
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const seat = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const NAME = "Elder Michaelis's Hold";
const holds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`play:${NAME}:`) && i.includes(":M:"));

/** Alice's V1 bleeds; Bob (holding the card, vampire M) gets the reaction window. */
function bleeding(opts: { bobHand?: string[]; aliceAsh?: Array<[string, string]>; holdOnAlice?: boolean; mBlood?: number } = {}) {
  const state = threeSeatGame();
  find(state, "V1").blood = 4;
  find(state, "M").blood = opts.mBlood ?? 4;
  seat(state, "Bob").hand = (opts.bobHand ?? [NAME]).map((name, i) => ({ id: `h${i}`, name }));
  seat(state, "Alice").ashHeap = (opts.aliceAsh ?? [["d1", "Monkey Wrench"], ["g1", "Mighty Grapple"]]).map(([id, name]) => ({ id, name }));
  if (opts.holdOnAlice) {
    seat(state, "Alice").permanents.push({
      card: { id: "oldhold", name: NAME }, locked: false, usedThisPhase: false,
      tags: [NAME], statics: {}, owner: "Bob",
    } as never);
  }
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
  return { state, engine };
}

const settle = (engine: VtesEngine, state: GameState) => {
  for (let i = 0; i < 8 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((o) => o.id === "pass")!.id);
  }
};

describe("Elder Michaelis's Hold (100621) — playing it", () => {
  it("is offered to a reacting vampire once per action modifier in the acting Methuselah's ash heap (not combat cards)", () => {
    const { engine } = bleeding();
    const offered = holds(engine);
    expect(offered).toHaveLength(1);
    expect(offered[0]).toContain(":M:d1:");
  });

  it("locks the reacting vampire, pays 1 blood, gives itself to the acting minion's controller with the modifier on it", () => {
    const { engine, state } = bleeding();
    engine.choose(holds(engine)[0]!);
    settle(engine, state);
    const hold = seat(state, "Alice").permanents.find((p) => p.card.name === NAME);
    expect(hold).toBeDefined();
    expect(seat(state, "Bob").permanents.some((p) => p.card.name === NAME)).toBe(false);
    expect(hold!.stored?.map((c) => c.name)).toEqual(["Monkey Wrench"]);
    expect((seat(state, "Alice").ashHeap ?? []).some((c) => c.name === "Monkey Wrench")).toBe(false);
    expect((seat(state, "Alice").ashHeap ?? []).some((c) => c.name === "Mighty Grapple")).toBe(true);
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "M").blood).toBe(3);
    expect(hold!.statics.playCostMod).toMatchObject({ amount: 1, pays: "blood", cardName: "Monkey Wrench" });
  });

  it("negative: not offered when the acting Methuselah's ash heap holds no action modifier", () => {
    const { engine } = bleeding({ aliceAsh: [["g1", "Mighty Grapple"]] });
    expect(holds(engine)).toHaveLength(0);
  });

  it("negative: not offered when that Methuselah already has one (only 1 Elder Michaelis's Hold)", () => {
    const { engine } = bleeding({ holdOnAlice: true });
    expect(holds(engine)).toHaveLength(0);
  });

  it("negative: not offered when the reacting vampire cannot pay the 1 blood", () => {
    const { engine } = bleeding({ mBlood: 0 });
    expect(holds(engine)).toHaveLength(0);
  });

  it("negative: the acting minion's own controller is not offered it", () => {
    const { engine } = bleeding({ bobHand: [] });
    expect(holds(engine)).toHaveLength(0);
  });
});

describe("Elder Michaelis's Hold — LSJ 20021128 (G00028): the card on it is burned when it leaves play", () => {
  it("LSJ 20021128: burning the Hold files the held action modifier to its owner's ash heap", () => {
    const { engine, state } = bleeding();
    engine.choose(holds(engine)[0]!);
    settle(engine, state);
    const hold = seat(state, "Alice").permanents.find((p) => p.card.name === NAME)!;
    engine.burnPermanent(hold.card.id);
    expect(seat(state, "Alice").permanents.some((p) => p.card.name === NAME)).toBe(false);
    expect((seat(state, "Alice").ashHeap ?? []).some((c) => c.name === "Monkey Wrench")).toBe(true);
  });
});

describe("Elder Michaelis's Hold — G00136 (LSJ 20010702 / RTR 19941006 / LSJ 19991025 / LSJ 20100527)", () => {
  /** Alice bleeds, Bob's M attempts to block; optionally M reacts with the Hold during the attempt. */
  function attempt(react: boolean) {
    const state = threeSeatGame();
    find(state, "V1").blood = 4;
    for (const id of ["W", "M"]) find(state, id).blood = 4;
    seat(state, "Bob").hand = [{ id: "h0", name: NAME }];
    seat(state, "Alice").ashHeap = [{ id: "d1", name: "Monkey Wrench" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    let pending = react;
    for (let i = 0; i < 14 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (state.frames.some((f) => f.kind === "combat")) break;
      const play = pending && dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith(`play:${NAME}:`) && o.id.includes(":M:")) : undefined;
      if (play) pending = false;
      engine.choose((play ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    return { state, engine };
  }

  it("LSJ 20010702: a blocker locked by the Hold while attempting to block FAILS the block — no combat (positive control: without the Hold the block succeeds and combat starts)", () => {
    const control = attempt(false);
    expect(control.state.frames.some((f) => f.kind === "combat"), "control: M's block should lead to combat").toBe(true);
    const reacted = attempt(true);
    expect(seat(reacted.state, "Alice").permanents.some((p) => p.card.name === NAME), "the Hold was played").toBe(true);
    expect(reacted.state.frames.some((f) => f.kind === "combat")).toBe(false);
  });
});
