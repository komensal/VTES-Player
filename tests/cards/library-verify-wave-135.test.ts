/**
 * Sword of the Archangel (102261) — the clauses wave weapon-riders left
 * untested: the once-each-combat cancel, grapple AND aim, "cost is not
 * paid", the opposing-minion gate, the once-each-turn unlock, the Salubri
 * requirement, and the Cancel-group rulings that can be exercised.
 *
 * "Once each combat, this Salubri can burn 1 blood to cancel a grapple or
 * aim card as it is played by the opposing minion, and its cost is not
 * paid. Once each turn, if the opposing vampire is burned during this
 * weapon's strike resolution and the bearer remains ready, the bearer can
 * unlock at the end of combat."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const SW = "ability:Sword of the Archangel:sw:cancelkw";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
  return p;
}
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function pass(e: VtesEngine): void {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    pass(engine);
  }
  return false;
}
/** Walk until the Sword's cancel is offered or the card has resolved. */
function walkPastPlay(engine: VtesEngine, state: GameState, limit = 30): void {
  for (let i = 0; i < limit && engine.decision(); i++) {
    if (ids(engine).includes(SW)) return;
    if (state.eventLog.some((e) => e.type === "CardCanceled")) return;
    pass(engine);
  }
}

/** Alice's V1 bleeds, Bob's M blocks; Alice holds `hand`. Sword on M unless told otherwise. */
function intoCombat(hand: string[], setup: (s: GameState) => void = () => {}, swordOn = "M") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: { pot: "basic", ser: "basic", for: "basic" } });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  Object.assign(find(state, swordOn), { clan: "Salubri" }); // "this Salubri can burn 1 blood…"
  equip(state, swordOn, "sw", "Sword of the Archangel");
  hand.forEach((n, i) => state.seats[0]!.hand.push({ id: `h${i}`, name: n }));
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function playCard(engine: VtesEngine, name: string): void {
  expect(walkTo(engine, `play:${name}:`)).toBe(true);
  const id = ids(engine).find((o) => o.startsWith(`play:${name}:`))!;
  runTrace(engine, [["Alice", id]]);
}
const handNames = (s: GameState) => s.seats[0]!.hand.map((c) => c.name);
const heapNames = (s: GameState) => (s.seats[0]!.ashHeap ?? []).map((c) => c.name);

describe("Sword of the Archangel — cancel a grapple or aim", () => {
  it("cancels a GRAPPLE: burns 1 blood, the card has still been PLAYED (leaves the hand, goes to the ash heap)", () => {
    const { state, engine } = intoCombat(["Shoulder Drop"]);
    playCard(engine, "Shoulder Drop");
    expect(walkTo(engine, SW)).toBe(true);
    const before = find(state, "M").blood;
    runTrace(engine, [["Bob", SW]]);
    expect(find(state, "M").blood).toBe(before - 1);
    walkPastPlay(engine, state);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Shoulder Drop")).toBe(true);
    // [ANK 20190104]/[RBK cancel-a-card]: the canceled card has still been played.
    expect(handNames(state)).not.toContain("Shoulder Drop");
    expect(heapNames(state)).toContain("Shoulder Drop");
    // …and the Sword is spent for this combat.
    expect(combat(state)!.usedThisCombat).toContain("sw");
  });

  it("cancels an AIM card too (Target Head, played when choosing a strike)", () => {
    const { state, engine } = intoCombat(["Target Head"]);
    playCard(engine, "Target Head");
    expect(walkTo(engine, SW)).toBe(true);
    const before = find(state, "M").blood;
    runTrace(engine, [["Bob", SW]]);
    expect(find(state, "M").blood).toBe(before - 1);
    walkPastPlay(engine, state);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Target Head")).toBe(true);
  });

  it("its cost is NOT PAID: the canceled grapple's blood cost is refunded (Grasp of the Python, 1 blood)", () => {
    const { state, engine } = intoCombat(["Grasp of the Python"]);
    const start = find(state, "V1").blood;
    playCard(engine, "Grasp of the Python");
    expect(walkTo(engine, SW)).toBe(true);
    runTrace(engine, [["Bob", SW]]);
    walkPastPlay(engine, state);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Grasp of the Python")).toBe(true);
    expect(find(state, "V1").blood).toBe(start);
  });

  it("NEGATIVE SPACE: the control — an UNCANCELED Grasp of the Python does cost its blood", () => {
    const { state, engine } = intoCombat(["Grasp of the Python"]);
    const start = find(state, "V1").blood;
    playCard(engine, "Grasp of the Python");
    expect(walkTo(engine, SW)).toBe(true);
    // Bob declines (passes) — the card resolves and its cost stays paid.
    for (let i = 0; i < 12 && ids(engine).includes(SW); i++) pass(engine);
    expect(find(state, "V1").blood).toBe(start - 1);
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
  });

  it("ONCE EACH COMBAT: with the Sword already used this combat, the next grapple is not offered a cancel", () => {
    const { state, engine } = intoCombat(["Shoulder Drop"], () => {});
    combat(state)!.usedThisCombat.push("sw");
    playCard(engine, "Shoulder Drop");
    for (let i = 0; i < 12 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(SW);
      pass(engine);
    }
  });

  it("NEGATIVE SPACE: a card that is neither grapple nor aim is not cancelable (Skin of Steel)", () => {
    const { state, engine } = intoCombat(["Skin of Steel"]);
    expect(walkTo(engine, "play:Skin of Steel:", 60)).toBe(true);
    const id = ids(engine).find((o) => o.startsWith("play:Skin of Steel:"))!;
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 12 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(SW);
      pass(engine);
    }
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
  });

  it("NEGATIVE SPACE: only the OPPOSING minion's card — a bearer does not cancel its own grapple", () => {
    // Sword on the ACTOR V1, who plays the grapple himself.
    const { engine } = intoCombat(["Shoulder Drop"], () => {}, "V1");
    playCard(engine, "Shoulder Drop");
    for (let i = 0; i < 12 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(SW);
      pass(engine);
    }
  });

  it("NEGATIVE SPACE: a bearer with no blood to burn cannot cancel", () => {
    const { state, engine } = intoCombat(["Shoulder Drop"]);
    playCard(engine, "Shoulder Drop");
    find(state, "M").blood = 0; // emptied while the card is "as played"
    for (let i = 0; i < 12 && engine.decision(); i++) {
      expect(ids(engine)).not.toContain(SW);
      pass(engine);
    }
  });
});

describe("Sword of the Archangel — unlock once each turn, Salubri requirement", () => {
  function strikeToBurn(setup: (s: GameState) => void) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 0, strength: 1 });
    equip(state, "V1", "sw", "Sword of the Archangel");
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(walkTo(engine, "ability:Sword of the Archangel:sw:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:Sword of the Archangel:sw:strike"]]);
    for (let i = 0; i < 90 && combat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      // The foe answers with a hand strike when it can (simultaneous with the Sword).
      const hand = dp.seat === "Bob" ? dp.options.find((o) => o.id === "strike:hand") : undefined;
      runTrace(engine, [[dp.seat, (hand ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return state;
  }

  it("ONCE EACH TURN: with the unlock already used this turn, burning the foe does not unlock again", () => {
    const state = strikeToBurn((s) => {
      find(s, "V1").attached[0]!.usedThisTurn = true;
    });
    expect(state.seats.flatMap((s) => s.minions).find((m) => m.id === "M")).toBeUndefined(); // burned
    expect(find(state, "V1").locked).toBe(true);
  });

  it("…and the control: the same fight with the unlock unused DOES unlock", () => {
    const state = strikeToBurn(() => {});
    expect(find(state, "V1").locked).toBe(false);
  });

  it("BEARER REMAINS READY: a bearer who is in torpor by the end of combat is not unlocked", () => {
    // Both strike in the same round: the foe (no blood) burns to the Sword
    // while its hand strike drops the bearer (1 blood) into torpor.
    const state = strikeToBurn((s) => {
      find(s, "V1").blood = 1;
      find(s, "M").strength = 3;
    });
    expect(state.seats.flatMap((s) => s.minions).find((m) => m.id === "M")).toBeUndefined(); // the foe burned
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("SALUBRI ONLY: the Sword is offered for a Salubri, not for another clan", () => {
    for (const [clan, allowed] of [["Salubri", true], ["Brujah", false]] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { clan, blood: 5 });
      state.seats[0]!.pool = 10;
      state.seats[0]!.hand.push({ id: "swh", name: "Sword of the Archangel" });
      const engine = new VtesEngine(state, testRegistry);
      expect(walkTo(engine, "play:Sword of the Archangel:", 12)).toBe(allowed);
    }
  });
});
