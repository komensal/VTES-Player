/**
 * Wave 324 — priority T2 combat batch: Flesh of Marble, Rapid Change,
 * Martyr's Resilience, Shadow Shift, Hide the Mind, Terror Frenzy,
 * Contraband, Angel's Gift.
 *
 * Evidence: data/vtes-raw.json (official text), rules:lookup (all direct and
 * group rulings, cited in test names / not-applicable comments below), and the
 * V5 rulebook. Printed conditions, costs, limits and amounts are asserted
 * positively and negatively.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function cleanState(): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.hand = [];
    s.library = [];
  }
  return state;
}

function combat(state: GameState): CombatFrame {
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat");
  return cf;
}

function inCombat(state: GameState): boolean {
  return state.frames.some((f) => f.kind === "combat");
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function passAsPlayed(engine: VtesEngine): void {
  for (let i = 0; i < 16; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return;
    engine.choose(pass.id);
  }
}

/** Find the first as-played impulse that offers `match`, passing the others. */
function findAsPlayedOffer(
  engine: VtesEngine,
  match: (id: string) => boolean,
): { dp: DecisionPoint; id: string } | null {
  for (let i = 0; i < 16; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return null;
    const opt = dp.options.find((o) => match(o.id));
    if (opt) return { dp, id: opt.id };
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return null;
    engine.choose(pass.id);
  }
  return null;
}

/** All option ids offered across the current as-played impulses, passing each. */
function scanAsPlayed(engine: VtesEngine): string[] {
  const out: string[] = [];
  for (let i = 0; i < 16; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") break;
    out.push(...dp.options.map((o) => o.id));
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) break;
    engine.choose(pass.id);
  }
  return out;
}

function walkTo(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  limit = 220,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("game ended while walking");
    if (stop(dp)) return dp;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "end");
    if (!pick) {
      throw new Error(
        `stuck at ${dp.seat} ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`,
      );
    }
    engine.choose(pick.id);
  }
  throw new Error("walkTo limit reached");
}

function walkToOption(
  engine: VtesEngine,
  match: (id: string) => boolean,
  limit = 220,
): { dp: DecisionPoint; id: string } {
  const dp = walkTo(engine, (d) => d.options.some((o) => match(o.id)), limit);
  return { dp, id: dp.options.find((o) => match(o.id))!.id };
}

function finishCombat(engine: VtesEngine, state: GameState, limit = 260): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (!inCombat(state)) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end");
    if (!pick) {
      throw new Error(
        `stuck at ${dp.seat} ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`,
      );
    }
    engine.choose(pick.id);
  }
  throw new Error("finishCombat limit reached");
}

function enterBlockedCombat(state: GameState, actor = "V1", blocker = "M"): VtesEngine {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", `bleed:${actor}`],
    ["Alice", "pass"],
    ["Bob", "pass"],
    ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", `block:${blocker}`],
    ["Alice", "pass"],
    ["Bob", "pass"],
    ["Carol", "pass"],
  ]);
  return engine;
}

function equip(state: GameState, minionId: string, cardId: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  const p: PermanentInPlay = {
    card: { id: cardId, name },
    locked: false,
    usedThisPhase: false,
    statics: h?.permanentStatics ?? {},
    tags: h?.permanentTags ?? [],
  };
  find(state, minionId).attached.push(p);
  return p;
}

function addRetainer(state: GameState, minionId: string, cardId: string, name: string, life: number): PermanentInPlay {
  const p: PermanentInPlay = {
    card: { id: cardId, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["retainer"],
    life,
  };
  find(state, minionId).attached.push(p);
  return p;
}

function giveCryptStatic(m: MinionState, name: string): void {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: `crypt-${name}`, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
}

function damagePreventedFor(state: GameState, minionId: string): number {
  return state.eventLog
    .filter((e) => e.type === "DamagePrevented" && e.minion === minionId)
    .reduce((n, e) => n + (e.type === "DamagePrevented" ? e.amount : 0), 0);
}

// ===========================================================================
// Flesh of Marble (100749)
// ===========================================================================

describe("Flesh of Marble (100749)", () => {
  function fleshFight(
    level: "basic" | "superior" | null,
    v1: Partial<MinionState> = {},
    m: Partial<MinionState> = {},
    hands: { bob?: Array<{ id: string; name: string }>; alice?: Array<{ id: string; name: string }> } = {},
  ) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 10,
      capacity: 10,
      strength: 4,
      disciplines: {},
      ...v1,
    });
    const foe = find(state, "M");
    Object.assign(foe, { blood: 10, capacity: 10, strength: 0, disciplines: {}, ...m });
    if (level) {
      foe.disciplines = { ...foe.disciplines, pro: level };
      state.seats[1]!.hand.push({ id: "fom", name: "Flesh of Marble" });
    }
    for (const c of hands.bob ?? []) state.seats[1]!.hand.push(c);
    for (const c of hands.alice ?? []) state.seats[0]!.hand.push(c);
    return { state, engine: enterBlockedCombat(state) };
  }

  function playFom(engine: VtesEngine, level: "basic" | "superior"): void {
    const { id } = walkToOption(engine, (o) => o.startsWith(`play:Flesh of Marble:${level}:M`));
    engine.choose(id);
    passAsPlayed(engine);
  }

  it("printed: [pro] clamps a simultaneous 4-damage packet to 1 point (3 prevented); control takes 4", () => {
    const withFom = fleshFight("basic");
    playFom(withFom.engine, "basic");
    finishCombat(withFom.engine, withFom.state);
    expect(find(withFom.state, "M").blood).toBe(9);
    expect(damagePreventedFor(withFom.state, "M")).toBe(3);

    const control = fleshFight(null);
    finishCombat(control.engine, control.state);
    expect(find(control.state, "M").blood).toBe(6);
    expect(damagePreventedFor(control.state, "M")).toBe(0);
  });

  it("printed: only usable before range is determined, and only with Protean", () => {
    const { state, engine } = fleshFight("basic");
    const before = engine.decision()!;
    expect(before.window).toBe("combat.beforeRange");
    engine.choose(before.options.find((o) => o.id === "pass")!.id);
    const bob = engine.decision()!;
    expect(bob.options.some((o) => o.id.startsWith("play:Flesh of Marble:basic:M"))).toBe(true);
    engine.choose("pass");
    for (let i = 0; i < 200 && inCombat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes("Flesh of Marble"))).toBe(false);
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }

    const noProState = cleanState();
    Object.assign(find(noProState, "V1"), { blood: 10, capacity: 10, strength: 4, disciplines: {} });
    Object.assign(find(noProState, "M"), { blood: 10, capacity: 10, strength: 0, disciplines: {} });
    noProState.seats[1]!.hand.push({ id: "fom2", name: "Flesh of Marble" });
    const noPro = enterBlockedCombat(noProState);
    const dp = noPro.decision()!;
    engine: {
      // Walk past Alice's impulse to Bob's before-range decision.
      noPro.choose(dp.options.find((o) => o.id === "pass")!.id);
      expect(ids(noPro).some((o) => o.includes("Flesh of Marble"))).toBe(false);
    }
  });

  it("LSJ 20040812-2: basic cannot prevent aggravated damage even if Skin of Night treats it as normal", () => {
    const { state, engine } = fleshFight(
      "basic",
      { strength: 3 },
      { disciplines: { for: "basic" } },
      { bob: [{ id: "son", name: "Skin of Night" }] },
    );
    playFom(engine, "basic");
    combat(state).allDamageAggravated = true;
    walkToOption(engine, (o) => o === "strike:hand");
    engine.choose("strike:hand");
    const son = walkToOption(engine, (o) => o.startsWith("play:Skin of Night:basic"));
    engine.choose(son.id);
    passAsPlayed(engine);
    finishCombat(engine, state);
    // 3 aggravated points, converted to normal by Skin of Night, all land:
    // Flesh of Marble [pro] does not prevent any of them [LSJ 20040812-2].
    expect(find(state, "M").blood).toBe(7);
    expect(damagePreventedFor(state, "M")).toBe(0);
  });

  it("PIB 20130327: [PRO] does prevent aggravated damage, even under Skin of Night (control)", () => {
    const { state, engine } = fleshFight(
      "superior",
      { strength: 3 },
      { disciplines: { for: "basic" } },
      { bob: [{ id: "son", name: "Skin of Night" }] },
    );
    playFom(engine, "superior");
    combat(state).allDamageAggravated = true;
    walkToOption(engine, (o) => o === "strike:hand");
    engine.choose("strike:hand");
    const son = walkToOption(engine, (o) => o.startsWith("play:Skin of Night:basic"));
    engine.choose(son.id);
    passAsPlayed(engine);
    finishCombat(engine, state);
    // Flesh of Marble [PRO] leaves 1 aggravated point; Skin of Night turns it
    // into normal damage, so M burns 1 blood instead of going to torpor.
    expect(find(state, "M").blood).toBe(9);
    expect(find(state, "M").inTorpor).toBe(false);
    expect(damagePreventedFor(state, "M")).toBe(2);
  });

  it("LSJ 20021001: [PRO] controller chooses whether 1 normal or 1 aggravated damage is not prevented", () => {
    function gunslinger(choice: "normal" | "aggravated") {
      const state = cleanState();
      Object.assign(find(state, "V1"), { blood: 10, capacity: 10, strength: 1, disciplines: {} });
      Object.assign(find(state, "M"), {
        blood: 10,
        capacity: 10,
        strength: 0,
        disciplines: { pro: "superior" },
      });
      equip(state, "V1", "gun1", ".44 Magnum");
      state.seats[0]!.hand.push({ id: "dbr", name: "Dragon's Breath Rounds" });
      state.seats[1]!.hand.push({ id: "fom", name: "Flesh of Marble" });
      const engine = enterBlockedCombat(state);
      playFom(engine, "superior");
      const gun = walkToOption(engine, (o) => o.startsWith("ability:") && o.endsWith(":strike"));
      engine.choose(gun.id);
      walkToOption(engine, (o) => o === "strike:hand");
      engine.choose("strike:hand");
      const ammo = walkToOption(engine, (o) => o.startsWith("play:Dragon's Breath Rounds"));
      engine.choose(ammo.id);
      passAsPlayed(engine);
      const ask = walkToOption(engine, (o) => o.startsWith("choice:Flesh of Marble"));
      const pick = ask.dp.options.find((o) => o.id.endsWith(`:${choice}`));
      expect(pick, `choices: ${ask.dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(pick!.id);
      finishCombat(engine, state);
      return state;
    }

    const normal = gunslinger("normal");
    expect(find(normal, "M").blood).toBe(9);
    expect(find(normal, "M").inTorpor).toBe(false);
    expect(damagePreventedFor(normal, "M")).toBe(3);

    const aggravated = gunslinger("aggravated");
    expect(find(aggravated, "M").inTorpor).toBe(true);
    expect(find(aggravated, "M").blood).toBe(10);
    expect(damagePreventedFor(aggravated, "M")).toBe(3);
  });
});

// ===========================================================================
// Rapid Change (101542)
// ===========================================================================

describe("Rapid Change (101542)", () => {
  function actionGame(pro: "basic" | "superior" | null, blood = 4) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood,
      capacity: 6,
      disciplines: pro ? { pro } : {},
    });
    state.seats[0]!.hand.push({ id: "rc", name: "Rapid Change" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function actionToBlockAttempt(engine: VtesEngine): DecisionPoint {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    expect(ids(engine).some((o) => o.startsWith("play:Rapid Change"))).toBe(false);
    runTrace(engine, [
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
    return engine.decision()!;
  }

  it("printed [pro] [ACTION MODIFIER]: +1 stealth once needed, costs 1 blood", () => {
    const { state, engine } = actionGame("basic", 4);
    const dp = actionToBlockAttempt(engine);
    const basic = dp.options.find((o) => o.id.startsWith("play:Rapid Change:basic"));
    expect(basic, `offered: ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
    expect(dp.options.some((o) => o.id.startsWith("play:Rapid Change:superior"))).toBe(false);
    engine.choose(basic!.id);
    passAsPlayed(engine);
    expect(find(state, "V1").blood).toBe(3);
    const af = state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
  });

  it("printed (negative): needs Protean and the 1 blood cost is affordable", () => {
    const none = actionGame(null);
    actionToBlockAttempt(none.engine);
    expect(ids(none.engine).some((o) => o.startsWith("play:Rapid Change"))).toBe(false);

    const broke = actionGame("basic", 4);
    actionToBlockAttempt(broke.engine);
    find(broke.state, "V1").blood = 0;
    const fresh = new VtesEngine(broke.state, testRegistry);
    expect(ids(fresh).some((o) => o.startsWith("play:Rapid Change"))).toBe(false);
  });

  it("printed [PRO] [COMBAT]: Strike: combat ends — costs 1 blood and ends without damage", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      disciplines: { pro: "superior" },
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 2, disciplines: {} });
    state.seats[0]!.hand.push({ id: "rc", name: "Rapid Change" });
    const engine = enterBlockedCombat(state);
    const offer = walkToOption(engine, (o) => o.startsWith("play:Rapid Change:superior"));
    expect(offer.dp.options.some((o) => o.id.startsWith("play:Rapid Change:basic"))).toBe(false);
    engine.choose(offer.id);
    passAsPlayed(engine);
    // Bob still chooses a strike; Strike: combat ends then resolves before
    // all other strikes (p. 33), so the combat goes to End of Round — not
    // to the press step a dodge would leave behind.
    const bob = walkToOption(engine, (o) => o === "strike:hand");
    engine.choose(bob.id);
    const next = walkTo(
      engine,
      (d) => d.window === "combat.endOfRound" || d.window === "combat.press",
    );
    expect(next.window).toBe("combat.endOfRound");
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    finishCombat(engine, state);
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "M").blood).toBe(4);
    expect(inCombat(state)).toBe(false);
  });

  it("printed (negative): [pro] basic cannot play the superior combat mode", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      disciplines: { pro: "basic" },
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0, disciplines: {} });
    state.seats[0]!.hand.push({ id: "rc", name: "Rapid Change" });
    const engine = enterBlockedCombat(state);
    const dp = walkTo(engine, (d) => d.window === "combat.chooseStrike");
    expect(dp.options.some((o) => o.id.startsWith("play:Rapid Change:superior"))).toBe(false);
  });
});

// ===========================================================================
// Martyr's Resilience (101175)
// ===========================================================================

describe("Martyr's Resilience (101175)", () => {
  function martyrGame(
    carol: Partial<MinionState>,
    opts: { card?: boolean; v1Strength?: number; wStrength?: number } = {},
  ) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 6,
      strength: opts.v1Strength ?? 1,
      disciplines: { obl: "superior" },
    });
    Object.assign(find(state, "W"), {
      blood: 4,
      capacity: 6,
      strength: opts.wStrength ?? 0,
      disciplines: {},
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0, disciplines: {} });
    state.seats[0]!.hand.push({ id: "uc1", name: "Umbrous Clutch" });
    state.seats[2]!.minions.push(
      makeMinion("C2", "Carol", {
        blood: 4,
        capacity: 6,
        disciplines: { aus: "basic", for: "basic" },
        ...carol,
      }),
    );
    if (opts.card !== false) state.seats[2]!.hand.push({ id: "mr1", name: "Martyr's Resilience" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Umbrous Clutch:superior:V1:W"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  function reachDamage(engine: VtesEngine): DecisionPoint {
    return walkTo(engine, (d) => d.window === "combat.damageResolution");
  }

  function findPlay(
    engine: VtesEngine,
    match: (id: string) => boolean,
  ): { dp: DecisionPoint; id: string } | null {
    for (let i = 0; i < 24; i++) {
      const dp = engine.decision();
      if (!dp || dp.window !== "combat.damageResolution") return null;
      const opt = dp.options.find((o) => match(o.id));
      if (opt) return { dp, id: opt.id };
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) return null;
      engine.choose(pass.id);
    }
    return null;
  }

  it("LSJ 20020416: an UNLOCKED vampire in torpor can play it; a locked torpid one cannot", () => {
    const open = martyrGame({ inTorpor: true, locked: false });
    reachDamage(open.engine);
    const offer = findPlay(open.engine, (id) => id.startsWith("play:Martyr's Resilience:basic:C2:W"));
    expect(offer, `offered: ${ids(open.engine).join(", ")}`).toBeDefined();
    open.engine.choose(offer!.id);
    passAsPlayed(open.engine);
    finishCombat(open.engine, open.state);
    expect(find(open.state, "W").blood).toBe(4);
    expect(damagePreventedFor(open.state, "W")).toBe(1);

    const locked = martyrGame({ inTorpor: true, locked: true });
    reachDamage(locked.engine);
    expect(findPlay(locked.engine, (id) => id.includes("Martyr's Resilience"))).toBeNull();
    finishCombat(locked.engine, locked.state);
    expect(find(locked.state, "W").blood).toBe(3);
  });

  it("ANK 20181101: a minion of a Methuselah not involved in the combat can play it; needs both Disciplines", () => {
    const outside = martyrGame({});
    reachDamage(outside.engine);
    const offer = findPlay(outside.engine, (id) => id.startsWith("play:Martyr's Resilience:basic:C2:W"));
    expect(offer).toBeDefined();
    outside.engine.choose(offer!.id);
    passAsPlayed(outside.engine);
    finishCombat(outside.engine, outside.state);
    expect(find(outside.state, "W").blood).toBe(4);

    const missingFor = martyrGame({ disciplines: { aus: "basic" } });
    reachDamage(missingFor.engine);
    expect(findPlay(missingFor.engine, (id) => id.includes("Martyr's Resilience"))).toBeNull();
    finishCombat(missingFor.engine, missingFor.state);
    expect(find(missingFor.state, "W").blood).toBe(3);
  });

  it("ANK 20210226: burn-X blood is not reduced by a card-cost discount; X is capped by affordable blood", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 6,
      strength: 3,
      disciplines: { obl: "superior" },
    });
    Object.assign(find(state, "W"), { blood: 4, capacity: 6, strength: 0, disciplines: {} });
    state.seats[0]!.hand.push({ id: "uc1", name: "Umbrous Clutch" });
    Object.assign(find(state, "V1"), { strength: 4 });
    const c2 = makeMinion("C2", "Carol", {
      blood: 2,
      capacity: 6,
      disciplines: { aus: "superior", for: "superior" },
    });
    giveCryptStatic(c2, "Una (G3)");
    state.seats[2]!.minions.push(c2);
    state.seats[2]!.hand.push({ id: "mr1", name: "Martyr's Resilience" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Umbrous Clutch:superior:V1:W"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    reachDamage(engine);
    const carol = walkTo(
      engine,
      (d) => d.window === "combat.damageResolution" && d.seat === "Carol",
    );
    const superior = carol.options
      .map((o) => o.id)
      .filter((o) => o.startsWith("play:Martyr's Resilience:superior:C2:W:"));
    expect(superior, `offered: ${carol.options.map((o) => o.id).join(", ")}`).toContain(
      "play:Martyr's Resilience:superior:C2:W:2:mr1",
    );
    expect(superior).not.toContain("play:Martyr's Resilience:superior:C2:W:3:mr1");
    engine.choose("play:Martyr's Resilience:superior:C2:W:2:mr1");
    passAsPlayed(engine);
    finishCombat(engine, state);
    expect(find(state, "C2").blood).toBe(0); // burned 2 blood: the effect cost is not discounted
    expect(find(state, "W").blood).toBe(3); // 4 damage - 3 prevented = 1 landed
    expect(damagePreventedFor(state, "W")).toBe(3);

    // Affordability: with 0 blood no X>0 option exists; with 1 blood it does.
    const broke = martyrGame(
      { blood: 0, capacity: 6, disciplines: { aus: "superior", for: "superior" } },
      { v1Strength: 4 },
    );
    reachDamage(broke.engine);
    const brokeCarol = walkTo(
      broke.engine,
      (d) => d.window === "combat.damageResolution" && d.seat === "Carol",
    );
    const brokeSup = brokeCarol.options
      .map((o) => o.id)
      .filter((o) => o.startsWith("play:Martyr's Resilience:superior:C2:W:"));
    expect(brokeSup.filter((o) => !o.endsWith(":0:mr1"))).toEqual([]);
    expect(brokeSup.some((o) => o.endsWith(":1:mr1"))).toBe(false);

    const one = martyrGame(
      { blood: 1, capacity: 6, disciplines: { aus: "superior", for: "superior" } },
      { v1Strength: 4 },
    );
    reachDamage(one.engine);
    const oneCarol = walkTo(
      one.engine,
      (d) => d.window === "combat.damageResolution" && d.seat === "Carol",
    );
    expect(oneCarol.options.map((o) => o.id)).toContain(
      "play:Martyr's Resilience:superior:C2:W:1:mr1",
    );
  });

  it("printed: only an UNLOCKED vampire not involved in the combat — locked ready and combatants are refused", () => {
    const locked = martyrGame({ locked: true });
    reachDamage(locked.engine);
    expect(findPlay(locked.engine, (id) => id.includes("Martyr's Resilience"))).toBeNull();
    finishCombat(locked.engine, locked.state);
    expect(find(locked.state, "W").blood).toBe(3);

    const combatant = martyrGame({}, { card: false });
    find(combatant.state, "W").disciplines = { aus: "basic", for: "basic" };
    combatant.state.seats[1]!.hand.push({ id: "mrw", name: "Martyr's Resilience" });
    const fresh = new VtesEngine(combatant.state, testRegistry);
    reachDamage(fresh);
    expect(findPlay(fresh, (id) => id.includes("Martyr's Resilience"))).toBeNull();
  });

  it("LSJ 20001114: cannot be used if there is no damage to prevent; basic prevents 1", () => {
    const none = martyrGame({}, { v1Strength: 0 });
    let seen = false;
    for (let i = 0; i < 220 && inCombat(none.state); i++) {
      const dp = none.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes("Martyr's Resilience"))) seen = true;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      none.engine.choose(pick.id);
    }
    expect(seen).toBe(false);

    const control = martyrGame({}, { v1Strength: 2 });
    reachDamage(control.engine);
    const offer = findPlay(control.engine, (id) => id.startsWith("play:Martyr's Resilience:basic:C2:W"));
    expect(offer).toBeDefined();
    control.engine.choose(offer!.id);
    passAsPlayed(control.engine);
    finishCombat(control.engine, control.state);
    expect(find(control.state, "W").blood).toBe(3); // 2 damage - 1 prevented
    expect(damagePreventedFor(control.state, "W")).toBe(1);
  });

  it("printed: prevent damage to a RETAINER in combat (basic and superior); other prevention cannot target it", () => {
    function retainerFight(carol: Partial<MinionState>, withMartyr: boolean, v1Strength = 2) {
      const state = cleanState();
      Object.assign(find(state, "V1"), {
        blood: 6,
        capacity: 6,
        strength: v1Strength,
        disciplines: { obl: "superior" },
      });
      Object.assign(find(state, "W"), {
        blood: 4,
        capacity: 6,
        strength: 0,
        disciplines: { for: "basic" },
      });
      addRetainer(state, "W", "ret", "Mr. Winthrop", 4);
      state.seats[0]!.hand.push(
        { id: "uc1", name: "Umbrous Clutch" },
        { id: "tr", name: "Target Retainer" },
      );
      state.seats[1]!.hand.push({ id: "soak", name: "Soak" });
      state.seats[2]!.minions.push(
        makeMinion("C2", "Carol", {
          blood: 4,
          capacity: 6,
          disciplines: { aus: "basic", for: "basic" },
          ...carol,
        }),
      );
      if (withMartyr) state.seats[2]!.hand.push({ id: "mr1", name: "Martyr's Resilience" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "play:Umbrous Clutch:superior:V1:W"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
      ]);
      const aim = walkToOption(engine, (o) => o.startsWith("play:Target Retainer:basic:V1") && o.includes(":ret:"));
      engine.choose(aim.id);
      passAsPlayed(engine);
      walkToOption(engine, (o) => o === "strike:hand");
      engine.choose("strike:hand");
      walkToOption(engine, (o) => o === "strike:hand");
      engine.choose("strike:hand");
      return { state, engine };
    }

    const prevented = retainerFight({}, true, 2);
    const first = walkTo(prevented.engine, (d) => d.window === "combat.damageResolution");
    // Soak (self-prevention for W) is not offered against damage to the retainer.
    expect(first.options.some((o) => o.id.includes("Soak"))).toBe(false);
    const offer = findPlay(
      prevented.engine,
      (id) => id.startsWith("play:Martyr's Resilience:basic:C2:retainer=ret"),
    );
    expect(offer, `offered: ${ids(prevented.engine).join(", ")}`).toBeDefined();
    // No other seat was offered Soak for the retainer packet.
    prevented.engine.choose(offer!.id);
    passAsPlayed(prevented.engine);
    finishCombat(prevented.engine, prevented.state);
    const ret = find(prevented.state, "W").attached.find((p) => p.card.id === "ret")!;
    expect(ret.life).toBe(3); // 2 damage - 1 prevented
    expect(find(prevented.state, "W").blood).toBe(4);
    expect(
      prevented.state.eventLog.some(
        (e) => e.type === "DamagePrevented" && e.retainer === "ret" && e.amount === 1,
      ),
    ).toBe(true);

    const control = retainerFight({}, false, 2);
    const firstControl = walkTo(control.engine, (d) => d.window === "combat.damageResolution");
    expect(firstControl.options.some((o) => o.id.includes("Soak"))).toBe(false);
    finishCombat(control.engine, control.state);
    expect(find(control.state, "W").attached.find((p) => p.card.id === "ret")!.life).toBe(2);
    void first;

    const superior = retainerFight(
      { blood: 2, disciplines: { aus: "superior", for: "superior" } },
      true,
      3,
    );
    reachDamage(superior.engine);
    const supOffer = findPlay(
      superior.engine,
      (id) => id.startsWith("play:Martyr's Resilience:superior:C2:retainer=ret:1:"),
    );
    expect(supOffer, `offered: ${ids(superior.engine).join(", ")}`).toBeDefined();
    superior.engine.choose(supOffer!.id);
    passAsPlayed(superior.engine);
    finishCombat(superior.engine, superior.state);
    expect(find(superior.state, "C2").blood).toBe(1); // burned 1 blood
    expect(find(superior.state, "W").attached.find((p) => p.card.id === "ret")!.life).toBe(3); // 4 - (3 - 2)
  });
});

// ===========================================================================
// Shadow Shift (102305)
// ===========================================================================

describe("Shadow Shift (102305)", () => {
  function shadowGame(obl: "basic" | "superior" | null, hand: Array<{ id: string; name: string }>) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 10,
      capacity: 10,
      strength: 0,
      disciplines: obl ? { obl } : {},
    });
    Object.assign(find(state, "M"), { blood: 10, capacity: 10, strength: 0, disciplines: {} });
    for (const c of hand) state.seats[0]!.hand.push(c);
    return { state, engine: enterBlockedCombat(state) };
  }

  it("printed [obl]: Additional strike (limited) — gained only after the first strike pair, once per round", () => {
    const { state, engine } = shadowGame("basic", [
      { id: "sh1", name: "Shadow Shift" },
      { id: "sh2", name: "Shadow Shift" },
    ]);
    // Not offered at chooseStrike before the first pair resolves.
    const choose = walkTo(engine, (d) => d.window === "combat.chooseStrike");
    expect(choose.options.some((o) => o.id.startsWith("play:Shadow Shift:basic"))).toBe(false);
    engine.choose("strike:hand");
    walkToOption(engine, (o) => o === "strike:hand");
    engine.choose("strike:hand");
    // Post-first-pair grant window for Alice.
    const grant = walkTo(
      engine,
      (d) => d.window === "combat.grantAdditionalStrikes" && d.seat === "Alice",
    );
    const basic = grant.options.find((o) => o.id.startsWith("play:Shadow Shift:basic:V1"));
    expect(basic, `offered: ${grant.options.map((o) => o.id).join(", ")}`).toBeDefined();
    expect(grant.options.some((o) => o.id.startsWith("play:Shadow Shift:superior"))).toBe(false);
    engine.choose(basic!.id);
    passAsPlayed(engine);
    const cf = combat(state);
    expect(cf.additionalStrikes.acting).toBe(1);
    // After the additional strike resolves the limited slot is spent: the
    // second copy (and any other limited source) is not offered again.
    let seenSecond = false;
    for (let i = 0; i < 240 && inCombat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Shadow Shift:basic:V1"))) seenSecond = true;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(seenSecond).toBe(false);
    expect(cf.usedLimitedAddl.acting).toBe(true);
  });

  it("printed [OBL]: Maneuver — offered in the range step, not as an additional strike", () => {
    const { state, engine } = shadowGame("superior", [{ id: "sh1", name: "Shadow Shift" }]);
    const range = walkTo(engine, (d) => d.window === "combat.range");
    const maneuver = range.options.find((o) => o.id.startsWith("play:Shadow Shift:superior"));
    expect(maneuver, `offered: ${range.options.map((o) => o.id).join(", ")}`).toBeDefined();
    expect(range.options.some((o) => o.id.startsWith("play:Shadow Shift:basic"))).toBe(false);
    engine.choose(maneuver!.id);
    passAsPlayed(engine);
    expect(state.eventLog.some((e) => e.type === "RangeSet" && e.range === "long")).toBe(true);

    // Negative: no Oblivion -> no Shadow Shift; and superior is not offered
    // in the post-first-pair additional-strike window.
    const none = shadowGame(null, [{ id: "sh1", name: "Shadow Shift" }]);
    const noRange = walkTo(none.engine, (d) => d.window === "combat.range");
    expect(noRange.options.some((o) => o.id.includes("Shadow Shift"))).toBe(false);
    const basicOnly = shadowGame("basic", [{ id: "sh1", name: "Shadow Shift" }]);
    walkToOption(basicOnly.engine, (o) => o === "strike:hand");
    basicOnly.engine.choose("strike:hand");
    walkToOption(basicOnly.engine, (o) => o === "strike:hand");
    basicOnly.engine.choose("strike:hand");
    const grant = walkTo(
      basicOnly.engine,
      (d) => d.window === "combat.grantAdditionalStrikes" && d.seat === "Alice",
    );
    expect(grant.options.some((o) => o.id.startsWith("play:Shadow Shift:superior"))).toBe(false);
  });
});

// ===========================================================================
// Hide the Mind (100921)
// ===========================================================================

describe("Hide the Mind (100921)", () => {
  it("PIB 20130704: cannot cancel Anesthetic Touch played with [obe] (though it could be played with [aus]); control with [aus] is canceled", () => {
    function fight(mode: "aus" | "obe") {
      const state = cleanState();
      Object.assign(find(state, "V1"), {
        blood: 6,
        capacity: 6,
        strength: 0,
        disciplines: { aus: "basic", obe: "basic" },
      });
      Object.assign(find(state, "M"), {
        blood: 6,
        capacity: 6,
        strength: 0,
        disciplines: { obf: "basic" },
      });
      state.seats[0]!.hand.push({ id: "at", name: "Anesthetic Touch" });
      state.seats[1]!.hand.push({ id: "htm", name: "Hide the Mind" });
      const engine = enterBlockedCombat(state);
      const strike = walkTo(
        engine,
        (d) => d.window === "combat.chooseStrike" && d.seat === "Alice",
      );
      const opt = strike.options.find((o) =>
        mode === "obe"
          ? o.id.startsWith("play:Anesthetic Touch:basic:") && o.id.includes(":V1:obe:")
          : o.id.startsWith("play:Anesthetic Touch:basic:") && !o.id.includes(":obe:"),
      );
      expect(opt, `offered: ${strike.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
      return { state, engine };
    }

    const obe = fight("obe");
    expect(scanAsPlayed(obe.engine).some((id) => id.includes("Hide the Mind"))).toBe(false);

    const aus = fight("aus");
    const hide = findAsPlayedOffer(aus.engine, (id) => id.startsWith("play:Hide the Mind:basic:M"));
    expect(hide).not.toBeNull();
    aus.engine.choose(hide!.id);
    passAsPlayed(aus.engine);
    expect(aus.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
  });

  it("printed: [obf] [COMBAT] cancels a combat card requiring Auspex — its cost is NOT paid", () => {
    function fight(withHide: boolean) {
      const state = cleanState();
      Object.assign(find(state, "V1"), {
        blood: 6,
        capacity: 6,
        strength: 0,
        disciplines: { obf: "basic" },
      });
      Object.assign(find(state, "M"), {
        blood: 6,
        capacity: 6,
        strength: 0,
        disciplines: { aus: "superior" },
      });
      state.seats[1]!.hand.push({ id: "tt", name: "Telepathic Tracking" });
      if (withHide) state.seats[0]!.hand.push({ id: "htm", name: "Hide the Mind" });
      const engine = enterBlockedCombat(state);
      const tt = walkToOption(engine, (o) => o.startsWith("play:Telepathic Tracking:superior:M"));
      engine.choose(tt.id);
      const window = walkTo(engine, (d) => d.window === "card.asPlayed");
      return { state, engine, window };
    }

    const canceled = fight(true);
    const hide = findAsPlayedOffer(canceled.engine, (id) =>
      id.startsWith("play:Hide the Mind:basic:V1"),
    );
    expect(hide).not.toBeNull();
    canceled.engine.choose(hide!.id);
    passAsPlayed(canceled.engine);
    expect(canceled.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    expect(find(canceled.state, "M").blood).toBe(6); // 1 blood cost not paid

    const control = fight(false);
    expect(scanAsPlayed(control.engine).some((id) => id.includes("Hide the Mind"))).toBe(false);
    expect(find(control.state, "M").blood).toBe(5); // cost paid when not canceled
  });

  it("printed: [OBF] [ACTION MODIFIER] cancels an Auspex REACTION as played; only the acting minion may play it; cost not paid", () => {
    function bleedGame(withHide: boolean, extraObfMinion = false) {
      const state = cleanState();
      Object.assign(find(state, "V1"), {
        blood: 6,
        capacity: 6,
        disciplines: { obf: "superior" },
      });
      Object.assign(find(state, "W"), {
        blood: 6,
        capacity: 6,
        disciplines: { aus: "superior" },
      });
      if (extraObfMinion) {
        state.seats[0]!.minions.push(
          makeMinion("V2", "Alice", { blood: 4, capacity: 5, disciplines: { obf: "superior" } }),
        );
      }
      if (withHide) state.seats[0]!.hand.push({ id: "htm", name: "Hide the Mind" });
      state.seats[1]!.hand.push({ id: "tmd", name: "Telepathic Misdirection" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
        ["Alice", "pass"],
        ["Bob", "pass"],
        ["Carol", "pass"],
        ["Alice", "pass"],
      ]);
      const tm = engine
        .decision()!
        .options.find((o) => o.id.startsWith("play:Telepathic Misdirection:superior:W"));
      expect(tm, `offered: ${ids(engine).join(", ")}`).toBeDefined();
      engine.choose(tm!.id);
      const window = walkTo(engine, (d) => d.window === "card.asPlayed");
      return { state, engine, window };
    }

    const canceled = bleedGame(true, true);
    const hide = canceled.window.options.find((o) => o.id.startsWith("play:Hide the Mind:superior:V1"));
    expect(hide, `offered: ${canceled.window.options.map((o) => o.id).join(", ")}`).toBeDefined();
    // Only the acting minion (V1) may play the ACTION MODIFIER mode.
    expect(canceled.window.options.some((o) => o.id.startsWith("play:Hide the Mind:superior:V2"))).toBe(false);
    canceled.engine.choose(hide!.id);
    passAsPlayed(canceled.engine);
    expect(canceled.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    expect(find(canceled.state, "W").blood).toBe(6); // 1 blood cost not paid

    const control = bleedGame(false);
    expect(control.window.options.some((o) => o.id.includes("Hide the Mind"))).toBe(false);
    passAsPlayed(control.engine);
    expect(find(control.state, "W").blood).toBe(5);
  });

  it("printed (negative): [obf] basic cannot play the superior ACTION MODIFIER cancel mode", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 6,
      disciplines: { obf: "basic" },
    });
    Object.assign(find(state, "W"), {
      blood: 6,
      capacity: 6,
      disciplines: { aus: "superior" },
    });
    state.seats[0]!.hand.push({ id: "htm", name: "Hide the Mind" });
    state.seats[1]!.hand.push({ id: "tmd", name: "Telepathic Misdirection" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const tm = engine
      .decision()!
      .options.find((o) => o.id.startsWith("play:Telepathic Misdirection:superior:W"));
    expect(tm).toBeDefined();
    engine.choose(tm!.id);
    const seen = scanAsPlayed(engine);
    expect(seen.some((id) => id.startsWith("play:Hide the Mind:superior:V1"))).toBe(false);
  });

  it("printed (negative): basic combat mode needs a combatant and an Auspex-requiring card", () => {
    // A bystander [obf] vampire cannot play the basic combat mode.
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 6,
      strength: 0,
      disciplines: { aus: "superior" },
    });
    Object.assign(find(state, "M"), {
      blood: 6,
      capacity: 6,
      strength: 0,
      disciplines: { obf: "basic" },
    });
    state.seats[2]!.minions.push(
      makeMinion("C2", "Carol", { blood: 4, capacity: 5, disciplines: { obf: "basic" } }),
    );
    state.seats[2]!.hand.push({ id: "htm", name: "Hide the Mind" });
    state.seats[1]!.hand.push({ id: "htm2", name: "Hide the Mind" });
    state.seats[0]!.hand.push({ id: "tt", name: "Telepathic Tracking" });
    const engine = enterBlockedCombat(state);
    const tt = walkToOption(engine, (o) => o.startsWith("play:Telepathic Tracking:superior:V1"));
    engine.choose(tt.id);
    const seen = scanAsPlayed(engine);
    expect(seen.some((o) => o.startsWith("play:Hide the Mind:basic:C2"))).toBe(false);
    expect(seen.some((o) => o.startsWith("play:Hide the Mind:basic:M"))).toBe(true);
  });

  // Group G00058 cancel rulings not separately owned by Hide the Mind:
  // LSJ 20061207: not applicable separately — general as-played immediacy, asserted by tests/cards/library-verify-wave-217.test.ts and library-verify-wave-246.test.ts.
  // RBK playing-a-card: not applicable separately — rulebook reference for the same as-played immediacy rule as LSJ 20061207.
  // LSJ 20061013: not applicable separately — same G00058 immediacy rule, asserted in library-verify-wave-246.test.ts.
  // LSJ 20080630: not applicable separately — G00058 delayed-replacement cancellation, asserted by library-verify-wave-246.test.ts ("LSJ 20080630 / LSJ 20011023: canceling Wash also cancels its delayed replacement").
  // LSJ 20011023: not applicable separately — same delayed-replacement rule as LSJ 20080630.
  // ANK 20190104: not applicable separately — G00058 canceled-card-still-played rule, asserted by library-verify-wave-182.test.ts ("ANK 20190104 / LSJ 19980212: ...").
  // RBK cancel-a-card: not applicable separately — rulebook reference for ANK 20190104 / LSJ 19980212.
  // LSJ 19980212: not applicable separately — same canceled-card-still-played rule as ANK 20190104.
  // LSJ 20030224: not applicable to Hide the Mind — no limited effect is involved in canceling an Auspex card.
  // LSJ 20060106: not applicable separately — general cancel-as-played rule, asserted by library-verify-wave-254.test.ts ("LSJ 20060106: a card played from it can be cancelled as played").
});

// ===========================================================================
// Terror Frenzy (101960)
// ===========================================================================

describe("Terror Frenzy (101960)", () => {
  function frenzyGame(opts: {
    v1?: Partial<MinionState>;
    m?: Partial<MinionState>;
    aliceHand?: Array<{ id: string; name: string }>;
    bobHand?: Array<{ id: string; name: string }>;
  } = {}) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 8,
      strength: 1,
      disciplines: { ani: "superior" },
      ...opts.v1,
    });
    Object.assign(find(state, "M"), {
      blood: 6,
      capacity: 8,
      strength: 1,
      disciplines: { ani: "basic", cel: "basic" },
      ...opts.m,
    });
    for (const c of opts.aliceHand ?? []) state.seats[0]!.hand.push(c);
    for (const c of opts.bobHand ?? []) state.seats[1]!.hand.push(c);
    return { state, engine: enterBlockedCombat(state) };
  }

  it("printed basic: Frenzy, first round only; bars opposing maneuver to close, press to continue and equipment", () => {
    expect(testRegistry["Terror Frenzy"]?.isFrenzy).toBe(true);
    const { state, engine } = frenzyGame({
      aliceHand: [{ id: "tf1", name: "Terror Frenzy" }],
      m: { blood: 6, disciplines: { cel: "superior" } },
    });
    equip(state, "M", "gun1", "Flamethrower");
    state.seats[1]!.hand.push({ id: "pu", name: "Pursuit" }, { id: "box", name: "Boxed In" });
    const tf = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:basic:V1"));
    engine.choose(tf.id);
    passAsPlayed(engine);
    expect(find(state, "V1").blood).toBe(5); // 1 blood cost paid
    const cf = combat(state);
    // Maneuver to close is barred from long range, maneuver to long is allowed.
    cf.step = "range";
    cf.awaiting = "opposing";
    cf.range = "long";
    cf.maneuverCredits = { acting: 0, opposing: 2 };
    expect(engine.decision()!.options.some((o) => o.id.includes("Pursuit"))).toBe(false);
    cf.range = "close";
    expect(engine.decision()!.options.some((o) => o.id === "maneuver:credit")).toBe(true);
    // Press to continue is barred; ending the press is allowed.
    cf.step = "press";
    cf.awaiting = "opposing";
    cf.willContinue = false;
    cf.presses = { acting: 0, opposing: 1 };
    expect(engine.decision()!.options.some((o) => o.id === "press:continue")).toBe(false);
    cf.willContinue = true;
    expect(engine.decision()!.options.some((o) => o.id === "press:end")).toBe(true);
    // Equipment cannot be used by the opposing minion.
    cf.step = "chooseStrike";
    cf.strikes = { acting: null, opposing: null };
    cf.range = "close";
    const alice = engine.decision()!;
    expect(alice.seat).toBe("Alice");
    engine.choose("strike:hand");
    const bob = engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id.startsWith("ability:Flamethrower"))).toBe(false);
    expect(bob.options.some((o) => o.id === "strike:hand")).toBe(true);
  });

  it("printed basic (negative): not offered in the second round; superior remains available", () => {
    const { state, engine } = frenzyGame({
      aliceHand: [
        { id: "tf1", name: "Terror Frenzy" },
        { id: "tf2", name: "Terror Frenzy" },
      ],
    });
    const tf = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:basic:V1"));
    engine.choose(tf.id);
    passAsPlayed(engine);
    // Run the first round to the press step, continue to round 2.
    walkToOption(engine, (o) => o === "strike:hand");
    engine.choose("strike:hand");
    walkToOption(engine, (o) => o === "strike:hand");
    engine.choose("strike:hand");
    const press = walkTo(engine, (d) => d.window === "combat.press" && d.seat === "Alice");
    // Give Alice a press credit to carry into another round.
    combat(state).presses.acting = 1;
    void press;
    engine.choose("press:continue");
    walkTo(engine, (d) => combat(state).round === 2 && d.window === "combat.beforeRange");
    const alice = walkTo(
      engine,
      (d) => d.window === "combat.beforeRange" && d.seat === "Alice",
    );
    expect(alice.options.some((o) => o.id.startsWith("play:Terror Frenzy:basic"))).toBe(false);
    expect(alice.options.some((o) => o.id.startsWith("play:Terror Frenzy:superior"))).toBe(true);
    // Neither mode is offered after beforeRange (printed: before range only).
    for (let i = 0; i < 120 && inCombat(state); i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.window !== "combat.beforeRange") {
        expect(d.options.some((o) => o.id.startsWith("play:Terror Frenzy"))).toBe(false);
      }
      if (d.window === "combat.chooseStrike") break;
      const pick =
        d.options.find((o) => o.id === "pass") ??
        d.options.find((o) => o.id === "strike:hand") ??
        d.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
  });

  it("printed [ANI]: opposing vampire's combat cards cost +1 blood; opposing ally is not a vampire", () => {
    const { state, engine } = frenzyGame({
      aliceHand: [{ id: "tf1", name: "Terror Frenzy" }],
      bobHand: [{ id: "psy", name: "Psyche!" }],
      m: { blood: 1, disciplines: { cel: "superior" } },
    });
    const tf = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:superior:V1"));
    engine.choose(tf.id);
    passAsPlayed(engine);
    // Psyche! costs 1 blood; with the +1 surcharge M's 1 blood is not enough.
    const press = walkTo(engine, (d) => d.window === "combat.press" || d.window === "combat.endOfRound");
    expect(press.options.some((o) => o.id.includes("Psyche!"))).toBe(false);
    void state;

    const rich = frenzyGame({
      aliceHand: [{ id: "tf1", name: "Terror Frenzy" }],
      bobHand: [{ id: "psy", name: "Psyche!" }],
      m: { blood: 2, disciplines: { cel: "superior" } },
    });
    const tf2 = walkToOption(rich.engine, (o) => o.startsWith("play:Terror Frenzy:superior:V1"));
    rich.engine.choose(tf2.id);
    passAsPlayed(rich.engine);
    let offered = false;
    for (let i = 0; i < 120 && inCombat(rich.state); i++) {
      const dp = rich.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes("Psyche!"))) { offered = true; break; }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      rich.engine.choose(pick.id);
    }
    expect(offered).toBe(true);

    // Ally: superior names "opposing vampire" so it is not offered.
    const allyState = cleanState();
    Object.assign(find(allyState, "V1"), {
      blood: 6,
      capacity: 8,
      disciplines: { ani: "superior" },
    });
    allyState.seats[1]!.minions = [makeMinion("M", "Bob", { kind: "ally", blood: 4, capacity: 4 } as never)];
    allyState.seats[0]!.hand.push({ id: "tf1", name: "Terror Frenzy" });
    const allyEngine = enterBlockedCombat(allyState);
    const dp = allyEngine.decision()!;
    expect(dp.options.some((o) => o.id.startsWith("play:Terror Frenzy:basic"))).toBe(true);
    expect(dp.options.some((o) => o.id.startsWith("play:Terror Frenzy:superior"))).toBe(false);
  });

  it("printed [ANI]: A vampire can play only one at superior each combat — per vampire, so two vampires each get one", () => {
    const { state, engine } = frenzyGame({
      v1: { blood: 8, disciplines: { ani: "superior" } },
      m: { blood: 8, disciplines: { ani: "superior" } },
      aliceHand: [
        { id: "tf1", name: "Terror Frenzy" },
        { id: "tf2", name: "Terror Frenzy" },
      ],
      bobHand: [
        { id: "tfb1", name: "Terror Frenzy" },
        { id: "tfb2", name: "Terror Frenzy" },
      ],
    });
    // Alice plays one superior.
    const alice = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:superior:V1"));
    engine.choose(alice.id);
    passAsPlayed(engine);
    // Bob's M (a different vampire) may play its own copy this combat.
    const bobOffer = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:superior:M"));
    engine.choose(bobOffer.id);
    passAsPlayed(engine);
    // Neither vampire can play a second superior; Alice's basic remains free.
    let aliceSeen = false;
    let bobSeen = false;
    for (let i = 0; i < 80 && inCombat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.window === "combat.beforeRange") {
        aliceSeen = true;
        const superior = dp.options.filter((o) => o.id.startsWith("play:Terror Frenzy:superior:V1"));
        expect(superior).toHaveLength(0); // tf1 already played; tf2 not offered
        expect(dp.options.some((o) => o.id.startsWith("play:Terror Frenzy:basic:V1"))).toBe(true);
      }
      if (dp.seat === "Bob" && dp.window === "combat.beforeRange") {
        bobSeen = true;
        expect(dp.options.some((o) => o.id.startsWith("play:Terror Frenzy:superior:M"))).toBe(false);
      }
      if (aliceSeen && bobSeen) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(aliceSeen || bobSeen).toBe(true);
  });

  it("ANK 20180910-3: also affects combat cards played at the end of the round or combat", () => {
    function endRoundGame(mBlood: number) {
      const { state, engine } = frenzyGame({
        aliceHand: [{ id: "tf", name: "Terror Frenzy" }],
        bobHand: [{ id: "tt", name: "Telepathic Tracking" }],
        m: { blood: mBlood, strength: 0, disciplines: { aus: "superior" } },
        v1: { strength: 0 },
      });
      const tf = walkToOption(engine, (o) => o.startsWith("play:Terror Frenzy:superior:V1"));
      engine.choose(tf.id);
      passAsPlayed(engine);
      for (let i = 0; i < 140; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.window === "combat.endOfRound" && dp.seat === "Bob") return { state, dp };
        const pick =
          dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id === "strike:hand") ??
          dp.options.find((o) => o.id === "press:end");
        if (!pick) break;
        engine.choose(pick.id);
      }
      throw new Error("never reached Bob endOfRound");
    }
    const poor = endRoundGame(1);
    expect(poor.dp.options.some((o) => o.id.includes("Telepathic Tracking"))).toBe(false);
    const rich = endRoundGame(2);
    expect(rich.dp.options.some((o) => o.id.includes("Telepathic Tracking"))).toBe(true);
  });
});

// ===========================================================================
// Contraband (102352)
// ===========================================================================

describe("Contraband (102352)", () => {
  function contrabandGame(opts: {
    v1?: Partial<MinionState>;
    hand?: Array<{ id: string; name: string }>;
    pool?: number;
  } = {}) {
    const state = cleanState();
    state.seats[0]!.pool = opts.pool ?? 10;
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      clan: "Ravnos",
      disciplines: { obf: "basic" },
      ...opts.v1,
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0, disciplines: {} });
    state.seats[0]!.hand.push({ id: "cb", name: "Contraband" }, ...(opts.hand ?? []));
    return { state, engine: enterBlockedCombat(state) };
  }

  it("printed: before range only; Ravnos clan; [obf] non-unique equipment; [OBF] half-pool split", () => {
    const { state, engine } = contrabandGame({
      hand: [
        { id: "mag", name: ".44 Magnum" },
        { id: "sd", name: "Sengir Dagger" },
      ],
    });
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.beforeRange");
    const plays = dp.options.filter((o) => o.id.startsWith("play:Contraband:")).map((o) => o.id);
    expect(plays).toEqual(["play:Contraband:basic:V1:mag:-:cb"]);
    expect(plays.some((o) => o.includes(":sd:"))).toBe(false); // unique equipment refused
    expect(plays.some((o) => o.includes("superior"))).toBe(false); // needs OBF

    // Beyond before range it is not offered.
    walkToOption(engine, (o) => o.startsWith("play:Contraband:basic"));
    engine.choose("pass");
    for (let i = 0; i < 200 && inCombat(state); i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.window !== "combat.beforeRange") {
        expect(d.options.some((o) => o.id.startsWith("play:Contraband"))).toBe(false);
      }
      const pick =
        d.options.find((o) => o.id === "pass") ??
        d.options.find((o) => o.id === "strike:hand") ??
        d.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }

    const superior = contrabandGame({
      v1: { disciplines: { obf: "superior" } },
      hand: [
        { id: "mag", name: ".44 Magnum" },
        { id: "sd", name: "Sengir Dagger" },
      ],
    });
    const sup = ids(superior.engine).filter((o) => o.startsWith("play:Contraband:superior:"));
    expect(sup).toEqual([
      "play:Contraband:superior:V1:mag:-:cb",
      "play:Contraband:superior:V1:mag:-:1:cb",
    ]);

    const notRavnos = contrabandGame({
      v1: { clan: "Brujah", disciplines: { obf: "superior" } },
      hand: [{ id: "mag", name: ".44 Magnum" }],
    });
    expect(ids(notRavnos.engine).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("printed: a vampire can play only one Contraband each combat", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      clan: "Ravnos",
      disciplines: { obf: "basic" },
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0, disciplines: {} });
    state.seats[0]!.hand.push(
      { id: "cb1", name: "Contraband" },
      { id: "cb2", name: "Contraband" },
      { id: "mag", name: ".44 Magnum" },
      { id: "bike", name: "Sport Bike" },
    );
    const engine = enterBlockedCombat(state);
    const before = ids(engine).filter((o) => o.startsWith("play:Contraband:"));
    expect(before.length).toBeGreaterThan(1); // positive control: multiple choices while allowed
    const first = before.find((o) => o.includes(":mag:") && o.endsWith(":cb1"));
    expect(first).toBeDefined();
    engine.choose(first!);
    passAsPlayed(engine);
    // Same vampire cannot play a second Contraband this combat.
    let seenAgain = false;
    for (let i = 0; i < 120 && inCombat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Contraband:basic:V1"))) seenAgain = true;
      if (dp.window === "combat.chooseStrike") break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(seenAgain).toBe(false);
  });

  it("printed: requirements and cost apply as normal; non-Salubri cannot equip a Salubri weapon", () => {
    const noSer = contrabandGame({ hand: [{ id: "jar", name: "Canopic Jar" }] });
    expect(ids(noSer.engine).some((o) => o.includes(":jar:"))).toBe(false);
    const withSer = contrabandGame({
      v1: { disciplines: { obf: "basic", ser: "basic" } },
      hand: [{ id: "jar", name: "Canopic Jar" }],
    });
    expect(ids(withSer.engine).some((o) => o.includes(":jar:"))).toBe(true);

    const paid = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    const pool = paid.state.seats[0]!.pool;
    paid.engine.choose("play:Contraband:basic:V1:mag:-:cb");
    passAsPlayed(paid.engine);
    expect(find(paid.state, "V1").attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(paid.state.seats[0]!.pool).toBe(pool - 2);
  });

  it("LSJ 20100130: the equipment must be in hand and named at declaration", () => {
    const { state, engine } = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Contraband:basic:V1"));
    expect(opt).toBeDefined();
    expect(opt!.id).toContain(":mag:");
    engine.choose(opt!.id);
    passAsPlayed(engine);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mag")).toBe(true);
  });

  it("ANK 20180925-2: only a card in hand when the card is declared can be named", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      clan: "Ravnos",
      disciplines: { obf: "basic" },
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0 });
    state.seats[0]!.hand.push({ id: "cb", name: "Contraband" });
    state.seats[0]!.library.push({ id: "mag", name: ".44 Magnum" });
    const engine = enterBlockedCombat(state);
    expect(ids(engine).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("LSJ 19991207: a card removed from hand before the decision cannot be named", () => {
    const { state, engine } = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    expect(ids(engine).some((o) => o.includes(":mag:"))).toBe(true);
    state.seats[0]!.hand = state.seats[0]!.hand.filter((c) => c.id !== "mag");
    const fresh = new VtesEngine(state, testRegistry);
    expect(ids(fresh).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("LSJ 20050913: cards in the library or ash heap cannot be selected (not 'as if from hand')", () => {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      clan: "Ravnos",
      disciplines: { obf: "basic" },
    });
    Object.assign(find(state, "M"), { blood: 4, capacity: 6, strength: 0 });
    state.seats[0]!.hand.push({ id: "cb", name: "Contraband" });
    state.seats[0]!.library.push({ id: "m1", name: ".44 Magnum" });
    state.seats[0]!.ashHeap = [{ id: "m2", name: ".44 Magnum" }];
    const engine = enterBlockedCombat(state);
    expect(ids(engine).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("LSJ 20100725: equipment requirements apply to the bearer, not as an action requirement", () => {
    const { engine } = contrabandGame({
      v1: { disciplines: { obf: "basic", ser: "basic" } },
      hand: [{ id: "jar", name: "Canopic Jar" }],
    });
    expect(ids(engine).some((o) => o.includes(":jar:"))).toBe(true);
  });

  it("LSJ 20100303: the equipment requirement does not become a requirement of the card", () => {
    const { engine } = contrabandGame({ hand: [{ id: "jar", name: "Canopic Jar" }] });
    expect(ids(engine).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("ANK 20180817: playing the equipment outside an action does not consume the normal equip", () => {
    const { state, engine } = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    engine.choose("play:Contraband:basic:V1:mag:-:cb");
    passAsPlayed(engine);
    const v1 = find(state, "V1");
    expect(v1.playedSinceUnlock).toContain("Contraband");
    expect(v1.playedSinceUnlock).not.toContain(".44 Magnum");
  });

  it("LSJ 20080815: the equip is not an equip ACTION (same vampire can equip normally later)", () => {
    const { state, engine } = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    engine.choose("play:Contraband:basic:V1:mag:-:cb");
    passAsPlayed(engine);
    expect(state.eventLog.some((e) => e.type === "ActionAnnounced")).toBe(true); // the bleed action, not an equip
    expect(find(state, "V1").playedSinceUnlock).not.toContain(".44 Magnum");
    expect(find(state, "V1").attached.some((p) => p.card.id === "mag")).toBe(true);
  });

  it("LSJ 20090115-1: cost reductions referring to an action (e.g. Charisma/Martino) do not apply", () => {
    const { state, engine } = contrabandGame({
      pool: 2,
      hand: [{ id: "mag", name: ".44 Magnum" }],
    });
    giveCryptStatic(find(state, "V1"), "Martino della Passaglia (G6)");
    const fresh = new VtesEngine(state, testRegistry);
    // .44 Magnum costs 2 pool; pool 2 cannot play it (never oust yourself),
    // and Martino's actionOnly discount must not reduce it to 1.
    void engine;
    expect(ids(fresh).some((o) => o.startsWith("play:Contraband"))).toBe(false);
  });

  it("ANK 20170309: an action-only discount (Martino) does not apply; full price is still charged at pool 3", () => {
    const { state, engine } = contrabandGame({
      pool: 3,
      hand: [{ id: "mag", name: ".44 Magnum" }],
    });
    giveCryptStatic(find(state, "V1"), "Martino della Passaglia (G6)");
    const fresh = new VtesEngine(state, testRegistry);
    void engine;
    const opt = ids(fresh).find((o) => o.startsWith("play:Contraband:basic:V1:mag"));
    expect(opt).toBeDefined();
    fresh.choose(opt!);
    passAsPlayed(fresh);
    expect(state.seats[0]!.pool).toBe(1); // paid full 2 pool
  });

  it("ANK 20201229: the equipped card is not 'played' by the minion (no CardPlayed for it)", () => {
    const { state, engine } = contrabandGame({ hand: [{ id: "mag", name: ".44 Magnum" }] });
    engine.choose("play:Contraband:basic:V1:mag:-:cb");
    passAsPlayed(engine);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Contraband")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === ".44 Magnum")).toBe(false);
  });

  it("ANK 20230824: cost reductions not referring to an action apply", () => {
    const { state, engine } = contrabandGame({
      pool: 2,
      hand: [{ id: "mag", name: ".44 Magnum" }],
    });
    state.seats[0]!.permanents.push({
      card: { id: "disc", name: "test discount" },
      locked: false,
      usedThisPhase: false,
      statics: { playCostMod: { amount: -1, pays: "pool", cardTypes: ["equipment"] } },
      tags: [],
    });
    const fresh = new VtesEngine(state, testRegistry);
    void engine;
    const opt = ids(fresh).find((o) => o.startsWith("play:Contraband:basic:V1:mag"));
    expect(opt).toBeDefined();
    fresh.choose(opt!);
    passAsPlayed(fresh);
    expect(state.seats[0]!.pool).toBe(1);
  });

  it("RTR 20070707: general cost reductions apply to the card equipped from hand", () => {
    const { state, engine } = contrabandGame({
      pool: 2,
      hand: [{ id: "mag", name: ".44 Magnum" }],
    });
    state.seats[0]!.permanents.push({
      card: { id: "disc", name: "test discount" },
      locked: false,
      usedThisPhase: false,
      statics: { playCostMod: { amount: -1, pays: "pool", cardTypes: ["equipment"] } },
      tags: [],
    });
    const fresh = new VtesEngine(state, testRegistry);
    void engine;
    expect(ids(fresh).some((o) => o.startsWith("play:Contraband:basic:V1:mag"))).toBe(true);
  });
});

// ===========================================================================
// Angel's Gift (102349)
// ===========================================================================

describe("Angel's Gift (102349)", () => {
  function angelGame(
    aliceHand: Array<{ id: string; name: string }>,
    v1: Partial<MinionState> = {},
    bobHand: Array<{ id: string; name: string }> = [],
    m: Partial<MinionState> = {},
  ) {
    const state = cleanState();
    Object.assign(find(state, "V1"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      clan: "Salubri",
      disciplines: {},
      ...v1,
    });
    Object.assign(find(state, "M"), {
      blood: 4,
      capacity: 6,
      strength: 0,
      clan: "Brujah",
      disciplines: {},
      ...m,
    });
    for (const c of aliceHand) state.seats[0]!.hand.push(c);
    for (const c of bobHand) state.seats[1]!.hand.push(c);
    return { state, engine: enterBlockedCombat(state) };
  }

  it("printed [COMBAT]: equips a melee weapon from hand, requirements and cost as normal; requester is Salubri", () => {
    const { state, engine } = angelGame([
      { id: "ag", name: "Angel's Gift" },
      { id: "sd", name: "Sengir Dagger" },
      { id: "mag", name: ".44 Magnum" },
      { id: "kf", name: "Kali's Fang" }, // melee, but requires Banu Haqim
    ]);
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.beforeRange");
    const equips = dp.options
      .filter((o) => o.id.startsWith("play:Angel's Gift:basic:V1:equip:"))
      .map((o) => o.id);
    expect(equips).toEqual(["play:Angel's Gift:basic:V1:equip:sd:basic:ag"]);
    const pool = state.seats[0]!.pool;
    engine.choose(equips[0]!);
    passAsPlayed(engine);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Sengir Dagger")).toBe(true);
    expect(state.seats[0]!.pool).toBe(pool - 2);
    expect(find(state, "V1").blood).toBe(4);

    const nonSalubri = angelGame(
      [{ id: "ag", name: "Angel's Gift" }, { id: "sd", name: "Sengir Dagger" }],
      { clan: "Brujah" },
    );
    expect(ids(nonSalubri.engine).some((o) => o.startsWith("play:Angel's Gift"))).toBe(false);
  });

  it("printed: only usable before range is determined; cannot equip when the seat cannot pay", () => {
    const { state, engine } = angelGame([
      { id: "ag", name: "Angel's Gift" },
      { id: "sd", name: "Sengir Dagger" },
    ]);
    expect(ids(engine).some((o) => o.startsWith("play:Angel's Gift"))).toBe(true);
    // Decline it and walk past beforeRange: never offered again this combat.
    walkToOption(engine, (o) => o.startsWith("play:Angel's Gift"));
    engine.choose("pass");
    for (let i = 0; i < 180 && inCombat(state); i++) {
      const d = engine.decision();
      if (!d) break;
      if (d.window !== "combat.beforeRange") {
        expect(d.options.some((o) => o.id.startsWith("play:Angel's Gift"))).toBe(false);
      }
      const pick =
        d.options.find((o) => o.id === "pass") ??
        d.options.find((o) => o.id === "strike:hand") ??
        d.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }

    const poor = angelGame(
      [{ id: "ag", name: "Angel's Gift" }, { id: "sd", name: "Sengir Dagger" }],
      {},
    );
    poor.state.seats[0]!.pool = 2; // weapon costs 2 pool; never oust yourself
    const poorEngine = new VtesEngine(poor.state, testRegistry);
    expect(ids(poorEngine).some((o) => o.includes(":equip:"))).toBe(false);
  });

  it("printed: a vampire can play only one Angel's Gift each round", () => {
    const { state, engine } = angelGame([
      { id: "ag1", name: "Angel's Gift" },
      { id: "ag2", name: "Angel's Gift" },
      { id: "sd", name: "Sengir Dagger" },
    ]);
    const first = engine.decision()!.options.find((o) =>
      o.id.startsWith("play:Angel's Gift:basic:V1:equip:sd"),
    );
    expect(first).toBeDefined();
    engine.choose(first!.id);
    passAsPlayed(engine);
    // The same vampire may not play a second one this round.
    let seenSecond = false;
    for (let i = 0; i < 100 && inCombat(state); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Angel's Gift:basic:V1"))) {
        seenSecond = true;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(seenSecond).toBe(false);
  });

  it("printed [COMBAT]: this round 1 optional close-range-only maneuver; expires at round end", () => {
    const { state, engine } = angelGame(
      [{ id: "ag", name: "Angel's Gift" }],
      {},
      [{ id: "pu", name: "Pursuit" }],
      { disciplines: { cel: "basic" } },
    );
    const close = walkToOption(engine, (o) => o.startsWith("play:Angel's Gift:basic:V1:close"));
    engine.choose(close.id);
    passAsPlayed(engine);
    // Pass the rest of beforeRange.
    for (let i = 0; i < 30 && engine.decision()?.window === "combat.beforeRange"; i++) {
      engine.choose(engine.decision()!.options.find((o) => o.id === "pass")!.id);
    }
    // At close range the credit buys nothing and is not offered.
    let dp = engine.decision()!;
    expect(dp.window).toBe("combat.range");
    expect(dp.seat).toBe("Alice");
    expect(dp.options.some((o) => o.id === "maneuver:credit")).toBe(false);
    // Bob maneuvers to long range; the close-only credit can now close it.
    engine.choose("pass");
    const bob = engine.decision()!;
    expect(bob.seat).toBe("Bob");
    const pursuit = bob.options.find((o) => o.id.startsWith("play:Pursuit:basic:M:pu"));
    expect(pursuit, `offered: ${bob.options.map((o) => o.id).join(", ")}`).toBeDefined();
    engine.choose(pursuit!.id);
    passAsPlayed(engine);
    const cf = combat(state);
    expect(cf.range).toBe("long");
    dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    const credit = dp.options.find((o) => o.id === "maneuver:credit");
    expect(credit).toBeDefined();
    engine.choose("maneuver:credit");
    expect(cf.range).toBe("close");
    expect(cf.closeManeuvers.acting).toBe(0);

    // Round expiry: unspent, it is gone in the next round.
    const expiry = angelGame(
      [{ id: "ag", name: "Angel's Gift" }],
      {},
      [],
      { disciplines: {} },
    );
    const close2 = walkToOption(expiry.engine, (o) => o.startsWith("play:Angel's Gift:basic:V1:close"));
    expiry.engine.choose(close2.id);
    passAsPlayed(expiry.engine);
    walkToOption(expiry.engine, (o) => o === "strike:hand");
    expiry.engine.choose("strike:hand");
    walkToOption(expiry.engine, (o) => o === "strike:hand");
    expiry.engine.choose("strike:hand");
    const press = walkTo(expiry.engine, (d) => d.window === "combat.press" && d.seat === "Alice");
    void press;
    combat(expiry.state).presses.acting = 1;
    expiry.engine.choose("press:continue");
    walkTo(expiry.engine, (d) => combat(expiry.state).round === 2 && d.window === "combat.beforeRange");
    expect(combat(expiry.state).closeManeuvers.acting).toBe(0);
  });
});
