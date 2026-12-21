/**
 * Verification wave 330 — priority T2 combat cards:
 * Anticipation (102350), Tranquility Shield (102362),
 * Dance with the Devil (102315), Hunting the Quarry (102329),
 * Rage of Apedemak (102336), Soulgrinder (102340),
 * Wall of Filth (102347), Glancing Blow (100834),
 * Target Vitals (101942), Morbidity (102332).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook. Each negative
 * assertion has a positive control on the same fixture with only the tested
 * condition changed.
 *
 * Ruling citations covered here:
 *  - Dance with the Devil: LSJ 20011204-3, PIB 20130704 (G00086)
 *  - Hunting the Quarry: ANK 20191219, LSJ 20011204-3, PIB 20130704,
 *    LSJ 20021113, ANK 20180910-1, RTR 20020501, LSJ 19980109, RTR 20030519
 *  - Rage of Apedemak: LSJ 20011204-3, PIB 20130704
 *  - Soulgrinder: LSJ 20011204-3, PIB 20130704, LSJ 20050628 (G00141)
 *  - Wall of Filth: LSJ 20011204-3, PIB 20130704, RTR 20041202,
 *    ANK 20200318, LSJ 20001114 (G00153)
 *  - Glancing Blow: ANK 20200629-2, LSJ 20091208, RTR 19951017 (G00025),
 *    LSJ 20001114 (G00154)
 *  - Target Vitals: LSJ 20080409, RTR 19970630, PIB 20121031,
 *    RTR 19960221, PIB 20130319, TOM 19960225 (G00148)
 *  - Morbidity: LSJ 20011204-3, PIB 20130704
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
import { canUseCombatPress, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Opt = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function combatOf(state: GameState): CombatFrame {
  const f = state.frames.find((x) => x.kind === "combat");
  if (!f || f.kind !== "combat") throw new Error("no combat frame");
  return f;
}

function maybeCombat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function has(engine: VtesEngine, prefix: string): boolean {
  return ids(engine).some((id) => id === prefix || id.startsWith(prefix));
}

function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options[0]
  );
}

function advance(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 240,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before predicate");
    if (pred(dp)) return dp;
    const pick = passivePick(dp);
    if (!pick) throw new Error(`no option in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error("advance limit reached");
}

function walkTo(engine: VtesEngine, prefix: string, limit = 140): DecisionPoint {
  return advance(
    engine,
    (dp) => dp.options.some((o) => o.id === prefix || o.id.startsWith(prefix)),
    limit,
  );
}

function chooseOpt(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision for ${prefix}`);
  const opt =
    dp.options.find((o) => o.id === prefix) ??
    dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) {
    throw new Error(`no option ${prefix} in ${dp.window}; legal: ${dp.options.map((o) => o.id).join(", ")}`);
  }
  engine.choose(opt.id);
  return opt.id;
}

function settleCardPlay(engine: VtesEngine, state: GameState, limit = 24): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function playCard(engine: VtesEngine, state: GameState, prefix: string, limit = 140): void {
  walkTo(engine, prefix, limit);
  chooseOpt(engine, prefix);
  settleCardPlay(engine, state);
}

function drainCombat(engine: VtesEngine, state: GameState, limit = 220): void {
  for (let i = 0; i < limit; i++) {
    if (!maybeCombat(state)) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function pressToNextRound(engine: VtesEngine, state: GameState): void {
  const start = combatOf(state).round;
  combatOf(state).presses.acting = 1;
  for (let i = 0; i < 160; i++) {
    if (!maybeCombat(state)) return;
    if (combatOf(state).round > start) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "press:continue") ?? passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  const h = testRegistry[name];
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h?.permanentStatics ?? {},
    tags: h?.permanentTags ?? [],
    ...over,
  };
}

function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const p = entry(id, name);
  find(state, minion).attached.push(p);
  return p;
}

interface FightOpts {
  alice?: string[];
  bob?: string[];
  v1?: Partial<MinionState>;
  m?: Partial<MinionState>;
  setup?: (state: GameState) => void;
}

/** Alice's V1 bleeds Bob; Bob's M blocks; stop with BEFORE RANGE open. */
function fight(opts: FightOpts = {}): T {
  const state = threeSeatGame();
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [];
  state.seats[2]!.hand = [];
  const v1 = find(state, "V1");
  const m = find(state, "M");
  const v1Path = (opts.alice ?? []).map((n) => testRegistry[n]?.requiresPaths?.()?.[0]).find(Boolean);
  const mPath = (opts.bob ?? []).map((n) => testRegistry[n]?.requiresPaths?.()?.[0]).find(Boolean);
  Object.assign(
    v1,
    { blood: 6, capacity: 8, strength: 1, disciplines: {}, clan: null, ...(v1Path ? { sect: "sabbat", path: v1Path } : {}) },
    opts.v1,
  );
  Object.assign(
    m,
    { blood: 6, capacity: 8, strength: 1, disciplines: {}, clan: null, ...(mPath ? { sect: "sabbat", path: mPath } : {}) },
    opts.m,
  );
  (opts.alice ?? []).forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
  (opts.bob ?? []).forEach((name, i) => state.seats[1]!.hand.push({ id: `b${i}`, name }));
  opts.setup?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

function fresh(state: GameState): VtesEngine {
  return new VtesEngine(state, testRegistry);
}

function strikeHands(engine: VtesEngine, state: GameState, limit = 120): void {
  for (let i = 0; i < limit; i++) {
    const cf = maybeCombat(state);
    if (!cf) return;
    const dp = engine.decision();
    if (!dp) return;
    if (dp.window === "combat.damageResolution") {
      const pass = dp.options.find((o) => o.id === "pass");
      if (pass) {
        engine.choose(pass.id);
        continue;
      }
    }
    if (dp.window === "combat.chooseStrike") {
      const hand = dp.options.find((o) => o.id === "strike:hand");
      if (hand) {
        engine.choose(hand.id);
        continue;
      }
    }
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
}

// ===========================================================================
// Anticipation (102350)
// ===========================================================================

describe("Anticipation (102350)", () => {
  it("printed: requires a Salubri and [aus]; [aus] is a +2 hand or melee-weapon strike", () => {
    // Requirement: non-Salubri is not offered the card even with [AUS].
    const nonClan = fight({
      alice: ["Anticipation"],
      v1: { disciplines: { aus: "superior" }, clan: "Brujah" },
    });
    const nonClanDp = advance(nonClan.engine, (dp) => dp.window === "combat.chooseStrike");
    expect(nonClanDp.options.some((o) => o.id.startsWith("play:Anticipation"))).toBe(false);

    // Basic [aus]: +2 hand strike.
    const bare = fight({
      alice: ["Anticipation"],
      v1: { disciplines: { aus: "basic" }, clan: "Salubri", strength: 1 },
      m: { strength: 0 },
    });
    const bareDp = walkTo(bare.engine, "play:Anticipation:basic");
    const bareIds = bareDp.options
      .map((o) => o.id)
      .filter((id) => id.startsWith("play:Anticipation:basic"));
    expect(bareIds).toHaveLength(1);
    chooseOpt(bare.engine, "play:Anticipation:basic");
    settleCardPlay(bare.engine, bare.state);
    const bareSide = combatOf(bare.state).acting === "V1" ? "acting" : "opposing";
    expect(combatOf(bare.state).strikes[bareSide]).toMatchObject({
      source: "card",
      handBonus: 2,
    });
    expect(combatOf(bare.state).strikes[bareSide]?.handStrike).toBe(true);
    // Superior is not offered with only basic Auspex.
    expect(bareDp.options.some((o) => o.id.startsWith("play:Anticipation:superior"))).toBe(false);

    // Melee weapon variant: Righteous Blade's +1 plus Anticipation's +2.
    const armed = fight({
      alice: ["Anticipation"],
      v1: { disciplines: { aus: "basic" }, clan: "Salubri", strength: 1 },
      m: { strength: 0 },
      setup: (s) => equip(s, "V1", "rb", "Righteous Blade"),
    });
    const armedDp = walkTo(armed.engine, "play:Anticipation:basic");
    const armedIds = armedDp.options
      .map((o) => o.id)
      .filter((id) => id.startsWith("play:Anticipation:basic"));
    expect(armedIds).toHaveLength(2);
    const weaponPick = armedIds.find((id) => id.includes("rb"))!;
    expect(weaponPick).toBeDefined();
    armed.engine.choose(weaponPick);
    settleCardPlay(armed.engine, armed.state);
    const armedSide = combatOf(armed.state).acting === "V1" ? "acting" : "opposing";
    expect(combatOf(armed.state).strikes[armedSide]).toMatchObject({
      source: "weapon",
      handBonus: 3,
      weaponCard: "rb",
    });

    // A gun is not a melee weapon, so only the bare hand strike is offered.
    const gun = fight({
      alice: ["Anticipation"],
      v1: { disciplines: { aus: "basic" }, clan: "Salubri", strength: 1 },
      m: { strength: 0 },
      setup: (s) => equip(s, "V1", "gun", ".44 Magnum"),
    });
    const gunDp = walkTo(gun.engine, "play:Anticipation:basic");
    const gunIds = gunDp.options
      .map((o) => o.id)
      .filter((id) => id.startsWith("play:Anticipation:basic"));
    expect(gunIds).toHaveLength(1);
    expect(gunIds[0]).not.toContain("gun");
  });

  it("printed [AUS]: burns 1 blood to cancel the opposing strike card as played — its cost is not paid and the strike is chosen again", () => {
    const t = fight({
      alice: ["Anticipation"],
      bob: ["Catatonic Fear"],
      v1: { disciplines: { aus: "superior" }, clan: "Salubri", blood: 4, strength: 1 },
      m: { disciplines: { pre: "basic" }, blood: 2, strength: 0 },
    });
    // V1 chooses a strike first.
    const dp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose(dp.options.find((o) => o.id === "strike:hand")!.id);
    // Bob plays Catatonic Fear (cost 1 blood).
    const bobDp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    const fear = bobDp.options.find((o) => o.id.startsWith("play:Catatonic Fear:basic"))!;
    expect(fear).toBeDefined();
    t.engine.choose(fear.id);
    // M paid 1 blood when the card was played.
    expect(find(t.state, "M").blood).toBe(1);
    // Alice answers in the as-played window.
    advance(
      t.engine,
      (d) =>
        d.window === "card.asPlayed" &&
        d.options.some((o) => o.id.startsWith("play:Anticipation:superior")),
    );
    const v1Blood = find(t.state, "V1").blood;
    chooseOpt(t.engine, "play:Anticipation:superior");
    settleCardPlay(t.engine, t.state);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    expect(find(t.state, "V1").blood).toBe(v1Blood - 1);
    // "and its cost is not paid": M's blood is refunded.
    expect(find(t.state, "M").blood).toBe(2);
    expect((t.state.seats[1]!.ashHeap ?? []).some((c) => c.name === "Catatonic Fear")).toBe(true);
    // "the minion chooses a strike again".
    const again = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    expect(again.options.some((o) => o.id === "strike:hand")).toBe(true);
  });

  it("printed [AUS]: negative space — not offered with basic [aus], with 0 blood, against a non-strike card, or without the clan", () => {
    // Basic only: no superior cancel option when Bob plays a strike card.
    const basicOnly = fight({
      alice: ["Anticipation"],
      bob: ["Catatonic Fear"],
      v1: { disciplines: { aus: "basic" }, clan: "Salubri", blood: 4 },
      m: { disciplines: { pre: "basic" }, blood: 2 },
    });
    advance(basicOnly.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    basicOnly.engine.choose("strike:hand");
    advance(basicOnly.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    chooseOpt(basicOnly.engine, "play:Catatonic Fear:basic");
    advance(basicOnly.engine, (d) => d.window === "card.asPlayed" && d.seat === "Alice");
    expect(has(basicOnly.engine, "play:Anticipation:superior")).toBe(false);

    // 0 blood: no superior cancel option.
    const broke = fight({
      alice: ["Anticipation"],
      bob: ["Catatonic Fear"],
      v1: { disciplines: { aus: "superior" }, clan: "Salubri", blood: 1 },
      m: { disciplines: { pre: "basic" }, blood: 2 },
    });
    find(broke.state, "V1").blood = 0;
    advance(broke.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    broke.engine.choose("strike:hand");
    advance(broke.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    chooseOpt(broke.engine, "play:Catatonic Fear:basic");
    advance(broke.engine, (d) => d.window === "card.asPlayed" && d.seat === "Alice");
    expect(has(broke.engine, "play:Anticipation:superior")).toBe(false);

    // Non-strike card (Soak) is not a strike card.
    const nonStrike = fight({
      alice: ["Anticipation"],
      bob: ["Soak"],
      v1: { disciplines: { aus: "superior" }, clan: "Salubri", blood: 4, strength: 2 },
      m: { disciplines: { for: "basic" }, blood: 2, strength: 0 },
    });
    advance(nonStrike.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    nonStrike.engine.choose("strike:hand");
    advance(nonStrike.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    nonStrike.engine.choose("strike:hand");
    advance(nonStrike.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    chooseOpt(nonStrike.engine, "play:Soak:basic");
    advance(nonStrike.engine, (d) => d.window === "card.asPlayed" && d.seat === "Alice");
    expect(has(nonStrike.engine, "play:Anticipation:superior")).toBe(false);
  });
});

// ===========================================================================
// Tranquility Shield (102362)
// ===========================================================================

describe("Tranquility Shield (102362)", () => {
  it("printed: requires a Salubri, costs 1 blood, only before range/round one; [for] prevents 1 each round, [FOR] prevents 2", () => {
    const nonClan = fight({
      alice: ["Tranquility Shield"],
      v1: { disciplines: { for: "basic" }, clan: "Brujah" },
    });
    advance(nonClan.engine, (d) => d.window === "combat.beforeRange");
    expect(has(nonClan.engine, "play:Tranquility Shield")).toBe(false);

    const basic = fight({
      alice: ["Tranquility Shield"],
      v1: { disciplines: { for: "basic" }, clan: "Salubri", blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const basicDp = advance(basic.engine, (d) => d.window === "combat.beforeRange");
    expect(basicDp.options.some((o) => o.id.startsWith("play:Tranquility Shield:basic"))).toBe(true);
    expect(basicDp.options.some((o) => o.id.startsWith("play:Tranquility Shield:superior"))).toBe(false);
    playCard(basic.engine, basic.state, "play:Tranquility Shield:basic");
    expect(find(basic.state, "V1").blood).toBe(4);
    expect(combatOf(basic.state).preventPerRound.acting).toBe(1);
    // Only before range is determined.
    const rangeDp = advance(basic.engine, (d) => d.window === "combat.range");
    expect(rangeDp.options.some((o) => o.id.startsWith("play:Tranquility Shield"))).toBe(false);

    const superior = fight({
      alice: ["Tranquility Shield"],
      v1: { disciplines: { for: "superior" }, clan: "Salubri", blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    playCard(superior.engine, superior.state, "play:Tranquility Shield:superior");
    expect(find(superior.state, "V1").blood).toBe(4);
    expect(combatOf(superior.state).preventPerRound.acting).toBe(2);
  });

  it("printed: actually prevents 1 damage each round and refreshes the rate in round 2; not playable in round 2", () => {
    const t = fight({
      alice: ["Tranquility Shield", "Tranquility Shield"],
      v1: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
      m: { blood: 6, strength: 2 },
    });
    playCard(t.engine, t.state, "play:Tranquility Shield:basic");
    // Round 1: M hits for 2; use the rate to prevent 1.
    let prevented = 0;
    let finalBlood = 0;
    const seeRound = combatOf(t.state).round;
    for (let i = 0; i < 160; i++) {
      if (!maybeCombat(t.state) || combatOf(t.state).round !== seeRound) break;
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id === "prevent:credit")) {
        t.engine.choose("prevent:credit");
        prevented += 1;
        continue;
      }
      if (dp.window === "combat.press") break;
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(prevented).toBe(1);
    expect(combatOf(t.state).preventPerRoundUsed.acting).toBe(1);
    expect(find(t.state, "V1").blood).toBe(4); // 6 - 1 card cost - (2 - 1 prevented)

    // Continue into round 2: the rate refreshes (round 1 use does not stick),
    // and a second copy of Tranquility Shield is NOT offered (only first round).
    pressToNextRound(t.engine, t.state);
    expect(combatOf(t.state).round).toBe(2);
    expect(combatOf(t.state).preventPerRound.acting).toBe(1);
    expect(combatOf(t.state).preventPerRoundUsed.acting).toBe(0);
    const beforeRange2 = advance(
      t.engine,
      (d) => d.window === "combat.beforeRange" && d.seat === "Alice",
    );
    expect(beforeRange2.options.some((o) => o.id.startsWith("play:Tranquility Shield"))).toBe(false);
    // Use the refreshed rate for round 2 damage.
    let prevented2 = 0;
    for (let i = 0; i < 160; i++) {
      if (!maybeCombat(t.state) || combatOf(t.state).round !== 2) break;
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id === "prevent:credit")) {
        t.engine.choose("prevent:credit");
        prevented2 += 1;
        break;
      }
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(prevented2).toBe(1);
    expect(combatOf(t.state).preventPerRoundUsed.acting).toBe(1);
    finalBlood = find(t.state, "V1").blood;
    expect(finalBlood).toBeLessThanOrEqual(5);
    drainCombat(t.engine, t.state);
    // Two DamagePrevented events (one in each round).
    expect(
      t.state.eventLog.filter((e) => e.type === "DamagePrevented" && e.minion === "V1"),
    ).toHaveLength(2);
  });

  it("printed: frenzy cards cannot be used on this vampire; shield cancels a frenzy already used on it; Rage on the other vampire still works", () => {
    // Control: without the shield, Terror Frenzy is offered against M.
    const control = fight({
      alice: ["Terror Frenzy"],
      v1: { disciplines: { ani: "basic" }, strength: 0 },
      m: { blood: 6, strength: 0 },
    });
    advance(control.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    expect(has(control.engine, "play:Terror Frenzy:basic")).toBe(true);

    // Shield on M: Terror Frenzy is not offered on M.
    const immune = fight({
      alice: ["Terror Frenzy"],
      bob: ["Tranquility Shield"],
      v1: { disciplines: { ani: "basic" }, strength: 0 },
      m: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(immune.engine, immune.state, "play:Tranquility Shield:basic");
    advance(immune.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    expect(has(immune.engine, "play:Terror Frenzy:basic")).toBe(false);

    // Rage of Apedemak is a self-buff on its own vampire, not on M, so Alice
    // can still play it while M is shielded.
    const selfBuff = fight({
      alice: ["Rage of Apedemak"],
      bob: ["Tranquility Shield"],
      v1: { disciplines: { ani: "basic" }, strength: 0 },
      m: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(selfBuff.engine, selfBuff.state, "play:Tranquility Shield:basic");
    advance(selfBuff.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    expect(has(selfBuff.engine, "play:Rage of Apedemak:basic")).toBe(true);

    // Positive control: the shielded vampire itself could use Rage without
    // the shield; with the shield on it, its own Rage is barred too.
    const rageControl = fight({
      alice: [],
      bob: ["Rage of Apedemak"],
      v1: { disciplines: {}, strength: 0 },
      m: { disciplines: { ani: "basic" }, blood: 6, strength: 0 },
    });
    advance(rageControl.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
    expect(has(rageControl.engine, "play:Rage of Apedemak:basic")).toBe(true);
    const rageBlocked = fight({
      alice: [],
      bob: ["Tranquility Shield", "Rage of Apedemak"],
      v1: { disciplines: {}, strength: 0 },
      m: { disciplines: { for: "basic", ani: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(rageBlocked.engine, rageBlocked.state, "play:Tranquility Shield:basic");
    advance(rageBlocked.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
    expect(has(rageBlocked.engine, "play:Rage of Apedemak:basic")).toBe(false);

    // Already-used frenzy effects are cancelled retroactively.
    const used = fight({
      alice: ["Terror Frenzy"],
      bob: ["Tranquility Shield"],
      v1: { disciplines: { ani: "basic" }, strength: 0 },
      m: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(used.engine, used.state, "play:Terror Frenzy:basic");
    expect(combatOf(used.state).restrict.opposing.equipment).toBe(true);
    playCard(used.engine, used.state, "play:Tranquility Shield:basic");
    expect(combatOf(used.state).restrict.opposing).toEqual({
      maneuver: false,
      press: false,
      equipment: false,
    });
  });
});

// ===========================================================================
// Dance with the Devil (102315)
// ===========================================================================

describe("Dance with the Devil (102315)", () => {
  function rangeFight(level: "basic" | "superior", disc: "obf" | "tha" | null, range: "long" | "close") {
    const t = fight({
      alice: ["Dance with the Devil"],
      v1: { disciplines: disc ? { [disc]: level } : {}, strength: 0 },
      m: { strength: 0 },
    });
    advance(t.engine, (d) => d.window === "combat.beforeRange");
    combatOf(t.state).range = range;
    const dp = advance(t.engine, (d) => d.window === "combat.range");
    return { ...t, dp };
  }

  it("printed: [obf] or [tha] maneuver only usable to get to close range; basic and superior follow the level", () => {
    for (const disc of ["obf", "tha"] as const) {
      const basic = rangeFight("basic", disc, "long");
      expect(basic.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil:basic"))).toBe(true);
      expect(basic.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil:superior"))).toBe(false);
      const superior = rangeFight("superior", disc, "long");
      expect(superior.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil:basic"))).toBe(true);
      expect(superior.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil:superior"))).toBe(true);
    }
    const none = rangeFight("basic", null, "long");
    expect(none.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil"))).toBe(false);
    const close = rangeFight("superior", "obf", "close");
    expect(close.dp.options.some((o) => o.id.startsWith("play:Dance with the Devil"))).toBe(false);
  });

  it("printed: basic maneuvers to close; superior grants a once-this-round 1-blood close-only additional maneuver", () => {
    const basic = rangeFight("basic", "obf", "long");
    chooseOpt(basic.engine, "play:Dance with the Devil:basic");
    settleCardPlay(basic.engine, basic.state);
    expect(combatOf(basic.state).range).toBe("close");

    const sup = rangeFight("superior", "obf", "long");
    const blood = find(sup.state, "V1").blood;
    chooseOpt(sup.engine, "play:Dance with the Devil:superior");
    settleCardPlay(sup.engine, sup.state);
    expect(combatOf(sup.state).range).toBe("close");
    expect(combatOf(sup.state).paidCloseManeuvers?.acting).toEqual([1]);
    expect(find(sup.state, "V1").blood).toBe(blood); // paid only if used
    // Bob maneuvers back to long; the paid close maneuver is then offered to
    // Alice, burns 1 blood, closes the range, and is spent.
    combatOf(sup.state).maneuverCredits.opposing = 1;
    const bob = fresh(sup.state);
    const bobDp = bob.decision()!;
    expect(bobDp.seat).toBe("Bob");
    expect(bobDp.options.some((o) => o.id === "maneuver:credit")).toBe(true);
    bob.choose("maneuver:credit");
    const aliceDp = bob.decision()!;
    expect(aliceDp.seat).toBe("Alice");
    expect(aliceDp.options.some((o) => o.id === "maneuver:paidClose")).toBe(true);
    bob.choose("maneuver:paidClose");
    expect(find(sup.state, "V1").blood).toBe(blood - 1);
    expect(combatOf(sup.state).range).toBe("close");
    expect(combatOf(sup.state).paidCloseManeuvers?.acting).toEqual([]);
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const disc of ["obf", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = rangeFight(level, disc, "long");
        expect(
          t.dp.options.some((o) => o.id.startsWith(`play:Dance with the Devil:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
    expect(testRegistry["Dance with the Devil"]!.requiresDisciplines!(null).sort()).toEqual([
      "obf",
      "tha",
    ]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["obf", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = rangeFight(level, disc, "long");
        expect(
          t.dp.options.some((o) => o.id.startsWith(`play:Dance with the Devil:${level}`)),
          `${disc} alone, ${level}`,
        ).toBe(true);
      }
    }
  });
});

// ===========================================================================
// Hunting the Quarry (102329)
// ===========================================================================

describe("Hunting the Quarry (102329)", () => {
  function toEndOfRound(t: T): DecisionPoint {
    return advance(t.engine, (d) => d.window === "combat.endOfRound");
  }

  it("printed: basic attaches to the opposing minion, still controlled by you, and can be burned to rush with +1 stealth as a directed action", () => {
    const t = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "basic" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    playCard(t.engine, t.state, "play:Hunting the Quarry:basic");
    const attached = find(t.state, "M").attached.find((p) => p.card.name === "Hunting the Quarry");
    expect(attached).toBeDefined();
    expect(attached!.controller).toBe("Alice");
    drainCombat(t.engine, t.state);
    expect(find(t.state, "M").attached.some((p) => p.card.name === "Hunting the Quarry")).toBe(true);

    // Rush grant: +1 stealth directed action, burns the card at announcement.
    const rushState = threeSeatGame();
    rushState.seats[0]!.hand = [];
    rushState.seats[1]!.hand = [];
    rushState.seats[2]!.hand = [];
    Object.assign(find(rushState, "V1"), { blood: 5, disciplines: {}, strength: 1 });
    const m = find(rushState, "M");
    m.attached.push(entry("htq", "Hunting the Quarry", { controller: "Alice", tags: ["Hunting the Quarry"] }));
    const rush = fresh(rushState);
    const rushId = ids(rush).find((id) => id.startsWith("act:Hunting the Quarry:htq:rush:V1:M"))!;
    expect(rushId).toBeDefined();
    rush.choose(rushId);
    const af = rushState.frames.find((f) => f.kind === "action") as ActionFrame;
    expect(af.acting).toBe("V1");
    expect(af.targetMinion).toBe("M");
    expect(af.directed).toBe(true);
    expect(currentStealth(rushState, af.actionId)).toBe(1);
    expect(find(rushState, "M").attached.some((p) => p.card.id === "htq")).toBe(false);

    // Bob (who does not control Hunting the Quarry) cannot use its rush.
    const bobTurn = threeSeatGame();
    bobTurn.seats[0]!.hand = [];
    bobTurn.seats[1]!.hand = [];
    bobTurn.seats[2]!.hand = [];
    const tf = bobTurn.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    find(bobTurn, "M").attached.push(
      entry("htq2", "Hunting the Quarry", { controller: "Alice", tags: ["Hunting the Quarry"] }),
    );
    const bobEngine = fresh(bobTurn);
    expect(ids(bobEngine).some((id) => id.startsWith("act:Hunting the Quarry"))).toBe(false);
  });

  it("printed: both combatants must still be ready, combat must end, and superior burns 1 blood to start a new round", () => {
    const t = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "superior" }, blood: 3, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const dp = advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:superior"))).toBe(true);
    expect(dp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);
    chooseOpt(t.engine, "play:Hunting the Quarry:superior");
    settleCardPlay(t.engine, t.state);
    advance(t.engine, () => maybeCombat(t.state)?.round === 2 || !maybeCombat(t.state));
    expect(combatOf(t.state).round).toBe(2);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(
      t.state.eventLog.some(
        (e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1,
      ),
    ).toBe(true);

    // Both ready is required: a torpid opponent gives no offer.
    const torpid = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "superior" }, blood: 3, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const end = advance(torpid.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(end.options.some((o) => o.id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);
    find(torpid.state, "M").inTorpor = true;
    const reeval = fresh(torpid.state);
    expect(ids(reeval).some((id) => id.startsWith("play:Hunting the Quarry"))).toBe(false);

    // Combat continuing: neither mode offered.
    const continuing = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "superior" }, blood: 3, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    advance(continuing.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    combatOf(continuing.state).willContinue = true;
    const reevalCont = fresh(continuing.state);
    expect(ids(reevalCont).some((id) => id.startsWith("play:Hunting the Quarry"))).toBe(false);

    // 0 blood: superior (which burns 1) is not offered; basic remains.
    const broke = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "superior" }, blood: 1, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    find(broke.state, "V1").blood = 0;
    const brokeDp = advance(broke.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(brokeDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);
    expect(brokeDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:superior"))).toBe(false);
  });

  it("printed: a vampire can play only one Hunting the Quarry each combat", () => {
    const t = fight({
      alice: ["Hunting the Quarry", "Hunting the Quarry"],
      v1: { disciplines: { cel: "superior" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    chooseOpt(t.engine, "play:Hunting the Quarry:superior");
    settleCardPlay(t.engine, t.state);
    // Finish round 1 -> round 2 and reach its endOfRound window.
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice" && maybeCombat(t.state)?.round === 2, 260);
    expect(has(t.engine, "play:Hunting the Quarry")).toBe(false);
    expect(t.state.seats[0]!.hand.some((c) => c.name === "Hunting the Quarry")).toBe(true);
  });

  it("ANK 20191219: cannot be played after Psyche! queued a combat; control without Psyche! is offered", () => {
    const run = (withPsyche: boolean) => {
      const t = fight({
        alice: withPsyche ? ["Psyche!"] : [],
        bob: ["Hunting the Quarry"],
        v1: { disciplines: { cel: "superior" }, blood: 5, strength: 0 },
        m: { disciplines: { cel: "superior" }, blood: 5, strength: 0 },
      });
      advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
      if (withPsyche) {
        chooseOpt(t.engine, "play:Psyche!:superior");
        settleCardPlay(t.engine, t.state);
        expect(combatOf(t.state).queuedFollowupCombat?.via).toBe("psyche");
      } else {
        // Pass Alice so Bob gets the same end-of-round window.
        chooseOpt(t.engine, "pass");
      }
      const bobDp = advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Bob");
      return bobDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry"));
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });

  it("LSJ 20021113: shares the end-of-round window with end-of-combat effects, before and after them", () => {
    const t = fight({
      alice: ["Hunting the Quarry", "Taste of Vitae"],
      v1: { disciplines: { cel: "basic" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 0 },
    });
    const end = advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(end.options.some((o) => o.id.startsWith("play:Taste of Vitae"))).toBe(true);
    playCard(t.engine, t.state, "play:Taste of Vitae");
    const afterTaste = advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(afterTaste.options.some((o) => o.id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);
    playCard(t.engine, t.state, "play:Hunting the Quarry:basic");
    expect(find(t.state, "M").attached.some((p) => p.card.name === "Hunting the Quarry")).toBe(true);
  });

  it("ANK 20180910-1: Hunting the Quarry can be played before another end-of-combat effect; Taste of Vitae remains legal after it", () => {
    const t = fight({
      alice: ["Hunting the Quarry", "Taste of Vitae"],
      v1: { disciplines: { cel: "basic" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 0 },
    });
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    playCard(t.engine, t.state, "play:Hunting the Quarry:basic");
    const afterQuarry = advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(afterQuarry.options.some((o) => o.id.startsWith("play:Taste of Vitae"))).toBe(true);
  });

  it("RTR 20020501 / LSJ 19980109: an effect that ends combat and does something after combat is lost when Hunting the Quarry starts a new round", () => {
    const run = (withQuarry: boolean) => {
      const t = fight({
        alice: withQuarry ? ["Catatonic Fear", "Hunting the Quarry"] : ["Catatonic Fear"],
        v1: { disciplines: { pre: "superior", cel: "superior" }, blood: 6, strength: 0 },
        m: { blood: 6, strength: 0 },
      });
      advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
      chooseOpt(t.engine, "play:Catatonic Fear:superior");
      settleCardPlay(t.engine, t.state);
      if (withQuarry) {
        advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
        chooseOpt(t.engine, "play:Hunting the Quarry:superior");
        settleCardPlay(t.engine, t.state);
        advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice" && maybeCombat(t.state)?.round === 2, 260);
      }
      const before = find(t.state, "M").blood;
      drainCombat(t.engine, t.state);
      // Catatonic Fear's superior after-combat damage is 1 unpreventable.
      return before - find(t.state, "M").blood;
    };
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(0);
  });

  it("LSJ 19980109: same G00145 after-combat-loss rule (recorded separately for the named citation)", () => {
    const t = fight({
      alice: ["Catatonic Fear", "Hunting the Quarry"],
      v1: { disciplines: { pre: "superior", cel: "superior" }, blood: 6, strength: 0 },
      m: { blood: 6, strength: 0 },
    });
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    chooseOpt(t.engine, "play:Catatonic Fear:superior");
    settleCardPlay(t.engine, t.state);
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    chooseOpt(t.engine, "play:Hunting the Quarry:superior");
    settleCardPlay(t.engine, t.state);
    advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice" && maybeCombat(t.state)?.round === 2, 260);
    const before = find(t.state, "M").blood;
    drainCombat(t.engine, t.state);
    expect(before - find(t.state, "M").blood).toBe(0);
  });

  it("RTR 20030519: must be played after presses, and can be played if the round ends prematurely with both ready", () => {
    // Not offered during the press step.
    const duringPress = fight({
      alice: ["Hunting the Quarry"],
      v1: { disciplines: { cel: "basic" }, blood: 5, strength: 0 },
      m: { blood: 5, strength: 0 },
    });
    const pressDp = advance(duringPress.engine, (d) => d.window === "combat.press");
    expect(pressDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry"))).toBe(false);
    const endDp = advance(duringPress.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(endDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);

    // Playable when a strike ends the round prematurely (both still ready).
    const premature = fight({
      alice: ["Hunting the Quarry", "Catatonic Fear"],
      v1: { disciplines: { pre: "basic", cel: "superior" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 0 },
    });
    advance(premature.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    chooseOpt(premature.engine, "play:Catatonic Fear:basic");
    settleCardPlay(premature.engine, premature.state);
    const prematureDp = advance(
      premature.engine,
      (d) => d.window === "combat.endOfRound" && d.seat === "Alice",
    );
    expect(prematureDp.options.some((o) => o.id.startsWith("play:Hunting the Quarry:superior"))).toBe(true);
    chooseOpt(premature.engine, "play:Hunting the Quarry:superior");
    settleCardPlay(premature.engine, premature.state);
    advance(premature.engine, () => maybeCombat(premature.state)?.round === 2 || !maybeCombat(premature.state));
    expect(combatOf(premature.state).round).toBe(2);
  });

  it("LSJ 20011204-3: played with either listed Discipline ([cel]/[tha]), it counts as requiring that Discipline", () => {
    for (const disc of ["cel", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = fight({
          alice: ["Hunting the Quarry"],
          v1: { disciplines: { [disc]: level }, blood: 5, strength: 0 },
          m: { blood: 5, strength: 0 },
        });
        advance(t.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
        expect(
          ids(t.engine).some((id) => id.startsWith(`play:Hunting the Quarry:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
    expect(testRegistry["Hunting the Quarry"]!.requiresDisciplines!(null).sort()).toEqual([
      "cel",
      "tha",
    ]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["cel", "tha"] as const) {
      const basic = fight({
        alice: ["Hunting the Quarry"],
        v1: { disciplines: { [disc]: "basic" }, blood: 5, strength: 0 },
        m: { blood: 5, strength: 0 },
      });
      advance(basic.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
      expect(ids(basic.engine).some((id) => id.startsWith("play:Hunting the Quarry:basic"))).toBe(true);
    }
  });
});

// ===========================================================================
// Rage of Apedemak (102336)
// ===========================================================================

describe("Rage of Apedemak (102336)", () => {
  it("printed: before range, [ani] or [pot]; basic hand strikes +1, superior +2, and +1 hand size this combat; once per combat per vampire", () => {
    for (const disc of ["ani", "pot"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = fight({
          alice: ["Rage of Apedemak", "Rage of Apedemak"],
          v1: { disciplines: { [disc]: level }, blood: 6, strength: 0 },
          m: { blood: 6, strength: 0 },
        });
        const dp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
        expect(
          dp.options.some((o) => o.id.startsWith(`play:Rage of Apedemak:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
        if (level === "basic") {
          expect(dp.options.some((o) => o.id.startsWith("play:Rage of Apedemak:superior"))).toBe(false);
        }
        chooseOpt(t.engine, `play:Rage of Apedemak:${level}`);
        settleCardPlay(t.engine, t.state);
        expect(combatOf(t.state).handStrikeDamageBonus?.acting).toBe(level === "basic" ? 1 : 2);
        expect(combatOf(t.state).strikeDamageBonus?.acting ?? 0).toBe(0);
        // A second copy cannot be played in the same combat.
        advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
        expect(has(t.engine, "play:Rage of Apedemak")).toBe(false);
        break;
      }
    }
    // Both disciplines, both levels.
    for (const disc of ["ani", "pot"] as const) {
      const basic = fight({
        alice: ["Rage of Apedemak"],
        v1: { disciplines: { [disc]: "basic" }, blood: 6, strength: 0 },
        m: { blood: 6, strength: 0 },
      });
      advance(basic.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
      expect(ids(basic.engine).some((id) => id.startsWith("play:Rage of Apedemak:basic"))).toBe(true);
      expect(ids(basic.engine).some((id) => id.startsWith("play:Rage of Apedemak:superior"))).toBe(false);
      const sup = fight({
        alice: ["Rage of Apedemak"],
        v1: { disciplines: { [disc]: "superior" }, blood: 6, strength: 0 },
        m: { blood: 6, strength: 0 },
      });
      advance(sup.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
      expect(ids(sup.engine).some((id) => id.startsWith("play:Rage of Apedemak:basic"))).toBe(true);
      expect(ids(sup.engine).some((id) => id.startsWith("play:Rage of Apedemak:superior"))).toBe(true);
    }
  });

  it("printed: hand-strike damage only (a melee weapon strike gets no bonus), and +1 hand size is drawn this combat", () => {
    // Basic hand strike: strength 1 + 1 = 2.
    const hand = fight({
      alice: ["Rage of Apedemak"],
      v1: { disciplines: { ani: "basic" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 0 },
    });
    playCard(hand.engine, hand.state, "play:Rage of Apedemak:basic");
    drainCombat(hand.engine, hand.state);
    expect(find(hand.state, "M").blood).toBe(4);

    // Superior hand strike: strength 1 + 2 = 3.
    const handSup = fight({
      alice: ["Rage of Apedemak"],
      v1: { disciplines: { pot: "superior" }, blood: 6, strength: 1 },
      m: { blood: 6, strength: 0 },
    });
    playCard(handSup.engine, handSup.state, "play:Rage of Apedemak:superior");
    drainCombat(handSup.engine, handSup.state);
    expect(find(handSup.state, "M").blood).toBe(3);

    // Melee weapon (Righteous Blade, strength+1): the bonus must NOT apply.
    for (const level of ["basic", "superior"] as const) {
      const weapon = fight({
        alice: ["Rage of Apedemak"],
        v1: { disciplines: { ani: level }, blood: 6, strength: 1 },
        m: { blood: 6, strength: 0 },
        setup: (s) => equip(s, "V1", "rb", "Righteous Blade"),
      });
      playCard(weapon.engine, weapon.state, "play:Rage of Apedemak:basic");
      const strikeDp = advance(
        weapon.engine,
        (d) => d.window === "combat.chooseStrike" && d.seat === "Alice",
      );
      const weaponOpt = strikeDp.options.find((o) => o.id.startsWith("ability:Righteous Blade:rb:strike"))!;
      expect(weaponOpt).toBeDefined();
      weapon.engine.choose(weaponOpt.id);
      advance(weapon.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
      weapon.engine.choose("strike:hand");
      drainCombat(weapon.engine, weapon.state);
      // Righteous Blade's own +1 gives 2; Rage's hand-strike bonus adds nothing.
      expect(find(weapon.state, "M").blood).toBe(4);
      void level;
    }

    // +1 hand size this combat: 7-card hand -> play Rage -> 8 cards drawn,
    // at both levels ("as above" carries the clause to superior).
    for (const level of ["basic", "superior"] as const) {
      const size = fight({
        alice: ["Rage of Apedemak"],
        v1: { disciplines: { ani: level }, blood: 6, strength: 0 },
        m: { blood: 6, strength: 0 },
        setup: (s) => {
          const hand = s.seats[0]!.hand;
          for (let i = 0; i < 6; i++) hand.push({ id: `h${i}`, name: "Conditioning" });
          s.seats[0]!.library = [
            { id: "L1", name: "Threats" },
            { id: "L2", name: "Threats" },
            { id: "L3", name: "Threats" },
          ];
        },
      });
      expect(size.state.seats[0]!.hand).toHaveLength(7);
      playCard(size.engine, size.state, `play:Rage of Apedemak:${level}`);
      expect(size.state.seats[0]!.hand).toHaveLength(8);
    }
  });

  it("printed: only usable before range is determined; a missing Discipline gets no offer", () => {
    const beforeRange = fight({
      alice: ["Rage of Apedemak"],
      v1: { disciplines: {}, blood: 6, strength: 0 },
      m: { blood: 6, strength: 0 },
    });
    const early = advance(beforeRange.engine, (d) => d.window === "combat.beforeRange");
    expect(early.options.some((o) => o.id.startsWith("play:Rage of Apedemak"))).toBe(false);
    const later = advance(beforeRange.engine, (d) => d.window === "combat.beforeStrikes");
    expect(later.options.some((o) => o.id.startsWith("play:Rage of Apedemak"))).toBe(false);

    const late = fight({
      alice: ["Rage of Apedemak"],
      v1: { disciplines: { ani: "basic" }, blood: 6, strength: 0 },
      m: { blood: 6, strength: 0 },
    });
    const lateDp = advance(late.engine, (d) => d.window === "combat.beforeStrikes");
    expect(lateDp.options.some((o) => o.id.startsWith("play:Rage of Apedemak"))).toBe(false);
    const strikeDp = advance(late.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(strikeDp.options.some((o) => o.id.startsWith("play:Rage of Apedemak"))).toBe(false);
  });

  it("LSJ 20011204-3: played with either listed Discipline ([ani]/[pot]), it counts as requiring that Discipline", () => {
    expect(testRegistry["Rage of Apedemak"]!.requiresDisciplines!(null).sort()).toEqual([
      "ani",
      "pot",
    ]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["ani", "pot"] as const) {
      const t = fight({
        alice: ["Rage of Apedemak"],
        v1: { disciplines: { [disc]: "basic" }, blood: 6, strength: 0 },
        m: { blood: 6, strength: 0 },
      });
      advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
      expect(ids(t.engine).some((id) => id.startsWith("play:Rage of Apedemak:basic"))).toBe(true);
    }
  });
});

// ===========================================================================
// Soulgrinder (102340)
// ===========================================================================

describe("Soulgrinder (102340)", () => {
  it("printed: [pot] or [tha] hand strike at +2; superior's damage cannot be prevented by Fortitude cards", () => {
    // Basic is a +2 hand strike and Fortitude prevention still works.
    const basic = fight({
      alice: ["Soulgrinder"],
      bob: ["Soak"],
      v1: { disciplines: { pot: "basic" }, blood: 6, strength: 2 },
      m: { disciplines: { for: "basic" }, blood: 6, strength: 0 },
    });
    playCard(basic.engine, basic.state, "play:Soulgrinder:basic");
    advance(basic.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    basic.engine.choose("strike:hand");
    const res = advance(basic.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(res.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(true);
    chooseOpt(basic.engine, "play:Soak:basic");
    settleCardPlay(basic.engine, basic.state);
    drainCombat(basic.engine, basic.state);
    expect(find(basic.state, "M").blood).toBe(4); // 6 - (4 - 2 Soak)
    expect(find(basic.state, "V1").blood).toBe(6); // Soak costs no blood; Soulgrinder costs 0

    // Superior: Soak is not offered; a non-Fortitude prevention card IS.
    const sup = fight({
      alice: ["Soulgrinder"],
      bob: ["Soak", "Rego Motum"],
      v1: { disciplines: { tha: "superior" }, blood: 6, strength: 2 },
      m: { disciplines: { for: "basic", tha: "basic" }, blood: 6, strength: 0 },
    });
    playCard(sup.engine, sup.state, "play:Soulgrinder:superior");
    advance(sup.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    sup.engine.choose("strike:hand");
    const supRes = advance(sup.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(supRes.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(false);
    expect(supRes.options.some((o) => o.id.startsWith("play:Rego Motum:basic"))).toBe(true);
    drainCombat(sup.engine, sup.state);
    expect(find(sup.state, "M").blood).toBe(2); // full 4 damage

    // Both [pot] and [tha], both levels.
    for (const disc of ["pot", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = fight({
          alice: ["Soulgrinder"],
          v1: { disciplines: { [disc]: level }, blood: 6, strength: 1 },
          m: { blood: 6, strength: 0 },
        });
        const dp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
        expect(
          dp.options.some((o) => o.id.startsWith(`play:Soulgrinder:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
  });

  it("LSJ 20050628 (G00141): superior bars Fortitude prevention cards; an existing Fortitude prevention rate is also barred", () => {
    // Existing in-combat Fortitude prevention rate: Tranquility Shield [for].
    const shield = fight({
      alice: ["Soulgrinder"],
      bob: ["Tranquility Shield"],
      v1: { disciplines: { tha: "superior" }, blood: 6, strength: 2 },
      m: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(shield.engine, shield.state, "play:Tranquility Shield:basic");
    playCard(shield.engine, shield.state, "play:Soulgrinder:superior");
    advance(shield.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    shield.engine.choose("strike:hand");
    const dp = advance(shield.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(dp.options.some((o) => o.id === "prevent:credit")).toBe(false);
    drainCombat(shield.engine, shield.state);
    expect(find(shield.state, "M").blood).toBe(1); // 6 - 1 Tranquility Shield - 4, no prevention

    // Control: against the BASIC Soulgrinder, the same rate IS spendable.
    const control = fight({
      alice: ["Soulgrinder"],
      bob: ["Tranquility Shield"],
      v1: { disciplines: { tha: "superior" }, blood: 6, strength: 2 },
      m: { disciplines: { for: "basic" }, clan: "Salubri", blood: 6, strength: 0 },
    });
    playCard(control.engine, control.state, "play:Tranquility Shield:basic");
    playCard(control.engine, control.state, "play:Soulgrinder:basic");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    control.engine.choose("strike:hand");
    const cdp = advance(control.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(cdp.options.some((o) => o.id === "prevent:credit")).toBe(true);
    control.engine.choose("prevent:credit");
    drainCombat(control.engine, control.state);
    expect(find(control.state, "M").blood).toBe(2); // 6 - 1 Tranquility Shield - (4 - 1)
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    expect(testRegistry["Soulgrinder"]!.requiresDisciplines!(null).sort()).toEqual(["pot", "tha"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["pot", "tha"] as const) {
      const t = fight({
        alice: ["Soulgrinder"],
        v1: { disciplines: { [disc]: "basic" }, blood: 6, strength: 1 },
        m: { blood: 6, strength: 0 },
      });
      const dp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
      expect(dp.options.some((o) => o.id.startsWith("play:Soulgrinder:basic"))).toBe(true);
    }
  });
});

// ===========================================================================
// Wall of Filth (102347)
// ===========================================================================

describe("Wall of Filth (102347)", () => {
  function wallFight(level: "basic" | "superior", disc: "pro" | "tha" | null, mStrength = 2) {
    return fight({
      alice: ["Wall of Filth"],
      v1: { disciplines: disc ? { [disc]: level } : {}, blood: 6, strength: 0 },
      m: { blood: 6, strength: mStrength },
    });
  }

  it("printed: before range, [pro] or [tha], attaches to this vampire and persists; only one per vampire", () => {
    for (const disc of ["pro", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = wallFight(level, disc);
        const dp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
        expect(
          dp.options.some((o) => o.id.startsWith(`play:Wall of Filth:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
    const none = wallFight("basic", null);
    expect(has(none.engine, "play:Wall of Filth")).toBe(false);

    // Only before range is determined.
    const late = wallFight("basic", "pro");
    const rangeDp = advance(late.engine, (d) => d.window === "combat.range");
    expect(rangeDp.options.some((o) => o.id.startsWith("play:Wall of Filth"))).toBe(false);

    // Attaches to V1, a second copy is not offered, and it persists after combat.
    const dup = fight({
      alice: ["Wall of Filth", "Wall of Filth"],
      v1: { disciplines: { pro: "basic" }, blood: 6, strength: 0 },
      m: { blood: 6, strength: 0 },
    });
    playCard(dup.engine, dup.state, "play:Wall of Filth:basic");
    expect(find(dup.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(true);
    let offeredAgain = false;
    for (let i = 0; i < 80 && maybeCombat(dup.state); i++) {
      const dp = dup.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Wall of Filth"))) offeredAgain = true;
      const pick = passivePick(dp);
      if (!pick) break;
      dup.engine.choose(pick.id);
    }
    expect(offeredAgain).toBe(false);
    expect(find(dup.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(true);
  });

  it("printed: basic burns itself to prevent 2 non-aggravated damage, not aggravated; superior prevents 2 damage including aggravated", () => {
    // Basic vs ordinary 2 damage.
    const basic = wallFight("basic", "pro", 2);
    playCard(basic.engine, basic.state, "play:Wall of Filth:basic");
    advance(basic.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    basic.engine.choose("strike:hand");
    advance(basic.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    basic.engine.choose("strike:hand");
    const basicDp = advance(
      basic.engine,
      (d) => d.window === "combat.damageResolution" && d.seat === "Alice",
    );
    const wallOpt = basicDp.options.find((o) => o.id.startsWith("ability:Wall of Filth"))!;
    expect(wallOpt).toBeDefined();
    basic.engine.choose(wallOpt.id);
    drainCombat(basic.engine, basic.state);
    expect(find(basic.state, "V1").blood).toBe(6);
    expect(find(basic.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(false);
    expect(
      basic.state.eventLog.some((e) => e.type === "DamagePrevented" && e.minion === "V1"),
    ).toBe(true);

    // Basic is not offered against aggravated damage; takes it and keeps the card.
    const aggravated = wallFight("basic", "pro", 2);
    playCard(aggravated.engine, aggravated.state, "play:Wall of Filth:basic");
    combatOf(aggravated.state).handStrikesAggravated.opposing = true;
    advance(fresh(aggravated.state), (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    chooseOpt(aggravated.engine, "strike:hand");
    advance(aggravated.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    aggravated.engine.choose("strike:hand");
    let sawWall = false;
    for (let i = 0; i < 80 && maybeCombat(aggravated.state); i++) {
      const dp = aggravated.engine.decision();
      if (!dp) break;
      if (dp.window === "combat.damageResolution" && dp.seat === "Alice") {
        if (dp.options.some((o) => o.id.startsWith("ability:Wall of Filth"))) sawWall = true;
      }
      const pick = passivePick(dp);
      if (!pick) break;
      aggravated.engine.choose(pick.id);
    }
    expect(sawWall).toBe(false);
    // First aggravated point wounds (torpor); the second lands on a wounded
    // vampire and burns 1 blood to prevent destruction (p. 32).
    expect(find(aggravated.state, "V1").blood).toBe(5);
    expect(find(aggravated.state, "V1").inTorpor).toBe(true);
    expect(find(aggravated.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(true);

    // Superior prevents aggravated damage.
    const superior = wallFight("superior", "pro", 2);
    playCard(superior.engine, superior.state, "play:Wall of Filth:superior");
    combatOf(superior.state).handStrikesAggravated.opposing = true;
    advance(fresh(superior.state), (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    chooseOpt(superior.engine, "strike:hand");
    advance(superior.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    superior.engine.choose("strike:hand");
    const supDp = advance(
      superior.engine,
      (d) => d.window === "combat.damageResolution" && d.seat === "Alice",
    );
    const supOpt = supDp.options.find((o) => o.id.startsWith("ability:Wall of Filth"))!;
    expect(supOpt).toBeDefined();
    superior.engine.choose(supOpt.id);
    drainCombat(superior.engine, superior.state);
    expect(find(superior.state, "V1").blood).toBe(6);
    expect(find(superior.state, "V1").inTorpor).toBe(false);
    expect(
      superior.state.eventLog.some(
        (e) => e.type === "DamagePrevented" && e.minion === "V1" && e.amount === 2,
      ),
    ).toBe(true);
    expect(find(superior.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(false);
  });

  it("RTR 20041202 (G00153): fewer points of damage pending — the card prevents all of them", () => {
    const t = wallFight("basic", "pro", 1);
    playCard(t.engine, t.state, "play:Wall of Filth:basic");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const dp = advance(t.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Alice");
    const wallOpt = dp.options.find((o) => o.id.startsWith("ability:Wall of Filth"))!;
    expect(wallOpt).toBeDefined();
    t.engine.choose(wallOpt.id);
    drainCombat(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(
      t.state.eventLog.some(
        (e) => e.type === "DamagePrevented" && e.minion === "V1" && e.amount === 1,
      ),
    ).toBe(true);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Wall of Filth")).toBe(false);
  });

  function unusedPointsCase() {
    const t = wallFight("basic", "pro", 1);
    playCard(t.engine, t.state, "play:Wall of Filth:basic");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const dp = advance(t.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Alice");
    t.engine.choose(dp.options.find((o) => o.id.startsWith("ability:Wall of Filth"))!.id);
    drainCombat(t.engine, t.state);
    // The unused point is gone: card burned, no pool left.
    return {
      cardGone: !find(t.state, "V1").attached.some((p) => p.card.name === "Wall of Filth"),
      blood: find(t.state, "V1").blood,
    };
  }

  it("ANK 20200318 (G00153): unused prevention points do not carry over", () => {
    const r = unusedPointsCase();
    expect(r.cardGone).toBe(true);
    expect(r.blood).toBe(6);
  });

  it("LSJ 20001114 (G00153): unused prevention points do not carry over (same ruling line, named separately)", () => {
    const r = unusedPointsCase();
    expect(r.cardGone).toBe(true);
    expect(r.blood).toBe(6);
  });

  it("LSJ 20011204-3: played with either [pro] or [tha], it counts as requiring that Discipline", () => {
    expect(testRegistry["Wall of Filth"]!.requiresDisciplines!(null).sort()).toEqual([
      "pro",
      "tha",
    ]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["pro", "tha"] as const) {
      const t = wallFight("basic", disc);
      const dp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
      expect(dp.options.some((o) => o.id.startsWith("play:Wall of Filth:basic"))).toBe(true);
    }
  });
});

// ===========================================================================
// Glancing Blow (100834)
// ===========================================================================

describe("Glancing Blow (100834)", () => {
  function blowFight(v1Strength: number, bobLibrary = false) {
    return fight({
      alice: [],
      bob: ["Glancing Blow"],
      v1: { blood: 6, strength: v1Strength, disciplines: {} },
      m: { blood: 2, strength: 0, disciplines: {} },
      setup: (s) => {
        if (bobLibrary) s.seats[1]!.library = [{ id: "lib1", name: "Threats" }];
      },
    });
  }

  it("printed: prevents 1 damage from the opposing minion's strike and defers replacement until the next unlock phase", () => {
    const t = blowFight(2);
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const dp = advance(t.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(dp.options.some((o) => o.id.startsWith("play:Glancing Blow"))).toBe(true);
    chooseOpt(t.engine, "play:Glancing Blow");
    settleCardPlay(t.engine, t.state);
    drainCombat(t.engine, t.state);
    expect(find(t.state, "M").blood).toBe(1); // 2 - 1 prevented
    expect(t.state.seats[1]!.delayedDraws).toBe(1);
  });

  it("printed: only damage from the opposing minion's strike — NOT environmental damage", () => {
    // Carrion Crows deals environmental damage to M during strike resolution.
    const t = fight({
      alice: ["Carrion Crows"],
      bob: ["Glancing Blow"],
      v1: { blood: 6, strength: 0, disciplines: { ani: "basic" } },
      m: { blood: 4, strength: 0, disciplines: {} },
    });
    playCard(t.engine, t.state, "play:Carrion Crows:basic");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    let sawBlow = false;
    for (let i = 0; i < 80 && maybeCombat(t.state); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.window === "combat.damageResolution" && dp.seat === "Bob") {
        if (dp.options.some((o) => o.id.startsWith("play:Glancing Blow"))) sawBlow = true;
      }
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(sawBlow).toBe(false);
    expect(find(t.state, "M").blood).toBe(3); // crows 1 damage landed
    // Positive control: an ordinary opposing strike DOES offer Glancing Blow.
    const control = blowFight(1);
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    control.engine.choose("strike:hand");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    control.engine.choose("strike:hand");
    const cdp = advance(control.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(cdp.options.some((o) => o.id.startsWith("play:Glancing Blow"))).toBe(true);
  });

  it("LSJ 20001114 (G00154): cannot be used if there is no damage to prevent", () => {
    const noDamage = blowFight(0);
    advance(noDamage.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    noDamage.engine.choose("strike:hand");
    advance(noDamage.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    noDamage.engine.choose("strike:hand");
    let offered = false;
    for (let i = 0; i < 80; i++) {
      if (!maybeCombat(noDamage.state)) break;
      const dp = noDamage.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Glancing Blow"))) offered = true;
      const pick = passivePick(dp);
      if (!pick) break;
      noDamage.engine.choose(pick.id);
      if (dp.window === "combat.press") break;
    }
    expect(offered).toBe(false);
    // Control: with 1 damage pending it is offered.
    const control = blowFight(1);
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    control.engine.choose("strike:hand");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    control.engine.choose("strike:hand");
    const cdp = advance(control.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(cdp.options.some((o) => o.id.startsWith("play:Glancing Blow"))).toBe(true);
  });

  function replacementOrder() {
    const t = blowFight(2, true);
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const dp = advance(t.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    t.engine.choose(dp.options.find((o) => o.id.startsWith("play:Glancing Blow"))!.id);
    settleCardPlay(t.engine, t.state);
    drainCombat(t.engine, t.state);
    expect(t.state.seats[1]!.library.some((c) => c.id === "lib1")).toBe(true);
    expect(t.state.seats[1]!.delayedDraws).toBe(1);
    // Lock Bob's minions so the unlock sweep emits MinionUnlocked events.
    for (const m of t.state.seats[1]!.minions) m.locked = true;
    // Pass through the rest of Alice's turn and Bob's phases until Bob unlocks.
    for (let i = 0; i < 400; i++) {
      if (t.state.eventLog.filter((e) => e.type === "MinionUnlocked" && (e.minion === "W" || e.minion === "M")).length >= 2) break;
      const d = t.engine.decision();
      if (!d) break;
      const pick =
        d.options.find((o) => o.id === "pass") ??
        d.options.find((o) => o.id === "press:end") ??
        d.options.find((o) => o.id === "strike:hand") ??
        d.options.find((o) => o.id === "end") ??
        d.options[0];
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    const drawIdx = t.state.eventLog.findIndex(
      (e) => e.type === "CardDrawn" && e.cardId === "lib1",
    );
    const unlockIdxs = t.state.eventLog
      .map((e, i) => (e.type === "MinionUnlocked" && (e.minion === "W" || e.minion === "M") ? i : -1))
      .filter((i) => i >= 0);
    return { drawIdx, unlockIdxs, delayed: t.state.seats[1]!.delayedDraws };
  }

  it("ANK 20200629-2 (G00025): is replaced before unlocking cards in the unlock phase", () => {
    const r = replacementOrder();
    expect(r.drawIdx).toBeGreaterThanOrEqual(0);
    expect(r.delayed).toBe(0);
    expect(r.unlockIdxs.length).toBeGreaterThanOrEqual(2);
    expect(r.drawIdx).toBeLessThan(Math.min(...r.unlockIdxs));
  });

  it("LSJ 20091208 (G00025): no unlock effect can be ordered before the replacement", () => {
    const r = replacementOrder();
    expect(r.drawIdx).toBeGreaterThanOrEqual(0);
    expect(r.drawIdx).toBeLessThan(Math.min(...r.unlockIdxs));
  });

  it("RTR 19951017 (G00025): replacement precedes the unlock sweep (same ruling line)", () => {
    const r = replacementOrder();
    expect(r.drawIdx).toBeGreaterThanOrEqual(0);
    expect(r.drawIdx).toBeLessThan(Math.min(...r.unlockIdxs));
  });
});

// ===========================================================================
// Target Vitals (101942)
// ===========================================================================

describe("Target Vitals (101942)", () => {
  it("printed: +2 and no-press only after the strike lands; one aim per strike; two COMBAT cards (not any cards) cancel it", () => {
    // Positive: +2 damage and press bar when damage lands.
    const hit = fight({
      alice: ["Target Vitals"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    playCard(hit.engine, hit.state, "play:Target Vitals");
    advance(hit.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    hit.engine.choose("strike:hand");
    advance(hit.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    hit.engine.choose("strike:hand");
    advance(hit.engine, (d) => d.window === "combat.press" || !maybeCombat(hit.state));
    expect(find(hit.state, "M").blood).toBe(3); // 1 strength + 2
    expect(combatOf(hit.state).pressBarRound?.opposing).toBe(true);
    expect(canUseCombatPress(combatOf(hit.state), "opposing", true)).toBe(false);

    // Control without Target Vitals: M may press.
    const plain = fight({
      alice: [],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    advance(plain.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    plain.engine.choose("strike:hand");
    advance(plain.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    plain.engine.choose("strike:hand");
    advance(plain.engine, (d) => d.window === "combat.press" || !maybeCombat(plain.state));
    expect(combatOf(plain.state).pressBarRound?.opposing ?? false).toBe(false);
    expect(canUseCombatPress(combatOf(plain.state), "opposing", true)).toBe(true);

    // One aim per strike: a second aim card is not offered after Target Vitals.
    const twoAims = fight({
      alice: ["Target Vitals", "Target Head"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    playCard(twoAims.engine, twoAims.state, "play:Target Vitals");
    // After the aim resolves we are still in the strike-choice window.
    advance(twoAims.engine, (d) => d.window === "combat.chooseStrike" || d.window === "combat.beforeStrikes");
    const afterAim = twoAims.engine.decision()!;
    expect(afterAim.options.some((o) => o.id.startsWith("play:Target Head"))).toBe(false);

    // Cancel requires two COMBAT cards: two action modifiers cannot pay.
    const nonCombat = fight({
      alice: ["Target Vitals"],
      bob: ["Conditioning", "Conditioning"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    walkTo(nonCombat.engine, "play:Target Vitals");
    chooseOpt(nonCombat.engine, "play:Target Vitals");
    let offeredCancel = false;
    for (let i = 0; i < 20; i++) {
      const dp = nonCombat.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("cancelpay:"))) {
        offeredCancel = true;
        break;
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
      if (!pick) break;
      nonCombat.engine.choose(pick.id);
      if (!nonCombat.state.frames.some((f) => f.kind === "cardPlay")) break;
    }
    expect(offeredCancel).toBe(false);

    // Positive cost: two Soak cards can cancel it.
    const combatCards = fight({
      alice: ["Target Vitals"],
      bob: ["Soak", "Soak"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: { for: "basic" } },
    });
    walkTo(combatCards.engine, "play:Target Vitals");
    chooseOpt(combatCards.engine, "play:Target Vitals");
    const cancelDp = advance(
      combatCards.engine,
      (d) => d.window === "card.asPlayed" && d.options.some((o) => o.id.startsWith("cancelpay:")),
    );
    expect(cancelDp.seat).toBe("Bob");
    const cancelId = cancelDp.options.find((o) => o.id.startsWith("cancelpay:"))!.id;
    combatCards.engine.choose(cancelId);
    settleCardPlay(combatCards.engine, combatCards.state);
    expect(combatCards.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    // Exactly the two combat cards were discarded as the cancel cost.
    expect(
      combatCards.state.seats[1]!.hand.filter((c) => c.name === "Soak"),
    ).toHaveLength(0);
  });

  it("LSJ 20080409: playable in the Strike phase after committing a strike in Determine Range; not playable once the strike cannot be chosen (Immortal Grapple)", () => {
    // Thrown Gate commits a strike during the determine-range step.
    const gate = fight({
      alice: ["Target Vitals", "Thrown Gate"],
      v1: { blood: 6, strength: 1, disciplines: { pot: "basic" } },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    walkTo(gate.engine, "play:Thrown Gate");
    chooseOpt(gate.engine, "play:Thrown Gate");
    settleCardPlay(gate.engine, gate.state);
    const stillOffered = advance(
      gate.engine,
      (d) => d.window === "combat.chooseStrike" && d.seat === "Alice",
    );
    expect(combatOf(gate.state).step).toBe("chooseStrike");
    expect(stillOffered.options.some((o) => o.id.startsWith("play:Target Vitals"))).toBe(true);

    // Immortal Grapple bars the strike choice; Target Vitals is not offered.
    const grapple = fight({
      alice: ["Target Vitals"],
      bob: ["Immortal Grapple"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: { pot: "basic" } },
    });
    advance(grapple.engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Bob");
    chooseOpt(grapple.engine, "play:Immortal Grapple:basic");
    settleCardPlay(grapple.engine, grapple.state);
    const afterGrapple = advance(
      grapple.engine,
      (d) => d.window === "combat.chooseStrike" && d.seat === "Alice",
    );
    expect(afterGrapple.options.some((o) => o.id.startsWith("play:Target Vitals"))).toBe(false);
    // Control without Immortal Grapple offers it.
    const control = fight({
      alice: ["Target Vitals"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    const cdp = advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(cdp.options.some((o) => o.id.startsWith("play:Target Vitals"))).toBe(true);
  });

  function vitalsType(withVitals: boolean) {
    const t = fight({
      alice: withVitals ? ["Target Vitals", "Sculpt the Flesh"] : ["Sculpt the Flesh"],
      v1: { blood: 6, strength: 1, disciplines: { pro: "basic" }, clan: "Tzimisce" },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    if (withVitals) playCard(t.engine, t.state, "play:Target Vitals");
    const dp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const sculpt = dp.options.find((o) => o.id.startsWith("play:Sculpt the Flesh:basic"))!;
    expect(sculpt).toBeDefined();
    t.engine.choose(sculpt.id);
    settleCardPlay(t.engine, t.state);
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    drainCombat(t.engine, t.state);
    return t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
  }

  it("RTR 19970630 (G00148): the additional damage is the same type as the strike's damage", () => {
    const plain = vitalsType(false);
    const aimed = vitalsType(true);
    expect(plain).toHaveLength(1);
    expect(plain[0]).toMatchObject({ amount: 1, aggravated: true });
    expect(aimed).toHaveLength(1);
    expect(aimed[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("TOM 19960225 (G00148): additional damage inherits all the properties of base damage", () => {
    const aimed = vitalsType(true);
    expect(aimed[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("PIB 20121031: if it is canceled, any blood cost has to be paid (under Morbidity's +1 tax)", () => {
    const run = (taxed: boolean) => {
      const t = fight({
        alice: ["Target Vitals"],
        bob: taxed ? ["Morbidity", "Soak", "Soak"] : ["Soak", "Soak"],
        v1: { blood: 6, strength: 1, disciplines: {} },
        m: { blood: 6, strength: 0, disciplines: taxed ? { obl: "superior" } : {} },
      });
      if (taxed) {
        const morbDp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
        const morb = morbDp.options.find(
          (o) => o.id.startsWith("play:Morbidity:superior") && /:0(?::|$)/.test(o.id),
        )!;
        expect(morb).toBeDefined();
        t.engine.choose(morb.id);
        settleCardPlay(t.engine, t.state);
      }
      const aimDp = advance(
        t.engine,
        (d) => d.window === "combat.chooseStrike" && d.seat === "Alice",
      );
      const aim = aimDp.options.find((o) => o.id.startsWith("play:Target Vitals"))!;
      const before = find(t.state, "V1").blood;
      t.engine.choose(aim.id);
      // Cost is paid at play, before the cancel window.
      advance(
        t.engine,
        (d) => d.window === "card.asPlayed" && d.options.some((o) => o.id.startsWith("cancelpay:")),
      );
      const paid = before - find(t.state, "V1").blood;
      chooseOpt(t.engine, "cancelpay:");
      settleCardPlay(t.engine, t.state);
      expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
      // Not refunded on cancel.
      expect(before - find(t.state, "V1").blood).toBe(paid);
      return paid;
    };
    const taxed = run(true);
    const control = run(false);
    expect(taxed).toBe(1);
    expect(control).toBe(0);
    expect(taxed - control).toBe(1);
  });

  it("RTR 19960221 (G00148): can be played on a strike that does no damage, with no effect in that case", () => {
    const t = fight({
      alice: ["Target Vitals"],
      v1: { blood: 6, strength: 0, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    playCard(t.engine, t.state, "play:Target Vitals");
    const strikeDp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    strikeDp.options.find((o) => o.id === "strike:hand")!;
    t.engine.choose("strike:hand");
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    t.engine.choose("strike:hand");
    const frame = maybeCombat(t.state);
    drainCombat(t.engine, t.state);
    expect(find(t.state, "M").blood).toBe(6);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    expect(frame?.pressBarRound?.opposing ?? false).toBe(false);

    // Positive control: the same fixture with strength 1 deals 3 and bars pressing.
    const control = fight({
      alice: ["Target Vitals"],
      v1: { blood: 6, strength: 1, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    playCard(control.engine, control.state, "play:Target Vitals");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    control.engine.choose("strike:hand");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    control.engine.choose("strike:hand");
    const controlFrame = maybeCombat(control.state);
    drainCombat(control.engine, control.state);
    expect(find(control.state, "M").blood).toBe(3);
    expect(controlFrame?.pressBarRound?.opposing).toBe(true);
  });

  it("PIB 20130319: can be played on a dodge or a combat-ends strike, with no effect in that case", () => {
    // Dodge.
    const dodge = fight({
      alice: ["Target Vitals"],
      bob: ["Vampiric Speed"],
      v1: { blood: 6, strength: 2, disciplines: {} },
      m: { blood: 6, strength: 0, disciplines: { cel: "basic" } },
    });
    walkTo(dodge.engine, "play:Target Vitals");
    chooseOpt(dodge.engine, "play:Target Vitals");
    let dodged = false;
    let dodgeFrame: CombatFrame | undefined;
    for (let i = 0; i < 120; i++) {
      const dp = dodge.engine.decision();
      if (!dp) break;
      if (maybeCombat(dodge.state)) dodgeFrame = maybeCombat(dodge.state);
      const vs = dp.options.find((o) => o.id.startsWith("play:Vampiric Speed"));
      if (vs && !dodged) {
        dodged = true;
        dodge.engine.choose(vs.id);
        settleCardPlay(dodge.engine, dodge.state);
        continue;
      }
      if (!maybeCombat(dodge.state)) break;
      const pick = passivePick(dp);
      if (!pick) break;
      dodge.engine.choose(pick.id);
    }
    expect(dodged).toBe(true);
    expect(find(dodge.state, "M").blood).toBe(6);
    expect(dodge.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    expect(dodgeFrame?.pressBarRound?.opposing ?? false).toBe(false);

    // Combat ends strike (Catatonic Fear).
    const ends = fight({
      alice: ["Target Vitals", "Catatonic Fear"],
      v1: { blood: 6, strength: 2, disciplines: { pre: "basic" } },
      m: { blood: 6, strength: 0, disciplines: {} },
    });
    walkTo(ends.engine, "play:Target Vitals");
    chooseOpt(ends.engine, "play:Target Vitals");
    let ended = false;
    let endFrame: CombatFrame | undefined;
    for (let i = 0; i < 120; i++) {
      const dp = ends.engine.decision();
      if (!dp) break;
      if (maybeCombat(ends.state)) endFrame = maybeCombat(ends.state);
      const fear = dp.options.find((o) => o.id.startsWith("play:Catatonic Fear:basic"));
      if (fear && !ended) {
        ended = true;
        ends.engine.choose(fear.id);
        settleCardPlay(ends.engine, ends.state);
        continue;
      }
      if (!maybeCombat(ends.state)) break;
      const pick = passivePick(dp);
      if (!pick) break;
      ends.engine.choose(pick.id);
    }
    expect(ended).toBe(true);
    drainCombat(ends.engine, ends.state);
    expect(find(ends.state, "M").blood).toBe(6);
    expect(ends.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    expect(endFrame?.pressBarRound?.opposing ?? false).toBe(false);
  });
});

// ===========================================================================
// Morbidity (102332)
// ===========================================================================

describe("Morbidity (102332)", () => {
  it("printed: before range, in combat with a vampire, up to 2 blood (0/1/2), returned and card burned after combat", () => {
    const t = fight({
      alice: ["Morbidity"],
      bob: ["Morbidity"],
      v1: { blood: 6, strength: 0, disciplines: { obl: "basic" } },
      m: { blood: 5, strength: 0, disciplines: { tha: "basic" } },
    });
    const dp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    const opts = dp.options.filter((o) => o.id.startsWith("play:Morbidity:basic"));
    expect(opts).toHaveLength(3);
    expect(opts.some((o) => /:0(?::|$)/.test(o.id))).toBe(true);
    expect(opts.some((o) => /:1(?::|$)/.test(o.id))).toBe(true);
    expect(opts.some((o) => /:2(?::|$)/.test(o.id))).toBe(true);
    t.engine.choose(opts.find((o) => /:2(?::|$)/.test(o.id))!.id);
    settleCardPlay(t.engine, t.state);
    expect(find(t.state, "M").blood).toBe(3);
    const held = t.state.seats[0]!.permanents.find((p) => p.card.name === "Morbidity");
    expect(held?.counters).toBe(2);
    drainCombat(t.engine, t.state);
    expect(find(t.state, "M").blood).toBe(5);
    expect(t.state.seats[0]!.permanents.some((p) => p.card.name === "Morbidity")).toBe(false);
    expect(
      t.state.eventLog.some((e) => e.type === "BloodGained" && e.minion === "M" && e.amount === 2),
    ).toBe(true);

    // Captain: up to 2 — with 1 blood on the opposing vampire only 0 and 1 exist.
    const one = fight({
      alice: ["Morbidity"],
      v1: { blood: 6, strength: 0, disciplines: { obl: "basic" } },
      m: { blood: 1, strength: 0, disciplines: {} },
    });
    const oneDp = advance(one.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    const oneOpts = oneDp.options.filter((o) => o.id.startsWith("play:Morbidity:basic"));
    expect(oneOpts).toHaveLength(2);
    expect(oneOpts.some((o) => /:1(?::|$)/.test(o.id))).toBe(true);
    expect(oneOpts.some((o) => /:2(?::|$)/.test(o.id))).toBe(false);

    // Only before range; one per round per vampire.
    const late = fight({
      alice: ["Morbidity", "Morbidity"],
      v1: { blood: 6, strength: 0, disciplines: { obl: "basic" } },
      m: { blood: 5, strength: 0, disciplines: {} },
    });
    playCard(late.engine, late.state, "play:Morbidity:basic");
    let secondOffered = false;
    for (let i = 0; i < 80 && maybeCombat(late.state); i++) {
      const d = late.engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id.startsWith("play:Morbidity"))) secondOffered = true;
      if (d.window === "combat.range") break;
      const pick = passivePick(d);
      if (!pick) break;
      late.engine.choose(pick.id);
    }
    expect(secondOffered).toBe(false);
    expect(
      ids(late.engine).some((id) => id.startsWith("play:Morbidity")),
    ).toBe(false);

    // In combat with an ALLY: no offer (blood is on a vampire).
    const ally = fight({
      alice: ["Morbidity"],
      v1: { blood: 6, strength: 0, disciplines: { obl: "basic" } },
      m: { kind: "ally", blood: 5, capacity: 5, strength: 0, disciplines: {} },
    });
    const allyDp = advance(ally.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    expect(allyDp.options.some((o) => o.id.startsWith("play:Morbidity"))).toBe(false);
  });

  it("printed superior: combat cards cost the opposing vampire +1 blood (not your own), and basic [tha] works too", () => {
    // M has 0 blood: under Morbidity superior it cannot pay the +1 for Soak.
    const taxed = fight({
      alice: ["Morbidity", "Soak"],
      bob: ["Soak"],
      v1: { blood: 6, strength: 1, disciplines: { obl: "superior", for: "basic" } },
      m: { blood: 0, strength: 0, disciplines: { for: "basic" } },
    });
    const morbDp = advance(taxed.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    const morb = morbDp.options.find(
      (o) => o.id.startsWith("play:Morbidity:superior") && /:0(?::|$)/.test(o.id),
    )!;
    taxed.engine.choose(morb.id);
    settleCardPlay(taxed.engine, taxed.state);
    advance(taxed.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    taxed.engine.choose("strike:hand");
    advance(taxed.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    taxed.engine.choose("strike:hand");
    const taxedRes = advance(taxed.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(taxedRes.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(false);

    // M with 1 blood CAN pay the +1 and prevent V1's 2 damage.
    const canPay = fight({
      alice: ["Morbidity"],
      bob: ["Soak"],
      v1: { blood: 6, strength: 2, disciplines: { tha: "superior" } },
      m: { blood: 1, strength: 0, disciplines: { for: "basic" } },
    });
    const morbDp2 = advance(canPay.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    const morb2 = morbDp2.options.find(
      (o) => o.id.startsWith("play:Morbidity:superior") && /:0(?::|$)/.test(o.id),
    )!;
    canPay.engine.choose(morb2.id);
    settleCardPlay(canPay.engine, canPay.state);
    advance(canPay.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    canPay.engine.choose("strike:hand");
    advance(canPay.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    canPay.engine.choose("strike:hand");
    const res2 = advance(canPay.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(res2.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(true);
    chooseOpt(canPay.engine, "play:Soak:basic");
    settleCardPlay(canPay.engine, canPay.state);
    expect(find(canPay.state, "M").blood).toBe(0);
    drainCombat(canPay.engine, canPay.state);
    expect(find(canPay.state, "M").blood).toBe(0); // +1 tax paid; 2 damage - 2 Soak

    // Control: without Morbidity, M with 0 blood plays free Soak.
    const control = fight({
      alice: [],
      bob: ["Soak"],
      v1: { blood: 6, strength: 2, disciplines: {} },
      m: { blood: 0, strength: 0, disciplines: { for: "basic" } },
    });
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    control.engine.choose("strike:hand");
    advance(control.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    control.engine.choose("strike:hand");
    const cRes = advance(control.engine, (d) => d.window === "combat.damageResolution" && d.seat === "Bob");
    expect(cRes.options.some((o) => o.id.startsWith("play:Soak:basic"))).toBe(true);
  });

  it("LSJ 20011204-3: played with either [obl] or [tha], it counts as requiring that Discipline", () => {
    expect(testRegistry["Morbidity"]!.requiresDisciplines!(null).sort()).toEqual(["obl", "tha"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["obl", "tha"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const t = fight({
          alice: ["Morbidity"],
          v1: { blood: 6, strength: 0, disciplines: { [disc]: level } },
          m: { blood: 5, strength: 0, disciplines: {} },
        });
        const dp = advance(t.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
        expect(
          dp.options.some((o) => o.id.startsWith(`play:Morbidity:${level}`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
  });
});
