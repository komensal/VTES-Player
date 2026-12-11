/**
 * Wave 241 — priority combat verification. Printed text and the named
 * rulings are the expectations; the existing handlers are not the oracle.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Mode = "basic" | "superior";
type Card = { id: string; name: string };

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const combat = (state: GameState): CombatFrame => {
  const frame = state.frames.find((f) => f.kind === "combat");
  if (frame?.kind !== "combat") throw new Error("no combat frame");
  return frame;
};
const inCombat = (state: GameState): boolean => state.frames.some((f) => f.kind === "combat");

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const option = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0];
  if (!option) throw new Error("no legal choice");
  engine.choose(option.id);
}

function advance(engine: VtesEngine, predicate: () => boolean, limit = 180): void {
  for (let i = 0; i < limit && !predicate(); i++) passive(engine);
  expect(predicate()).toBe(true);
}

function playAndPass(engine: VtesEngine, prefix: string): void {
  const dp = engine.decision();
  const option = dp?.options.find((o) => o.id === prefix) ??
    dp?.options.find((o) => o.id.startsWith(prefix));
  if (!dp || !option) throw new Error(`no ${prefix} in ${dp?.window}: ${ids(engine).join(", ")}`);
  engine.choose(option.id);
  for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) {
    engine.choose("pass");
  }
}

function drainCombat(engine: VtesEngine, state: GameState, limit = 100): void {
  for (let i = 0; i < limit && inCombat(state); i++) passive(engine);
  expect(inCombat(state)).toBe(false);
}

function combatAtBeforeRange(options: {
  actor?: Partial<MinionState>;
  blocker?: Partial<MinionState>;
  alice?: Card[];
  bob?: Card[];
} = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, strength: 1, ...options.actor });
  Object.assign(find(state, "M"), { blood: 4, strength: 1, ...options.blocker });
  state.seats[0]!.hand.push(...(options.alice ?? []));
  state.seats[1]!.hand.push(...(options.bob ?? []));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

function combatAtStrikes(options: Parameters<typeof combatAtBeforeRange>[0] = {}) {
  const game = combatAtBeforeRange(options);
  runTrace(game.engine, [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return game;
}

function modifierAtBlock(card: Card, disciplines: Record<string, Mode>) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, disciplines });
  state.seats[0]!.hand.push(card);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}

describe("Rolling with the Punches (101649)", () => {
  it("printed [for]: prevents exactly one point, without preventing the rest or costing blood", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { for: "basic" } },
      blocker: { strength: 3 },
      alice: [{ id: "rolling", name: "Rolling with the Punches" }],
    });
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    playAndPass(engine, "play:Rolling with the Punches:basic:V1:rolling");
    drainCombat(engine, state);
    expect(find(state, "V1").blood).toBe(2); // 4 - (3 - 1)
    expect(find(state, "M").blood).toBe(3); // V1's hand strike is unaffected
  });

  it("LSJ 20001114: neither immediate-prevention mode is offered when there is no damage", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { for: "superior" } },
      alice: [
        { id: "rolling", name: "Rolling with the Punches" },
        { id: "dodge-a", name: "Dodge" },
      ],
      bob: [{ id: "dodge-b", name: "Dodge" }],
    });
    playAndPass(engine, "play:Dodge:basic:V1:dodge-a");
    playAndPass(engine, "play:Dodge:basic:M:dodge-b");
    let decisions = 0;
    while (inCombat(state) && decisions < 80) {
      expect(ids(engine).some((id) => id.startsWith("play:Rolling with the Punches"))).toBe(false);
      passive(engine);
      decisions++;
    }
    expect(decisions).toBeGreaterThan(0);
    expect(inCombat(state)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "rolling")).toBe(true);
  });

  it("ANK 20210226: the superior burn is mandatory, unreduced, and unplayable when unaffordable", () => {
    const unpaid = combatAtStrikes({
      actor: { blood: 1, disciplines: { for: "superior" } },
      alice: [{ id: "rolling", name: "Rolling with the Punches" }],
    });
    find(unpaid.state, "V1").blood = 0;
    runTrace(unpaid.engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    expect(ids(unpaid.engine)).not.toContain("play:Rolling with the Punches:superior:V1:rolling");

    const paid = combatAtStrikes({
      actor: { blood: 1, disciplines: { for: "superior" } },
      alice: [{ id: "rolling", name: "Rolling with the Punches" }],
    });
    combat(paid.state).playCostMods = [{ amount: -1, pays: "blood", cardTypes: ["combat"] }];
    runTrace(paid.engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    playAndPass(paid.engine, "play:Rolling with the Punches:superior:V1:rolling");
    expect(find(paid.state, "V1").blood).toBe(0);
    expect(paid.state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1")).toBe(true);
  });

  it("printed [FOR]: prevents every opposing strike packet this round, but not environmental damage", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { for: "superior" } },
      alice: [{ id: "rolling", name: "Rolling with the Punches" }],
    });
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    const cf = combat(state);
    const strike = cf.pendingDamage.find((p) => p.minion === "V1" && p.source === "M")!;
    cf.pendingDamage.push({ ...strike, amount: 2 });
    cf.pendingDamage.push({ ...strike, amount: 1, source: null, fromStrike: false });
    playAndPass(engine, "play:Rolling with the Punches:superior:V1:rolling");
    expect(cf.pendingDamage.some((p) => p.minion === "V1" && p.fromStrike)).toBe(false);
    expect(cf.pendingDamage.filter((p) => p.minion === "V1" && !p.fromStrike)).toHaveLength(1);
  });
});

describe("Pass Through Shadow (102279)", () => {
  function ended(mode: Mode) {
    const game = combatAtStrikes({
      actor: { disciplines: { obl: "superior" } },
      alice: [{ id: "pass-shadow", name: "Pass Through Shadow" }],
    });
    playAndPass(game.engine, `play:Pass Through Shadow:${mode}:V1:pass-shadow`);
    game.engine.choose("strike:hand");
    drainCombat(game.engine, game.state);
    return game;
  }

  it("printed [obl]: ends combat without leaving an attachment", () => {
    const { state } = ended("basic");
    expect(find(state, "V1").attached.some((p) => p.card.id === "pass-shadow")).toBe(false);
    expect(find(state, "M").blood).toBe(4);
  });

  it("printed [OBL]: ends combat and attaches only after it actually ends", () => {
    const { state } = ended("superior");
    const entry = find(state, "V1").attached.find((p) => p.card.id === "pass-shadow");
    expect(entry?.tags).toContain("burnForStealth");
    expect(find(state, "V1").blood).toBe(3); // printed one-blood cost
  });

  it("RTR 20020501: Psyche's new combat cancels the after-combat attachment", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { obl: "superior" } },
      blocker: { disciplines: { cel: "superior" } },
      alice: [{ id: "pass-shadow", name: "Pass Through Shadow" }],
      bob: [{ id: "psyche", name: "Psyche!" }],
    });
    playAndPass(engine, "play:Pass Through Shadow:superior:V1:pass-shadow");
    engine.choose("strike:hand");
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Psyche!:superior")));
    playAndPass(engine, "play:Psyche!:superior");
    advance(engine, () => state.eventLog.filter((e) => e.type === "CombatBegan").length === 2);
    expect(find(state, "V1").attached.some((p) => p.card.id === "pass-shadow")).toBe(false);
  });

  it("LSJ 19980109: Telepathic Tracking's continuation cancels the after-combat attachment", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { obl: "superior" } },
      blocker: { disciplines: { aus: "superior" } },
      alice: [{ id: "pass-shadow", name: "Pass Through Shadow" }],
      bob: [{ id: "tracking", name: "Telepathic Tracking" }],
    });
    playAndPass(engine, "play:Pass Through Shadow:superior:V1:pass-shadow");
    engine.choose("strike:hand");
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Telepathic Tracking:superior")));
    playAndPass(engine, "play:Telepathic Tracking:superior");
    advance(engine, () => combat(state).round === 2);
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(1);
    expect(find(state, "V1").attached.some((p) => p.card.id === "pass-shadow")).toBe(false);
  });

  function attachedBleed(extraStealth: boolean) {
    const state = threeSeatGame();
    find(state, "V1").attached.push({
      card: { id: "pass-shadow", name: "Pass Through Shadow" },
      controller: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["burnForStealth"],
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    if (extraStealth) {
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      state.eventLog.push({ type: "StealthModified", actionId: af.actionId, delta: 1, source: "fixture" });
    }
    engine.choose("block:M");
    return { state, engine };
  }

  it("printed attachment: burns for +1 stealth only when stealth is needed", () => {
    const positive = attachedBleed(false);
    expect(ids(positive.engine)).toContain("ability:Pass Through Shadow:pass-shadow:stealth");
    positive.engine.choose("ability:Pass Through Shadow:pass-shadow:stealth");
    expect(positive.state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === "Pass Through Shadow" && e.delta === 1)).toBe(true);
    expect(find(positive.state, "V1").attached.some((p) => p.card.id === "pass-shadow")).toBe(false);

    const negative = attachedBleed(true);
    expect(ids(negative.engine)).not.toContain("ability:Pass Through Shadow:pass-shadow:stealth");
    expect(find(negative.state, "V1").attached.some((p) => p.card.id === "pass-shadow")).toBe(true);
  });
});

describe("Arms of Ahriman (102275)", () => {
  it("printed [obl]: grants one limited additional strike after the initial pair, never before it", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { obl: "basic" } },
      alice: [
        { id: "arms-a", name: "Arms of Ahriman" },
        { id: "arms-b", name: "Arms of Ahriman" },
      ],
    });
    expect(ids(engine).some((id) => id.startsWith("play:Arms of Ahriman:basic"))).toBe(false);
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    advance(engine, () => engine.decision()?.window === "combat.grantAdditionalStrikes" && engine.decision()?.seat === "Alice");
    playAndPass(engine, "play:Arms of Ahriman:basic:V1:arms-a");
    advance(engine, () => engine.decision()?.window === "combat.grantAdditionalStrikes" && engine.decision()?.seat === "Alice");
    expect(ids(engine)).not.toContain("play:Arms of Ahriman:basic:V1:arms-b");
    drainCombat(engine, state);
    expect(find(state, "M").blood).toBe(2); // initial hand strike + one additional
    expect(find(state, "V1").blood).toBe(3); // only the initial opposing strike; additional strikes are one-sided
  });

  it("printed [OBL]: dodges the initial strike, then allows an ordinary additional strike", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { obl: "superior" } },
      alice: [{ id: "arms", name: "Arms of Ahriman" }],
    });
    playAndPass(engine, "play:Arms of Ahriman:superior:V1:arms");
    engine.choose("strike:hand");
    drainCombat(engine, state);
    expect(find(state, "V1").blood).toBe(4); // the initial opposing strike is dodged; none follows it
    expect(find(state, "M").blood).toBe(3); // the additional strike need not be another dodge
    expect(state.eventLog.filter((e) => e.type === "DamageInflicted" && e.source === "V1")).toHaveLength(1);
  });
});

describe("Touch of Oblivion (102283)", () => {
  it("LSJ 20090622-2: Undying Tenacity leaves the victim wounded, then sends them to torpor after combat", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { obl: "superior" } },
      blocker: { disciplines: { for: "basic" } },
      alice: [{ id: "touch", name: "Touch of Oblivion" }],
      bob: [{ id: "delay", name: "Undying Tenacity" }],
    });
    playAndPass(engine, "play:Touch of Oblivion:superior:V1:touch");
    engine.choose("strike:hand");
    expect(engine.decision()?.window).toBe("combat.wouldGoTorpor");
    expect(find(state, "M").inTorpor).toBe(false);
    expect(combat(state).pendingStrikeTorpor?.some((p) => p.minion === "M")).toBe(true); // wounded, not yet arrived
    playAndPass(engine, "play:Undying Tenacity:basic:M:delay");
    expect(combat(state).deferredTorpor?.some((d) => d.minion === "M")).toBe(true);
    expect(find(state, "M").inTorpor).toBe(false);
    drainCombat(engine, state);
    expect(find(state, "M").inTorpor).toBe(true);
    const ended = state.eventLog.map((e) => e.type).lastIndexOf("CombatEnded");
    const arrived = state.eventLog.map((e) => e.type).lastIndexOf("WentToTorpor");
    expect(arrived).toBeGreaterThan(ended);
  });
});

describe("Swallowed by the Night (101913)", () => {
  it("printed [obf]: is +1 stealth as an action modifier, not a combat maneuver", () => {
    const { state, engine } = modifierAtBlock(
      { id: "swallowed", name: "Swallowed by the Night" },
      { obf: "superior" },
    );
    expect(ids(engine).some((id) => id.startsWith("play:Swallowed by the Night:basic"))).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Swallowed by the Night:superior"))).toBe(false);
    playAndPass(engine, "play:Swallowed by the Night:basic");
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed [OBF]: is a maneuver in combat, not an action modifier", () => {
    const { state, engine } = combatAtBeforeRange({
      actor: { disciplines: { obf: "superior" } },
      alice: [{ id: "swallowed", name: "Swallowed by the Night" }],
    });
    advance(engine, () => engine.decision()?.window === "combat.range" && engine.decision()?.seat === "Alice");
    expect(ids(engine).some((id) => id.startsWith("play:Swallowed by the Night:superior"))).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Swallowed by the Night:basic"))).toBe(false);
    playAndPass(engine, "play:Swallowed by the Night:superior");
    expect(combat(state).range).toBe("long");
    expect(find(state, "V1").blood).toBe(4);
  });
});

describe("Carrion Crows (100301)", () => {
  function beforeRange(mode: Mode = "basic", bob: Card[] = []) {
    const game = combatAtBeforeRange({
      actor: { disciplines: { ani: mode } },
      alice: [
        { id: "crows-a", name: "Carrion Crows" },
        { id: "crows-b", name: "Carrion Crows" },
      ],
      bob,
    });
    playAndPass(game.engine, `play:Carrion Crows:${mode}:V1:crows-a`);
    return game;
  }

  function toStrikes(engine: VtesEngine): void {
    advance(engine, () => engine.decision()?.window === "combat.chooseStrike" && engine.decision()?.seat === "Alice");
  }

  it("printed restriction: only before range and only one copy per vampire each combat", () => {
    const { state, engine } = beforeRange();
    advance(engine, () => engine.decision()?.window === "combat.beforeRange" && engine.decision()?.seat === "Alice");
    expect(ids(engine)).not.toContain("play:Carrion Crows:basic:V1:crows-b");
    advance(engine, () => engine.decision()?.window === "combat.range" && engine.decision()?.seat === "Alice");
    expect(ids(engine).some((id) => id.startsWith("play:Carrion Crows"))).toBe(false);
    expect(combat(state).roundDamage).toHaveLength(1);
  });

  function expectDamageThroughDodge(): void {
    const { state, engine } = beforeRange("basic", [{ id: "dodge", name: "Dodge" }]);
    toStrikes(engine);
    engine.choose("strike:hand");
    playAndPass(engine, "play:Dodge:basic:M:dodge");
    drainCombat(engine, state);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "V1").blood).toBe(4);
    expect(state.eventLog.some((e) =>
      e.type === "DamageInflicted" && e.minion === "M" && e.source === null && e.amount === 1)).toBe(true);
  }

  it("RTR 19941109: environmental damage is inflicted even against a dodge", () => {
    expectDamageThroughDodge();
  });

  it("TOM 19951216: a dodge cancels the strike, not the normal-resolution environmental packet", () => {
    expectDamageThroughDodge();
  });

  it("printed 1R: the environmental damage also lands at long range", () => {
    const { state, engine } = beforeRange("basic", [{ id: "dodge-b", name: "Dodge" }]);
    state.seats[0]!.hand.push({ id: "dodge-a", name: "Dodge" });
    toStrikes(engine);
    combat(state).range = "long";
    playAndPass(engine, "play:Dodge:basic:V1:dodge-a");
    playAndPass(engine, "play:Dodge:basic:M:dodge-b");
    expect(combat(state).roundDamage[0]?.ranged).toBe(true);
    drainCombat(engine, state);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("PIB 20140324: strike combat ends prevents the normal-resolution environmental packet", () => {
    const { state, engine } = beforeRange("basic", [{ id: "majesty", name: "Majesty" }]);
    find(state, "M").disciplines = { pre: "basic" };
    toStrikes(engine);
    engine.choose("strike:hand");
    playAndPass(engine, "play:Majesty:basic:M:majesty");
    drainCombat(engine, state);
    expect(state.eventLog.some((e) =>
      e.type === "DamageInflicted" && e.minion === "M" && e.source === null)).toBe(false);
    expect(find(state, "M").blood).toBe(3); // only Majesty's one-blood cost
  });

  it("ANK 20200422: first-strike torpor ends combat before the normal-resolution environmental packet", () => {
    const { state, engine } = beforeRange();
    find(state, "V1").strength = 2;
    find(state, "M").blood = 1;
    toStrikes(engine);
    combat(state).firstStrikeRound = { acting: true, opposing: false };
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    drainCombat(engine, state);
    expect(find(state, "M").inTorpor).toBe(true);
    expect(state.eventLog.some((e) =>
      e.type === "DamageInflicted" && e.minion === "M" && e.source === null)).toBe(false);
  });
});

describe("Majesty (101144)", () => {
  function played(mode: Mode) {
    const game = combatAtStrikes({
      blocker: { disciplines: { pre: mode } },
      bob: [{ id: "majesty", name: "Majesty" }],
    });
    game.engine.choose("strike:hand");
    playAndPass(game.engine, `play:Majesty:${mode}:M:majesty`);
    drainCombat(game.engine, game.state);
    return game;
  }

  it("printed [pre]: ends combat for one blood without unlocking the blocking vampire", () => {
    const { state } = played("basic");
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed [PRE]: ends combat for one blood and unlocks before combat ends", () => {
    const { state } = played("superior");
    expect(find(state, "M").locked).toBe(false);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("RTR 20020501: the superior unlock survives Psyche starting a new combat", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { cel: "superior" } },
      blocker: { disciplines: { pre: "superior" } },
      alice: [{ id: "psyche", name: "Psyche!" }],
      bob: [{ id: "majesty", name: "Majesty" }],
    });
    engine.choose("strike:hand");
    playAndPass(engine, "play:Majesty:superior:M:majesty");
    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Psyche!:superior")));
    playAndPass(engine, "play:Psyche!:superior");
    advance(engine, () => state.eventLog.filter((e) => e.type === "CombatBegan").length === 2);
    expect(find(state, "M").locked).toBe(false);
    expect(state.eventLog.filter((e) => e.type === "CombatEnded")).toHaveLength(1);
  });
});

describe("Resist Earth's Grasp (101610)", () => {
  function maneuverGame() {
    const game = combatAtBeforeRange({
      actor: { disciplines: { cel: "basic" } },
      alice: [{ id: "resist", name: "Resist Earth's Grasp" }],
    });
    advance(game.engine, () => game.engine.decision()?.window === "combat.range" && game.engine.decision()?.seat === "Alice");
    return game;
  }

  it("printed [cel]: the maneuver variant changes range and grants an optional press for one blood", () => {
    const { state, engine } = maneuverGame();
    expect(ids(engine).some((id) => id.includes(":maneuver:"))).toBe(true);
    expect(ids(engine).some((id) => id.includes(":press:"))).toBe(false);
    playAndPass(engine, "play:Resist Earth's Grasp:basic:V1:maneuver:resist");
    expect(combat(state).range).toBe("long");
    expect(combat(state).presses.acting).toBe(1);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("TOM 19960521: the optional press expires with the current round", () => {
    const { state, engine } = maneuverGame();
    playAndPass(engine, "play:Resist Earth's Grasp:basic:V1:maneuver:resist");
    combat(state).presses.opposing = 1; // positive control: Bob continues without spending Alice's press
    for (let i = 0; i < 180 && inCombat(state) && combat(state).round === 1; i++) {
      const dp = engine.decision()!;
      const continuation = dp.window === "combat.press" && dp.seat === "Bob"
        ? dp.options.find((o) => o.id === "press:continue")
        : undefined;
      if (continuation) engine.choose(continuation.id);
      else passive(engine);
    }
    expect(inCombat(state)).toBe(true);
    expect(combat(state).round).toBe(2);
    expect(combat(state).presses.acting).toBe(0);
    advance(engine, () => !inCombat(state) || (engine.decision()?.window === "combat.press" && engine.decision()?.seat === "Alice"));
    expect(inCombat(state)).toBe(true);
    expect(ids(engine)).not.toContain("press:continue");
  });

  it("printed [cel]: the press variant is played after the initial pair and can continue combat", () => {
    const { state, engine } = combatAtStrikes({
      actor: { disciplines: { cel: "basic" } },
      alice: [{ id: "resist", name: "Resist Earth's Grasp" }],
    });
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    advance(engine, () => engine.decision()?.window === "combat.press" && engine.decision()?.seat === "Alice");
    playAndPass(engine, "play:Resist Earth's Grasp:basic:V1:press");
    expect(find(state, "V1").blood).toBe(2); // one card cost + one unprevented hand strike
    advance(engine, () => !inCombat(state) || combat(state).round === 2);
    expect(inCombat(state)).toBe(true);
    expect(combat(state).round).toBe(2); // playing the card AS the press continues after the remaining impulses
    expect(combat(state).presses.acting).toBe(0); // it is not an additional credit to spend twice
  });

  it("printed [CEL]: is a one-blood +1 stealth action modifier, not a combat card", () => {
    const { state, engine } = modifierAtBlock(
      { id: "resist", name: "Resist Earth's Grasp" },
      { cel: "superior" },
    );
    expect(ids(engine).some((id) => id.startsWith("play:Resist Earth's Grasp:superior"))).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Resist Earth's Grasp:basic"))).toBe(false);
    playAndPass(engine, "play:Resist Earth's Grasp:superior");
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(find(state, "V1").blood).toBe(3);
  });
});
