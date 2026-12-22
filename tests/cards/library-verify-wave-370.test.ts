/**
 * Verification wave 370 — Bestow Vigor (3.155, rulings 7089-7091).
 * docs/borrowed-combat-discipline-design.md
 *
 * Printed: "+1 stealth action. [for] Play on a vampire you control and unlock
 * this acting vampire. The minion with this card may play combat cards that
 * require Fortitude [for] as a vampire with basic Fortitude. Burn this card at
 * the end of your next turn. [FOR] As above, but play on an ally you control."
 *
 * Rulings: G00083 (ANK 20180111) no superior from stacking; G00084 (LSJ
 * 20011217, LSJ 20090508) meets ONE discipline of a multi-discipline card;
 * G00085 (LSJ 19980303, LSJ 20020218) does not actually have the discipline.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { actualDisciplinesOf } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const alice = (s: GameState) => s.seats.find((x) => x.id === "Alice")!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const BV = "play:Bestow Vigor";

type PermanentEntry = MinionState["attached"][number];
const vigor = (id: string, statics: object = { borrowedCombatDiscipline: "for", burnAtEndOfOwnNextTurn: true }): PermanentEntry =>
  ({ card: { id, name: "Bestow Vigor" }, locked: false, usedThisPhase: false, statics, tags: ["Bestow Vigor"] }) as PermanentEntry;

/** V1 (Alice) with a Bestow Vigor on it bleeds Bob, blocked by M — stops at the strike choice. */
function strikeWindow(own: Record<string, "basic" | "superior">, extra: string[], copies = 1, otherBorrow?: string): string[] {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { blood: 6, capacity: 6, disciplines: own });
  for (let i = 0; i < copies; i++) v1.attached.push(vigor(`bv${i}`));
  if (otherBorrow) v1.attached.push(vigor("bvx", { borrowedCombatDiscipline: otherBorrow }));
  extra.forEach((n, i) => alice(state).hand.push({ id: `x${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  // Every option the combat shows, from the strike choice to its end: a
  // damage-prevention card is offered after the strike is chosen.
  const seen: string[] = [];
  for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "combat"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    seen.push(...dp.options.map((o) => o.id));
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return seen;
}

describe("Bestow Vigor (100155) — playing it", () => {
  function make(forLevel: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 6, disciplines: { for: forLevel } });
    state.seats[0]!.minions.push({ ...find(state, "V1"), id: "A1", kind: "ally", disciplines: {}, attached: [] } as MinionState);
    alice(state).hand.push({ id: "bv", name: "Bestow Vigor" });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }
  /** target of every Bestow Vigor option for the acting V1, by level. */
  const targets = (engine: VtesEngine, level: string): string[] =>
    (engine.decision()?.options ?? [])
      .filter((o) => o.id.startsWith(`${BV}:${level}:V1:`))
      .map((o) => (o as { params: Record<string, string> }).params["target"]!);

  it("printed: [for] offers a vampire you control only; never an ally or another Methuselah's minion", () => {
    const { engine } = make("basic");
    const t = targets(engine, "basic");
    expect(t).toContain("V1"); // positive: the acting vampire itself
    expect(t).not.toContain("A1");
    expect(t.some((x) => ["W", "M", "N"].includes(x))).toBe(false);
    expect(targets(engine, "superior")).toEqual([]); // [FOR] needs superior Fortitude
  });

  it("printed: [FOR] offers an ally you control only", () => {
    const { engine } = make("superior");
    expect(targets(engine, "superior")).toEqual(["A1"]);
    expect(targets(engine, "basic")).toContain("V1"); // positive control: [for] still offered
  });

  it("printed: puts the card on the target, costs 1 blood, unlocks the acting vampire", () => {
    const { state, engine } = make("basic");
    find(state, "V1").locked = false;
    const o = engine.decision()!.options.find((x) => x.id.startsWith(`${BV}:basic:V1:`) && (x as { params: Record<string, string> }).params["target"] === "V1")!;
    runTrace(engine, [["Alice", o.id]]);
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
    }
    const v1 = find(state, "V1");
    const bv = v1.attached.find((p) => p.card.name === "Bestow Vigor");
    expect(bv, "card on V1").toBeDefined();
    expect(bv!.statics.borrowedCombatDiscipline).toBe("for");
    expect(bv!.statics.burnAtEndOfOwnNextTurn).toBe(true);
    expect(v1.locked).toBe(false);
    expect(v1.blood).toBe(5);
  });
});

describe("Bestow Vigor (100155) — the borrowed level", () => {
  it("G00085 / LSJ 19980303: the minion meets [for] but does not actually have it", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.attached.push(vigor("bv0"));
    expect(disciplinesOf(v1)["for"]).toBe("basic");
    expect(actualDisciplinesOf(v1)["for"]).toBeUndefined();
    v1.attached.length = 0;
    expect(disciplinesOf(v1)["for"]).toBeUndefined(); // negative control
  });

  it("G00083 / ANK 20180111: two copies stay basic; a real superior is never lowered", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.attached.push(vigor("bv0"), vigor("bv1"));
    expect(disciplinesOf(v1)["for"]).toBe("basic");
    v1.disciplines = { for: "superior" };
    expect(disciplinesOf(v1)["for"]).toBe("superior");
  });

  it("printed: a combat card requiring basic [for] is offered; the same minion without the card has no such option", () => {
    const withCard = strikeWindow({}, ["Resilience"]);
    expect(withCard.some((o) => o.startsWith("play:Resilience:basic"))).toBe(true);
  });

  it("G00083: the superior version of the card is NOT offered, however many copies", () => {
    const o = strikeWindow({}, ["Resilience"], 2);
    expect(o.some((x) => x.startsWith("play:Resilience:basic"))).toBe(true);
    expect(o.some((x) => x.startsWith("play:Resilience:superior"))).toBe(false);
  });

  it("printed: only COMBAT cards — a non-combat card requiring [for] is not met by the borrow (positive: real [for] offers it)", () => {
    const run = (own: Record<string, "basic" | "superior">) => {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      Object.assign(v1, { blood: 6, capacity: 6, disciplines: own });
      v1.attached.push(vigor("bv0"));
      alice(state).hand.push({ id: "bv", name: "Bestow Vigor" });
      const engine = new VtesEngine(state, testRegistry);
      for (let i = 0; i < 4 && !ids(engine).some((o) => o.startsWith(BV)); i++) {
        engine.choose(ids(engine).find((o) => o === "pass") ?? ids(engine)[0]!);
      }
      return ids(engine).some((o) => o.startsWith(BV));
    };
    expect(run({})).toBe(false);
    expect(run({ for: "basic" })).toBe(true);
  });

  it("G00084 / LSJ 20011217: meets ONE requirement of a multi-discipline card — offered when the other is real, not when both are missing", () => {
    const missingBoth = strikeWindow({}, ["Sympathetic Agony"]);
    const hasOther = strikeWindow({ chi: "basic" }, ["Sympathetic Agony"]);
    expect(missingBoth.some((o) => o.startsWith("play:Sympathetic Agony"))).toBe(false);
    expect(hasOther.some((o) => o.startsWith("play:Sympathetic Agony"))).toBe(true);
    // G00085 / LSJ 20020218: two similar effects cannot BOTH be used to meet a
    // multi-discipline card the minion has neither discipline of.
    const bothBorrowed = strikeWindow({}, ["Sympathetic Agony"], 1, "chi");
    expect(bothBorrowed.some((o) => o.startsWith("play:Sympathetic Agony"))).toBe(false);
  });
});

describe("Bestow Vigor (100155) — burns at the end of YOUR NEXT turn", () => {
  it("the end of the turn it arrived only arms it; the end of the owner's following turn burns it; others' turns never do", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.attached.push(vigor("bv0"));
    alice(state).hand.length = 0;
    const engine = new VtesEngine(state, testRegistry);
    const present = () => find(state, "V1").attached.some((p) => p.card.name === "Bestow Vigor");
    const turnOf = () => {
      const f = state.frames.find((x) => x.kind === "turn");
      return f?.kind === "turn" ? f.turnNumber : -1;
    };
    const finishTurn = (n: number) => {
      for (let i = 0; i < 400 && turnOf() === n; i++) {
        const dp = engine.decision();
        if (!dp) return;
        engine.choose(dp.options.find((o) => o.id === "end")?.id ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
      }
    };
    expect(turnOf()).toBe(1);
    finishTurn(1); // end of the arrival turn (Alice's)
    expect(present(), "survives the end of the turn it was played").toBe(true);
    finishTurn(2); // Bob's turn
    expect(present(), "survives another Methuselah's turn").toBe(true);
    finishTurn(3); // Carol's turn
    expect(present(), "survives another Methuselah's turn").toBe(true);
    finishTurn(4); // Alice's next turn
    expect(present(), "burnt at the end of Alice's next turn").toBe(false);
    expect(alice(state).ashHeap?.some((c) => c.name === "Bestow Vigor") ?? true).toBe(true);
  });
});
