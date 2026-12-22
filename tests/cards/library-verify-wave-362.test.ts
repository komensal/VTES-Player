/**
 * Wave 362 — Burning Touch (100270). openspec change weryfikacja-zasad-i-kart.
 *
 * "[tha] [COMBAT] Strike: 1 damage. This damage cannot be prevented by cards
 * that require Fortitude [for]. [val] [ACTION MODIFIER] If this action is
 * blocked, the blocking minion burns one blood or life before combat begins.
 * Any minion currently attempting to block may now choose not to block.
 * [VAL] [ACTION MODIFIER] Only usable during a bleed action. +1 bleed
 * (limited)."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const BT = "Burning Touch";

function setup(disciplines: Record<string, "basic" | "superior">, blockerAlly = false) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 6, capacity: 6, disciplines, strength: 1 });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  m.blood = m.capacity;
  if (blockerAlly) state.seats[1]!.minions.push(makeAlly("A", "Bob", 3));
  state.seats[0]!.hand.push({ id: "bt1", name: BT });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", blockerAlly ? "block:A" : "block:M"],
  ]);
  return { state, engine, v1, m };
}

function plays(engine: VtesEngine): string[] {
  return (engine.decision()?.options ?? []).map((o) => o.id).filter((id) => id.startsWith(`play:${BT}`));
}

function find(state: GameState, id: string): MinionState {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id)!;
}

describe("Burning Touch (100270) — [val] blocker burn and withdrawal", () => {
  it("burns one blood from the blocker and offers it the cancel; declining the cancel keeps the block", () => {
    const a = setup({ val: "basic" });
    const ids = plays(a.engine);
    expect(ids.length).toBe(1);
    const before = a.m.blood;
    runTrace(a.engine, [["Alice", ids[0]!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(before - a.m.blood).toBe(1);
    runTrace(a.engine, [["Alice", "pass"]]);
    const bob = a.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id === "cancelblock:M")).toBe(true);
    // The offer is Bob's alone and ignoring it leaves the block standing.
    runTrace(a.engine, [["Bob", "pass"], ["Carol", "pass"]]);
    expect(a.state.eventLog.some((e) => e.type === "BlockAttemptCancelled")).toBe(false);
  });

  it("taking the cancel withdraws the block: no combat, blocker not locked", () => {
    const a = setup({ val: "basic" });
    runTrace(a.engine, [[ "Alice", plays(a.engine)[0]!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "cancelblock:M"], ["Carol", "pass"]]);
    expect(a.state.eventLog.some((e) => e.type === "BlockAttemptCancelled")).toBe(true);
    expect(a.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(find(a.state, "M").locked).toBe(false);
  });

  it("'any minion': an ALLY blocker burns one life and is offered the cancel (Dawn Operation, a vampire-only card, offers none)", () => {
    const a = setup({ val: "basic" }, true);
    const ally = find(a.state, "A");
    const life = ally.blood;
    runTrace(a.engine, [["Alice", plays(a.engine)[0]!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    expect(life - ally.blood).toBe(1);
    const bob = a.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id === "cancelblock:A")).toBe(true);
  });

  it("negative control: with no [val] the [val] modes are not offered", () => {
    const a = setup({ tha: "basic" });
    // only the [tha] strike half exists, and it is a combat card (not offered mid-action)
    expect(plays(a.engine)).toEqual([]);
  });
});

describe("Burning Touch (100270) — [VAL] +1 bleed only during a bleed action", () => {
  it("superior on an unblocked bleed adds +1 bleed: the prey loses 2 pool, not 1", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { val: "superior" } });
    state.seats[0]!.hand.push({ id: "bt1", name: BT });
    const pool = state.seats[1]!.pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const id = plays(engine).find((x) => x.includes(":superior"));
    expect(id).toBeTruthy();
    engine.choose(id!);
    for (let i = 0; i < 20 && engine.decision(); i++) {
      const dp = engine.decision()!;
      const p = dp.options.find((o) => o.id === "pass");
      if (!p) break;
      engine.choose(p.id);
    }
    expect(pool - state.seats[1]!.pool).toBe(2);
  });
  it("superior is NOT offered on a hunt (positive control above: offered on a bleed)", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { val: "superior" } });
    state.seats[0]!.hand.push({ id: "bt1", name: BT });
    const engine = new VtesEngine(state, testRegistry);
    const hunt = engine.decision()!.options.find((o) => o.id.startsWith("hunt:V1"));
    expect(hunt).toBeTruthy();
    runTrace(engine, [["Alice", hunt!.id]]);
    for (let i = 0; i < 6 && engine.decision(); i++) {
      const dp = engine.decision()!;
      expect(dp.options.some((o) => o.id.startsWith(`play:${BT}:superior`))).toBe(false);
      const p = dp.options.find((o) => o.id === "pass");
      if (!p) break;
      engine.choose(p.id);
    }
  });
});

describe("Burning Touch (100270) — [tha] strike", () => {
  it("deals 1 damage that Fortitude cards cannot prevent", () => {
    const a = setup({ tha: "basic" });
    runTrace(a.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]); // block attempt
    // reach the strike step
    let id: string | undefined;
    for (let i = 0; i < 14 && !id; i++) {
      const dp = a.engine.decision();
      if (!dp) break;
      id = dp.options.map((o) => o.id).find((x) => x.startsWith(`play:${BT}`));
      if (!id) a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(id).toBeTruthy();
    const before = a.m.blood;
    a.engine.choose(id!);
    let seenNoPrevent: string[] | undefined;
    for (let i = 0; i < 24 && a.state.frames.some((f) => f.kind === "combat"); i++) {
      const cf = a.state.frames.find((f) => f.kind === "combat");
      if (cf?.kind === "combat" && cf.pendingDamage[0]?.noPreventBy) seenNoPrevent = cf.pendingDamage[0].noPreventBy;
      const dp = a.engine.decision();
      if (!dp) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
      a.engine.choose(pick.id);
    }
    expect(seenNoPrevent).toContain("for");
    expect(a.state.eventLog.filter((e) => e.type === "DamageInflicted" && (e as { minion?: string }).minion === "M").map((e) => (e as { amount: number }).amount)).toEqual([1]);
    expect(before - a.m.blood).toBe(1);
  });
});

describe("Burning Touch (100270) — group rulings", () => {
  it("LSJ 20011204-3: played, the card counts as requiring only the discipline of the mode used — a [tha]-only vampire gets no [val] mode, a [val]-only vampire gets no [tha] strike", () => {
    const tha = setup({ tha: "basic" });
    expect(plays(tha.engine)).toEqual([]); // positive control: the [val] test above offers exactly one mode
    const val = setup({ val: "basic" });
    for (let i = 0; i < 14; i++) {
      const dp = val.engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith(`play:${BT}`) && o.id.includes(":tha:"))).toBe(false);
      const p = dp.options.find((o) => o.id === "pass");
      if (!p) break;
      val.engine.choose(p.id);
    }
  });
  // G00105 / ANK 20220116, ANK 20211207, ANK 20210627, RTR 19991206, LSJ
  // 20091125 (triggered by block): not applicable — they order the "if
  // blocked" triggers of cards ALREADY IN PLAY against other cards; Burning
  // Touch is an action modifier PLAYED during the attempt, its burn is not a
  // standing trigger. Its own order (burn first, then the optional
  // withdrawal) is what the [val] tests above pin.
  // LSJ 20020609 (circle) is Brother's Blood's group, not this card's.
});
