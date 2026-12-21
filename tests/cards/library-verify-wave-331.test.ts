/**
 * Verification wave 331 — priority T2 top-of-list:
 * Hunting the Beast (102356), Barachiel (G7) (201781),
 * Djeneba (G7) (201782), Beast Meld (100146 + rulings 7111-7114),
 * Far Mastery (100703 + ruling 7549), Unlicensed Taxicab (102078 + 8536),
 * Fleshforge Chamber (102354), Máddji, Mistress of Szlachtas (G6) (201784),
 * Saankaláxt (G6) (201786), Abbot (100006 + ruling 7010).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the rulebook.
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
  "Barachiel (G7)": 201781,
  "Djeneba (G7)": 201782,
  "Máddji, Mistress of Szlachtas (G6)": 201784,
  "Saankaláxt (G6)": 201786,
};

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function maybeFind(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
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
function actionOf(state: GameState): ActionFrame {
  const f = [...state.frames].reverse().find((x) => x.kind === "action");
  if (!f || f.kind !== "action") throw new Error("no action frame");
  return f;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function has(engine: VtesEngine, prefix: string): boolean {
  return optionIds(engine).some((id) => id === prefix || id.startsWith(prefix));
}
function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}
function advance(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 240,
): DecisionPoint {
  let last = "";
  const hist: string[] = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before predicate");
    last = `${dp.window}/${dp.seat}/${dp.options.map((o) => o.id).join(",")}`;
    hist.push(last);
    if (hist.length > 8) hist.shift();
    if (pred(dp)) return dp;
    const pick = passivePick(dp);
    if (!pick) throw new Error(`no option in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error(`advance limit reached; history ${hist.join(" | ")}`);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 180): DecisionPoint {
  return advance(engine, (dp) => dp.options.some((o) => o.id === prefix || o.id.startsWith(prefix)), limit);
}
function chooseOpt(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision for ${prefix}`);
  const opt = dp.options.find((o) => o.id === prefix) ?? dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`no option ${prefix} in ${dp.window}; legal: ${dp.options.map((o) => o.id).join(", ")}`);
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
function playCard(engine: VtesEngine, state: GameState, prefix: string, limit = 180): void {
  walkTo(engine, prefix, limit);
  chooseOpt(engine, prefix);
  settleCardPlay(engine, state);
}
function drainActions(engine: VtesEngine, state: GameState, limit = 120): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}
function finishAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
}
/** Pass the as-played window until the action frame is announced. */
function driveToAction(engine: VtesEngine, state: GameState, limit = 80): ActionFrame {
  for (let i = 0; i < limit; i++) {
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind === "action") return af;
    const dp = engine.decision();
    if (!dp) throw new Error("no decision while announcing");
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
    if (!pick) throw new Error("no pass in as-played window");
    engine.choose(pick.id);
  }
  throw new Error("action never announced");
}
function currentActionId(state: GameState): string {
  return actionOf(state).actionId;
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
  const card = importCryptCard(id!);
  if (!entryData) throw new Error(`no crypt entry for ${name}`);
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
function clearHands(state: GameState): void {
  for (const s of state.seats) s.hand = [];
}

interface FightOpts {
  alice?: string[];
  bob?: string[];
  v1?: Partial<MinionState>;
  m?: Partial<MinionState>;
  setup?: (state: GameState) => void;
}
/** Alice's V1 bleeds Bob's M, which blocks; stop at before-range. */
function fight(opts: FightOpts = {}): T {
  const state = threeSeatGame();
  clearHands(state);
  const v1 = find(state, "V1");
  const m = find(state, "M");
  Object.assign(v1, { blood: 6, capacity: 8, strength: 1, disciplines: {}, clan: null }, opts.v1);
  Object.assign(m, { blood: 6, capacity: 8, strength: 1, disciplines: {}, clan: null }, opts.m);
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

// ===========================================================================
// Hunting the Beast (102356)
// ===========================================================================

describe("Hunting the Beast (102356)", () => {
  const announceUnblocked = (playId: string): Array<[string, string]> => [
    ["Alice", playId],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  function hbGame(cards: string[], tweak: (s: GameState) => void): GameState {
    const state = threeSeatGame();
    clearHands(state);
    cards.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
    tweak(state);
    return state;
  }
  function drain(engine: VtesEngine, state: GameState, limit = 80): void {
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp || state.frames.length === 1) return;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
  }

  it("printed: requires a Salubri; +1 stealth Ⓓ action with a vampire (not an ally); [aus] basic rush, [AUS] superior adds the rider", () => {
    const target = hbGame(["Hunting the Beast"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri", disciplines: { aus: "basic" }, blood: 6, capacity: 8 });
      s.seats[1]!.minions.push(makeAlly("AL", "Bob", 3));
    });
    const e1 = new VtesEngine(target, testRegistry);
    const basic = advance(
      e1,
      (d) => d.options.some((o) => o.id.startsWith("play:Hunting the Beast:basic:V1:W:")),
    );
    expect(basic.options.some((o) => o.id.startsWith("play:Hunting the Beast:superior"))).toBe(false);
    const basicId = basic.options.find((o) => o.id.startsWith("play:Hunting the Beast:basic:V1:W:"))!.id;
    expect(basic.options.some((o) => o.id.startsWith("play:Hunting the Beast:basic:V1:AL:"))).toBe(false);
    runTrace(e1, [["Alice", basicId], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = actionOf(target);
    expect(af.targetMinion).toBe("W");
    expect(af.directed).toBe(true);
    expect(currentStealth(target, af.actionId)).toBe(1);
    drain(e1, target);
    expect(target.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(target.eventLog.some((e) => e.type === "UncontrolledBloodAdded")).toBe(false);

    // Without the Salubri clan icon no play option exists, even with [AUS].
    const noClan = hbGame(["Hunting the Beast"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Brujah", disciplines: { aus: "superior" }, blood: 6 });
    });
    const e2 = new VtesEngine(noClan, testRegistry);
    advance(e2, (d) => d.window === "turn.minion");
    expect(optionIds(e2).some((id) => id.startsWith("play:Hunting the Beast"))).toBe(false);

    // Missing Discipline: no offer at all.
    const noDisc = hbGame(["Hunting the Beast"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri", disciplines: {}, blood: 6 });
    });
    const e3 = new VtesEngine(noDisc, testRegistry);
    advance(e3, (d) => d.window === "turn.minion");
    expect(optionIds(e3).some((id) => id.startsWith("play:Hunting the Beast"))).toBe(false);
  });

  it("printed: [AUS] at end of that combat, only if actor still ready and opposing vampire not ready, add 2 blood to a Salubri in YOUR uncontrolled region", () => {
    function run(tweak: (s: GameState) => void): GameState {
      const state = hbGame(["Hunting the Beast"], (s) => {
        Object.assign(find(s, "V1"), {
          clan: "Salubri",
          disciplines: { aus: "superior" },
          blood: 6,
          capacity: 8,
          strength: 1,
        });
        Object.assign(find(s, "W"), { blood: 6, strength: 0 });
        s.seats[0]!.uncontrolled.push({
          card: makeMinion("U1", "Alice", { clan: "Salubri", blood: 0, capacity: 6 }),
          counters: 0,
        });
        tweak(s);
      });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, announceUnblocked("play:Hunting the Beast:superior:V1:W:a0"));
      drain(engine, state);
      return state;
    }
    // Positive: W falls (0 blood → torpor), V1 is ready → +2 counters.
    const hit = run((s) => { find(s, "W").blood = 0; });
    expect(hit.seats[0]!.uncontrolled[0]!.counters).toBe(2);
    expect(hit.eventLog.some((e) => e.type === "UncontrolledBloodAdded" && e.amount === 2)).toBe(true);

    // Negative: both ready at the end → no blood.
    const bothReady = run(() => {});
    expect(bothReady.seats[0]!.uncontrolled[0]!.counters).toBe(0);

    // Negative: actor not ready (both fall) → no blood, even though foe is not ready.
    const actorDown = run((s) => {
      Object.assign(find(s, "V1"), { blood: 1, strength: 1 });
      Object.assign(find(s, "W"), { blood: 0, strength: 3 });
    });
    expect(actorDown.seats[0]!.uncontrolled[0]!.counters).toBe(0);

    // Negative: opponent ready, actor falls → no blood.
    const actorFalls = run((s) => {
      Object.assign(find(s, "V1"), { blood: 1, strength: 1 });
      Object.assign(find(s, "W"), { blood: 6, strength: 3 });
    });
    expect(actorFalls.seats[0]!.uncontrolled[0]!.counters).toBe(0);

    // Negative: non-Salubri in your uncontrolled region → no blood.
    const wrongClan = run((s) => {
      find(s, "W").blood = 0;
      s.seats[0]!.uncontrolled[0]!.card.clan = "Brujah";
    });
    expect(wrongClan.seats[0]!.uncontrolled[0]!.counters).toBe(0);

    // Negative: a Salubri only in the OPPONENT's uncontrolled region is not "your" uncontrolled region.
    const wrongSeat = hbGame(["Hunting the Beast"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri", disciplines: { aus: "superior" }, blood: 6, strength: 1 });
      Object.assign(find(s, "W"), { blood: 0, strength: 0 });
      s.seats[1]!.uncontrolled.push({
        card: makeMinion("BU1", "Bob", { clan: "Salubri", blood: 0, capacity: 6 }),
        counters: 0,
      });
    });
    const eWrong = new VtesEngine(wrongSeat, testRegistry);
    runTrace(eWrong, announceUnblocked("play:Hunting the Beast:superior:V1:W:a0"));
    drain(eWrong, wrongSeat);
    expect(wrongSeat.seats[1]!.uncontrolled[0]!.counters).toBe(0);
    expect(wrongSeat.eventLog.some((e) => e.type === "UncontrolledBloodAdded")).toBe(false);
  });
});

// ===========================================================================
// Barachiel (G7) (201781)
// ===========================================================================

describe("Barachiel (G7) (201781)", () => {
  it("printed: Independent Salubri stats (G7, cap 7, ani basic AUS DOM FOR superior) and Ⓓ rush with any minion", () => {
    const card = importCryptCard(201781);
    expect(card).toMatchObject({
      clan: "Salubri",
      capacity: 7,
      sect: "independent",
      disciplines: { ani: "basic", aus: "superior", dom: "superior", for: "superior" },
    });
    const state = threeSeatGame();
    clearHands(state);
    const v1 = giveCrypt(find(state, "V1"), "Barachiel (G7)");
    state.seats[1]!.minions.push(makeAlly("AL", "Bob", 3));
    const engine = new VtesEngine(state, testRegistry);
    const dp = advance(engine, (d) => d.options.some((o) => o.id.startsWith("act:Barachiel (G7):")));
    const rushIds = dp.options.map((o) => o.id).filter((id) => id.startsWith("act:Barachiel (G7):"));
    const wId = rushIds.find((id) => id.endsWith(":W"));
    expect(wId).toBeDefined();
    expect(rushIds.some((id) => id.endsWith(":AL"))).toBe(true);
    expect(rushIds.some((id) => id.endsWith(":V1"))).toBe(false);
    engine.choose(wId!);
    const af = driveToAction(engine, state);
    expect(af.targetMinion).toBe("W");
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    drainActions(engine, state);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(v1.clan).toBe("Salubri");
  });
});

// ===========================================================================
// Djeneba (G7) (201782)
// ===========================================================================

describe("Djeneba (G7) (201782)", () => {
  it("printed: Independent Salubri stats (G7, cap 9, obf basic ANI AUS DOM FOR superior) and +1 stealth", () => {
    const card = importCryptCard(201782);
    expect(card).toMatchObject({
      clan: "Salubri",
      capacity: 9,
      sect: "independent",
      disciplines: { obf: "basic", ani: "superior", aus: "superior", dom: "superior", for: "superior" },
    });
    const state = threeSeatGame();
    clearHands(state);
    giveCrypt(find(state, "V1"), "Djeneba (G7)");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(currentStealth(state, currentActionId(state))).toBe(1);
    const plain = threeSeatGame();
    clearHands(plain);
    const plainEngine = new VtesEngine(plain, testRegistry);
    runTrace(plainEngine, [["Alice", "bleed:V1"]]);
    expect(currentStealth(plain, currentActionId(plain))).toBe(0);
  });

  it("printed: in combat, strike cards cost the opposing minion +1 blood or life; only strike cards and only against the combatant", () => {
    const scope = (s: GameState) => {
      // Djeneba's +1 stealth means the blocker needs intercept to get through.
      find(s, "M").attached.push({
        card: { id: "scope", name: "Scope" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 2 },
        tags: [],
      });
      giveCrypt(find(s, "V1"), "Djeneba (G7)");
    };
    const t = fight({
      bob: ["Soulgrinder"],
      v1: { blood: 6, strength: 1 },
      m: { disciplines: { pot: "basic" }, blood: 1, strength: 1, sect: "sabbat", path: "Caine" },
      setup: scope,
    });
    advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    t.engine.choose("strike:hand");
    const bobDp = advance(t.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    expect(bobDp.options.some((o) => o.id.startsWith("play:Soulgrinder:basic"))).toBe(true);
    chooseOpt(t.engine, "play:Soulgrinder:basic");
    settleCardPlay(t.engine, t.state);
    expect(find(t.state, "M").blood).toBe(0); // 1 printed + 1 Djeneba tax paid

    // Negative: 0 blood can't pay the tax → the strike card is not offered.
    const broke = fight({
      bob: ["Soulgrinder"],
      v1: { blood: 6, strength: 1 },
      m: { disciplines: { pot: "basic" }, blood: 0, strength: 1, sect: "sabbat", path: "Caine" },
      setup: scope,
    });
    advance(broke.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    broke.engine.choose("strike:hand");
    const brokeDp = advance(broke.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    expect(brokeDp.options.some((o) => o.id.startsWith("play:Soulgrinder"))).toBe(false);

    // Negative: a non-strike combat card (Torn Signpost) is not taxed.
    const nonStrike = fight({
      bob: ["Torn Signpost"],
      v1: { blood: 6, strength: 1 },
      m: { disciplines: { pot: "basic" }, blood: 0, strength: 1 },
      setup: scope,
    });
    advance(nonStrike.engine, (d) => d.window === "combat.beforeRange" && d.seat === "Alice");
    // Torn Signpost is a before-range combat card; Bob is the opposing player.
    const beforeRange = advance(
      nonStrike.engine,
      (d) => d.window === "combat.beforeRange" && d.seat === "Bob",
    );
    expect(beforeRange.options.some((o) => o.id.startsWith("play:Torn Signpost"))).toBe(true);
  });
});

// ===========================================================================
// Beast Meld (100146) — open rulings 7111-7114
// ===========================================================================

describe("Beast Meld (100146) rulings", () => {
  function meldGame(extraCards: Array<{ id: string; name: string }> = [], disc = { ani: "superior", pro: "superior" } as Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { blood: 6, capacity: 8, disciplines: disc });
    // Some intercept makes +stealth modifiers "needed" at announcement (p. 26).
    find(state, "M").attached.push({
      card: { id: "scope", name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 2 },
      tags: [],
    });
    state.seats[0]!.hand = [{ id: "bm", name: "Beast Meld" }, ...extraCards];
    state.seats[0]!.library = [{ id: "L1", name: "Conditioning" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("ANK 20190425: [ANI][PRO] must be played before a regular action modifier (as-announced ordering)", () => {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 8,
      disciplines: { ani: "superior", pro: "superior", obf: "basic" },
    });
    find(state, "W").attached.push({
      card: { id: "scope", name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 2 },
      tags: [],
    });
    state.seats[0]!.hand = [
      { id: "bm", name: "Beast Meld" },
      { id: "clk", name: "Cloak the Gathering" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // Control: as-announced Beast Meld is offered during the announcement window.
    const announced = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Beast Meld:superior")));
    expect(announced.options.some((o) => o.id.startsWith("play:Beast Meld:superior"))).toBe(true);
    // Do not play it; let Bob declare a block with W.
    advance(engine, (d) => d.window === "action.effects" && d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    engine.choose("block:W");
    // A block attempt is now underway: the ordinary modifier (Cloak the
    // Gathering, a regular action modifier) is offered, while Beast Meld's
    // AS-ANNOUNCED superior mode is closed (its ordinary basic mode stays
    // available — it has no onlyAsAnnounced restriction).
    const blocked = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Cloak the Gathering")));
    expect(blocked.options.some((o) => o.id.startsWith("play:Beast Meld:superior"))).toBe(false);
    const cloakId = blocked.options.find((o) => o.id.startsWith("play:Cloak the Gathering"))!.id;
    engine.choose(cloakId);
    settleCardPlay(engine, state);
    let offeredLater = false;
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action"); i++) {
      if (optionIds(engine).some((id) => id.startsWith("play:Beast Meld:superior"))) offeredLater = true;
      const dp = engine.decision();
      if (!dp) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(offeredLater).toBe(false);
  });

  it("ANK 20181208: the action card is replaced before [ANI][PRO] is offered as announced", () => {
    const state = threeSeatGame();
    clearHands(state);
    const bob = find(state, "M");
    bob.attached.push({
      card: { id: "r1", name: "Raven Spy" },
      controller: "Bob",
      owner: "Bob",
      statics: {},
      tags: ["retainer"],
      locked: false,
      usedThisPhase: false,
      life: 1,
    });
    Object.assign(find(state, "V1"), {
      blood: 6,
      capacity: 8,
      disciplines: { dom: "basic", ani: "superior", pro: "superior" },
    });
    state.seats[0]!.hand = [
      { id: "fm", name: "Far Mastery" },
      { id: "bm", name: "Beast Meld" },
    ];
    state.seats[0]!.library = [{ id: "replacement", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    const playId = optionIds(engine).find((id) => id.startsWith("play:Far Mastery:basic") && id.includes(":r1"))!;
    expect(playId).toBeDefined();
    engine.choose(playId);
    let offered = false;
    let replacedWhenOffered = false;
    for (let i = 0; i < 80 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Beast Meld:superior"))) {
        offered = true;
        replacedWhenOffered = state.seats[0]!.hand.some((c) => c.id === "replacement") &&
          !state.seats[0]!.hand.some((c) => c.id === "fm");
        break;
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(offered).toBe(true);
    expect(replacedWhenOffered).toBe(true);
  });
});

// ===========================================================================
// Far Mastery (100703) + TOM 19960226-1
// ===========================================================================

describe("Far Mastery (100703)", () => {
  function farGame(cards: string[], disc: Record<string, "basic" | "superior">, tweak: (s: GameState) => void) {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 6, capacity: 8 });
    cards.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    const dp = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Far Mastery")));
    return { state, engine, dp };
  }
  function passToAction(engine: VtesEngine, state: GameState, optionId: string): ActionFrame {
    engine.choose(optionId);
    return driveToAction(engine, state);
  }
  function retainerOn(state: GameState, minionId: string, id = "r1", name = "Raven Spy") {
    find(state, minionId).attached.push({
      card: { id, name },
      controller: find(state, minionId).controller,
      owner: find(state, minionId).controller,
      statics: {},
      tags: ["retainer"],
      locked: false,
      usedThisPhase: false,
      life: 1,
    });
  }
  function allyOn(state: GameState, seat: number, id: string, name: string, clan?: string) {
    const m = makeAlly(id, state.seats[seat]!.id, 3);
    m.name = name;
    if (clan) m.clan = clan;
    state.seats[seat]!.minions.push(m);
  }

  it("printed: cost 1 blood, +1 stealth Ⓓ action; [dom] steals a retainer controlled by another vampire; [DOM] steals an ally controlled by another Methuselah", () => {
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { disciplines: { dom: "basic" }, blood: 6, capacity: 8 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 2 }));
    retainerOn(state, "M", "r1");
    retainerOn(state, "V1", "rOwn"); // acting vampire's own retainer is NOT "another vampire"
    retainerOn(state, "V2", "rOther"); // own OTHER vampire is legal for the inferior
    allyOn(state, 1, "ALLY", "Thug");
    state.seats[0]!.hand.push({ id: "a0", name: "Far Mastery" });
    const engine = new VtesEngine(state, testRegistry);
    const dp = advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Far Mastery:basic")));
    const basicIds = dp.options.map((o) => o.id).filter((id) => id.startsWith("play:Far Mastery:basic"));
    expect(basicIds.some((id) => id.includes(":r1"))).toBe(true);
    expect(basicIds.some((id) => id.includes(":rOther"))).toBe(true);
    expect(basicIds.some((id) => id.includes(":rOwn"))).toBe(false);
    expect(basicIds.some((id) => id.includes(":ALLY"))).toBe(false);

    const stealId = basicIds.find((id) => id.includes(":r1"))!;
    const af = passToAction(engine, state, stealId);
    expect(af.targetMinion).toBe("M");
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    expect(currentStealth(state, af.actionId)).toBe(1);
    const bloodBefore = find(state, "V1").blood;
    finishAction(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "r1")).toBe(true);
    expect(find(state, "M").attached.some((p) => p.card.id === "r1")).toBe(false);
    expect(find(state, "V1").blood).toBe(bloodBefore - 1);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);

    // Superior: ally of another Methuselah is a legal target; own ally is not;
    // retainer is not a target of the superior mode.
    const sup = threeSeatGame();
    clearHands(sup);
    Object.assign(find(sup, "V1"), { disciplines: { dom: "superior" }, blood: 6, capacity: 8 });
    allyOn(sup, 1, "ALLY", "Thug");
    allyOn(sup, 0, "OWNALLY", "Friend");
    retainerOn(sup, "M", "r1");
    sup.seats[0]!.hand.push({ id: "a0", name: "Far Mastery" });
    const eSup = new VtesEngine(sup, testRegistry);
    const supDp = advance(eSup, (d) => d.options.some((o) => o.id.startsWith("play:Far Mastery:superior")));
    const supIds = supDp.options.map((o) => o.id).filter((id) => id.startsWith("play:Far Mastery:superior"));
    expect(supIds.some((id) => id.includes(":ALLY"))).toBe(true);
    expect(supIds.some((id) => id.includes(":OWNALLY"))).toBe(false);
    expect(supIds.some((id) => id.includes(":r1"))).toBe(false);
  });

  it("TOM 19960226-1: requirements do not apply when taking control of a card already in play", () => {
    // Revenant requires a Tzimisce; V1 is not Tzimisce, yet can steal it.
    const ret = threeSeatGame();
    clearHands(ret);
    Object.assign(find(ret, "V1"), { disciplines: { dom: "basic" }, blood: 6, capacity: 8, clan: "Brujah" });
    retainerOn(ret, "M", "rev", "Revenant");
    ret.seats[0]!.hand.push({ id: "a0", name: "Far Mastery" });
    const eRet = new VtesEngine(ret, testRegistry);
    const retDp = advance(eRet, (d) => d.options.some((o) => o.id.startsWith("play:Far Mastery:basic") && o.id.includes(":rev")));
    const retId = retDp.options.find((o) => o.id.startsWith("play:Far Mastery:basic") && o.id.includes(":rev"))!.id;
    expect(retId).toBeDefined();
    eRet.choose(retId);
    driveToAction(eRet, ret);
    finishAction(eRet, ret);
    expect(find(ret, "V1").attached.some((p) => p.card.id === "rev")).toBe(true);
    expect(find(ret, "M").attached.some((p) => p.card.id === "rev")).toBe(false);
    expect(ret.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);

    // War Ghoul requires a Tzimisce; V1 is not Tzimisce and has dom superior.
    const ally = threeSeatGame();
    clearHands(ally);
    Object.assign(find(ally, "V1"), { disciplines: { dom: "superior" }, blood: 6, capacity: 8, clan: "Brujah" });
    allyOn(ally, 1, "WG", "War Ghoul", "Tzimisce");
    ally.seats[0]!.hand.push({ id: "a0", name: "Far Mastery" });
    const eAlly = new VtesEngine(ally, testRegistry);
    const allyDp = advance(eAlly, (d) => d.options.some((o) => o.id.startsWith("play:Far Mastery:superior") && o.id.includes(":WG")));
    const stealId = allyDp.options.find((o) => o.id.startsWith("play:Far Mastery:superior") && o.id.includes(":WG"))!.id;
    eAlly.choose(stealId);
    driveToAction(eAlly, ally);
    finishAction(eAlly, ally);
    expect(ally.seats[0]!.minions.some((m) => m.id === "WG")).toBe(true);
    expect(ally.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
});

// ===========================================================================
// Unlicensed Taxicab (102078) — ruling 8536.102078
// ===========================================================================

describe("Unlicensed Taxicab (102078)", () => {
  it("printed: equip action has an additional +1 stealth; +1 stealth on hunt, recruit and employ; burns when blocked by a prince or archbishop during any action; only one vehicle", () => {
    // Normal equip action from hand: base equip +1 plus this vehicle's additional +1 = 2.
    const state = threeSeatGame();
    clearHands(state);
    Object.assign(find(state, "V1"), { blood: 4 });
    state.seats[0]!.hand.push({ id: "tc", name: "Unlicensed Taxicab" });
    const engine = new VtesEngine(state, testRegistry);
    chooseOpt(engine, "play:Unlicensed Taxicab");
    const af = driveToAction(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(2);
    finishAction(engine, state);

    // Hunt: +1 inherent + 1 vehicle.
    const hunt = threeSeatGame();
    clearHands(hunt);
    Object.assign(find(hunt, "V1"), { blood: 4 });
    find(hunt, "V1").attached.push(entry("tc", "Unlicensed Taxicab"));
    const eHunt = new VtesEngine(hunt, testRegistry);
    runTrace(eHunt, [["Alice", "hunt:V1"]]);
    expect(currentStealth(hunt, currentActionId(hunt))).toBe(2);

    // Employ (retainer) and recruit (ally) both qualify as card-type actions.
    const employ = threeSeatGame();
    clearHands(employ);
    Object.assign(find(employ, "V1"), { blood: 4, clan: "Tzimisce" });
    find(employ, "V1").attached.push(entry("tc", "Unlicensed Taxicab"));
    employ.seats[0]!.hand.push({ id: "rev", name: "Revenant" });
    const eEmploy = new VtesEngine(employ, testRegistry);
    const employId = optionIds(eEmploy).find((id) => id.startsWith("play:Revenant:basic:V1"))!;
    expect(employId).toBeDefined();
    eEmploy.choose(employId);
    const afEmploy = driveToAction(eEmploy, employ);
    expect(currentStealth(employ, afEmploy.actionId)).toBe(2);

    const recruit = threeSeatGame();
    clearHands(recruit);
    Object.assign(find(recruit, "V1"), { blood: 4, clan: "Hecata" });
    find(recruit, "V1").attached.push(entry("tc", "Unlicensed Taxicab"));
    recruit.seats[0]!.hand.push({ id: "ac", name: "Aggressive Corpse" });
    const eRecruit = new VtesEngine(recruit, testRegistry);
    const recruitId = optionIds(eRecruit).find((id) => id.startsWith("play:Aggressive Corpse:basic:V1"))!;
    eRecruit.choose(recruitId);
    const afRecruit = driveToAction(eRecruit, recruit);
    expect(currentStealth(recruit, afRecruit.actionId)).toBe(2);

    // Negative: bleed gets no conditional bonus.
    const bleed = threeSeatGame();
    clearHands(bleed);
    Object.assign(find(bleed, "V1"), { blood: 4 });
    find(bleed, "V1").attached.push(entry("tc", "Unlicensed Taxicab"));
    const eBleed = new VtesEngine(bleed, testRegistry);
    runTrace(eBleed, [["Alice", "bleed:V1"]]);
    expect(currentStealth(bleed, currentActionId(bleed))).toBe(0);

    // Prince and archbishop blockers burn the Taxicab; another title does not.
    for (const [title, burns] of [["prince", true], ["archbishop", true], ["bishop", false], ["baron", false]] as const) {
      const s = threeSeatGame();
      clearHands(s);
      Object.assign(find(s, "V1"), { blood: 4 });
      find(s, "V1").attached.push(entry("tc", "Unlicensed Taxicab"));
      Object.assign(find(s, "M"), { title, blood: 3 });
      const e = new VtesEngine(s, testRegistry);
      runTrace(e, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      expect(find(s, "V1").attached.some((p) => p.card.id === "tc"), title).toBe(!burns);
    }

    // Only one vehicle per minion.
    const one = threeSeatGame();
    clearHands(one);
    Object.assign(find(one, "V1"), { blood: 4 });
    find(one, "V1").attached.push(entry("old", "Sport Bike"));
    one.seats[0]!.hand.push({ id: "tc", name: "Unlicensed Taxicab" });
    const eOne = new VtesEngine(one, testRegistry);
    advance(eOne, (d) => d.window === "turn.minion");
    expect(optionIds(eOne).some((id) => id.startsWith("play:Unlicensed Taxicab"))).toBe(false);
  });

  it("LSJ 20060222: adds +1 stealth on an action equipping it from another friendly minion, even with other equipment in the same action", () => {
    function game(cards: string[]) {
      const state = threeSeatGame();
      clearHands(state);
      state.seats[0]!.minions.push(makeMinion("V3", "Alice", { blood: 3 }));
      cards.forEach((n, i) => find(state, "V1").attached.push(entry(`a${i}`, n)));
      return { state, engine: new VtesEngine(state, testRegistry) };
    }
    function stealth(t: T): number {
      return t.state.eventLog
        .filter((e) => e.type === "StealthModified")
        .reduce((n, e) => n + (e.type === "StealthModified" ? e.delta : 0), 0);
    }
    const alone = game(["Unlicensed Taxicab"]);
    runTrace(alone.engine, [["Alice", "equipfrom:V3:a0"]]);
    expect(stealth(alone)).toBe(2);
    const mixed = game(["Unlicensed Taxicab", "Blade of Bellona"]);
    runTrace(mixed.engine, [["Alice", "equipfrom:V3:a0,a1"]]);
    expect(stealth(mixed)).toBe(2);
    const without = game(["Unlicensed Taxicab", "Blade of Bellona"]);
    runTrace(without.engine, [["Alice", "equipfrom:V3:a1"]]);
    expect(stealth(without)).toBe(1);
  });
});

// ===========================================================================
// Fleshforge Chamber (102354)
// ===========================================================================

describe("Fleshforge Chamber (102354)", () => {
  function masterPhase(state: GameState): GameState {
    const tf = state.frames[0];
    if (tf?.kind === "turn") {
      tf.phase = "master";
      tf.unlockDone = true;
      tf.masterActionsLeft = 1;
    }
    return state;
  }
  function withStore(state: GameState, id = "ffc"): PermanentInPlay {
    const p = entry(id, "Fleshforge Chamber");
    state.seats[0]!.permanents.push(p);
    return p;
  }

  it("printed: unique Tzimisce master; Tzimisce plays it, non-Tzimisce cannot, unique copy blocked", () => {
    const state = masterPhase(threeSeatGame());
    clearHands(state);
    state.seats[0]!.hand.push({ id: "f1", name: "Fleshforge Chamber" });
    const e1 = new VtesEngine(state, testRegistry);
    const noClan = advance(e1, (d) => d.window === "turn.master");
    expect(noClan.options.some((o) => o.id.startsWith("play:Fleshforge Chamber"))).toBe(false);
    find(state, "V1").clan = "Tzimisce";
    const e2 = new VtesEngine(state, testRegistry);
    const masterDp = advance(e2, (d) => d.window === "turn.master");
    const play = masterDp.options.find((o) => o.id.startsWith("play:Fleshforge Chamber"))!;
    expect(play).toBeDefined();
    e2.choose(play.id);
    settleCardPlay(e2, state);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Fleshforge Chamber")).toBe(true);

    // A second copy cannot be played while one is controlled (unique).
    const dup = masterPhase(threeSeatGame());
    clearHands(dup);
    withStore(dup);
    find(dup, "V1").clan = "Tzimisce";
    dup.seats[0]!.hand.push({ id: "f2", name: "Fleshforge Chamber" });
    const e3 = new VtesEngine(dup, testRegistry);
    const after = advance(e3, (d) => d.window === "turn.master");
    expect(after.options.some((o) => o.id.startsWith("play:Fleshforge Chamber"))).toBe(false);
  });

  it("printed: during YOUR master phase, stores a ghoul ally/retainer from hand face up and out of play; not during minion/other phase", () => {
    const state = masterPhase(threeSeatGame());
    clearHands(state);
    withStore(state);
    state.seats[0]!.hand = [
      { id: "g1", name: "Revenant" },
      { id: "g2", name: "War Ghoul" },
      { id: "bad1", name: "Raven Spy" },
      { id: "bad2", name: "Conditioning" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    const dp = advance(engine, (d) => d.window === "turn.master");
    const storeIds = dp.options.map((o) => o.id).filter((id) => id.includes(":store:"));
    expect(storeIds).toEqual([
      "ability:Fleshforge Chamber:ffc:store:g1",
      "ability:Fleshforge Chamber:ffc:store:g2",
    ]);
    engine.choose("ability:Fleshforge Chamber:ffc:store:g1");
    const perm = state.seats[0]!.permanents.find((p) => p.card.id === "ffc")!;
    expect(perm.stored?.map((c) => c.id)).toEqual(["g1"]);
    expect(perm.storedFaceUp).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "g1")).toBe(false);
    expect(state.seats[0]!.library.some((c) => c.id === "g1")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "g1")).toBe(false);
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "g1")).toBe(false);

    // Minion phase: the store ability is not offered.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    const eMinion = new VtesEngine(state, testRegistry);
    advance(eMinion, (d) => d.window === "turn.minion");
    expect(optionIds(eMinion).some((id) => id.includes(":store:"))).toBe(false);

    // Opponent's master phase cannot use your store.
    const tf2 = state.frames[0]!;
    if (tf2.kind === "turn") {
      tf2.phase = "master";
      tf2.seat = "Bob";
    }
    find(state, "V1").clan = "Tzimisce";
    const eBob = new VtesEngine(state, testRegistry);
    const bobDp = advance(eBob, (d) => d.window === "turn.master" && d.seat === "Bob");
    expect(bobDp.options.some((o) => o.id.includes(":store:"))).toBe(false);
  });

  it("printed: Tzimisce you control play stored cards as if from hand (requirements and cost apply as normal); non-Tzimisce cannot", () => {
    const state = masterPhase(threeSeatGame());
    clearHands(state);
    withStore(state);
    state.seats[0]!.hand.push({ id: "rev", name: "Revenant" });
    const setup = new VtesEngine(state, testRegistry);
    advance(setup, (d) => d.window === "turn.master");
    setup.choose("ability:Fleshforge Chamber:ffc:store:rev");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    Object.assign(find(state, "V1"), { blood: 6, capacity: 8, clan: "Tzimisce" });
    const eTz = new VtesEngine(state, testRegistry);
    const play = advance(eTz, (d) => d.options.some((o) => o.id.startsWith("play:Revenant")));
    const id = play.options.find((o) => o.id.startsWith("play:Revenant"))!.id;
    eTz.choose(id);
    driveToAction(eTz, state);
    settleCardPlay(eTz, state);
    drainActions(eTz, state);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Revenant")).toBe(true);
    expect(find(state, "V1").blood).toBe(5); // Revenant's 1-blood cost was paid
    expect(state.seats[0]!.hand.some((c) => c.id === "rev")).toBe(false);
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "ffc")?.stored?.length).toBe(0);

    // Another Tzimisce's store? A non-Tzimisce cannot play even a stored card.
    const state2 = masterPhase(threeSeatGame());
    clearHands(state2);
    withStore(state2);
    state2.seats[0]!.hand.push({ id: "rev", name: "Revenant" });
    const s2 = new VtesEngine(state2, testRegistry);
    advance(s2, (d) => d.window === "turn.master");
    s2.choose("ability:Fleshforge Chamber:ffc:store:rev");
    const tf2 = state2.frames[0]!;
    if (tf2.kind === "turn") tf2.phase = "minion";
    Object.assign(find(state2, "V1"), { blood: 6, clan: "Gangrel" });
    const eNon = new VtesEngine(state2, testRegistry);
    advance(eNon, (d) => d.window === "turn.minion");
    expect(optionIds(eNon).some((id) => id.startsWith("play:Revenant"))).toBe(false);

    // An opponent's Tzimisce cannot play from YOUR location.
    const state3 = masterPhase(threeSeatGame());
    clearHands(state3);
    withStore(state3);
    state3.seats[0]!.hand.push({ id: "rev", name: "Revenant" });
    const s3 = new VtesEngine(state3, testRegistry);
    advance(s3, (d) => d.window === "turn.master");
    s3.choose("ability:Fleshforge Chamber:ffc:store:rev");
    const tf3 = state3.frames[0]!;
    if (tf3.kind === "turn") {
      tf3.seat = "Bob";
      tf3.phase = "minion";
    }
    Object.assign(find(state3, "W"), { blood: 4, clan: "Tzimisce" });
    const eOpp = new VtesEngine(state3, testRegistry);
    const bobDp = advance(eOpp, (d) => d.window === "turn.minion" && d.seat === "Bob");
    expect(bobDp.options.some((o) => o.id.startsWith("play:Revenant"))).toBe(false);
  });

  it("printed: a stored ghoul ALLY obeys its own pool cost too", () => {
    const state = masterPhase(threeSeatGame());
    clearHands(state);
    withStore(state);
    state.seats[0]!.hand.push({ id: "gg", name: "Guardian Ghoul" });
    const setup = new VtesEngine(state, testRegistry);
    advance(setup, (d) => d.window === "turn.master");
    setup.choose("ability:Fleshforge Chamber:ffc:store:gg");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    Object.assign(find(state, "V1"), { blood: 6, clan: "Tzimisce" });
    state.seats[0]!.pool = 5;
    const e = new VtesEngine(state, testRegistry);
    const dp = advance(e, (d) => d.options.some((o) => o.id.startsWith("play:Guardian Ghoul:basic:V1:")));
    const opt = dp.options.find((o) => o.id.startsWith("play:Guardian Ghoul:basic:V1:"))!;
    expect(opt).toBeDefined();
    e.choose(opt.id);
    driveToAction(e, state);
    settleCardPlay(e, state);
    drainActions(e, state);
    expect(state.seats[0]!.pool).toBe(4); // 5 - 1 pool cost
    expect(state.seats[0]!.minions.some((m) => m.name === "Guardian Ghoul")).toBe(true);
  });
});

// ===========================================================================
// Máddji, Mistress of Szlachtas (G6) (201784)
// ===========================================================================

describe("Máddji, Mistress of Szlachtas (G6) (201784)", () => {
  it("printed: Anarch Tzimisce stats (G6, cap 7, for basic ANI DOM PRO superior)", () => {
    const card = importCryptCard(201784);
    expect(card).toMatchObject({
      clan: "Tzimisce",
      capacity: 7,
      sect: "anarch",
      disciplines: { for: "basic", ani: "superior", dom: "superior", pro: "superior" },
    });
  });

  it("printed: allies and retainers requiring a Tzimisce cost Máddji -1 blood or pool; only Máddji's own cards, only that type, only Tzimisce requirement", () => {
    function game(maddji: boolean, cardName: string, setup?: (s: GameState) => void) {
      const state = threeSeatGame();
      clearHands(state);
      if (maddji) giveCrypt(find(state, "V1"), "Máddji, Mistress of Szlachtas (G6)");
      else Object.assign(find(state, "V1"), { clan: "Tzimisce" });
      Object.assign(find(state, "V1"), { blood: 6, capacity: 8 });
      state.seats[0]!.pool = 5;
      state.seats[0]!.hand.push({ id: "h1", name: cardName });
      setup?.(state);
      return { state, engine: new VtesEngine(state, testRegistry) };
    }
    // Revenant (retainer, 1 blood, requires Tzimisce): discounted to 0.
    const rev = game(true, "Revenant");
    const revId = optionIds(rev.engine).find((id) => id.startsWith("play:Revenant:basic:V1"))!;
    rev.engine.choose(revId);
    driveToAction(rev.engine, rev.state);
    settleCardPlay(rev.engine, rev.state);
    drainActions(rev.engine, rev.state);
    expect(find(rev.state, "V1").blood).toBe(6);
    expect(find(rev.state, "V1").attached.some((p) => p.card.name === "Revenant")).toBe(true);

    // Control without Máddji: same Revenant costs her printed 1 blood.
    const noMaddji = game(false, "Revenant");
    const nmId = optionIds(noMaddji.engine).find((id) => id.startsWith("play:Revenant:basic:V1"))!;
    noMaddji.engine.choose(nmId);
    driveToAction(noMaddji.engine, noMaddji.state);
    settleCardPlay(noMaddji.engine, noMaddji.state);
    drainActions(noMaddji.engine, noMaddji.state);
    expect(find(noMaddji.state, "V1").blood).toBe(5);

    // Guardian Ghoul (ally, 1 pool, requires Tzimisce): discounted to 0 pool.
    const gg = game(true, "Guardian Ghoul");
    const ggId = optionIds(gg.engine).find((id) => id.startsWith("play:Guardian Ghoul:basic:V1"))!;
    gg.engine.choose(ggId);
    driveToAction(gg.engine, gg.state);
    settleCardPlay(gg.engine, gg.state);
    drainActions(gg.engine, gg.state);
    expect(gg.state.seats[0]!.pool).toBe(5);

    // Control without Máddji: Guardian Ghoul costs its printed 1 pool.
    const ggControl = game(false, "Guardian Ghoul");
    const ggCId = optionIds(ggControl.engine).find((id) => id.startsWith("play:Guardian Ghoul:basic:V1"))!;
    ggControl.engine.choose(ggCId);
    driveToAction(ggControl.engine, ggControl.state);
    settleCardPlay(ggControl.engine, ggControl.state);
    drainActions(ggControl.engine, ggControl.state);
    expect(ggControl.state.seats[0]!.pool).toBe(4);

    // Negative: a retainer that does NOT require Tzimisce gets no discount.
    const noTz = game(true, "Raven Spy");
    const noTzId = optionIds(noTz.engine).find((id) => id.startsWith("play:Raven Spy:basic:V1"))!;
    noTz.engine.choose(noTzId);
    driveToAction(noTz.engine, noTz.state);
    settleCardPlay(noTz.engine, noTz.state);
    drainActions(noTz.engine, noTz.state);
    expect(noTz.state.seats[0]!.pool).toBe(5);
    expect(find(noTz.state, "V1").blood).toBe(5); // printed 1 blood paid

    // The modifier is attached to the BEARER: compute the price for a
    // second Tzimisce without Máddji using the central cost query.
    const state = threeSeatGame();
    clearHands(state);
    giveCrypt(find(state, "V1"), "Máddji, Mistress of Szlachtas (G6)");
    const v2 = makeMinion("V2", "Alice", { clan: "Tzimisce", blood: 4 });
    state.seats[0]!.minions.push(v2);
    const descriptor = {
      name: "Revenant",
      bloodCost: 1,
      poolCost: 0,
      types: ["retainer" as const],
      requires: [],
      requiresClans: ["Tzimisce"],
    };
    expect(playCostFor(state, descriptor, find(state, "V1"), null, null).blood).toBe(0);
    expect(playCostFor(state, descriptor, v2, null, null).blood).toBe(1);
    // Wrong clan requirement or wrong card type: no discount even on Máddji.
    expect(playCostFor(state, { ...descriptor, requiresClans: ["Gangrel"] }, find(state, "V1"), null, null).blood).toBe(1);
    expect(playCostFor(state, { ...descriptor, types: ["equipment" as const] }, find(state, "V1"), null, null).blood).toBe(1);
  });
});

// ===========================================================================
// Saankaláxt (G6) (201786)
// ===========================================================================

describe("Saankaláxt (G6) (201786)", () => {
  it("printed: Anarch Tzimisce stats (G6, cap 7, aus basic ANI DOM PRO superior) and Ⓓ action costing 1 blood steals an equipment", () => {
    const card = importCryptCard(201786);
    expect(card).toMatchObject({
      clan: "Tzimisce",
      capacity: 7,
      sect: "anarch",
      disciplines: { aus: "basic", ani: "superior", dom: "superior", pro: "superior" },
    });
    const state = threeSeatGame();
    clearHands(state);
    const v1 = giveCrypt(find(state, "V1"), "Saankaláxt (G6)");
    v1.blood = 4;
    find(state, "W").attached.push(entry("gun", ".44 Magnum"));
    find(state, "V1").attached.push(entry("own", "Blade of Bellona"));
    const engine = new VtesEngine(state, testRegistry);
    const dp = advance(engine, (d) => d.options.some((o) => o.id.startsWith("act:Saankaláxt (G6):")));
    const ids = dp.options.map((o) => o.id).filter((id) => id.startsWith("act:Saankaláxt (G6):"));
    const stealId = ids.find((id) => id.includes("equip:gun"))!;
    expect(stealId).toBeDefined();
    expect(ids.some((id) => id.includes("equip:own"))).toBe(false);
    engine.choose(stealId);
    const af = driveToAction(engine, state);
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    expect(v1.blood).toBe(4); // paid at resolution on success, not at announcement
    drainActions(engine, state);
    expect(find(state, "W").attached.some((p) => p.card.id === "gun")).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "gun")).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);

    // Blocked: no cost paid and the equipment stays with its owner.
    const blocked = threeSeatGame();
    clearHands(blocked);
    const bv1 = giveCrypt(find(blocked, "V1"), "Saankaláxt (G6)");
    bv1.blood = 4;
    find(blocked, "W").attached.push(entry("gun", ".44 Magnum"));
    const eBlock = new VtesEngine(blocked, testRegistry);
    const bdp = advance(eBlock, (d) => d.options.some((o) => o.id.startsWith("act:Saankaláxt (G6):")));
    const bId = bdp.options.map((o) => o.id).find((id) => id.startsWith("act:Saankaláxt (G6):") && id.includes("equip:gun"))!;
    eBlock.choose(bId);
    driveToAction(eBlock, blocked);
    advance(eBlock, (d) => d.options.some((o) => o.id === "block:M"));
    eBlock.choose("block:M");
    advance(eBlock, () => blocked.eventLog.some((e) => e.type === "BlockSucceeded"));
    expect(find(blocked, "V1").blood).toBe(4);
    expect(find(blocked, "W").attached.some((p) => p.card.id === "gun")).toBe(true);

    // No equipment anywhere: no action offered.
    const none = threeSeatGame();
    clearHands(none);
    giveCrypt(find(none, "V1"), "Saankaláxt (G6)");
    const eNone = new VtesEngine(none, testRegistry);
    advance(eNone, (d) => d.window === "turn.minion");
    expect(optionIds(eNone).some((id) => id.startsWith("act:Saankaláxt"))).toBe(false);
  });
});

// ===========================================================================
// Abbot (100006) — ruling 7010.100006
// ===========================================================================

describe("Abbot (100006)", () => {
  it("LSJ 20061222: +1 intercept covers actions directed at cards controlled by the controller, not at other Methuselahs", () => {
    const state = threeSeatGame();
    clearHands(state);
    const bearer = find(state, "M");
    bearer.attached.push(entry("ab", "Abbot", {
      statics: { conditional: [{ intercept: 1, directedAtController: true }] },
    }));
    const gear = entry("gear", "Test Equipment");
    bearer.attached.push(gear);
    const e = new VtesEngine(state, testRegistry);
    e.emit({
      type: "ActionAnnounced",
      actionId: "action-permanent",
      actionKind: "cardEffect",
      acting: "V1",
      seat: "Alice",
      target: null,
      directed: true,
      targetPermanent: "gear",
    });
    expect(currentIntercept(state, "action-permanent", "M")).toBe(1);
    // Negative: a permanent controlled by another Methuselah is not covered.
    const gearOther = entry("gear2", "Test Equipment");
    find(state, "N").attached.push(gearOther);
    e.emit({
      type: "ActionAnnounced",
      actionId: "action-other-permanent",
      actionKind: "cardEffect",
      acting: "V1",
      seat: "Alice",
      target: null,
      directed: true,
      targetPermanent: "gear2",
    });
    expect(currentIntercept(state, "action-other-permanent", "M")).toBe(0);
    // Positive: an action directed at the controller (a bleed at Bob) is covered.
    e.emit({
      type: "ActionAnnounced",
      actionId: "action-bleed",
      actionKind: "bleed",
      acting: "V1",
      seat: "Alice",
      target: "Bob",
      directed: true,
    });
    expect(currentIntercept(state, "action-bleed", "M")).toBe(1);
  });

  it("printed: +1 stealth, requires a Sabbat acting vampire, attaches and unlocks them, one per vampire", () => {
    const state = threeSeatGame();
    clearHands(state);
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "camarilla", blood: 4 });
    const v2 = makeMinion("V2", "Alice", { sect: "sabbat", blood: 4 });
    state.seats[0]!.minions.push(v2);
    state.seats[0]!.hand.push({ id: "ab", name: "Abbot" });
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).some((id) => id.includes("play:Abbot:basic:V1"))).toBe(false);
    v1.sect = "sabbat";
    const dp = advance(engine, (d) => d.options.some((o) => o.id.includes("play:Abbot:basic:V1")));
    const id = dp.options.find((o) => o.id.startsWith("play:Abbot:basic:V1"))!.id;
    engine.choose(id);
    const af = driveToAction(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(1);
    drainActions(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Abbot")).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
    engine.emit({
      type: "ActionAnnounced",
      actionId: "abbot-live",
      actionKind: "bleed",
      acting: "M",
      seat: "Bob",
      target: "Alice",
      directed: true,
    });
    expect(currentIntercept(state, "abbot-live", "V1")).toBe(1);
    // A second copy cannot be played on the same vampire.
    state.seats[0]!.hand.push({ id: "ab2", name: "Abbot" });
    const e2 = new VtesEngine(state, testRegistry);
    advance(e2, (d) => d.window === "turn.minion");
    expect(optionIds(e2).some((oid) => oid.includes("play:Abbot:basic:V1"))).toBe(false);
  });
});
