/**
 * Wave 336 — Paths of Enlightenment basic rules & V5 Sabbat printed Path-icon
 * play requirements (docs/paths-of-enlightenment-design.md).
 *
 * Covers:
 * - VEKN rulebook §6 "Paths of Enlightenment" (2025-06-12): joining one of the
 *   four Sabbat Paths during your influence phase by burning 1 blood (ready or
 *   torpid controlled Sabbat vampire not following a Path), clan preservation,
 *   and losing/regaining Path benefits across sect changes (`vampirePath`).
 * - Owner decision 2026-12-20: printed Path icons on V5 Sabbat library cards
 *   (37 cards total) enforced as play requirements like printed clan icons,
 *   plus full play-window tests for the 9 batch cards:
 *   3.2308 Burial Site Hunting Ground (102311)
 *   3.2310 Cursed Abattoir (102313)
 *   3.2320 Forward Momentum (102323)
 *   3.2322 Gifts From Hereafter (102325)
 *   3.2325 Hedonism (102328)
 *   3.2335 Seeds of Terror (102338)
 *   3.2338 Subversion (102341)
 *   3.2339 Swift Cover (102342)
 *   3.2340 Terrifying Visage (102343)
 */
import { describe, expect, it } from "vitest";
import rawCards from "../../data/vtes-raw.json";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import type { CardMode } from "../../src/cards/effects/spec.ts";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
  ReferendumFrame,
  SabbatPath,
  SeatId,
} from "../../src/engine/index.ts";
import {
  SABBAT_PATHS,
  VtesEngine,
  currentStealth,
  vampirePath,
  vampireVotes,
  viewFor,
} from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CAINE: SabbatPath = "Caine";
const CATHARI: SabbatPath = "Cathari";
const DEATH: SabbatPath = "Death and the Soul";
const POWER: SabbatPath = "Power and the Inner Voice";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function passivePick(dp: DecisionPoint) {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options[0]!
  );
}

function advance(engine: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 160): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("game ended before predicate matched");
    if (pred(dp)) return dp;
    engine.choose(passivePick(dp).id);
  }
  throw new Error(`predicate not met within ${limit} steps; at ${engine.decision()?.window}`);
}

function maybeWalkTo(engine: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (pred(dp)) return true;
    engine.choose(passivePick(dp).id);
  }
  return false;
}

function setPhase(
  state: GameState,
  phase: "unlock" | "master" | "minion" | "influence" | "discard",
  seat: SeatId = "Alice",
): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("expected turn frame");
  tf.seat = seat;
  tf.phase = phase;
  tf.unlockDone = phase !== "unlock";
  tf.edgeDone = true;
  tf.unlockAbilitiesDone = phase !== "unlock";
  tf.unlockOthersDone = [];
  tf.masterActionsLeft = phase === "master" ? 1 : 0;
  tf.transfersLeft = phase === "influence" ? 4 : 0;
  tf.discardActionsLeft = phase === "discard" ? 1 : 0;
}

function permEntry(
  id: string,
  name: string,
  seat: SeatId,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  const h = testRegistry[name]!;
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
    owner: seat,
    controller: seat,
    ...extra,
  };
}

function putAlly(
  state: GameState,
  seat: SeatId,
  id: string,
  name: string,
  extra: Partial<MinionState> = {},
): MinionState {
  const m = makeAlly(id, seat, extra.blood ?? 2, {
    name,
    bleedAmount: extra.bleedAmount ?? 1,
    strength: extra.strength ?? 1,
    ...extra,
  });
  m.attached.push(permEntry(id, name, seat));
  state.seats.find((s) => s.id === seat)!.minions.push(m);
  return m;
}

function passToStepA(engine: VtesEngine): void {
  advance(engine, (dp) => dp.window === "action.effects" && dp.seat === "Alice");
}

function passToBlock(engine: VtesEngine, blockerId: string): void {
  const dp = advance(engine, (d) => d.options.some((o) => o.id === `block:${blockerId}`));
  engine.choose(`block:${blockerId}`);
  advance(engine, (d) => d.seat === "Alice" && d.window === "action.effects");
}

function settlePlay(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    engine.choose(passivePick(dp).id);
  }
}

function finishAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision()!;
    engine.choose(passivePick(dp).id);
  }
}

function choosePrefix(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision()!;
  const opt = dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`missing option starting with ${prefix}; got: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
  return opt.id;
}

function joinPathInInfluence(state: GameState, minionId: string, path: SabbatPath): VtesEngine {
  setPhase(state, "influence", "Alice");
  const engine = new VtesEngine(state, testRegistry);
  expect(optionIds(engine)).toContain(`inf:path:${minionId}:${path}`);
  engine.choose(`inf:path:${minionId}:${path}`);
  return engine;
}

function disciplinesFor(modes: CardMode[]): Record<string, "superior"> {
  const all: Record<string, "superior"> = {};
  for (const mode of modes) {
    const d = mode.discipline;
    const values = d === null ? [] : typeof d === "string" ? [d] : Array.isArray(d) ? d : d.all;
    for (const value of values) all[value] = "superior";
  }
  return all;
}

// ===========================================================================
// 1. Paths of Enlightenment — Influence-phase joining
// ===========================================================================
describe("Paths of Enlightenment — joining a Path in turn.influence", () => {
  it("offers all four Sabbat Paths at 0 transfers, burns 1 blood, sets Path, preserves clan, and stops re-offering", () => {
    const state = threeSeatGame();
    setPhase(state, "influence", "Alice");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.transfersLeft = 0; // joining costs 0 transfers
    Object.assign(find(state, "V1"), {
      sect: "sabbat",
      clan: "Lasombra",
      blood: 3,
      capacity: 6,
    });
    const engine = new VtesEngine(state, testRegistry);
    const ids = optionIds(engine);
    for (const p of SABBAT_PATHS) {
      expect(ids).toContain(`inf:path:V1:${p}`);
    }

    engine.choose(`inf:path:V1:${CATHARI}`);
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "V1").path).toBe(CATHARI);
    expect(vampirePath(find(state, "V1"))).toBe(CATHARI);
    expect(find(state, "V1").clan).toBe("Lasombra");
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
    expect(
      state.eventLog.some(
        (e) => e.type === "VampireJoinedPath" && e.seat === "Alice" && e.minion === "V1" && e.path === CATHARI,
      ),
    ).toBe(true);
    if (tf.kind === "turn") expect(tf.transfersLeft).toBe(0);

    // Already following a Path -> no longer offered.
    expect(optionIds(engine).some((o) => o.startsWith("inf:path:V1:"))).toBe(false);

    // Clan is preserved: still meets printed Lasombra clan requirement.
    state.seats[0]!.hand = [{ id: "ah", name: "Abyssal Hunter" }];
    state.seats[0]!.pool = 10;
    setPhase(state, "minion", "Alice");
    const minEngine = new VtesEngine(state, testRegistry);
    expect(optionIds(minEngine).some((o) => o.startsWith("play:Abyssal Hunter:") && o.includes(":V1:"))).toBe(true);
  });

  it("allows a controlled Sabbat vampire in torpor with >= 1 blood to join a Path", () => {
    const state = threeSeatGame();
    setPhase(state, "influence", "Alice");
    Object.assign(find(state, "V1"), { sect: "sabbat", inTorpor: true, blood: 1 });
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine)).toContain(`inf:path:V1:${DEATH}`);
    engine.choose(`inf:path:V1:${DEATH}`);
    expect(find(state, "V1").blood).toBe(0);
    expect(find(state, "V1").path).toBe(DEATH);
    expect(vampirePath(find(state, "V1"))).toBe(DEATH);
  });

  it("withholds inf:path for non-Sabbat, already-on-Path, 0-blood, opponent, uncontrolled, and outside turn.influence", () => {
    // Positive control in the same setup: V_OK is Sabbat, no path, 1 blood.
    const state = threeSeatGame();
    setPhase(state, "influence", "Alice");
    Object.assign(find(state, "V1"), { sect: "sabbat", blood: 1 });
    state.seats[0]!.minions.push(
      makeMinion("V_CAM", "Alice", { sect: "camarilla", blood: 3 }),
      makeMinion("V_ANA", "Alice", { sect: "anarch", blood: 3 }),
      makeMinion("V_IND", "Alice", { sect: "independent", blood: 3 }),
      makeMinion("V_NUL", "Alice", { sect: null, blood: 3 }),
      makeMinion("V_HAS", "Alice", { sect: "sabbat", path: CAINE, blood: 3 }),
      makeMinion("V_DRY", "Alice", { sect: "sabbat", blood: 0 }),
      makeAlly("A_SAB", "Alice", 3, { sect: "sabbat" }),
    );
    state.seats[0]!.uncontrolled.push({
      card: makeMinion("V_UNC", "Alice", { sect: "sabbat", blood: 0, capacity: 4 }),
      counters: 2,
    });
    Object.assign(find(state, "W"), { sect: "sabbat", blood: 3 }); // Bob's vampire

    const engine = new VtesEngine(state, testRegistry);
    const ids = optionIds(engine);
    expect(ids).toContain(`inf:path:V1:${CAINE}`);
    for (const bad of ["V_CAM", "V_ANA", "V_IND", "V_NUL", "V_HAS", "V_DRY", "A_SAB", "V_UNC", "W"]) {
      expect(ids.some((o) => o.startsWith(`inf:path:${bad}:`)), `unexpected offer for ${bad}`).toBe(false);
    }

    // Outside turn.influence -> never offered for V1 either.
    for (const ph of ["unlock", "master", "minion", "discard"] as const) {
      const s2 = threeSeatGame();
      Object.assign(find(s2, "V1"), { sect: "sabbat", blood: 3 });
      setPhase(s2, ph, "Alice");
      expect(optionIds(new VtesEngine(s2, testRegistry)).some((o) => o.startsWith("inf:path:"))).toBe(false);
    }
  });
});

// ===========================================================================
// 2. Sabbat-only Path benefits & sect changes
// ===========================================================================
describe("Paths of Enlightenment — Sabbat-only benefits across sect changes", () => {
  it("loses all Path benefits under Fall of the Sabbat and regains them immediately when it leaves play", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      sect: "sabbat",
      path: CATHARI,
      blood: 5,
      capacity: 6,
      disciplines: { cel: "superior", pre: "superior" },
    });
    const engine = new VtesEngine(state, testRegistry);
    expect(vampirePath(find(state, "V1"))).toBe(CATHARI);

    // Put Fall of the Sabbat in play -> V1 becomes Independent, loses Path benefits.
    engine.putPermanentInPlay({
      card: { id: "fs", name: "Fall of the Sabbat" },
      seat: "Bob",
      attachTo: null,
      statics: testRegistry["Fall of the Sabbat"]!.permanentStatics ?? {},
      tags: testRegistry["Fall of the Sabbat"]!.permanentTags ?? [],
    });
    expect(find(state, "V1").sect).toBe("independent");
    expect(find(state, "V1").path).toBe(CATHARI); // remembered
    expect(vampirePath(find(state, "V1"))).toBeNull();

    // Cannot join another Path while non-Sabbat.
    setPhase(state, "influence", "Alice");
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("inf:path:V1:"))).toBe(false);

    // Cannot play Cathari Master (Forward Momentum) while non-Sabbat.
    setPhase(state, "master", "Alice");
    state.seats[0]!.hand = [{ id: "fm", name: "Forward Momentum" }];
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Forward Momentum"))).toBe(false);

    // Burn Fall of the Sabbat -> V1 is Sabbat again, Path benefits return without burning blood!
    engine.burnPermanent("fs");
    expect(find(state, "V1").sect).toBe("sabbat");
    expect(vampirePath(find(state, "V1"))).toBe(CATHARI);
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Forward Momentum"))).toBe(true);

    // Still remembered -> cannot burn blood in influence phase to join a second Path.
    setPhase(state, "influence", "Alice");
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("inf:path:V1:"))).toBe(false);
  });

  it("gates Privileged Position, Terrifying Visage attach, Burial Site HG, Forward Momentum, and Absolute Tyranny on Sabbat", () => {
    // Privileged Position requires 2 ready Sabbat Power vampires.
    const pp = threeSeatGame();
    setPhase(pp, "master", "Alice");
    Object.assign(find(pp, "V1"), { sect: "sabbat", path: POWER });
    pp.seats[0]!.minions.push(makeMinion("V2", "Alice", { sect: "anarch", path: POWER }));
    pp.seats[0]!.hand = [{ id: "pp", name: "Privileged Position" }];
    expect(optionIds(new VtesEngine(pp, testRegistry)).some((o) => o.startsWith("play:Privileged Position"))).toBe(false);
    find(pp, "V2").sect = "sabbat";
    expect(optionIds(new VtesEngine(pp, testRegistry)).some((o) => o.startsWith("play:Privileged Position"))).toBe(true);

    // Terrifying Visage attach rejects non-Sabbat carrying path: Cathari.
    const tv = threeSeatGame();
    setPhase(tv, "master", "Alice");
    Object.assign(find(tv, "V1"), { sect: "sabbat", path: CATHARI });
    Object.assign(find(tv, "W"), { sect: "anarch", path: CATHARI });
    tv.seats[0]!.hand = [{ id: "tv", name: "Terrifying Visage" }];
    const tvOpts = new VtesEngine(tv, testRegistry).decision()!.options.filter((o) => o.kind === "playCard" && o.name === "Terrifying Visage");
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "V1")).toBe(true);
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "W")).toBe(false);

    // Burial Site Hunting Ground skips non-Sabbat carrying path: Death and the Soul.
    const hg = threeSeatGame();
    setPhase(hg, "unlock", "Alice");
    hg.seats[0]!.permanents.push(permEntry("bs", "Burial Site Hunting Ground", "Alice"));
    Object.assign(find(hg, "V1"), { sect: "camarilla", path: DEATH, blood: 2, capacity: 5 });
    expect(optionIds(new VtesEngine(hg, testRegistry)).some((o) => o.startsWith("ability:Burial Site Hunting Ground:bs:V1"))).toBe(false);
    find(hg, "V1").sect = "sabbat";
    expect(optionIds(new VtesEngine(hg, testRegistry)).some((o) => o.startsWith("ability:Burial Site Hunting Ground:bs:V1"))).toBe(true);

    // Forward Momentum skips non-Sabbat carrying path: Cathari for both bleed counters and unlock.
    const fm = threeSeatGame();
    Object.assign(find(fm, "V1"), { sect: "anarch", path: CATHARI, blood: 5 });
    fm.seats[0]!.permanents.push(permEntry("fm", "Forward Momentum", "Alice", { counters: 2 }));
    const fmEngine = new VtesEngine(fm, testRegistry);
    runTrace(fmEngine, [["Alice", "bleed:V1"]]);
    expect(maybeWalkTo(fmEngine, (d) => d.options.some((o) => o.id.includes("Forward Momentum")))).toBe(false);
    expect(fm.seats[0]!.permanents[0]!.counters).toBe(2);

    // Absolute Tyranny exceptPath does NOT exempt a non-Sabbat carrying path: Power.
    const at = threeSeatGame();
    Object.assign(find(at, "V1"), { sect: "anarch", path: POWER, title: "archbishop" });
    const rf: ReferendumFrame = {
      kind: "referendum",
      actionId: "a1",
      caller: "Alice",
      cardName: "Kine Resources Contested",
      variant: "political",
      bloodHuntTarget: null,
      callingMinion: "V1",
      voteGrants: {},
      step: "polling",
      terms: {},
      votes: [],
      usedSources: [],
      cycle: { order: ["Alice", "Bob", "Carol"], cursor: 0, passes: 0 },
      voteModifiers: [{ amount: -1, exceptPath: POWER }],
    };
    expect(vampireVotes(at, rf, find(at, "V1")).votes).toBe(1); // 2 - 1
    find(at, "V1").sect = "sabbat";
    expect(vampireVotes(at, rf, find(at, "V1")).votes).toBe(2); // exempt while Sabbat
  });
});

// ===========================================================================
// 3. All 37 Path-icon library cards central query & modesPlayableBy sweep
// ===========================================================================
describe("All 37 V5 Sabbat printed Path-icon library cards", () => {
  const pathCards = (rawCards as Array<{ id: number; name: string; types: string[]; path?: string }>).filter(
    (c) => Boolean(c.path) && !c.types.includes("Vampire") && !c.types.includes("Imbued"),
  );
  const specById = new Map(cardSpecs.map((s) => [s.krcgId, s]));

  it("finds all 37 Path-icon library cards and exposes requiresPaths() on every handler", () => {
    expect(pathCards).toHaveLength(37);
    for (const c of pathCards) {
      const h = testRegistry[c.name];
      expect(h, `missing handler for ${c.name}`).toBeDefined();
      expect(h!.requiresPaths!(), c.name).toEqual([c.path]);
    }
  });

  it("enforces Path + Sabbat + vampire in modesPlayableBy on all 32 minion Path-icon cards (waived by ignoreRequirements)", () => {
    const minionCards = pathCards.filter((c) => !c.types.includes("Master"));
    expect(minionCards).toHaveLength(32);
    for (const c of minionCards) {
      const spec = specById.get(c.id)!;
      const h = testRegistry[c.name]!;
      const disciplines = disciplinesFor(spec.modes);
      const otherPath = SABBAT_PATHS.find((p) => p !== c.path)!;

      const good = makeMinion("ok", "Alice", { sect: "sabbat", path: c.path!, disciplines });
      const wrongPath = makeMinion("wp", "Alice", { sect: "sabbat", path: otherPath, disciplines });
      const noPath = makeMinion("np", "Alice", { sect: "sabbat", disciplines });
      const nonSabbat = makeMinion("ns", "Alice", { sect: "anarch", path: c.path!, disciplines });
      const ally = makeAlly("al", "Alice", 3, { sect: "sabbat", path: c.path!, disciplines });

      expect(h.modesPlayableBy!(good), `${c.name} Sabbat+Path`).not.toEqual([]);
      expect(h.modesPlayableBy!(wrongPath), `${c.name} wrong Path`).toEqual([]);
      expect(h.modesPlayableBy!(noPath), `${c.name} no Path`).toEqual([]);
      expect(h.modesPlayableBy!(nonSabbat), `${c.name} non-Sabbat`).toEqual([]);
      expect(h.modesPlayableBy!(ally), `${c.name} ally`).toEqual([]);
      expect(h.modesPlayableBy!(noPath, true), `${c.name} ignoreRequirements`).not.toEqual([]);
    }
  });
});

// ===========================================================================
// 4. Dedicated play-window requirement tests for the 9 batch cards
//    (printed Path / other Path / no Path / joined Path / non-Sabbat)
// ===========================================================================
describe("9 Path-icon batch cards — full play-legality matrix", () => {
  // --- 4 Masters: Burial Site Hunting Ground, Cursed Abattoir, Forward Momentum, Terrifying Visage ---
  it.each([
    ["Burial Site Hunting Ground", DEATH, CAINE],
    ["Cursed Abattoir", DEATH, CAINE],
    ["Forward Momentum", CATHARI, CAINE],
    ["Terrifying Visage", CATHARI, CAINE],
  ] as const)("%s (Master, %s): printed / other / none / joined / non-Sabbat / torpor / opponent", (cardName, reqPath, otherPath) => {
    const canPlay = (setup: (s: GameState) => void) => {
      const state = threeSeatGame();
      state.seats[0]!.pool = 10;
      state.seats[0]!.hand = [{ id: "m1", name: cardName }];
      setup(state);
      setPhase(state, "master", "Alice");
      return optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith(`play:${cardName}`));
    };

    // (a) Printed Path (ready Sabbat) -> offered
    expect(canPlay((s) => Object.assign(find(s, "V1"), { sect: "sabbat", path: reqPath }))).toBe(true);
    // (b) Other Path (ready Sabbat) -> NOT offered
    expect(canPlay((s) => Object.assign(find(s, "V1"), { sect: "sabbat", path: otherPath }))).toBe(false);
    // (c) No Path (ready Sabbat) -> NOT offered
    expect(canPlay((s) => Object.assign(find(s, "V1"), { sect: "sabbat" }))).toBe(false);
    // (e) Non-Sabbat with printed path -> NOT offered
    expect(canPlay((s) => Object.assign(find(s, "V1"), { sect: "camarilla", path: reqPath }))).toBe(false);
    // Torpid own Sabbat on reqPath -> NOT offered (Master requires READY vampire)
    expect(canPlay((s) => Object.assign(find(s, "V1"), { sect: "sabbat", path: reqPath, inTorpor: true }))).toBe(false);
    // Opponent's ready Sabbat on reqPath only -> NOT offered (must be controlled by playing Methuselah)
    expect(
      canPlay((s) => {
        Object.assign(find(s, "V1"), { sect: "sabbat" });
        Object.assign(find(s, "W"), { sect: "sabbat", path: reqPath });
      }),
    ).toBe(false);

    // (d) Joined Path during influence phase -> becomes playable in master phase and resolves!
    const joined = threeSeatGame();
    joined.seats[0]!.pool = 10;
    joined.seats[0]!.hand = [{ id: "m1", name: cardName }];
    Object.assign(find(joined, "V1"), { sect: "sabbat", blood: 3 });
    setPhase(joined, "master", "Alice");
    expect(optionIds(new VtesEngine(joined, testRegistry)).some((o) => o.startsWith(`play:${cardName}`))).toBe(false);

    joinPathInInfluence(joined, "V1", reqPath);
    setPhase(joined, "master", "Alice");
    const mEngine = new VtesEngine(joined, testRegistry);
    expect(optionIds(mEngine).some((o) => o.startsWith(`play:${cardName}`))).toBe(true);
    choosePrefix(mEngine, `play:${cardName}`);
    settlePlay(mEngine, joined);
    const inPlay =
      joined.seats[0]!.permanents.some((p) => p.card.name === cardName) ||
      find(joined, "V1").attached.some((p) => p.card.name === cardName);
    expect(inPlay).toBe(true);
  });

  it("Terrifying Visage: once controller has a ready Sabbat Cathari, may still attach to opponent's ready Sabbat Cathari", () => {
    const state = threeSeatGame();
    state.seats[0]!.pool = 10;
    state.seats[0]!.hand = [{ id: "tv", name: "Terrifying Visage" }];
    Object.assign(find(state, "V1"), { sect: "sabbat", path: CATHARI });
    Object.assign(find(state, "W"), { sect: "sabbat", path: CATHARI });
    setPhase(state, "master", "Alice");
    const opts = new VtesEngine(state, testRegistry)
      .decision()!
      .options.filter((o) => o.kind === "playCard" && o.name === "Terrifying Visage");
    expect(opts.some((o) => o.kind === "playCard" && o.params["target"] === "W")).toBe(true);
  });

  it("Burial Site Hunting Ground & Cursed Abattoir: in-play undead ally abilities still work without a ready Death vampire", () => {
    const bs = threeSeatGame();
    setPhase(bs, "unlock", "Alice");
    bs.seats[0]!.permanents.push(permEntry("bs", "Burial Site Hunting Ground", "Alice"));
    putAlly(bs, "Alice", "scr", "Screamer", { blood: 1, capacity: 3 });
    expect(optionIds(new VtesEngine(bs, testRegistry))).toContain("ability:Burial Site Hunting Ground:bs:life:scr");

    const ca = threeSeatGame();
    ca.seats[0]!.permanents.push(permEntry("ca", "Cursed Abattoir", "Alice", { counters: 1 }));
    putAlly(ca, "Alice", "ac", "Aggressive Corpse", { bleedAmount: 1 });
    const caEngine = new VtesEngine(ca, testRegistry);
    runTrace(caEngine, [["Alice", "bleed:ac"]]);
    expect(optionIds(caEngine)).toContain("ability:Cursed Abattoir:ca:bleedcounter");
  });

  // --- Gifts From Hereafter (102325, Action Modifier, Death and the Soul, byOtherUnlockedVampire) ---
  it("Gifts From Hereafter (102325): playing unlocked helper vampire must be Sabbat on Death and the Soul", () => {
    const testCase = (v1Props: Partial<MinionState>, joinFirst = false) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, disciplines: { dom: "superior" }, ...v1Props });
      putAlly(state, "Alice", "scr", "Screamer", { bleedAmount: 1 });
      state.seats[0]!.hand = [{ id: "gfh", name: "Gifts From Hereafter" }];
      if (joinFirst) {
        joinPathInInfluence(state, "V1", DEATH);
        setPhase(state, "minion", "Alice");
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:scr"]]);
      passToStepA(engine);
      return optionIds(engine).some((o) => o.startsWith("play:Gifts From Hereafter:superior:V1"));
    };

    expect(testCase({ sect: "sabbat", path: DEATH })).toBe(true);
    expect(testCase({ sect: "sabbat", path: CATHARI })).toBe(false);
    expect(testCase({ sect: "sabbat" })).toBe(false);
    expect(testCase({ sect: "anarch", path: DEATH })).toBe(false);
    expect(testCase({ sect: "sabbat" }, true)).toBe(true); // joined Death and the Soul
  });

  // --- Hedonism (102328, Action Modifier, Cathari, byOtherUnlockedVampire) ---
  it("Hedonism (102328): playing unlocked helper V2 (not merely acting V1) must be Sabbat on Cathari", () => {
    const testCase = (v2Props: Partial<MinionState>, joinFirst = false) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, sect: "sabbat", path: CATHARI }); // actor IS Cathari
      state.seats[0]!.minions.push(
        makeMinion("V2", "Alice", { blood: 5, disciplines: { for: "superior" }, ...v2Props }),
      );
      state.seats[0]!.hand = [{ id: "hed", name: "Hedonism" }];
      if (joinFirst) {
        joinPathInInfluence(state, "V2", CATHARI);
        setPhase(state, "minion", "Alice");
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      passToBlock(engine, "M");
      return optionIds(engine).some((o) => o.startsWith("play:Hedonism:basic:V2"));
    };

    expect(testCase({ sect: "sabbat", path: CATHARI })).toBe(true);
    expect(testCase({ sect: "sabbat", path: CAINE })).toBe(false); // V1's Cathari does NOT carry V2
    expect(testCase({ sect: "sabbat" })).toBe(false);
    expect(testCase({ sect: "independent", path: CATHARI })).toBe(false);
    expect(testCase({ sect: "sabbat" }, true)).toBe(true); // joined Cathari
  });

  // --- Seeds of Terror (102338, Action Modifier, Cathari) ---
  it("Seeds of Terror (102338): printed / other / none / joined / non-Sabbat", () => {
    const testCase = (v1Props: Partial<MinionState>, joinFirst = false) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, disciplines: { obf: "superior" }, ...v1Props });
      state.seats[0]!.hand = [{ id: "sot", name: "Seeds of Terror" }];
      if (joinFirst) {
        joinPathInInfluence(state, "V1", CATHARI);
        setPhase(state, "minion", "Alice");
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      passToStepA(engine);
      return optionIds(engine).some((o) => o.startsWith("play:Seeds of Terror:basic:V1"));
    };

    expect(testCase({ sect: "sabbat", path: CATHARI })).toBe(true);
    expect(testCase({ sect: "sabbat", path: POWER })).toBe(false);
    expect(testCase({ sect: "sabbat" })).toBe(false);
    expect(testCase({ sect: "camarilla", path: CATHARI })).toBe(false);
    expect(testCase({ sect: "sabbat" }, true)).toBe(true);
  });

  // --- Subversion (102341, Action Modifier, Cathari) ---
  it("Subversion (102341): printed / other / none / joined / non-Sabbat", () => {
    const testCase = (v1Props: Partial<MinionState>, joinFirst = false) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, disciplines: { cel: "superior" }, ...v1Props });
      state.seats[0]!.hand = [{ id: "sub", name: "Subversion" }];
      if (joinFirst) {
        joinPathInInfluence(state, "V1", CATHARI);
        setPhase(state, "minion", "Alice");
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      passToBlock(engine, "M");
      return optionIds(engine).some((o) => o.startsWith("play:Subversion:basic:V1"));
    };

    expect(testCase({ sect: "sabbat", path: CATHARI })).toBe(true);
    expect(testCase({ sect: "sabbat", path: CAINE })).toBe(false);
    expect(testCase({ sect: "sabbat" })).toBe(false);
    expect(testCase({ sect: "anarch", path: CATHARI })).toBe(false);
    expect(testCase({ sect: "sabbat" }, true)).toBe(true);
  });

  // --- Swift Cover (102342, Action Modifier/Combat, Cathari) ---
  it("Swift Cover (102342): BOTH stealth modifier and combat dodge strike enforce Cathari + Sabbat (and accept joined Path)", () => {
    const testBoth = (v1Props: Partial<MinionState>, joinFirst = false) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, disciplines: { cel: "superior" }, ...v1Props });
      state.seats[0]!.hand = [{ id: "sc", name: "Swift Cover" }];
      if (joinFirst) {
        joinPathInInfluence(state, "V1", CATHARI);
        setPhase(state, "minion", "Alice");
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      passToBlock(engine, "M");
      const hasStealth = optionIds(engine).some((o) => o.startsWith("play:Swift Cover:superior:V1"));
      const strikeDp = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
      const hasDodge = strikeDp.options.some((o) => o.id.startsWith("play:Swift Cover:basic:V1"));
      return { hasStealth, hasDodge };
    };

    expect(testBoth({ sect: "sabbat", path: CATHARI })).toEqual({ hasStealth: true, hasDodge: true });
    expect(testBoth({ sect: "sabbat", path: DEATH })).toEqual({ hasStealth: false, hasDodge: false });
    expect(testBoth({ sect: "sabbat" })).toEqual({ hasStealth: false, hasDodge: false });
    expect(testBoth({ sect: "camarilla", path: CATHARI })).toEqual({ hasStealth: false, hasDodge: false });
    expect(testBoth({ sect: "sabbat" }, true)).toEqual({ hasStealth: true, hasDodge: true });

    // Confirm joined Swift Cover actually resolves stealth.
    const play = threeSeatGame();
    Object.assign(find(play, "V1"), { blood: 5, sect: "sabbat", disciplines: { obf: "superior" } });
    play.seats[0]!.hand = [{ id: "sc", name: "Swift Cover" }];
    joinPathInInfluence(play, "V1", CATHARI);
    setPhase(play, "minion", "Alice");
    const pEngine = new VtesEngine(play, testRegistry);
    runTrace(pEngine, [["Alice", "bleed:V1"]]);
    passToBlock(pEngine, "M");
    choosePrefix(pEngine, "play:Swift Cover:superior:V1");
    settlePlay(pEngine, play);
    const af = play.frames.find((f) => f.kind === "action")!;
    expect(currentStealth(play, af.actionId)).toBe(1);
  });

  // --- Path-icon Ally & Retainer ---
  it("Path-icon Ally (Gravebound Drone) and Retainer (Dread Mastiff) gate recruitment/employment, then act normally in play", () => {
    // Gravebound Drone (Death and the Soul, Ally)
    const allyState = threeSeatGame();
    allyState.seats[0]!.pool = 10;
    Object.assign(find(allyState, "V1"), { sect: "sabbat", blood: 5, disciplines: { obl: "basic" } });
    allyState.seats[0]!.hand = [{ id: "gd", name: "Gravebound Drone" }];
    expect(optionIds(new VtesEngine(allyState, testRegistry)).some((o) => o.startsWith("play:Gravebound Drone:"))).toBe(false);

    joinPathInInfluence(allyState, "V1", DEATH);
    setPhase(allyState, "minion", "Alice");
    const allyEngine = new VtesEngine(allyState, testRegistry);
    choosePrefix(allyEngine, "play:Gravebound Drone:");
    settlePlay(allyEngine, allyState);
    finishAction(allyEngine, allyState);
    const drone = allyState.seats[0]!.minions.find((m) => m.name === "Gravebound Drone");
    expect(drone?.kind).toBe("ally");
    expect(drone?.path).toBeUndefined();
    // Next turn: recruited ally acts (bleeds) normally despite having no Path.
    drone!.locked = false;
    drone!.cannotActThisTurn = false;
    setPhase(allyState, "minion", "Alice");
    expect(optionIds(new VtesEngine(allyState, testRegistry))).toContain(`bleed:${drone!.id}`);

    // Dread Mastiff (Caine, Retainer)
    const retState = threeSeatGame();
    retState.seats[0]!.pool = 10;
    Object.assign(find(retState, "V1"), { sect: "sabbat", blood: 5, disciplines: { ani: "basic" } });
    retState.seats[0]!.hand = [{ id: "dm", name: "Dread Mastiff" }];
    expect(optionIds(new VtesEngine(retState, testRegistry)).some((o) => o.startsWith("play:Dread Mastiff:"))).toBe(false);
    find(retState, "V1").path = CAINE;
    expect(optionIds(new VtesEngine(retState, testRegistry)).some((o) => o.startsWith("play:Dread Mastiff:"))).toBe(true);
  });
});

// ===========================================================================
// 5. HeuristicAgent AI coverage for followPath
// ===========================================================================
describe("HeuristicAgent — Path joining in turn.influence", () => {
  it("chooses the Path that unlocks cards in hand, and passes when no Path cards or Path vampires exist", () => {
    const agent = new HeuristicAgent({ seed: 7 });

    // Holding Cathari cards -> joins Path of Cathari.
    const withCards = threeSeatGame();
    setPhase(withCards, "influence", "Alice");
    if (withCards.frames[0]!.kind === "turn") withCards.frames[0]!.transfersLeft = 0;
    Object.assign(find(withCards, "V1"), {
      sect: "sabbat",
      blood: 3,
      disciplines: { cel: "basic", pre: "basic" },
    });
    withCards.seats[0]!.hand = [
      { id: "sub", name: "Subversion" },
      { id: "fm", name: "Forward Momentum" },
    ];
    const e1 = new VtesEngine(withCards, testRegistry);
    const dp1 = e1.decision()!;
    const pick1 = agent.decide(dp1, dp1.options, viewFor(withCards, "Alice"));
    expect(pick1).toBe(`inf:path:V1:${CATHARI}`);

    // Holding no Path cards and no other Path vampires -> passes rather than burning blood.
    const plain = threeSeatGame();
    setPhase(plain, "influence", "Alice");
    if (plain.frames[0]!.kind === "turn") plain.frames[0]!.transfersLeft = 0;
    Object.assign(find(plain, "V1"), { sect: "sabbat", blood: 3, disciplines: { dom: "basic" } });
    plain.seats[0]!.hand = [{ id: "c1", name: "Conditioning" }];
    const e2 = new VtesEngine(plain, testRegistry);
    const dp2 = e2.decision()!;
    const pick2 = agent.decide(dp2, dp2.options, viewFor(plain, "Alice"));
    expect(pick2).toBe("pass");
  });
});
