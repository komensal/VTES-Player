/**
 * Wave 200 — master trifles: Auspex (discipline master gate + capacity),
 * Artistically Inept (ready Brujah only), The Art of Love (rulings),
 * Ascendance and Backways (no rulings: pinned by their own files).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { capacityOf, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function masterPhase(state: GameState): void {
  const tf = state.frames[0]!;
  if (tf.kind === "turn") {
    tf.phase = "master";
    tf.masterActionsLeft = 1;
  }
}

describe("Auspex (100114) — Master: Discipline", () => {
  function game(disc: Record<string, "basic" | "superior">): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    masterPhase(state);
    Object.assign(find(state, "V1"), { disciplines: disc, capacity: 5 });
    seatOf(state, "Alice").hand = [{ id: "c", name: "Auspex" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const offeredOnV1 = (e: VtesEngine) =>
    optionIds(e).some((o) => o.startsWith("play:Auspex") && o.includes(":V1:"));

  it("gains one level and the vampire is one generation older (+1 capacity)", () => {
    const { state, engine } = game({});
    expect(offeredOnV1(engine)).toBe(true);
    runTrace(engine, [
      ["Alice", optionIds(engine).find((o) => o.startsWith("play:Auspex") && o.includes(":V1:"))!],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(disciplinesOf(find(state, "V1")).aus).toBe("basic");
    expect(capacityOf(find(state, "V1"))).toBe(6);
  });

  it("NEGATIVE: cannot be placed on a vampire with superior Auspex", () => {
    expect(offeredOnV1(game({ aus: "superior" }).engine)).toBe(false);
  });

  it("a vampire with basic Auspex may still take it (basic → superior)", () => {
    expect(offeredOnV1(game({ aus: "basic" }).engine)).toBe(true);
  });
});

describe("Artistically Inept (100101) — any READY Brujah", () => {
  function game(clan: string, torpor = false): VtesEngine {
    const state = threeSeatGame();
    masterPhase(state);
    Object.assign(find(state, "V1"), { clan, inTorpor: torpor });
    seatOf(state, "Alice").hand = [{ id: "c", name: "Artistically Inept" }];
    seatOf(state, "Alice").pool = 10;
    return new VtesEngine(state, testRegistry);
  }
  const onV1 = (e: VtesEngine) =>
    optionIds(e).some((o) => o.startsWith("play:Artistically Inept") && o.includes(":V1:"));

  it("is offered on a ready Brujah", () => {
    expect(onV1(game("Brujah"))).toBe(true);
  });
  it("NEGATIVE: not on a non-Brujah", () => {
    expect(onV1(game("Toreador"))).toBe(false);
  });
  it("NEGATIVE: not on a Brujah in torpor (not ready)", () => {
    expect(onV1(game("Brujah", true))).toBe(false);
  });
  // LSJ 20080604: not applicable — the card provides no action of its own
  // requiring a clan; the burn action is printed on it as "by any Toreador".
});

describe("The Art of Love (100096) — rulings", () => {
  function game(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    seatOf(state, "Alice").minions[0]!.clan = "Toreador antitribu";
    seatOf(state, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    seatOf(state, "Alice").hand.push({ id: "bm", name: "The Art of Love" });
    masterPhase(state);
    const engine = new VtesEngine(state, testRegistry);
    const id = optionIds(engine).find((o) => o.startsWith("play:The Art of Love") && o.split(":").at(-2) === "AL")!;
    engine.choose(id);
    for (let i = 0; i < 8; i++) {
      const p = engine.decision()?.options.find((o) => o.id === "pass");
      if (!p) break;
      engine.choose(p.id);
    }
    return { state, engine };
  }
  const holder = (s: GameState, id: string) => s.seats.find((x) => x.minions.some((m) => m.id === id))?.id;

  it("TOM 19960226-1: requirements do not apply to a card already in play — an ally with a requirement can be taken", () => {
    const { state } = game();
    expect(holder(state, "AL")).toBe("Alice");
  });

  it("ANK 20181110: the owner ousted during the loan → the ally is removed from the game, not returned", () => {
    const { state, engine } = game();
    seatOf(state, "Bob").ousted = true;
    for (let i = 0; i < 400 && holder(state, "AL") === "Alice"; i++) {
      const dp = engine.decision();
      const pick = dp?.options.find((o) => o.id === "pass") ?? dp?.options.find((o) => o.id === "end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(holder(state, "AL")).toBeUndefined();
  });

  it("LSJ 20081105: the BORROWER ousted while holding the ally → the ally is removed from the game", () => {
    const { state, engine } = game();
    // The real oust event (p. 43: everything the seat controls is removed).
    (engine as unknown as { emit(e: unknown): void }).emit({ type: "Ousted", seat: "Alice" });
    expect(holder(state, "AL")).toBeUndefined();
  });

  it("ANK 20210313: the loan lasts through the discard phase — still Alice's until her turn ends", () => {
    const { state, engine } = game();
    expect(holder(state, "AL")).toBe("Alice");
    for (let i = 0; i < 400; i++) {
      const tf = state.frames[0];
      if (tf?.kind === "turn" && tf.phase === "discard") break;
      const dp = engine.decision();
      const pick = dp?.options.find((o) => o.id === "pass") ?? dp?.options.find((o) => o.id === "end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(holder(state, "AL")).toBe("Alice");
  });
  // LSJ 20010119, LSJ 20081105: not applicable — an ally has no torpor; the
  // borrower being ousted is the same removal path as the owner (endBorrow).
});
