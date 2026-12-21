/**
 * Verification wave 332 — priority T2 top-of-list:
 * Depravity (100526), Fiendish Tongue (100726), Under Siege (102063 + ruling
 * 8520 + group rulings G00123/G00124), Yawp Court (102199 + rulings 8621-8626),
 * Abuse of Power (102309), Augury of Doom (102310), Pillars Fall (102333),
 * Algirdas, The Solar Prophet (G6) (201738 + group rulings G00074), Anousha,
 * The Maniac (G6) (201739), Berenguela, The Vicious (G6) (201742).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook.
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
import {
  VtesEngine,
  currentBleed,
  currentIntercept,
  currentStealth,
  playCostFor,
} from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
type T = { state: GameState; engine: VtesEngine };
type Opt = DecisionPoint["options"][number];

const CRYPT_IDS: Record<string, number> = {
  "Algirdas, The Solar Prophet (G6)": 201738,
  "Anousha, The Maniac (G6)": 201739,
  "Berenguela, The Vicious (G6)": 201742,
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
function actionOf(state: GameState): ActionFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
}
function combatOf(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function hasOpt(engine: VtesEngine, pred: (id: string) => boolean): boolean {
  return optionIds(engine).some(pred);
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
  limit = 320,
): DecisionPoint {
  const hist: string[] = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before predicate");
    hist.push(`${dp.window}/${dp.seat}/${dp.options.map((o) => o.id).join(",")}`);
    if (hist.length > 8) hist.shift();
    if (pred(dp)) return dp;
    const pick = passivePick(dp);
    if (!pick) throw new Error(`no option in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error(`advance limit reached; history: ${hist.join(" | ")}`);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 220): DecisionPoint {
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
function driveToAction(engine: VtesEngine, state: GameState, limit = 100): ActionFrame {
  for (let i = 0; i < limit; i++) {
    const af = actionOf(state);
    if (af) return af;
    const dp = engine.decision();
    if (!dp) throw new Error("no decision while announcing");
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
    if (!pick) throw new Error("no pass in as-played window");
    engine.choose(pick.id);
  }
  throw new Error("action was never announced");
}
function startAction(engine: VtesEngine, state: GameState, prefix: string): ActionFrame {
  walkTo(engine, prefix);
  choosePrefix(engine, prefix);
  return driveToAction(engine, state);
}
function finishAction(engine: VtesEngine, state: GameState, limit = 180): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) {
      return;
    }
    const dp = engine.decision();
    if (!dp) return;
    const pick = passivePick(dp);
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
  if (card.path !== undefined) m.path = card.path;
  else delete m.path;
  m.disciplines = { ...card.disciplines };
  return m;
}
function setMasterPhase(state: GameState, seat = "Alice"): void {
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
function setMinionPhase(state: GameState, seat = "Alice"): void {
  const tf = state.frames[0];
  if (tf?.kind !== "turn") throw new Error("fixture: expected turn frame");
  Object.assign(tf, { seat, phase: "minion" });
}
function playMaster(engine: VtesEngine, state: GameState, optionId: string): void {
  runTrace(engine, [["Alice", optionId]]);
  settleCardPlay(engine, state);
}

// ===========================================================================
// Depravity (100526)
// ===========================================================================

describe("Depravity (100526)", () => {
  function masterGame(withCard = true): T {
    const state = threeSeatGame();
    clearHands(state);
    const v1 = find(state, "V1");
    const v2 = makeMinion("V2", "Alice", { inTorpor: true, blood: 0 });
    state.seats[0]!.minions.push(v2, makeAlly("AL", "Alice", 2));
    Object.assign(v1, { blood: 4, capacity: 6, locked: false });
    state.seats[0]!.pool = 5;
    if (withCard) state.seats[0]!.hand.push({ id: "dep1", name: "Depravity" });
    setMasterPhase(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: unique 1-pool master; only on a READY vampire YOU control; unique copy blocked", () => {
    const g = masterGame();
    const dp = advance(g.engine, (d) => d.window === "turn.master");
    const depOptions = dp.options.map((o) => o.id).filter((id) => id.startsWith("play:Depravity"));
    expect(depOptions.length).toBeGreaterThan(0);
    const v1Opt = depOptions.find((id) => id.includes(":V1:"))!;
    expect(v1Opt).toBeDefined();
    // Torpid own vampire, own ally and opponent's ready vampire are not legal targets.
    expect(depOptions.some((id) => id.includes(":V2:"))).toBe(false);
    expect(depOptions.some((id) => id.includes(":AL:"))).toBe(false);
    expect(depOptions.some((id) => id.includes(":W:"))).toBe(false);
    expect(depOptions.some((id) => id.includes(":M:"))).toBe(false);

    runTrace(g.engine, [["Alice", v1Opt]]);
    settleCardPlay(g.engine, g.state);
    expect(find(g.state, "V1").attached.some((p) => p.card.name === "Depravity")).toBe(true);
  });

  it("printed: playing it costs 1 pool and installs +1 strength; unique copy cannot be played on a later turn", () => {
    const g = masterGame();
    advance(g.engine, (d) => d.window === "turn.master");
    const ids = optionIds(g.engine).filter((id) => id.startsWith("play:Depravity") && id.includes(":V1:"));
    choosePrefix(g.engine, ids[0]!);
    settleCardPlay(g.engine, g.state);
    expect(seatOf(g.state, "Alice").pool).toBe(4);
    const bearer = find(g.state, "V1");
    const dep = bearer.attached.find((p) => p.card.name === "Depravity");
    expect(dep).toBeDefined();
    expect(dep!.statics.strength).toBe(1);
    expect(dep!.statics.conditional).toEqual([{ stealth: 1, actionKinds: ["diablerize"] }]);
    expect(dep!.statics.cannotPlayCardTypes).toEqual(["ally", "retainer"]);

    // Unique: a second copy is not offered while the first is controlled.
    setMasterPhase(g.state);
    seatOf(g.state, "Alice").pool = 5;
    seatOf(g.state, "Alice").hand.push({ id: "dep2", name: "Depravity" });
    const again = new VtesEngine(g.state, testRegistry);
    const dp = advance(again, (d) => d.window === "turn.master");
    expect(dp.options.some((o) => o.id.startsWith("play:Depravity"))).toBe(false);
  });

  it("printed: +1 strength is real — the bearer's hand strike deals 2, the same strike without Depravity 1", () => {
    function strikeDamage(withDepravity: boolean): number {
      const g = masterGame(false);
      const v1 = find(g.state, "V1");
      Object.assign(v1, { capacity: 8, strength: 1, blood: 6 });
      Object.assign(find(g.state, "W"), { strength: 0, blood: 5, capacity: 8 });
      if (withDepravity) v1.attached.push(entry("dep", "Depravity"));
      setMinionPhase(g.state);
      const engine = new VtesEngine(g.state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:W"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      for (let i = 0; i < 120; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (g.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W")) break;
        if (dp.window === "combat.chooseStrike") {
          const opt = dp.seat === "Alice"
            ? dp.options.find((o) => o.id === "strike:hand")
            : dp.options.find((o) => o.id === "strike:decline") ?? dp.options.find((o) => o.id === "pass");
          if (opt) {
            engine.choose(opt.id);
            continue;
          }
        }
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      const hit = g.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
      return hit?.type === "DamageInflicted" ? hit.amount : 0;
    }
    expect(strikeDamage(true)).toBe(2);
    expect(strikeDamage(false)).toBe(1);
  });

  it("printed: +1 stealth during a diablerie action, and zero on a bleed", () => {
    function stealthOn(kind: "diablerie" | "bleed"): number {
      const g = masterGame(false);
      find(g.state, "V1").attached.push(entry("dep", "Depravity"));
      find(g.state, "V1").blood = 4;
      const serial = g.state.seats[1]!.minions[0]!;
      Object.assign(serial, { inTorpor: true, blood: 0, capacity: 5 });
      setMinionPhase(g.state);
      const engine = new VtesEngine(g.state, testRegistry);
      if (kind === "diablerie") runTrace(engine, [["Alice", "diablerize:V1:W"]]);
      else runTrace(engine, [["Alice", "bleed:V1"]]);
      return currentStealth(g.state, actionOf(g.state)!.actionId);
    }
    expect(stealthOn("diablerie")).toBe(1);
    expect(stealthOn("bleed")).toBe(0);
  });

  it("printed: bearer cannot recruit allies or employ retainers; another vampire can do both", () => {
    const g = masterGame(false);
    const v1 = find(g.state, "V1");
    v1.attached.push(entry("dep", "Depravity"));
    Object.assign(v1, { clan: "Hecata", blood: 4, capacity: 6 });
    const v2 = makeMinion("V2", "Alice", { clan: "Hecata", blood: 4, capacity: 6 });
    g.state.seats[0]!.minions.push(v2);
    g.state.seats[0]!.pool = 5;
    g.state.seats[0]!.hand.push(
      { id: "ally1", name: "Aggressive Corpse" },
      { id: "ret1", name: "Ghoul Retainer" },
    );
    setMinionPhase(g.state);
    const engine = new VtesEngine(g.state, testRegistry);
    const ids = optionIds(engine);
    // V2 (no Depravity) can recruit and employ.
    expect(ids.some((id) => id.startsWith("play:Aggressive Corpse") && id.includes(":V2:"))).toBe(true);
    expect(ids.some((id) => id.startsWith("play:Ghoul Retainer") && id.includes(":V2:"))).toBe(true);
    // V1 (Depravity) cannot do either.
    expect(ids.some((id) => id.startsWith("play:Aggressive Corpse") && id.includes(":V1:"))).toBe(false);
    expect(ids.some((id) => id.startsWith("play:Ghoul Retainer") && id.includes(":V1:"))).toBe(false);
  });
});

// ===========================================================================
// Fiendish Tongue (100726)
// ===========================================================================

describe("Fiendish Tongue (100726)", () => {
  function game(clan: string | null, sect = "sabbat"): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { sect, clan, blood: 4 });
    state.seats[0]!.hand.push({ id: "ft", name: "Fiendish Tongue" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: requires a Sabbat vampire; non-Sabbat has no play option", () => {
    const no = game("Tzimisce", "camarilla");
    expect(optionIds(no.engine).some((id) => id.startsWith("play:Fiendish Tongue"))).toBe(false);
    const yes = game("Tzimisce");
    expect(optionIds(yes.engine).some((id) => id.startsWith("play:Fiendish Tongue"))).toBe(true);
  });

  it("printed: Ⓓ bleed with +1 bleed — unblocked it takes 2 pool (positive) vs 1 without it", () => {
    function poolLoss(card: boolean): { loss: number; directed: boolean; target: string | null } {
      const g = game("Tzimisce");
      if (!card) {
        g.state.seats[0]!.hand = [];
      }
      const engine = card ? g.engine : new VtesEngine(g.state, testRegistry);
      const before = seatOf(g.state, "Bob").pool;
      if (card) {
        startAction(engine, g.state, "play:Fiendish Tongue");
      } else {
        runTrace(engine, [["Alice", "bleed:V1"]]);
      }
      const af = actionOf(g.state)!;
      const directed = af.directed;
      const target = af.target;
      for (let i = 0; i < 120; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (g.state.eventLog.some((e) => e.type === "ActionResolved")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return { loss: before - seatOf(g.state, "Bob").pool, directed, target };
    }
    const taxed = poolLoss(true);
    expect(taxed.loss).toBe(2);
    expect(taxed.directed).toBe(true);
    expect(taxed.target).toBe("Bob");
    expect(poolLoss(false).loss).toBe(1);
  });

  it("printed: Anarchs get −1 intercept DURING this action only; non-Anarchs are unchanged", () => {
    const g = game("Tzimisce");
    find(g.state, "W").sect = "anarch";
    find(g.state, "M").sect = "camarilla";
    for (const id of ["W", "M"]) {
      find(g.state, id).attached.push(entry(`watch-${id}`, "watchfulness", { statics: { intercept: 1 } }));
    }
    const before = new VtesEngine(g.state, testRegistry);
    runTrace(before, [["Alice", "bleed:V1"]]);
    const plainId = actionOf(g.state)!.actionId;
    expect(currentIntercept(g.state, plainId, "W")).toBe(1);
    expect(currentIntercept(g.state, plainId, "M")).toBe(1);

    const fresh = game("Tzimisce");
    find(fresh.state, "W").sect = "anarch";
    find(fresh.state, "M").sect = "camarilla";
    for (const id of ["W", "M"]) {
      find(fresh.state, id).attached.push(entry(`watch-${id}`, "watchfulness", { statics: { intercept: 1 } }));
    }
    runTrace(fresh.engine, [["Alice", "play:Fiendish Tongue"]]);
    const af = driveToAction(fresh.engine, fresh.state);
    expect(currentIntercept(fresh.state, af.actionId, "W")).toBe(0);
    expect(currentIntercept(fresh.state, af.actionId, "M")).toBe(1);
  });

  it("printed: successful bleed by the acting Tzimisce grants a discard-phase unlock (1 blood); non-Tzimisce and blocked bleed get none", () => {
    function unlockPhase(clan: string | null, blocked: boolean): { flag: boolean; option: boolean; bloodAfter: number } {
      const g = game(clan);
      g.state.seats[0]!.hand.push({ id: "spare", name: "Conditioning" });
      // Add a second Tzimisce so the permission is shown to be the ACTOR's.
      if (clan === "Tzimisce") {
        g.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Tzimisce", blood: 3 }));
      }
      runTrace(g.engine, [["Alice", "play:Fiendish Tongue"]]);
      const af = driveToAction(g.engine, g.state);
      expect(af.directed).toBe(true);
      if (blocked) {
        const b = advance(g.engine, (d) => d.options.some((o) => o.id === "block:W"));
        expect(b).toBeDefined();
        g.engine.choose("block:W");
      }
      for (let i = 0; i < 220; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      const actor = find(g.state, "V1");
      const flag = actor.discardPhaseUnlock === true;
      if (clan === "Tzimisce" && !blocked) {
        expect(find(g.state, "V2").discardPhaseUnlock).toBeFalsy();
      }
      // Walk to discard through minion phase.
      for (let i = 0; i < 100; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        if (dp.window === "turn.discard") break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      const dp = g.engine.decision();
      const opt = dp?.options.find((o) => o.id === "unlock:discard:V1");
      let bloodAfter = actor.blood;
      if (opt) {
        g.engine.choose(opt.id);
        bloodAfter = actor.blood;
        expect(actor.discardPhaseUnlock).toBe(false);
        expect(optionIds(g.engine)).not.toContain("unlock:discard:V1");
        // The unlock is not a discard phase action.
        expect(optionIds(g.engine).some((id) => id.startsWith("discard:"))).toBe(true);
      }
      return { flag, option: !!opt, bloodAfter };
    }
    const ok = unlockPhase("Tzimisce", false);
    expect(ok.flag).toBe(true);
    expect(ok.option).toBe(true);
    expect(ok.bloodAfter).toBe(3);
    const nonTz = unlockPhase("Lasombra", false);
    expect(nonTz.flag).toBe(false);
    expect(nonTz.option).toBe(false);
    const blocked = unlockPhase("Tzimisce", true);
    expect(blocked.flag).toBe(false);
    expect(blocked.option).toBe(false);
  });
});

// ===========================================================================
// Under Siege (102063)
// ===========================================================================

describe("Under Siege (102063)", () => {
  function actionGame(setup?: (s: GameState) => void): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { sect: "sabbat", title: "bishop", blood: 4 });
    state.seats[0]!.pool = 5;
    state.seats[0]!.hand.push({ id: "us1", name: "Under Siege" });
    setup?.(state);
    setMinionPhase(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function defenseGame(opts: { locked?: boolean; counters?: number; owner?: string; vampire?: string } = {}): T {
    const state = threeSeatGame();
    clearHands(state);
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Carol";
    find(state, "N").disciplines = {};
    const owner = opts.owner ?? "Alice";
    const vid = opts.vampire ?? "V1";
    const v = find(state, vid);
    Object.assign(v, { sect: "sabbat", locked: opts.locked ?? true, blood: 4 });
    state.seats[0]!.minions.push(makeMinion("A2", "Alice"));
    seatOf(state, owner).permanents.push(
      entry("us1", "Under Siege", {
        tags: ["Under Siege", "location"],
        counters: opts.counters ?? 3,
      }),
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: +1 stealth, 1 pool, unique action requiring a titled Sabbat vampire; enters play with 3 counters", () => {
    const blockedRequirement = actionGame((s) => {
      find(s, "V1").title = null;
    });
    expect(optionIds(blockedRequirement.engine).some((id) => id.startsWith("play:Under Siege"))).toBe(false);
    const wrongSect = actionGame((s) => {
      find(s, "V1").sect = "camarilla";
      find(s, "V1").title = "bishop";
    });
    expect(optionIds(wrongSect.engine).some((id) => id.startsWith("play:Under Siege"))).toBe(false);

    const g = actionGame();
    const playId = optionIds(g.engine).find((id) => id.startsWith("play:Under Siege"))!;
    expect(playId).toBeDefined();
    g.engine.choose(playId);
    const af = driveToAction(g.engine, g.state);
    expect(currentStealth(g.state, af.actionId)).toBe(1);
    expect(seatOf(g.state, "Alice").pool).toBe(5); // action cost paid only on success
    finishAction(g.engine, g.state);
    const perm = seatOf(g.state, "Alice").permanents.find((p) => p.card.name === "Under Siege");
    expect(perm).toBeDefined();
    expect(perm!.counters).toBe(3);
    expect(seatOf(g.state, "Alice").pool).toBe(4);

    // Unique: another copy cannot be played by a fresh vampire while one is controlled.
    g.state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { sect: "sabbat", title: "bishop", blood: 4 }),
    );
    setMinionPhase(g.state);
    seatOf(g.state, "Alice").pool = 5;
    seatOf(g.state, "Alice").hand.push({ id: "us2", name: "Under Siege" });
    const again = new VtesEngine(g.state, testRegistry);
    expect(optionIds(again).some((id) => id.startsWith("play:Under Siege"))).toBe(false);
  });

  it("PIB 20150216 (8520.102063): can be used for intercept even if the vampire is already unlocked", () => {
    const g = defenseGame({ locked: false });
    runTrace(g.engine, [
      ["Carol", "bleed:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], // announce
      ["Carol", "pass"], // state A, acting first
    ]);
    const option = "ability:Under Siege:us1:V1";
    expect(optionIds(g.engine)).toContain(option);
    runTrace(g.engine, [
      ["Alice", option],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], // block attempt → combat
    ]);
    // No unlock event: V1 was already unlocked, but the attempt still happens.
    expect(g.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(false);
    expect(g.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "V1" && e.delta === 1)).toBe(true);
    expect(g.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "V1")).toBe(true);
    expect(g.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(seatOf(g.state, "Alice").permanents.find((p) => p.card.id === "us1")!.counters).toBe(2);
  });

  it("printed: a locked Sabbat vampire burns 1 counter to unlock and force-block with +1 intercept; non-Sabbat are not candidates", () => {
    const g = defenseGame({ locked: true });
    runTrace(g.engine, [
      ["Carol", "bleed:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], // announce
      ["Carol", "pass"],
    ]);
    expect(optionIds(g.engine)).toContain("ability:Under Siege:us1:V1");
    expect(optionIds(g.engine).some((id) => id === "ability:Under Siege:us1:A2")).toBe(false);
    runTrace(g.engine, [
      ["Alice", "ability:Under Siege:us1:V1"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
    ]);
    expect(g.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(true);
    expect(g.state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "V1" && e.delta === 1)).toBe(true);
    expect(g.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "V1")).toBe(true);
    expect(g.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(seatOf(g.state, "Alice").permanents.find((p) => p.card.id === "us1")!.counters).toBe(2);
  });

  it("LSJ 20090514: unlocking Ambush's target does not cancel the block attempt or the resulting combat", () => {
    const state = threeSeatGame();
    clearHands(state);
    const w = find(state, "W");
    Object.assign(w, { sect: "sabbat", locked: true, blood: 4 });
    state.seats[1]!.permanents.push(entry("us1", "Under Siege", { tags: ["Under Siege", "location"], counters: 3 }));
    state.seats[0]!.hand.push({ id: "amb", name: "Ambush" });
    const engine = new VtesEngine(state, testRegistry);
    const play = advance(engine, (d) =>
      d.options.some((o) => o.id.startsWith("play:Ambush") && o.id.includes(":W:")),
    );
    const opt = play.options.find((o) => o.id.startsWith("play:Ambush") && o.id.includes(":W:"))!;
    engine.choose(opt.id);
    driveToAction(engine, state);
    // Bob gets the forced-block ability; activating it unlocks Ambush's target.
    advance(engine, (d) => d.options.some((o) => o.id === "ability:Under Siege:us1:W"));
    engine.choose("ability:Under Siege:us1:W");
    expect(w.locked).toBe(false);
    for (let i = 0; i < 160 && !state.eventLog.some((e) => e.type === "CombatBegan"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "W")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("ANK 20181122-2: a vampire already attempting to block can burn a counter for +1 intercept", () => {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic" }, blood: 4 });
    const w = find(state, "W");
    Object.assign(w, { sect: "sabbat", locked: false, blood: 4 });
    state.seats[1]!.permanents.push(entry("us1", "Under Siege", { tags: ["Under Siege", "location"], counters: 3 }));
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    // Bob attempts to block before the action modifier raises stealth.
    const blockDp = advance(engine, (d) => d.options.some((o) => o.id === "block:W"));
    engine.choose("block:W");
    // In the block attempt window Alice raises stealth to 1.
    const modDp = advance(engine, (d) =>
      d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds")),
    );
    const modOpt = modDp.options.find((o) => o.id.startsWith("play:Lost in Crowds"))!;
    engine.choose(modOpt.id);
    settleCardPlay(engine, state);
    // The block attempt is still open (intercept 0 vs stealth 1); W can use
    // Under Siege NOW, in the blockAttempt frame itself.
    let usedInAttempt = false;
    for (let i = 0; i < 30; i++) {
      const openAttempt = state.frames.some(
        (f) => f.kind === "blockAttempt" && f.blocker === "W",
      );
      if (!openAttempt) break;
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id === "ability:Under Siege:us1:W")) {
        usedInAttempt = true;
        engine.choose("ability:Under Siege:us1:W");
        break;
      }
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(usedInAttempt).toBe(true);
    const af = actionOf(state)!;
    expect(currentIntercept(state, af.actionId, "W")).toBe(1);
    expect(state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "W" && e.delta === 1)).toBe(true);
    expect(state.seats[1]!.permanents.find((p) => p.card.id === "us1")!.counters).toBe(2);
    expect(state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "W")).toBe(true);
    expect(state.eventLog.filter((e) => e.type === "BlockDeclared" && e.blocker === "W")).toHaveLength(1);
    for (let i = 0; i < 120 && !state.eventLog.some((e) => e.type === "CombatBegan"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "W")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("LSJ 20010714-2: a vampire that cannot attempt to block is not offered the ability", () => {
    const g = defenseGame({ locked: true });
    find(g.state, "V1").attached.push(
      entry("px", "Pentex Subversion", { statics: { cannotBlock: true } }),
    );
    runTrace(g.engine, [
      ["Carol", "bleed:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    expect(optionIds(g.engine)).not.toContain("ability:Under Siege:us1:V1");
    // Positive control: removing the block bar restores the option.
    find(g.state, "V1").attached = [];
    const control = new VtesEngine(g.state, testRegistry);
    const dp = advance(control, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id === "ability:Under Siege:us1:V1")).toBe(true);
  });

  it("ANK 20180623: does not ignore normal prey/predator/target restrictions", () => {
    function offeredDuring(action: "directedRush" | "undirectedHunt"): boolean {
      const state = threeSeatGame();
      clearHands(state);
      Object.assign(find(state, "N"), { sect: "sabbat", locked: true, blood: 4 });
      Object.assign(find(state, "V1"), { blood: 4, sect: "sabbat", path: "Caine" });
      state.seats[2]!.permanents.push(entry("us1", "Under Siege", { tags: ["Under Siege", "location"], counters: 3 }));
      if (action === "directedRush") state.seats[0]!.hand.push({ id: "aop", name: "Abuse of Power" });
      const engine = new VtesEngine(state, testRegistry);
      if (action === "directedRush") {
        const dp = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Abuse of Power")));
        const opt = dp.options.find((o) => o.id.startsWith("play:Abuse of Power") && o.id.includes(":W:"))!;
        engine.choose(opt.id);
      } else {
        runTrace(engine, [["Alice", "hunt:V1"]]);
      }
      // Watch every decision of the action for Carol's Under Siege option.
      let offered = false;
      for (let i = 0; i < 160; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.options.some((o) => o.id.startsWith("ability:Under Siege"))) offered = true;
        if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return offered;
    }
    expect(offeredDuring("directedRush")).toBe(false);
    expect(offeredDuring("undirectedHunt")).toBe(true);
  });

  it("printed: once each action — after a failed forced block, the ability is not offered again in that action", () => {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: { obf: "superior" }, blood: 4 });
    Object.assign(find(state, "W"), { sect: "sabbat", locked: true, blood: 4 });
    Object.assign(find(state, "M"), { sect: "sabbat", locked: false, blood: 4 });
    state.seats[1]!.permanents.push(entry("us1", "Under Siege", { tags: ["Under Siege", "location"], counters: 3 }));
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const use = advance(engine, (d) => d.options.some((o) => o.id === "ability:Under Siege:us1:W"));
    engine.choose("ability:Under Siege:us1:W");
    // During the block attempt, Alice raises stealth to 2 (superior Lost in Crowds).
    const mod = advance(engine, (d) =>
      d.seat === "Alice" && d.options.some((o) => o.id.startsWith("play:Lost in Crowds:superior")),
    );
    engine.choose(mod.options.find((o) => o.id.startsWith("play:Lost in Crowds:superior"))!.id);
    settleCardPlay(engine, state);
    // Stealth 2 vs intercept 1 → the forced block fails, returning to state A.
    advance(engine, (d) => d.window === "action.effects" && d.seat === "Bob" && state.frames.some((f) => f.kind === "action" && f.step === "A"));
    expect(optionIds(engine)).not.toContain("ability:Under Siege:us1:W");
    expect(optionIds(engine)).not.toContain("ability:Under Siege:us1:M");
  });

  it("printed: with the last counter, using the ability burns the card", () => {
    const g = defenseGame({ locked: true, counters: 1 });
    runTrace(g.engine, [
      ["Carol", "bleed:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
      ["Carol", "pass"],
    ]);
    runTrace(g.engine, [
      ["Alice", "ability:Under Siege:us1:V1"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"],
    ]);
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.id === "us1")).toBe(false);
    expect(g.state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "us1")).toBe(true);
  });
});

// ===========================================================================
// Yawp Court (102199)
// ===========================================================================

describe("Yawp Court (102199)", () => {
  function courtGame(
    opts: { political?: string; setup?: (s: GameState) => void } | ((s: GameState) => void) = {},
  ): T {
    const cfg = typeof opts === "function" ? { setup: opts } : opts;
    const state = threeSeatGame();
    clearHands(state);
    const w = find(state, "W");
    Object.assign(w, { sect: "sabbat", blood: 4, capacity: 5, strength: 1, locked: false });
    Object.assign(find(state, "V1"), { blood: 4, capacity: 5, strength: 1, title: "prince" });
    seatOf(state, "Bob").permanents.push(entry("yc", "Yawp Court", { tags: ["location"] }));
    seatOf(state, "Alice").hand.push({ id: "krc", name: cfg.political ?? "Kine Resources Contested" });
    cfg.setup?.(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function openYawp(g: T): string {
    const card = seatOf(g.state, "Alice").hand.find((c) => c.name === "Kine Resources Contested") ??
      seatOf(g.state, "Alice").hand[0];
    startAction(g.engine, g.state, `play:${card!.name}`);
    const dp = advance(g.engine, (d) => d.options.some((o) => o.id.startsWith("ability:Yawp Court")));
    const opt = dp.options.find((o) => o.id.startsWith("ability:Yawp Court"))!;
    g.engine.choose(opt.id);
    // Pass the rest of the after-resolution window so the queued combat starts.
    for (let i = 0; i < 40 && !combatOf(g.state); i++) {
      const d = g.engine.decision();
      if (!d) break;
      const pick = passivePick(d);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    return opt.id;
  }
  function passTo(g: T, pred: (dp: DecisionPoint) => boolean, limit = 240): DecisionPoint {
    return advance(g.engine, pred, limit);
  }

  it("printed: unique master requiring a READY Sabbat vampire; not offered without one, and a copy is blocked", () => {
    function masterGame(sect: string, ready: boolean): VtesEngine {
      const state = threeSeatGame();
      clearHands(state);
      const w = find(state, "W");
      Object.assign(w, { sect, inTorpor: !ready });
      state.seats[1]!.hand.push({ id: "yc1", name: "Yawp Court" });
      setMasterPhase(state, "Bob");
      return new VtesEngine(state, testRegistry);
    }
    expect(optionIds(masterGame("camarilla", true)).some((id) => id.startsWith("play:Yawp Court"))).toBe(false);
    expect(optionIds(masterGame("sabbat", false)).some((id) => id.startsWith("play:Yawp Court"))).toBe(false);
    const engine = masterGame("sabbat", true);
    const dp = advance(engine, (d) => d.window === "turn.master" && d.seat === "Bob");
    const play = dp.options.find((o) => o.id.startsWith("play:Yawp Court"))!;
    expect(play).toBeDefined();
    engine.choose(play.id);
    settleCardPlay(engine, engine.state);
    expect(seatOf(engine.state, "Bob").permanents.some((p) => p.card.name === "Yawp Court")).toBe(true);
    // Unique: second copy refused while one is controlled.
    setMasterPhase(engine.state, "Bob");
    seatOf(engine.state, "Bob").hand.push({ id: "yc2", name: "Yawp Court" });
    const again = new VtesEngine(engine.state, testRegistry);
    expect(optionIds(again).some((id) => id.startsWith("play:Yawp Court"))).toBe(false);
  });

  it("printed: after a successful political action, locks the location and a ready unlocked Sabbat vampire to fight the actor before the referendum; lock prevents reuse", () => {
    const g = courtGame();
    openYawp(g);
    expect(seatOf(g.state, "Bob").permanents.find((p) => p.card.id === "yc")!.locked).toBe(true);
    expect(find(g.state, "W").locked).toBe(true);
    const cf = combatOf(g.state)!;
    expect(cf).toBeDefined();
    expect(cf.acting).toBe("W");
    expect(cf.opposing).toBe("V1");
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(false);

    // Negative control: a locked Yawp Court is not offered on another political action.
    const locked = courtGame((s) => {
      const yc = seatOf(s, "Bob").permanents.find((p) => p.card.id === "yc")!;
      yc.locked = true;
    });
    startAction(locked.engine, locked.state, "play:Kine Resources Contested");
    let seen = false;
    for (let i = 0; i < 120; i++) {
      const dp = locked.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Yawp Court"))) seen = true;
      if (locked.state.eventLog.some((e) => e.type === "ReferendumCalled")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      locked.engine.choose(pick.id);
    }
    expect(seen).toBe(false);
  });

  it("printed: requires a READY UNLOCKED Sabbat vampire you control as the ambusher — non-Sabbat, locked, and torpid vampires are not candidates", () => {
    function offeredFor(setup?: (s: GameState) => void): string[] {
      const g = courtGame(setup);
      startAction(g.engine, g.state, "play:Kine Resources Contested");
      for (let i = 0; i < 220; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        const offered = dp.options
          .map((o) => o.id)
          .filter((id) => id.startsWith("ability:Yawp Court"));
        if (offered.length > 0) return offered;
        if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      return [];
    }
    const normal = offeredFor();
    expect(normal.some((id) => id.endsWith(":W"))).toBe(true);
    expect(normal.some((id) => id.endsWith(":M"))).toBe(false);
    expect(offeredFor((s) => { find(s, "W").locked = true; })).toEqual([]);
    expect(offeredFor((s) => { find(s, "W").inTorpor = true; })).toEqual([]);
    // Positive control for the non-Sabbat case: making M Sabbat makes it eligible.
    expect(offeredFor((s) => { find(s, "M").sect = "sabbat"; }).some((id) => id.endsWith(":M"))).toBe(true);
  });

  it("printed: declining leaves the location and Sabbat vampire unlocked, no combat, and the referendum proceeds normally", () => {
    const g = courtGame();
    startAction(g.engine, g.state, "play:Kine Resources Contested");
    for (let i = 0; i < 220; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      if (g.state.eventLog.some((e) => e.type === "ReferendumCalled")) break;
      // passivePick takes "pass" first, so the optional Yawp Court is declined.
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(true);
    expect(seatOf(g.state, "Bob").permanents.find((p) => p.card.id === "yc")!.locked).toBe(false);
    expect(find(g.state, "W").locked).toBe(false);
    expect(g.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("printed: not offered when the political action is blocked (not successful)", () => {
    const g = courtGame((s) => {
      find(s, "V1").strength = 0;
      find(s, "W").strength = 0;
      // Kine Resources Contested has +1 stealth, so W needs 1 intercept.
      find(s, "W").attached.push(entry("watch", "watchfulness", { statics: { intercept: 1 } }));
      // A second, unlocked Sabbat vampire would be a legal Yawp ambusher if
      // the failed (blocked) political action incorrectly opened Yawp.
      s.seats[1]!.minions.push(makeMinion("S", "Bob", { sect: "sabbat", blood: 4, strength: 0 }));
    });
    startAction(g.engine, g.state, "play:Kine Resources Contested");
    const b = advance(g.engine, (d) => d.options.some((o) => o.id === "block:W"));
    expect(b).toBeDefined();
    g.engine.choose("block:W");
    let offered = false;
    for (let i = 0; i < 260; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Yawp Court"))) offered = true;
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "combat")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(offered).toBe(false);
  });

  it("RTR 19970630: the 2 damage at end of combat is environmental — no strike damage event, 2 blood burned after combat ends", () => {
    const g = courtGame((s) => {
      find(s, "V1").strength = 0;
      find(s, "W").strength = 0;
    });
    openYawp(g);
    const wBlood = find(g.state, "W").blood;
    finishAction(g.engine, g.state);
    expect(find(g.state, "W").inTorpor).toBe(false);
    expect(find(g.state, "W").blood).toBe(wBlood - 2);
    expect(g.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.amount === 2)).toBe(false);
    const ended = g.state.eventLog.findIndex((e) => e.type === "CombatEnded");
    expect(ended).toBeGreaterThanOrEqual(0);
    expect(
      g.state.eventLog.slice(ended + 1).some((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 2),
    ).toBe(true);
  });

  it("LSJ 20060902: if the acting minion is not ready after combat the action ends, no referendum and no Yawp damage; a ready actor keeps both", () => {
    function outcome(v1Blood: number, wStrength: number): { wBlood: number; torpor: boolean; referendum: boolean; wStart: number } {
      const g = courtGame((s) => {
        Object.assign(find(s, "V1"), { blood: v1Blood, strength: 0 });
        Object.assign(find(s, "W"), { strength: wStrength });
      });
      openYawp(g);
      for (let i = 0; i < 220; i++) {
        const dp = g.engine.decision();
        if (!dp) break;
        if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("vote:"))) break;
        if (dp.options.some((o) => o.id.startsWith("terms:"))) break;
        const pick = passivePick(dp);
        if (!pick) break;
        g.engine.choose(pick.id);
        if (!g.state.frames.some((f) => f.kind === "combat" || f.kind === "action")) break;
      }
      return {
        wBlood: find(g.state, "W").blood,
        torpor: find(g.state, "V1").inTorpor,
        referendum: g.state.eventLog.some((e) => e.type === "ReferendumCalled"),
        wStart: 4,
      };
    }
    const fallen = outcome(1, 2);
    expect(fallen.torpor).toBe(true);
    expect(fallen.wBlood).toBe(fallen.wStart); // no 2 damage when the actor is not ready
    expect(fallen.referendum).toBe(false);

    const standing = outcome(4, 1);
    expect(standing.torpor).toBe(false);
    expect(standing.wBlood).toBe(standing.wStart - 2);
    expect(standing.referendum).toBe(true);
  });

  it("LSJ 20080201: the action cost is paid before Yawp Court gets locked", () => {
    const g = courtGame((s) => {
      find(s, "V1").sect = "anarch";
      find(s, "V1").capacity = 5;
      find(s, "V1").blood = 5;
      seatOf(s, "Alice").hand = [{ id: "ra", name: "Reckless Agitation" }];
    });
    startAction(g.engine, g.state, "play:Reckless Agitation");
    const dp = advance(g.engine, (d) => d.options.some((o) => o.id.startsWith("ability:Yawp Court")));
    expect(find(g.state, "V1").blood).toBe(3); // 2-blood Reckless Agitation cost already paid
    const opt = dp.options.find((o) => o.id.startsWith("ability:Yawp Court"))!;
    g.engine.choose(opt.id);
    const burnIdx = g.state.eventLog.findIndex((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 2);
    const lockIdx = g.state.eventLog.findIndex((e) => e.type === "PermanentLocked" && e.cardId === "yc");
    expect(burnIdx).toBeGreaterThanOrEqual(0);
    expect(lockIdx).toBeGreaterThan(burnIdx);

    // Positive control: a 0-cost political action still reaches the same window.
    const zero = courtGame();
    startAction(zero.engine, zero.state, "play:Kine Resources Contested");
    const zeroDp = advance(zero.engine, (d) => d.options.some((o) => o.id.startsWith("ability:Yawp Court")));
    expect(zeroDp.options.some((o) => o.id.startsWith("ability:Yawp Court"))).toBe(true);
    expect(find(zero.state, "V1").blood).toBe(4);
  });

  it("LSJ 20090325-1: the acting Nosferatu rescued immediately out of torpor by Warsaw Station still ends the action and conducts no referendum", () => {
    const g = courtGame((s) => {
      Object.assign(find(s, "V1"), { clan: "Nosferatu", blood: 1, strength: 0 });
      Object.assign(find(s, "W"), { strength: 2 });
      s.seats[0]!.permanents.push(entry("ws", "Warsaw Station", { tags: ["location"] }));
    });
    openYawp(g);
    let rescued = false;
    for (let i = 0; i < 420; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      const rescue = dp.options.find((o) => o.id.startsWith("ability:Warsaw Station:ws:rescue:V1"));
      if (rescue) {
        g.engine.choose(rescue.id);
        rescued = true;
        continue;
      }
      if (dp.window === "combat.chooseStrike") {
        const strike = dp.seat === "Bob"
          ? dp.options.find((o) => o.id === "strike:hand")
          : dp.options.find((o) => o.id === "strike:decline") ?? dp.options.find((o) => o.id === "pass");
        if (strike) {
          g.engine.choose(strike.id);
          continue;
        }
      }
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
      if (rescued && !g.state.frames.some((f) => f.kind === "action" || f.kind === "combat")) break;
    }
    expect(rescued).toBe(true);
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.id === "ws")).toBe(false);
    expect(find(g.state, "V1").inTorpor).toBe(false);
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(false);
    expect(g.state.frames.some((f) => f.kind === "action" || f.kind === "combat")).toBe(false);
  });

  it("LSJ 20080821: Rötschreck on the acting vampire — combat ends before torpor, so the Sabbat vampire takes 2 damage, then the actor goes to torpor and no referendum is conducted", () => {
    const g = courtGame((s) => {
      find(s, "W").attached.push(
        entry("claws", "Test Claws", { statics: { handStrikesAlwaysAggravated: true }, tags: ["claws"] }),
      );
      seatOf(s, "Bob").hand.push({ id: "rot", name: "Rötschreck" });
    });
    openYawp(g);
    let played = false;
    for (let i = 0; i < 180; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      const rot = dp.options.find((o) => o.id.startsWith("play:Rötschreck") && o.id.includes(":V1:"));
      if (rot) {
        g.engine.choose(rot.id);
        settleCardPlay(g.engine, g.state);
        played = true;
        break;
      }
      if (dp.window === "combat.chooseStrike") {
        if (dp.seat === "Bob" && dp.options.some((o) => o.id === "strike:hand")) {
          g.engine.choose("strike:hand");
          continue;
        }
        const decl = dp.options.find((o) => o.id === "strike:decline") ?? dp.options.find((o) => o.id === "pass");
        if (decl) {
          g.engine.choose(decl.id);
          continue;
        }
      }
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(played).toBe(true);
    finishAction(g.engine, g.state);
    expect(find(g.state, "V1").inTorpor).toBe(true);
    expect(find(g.state, "W").blood).toBe(2); // 4 - 2 environmental damage
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(false);
    const dmg = g.state.eventLog.findIndex((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 2);
    const torpor = g.state.eventLog.findIndex((e) => e.type === "WentToTorpor" && e.minion === "V1");
    expect(dmg).toBeGreaterThanOrEqual(0);
    expect(torpor).toBeGreaterThan(dmg);
  });

  it("ANK 20180910-1: Yawp damage is applied after Disarm at the end of the round; the acting vampire in torpor means no damage and no referendum", () => {
    const g = courtGame((s) => {
      Object.assign(find(s, "V1"), { blood: 4, strength: 1 });
      Object.assign(find(s, "W"), { blood: 4, strength: 3, disciplines: { pot: "basic" } });
      seatOf(s, "Bob").hand.push({ id: "dis", name: "Disarm" });
    });
    openYawp(g);
    let disarmed = false;
    for (let i = 0; i < 220; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      const disarm = dp.options.find((o) => o.id.startsWith("play:Disarm:basic"));
      if (disarm) {
        g.engine.choose(disarm.id);
        settleCardPlay(g.engine, g.state);
        disarmed = true;
        continue;
      }
      if (dp.window === "combat.chooseStrike") {
        const strike = dp.options.find((o) => o.id === "strike:hand");
        if (strike) {
          g.engine.choose(strike.id);
          continue;
        }
      }
      const pick = passivePick(dp);
      if (!pick) break;
      g.engine.choose(pick.id);
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "combat")) break;
    }
    expect(disarmed).toBe(true);
    expect(find(g.state, "V1").inTorpor).toBe(true);
    expect(find(g.state, "W").blood).toBe(3); // lost 1 to V1's strike, but Yawp's 2 damage is not applied
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(false);
  });

  it("LSJ 20060903: with Psyche! the 2 damage is taken between combats, and the referendum follows the new combat if the actor is still ready", () => {
    const g = courtGame((s) => {
      Object.assign(find(s, "V1"), { blood: 4, strength: 0, disciplines: { pre: "superior" } });
      Object.assign(find(s, "W"), { blood: 4, strength: 0, disciplines: { cel: "superior" } });
      seatOf(s, "Alice").hand.push({ id: "maj", name: "Majesty" });
      seatOf(s, "Bob").hand.push({ id: "psy", name: "Psyche!" });
    });
    openYawp(g);
    expect(walkTo(g.engine, "play:Majesty:basic")).toBeDefined();
    choosePrefix(g.engine, "play:Majesty:basic");
    settleCardPlay(g.engine, g.state);
    expect(walkTo(g.engine, "play:Psyche!:superior")).toBeDefined();
    choosePrefix(g.engine, "play:Psyche!:superior");
    settleCardPlay(g.engine, g.state);
    expect(walkTo(g.engine, "strike:hand")).toBeDefined();
    expect(g.state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(2);
    expect(find(g.state, "W").blood).toBe(2); // took 2 at the end of the FIRST combat
    expect(g.state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(false);
    expect(walkTo(g.engine, "terms:")).toBeDefined();
    expect(g.state.eventLog.filter((e) => e.type === "CombatEnded")).toHaveLength(2);
  });
});

// ===========================================================================
// Abuse of Power (102309)
// ===========================================================================

describe("Abuse of Power (102309)", () => {
  function game(cards: string[] = ["Abuse of Power"], setup?: (s: GameState) => void): T {
    const state = threeSeatGame();
    clearHands(state);
    cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Caine" });
    setup?.(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const announceUnblocked = (playId: string): Array<[string, string]> => [
    ["Alice", playId],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  function drain(g: T, limit = 100): void {
    for (let i = 0; i < limit; i++) {
      if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) return;
      const dp = g.engine.decision();
      if (!dp) return;
      const pick = passivePick(dp);
      if (!pick) return;
      g.engine.choose(pick.id);
    }
  }

  it("printed: +1 stealth directed rush with a minion — another vampire or an ally, never the actor", () => {
    const g = game(["Abuse of Power"], (s) => {
      seatOf(s, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    });
    const dp = g.engine.decision()!;
    const opts = dp.options.map((o) => o.id).filter((id) => id.startsWith("play:Abuse of Power"));
    // Option format: play:<name>:<mode>:<actor>:<target>:<cardId>
    const targets = opts.map((id) => id.split(":")[4]);
    expect(targets).toContain("W");
    expect(targets).toContain("AL");
    expect(targets).not.toContain("V1");
    const play = opts.find((id) => id.includes(":W:"))!;
    runTrace(g.engine, announceUnblocked(play));
    const af = actionOf(g.state)!;
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    expect(af.targetMinion).toBe("W");
    expect(currentStealth(g.state, af.actionId)).toBe(1);
  });

  it("printed: at end of combat, if only ONE combatant is ready, the opposing minion's controller burns 1 pool; both ready burns zero", () => {
    function result(opposingFalls: boolean, actorFalls: boolean): { bobPool: number; wTorpor: boolean; vTorpor: boolean } {
      const g = game(["Abuse of Power"], (s) => {
        Object.assign(find(s, "V1"), { blood: actorFalls ? 1 : 4, strength: 1 });
        Object.assign(find(s, "W"), { blood: opposingFalls ? 0 : 4, strength: actorFalls ? 3 : 1 });
      });
      const bobStart = seatOf(g.state, "Bob").pool;
      runTrace(g.engine, announceUnblocked("play:Abuse of Power:basic:V1:W:a0"));
      expect(g.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
      drain(g);
      return {
        bobPool: bobStart - seatOf(g.state, "Bob").pool,
        wTorpor: find(g.state, "W").inTorpor,
        vTorpor: find(g.state, "V1").inTorpor,
      };
    }
    const opposing = result(true, false);
    expect(opposing.wTorpor).toBe(true);
    expect(opposing.bobPool).toBe(1);
    const none = result(false, false);
    expect(none.wTorpor).toBe(false);
    expect(none.vTorpor).toBe(false);
    expect(none.bobPool).toBe(0);
    const actor = result(false, true);
    expect(actor.vTorpor).toBe(true);
    expect(actor.wTorpor).toBe(false);
    expect(actor.bobPool).toBe(1); // controller of the OPPOSING (target) minion still burns
  });
});

// ===========================================================================
// Augury of Doom (102310)
// ===========================================================================

describe("Augury of Doom (102310)", () => {
  function playAugury(): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { blood: 4, sect: "sabbat", path: "Caine" });
    state.seats[0]!.hand.push({ id: "ad1", name: "Augury of Doom" });
    const engine = new VtesEngine(state, testRegistry);
    const af = startAction(engine, state, "play:Augury of Doom");
    expect(currentStealth(state, af.actionId)).toBe(1);
    finishAction(engine, state);
    return { state, engine };
  }
  function beginUnlock(state: GameState, seat: string): T {
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture: expected turn");
    Object.assign(tf, {
      seat,
      phase: "unlock",
      unlockDone: false,
      unlockAbilitiesDone: false,
      edgeDone: true,
    });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function resolveUnlock(g: T): string[] {
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      const pending = dp.options.find((o) => o.id.startsWith("unlockEffect:"));
      if (!pending) break;
      seen.push(pending.id);
      g.engine.choose(pending.id);
    }
    return seen;
  }

  it("printed: +1 stealth action puts itself in play (no pool cost, one per Methuselah)", () => {
    const g = playAugury();
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.name === "Augury of Doom")).toBe(true);
    expect(seatOf(g.state, "Alice").pool).toBe(10);
    // One per Methuselah, not unique: another player may have a copy; a second own copy is refused.
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Caine" });
    state.seats[0]!.permanents.push(entry("adA", "Augury of Doom", { controller: "Alice" }));
    state.seats[1]!.permanents.push(entry("adB", "Augury of Doom", { controller: "Bob" }));
    state.seats[0]!.hand.push({ id: "ad2", name: "Augury of Doom" });
    setMinionPhase(state);
    const e = new VtesEngine(state, testRegistry);
    expect(optionIds(e).some((id) => id.startsWith("play:Augury of Doom"))).toBe(false);
    // Bob, whose only copy is his own, may play another only if he had none — verify the
    // per-Methuselah check does not treat Alice's copy as Bob's.
    const bobState = threeSeatGame();
    clearHands(bobState);
    Object.assign(find(bobState, "W"), { sect: "sabbat", path: "Caine" });
    bobState.seats[0]!.permanents.push(entry("adA", "Augury of Doom", { controller: "Alice" }));
    bobState.seats[1]!.hand.push({ id: "adB", name: "Augury of Doom" });
    const tf = bobState.frames[0]!;
    if (tf.kind === "turn") {
      Object.assign(tf, { seat: "Bob", phase: "minion" });
    }
    expect(optionIds(new VtesEngine(bobState, testRegistry)).some((id) => id.startsWith("play:Augury of Doom"))).toBe(true);
  });

  it("printed: during prey's unlock phase, each vampire in torpor PREY controls makes prey burn 1 pool; others' torpor and allies do not count", () => {
    const g = playAugury();
    // Bob (Alice's prey) controls two torpid vampires; Carol (predator) one; Bob also an ally.
    find(g.state, "W").inTorpor = true;
    g.state.seats[1]!.minions.push(makeMinion("W2", "Bob", { inTorpor: true, blood: 0, capacity: 4 }));
    g.state.seats[1]!.minions.push(makeAlly("AL", "Bob", 2, { inTorpor: true }));
    find(g.state, "N").inTorpor = true;
    const bobBefore = seatOf(g.state, "Bob").pool;
    const carolBefore = seatOf(g.state, "Carol").pool;
    const unlock = beginUnlock(g.state, "Bob");
    const pending = resolveUnlock(unlock);
    expect(pending.some((id) => id.startsWith("unlockEffect:ad1:"))).toBe(true);
    expect(seatOf(g.state, "Bob").pool).toBe(bobBefore - 2);
    expect(seatOf(g.state, "Carol").pool).toBe(carolBefore);
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.name === "Augury of Doom")).toBe(true);

    // Carol's unlock phase: Alice's Augury is not Carol's prey's, so no drain and no burn.
    const carolUnlock = beginUnlock(g.state, "Carol");
    const carolPending = resolveUnlock(carolUnlock);
    expect(carolPending.some((id) => id.startsWith("unlockEffect:ad1:"))).toBe(false);
    expect(seatOf(g.state, "Carol").pool).toBe(carolBefore);
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.name === "Augury of Doom")).toBe(true);
  });

  it("printed: if prey controls no vampire in torpor at their unlock phase, burn this card without draining pool", () => {
    const g = playAugury();
    const bobBefore = seatOf(g.state, "Bob").pool;
    const unlock = beginUnlock(g.state, "Bob");
    const pending = resolveUnlock(unlock);
    expect(pending.some((id) => id.includes("Augury of Doom"))).toBe(false);
    expect(seatOf(g.state, "Bob").pool).toBe(bobBefore);
    expect(seatOf(g.state, "Alice").permanents.some((p) => p.card.name === "Augury of Doom")).toBe(false);
    expect(g.state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "ad1")).toBe(true);
  });

  it("printed: after prey is ousted, burn this card; ousting a different Methuselah leaves it in play", () => {
    function oust(seat: string): { burned: boolean; ousted: boolean } {
      const g = playAugury();
      const target = seatOf(g.state, seat);
      const engine = g.engine;
      engine.emit({ type: "PoolBurned", seat, amount: target.pool });
      // Settle ousts through the normal decision loop.
      for (let i = 0; i < 20; i++) {
        const dp = engine.decision();
        if (!dp) break;
        const pass = dp.options.find((o) => o.id === "pass");
        if (!pass) break;
        engine.choose(pass.id);
        if (seatOf(g.state, seat).ousted) break;
      }
      return {
        burned: !seatOf(g.state, "Alice").permanents.some((p) => p.card.name === "Augury of Doom"),
        ousted: seatOf(g.state, seat).ousted,
      };
    }
    const prey = oust("Bob");
    expect(prey.ousted).toBe(true);
    expect(prey.burned).toBe(true);
    const other = oust("Carol");
    expect(other.ousted).toBe(true);
    expect(other.burned).toBe(false);
  });
});

// ===========================================================================
// Pillars Fall (102333)
// ===========================================================================

describe("Pillars Fall (102333)", () => {
  function game(setup?: (s: GameState) => void): T {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { blood: 4, capacity: 8, strength: 1, sect: "sabbat", path: "Caine" });
    Object.assign(find(state, "W"), { blood: 4, capacity: 6, strength: 1 });
    state.seats[0]!.hand.push({ id: "pf1", name: "Pillars Fall" });
    setup?.(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const announceUnblocked = (playId: string): Array<[string, string]> => [
    ["Alice", playId],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];

  it("printed: Ⓓ rush with a VAMPIRE (an ally is not a legal target); attaches only if the opposing vampire is not ready; +1 bleed is real", () => {
    const g = game((s) => {
      seatOf(s, "Bob").minions.push(makeAlly("AL", "Bob", 2));
      find(s, "W").blood = 0;
    });
    const dp = g.engine.decision()!;
    const opts = dp.options.map((o) => o.id).filter((id) => id.startsWith("play:Pillars Fall"));
    expect(opts.some((id) => id.includes(":W:"))).toBe(true);
    expect(opts.some((id) => id.includes(":AL:"))).toBe(false);
    const play = opts.find((id) => id.includes(":W:"))!;
    runTrace(g.engine, announceUnblocked(play));
    const af = actionOf(g.state)!;
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    expect(af.targetMinion).toBe("W");
    // Walk through the combat and answer yes to the attachment choice.
    for (let i = 0; i < 220; i++) {
      const d = g.engine.decision();
      if (!d) break;
      if (d.options.some((o) => o.id.includes(":attachOutcome:"))) {
        const yes = d.options.find((o) => o.id.endsWith(":attachOutcome:yes"))!;
        g.engine.choose(yes.id);
        break;
      }
      const pick = passivePick(d);
      if (!pick) break;
      g.engine.choose(pick.id);
    }
    expect(find(g.state, "W").inTorpor).toBe(true);
    expect(find(g.state, "V1").attached.some((p) => p.card.name === "Pillars Fall" && p.statics.bleed === 1)).toBe(true);
    // The +1 bleed is real on V1's next bleed, and does not affect another minion.
    const v2 = makeMinion("V2", "Alice", { blood: 4, capacity: 5 });
    g.state.seats[0]!.minions.push(v2);
    finishAction(g.engine, g.state);
    find(g.state, "V1").locked = false;
    setMinionPhase(g.state);
    const before = seatOf(g.state, "Bob").pool;
    const mark = g.state.eventLog.length;
    const bleed = new VtesEngine(g.state, testRegistry);
    runTrace(bleed, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 120; i++) {
      const d = bleed.decision();
      if (!d) break;
      if (g.state.eventLog.slice(mark).some((e) => e.type === "ActionResolved")) break;
      const pick = passivePick(d);
      if (!pick) break;
      bleed.choose(pick.id);
    }
    expect(before - seatOf(g.state, "Bob").pool).toBe(2);
    finishAction(bleed, g.state);
    v2.locked = false;
    const nextTurn = new VtesEngine(g.state, testRegistry);
    expect(nextTurn.decision()!.options.some((o) => o.id === "bleed:V2")).toBe(true);
  });

  it("printed: a vampire can have only one Pillars Fall — a second copy on the same actor is burned instead of attached; another vampire can take one", () => {
    function attachFor(actorId: string, alreadyHas: boolean): { attached: number; burned: boolean; choice: boolean } {
      const g = game();
      if (alreadyHas) {
        find(g.state, actorId).attached.push(entry("old-pf", "Pillars Fall", { statics: { bleed: 1 }, tags: ["Pillars Fall"] }));
      }
      g.state.seats[0]!.hand = [{ id: "pf1", name: "Pillars Fall" }];
      Object.assign(find(g.state, actorId), { blood: 4, capacity: 8, strength: 1, locked: false });
      find(g.state, "W").blood = 0;
      const actor = find(g.state, actorId);
      // If the extra actor exists, V1 must be allowed to act; keep the hand action id with actor.
      const dp = g.engine.decision()!;
      const play = dp.options.find((o) => o.id.startsWith("play:Pillars Fall") && o.id.includes(`:${actor.id}:`) && o.id.includes(":W:"))!;
      expect(play).toBeDefined();
      runTrace(g.engine, announceUnblocked(play.id));
      let choice = false;
      for (let i = 0; i < 240; i++) {
        const d = g.engine.decision();
        if (!d) break;
        if (d.options.some((o) => o.id.includes(":attachOutcome:"))) {
          choice = true;
          const yes = d.options.find((o) => o.id.endsWith(":attachOutcome:yes"))!;
          g.engine.choose(yes.id);
          break;
        }
        const pick = passivePick(d);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      finishAction(g.engine, g.state);
      return {
        attached: actor.attached.filter((p) => p.card.name === "Pillars Fall").length,
        burned: g.state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "pf1"),
        choice,
      };
    }
    const first = attachFor("V1", false);
    expect(first.choice).toBe(true);
    expect(first.attached).toBe(1);
    expect(first.burned).toBe(false);
    const second = attachFor("V1", true);
    expect(second.choice).toBe(false);
    expect(second.attached).toBe(1);
    expect(second.burned).toBe(true);
    // Another vampire can carry a copy: add V2 and make it the actor.
    function attachOther(): { attached: boolean; burned: boolean } {
      const g = game();
      const v2 = giveCrypt(makeMinion("V2", "Alice", { blood: 4, capacity: 8, strength: 1 }), "Anousha, The Maniac (G6)");
      g.state.seats[0]!.minions.push(v2);
      find(g.state, "W").blood = 0;
      g.state.seats[0]!.hand = [{ id: "pf1", name: "Pillars Fall" }];
      const dp = g.engine.decision()!;
      const play = dp.options.find((o) => o.id.startsWith("play:Pillars Fall") && o.id.includes(":V2:") && o.id.includes(":W:"))!;
      expect(play).toBeDefined();
      runTrace(g.engine, announceUnblocked(play.id));
      for (let i = 0; i < 240; i++) {
        const d = g.engine.decision();
        if (!d) break;
        if (d.options.some((o) => o.id.includes(":attachOutcome:"))) {
          g.engine.choose(d.options.find((o) => o.id.endsWith(":attachOutcome:yes"))!.id);
          break;
        }
        const pick = passivePick(d);
        if (!pick) break;
        g.engine.choose(pick.id);
      }
      return {
        attached: v2.attached.some((p) => p.card.name === "Pillars Fall"),
        burned: g.state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "pf1"),
      };
    }
    const other = attachOther();
    expect(other.attached).toBe(true);
    expect(other.burned).toBe(false);
  });
});

// ===========================================================================
// Algirdas, The Solar Prophet (G6) (201738)
// ===========================================================================

describe("Algirdas, The Solar Prophet (G6) (201738)", () => {
  it("printed: Sabbat Banu Haqim bishop (G6, cap 7) with pot basic / ani, cel, tha superior", () => {
    const card = importCryptCard(201738);
    expect(card).toMatchObject({
      id: 201738,
      name: "Algirdas, The Solar Prophet (G6)",
      clan: "Banu Haqim",
      capacity: 7,
      sect: "sabbat",
      title: "bishop",
      disciplines: { pot: "basic", ani: "superior", cel: "superior", tha: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
  });

  function combatWithBobStrike(cardName: string, bobCapacity: number, bobBlood: number, window: "strike" | "beforeRange" = "strike") {
    const state = threeSeatGame();
    clearHands(state);
    const v1 = giveCrypt(find(state, "V1"), "Algirdas, The Solar Prophet (G6)");
    Object.assign(v1, { blood: 6, strength: 1 });
    const w = find(state, "W");
    const reqPath = testRegistry[cardName]?.requiresPaths?.()?.[0];
    Object.assign(w, {
      blood: bobBlood,
      capacity: bobCapacity,
      strength: 1,
      disciplines: { pot: "basic", ani: "basic" },
      ...(reqPath ? { sect: "sabbat", path: reqPath } : {}),
    });
    state.seats[1]!.hand.push({ id: "b0", name: cardName });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    if (window === "beforeRange") {
      const dp = advance(engine, (d) => d.window === "combat.beforeRange" && d.seat === "Bob");
      return { state, engine, dp };
    }
    advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    engine.choose("strike:hand");
    const dp = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    return { state, engine, dp };
  }

  it("printed: strike cards cost opposing YOUNGER vampires +1 blood — only strike cards, only younger, only the combatant", () => {
    function tax(capacity: number, blood: number): { offered: boolean; bloodAfter: number } {
      const { state, engine, dp } = combatWithBobStrike("Soulgrinder", capacity, blood);
      const opt = dp.options.find((o) => o.id.startsWith("play:Soulgrinder:basic"));
      if (!opt) return { offered: false, bloodAfter: find(state, "W").blood };
      engine.choose(opt.id);
      settleCardPlay(engine, state);
      return { offered: true, bloodAfter: find(state, "W").blood };
    }
    const younger = tax(4, 1);
    expect(younger.offered).toBe(true);
    expect(younger.bloodAfter).toBe(0); // 0 printed + 1 surcharge
    const equal = tax(7, 0);
    expect(equal.offered).toBe(true); // equal age: no surcharge, 0 blood affordable
    expect(equal.bloodAfter).toBe(0);
    const older = tax(8, 0);
    expect(older.offered).toBe(true);
    expect(older.bloodAfter).toBe(0);
    const broke = tax(4, 0);
    expect(broke.offered).toBe(false); // younger with 0 blood cannot pay the +1

    // A non-strike combat card (Torn Signpost is a before-range strength card) is not taxed.
    const nonStrike = combatWithBobStrike("Torn Signpost", 4, 0, "beforeRange");
    expect(nonStrike.dp.options.some((o) => o.id.startsWith("play:Torn Signpost:basic"))).toBe(true);
  });

  it("LSJ 20090529 (G00074): an opponent's strike-granting strike card (Aid from Bats) also pays the +1 blood cost", () => {
    const { state, engine, dp } = combatWithBobStrike("Aid from Bats", 4, 1);
    const opt = dp.options.find((o) => o.id.startsWith("play:Aid from Bats:basic"));
    expect(opt).toBeDefined();
    engine.choose(opt!.id);
    settleCardPlay(engine, state);
    expect(find(state, "W").blood).toBe(0);
  });

  it("LSJ 20090703 (G00074): strikes are paid at declaration — the surcharge is burned before strike resolution, and a younger vampire 1 blood short cannot declare", () => {
    const { state, engine, dp } = combatWithBobStrike("Soulgrinder", 4, 1);
    const opt = dp.options.find((o) => o.id.startsWith("play:Soulgrinder:basic"))!;
    engine.choose(opt.id);
    settleCardPlay(engine, state);
    expect(find(state, "W").blood).toBe(0);
    const burn = state.eventLog.findIndex((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 1);
    const before = state.eventLog.length;
    expect(burn).toBeGreaterThanOrEqual(0);
    expect(burn).toBeLessThan(before);
    const short = combatWithBobStrike("Soulgrinder", 4, 0);
    expect(short.dp.options.some((o) => o.id.startsWith("play:Soulgrinder"))).toBe(false);
  });
});

// ===========================================================================
// Anousha, The Maniac (G6) (201739)
// ===========================================================================

describe("Anousha, The Maniac (G6) (201739)", () => {
  it("printed: Sabbat Tzimisce bishop (G6, cap 7) with dom basic / ani, pro, tha superior and +1 strength", () => {
    const card = importCryptCard(201739);
    expect(card).toMatchObject({
      id: 201739,
      name: "Anousha, The Maniac (G6)",
      clan: "Tzimisce",
      capacity: 7,
      sect: "sabbat",
      title: "bishop",
      disciplines: { dom: "basic", ani: "superior", pro: "superior", tha: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
    const entryData = handlers["Anousha, The Maniac (G6)"]?.cryptEntry?.();
    expect(entryData?.statics).toEqual({ strength: 1 });
    expect(entryData?.tags).toEqual([]);

    function strikeDamage(withAnousha: boolean): number {
      const state = threeSeatGame();
      clearHands(state);
      const v1 = find(state, "V1");
      if (withAnousha) giveCrypt(v1, "Anousha, The Maniac (G6)");
      Object.assign(v1, { blood: 6, strength: 1 });
      Object.assign(find(state, "W"), { blood: 5, capacity: 8, strength: 0 });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:W"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      for (let i = 0; i < 120; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W")) break;
        if (dp.window === "combat.chooseStrike") {
          const opt = dp.seat === "Alice"
            ? dp.options.find((o) => o.id === "strike:hand")
            : dp.options.find((o) => o.id === "strike:decline") ?? dp.options.find((o) => o.id === "pass");
          if (opt) {
            engine.choose(opt.id);
            continue;
          }
        }
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
      return hit?.type === "DamageInflicted" ? hit.amount : 0;
    }
    expect(strikeDamage(true)).toBe(2); // 1 printed + 1 from Anousha
    expect(strikeDamage(false)).toBe(1);
  });
});

// ===========================================================================
// Berenguela, The Vicious (G6) (201742)
// ===========================================================================

describe("Berenguela, The Vicious (G6) (201742)", () => {
  it("printed: bare Sabbat Nosferatu (G6, cap 6) — ANI/OBF/POT superior, no printed ability or invented handler effect", () => {
    const card = importCryptCard(201742);
    expect(card).toMatchObject({
      id: 201742,
      name: "Berenguela, The Vicious (G6)",
      clan: "Nosferatu",
      capacity: 6,
      sect: "sabbat",
      title: null,
      disciplines: { ani: "superior", obf: "superior", pot: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(card.titleCity).toBeUndefined();
    const entryData = handlers["Berenguela, The Vicious (G6)"]?.cryptEntry?.();
    expect(entryData?.statics).toEqual({});
    expect(entryData?.tags).toEqual([]);

    const state = threeSeatGame();
    clearHands(state);
    giveCrypt(find(state, "V1"), "Berenguela, The Vicious (G6)");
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
    expect(seen.some((id) => id.startsWith("ability:Berenguela"))).toBe(false);
  });
});
