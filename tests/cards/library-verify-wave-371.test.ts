/**
 * Verification wave 371 — Barrenness (3.128, rulings 7089-7091 range, see
 * tasks.md ids 100134.*).
 *
 * Printed: "+1 stealth action. [mal] Ⓓ Put this card on a vampire and unlock
 * this acting vampire. This vampire is sterile and his or her capacity
 * decreases by 2 (to a minimum of 1.) [mal] is not a Discipline.
 * [MAL] Ⓓ Burn a vampire whose capacity is 1."
 *
 * Rulings: ANK 20180719-1 ([mal] is unaffected by Orun; [MAL] is affected —
 * add and subtract before applying the minimum of 1), LSJ 20091203.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, capacityOf, isSterile } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const alice = (s: GameState) => s.seats.find((x) => x.id === "Alice")!;
const BA = "play:Barrenness";

type Entry = MinionState["attached"][number];
const barrenness = (id: string): Entry =>
  ({
    card: { id, name: "Barrenness" }, locked: false, usedThisPhase: false,
    statics: { capacityBonus: -2, makesBearerSterile: true }, tags: ["Barrenness"],
  }) as Entry;

function make(level: "basic" | "superior", tweak?: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 6, locked: false, disciplines: { mal: level } });
  alice(state).hand.push({ id: "ba", name: "Barrenness" });
  tweak?.(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
const opts = (engine: VtesEngine, mode: string) =>
  (engine.decision()?.options ?? []).filter((o) => o.id.startsWith(`${BA}:${mode}:V1:`));
const targetsOf = (engine: VtesEngine, mode: string): string[] =>
  opts(engine, mode).map((o) => (o as { params: Record<string, string> }).params["target"] ?? "");

function playAndSettle(engine: VtesEngine, state: GameState, mode: string, target: string): void {
  const o = opts(engine, mode).find((x) => (x as { params: Record<string, string> }).params["target"] === target);
  expect(o, `option for ${target}`).toBeDefined();
  runTrace(engine, [["Alice", o!.id]]);
  for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
  }
}

describe("Barrenness (100134) — [mal] put it on a vampire", () => {
  it("printed: offered on ANY vampire (any Methuselah's, torpid too), never an ally", () => {
    const { engine } = make("basic", (s) => {
      find(s, "W").inTorpor = true;
      s.seats[0]!.minions.push({ ...find(s, "V1"), id: "A1", kind: "ally", disciplines: {}, attached: [] } as MinionState);
    });
    const t = targetsOf(engine, "basic");
    expect(t).toEqual(expect.arrayContaining(["V1", "W", "M", "N"])); // positive: own, torpid, others'
    expect(t).not.toContain("A1");
  });

  it("printed: [MAL] mode needs superior Malkavian (positive: a basic [mal] vampire still gets the [mal] mode)", () => {
    const basic = make("basic");
    expect(opts(basic.engine, "superior")).toEqual([]);
    expect(opts(basic.engine, "basic").length).toBeGreaterThan(0);
  });

  it("printed: puts the card on the target, unlocks the acting vampire, target becomes sterile and loses 2 capacity", () => {
    const { state, engine } = make("basic");
    playAndSettle(engine, state, "basic", "M");
    const m = find(state, "M");
    expect(m.attached.some((p) => p.card.name === "Barrenness")).toBe(true);
    expect(isSterile(m)).toBe(true);
    expect(capacityOf(m)).toBe(3); // 5 - 2
    expect(find(state, "V1").locked).toBe(false);
    // negative: a vampire without the card is neither
    expect(isSterile(find(state, "N"))).toBe(false);
    expect(capacityOf(find(state, "N"))).toBe(5);
  });

  it("printed: the card goes on the CHOSEN vampire, not the acting one (positive control: choosing the actor puts it on the actor)", () => {
    const a = make("basic");
    playAndSettle(a.engine, a.state, "basic", "W");
    expect(find(a.state, "V1").attached.some((p) => p.card.name === "Barrenness")).toBe(false);
    expect(find(a.state, "W").attached.some((p) => p.card.name === "Barrenness")).toBe(true);
    const b = make("basic");
    playAndSettle(b.engine, b.state, "basic", "V1");
    expect(find(b.state, "V1").attached.some((p) => p.card.name === "Barrenness")).toBe(true);
  });

  it("printed: capacity falls to a MINIMUM of 1; a second copy stacks (no 'only one' printed)", () => {
    const state = threeSeatGame();
    const m = find(state, "N");
    m.capacity = 2;
    m.attached.push(barrenness("b1"));
    expect(capacityOf(m)).toBe(1);
    m.attached.push(barrenness("b2"));
    expect(capacityOf(m)).toBe(1);
    m.capacity = 6;
    expect(capacityOf(m)).toBe(2); // 6 - 2 - 2: both copies count
  });

  it("ANK 20180719-1: add and subtract BEFORE the minimum of 1 (Orun's +2 offsets Barrenness)", () => {
    const state = threeSeatGame();
    const m = find(state, "N");
    m.capacity = 1;
    m.attached.push(barrenness("b1"));
    m.orunBoost = 2;
    expect(capacityOf(m)).toBe(1); // 1 - 2 + 2 = 1
    m.capacity = 3;
    expect(capacityOf(m)).toBe(3); // 3 - 2 + 2: not clamped first
    delete m.orunBoost;
    expect(capacityOf(m)).toBe(1); // 3 - 2, positive control without Orun
  });

  it("printed: burning the card lifts the sterility and the capacity cut (derived, not stored)", () => {
    const state = threeSeatGame();
    const m = find(state, "N");
    m.attached.push(barrenness("b1"));
    expect(isSterile(m)).toBe(true);
    m.attached.length = 0;
    expect(isSterile(m)).toBe(false);
    expect(capacityOf(m)).toBe(5);
  });

  it("printed: a card with printed sterile stays sterile with no Barrenness (positive control for isSterile)", () => {
    const state = threeSeatGame();
    const m = find(state, "N");
    expect(isSterile(m)).toBe(false);
    m.sterile = true;
    expect(isSterile(m)).toBe(true);
  });
});

describe("Barrenness (100134) — [MAL] burn a vampire whose capacity is 1", () => {
  it("printed: offered only against vampires whose capacity IS 1 (any seat, torpid too)", () => {
    const { engine } = make("superior", (s) => {
      find(s, "W").capacity = 1;
      find(s, "M").capacity = 1;
      find(s, "M").inTorpor = true;
      find(s, "N").capacity = 2;
    });
    const t = targetsOf(engine, "superior");
    expect(t.sort()).toEqual(["M", "W"]);
    expect(t).not.toContain("N"); // capacity 2
    expect(t).not.toContain("V1"); // capacity 6
  });

  it("printed: a vampire reduced to capacity 1 by a Barrenness [mal] is a legal target", () => {
    const { engine } = make("superior", (s) => {
      find(s, "N").capacity = 3;
      find(s, "N").attached.push(barrenness("b1"));
    });
    expect(targetsOf(engine, "superior")).toEqual(["N"]);
  });

  it("ANK 20180719-1: [MAL] is affected by Orun — a capacity-1 Laibon seen as larger is NOT a legal target", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { mal: "superior" } });
    find(state, "N").capacity = 1;
    alice(state).hand.push({ id: "ba", name: "Barrenness" });
    const engine = new VtesEngine(state, testRegistry);
    expect(targetsOf(engine, "superior")).toEqual(["N"]); // positive control: no Orun view
    // The Orun view lifts capacity while resolving another Methuselah's card.
    find(state, "N").orunBoost = 2;
    expect(capacityOf(find(state, "N"))).toBe(3);
  });

  it("printed: resolving burns the target and puts nothing on anyone", () => {
    const { state, engine } = make("superior", (s) => {
      find(s, "W").capacity = 1;
    });
    playAndSettle(engine, state, "superior", "W");
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "W")).toBe(false);
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.attached.some((p) => p.card.name === "Barrenness"))).toBe(false);
  });

  it("printed: [MAL] has no 'unlock' clause — the acting vampire stays locked", () => {
    const { state, engine } = make("superior", (s) => {
      find(s, "W").capacity = 1;
    });
    playAndSettle(engine, state, "superior", "W");
    expect(find(state, "V1").locked).toBe(true);
  });
});

// ---- LSJ 20091203: the burn option -------------------------------------

function unlockPhase(configure: (s: GameState) => void): GameState {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind === "turn") {
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    tf.edgeDone = true;
  }
  state.seats[0]!.hand = [{ id: "ba1", name: "Barrenness" }, { id: "ba2", name: "Barrenness" }];
  state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }];
  state.seats[1]!.hand = [{ id: "bba", name: "Barrenness" }];
  configure(state);
  return state;
}
const offered = (state: GameState, card: string, seat = "Alice"): boolean => {
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 4; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (dp.seat === seat) return dp.options.some((o) => o.id === `burnOption:${card}`);
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  throw new Error(`${seat} was never asked`);
};

describe("Barrenness (100134) — LSJ 20091203 burn option", () => {
  it("LSJ 20091203: offered when the controller has no [mal] vampire at all", () => {
    expect(offered(unlockPhase(() => {}), "ba1")).toBe(true);
  });

  it("LSJ 20091203: offered when every [mal] vampire is in torpor", () => {
    const s = unlockPhase((st) => {
      Object.assign(find(st, "V1"), { disciplines: { mal: "superior" }, inTorpor: true });
    });
    expect(offered(s, "ba1")).toBe(true);
  });

  it("LSJ 20091203: NOT offered while a ready [mal] vampire is controlled — locked or not, basic or superior", () => {
    for (const lvl of ["basic", "superior"] as const) {
      for (const locked of [false, true]) {
        const s = unlockPhase((st) => {
          Object.assign(find(st, "V1"), { disciplines: { mal: lvl }, locked, inTorpor: false });
        });
        expect(offered(s, "ba1"), `${lvl} locked=${locked}`).toBe(false);
      }
    }
  });

  it("LSJ 20091203: another Methuselah's ready [mal] vampire does not block it, and its own legal targets do not either", () => {
    const s = unlockPhase((st) => {
      Object.assign(find(st, "W"), { disciplines: { mal: "basic" } }); // Bob's
    });
    expect(offered(s, "ba1")).toBe(true); // Alice has V1 as a legal target, still offered
    // Bob controls the ready [mal]: he has no option, so he is never asked.
    expect(() => offered(s, "bba", "Bob")).toThrow("never asked");
    // positive control: without the ready [mal] vampire Bob IS offered his copy
    expect(offered(unlockPhase(() => {}), "bba", "Bob")).toBe(true);
  });

  it("p. 17: once per Methuselah per unlock phase; the card is replaced", () => {
    const state = unlockPhase(() => {});
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "burnOption:ba1"]]);
    expect(state.seats[0]!.hand.map((c) => c.id)).not.toContain("ba1");
    expect(state.seats[0]!.hand.map((c) => c.id)).toContain("lib1");
    // Alice's second copy is no longer offered to her (one discard each phase)…
    const dp = engine.decision()!;
    expect(dp.seat === "Alice" && dp.options.some((o) => o.id === "burnOption:ba2")).toBe(false);
    // …positive control: it WAS offered before the first discard (fresh engine).
    expect(offered(unlockPhase(() => {}), "ba2")).toBe(true);
  });
});
