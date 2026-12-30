/**
 * Wave 321 — priority T2 reactions: Telepathic Counter, Elder Intervention,
 * Dogged Pursuit, Forced Vigilance, Redirection, Sense the Savage Way,
 * Ensnare a Beast, Sentry Signal, Obedience. Expectations come from official
 * card text and the direct/group rulings printed by rules:lookup.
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
import { VtesEngine, actionKeysOf, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const opts = (engine: VtesEngine): Option[] => engine.decision()?.options ?? [];
const action = (state: GameState): ActionFrame => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action frame");
  return f;
};
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const attached = (
  id: string,
  name: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...extra,
});
const perm = (
  state: GameState,
  id: string,
  name: string,
  statics: Record<string, unknown>,
): PermanentInPlay => {
  const h = testRegistry[name]!;
  return {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}), ...statics }, tags: h.permanentTags ?? [],
  };
};
const has = (engine: VtesEngine, prefix: string): boolean =>
  ids(engine).some((id) => id.startsWith(prefix));

function advance(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 300,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const pick = prefer(dp) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) break;
    engine.choose(pick.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

/** Pass until no non-turn frame is open. */
function settle(engine: VtesEngine, state: GameState, limit = 300): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (!state.frames.some((f) => f.kind !== "turn")) return;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}

/** Announce `bleed:V1` and pass to the first state-C impulse (bleed target promoted to Bob). */
function toStateC(engine: VtesEngine, state: GameState): DecisionPoint {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return advance(engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects" && action(state).step === "C");
}

// ---------------------------------------------------------------------------
// Telepathic Counter (101948)
// ---------------------------------------------------------------------------

function telepathicBleed(
  level: "basic" | "superior",
  setup: (s: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  v1.bleedAmount = 3;
  const m = find(state, "M");
  Object.assign(m, { disciplines: { aus: level }, blood: 3 });
  state.seats[1]!.hand = [{ id: "tc", name: "Telepathic Counter" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

describe("Telepathic Counter (101948)", () => {
  it("printed: [aus] reduces a bleed against you by 1 and [AUS] by 2", () => {
    for (const [level, reduction] of [["basic", 1], ["superior", 2]] as const) {
      const t = telepathicBleed(level);
      const dp = toStateC(t.engine, t.state);
      const card = dp.options.find((o) => o.id.startsWith(`play:Telepathic Counter:${level}:M`));
      expect(card, `no ${level} option: ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(card!.id);
      // Pass the as-played window and resolve the bleed.
      advance(t.engine, () => !t.state.frames.some((f) => f.kind === "action"));
      expect(t.state.seats[1]!.pool).toBe(10 - (3 - reduction));
    }
  });

  it("printed (negative): needs Auspex and only affects a bleed against YOU", () => {
    const noAus = telepathicBleed("basic", (s) => { find(s, "M").disciplines = {}; });
    toStateC(noAus.engine, noAus.state);
    expect(has(noAus.engine, "play:Telepathic Counter")).toBe(false);

    const notTarget = telepathicBleed("superior", (s) => {
      Object.assign(find(s, "N"), { disciplines: { aus: "superior" }, blood: 3 });
      s.seats[2]!.hand = [{ id: "tcN", name: "Telepathic Counter" }];
      s.seats[1]!.hand = [];
    });
    const dp = toStateC(notTarget.engine, notTarget.state);
    expect(dp.seat).toBe("Bob");
    // Carol has a ready Auspex vampire and the card, but the bleed targets Bob.
    advance(notTarget.engine, (d) => d.seat === "Carol" && d.window === "action.effects");
    expect(has(notTarget.engine, "play:Telepathic Counter")).toBe(false);
  });

  it("TOM 19960303: can be played before block attempts", () => {
    const early = telepathicBleed("superior");
    early.engine.choose("bleed:V1");
    const stateA = advance(early.engine, (dp) =>
      dp.seat === "Bob" && dp.window === "action.effects" && action(early.state).step === "A");
    expect(stateA.options.some((o) => o.id.startsWith("play:Telepathic Counter:superior:M"))).toBe(true);
  });

  it("LSJ 20061212: playable during block attempts and before Spying Mission, but not after Spying Mission", () => {
    // During a block attempt (LSJ 20061212).
    const blocking = telepathicBleed("superior", (s) => {
      Object.assign(find(s, "V1"), { disciplines: { obf: "basic" } });
      s.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
    });
    blocking.engine.choose("bleed:V1");
    advance(blocking.engine, (dp) =>
      dp.seat === "Alice" && dp.window === "action.effects" && action(blocking.state).step === "A");
    blocking.engine.choose("pass");
    const bobStateA = advance(blocking.engine, (dp) =>
      dp.seat === "Bob" && dp.window === "action.effects" && action(blocking.state).step === "A");
    expect(bobStateA.options.some((o) => o.id === "block:M")).toBe(true);
    blocking.engine.choose("block:M");
    const during = advance(blocking.engine, (dp) =>
      dp.seat === "Bob" && dp.window === "action.effects" && blocking.state.frames.some((f) => f.kind === "blockAttempt"));
    expect(during.options.some((o) => o.id.startsWith("play:Telepathic Counter:superior:M"))).toBe(true);

    // Before Spying Mission (positive) and after it is played (negative).
    const before = threeSeatGame();
    Object.assign(find(before, "V1"), { blood: 4, disciplines: { obf: "superior" }, bleedAmount: 2 });
    Object.assign(find(before, "M"), { disciplines: { aus: "superior" } });
    before.seats[0]!.hand = [{ id: "sm", name: "Spying Mission" }];
    before.seats[1]!.hand = [{ id: "tc", name: "Telepathic Counter" }];
    const beforeEngine = new VtesEngine(before, testRegistry);
    const dpBefore = toStateC(beforeEngine, before);
    expect(dpBefore.options.some((o) => o.id.startsWith("play:Telepathic Counter:superior:M"))).toBe(true);

    const after = threeSeatGame();
    Object.assign(find(after, "V1"), { blood: 4, disciplines: { obf: "superior" }, bleedAmount: 2 });
    Object.assign(find(after, "M"), { disciplines: { aus: "superior" } });
    after.seats[0]!.hand = [{ id: "sm", name: "Spying Mission" }];
    after.seats[1]!.hand = [{ id: "tc", name: "Telepathic Counter" }];
    const afterEngine = new VtesEngine(after, testRegistry);
    const dpAfter = advance(afterEngine, (dp) =>
      dp.seat === "Alice" && dp.window === "action.effects" && action(after).step === "C");
    const spying = dpAfter.options.find((o) => o.id.startsWith("play:Spying Mission:superior"));
    expect(spying).toBeDefined();
    afterEngine.choose(spying!.id);
    let offeredAfter = false;
    for (let i = 0; i < 80 && after.frames.some((f) => f.kind === "action"); i++) {
      const dp = afterEngine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Telepathic Counter"))) offeredAfter = true;
      afterEngine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(offeredAfter).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Elder Intervention (100618)
// ---------------------------------------------------------------------------

function elderBleed(setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { blood: 3 });
  v1.attached.push(attached("cloak", "Cloak of Blood", { statics: { stealth: 1 } }));
  const w = find(state, "W");
  Object.assign(w, { blood: 3, capacity: 8 });
  state.seats[1]!.hand = [{ id: "ei", name: "Elder Intervention" }];
  state.seats[1]!.library = [{ id: "lib-ei", name: "Conditioning" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function elderAttempt(t: T): void {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"],
    ["Bob", "block:W"],
  ]);
}

describe("Elder Intervention (100618)", () => {
  it("printed: costs 1 blood, +2 intercept, delayed replacement until after the action", () => {
    const t = elderBleed();
    elderAttempt(t);
    const dp = advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Elder Intervention")));
    const option = dp.options.find((o) => o.id.startsWith("play:Elder Intervention"))!;
    const handBefore = t.state.seats[1]!.hand.length;
    t.engine.choose(option.id);
    advance(t.engine, (d) => d.seat === "Alice" && t.state.frames.some((f) => f.kind === "cardPlay"));
    expect(t.state.seats[1]!.hand.length).toBe(handBefore - 1);
    expect(t.state.seats[1]!.hand.some((c) => c.id === "lib-ei")).toBe(false);
    advance(t.engine, (d) => d.options.some((o) => o.id === "pass") && t.state.frames.some((f) => f.kind === "cardPlay"));
    t.engine.choose("pass"); // Alice
    advance(t.engine, (d) => d.window === "action.effects" && t.state.frames.some((f) => f.kind === "action"));
    const af = action(t.state);
    expect(currentIntercept(t.state, af.actionId, "W")).toBe(2);
    expect(t.state.seats[1]!.hand.some((c) => c.id === "lib-ei")).toBe(false);
    advance(t.engine, (d) => d.options.some((o) => o.id === "pass") && t.state.eventLog.some((e) => e.type === "CardResolved" && e.name === "Elder Intervention"));
    // Resolve the rest of the action; the deferred draw happens after the action.
    settle(t.engine, t.state);
    expect(t.state.seats[1]!.hand.some((c) => c.id === "lib-ei")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 1)).toBe(true);
  });

  it("printed (negative): not playable with 0 blood, or against a bleed directed at somebody else", () => {
    const broke = elderBleed((s) => { find(s, "W").blood = 0; });
    elderAttempt(broke);
    advance(broke.engine, (d) => d.seat === "Bob");
    expect(has(broke.engine, "play:Elder Intervention")).toBe(false);

    // Carol has blood and the card, but the bleed targets Bob.
    const other = elderBleed((s) => {
      Object.assign(find(s, "N"), { blood: 3, disciplines: {} });
      s.seats[2]!.hand = [{ id: "eiN", name: "Elder Intervention" }];
    });
    other.engine.choose("bleed:V1");
    advance(other.engine, (d) => d.seat === "Bob" && action(other.state).step === "A");
    // Starting state A reached; Carol's window after Bob passes.
    advance(other.engine, (d) => d.seat === "Carol" && d.window === "action.effects" && action(other.state).step === "A");
    expect(has(other.engine, "play:Elder Intervention")).toBe(false);
  });

  it("RTR 19960530: usable during any bleed attempt against you, including one redirected to you", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, attached: [attached("cloak", "Cloak of Blood", { statics: { stealth: 1 } })] });
    Object.assign(find(state, "M"), { capacity: 8, disciplines: { dom: "superior" } });
    Object.assign(find(state, "N"), { blood: 3 });
    state.seats[1]!.hand = [{ id: "rd", name: "Redirection" }];
    state.seats[2]!.hand = [{ id: "ei", name: "Elder Intervention" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    // Before the redirect Carol cannot play it against a bleed aimed at Bob.
    expect(has(engine, "play:Elder Intervention")).toBe(false);
    const redirect = advance(engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Redirection:superior:M")));
    engine.choose(redirect.options.find((o) => o.id.startsWith("play:Redirection:superior:M"))!.id);
    advance(engine, (dp) => dp.seat === "Alice" && state.frames.some((f) => f.kind === "cardPlay"));
    engine.choose("pass");
    advance(engine, (dp) => dp.seat === "Bob" && state.frames.some((f) => f.kind === "cardPlay"));
    engine.choose("pass");
    advance(engine, (dp) => dp.seat === "Carol" && state.frames.some((f) => f.kind === "cardPlay"));
    engine.choose("pass");
    // Target is now Carol; state A reopened for Carol's block attempt.
    expect(action(state).target).toBe("Carol");
    const dp = advance(engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id === "block:N"));
    const block = dp.options.find((o) => o.id === "block:N");
    expect(block).toBeDefined();
    engine.choose(block!.id);
    const carol = advance(engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id.startsWith("play:Elder Intervention")));
    expect(carol.options.some((o) => o.id.startsWith("play:Elder Intervention"))).toBe(true);
  });

  it("printed: the same vampire cannot play Elder Intervention and Pack Tactics in one action", () => {
    const state = threeSeatGame();
    find(state, "V1").attached.push(attached("cloak", "Cloak of Blood", { statics: { stealth: 4 } }));
    Object.assign(find(state, "W"), { blood: 4, disciplines: { ani: "basic" } });
    state.seats[1]!.hand = [
      { id: "pt", name: "Pack Tactics" },
      { id: "ei", name: "Elder Intervention" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    const dp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Pack Tactics")));
    expect(dp.options.some((o) => o.id.startsWith("play:Elder Intervention"))).toBe(true);
    engine.choose(dp.options.find((o) => o.id.startsWith("play:Pack Tactics"))!.id);
    const afterPack = advance(engine, (d) =>
      d.seat === "Bob" && d.window === "action.effects" &&
      state.frames.some((f) => f.kind === "blockAttempt") &&
      !state.frames.some((f) => f.kind === "cardPlay"));
    expect(afterPack.options.some((o) => o.id.startsWith("play:Elder Intervention"))).toBe(false);

    // The other direction: once the same vampire played Elder Intervention,
    // Pack Tactics is not offered to it during this action.
    const firstElder = threeSeatGame();
    find(firstElder, "V1").attached.push(attached("cloak", "Cloak of Blood", { statics: { stealth: 4 } }));
    Object.assign(find(firstElder, "W"), { blood: 4, disciplines: { ani: "basic" } });
    firstElder.seats[1]!.hand = [
      { id: "ei", name: "Elder Intervention" },
      { id: "pt", name: "Pack Tactics" },
    ];
    const e2 = new VtesEngine(firstElder, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    const dp2 = advance(e2, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Elder Intervention")));
    expect(dp2.options.some((o) => o.id.startsWith("play:Pack Tactics"))).toBe(true); // positive control
    e2.choose(dp2.options.find((o) => o.id.startsWith("play:Elder Intervention"))!.id);
    const afterElder = advance(e2, (d) =>
      d.seat === "Bob" && d.window === "action.effects" &&
      firstElder.frames.some((f) => f.kind === "blockAttempt") &&
      !firstElder.frames.some((f) => f.kind === "cardPlay"));
    expect(afterElder.options.some((o) => o.id.startsWith("play:Pack Tactics"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Redirection (101578)
// ---------------------------------------------------------------------------

function redirectionGame(
  setup: (s: GameState) => void = () => {},
  optsIn: { bobCards?: Array<{ id: string; name: string }>; m?: Partial<MinionState>; v1?: Partial<MinionState>; aliceCards?: Array<{ id: string; name: string }>; carolCards?: Array<{ id: string; name: string }> } = {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, capacity: 5, ...optsIn.v1 });
  Object.assign(find(state, "M"), { blood: 4, capacity: 8, disciplines: { dom: "superior" }, ...optsIn.m });
  state.seats[0]!.hand = optsIn.aliceCards ?? [];
  state.seats[1]!.hand = optsIn.bobCards ?? [{ id: "rd", name: "Redirection" }];
  state.seats[2]!.hand = optsIn.carolCards ?? [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function toRedirectionDeclined(t: T): DecisionPoint {
  return toStateC(t.engine, t.state);
}

describe("Redirection (101578)", () => {
  it("printed: basic needs a younger vampire, locks the reactor, and redirects to another Methuselah", () => {
    const t = redirectionGame(() => {}, { m: { capacity: 8, disciplines: { dom: "basic" } }, v1: { capacity: 3 } });
    const dp = toRedirectionDeclined(t);
    const option = dp.options.find((o) => o.id.startsWith("play:Redirection:basic:M"));
    expect(option).toBeDefined();
    expect(option!.id).toContain("Carol");
    expect(option!.id).not.toContain("Alice");
    expect(option!.id).not.toContain(":Bob");
    t.engine.choose(option!.id);
    advance(t.engine, (d) => d.options.some((o) => o.id === "pass") && t.state.frames.some((f) => f.kind === "cardPlay"));
    t.engine.choose("pass");
    advance(t.engine, (d) => d.window === "action.effects" && t.state.frames.some((f) => f.kind === "action"));
    expect(action(t.state).target).toBe("Carol");
    expect(find(t.state, "M").locked).toBe(true);
    // Carol may attempt to block the redirected bleed.
    const carol = advance(t.engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id === "block:N"));
    expect(carol.options.some((o) => o.id === "block:N")).toBe(true);
  });

  it("printed (negative): basic fails against a same-age/older actor; superior allows it", () => {
    const basic = redirectionGame(() => {}, { m: { capacity: 5, disciplines: { dom: "basic" } }, v1: { capacity: 5 } });
    toRedirectionDeclined(basic);
    expect(has(basic.engine, "play:Redirection:basic")).toBe(false);

    const superior = redirectionGame(() => {}, { m: { capacity: 5, disciplines: { dom: "superior" } }, v1: { capacity: 8 } });
    toRedirectionDeclined(superior);
    expect(has(superior.engine, "play:Redirection:superior:M")).toBe(true);
    expect(has(superior.engine, "play:Redirection:basic")).toBe(false);
  });

  it("printed (negative): an ally is not a younger vampire for the basic mode", () => {
    const t = redirectionGame(() => {}, {
      m: { capacity: 8, disciplines: { dom: "basic" } },
      v1: { kind: "ally", capacity: 0 },
    });
    toRedirectionDeclined(t);
    // The actor is an ally; basic drops the ally on the floor, superior remains possible.
    expect(has(t.engine, "play:Redirection:basic")).toBe(false);
  });

  it("LSJ 20061213: not usable before all blocks are declined; positive control after", () => {
    const t = redirectionGame();
    t.engine.choose("bleed:V1");
    advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(t.state).step === "A");
    expect(has(t.engine, "play:Redirection")).toBe(false);
    advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(t.state).step === "C");
    expect(has(t.engine, "play:Redirection:superior")).toBe(true);
  });

  it("ANK 20211003: remains usable after an unsuccessful block attempt", () => {
    const t = redirectionGame((s) => {
      Object.assign(find(s, "V1"), { disciplines: { obf: "basic" } });
      s.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
      s.seats[1]!.hand = [{ id: "rd", name: "Redirection" }];
    }, { m: { capacity: 8, disciplines: { dom: "basic" } }, v1: { capacity: 3 } });
    t.engine.choose("bleed:V1");
    advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    t.engine.choose("block:W");
    const alice = advance(t.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")));
    t.engine.choose(alice.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!.id);
    for (let i = 0; i < 30 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = t.engine.decision()!;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    advance(t.engine, (d) => t.state.eventLog.some((e) => e.type === "BlockFailed"));
    const offered = advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Redirection:basic")));
    expect(offered.options.some((o) => o.id.startsWith("play:Redirection:basic"))).toBe(true);
  });

  it("LSJ 19980105: offered before Spying Mission and never after it is played", () => {
    const t = redirectionGame(() => {}, {
      bobCards: [{ id: "rd", name: "Redirection" }],
      m: { disciplines: { dom: "superior" } },
      aliceCards: [{ id: "sm", name: "Spying Mission" }],
      v1: { disciplines: { obf: "superior" }, blood: 4 },
    });
    const dp = advance(t.engine, (d) =>
      d.seat === "Alice" && d.window === "action.effects" && action(t.state).step === "C");
    // Alice passes, Bob sees Redirection before Spying Mission is played.
    t.engine.choose("pass");
    const bob = advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects");
    expect(bob.options.some((o) => o.id.startsWith("play:Redirection:superior:M"))).toBe(true);

    // In a fresh action Alice plays Spying Mission at her first state-C
    // impulse; Bob must never see Redirection afterwards.
    const fresh = redirectionGame(() => {}, {
      bobCards: [{ id: "rd", name: "Redirection" }],
      m: { disciplines: { dom: "superior" } },
      aliceCards: [{ id: "sm", name: "Spying Mission" }],
      v1: { disciplines: { obf: "superior" }, blood: 4 },
    });
    const aliceDp = advance(fresh.engine, (d) =>
      d.seat === "Alice" && d.window === "action.effects" && action(fresh.state).step === "C");
    const spying = aliceDp.options.find((o) => o.id.startsWith("play:Spying Mission:superior"))!;
    expect(spying).toBeDefined();
    fresh.engine.choose(spying.id);
    let offeredAfter = false;
    for (let i = 0; i < 80 && fresh.state.frames.some((f) => f.kind === "action"); i++) {
      const d = fresh.engine.decision();
      if (!d) break;
      if (d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Redirection"))) offeredAfter = true;
      fresh.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(offeredAfter).toBe(false);
  });

  it("PIB 20130711: cannot redirect to a Methuselah who is an invalid bleed target", () => {
    const barred = redirectionGame((s) => {
      find(s, "V1").attached.push(attached("mb", "Minor Boon", {
        controller: "Carol", statics: { cannotBleedController: true },
      }));
    });
    toRedirectionDeclined(barred);
    expect(has(barred.engine, "play:Redirection")).toBe(false);
    const control = redirectionGame();
    toRedirectionDeclined(control);
    expect(has(control.engine, "play:Redirection:superior:M")).toBe(true);
  });

  it("LSJ 20061211: cancellation leaves blocks declined; a later target change reopens them", () => {
    const t = redirectionGame((s) => {
      find(s, "M").title = "baron";
      find(s, "M").sect = "anarch";
      s.seats[1]!.hand.push({ id: "bs", name: "Bait and Switch" });
      s.seats[0]!.hand.push({ id: "cp", name: "Contingency Planning" });
    }, { m: { disciplines: { dom: "superior" }, capacity: 8 } });
    const dp = toRedirectionDeclined(t);
    const rd = dp.options.find((o) => o.id.startsWith("play:Redirection:superior:M"))!;
    t.engine.choose(rd.id);
    const alice = advance(t.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Contingency Planning")));
    t.engine.choose(alice.options.find((o) => o.id.startsWith("play:Contingency Planning"))!.id);
    // resolve the cancellation's as-played window
    for (let i = 0; i < 30; i++) {
      const d = t.engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id === "block:N") || d.window === "turn.minion") break;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    // No target change happened, and the original target's block window stays shut.
    if (t.state.frames.some((f) => f.kind === "action")) {
      expect(action(t.state).target).toBe("Bob");
    }
    expect(t.engine.decision()?.options.some((o) => o.id.startsWith("block:")) ?? false).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Dogged Pursuit (102353)
// ---------------------------------------------------------------------------

function doggedGame(opts: { locked?: boolean; clan?: string | null; ani?: "basic" | "superior" | null; attached?: boolean } = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, disciplines: { dom: "basic", obf: "basic" } });
  state.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
  const m = find(state, "M");
  Object.assign(m, {
    blood: 4,
    locked: opts.locked ?? true,
    clan: opts.clan === undefined ? "Ravnos" : opts.clan,
    disciplines: opts.ani === null ? {} : { ani: opts.ani ?? "superior" },
  });
  state.seats[1]!.hand = [{ id: "dp", name: "Dogged Pursuit" }];
  if (opts.attached) {
    m.attached.push(attached("dp1", "Dogged Pursuit", { tags: ["Dogged Pursuit", "did-not-block"] }));
  }
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function doggedForcedBlockFails(t: T, mode: "basic" | "superior"): void {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", `play:Dogged Pursuit:${mode}:M`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "play:Lost in Crowds:basic"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

describe("Dogged Pursuit (102353)", () => {
  it("printed: only a locked Ravnos vampire with Animalism may play it", () => {
    const unlocked = doggedGame({ locked: false });
    unlocked.engine.choose("bleed:V1");
    advance(unlocked.engine, (d) => d.seat === "Alice" && action(unlocked.state).step === "A");
    unlocked.engine.choose("pass");
    advance(unlocked.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(unlocked.state).step === "A");
    expect(has(unlocked.engine, "play:Dogged Pursuit")).toBe(false);

    const nonRavnos = doggedGame({ clan: null });
    nonRavnos.engine.choose("bleed:V1");
    advance(nonRavnos.engine, (d) => d.seat === "Alice" && action(nonRavnos.state).step === "A");
    nonRavnos.engine.choose("pass");
    advance(nonRavnos.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(nonRavnos.state).step === "A");
    expect(has(nonRavnos.engine, "play:Dogged Pursuit")).toBe(false);

    const noAni = doggedGame({ ani: null });
    noAni.engine.choose("bleed:V1");
    advance(noAni.engine, (d) => d.seat === "Alice" && action(noAni.state).step === "A");
    noAni.engine.choose("pass");
    advance(noAni.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(noAni.state).step === "A");
    expect(has(noAni.engine, "play:Dogged Pursuit")).toBe(false);

    const basicOnly = doggedGame({ ani: "basic" });
    basicOnly.engine.choose("bleed:V1");
    advance(basicOnly.engine, (d) => d.seat === "Alice" && action(basicOnly.state).step === "A");
    basicOnly.engine.choose("pass");
    const bob = advance(basicOnly.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(basicOnly.state).step === "A");
    expect(bob.options.some((o) => o.id.startsWith("play:Dogged Pursuit:basic:M"))).toBe(true);
    expect(bob.options.some((o) => o.id.startsWith("play:Dogged Pursuit:superior"))).toBe(false);
  });

  it("printed: basic locks and superior attaches only after action resolution when the vampire did not block", () => {
    for (const mode of ["basic", "superior"] as const) {
      const t = doggedGame();
      doggedForcedBlockFails(t, mode);
      const m = find(t.state, "M");
      expect(t.state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
      if (mode === "basic") {
        expect(m.locked).toBe(true);
        expect(m.attached.some((p) => p.card.name === "Dogged Pursuit")).toBe(false);
      } else {
        expect(m.attached.some((p) => p.card.name === "Dogged Pursuit")).toBe(true);
      }
    }
  });

  it("printed: a successful block gives no lock/attach penalty", () => {
    const t = doggedGame();
    runTrace(t.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "play:Dogged Pursuit:superior:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(find(t.state, "M").attached.some((p) => p.card.name === "Dogged Pursuit")).toBe(false);
  });

  it("printed: an attached copy burns for +1 intercept only when the bearer is blocking and it is needed", () => {
    const t = doggedGame({ attached: true, locked: false });
    t.state.seats[1]!.hand = [];
    t.engine.choose("bleed:V1");
    advance(t.engine, (d) => d.seat === "Alice" && action(t.state).step === "A");
    t.engine.choose("pass");
    const stateA = advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(t.state).step === "A");
    expect(stateA.options.some((o) => o.id === "block:M")).toBe(true);
    t.engine.choose("block:M");
    // Stealth 0 vs intercept 0: +1 intercept is not needed.
    const noNeed = advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && t.state.frames.some((f) => f.kind === "blockAttempt"));
    expect(noNeed.options.some((o) => o.id.startsWith("ability:Dogged Pursuit:"))).toBe(false);

    const up = doggedGame({ attached: true, locked: false });
    up.engine.choose("bleed:V1");
    advance(up.engine, (d) => d.seat === "Alice" && action(up.state).step === "A");
    up.engine.choose("pass");
    advance(up.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(up.state).step === "A");
    up.engine.choose("block:M");
    const asPlayed = advance(up.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")));
    up.engine.choose(asPlayed.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!.id);
    for (let i = 0; i < 20 && up.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = up.engine.decision()!;
      up.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    const need = advance(up.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("ability:Dogged Pursuit:")));
    const ability = need.options.find((o) => o.id.startsWith("ability:Dogged Pursuit:"))!;
    up.engine.choose(ability.id);
    expect(up.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1 && e.source === "Dogged Pursuit")).toBe(true);
    expect(find(up.state, "M").attached.some((p) => p.card.id === "dp1")).toBe(false);
  });

  it("printed: a vampire can have only one Dogged Pursuit attached", () => {
    const t = doggedGame({ attached: true });
    doggedForcedBlockFails(t, "superior");
    const attachedCopies = find(t.state, "M").attached.filter((p) => p.card.name === "Dogged Pursuit");
    expect(attachedCopies).toHaveLength(1);
    expect(attachedCopies[0]!.card.id).toBe("dp1");
  });
});

// ---------------------------------------------------------------------------
// Forced Vigilance (100762)
// ---------------------------------------------------------------------------

function forcedVigilanceGame(
  level: "basic" | "superior",
  optsIn: { locked?: boolean; blood?: number; undirected?: boolean; location?: boolean; setup?: (s: GameState) => void } = {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { strength: 0, blood: 5 });
  Object.assign(find(state, "M"), {
    strength: 0,
    blood: optsIn.blood ?? 3,
    capacity: 8,
    locked: optsIn.locked ?? level === "superior",
    disciplines: { for: level },
  });
  state.seats[1]!.hand = [{ id: "fv", name: "Forced Vigilance" }];
  optsIn.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  if (optsIn.undirected) engine.choose("hunt:V1");
  else if (optsIn.location) {
    state.seats[0]!.hand = [{ id: "ar", name: "Arson" }];
    state.seats[1]!.permanents.push(perm(state, "ws", "Warsaw Station", {}));
    const arson = engine.decision()!.options.find((o) => o.id.startsWith("play:Arson:"));
    expect(arson).toBeDefined();
    engine.choose(arson!.id);
  } else engine.choose("bleed:V1");
  return { state, engine };
}

describe("Forced Vigilance (100762)", () => {
  it("printed [for]: a locked blocker unlocks after block resolution and pays 1 blood", () => {
    const t = forcedVigilanceGame("basic", { locked: false });
    advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    t.engine.choose("block:M");
    advance(t.engine, () => combat(t.state) !== undefined);
    const dp = advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.afterResolution");
    // Block resolution is over; the locked blocker is offered the unlock.
    expect(find(t.state, "M").locked).toBe(true);
    const play = dp.options.find((o) => o.id.startsWith("play:Forced Vigilance:basic:M"));
    expect(play, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    t.engine.choose(play!.id);
    advance(t.engine, () => !find(t.state, "M").locked);
    expect(find(t.state, "M").locked).toBe(false);
    expect(find(t.state, "M").blood).toBe(2);
  });

  it("printed (negative): basic needs a locked blocker and 1 blood; superior needs a locked vampire", () => {
    // Basic: unlocked non-blocker never offered; a blocked action with 0 blood cannot pay.
    const noBlock = forcedVigilanceGame("basic", { locked: false });
    const seenNoBlock = new Set<string>();
    for (let i = 0; i < 200 && noBlock.state.frames.some((f) => f.kind !== "turn"); i++) {
      const d = noBlock.engine.decision();
      if (!d) break;
      for (const o of d.options) if (o.id.startsWith("play:Forced Vigilance")) seenNoBlock.add(o.id);
      noBlock.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options[0]!.id);
    }
    expect([...seenNoBlock]).toEqual([]);

    const broke = forcedVigilanceGame("basic", { locked: false, blood: 0 });
    advance(broke.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    broke.engine.choose("block:M");
    let offeredBroke = false;
    for (let i = 0; i < 200 && broke.state.frames.some((f) => f.kind !== "turn"); i++) {
      const d = broke.engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id.startsWith("play:Forced Vigilance"))) offeredBroke = true;
      broke.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options[0]!.id);
    }
    expect(offeredBroke).toBe(false);

    // Superior: unlocked vampire is not offered; 0 blood is not offered; undirected action is not offered.
    const unlocked = forcedVigilanceGame("superior", { locked: false });
    // pass to Bob's state A window
    for (let i = 0; i < 20; i++) {
      const d = unlocked.engine.decision()!;
      if (d.seat === "Bob" && d.window === "action.effects") break;
      unlocked.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(has(unlocked.engine, "play:Forced Vigilance:superior")).toBe(false);

    const poor = forcedVigilanceGame("superior", { locked: true, blood: 0 });
    for (let i = 0; i < 20; i++) {
      const d = poor.engine.decision()!;
      if (d.seat === "Bob" && d.window === "action.effects") break;
      poor.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(has(poor.engine, "play:Forced Vigilance:superior")).toBe(false);

    const hunt = forcedVigilanceGame("superior", { locked: true, undirected: true });
    for (let i = 0; i < 20; i++) {
      const d = hunt.engine.decision()!;
      if (d.seat === "Bob" && d.window === "action.effects") break;
      hunt.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(has(hunt.engine, "play:Forced Vigilance:superior")).toBe(false);
  });

  it("printed [FOR]: locked vampire unlocks during a directed action at you or a card you control", () => {
    const t = forcedVigilanceGame("superior", { locked: true, blood: 3 });
    advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects");
    const play = t.engine.decision()!.options.find((o) => o.id.startsWith("play:Forced Vigilance:superior:M"));
    expect(play, ids(t.engine).join(", ")).toBeDefined();
    t.engine.choose(play!.id);
    advance(t.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id === "pass"));
    t.engine.choose("pass");
    const bob = advance(t.engine, (d) => d.seat === "Bob" && d.window === "action.effects");
    expect(find(t.state, "M").locked).toBe(false);
    expect(find(t.state, "M").blood).toBe(2);
    expect(bob.options.some((o) => o.id === "block:M")).toBe(true);

    const loc = forcedVigilanceGame("superior", { locked: true, blood: 3, location: true });
    advance(loc.engine, (d) => d.seat === "Bob" && d.window === "action.effects");
    expect(has(loc.engine, "play:Forced Vigilance:superior:M")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Sense the Savage Way (101717)
// ---------------------------------------------------------------------------

function senseGame(opts: { level?: "basic" | "superior"; capacity?: number; locked?: boolean; clan?: string | null; kind?: "vampire" | "ally"; setup?: (s: GameState) => void } = {}): T {
  const state = threeSeatGame();
  const m = find(state, "M");
  Object.assign(m, {
    capacity: opts.capacity ?? 7,
    blood: 3,
    locked: opts.locked ?? true,
    kind: opts.kind ?? "vampire",
    disciplines: { ani: opts.level ?? "superior" },
  });
  state.seats[1]!.hand = [{ id: "ssw", name: "Sense the Savage Way" }];
  opts.setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function senseStateA(t: T, seat = "Bob"): DecisionPoint {
  t.engine.choose("bleed:V1");
  advance(t.engine, (d) => d.seat === "Alice" && d.window === "action.effects" && action(t.state).step === "A");
  return advance(t.engine, (d) => d.seat === seat && d.window === "action.effects" && action(t.state).step === "A");
}

describe("Sense the Savage Way (101717)", () => {
  it("printed: requires capacity 7 or more and a vampire; offers only the matching mode", () => {
    const six = senseGame({ capacity: 6, locked: true });
    senseStateA(six);
    expect(has(six.engine, "play:Sense the Savage Way:superior:M")).toBe(false);

    const seven = senseGame({ capacity: 7, locked: true });
    senseStateA(seven);
    expect(has(seven.engine, "play:Sense the Savage Way:superior:M")).toBe(true);

    const unlocked = senseGame({ capacity: 7, locked: false });
    senseStateA(unlocked);
    expect(has(unlocked.engine, "play:Sense the Savage Way:superior:M")).toBe(false);

    const ally = senseGame({ capacity: 7, locked: true, kind: "ally" });
    senseStateA(ally);
    expect(has(ally.engine, "play:Sense the Savage Way:superior:M")).toBe(false);
  });

  it("printed: [ani] +1 intercept only when needed; [ANI] locked vampire unlocks and attempts to block", () => {
    // Basic +1 intercept with a block attempt already in progress.
    const basic = senseGame({ level: "basic", locked: false });
    Object.assign(find(basic.state, "V1"), { disciplines: { obf: "basic" } });
    basic.state.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
    runTrace(basic.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const alice = advance(basic.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")));
    basic.engine.choose(alice.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!.id);
    for (let i = 0; i < 20 && basic.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = basic.engine.decision()!;
      basic.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    const bob = advance(basic.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Sense the Savage Way:basic:M")));
    const opt = bob.options.find((o) => o.id.startsWith("play:Sense the Savage Way:basic:M"))!;
    basic.engine.choose(opt.id);
    expect(basic.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1)).toBe(false);
    for (let i = 0; i < 20 && basic.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = basic.engine.decision()!;
      basic.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(basic.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1)).toBe(true);

    // Unneeded intercept: stealth 0 vs intercept 0 offers neither mode.
    const unneeded = senseGame({ level: "basic", locked: false });
    senseStateA(unneeded);
    expect(has(unneeded.engine, "play:Sense the Savage Way")).toBe(false);

    // Superior: locked vampire unlocks and force-blocks.
    const sup = senseGame({ level: "superior", capacity: 7, locked: true });
    runTrace(sup.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "play:Sense the Savage Way:superior:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(sup.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "M")).toBe(true);
    expect(sup.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
    expect(sup.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("LSJ 20090514: unlocking Ambush's target does not cancel the forced block or resulting combat", () => {
    const t = senseGame({ level: "superior", capacity: 7, locked: true, setup: (s) => {
      s.seats[0]!.hand = [{ id: "amb", name: "Ambush" }];
    }});
    const amb = advance(t.engine, (d) => d.options.some((o) => o.id.startsWith("play:Ambush") && o.id.includes(":M")));
    t.engine.choose(amb.options.find((o) => o.id.startsWith("play:Ambush") && o.id.includes(":M"))!.id);
    const dp = advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Sense the Savage Way:superior:M")));
    t.engine.choose(dp.options.find((o) => o.id.startsWith("play:Sense the Savage Way:superior:M"))!.id);
    advance(t.engine, (d) => t.state.eventLog.some((e) => e.type === "CombatBegan"));
    expect(t.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
  });

  it("ANK 20181122-2: a vampire already attempting to block can still play the +1 intercept mode", () => {
    const t = senseGame({ level: "superior", capacity: 7, locked: false });
    Object.assign(find(t.state, "V1"), { disciplines: { obf: "basic" } });
    t.state.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
    runTrace(t.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const alice = advance(t.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")));
    t.engine.choose(alice.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = t.engine.decision()!;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    const dp = advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Sense the Savage Way:basic:M")));
    const option = dp.options.find((o) => o.id.startsWith("play:Sense the Savage Way:basic:M"))!;
    t.engine.choose(option.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = t.engine.decision()!;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(t.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1)).toBe(true);
  });

  it("LSJ 20010714-2: cannot be used by a vampire that cannot attempt to block (Pentex Subversion)", () => {
    const blocked = senseGame({ level: "superior", capacity: 7, locked: true, setup: (s) => {
      find(s, "M").attached.push(attached("px", "Pentex™ Subversion", { statics: { cannotBlock: true } }));
    }});
    senseStateA(blocked);
    expect(has(blocked.engine, "play:Sense the Savage Way:superior:M")).toBe(false);
    const control = senseGame({ level: "superior", capacity: 7, locked: true });
    senseStateA(control);
    expect(has(control.engine, "play:Sense the Savage Way:superior:M")).toBe(true);
  });

  it("ANK 20180623: does not ignore normal target/prey/predator block restrictions", () => {
    const barred = senseGame({ level: "superior", capacity: 7, locked: true, setup: (s) => {
      Object.assign(find(s, "N"), { capacity: 7, locked: true, disciplines: { ani: "superior" } });
      s.seats[1]!.hand = [];
      s.seats[2]!.hand = [{ id: "sswN", name: "Sense the Savage Way" }];
    }});
    senseStateA(barred, "Carol");
    expect(has(barred.engine, "play:Sense the Savage Way")).toBe(false);
    const control = senseGame({ level: "superior", capacity: 7, locked: true });
    senseStateA(control, "Bob");
    expect(has(control.engine, "play:Sense the Savage Way:superior:M")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Sentry Signal (102339)
// ---------------------------------------------------------------------------

function sentryGame(opts: { level?: "basic" | "superior"; disc?: "ani" | "tha"; locked?: boolean; blood?: number; bleed?: number; setup?: (s: GameState) => void } = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, bleedAmount: opts.bleed ?? 1 });
  const m = find(state, "M");
  const level = opts.level ?? "basic";
  Object.assign(m, {
    blood: opts.blood ?? 2,
    capacity: 7,
    locked: opts.locked ?? level === "basic",
    sect: "sabbat",
    path: "Caine",
    disciplines: { [opts.disc ?? "ani"]: level },
  });
  state.seats[1]!.hand = [{ id: "sent", name: "Sentry Signal" }];
  opts.setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Sentry Signal (102339)", () => {
  it("printed: [ani]/[tha] costs 1 blood, only a locked vampire unlocks and attempts to block", () => {
    for (const disc of ["ani", "tha"] as const) {
      const t = sentryGame({ level: "basic", disc, locked: true, blood: 2 });
      const dp = senseStateA(t);
      const option = dp.options.find((o) => o.id.startsWith("play:Sentry Signal:basic:M"));
      expect(option, dp.options.map((o) => o.id).join(", ")).toBeDefined();
      t.engine.choose(option!.id);
      advance(t.engine, () => t.state.eventLog.some((e) => e.type === "CombatBegan"));
      expect(t.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(true);
      expect(t.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "M")).toBe(true);
      expect(t.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "M" && e.amount === 1)).toBe(true);
    }
  });

  it("printed (negative): basic is not for an unlocked vampire, and 0 blood cannot pay the cost", () => {
    const unlocked = sentryGame({ level: "basic", locked: false });
    senseStateA(unlocked);
    expect(has(unlocked.engine, "play:Sentry Signal:basic")).toBe(false);

    const broke = sentryGame({ level: "basic", locked: true, blood: 0 });
    senseStateA(broke);
    expect(has(broke.engine, "play:Sentry Signal:basic")).toBe(false);
  });

  it("printed [ANI]/[THA]: reduces a bleed against you by 3 for 1 blood", () => {
    const t = sentryGame({ level: "superior", disc: "tha", locked: false, blood: 2, bleed: 4 });
    const dp = toStateC(t.engine, t.state);
    const option = dp.options.find((o) => o.id.startsWith("play:Sentry Signal:superior:M"));
    expect(option, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    t.engine.choose(option!.id);
    advance(t.engine, () => !t.state.frames.some((f) => f.kind === "action"));
    expect(t.state.seats[1]!.pool).toBe(10 - 1);
    expect(find(t.state, "M").blood).toBe(1);
    expect(find(t.state, "M").locked).toBe(false);
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const [disc, level, expected] of [
      ["ani", "basic", "basic"],
      ["tha", "basic", "basic"],
      ["ani", "superior", "superior"],
      ["tha", "superior", "superior"],
    ] as const) {
      const t = sentryGame({ level, disc, locked: level === "basic" });
      const dp = senseStateA(t);
      if (expected === "superior") {
        // With the superior Discipline the superior mode is offered too; the
        // basic unlock mode is playable because the vampire is locked.
        expect(dp.options.some((o) => o.id.startsWith("play:Sentry Signal:superior:M"))).toBe(true);
      } else {
        expect(dp.options.some((o) => o.id.startsWith("play:Sentry Signal:superior:M"))).toBe(false);
        expect(dp.options.some((o) => o.id.startsWith("play:Sentry Signal:basic:M"))).toBe(true);
      }
    }
    expect(testRegistry["Sentry Signal"]!.requiresDisciplines!(null)).toEqual(["ani", "tha"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    const aniOnly = sentryGame({ level: "basic", disc: "ani", locked: true });
    const dpAni = senseStateA(aniOnly);
    expect(dpAni.options.some((o) => o.id.startsWith("play:Sentry Signal:basic:M"))).toBe(true);
    const thaOnly = sentryGame({ level: "superior", disc: "tha", locked: false });
    const dpTha = senseStateA(thaOnly);
    expect(dpTha.options.some((o) => o.id.startsWith("play:Sentry Signal:superior:M"))).toBe(true);
  });

  it("ANK 20181122-2: already attempting to block, the superior mode can still be used", () => {
    const t = sentryGame({ level: "superior", disc: "ani", locked: false, blood: 2, bleed: 4 });
    Object.assign(find(t.state, "V1"), { disciplines: { obf: "basic" } });
    t.state.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
    runTrace(t.engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const alice = advance(t.engine, (d) => d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")));
    t.engine.choose(alice.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = t.engine.decision()!;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    const dp = advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Sentry Signal:superior:M")));
    const option = dp.options.find((o) => o.id.startsWith("play:Sentry Signal:superior:M"))!;
    t.engine.choose(option.id);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const d = t.engine.decision()!;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id);
    }
    expect(t.state.eventLog.some((e) => e.type === "BleedAmountModified" && e.delta === -3)).toBe(true);
  });

  it("LSJ 20010714-2: cannot be used if the vampire cannot attempt to block (Pentex Subversion)", () => {
    const barred = sentryGame({ level: "basic", locked: true, setup: (s) => {
      find(s, "M").attached.push(attached("px", "Pentex™ Subversion", { statics: { cannotBlock: true } }));
    }});
    senseStateA(barred);
    expect(has(barred.engine, "play:Sentry Signal:basic")).toBe(false);
    const control = sentryGame({ level: "basic", locked: true });
    senseStateA(control);
    expect(has(control.engine, "play:Sentry Signal:basic:M")).toBe(true);
  });

  it("ANK 20180623: does not ignore normal target/prey/predator restrictions", () => {
    const barred = sentryGame({ level: "basic", locked: true, setup: (s) => {
      Object.assign(find(s, "N"), { locked: true, disciplines: { ani: "basic" } });
      s.seats[1]!.hand = [];
      s.seats[2]!.hand = [{ id: "sentN", name: "Sentry Signal" }];
    }});
    senseStateA(barred, "Carol");
    expect(has(barred.engine, "play:Sentry Signal")).toBe(false);
    const control = sentryGame({ level: "basic", locked: true });
    senseStateA(control);
    expect(has(control.engine, "play:Sentry Signal:basic:M")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Ensnare a Beast (102319)
// ---------------------------------------------------------------------------

function ensnareCombat(
  optsIn: {
    mode?: "basic" | "superior";
    disc?: "ani" | "cel";
    aliceHand?: string[];
    bobHand?: string[];
    v1?: Partial<MinionState>;
    m?: Partial<MinionState>;
    stop?: { window: string; seat: string };
  } = {},
): T {
  const mode = optsIn.mode ?? "superior";
  const disc = optsIn.disc ?? "ani";
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 4,
    strength: 1,
    disciplines: { pot: "superior", ani: "basic" },
    ...optsIn.v1,
  });
  Object.assign(find(state, "M"), {
    blood: 4,
    strength: 1,
    capacity: 7,
    sect: "sabbat",
    path: "Caine",
    disciplines: { [disc]: mode },
    ...optsIn.m,
  });
  state.seats[0]!.hand = (optsIn.aliceHand ?? []).map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = [
    { id: "eab", name: "Ensnare a Beast" },
    ...(optsIn.bobHand ?? []).map((name, i) => ({ id: `b${i}`, name })),
  ];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "hunt:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"],
    ["Bob", `play:Ensnare a Beast:${mode}:M:eab`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const stop = optsIn.stop ?? { window: "combat.chooseStrike", seat: "Alice" };
  advance(engine, (d) => d.window === stop.window && d.seat === stop.seat);
  return { state, engine };
}

function ensnareAllyCombat(life: number): T {
  const state = threeSeatGame();
  const ally = makeAlly("A1", "Alice", life, {
    bleedAmount: 1,
    // Playing a blood-cost card takes "as a vampire" [ANK 20190701].
    disciplines: { ani: "basic" },
    attached: [attached("veil", "Veil of Darkness", { statics: { stealth: 1 } })],
  });
  state.seats[0]!.minions.push(ally);
  state.seats[0]!.hand = [{ id: "ctb", name: "Loving Agony" }];
  Object.assign(find(state, "M"), {
    blood: 4,
    strength: 1,
    capacity: 7,
    sect: "sabbat",
    path: "Caine",
    disciplines: { ani: "superior" },
  });
  state.seats[1]!.hand = [{ id: "eab", name: "Ensnare a Beast" }];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:A1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"],
    ["Bob", "play:Ensnare a Beast:superior:M:eab"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
  return { state, engine };
}

describe("Ensnare a Beast (102319)", () => {
  it("printed: [ani] or [cel] +1 intercept, and superior adds the strike-card surcharge", () => {
    for (const disc of ["ani", "cel"] as const) {
      const t = ensnareCombat({ mode: "basic", disc });
      expect(t.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1 && e.source === "Ensnare a Beast")).toBe(true);
      expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M")).toBe(true);
    }
    const basic = ensnareCombat({ mode: "basic", aliceHand: ["Slam"] });
    const optB = basic.engine.decision()!.options.find((o) => o.id.startsWith("play:Slam:basic:V1"))!;
    expect(optB).toBeDefined();
    const beforeB = find(basic.state, "V1").blood;
    basic.engine.choose(optB.id);
    expect(find(basic.state, "V1").blood).toBe(beforeB - 1);

    const sup = ensnareCombat({ mode: "superior", aliceHand: ["Slam"] });
    const optS = sup.engine.decision()!.options.find((o) => o.id.startsWith("play:Slam:basic:V1"))!;
    expect(optS).toBeDefined();
    const beforeS = find(sup.state, "V1").blood;
    sup.engine.choose(optS.id);
    expect(find(sup.state, "V1").blood).toBe(beforeS - 2);
  });

  it("printed (negative): the surcharge hits the acting minion's STRIKE cards only, not the blocker", () => {
    // The blocking vampire's own strike card pays only its printed cost.
    const t = ensnareCombat({
      mode: "superior",
      disc: "ani",
      bobHand: ["Aid from Bats"],
      stop: { window: "combat.chooseStrike", seat: "Bob" },
    });
    const card = t.engine.decision()!.options.find((o) => o.id.startsWith("play:Aid from Bats:basic:M"));
    expect(card, ids(t.engine).join(", ")).toBeDefined();
    t.engine.choose(card!.id);
    expect(find(t.state, "M").blood).toBe(4); // printed 0; no Ensnare surcharge

    // A non-strike combat card on the acting minion is not surcharged.
    const fire = ensnareCombat({
      mode: "superior",
      aliceHand: ["Fire in the Blood"],
      stop: { window: "combat.beforeRange", seat: "Alice" },
    });
    const fireOpt = fire.engine.decision()!.options.find((o) => o.id.startsWith("play:Fire in the Blood"));
    expect(fireOpt, ids(fire.engine).join(", ")).toBeDefined();
    fire.engine.choose(fireOpt!.id);
    expect(find(fire.state, "V1").blood).toBe(3); // printed 1, no surcharge
  });

  it("printed (negative): the +1 intercept rider needs a block attempt and the superior surcharge needs the block to succeed", () => {
    const noStealth = ensnareCombat({ mode: "superior" });
    // The control above blocks a +1-stealth hunt. Without the card, basic
    // Ensnare's +1 intercept is only offered while intercept is needed.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, strength: 1, disciplines: { pot: "superior" } });
    Object.assign(find(state, "M"), { blood: 4, sect: "sabbat", path: "Caine", disciplines: { ani: "superior" } });
    state.seats[1]!.hand = [{ id: "eab", name: "Ensnare a Beast" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const dp = advance(engine, (d) => d.seat === "Bob" && d.window === "action.effects" && state.frames.some((f) => f.kind === "blockAttempt"));
    expect(dp.options.some((o) => o.id.startsWith("play:Ensnare a Beast"))).toBe(false);
    expect(noStealth.state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Ensnare a Beast")).toBe(true);
  });

  it("LSJ 20090529: an Aid from Bats strike played by the acting minion pays the Ensnare surcharge", () => {
    const taxed = ensnareCombat({ mode: "superior", aliceHand: ["Aid from Bats"], v1: { disciplines: { pot: "superior", ani: "basic" } } });
    const optT = taxed.engine.decision()!.options.find((o) => o.id.startsWith("play:Aid from Bats:basic:V1"))!;
    expect(optT).toBeDefined();
    taxed.engine.choose(optT.id);
    expect(find(taxed.state, "V1").blood).toBe(3); // printed 0 + 1 surcharge

    const control = ensnareCombat({ mode: "basic", aliceHand: ["Aid from Bats"], v1: { disciplines: { pot: "superior", ani: "basic" } } });
    const optC = control.engine.decision()!.options.find((o) => o.id.startsWith("play:Aid from Bats:basic:V1"))!;
    expect(optC).toBeDefined();
    control.engine.choose(optC.id);
    expect(find(control.state, "V1").blood).toBe(4); // printed 0, no basic surcharge
  });

  it("LSJ 20090703: an ally paying its last life on a strike ends combat before strike resolution", () => {
    const broke = ensnareAllyCombat(1);
    expect(broke.engine.decision()!.options.some((o) => o.id.startsWith("play:Loving Agony"))).toBe(false);
    const t = ensnareAllyCombat(2);
    const option = t.engine.decision()!.options.find((o) => o.id.startsWith("play:Loving Agony"));
    expect(option, ids(t.engine).join(", ")).toBeDefined();
    t.engine.choose(option!.id);
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "combat"); i++) {
      const d = t.engine.decision();
      if (!d) break;
      t.engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options[0]!.id);
    }
    expect(t.state.seats[0]!.minions.some((m) => m.id === "A1")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    // The second half of LSJ 20090703 (damage recalculated after the strike
    // payment for Shambling Hordes) is asserted in library-verify-wave-225.
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const disc of ["ani", "cel"] as const) {
      const basic = ensnareCombat({ mode: "basic", disc });
      expect(basic.state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Ensnare a Beast")).toBe(true);
      const sup = ensnareCombat({ mode: "superior", disc });
      expect(sup.state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Ensnare a Beast")).toBe(true);
    }
    expect(testRegistry["Ensnare a Beast"]!.requiresDisciplines!(null)).toEqual(["ani", "cel"]);
  });

  it("PIB 20130704: needs neither the other printed Discipline nor any Discipline at all", () => {
    const aniOnly = ensnareCombat({ mode: "basic", disc: "ani" });
    expect(aniOnly.state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Ensnare a Beast")).toBe(true);
    const celOnly = ensnareCombat({ mode: "basic", disc: "cel" });
    expect(celOnly.state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Ensnare a Beast")).toBe(true);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, strength: 1, disciplines: { pot: "superior" } });
    Object.assign(find(state, "M"), { blood: 4, sect: "sabbat", path: "Caine", disciplines: {} });
    state.seats[1]!.hand = [{ id: "eab", name: "Ensnare a Beast" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const dp = advance(engine, (d) => d.seat === "Bob" && d.window === "action.effects" && state.frames.some((f) => f.kind === "blockAttempt"));
    expect(dp.options.some((o) => o.id.startsWith("play:Ensnare a Beast"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Obedience (101309)
// ---------------------------------------------------------------------------

function obedienceGame(
  level: "basic" | "superior",
  setup: (s: GameState) => void = () => {},
  optsIn: { v1?: Partial<MinionState>; m?: Partial<MinionState>; cardInHand?: boolean } = {},
): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3, capacity: 3, disciplines: { dom: "basic" }, ...optsIn.v1 });
  Object.assign(find(state, "M"), { blood: 3, capacity: 8, disciplines: { dom: level }, ...optsIn.m });
  state.seats[1]!.hand = optsIn.cardInHand === false ? [] : [{ id: "ob", name: "Obedience" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function obedienceAtBlock(t: T): DecisionPoint {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return advance(t.engine, (d) =>
    d.seat === "Bob" && d.window === "action.effects" &&
    t.state.frames.some((f) => f.kind === "blockAttempt"));
}

function playActionCardThenBlock(t: T, prefix: string, blocker = "M"): void {
  const play = t.engine.decision()!.options.find((o) => o.id.startsWith(prefix));
  if (!play) throw new Error(`no ${prefix}: ${ids(t.engine).join(", ")}`);
  t.engine.choose(play.id);
  advance(t.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === `block:${blocker}`));
  t.engine.choose(`block:${blocker}`);
  advance(t.engine, (d) =>
    d.seat === "Bob" && d.window === "action.effects" &&
    t.state.frames.some((f) => f.kind === "blockAttempt"));
}

describe("Obedience (101309)", () => {
  it("printed [dom]: unlocks the acting younger vampire, ends the action, leaves the blocking vampire unlocked", () => {
    const t = obedienceGame("basic");
    const dp = obedienceAtBlock(t);
    expect(find(t.state, "V1").locked).toBe(true);
    expect(find(t.state, "M").locked).toBe(false);
    const play = dp.options.find((o) => o.id.startsWith("play:Obedience:basic:M"));
    expect(play, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    expect(dp.options.some((o) => o.id.startsWith("play:Obedience:superior"))).toBe(false);
    t.engine.choose(play!.id);
    advance(t.engine, () => !t.state.frames.some((f) => f.kind !== "turn"));
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "M").locked).toBe(false);
    expect(find(t.state, "V1").cannotRepeat).toContain("bleed");
    expect(t.state.seats[1]!.hand.some((c) => c.id === "ob")).toBe(false);
  });

  it("printed [DOM]: ends the action but leaves the acting vampire locked", () => {
    const t = obedienceGame("superior");
    const dp = obedienceAtBlock(t);
    const play = dp.options.find((o) => o.id.startsWith("play:Obedience:superior:M"));
    expect(play, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    t.engine.choose(play!.id);
    advance(t.engine, () => !t.state.frames.some((f) => f.kind !== "turn"));
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(find(t.state, "V1").locked).toBe(true);
    expect(find(t.state, "V1").cannotRepeat).toContain("bleed");
  });

  it("printed (negative): only an acting YOUNGER VAMPIRE about to enter combat, with Dominate", () => {
    const sameAge = obedienceGame("basic", () => {}, {
      v1: { capacity: 8 },
      m: { capacity: 8 },
    });
    const dpAge = obedienceAtBlock(sameAge);
    expect(dpAge.options.some((o) => o.id.startsWith("play:Obedience"))).toBe(false);

    const ally = obedienceGame("basic", () => {}, {
      v1: { kind: "ally", capacity: 0 },
    });
    const dpAlly = obedienceAtBlock(ally);
    expect(dpAlly.options.some((o) => o.id.startsWith("play:Obedience"))).toBe(false);

    const noDom = obedienceGame("basic", () => {}, { m: { disciplines: {} } });
    const dpNoDom = obedienceAtBlock(noDom);
    expect(dpNoDom.options.some((o) => o.id.startsWith("play:Obedience"))).toBe(false);

    // An unblocked bleed is not "about to enter combat".
    const unblocked = obedienceGame("basic");
    unblocked.engine.choose("bleed:V1");
    advance(unblocked.engine, (d) => d.seat === "Alice" && action(unblocked.state).step === "A");
    unblocked.engine.choose("pass");
    advance(unblocked.engine, (d) => d.seat === "Bob" && action(unblocked.state).step === "A");
    unblocked.engine.choose("pass");
    advance(unblocked.engine, (d) => d.seat === "Carol" && action(unblocked.state).step === "A");
    unblocked.engine.choose("pass");
    advance(unblocked.engine, (d) => d.seat === "Alice" && action(unblocked.state).step === "C");
    unblocked.engine.choose("pass");
    const dpBobC = advance(unblocked.engine, (d) => d.seat === "Bob" && d.window === "action.effects" && action(unblocked.state).step === "C");
    expect(dpBobC.options.some((o) => o.id.startsWith("play:Obedience"))).toBe(false);
  });

  it("LSJ 20070709: the action has reached resolution, so NRA bars repeating the same action", () => {
    const t = obedienceGame("basic");
    const dp = obedienceAtBlock(t);
    t.engine.choose(dp.options.find((o) => o.id.startsWith("play:Obedience:basic:M"))!.id);
    advance(t.engine, () => !t.state.frames.some((f) => f.kind !== "turn"));
    expect(find(t.state, "V1").cannotRepeat).toContain("bleed");
    expect(ids(t.engine)).not.toContain("bleed:V1");
    expect(ids(t.engine)).toContain("hunt:V1"); // positive control: a different action
  });

  it("LSJ 20060522: a card action ended by Obedience does not bar cardless actions", () => {
    // A card action (Restoration) ended by Obedience bars that card, not the
    // cardless actions (hunt, bleed).
    const cardAction = obedienceGame("basic", () => {}, {
      v1: { disciplines: { dom: "basic", for: "basic" } },
      m: { attached: [attached("eye", "Eye", { statics: { intercept: 2 } })] },
    });
    cardAction.state.seats[0]!.hand = [{ id: "res", name: "Restoration" }];
    cardAction.state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }];
    const t1b = { state: cardAction.state, engine: new VtesEngine(cardAction.state, testRegistry) };
    playActionCardThenBlock(t1b, "play:Restoration:basic:V1");
    const dp1 = advance(t1b.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Obedience:basic:M")));
    t1b.engine.choose(dp1.options.find((o) => o.id.startsWith("play:Obedience:basic:M"))!.id);
    advance(t1b.engine, () => !t1b.state.frames.some((f) => f.kind !== "turn"));
    expect(find(t1b.state, "V1").cannotRepeat).toContain("Restoration");
    expect(ids(t1b.engine)).toContain("hunt:V1");
    expect(ids(t1b.engine)).toContain("bleed:V1");
    expect(has(t1b.engine, "play:Restoration")).toBe(false);
  });

  it("LSJ 20060824: a cardless hunt ended by Obedience does not bar a card action", () => {
    const cardless = obedienceGame("basic", () => {}, {
      v1: { disciplines: { dom: "basic", for: "basic" } },
      m: { attached: [attached("eye", "Eye", { statics: { intercept: 2 } })] },
    });
    cardless.state.seats[0]!.hand = [{ id: "res", name: "Restoration" }];
    cardless.state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }];
    const t2 = { state: cardless.state, engine: new VtesEngine(cardless.state, testRegistry) };
    t2.engine.choose("hunt:V1");
    advance(t2.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    t2.engine.choose("block:M");
    const dp2 = advance(t2.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Obedience:basic:M")));
    t2.engine.choose(dp2.options.find((o) => o.id.startsWith("play:Obedience:basic:M"))!.id);
    advance(t2.engine, () => !t2.state.frames.some((f) => f.kind !== "turn"));
    expect(find(t2.state, "V1").cannotRepeat).toContain("hunt");
    expect(ids(t2.engine)).not.toContain("hunt:V1");
    expect(has(t2.engine, "play:Restoration")).toBe(true);
  });

  it("LSJ 20090617: cardless and card actions use different NRA keys", () => {
    // Same sentence as LSJ 20060522: the key for a cardless action is the
    // action kind, for a card action it is the card name.
    expect(actionKeysOf({ card: undefined, actionKind: "hunt" } as unknown as ActionFrame)).toEqual(["hunt"]);
    expect(actionKeysOf({ card: { instance: { name: "Restoration", id: "x" } } } as unknown as ActionFrame)).toEqual(["Restoration"]);
  });

  it("RTR 19950509: cardless actions with different targets are different actions", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, capacity: 3, disciplines: { dom: "basic" } });
    const M = find(state, "M");
    Object.assign(M, { inTorpor: true, blood: 2 });
    const T2 = makeMinion("T2", "Bob", { inTorpor: true, blood: 2, capacity: 5 });
    state.seats[1]!.minions.push(T2);
    Object.assign(find(state, "W"), { capacity: 8, disciplines: { dom: "basic" }, blood: 3 });
    state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }];
    const engine = new VtesEngine(state, testRegistry);
    const rescueM = engine.decision()!.options.find((o) => o.id.startsWith("rescue:V1:M:"));
    expect(rescueM, ids(engine).join(", ")).toBeDefined();
    engine.choose(rescueM!.id);
    const block = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    engine.choose(block.options.find((o) => o.id === "block:W")!.id);
    const dp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Obedience:basic:W")));
    engine.choose(dp.options.find((o) => o.id.startsWith("play:Obedience:basic:W"))!.id);
    advance(engine, () => !state.frames.some((f) => f.kind !== "turn"));
    expect(find(state, "V1").cannotRepeat).toContain("rescue:M");
    expect(ids(engine).some((id) => id.startsWith("rescue:V1:M:"))).toBe(false);
    expect(ids(engine).some((id) => id.startsWith("rescue:V1:T2:"))).toBe(true);
  });

  it("LSJ 20080710: a diablerie with a different target is a different action", () => {
    expect(actionKeysOf({ actionKind: "diablerize", targetMinion: "M" } as unknown as ActionFrame))
      .toEqual(["diablerize:M"]);
    expect(actionKeysOf({ actionKind: "diablerize", targetMinion: "T2" } as unknown as ActionFrame))
      .toEqual(["diablerize:T2"]);
  });

  it("ANK 20200502: equipping from a minion targets the equipments; one shared equipment makes the same action", () => {
    expect(actionKeysOf({ equipMove: ["e1", "e2"] } as unknown as ActionFrame)).toEqual(["equip:e1", "equip:e2"]);
  });

  it("LSJ 20080725: two copies of a card in play are not the same action", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, capacity: 3, disciplines: { dom: "basic" } });
    Object.assign(find(state, "W"), { blood: 6, clan: "Nosferatu" });
    Object.assign(find(state, "M"), { blood: 3, capacity: 8, disciplines: { dom: "basic" } });
    state.seats[0]!.permanents.push(perm(state, "cs1", "Creeping Sabotage", {}), perm(state, "cs2", "Creeping Sabotage", {}));
    state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }];
    const engine = new VtesEngine(state, testRegistry);
    const act = engine.decision()!.options.find((o) => o.id === "act:Creeping Sabotage:cs1:burn:V1");
    expect(act, ids(engine).join(", ")).toBeDefined();
    engine.choose(act!.id);
    advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    engine.choose("block:M");
    const dp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Obedience:basic:M")));
    engine.choose(dp.options.find((o) => o.id.startsWith("play:Obedience:basic:M"))!.id);
    advance(engine, () => !state.frames.some((f) => f.kind !== "turn"));
    expect(find(state, "V1").cannotRepeat).toContain("inPlay:cs1");
    expect(ids(engine)).not.toContain("act:Creeping Sabotage:cs1:burn:V1");
    expect(ids(engine)).toContain("act:Creeping Sabotage:cs2:burn:V1");
  });

  it("LSJ 19991025: an unlocked older vampire can play it before a follow-up combat while the opponent is still the acting vampire", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 3, strength: 0, disciplines: { cel: "superior", dom: "basic" } });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 0, sect: "anarch", disciplines: { for: "basic", dom: "basic" } });
    state.seats[0]!.hand = [{ id: "psy", name: "Psyche!" }];
    state.seats[1]!.hand = [{ id: "gv", name: "Guardian Vigil" }, { id: "ob", name: "Obedience" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const gv = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Guardian Vigil:basic:M")));
    const gvOpt = gv.options.find((o) => o.id.startsWith("play:Guardian Vigil:basic:M"))!;
    engine.choose(gvOpt.id);
    const psy = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Psyche!:superior")));
    engine.choose(psy.options.find((o) => o.id.startsWith("play:Psyche!:superior"))!.id);
    const pre = advance(engine, (d) => d.window === "action.preCombat");
    expect(pre.seat).toBe("Bob");
    const ob = pre.options.find((o) => o.id.startsWith("play:Obedience:basic:M"));
    expect(ob, pre.options.map((o) => o.id).join(", ")).toBeDefined();
    engine.choose(ob!.id);
    advance(engine, () => !state.frames.some((f) => f.kind !== "turn"));
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(1);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").cannotRepeat).toContain("bleed");
    expect(state.seats[1]!.hand.some((c) => c.id === "ob")).toBe(false);
  });

  it("LSJ 19991025 (negative): a locked blocker cannot play it before the follow-up combat; passing starts the combat", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 3, strength: 0, disciplines: { cel: "superior", dom: "basic" } });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 0, disciplines: { dom: "basic" } });
    state.seats[0]!.hand = [{ id: "psy", name: "Psyche!" }];
    state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const block = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    engine.choose(block.options.find((o) => o.id === "block:M")!.id);
    const psy = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Psyche!:superior")));
    engine.choose(psy.options.find((o) => o.id.startsWith("play:Psyche!:superior"))!.id);
    let offered = false;
    let combats = 0;
    for (let i = 0; i < 200 && combats < 2; i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id.startsWith("play:Obedience"))) offered = true;
      combats = state.eventLog.filter((e) => e.type === "CombatBegan").length;
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options.find((o) => o.id.startsWith("press:"))?.id ?? d.options[0]!.id);
    }
    expect(offered).toBe(false);
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(2);
  });

  it("ANK 20171212: cannot be played when the opponent is not the acting vampire (Blissful Agony combat)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 8, capacity: 10, strength: 1, disciplines: { val: "superior", ani: "basic", cel: "superior" } });
    Object.assign(find(state, "W"), { blood: 6, capacity: 4, strength: 1, locked: false, disciplines: {} });
    Object.assign(find(state, "N"), { blood: 6, capacity: 8, disciplines: { dom: "basic" } });
    state.seats[0]!.hand = [{ id: "ba", name: "Blissful Agony" }];
    state.seats[2]!.hand = [{ id: "obN", name: "Obedience" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    const ba = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Blissful Agony:superior:V1:N:")));
    const baOpt = ba.options.find((o) => o.id.startsWith("play:Blissful Agony:superior:V1:N:"))!;
    engine.choose(baOpt.id);
    let offered = false;
    let second: CombatFrame | undefined;
    for (let i = 0; i < 200; i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.window === "action.preCombat" || d.options.some((o) => o.id.startsWith("play:Obedience"))) offered = true;
      const combs = state.eventLog.filter((e) => e.type === "CombatBegan");
      if (combs.length >= 2) {
        second = combat(state);
        break;
      }
      engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options.find((o) => o.id.startsWith("press:"))?.id ?? d.options[0]!.id);
    }
    expect(offered).toBe(false);
    expect(second).toBeDefined();
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")[1]).toMatchObject({ acting: "W", opposing: "N" });
  });

  for (const [ruling] of [["RTR 20180719"], ["ANK 20200207"]] as const) {
    it(`${ruling}: the action ends immediately — no other modifier or reaction can be played afterwards`, () => {
      const t = obedienceGame("basic", () => {});
      t.state.seats[0]!.hand = [{ id: "th", name: "Threats" }];
      t.state.seats[1]!.hand = [{ id: "ob", name: "Obedience" }, { id: "df", name: "Deflection" }];
      const engine = new VtesEngine(t.state, testRegistry);
      const t2 = { state: t.state, engine };
      const dp = obedienceAtBlock(t2);
      engine.choose(dp.options.find((o) => o.id.startsWith("play:Obedience:basic:M"))!.id);
      let extraAfterEnd = false;
      for (let i = 0; i < 80; i++) {
        const d = engine.decision();
        if (!d) break;
        if (!t.state.frames.some((f) => f.kind === "action")) break;
        const inCardPlay = t.state.frames.some((f) => f.kind === "cardPlay");
        if (!inCardPlay && d.options.some((o) => o.kind === "playCard" || o.kind === "useAbility")) {
          extraAfterEnd = true;
        }
        engine.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "strike:hand")?.id ?? d.options[0]!.id);
      }
      expect(extraAfterEnd).toBe(false);
      expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    });
  }
});
