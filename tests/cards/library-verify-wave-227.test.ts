/**
 * Wave 227 — priority masters: The Anarch Free Press (100052) and
 * Flames of Insurrection (100740), including the two-Anarch combat ruling.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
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

function permanent(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [] };
}

function addUncontrolled(state: GameState, seat: string, id: string): void {
  seatOf(state, seat).uncontrolled.push({
    card: makeMinion(id, seat, { capacity: 5, blood: 0 }),
    counters: 0,
  });
}

function counters(state: GameState, seat: string, id: string): number {
  const u = seatOf(state, seat).uncontrolled.find((x) => x.card.id === id);
  if (!u) throw new Error(`no uncontrolled ${id}`);
  return u.counters;
}

describe("The Anarch Free Press (100052)", () => {
  it("can lock for another Methuselah's Anarch after their successful hunt", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.seat = "Bob";
    Object.assign(find(state, "M"), { sect: "anarch", blood: 1, capacity: 5 });
    seatOf(state, "Alice").permanents.push(permanent("afp", "The Anarch Free Press"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Bob", "hunt:M"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice"); // the card's controller chooses, not the hunter's
    expect(dp.options.map((o) => o.id)).toContain("choice:The Anarch Free Press:afp:huntBlood:yes");
    expect(dp.options.map((o) => o.id)).toContain("pass"); // "can" — declining is legal
    engine.choose("choice:The Anarch Free Press:afp:huntBlood:yes");
    expect(find(state, "M").blood).toBe(3); // 1 + hunt + Press
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
  });
});

describe("Flames of Insurrection (100740)", () => {
  /** Reach the two hand strikes in an ordinary V1/M combat. */
  function toStrikes(state: GameState): VtesEngine {
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
    ]);
    return engine;
  }

  function combatGame(anarch: boolean): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      sect: anarch ? "anarch" : "camarilla",
      strength: 5,
      blood: 5,
      capacity: 5,
    });
    Object.assign(find(state, "M"), { blood: 1, capacity: 5, strength: 0 });
    seatOf(state, "Alice").permanents.push(permanent("fi", "Flames of Insurrection"));
    addUncontrolled(state, "Alice", "UA");
    return { state, engine: toStrikes(state) };
  }

  it("offers the opposing Anarch's controller one bank counter for an uncontrolled vampire", () => {
    const { state, engine } = combatGame(true);
    runTrace(engine, [
      ["Bob", "pass"],
      ["Alice", "choice:Flames of Insurrection:fi:counter:UA"],
    ]);
    expect(find(state, "M").inTorpor).toBe(true);
    expect(counters(state, "Alice", "UA")).toBe(1);
    expect(seatOf(state, "Alice").pool).toBe(10); // the bank, not pool, supplies it
  });

  it("does not trigger when the opposing vampire is not an Anarch", () => {
    const { state, engine } = combatGame(false);
    runTrace(engine, [["Bob", "pass"]]);
    expect(find(state, "M").inTorpor).toBe(true);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("choice:Flames of Insurrection"))).toBe(false);
    expect(counters(state, "Alice", "UA")).toBe(0);
  });

  it("lets the Anarch's controller decline the optional counter", () => {
    const { state, engine } = combatGame(true);
    runTrace(engine, [["Bob", "pass"], ["Alice", "pass"]]);
    expect(counters(state, "Alice", "UA")).toBe(0);
  });

  it("ANK 20180627-2: two Anarchs both leaving ready give both controllers the effect", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", strength: 2, blood: 1, capacity: 5 });
    Object.assign(find(state, "M"), { sect: "anarch", strength: 2, blood: 1, capacity: 5 });
    // Carol owns Flames; neither beneficiary has to be its controller.
    seatOf(state, "Carol").permanents.push(permanent("fi", "Flames of Insurrection"));
    addUncontrolled(state, "Alice", "UA");
    addUncontrolled(state, "Bob", "UB");
    const engine = toStrikes(state);
    for (let i = 0; i < 40 && (counters(state, "Alice", "UA") === 0 || counters(state, "Bob", "UB") === 0); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const target = dp.options.find((o) =>
        o.id === "choice:Flames of Insurrection:fi:counter:UA" ||
        o.id === "choice:Flames of Insurrection:fi:counter:UB");
      engine.choose((target ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(find(state, "M").inTorpor).toBe(true);
    expect(counters(state, "Alice", "UA")).toBe(1);
    expect(counters(state, "Bob", "UB")).toBe(1);
  });

  it("any vampire calls the +1 stealth referendum and a passing vote burns it", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    seatOf(state, "Alice").permanents.push(permanent("fi", "Flames of Insurrection"));
    seatOf(state, "Alice").minions.push(makeAlly("ALLY", "Alice", 3));
    const engine = new VtesEngine(state, testRegistry);
    const options = engine.decision()!.options.map((o) => o.id);
    expect(options).toContain("act:Flames of Insurrection:fi:vote:V1");
    expect(options).not.toContain("act:Flames of Insurrection:fi:vote:ALLY");
    runTrace(engine, [
      ["Alice", "act:Flames of Insurrection:fi:vote:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === "Flames of Insurrection" && e.delta === 1)).toBe(true);
    for (let i = 0; i < 30 && seatOf(state, "Alice").permanents.some((p) => p.card.id === "fi"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const vote = dp.options.find((o) => o.id === "vote:V1:for");
      engine.choose((vote ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "fi")).toBe(false);
  });
});
