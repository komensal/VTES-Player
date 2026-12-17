/**
 * Wave 313 — Forced Awakening, Rat's Warning and Melange.
 * Expectations come from the printed cards and every direct/group ruling
 * printed by rules:lookup. In particular, a not-block penalty remembers only
 * blocks made AFTER that effect was used, even if Form of Mist later continues
 * the action as unblocked [LSJ 20070417] [ANK 20230319].
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function maybe(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
}

function seat(state: GameState, id: string) {
  const found = state.seats.find((s) => s.id === id);
  if (!found) throw new Error(`no seat ${id}`);
  return found;
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const prefix = (text: string) => (option: Option): boolean => option.id.startsWith(text);

function action(state: GameState): ActionFrame {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
}

function combat(state: GameState): CombatFrame {
  const frame = state.frames.find((f) => f.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat frame");
  return frame;
}

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 400,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice = prefer(dp) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

function reach(
  engine: VtesEngine,
  predicate: (option: Option) => boolean,
  onStep: (dp: DecisionPoint) => void = () => {},
): Option {
  let found: Option | undefined;
  until(engine, (dp) => {
    onStep(dp);
    found = dp.options.find(predicate);
    return found !== undefined;
  });
  return found!;
}

function resolveCard(engine: VtesEngine, state: GameState, option: Option): void {
  if (option.kind !== "playCard") throw new Error(`not a card: ${option.id}`);
  engine.choose(option.id);
  until(engine, () => state.eventLog.some((event) =>
    event.type === "CardResolved" && event.cardId === option.card));
}

function playResolved(engine: VtesEngine, state: GameState, text: string): Option {
  const option = reach(engine, prefix(text));
  resolveCard(engine, state, option);
  return option;
}

function toTurn(engine: VtesEngine, state: GameState): void {
  until(engine, (dp) => dp.window === "turn.minion" &&
    !state.frames.some((frame) => frame.kind === "action" || frame.kind === "combat" || frame.kind === "referendum"));
}

function bloodBurns(state: GameState, minion: string): number[] {
  return state.eventLog.filter((event) => event.type === "BloodBurned" && event.minion === minion)
    .map((event) => event.type === "BloodBurned" ? event.amount : 0);
}

// ---------------------------------------------------------------------------
// Forced Awakening (100760)
// ---------------------------------------------------------------------------

function forcedGame(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 5,
    strength: 0,
    disciplines: { dom: "basic", pro: "superior", cel: "basic" },
  });
  Object.assign(find(state, "W"), { blood: 4, strength: 0, locked: true, disciplines: {} });
  Object.assign(find(state, "M"), { blood: 4, strength: 0 });
  seat(state, "Alice").hand = [];
  seat(state, "Bob").hand = [{ id: "fa", name: "Forced Awakening" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

function forcedThenFormOfMist(t: T): void {
  playResolved(t.engine, t.state, "play:Form of Mist:superior:V1");
  until(t.engine, () => action(t.state).step === "A" && action(t.state).blockedBy === null);
}

describe("Forced Awakening (100760)", () => {
  it("printed: only a locked VAMPIRE may play it (unlocked vampire and locked ally are negative controls)", () => {
    const unlocked = forcedGame((state) => { find(state, "W").locked = false; });
    let offered = false;
    for (let i = 0; i < 100 && unlocked.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = unlocked.engine.decision()!;
      offered ||= dp.options.some(prefix("play:Forced Awakening"));
      unlocked.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(seat(unlocked.state, "Bob").pool).toBe(9); // the bleed really happened

    const ally = forcedGame((state) => {
      seat(state, "Bob").minions.push(makeAlly("AL", "Bob", 2, { locked: true }));
    });
    expect(reach(ally.engine, prefix("play:Forced Awakening:basic:W")).kind).toBe("playCard");
    expect(ids(ally.engine).some((id) => id.startsWith("play:Forced Awakening:basic:AL"))).toBe(false);

    const locked = forcedGame();
    expect(reach(locked.engine, prefix("play:Forced Awakening:basic:W")).kind).toBe("playCard");
  });

  it("TOM 19951129: the woken vampire may decline the block and later reactions; wake expires after the action", () => {
    const t = forcedGame();
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    expect(find(t.state, "W")).toMatchObject({ locked: true, awake: true });
    expect(reach(t.engine, prefix("block:W")).id).toBe("block:W"); // an option, not an obligation
    toTurn(t.engine, t.state);
    expect(t.state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "W")).toBe(false);
    expect(bloodBurns(t.state, "W")).toEqual([1]);
    expect(find(t.state, "W")).toMatchObject({ locked: true, awake: false, blood: 3 });
  });

  it("LSJ 19990421: after declining, a reaction can be paid for before the one-blood resolution penalty", () => {
    const t = forcedGame((state) => {
      find(state, "W").disciplines = { aus: "superior" };
      seat(state, "Bob").hand.push({ id: "tm", name: "Telepathic Misdirection" });
    });
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    let declined = false;
    const tm = reach(t.engine, prefix("play:Telepathic Misdirection:superior:W"), (dp) => {
      if (dp.seat === "Bob" && dp.options.some(prefix("block:")) === false && action(t.state).step === "C") declined = true;
    });
    expect(declined).toBe(true);
    resolveCard(t.engine, t.state, tm);
    const reactionResolved = t.state.eventLog.findIndex((event) => event.type === "CardResolved" && event.cardId === "tm");
    toTurn(t.engine, t.state);
    const penalty = t.state.eventLog.findIndex((event, index) => index > reactionResolved &&
      event.type === "BloodBurned" && event.minion === "W" && event.amount === 1);
    const resolved = t.state.eventLog.findIndex((event) => event.type === "ActionResolved");
    expect(bloodBurns(t.state, "W")).toEqual([1, 1]); // Telepathic Misdirection, then Forced Awakening
    expect(penalty).toBeGreaterThan(reactionResolved);
    expect(penalty).toBeLessThan(resolved);
    expect(seat(t.state, "Carol").pool).toBe(9); // redirected bleed still resolves
    expect(seat(t.state, "Bob").pool).toBe(10);
  });

  it("LSJ 19990421 (blocked action): the blood is still burned only when the blocked action begins to resolve", () => {
    const t = forcedGame();
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    t.engine.choose(reach(t.engine, prefix("block:M")).id);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "M"));
    expect(bloodBurns(t.state, "W")).toEqual([]); // not at the block, not at combat start
    toTurn(t.engine, t.state);
    expect(bloodBurns(t.state, "W")).toEqual([1]);
    expect(t.state.eventLog.some((event) => event.type === "ActionResolved" && !event.success)).toBe(true);
  });

  it("LSJ 20070417: a block AFTER Forced Awakening satisfies it even when Form of Mist continues as unblocked", () => {
    const t = forcedGame((state) => seat(state, "Alice").hand.push({ id: "mist", name: "Form of Mist" }));
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    t.engine.choose(reach(t.engine, prefix("block:W")).id);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "W"));
    forcedThenFormOfMist(t);
    toTurn(t.engine, t.state);
    expect(bloodBurns(t.state, "W")).toEqual([]); // no Forced Awakening penalty
    expect(bloodBurns(t.state, "V1")).toEqual([1]); // Form of Mist's continuation cost only
    expect(t.state.eventLog.some((event) => event.type === "ActionResolved" && event.success)).toBe(true);
  });

  it("ANK 20230319: a block made BEFORE Forced Awakening was played does not satisfy it after Form of Mist", () => {
    const t = forcedGame((state) => {
      find(state, "W").locked = false;
      seat(state, "Alice").hand.push({ id: "mist", name: "Form of Mist" });
    });
    t.engine.choose(reach(t.engine, prefix("block:W")).id);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "W"));
    forcedThenFormOfMist(t);
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    toTurn(t.engine, t.state); // decline the reopened block window
    expect(t.state.eventLog.filter((event) => event.type === "BlockSucceeded" && event.blocker === "W")).toHaveLength(1);
    expect(bloodBurns(t.state, "W")).toEqual([1]);
  });

  it("LSJ 20091123: playable after action resolution, where the wake enables a later reaction without a retroactive penalty", () => {
    const t = forcedGame((state) => {
      find(state, "W").disciplines = { pot: "basic" };
      seat(state, "Bob").hand.push({ id: "tp", name: "Touch of Pain" });
    });
    let wake: Option | undefined;
    until(t.engine, (dp) => {
      wake = dp.window === "action.afterResolution" ? dp.options.find(prefix("play:Forced Awakening:basic:W:fa")) : undefined;
      return wake !== undefined;
    });
    expect(t.state.eventLog.some((event) => event.type === "ActionResolved" && event.success)).toBe(true);
    resolveCard(t.engine, t.state, wake!);
    expect(find(t.state, "W")).toMatchObject({ locked: true, awake: true });
    playResolved(t.engine, t.state, "play:Touch of Pain:basic:W:tp");
    expect(find(t.state, "V1").blood).toBe(4); // 5 - Touch of Pain's 1 damage
    expect(bloodBurns(t.state, "W")).toEqual([1]); // Touch of Pain's cost, no late Forced penalty
  });

  it("ANK 20210817: may answer an action card as it is played outside combat", () => {
    const t = forcedGame((state) => seat(state, "Alice").hand.push({ id: "cond", name: "Conditioning" }));
    const conditioning = reach(t.engine, prefix("play:Conditioning:basic:V1"));
    t.engine.choose(conditioning.id);
    expect(t.state.frames.some((frame) => frame.kind === "cardPlay")).toBe(true);
    playResolved(t.engine, t.state, "play:Forced Awakening:basic:W:fa");
    expect(find(t.state, "W")).toMatchObject({ locked: true, awake: true });
  });

  it("ANK 20210817 (negative): neither with no action nor during a combat card's as-played window", () => {
    const idle = threeSeatGame();
    find(idle, "W").locked = true;
    seat(idle, "Bob").hand = [{ id: "fa", name: "Forced Awakening" }];
    const idleEngine = new VtesEngine(idle, testRegistry);
    expect(ids(idleEngine).some((id) => id.startsWith("play:Forced Awakening"))).toBe(false);

    const t = forcedGame((state) => seat(state, "Alice").hand.push({ id: "pur", name: "Pursuit" }));
    t.engine.choose(reach(t.engine, prefix("block:M")).id);
    const pursuit = reach(t.engine, prefix("play:Pursuit:basic:V1"));
    t.engine.choose(pursuit.id);
    let offered = false;
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "CardResolved" && event.cardId === "pur"), (dp) => {
      offered ||= dp.options.some(prefix("play:Forced Awakening"));
      return undefined;
    });
    expect(offered).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rat's Warning (101547)
// ---------------------------------------------------------------------------

function ratGame(
  level: "basic" | "superior" = "basic",
  setup: (state: GameState) => void = () => {},
  actionId: "bleed:V1" | "hunt:V1" | "bleed:N" = "bleed:V1",
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, strength: 0 });
  Object.assign(find(state, "W"), { strength: 0 });
  Object.assign(find(state, "M"), { blood: 3, strength: 0, locked: true, disciplines: { ani: level } });
  seat(state, "Alice").hand = [];
  seat(state, "Bob").hand = [{ id: "rat", name: "Rat's Warning" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(actionId);
  return { state, engine };
}

describe("Rat's Warning (101547)", () => {
  it("printed [ani]: unlocks persistently (not a wake), even if the vampire declines to block", () => {
    const t = ratGame("basic");
    playResolved(t.engine, t.state, "play:Rat's Warning:basic:M:rat");
    expect(find(t.state, "M")).toMatchObject({ locked: false, awake: false });
    expect(t.state.eventLog.some((event) => event.type === "MinionUnlocked" && event.minion === "M")).toBe(true);
    expect(t.state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "M")).toBe(false);
    expect(reach(t.engine, prefix("block:M")).id).toBe("block:M");
    toTurn(t.engine, t.state);
    expect(find(t.state, "M")).toMatchObject({ locked: false, awake: false, blood: 3 });
  });

  it("printed [ANI]: exactly one OPTIONAL press for the reacting vampire's resulting combat", () => {
    const t = ratGame("superior");
    playResolved(t.engine, t.state, "play:Rat's Warning:superior:M:rat");
    t.engine.choose(reach(t.engine, prefix("block:M")).id);
    until(t.engine, () => t.state.frames.some((frame) => frame.kind === "combat"));
    expect(combat(t.state).pressesCombat).toEqual({ acting: 0, opposing: 1 });
    const press = reach(t.engine, prefix("press:continue"));
    expect(press.id).toBe("press:continue");
    expect(ids(t.engine).some((id) => id === "pass" || id === "press:end")).toBe(true); // optional, not mandatory
  });

  it("printed [ani]/[ANI] negative space: no press at basic, and none when a different vampire blocks", () => {
    const basic = ratGame("basic");
    playResolved(basic.engine, basic.state, "play:Rat's Warning:basic:M:rat");
    basic.engine.choose(reach(basic.engine, prefix("block:M")).id);
    until(basic.engine, () => basic.state.frames.some((frame) => frame.kind === "combat"));
    expect(combat(basic.state).pressesCombat).toEqual({ acting: 0, opposing: 0 });

    const other = ratGame("superior");
    playResolved(other.engine, other.state, "play:Rat's Warning:superior:M:rat");
    other.engine.choose(reach(other.engine, prefix("block:W")).id);
    until(other.engine, () => other.state.frames.some((frame) => frame.kind === "combat"));
    expect(combat(other.state).opposing).toBe("W");
    expect(combat(other.state).pressesCombat).toEqual({ acting: 0, opposing: 0 });
  });

  it("printed: requires a locked VAMPIRE — unlocked vampire and locked Animalism ally cannot play it", () => {
    const unlocked = ratGame("basic", (state) => { find(state, "M").locked = false; });
    let unlockedOffered = false;
    for (let i = 0; i < 100 && unlocked.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = unlocked.engine.decision()!;
      unlockedOffered ||= dp.options.some(prefix("play:Rat's Warning"));
      unlocked.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(unlockedOffered).toBe(false);

    const ally = ratGame("basic", (state) => {
      seat(state, "Bob").minions.push(makeAlly("AL", "Bob", 2, { locked: true, disciplines: { ani: "basic" } }));
    });
    expect(reach(ally.engine, prefix("play:Rat's Warning:basic:M")).kind).toBe("playCard");
    expect(ids(ally.engine).some((id) => id.startsWith("play:Rat's Warning:basic:AL"))).toBe(false);
  });

  it("printed: both modes require Animalism", () => {
    const noAnimalism = ratGame("basic", (state) => { find(state, "M").disciplines = {}; });
    let offered = false;
    for (let i = 0; i < 100 && noAnimalism.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = noAnimalism.engine.decision()!;
      offered ||= dp.options.some(prefix("play:Rat's Warning"));
      noAnimalism.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(seat(noAnimalism.state, "Bob").pool).toBe(9);
    expect(reach(ratGame("basic").engine, prefix("play:Rat's Warning:basic:M")).kind).toBe("playCard");
    expect(reach(ratGame("superior").engine, prefix("play:Rat's Warning:superior:M")).kind).toBe("playCard");
  });

  it("printed: only during a bleed AGAINST YOU, not a hunt or somebody else's bleed", () => {
    const hunt = ratGame("basic", (state) => { find(state, "V1").blood = 0; }, "hunt:V1");
    let huntOffered = false;
    for (let i = 0; i < 100 && hunt.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = hunt.engine.decision()!;
      huntOffered ||= dp.options.some(prefix("play:Rat's Warning"));
      hunt.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(huntOffered).toBe(false);
    expect(find(hunt.state, "V1").blood).toBe(1); // the hunt really happened

    const other = ratGame("basic", (state) => {
      const turn = state.frames[0]!;
      if (turn.kind !== "turn") throw new Error("fixture");
      turn.seat = "Carol";
    }, "bleed:N");
    let otherOffered = false;
    for (let i = 0; i < 100 && other.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = other.engine.decision()!;
      otherOffered ||= dp.seat === "Bob" && dp.options.some(prefix("play:Rat's Warning"));
      other.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(otherOffered).toBe(false);
    expect(seat(other.state, "Alice").pool).toBe(9); // Carol's bleed against Alice really happened

    const control = ratGame();
    expect(reach(control.engine, prefix("play:Rat's Warning:basic:M")).kind).toBe("playCard");
  });
});

// ---------------------------------------------------------------------------
// Melange (101195)
// ---------------------------------------------------------------------------

function melangeBlock(
  level: "basic" | "superior",
  stealthLevel: "basic" | "superior" = "basic",
  auspex = true,
  playCard = true,
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 0, disciplines: { dom: "basic", obf: stealthLevel } });
  Object.assign(find(state, "M"), { blood: 3, strength: 0, disciplines: auspex ? { aus: level } : {} });
  seat(state, "Alice").hand = [{ id: "lic", name: "Lost in Crowds" }];
  seat(state, "Bob").hand = [{ id: "mel", name: "Melange" }];
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  engine.choose(reach(engine, prefix("block:M")).id);
  playResolved(engine, state, `play:Lost in Crowds:${stealthLevel}:V1`);
  if (playCard) playResolved(engine, state, `play:Melange:${level}:M:mel`);
  return { state, engine };
}

function attachedMelange(_state: GameState, reactor = "M"): PermanentInPlay {
  return {
    card: { id: "mel", name: "Melange" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["Melange", "melangeOn:V1", `melangeReactor:${reactor}`],
  };
}

/** Two seats make Alice BOTH Bob's predator and prey, so M can bleed V1's controller. */
function melangeBleed(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  state.seats = state.seats.slice(0, 2);
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("fixture");
  turn.seat = "Bob";
  Object.assign(find(state, "M"), { blood: 4, bleedAmount: 1, locked: false, disciplines: { aus: "superior" } });
  Object.assign(find(state, "V1"), { blood: 5, strength: 0 });
  seat(state, "Alice").hand = [];
  seat(state, "Bob").hand = [];
  seat(state, "Bob").permanents.push(attachedMelange(state));
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:M");
  return { state, engine };
}

describe("Melange (101195)", () => {
  it("printed [aus]: +1 intercept, with no attachment at basic", () => {
    const t = melangeBlock("basic");
    expect(t.state.eventLog.some((event) => event.type === "InterceptModified" && event.minion === "M" && event.delta === 1)).toBe(true);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "M"));
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(false);
  });

  it("printed [AUS]: +1 intercept and attaches on the acting minion under the reactor's control, retaining both identities", () => {
    const t = melangeBlock("superior");
    expect(t.state.eventLog.some((event) => event.type === "InterceptModified" && event.minion === "M" && event.delta === 1)).toBe(true);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "M"));
    const mel = seat(t.state, "Bob").permanents.find((entry) => entry.card.id === "mel");
    expect(mel).toBeDefined();
    expect(mel!.tags).toContain("melangeOn:V1");
    expect(mel!.tags).toContain("melangeReactor:M");
  });

  it("printed [AUS] negative space: no attachment when the block fails", () => {
    const t = melangeBlock("superior", "superior"); // +2 stealth beats Melange's +1 intercept
    until(t.engine, () => !t.state.frames.some((frame) => frame.kind === "blockAttempt"));
    expect(t.state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
    expect(t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "M")).toBe(false);
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(false);
  });

  it("printed [aus]/[AUS]: Auspex is required at either level", () => {
    const t = melangeBlock("basic", "basic", false, false);
    let offered = false;
    until(t.engine, () => !t.state.frames.some((frame) => frame.kind === "blockAttempt"), (dp) => {
      offered ||= dp.options.some(prefix("play:Melange"));
      return undefined;
    });
    expect(offered).toBe(false);
    expect(t.state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
    const control = melangeBlock("basic", "basic", true, false);
    expect(reach(control.engine, prefix("play:Melange:basic:M")).kind).toBe("playCard");
    const superior = melangeBlock("superior", "basic", true, false);
    expect(reach(superior.engine, prefix("play:Melange:superior:M")).kind).toBe("playCard");
  });

  it("ANK 20220805: goes to the ash heap when played; if removed before the block, it has no effect", () => {
    const t = melangeBlock("superior");
    expect(seat(t.state, "Bob").ashHeap?.some((card) => card.id === "mel")).toBe(true);
    seat(t.state, "Bob").ashHeap = seat(t.state, "Bob").ashHeap!.filter((card) => card.id !== "mel");
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "BlockSucceeded" && event.blocker === "M"));
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(false);
    expect(t.state.eventLog.some((event) => event.type === "PermanentEnteredPlay" && event.cardId === "mel")).toBe(false);
  });

  it("printed: only THIS REACTING VAMPIRE's bleed against the attached controller can burn it", () => {
    const t = melangeBleed((state) => {
      seat(state, "Bob").permanents[0]!.tags = ["Melange", "melangeOn:V1", "melangeReactor:W"];
    });
    let offered = false;
    for (let i = 0; i < 100 && t.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = t.engine.decision()!;
      offered ||= dp.options.some(prefix("ability:Melange:mel:bleed"));
      t.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(seat(t.state, "Alice").pool).toBe(9); // M's unmodified bleed
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(true);

    const wrongTarget = threeSeatGame();
    const wrongTurn = wrongTarget.frames[0]!;
    if (wrongTurn.kind !== "turn") throw new Error("fixture");
    wrongTurn.seat = "Carol";
    const wrongMel = attachedMelange(wrongTarget, "N");
    wrongMel.tags = ["Melange", "melangeOn:M", "melangeReactor:N"];
    seat(wrongTarget, "Carol").permanents.push(wrongMel); // attached minion M belongs to Bob, not to bleed target Alice
    const wrongEngine = new VtesEngine(wrongTarget, testRegistry);
    wrongEngine.choose("bleed:N");
    let wrongTargetOffered = false;
    for (let i = 0; i < 100 && wrongTarget.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = wrongEngine.decision()!;
      wrongTargetOffered ||= dp.options.some(prefix("ability:Melange:mel:bleed"));
      wrongEngine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(wrongTargetOffered).toBe(false);
    expect(seat(wrongTarget, "Alice").pool).toBe(9);

    const control = melangeBleed();
    expect(reach(control.engine, prefix("ability:Melange:mel:bleed")).kind).toBe("useAbility");
  });

  it("ANK 20180531: burn before resolution for +1 bleed; Archon Investigation can answer afterwards", () => {
    const t = melangeBleed((state) => {
      find(state, "M").bleedAmount = 3; // 3 + Melange 1 reaches Archon Investigation's 4 threshold
      seat(state, "Alice").hand.push({ id: "ai", name: "Archon Investigation" });
    });
    t.engine.choose(reach(t.engine, prefix("ability:Melange:mel:bleed")).id);
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(false);
    const archon = reach(t.engine, prefix("play:Archon Investigation"));
    expect(action(t.state).step).toBe("C"); // the bleed has NOT resolved yet
    t.engine.choose(archon.id);
    until(t.engine, () => t.state.eventLog.some((event) => event.type === "MinionBurned" && event.minion === "M"));
    expect(maybe(t.state, "M")).toBeUndefined();
    expect(seat(t.state, "Alice").pool).toBe(7); // Archon's 3 pool, not the 4-pool bleed
    toTurn(t.engine, t.state);
    expect(t.state.eventLog.some((event) => event.type === "ActionResolved" && !event.success)).toBe(true);
  });

  it("ANK 20231124: the +1 bleed is offered only during a BLEED, never during a hunt", () => {
    const t = melangeBleed();
    t.engine.choose(reach(t.engine, prefix("ability:Melange:mel:bleed")).id);
    toTurn(t.engine, t.state);
    expect(seat(t.state, "Alice").pool).toBe(8); // base 1 + Melange 1

    const hunt = threeSeatGame();
    hunt.seats = hunt.seats.slice(0, 2);
    const turn = hunt.frames[0]!;
    if (turn.kind !== "turn") throw new Error("fixture");
    turn.seat = "Bob";
    Object.assign(find(hunt, "M"), { blood: 0, locked: false, disciplines: { aus: "superior" } });
    seat(hunt, "Bob").permanents.push(attachedMelange(hunt));
    const engine = new VtesEngine(hunt, testRegistry);
    engine.choose("hunt:M");
    let offered = false;
    for (let i = 0; i < 100 && hunt.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      offered ||= dp.options.some(prefix("ability:Melange:mel:bleed"));
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(find(hunt, "M").blood).toBe(1); // the hunt really happened
  });

  it("LSJ 19970718: not offered once action resolution has begun", () => {
    const t = melangeBleed((state) => {
      find(state, "V1").disciplines = { pot: "basic" };
      seat(state, "Alice").hand.push({ id: "tp", name: "Touch of Pain" }); // opens a real after-resolution window
    });
    let late = 0;
    for (let i = 0; i < 100 && t.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = t.engine.decision()!;
      const af = action(t.state);
      if (af.step === "afterResolution") {
        late++;
        expect(dp.options.some(prefix("ability:Melange:mel:bleed"))).toBe(false);
      }
      t.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(late).toBeGreaterThan(0);
    expect(seat(t.state, "Alice").pool).toBe(9); // no late +1
    expect(seat(t.state, "Bob").permanents.some((entry) => entry.card.id === "mel")).toBe(true);
  });
});
