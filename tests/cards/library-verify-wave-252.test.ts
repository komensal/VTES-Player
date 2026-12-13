/**
 * Wave 252 — continuous combat roles and priority masters.
 *
 * Deep Song: ANK 20200702, ANK 20211022.
 * Nar-Sheptha: ANK 20211022, LSJ 20030530.
 * Vessel: PIB 20150522, G00161 / ANK 20210309-3.
 * Design: docs/combat-role-overrides-design.md.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import {
  makeMinion,
  testRegistry,
  threeSeatGame,
} from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function combat(state: GameState): CombatFrame | undefined {
  const frame = state.frames.find((f) => f.kind === "combat");
  return frame?.kind === "combat" ? frame : undefined;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision while advancing");
  const option = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ?? dp.options[0];
  if (!option) throw new Error(`no option in ${dp.window}`);
  engine.choose(option.id);
}

function advance(engine: VtesEngine, done: () => boolean, limit = 120): void {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    passive(engine);
  }
  const dp = engine.decision();
  throw new Error(`advance failed in ${dp?.window ?? "none"}: ${ids(engine).join(" ")}`);
}

function playAndPass(engine: VtesEngine, option: string): void {
  engine.choose(option);
  advance(engine, () => !engine.state.frames.some((f) => f.kind === "cardPlay"));
}

function seedHandAndLibrary(state: GameState, seatIndex: number, handSize = 7): void {
  const seat = state.seats[seatIndex]!;
  seat.hand = Array.from({ length: handSize }, (_, i) => ({ id: `${seat.id}h${i}`, name: "Sermon of Caine" }));
  seat.library = Array.from({ length: 30 }, (_, i) => ({ id: `${seat.id}l${i}`, name: "Sermon of Caine" }));
}

function narEntry(id = "nar"): PermanentInPlay {
  return {
    card: { id, name: "Nar-Sheptha" },
    locked: false,
    usedThisPhase: false,
    // The printed card's own static, not a copy of it.
    statics: testRegistry["Nar-Sheptha"]!.permanentStatics!,
    tags: ["wraith"],
    life: 1,
  };
}

function attachment(id: string, name: string, tags: string[] = []): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags,
  };
}

function location(id: string, name: string): PermanentInPlay {
  return attachment(id, name, ["location", "huntingGround"]);
}

function answerHandSizeDown(engine: VtesEngine, count: number): void {
  for (let i = 0; i < count; i++) {
    advance(engine, () => ids(engine).some((id) => id.includes(":handSizeDown:")));
    const option = ids(engine).find((id) => id.includes(":handSizeDown:"));
    if (!option) throw new Error("no hand-size discard");
    engine.choose(option);
  }
}

// ---------------------------------------------------------------------------
// Deep Song and Nar-Sheptha
// ---------------------------------------------------------------------------

function deepSongGame(withObedience: boolean): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "ds", name: "Deep Song" }];
  state.seats[1]!.hand = withObedience ? [{ id: "ob", name: "Obedience" }] : [];
  Object.assign(find(state, "V1"), {
    capacity: 4,
    blood: 4,
    disciplines: { ani: "superior" },
  });
  Object.assign(find(state, "W"), {
    capacity: 8,
    blood: 6,
    locked: false,
    disciplines: { dom: "basic" },
  });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Deep Song rulings", () => {
  it("ANK 20200702: Obedience ends the action before either the lock or combat", () => {
    const { state, engine } = deepSongGame(true);
    engine.choose("play:Deep Song:superior:V1:W:ds");
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Obedience:")));
    expect(find(state, "W").locked).toBe(false);
    const obedience = ids(engine).find((id) => id.startsWith("play:Obedience:basic"));
    if (!obedience) throw new Error("no basic Obedience");
    playAndPass(engine, obedience);
    advance(engine, () => engine.decision()?.window === "turn.minion");
    expect(combat(state)).toBeUndefined();
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "MinionLocked" && e.minion === "W")).toBe(false);
    expect(find(state, "W").locked).toBe(false);
    expect(find(state, "V1").locked).toBe(false); // basic Obedience unlocks the actor
  });

  it("ANK 20200702: without Obedience the simultaneous lock and combat both happen", () => {
    const { state, engine } = deepSongGame(false);
    engine.choose("play:Deep Song:superior:V1:W:ds");
    advance(engine, () => combat(state) !== undefined);
    expect(find(state, "W").locked).toBe(true);
    expect(combat(state)?.acting).toBe("W");
    expect(combat(state)?.opposing).toBe("V1");
  });

  it("ANK 20211022: Nar-Sheptha supersedes Deep Song and burning it restores Deep Song", () => {
    const { state, engine } = deepSongGame(false);
    seedHandAndLibrary(state, 1);
    find(state, "W").attached.push(narEntry());
    engine.choose("play:Deep Song:superior:V1:W:ds");
    advance(engine, () => combat(state) !== undefined);

    // Deep Song's base makes W acting; Nar-Sheptha is the later layer and
    // makes the physical rusher V1 acting instead (the ruling's exact case).
    expect(combat(state)?.roleBase?.acting).toBe("W");
    expect(combat(state)?.acting).toBe("V1");
    expect(combat(state)?.opposing).toBe("W");
    expect(handSizeOf(state, "Bob")).toBe(9);
    expect(state.seats[1]!.hand).toHaveLength(9);
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike");
    expect(engine.decision()?.seat).toBe("Alice");

    engine.burnPermanent("nar");
    answerHandSizeDown(engine, 2);
    expect(state.seats[1]!.hand).toHaveLength(7);
    expect(handSizeOf(state, "Bob")).toBe(7);
    // The underlying Deep Song did not burn: its inversion returns.
    expect(combat(state)?.acting).toBe("W");
    expect(combat(state)?.opposing).toBe("V1");
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike");
    expect(engine.decision()?.seat).toBe("Bob");
  });
});

function blockedCombatWithNar(psyche = false): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  seedHandAndLibrary(state, 0);
  seedHandAndLibrary(state, 1);
  if (psyche) state.seats[0]!.hand[0] = { id: "psy", name: "Psyche!" };
  Object.assign(find(state, "V1"), {
    blood: 6,
    ...(psyche ? { disciplines: { cel: "superior" } } : {}),
  });
  Object.assign(find(state, "M"), { blood: 6 });
  find(state, "V1").attached.push(narEntry());
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
  engine.choose("block:M");
  advance(engine, () => combat(state) !== undefined);
  return { state, engine };
}

describe("Nar-Sheptha (101264)", () => {
  it("is a 1-life unique wraith retainer requiring Banu Haqim and 1 pool", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "nar", name: "Nar-Sheptha" }];
    find(state, "V1").clan = "Ventrue";
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("play:Nar-Sheptha:"))).toBe(false);
    find(state, "V1").clan = "Banu Haqim";
    const play = ids(engine).find((id) => id.startsWith("play:Nar-Sheptha:"));
    if (!play) throw new Error("no Banu Haqim Nar-Sheptha option");
    engine.choose(play);
    advance(engine, () => find(state, "V1").attached.some((p) => p.card.id === "nar"));
    const entry = find(state, "V1").attached.find((p) => p.card.id === "nar")!;
    expect(state.seats[0]!.pool).toBe(9);
    expect(entry.life).toBe(1);
    expect(entry.tags).toContain("wraith");
    expect(testRegistry["Nar-Sheptha"]?.isUnique).toBe(true);
  });

  it("ANK 20211022: burning Nar-Sheptha restores the ordinary acting minion and hand size", () => {
    const { state, engine } = blockedCombatWithNar();
    expect(combat(state)?.roleBase?.acting).toBe("V1");
    expect(combat(state)?.acting).toBe("M");
    expect(combat(state)?.actingSeat).toBe("Bob");
    expect(combat(state)?.opposing).toBe("V1");
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(handSizeOf(state, "Bob")).toBe(7);
    expect(state.seats[0]!.hand).toHaveLength(9);
    expect(state.seats[1]!.hand).toHaveLength(7);
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike");
    expect(engine.decision()?.seat).toBe("Bob");

    // Save/load is quiescent: no extra swap and no second pair of draws.
    const restored = JSON.parse(JSON.stringify(state)) as GameState;
    const restoredEngine = new VtesEngine(restored, testRegistry);
    expect(combat(restored)?.acting).toBe("M");
    expect(restoredEngine.decision()?.seat).toBe("Bob");
    expect(restored.seats[0]!.hand).toHaveLength(9);

    engine.burnPermanent("nar");
    engine.decision(); // continuous effects reconcile at the settle boundary
    expect(combat(state)?.acting).toBe("V1");
    expect(combat(state)?.opposing).toBe("M");
    expect(handSizeOf(state, "Alice")).toBe(7);
    answerHandSizeDown(engine, 2);
    expect(state.seats[0]!.hand).toHaveLength(7);
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike");
    expect(engine.decision()?.seat).toBe("Alice");
  });

  it("LSJ 20030530: Psyche! ends the old hand bonus and applies it afresh in the new combat", () => {
    const { state, engine } = blockedCombatWithNar(true);
    const firstCombat = combat(state)!;
    expect(state.seats[0]!.hand).toHaveLength(9);
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Psyche!:superior")));
    const psyche = ids(engine).find((id) => id.startsWith("play:Psyche!:superior"));
    if (!psyche) throw new Error("no superior Psyche!");
    playAndPass(engine, psyche);

    // The first combat has ended before the follow-up starts. Its +2 lapses,
    // so Alice sheds the two extra cards (Psyche! itself was already replaced).
    answerHandSizeDown(engine, 1);
    expect(state.seats[0]!.hand).toHaveLength(8);
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(combat(state)).toBeUndefined();
    answerHandSizeDown(engine, 1);
    // The second answer lets the new combat start immediately: a fresh frame
    // and a fresh +2 draw are already visible when choose() returns.
    advance(engine, () => combat(state) !== undefined && combat(state) !== firstCombat);
    const secondCombat = combat(state)!;
    expect(secondCombat).not.toBe(firstCombat);
    expect(secondCombat.roleBase?.acting).toBe("V1");
    expect(secondCombat.acting).toBe("M");
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(state.seats[0]!.hand).toHaveLength(9);
  });
});

/** "The OPPOSING minion is considered the acting minion": the bearer's
 * opponent, so the roles move only when the bearer would have been acting. */
describe("Nar-Sheptha names the bearer's opponent, not the other role", () => {
  it("a bearer who blocks changes nothing: the blocked minion was acting anyway", () => {
    const state = threeSeatGame();
    seedHandAndLibrary(state, 1);
    find(state, "M").attached.push(narEntry());
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike");
    expect(combat(state)?.acting).toBe("V1");
    expect(engine.decision()?.seat).toBe("Alice");
    expect(state.seats[1]!.hand).toHaveLength(9); // the hand size is still hers

    engine.burnPermanent("nar");
    engine.decision();
    expect(combat(state)?.acting).toBe("V1");
    expect(handSizeOf(state, "Bob")).toBe(7);
  });

  it("a bearer who rushes with Deep Song leaves its target acting", () => {
    const { state, engine } = deepSongGame(false);
    seedHandAndLibrary(state, 0, 6);
    state.seats[0]!.hand.push({ id: "ds", name: "Deep Song" });
    find(state, "V1").attached.push(narEntry());
    engine.choose("play:Deep Song:superior:V1:W:ds");
    advance(engine, () => combat(state) !== undefined);
    expect(combat(state)?.acting).toBe("W");
    expect(combat(state)?.opposing).toBe("V1");
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(handSizeOf(state, "Bob")).toBe(7);
  });

  it("a rush's own credits stay with the rusher when the roles move", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "mis", name: "Make the Misere" }];
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { cel: "basic" } });
    find(state, "V1").attached.push(narEntry());
    find(state, "W").locked = true;
    const engine = new VtesEngine(state, testRegistry);
    const rush = ids(engine).find((id) => id.startsWith("play:Make the Misere:") && id.includes(":W:"));
    if (!rush) throw new Error(`no rush: ${ids(engine).join(" ")}`);
    engine.choose(rush);
    advance(engine, () => combat(state) !== undefined);
    expect(combat(state)?.acting).toBe("W");
    expect(combat(state)?.maneuverCredits).toEqual({ acting: 0, opposing: 1 });
  });

  it("the blocked minion is still the one who was blocked: Ghoul Escort, and the +2 ends with the cancelled combat", () => {
    const { state, engine } = blockedCombatWithNar();
    const bearer = find(state, "V1");
    bearer.attached.push({ ...attachment("ge", "Ghoul Escort", ["ghoul"]), life: 4 });
    advance(engine, () => ids(engine).includes("ability:Ghoul Escort:ge:escort"));
    expect(engine.decision()?.seat).toBe("Alice");
    expect(handSizeOf(state, "Alice")).toBe(9);
    engine.choose("ability:Ghoul Escort:ge:escort");
    expect(combat(state)).toBeUndefined();
    expect(bearer.locked).toBe(false);
    expect(find(state, "M").locked).toBe(true);
    expect(handSizeOf(state, "Alice")).toBe(7);
    answerHandSizeDown(engine, 2);
    expect(state.seats[0]!.hand).toHaveLength(7);
  });

  it("Clan Loyalty still unlocks and bars the BLOCKER's clan", () => {
    const { state, engine } = blockedCombatWithNar();
    find(state, "V1").clan = "Brujah";
    find(state, "M").clan = "Brujah";
    state.seats[0]!.hand[0] = { id: "cl", name: "Clan Loyalty" };
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Clan Loyalty:")));
    playAndPass(engine, ids(engine).find((id) => id.startsWith("play:Clan Loyalty:"))!);
    expect(combat(state)).toBeUndefined();
    expect(find(state, "M").locked).toBe(false);
    expect(find(state, "V1").locked).toBe(true); // the action goes on
  });

  it("burned while a step is under way, the answer still owed stays with the same minion", () => {
    const { state, engine } = blockedCombatWithNar();
    advance(engine, () => combat(state)?.step === "range");
    expect(engine.decision()?.seat).toBe("Bob"); // M is acting and answers first
    passive(engine);
    expect(engine.decision()?.seat).toBe("Alice");
    engine.burnPermanent("nar");
    answerHandSizeDown(engine, 2);
    expect(combat(state)?.acting).toBe("V1");
    expect(combat(state)?.step).toBe("range");
    expect(engine.decision()?.seat).toBe("Alice"); // not Bob a second time
  });
});

describe("the role exchange itself", () => {
  it("moves a one-sided table with its minion and leaves the queued NEXT combat alone", () => {
    const { state, engine } = blockedCombatWithNar();
    const cf = combat(state)!;
    cf.shotgun = { opposing: true }; // V1's
    cf.queuedFollowupCombat = { acting: "V1", opposing: "M", via: "psyche" };
    engine.burnPermanent("nar");
    engine.decision();
    expect(cf.acting).toBe("V1");
    expect(cf.shotgun).toEqual({ acting: true });
    expect(cf.queuedFollowupCombat).toEqual({ acting: "V1", opposing: "M", via: "psyche" });
  });
});

describe("FBI Special Affairs Division (100709) with Nar-Sheptha", () => {
  function allyBurns(bearer: "V1" | "A1" | null): GameState {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({
      ...attachment("fbi", "FBI Special Affairs Division"),
      statics: testRegistry["FBI Special Affairs Division"]!.permanentStatics!,
      counters: 0,
    });
    state.seats[1]!.minions.push(makeMinion("A1", "Bob", { kind: "ally", blood: 1, capacity: 1 }));
    if (bearer) find(state, bearer).attached.push(narEntry());
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    advance(engine, () => ids(engine).includes("block:A1"));
    engine.choose("block:A1");
    for (let i = 0; i < 120 && state.seats[1]!.minions.some((m) => m.id === "A1"); i++) {
      if (ids(engine).includes("strike:hand")) engine.choose("strike:hand");
      else passive(engine);
    }
    expect(state.seats[1]!.minions.some((m) => m.id === "A1")).toBe(false);
    return state;
  }
  const counters = (state: GameState): number =>
    state.seats[0]!.permanents.find((p) => p.card.id === "fbi")?.counters ?? 0;

  it("ANK 20180913-2: no trigger while the ally is considered the acting minion", () => {
    expect(counters(allyBurns("V1"))).toBe(0);
    expect(counters(allyBurns(null))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// The Labyrinth
// ---------------------------------------------------------------------------

describe("The Labyrinth (101070)", () => {
  it("is a 1-pool unique location and locks for a controlled Nosferatu's needed stealth", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "lab", name: "The Labyrinth" }];
    find(state, "V1").clan = "Ventrue";
    const engine = new VtesEngine(state, testRegistry);
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    // Rulebook, "Requirements for Playing Cards": a ready member is needed.
    expect(ids(engine).some((id) => id.startsWith("play:The Labyrinth:"))).toBe(false);
    find(state, "V1").clan = "Nosferatu";
    playAndPass(engine, "play:The Labyrinth:-:lab");
    expect(state.seats[0]!.pool).toBe(9);
    const lab = state.seats[0]!.permanents.find((p) => p.card.id === "lab")!;
    expect(lab.tags).toContain("location");
    expect(testRegistry["The Labyrinth"]?.isUnique).toBe(true);
    state.seats[0]!.hand.push({ id: "lab2", name: "The Labyrinth" });
    expect(ids(engine).some((id) => id.startsWith("play:The Labyrinth:"))).toBe(false);

    tf.phase = "minion";
    engine.choose("bleed:V1");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    advance(engine, () => ids(engine).includes("ability:The Labyrinth:lab:stealth"));
    engine.choose("ability:The Labyrinth:lab:stealth");
    expect(lab.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.source === "The Labyrinth" && e.delta === 1)).toBe(true);
  });

  it("offers no stealth to another clan or to a Nosferatu its controller does not control", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(attachment("lab", "The Labyrinth", ["location"]));
    find(state, "V1").clan = "Ventrue";
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    const seen: string[] = [];
    for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "blockAttempt"); i++) {
      seen.push(...ids(engine));
      passive(engine);
    }
    expect(seen.some((id) => id.startsWith("ability:The Labyrinth:"))).toBe(false);

    // Positive clan, wrong controller: Bob's W bleeds Carol while Alice holds
    // the Labyrinth. It is not a Nosferatu ALICE controls.
    const other = threeSeatGame();
    other.seats[0]!.permanents.push(attachment("lab", "The Labyrinth", ["location"]));
    find(other, "W").clan = "Nosferatu";
    const tf = other.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.seat = "Bob";
    const otherEngine = new VtesEngine(other, testRegistry);
    otherEngine.choose("bleed:W");
    advance(otherEngine, () => otherEngine.decision()?.seat === "Carol" && ids(otherEngine).includes("block:N"));
    otherEngine.choose("block:N");
    const otherSeen: string[] = [];
    for (let i = 0; i < 12 && other.frames.some((f) => f.kind === "blockAttempt"); i++) {
      otherSeen.push(...ids(otherEngine));
      passive(otherEngine);
    }
    expect(otherSeen.some((id) => id.startsWith("ability:The Labyrinth:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rebel
// ---------------------------------------------------------------------------

function failedBlockWithLostInCrowds(engine: VtesEngine, actor: string, cardId: string): void {
  engine.choose(`bleed:${actor}`);
  advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
  engine.choose("block:M");
  advance(engine, () => ids(engine).some((id) => id.startsWith("play:Lost in Crowds:")));
  const modifier = ids(engine).find((id) => id.startsWith("play:Lost in Crowds:"));
  if (!modifier) throw new Error("no Lost in Crowds");
  playAndPass(engine, modifier);
  advance(engine, () => engine.decision()?.window === "turn.minion");
  expect(engine.state.seats[1]!.ashHeap?.some((c) => c.id === cardId) ?? false).toBe(true);
}

describe("Rebel (101564)", () => {
  it("is a trifle archetype only on its controller's vampire and excludes a second archetype", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "reb", name: "Rebel" }];
    const engine = new VtesEngine(state, testRegistry);
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    const options = ids(engine);
    expect(options.some((id) => id.startsWith("play:Rebel:") && id.includes(":V1:"))).toBe(true);
    expect(options.some((id) => id.startsWith("play:Rebel:") && id.includes(":W:"))).toBe(false);
    const play = options.find((id) => id.startsWith("play:Rebel:"))!;
    playAndPass(engine, play);
    expect(state.seats[0]!.pool).toBe(10);
    expect(find(state, "V1").attached[0]?.tags).toContain("archetype");
    expect(tf.masterActionsLeft).toBe(1); // the trifle refund
    state.seats[0]!.hand.push({ id: "mon", name: "Monster" });
    expect(ids(engine).some((id) => id.startsWith("play:Monster:") && id.includes(":V1:"))).toBe(false);
  });

  it("pays once across two real blocks in one turn and resets for a later turn", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions.push(
      makeMinion("V2", "Alice", { title: "prince", disciplines: { obf: "basic" } }),
      makeMinion("V3", "Alice", { title: "prince", disciplines: { obf: "basic" } }),
    );
    Object.assign(find(state, "V1"), { title: "prince", disciplines: { obf: "basic" } });
    alice.hand = [
      { id: "lic1", name: "Lost in Crowds" },
      { id: "lic2", name: "Lost in Crowds" },
      { id: "lic3", name: "Lost in Crowds" },
    ];
    const blocker = find(state, "M");
    blocker.blood = 2;
    blocker.attached.push(attachment("reb", "Rebel", ["archetype"]));
    const engine = new VtesEngine(state, testRegistry);

    engine.choose("bleed:V1");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    expect(blocker.blood).toBe(3);
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Lost in Crowds:")));
    playAndPass(engine, ids(engine).find((id) => id.startsWith("play:Lost in Crowds:"))!);
    advance(engine, () => engine.decision()?.window === "turn.minion");

    engine.choose("bleed:V2");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    expect(blocker.blood).toBe(3); // the second declaration pays nothing
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Lost in Crowds:")));
    playAndPass(engine, ids(engine).find((id) => id.startsWith("play:Lost in Crowds:"))!);
    advance(engine, () => engine.decision()?.window === "turn.minion");

    engine.emit({ type: "TurnBegan", seat: "Alice", turnNumber: 2 });
    expect(blocker.attached[0]!.usedThisTurn).toBe(false);
    engine.choose("bleed:V3");
    advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
    engine.choose("block:M");
    expect(blocker.blood).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Slum Hunting Ground
// ---------------------------------------------------------------------------

describe("Slum Hunting Ground (101808)", () => {
  it("plays as a real hunting ground and feeds one ready controlled vampire once per turn", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "slum", name: "Slum Hunting Ground" }];
    find(state, "V1").clan = "Ventrue";
    find(state, "V1").blood = 2;
    const engine = new VtesEngine(state, testRegistry);
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    expect(ids(engine).some((id) => id.startsWith("play:Slum Hunting Ground:"))).toBe(false);
    find(state, "V1").clan = "Nosferatu"; // needed to PLAY it only
    playAndPass(engine, "play:Slum Hunting Ground:-:slum");
    expect(state.seats[0]!.pool).toBe(8);
    const slum = state.seats[0]!.permanents.find((p) => p.card.id === "slum")!;
    expect(slum.tags).toContain("location");
    expect(slum.tags).toContain("huntingGround");
    expect(testRegistry["Slum Hunting Ground"]?.isUnique).toBe(true);

    const locked = makeMinion("V2", "Alice", { blood: 1, locked: true, inTorpor: true });
    state.seats[0]!.minions.push(locked);
    state.seats[0]!.permanents.push(location("academic", "Academic Hunting Ground"));
    tf.phase = "unlock";
    tf.unlockDone = true;
    tf.edgeDone = true;
    tf.unlockAbilitiesDone = false;
    const options = ids(engine);
    expect(options).toContain("ability:Slum Hunting Ground:slum:gain:V1");
    expect(options).not.toContain("ability:Slum Hunting Ground:slum:gain:V2");
    engine.choose("ability:Slum Hunting Ground:slum:gain:V1");
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "V1").usedHuntingGroundThisTurn).toBe(true);
    const after = ids(engine);
    expect(after.some((id) => id.startsWith("ability:Slum Hunting Ground:slum:"))).toBe(false);
    expect(after).not.toContain("ability:Academic Hunting Ground:academic:gain:V1");
  });
});

// ---------------------------------------------------------------------------
// Vessel
// ---------------------------------------------------------------------------

function unlockPhase(state: GameState, seat: "Alice" | "Bob"): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.unlockDone = true;
  tf.edgeDone = true;
  tf.unlockAbilitiesDone = false;
  tf.unlockOthersDone = [];
}

describe("Vessel (102113)", () => {
  function masterPhase(bloodDoll: boolean): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "vessel", name: "Vessel" }];
    if (bloodDoll) find(state, "W").attached.push(attachment("bd", "Blood Doll"));
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is a 1-pool trifle for any vampire, and burning a Blood Doll is a choice", () => {
    const burn = masterPhase(true);
    expect(ids(burn.engine)).toContain("play:Vessel:-:V1:none:vessel"); // "can"
    expect(ids(burn.engine)).toContain("play:Vessel:-:W:none:vessel"); // another Methuselah's
    playAndPass(burn.engine, "play:Vessel:-:V1:bd:vessel");
    expect(find(burn.state, "V1").attached.map((p) => p.card.name)).toEqual(["Vessel"]);
    expect(find(burn.state, "W").attached).toHaveLength(0);
    expect(burn.state.seats[0]!.pool).toBe(9);
    const tf = burn.state.frames[0]!;
    expect(tf.kind === "turn" && tf.masterActionsLeft).toBe(1); // the trifle refund

    const keep = masterPhase(true);
    playAndPass(keep.engine, "play:Vessel:-:V1:none:vessel");
    expect(find(keep.state, "W").attached.map((p) => p.card.id)).toEqual(["bd"]);

    const none = masterPhase(false);
    const plays = ids(none.engine).filter((id) => id.startsWith("play:Vessel:"));
    expect(plays.length).toBeGreaterThan(0);
    expect(plays.every((id) => id.includes(":none:"))).toBe(true);
  });

  it("PIB 20150522: offers both blood-move directions while the vampire is in torpor", () => {
    const state = threeSeatGame();
    const vampire = find(state, "V1");
    vampire.inTorpor = true;
    vampire.blood = 2;
    vampire.attached.push(attachment("vessel", "Vessel"));
    unlockPhase(state, "Alice");
    const engine = new VtesEngine(state, testRegistry);
    const options = ids(engine);
    expect(options).toContain("ability:Vessel:vessel:toPool");
    expect(options).toContain("ability:Vessel:vessel:toVampire");
    engine.choose("ability:Vessel:vessel:toPool");
    expect(vampire.blood).toBe(1);
    expect(state.seats[0]!.pool).toBe(11);
  });

  it("ANK 20210309-3: the stolen vampire's controller, not Vessel's controller, chooses and moves the blood", () => {
    const state = threeSeatGame();
    const vampire = find(state, "W");
    vampire.blood = 2;
    const vessel = attachment("vessel", "Vessel");
    vessel.owner = "Alice";
    vessel.controller = "Alice";
    vampire.attached.push(vessel);
    unlockPhase(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toContain("ability:Vessel:vessel:toVampire");
    engine.choose("ability:Vessel:vessel:toVampire");
    expect(vampire.blood).toBe(3);
    expect(state.seats[1]!.pool).toBe(9);
    expect(state.seats[0]!.pool).toBe(10);
  });
});
