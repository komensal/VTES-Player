/**
 * Wave 434 — Deep Cover Agent (100514). "+1 stealth action. Requires a
 * ready Seraph. Unique. Ⓓ Put this card on a younger ready vampire. You
 * still control this card. During your unlock phase, you may look at this
 * vampire's controller's hand. This vampire can burn this card as a Ⓓ
 * action."
 * Rulings: LSJ 20091203, ANK 20240610 (direct), LSJ 20100203-2 (G00092).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const DCA = "Deep Cover Agent";

/** Alice (V1, a Seraph, capacity 6) holds the card; Bob's W is capacity 4, M is 8. */
function base(): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, seraph: true });
  Object.assign(find(state, "W"), { capacity: 4 });
  Object.assign(find(state, "M"), { capacity: 8 });
  return state;
}
function attach(state: GameState, minionId: string, controller: string, cardId = "dca"): void {
  find(state, minionId).attached.push({
    card: { id: cardId, name: DCA }, controller, locked: false, usedThisPhase: false, statics: {}, tags: [DCA],
  } as never);
}
function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}
function turnOf(state: GameState, seat: string, phase: "minion" | "unlock"): void {
  const f = state.frames[0]!;
  if (f.kind !== "turn") throw new Error("fixture");
  f.seat = seat;
  f.phase = phase;
  if (phase === "unlock") { f.unlockDone = false; f.unlockAbilitiesDone = false; }
}

describe("Deep Cover Agent (100514) — playing it", () => {
  const play = (s: GameState) => {
    s.seats[0]!.hand = [{ id: "dca", name: DCA }];
    return new VtesEngine(s, testRegistry);
  };
  const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${DCA}`));

  it("offered on a YOUNGER ready vampire of any Methuselah; not on an older one or on the actor", () => {
    const s = base();
    Object.assign(find(s, "N"), { capacity: 3 });
    const e = play(s);
    expect(offers(e).some((x) => x.includes(":V1:W:"))).toBe(true); // Bob, 4 < 6
    expect(offers(e).some((x) => x.includes(":V1:N:"))).toBe(true); // Carol, 3 < 6
    expect(offers(e).some((x) => x.includes(":V1:M:"))).toBe(false); // 8 > 6
    expect(offers(e).some((x) => x.includes(":V1:V1:"))).toBe(false);
  });
  it("negative: a younger vampire in torpor is not a READY vampire", () => {
    const s = base();
    Object.assign(find(s, "W"), { inTorpor: true });
    expect(offers(play(s)).some((x) => x.includes(":V1:W:"))).toBe(false);
  });
  it("requires a ready Seraph: a non-Seraph actor cannot play it (positive control above)", () => {
    const s = base();
    Object.assign(find(s, "V1"), { seraph: false });
    expect(offers(play(s))).toEqual([]);
  });
  it("resolves onto the chosen vampire and the player who played it still controls it", () => {
    const s = base();
    const e = play(s);
    const o = offers(e).find((x) => x.includes(":V1:W:"))!;
    resolveUnblocked(e, o);
    const att = find(s, "W").attached.find((p) => p.card.id === "dca")!;
    expect(att).toBeTruthy();
    expect(att.controller).toBe("Alice");
    expect(find(s, "V1").attached.some((p) => p.card.id === "dca")).toBe(false);
  });
});

describe("Deep Cover Agent (100514) — the unlock-phase look", () => {
  const peek = `ability:${DCA}:dca:peek`;
  it("Alice's unlock phase: she may look at the hand of the bearer's controller; Alice sees Bob's cards", () => {
    const s = base();
    attach(s, "W", "Alice");
    turnOf(s, "Alice", "unlock");
    const e = new VtesEngine(s, testRegistry);
    expect(e.decision()!.seat).toBe("Alice");
    expect(ids(e)).toContain(peek);
    runTrace(e, [["Alice", peek]]);
    const rv = s.eventLog.filter((x) => x.type === "CardsRevealed").pop();
    expect(rv && rv.type === "CardsRevealed" && rv.to === "Alice" && rv.cards.includes("d1")).toBe(true);
  });
  it("once per unlock phase: not offered again after use", () => {
    const s = base();
    attach(s, "W", "Alice");
    turnOf(s, "Alice", "unlock");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", peek]]);
    expect(e.decision() === null || !ids(e).includes(peek)).toBe(true);
  });
  it("negative: not during somebody else's unlock phase (Alice is offered no look in Bob's)", () => {
    const s = base();
    attach(s, "W", "Alice");
    turnOf(s, "Bob", "unlock");
    const e = new VtesEngine(s, testRegistry);
    for (let i = 0; i < 6 && e.decision(); i++) {
      const d = e.decision()!;
      if (d.window !== "turn.unlock") break;
      expect(d.options.map((o) => o.id)).not.toContain(peek);
      if (!d.options.some((o) => o.id === "pass")) break;
      runTrace(e, [[d.seat, "pass"]]);
    }
  });
  it("negative: the bearer's controller has no cards in hand", () => {
    const s = base();
    attach(s, "W", "Alice");
    s.seats[1]!.hand = [];
    turnOf(s, "Alice", "unlock");
    const e = new VtesEngine(s, testRegistry);
    expect(e.decision() === null || !ids(e).includes(peek)).toBe(true);
  });
  it("negative: on one of Alice's OWN vampires there is no other hand to look at", () => {
    const s = base();
    attach(s, "V1", "Alice");
    turnOf(s, "Alice", "unlock");
    const e = new VtesEngine(s, testRegistry);
    expect(e.decision() === null || !ids(e).includes(peek)).toBe(true);
  });
});

describe("Deep Cover Agent (100514) — the burn option", () => {
  const burn = `act:${DCA}:dca:burn:W`;
  const bobMinion = (s: GameState) => {
    attach(s, "W", "Alice");
    turnOf(s, "Bob", "minion");
    return new VtesEngine(s, testRegistry);
  };
  it("ANK 20240610: the bearer may burn it as a Ⓓ action when Alice controls no ready Seraph (positive control)", () => {
    const s = base();
    Object.assign(find(s, "V1"), { seraph: false });
    const e = bobMinion(s);
    expect(ids(e)).toContain(burn);
    // Bob's other vampire is not the bearer.
    expect(ids(e)).not.toContain(`act:${DCA}:dca:burn:M`);
  });
  it("ANK 20240610: not offered while the card's controller controls a ready Seraph, with or without a valid target", () => {
    const s = base();
    const e = bobMinion(s);
    expect(ids(e)).not.toContain(burn);
  });
  it("LSJ 20091203: usable when all of Alice's Seraphs are in torpor", () => {
    const s = base();
    Object.assign(find(s, "V1"), { inTorpor: true });
    expect(ids(bobMinion(s))).toContain(burn);
  });
  it("LSJ 20100203-2: being Unique does not matter — a copy already in play does not enable the burn while a ready Seraph is controlled", () => {
    const s = base();
    attach(s, "M", "Alice", "dca2"); // a second copy elsewhere in play
    const e = bobMinion(s);
    expect(ids(e)).not.toContain(burn);
    // positive control: same board, Seraph gone → offered
    const s2 = base();
    Object.assign(find(s2, "V1"), { seraph: false });
    attach(s2, "M", "Alice", "dca2");
    expect(ids(bobMinion(s2))).toContain(burn);
  });
  it("the action is directed at the card's controller and burning removes the card", () => {
    const s = base();
    Object.assign(find(s, "V1"), { seraph: false });
    const e = bobMinion(s);
    runTrace(e, [["Bob", burn]]);
    const af = s.frames.find((f) => f.kind === "action");
    expect(af && af.kind === "action" && af.target).toBe("Alice");
    for (let i = 0; i < 40 && e.decision() && e.decision()!.options.some((o) => o.id === "pass"); i++) {
      runTrace(e, [[e.decision()!.seat, "pass"]]);
    }
    expect(find(s, "W").attached.some((p) => p.card.id === "dca")).toBe(false);
  });
});
