/**
 * Curmudgeon (100482): "Master: archetype. Trifle. Put this card on a vampire
 * you control. During your prey's unlock phase, you may choose a minion
 * controlled by your prey. If that minion is blocked this turn, you may lock
 * this card to move 1 blood from the blood bank to this vampire. A vampire can
 * have only one archetype."
 *
 * Alice holds the card on V1; Bob is Alice's prey (minions W, M); Carol is
 * Bob's prey, so her N is the minion that blocks Bob's actions. The rulings
 * snapshot has no entry for this card (rules:lookup 100482: none), so there
 * are no ruling ids to name.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

/** Bob's turn, about to enter his unlock phase; Alice's V1 bears Curmudgeon. */
function setup(turnSeat: "Alice" | "Bob" | "Carol" = "Bob"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 1, capacity: 5 });
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = turnSeat;
  tf.phase = "unlock";
  tf.unlockDone = false;
  tf.unlockAbilitiesDone = false;
  tf.edgeDone = false;
  const engine = new VtesEngine(state, testRegistry);
  engine.putPermanentInPlay({
    card: { id: "cm", name: "Curmudgeon" },
    seat: "Alice",
    attachTo: "V1",
    statics: {},
    tags: ["archetype"],
  });
  return { state, engine };
}

const pickIds = (engine: VtesEngine): string[] =>
  engine.decision()?.options.filter((o) => o.id.startsWith("choice:Curmudgeon:cm:curmudgeonPick")).map((o) => o.id) ?? [];

/** Pass through every window until `until` returns true or no decision. */
function drive(engine: VtesEngine, until: () => boolean, steps = 80): void {
  for (let i = 0; i < steps && !until(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    engine.choose(o.id);
  }
}

const lockNow = (engine: VtesEngine): boolean =>
  engine.decision()?.options.some((o) => o.id.startsWith("choice:Curmudgeon:cm:curmudgeonLock")) ?? false;

/** The choice frame is pushed under the combat the block starts, so it is
 *  put to its controller once that combat is over. Plays the combat out
 *  (passing) and reports whether the lock was offered before the turn went on. */
function lockOffered(engine: VtesEngine): boolean {
  for (let i = 0; i < 120; i++) {
    if (lockNow(engine)) return true;
    const dp = engine.decision();
    if (!dp || dp.window === "turn.minion") return false;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    engine.choose(o.id);
  }
  return false;
}

/** Pick `minion` at Bob's unlock, then run until Bob acts: M bleeds, N blocks. */
function pickAndGetBlocked(engine: VtesEngine, pick: string | null, actor: string): void {
  drive(engine, () => pickIds(engine).length > 0);
  if (pick) engine.choose(`choice:Curmudgeon:cm:curmudgeonPick:${pick}`);
  else engine.choose(engine.decision()!.options.filter((o) => !o.id.includes("curmudgeonPick")).at(0)?.id ?? engine.decision()!.options.at(-1)!.id);
  drive(engine, () => engine.decision()?.options.some((o) => o.id === `bleed:${actor}`) ?? false);
  engine.choose(`bleed:${actor}`);
  drive(engine, () => engine.decision()?.options.some((o) => o.id.startsWith("block:")) ?? false);
  const dp = engine.decision()!;
  engine.choose(dp.options.find((o) => o.id.startsWith("block:"))!.id);
  drive(engine, () => engine.state.eventLog.some((e) => e.type === "BlockSucceeded"));
}

describe("Curmudgeon (100482)", () => {
  it("in the prey's unlock phase its controller may choose any minion the prey controls", () => {
    const { engine } = setup("Bob");
    drive(engine, () => pickIds(engine).length > 0);
    const ids = pickIds(engine);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids.map((i) => i.split(":").pop()).sort()).toEqual(["M", "W"]);
  });

  it("no choice in another seat's unlock phase (Carol is not Alice's prey)", () => {
    const { engine } = setup("Carol");
    drive(engine, () => pickIds(engine).length > 0 || engine.decision()?.seat === "Carol" && engine.decision()?.window === "turn.minion", 40);
    expect(pickIds(engine)).toEqual([]);
  });

  it("no choice in the controller's own unlock phase", () => {
    const { engine } = setup("Alice");
    drive(engine, () => pickIds(engine).length > 0 || engine.decision()?.window === "turn.minion", 40);
    expect(pickIds(engine)).toEqual([]);
  });

  it("the chosen minion is blocked: the lock is offered, and locking moves 1 blood to the bearer", () => {
    const { state, engine } = setup("Bob");
    pickAndGetBlocked(engine, "M", "M");
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(lockOffered(engine)).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    engine.choose(engine.decision()!.options.find((o) => o.id.endsWith(":yes"))!.id);
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "V1").attached.find((p) => p.card.name === "Curmudgeon")!.locked).toBe(true);
  });

  it("negative control: another prey minion is blocked, not the chosen one — no offer", () => {
    const { state, engine } = setup("Bob");
    pickAndGetBlocked(engine, "W", "M");
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(lockOffered(engine)).toBe(false);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("no minion chosen (declined): a block earns nothing", () => {
    const { state, engine } = setup("Bob");
    pickAndGetBlocked(engine, null, "M");
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(lockOffered(engine)).toBe(false);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("the offer is optional: declining leaves the card unlocked and the blood alone", () => {
    const { state, engine } = setup("Bob");
    pickAndGetBlocked(engine, "M", "M");
    expect(lockOffered(engine)).toBe(true);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.endsWith(":yes"))).toBe(true);
    const decline = dp.options.find((o) => !o.id.endsWith(":yes"));
    expect(decline).toBeDefined();
    engine.choose(decline!.id);
    expect(find(state, "V1").blood).toBe(1);
    expect(find(state, "V1").attached.find((p) => p.card.name === "Curmudgeon")!.locked).toBeFalsy();
  });

  it("a locked Curmudgeon cannot be locked again: no pick and no offer", () => {
    const { state, engine } = setup("Bob");
    find(state, "V1").attached.find((p) => p.card.name === "Curmudgeon")!.locked = true;
    drive(engine, () => pickIds(engine).length > 0 || engine.decision()?.window === "turn.minion", 40);
    expect(pickIds(engine)).toEqual([]);
  });

  it("the pick is written on the card and cleared by the next prey unlock phase", () => {
    const { state, engine } = setup("Bob");
    drive(engine, () => pickIds(engine).length > 0);
    engine.choose("choice:Curmudgeon:cm:curmudgeonPick:M");
    const entry = find(state, "V1").attached.find((p) => p.card.name === "Curmudgeon")!;
    expect(entry.chosenMinion).toBe("M");
    testRegistry["Curmudgeon"]!.onAnyUnlock!(entry, { seat: "Alice", minion: "V1" }, "Bob", engine as any);
    expect(entry.chosenMinion).toBeUndefined();
  });
});
