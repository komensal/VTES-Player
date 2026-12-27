/**
 * Polling, after-combat and combat-static abilities on vampires that did
 * nothing, and Sanguine Entrapment, which did the opposite of its text.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
  return m;
}

function table(tweak: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(v1(state), { blood: 5, capacity: 6 });
  Object.assign(w(state), { blood: 4, capacity: 4 });
  tweak(state);
  return state;
}

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (options: Opt[]) =>
  options.find((o) => o.id === "pass") ?? options.find((o) => o.id === "strike:hand") ??
  options.find((o) => o.id === "press:end") ?? options[0]!;

/** Step until `stop` returns an option to take; take it. Null if none appeared. */
function until(engine: VtesEngine, stop: (o: Opt) => boolean, limit = 150): Opt | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    const hit = dp.options.find(stop);
    if (hit) { runTrace(engine, [[dp.seat, hit.id]]); return hit; }
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
  return null;
}

/** Alice bleeds, Bob's W blocks. */
function blocked(state: GameState) {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  if (!until(engine, (o) => o.id === "block:W")) throw new Error("no block");
  return engine;
}

function finish(engine: VtesEngine, state: GameState) {
  for (let i = 0; i < 150 && state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
}

function toCombat(engine: VtesEngine, state: GameState): CombatFrame {
  for (let i = 0; i < 60; i++) {
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf) return cf as CombatFrame;
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
  throw new Error("no combat");
}

const damage = (s: GameState, id: string) =>
  s.eventLog.reduce((n, e) => n + (e.type === "DamageInflicted" && e.minion === id ? e.amount : 0), 0);
const combats = (s: GameState) => s.eventLog.filter((e) => e.type === "CombatBegan").length;

describe("abilities of the polling step", () => {
  function poll(name: string, tweak: (s: GameState) => void = () => {}) {
    const state = table((s) => {
      v1(s).title = "prince";
      s.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
      Object.assign(give(w(s), name), { title: "prince" });
      s.seats[2]!.minions[0]!.title = "prince";
      tweak(s);
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    const offered: string[] = [];
    const rf = () => state.frames.find((f) => f.kind === "referendum") as ReferendumFrame | undefined;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (rf() && dp.seat === "Bob" && dp.window === "referendum.polling") {
        offered.push(...dp.options.filter((o) => o.id.includes(":poll:")).map((o) => o.id));
        return { state, engine, offered, rf: rf()! };
      }
      runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
    }
    throw new Error("Bob never polled");
  }
  const targets = (ids: string[]) => ids.map((i) => i.split(":poll:")[1]).sort();

  it.each([
    ["Gravitnir (G4)", ["V1"]],
    ["Kateline Nadasdy (G4)", ["N", "W"]],
    ["Quentin (G2)", ["N", "V1", "W"]],
    ["Arishat (G6)", ["N", "V1", "W"]],
  ])("%s names the vampires its text allows", (name, who) => {
    expect(targets(poll(name).offered)).toEqual(who);
  });

  it("forcing an abstention costs a blood and works once per referendum", () => {
    const { state, engine, offered, rf } = poll("Gravitnir (G4)");
    runTrace(engine, [["Bob", offered[0]!]]);
    expect(rf.abstaining).toContain("V1");
    expect(w(state).blood).toBe(3);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.includes(":poll:"))).toBe(false);
  });

  it("torpor stops Gravitnir but not Kateline; an empty vampire pays nothing", () => {
    const torpor = (s: GameState) => { w(s).inTorpor = true; s.seats[1]!.minions[1]!.title = "prince"; };
    expect(poll("Gravitnir (G4)", torpor).offered).toHaveLength(0);
    expect(poll("Kateline Nadasdy (G4)", torpor).offered.length).toBeGreaterThan(0);
    expect(poll("Quentin (G2)", (s) => { w(s).blood = 0; }).offered).toHaveLength(0);
  });

  it("Amaravati gives each ready Banu Haqim a vote", () => {
    const { engine, offered, rf, state } = poll("Amaravati (G4)", (s) => {
      w(s).clan = "Banu Haqim";
      s.seats[1]!.minions[1]!.clan = "Brujah";
    });
    runTrace(engine, [["Bob", offered[0]!]]);
    expect(rf.minionVoteGrants?.["W"]?.any).toBe(1);
    expect(rf.minionVoteGrants?.["M"]).toBeUndefined();
    expect(w(state).blood).toBe(2);
  });

  it("Armin is paid only for a referendum he called", () => {
    const state = table((s) => { give(v1(s), "Armin Brenner (G4)"); });
    const engine = new VtesEngine(state, testRegistry);
    const entry = v1(state).attached[0]!;
    const passed = (callingMinion: string) => testRegistry["Armin Brenner (G4)"]!.onReferendumPassed!(
      entry, { seat: "Alice", minion: "V1" }, { actionId: 1 as never, callingMinion, caller: "Alice" }, engine);
    passed("W");
    expect(state.seats[0]!.pool).toBe(10);
    passed("V1");
    expect(state.seats[0]!.pool).toBe(11);
  });
});

describe("after combat", () => {
  it.each(["Akram (G2)", "Jalal Sayad (G2)"])("%s begins one more combat, once a turn", (name) => {
    const state = table((s) => { give(v1(s), name); });
    const engine = blocked(state);
    expect(until(engine, (o) => o.id.includes(":afterCombatAct:"))).not.toBeNull();
    expect(until(engine, (o) => o.id.includes(":afterCombatAct:"))).toBeNull();
    expect(combats(state)).toBe(2);
  });

  it("Akram has no rematch against a foe in torpor", () => {
    const state = table((s) => { give(v1(s), "Akram (G2)"); w(s).blood = 0; });
    expect(until(blocked(state), (o) => o.id.includes(":afterCombatAct:"))).toBeNull();
  });

  it("Gold Pan Dan unlocks only when the foe is not ready", () => {
    const down = table((s) => { give(v1(s), "Gold Pan Dan (G5)"); w(s).blood = 0; });
    expect(until(blocked(down), (o) => o.id.includes(":afterCombatAct:"))).not.toBeNull();
    expect(v1(down).locked).toBe(false);
    const up = table((s) => { give(v1(s), "Gold Pan Dan (G5)"); });
    expect(until(blocked(up), (o) => o.id.includes(":afterCombatAct:"))).toBeNull();
  });

  it.each([["Angela Decker (G2)", 8], ["Mr. Noir (G4)", 12]])("%s burned in combat moves pool", (name, pool) => {
    const state = table((s) => { give(v1(s), name); });
    const engine = blocked(state);
    toCombat(engine, state);
    engine.burnMinion("V1");
    expect(state.seats[0]!.pool).toBe(pool);
  });

  it("Angela burned outside combat costs nothing", () => {
    const state = table((s) => { give(v1(s), "Angela Decker (G2)"); });
    new VtesEngine(state, testRegistry).burnMinion("V1");
    expect(state.seats[0]!.pool).toBe(10);
  });

  it("Nakova takes the opposing minion with her", () => {
    const state = table((s) => { give(v1(s), "Nakova, Advocate of Golconda (G2)"); });
    const engine = blocked(state);
    const cf = toCombat(engine, state);
    engine.burnMinion("V1");
    expect(cf.damageAfterCombat).toEqual([{ minion: "W", amount: 4 }]);
  });

  it("Madeleine's opponent leaving costs its controller a pool", () => {
    const state = table((s) => { give(v1(s), "Madeleine Giovanni (G6)"); w(s).blood = 0; });
    finish(blocked(state), state);
    expect(w(state).inTorpor).toBe(true);
    expect(state.seats[1]!.pool).toBe(9);
  });
});

describe("combat statics", () => {
  const strikesOf = (name: string | null, round: number) => {
    const state = table((s) => { if (name) give(w(s), name); });
    const engine = blocked(state);
    const cf = toCombat(engine, state);
    cf.grantedStrikes = { acting: [{ kind: "dodge" }], opposing: [] } as never;
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") {
        cf.round = round;
        return engine.decision()!.options.map((o) => o.id);
      }
      runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
    }
    throw new Error("no strike step");
  };

  it("Gabi forbids dodging in the first round only", () => {
    expect(strikesOf(null, 1)).toContain("strike:dodge");
    expect(strikesOf("Gabi (G6)", 1)).not.toContain("strike:dodge");
    expect(strikesOf("Gabi (G6)", 2)).toContain("strike:dodge");
  });

  it("Sanguine Entrapment bars the OPPONENT's dodge, not the player's strike", () => {
    const state = table((s) => {
      v1(s).disciplines = { cel: "basic", qui: "basic" };
      s.seats[0]!.hand = [{ id: "se", name: "Sanguine Entrapment" }];
    });
    const engine = blocked(state);
    expect(until(engine, (o) => o.id.startsWith("play:Sanguine Entrapment:basic"))).not.toBeNull();
    const cf = state.frames.find((f) => f.kind === "combat") as CombatFrame;
    for (let i = 0; i < 6 && !cf.roundStrikeBar; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
    }
    expect(cf.roundStrikeBar).toEqual({ acting: [], opposing: ["dodge"] });
    finish(engine, state);
    expect(damage(state, "W")).toBe(1);
  });

  it("Sanguine Entrapment needs both disciplines", () => {
    const state = table((s) => {
      v1(s).disciplines = { cel: "superior" };
      s.seats[0]!.hand = [{ id: "se", name: "Sanguine Entrapment" }];
    });
    expect(until(blocked(state), (o) => o.id.startsWith("play:Sanguine Entrapment"))).toBeNull();
  });

  it("Wise Frog strikes first against the young only", () => {
    const young = table((s) => { give(v1(s), "Wise Frog (G6)"); w(s).blood = 0; });
    finish(blocked(young), young);
    expect(damage(young, "V1")).toBe(0);
    const peer = table((s) => { give(v1(s), "Wise Frog (G6)"); w(s).blood = 0; w(s).capacity = 6; });
    finish(blocked(peer), peer);
    expect(damage(peer, "V1")).toBeGreaterThan(0);
  });

  it("Vardar weakens the Ministry", () => {
    const run = (clan: string) => {
      const state = table((s) => { give(v1(s), "Vardar Vardarian (G4)"); w(s).clan = clan; });
      finish(blocked(state), state);
      return damage(state, "V1");
    };
    expect(run("Ministry")).toBe(0);
    expect(run("Brujah")).toBe(1);
  });

  const allyBlocker = (name: string, tags: string[]) => (s: GameState) => {
    give(v1(s), name);
    Object.assign(w(s), { kind: "ally", blood: 5, capacity: 5, disciplines: {} });
    w(s).attached.push({ card: { id: "W", name: "x" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: {}, tags });
  };

  it("Carolina takes nothing from an ally", () => {
    const state = table(allyBlocker("Carolina Vález (G5)", []));
    finish(blocked(state), state);
    expect(damage(state, "V1")).toBe(0);
    expect(damage(state, "W")).toBeGreaterThan(0);
  });

  it("Harry Reese hits non-mortal allies harder", () => {
    const run = (tags: string[]) => {
      const state = table(allyBlocker("Harry Reese (G3)", tags));
      finish(blocked(state), state);
      return damage(state, "W");
    };
    expect(run([])).toBe(2);
    expect(run(["mortal"])).toBe(1);
  });

  it("Casino feeds a younger Nosferatu still uncontrolled", () => {
    const kin = (clan: string, capacity: number) => table((s) => {
      give(v1(s), "Casino Reeds (G3)");
      s.seats[0]!.uncontrolled.push({ card: { ...makeMinion("K", "Alice"), id: "K", name: "K", clan, capacity } as never, counters: 0 });
    });
    const state = kin("Nosferatu", 4);
    const engine = new VtesEngine(state, testRegistry);
    const ids = engine.decision()!.options.map((o) => o.id).filter((i) => i.includes("feed:K"));
    expect(ids).toHaveLength(3);
    runTrace(engine, [["Alice", ids[2]!]]);
    finish(engine, state);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(3);
    expect(v1(state).blood).toBe(2);
    for (const bad of [kin("Brujah", 4), kin("Nosferatu", 9)]) {
      expect(new VtesEngine(bad, testRegistry).decision()!.options.some((o) => o.id.includes("feed:K"))).toBe(false);
    }
  });
});

// "During a referendum, <X> can burn 1 blood to get +1 vote" — "The ability
// can be used while locked, only once per referendum" [ANK 20220705,
// group G00040]. Bela: "may burn X blood to get X additional votes".
describe("bought votes: once per referendum (G00040)", () => {
  function pollBoost(name: string, tweak: (s: GameState) => void = () => {}) {
    const state = table((s) => {
      v1(s).title = "prince";
      s.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
      Object.assign(give(w(s), name), { blood: 4, capacity: 6 });
      tweak(s);
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    const rf = () => state.frames.find((f) => f.kind === "referendum") as ReferendumFrame | undefined;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (rf() && dp.seat === "Bob" && dp.window === "referendum.polling") return { state, engine, rf: rf()! };
      runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
    }
    throw new Error("Bob never polled");
  }
  const boosts = (engine: VtesEngine, name: string) =>
    engine.decision()!.options.filter((o) => o.id.startsWith(`ability:${name}:W:boost:`)).map((o) => o.id);

  it.each(["Stefano Giovanni (G2)", "Sundown (G3)"])("%s buys 1 vote, once — even while locked", (name) => {
    const { state, engine, rf } = pollBoost(name, (s) => { w(s).locked = true; });
    const ids = boosts(engine, name);
    expect(ids).toEqual([`ability:${name}:W:boost:0:1`]);
    runTrace(engine, [["Bob", ids[0]!]]);
    expect(w(state).blood).toBe(3);
    expect(rf.minionVoteGrants?.["W"]?.any).toBe(1);
    // Same referendum: no second purchase.
    expect(boosts(engine, name)).toHaveLength(0);
  });

  it("Bela burns X blood for X votes, once per referendum", () => {
    const name = "Bela Kardoza (G4)";
    const { state, engine, rf } = pollBoost(name);
    const ids = boosts(engine, name);
    expect(ids).toEqual([1, 2, 3, 4].map((x) => `ability:${name}:W:boost:0:${x}`));
    runTrace(engine, [["Bob", `ability:${name}:W:boost:0:3`]]);
    expect(w(state).blood).toBe(1);
    expect(rf.minionVoteGrants?.["W"]?.any).toBe(3);
    expect(boosts(engine, name)).toHaveLength(0);
  });

  it("Bela with no blood is offered nothing", () => {
    const { engine } = pollBoost("Bela Kardoza (G4)", (s) => { w(s).blood = 0; });
    expect(boosts(engine, "Bela Kardoza (G4)")).toHaveLength(0);
  });
});
