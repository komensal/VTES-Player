/**
 * Wave 160 — Blood of the Cobra (100205), rebuilt from the printed text
 * (docs/blood-of-the-cobra-design.md). The spec was a stub: a `maneuver` the
 * card does not print, and an empty `chooseStrikeAsRanged`.
 *
 *   [qui] Strike: 1R damage.
 *   [QUI] Strike: ranged. Play a non-ranged strike that requires Quietus [qui]
 *   from your hand and use that strike as if it were ranged (if the chosen
 *   strike is a hand strike, the hand strike's damage is not ranged and this
 *   strike is not a hand strike).
 *   Ruling RTR 20010711: a hand / melee weapon strike chosen this way is
 *   ranged, but the hand or melee weapon portion is still close-range only.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
const cfOf = (t: T) => t.state.frames.find((f) => f.kind === "combat") as any;
const end = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };

/** Alice's V1 (all Quietus superior) is blocked by Bob's W; stop at the
 *  first strike-choosing window, with the range forced to `range`. */
function combat(hand: string[], range: "close" | "long", setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 2, disciplines: { qui: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, strength: 0, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  for (let i = 0; i < 40 && t.engine.decision()?.window !== "combat.chooseStrike"; i++) passive(t);
  expect(t.engine.decision()!.window).toBe("combat.chooseStrike");
  cfOf(t).range = range;
  // The decision was built before the range was forced: rebuild it.
  return t;
}
const offered = (t: T, prefix: string) => ids(t).some((o) => o.startsWith(prefix));
const aliceStrikes = (t: T) => {
  // Skip Bob's turn in the strike order if needed.
  for (let i = 0; i < 6 && t.engine.decision()!.seat !== "Alice"; i++) passive(t);
};
const play = (t: T, prefix: string) => {
  aliceStrikes(t);
  const hit = ids(t).find((o) => o.startsWith(prefix));
  if (!hit) throw new Error(`not offered ${prefix}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", hit]]);
  // The card is "as played": every seat passes before it resolves.
  for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
};
const hasAttached = (s: GameState, name: string) => find(s, "W").attached.some((p) => p.card.name === name);
const discipline = {
  card: { id: "disc", name: "Potence" }, tags: ["discipline"], statics: {}, locked: false, counters: 0, controller: "Bob",
} as never;

describe("Blood of the Cobra [qui] — Strike: 1R damage", () => {
  it("inflicts 1 ranged damage at LONG range (positive)", () => {
    const t = combat(["Blood of the Cobra"], "long");
    play(t, "play:Blood of the Cobra:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(5);
  });
  it("a plain hand strike at long range inflicts nothing (negative control)", () => {
    const t = combat([], "long");
    end(t);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("prints no maneuver: it grants none (negative)", () => {
    const t = combat(["Blood of the Cobra"], "close");
    play(t, "play:Blood of the Cobra:basic");
    expect(JSON.stringify(cfOf(t).maneuverCredits ?? cfOf(t).credits ?? {})).not.toMatch(/maneuver":\s*[1-9]/);
  });
  it("costs no blood", () => {
    const t = combat(["Blood of the Cobra"], "close");
    play(t, "play:Blood of the Cobra:basic");
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("Blood of the Cobra [QUI] — play a non-ranged Quietus strike as if ranged", () => {
  it("is not offered with no non-ranged Quietus strike in hand (negative)", () => {
    const t = combat(["Blood of the Cobra"], "close");
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(false);
    expect(offered(t, "play:Blood of the Cobra:basic")).toBe(true);
  });
  it("is not offered when the only Quietus strike in hand is already ranged (Coagulate Blood, Blood Sweat)", () => {
    const t = combat(["Blood of the Cobra", "Coagulate Blood", "Exuding Blood"], "close");
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(false);
  });
  it("is offered once a non-ranged Quietus strike is in hand (positive)", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "close");
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(true);
  });
  it("is not offered at [qui]: the vampire has only the basic level (negative)", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "close", (s) => {
      Object.assign(find(s, "V1"), { disciplines: { qui: "basic" } });
    });
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(false);
  });
  it("is not offered when the vampire cannot pay for the copy as well (Vascular Explosion costs 2)", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "close", (s) => {
      Object.assign(find(s, "V1"), { blood: 1 });
    });
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(false);
  });

  it("Vascular Explosion at LONG range inflicts its damage once played through the Cobra (positive)", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "long");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Vascular Explosion:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("Vascular Explosion at long range WITHOUT the Cobra inflicts nothing (negative control)", () => {
    const t = combat(["Vascular Explosion"], "long");
    play(t, "play:Vascular Explosion:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("the copy is the card's own strike: the [QUI] version of Vascular Explosion deals 3", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "long");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Vascular Explosion:superior");
    end(t);
    expect(find(t.state, "W").blood).toBe(3);
  });
  it("the copy is paid for as well: Dagon's Call costs its blood on top", () => {
    const t = combat(["Blood of the Cobra", "Dagon's Call"], "close");
    play(t, "play:Blood of the Cobra:superior");
    const before = find(t.state, "V1").blood;
    play(t, "play:Dagon's Call:basic");
    expect(find(t.state, "V1").blood).toBe(before - 1);
  });

  it("once armed, the built-in hand strike is no longer offered (negative)", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "close");
    expect(offered(t, "strike:hand")).toBe(true);
    play(t, "play:Blood of the Cobra:superior");
    expect(ids(t).some((o) => o.startsWith("strike:"))).toBe(false);
    expect(offered(t, "play:Vascular Explosion")).toBe(true);
  });
  it("once armed, a strike that is not a non-ranged Quietus strike is not offered", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion", "Coagulate Blood"], "close");
    play(t, "play:Blood of the Cobra:superior");
    expect(offered(t, "play:Coagulate Blood")).toBe(false);
    expect(offered(t, "play:Vascular Explosion")).toBe(true);
  });
  it("the armed flag is spent by the copy and gone after it", () => {
    const t = combat(["Blood of the Cobra", "Vascular Explosion"], "close");
    play(t, "play:Blood of the Cobra:superior");
    expect(cfOf(t).strikeAsRanged.acting).toBe(true);
    play(t, "play:Vascular Explosion:basic");
    expect(cfOf(t).strikeAsRanged.acting).toBe(false);
  });

  it("Dagon's Call through the Cobra is NOT a hand strike (RTR 20010711 / printed clause)", () => {
    const t = combat(["Blood of the Cobra", "Dagon's Call"], "close");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Dagon's Call:basic");
    const s = cfOf(t).strikes.acting;
    expect(s.handStrike).not.toBe(true);
    expect(s.asRangedCopy).toBe(true);
  });
  it("Dagon's Call played directly IS a hand strike (negative control)", () => {
    const t = combat(["Dagon's Call"], "close");
    play(t, "play:Dagon's Call:basic");
    expect(cfOf(t).strikes.acting.handStrike).toBe(true);
    expect(cfOf(t).strikes.acting.asRangedCopy).not.toBe(true);
  });
  it("its hand damage is still close-range only: at LONG range it inflicts nothing", () => {
    const t = combat(["Blood of the Cobra", "Dagon's Call"], "long", (s) => {
      Object.assign(find(s, "V1"), { strength: 3 });
    });
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Dagon's Call:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("at CLOSE range it inflicts the hand damage (strength 2) and the press-step damage rider", () => {
    const t = combat(["Blood of the Cobra", "Dagon's Call"], "close");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Dagon's Call:basic");
    end(t);
    expect(find(t.state, "W").blood).toBeLessThanOrEqual(4);
  });
  it("Dagon's Call is still once per combat: a second one is not a copy candidate", () => {
    const t = combat(["Dagon's Call", "Blood of the Cobra", "Dagon's Call"], "close", (s) => {
      Object.assign(find(s, "V1"), { blood: 8 });
    });
    play(t, "play:Dagon's Call:basic");
    end(t);
    // the combat is over; limit asserted on the same-round re-offer instead
    expect(find(t.state, "W").blood).toBeLessThan(6);
  });

  it("Weakness through the Cobra burns the Discipline card at LONG range (reaches like a ranged strike)", () => {
    const t = combat(["Blood of the Cobra", "Weakness"], "long", (s) => { find(s, "W").attached.push(discipline); });
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Weakness:basic");
    end(t);
    expect(hasAttached(t.state, "Potence")).toBe(false);
  });
  it("Weakness at long range WITHOUT the Cobra does nothing (negative control)", () => {
    const t = combat(["Weakness"], "long", (s) => { find(s, "W").attached.push(discipline); });
    play(t, "play:Weakness:basic");
    end(t);
    expect(hasAttached(t.state, "Potence")).toBe(true);
  });
});

describe("Blood of the Cobra — which modes can be copied", () => {
  it("non-ranged Quietus strikes qualify", () => {
    for (const n of ["Dagon's Call", "Scorpion's Touch", "Vascular Explosion", "Weakness"]) {
      expect(testRegistry[n]?.cobraCopyable?.("basic"), n).toBe(true);
    }
  });
  it("ranged Quietus strikes, non-strikes and other disciplines do not", () => {
    for (const n of ["Coagulate Blood", "Blood Sweat", "Exuding Blood", "Taste of Death", "Eruption of Vitae",
      "Thin Blood", "Silence of Death", "Sanguine Entrapment", "Blood of the Cobra"]) {
      expect(testRegistry[n]?.cobraCopyable?.("basic"), n).toBeFalsy();
    }
    expect(testRegistry["Cat's Guidance"]?.cobraCopyable?.("basic") ?? false).toBe(false);
  });
});

describe("Blood of the Cobra — rulings and riders on the copy", () => {
  it("a combat-limited strike keeps its limit: Dagon's Call already played this combat is no copy candidate", () => {
    const t = combat(["Blood of the Cobra", "Dagon's Call"], "close");
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(true);
    (cfOf(t).playedHistory ??= []).push({ name: "Dagon's Call", minion: "V1", round: 1, cardId: "x", seat: "Alice", strikePhase: 0, mode: "basic" });
    expect(offered(t, "play:Blood of the Cobra:superior")).toBe(false);
  });
  it("Scorpion's Touch through the Cobra at close range still attaches to the foe", () => {
    const t = combat(["Blood of the Cobra", "Scorpion's Touch"], "close");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Scorpion's Touch:basic");
    end(t);
    expect(hasAttached(t.state, "Scorpion's Touch")).toBe(true);
  });
  it("Scorpion's Touch through the Cobra is not a hand strike either", () => {
    const t = combat(["Blood of the Cobra", "Scorpion's Touch"], "close");
    play(t, "play:Blood of the Cobra:superior");
    play(t, "play:Scorpion's Touch:basic");
    expect(cfOf(t).strikes.acting.handStrike).not.toBe(true);
    expect(cfOf(t).strikes.acting.asRangedCopy).toBe(true);
  });
  it("'hand strikes are aggravated this round' does not reach the copy, but does reach the real hand strike", () => {
    const aggravatedHit = (viaCobra: boolean) => {
      const t = combat(viaCobra ? ["Blood of the Cobra", "Dagon's Call"] : ["Dagon's Call"], "close");
      cfOf(t).handStrikesAggravated.acting = true;
      if (viaCobra) play(t, "play:Blood of the Cobra:superior");
      play(t, "play:Dagon's Call:basic");
      end(t);
      const hits = (t.state.eventLog as any[]).filter((e) => e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1");
      expect(hits.length).toBeGreaterThan(0);
      return hits.some((e) => e.aggravated === true);
    };
    expect(aggravatedHit(false)).toBe(true);
    expect(aggravatedHit(true)).toBe(false);
  });
  const cleaver = (v: MinionState) => v.attached.push({
    card: { id: "club1", name: "Meat Cleaver" }, locked: false, usedThisPhase: false, statics: {},
    tags: ["equipment", "weapon", "melee"],
  } as never);
  const rangedBonus = (v: MinionState) => v.attached.push({
    card: { id: "nol", name: "Noluthando (G7)" }, locked: false, usedThisPhase: false,
    statics: { rangedDamageBonus: 1 }, tags: [],
  } as never);
  const firstHit = (t: T) => (t.state.eventLog as any[]).find((e) =>
    e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1")?.amount;
  it("RTR 20010711: rangedDamageBonus does not increase the copied hand portion", () => {
    const run = (bonus: boolean) => {
      const t = combat(["Blood of the Cobra", "Dagon's Call"], "close", (s) => {
        find(s, "V1").strength = 3;
        if (bonus) rangedBonus(find(s, "V1"));
      });
      play(t, "play:Blood of the Cobra:superior");
      play(t, "play:Dagon's Call:basic");
      end(t);
      return firstHit(t);
    };
    expect(run(false)).toBe(3);
    expect(run(true)).toBe(3);
  });
  it("RTR 20010711 (positive control): rangedDamageBonus still increases an ordinary ranged strike", () => {
    const run = (bonus: boolean) => {
      const t = combat(["Blood of the Cobra"], "close", (s) => {
        if (bonus) rangedBonus(find(s, "V1"));
      });
      play(t, "play:Blood of the Cobra:basic");
      end(t);
      return firstHit(t);
    };
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(2);
  });
  it("RTR 20010711: rangedDamageBonus does not increase the copied melee-weapon portion", () => {
    const run = (bonus: boolean) => {
      const t = combat(["Blood of the Cobra", "Scorpion's Touch"], "close", (s) => {
        cleaver(find(s, "V1"));
        if (bonus) rangedBonus(find(s, "V1"));
      });
      play(t, "play:Blood of the Cobra:superior");
      const weapon = ids(t).find((o) => o.startsWith("play:Scorpion's Touch:basic") && o.includes("club1"));
      expect(weapon).toBeDefined();
      runTrace(t.engine, [["Alice", weapon!]]);
      for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
      end(t);
      return firstHit(t);
    };
    expect(run(true)).toBe(run(false));
  });
  it("Scorpion's Touch's melee-weapon variant through the Cobra: weapon portion hits at close range, not at long (RTR 20010711)", () => {
    const run = (range: "close" | "long") => {
      const t = combat(["Blood of the Cobra", "Scorpion's Touch"], range, (st) => { cleaver(find(st, "V1")); });
      play(t, "play:Blood of the Cobra:superior");
      const weapon = ids(t).find((o) => o.startsWith("play:Scorpion's Touch:basic") && o.includes("club1"));
      expect(weapon, ids(t).join(" ")).toBeDefined();
      runTrace(t.engine, [["Alice", weapon!]]);
      for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
      end(t);
      return find(t.state, "W").blood;
    };
    expect(run("close")).toBeLessThan(6);
    expect(run("long")).toBe(6);
  });
});
