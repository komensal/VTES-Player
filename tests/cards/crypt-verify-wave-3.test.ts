/**
 * Vampires whose printed ability had an empty implementation: paid boosts
 * during actions, successful-bleed riders, conditional stealth, intercept
 * and votes. openspec change weryfikacja-zasad-i-kart; text from
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, DecisionPoint, GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import {
  VtesEngine,
  conditionalStaticNoAction,
  currentBleed,
  currentIntercept,
  currentStealth,
  handSizeOf,
  vampireMayVote,
  vampireVotes,
} from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;
const actionOf = (s: GameState) => s.frames.find((f) => f.kind === "action") as ActionFrame;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function step(engine: VtesEngine, id?: string) {
  const dp = engine.decision()!;
  const pick = id !== undefined
    ? dp.options.find((o) => o.id === id)
    : dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
  if (!pick) throw new Error(`no option ${id} in ${dp.options.map((o) => o.id).join(",")}`);
  runTrace(engine, [[dp.seat, pick.id]]);
}

/** Pass until `want` matches; Bob blocks with `blocker` when asked. */
function seek(engine: VtesEngine, want: (dp: DecisionPoint) => boolean, blocker?: string): DecisionPoint | null {
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    if (want(dp)) return dp;
    if (!engine.state.frames.some((f) => f.kind === "action")) return null;
    const block = blocker ? dp.options.find((o) => o.id === `block:${blocker}`) : undefined;
    step(engine, block?.id);
  }
  return null;
}

const offer = (dp: DecisionPoint, part: string) => dp.options.find((o) => o.id.includes(part))?.id;
const has = (part: string) => (dp: DecisionPoint) => offer(dp, part) !== undefined;

function start(kind: "bleed" | "hunt", setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(actorOf(state), { blood: 4, capacity: 6 });
  Object.assign(bobOf(state), { blood: 4, capacity: 6 });
  setup(state);
  if (kind === "hunt") actorOf(state).blood = 0;
  const engine = new VtesEngine(state, testRegistry);
  step(engine, `${kind}:${actorOf(state).id}`);
  return { state, engine };
}

describe("paid boosts during an action", () => {
  it("Alex Camille buys intercept while blocking", () => {
    const { state, engine } = start("hunt", (s) => give(bobOf(s), "Alex Camille (G5)"));
    const dp = seek(engine, has(":boost:0:"), bobOf(state).id)!;
    expect(dp.seat).toBe("Bob");
    const before = currentIntercept(state, actionOf(state).actionId, bobOf(state).id);
    step(engine, offer(dp, ":boost:0:"));
    expect(currentIntercept(state, actionOf(state).actionId, bobOf(state).id)).toBe(before + 1);
    expect(bobOf(state).blood).toBe(3);
  });

  it.each([["Chavi Oraczko (G5)", 1], ["Veejay Vinod (G6)", 2], ["Lydia, Grand Praetor (G6)", 1]])(
    "%s buys stealth only when a block needs beating", (name, cost) => {
      const { state, engine } = start("bleed", (s) => give(actorOf(s), name));
      const dp = seek(engine, has(":boost:0:"), bobOf(state).id)!;
      const before = currentStealth(state, actionOf(state).actionId);
      step(engine, offer(dp, ":boost:0:"));
      expect(currentStealth(state, actionOf(state).actionId)).toBe(before + 1);
      expect(actorOf(state).blood).toBe(4 - cost);
    });

  it("no stealth is for sale when nobody is blocking", () => {
    const { engine } = start("bleed", (s) => give(actorOf(s), "Veejay Vinod (G6)"));
    expect(seek(engine, has(":boost:0:"))).toBeNull();
  });

  it("Chavi's hand is a card larger", () => {
    const state = threeSeatGame();
    const base = handSizeOf(state, "Alice");
    give(actorOf(state), "Chavi Oraczko (G5)");
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
  });

  it("Serenna cuts a bleed against her controller by 2", () => {
    const { state, engine } = start("bleed", (s) => { give(bobOf(s), "Serenna the White (G6)"); });
    const dp = seek(engine, has(":boost:0:"))!;
    expect(dp.seat).toBe("Bob");
    const before = currentBleed(state, actionOf(state));
    step(engine, offer(dp, ":boost:0:"));
    expect(currentBleed(state, actionOf(state))).toBe(before - 2);
  });

  it("Greta only answers an ally or a younger vampire", () => {
    const younger = start("bleed", (s) => { give(bobOf(s), "Greta Kircher (G2)"); actorOf(s).capacity = 3; actorOf(s).blood = 3; });
    expect(seek(younger.engine, has(":boost:0:"))).not.toBeNull();
    const older = start("bleed", (s) => { give(bobOf(s), "Greta Kircher (G2)"); actorOf(s).capacity = 9; });
    expect(seek(older.engine, has(":boost:0:"))).toBeNull();
  });

  it("Spiridonas pays X+2 for +X bleed", () => {
    const { state, engine } = start("bleed", (s) => { give(actorOf(s), "Spiridonas (G2)"); });
    const dp = seek(engine, has(":boost:0:2"))!;
    expect(offer(dp, ":boost:0:3")).toBeUndefined();
    const before = currentBleed(state, actionOf(state));
    step(engine, offer(dp, ":boost:0:2"));
    expect(currentBleed(state, actionOf(state))).toBe(before + 2);
    expect(actorOf(state).blood).toBe(0);
  });

  it("Angelica discards a master card for intercept", () => {
    const { state, engine } = start("hunt", (s) => {
      give(bobOf(s), "Angelica, The Canonicus (G2)");
      s.seats[1]!.hand.push({ id: "m1", name: "Blood Doll" });
    });
    const dp = seek(engine, has(":discardFor:intercept:m1"), bobOf(state).id)!;
    step(engine, offer(dp, ":discardFor:intercept:m1"));
    expect(state.seats[1]!.hand.some((c) => c.id === "m1")).toBe(false);
  });
});

describe("successful bleeds", () => {
  const run = (name: string, setup: (s: GameState) => void = () => {}) => {
    const { state, engine } = start("bleed", (s) => {
      give(actorOf(s), name);
      s.seats[1]!.hand.push({ id: "h1", name: "Blood Doll" });
      s.seats[1]!.library.push({ id: "l1", name: "Blood Doll" }, { id: "l2", name: "Blood Doll" }, { id: "l3", name: "Blood Doll" });
      setup(s);
    });
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action"); i++) {
      const yes = engine.decision()!.options.find((o) => /(bleedBurnLibrary|unlockAfterResolution):yes/.test(o.id));
      step(engine, yes?.id);
    }
    const yes = engine.decision()!.options.find((o) => /(bleedBurnLibrary|unlockAfterResolution):yes/.test(o.id));
    if (yes) step(engine, yes.id);
    return state;
  };

  it("Doctor Streck makes the target discard at random", () => {
    expect(run("Doctor Streck (G3)").seats[1]!.hand.some((c) => c.id === "h1")).toBe(false);
  });

  it.each([["Hecate (G5)", 1], ["Zygodat (G4)", 2]])("%s may burn cards from the library top", (name, n) => {
    const state = run(name);
    expect(state.eventLog.filter((e) => e.type === "LibraryTopBurned")).toHaveLength(n);
  });

  it("Keller Thiel makes the bleeder burn a blood", () => {
    const lost = (name: string | null) => {
      const { state, engine } = start("bleed", (s) => { if (name) give(bobOf(s), name); });
      for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action"); i++) step(engine);
      return 4 - actorOf(state).blood;
    };
    expect(lost("Keller Thiel (G5)")).toBe(lost(null) + 1);
  });

  it("Luke Fellows unlocks after a successful bleed", () => {
    expect(actorOf(run("Luke Fellows (G4)")).locked).toBe(false);
  });

  it("Lubomira stays locked next unlock only after bleeding a titled table", () => {
    expect(actorOf(run("Lubomira Hradok (G5)", (s) => { bobOf(s).title = "prince"; })).skipNextUnlock).toBe(true);
    expect(actorOf(run("Lubomira Hradok (G5)")).skipNextUnlock).not.toBe(true);
  });
});

describe("conditional statics", () => {
  function intercept(name: string, setup: (s: GameState) => void) {
    const state = threeSeatGame();
    give(bobOf(state), name);
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    step(engine, `bleed:${actorOf(state).id}`);
    return currentIntercept(state, actionOf(state).actionId, bobOf(state).id);
  }

  it("Harlan is easier to slip past outside bleeds", () => {
    expect(intercept("Harlan Graves (G6)", () => {})).toBe(0);
    const hunt = start("hunt", (s) => give(bobOf(s), "Harlan Graves (G6)"));
    expect(currentIntercept(hunt.state, actionOf(hunt.state).actionId, bobOf(hunt.state).id)).toBe(-1);
  });

  it("Gaël never has more than 1 intercept", () => {
    expect(intercept("Gaël Pilet (G2)", (s) => {
      bobOf(s).attached.push({ card: { id: "x", name: "Sport Bike" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
    })).toBe(1);
  });

  it("Barth slows small neighbouring vampires while unlocked", () => {
    const stealth = (capacity: number, locked: boolean) => {
      const state = threeSeatGame();
      Object.assign(actorOf(state), { capacity, blood: capacity });
      give(bobOf(state), "Barth (G3)").locked = locked;
      const engine = new VtesEngine(state, testRegistry);
      step(engine, `bleed:${actorOf(state).id}`);
      return currentStealth(state, actionOf(state).actionId);
    };
    expect(stealth(3, false)).toBe(-1);
    expect(stealth(4, false)).toBe(0);
    expect(stealth(3, true)).toBe(0);
  });

  it("Fabrizia loses votes while the prey has no ready Camarilla vampire", () => {
    const state = threeSeatGame();
    const m = give(actorOf(state), "Fabrizia Contreraz (G4)");
    bobOf(state).sect = "sabbat";
    expect(conditionalStaticNoAction(state, m, "votes")).toBe(-2);
    bobOf(state).sect = "camarilla";
    expect(conditionalStaticNoAction(state, m, "votes")).toBe(0);
  });

  it("Guillaume gains a card of hand size per location", () => {
    const state = threeSeatGame();
    const base = handSizeOf(state, "Alice");
    give(actorOf(state), "Guillaume Giovanni (G4)");
    expect(handSizeOf(state, "Alice")).toBe(base);
    state.seats[0]!.permanents.push({ card: { id: "loc", name: "Loc" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
  });
});

describe("referendums", () => {
  /** A bare referendum frame called by Alice's vampire. */
  function frame(state: GameState, variant: "political" | "bloodHunt", extra: Partial<ReferendumFrame> = {}): ReferendumFrame {
    return { kind: "referendum", actionId: "a", caller: "Alice", cardName: "", variant, bloodHuntTarget: null,
      callingMinion: actorOf(state).id, voteGrants: {}, step: "polling", terms: {}, votes: [], usedSources: [],
      cycle: { order: ["Alice", "Bob", "Carol"], index: 0, passes: 0 } as never, ...extra };
  }

  it("Genevieve has a vote in political referendums only", () => {
    const state = threeSeatGame();
    const m = give(actorOf(state), "Genevieve (G2)");
    const total = (v: "political" | "bloodHunt") => {
      const r = vampireVotes(state, frame(state, v), m);
      return r.votes + r.for;
    };
    expect(total("political") - total("bloodHunt")).toBe(1);
  });

  it("a caller's ban keeps the named clan from voting", () => {
    const state = threeSeatGame();
    const m = bobOf(state);
    m.clan = "Ministry";
    const rf = frame(state, "political", { callerBans: { clans: ["Ministry"], exceptSeat: "Alice" } });
    expect(vampireMayVote(rf, m)).toBe(false);
    actorOf(state).clan = "Ministry";
    expect(vampireMayVote(rf, actorOf(state))).toBe(true);
  });
});
