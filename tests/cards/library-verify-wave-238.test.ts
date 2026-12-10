/**
 * Wave 238 — priority reactions: Eyes of Argus, Shadow Sentinel,
 * Precognition, Truth in Darkness, Deflection, Telepathic Misdirection and
 * Second Tradition: Domain. Expectations come from the printed cards and the
 * direct/group rulings printed by rules:lookup, not from existing behaviour.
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
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import {
  makeAlly,
  testRegistry,
  threeSeatGame,
} from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame => {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
};
const combat = (state: GameState): CombatFrame => {
  const frame = state.frames.find((f) => f.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat frame");
  return frame;
};
const attached = (
  id: string,
  name: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...extra,
});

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

const prefix = (text: string) => (option: Option): boolean => option.id.startsWith(text);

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
    !state.frames.some((frame) => frame.kind === "action" || frame.kind === "combat"));
}

function stateA(engine: VtesEngine, state: GameState, seat: string): DecisionPoint {
  return until(engine, (dp) => dp.seat === seat && dp.window === "action.effects" && action(state).step === "A");
}

function stateC(engine: VtesEngine, state: GameState, seat: string): DecisionPoint {
  return until(engine, (dp) => dp.seat === seat && dp.window === "action.effects" && action(state).step === "C");
}

/** Build an ally exactly as the engine does, including its printed sub-type. */
function ally(
  state: GameState,
  seat: string,
  id: string,
  name: string,
  over: Partial<MinionState> = {},
): MinionState {
  const handler = testRegistry[name];
  if (!handler) throw new Error(`no handler for ${name}`);
  const self: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: handler.permanentStatics ?? {},
    tags: handler.permanentTags ?? [],
  };
  const minion = makeAlly(id, seat, 1, { name, attached: [self], ...over });
  state.seats.find((s) => s.id === seat)!.minions.push(minion);
  return minion;
}

// ---------------------------------------------------------------------------
// Eyes of Argus (100680)
// ---------------------------------------------------------------------------

function eyesIntercept(target: "bleed" | "ambush"): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 4,
    disciplines: { ani: "basic", obf: "basic" },
  });
  Object.assign(find(state, "W"), { blood: 4, disciplines: { aus: "basic" } });
  state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
  state.seats[1]!.hand.push({ id: "eyes", name: "Eyes of Argus" });
  const engine = new VtesEngine(state, testRegistry);
  if (target === "bleed") {
    engine.choose("bleed:V1");
  } else {
    // Ambush requires a LOCKED target. Another unlocked vampire you control
    // may react and block: the action is still directed at a card you control.
    find(state, "M").locked = true;
    state.seats[0]!.hand.push({ id: "amb", name: "Ambush" });
    engine.choose(reach(engine, (option) =>
      option.id.startsWith("play:Ambush") && option.id.includes(":M")).id);
  }
  engine.choose(reach(engine, prefix("block:W")).id);
  playResolved(engine, state, "play:Lost in Crowds:basic");
  playResolved(engine, state, "play:Eyes of Argus:basic:W");
  return { state, engine };
}

describe("Eyes of Argus (100680)", () => {
  it("printed [aus]: +2 intercept both when you and when a card you control are targeted", () => {
    for (const target of ["bleed", "ambush"] as const) {
      const { state } = eyesIntercept(target);
      expect(currentIntercept(state, action(state).actionId, "W")).toBe(2);
      expect(state.eventLog.some((event) => event.type === "InterceptModified" &&
        event.minion === "W" && event.delta === 2 && event.source === "Eyes of Argus")).toBe(true);
    }
  });

  it("printed (negative): basic needs a directed action; superior needs a locked vampire", () => {
    const undirected = threeSeatGame();
    Object.assign(find(undirected, "M"), { disciplines: { aus: "basic" } });
    undirected.seats[1]!.hand.push({ id: "eyes", name: "Eyes of Argus" });
    const undirectedEngine = new VtesEngine(undirected, testRegistry);
    undirectedEngine.choose("hunt:V1");
    undirectedEngine.choose(reach(undirectedEngine, prefix("block:M")).id);
    until(undirectedEngine, (dp) => dp.seat === "Bob" &&
      undirected.frames.some((frame) => frame.kind === "blockAttempt"));
    expect(ids(undirectedEngine).some((id) => id.startsWith("play:Eyes of Argus:basic"))).toBe(false);

    const state = threeSeatGame();
    Object.assign(find(state, "M"), { locked: false, disciplines: { aus: "superior" } });
    state.seats[1]!.hand.push({ id: "eyes", name: "Eyes of Argus" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Eyes of Argus:superior"))).toBe(false);
    find(state, "M").locked = true;
    expect(ids(engine).some((id) => id.startsWith("play:Eyes of Argus:superior"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Shared wake rulings: Eyes of Argus [AUS] and Shadow Sentinel [obl]
// ---------------------------------------------------------------------------

type WakeCard = "Eyes of Argus" | "Shadow Sentinel";

function wakeGame(card: WakeCard, setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, disciplines: { dom: "basic" } });
  Object.assign(find(state, "W"), {
    blood: 4,
    locked: true,
    disciplines: card === "Eyes of Argus"
      ? { aus: "superior", pot: "basic" }
      : { obl: "basic", pot: "basic" },
  });
  state.seats[1]!.hand.push({ id: "wake", name: card });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

for (const card of ["Eyes of Argus", "Shadow Sentinel"] as const) {
  describe(`${card} — wake rulings`, () => {
    it("TOM 19951129: the woken minion may decline both the block and every later reaction", () => {
      const { state, engine } = wakeGame(card, (s) => {
        s.seats[1]!.hand.push({ id: "touch", name: "Touch of Pain" });
      });
      playResolved(engine, state, `play:${card}:${card === "Eyes of Argus" ? "superior" : "basic"}:W:wake`);
      expect(reach(engine, prefix("block:W")).id).toBe("block:W");
      toTurn(engine, state);
      expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "W")).toBe(false);
      expect(state.seats[1]!.hand.map((held) => held.id)).toContain("touch");
      expect(find(state, "W")).toMatchObject({ locked: true, awake: false });
      expect(state.seats[1]!.pool).toBe(9);
    });

    it("LSJ 20091123: the wake is playable after action resolution and enables a later reaction", () => {
      const { state, engine } = wakeGame(card, (s) => {
        s.seats[1]!.hand.push({ id: "touch", name: "Touch of Pain" });
      });
      let wake: Option | undefined;
      until(engine, (dp) => {
        wake = dp.window === "action.afterResolution"
          ? dp.options.find(prefix(`play:${card}:`))
          : undefined;
        return wake !== undefined;
      });
      resolveCard(engine, state, wake!);
      playResolved(engine, state, "play:Touch of Pain:basic:W:touch");
      expect(find(state, "V1").blood).toBe(3);
      expect(find(state, "W").locked).toBe(true);
    });

    it("ANK 20210817: may answer a card as it is played outside combat", () => {
      const { state, engine } = wakeGame(card, (s) => {
        s.seats[0]!.hand.push({ id: "cond", name: "Conditioning" });
      });
      engine.choose(reach(engine, prefix("play:Conditioning:basic:V1")).id);
      expect(state.frames.some((frame) => frame.kind === "cardPlay")).toBe(true);
      playResolved(engine, state, `play:${card}:`);
      expect(find(state, "W")).toMatchObject({ locked: true, awake: true });
    });

    it("ANK 20210817 (negative): neither with no action nor during a combat card's as-played window", () => {
      const idle = threeSeatGame();
      Object.assign(find(idle, "W"), {
        locked: true,
        disciplines: card === "Eyes of Argus" ? { aus: "superior" } : { obl: "basic" },
      });
      idle.seats[1]!.hand.push({ id: "wake", name: card });
      const idleEngine = new VtesEngine(idle, testRegistry);
      expect(ids(idleEngine).some((id) => id.startsWith(`play:${card}:`))).toBe(false);

      const { state, engine } = wakeGame(card, (s) => {
        find(s, "V1").disciplines = { cel: "basic" };
        s.seats[0]!.hand.push({ id: "pur", name: "Pursuit" });
      });
      engine.choose(reach(engine, prefix("block:M")).id);
      engine.choose(reach(engine, prefix("play:Pursuit:basic:V1")).id);
      let offered = false;
      for (let i = 0; i < 50 && !state.eventLog.some((event) =>
        event.type === "CardResolved" && event.cardId === "pur"); i++) {
        const dp = engine.decision()!;
        if (dp.options.some((option) => option.id.startsWith(`play:${card}:`))) offered = true;
        engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
      }
      expect(state.eventLog.some((event) => event.type === "CardResolved" && event.cardId === "pur")).toBe(true);
      expect(offered).toBe(false);
    });
  });
}

// ---------------------------------------------------------------------------
// Shadow Sentinel (102294)
// ---------------------------------------------------------------------------

describe("Shadow Sentinel (102294)", () => {
  it("printed [OBL]: wakes either a wraith or a zombie, never an ordinary ally", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { locked: false, disciplines: { obl: "superior" } });
    ally(state, "Bob", "bone", "Bone Shambler", { locked: true });
    ally(state, "Bob", "ghoul", "War Ghoul", { locked: true });
    state.seats[1]!.hand.push({ id: "ss", name: "Shadow Sentinel" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const option = reach(engine, (candidate) =>
      candidate.id.startsWith("play:Shadow Sentinel:superior:W") && candidate.id.includes(":bone"));
    expect(ids(engine).some((id) => id.startsWith("play:Shadow Sentinel:superior:W") && id.includes(":ghoul"))).toBe(false);
    resolveCard(engine, state, option);
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "bone")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "ghoul")).toBe(false);
  });

  it("printed [OBL]: a locked vampire may wake the chosen ally without waking itself", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { locked: true, disciplines: { obl: "superior" } });
    ally(state, "Bob", "bone", "Bone Shambler", { locked: true });
    state.seats[1]!.hand.push({ id: "ss", name: "Shadow Sentinel" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    playResolved(engine, state, "play:Shadow Sentinel:superior:W:bone:ss");
    expect(find(state, "W")).toMatchObject({ locked: true, awake: false });
    expect(find(state, "bone")).toMatchObject({ locked: true, awake: true });
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "W")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "bone")).toBe(true);
  });

  it("printed: the one-between-unlock-phases limit is per vampire, not per Methuselah", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { locked: true, disciplines: { obl: "basic" } });
    Object.assign(find(state, "M"), { locked: true, disciplines: { obl: "basic" } });
    state.seats[1]!.hand.push(
      { id: "ss1", name: "Shadow Sentinel" },
      { id: "ss2", name: "Shadow Sentinel" },
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    playResolved(engine, state, "play:Shadow Sentinel:basic:W:ss1");
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Shadow Sentinel:basic:W:ss2"))).toBe(false);
    expect(ids(engine).some((id) => id.startsWith("play:Shadow Sentinel:basic:M:ss2"))).toBe(true);
    playResolved(engine, state, "play:Shadow Sentinel:basic:M:ss2");
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "W")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionWoke" && event.minion === "M")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Precognition (101475)
// ---------------------------------------------------------------------------

function precognitionCombat(
  level: "basic" | "superior",
  setup: (state: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, strength: 1 });
  Object.assign(find(state, "M"), {
    blood: 4,
    strength: 1,
    disciplines: { aus: level },
  });
  state.seats[1]!.hand.push({ id: "pc", name: "Precognition" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:V1");
  engine.choose(reach(engine, prefix("block:M")).id);
  playResolved(engine, state, `play:Precognition:${level}:M:pc`);
  until(engine, () => state.frames.some((frame) => frame.kind === "combat"));
  return { state, engine };
}

describe("Precognition (101475)", () => {
  it("printed [aus]/[AUS]: both give +1 intercept; only superior grants first-round prevention", () => {
    const basic = precognitionCombat("basic");
    expect(currentIntercept(basic.state, action(basic.state).actionId, "M")).toBe(1);
    expect(combat(basic.state).preventCreditsFirstRound.opposing).toBe(0);

    const superior = precognitionCombat("superior");
    expect(currentIntercept(superior.state, action(superior.state).actionId, "M")).toBe(1);
    expect(combat(superior.state).preventCreditsFirstRound.opposing).toBe(1);
    const blood = find(superior.state, "M").blood;
    const prevention = reach(superior.engine, prefix("prevent:credit"));
    superior.engine.choose(prevention.id);
    expect(find(superior.state, "M").blood).toBe(blood);
    expect(combat(superior.state).preventCreditsFirstRound.opposing).toBe(0);
  });

  it("printed (negative): the same live damage window offers no credit after round one", () => {
    const { state, engine } = precognitionCombat("superior");
    const dp = until(engine, (candidate) => candidate.window === "combat.damageResolution" &&
      candidate.options.some((option) => option.id === "prevent:credit"));
    expect(dp.seat).toBe("Bob");
    const cf = combat(state);
    expect(cf.preventCreditsFirstRound.opposing).toBe(1);
    cf.round = 2;
    expect(engine.decision()!.window).toBe("combat.damageResolution");
    expect(ids(engine)).not.toContain("prevent:credit");
    expect(cf.preventCreditsFirstRound.opposing).toBe(1);
  });

  it("LSJ 20010813: prevention requires a successful block and exists in its resulting combat", () => {
    const positive = precognitionCombat("superior");
    expect(combat(positive.state).preventCreditsFirstRound.opposing).toBe(1);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
    Object.assign(find(state, "M"), { blood: 4, disciplines: { aus: "superior" } });
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    state.seats[1]!.hand.push({ id: "pc", name: "Precognition" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    engine.choose(reach(engine, prefix("block:M")).id);
    playResolved(engine, state, "play:Lost in Crowds:superior");
    playResolved(engine, state, "play:Precognition:superior:M:pc");
    until(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));
    expect(state.eventLog.some((event) => event.type === "InterceptModified" &&
      event.minion === "M" && event.source === "Precognition")).toBe(true);
    expect(state.eventLog.some((event) => event.type === "CombatBegan")).toBe(false);
    expect(state.frames.some((frame) => frame.kind === "combat")).toBe(false);
  });

  it("LSJ 20010819-2: prevention does not carry into a Psyche! follow-up combat", () => {
    const { state, engine } = precognitionCombat("superior", (s) => {
      find(s, "V1").disciplines = { pre: "superior" };
      find(s, "M").disciplines = { aus: "superior", cel: "superior" };
      s.seats[0]!.hand.push({ id: "maj", name: "Majesty" });
      s.seats[1]!.hand.push({ id: "psy", name: "Psyche!" });
    });
    expect(combat(state).preventCreditsFirstRound.opposing).toBe(1);
    playResolved(engine, state, "play:Majesty:superior");
    playResolved(engine, state, "play:Psyche!:superior");
    until(engine, () => state.eventLog.filter((event) => event.type === "CombatBegan").length === 2);
    expect(combat(state).preventCreditsFirstRound.opposing).toBe(0);
    const dp = until(engine, (candidate) => candidate.window === "combat.damageResolution" &&
      combat(state).pendingDamage[0]?.minion === "M" && candidate.seat === "Bob");
    expect(dp.options.some((option) => option.id === "prevent:credit")).toBe(false);
  });

  it("LSJ 20010814-2: a second block after Form of Mist supplies the prevention again", () => {
    const { state, engine } = precognitionCombat("superior", (s) => {
      find(s, "V1").disciplines = { pro: "superior" };
      Object.assign(find(s, "W"), { blood: 4, disciplines: { aus: "superior" } });
      // Form of Mist adds +1 stealth to the hunt's inherent +1. The second
      // blocker therefore needs one printed intercept for Precognition's +1
      // to make the new attempt succeed (positive control, not a silent skip).
      find(s, "W").attached.push(attached("spy", "Raven Spy", {
        statics: { intercept: 1 }, tags: ["animal"], life: 1,
      }));
      s.seats[0]!.hand.push({ id: "mist", name: "Form of Mist" });
      s.seats[1]!.hand.push({ id: "pc2", name: "Precognition" });
    });
    expect(combat(state).preventCreditsFirstRound.opposing).toBe(1);
    playResolved(engine, state, "play:Form of Mist:superior");
    engine.choose(reach(engine, prefix("block:W")).id);
    playResolved(engine, state, "play:Precognition:superior:W:pc2");
    until(engine, () => state.eventLog.filter((event) => event.type === "CombatBegan").length === 2);
    expect(combat(state).opposing).toBe("W");
    expect(combat(state).preventCreditsFirstRound.opposing).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Truth in Darkness (102284)
// ---------------------------------------------------------------------------

function truthCombat(
  level: "basic" | "superior",
  setup: (state: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, strength: 1 });
  Object.assign(find(state, "M"), {
    blood: 2,
    strength: 1,
    disciplines: { obl: level },
  });
  state.seats[1]!.hand.push({ id: "truth", name: "Truth in Darkness" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:V1");
  engine.choose(reach(engine, prefix("block:M")).id);
  playResolved(engine, state, `play:Truth in Darkness:${level}:M:truth`);
  until(engine, () => state.frames.some((frame) => frame.kind === "combat"));
  return { state, engine };
}

describe("Truth in Darkness (102284)", () => {
  it("printed [obl]/[OBL]: +1 intercept; superior alone offers one blood to unlock after the block", () => {
    const basic = truthCombat("basic");
    expect(currentIntercept(basic.state, action(basic.state).actionId, "M")).toBe(1);
    expect(combat(basic.state).unlockForBlood.opposing).toBe(0);
    expect(ids(basic.engine)).not.toContain("unlock:blood:opposing");

    const superior = truthCombat("superior");
    expect(currentIntercept(superior.state, action(superior.state).actionId, "M")).toBe(1);
    const blood = find(superior.state, "M").blood;
    const unlock = reach(superior.engine, prefix("unlock:blood:opposing"));
    superior.engine.choose(unlock.id);
    expect(find(superior.state, "M")).toMatchObject({ locked: false, blood: blood - 1 });
    expect(combat(superior.state).unlockForBlood.opposing).toBe(0);
  });

  it("printed: declining the post-block offer does not postpone it to a later combat window", () => {
    const { state, engine } = truthCombat("superior");
    reach(engine, prefix("unlock:blood:opposing"));
    let laterOffer = false;
    until(engine, (dp) => dp.window === "combat.beforeStrikes", (dp) => {
      if (dp.window !== "combat.beforeRange" && dp.options.some((option) => option.id === "unlock:blood:opposing")) {
        laterOffer = true;
      }
      return undefined;
    });
    expect(laterOffer).toBe(false);
    expect(ids(engine)).not.toContain("unlock:blood:opposing");
    expect(find(state, "M")).toMatchObject({ locked: true, blood: 2 });
  });

  it("printed (negative): no blood means no unlock offer, and a failed block grants no rider", () => {
    const broke = truthCombat("superior", (s) => { find(s, "M").blood = 0; });
    until(broke.engine, (dp) => dp.window === "combat.beforeRange" && dp.seat === "Bob");
    expect(ids(broke.engine)).not.toContain("unlock:blood:opposing");
    expect(find(broke.state, "M")).toMatchObject({ locked: true, blood: 0 });

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
    Object.assign(find(state, "M"), { blood: 2, disciplines: { obl: "superior" } });
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    state.seats[1]!.hand.push({ id: "truth", name: "Truth in Darkness" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    engine.choose(reach(engine, prefix("block:M")).id);
    playResolved(engine, state, "play:Lost in Crowds:superior");
    playResolved(engine, state, "play:Truth in Darkness:superior:M:truth");
    until(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));
    expect(state.frames.some((frame) => frame.kind === "combat")).toBe(false);
    expect(state.eventLog.some((event) => event.type === "MinionUnlocked" && event.minion === "M")).toBe(false);
    expect(find(state, "M").blood).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Deflection (100518) and Telepathic Misdirection (101949)
// ---------------------------------------------------------------------------

type RedirectCard = "Deflection" | "Telepathic Misdirection";

function redirectGame(
  card: RedirectCard,
  level: "basic" | "superior" = "superior",
  setup: (state: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4 });
  Object.assign(find(state, "W"), {
    blood: 4,
    disciplines: card === "Deflection" ? { dom: level } : { aus: level },
  });
  state.seats[1]!.hand.push({ id: "redir", name: card });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Deflection and Telepathic Misdirection — printed modes", () => {
  it("printed: redirect excludes both old Methuselahs, reopens blocks, and locks only where printed", () => {
    for (const [card, level, locks] of [
      ["Deflection", "basic", true],
      ["Deflection", "superior", false],
      ["Telepathic Misdirection", "superior", true],
    ] as const) {
      const { state, engine } = redirectGame(card, level);
      const option = reach(engine, (candidate) =>
        candidate.id.startsWith(`play:${card}:${level}:W`) && candidate.id.includes(":Carol"));
      expect(option.id).not.toContain(":Alice");
      expect(option.id).not.toContain(":Bob");
      resolveCard(engine, state, option);
      expect(action(state).target).toBe("Carol");
      expect(find(state, "W").locked).toBe(locks);
      expect(find(state, "W").blood).toBe(3);
      expect(reach(engine, prefix("block:N")).id).toBe("block:N");
    }
  });

  it("printed [aus]: Telepathic Misdirection basic is +1 intercept, not a redirect", () => {
    const { state, engine } = redirectGame("Telepathic Misdirection", "basic", (s) => {
      find(s, "V1").disciplines = { obf: "basic" };
      s.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    });
    engine.choose(reach(engine, prefix("block:W")).id);
    playResolved(engine, state, "play:Lost in Crowds:basic");
    playResolved(engine, state, "play:Telepathic Misdirection:basic:W:redir");
    expect(currentIntercept(state, action(state).actionId, "W")).toBe(1);
    expect(action(state).target).toBe("Bob");
    expect(state.eventLog.some((event) => event.type === "TargetChanged")).toBe(false);
    expect(find(state, "W").blood).toBe(3);
  });

  it("printed (negative): neither redirect answers a bleed aimed at another Methuselah", () => {
    for (const card of ["Deflection", "Telepathic Misdirection"] as const) {
      const { state, engine } = redirectGame(card, "superior", (s) => {
        Object.assign(find(s, "N"), {
          blood: 4,
          disciplines: card === "Deflection" ? { dom: "superior" } : { aus: "superior" },
        });
        s.seats[2]!.hand.push({ id: "other", name: card });
      });
      stateC(engine, state, "Carol");
      expect(ids(engine).some((id) => id.startsWith(`play:${card}:`))).toBe(false);
    }
  });
});

for (const card of ["Deflection", "Telepathic Misdirection"] as const) {
  describe(`${card} — redirect rulings`, () => {
    it("ANK 20211003: remains usable after a block attempt fails", () => {
      const { state, engine } = redirectGame(card, "superior", (s) => {
        find(s, "V1").disciplines = { obf: "basic" };
        s.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
      });
      engine.choose(reach(engine, prefix("block:W")).id);
      playResolved(engine, state, "play:Lost in Crowds:basic");
      until(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "W"));
      expect(reach(engine, (option) => option.id.startsWith(`play:${card}:superior`) && option.id.includes(":Carol")).id).toContain(":Carol");
    });

    it("LSJ 19980105: offered before Spying Mission, never after that would-succeed modifier", () => {
      const first = redirectGame(card, "superior", (s) => {
        find(s, "V1").disciplines = { obf: "superior" };
        s.seats[0]!.hand.push({ id: "spy", name: "Spying Mission" });
      });
      expect(reach(first.engine, (option) => option.id.startsWith(`play:${card}:superior`)).id).toContain(":Carol");

      const second = redirectGame(card, "superior", (s) => {
        find(s, "V1").disciplines = { obf: "superior" };
        s.seats[0]!.hand.push({ id: "spy", name: "Spying Mission" });
      });
      let played = false;
      let offeredAfter = false;
      for (let i = 0; i < 120 && second.state.frames.some((frame) => frame.kind === "action"); i++) {
        const dp = second.engine.decision()!;
        if (played && dp.options.some((option) => option.id.startsWith(`play:${card}:`))) offeredAfter = true;
        const spying = played ? undefined : dp.options.find((option) => option.id.startsWith("play:Spying Mission:superior"));
        if (spying) played = true;
        second.engine.choose((spying ?? dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
      }
      expect(played).toBe(true);
      expect(offeredAfter).toBe(false);
    });

    it("PIB 20130711: cannot redirect to a Methuselah protected from that bleeder by Minor Boon", () => {
      const barred = redirectGame(card, "superior", (s) => {
        find(s, "V1").attached.push(attached("mb", "Minor Boon", {
          controller: "Carol", statics: { cannotBleedController: true },
        }));
      });
      stateC(barred.engine, barred.state, "Bob");
      expect(ids(barred.engine).some((id) => id.startsWith(`play:${card}:`))).toBe(false);

      const control = redirectGame(card);
      expect(reach(control.engine, (option) => option.id.startsWith(`play:${card}:superior`)).id).toContain(":Carol");
    });

    it("LSJ 20061213: cannot be used before every block has been declined", () => {
      const { state, engine } = redirectGame(card);
      stateA(engine, state, "Bob");
      expect(ids(engine).some((id) => id.startsWith(`play:${card}:`))).toBe(false);
      expect(reach(engine, (option) => option.id.startsWith(`play:${card}:superior`)).id).toContain(":Carol");
    });

    it("LSJ 20061211: cancellation leaves blocks declined, while a later target change reopens them", () => {
      const { state, engine } = redirectGame(card, "superior", (s) => {
        Object.assign(find(s, "M"), { blood: 4, title: "baron", sect: "anarch" });
        s.seats[1]!.hand.push({ id: "bait", name: "Bait and Switch" });
        s.seats[0]!.hand.push({ id: "cp", name: "Contingency Planning" });
      });
      engine.choose(reach(engine, (option) => option.id.startsWith(`play:${card}:superior`)).id);
      playResolved(engine, state, "play:Contingency Planning");
      expect(find(state, "W").blood).toBe(4); // Contingency Planning: no cost is paid
      let blocksOffered = false;
      const bait = reach(engine, prefix("play:Bait and Switch"), (dp) => {
        if (dp.options.some((option) => option.id.startsWith("block:"))) blocksOffered = true;
      });
      expect(blocksOffered).toBe(false);
      expect(state.eventLog.some((event) => event.type === "BlockDeclared")).toBe(false);
      resolveCard(engine, state, bait);
      expect(reach(engine, prefix("block:N")).id).toBe("block:N");
    });
  });
}

// ---------------------------------------------------------------------------
// Second Tradition: Domain (101706)
// ---------------------------------------------------------------------------

function secondGame(
  setup: (state: GameState) => void = () => {},
  ambushTarget?: string,
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4 });
  Object.assign(find(state, "M"), { blood: 3, locked: true, title: "prince" as const });
  state.seats[1]!.hand.push({ id: "std", name: "Second Tradition: Domain" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  if (ambushTarget) {
    state.seats[0]!.hand.push({ id: "amb", name: "Ambush" });
    engine.choose(reach(engine, (option) =>
      option.id.startsWith("play:Ambush") && option.id.includes(`:${ambushTarget}`)).id);
  } else {
    engine.choose("bleed:V1");
  }
  return { state, engine };
}

describe("Second Tradition: Domain (101706)", () => {
  it("printed: a prince or justicar can burn 1 blood to unlock and force a +2-intercept block", () => {
    for (const title of ["prince", "justicar"] as const) {
      const { state, engine } = secondGame((s) => { find(s, "M").title = title; });
      playResolved(engine, state, "play:Second Tradition: Domain:basic:M:block");
      until(engine, () => state.eventLog.some((event) => event.type === "CombatBegan"));
      expect(find(state, "M").blood).toBe(2);
      expect(state.eventLog.some((event) => event.type === "MinionUnlocked" && event.minion === "M")).toBe(true);
      expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
      expect(state.eventLog.some((event) => event.type === "InterceptModified" &&
        event.minion === "M" && event.delta === 2)).toBe(true);
    }
  });

  it("printed (negative): an untitled vampire has neither mode", () => {
    const { state, engine } = secondGame((s) => { find(s, "M").title = null; });
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Second Tradition: Domain:"))).toBe(false);
  });

  it("ANK 20210226: the burn is unreduced and the block mode is unplayable when it cannot be paid", () => {
    const { state, engine } = secondGame((s) => { find(s, "M").blood = 0; });
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))).toBe(false);

    find(state, "M").blood = 1;
    action(state).playCostMods.push({ amount: -1, pays: "blood", cardTypes: ["reaction"] });
    expect(ids(engine).some((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))).toBe(true);
    playResolved(engine, state, "play:Second Tradition: Domain:basic:M:block");
    expect(find(state, "M").blood).toBe(0);
    expect(state.eventLog.some((event) => event.type === "BloodBurned" && event.minion === "M" && event.amount === 1)).toBe(true);
  });

  it("LSJ 20090514: unlocking Ambush's target does not cancel the forced block or resulting combat", () => {
    const { state, engine } = secondGame(() => {}, "M");
    playResolved(engine, state, "play:Second Tradition: Domain:basic:M:block");
    expect(find(state, "M").locked).toBe(false);
    until(engine, () => state.eventLog.some((event) => event.type === "CombatBegan"));
    expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
  });

  it("ANK 20181122-2: a vampire already attempting to block can use the +2-intercept mode", () => {
    const { state, engine } = secondGame((s) => {
      find(s, "M").locked = false;
      find(s, "V1").disciplines = { obf: "basic" };
      s.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    });
    engine.choose(reach(engine, prefix("block:M")).id);
    playResolved(engine, state, "play:Lost in Crowds:basic");
    playResolved(engine, state, "play:Second Tradition: Domain:basic:M:intercept");
    expect(currentIntercept(state, action(state).actionId, "M")).toBe(2);
    expect(find(state, "M").blood).toBe(3);
  });

  it("LSJ 20010714-2: cannot be used by a vampire that cannot attempt to block", () => {
    const { state, engine } = secondGame((s) => {
      find(s, "M").attached.push(attached("px", "Pentex™ Subversion", { statics: { cannotBlock: true } }));
    });
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))).toBe(false);

    find(state, "M").attached = [];
    expect(ids(engine).some((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))).toBe(true);
    playResolved(engine, state, "play:Second Tradition: Domain:basic:M:block");
    until(engine, () => state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M"));
  });

  it("ANK 20180623: does not ignore normal target/prey/predator restrictions", () => {
    const carol = (s: GameState): void => {
      s.seats[1]!.hand = [];
      Object.assign(find(s, "N"), { blood: 3, locked: true, title: "prince" as const });
      s.seats[2]!.hand.push({ id: "std-n", name: "Second Tradition: Domain" });
    };
    const barred = secondGame(carol);
    stateA(barred.engine, barred.state, "Carol");
    expect(ids(barred.engine).some((id) => id.startsWith("play:Second Tradition: Domain:"))).toBe(false);

    const directed = secondGame(carol, "N");
    expect(reach(directed.engine, prefix("play:Second Tradition: Domain:basic:N:block")).id).toContain(":block");
  });
});
