/**
 * Verification wave 333 — priority T2 top-of-list:
 * Crossbreaker (G6) (201745), Grażyna "Butcher" Olesińska (G6) (201755),
 * Hekla "Bonecrusher" Jónasdóttir (G6) (201756), Kalyani, Agent of Doom
 * (G6) (201759), Lawbringer (G6) (201761), Loyiso, The Ruthless (G6)
 * (201763), Przemysław, War Beast (G6) (201768), Serhat Gunde, Combat
 * Junkie (G6) (201772), Surapong (G6) (201773), The Hungry Coyote (100945),
 * Enthrall (102320), Fever Pitch (102321).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { buildHandlerRegistry, cardSpecs } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
type T = { state: GameState; engine: VtesEngine };
type Opt = DecisionPoint["options"][number];

const CRYPT_IDS: Record<string, number> = {
  "Crossbreaker (G6)": 201745,
  "Bajazet al-Nasir (G2)": 200162,
  "Janey Pickman (G4)": 200673,
  "Jean Lisle (G6)": 200685,
  "Mary the Black (G2)": 200948,
  "Lady Vadislava (G5)": 201516,
  'Grażyna "Butcher" Olesińska (G6)': 201755,
  'Hekla "Bonecrusher" Jónasdóttir (G6)': 201756,
  "Kalyani, Agent of Doom (G6)": 201759,
  "Lawbringer (G6)": 201761,
  "Loyiso, The Ruthless (G6)": 201763,
  "Przemysław, War Beast (G6)": 201768,
  "Serhat Gunde, Combat Junkie (G6)": 201772,
  "Surapong (G6)": 201773,
};

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function clearHands(state: GameState): void {
  for (const s of state.seats) s.hand = [];
}
function combatOf(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}
function advance(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 260,
): DecisionPoint {
  const hist: string[] = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before predicate");
    hist.push(`${dp.window}/${dp.seat}/${dp.options.map((o) => o.id).join(",")}`);
    if (hist.length > 6) hist.shift();
    if (pred(dp)) return dp;
    const pick = passivePick(dp);
    if (!pick) throw new Error(`no option in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error(`advance limit reached; history: ${hist.join(" | ")}`);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 200): DecisionPoint {
  return advance(
    engine,
    (dp) => dp.options.some((o) => o.id === prefix || o.id.startsWith(prefix)),
    limit,
  );
}
function choosePrefix(engine: VtesEngine, prefix: string): string {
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
function giveCrypt(m: MinionState, name: string): MinionState {
  const id = CRYPT_IDS[name];
  const entryData = handlers[name]?.cryptEntry?.();
  if (!entryData) throw new Error(`no crypt entry for ${name}`);
  const card = importCryptCard(id!);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entryData.statics,
    tags: entryData.tags,
  });
  m.clan = card.clan;
  m.capacity = card.capacity;
  m.sect = card.sect;
  m.title = card.title;
  if (card.titleCity !== undefined) m.titleCity = card.titleCity;
  else delete m.titleCity;
  m.disciplines = { ...card.disciplines };
  return m;
}
function masterPhase(state: GameState, seat = "Alice"): void {
  const tf = state.frames[0];
  if (tf?.kind !== "turn") throw new Error("fixture: expected turn frame");
  Object.assign(tf, {
    seat,
    phase: "master",
    masterActionsLeft: 1,
    unlockDone: true,
    edgeDone: true,
    unlockAbilitiesDone: true,
    transfersLeft: 0,
    trifleGained: false,
  });
}

/** Alice's V1 bleeds Bob's M, which blocks; stops at the action/combat point. */
function blockedBleed(setup: (s: GameState) => void): T {
  const state = threeSeatGame();
  clearHands(state);
  Object.assign(find(state, "V1"), { blood: 5, capacity: 8, strength: 1, disciplines: {} });
  Object.assign(find(state, "M"), { blood: 5, capacity: 5, strength: 1 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

// ===========================================================================
// Crossbreaker (G6) (201745)
// ===========================================================================

describe("Crossbreaker (G6) (201745)", () => {
  it("printed: Sabbat Nosferatu bishop (G6, cap 8, ANI/OBF/POT/THA all superior)", () => {
    const card = importCryptCard(201745);
    expect(card).toMatchObject({
      id: 201745,
      name: "Crossbreaker (G6)",
      clan: "Nosferatu",
      capacity: 8,
      sect: "sabbat",
      title: "bishop",
      disciplines: { ani: "superior", obf: "superior", pot: "superior", tha: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
    const entryData = handlers["Crossbreaker (G6)"]?.cryptEntry?.();
    expect(entryData?.statics).toEqual({});
    expect(entryData?.tags).toEqual([]);
  });

  it("printed: once each round, burn 1 blood to make HIS hand strikes aggravated that round; no blood offers nothing; opponent's strike is normal", () => {
    const g = blockedBleed((s) => {
      giveCrypt(find(s, "V1"), "Crossbreaker (G6)");
      Object.assign(find(s, "V1"), { blood: 4, strength: 1 });
      Object.assign(find(s, "M"), { blood: 3, capacity: 5, strength: 1 });
    });
    const dp = advance(g.engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice");
    const abilityId = dp.options.find((o) => o.id.endsWith(":aggravated"))?.id;
    expect(abilityId).toBe("ability:Crossbreaker (G6):V1:aggravated");
    expect(dp.options.some((o) => o.id === "pass")).toBe(true);
    g.engine.choose(abilityId!);
    expect(find(g.state, "V1").blood).toBe(3); // burned exactly 1 blood
    const cf = combatOf(g.state)!;
    expect(cf.handStrikesAggravated).toEqual({ acting: true, opposing: false });
    // Same window, same round: not offered a second time.
    expect(optionIds(g.engine)).not.toContain(abilityId);
    for (let i = 0; i < 100; i++) {
      const d = g.engine.decision();
      if (!d || !combatOf(g.state)) break;
      const strike = d.options.find((o) => o.id === "strike:hand");
      if (strike) {
        g.engine.choose(strike.id);
        continue;
      }
      const pick = d.options.find((o) => o.id === "press:end") ?? d.options.find((o) => o.id === "pass");
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    const mDmg = g.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(mDmg).toMatchObject({ amount: 1, aggravated: true });
    expect(find(g.state, "M").inTorpor).toBe(true);
    const vDmg = g.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "V1");
    expect(vDmg).toMatchObject({ aggravated: false });
    expect(find(g.state, "V1").inTorpor).toBe(false);

    // No blood: the ability is not offered. (A 0-blood vampire must hunt, so
    // enter combat first and lose the last blood before the option window.)
    const broke = blockedBleed((s) => {
      giveCrypt(find(s, "V1"), "Crossbreaker (G6)");
      Object.assign(find(s, "V1"), { blood: 1, strength: 1 });
      Object.assign(find(s, "M"), { blood: 3, capacity: 5, strength: 1 });
    });
    find(broke.state, "V1").blood = 0;
    const brokeDp = advance(
      broke.engine,
      (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice",
    );
    expect(brokeDp.options.some((o) => o.id.endsWith(":aggravated"))).toBe(false);

    // Control: without paying, the same hand strike is normal damage.
    const plain = blockedBleed((s) => {
      giveCrypt(find(s, "V1"), "Crossbreaker (G6)");
      Object.assign(find(s, "V1"), { blood: 4, strength: 1 });
      Object.assign(find(s, "M"), { blood: 3, capacity: 5, strength: 1 });
    });
    advance(plain.engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice");
    for (let i = 0; i < 100; i++) {
      const d = plain.engine.decision();
      if (!d || !combatOf(plain.state)) break;
      const strike = d.options.find((o) => o.id === "strike:hand");
      if (strike) {
        plain.engine.choose(strike.id);
        continue;
      }
      const pick = d.options.find((o) => o.id === "press:end") ?? d.options.find((o) => o.id === "pass");
      if (!pick) break;
      plain.engine.choose(pick.id);
    }
    expect(
      plain.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M"),
    ).toMatchObject({ amount: 1, aggravated: false });
    expect(find(plain.state, "M").inTorpor).toBe(false);
  });

  it("printed: once EACH ROUND — after a first round use, the option returns in round 2", () => {
    const { state, engine } = blockedBleed((s) => {
      giveCrypt(find(s, "V1"), "Crossbreaker (G6)");
      Object.assign(find(s, "V1"), { blood: 4, strength: 0 });
      Object.assign(find(s, "M"), { blood: 5, capacity: 5, strength: 0 });
    });
    const cf0 = combatOf(state)!;
    cf0.pressesCombat.acting += 1; // a press credit makes round 2 reachable
    advance(engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice" && cf0.round === 1);
    const round1Id = engine.decision()!.options.find((o) => o.id.endsWith(":aggravated"))!.id;
    engine.choose(round1Id);
    expect(find(state, "V1").blood).toBe(3);
    for (let i = 0; i < 120; i++) {
      const d = engine.decision();
      if (!d) break;
      const cf = combatOf(state);
      if (cf && cf.round === 2 && d.window === "combat.beforeStrikes" && d.seat === "Alice") break;
      const cont = d.options.find((o) => o.id === "press:continue");
      const strike = d.options.find((o) => o.id === "strike:hand");
      const pick = cont ?? strike ?? d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "press:end");
      if (!pick) break;
      engine.choose(pick.id);
    }
    const cf2 = combatOf(state)!;
    expect(cf2.round).toBe(2);
    const dp2 = advance(engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice" && (combatOf(state)?.round ?? 0) === 2);
    const round2Id = dp2.options.find((o) => o.id.endsWith(":aggravated"));
    expect(round2Id).toBeDefined();
    engine.choose(round2Id!.id);
    expect(find(state, "V1").blood).toBe(2);
    expect(combatOf(state)!.handStrikesAggravated.acting).toBe(true);
  });
});

// ===========================================================================
// Bare G6 crypt cards: Grażyna, Hekla, Lawbringer, Loyiso, Przemysław, Surapong
// ===========================================================================

describe("G6 bare sect/title vampires — no printed ability", () => {
  const cards = [
    [201755, 'Grażyna "Butcher" Olesińska (G6)', "Tzimisce", 5, "bishop", { pro: "basic", ani: "superior", tha: "superior" }],
    [201756, 'Hekla "Bonecrusher" Jónasdóttir (G6)', "Banu Haqim", 5, null, { cel: "basic", pot: "superior", tha: "superior" }],
    [201761, "Lawbringer (G6)", "Tzimisce", 3, null, { ani: "basic", pro: "basic" }],
    [201763, "Loyiso, The Ruthless (G6)", "Nosferatu", 4, null, { ani: "basic", pot: "superior" }],
    [201768, "Przemysław, War Beast (G6)", "Tzimisce", 6, "bishop", { cel: "basic", tha: "basic", ani: "superior", pro: "superior" }],
    [201773, "Surapong (G6)", "Nosferatu", 2, null, { ani: "basic" }],
  ] as const;

  it("printed: imports only the printed sect/title/clan/capacity/disciplines; empty handler statics; no invented ability", () => {
    for (const [id, name, clan, capacity, title, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({
        id,
        name,
        clan,
        capacity,
        sect: "sabbat",
        title,
        disciplines,
        hasUnimplementedAbility: false,
      });
      expect(card.titleCity, name).toBeUndefined();
      const entryData = testRegistry[name]?.cryptEntry?.();
      expect(entryData?.statics, name).toEqual({});
      expect(entryData?.tags, name).toEqual([]);
    }
  });

  it("printed: none offers a special ability during a bleed", () => {
    for (const [, name] of cards) {
      const state = threeSeatGame();
      clearHands(state);
      giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const seen: string[] = [];
      for (let i = 0; i < 40; i++) {
        const dp = engine.decision();
        if (!dp) break;
        seen.push(...dp.options.map((o) => o.id));
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
        if (state.eventLog.some((e) => e.type === "ActionResolved")) break;
      }
      expect(seen.some((id) => id.startsWith(`ability:${name}`)), name).toBe(false);
    }
  });
});

// ===========================================================================
// Kalyani, Agent of Doom (G6) (201759)
// ===========================================================================

describe("Kalyani, Agent of Doom (G6) (201759)", () => {
  it("printed: Sabbat Banu Haqim bishop (G6, cap 7, obf/pot basic, ANI/CEL/THA superior)", () => {
    const card = importCryptCard(201759);
    expect(card).toMatchObject({
      id: 201759,
      name: "Kalyani, Agent of Doom (G6)",
      clan: "Banu Haqim",
      capacity: 7,
      sect: "sabbat",
      title: "bishop",
      disciplines: { obf: "basic", pot: "basic", ani: "superior", cel: "superior", tha: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
    expect(testRegistry["Kalyani, Agent of Doom (G6)"]?.cryptEntry?.().statics).toEqual({
      strength: 1,
      conditional: [{ stealth: -1, actionKinds: ["hunt"] }],
    });
  });

  it("printed: −1 stealth when hunting (plain 1 vs Kalyani 0), no stealth change on a bleed", () => {
    function stealthWith(name: string | null, action: "hunt" | "bleed"): number {
      const state = threeSeatGame();
      clearHands(state);
      if (name) giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", action === "hunt" ? "hunt:V1" : "bleed:V1"]]);
      const af = [...state.frames].reverse().find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action frame");
      return currentStealth(state, af.actionId);
    }
    expect(stealthWith(null, "hunt")).toBe(1);
    expect(stealthWith("Kalyani, Agent of Doom (G6)", "hunt")).toBe(0);
    expect(stealthWith("Kalyani, Agent of Doom (G6)", "bleed")).toBe(0);
  });

  it("printed: +1 strength is real — hand strike deals 2, control 1", () => {
    function strikeDamage(withKalyani: boolean): number {
      const { state, engine } = blockedBleed((s) => {
        if (withKalyani) giveCrypt(find(s, "V1"), "Kalyani, Agent of Doom (G6)");
        Object.assign(find(s, "V1"), { blood: 6, strength: 1 });
        Object.assign(find(s, "W"), { blood: 5, capacity: 8, strength: 0 });
        Object.assign(find(s, "M"), { blood: 5, capacity: 5, strength: 0 });
      });
      // blockedBleed blocks with M; stop at chooseStrike and strike hand.
      advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
      engine.choose("strike:hand");
      for (let i = 0; i < 80; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")) break;
        const opt = dp.window === "combat.chooseStrike" && dp.seat === "Bob"
          ? dp.options.find((o) => o.id === "strike:decline") ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand")
          : passivePick(dp);
        if (!opt) break;
        engine.choose(opt.id);
      }
      const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
      return hit?.type === "DamageInflicted" ? hit.amount : 0;
    }
    expect(strikeDamage(true)).toBe(2);
    expect(strikeDamage(false)).toBe(1);
  });
});

// ===========================================================================
// Serhat Gunde, Combat Junkie (G6) (201772)
// ===========================================================================

describe("Serhat Gunde, Combat Junkie (G6) (201772)", () => {
  it("printed: Sabbat Nosferatu (G6, cap 7, for/tha basic, ANI/OBF/POT superior), no title, 1 optional press each combat", () => {
    const card = importCryptCard(201772);
    expect(card).toMatchObject({
      id: 201772,
      name: "Serhat Gunde, Combat Junkie (G6)",
      clan: "Nosferatu",
      capacity: 7,
      sect: "sabbat",
      title: null,
      disciplines: { for: "basic", tha: "basic", ani: "superior", obf: "superior", pot: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
    expect(testRegistry["Serhat Gunde, Combat Junkie (G6)"]?.cryptEntry?.().statics).toEqual({
      pressPerCombat: 1,
    });
  });

  it("printed: gets one optional press when acting, and may decline it", () => {
    function toPress(spend: boolean): { state: GameState; round: number; combatEnded: boolean } {
      const { state, engine } = blockedBleed((s) => {
        giveCrypt(find(s, "V1"), "Serhat Gunde, Combat Junkie (G6)");
        Object.assign(find(s, "V1"), { blood: 5, strength: 0 });
        Object.assign(find(s, "M"), { blood: 5, strength: 0 });
      });
      const cf = combatOf(state)!;
      expect(cf.pressesCombat).toEqual({ acting: 1, opposing: 0 });
      const atPress = advance(engine, (d) => d.window === "combat.press" && d.seat === "Alice");
      expect(atPress.options.map((o) => o.id)).toContain("press:continue");
      expect(atPress.options.map((o) => o.id)).toContain("pass");
      if (spend) {
        engine.choose("press:continue");
        advance(engine, () => combatOf(state)?.round === 2);
        return { state, round: combatOf(state)?.round ?? 0, combatEnded: false };
      }
      // Decline: pass through the press step; combat ends without a round 2.
      for (let i = 0; i < 60 && combatOf(state); i++) {
        const dp = engine.decision();
        if (!dp) break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ?? passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return { state, round: combatOf(state)?.round ?? 1, combatEnded: !combatOf(state) };
    }
    const spent = toPress(true);
    expect(spent.round).toBe(2);
    const declined = toPress(false);
    expect(declined.combatEnded).toBe(true);
    expect(declined.round).toBe(1);
  });

  it("printed: gets the optional press when blocking too (one side only)", () => {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { blood: 4, capacity: 5, strength: 0, disciplines: { dom: "basic" } });
    giveCrypt(find(state, "W"), "Serhat Gunde, Combat Junkie (G6)");
    Object.assign(find(state, "W"), { blood: 5, strength: 0 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const cf = combatOf(state)!;
    expect(cf.pressesCombat).toEqual({ acting: 0, opposing: 1 });
    const atPress = advance(engine, (d) => d.window === "combat.press" && d.seat === "Bob");
    expect(atPress.options.map((o) => o.id)).toContain("press:continue");
  });
});

// ===========================================================================
// The Hungry Coyote (100945)
// ===========================================================================

describe("The Hungry Coyote (100945)", () => {
  function coyotePermanent(_state: GameState): PermanentInPlay {
    const spec = cardSpecs.find((s) => s.name === "The Hungry Coyote")!;
    const perm = spec.permanent!;
    return entry("hc", "The Hungry Coyote", {
      statics: perm.statics ?? {},
      tags: perm.tags ?? [],
      ...(perm.aura ? { aura: perm.aura } : {}),
    });
  }

  it("printed: unique 2-pool Master location; actual play puts it in play with the Sabbat +1 hunt aura; second copy blocked", () => {
    const state = threeSeatGame();
    clearHands(state);
    state.seats[0]!.pool = 5;
    state.seats[0]!.hand.push({ id: "hc", name: "The Hungry Coyote" });
    masterPhase(state);
    const engine = new VtesEngine(state, testRegistry);
    const opt = advance(engine, (d) => d.window === "turn.master");
    const play = opt.options.find((o) => o.id.startsWith("play:The Hungry Coyote"))!;
    expect(play).toBeDefined();
    engine.choose(play.id);
    settleCardPlay(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(3);
    const perm = seatOf(state, "Alice").permanents.find((p) => p.card.id === "hc");
    expect(perm).toBeDefined();
    expect(perm!.tags).toContain("location");
    expect(perm!.aura).toEqual({ scope: "controller", sect: "sabbat", hunt: 1 });

    // Unique: a second copy is not offered.
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "hc2", name: "The Hungry Coyote" });
    const again = new VtesEngine(state, testRegistry);
    expect(optionIds(again).some((id) => id.startsWith("play:The Hungry Coyote"))).toBe(false);
  });

  it("printed: YOUR Sabbat vampire hunts for 2; non-Sabbat and another player's Sabbat get 1", () => {
    function huntGainFor(sect: string | null, seat: "Alice" | "Bob"): number {
      const state = threeSeatGame();
      clearHands(state);
      const actorId = seat === "Alice" ? "V1" : "W";
      const actor = find(state, actorId);
      Object.assign(actor, { sect, blood: 1, capacity: 5 });
      state.seats[0]!.permanents.push(coyotePermanent(state));
      if (seat === "Bob") {
        const tf = state.frames[0]!;
        if (tf.kind === "turn") tf.seat = "Bob";
      }
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [[seat, `hunt:${actorId}`]]);
      for (let i = 0; i < 80; i++) {
        const dp = engine.decision();
        if (!dp || state.eventLog.some((e) => e.type === "ActionResolved")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return actor.blood;
    }
    expect(huntGainFor("sabbat", "Alice")).toBe(3);
    expect(huntGainFor("camarilla", "Alice")).toBe(2);
    expect(huntGainFor("sabbat", "Bob")).toBe(2);
  });

  it("RTR 20030519: the hunt bonus applies to a non-standard hunt action (Abactor hunts for 1 + 4 + 1 = 6)", () => {
    const state = threeSeatGame();
    clearHands(state);
    const actor = find(state, "V1");
    Object.assign(actor, { sect: "sabbat", blood: 1, capacity: 10, disciplines: { for: "basic" } });
    state.seats[0]!.permanents.push(coyotePermanent(state));
    state.seats[0]!.hand.push({ id: "ab", name: "Abactor" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((o) =>
      o.id.startsWith("play:Abactor:") && o.id.includes(":V1:"),
    );
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!.id]]);
    for (let i = 0; i < 60 && actor.blood !== 7; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      runTrace(engine, [[dp.seat, pass.id]]);
    }
    // 1 initial + (1 base + 4 printed + 1 Coyote) = 7.
    expect(actor.blood).toBe(7);
  });

  it("RTR 20180511: on a steal hunt the bonus applies and all of it is taken from the target, not the bank", () => {
    function steal(withCoyote: boolean): { hunter: number; victim: number } {
      const state = threeSeatGame();
      clearHands(state);
      const hunter = find(state, "V1");
      Object.assign(hunter, { sect: "sabbat", blood: 0, capacity: 8 });
      const victim = find(state, "W");
      Object.assign(victim, { blood: 3, capacity: 4 });
      if (withCoyote) state.seats[0]!.permanents.push(coyotePermanent(state));
      state.seats[0]!.permanents.push(entry("rv", "Restricted Vitae", {
        tags: ["event", "gehenna"],
        statics: { huntingRestricted: true },
      }));
      const engine = new VtesEngine(state, testRegistry);
      const ids = optionIds(engine);
      expect(ids).toContain("hunt:V1:steal:W");
      runTrace(engine, [["Alice", "hunt:V1:steal:W"]]);
      for (let i = 0; i < 100; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return { hunter: hunter.blood, victim: victim.blood };
    }
    const taxed = steal(true);
    expect(taxed.hunter).toBe(2);
    expect(taxed.victim).toBe(1); // 2 stolen from the victim
    const plain = steal(false);
    expect(plain.hunter).toBe(1);
    expect(plain.victim).toBe(2); // 1 stolen from the victim
  });
});

// ===========================================================================
// Enthrall (102320)
// ===========================================================================

describe("Enthrall (102320)", () => {
  function game(
    disc: Record<string, "basic" | "superior">,
    opts: { blood?: number; crypt?: boolean } = {},
  ): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: disc, sect: "sabbat", path: "Cathari", blood: opts.blood ?? 3, strength: 0 });
    Object.assign(find(state, "M"), { strength: 0 });
    if (opts.crypt ?? true) {
      state.seats[0]!.crypt.push(
        makeMinion("CR1", "Alice", { clan: "Tzimisce", capacity: 5, blood: 0 }),
        makeMinion("CR2", "Alice", { clan: "Tzimisce", capacity: 6, blood: 0 }),
      );
    }
    state.seats[0]!.hand.push({ id: "ent", name: "Enthrall" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const passGroups = (play: string): Array<[string, string]> => [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolve
  ];

  it("printed: requires [obf] or [pre] at the chosen level; either discipline alone suffices; no discipline offers neither mode", () => {
    const none = game({}, { crypt: false });
    expect(optionIds(none.engine).filter((id) => id.startsWith("play:Enthrall"))).toEqual([]);
    for (const disc of ["obf", "pre"] as const) {
      const basic = game({ [disc]: "basic" }, { crypt: false });
      expect(optionIds(basic.engine).some((id) => id.startsWith("play:Enthrall:basic:V1"))).toBe(true);
      expect(optionIds(basic.engine).some((id) => id.startsWith("play:Enthrall:superior:V1"))).toBe(false);
      const superior = game({ [disc]: "superior" }, { crypt: false });
      expect(optionIds(superior.engine).some((id) => id.startsWith("play:Enthrall:superior:V1"))).toBe(true);
    }
    expect(testRegistry["Enthrall"]!.requiresDisciplines!(null).sort()).toEqual(["obf", "pre"]);
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const disc of ["obf", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = game({ [disc]: level });
        const offered = optionIds(g.engine).some((id) => id.startsWith(`play:Enthrall:${level}:V1`));
        expect(offered, `${disc}/${level}`).toBe(true);
      }
    }
    expect(testRegistry["Enthrall"]!.requiresDisciplines!(null).sort()).toEqual(["obf", "pre"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["obf", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = game({ [disc]: level });
        expect(
          optionIds(g.engine).some((id) => id.startsWith(`play:Enthrall:${level}:V1`)),
          `${disc} alone ${level}`,
        ).toBe(true);
      }
    }
  });

  it("printed: basic bleeds with +1 (2 total) and does not draw; superior's draw is optional and costs 1 blood", () => {
    // Basic: +1 bleed, no crypt draw.
    const basic = game({ pre: "basic" });
    const bobBasic = seatOf(basic.state, "Bob").pool;
    runTrace(basic.engine, passGroups("play:Enthrall:basic:V1:ent"));
    expect(seatOf(basic.state, "Bob").pool).toBe(bobBasic - 2);
    expect(basic.engine.decision()?.window).not.toBe("choice");
    expect(find(basic.state, "V1").blood).toBe(3);

    // Superior: +1 bleed, then optional burn 1 blood to draw 1 crypt card.
    const sup = game({ pre: "superior" });
    const bobSup = seatOf(sup.state, "Bob").pool;
    runTrace(sup.engine, passGroups("play:Enthrall:superior:V1:ent"));
    expect(seatOf(sup.state, "Bob").pool).toBe(bobSup - 2);
    const choice = sup.engine.decision()!;
    expect(choice.window).toBe("choice");
    expect(choice.options.some((o) => o.id === "pass")).toBe(true);
    // Decline: no blood, no draw.
    sup.engine.choose("pass");
    expect(find(sup.state, "V1").blood).toBe(3);
    expect(seatOf(sup.state, "Alice").uncontrolled).toHaveLength(0);
    expect(seatOf(sup.state, "Alice").crypt.map((c) => c.id)).toEqual(["CR1", "CR2"]);

    // Accept: burn 1 blood, move exactly the top crypt card to the uncontrolled region.
    const accepted = game({ pre: "superior" });
    runTrace(accepted.engine, passGroups("play:Enthrall:superior:V1:ent"));
    accepted.engine.choose("choice:Enthrall:ent:cryptDraw:yes");
    expect(find(accepted.state, "V1").blood).toBe(2);
    expect(seatOf(accepted.state, "Alice").uncontrolled.map((u) => u.card.id)).toEqual(["CR1"]);
    expect(seatOf(accepted.state, "Alice").crypt.map((c) => c.id)).toEqual(["CR2"]);
  });

  it("LSJ 20060620 (G00160): from an EMPTY crypt you can still burn 1 blood to draw as much as you can (0)", () => {
    const g = game({ pre: "superior" }, { blood: 2, crypt: false });
    runTrace(g.engine, passGroups("play:Enthrall:superior:V1:ent"));
    const choice = g.engine.decision()!;
    expect(choice.window).toBe("choice");
    expect(choice.options.map((o) => o.id)).toContain("choice:Enthrall:ent:cryptDraw:yes");
    g.engine.choose("choice:Enthrall:ent:cryptDraw:yes");
    // The cost is paid; drawing from an empty crypt is doing nothing.
    expect(find(g.state, "V1").blood).toBe(1);
    expect(seatOf(g.state, "Alice").uncontrolled).toHaveLength(0);
    expect(seatOf(g.state, "Alice").crypt).toHaveLength(0);
  });

  it("printed: no choice when the bleed is not successful (blocked) or is reduced to 0, or when the vampire cannot pay 1 blood", () => {
    // Blocked: no successful bleed.
    const blockedState = game({ pre: "superior" });
    runTrace(blockedState.engine, [
      ["Alice", "play:Enthrall:superior:V1:ent"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    let sawChoice = false;
    for (let i = 0; i < 140; i++) {
      const dp = blockedState.engine.decision();
      if (!dp) break;
      if (dp.window === "choice") sawChoice = true;
      if (!blockedState.state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      blockedState.engine.choose(pick.id);
    }
    expect(sawChoice).toBe(false);
    expect(find(blockedState.state, "V1").blood).toBe(3);

    // Reduced to 0 before resolution.
    const zero = game({ pre: "superior" });
    runTrace(zero.engine, [
      ["Alice", "play:Enthrall:superior:V1:ent"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // Stop before C resolution: action frame exists after A.
    const af = zero.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    zero.engine.emit({
      type: "BleedAmountModified",
      actionId: af.actionId,
      delta: -2,
      source: "test reduction",
      limited: false,
    });
    let zeroChoice = false;
    for (let i = 0; i < 80; i++) {
      const dp = zero.engine.decision();
      if (!dp) break;
      if (dp.window === "choice") zeroChoice = true;
      if (!zero.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      zero.engine.choose(pick.id);
    }
    expect(zeroChoice).toBe(false);

    // Cannot pay the 1 blood: start with 1, spend it before resolution.
    const broke = game({ pre: "superior" }, { blood: 1 });
    runTrace(broke.engine, [
      ["Alice", "play:Enthrall:superior:V1:ent"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ]);
    find(broke.state, "V1").blood = 0;
    let brokeChoice = false;
    for (let i = 0; i < 80; i++) {
      const dp = broke.engine.decision();
      if (!dp) break;
      if (dp.window === "choice") brokeChoice = true;
      if (!broke.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      broke.engine.choose(pick.id);
    }
    expect(brokeChoice).toBe(false);
    expect(seatOf(broke.state, "Alice").uncontrolled).toHaveLength(0);
  });
});

// ===========================================================================
// Fever Pitch (102321)
// ===========================================================================

describe("Fever Pitch (102321)", () => {
  function game(
    disc: Record<string, "basic" | "superior">,
    opts: { blood?: number; hand?: Array<{ id: string; name: string }> } = {},
  ): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: disc, sect: "sabbat", path: "Cathari", blood: opts.blood ?? 3 });
    state.seats[0]!.hand.push(...(opts.hand ?? [{ id: "fp", name: "Fever Pitch" }]));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function startBleed(engine: VtesEngine): void {
    runTrace(engine, [["Alice", "bleed:V1"]]);
  }

  it("printed: basic is +1 limited bleed costing 1 blood, only during a bleed; no blood or non-bleed offers nothing", () => {
    const g = game({ for: "basic" }, { blood: 2 });
    startBleed(g.engine);
    runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const dp = advance(g.engine, (d) => d.options.some((o) => o.id.startsWith("play:Fever Pitch:basic:V1")));
    const opt = dp.options.find((o) => o.id.startsWith("play:Fever Pitch:basic:V1"))!;
    const bobBefore = seatOf(g.state, "Bob").pool;
    g.engine.choose(opt.id);
    settleCardPlay(g.engine, g.state);
    expect(find(g.state, "V1").blood).toBe(1);
    for (let i = 0; i < 100; i++) {
      const d = g.engine.decision();
      if (!d || !g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const pick = passivePick(d);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(seatOf(g.state, "Bob").pool).toBe(bobBefore - 2); // 1 base + 1 Fever Pitch
    expect(find(g.state, "V1").attached.some((p) => p.card.name === "Fever Pitch")).toBe(false);

    // No blood: start the bleed with 1, burn it before the modifier window.
    const broke = game({ for: "basic" }, { blood: 1 });
    startBleed(broke.engine);
    runTrace(broke.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    find(broke.state, "V1").blood = 0;
    advance(broke.engine, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(optionIds(broke.engine).some((id) => id.startsWith("play:Fever Pitch"))).toBe(false);

    // Outside a bleed (hunt): not offered at either level.
    for (const level of ["basic", "superior"] as const) {
      const hunt = game({ for: level, pre: level }, { blood: 3 });
      hunt.state.seats[0]!.hand = [{ id: "fp", name: "Fever Pitch" }];
      runTrace(hunt.engine, [["Alice", "hunt:V1"]]);
      for (let i = 0; i < 40; i++) {
        const dp = hunt.engine.decision();
        if (!dp || !hunt.state.frames.some((f) => f.kind === "action")) break;
        expect(dp.options.some((o) => o.id.startsWith("play:Fever Pitch")), `${level}@${dp.window}`).toBe(false);
        const pick = passivePick(dp);
        if (!pick) break;
        hunt.engine.choose(pick.id);
      }
    }
  });

  it("printed: (limited) — a second limited bleed modifier is refused after Fever Pitch (basic and superior)", () => {
    for (const level of ["basic", "superior"] as const) {
      const g = game(
        { pre: level, dom: "basic" },
        {
          blood: 3,
          hand: [{ id: "fp", name: "Fever Pitch" }, { id: "bd", name: "Bonding" }],
        },
      );
      startBleed(g.engine);
      runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      advance(g.engine, (d) => d.window === "action.effects" && d.seat === "Alice");
      const fp = optionIds(g.engine).find((id) =>
        id.startsWith(level === "basic" ? "play:Fever Pitch:basic:V1" : "play:Fever Pitch:superior:V1:bleed"),
      )!;
      expect(fp, level).toBeDefined();
      g.engine.choose(fp);
      settleCardPlay(g.engine, g.state);
      // Let the action settle to the next decision; Bonding is a limited +1 too.
      const seen: string[] = [];
      for (let i = 0; i < 80; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        seen.push(...dp.options.map((o) => o.id));
        if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      expect(seen.some((id) => id.startsWith("play:Bonding")), level).toBe(false);
    }
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const disc of ["for", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = game({ [disc]: level }, { blood: 3 });
        startBleed(g.engine);
        runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
        advance(g.engine, (d) => d.window === "action.effects" && d.seat === "Alice");
        expect(
          optionIds(g.engine).some((id) => id.startsWith(`play:Fever Pitch:${level}:V1`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
    expect(testRegistry["Fever Pitch"]!.requiresDisciplines!(null).sort()).toEqual(["for", "pre"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["for", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = game({ [disc]: level }, { blood: 3 });
        startBleed(g.engine);
        runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
        advance(g.engine, (d) => d.window === "action.effects" && d.seat === "Alice");
        expect(
          optionIds(g.engine).some((id) => id.startsWith(`play:Fever Pitch:${level}:V1`)),
          `${disc} alone ${level}`,
        ).toBe(true);
      }
    }
  });

  it("printed: superior attaches only if the bleed succeeds for 1 or more; it can be declined; zero bleed does not attach", () => {
    function attachRun(decline = false): { attached: boolean; blood: number } {
      const g = game({ pre: "superior" }, { blood: 3 });
      startBleed(g.engine);
      runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      advance(g.engine, (d) => d.options.some((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed")));
      const opt = g.engine.decision()!.options.find((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed"))!;
      g.engine.choose(opt.id);
      settleCardPlay(g.engine, g.state);
      for (let i = 0; i < 80; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        const yes = dp.options.find((o) => o.id.endsWith(":attachHeldAfterResolution:yes"));
        if (yes) {
          if (!decline) g.engine.choose(yes.id);
          else g.engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? "pass");
          break;
        }
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      for (let i = 0; i < 60; i++) {
        const dp = g.engine.decision();
        if (!dp || !g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      return {
        attached: find(g.state, "V1").attached.some((p) => p.tags.includes("feverPitch")),
        blood: find(g.state, "V1").blood,
      };
    }
    const yes = attachRun(false);
    expect(yes.attached).toBe(true);
    const no = attachRun(true);
    expect(no.attached).toBe(false);

    // Zero bleed: the held card is filed, no attach choice.
    const zero = game({ pre: "superior" }, { blood: 3 });
    startBleed(zero.engine);
    runTrace(zero.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    advance(zero.engine, (d) => d.options.some((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed")));
    zero.engine.choose(zero.engine.decision()!.options.find((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed"))!.id);
    settleCardPlay(zero.engine, zero.state);
    const af = zero.state.frames.find((f) => f.kind === "action");
    if (af?.kind === "action") {
      zero.engine.emit({ type: "BleedAmountModified", actionId: af.actionId, delta: -2, source: "test", limited: false });
    }
    let sawAttachChoice = false;
    for (let i = 0; i < 100; i++) {
      const dp = zero.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes("attachHeldAfterResolution"))) sawAttachChoice = true;
      if (!zero.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      zero.engine.choose(pick.id);
    }
    expect(sawAttachChoice).toBe(false);
    expect(find(zero.state, "V1").attached.some((p) => p.tags.includes("feverPitch"))).toBe(false);
  });

  it("printed: a blocked (unsuccessful) bleed does not attach or ask — the held copy is filed", () => {
    const g = game({ pre: "superior" }, { blood: 3 });
    startBleed(g.engine);
    runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const play = advance(g.engine, (d) =>
      d.options.some((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed")),
    ).options.find((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed"))!;
    g.engine.choose(play.id);
    settleCardPlay(g.engine, g.state);
    advance(g.engine, (d) => d.options.some((o) => o.id === "block:M"));
    g.engine.choose("block:M");
    let sawChoice = false;
    for (let i = 0; i < 200; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      if (dp.window === "choice" || dp.options.some((o) => o.id.includes("attachHeldAfterResolution"))) {
        sawChoice = true;
      }
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay")) {
        break;
      }
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(sawChoice).toBe(false);
    expect(find(g.state, "V1").attached.some((p) => p.tags.includes("feverPitch"))).toBe(false);
    expect((seatOf(g.state, "Alice").ashHeap ?? []).some((c) => c.id === "fp")).toBe(true);
  });

  it("printed: a vampire can have only one Fever Pitch — with one attached, the second copy is filed without an attach choice", () => {
    const g = game({ pre: "superior" }, { blood: 3 });
    find(g.state, "V1").attached.push(
      entry("fp0", "Fever Pitch", { tags: ["Fever Pitch", "feverPitch"], statics: {} }),
    );
    startBleed(g.engine);
    runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const play = advance(g.engine, (d) =>
      d.options.some((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed")),
    ).options.find((o) => o.id.startsWith("play:Fever Pitch:superior:V1:bleed"))!;
    g.engine.choose(play.id);
    settleCardPlay(g.engine, g.state);
    let sawChoice = false;
    for (let i = 0; i < 100; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      if (dp.window === "choice" || dp.options.some((o) => o.id.includes("attachHeldAfterResolution"))) {
        sawChoice = true;
      }
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(sawChoice).toBe(false);
    const copies = find(g.state, "V1").attached.filter((p) => p.tags.includes("feverPitch"));
    expect(copies).toHaveLength(1);
    expect(copies[0]!.card.id).toBe("fp0");
    expect((seatOf(g.state, "Alice").ashHeap ?? []).some((c) => c.id === "fp")).toBe(true);
  });

  it("printed: the attached copy burns to make a block attempt fail and bars that blocker; not offered on another minion's bleed or a non-bleed action", () => {
    function attached(): T {
      const state = threeSeatGame();
      clearHands(state);
      Object.assign(find(state, "V1"), { blood: 3, disciplines: {} });
      find(state, "V1").attached.push(entry("fp", "Fever Pitch", {
        tags: ["Fever Pitch", "feverPitch"],
        statics: {},
      }));
      return { state, engine: new VtesEngine(state, testRegistry) };
    }
    function driveToBlock(engine: VtesEngine, state: GameState, action: string, blocker = "M"): DecisionPoint {
      runTrace(engine, [[action === "hunt" ? "Alice" : "Alice", action === "hunt" ? "hunt:V1" : "bleed:V1"]]);
      if (action === "bleed") {
        runTrace(engine, [
          ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
          ["Alice", "pass"], ["Bob", `block:${blocker}`],
        ]);
      } else {
        // hunt with a +1 intercept blocker on Bob's M
        find(state, blocker).attached.push(entry("watch", "watchfulness", { statics: { intercept: 1 } }));
        advance(engine, (d) => d.options.some((o) => o.id === `block:${blocker}`));
        engine.choose(`block:${blocker}`);
      }
      return advance(engine, (d) => d.window === "action.effects" && d.seat === "Alice");
    }
    const g = attached();
    const dp = driveToBlock(g.engine, g.state, "bleed");
    const ability = dp.options.find((o) => o.id === "ability:Fever Pitch:fp:failblock");
    expect(ability).toBeDefined();
    g.engine.choose(ability!.id);
    expect(find(g.state, "V1").attached.some((p) => p.card.id === "fp")).toBe(false);
    // Run the failed block attempt out: the blocker is barred from retrying.
    for (let i = 0; i < 80; i++) {
      const d = g.engine.decision();
      if (!d) break;
      expect(d.options.some((o) => o.id === "block:M")).toBe(false);
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt")) break;
      if (d.options.some((o) => o.id === "ability:Fever Pitch:fp:failblock")) break;
      const pick = passivePick(d);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(g.state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M")).toBe(true);

    // Another minion's bleed: V1's attached Fever Pitch is not offered.
    const other = threeSeatGame();
    clearHands(other);
    other.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    find(other, "V1").attached.push(entry("fp", "Fever Pitch", { tags: ["Fever Pitch", "feverPitch"], statics: {} }));
    const e2 = new VtesEngine(other, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:V2"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const dp2 = advance(e2, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(dp2.options.some((o) => o.id === "ability:Fever Pitch:fp:failblock")).toBe(false);

    // A non-bleed action (a blocked hunt): not offered.
    const hunt = attached();
    const dp3 = driveToBlock(hunt.engine, hunt.state, "hunt");
    expect(dp3.options.some((o) => o.id === "ability:Fever Pitch:fp:failblock")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The shared `aggravatedForBlood` window (Crossbreaker, Bajazet al-Nasir,
// Janey Pickman, Jean Lisle, Mary the Black, Lady Vadislava): "Can be played
// after both strikes have been chosen" [RTR 19960112, G00112].
// ---------------------------------------------------------------------------

describe("aggravatedForBlood after both strikes are chosen [RTR 19960112]", () => {
  for (const name of [
    "Crossbreaker (G6)", "Bajazet al-Nasir (G2)", "Janey Pickman (G4)",
    "Jean Lisle (G6)", "Mary the Black (G2)", "Lady Vadislava (G5)",
  ]) {
    it(`${name}: offered before resolution, and the hand strike lands aggravated`, () => {
      const g = blockedBleed((s) => {
        giveCrypt(find(s, "V1"), name);
        Object.assign(find(s, "V1"), { blood: 4, strength: 1 });
        Object.assign(find(s, "M"), { blood: 3, capacity: 5, strength: 1 });
      });
      // Decline it before strikes, then both choose a hand strike.
      let dp = advance(g.engine, (d) => d.window === "combat.beforeStrikes" && d.seat === "Alice");
      expect(dp.options.some((o) => o.id.endsWith(":aggravated"))).toBe(true);
      for (let i = 0; i < 40; i++) {
        dp = g.engine.decision()!;
        if (dp.window === "combat.beforeResolution" && dp.seat === "Alice") break;
        const pick = dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "pass");
        if (!pick) throw new Error(`stuck at ${dp.window}: ${dp.options.map((o) => o.id).join(",")}`);
        g.engine.choose(pick.id);
      }
      expect(dp.window).toBe("combat.beforeResolution");
      const cf = combatOf(g.state)!;
      expect(cf.strikes.acting).not.toBeNull();
      expect(cf.strikes.opposing).not.toBeNull();
      const id = dp.options.find((o) => o.id.endsWith(":aggravated"))?.id;
      expect(id).toBe(`ability:${name}:V1:aggravated`);
      g.engine.choose(id!);
      expect(find(g.state, "V1").blood).toBe(3);
      for (let i = 0; i < 60 && combatOf(g.state); i++) {
        const d = g.engine.decision()!;
        const pick = d.options.find((o) => o.id === "press:end") ?? d.options.find((o) => o.id === "pass") ??
          d.options.find((o) => o.id === "strike:hand");
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      const mDmg = g.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
      expect(mDmg).toMatchObject({ amount: 1, aggravated: true });
    });
  }
});
