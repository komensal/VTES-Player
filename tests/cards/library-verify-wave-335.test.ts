/**
 * Verification wave 335 — priority T2 G6 Path of Cathari crypt vampires:
 * 4.166 Aelswith, The Irresistible (G6) (201735)
 * 4.167 Agnieszka, Tempter of Legions (G6) (201736)
 * 4.174 Coco Thorn (G6) (201743)
 * 4.177 Cyan Sin (G6) (201746)
 * 4.179 Devorah (G6) (201748)
 * 4.182 Fotini Katsikaris (G6) (201751)
 * 4.184 Glissando (G6) (201753)
 * 4.185 Gostoso (G6) (201754)
 * 4.189 Jürgen, The Libertine (G6) (201758)
 * 4.198 Osvaldo Kühnemann (G6) (201767)
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
  SeatId,
} from "../../src/engine/index.ts";
import {
  TITLE_VOTES,
  VtesEngine,
  currentBleed,
  currentIntercept,
  currentStealth,
  handSizeOf,
} from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Opt = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function seatOf(state: GameState, id: SeatId): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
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
    if (!dp) throw new Error(`engine ended before predicate; history: ${hist.join(" | ")}`);
    hist.push(`${dp.window}/${dp.seat}/${dp.options.map((o) => o.id).join(",")}`);
    if (hist.length > 6) hist.shift();
    if (pred(dp)) return dp;
    const pick = passivePick(dp);
    if (!pick) throw new Error(`no option in ${dp.window}`);
    engine.choose(pick.id);
  }
  throw new Error(`advance limit reached; history: ${hist.join(" | ")}`);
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
function settlePlay(engine: VtesEngine, state: GameState, limit = 24): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
}
function finishAction(engine: VtesEngine, state: GameState, limit = 160): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
  throw new Error("action did not finish within limit");
}
function permEntry(
  id: string,
  name: string,
  controller: SeatId,
  over: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  return {
    card: { id, name },
    controller,
    owner: controller,
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [],
    ...over,
  };
}
function asVampire(m: MinionState, id: number): MinionState {
  const imp = importCryptCard(id);
  const entry = testRegistry[imp.name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${imp.name}`);
  m.name = imp.name;
  m.clan = imp.clan;
  m.capacity = imp.capacity;
  m.blood = imp.capacity;
  m.disciplines = { ...imp.disciplines };
  m.sect = imp.sect;
  m.title = imp.title;
  if (imp.path !== undefined) m.path = imp.path;
  m.attached.push({
    card: { id: m.id, name: imp.name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}
function passToBlock(engine: VtesEngine, blockerId: string): void {
  advance(engine, (d) => d.options.some((o) => o.id === `block:${blockerId}`));
  engine.choose(`block:${blockerId}`);
}
function addLibrary(state: GameState, seat: SeatId, n = 12): void {
  const s = seatOf(state, seat);
  for (let i = 0; i < n; i++) {
    s.library.push({ id: `lib-${seat}-${i}`, name: "Aire of Elation" });
  }
}

// ===========================================================================
// 1. Metadata checks for all 10 G6 Cathari vampires
// ===========================================================================
describe("G6 Cathari crypt metadata", () => {
  const expected = [
    { id: 201735, name: "Aelswith, The Irresistible (G6)", clan: "Malkavian", capacity: 9, disciplines: { pot: "basic", aus: "superior", dom: "superior", for: "superior", obf: "superior" }, sect: "sabbat", title: "cardinal", votes: 3, titleCity: undefined },
    { id: 201736, name: "Agnieszka, Tempter of Legions (G6)", clan: "Ministry", capacity: 10, disciplines: { for: "basic", pot: "basic", aus: "superior", obf: "superior", pre: "superior", pro: "superior" }, sect: "sabbat", title: "archbishop", votes: 2, titleCity: "Gdansk" },
    { id: 201743, name: "Coco Thorn (G6)", clan: "Malkavian", capacity: 4, disciplines: { dom: "basic", for: "basic", obf: "basic" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201746, name: "Cyan Sin (G6)", clan: "Toreador", capacity: 2, disciplines: { cel: "basic" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201748, name: "Devorah (G6)", clan: "Brujah", capacity: 5, disciplines: { cel: "basic", for: "basic", pot: "basic", pre: "superior" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201751, name: "Fotini Katsikaris (G6)", clan: "Malkavian", capacity: 7, disciplines: { for: "basic", pot: "basic", aus: "superior", dom: "superior", obf: "superior" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201753, name: "Glissando (G6)", clan: "Toreador", capacity: 6, disciplines: { obf: "basic", pre: "basic", aus: "superior", cel: "superior" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201754, name: "Gostoso (G6)", clan: "Ministry", capacity: 5, disciplines: { for: "basic", obf: "basic", pot: "basic", pre: "superior" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
    { id: 201758, name: "Jürgen, The Libertine (G6)", clan: "Toreador", capacity: 8, disciplines: { obf: "basic", aus: "superior", cel: "superior", pre: "superior" }, sect: "sabbat", title: "archbishop", votes: 2, titleCity: "Mannheim" },
    { id: 201767, name: "Osvaldo Kühnemann (G6)", clan: "Brujah", capacity: 6, disciplines: { for: "basic", pot: "basic", cel: "superior", pre: "superior" }, sect: "sabbat", title: null, votes: 0, titleCity: undefined },
  ] as const;

  for (const e of expected) {
    it(`${e.name} (${e.id}) imports exact printed metadata and path Cathari`, () => {
      const imp = importCryptCard(e.id);
      expect(imp.name).toBe(e.name);
      expect(imp.clan).toBe(e.clan);
      expect(imp.capacity).toBe(e.capacity);
      expect(imp.disciplines).toEqual(e.disciplines);
      expect(imp.sect).toBe(e.sect);
      expect(imp.title).toBe(e.title);
      expect(imp.titleCity).toBe(e.titleCity);
      expect(imp.title ? TITLE_VOTES[imp.title] : 0).toBe(e.votes);
      expect(imp.path).toBe("Cathari");
      expect(imp.hasUnimplementedAbility).toBe(false);
    });
  }
});

// ===========================================================================
// 2. Aelswith, The Irresistible (G6) (201735)
// ===========================================================================
describe("Aelswith, The Irresistible (G6) (201735)", () => {
  it("burns 1 pool from the blocking vampire's or ally's controller; 0 on failed block or another actor", () => {
    // Vampire blocker.
    const vamp = threeSeatGame();
    asVampire(find(vamp, "V1"), 201735);
    const bobPool = seatOf(vamp, "Bob").pool;
    const vampEngine = new VtesEngine(vamp, testRegistry);
    runTrace(vampEngine, [["Alice", "bleed:V1"]]);
    passToBlock(vampEngine, "M");
    advance(vampEngine, (d) => d.window === "combat.beforeRange");
    expect(seatOf(vamp, "Bob").pool).toBe(bobPool - 1);

    // Ally blocker.
    const ally = threeSeatGame();
    asVampire(find(ally, "V1"), 201735);
    seatOf(ally, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    const bobPool2 = seatOf(ally, "Bob").pool;
    const allyEngine = new VtesEngine(ally, testRegistry);
    runTrace(allyEngine, [["Alice", "bleed:V1"]]);
    passToBlock(allyEngine, "AL");
    advance(allyEngine, (d) => d.window === "combat.beforeRange");
    expect(seatOf(ally, "Bob").pool).toBe(bobPool2 - 1);

    // Failed block (stealth > intercept) -> no pool toll.
    const fail = threeSeatGame();
    asVampire(find(fail, "V1"), 201735);
    seatOf(fail, "Alice").hand = [{ id: "lic", name: "Lost in Crowds" }];
    const bobPool3 = seatOf(fail, "Bob").pool;
    const failEngine = new VtesEngine(fail, testRegistry);
    runTrace(failEngine, [["Alice", "bleed:V1"]]);
    passToBlock(failEngine, "M");
    choosePrefix(failEngine, "play:Lost in Crowds:basic:V1");
    settlePlay(failEngine, fail);
    finishAction(failEngine, fail);
    expect(seatOf(fail, "Bob").pool).toBe(bobPool3 - 1); // only the 1 bleed, NO block toll

    // Another vampire (V2) blocked -> no pool toll.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201735);
    const v2 = makeMinion("V2", "Alice", { blood: 4, capacity: 4 });
    seatOf(other, "Alice").minions.push(v2);
    const bobPool4 = seatOf(other, "Bob").pool;
    const otherEngine = new VtesEngine(other, testRegistry);
    runTrace(otherEngine, [["Alice", "bleed:V2"]]);
    passToBlock(otherEngine, "M");
    advance(otherEngine, (d) => d.window === "combat.beforeRange");
    expect(seatOf(other, "Bob").pool).toBe(bobPool4);
  });

  it("ousts a blocking controller at 1 pool before combat starts and stops the action", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201735);
    seatOf(state, "Bob").pool = 1;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    finishAction(engine, state);
    expect(seatOf(state, "Bob").ousted).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(false);
  });

  it("ANK 20220116 / ANK 20211207 / ANK 20210627 / RTR 19991206 / LSJ 20091125: toll burns before Change of Target or Crypt's Sons resolves", () => {
    // Change of Target ends the action, but the toll still burns first.
    const cot = threeSeatGame();
    asVampire(find(cot, "V1"), 201735);
    seatOf(cot, "Alice").hand = [{ id: "cot", name: "Change of Target" }];
    const bobPool = seatOf(cot, "Bob").pool;
    const cotEngine = new VtesEngine(cot, testRegistry);
    runTrace(cotEngine, [["Alice", "bleed:V1"]]);
    passToBlock(cotEngine, "M");
    choosePrefix(cotEngine, "play:Change of Target");
    finishAction(cotEngine, cot);
    expect(seatOf(cot, "Bob").pool).toBe(bobPool - 1);
    expect(cot.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob")).toHaveLength(1);

    // Crypt's Sons continues the action as if unblocked; toll burns exactly once.
    const cs = threeSeatGame();
    const v1 = asVampire(find(cs, "V1"), 201735);
    v1.sect = "anarch";
    v1.attached.push(permEntry("cs", "Crypt's Sons", "Alice", { life: 2 }));
    const bobPoolCs = seatOf(cs, "Bob").pool;
    const csEngine = new VtesEngine(cs, testRegistry);
    runTrace(csEngine, [["Alice", "bleed:V1"]]);
    passToBlock(csEngine, "M");
    choosePrefix(csEngine, "ability:Crypt's Sons:cs:breakblock");
    finishAction(csEngine, cs);
    expect(seatOf(cs, "Bob").pool).toBe(bobPoolCs - 2); // 1 block toll + 1 bleed
  });

  it("LSJ 20011022: passive toll applies even while Aelswith is in torpor (blocking leave torpor)", () => {
    const state = threeSeatGame();
    const ael = asVampire(find(state, "V1"), 201735);
    ael.inTorpor = true;
    const w = find(state, "W");
    w.attached.push(permEntry("rs", "Raven Spy", "Bob", { life: 1, statics: { intercept: 1 } }));
    const bobPool = seatOf(state, "Bob").pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "leave:V1"]]);
    passToBlock(engine, "W");
    finishAction(engine, state);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 1);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
});

// ===========================================================================
// 3. Agnieszka, Tempter of Legions (G6) (201736)
// ===========================================================================
describe("Agnieszka, Tempter of Legions (G6) (201736)", () => {
  function setupCombat(opts: {
    blood?: number;
    bobHand?: { id: string; name: string }[];
    aliceHand?: { id: string; name: string }[];
    wDisc?: Record<string, "basic" | "superior">;
    wAttached?: PermanentInPlay[];
    noCombatEndsFirstRound?: boolean;
  } = {}) {
    const state = threeSeatGame();
    const ag = asVampire(find(state, "V1"), 201736);
    ag.blood = opts.blood ?? 5;
    const w = find(state, "W");
    w.blood = 6;
    if (opts.wDisc) w.disciplines = opts.wDisc;
    if (opts.wAttached) w.attached.push(...opts.wAttached);
    if (opts.aliceHand) seatOf(state, "Alice").hand = opts.aliceHand;
    if (opts.bobHand) seatOf(state, "Bob").hand = opts.bobHand;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "W");
    advance(engine, (d) => d.window === "combat.beforeRange");
    if (opts.noCombatEndsFirstRound) {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (cf?.kind !== "combat") throw new Error("no combat frame");
      cf.noCombatEndsFirstRound.acting = true;
    }
    return { state, engine, ag, w };
  }

  it("gets +1 bleed (vanilla control bleeds for 1)", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201736);
    const bobPool = seatOf(state, "Bob").pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    finishAction(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);

    const ctrl = threeSeatGame();
    const ctrlBobPool = seatOf(ctrl, "Bob").pool;
    const ctrlEngine = new VtesEngine(ctrl, testRegistry);
    runTrace(ctrlEngine, [["Alice", "bleed:V1"]]);
    finishAction(ctrlEngine, ctrl);
    expect(seatOf(ctrl, "Bob").pool).toBe(ctrlBobPool - 1);
  });

  it("burns 1 blood to strike: combat ends, ending combat without damage, and works at long range", () => {
    const { state, engine, ag, w } = setupCombat({ blood: 4 });
    const wBloodBefore = w.blood;
    const dp = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const grant = dp.options.find((o) => o.id.startsWith("ability:Agnieszka") && o.id.endsWith(":grantstrike"));
    expect(grant).toBeDefined();
    engine.choose(grant!.id);
    expect(ag.blood).toBe(3);
    const strikeDp = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(strikeDp.options.some((o) => o.id === "strike:combatEnds")).toBe(true);
    engine.choose("strike:combatEnds");
    finishAction(engine, state);
    expect(w.blood).toBe(wBloodBefore);
    expect(ag.blood).toBe(3);

    // Works at long range too.
    const longGame = setupCombat({ blood: 4 });
    const cf = longGame.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    cf.range = "long";
    const longDp = advance(longGame.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(longDp.options.some((o) => o.id.startsWith("ability:Agnieszka") && o.id.endsWith(":grantstrike"))).toBe(true);
  });

  it("withholds the combat-ends strike at 0 blood, under Immortal Grapple, when opposingCannotCombatEnds, or when noCombatEndsFirstRound", () => {
    // 0 blood (defending so no mandatory hunt pushes blood up).
    const dry = threeSeatGame();
    const agDry = asVampire(find(dry, "W"), 201736);
    agDry.blood = 0;
    const v1 = find(dry, "V1");
    v1.blood = 4;
    const dryEngine = new VtesEngine(dry, testRegistry);
    runTrace(dryEngine, [["Alice", "bleed:V1"]]);
    passToBlock(dryEngine, "W");
    const dryDp = advance(dryEngine, (d) => d.window === "combat.chooseStrike" && d.seat === "Bob");
    expect(dryDp.options.some((o) => o.id.includes("grantstrike"))).toBe(false);

    // Immortal Grapple (handStrikesOnly).
    const ig = setupCombat({
      blood: 4,
      bobHand: [{ id: "ig", name: "Immortal Grapple" }],
      wDisc: { pot: "basic" },
    });
    advance(ig.engine, (d) => d.options.some((o) => o.id.startsWith("play:Immortal Grapple")));
    choosePrefix(ig.engine, "play:Immortal Grapple:basic:W");
    settlePlay(ig.engine, ig.state);
    const igDp = advance(ig.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(igDp.options.some((o) => o.id.includes("grantstrike"))).toBe(false);

    // opposingCannotCombatEnds.
    const bar = setupCombat({
      blood: 4,
      wAttached: [permEntry("bar", "Bar", "Bob", { statics: { opposingCannotCombatEnds: true } })],
    });
    const barDp = advance(bar.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(barDp.options.some((o) => o.id.includes("grantstrike"))).toBe(false);

    // noCombatEndsFirstRound in round 1.
    const nc = setupCombat({ blood: 4, noCombatEndsFirstRound: true });
    const ncDp = advance(nc.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(ncDp.options.some((o) => o.id.includes("grantstrike"))).toBe(false);
  });

  it("has NO once-each-combat limit (can burn 1 blood to combat ends in round 1 AND round 2), unlike Bronwen (G2)", () => {
    const { state, engine, ag } = setupCombat({
      blood: 4,
      bobHand: [{ id: "tt", name: "Telepathic Tracking" }],
      wDisc: { aus: "superior" },
    });
    // Round 1: Agnieszka burns 1 blood for strike: combat ends.
    const r1 = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    choosePrefix(engine, "ability:Agnieszka");
    expect(ag.blood).toBe(3);
    expect(r1.options.some((o) => o.id.includes("grantstrike"))).toBe(true);
    advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    engine.choose("strike:combatEnds");
    // Bob plays Telepathic Tracking [AUS] to start a new round.
    advance(engine, (d) => d.options.some((o) => o.id.startsWith("play:Telepathic Tracking:superior")));
    choosePrefix(engine, "play:Telepathic Tracking:superior");
    settlePlay(engine, state);
    // Round 2: Agnieszka IS offered grantstrike AGAIN and burns another blood.
    const r2 = advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    const grant2 = r2.options.find((o) => o.id.startsWith("ability:Agnieszka") && o.id.endsWith(":grantstrike"));
    expect(grant2).toBeDefined();
    engine.choose(grant2!.id);
    expect(ag.blood).toBe(2);
    advance(engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    engine.choose("strike:combatEnds");
    finishAction(engine, state);

    // Control: Bronwen (G2) prints "Once each combat" — NOT offered again in round 2.
    const br = threeSeatGame();
    asVampire(find(br, "V1"), 200220);
    const bw = find(br, "W");
    bw.blood = 6;
    bw.disciplines = { aus: "superior" };
    seatOf(br, "Bob").hand = [{ id: "tt", name: "Telepathic Tracking" }];
    const brEngine = new VtesEngine(br, testRegistry);
    runTrace(brEngine, [["Alice", "bleed:V1"]]);
    passToBlock(brEngine, "W");
    const br1 = advance(brEngine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(br1.options.some((o) => o.id.includes("ability:Bronwen") && o.id.endsWith(":grantstrike"))).toBe(true);
    choosePrefix(brEngine, "ability:Bronwen");
    advance(brEngine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    brEngine.choose("strike:dodge");
    advance(brEngine, (d) => d.options.some((o) => o.id.startsWith("play:Telepathic Tracking:basic")));
    choosePrefix(brEngine, "play:Telepathic Tracking:basic");
    settlePlay(brEngine, br);
    const br2 = advance(brEngine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(br2.options.some((o) => o.id.includes("grantstrike"))).toBe(false);
  });
});

// ===========================================================================
// 4. Vanilla Sabbat Cathari vampires: Coco Thorn (201743), Cyan Sin (201746), Glissando (201753)
// ===========================================================================
describe("Vanilla G6 Cathari vampires", () => {
  for (const v of [
    { id: 201743, name: "Coco Thorn (G6)" },
    { id: 201746, name: "Cyan Sin (G6)" },
    { id: 201753, name: "Glissando (G6)" },
  ]) {
    it(`${v.name} (${v.id}) has no spurious bleed, stealth, intercept, or vote modifiers`, () => {
      const state = threeSeatGame();
      const m = asVampire(find(state, "V1"), v.id);
      const bobPool = seatOf(state, "Bob").pool;
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = state.frames.find((f) => f.kind === "action");
      expect(af?.kind === "action").toBe(true);
      if (af?.kind === "action") {
        expect(currentBleed(state, af)).toBe(1);
        expect(currentStealth(state, af.actionId)).toBe(0);
        expect(currentIntercept(state, af.actionId, "W")).toBe(0);
      }
      expect(m.title).toBeNull();
      finishAction(engine, state);
      expect(seatOf(state, "Bob").pool).toBe(bobPool - 1);
    });
  }
});

// ===========================================================================
// 5. Devorah (G6) (201748)
// ===========================================================================
describe("Devorah (G6) (201748)", () => {
  it("gets +1 stealth at pool 5 or 1 on bleed and hunt, and 0 stealth at pool 6", () => {
    for (const pool of [5, 1]) {
      const state = threeSeatGame();
      asVampire(find(state, "V1"), 201748);
      seatOf(state, "Alice").pool = pool;
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = state.frames.find((f) => f.kind === "action");
      expect(af?.kind === "action" && currentStealth(state, af.actionId)).toBe(1);
      passToBlock(engine, "M");
      finishAction(engine, state);
      expect(state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
      expect(state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob")).toBe(true);
    }

    // Hunt at pool 5 gets 2 total stealth (1 inherent + 1 Devorah).
    const hunt = threeSeatGame();
    asVampire(find(hunt, "V1"), 201748);
    seatOf(hunt, "Alice").pool = 5;
    const huntEngine = new VtesEngine(hunt, testRegistry);
    runTrace(huntEngine, [["Alice", "hunt:V1"]]);
    const huntAf = hunt.frames.find((f) => f.kind === "action");
    expect(huntAf?.kind === "action" && currentStealth(hunt, huntAf.actionId)).toBe(2);

    // Negative control: pool = 6 gives 0 stealth and 0-intercept blocker succeeds.
    const six = threeSeatGame();
    asVampire(find(six, "V1"), 201748);
    seatOf(six, "Alice").pool = 6;
    const sixEngine = new VtesEngine(six, testRegistry);
    runTrace(sixEngine, [["Alice", "bleed:V1"]]);
    const sixAf = six.frames.find((f) => f.kind === "action");
    expect(sixAf?.kind === "action" && currentStealth(six, sixAf.actionId)).toBe(0);
    passToBlock(sixEngine, "M");
    finishAction(sixEngine, six);
    expect(six.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
  });

  it("updates dynamically mid-action when pool crosses 5/6 and does not buff a stablemate", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201748);
    seatOf(state, "Alice").pool = 6;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(0);
    seatOf(state, "Alice").pool = 5;
    expect(currentStealth(state, af.actionId)).toBe(1);
    seatOf(state, "Alice").pool = 6;
    expect(currentStealth(state, af.actionId)).toBe(0);

    // Stablemate V2 gets 0 stealth even at pool 5.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201748);
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    seatOf(other, "Alice").pool = 5;
    const otherEngine = new VtesEngine(other, testRegistry);
    runTrace(otherEngine, [["Alice", "bleed:V2"]]);
    const otherAf = other.frames.find((f) => f.kind === "action");
    expect(otherAf?.kind === "action" && currentStealth(other, otherAf.actionId)).toBe(0);
  });

  it("LSJ 20011022: passive stealth applies while Devorah is in torpor (leaving torpor)", () => {
    const low = threeSeatGame();
    const dLow = asVampire(find(low, "V1"), 201748);
    dLow.inTorpor = true;
    seatOf(low, "Alice").pool = 5;
    const lowEngine = new VtesEngine(low, testRegistry);
    runTrace(lowEngine, [["Alice", "leave:V1"]]);
    const lowAf = low.frames.find((f) => f.kind === "action");
    expect(lowAf?.kind === "action" && currentStealth(low, lowAf.actionId)).toBe(2);

    const high = threeSeatGame();
    const dHigh = asVampire(find(high, "V1"), 201748);
    dHigh.inTorpor = true;
    seatOf(high, "Alice").pool = 6;
    const highEngine = new VtesEngine(high, testRegistry);
    runTrace(highEngine, [["Alice", "leave:V1"]]);
    const highAf = high.frames.find((f) => f.kind === "action");
    expect(highAf?.kind === "action" && currentStealth(high, highAf.actionId)).toBe(1);
  });
});

// ===========================================================================
// 6. Fotini Katsikaris (G6) (201751)
// ===========================================================================
// LSJ 20011022: not applicable — a torpid vampire cannot bleed (p. 24); the test below also confirms a grant already earned survives Fotini entering torpor.
describe("Fotini Katsikaris (G6) (201751)", () => {
  function bleedWithFotini(state: GameState, engine: VtesEngine, minionId = "V1"): void {
    advance(engine, (d) => d.options.some((o) => o.id === `bleed:${minionId}`));
    engine.choose(`bleed:${minionId}`);
    finishAction(engine, state);
  }

  it("grants +1 hand size (draws up) on a successful bleed and lifts at discard phase", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201751);
    addLibrary(state, "Alice");
    const engine = new VtesEngine(state, testRegistry);
    bleedWithFotini(state, engine);
    expect(handSizeOf(state, "Alice")).toBe(8);
    expect(seatOf(state, "Alice").hand.length).toBe(8);

    const dp = advance(engine, (d) => {
      const tf = state.frames.find((f) => f.kind === "turn");
      return tf?.kind === "turn" && tf.phase === "discard" && d.seat === "Alice";
    });
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(dp.options.some((o) => o.id.includes("handSizeDown"))).toBe(true);
  });

  it("also triggers on a redirected bleed (Deflection to Carol), and stacks across two bleeds", () => {
    const redir = threeSeatGame();
    asVampire(find(redir, "V1"), 201751);
    addLibrary(redir, "Alice");
    find(redir, "W").disciplines = { dom: "basic" };
    seatOf(redir, "Bob").hand = [{ id: "def", name: "Deflection" }];
    const carolPool = seatOf(redir, "Carol").pool;
    const redirEngine = new VtesEngine(redir, testRegistry);
    runTrace(redirEngine, [["Alice", "bleed:V1"]]);
    advance(redirEngine, (d) => d.options.some((o) => o.id.startsWith("play:Deflection:basic:W")));
    choosePrefix(redirEngine, "play:Deflection:basic:W");
    settlePlay(redirEngine, redir);
    finishAction(redirEngine, redir);
    expect(seatOf(redir, "Carol").pool).toBe(carolPool - 1);
    expect(handSizeOf(redir, "Alice")).toBe(8);

    // Stacking: two successful bleeds by Fotini before Alice's next discard
    // phase (on Bob's turn via Madness Network, then on Alice's turn) -> +2 (9).
    const stack = threeSeatGame();
    asVampire(find(stack, "V1"), 201751);
    seatOf(stack, "Alice").permanents.push(permEntry("mn", "Madness Network", "Alice", { statics: { madnessNetwork: true } }));
    addLibrary(stack, "Alice", 15);
    const stackEngine = new VtesEngine(stack, testRegistry);
    advance(stackEngine, (d) => {
      const tf = stack.frames.find((x) => x.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Bob" && tf.phase === "minion" && d.options.some((o) => o.id === "bleed:V1");
    });
    stackEngine.choose("bleed:V1");
    finishAction(stackEngine, stack);
    expect(handSizeOf(stack, "Alice")).toBe(8);
    advance(stackEngine, (d) => {
      const tf = stack.frames.find((x) => x.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "minion" && d.options.some((o) => o.id === "bleed:V1");
    });
    stackEngine.choose("bleed:V1");
    finishAction(stackEngine, stack);
    expect(handSizeOf(stack, "Alice")).toBe(9);
    advance(stackEngine, () => {
      const tf = stack.frames.find((x) => x.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "discard";
    });
    expect(handSizeOf(stack, "Alice")).toBe(7);
  });

  it("grants nothing on a 0 bleed, a blocked bleed, or another vampire's bleed", () => {
    // Reduced to 0.
    const zero = threeSeatGame();
    asVampire(find(zero, "V1"), 201751);
    addLibrary(zero, "Alice");
    const zeroEngine = new VtesEngine(zero, testRegistry);
    runTrace(zeroEngine, [["Alice", "bleed:V1"]]);
    const af = zero.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    zeroEngine.emit({ type: "BleedAmountModified", actionId: af.actionId, delta: -1, source: "test", limited: false });
    finishAction(zeroEngine, zero);
    expect(handSizeOf(zero, "Alice")).toBe(7);

    // Blocked.
    const blk = threeSeatGame();
    asVampire(find(blk, "V1"), 201751);
    addLibrary(blk, "Alice");
    const blkEngine = new VtesEngine(blk, testRegistry);
    runTrace(blkEngine, [["Alice", "bleed:V1"]]);
    passToBlock(blkEngine, "M");
    finishAction(blkEngine, blk);
    expect(handSizeOf(blk, "Alice")).toBe(7);

    // Another vampire (V2) bleeding.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201751);
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    addLibrary(other, "Alice");
    const otherEngine = new VtesEngine(other, testRegistry);
    bleedWithFotini(other, otherEngine, "V2");
    expect(handSizeOf(other, "Alice")).toBe(7);
  });

  it("out-of-turn bleed via Madness Network lasts across Bob's and Carol's turns until Alice's next discard phase", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201751);
    seatOf(state, "Alice").permanents.push(permEntry("mn", "Madness Network", "Alice", { statics: { madnessNetwork: true } }));
    addLibrary(state, "Alice", 15);
    const engine = new VtesEngine(state, testRegistry);
    // Advance to Bob's minion phase where Fotini can act via Madness Network.
    advance(engine, (d) => {
      const tf = state.frames.find((f) => f.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Bob" && tf.phase === "minion" && d.options.some((o) => o.id === "bleed:V1");
    });
    engine.choose("bleed:V1");
    finishAction(engine, state);
    expect(handSizeOf(state, "Alice")).toBe(8);

    // Still 8 during Carol's turn.
    advance(engine, () => {
      const tf = state.frames.find((f) => f.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Carol" && tf.phase === "minion";
    });
    expect(handSizeOf(state, "Alice")).toBe(8);

    // Still 8 during Alice's minion phase.
    advance(engine, () => {
      const tf = state.frames.find((f) => f.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "minion";
    });
    expect(handSizeOf(state, "Alice")).toBe(8);

    // Lifts when Alice's discard phase opens.
    const dp = advance(engine, (d) => {
      const tf = state.frames.find((f) => f.kind === "turn");
      return tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "discard" && d.seat === "Alice";
    });
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(dp.options.some((o) => o.id.includes("handSizeDown"))).toBe(true);
  });

  it("LSJ 20011022: a +1 hand-size bonus already granted lasts until discard phase even if Fotini goes to torpor", () => {
    const state = threeSeatGame();
    const f = asVampire(find(state, "V1"), 201751);
    addLibrary(state, "Alice");
    const engine = new VtesEngine(state, testRegistry);
    bleedWithFotini(state, engine);
    expect(handSizeOf(state, "Alice")).toBe(8);
    f.inTorpor = true;
    expect(handSizeOf(state, "Alice")).toBe(8);
    advance(engine, () => {
      const tf = state.frames.find((x) => x.kind === "turn");
      return tf?.kind === "turn" && tf.phase === "discard";
    });
    expect(handSizeOf(state, "Alice")).toBe(7);
  });
});

// ===========================================================================
// 7. Gostoso (G6) (201754)
// ===========================================================================
describe("Gostoso (G6) (201754)", () => {
  it("offers optional +1 blood on successful prey bleed (accept, decline, ousting prey, and capacity cap)", () => {
    // Accept.
    const acc = threeSeatGame();
    const g1 = asVampire(find(acc, "V1"), 201754);
    g1.blood = 2;
    const accEngine = new VtesEngine(acc, testRegistry);
    runTrace(accEngine, [["Alice", "bleed:V1"]]);
    const accDp = advance(accEngine, (d) => d.window === "choice");
    expect(accDp.options.some((o) => o.id === "choice:Gostoso (G6):V1:bleedSuccessBlood:yes")).toBe(true);
    accEngine.choose("choice:Gostoso (G6):V1:bleedSuccessBlood:yes");
    expect(g1.blood).toBe(3);

    // Decline.
    const dec = threeSeatGame();
    const g2 = asVampire(find(dec, "V1"), 201754);
    g2.blood = 2;
    const decEngine = new VtesEngine(dec, testRegistry);
    runTrace(decEngine, [["Alice", "bleed:V1"]]);
    advance(decEngine, (d) => d.window === "choice");
    decEngine.choose("pass");
    expect(g2.blood).toBe(2);

    // Ousting prey (Bob at 1 pool).
    const oust = threeSeatGame();
    const g3 = asVampire(find(oust, "V1"), 201754);
    g3.blood = 2;
    seatOf(oust, "Bob").pool = 1;
    const oustEngine = new VtesEngine(oust, testRegistry);
    runTrace(oustEngine, [["Alice", "bleed:V1"]]);
    const oustDp = advance(oustEngine, (d) => d.window === "choice");
    expect(oustDp.options.some((o) => o.id === "choice:Gostoso (G6):V1:bleedSuccessBlood:yes")).toBe(true);
    oustEngine.choose("choice:Gostoso (G6):V1:bleedSuccessBlood:yes");
    expect(g3.blood).toBe(3);

    // Capacity cap (5/5 stays 5).
    const cap = threeSeatGame();
    const g4 = asVampire(find(cap, "V1"), 201754);
    g4.blood = 5;
    const capEngine = new VtesEngine(cap, testRegistry);
    runTrace(capEngine, [["Alice", "bleed:V1"]]);
    advance(capEngine, (d) => d.window === "choice");
    capEngine.choose("choice:Gostoso (G6):V1:bleedSuccessBlood:yes");
    expect(g4.blood).toBe(5);
  });

  it("is NOT offered on redirected bleed (not prey), 0 bleed, blocked bleed, or another vampire's bleed", () => {
    const finishesWithoutOffer = (engine: VtesEngine, state: GameState): void => {
      for (let i = 0; i < 160; i++) {
        if (!state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay" || f.kind === "choice")) return;
        const dp = engine.decision();
        if (!dp) return;
        expect(dp.options.some((o) => o.id.includes("bleedSuccessBlood"))).toBe(false);
        const pick = passivePick(dp);
        if (!pick) return;
        engine.choose(pick.id);
      }
      throw new Error("action did not finish within limit");
    };

    // Redirected to Carol via Deflection.
    const redir = threeSeatGame();
    const g1 = asVampire(find(redir, "V1"), 201754);
    g1.blood = 2;
    find(redir, "W").disciplines = { dom: "basic" };
    seatOf(redir, "Bob").hand = [{ id: "def", name: "Deflection" }];
    const carolPool = seatOf(redir, "Carol").pool;
    const redirEngine = new VtesEngine(redir, testRegistry);
    runTrace(redirEngine, [["Alice", "bleed:V1"]]);
    advance(redirEngine, (d) => d.options.some((o) => o.id.startsWith("play:Deflection:basic:W")));
    choosePrefix(redirEngine, "play:Deflection:basic:W");
    settlePlay(redirEngine, redir);
    finishesWithoutOffer(redirEngine, redir);
    expect(seatOf(redir, "Carol").pool).toBe(carolPool - 1);
    expect(g1.blood).toBe(2);
    expect(redir.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")).toBe(false);

    // 0 bleed.
    const zero = threeSeatGame();
    const g2 = asVampire(find(zero, "V1"), 201754);
    g2.blood = 2;
    const zeroEngine = new VtesEngine(zero, testRegistry);
    runTrace(zeroEngine, [["Alice", "bleed:V1"]]);
    const af = zero.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    zeroEngine.emit({ type: "BleedAmountModified", actionId: af.actionId, delta: -1, source: "test", limited: false });
    finishesWithoutOffer(zeroEngine, zero);
    expect(g2.blood).toBe(2);

    // Blocked bleed.
    const blk = threeSeatGame();
    const g3 = asVampire(find(blk, "V1"), 201754);
    g3.blood = 2;
    const blkEngine = new VtesEngine(blk, testRegistry);
    runTrace(blkEngine, [["Alice", "bleed:V1"]]);
    passToBlock(blkEngine, "M");
    finishesWithoutOffer(blkEngine, blk);
    expect(blk.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")).toBe(false);

    // Another vampire bleeding prey.
    const other = threeSeatGame();
    const g4 = asVampire(find(other, "V1"), 201754);
    g4.blood = 2;
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    const otherEngine = new VtesEngine(other, testRegistry);
    runTrace(otherEngine, [["Alice", "bleed:V2"]]);
    finishesWithoutOffer(otherEngine, other);
    expect(g4.blood).toBe(2);
    expect(other.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")).toBe(false);
  });
});

// ===========================================================================
// 8. Jürgen, The Libertine (G6) (201758)
// ===========================================================================
describe("Jürgen, The Libertine (G6) (201758)", () => {
  it("charges 1 blood on block attempt (kept even if block fails), bars 0-blood vampire, and allows another actor free", () => {
    // 2-blood vampire attempts block and fails after Lost in Crowds -> still loses 1 blood.
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201758);
    find(state, "W").blood = 2;
    seatOf(state, "Alice").hand = [{ id: "lic", name: "Lost in Crowds" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "W");
    expect(find(state, "W").blood).toBe(1);
    choosePrefix(engine, "play:Lost in Crowds:basic:V1");
    settlePlay(engine, state);
    finishAction(engine, state);
    expect(find(state, "W").blood).toBe(1);
    expect(state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);

    // 0-blood vampire cannot attempt to block Jürgen, CAN block vanilla V2.
    const zero = threeSeatGame();
    asVampire(find(zero, "V1"), 201758);
    find(zero, "W").blood = 0;
    find(zero, "M").blood = 0;
    const zEngine = new VtesEngine(zero, testRegistry);
    runTrace(zEngine, [["Alice", "bleed:V1"]]);
    const zDp = advance(zEngine, (d) => {
      const af = zero.frames.find((f) => f.kind === "action");
      return af?.kind === "action" && af.step === "A" && d.seat === "Bob";
    });
    expect(zDp.options.some((o) => o.id === "block:W")).toBe(false);
    expect(zDp.options.some((o) => o.id === "block:M")).toBe(false);

    const ctrl = threeSeatGame();
    asVampire(find(ctrl, "V1"), 201758);
    seatOf(ctrl, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    find(ctrl, "W").blood = 0;
    find(ctrl, "W").locked = false;
    const ctrlEngine = new VtesEngine(ctrl, testRegistry);
    runTrace(ctrlEngine, [["Alice", "bleed:V2"]]);
    const ctrlDp = advance(ctrlEngine, (d) => {
      const af = ctrl.frames.find((f) => f.kind === "action");
      return af?.kind === "action" && af.step === "A" && d.seat === "Bob";
    });
    expect(ctrlDp.options.some((o) => o.id === "block:W")).toBe(true);
    ctrlEngine.choose("block:W");
    expect(find(ctrl, "W").blood).toBe(0);
  });

  it("allows allies to pay 1 life (including last life, burning the ally)", () => {
    // 2-life ally pays 1 life and survives to combat.
    const two = threeSeatGame();
    asVampire(find(two, "V1"), 201758);
    seatOf(two, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    const twoEngine = new VtesEngine(two, testRegistry);
    runTrace(twoEngine, [["Alice", "bleed:V1"]]);
    passToBlock(twoEngine, "AL");
    expect(find(two, "AL").blood).toBe(1);

    // 1-life ally pays its last life, burns, and the block fails.
    const one = threeSeatGame();
    asVampire(find(one, "V1"), 201758);
    seatOf(one, "Bob").minions.push(makeAlly("AL", "Bob", 1));
    const oneEngine = new VtesEngine(one, testRegistry);
    runTrace(oneEngine, [["Alice", "bleed:V1"]]);
    passToBlock(oneEngine, "AL");
    finishAction(oneEngine, one);
    expect(seatOf(one, "Bob").minions.some((m) => m.id === "AL")).toBe(false);
    expect(one.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "AL")).toBe(true);
    expect(one.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
  });

  it("enforces the toll on a forced block (Second Tradition: Domain)", () => {
    // 2-blood locked prince: pays 1 for Second Tradition + 1 for Jürgen = 0 left.
    const ok = threeSeatGame();
    asVampire(find(ok, "V1"), 201758);
    const pr = find(ok, "W");
    pr.title = "prince";
    pr.locked = true;
    pr.blood = 2;
    seatOf(ok, "Bob").hand = [{ id: "st", name: "Second Tradition: Domain" }];
    const okEngine = new VtesEngine(ok, testRegistry);
    runTrace(okEngine, [["Alice", "bleed:V1"]]);
    advance(okEngine, (d) => d.options.some((o) => o.id.startsWith("play:Second Tradition: Domain:basic")));
    choosePrefix(okEngine, "play:Second Tradition: Domain:basic");
    settlePlay(okEngine, ok);
    advance(okEngine, (d) => d.window === "combat.beforeRange");
    expect(pr.blood).toBe(0);

    // 1-blood locked prince: pays 1 for Second Tradition, leaving 0 -> forced block cannot happen.
    const short = threeSeatGame();
    asVampire(find(short, "V1"), 201758);
    const pr2 = find(short, "W");
    pr2.title = "prince";
    pr2.locked = true;
    pr2.blood = 1;
    seatOf(short, "Bob").hand = [{ id: "st", name: "Second Tradition: Domain" }];
    const shortEngine = new VtesEngine(short, testRegistry);
    runTrace(shortEngine, [["Alice", "bleed:V1"]]);
    advance(shortEngine, (d) => d.options.some((o) => o.id.startsWith("play:Second Tradition: Domain:basic")));
    choosePrefix(shortEngine, "play:Second Tradition: Domain:basic");
    settlePlay(shortEngine, short);
    finishAction(shortEngine, short);
    expect(short.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "W")).toBe(false);
    expect(pr2.blood).toBe(0);
  });

  it("LSJ 20011022: block toll applies while Jürgen is in torpor (leaving torpor)", () => {
    const state = threeSeatGame();
    const j = asVampire(find(state, "V1"), 201758);
    j.inTorpor = true;
    find(state, "W").blood = 0;
    find(state, "M").blood = 2;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "leave:V1"]]);
    const dp = advance(engine, (d) => {
      const af = state.frames.find((f) => f.kind === "action");
      return af?.kind === "action" && af.step === "A" && d.seat === "Bob";
    });
    expect(dp.options.some((o) => o.id === "block:W")).toBe(false);
    expect(dp.options.some((o) => o.id === "block:M")).toBe(true);
    engine.choose("block:M");
    expect(find(state, "M").blood).toBe(1);
  });
});

// ===========================================================================
// 9. Osvaldo Kühnemann (G6) (201767)
// ===========================================================================
describe("Osvaldo Kühnemann (G6) (201767)", () => {
  it("gets +1 bleed against Toreador, Ventrue, torpid Toreador, or both (not +2)", () => {
    const cases: { setup: (bob: GameState["seats"][number]) => void; want: number }[] = [
      { setup: (bob) => { bob.minions[0]!.clan = "Toreador"; }, want: 2 },
      { setup: (bob) => { bob.minions[0]!.clan = "Ventrue"; }, want: 2 },
      { setup: (bob) => { bob.minions[0]!.clan = "Toreador"; bob.minions[0]!.inTorpor = true; }, want: 2 },
      {
        setup: (bob) => {
          bob.minions[0]!.clan = "Toreador";
          bob.minions[1]!.clan = "Ventrue";
        },
        want: 2,
      },
      // Negative controls.
      { setup: (bob) => { bob.minions.forEach((m) => { m.clan = "Brujah"; }); }, want: 1 },
      {
        setup: (bob) => {
          bob.minions.forEach((m) => { m.clan = "Brujah"; });
          bob.uncontrolled.push({ card: makeMinion("U1", "Bob", { clan: "Toreador" }), counters: 2 });
        },
        want: 1,
      },
    ];
    for (const c of cases) {
      const state = threeSeatGame();
      asVampire(find(state, "V1"), 201767);
      const bob = seatOf(state, "Bob");
      c.setup(bob);
      const before = bob.pool;
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      finishAction(engine, state);
      expect(bob.pool).toBe(before - c.want);
    }

    // Stablemate V2 bleeding Toreador controller gets only 1.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201767);
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    seatOf(other, "Bob").minions[0]!.clan = "Toreador";
    const bobBefore = seatOf(other, "Bob").pool;
    const otherEngine = new VtesEngine(other, testRegistry);
    runTrace(otherEngine, [["Alice", "bleed:V2"]]);
    finishAction(otherEngine, other);
    expect(seatOf(other, "Bob").pool).toBe(bobBefore - 1);
  });

  it("re-evaluates on Deflection redirect (gains +1 when redirected to Ventrue, loses +1 when redirected to Brujah)", () => {
    // Brujah-only Bob redirects to Ventrue Carol -> Carol loses 2.
    const gain = threeSeatGame();
    asVampire(find(gain, "V1"), 201767);
    seatOf(gain, "Bob").minions.forEach((m) => { m.clan = "Brujah"; });
    find(gain, "W").disciplines = { dom: "basic" };
    seatOf(gain, "Bob").hand = [{ id: "def", name: "Deflection" }];
    seatOf(gain, "Carol").minions.push(makeMinion("C1", "Carol", { clan: "Ventrue" }));
    const carolPool = seatOf(gain, "Carol").pool;
    const gainEngine = new VtesEngine(gain, testRegistry);
    runTrace(gainEngine, [["Alice", "bleed:V1"]]);
    advance(gainEngine, (d) => d.options.some((o) => o.id.startsWith("play:Deflection:basic:W")));
    choosePrefix(gainEngine, "play:Deflection:basic:W");
    settlePlay(gainEngine, gain);
    finishAction(gainEngine, gain);
    expect(seatOf(gain, "Carol").pool).toBe(carolPool - 2);

    // Toreador Bob redirects to Brujah-only Carol -> Carol loses 1.
    const lose = threeSeatGame();
    asVampire(find(lose, "V1"), 201767);
    seatOf(lose, "Bob").minions[0]!.clan = "Toreador";
    find(lose, "W").disciplines = { dom: "basic" };
    seatOf(lose, "Bob").hand = [{ id: "def", name: "Deflection" }];
    seatOf(lose, "Carol").minions.forEach((m) => { m.clan = "Brujah"; });
    const carolPool2 = seatOf(lose, "Carol").pool;
    const loseEngine = new VtesEngine(lose, testRegistry);
    runTrace(loseEngine, [["Alice", "bleed:V1"]]);
    advance(loseEngine, (d) => d.options.some((o) => o.id.startsWith("play:Deflection:basic:W")));
    choosePrefix(loseEngine, "play:Deflection:basic:W");
    settlePlay(loseEngine, lose);
    finishAction(loseEngine, lose);
    expect(seatOf(lose, "Carol").pool).toBe(carolPool2 - 1);
  });
});
