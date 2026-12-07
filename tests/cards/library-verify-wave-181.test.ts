/**
 * Wave 181 — frenzy cancels OUTSIDE combat (follow-up to wave 180).
 * Bliss (100189) may cancel an ACTION frenzy card with no combat at all
 * ("if any"; a reaction to another Methuselah's card), the [abo] [REFLEX]
 * cards cancel an action frenzy card played on their vampire [LSJ 20091004],
 * Tranquility (combat card, no "if any") never acts without a combat, and
 * Bollix cancels a COMBAT frenzy (Terror Frenzy) but not a Master one.
 * Rulings: LSJ 20020416, ANK 20181101, G00058 cancel rulings, G00155
 * cost still paid, TOM 19960225, ANK 20230823.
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
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const inPlay = (t: T) => t.state.frames.some((f) => f.kind === "cardPlay");
const offered = (t: T, name: string): boolean => {
  for (let i = 0; i < 12 && inPlay(t); i++) {
    if (ids(t).some(card(name))) return true;
    passive(t);
  }
  return false;
};
const resolveWindow = (t: T) => { for (let i = 0; i < 12 && inPlay(t); i++) passive(t); };

/** Alice's V1 plays Deep Song (action frenzy) in her minion phase. */
function deepSong(bobHand: string[], aliceHand: string[], w: Partial<MinionState>, mode = "basic", target = ""): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => ({ id: `${s.id}f${k}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = ["Deep Song", ...aliceHand].map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ani: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  const t: T = { state, engine: new VtesEngine(state, testRegistry) };
  const play = ids(t).find((o) => o.startsWith(`play:Deep Song:${mode}:V1`) && (target === "" || o.includes(`:${target}:`)));
  if (!play) throw new Error(`no Deep Song: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, play]]);
  return t;
}
const both = { disciplines: { dom: "basic", pre: "basic" } } as Partial<MinionState>;

describe("Bliss with no combat [ANK 20181101] [LSJ 20020416]", () => {
  it("is offered against another Methuselah's action frenzy card and cancels it (G00058, G00061)", () => {
    const t = deepSong(["Bliss"], [], both);
    expect(offered(t, "Bliss")).toBe(true);
  });
  it("G00058: the cancelled action never resolves — V1 does not bleed", () => {
    const t = deepSong(["Bliss"], [], both);
    while (inPlay(t) && !ids(t).some(card("Bliss"))) passive(t);
    const bliss = ids(t).find(card("Bliss"))!;
    runTrace(t.engine, [[t.engine.decision()!.seat, bliss]]);
    resolveWindow(t);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(t.state, "V1").locked).toBe(false); // G00061: free to try again
  });
  it("control: uncancelled, the action goes ahead and locks V1", () => {
    const t = deepSong(["Bliss"], [], both);
    resolveWindow(t);
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("is not offered without both disciplines", () => {
    const t = deepSong(["Bliss"], [], { disciplines: { dom: "basic" } });
    expect(offered(t, "Bliss")).toBe(false);
  });
  it("is not offered against its OWN Methuselah's frenzy card", () => {
    const t = deepSong([], ["Bliss"], {});
    Object.assign(find(t.state, "V1"), { disciplines: { ani: "superior", dom: "basic", pre: "basic" } });
    expect(offered(t, "Bliss")).toBe(false);
  });
  it("LSJ 20020416: a vampire in torpor may play it", () => {
    const t = deepSong(["Bliss"], [], { ...both, inTorpor: true, locked: true });
    expect(offered(t, "Bliss")).toBe(true);
  });
});

describe("Tranquility with no combat", () => {
  it("is never offered: it is a combat card with no \"if any\"", () => {
    const t = deepSong(["Tranquility"], [], { disciplines: { dom: "superior" } });
    expect(offered(t, "Tranquility")).toBe(false);
  });
});

describe("[abo] REFLEX with no combat [LSJ 20091004]", () => {
  const abo = { disciplines: { abo: "basic" } } as Partial<MinionState>;
  it("is offered to the vampire an action frenzy lands on, and cancels it (cost still paid, G00155)", () => {
    const t = deepSong(["Taming the Beast"], [], abo, "superior", "W");
    expect(offered(t, "Taming the Beast")).toBe(true);
  });
  it("cancelled: Deep Song superior starts no combat", () => {
    const t = deepSong(["Taming the Beast"], [], abo, "superior", "W");
    while (inPlay(t) && !ids(t).some(card("Taming the Beast"))) passive(t);
    runTrace(t.engine, [[t.engine.decision()!.seat, ids(t).find(card("Taming the Beast"))!]]);
    resolveWindow(t);
    expect(t.state.frames.some((f) => f.kind === "action")).toBe(false);
  });
  it("control: uncancelled, the combat starts", () => {
    const t = deepSong(["Taming the Beast"], [], abo, "superior", "W");
    resolveWindow(t);
    expect(t.state.frames.some((f) => f.kind === "action")).toBe(true);
  });
  it("is NOT offered to a vampire the frenzy is not played on", () => {
    const t = deepSong(["Taming the Beast"], [], abo, "superior", "M");
    expect(offered(t, "Taming the Beast")).toBe(false);
  });
  it("is NOT offered without [abo]", () => {
    const t = deepSong(["Taming the Beast"], [], {}, "superior", "W");
    expect(offered(t, "Taming the Beast")).toBe(false);
  });
});

// ---------------------------------------------------------------- Bollix
describe("Bollix [tha] — weapon protection only at close range [ANK 20230823]", () => {
  function bollixStrike(range: "close" | "long"): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    state.seats[1]!.hand = [{ id: "bollix", name: "Bollix" }];
    Object.assign(find(state, "W"), { sect: "anarch", capacity: 8, blood: 6, disciplines: { tha: "basic" } });
    const t: T = { state, engine: new VtesEngine(state, testRegistry) };
    for (let i = 0; i < 40; i++) {
      const dp = t.engine.decision()!;
      const pick = dp.options.find((o) => o.id === "bleed:V1") ?? dp.options.find((o) => o.id === "block:W");
      if (pick) runTrace(t.engine, [[dp.seat, pick.id]]); else passive(t);
      if (state.frames.some((f) => f.kind === "combat")) break;
    }
    for (let i = 0; i < 40 && !ids(t).some(card("Bollix")); i++) passive(t);
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.range = range;
    return t;
  }
  const nullified = (t: T) => {
    const cf = t.state.frames.find((f) => f.kind === "combat");
    return cf?.kind === "combat" ? cf.weaponDamageNullified.acting : undefined;
  };
  it("ANK 20230823: played at long range it does NOT protect from weapons", () => {
    const t = bollixStrike("long");
    runTrace(t.engine, [[t.engine.decision()!.seat, ids(t).find(card("Bollix"))!]]);
    resolveWindow(t);
    expect(nullified(t)).toBe(false);
  });
  it("ANK 20230823 (control): played at close range it protects from weapons", () => {
    const t = bollixStrike("close");
    runTrace(t.engine, [[t.engine.decision()!.seat, ids(t).find(card("Bollix"))!]]);
    resolveWindow(t);
    expect(nullified(t)).toBe(true);
  });
  // TOM 19960225: not applicable — "additional damage inherits the base
  // damage's properties" concerns Blissful Agony's [ani] +1 (asserted in
  // wave 177); Bollix's [tha] +1 rides in the same strikeHandBonus packet.
});

describe("Bollix [pre] vs a COMBAT frenzy card; cancel rulings", () => {
  function terror(): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    state.seats[0]!.hand = [{ id: "bollix", name: "Bollix" }];
    state.seats[1]!.hand = [{ id: "tf", name: "Terror Frenzy" }];
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 8, blood: 6, disciplines: { pre: "basic" } });
    Object.assign(find(state, "W"), { capacity: 8, blood: 6, disciplines: { ani: "basic" } });
    const t: T = { state, engine: new VtesEngine(state, testRegistry) };
    for (let i = 0; i < 60 && !ids(t).some(card("Terror Frenzy")); i++) {
      const dp = t.engine.decision()!;
      const pick = dp.options.find((o) => o.id === "bleed:V1") ?? dp.options.find((o) => o.id === "block:W");
      if (pick) runTrace(t.engine, [[dp.seat, pick.id]]); else passive(t);
    }
    runTrace(t.engine, [[t.engine.decision()!.seat, ids(t).find(card("Terror Frenzy"))!]]);
    return t;
  }
  it("G00058/G00155: Bollix cancels Terror Frenzy as it is played; the frenzy bars nothing", () => {
    const t = terror();
    expect(offered(t, "Bollix")).toBe(true);
    const t2 = terror();
    while (inPlay(t2) && !ids(t2).some(card("Bollix"))) passive(t2);
    runTrace(t2.engine, [[t2.engine.decision()!.seat, ids(t2).find(card("Bollix"))!]]);
    resolveWindow(t2);
    const cf = t2.state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind === "combat" && cf.restrict.acting.equipment).toBeFalsy();
  });
  it("control: uncancelled, Terror Frenzy bars V1's equipment", () => {
    const t = terror();
    resolveWindow(t);
    const cf = t.state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind === "combat" && cf.restrict.acting.equipment).toBe(true);
  });
});
