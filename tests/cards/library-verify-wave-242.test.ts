/**
 * Wave 242 — the Hecata priority deck. Official card text and the named
 * rulings are the oracle; existing handlers and tests are not.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import {
  actualDisciplinesOf,
  canCommitDiablerie,
  currentStealth,
  disciplinesOf,
  VtesEngine,
} from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Mode = "basic" | "superior";
type Card = { id: string; name: string };

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const maybeFind = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
const seatOf = (state: GameState, id: string): GameState["seats"][number] => {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame | undefined => {
  const frame = state.frames.find((f) => f.kind === "action");
  return frame?.kind === "action" ? frame : undefined;
};

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const option = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0];
  if (!option) throw new Error("no legal choice");
  engine.choose(option.id);
}

function drive(engine: VtesEngine, predicate: () => boolean, limit = 160): void {
  for (let i = 0; i < limit && !predicate(); i++) passive(engine);
  expect(predicate()).toBe(true);
}

function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    passive(engine);
  }
  return false;
}

function settleCard(engine: VtesEngine, state: GameState, limit = 20): void {
  for (let i = 0; i < limit && state.frames.some((f) => f.kind === "cardPlay"); i++) passive(engine);
  expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(false);
}

function playAndSettle(engine: VtesEngine, state: GameState, prefix: string): void {
  expect(walkTo(engine, prefix), `offered ${prefix}; got ${ids(engine).join(", ")}`).toBe(true);
  const option = engine.decision()!.options.find((o) => o.id.startsWith(prefix))!;
  engine.choose(option.id);
  settleCard(engine, state);
}

function permanent(id: string, name: string, counters = 0): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? [name],
    counters,
  };
}

function ally(
  state: GameState,
  seat: string,
  id: string,
  name: string,
  mode: Mode | null = null,
  over: Partial<MinionState> = {},
): MinionState {
  const stats = testRegistry[name]!.allyEntry!(mode);
  const self: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const minion = makeAlly(id, seat, stats.life, {
    name,
    strength: stats.strength,
    bleedAmount: stats.bleed,
    disciplines: { ...(stats.disciplines ?? {}) },
    attached: [self],
    ...over,
  });
  seatOf(state, seat).minions.push(minion);
  return minion;
}

function atUnlock(state: GameState, seat: string): VtesEngine {
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn frame");
  turn.seat = seat;
  turn.phase = "unlock";
  turn.unlockDone = false;
  turn.unlockAbilitiesDone = false;
  return new VtesEngine(state, testRegistry);
}

function blockGame(card: Card, disciplines: Record<string, Mode>) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 4 });
  state.seats[0]!.hand.push(card);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}

// ---------------------------------------------------------------------------
// Stygian Shroud / Where the Veil Thins
// ---------------------------------------------------------------------------

describe("Stygian Shroud (102282)", () => {
  it("printed [obl]: lowers the current blocker's intercept without burning blood", () => {
    const { state, engine } = blockGame({ id: "ss", name: "Stygian Shroud" }, { obl: "basic" });
    find(state, "M").attached.push({
      card: { id: "scope", name: "Scope" }, locked: false, usedThisPhase: false,
      statics: { intercept: 2 }, tags: [],
    });
    playAndSettle(engine, state, "play:Stygian Shroud:basic");
    expect(state.eventLog.some((e) =>
      e.type === "InterceptModified" && e.minion === "M" && e.delta === -1)).toBe(true);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("ANK 20210226: the superior burn is mandatory, unreduced, and unplayable when unaffordable", () => {
    const paid = blockGame({ id: "ss", name: "Stygian Shroud" }, { obl: "superior" });
    find(paid.state, "V1").blood = 1;
    action(paid.state)!.playCostMods = [{ amount: -1, pays: "blood", cardTypes: ["actionModifier"] }];
    playAndSettle(paid.engine, paid.state, "play:Stygian Shroud:superior");
    expect(find(paid.state, "V1").blood).toBe(0);

    const unpaid = blockGame({ id: "ss", name: "Stygian Shroud" }, { obl: "superior" });
    find(unpaid.state, "V1").blood = 0;
    expect(ids(unpaid.engine).some((id) => id.startsWith("play:Stygian Shroud:superior"))).toBe(false);
  });

  it("printed [OBL]: that minion cannot retry, but another minion of the same Methuselah can", () => {
    const { state, engine } = blockGame({ id: "ss", name: "Stygian Shroud" }, { obl: "superior" });
    playAndSettle(engine, state, "play:Stygian Shroud:superior");
    drive(engine, () => !state.frames.some((f) => f.kind === "blockAttempt"));
    expect(walkTo(engine, "block:")).toBe(true);
    expect(ids(engine)).toContain("block:W");
    expect(ids(engine)).not.toContain("block:M");
    expect(find(state, "M").locked).toBe(false);
  });
});

describe("Where the Veil Thins (102285)", () => {
  function taxedAttempt() {
    const game = blockGame({ id: "veil", name: "Where the Veil Thins" }, { obl: "superior" });
    find(game.state, "M").blood = 3;
    expect(ids(game.engine)).not.toContain("cancelblock:M");
    playAndSettle(game.engine, game.state, "play:Where the Veil Thins:superior");
    return game;
  }

  it("LSJ 20031121-2: a blocker may resign a newly taxed attempt and pay no blood", () => {
    const { state, engine } = taxedAttempt();
    expect(walkTo(engine, "cancelblock:M")).toBe(true);
    expect(find(state, "M").blood).toBe(3);
    engine.choose("cancelblock:M");
    drive(engine, () => !state.frames.some((f) => f.kind === "blockAttempt"));
    expect(find(state, "M").blood).toBe(3);
    expect(state.eventLog.some((e) => e.type === "BlockAttemptCancelled" && e.blocker === "M")).toBe(true);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("LSJ 20031121-2 (continuing): only the newly imposed toll is charged", () => {
    const { state, engine } = taxedAttempt();
    drive(engine, () => !state.frames.some((f) => f.kind === "blockAttempt"));
    expect(find(state, "M").blood).toBe(2);
    expect(state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Aggressive Corpse
// ---------------------------------------------------------------------------

describe("Aggressive Corpse (102286)", () => {
  it("printed recruit: a Hecata-only zombie with 3 life, 2 strength and 0 bleed", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 5;
    state.seats[0]!.hand.push({ id: "ac", name: "Aggressive Corpse" });
    state.seats[0]!.minions.push(makeMinion("HEC", "Alice", { clan: "Hecata", blood: 5 }));
    const options = ids(new VtesEngine(state, testRegistry)).filter((id) => id.startsWith("play:Aggressive Corpse"));
    expect(options.some((id) => id.includes(":HEC:"))).toBe(true);
    expect(options.some((id) => id.includes(":V1:"))).toBe(false);
    const stats = testRegistry["Aggressive Corpse"]!.allyEntry!(null);
    expect(stats).toMatchObject({ life: 3, strength: 2, bleed: 0 });
    expect(stats.tags).toContain("zombie");
  });

  function expectDodgePlayedButIneffective(): void {
    const state = threeSeatGame();
    ally(state, "Alice", "AC", "Aggressive Corpse");
    Object.assign(find(state, "W"), { blood: 4, disciplines: { pro: "basic" } });
    state.seats[1]!.hand.push({ id: "fm", name: "Form of Mist" });
    const engine = new VtesEngine(state, testRegistry);
    expect(walkTo(engine, "act:Aggressive Corpse")).toBe(true);
    const rush = ids(engine).find((id) => id.startsWith("act:Aggressive Corpse") && id.endsWith(":W"))!;
    engine.choose(rush);
    playAndSettle(engine, state, "play:Form of Mist:basic");
    const combat = state.frames.find((f) => f.kind === "combat");
    expect(combat?.kind === "combat" && combat.strikes.opposing?.dodge === true).toBe(true);
    drive(engine, () => !state.frames.some((f) => f.kind === "combat"));
    expect(find(state, "W").blood).toBe(2); // two strength lands through the played dodge
  }

  it("LSJ 20030902-2: the opponent may dodge, but the dodge has no effect", () => {
    expectDodgePlayedButIneffective();
  });

  it("LSJ 20060808-1: undodgeable does not remove the dodge from legal options", () => {
    expectDodgePlayedButIneffective();
  });
});

// ---------------------------------------------------------------------------
// Consign to Oblivion
// ---------------------------------------------------------------------------

describe("Consign to Oblivion (102288)", () => {
  function announced() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { obl: "superior", dom: "superior" }, blood: 5,
    });
    state.seats[0]!.hand = [
      { id: "cto", name: "Consign to Oblivion" },
      { id: "cond", name: "Conditioning" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    drive(engine, () => action(state) !== undefined && !state.frames.some((f) => f.kind === "cardPlay"));
    return { state, engine };
  }

  it("ANK 20190425: it must precede an ordinary action modifier", () => {
    const control = announced();
    playAndSettle(control.engine, control.state, "play:Consign to Oblivion:basic");
    expect(find(control.state, "V1").blood).toBe(4); // printed one-blood card cost
    expect(walkTo(control.engine, "play:Conditioning:superior")).toBe(true);

    const closed = announced();
    playAndSettle(closed.engine, closed.state, "play:Conditioning:superior");
    let offered = false;
    for (let i = 0; i < 10 && engineDecision(closed.engine); i++) {
      offered ||= ids(closed.engine).some((id) => id.startsWith("play:Consign to Oblivion"));
      passive(closed.engine);
    }
    expect(offered).toBe(false);
  });

  it("ANK 20181208: the action card is replaced before this modifier is offered", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { dom: "basic", obl: "basic" }, blood: 5, capacity: 10,
    });
    state.seats[0]!.hand = [
      { id: "act", name: "Govern the Unaligned" },
      { id: "cto", name: "Consign to Oblivion" },
    ];
    state.seats[0]!.library = [{ id: "replacement", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Govern the Unaligned:basic:V1:act");
    expect(walkTo(engine, "play:Consign to Oblivion:basic")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "replacement")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "act")).toBe(false);
  });

  function reactionGame(mode: Mode) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obl: "superior" }, blood: 4 });
    Object.assign(find(state, "M"), { disciplines: { aus: "superior" }, blood: 3 });
    state.seats[0]!.hand = [{ id: "cto", name: "Consign to Oblivion" }];
    state.seats[1]!.hand = [{ id: "tc", name: "Telepathic Counter" }];
    state.seats[1]!.library = [{ id: "lib1", name: "Soak" }, { id: "lib2", name: "Soak" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    playAndSettle(engine, state, `play:Consign to Oblivion:${mode}`);
    engine.choose("pass");
    playAndSettle(engine, state, "play:Telepathic Counter:superior");
    return { state, engine };
  }

  it("printed [obl]: the reaction is replaced normally, unlike at superior", () => {
    const { state } = reactionGame("basic");
    expect(state.seats[1]!.hand.some((c) => c.id === "lib1")).toBe(true);
  });

  it("printed [OBL]: the held reaction replacement arrives when the action ends", () => {
    const { state, engine } = reactionGame("superior");
    expect(state.seats[1]!.hand).toHaveLength(0);
    drive(engine, () => action(state) === undefined);
    expect(state.seats[1]!.hand.some((c) => c.id === "lib1")).toBe(true);
  });
});

function engineDecision(engine: VtesEngine): boolean {
  return engine.decision() !== undefined;
}

// ---------------------------------------------------------------------------
// The Gate of Acheron / Pit of Contemplation
// ---------------------------------------------------------------------------

describe("The Gate of Acheron (102290) and Pit of Contemplation (102291)", () => {
  it("printed Gate toll: a burnt vampire is not a library card alternative", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(permanent("gate", "The Gate of Acheron", 1));
    seatOf(state, "Bob").ashHeap = [{ id: "burnt", name: "Burnt Vampire", crypt: true }];
    const options = ids(atUnlock(state, "Bob")).filter((id) => id.includes(":unlockToll:"));
    expect(options.some((id) => id.endsWith(":pool"))).toBe(true);
    expect(options.some((id) => id.endsWith(":ash"))).toBe(false);
  });

  it("printed Ⓓ burns: vampires may burn either card, allies may not", () => {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    seatOf(state, "Alice").permanents.push(
      permanent("gate", "The Gate of Acheron", 1),
      permanent("pit", "Pit of Contemplation", 3),
    );
    state.seats[1]!.minions.push(makeAlly("ALLY", "Bob", 2));
    const options = ids(new VtesEngine(state, testRegistry));
    expect(options).toContain("act:The Gate of Acheron:gate:burn:W");
    expect(options).toContain("act:Pit of Contemplation:pit:burn:W");
    expect(options).not.toContain("act:The Gate of Acheron:gate:burn:ALLY");
    expect(options).not.toContain("act:Pit of Contemplation:pit:burn:ALLY");
  });

  it("printed Pit: 'Unique.' is not 'Unique location.'", () => {
    expect(testRegistry["Pit of Contemplation"]!.permanentTags).not.toContain("location");
  });

  it("printed Pit: capacity must be strictly less than X, with a smaller positive control", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(permanent("pit", "Pit of Contemplation", 4));
    find(state, "W").capacity = 4;
    find(state, "M").capacity = 3;
    const options = ids(atUnlock(state, "Alice"));
    expect(options).not.toContain("ability:Pit of Contemplation:pit:W");
    expect(options).toContain("ability:Pit of Contemplation:pit:M");
  });
});

// ---------------------------------------------------------------------------
// Shroud of Decay
// ---------------------------------------------------------------------------

describe("Shroud of Decay (102295)", () => {
  it("LSJ 20090710: the actor chooses seven cards; the ash heap has no order", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obl: "superior" }, blood: 4 });
    state.seats[0]!.hand.push({ id: "shroud", name: "Shroud of Decay" });
    seatOf(state, "Bob").ashHeap = Array.from({ length: 8 }, (_, i) => ({
      id: `b${i}`, name: `Card ${i}`,
    }));
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Shroud of Decay:superior"))!;
    engine.choose(play);
    expect(walkTo(engine, "choice:Shroud of Decay:shroud:removeAshHeap:")).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine).filter((id) => id.includes(":removeAshHeap:"))).toHaveLength(8);

    engine.choose("choice:Shroud of Decay:shroud:removeAshHeap:b7"); // last-listed first
    expect(seatOf(state, "Bob").ashHeap!.some((c) => c.id === "b7")).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(10);
    for (const pick of ["b1", "b2", "b3", "b4", "b5", "b6"]) {
      expect(walkTo(engine, `choice:Shroud of Decay:shroud:removeAshHeap:${pick}`)).toBe(true);
      engine.choose(`choice:Shroud of Decay:shroud:removeAshHeap:${pick}`);
    }
    expect(seatOf(state, "Bob").ashHeap!.map((c) => c.id)).toEqual(["b0"]);
    expect(seatOf(state, "Bob").pool).toBe(7);
  });

  it("printed [obl]: a bleed reduced to zero discards nothing", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obl: "basic" }, blood: 4 });
    state.seats[0]!.hand.push({ id: "shroud", name: "Shroud of Decay" });
    seatOf(state, "Bob").hand = [
      { id: "b1", name: "Conditioning" },
      { id: "b2", name: "Govern the Unaligned" },
      { id: "b3", name: "Deflection" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Shroud of Decay:basic"))!);
    drive(engine, () => action(state) !== undefined && !state.frames.some((f) => f.kind === "cardPlay"));
    const af = action(state)!;
    state.eventLog.push({
      type: "BleedAmountModified", actionId: af.actionId, delta: -2, source: "zero control", limited: false,
    });
    let discardOffered = false;
    for (let i = 0; i < 100 && action(state); i++) {
      discardOffered ||= ids(engine).some((id) => id.includes(":targetDiscard:"));
      passive(engine);
    }
    expect(discardOffered).toBe(false);
    expect(seatOf(state, "Bob").hand).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// Screamer
// ---------------------------------------------------------------------------

describe("Screamer (102292)", () => {
  function rushAtAlly(extra: Card[] = [], disciplines: Record<string, Mode> = { cel: "basic", tha: "basic" }) {
    const state = threeSeatGame();
    ally(state, "Bob", "scr", "Screamer");
    ally(state, "Bob", "vic", "Fiorella, Empty One");
    Object.assign(find(state, "V1"), { disciplines, blood: 6 });
    state.seats[0]!.hand.push({ id: "hm", name: "Hunter's Mark" }, ...extra);
    const engine = new VtesEngine(state, testRegistry);
    playAndSettle(engine, state, "play:Hunter's Mark:basic:V1:vic");
    return { state, engine };
  }

  it("LSJ 20081105: the acting player gets the first as-announced opportunity", () => {
    const { state, engine } = rushAtAlly([{ id: "cto", name: "Consign to Oblivion" }], {
      cel: "basic", tha: "basic", obl: "basic",
    });
    drive(engine, () => action(state)?.step === "A");
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine).some((id) => id.startsWith("play:Consign to Oblivion:basic"))).toBe(true);
    engine.choose("pass");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(ids(engine)).toContain("ability:Screamer:scr:failaction");
  });

  it("ANK 20190425: an ordinary modifier closes Screamer's fail-as-announced window", () => {
    const { state, engine } = rushAtAlly([{ id: "veil", name: "Where the Veil Thins" }], {
      cel: "basic", tha: "basic", obl: "superior",
    });
    playAndSettle(engine, state, "play:Where the Veil Thins:superior");
    expect(walkTo(engine, "ability:Screamer:scr:failaction", 12)).toBe(false);
  });

  function failedRush(extra: Card[] = [], disciplines: Record<string, Mode> = { cel: "basic", tha: "basic" }) {
    const game = rushAtAlly(extra, disciplines);
    expect(walkTo(game.engine, "ability:Screamer:scr:failaction")).toBe(true);
    game.engine.choose("ability:Screamer:scr:failaction");
    drive(game.engine, () => game.state.eventLog.some((e) => e.type === "ActionResolved"));
    return game;
  }

  function expectZephyrAfterFailure(): void {
    const { state, engine } = failedRush([{ id: "z", name: "Zephyr" }], {
      cel: "superior", tha: "basic",
    });
    playAndSettle(engine, state, "play:Zephyr:superior");
    expect(find(state, "V1").locked).toBe(false);
  }

  it("ANK 20221205: after-resolution modifiers still work after Screamer fails the action", () => {
    expectZephyrAfterFailure();
  });
  it("ANK 20220118: after-resolution modifiers still work after Screamer fails the action", () => {
    expectZephyrAfterFailure();
  });
  it("RTR 20180719: after-resolution modifiers still work after Screamer fails the action", () => {
    expectZephyrAfterFailure();
  });
  it("LSJ 20041022: after-resolution modifiers still work after Screamer fails the action", () => {
    expectZephyrAfterFailure();
  });

  function expectNRA(): void {
    const { state, engine } = failedRush([{ id: "hm2", name: "Hunter's Mark" }]);
    drive(engine, () => action(state) === undefined);
    find(state, "V1").locked = false; // isolate NRA from the announcement lock
    expect(ids(engine).some((id) => id.startsWith("play:Hunter's Mark"))).toBe(false);
    expect(ids(engine)).toContain("bleed:V1"); // a different action remains legal
  }

  it("ANK 20211015: a failed action still consumes its NRA opportunity", () => {
    expectNRA();
  });
  it("RTR 20180719: a failed action still consumes its NRA opportunity", () => {
    expectNRA();
  });

  it("LSJ 20070219: a failed action was not blocked and offers no superior Freak Drive", () => {
    const { state, engine } = failedRush([{ id: "fd", name: "Freak Drive" }], {
      cel: "basic", tha: "basic", for: "superior",
    });
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(ids(engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(false);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("printed stealth burn: a neighbour's acting minion gets -1 stealth and Screamer burns", () => {
    const state = threeSeatGame();
    ally(state, "Alice", "scr", "Screamer");
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:W");
    const af = action(state)!;
    state.eventLog.push({ type: "StealthModified", actionId: af.actionId, delta: 1, source: "control" });
    expect(walkTo(engine, "block:N")).toBe(true);
    engine.choose("block:N");
    expect(walkTo(engine, "ability:Screamer:scr:stealthpenalty")).toBe(true);
    engine.choose("ability:Screamer:scr:stealthpenalty");
    expect(maybeFind(state, "scr")).toBeUndefined();
    expect(currentStealth(state, af.actionId)).toBe(0);
    drive(engine, () => state.frames.some((f) => f.kind === "combat"));
  });

  it("printed stealth burn: never targets its controller's own acting minion", () => {
    const state = threeSeatGame();
    ally(state, "Alice", "scr", "Screamer");
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const af = action(state)!;
    state.eventLog.push({ type: "StealthModified", actionId: af.actionId, delta: 1, source: "control" });
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    let impulses = 0;
    for (let i = 0; i < 8 && state.frames.some((f) => f.kind === "blockAttempt"); i++) {
      impulses++;
      expect(ids(engine)).not.toContain("ability:Screamer:scr:stealthpenalty");
      passive(engine);
    }
    expect(impulses).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Spectral Servitor
// ---------------------------------------------------------------------------

describe("Spectral Servitor (102296)", () => {
  function servitor(state: GameState, life = 1, mode: Mode = "basic", seat = "Alice"): MinionState {
    return ally(state, seat, "ss", "Spectral Servitor", mode, { blood: life, capacity: Math.max(1, life) });
  }

  function resolveRecruit(engine: VtesEngine, state: GameState, cardId: string, name = "Spectral Servitor"): void {
    expect(walkTo(engine, `play:${name}:basic:V1:${cardId}`)).toBe(true);
    engine.choose(`play:${name}:basic:V1:${cardId}`);
    drive(engine, () => !state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
  }

  it("printed [obl]: acts immediately; only the first successful recruit unlocks the recruiter", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obl: "basic" }, blood: 5, clan: "Hecata" });
    state.seats[0]!.hand.push({ id: "ss1", name: "Spectral Servitor" });
    const engine = new VtesEngine(state, testRegistry);
    resolveRecruit(engine, state, "ss1");
    expect(find(state, "V1").locked).toBe(false);
    expect(ids(engine)).toContain("bleed:ss1");
    expect(find(state, "ss1")).toMatchObject({ strength: 1, bleedAmount: 1, blood: 1 });
  });

  it("printed [obl]: a later successful recruit-ally action does not unlock the recruiter again", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obl: "basic" }, blood: 5 });
    // The derived query deliberately reads the event log. Seed an earlier,
    // successful recruit this turn rather than driving around NRA's option
    // gate; the actual Spectral Servitor recruit below is the SECOND one.
    state.eventLog.push(
      {
        type: "ActionAnnounced", actionId: "prior-ally", actionKind: "cardEffect", acting: "V1",
        seat: "Alice", target: null, directed: false, cardName: "Screamer", cardTypes: ["ally"],
      },
      { type: "ActionResolved", actionId: "prior-ally", success: true },
    );
    state.seats[0]!.hand.push({ id: "ss2", name: "Spectral Servitor" });
    const engine = new VtesEngine(state, testRegistry);
    resolveRecruit(engine, state, "ss2");
    expect(find(state, "V1").locked).toBe(true);
  });

  function modifierGame(life: number) {
    const state = threeSeatGame();
    servitor(state, life);
    state.seats[0]!.hand.push({ id: "pts", name: "Consign to Oblivion" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ss");
    return { state, engine };
  }

  it("ANK 20180111: the grant meets only basic Oblivion, never superior", () => {
    const { state, engine } = modifierGame(2);
    expect(walkTo(engine, "play:Consign to Oblivion:basic")).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Consign to Oblivion:superior"))).toBe(false);
    playAndSettle(engine, state, "play:Consign to Oblivion:basic");
    drive(engine, () => action(state) === undefined);
    expect(maybeFind(state, "ss")).toBeDefined();
    expect(seatOf(state, "Bob").pool).toBe(9);
  });

  it("ANK 20180928-1: last life on an action modifier fails the action", () => {
    const { state, engine } = modifierGame(1);
    playAndSettle(engine, state, "play:Consign to Oblivion:basic");
    expect(maybeFind(state, "ss")).toBeUndefined();
    drive(engine, () => action(state) === undefined);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });

  it("ANK 20180928-1: last life on a strike ends combat before strike resolution", () => {
    const state = threeSeatGame();
    servitor(state, 2);
    Object.assign(find(state, "M"), { blood: 4 });
    state.seats[0]!.hand.push({ id: "touch", name: "Touch of Oblivion" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ss");
    for (let i = 0; i < 30 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const block = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:M") : undefined;
      engine.choose((block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    playAndSettle(engine, state, "play:Touch of Oblivion:basic");
    expect(maybeFind(state, "ss")).toBeUndefined();
    drive(engine, () => !state.frames.some((f) => f.kind === "combat"));
    expect(find(state, "M").blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.source === "ss")).toBe(false);
  });

  it("LSJ 19980303: play-as permission is not actual Oblivion and gives no Veil exemption", () => {
    const state = threeSeatGame();
    const ss = servitor(state, 1, "basic", "Bob");
    expect(disciplinesOf(ss).obl).toBe("basic");
    expect(actualDisciplinesOf(ss).obl).toBeUndefined();
    Object.assign(find(state, "V1"), { disciplines: { obl: "superior" }, blood: 4 });
    state.seats[0]!.hand.push({ id: "veil", name: "Where the Veil Thins" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    playAndSettle(engine, state, "play:Where the Veil Thins:superior");
    expect(walkTo(engine, "block:")).toBe(true);
    expect(ids(engine)).toContain("block:M"); // positive control: a vampire may pay the toll
    expect(ids(engine)).not.toContain("block:ss"); // an ally cannot burn blood and has no actual [obl]
  });

  function expectNoDiablerie(): void {
    const state = threeSeatGame();
    const ss = servitor(state, 1);
    expect(canCommitDiablerie(state, ss)).toBe(false);
    expect(canCommitDiablerie(state, find(state, "V1"))).toBe(true);
  }

  it("RTR 19970630: an ally cannot commit diablerie by card", () => {
    expectNoDiablerie();
  });
  it("LSJ 20080717: an ally cannot commit diablerie by card", () => {
    expectNoDiablerie();
  });

  it("LSJ 20020503: the ally is independent when playing cards as a vampire", () => {
    const state = threeSeatGame();
    expect(meetsRequirements(servitor(state), { requiresSect: ["independent"] } as CardSpec)).toBe(true);
  });
  it("LSJ 20060126: the ally is not Camarilla, Sabbat or Anarch", () => {
    const state = threeSeatGame();
    const ss = servitor(state);
    for (const sect of ["camarilla", "sabbat", "anarch"]) {
      expect(meetsRequirements(ss, { requiresSect: [sect] } as CardSpec)).toBe(false);
    }
  });

  function expectNoOffTurnAction(): void {
    const state = threeSeatGame();
    servitor(state);
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    expect(ids(new VtesEngine(state, testRegistry))).not.toContain("bleed:ss");
    if (turn.kind === "turn") turn.seat = "Alice";
    expect(ids(new VtesEngine(state, testRegistry))).toContain("bleed:ss");
  }

  it("ANK 20200930: acting when recruited grants no action on an opponent's turn", () => {
    expectNoOffTurnAction();
  });
  it("ANK 20200813-3: acting when recruited grants no action on an opponent's turn", () => {
    expectNoOffTurnAction();
  });

  it("printed [OBL]: declining the pool payment still burns the ally at unlock", () => {
    const state = threeSeatGame();
    servitor(state, 1, "superior");
    const engine = atUnlock(state, "Alice");
    expect(walkTo(engine, "choice:Spectral Servitor:ss:unlockUpkeep:burn", 12)).toBe(true);
    engine.choose("choice:Spectral Servitor:ss:unlockUpkeep:burn");
    expect(maybeFind(state, "ss")).toBeUndefined();
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  // LSJ 20060409: not applicable — the aggravated-self-damage line names cards such as
  // Burst of Sunlight; the raw Oblivion set and self-damage handlers contain no eligible
  // basic-Oblivion non-action card with that self-effect. Generic ally behaviour is in wave 194.
  // LSJ 20060409: not applicable — the send-to-torpor line names Reform Body; Spectral
  // Servitor cannot play that action card, and no eligible non-action card sends it to torpor.
  // LSJ 20080512: not applicable — paying for an ACTION with the last life cannot arise from
  // this printed grant: its exact sentence limits the permission to NON-ACTION cards.
  // LSJ 20011217: not applicable — the raw Oblivion Discipline arrays contain only single
  // requirements or alternative [obl]/[tha]/[dom] cards, not a simultaneous multi-requirement.
  // LSJ 20090508: not applicable — same checked raw set: no simultaneous multi-Discipline
  // Oblivion card exists for this grant to satisfy once or twice.
  // LSJ 20020218: not applicable — several similar effects cannot combine on this ally; its
  // grant is self-only. The positive basic/negative superior option assertions are above.
  // LSJ 20080205-2: not applicable — associated-card Discipline requirements (Pack Alpha →
  // Raven Spy) do not exist; Spectral Servitor has no associated employed/played card.
  // LSJ 20060417: not applicable — same associated-card ruling, with no such card here.
});
