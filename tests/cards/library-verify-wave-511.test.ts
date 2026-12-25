/**
 * Wave 511: Harass (3.886), Harmony (3.888), Heart of Darkness (3.902),
 * Healing Touch (3.901), Haymaker (3.900), Harvest Rites (3.889) and
 * Gypsies (3.875).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const min = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine): string[] => (e.decision()?.options ?? []).map((o) => o.id);
const plays = (e: VtesEngine, name: string): string[] => ids(e).filter((i) => i.startsWith(`play:${name}:`));
const action = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const entry = (id: string, name: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...extra,
});
const passOrFirst = (e: VtesEngine): void => {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
};
/** Pass until the card play / action is over or combat begins. */
function settle(e: VtesEngine, s: GameState): void {
  for (let i = 0; i < 40 && s.frames.length > 1 && !combat(s); i++) passOrFirst(e);
}

function table(card: string, v1: Partial<MinionState> = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(min(state, "V1"), { blood: 4, capacity: 7, ...v1 });
  state.seats[0]!.hand = [{ id: "c", name: card }];
  const tf = state.frames[0]!;
  if (tf.kind === "turn") tf.phase = "minion";
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Harass (100886)", () => {
  const harass = () => {
    const state = threeSeatGame();
    Object.assign(min(state, "V1"), { blood: 4, capacity: 7 });
    Object.assign(min(state, "W"), { blood: 3 });
    Object.assign(min(state, "M"), { blood: 4 });
    state.seats[1]!.minions.push(makeAlly("AL", "Bob", 2, { locked: true }), makeAlly("AU", "Bob", 2));
    Object.assign(min(state, "N"), { blood: 5, locked: true });
    state.seats[0]!.hand = [{ id: "c", name: "Harass" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  };

  it("targets a vampire with 3 or fewer blood or any locked minion, nothing else", () => {
    const { engine } = harass();
    const o = plays(engine, "Harass");
    expect(o.some((i) => i.includes(":W:"))).toBe(true); // 3 blood
    expect(o.some((i) => i.includes(":AL:"))).toBe(true); // locked ally
    expect(o.some((i) => i.includes(":N:"))).toBe(true); // locked, 5 blood
    expect(o.some((i) => i.includes(":M:"))).toBe(false); // 4 blood, unlocked
    expect(o.some((i) => i.includes(":AU:"))).toBe(false); // unlocked ally is no vampire
  });

  it("enters combat with 1 optional press that only continues combat", () => {
    const { state, engine } = harass();
    runTrace(engine, [["Alice", plays(engine, "Harass").find((i) => i.includes(":W:"))!]]);
    settle(engine, state);
    const cf = combat(state)!;
    expect(cf.pressesContinueOnly?.acting).toBe(1);
    expect(cf.pressesCombat.acting).toBe(0);
    expect(cf.pressesContinueOnly?.opposing).toBe(0);
  });

  it("LSJ 20070411: fizzles when the target no longer qualifies (cost paid, no combat)", () => {
    const { state, engine } = harass();
    runTrace(engine, [["Alice", plays(engine, "Harass").find((i) => i.includes(":W:"))!]]);
    min(state, "W").blood = 4;
    settle(engine, state);
    expect(combat(state)).toBeUndefined();
    expect(action(state)).toBeUndefined();
    expect(state.seats[0]!.hand.some((c) => c.id === "c")).toBe(false);
  });

  it("LSJ 20090514: a target still locked at resolution is fought whatever its blood", () => {
    const { state, engine } = harass();
    runTrace(engine, [["Alice", plays(engine, "Harass").find((i) => i.includes(":N:"))!]]);
    min(state, "N").blood = 6;
    settle(engine, state);
    expect(combat(state)).toBeDefined();
  });
});

describe("Harmony (100888)", () => {
  const choirs = (state: GameState) => {
    state.seats[0]!.permanents.push(entry("ch1", "Choir", { tags: ["choir"] }), entry("ch2", "Choir", { tags: ["choir"] }));
    state.seats[1]!.permanents.push(entry("chB", "Choir", { tags: ["choir"] }));
  };

  it("is offered only to a Daughter of Cacophony whose Methuselah controls a Choir", () => {
    const none = table("Harmony", { clan: "Daughter of Cacophony" });
    expect(plays(none.engine, "Harmony")).toEqual([]);
    const other = table("Harmony", { clan: "Toreador" });
    choirs(other.state);
    expect(plays(new VtesEngine(other.state, testRegistry), "Harmony")).toEqual([]);
    const ok = table("Harmony", { clan: "Daughter of Cacophony" });
    choirs(ok.state);
    expect(plays(new VtesEngine(ok.state, testRegistry), "Harmony")).toHaveLength(1);
  });

  it("at +1 stealth burns 3 prey pool per own Choir and burns those Choirs", () => {
    const t = table("Harmony", { clan: "Daughter of Cacophony" });
    choirs(t.state);
    const engine = new VtesEngine(t.state, testRegistry);
    const bob = t.state.seats[1]!.pool;
    const carol = t.state.seats[2]!.pool;
    runTrace(engine, [["Alice", plays(engine, "Harmony")[0]!]]);
    for (let i = 0; i < 4 && !action(t.state); i++) passOrFirst(engine);
    expect(currentStealth(t.state, action(t.state)!.actionId)).toBe(1);
    expect(action(t.state)!.target).toBe("Bob");
    settle(engine, t.state);
    expect(t.state.seats[1]!.pool).toBe(bob - 6);
    expect(t.state.seats[2]!.pool).toBe(carol);
    expect(t.state.seats[0]!.permanents.filter((p) => p.card.name === "Choir")).toEqual([]);
    expect(t.state.seats[1]!.permanents.filter((p) => p.card.name === "Choir")).toHaveLength(1);
  });
});

describe("Heart of Darkness (100902)", () => {
  function attach(level: "basic" | "superior") {
    const t = table("Heart of Darkness", { disciplines: { ser: level } });
    const option = plays(t.engine, "Heart of Darkness").find((i) => i.startsWith(`play:Heart of Darkness:${level}:V1:`))!;
    runTrace(t.engine, [["Alice", option]]);
    for (let i = 0; i < 4 && !action(t.state); i++) passOrFirst(t.engine);
    expect(currentStealth(t.state, action(t.state)!.actionId)).toBe(0); // no stealth is printed
    settle(t.engine, t.state);
    return t;
  }

  it("[ser] puts the card on the vampire: aggravated as normal, no prevention, costs 2", () => {
    const t = attach("basic");
    const card = min(t.state, "V1").attached.find((p) => p.card.name === "Heart of Darkness")!;
    expect(card.statics.treatsAggravatedAsNormalInCombat).toBe(true);
    expect(card.statics.grantsPrevent).not.toBe(true);
    expect(min(t.state, "V1").blood).toBe(2);
  });

  it("an aggravated point burns blood instead of wounding", () => {
    const t = attach("basic");
    t.engine.applyEnvironmentalDamage("V1", 1, true);
    for (let i = 0; i < 6; i++) if (t.engine.decision()?.window === "combat.damageResolution") passOrFirst(t.engine);
    expect(min(t.state, "V1").inTorpor).toBe(false);
    expect(min(t.state, "V1").blood).toBe(1);
  });

  it("[SER] can prevent 1 damage once each combat; basic cannot", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = attach(level);
      min(t.state, "V1").locked = false;
      runTrace(t.engine, [["Alice", "bleed:V1"]]);
      for (let i = 0; i < 20 && !combat(t.state); i++) {
        const dp = t.engine.decision()!;
        const block = dp.options.find((o) => o.id === "block:M");
        if (block) runTrace(t.engine, [[dp.seat, block.id]]);
        else passOrFirst(t.engine);
      }
      let offered = false;
      for (let i = 0; i < 30 && combat(t.state) && !offered; i++) {
        offered = ids(t.engine).some((x) => x.startsWith("ability:Heart of Darkness:"));
        const dp = t.engine.decision()!;
        const want = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
        if (!offered) runTrace(t.engine, [[dp.seat, want.id]]);
      }
      expect(offered).toBe(level === "superior");
    }
  });

  it("any minion can burn it as a Ⓓ action", () => {
    const t = attach("basic");
    const tf = t.state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Bob";
    tf.phase = "minion";
    const engine = new VtesEngine(t.state, testRegistry);
    const burn = ids(engine).find((i) => i.startsWith("act:Heart of Darkness:c:") && i.endsWith(":W"));
    expect(burn).toBeDefined();
    runTrace(engine, [["Bob", burn!]]);
    settle(engine, t.state);
    expect(min(t.state, "V1").attached.some((p) => p.card.name === "Heart of Darkness")).toBe(false);
  });
});

describe("Healing Touch (100901) rulings", () => {
  function rescue(victim: "own" | "foreign") {
    const t = table("Healing Touch", { disciplines: { obe: "superior" } });
    const seat = victim === "own" ? 0 : 1;
    t.state.seats[seat]!.minions.push(makeMinion("T", victim === "own" ? "Alice" : "Bob", { blood: 0, inTorpor: true }));
    const engine = new VtesEngine(t.state, testRegistry);
    return { state: t.state, engine, play: plays(engine, "Healing Touch").find((i) => i.includes(":superior:") && i.includes(":T:"))! };
  }

  it("ANK 20181017: [OBE] is not the default action, only the card's 1 blood is paid", () => {
    const t = rescue("own");
    runTrace(t.engine, [["Alice", t.play]]);
    settle(t.engine, t.state);
    expect(min(t.state, "T").inTorpor).toBe(false);
    expect(min(t.state, "T").blood).toBe(1);
    expect(min(t.state, "V1").blood).toBe(3);
  });

  it("rescues another Methuselah's vampire as an action directed at them", () => {
    const t = rescue("foreign");
    expect(t.play).toBeDefined();
    runTrace(t.engine, [["Alice", t.play]]);
    for (let i = 0; i < 4 && !action(t.state); i++) passOrFirst(t.engine);
    expect(action(t.state)!.target).toBe("Bob");
    expect(action(t.state)!.directed).toBe(true);
    settle(t.engine, t.state);
    expect(min(t.state, "T").inTorpor).toBe(false);
    expect(min(t.state, "T").blood).toBe(1);
  });

  it("G00080 ANK 20210124, LSJ 20070411, LSJ 20090514: fizzles if the target left torpor", () => {
    const t = rescue("own");
    runTrace(t.engine, [["Alice", t.play]]);
    min(t.state, "T").inTorpor = false;
    settle(t.engine, t.state);
    expect(min(t.state, "T").blood).toBe(0);
    expect(min(t.state, "V1").blood).toBe(3); // cost still paid
  });

  it("G00086 LSJ 20011204-3, PIB 20130704: only the mode of a Discipline the vampire has", () => {
    const cel = table("Healing Touch", { disciplines: { cel: "basic" } });
    cel.state.seats[0]!.minions.push(
      makeMinion("Y", "Alice", { capacity: 2, locked: true }),
      makeAlly("A", "Alice", 1, { capacity: 3 }),
    );
    const o = plays(new VtesEngine(cel.state, testRegistry), "Healing Touch");
    expect(o.some((i) => i.includes(":cel:Y:"))).toBe(true);
    expect(o.some((i) => i.includes(":obe:"))).toBe(false);
  });
});

describe("Haymaker (100900) printed clauses", () => {
  function fight(m: Partial<MinionState> = {}) {
    const state = threeSeatGame();
    Object.assign(min(state, "V1"), { blood: 6, capacity: 8, strength: 1 });
    Object.assign(min(state, "M"), { blood: 6, capacity: 8, strength: 1, ...m });
    state.seats[0]!.hand = [{ id: "h1", name: "Haymaker" }, { id: "h2", name: "Haymaker" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    combat(state)!.range = "close";
    return { state, engine };
  }
  /** Take `want` when offered, else hand strike, else pass; stop at `stop`. */
  function walk(t: ReturnType<typeof fight>, want: string, stop: () => boolean): void {
    for (let i = 0; i < 30 && combat(t.state) && !stop(); i++) {
      const dp = t.engine.decision()!;
      const o = dp.options.find((x) => x.id.startsWith(want)) ??
        dp.options.find((x) => x.id === "strike:hand") ??
        dp.options.find((x) => x.id === "pass") ?? dp.options[0]!;
      runTrace(t.engine, [[dp.seat, o.id]]);
    }
  }
  const alicePress = (t: ReturnType<typeof fight>) => () =>
    t.engine.decision()?.seat === "Alice" && ids(t.engine).includes("press:continue");

  it("the one who inflicted more damage gets an optional press; equal damage gives none", () => {
    const more = fight();
    walk(more, "play:Haymaker", alicePress(more));
    expect(alicePress(more)()).toBe(true);
    const even = fight({ strength: 2 });
    walk(even, "play:Haymaker", alicePress(even));
    expect(alicePress(even)()).toBe(false);
  });

  it("TOM 19960225: the +1 damage inherits the hand strike's aggravation", () => {
    const t = fight();
    combat(t.state)!.handStrikesAggravated.acting = true;
    walk(t, "play:Haymaker", () => min(t.state, "M").inTorpor);
    // strength 1 + 1, both aggravated: a single aggravated packet of 2.
    const hits = t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(hits).toEqual([expect.objectContaining({ amount: 2, aggravated: true })]);
  });

  it("is not usable if this minion played a Haymaker last round", () => {
    for (const playFirst of [true, false]) {
      const t = fight();
      const want = playFirst ? "play:Haymaker" : "strike:hand";
      // Round 1, then take the press the damage lead gives (or force one).
      let offered = false;
      for (let i = 0; i < 60 && combat(t.state); i++) {
        const cf = combat(t.state)!;
        const dp = t.engine.decision()!;
        if (cf.round === 1) cf.pressesCombat.acting = Math.max(cf.pressesCombat.acting, 1);
        if (cf.round === 2 && dp.seat === "Alice" && ids(t.engine).some((x) => x.startsWith("play:Haymaker"))) offered = true;
        if (cf.round > 2 || (cf.round === 2 && cf.step === "damageResolution")) break;
        // Only ONE copy in round 1, so a second is still in hand for round 2.
        const fresh = t.state.seats[0]!.hand.filter((c) => c.name === "Haymaker").length === 2;
        const o = (cf.round === 1 && (fresh || !playFirst) ? dp.options.find((x) => x.id.startsWith(want)) : undefined) ??
          (dp.seat === "Alice" && cf.round === 1 ? dp.options.find((x) => x.id === "press:continue") : undefined) ??
          dp.options.find((x) => x.id === "strike:hand") ??
          dp.options.find((x) => x.id === "pass") ?? dp.options[0]!;
        runTrace(t.engine, [[dp.seat, o.id]]);
      }
      expect(combat(t.state)?.round).toBe(2);
      expect(offered).toBe(!playFirst);
    }
  });
});

describe("Harvest Rites (100889) hunt bonus", () => {
  function nightmare(victimBlood: number) {
    const state = threeSeatGame();
    for (const s of state.seats) for (const m of s.minions) m.clan = "Ravnos";
    state.seats[0]!.permanents.push(entry("won", "Week of Nightmares", {
      controller: "Alice", tags: ["Week of Nightmares"], counters: 10,
      aura: { scope: "global", clan: "Ravnos", bleed: 1, strength: 1, cannotHunt: true },
    }));
    Object.assign(min(state, "V1"), { blood: 1, capacity: 7 });
    min(state, "V1").attached.push(entry("hr", "Harvest Rites", { tags: ["Harvest Rites"] }));
    min(state, "W").blood = victimBlood;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("G00004 RTR 20030519, RTR 20180511: applies to a non-standard hunt, taken from its target", () => {
    for (const [victim, gained] of [[3, 2], [1, 1]] as const) {
      const t = nightmare(victim);
      runTrace(t.engine, [["Alice", "act:Week of Nightmares:won:steal:V1:W"]]);
      settle(t.engine, t.state);
      expect(min(t.state, "V1").blood).toBe(1 + gained);
      expect(min(t.state, "W").blood).toBe(victim - gained);
    }
  });
});

describe("Gypsies (100875)", () => {
  it("requires Gangrel, and Gypsies act at +1 stealth", () => {
    const other = table("Gypsies", { clan: "Brujah" });
    expect(plays(other.engine, "Gypsies")).toEqual([]);
    const t = table("Gypsies", { clan: "Gangrel" });
    const pool = t.state.seats[0]!.pool;
    runTrace(t.engine, [["Alice", plays(t.engine, "Gypsies")[0]!]]);
    settle(t.engine, t.state);
    expect(t.state.seats[0]!.pool).toBe(pool - 3);
    const gypsies = t.state.seats[0]!.minions.find((m) => m.name === "Gypsies")!;
    gypsies.cannotActThisTurn = false;
    const engine = new VtesEngine(t.state, testRegistry);
    runTrace(engine, [["Alice", `bleed:${gypsies.id}`]]);
    for (let i = 0; i < 4 && !action(t.state); i++) passOrFirst(engine);
    const bleed = action(t.state)!;
    expect(currentStealth(t.state, bleed.actionId)).toBe(1);
  });
});
