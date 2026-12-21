/**
 * Verification wave 337 — priority T2 G6 crypt vampires:
 * 4.208 Verrix, Naughty Boy (G6) (201777) — Cathari
 * 4.209 Ximena (G6) (201778) — Cathari
 * 4.165 Abderrahim, Death's Hand (G6) (201734) — Death and the Soul
 * 4.168 Aitana, The Unholy (G6) (201737) — Death and the Soul
 * 4.171 Anxo Vilela (G6) (201740) — Death and the Soul
 * 4.172 Ashur-uballit, Son of the Abyss (G6) (201741) — Death and the Soul
 * 4.180 El Monseñor (G6) (201749) — Death and the Soul
 * 4.181 Eulogio Sánchez de los Reyes (G6) (201750) — Death and the Soul
 * 4.183 Frau Schädel (G6) (201752) — Death and the Soul
 * 4.188 Huldu, The Desecrator (G6) (201757) — Death and the Soul
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, local usenet archive citations, and the VEKN rulebook.
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
  SeatId,
} from "../../src/engine/index.ts";
import {
  TITLE_VOTES,
  VtesEngine,
  currentStealth,
  prospectiveBleed,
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
function finishAction(engine: VtesEngine, state: GameState, limit = 200): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay" || f.kind === "choice" || f.kind === "referendum")) {
      return;
    }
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
  m.name = imp.name;
  m.clan = imp.clan;
  m.capacity = imp.capacity;
  m.blood = imp.capacity;
  m.disciplines = { ...imp.disciplines };
  m.sect = imp.sect;
  m.title = imp.title;
  if (imp.path !== undefined) m.path = imp.path;
  else delete m.path;
  m.attached = m.attached.filter((e) => e.card.id !== m.id);
  if (entry) {
    m.attached.push({
      card: { id: m.id, name: imp.name },
      controller: m.controller,
      owner: m.controller,
      locked: false,
      usedThisPhase: false,
      statics: entry.statics,
      tags: entry.tags,
    });
  }
  return m;
}
function actionFrame(state: GameState): ActionFrame {
  const af = state.frames.find((f) => f.kind === "action");
  if (!af || af.kind !== "action") throw new Error("no action frame");
  return af;
}
function combatFrame(state: GameState): CombatFrame {
  const cf = state.frames.find((f) => f.kind === "combat");
  if (!cf || cf.kind !== "combat") throw new Error("no combat frame");
  return cf;
}
function goToMinion(engine: VtesEngine): DecisionPoint {
  return advance(engine, (d) => d.window === "turn.minion");
}
function goToActionEffects(engine: VtesEngine, state: GameState): ActionFrame {
  advance(engine, (d) => d.window === "action.effects");
  return actionFrame(state);
}
function passToBlock(engine: VtesEngine, blockerId: string): void {
  advance(engine, (d) => d.options.some((o) => o.id === `block:${blockerId}`));
  engine.choose(`block:${blockerId}`);
}
function attachIntercept(m: MinionState, id: string, amount: number): void {
  m.attached.push(permEntry(id, "KRCG News Radio", m.controller, { statics: { intercept: amount }, tags: ["location"] }));
}

// ===========================================================================
// 1. Metadata checks for all 10 G6 vampires
// ===========================================================================
describe("wave 337 G6 crypt metadata", () => {
  const expected = [
    { id: 201777, name: "Verrix, Naughty Boy (G6)", clan: "Ministry", capacity: 7, disciplines: { cel: "basic", obf: "basic", pro: "basic", aus: "superior", pre: "superior" }, sect: "sabbat", title: "bishop", votes: 1, path: "Cathari" },
    { id: 201778, name: "Ximena (G6)", clan: "Ministry", capacity: 3, disciplines: { obf: "basic", pre: "basic" }, sect: "sabbat", title: null, votes: 0, path: "Cathari" },
    { id: 201734, name: "Abderrahim, Death's Hand (G6)", clan: "Lasombra", capacity: 9, disciplines: { tha: "basic", aus: "superior", dom: "superior", obl: "superior", pot: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201737, name: "Aitana, The Unholy (G6)", clan: "Hecata", capacity: 6, disciplines: { for: "basic", tha: "basic", aus: "superior", obl: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201740, name: "Anxo Vilela (G6)", clan: "Tremere", capacity: 6, disciplines: { dom: "basic", obl: "basic", aus: "superior", tha: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201741, name: "Ashur-uballit, Son of the Abyss (G6)", clan: "Hecata", capacity: 10, disciplines: { aus: "superior", dom: "superior", for: "superior", obl: "superior", tha: "superior" }, sect: "sabbat", title: "cardinal", votes: 3, path: "Death and the Soul" },
    { id: 201749, name: "El Monseñor (G6)", clan: "Lasombra", capacity: 4, disciplines: { dom: "basic", obl: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201750, name: "Eulogio Sánchez de los Reyes (G6)", clan: "Tremere", capacity: 8, disciplines: { aus: "superior", dom: "superior", obl: "superior", tha: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201752, name: "Frau Schädel (G6)", clan: "Tremere", capacity: 7, disciplines: { aus: "basic", dom: "basic", for: "basic", obl: "superior", tha: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
    { id: 201757, name: "Huldu, The Desecrator (G6)", clan: "Hecata", capacity: 8, disciplines: { obf: "basic", tha: "basic", aus: "superior", for: "superior", obl: "superior" }, sect: "sabbat", title: null, votes: 0, path: "Death and the Soul" },
  ] as const;

  for (const e of expected) {
    it(`${e.name} (${e.id}) imports exact printed metadata`, () => {
      const imp = importCryptCard(e.id);
      expect(imp.name).toBe(e.name);
      expect(imp.clan).toBe(e.clan);
      expect(imp.capacity).toBe(e.capacity);
      expect(imp.disciplines).toEqual(e.disciplines);
      expect(imp.sect).toBe(e.sect);
      expect(imp.title).toBe(e.title);
      expect(imp.titleCity).toBeUndefined();
      expect(imp.title ? TITLE_VOTES[imp.title] : 0).toBe(e.votes);
      expect(imp.path).toBe(e.path);
      expect(imp.hasUnimplementedAbility).toBe(false);
    });
  }

  it.each([
    [201778, "Ximena (G6)"],
    [201737, "Aitana, The Unholy (G6)"],
    [201749, "El Monseñor (G6)"],
  ])("%s (%i) is truly bare: empty statics, bleed 1, hand strike 1, bleed stealth 0", (id, name) => {
    const entry = testRegistry[name]?.cryptEntry?.();
    expect(entry?.statics ?? {}).toEqual({});
    const state = threeSeatGame();
    const v = asVampire(find(state, "V1"), id);
    const bobPool = seatOf(state, "Bob").pool;
    const foe = find(state, "M");
    foe.blood = 5;
    expect(prospectiveBleed(state, v, "Bob")).toBe(1);
    const engine = new VtesEngine(state, testRegistry);
    goToMinion(engine);
    engine.choose("bleed:V1");
    const af = goToActionEffects(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(0);
    // 0-intercept block succeeds because stealth is 0.
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.chooseStrike");
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    finishAction(engine, state);
    expect(foe.blood).toBe(4);
    expect(seatOf(state, "Bob").pool).toBe(bobPool);
  });
});

// ===========================================================================
// 2. 4.208 Verrix, Naughty Boy (G6) (201777)
// ===========================================================================
describe("Verrix, Naughty Boy (G6) (201777)", () => {
  it("gets +1 stealth on built-in bleed actions (0 intercept fails, 1 intercept blocks)", () => {
    const failState = threeSeatGame();
    asVampire(find(failState, "V1"), 201777);
    const bobPool = seatOf(failState, "Bob").pool;
    const failEngine = new VtesEngine(failState, testRegistry);
    goToMinion(failEngine);
    failEngine.choose("bleed:V1");
    const af = goToActionEffects(failEngine, failState);
    expect(currentStealth(failState, af.actionId)).toBe(1);
    passToBlock(failEngine, "M");
    finishAction(failEngine, failState);
    expect(seatOf(failState, "Bob").pool).toBe(bobPool - 1);

    const blockState = threeSeatGame();
    asVampire(find(blockState, "V1"), 201777);
    attachIntercept(find(blockState, "M"), "krcg", 1);
    const bobPool2 = seatOf(blockState, "Bob").pool;
    const blockEngine = new VtesEngine(blockState, testRegistry);
    goToMinion(blockEngine);
    blockEngine.choose("bleed:V1");
    passToBlock(blockEngine, "M");
    advance(blockEngine, (d) => d.window === "combat.beforeRange");
    expect(seatOf(blockState, "Bob").pool).toBe(bobPool2);
  });

  it("gets +1 stealth on bleed action cards (Govern basic), not on non-bleed modes or other actions", () => {
    // Govern basic (bleed) -> +1 stealth.
    const govBasic = threeSeatGame();
    const v1 = asVampire(find(govBasic, "V1"), 201777);
    v1.disciplines = { ...v1.disciplines, dom: "superior" };
    seatOf(govBasic, "Alice").hand = [{ id: "gov", name: "Govern the Unaligned" }];
    const e1 = new VtesEngine(govBasic, testRegistry);
    goToMinion(e1);
    choosePrefix(e1, "play:Govern the Unaligned:basic:V1");
    settlePlay(e1, govBasic);
    expect(currentStealth(govBasic, actionFrame(govBasic).actionId)).toBe(1);

    // Govern superior (non-bleed, inherent +1 stealth only) -> 1, not 2.
    const govSup = threeSeatGame();
    const v2 = asVampire(find(govSup, "V1"), 201777);
    v2.disciplines = { ...v2.disciplines, dom: "superior" };
    seatOf(govSup, "Alice").uncontrolled.push({ card: makeMinion("UNC", "Alice", { capacity: 3 }), counters: 0 });
    seatOf(govSup, "Alice").hand = [{ id: "gov", name: "Govern the Unaligned" }];
    const e2 = new VtesEngine(govSup, testRegistry);
    goToMinion(e2);
    choosePrefix(e2, "play:Govern the Unaligned:superior:V1");
    settlePlay(e2, govSup);
    expect(currentStealth(govSup, actionFrame(govSup).actionId)).toBe(1);

    // Hunt -> inherent 1, not 2.
    const hunt = threeSeatGame();
    asVampire(find(hunt, "V1"), 201777).blood = 2;
    const e3 = new VtesEngine(hunt, testRegistry);
    goToMinion(e3);
    e3.choose("hunt:V1");
    expect(currentStealth(hunt, actionFrame(hunt).actionId)).toBe(1);

    // Equip -> inherent 1, not 2.
    const equip = threeSeatGame();
    asVampire(find(equip, "V1"), 201777);
    seatOf(equip, "Alice").hand = [{ id: "lj", name: "Leather Jacket" }];
    const e4 = new VtesEngine(equip, testRegistry);
    goToMinion(e4);
    choosePrefix(e4, "play:Leather Jacket:basic:V1");
    settlePlay(e4, equip);
    expect(currentStealth(equip, actionFrame(equip).actionId)).toBe(1);

    // Political action -> inherent 1, not 2.
    const pol = threeSeatGame();
    asVampire(find(pol, "V1"), 201777);
    seatOf(pol, "Alice").hand = [{ id: "krc", name: "Kine Resources Contested" }];
    const e5 = new VtesEngine(pol, testRegistry);
    goToMinion(e5);
    choosePrefix(e5, "play:Kine Resources Contested:basic:V1");
    settlePlay(e5, pol);
    expect(currentStealth(pol, actionFrame(pol).actionId)).toBe(1);

    // Another vampire Alice controls bleeding -> 0, not 1.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201777);
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    const e6 = new VtesEngine(other, testRegistry);
    goToMinion(e6);
    e6.choose("bleed:V2");
    expect(currentStealth(other, actionFrame(other).actionId)).toBe(0);
  });

  it("bishop title grants 1 vote when ready and 0 in torpor", () => {
    const ready = threeSeatGame();
    asVampire(find(ready, "V1"), 201777);
    seatOf(ready, "Alice").hand = [{ id: "krc", name: "Kine Resources Contested" }];
    const e1 = new VtesEngine(ready, testRegistry);
    goToMinion(e1);
    choosePrefix(e1, "play:Kine Resources Contested:basic:V1");
    const dp = advance(e1, (d) => d.window === "referendum.polling" && d.seat === "Alice");
    const vOpt = dp.options.find((o) => o.id === "vote:V1:for");
    expect(vOpt?.label).toMatch(/1 vote/i);

    const torp = threeSeatGame();
    const vt = asVampire(find(torp, "V1"), 201777);
    vt.inTorpor = true;
    seatOf(torp, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    seatOf(torp, "Alice").hand = [{ id: "krc", name: "Kine Resources Contested" }];
    const e2 = new VtesEngine(torp, testRegistry);
    goToMinion(e2);
    choosePrefix(e2, "play:Kine Resources Contested:basic:V2");
    const dp2 = advance(e2, (d) => d.window === "referendum.polling" && d.seat === "Alice");
    expect(dp2.options.some((o) => o.id === "vote:V1:for")).toBe(false);
  });
});

// ===========================================================================
// 3. 4.165 Abderrahim, Death's Hand (G6) (201734)
// ===========================================================================
describe("Abderrahim, Death's Hand (G6) (201734)", () => {
  it("has +1 strength (hand strike deals 2 damage vs 1 for a plain vampire)", () => {
    const withAbd = threeSeatGame();
    asVampire(find(withAbd, "V1"), 201734);
    const foe1 = find(withAbd, "M");
    foe1.blood = 5;
    const e1 = new VtesEngine(withAbd, testRegistry);
    goToMinion(e1);
    e1.choose("bleed:V1");
    passToBlock(e1, "M");
    advance(e1, (d) => d.window === "combat.chooseStrike");
    runTrace(e1, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    finishAction(e1, withAbd);
    expect(foe1.blood).toBe(3);

    const plain = threeSeatGame();
    const foe2 = find(plain, "M");
    foe2.blood = 5;
    const e2 = new VtesEngine(plain, testRegistry);
    goToMinion(e2);
    e2.choose("bleed:V1");
    passToBlock(e2, "M");
    advance(e2, (d) => d.window === "combat.chooseStrike");
    runTrace(e2, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    finishAction(e2, plain);
    expect(foe2.blood).toBe(4);
  });

  it("burns 1 blood to give +1 stealth to a younger vampire or ally you control, multiple times, including while locked", () => {
    // Younger vampire, locked Abderrahim, blocker at 2 intercept -> 3 uses make stealth 3 > 2.
    const state = threeSeatGame();
    const abd = asVampire(find(state, "V1"), 201734);
    abd.blood = 5;
    abd.locked = true;
    const young = makeMinion("V2", "Alice", { capacity: 8, blood: 4 });
    seatOf(state, "Alice").minions.push(young);
    attachIntercept(find(state, "M"), "krcg", 2);
    const bobPool = seatOf(state, "Bob").pool;
    const engine = new VtesEngine(state, testRegistry);
    goToMinion(engine);
    engine.choose("bleed:V2");
    // Before block attempt: stealth is not needed (p. 26).
    expect(optionIds(engine).some((o) => o.includes(":stealthGrant:"))).toBe(false);
    passToBlock(engine, "M");
    const opt = `ability:Abderrahim, Death's Hand (G6):V1:stealthGrant:V2`;
    for (let use = 1; use <= 3; use++) {
      advance(engine, (d) => d.seat === "Alice" && d.options.includes(d.options.find((o) => o.id === opt)!));
      engine.choose(opt);
      expect(abd.blood).toBe(5 - use);
      expect(currentStealth(state, actionFrame(state).actionId)).toBe(use);
    }
    // Stealth 3 > intercept 2: no longer needed, so not offered a 4th time.
    expect(optionIds(engine)).not.toContain(opt);
    finishAction(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 1);

    // Ally you control (positive control).
    const allyState = threeSeatGame();
    const abd2 = asVampire(find(allyState, "V1"), 201734);
    abd2.blood = 1; // last blood works
    seatOf(allyState, "Alice").minions.push(makeAlly("AL", "Alice", 2));
    const e2 = new VtesEngine(allyState, testRegistry);
    goToMinion(e2);
    e2.choose("bleed:AL");
    passToBlock(e2, "M");
    const allyOpt = `ability:Abderrahim, Death's Hand (G6):V1:stealthGrant:AL`;
    advance(e2, (d) => d.seat === "Alice" && d.options.some((o) => o.id === allyOpt));
    e2.choose(allyOpt);
    expect(abd2.blood).toBe(0);
    expect(currentStealth(allyState, actionFrame(allyState).actionId)).toBe(1);
    finishAction(e2, allyState);
  });

  it("excludes equal-capacity, older, self, other Methuselah's minions, and 0-blood Abderrahim", () => {
    const cases: Array<{ label: string; setup: (s: GameState) => { actor: string; blocker: string } }> = [
      {
        label: "equal capacity (9 === 9)",
        setup: (s) => {
          asVampire(find(s, "V1"), 201734);
          seatOf(s, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 9, blood: 4 }));
          return { actor: "V2", blocker: "M" };
        },
      },
      {
        label: "older vampire (10 > 9)",
        setup: (s) => {
          asVampire(find(s, "V1"), 201734);
          seatOf(s, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 10, blood: 4 }));
          return { actor: "V2", blocker: "M" };
        },
      },
      {
        label: "self",
        setup: (s) => {
          asVampire(find(s, "V1"), 201734);
          return { actor: "V1", blocker: "M" };
        },
      },
      {
        label: "0 blood (locked)",
        setup: (s) => {
          const abd = asVampire(find(s, "V1"), 201734);
          abd.blood = 0;
          abd.locked = true;
          seatOf(s, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 4, blood: 4 }));
          return { actor: "V2", blocker: "M" };
        },
      },
    ];
    for (const c of cases) {
      const state = threeSeatGame();
      const { actor, blocker } = c.setup(state);
      const engine = new VtesEngine(state, testRegistry);
      goToMinion(engine);
      engine.choose(`bleed:${actor}`);
      passToBlock(engine, blocker);
      advance(engine, (d) => d.seat === "Alice" && d.window === "action.effects");
      expect(optionIds(engine).some((o) => o.includes(":stealthGrant:")), c.label).toBe(false);
    }

    // Another Methuselah's younger vampire acting: Alice cannot offer Abderrahim.
    const opp = threeSeatGame();
    const abd = asVampire(find(opp, "V1"), 201734);
    abd.blood = 4;
    find(opp, "M").capacity = 4;
    const eOpp = new VtesEngine(opp, testRegistry);
    advance(eOpp, (d) => d.seat === "Bob" && d.window === "turn.minion");
    eOpp.choose("bleed:M");
    passToBlock(eOpp, "N");
    advance(eOpp, (d) => d.seat === "Alice" && d.window === "action.effects");
    expect(optionIds(eOpp).some((o) => o.includes(":stealthGrant:"))).toBe(false);
  });

  it("LSJ 20011022: Abderrahim can burn 1 blood from torpor to give +1 stealth (G00027)", () => {
    const pos = threeSeatGame();
    const abd = asVampire(find(pos, "V1"), 201734);
    abd.inTorpor = true;
    abd.blood = 2;
    seatOf(pos, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 4, blood: 4 }));
    const e1 = new VtesEngine(pos, testRegistry);
    goToMinion(e1);
    e1.choose("bleed:V2");
    passToBlock(e1, "M");
    const opt = `ability:Abderrahim, Death's Hand (G6):V1:stealthGrant:V2`;
    advance(e1, (d) => d.seat === "Alice" && d.options.some((o) => o.id === opt));
    e1.choose(opt);
    expect(abd.blood).toBe(1);
    expect(currentStealth(pos, actionFrame(pos).actionId)).toBe(1);

    const neg = threeSeatGame();
    const abdNeg = asVampire(find(neg, "V1"), 201734);
    abdNeg.inTorpor = true;
    abdNeg.blood = 0;
    seatOf(neg, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 4, blood: 4 }));
    const e2 = new VtesEngine(neg, testRegistry);
    goToMinion(e2);
    e2.choose("bleed:V2");
    passToBlock(e2, "M");
    advance(e2, (d) => d.seat === "Alice" && d.window === "action.effects");
    expect(optionIds(e2)).not.toContain(opt);
  });

  it("follows control transfer: stolen Abderrahim serves Bob and not Alice", () => {
    const state = threeSeatGame();
    const abd = asVampire(find(state, "V1"), 201734);
    abd.blood = 4;
    const aliceYoung = makeMinion("V2", "Alice", { capacity: 4, blood: 4 });
    const bobYoung = makeMinion("B2", "Bob", { capacity: 4, blood: 4 });
    seatOf(state, "Alice").minions.push(aliceYoung);
    seatOf(state, "Bob").minions.push(bobYoung);
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("V1", "Bob");

    goToMinion(engine);
    engine.choose("bleed:V2");
    passToBlock(engine, "M");
    advance(engine, (d) => d.seat === "Alice" && d.window === "action.effects");
    expect(optionIds(engine).some((o) => o.includes(":stealthGrant:"))).toBe(false);
    finishAction(engine, state);

    advance(engine, (d) => d.seat === "Bob" && d.window === "turn.minion");
    engine.choose("bleed:B2");
    passToBlock(engine, "N");
    const opt = `ability:Abderrahim, Death's Hand (G6):V1:stealthGrant:B2`;
    advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === opt));
    engine.choose(opt);
    expect(abd.blood).toBe(3);
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
  });
});

// ===========================================================================
// 4. 4.171 Anxo Vilela (G6) (201740)
// ===========================================================================
describe("Anxo Vilela (G6) (201740)", () => {
  function strikeDamageWith(edge: SeatId | null, actorId: "V1" | "V2", loseEdgeBeforeStrike = false): number {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201740);
    if (actorId === "V2") {
      seatOf(state, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 4, capacity: 4 }));
    }
    state.edge = edge;
    const foe = find(state, "M");
    foe.blood = 5;
    const engine = new VtesEngine(state, testRegistry);
    goToMinion(engine);
    engine.choose(`bleed:${actorId}`);
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.chooseStrike");
    if (loseEdgeBeforeStrike) state.edge = null;
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    finishAction(engine, state);
    return 5 - foe.blood;
  }

  it("deals 2 hand-strike damage with the Edge, 1 without/opponent's Edge, 1 for another vampire, and updates live", () => {
    expect(strikeDamageWith("Alice", "V1")).toBe(2);
    expect(strikeDamageWith(null, "V1")).toBe(1);
    expect(strikeDamageWith("Bob", "V1")).toBe(1);
    expect(strikeDamageWith("Alice", "V2")).toBe(1);
    expect(strikeDamageWith("Alice", "V1", true)).toBe(1);
  });
});

// ===========================================================================
// 5. 4.172 Ashur-uballit, Son of the Abyss (G6) (201741)
// ===========================================================================
describe("Ashur-uballit, Son of the Abyss (G6) (201741)", () => {
  function playRecruitOrEmploy(opts: {
    cardName: string;
    seat?: SeatId;
    ashur?: "none" | "ready" | "locked" | "torpor" | "torporPending" | "stolenByBob";
    actorClan?: string;
    separateActor?: boolean;
  }): { life: number; capacity: number } {
    const state = threeSeatGame();
    const who = opts.seat ?? "Alice";
    const ash = makeMinion("ASH", "Alice", { capacity: 10, blood: 5 });
    if (opts.ashur !== "none") {
      asVampire(ash, 201741);
      if (opts.ashur === "locked") ash.locked = true;
      if (opts.ashur === "torpor") ash.inTorpor = true;
      if (opts.ashur === "torporPending") ash.torporPending = { other: null, by: null, rushBy: null };
      seatOf(state, "Alice").minions.push(ash);
    }
    const actor = opts.separateActor || who !== "Alice"
      ? (who === "Bob" ? find(state, "M") : makeMinion("ACT", who, { blood: 6, capacity: 6 }))
      : (opts.ashur === "none" ? find(state, "V1") : ash);
    if (!seatOf(state, who).minions.includes(actor)) seatOf(state, who).minions.push(actor);
    actor.blood = 6;
    actor.capacity = 10;
    actor.clan = opts.actorClan ?? "Hecata";
    actor.sect = "sabbat";
    actor.path = "Death and the Soul";
    actor.disciplines = { ani: "superior", obf: "superior", obl: "superior", pot: "superior", tha: "superior" };
    seatOf(state, who).hand = [{ id: "card1", name: opts.cardName }];
    const engine = new VtesEngine(state, testRegistry);
    if (opts.ashur === "stolenByBob") engine.changeMinionControl("ASH", "Bob");

    advance(engine, (d) => d.seat === who && d.window === "turn.minion");
    choosePrefix(engine, `play:${opts.cardName}:`);
    finishAction(engine, state);

    const ally = seatOf(state, who).minions.find((m) => m.id === "card1");
    if (ally) return { life: ally.blood, capacity: ally.capacity };
    const ret = actor.attached.find((p) => p.card.id === "card1");
    if (ret && ret.life !== undefined) return { life: ret.life, capacity: ret.life };
    throw new Error(`${opts.cardName} never entered play`);
  }

  it("cardinal title gives 3 votes and +1 bleed burns 2 pool vs 1", () => {
    const state = threeSeatGame();
    const ash = asVampire(find(state, "V1"), 201741);
    const bobPool = seatOf(state, "Bob").pool;
    expect(prospectiveBleed(state, ash, "Bob")).toBe(2);
    seatOf(state, "Alice").hand = [{ id: "krc", name: "Kine Resources Contested" }];
    const e = new VtesEngine(state, testRegistry);
    goToMinion(e);
    e.choose("bleed:V1");
    finishAction(e, state);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);

    ash.locked = false;
    goToMinion(e);
    choosePrefix(e, "play:Kine Resources Contested:basic:V1");
    const dp = advance(e, (d) => d.window === "referendum.polling" && d.seat === "Alice");
    expect(dp.options.find((o) => o.id === "vote:V1:for")?.label).toMatch(/3 votes/i);
  });

  it("gives +1 starting life to recruited zombie allies (ready unlocked, locked, or recruited by another minion)", () => {
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", ashur: "none" })).toEqual({ life: 1, capacity: 1 });
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", ashur: "ready" })).toEqual({ life: 2, capacity: 2 });
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", ashur: "locked", separateActor: true })).toEqual({ life: 2, capacity: 2 });
    expect(playRecruitOrEmploy({ cardName: "Gravebound Drone", ashur: "none" })).toEqual({ life: 2, capacity: 2 });
    expect(playRecruitOrEmploy({ cardName: "Gravebound Drone", ashur: "ready", separateActor: true })).toEqual({ life: 3, capacity: 3 });
  });

  it("gives +1 starting life to employed zombie retainers (Zombie 102210)", () => {
    expect(playRecruitOrEmploy({ cardName: "Zombie", ashur: "none", actorClan: "Giovanni" }).life).toBe(2);
    expect(playRecruitOrEmploy({ cardName: "Zombie", ashur: "ready", actorClan: "Giovanni", separateActor: true }).life).toBe(3);
  });

  it("gives no bonus to non-zombie allies or retainers, while in torpor/torporPending, to opponents, or when not recruited", () => {
    // Non-zombie ally (wraith) & non-zombie retainer (mortal/animal).
    expect(playRecruitOrEmploy({ cardName: "Fiorella, Empty One", ashur: "ready" }).life).toBe(1);
    expect(playRecruitOrEmploy({ cardName: "Resplendent Protector", ashur: "ready", actorClan: "Toreador", separateActor: true }).life).toBe(1);
    expect(playRecruitOrEmploy({ cardName: "Raven Spy", ashur: "ready", separateActor: true }).life).toBe(1);

    // Torpor & torporPending.
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", ashur: "torpor", separateActor: true }).life).toBe(1);
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", ashur: "torporPending", separateActor: true }).life).toBe(1);

    // Opponent recruits while Alice controls Ashur-uballit.
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", seat: "Bob", ashur: "ready" }).life).toBe(1);

    // Control transfer: Bob steals Ashur-uballit -> Bob gets +1, Alice gets +0.
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", seat: "Bob", ashur: "stolenByBob" }).life).toBe(2);
    expect(playRecruitOrEmploy({ cardName: "Bone Shambler", seat: "Alice", ashur: "stolenByBob", separateActor: true }).life).toBe(1);

    // Not recruited (returnAllyFromAshHeap / putAllyFromZone).
    const state = threeSeatGame();
    asVampire(find(state, "V1"), 201741);
    seatOf(state, "Alice").ashHeap = [{ id: "z1", name: "Bone Shambler" }];
    seatOf(state, "Alice").library = [{ id: "z2", name: "Bone Shambler" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.returnAllyFromAshHeap("Alice", "z1");
    engine.putAllyFromZone({ seat: "Alice", cardId: "z2", zone: "library" });
    expect(find(state, "z1").blood).toBe(1);
    expect(find(state, "z2").blood).toBe(1);
  });
});

// ===========================================================================
// 6. 4.181 Eulogio Sánchez de los Reyes (G6) (201750)
// ===========================================================================
describe("Eulogio Sánchez de los Reyes (G6) (201750)", () => {
  function eulogioGame(libIds: string[], blood = 4) {
    const state = threeSeatGame();
    const eul = asVampire(find(state, "V1"), 201750);
    eul.blood = blood;
    seatOf(state, "Alice").library = libIds.map((id) => ({ id, name: "Aire of Elation" }));
    return { state, eul, engine: new VtesEngine(state, testRegistry) };
  }

  it("reorders all top 5 cards privately without shuffling, unlocks Eulogio, costs 1 blood, and is NRA", () => {
    const { state, eul, engine } = eulogioGame(["a", "b", "c", "d", "e", "f"], 4);
    goToMinion(engine);
    const actId = optionIds(engine).find((o) => o.startsWith("act:Eulogio Sánchez de los Reyes (G6):V1:granted:"))!;
    expect(actId).toBeDefined();
    engine.choose(actId);
    expect(eul.locked).toBe(true);
    const af = actionFrame(state);
    expect(af.directed).toBe(false);
    expect(currentStealth(state, af.actionId)).toBe(1);

    // 0 intercept fails because inherent stealth is 1.
    passToBlock(engine, "M");

    // Pick desired order ["e", "c", "a", "d"] (remaining "b" falls into pos 4, "f" untouched at pos 5).
    const order = ["e", "c", "a", "d"];
    for (const pick of order) {
      const dp = advance(engine, (d) => d.window === "choice" && d.options.some((o) => o.id.endsWith(`:${pick}`)));
      expect(dp.options.some((o) => o.id.endsWith(":f"))).toBe(false);
      choosePrefix(engine, `choice:Eulogio Sánchez de los Reyes (G6):V1:reorderTop:${pick}`);
    }
    finishAction(engine, state);
    expect(seatOf(state, "Alice").library.map((c) => c.id)).toEqual(["e", "c", "a", "d", "b", "f"]);
    expect(eul.blood).toBe(3);
    expect(eul.locked).toBe(false);
    const moved = state.eventLog.filter((e) => e.type === "LibraryCardMoved");
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.every((e) => !("name" in e))).toBe(true);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(false);

    // NRA (p. 20): cannot perform his granted action again this turn, though he can bleed.
    goToMinion(engine);
    expect(optionIds(engine).some((o) => o.startsWith("act:Eulogio"))).toBe(false);
    expect(optionIds(engine)).toContain("bleed:V1");
  });

  it("blocked at 1 intercept: pays no blood, stays locked, library unchanged", () => {
    const { state, eul, engine } = eulogioGame(["a", "b", "c", "d", "e", "f"], 3);
    attachIntercept(find(state, "M"), "krcg", 1);
    goToMinion(engine);
    choosePrefix(engine, "act:Eulogio");
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.beforeRange");
    expect(eul.blood).toBe(3);
    expect(eul.locked).toBe(true);
    expect(seatOf(state, "Alice").library.map((c) => c.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("cannot announce at 0 blood, works on 3-card and 1-card libraries", () => {
    const zero = eulogioGame(["a", "b", "c"], 0);
    zero.eul.locked = false;
    goToMinion(zero.engine);
    expect(optionIds(zero.engine).some((o) => o.startsWith("act:Eulogio"))).toBe(false);

    const oneBlood = eulogioGame(["a", "b", "c"], 1);
    goToMinion(oneBlood.engine);
    choosePrefix(oneBlood.engine, "act:Eulogio");
    for (const pick of ["c", "b"]) {
      advance(oneBlood.engine, (d) => d.window === "choice");
      choosePrefix(oneBlood.engine, `choice:Eulogio Sánchez de los Reyes (G6):V1:reorderTop:${pick}`);
    }
    finishAction(oneBlood.engine, oneBlood.state);
    expect(oneBlood.state.seats[0]!.library.map((c) => c.id)).toEqual(["c", "b", "a"]);
    expect(oneBlood.eul.blood).toBe(0);
    expect(oneBlood.eul.locked).toBe(false);

    const oneCard = eulogioGame(["only"], 2);
    goToMinion(oneCard.engine);
    choosePrefix(oneCard.engine, "act:Eulogio");
    finishAction(oneCard.engine, oneCard.state);
    expect(oneCard.state.seats[0]!.library.map((c) => c.id)).toEqual(["only"]);
    expect(oneCard.eul.blood).toBe(1);
    expect(oneCard.eul.locked).toBe(false);
  });

  it("RTR 20011007 / ANK 20210124: fizzles without unlocking or reordering if Eulogio cannot pay the 1 blood cost at resolution", () => {
    const { state, eul, engine } = eulogioGame(["a", "b", "c", "d", "e"], 1);
    // Art's Traumatic Essence burns 1 blood on action announcement, leaving 0 at resolution.
    eul.attached.push(permEntry("ate", "Art's Traumatic Essence", "Bob", {
      statics: { burnBloodOrLifeOnAction: 1 },
      tags: ["Art's Traumatic Essence"],
    }));
    goToMinion(engine);
    choosePrefix(engine, "act:Eulogio");
    expect(eul.blood).toBe(0);
    finishAction(engine, state);
    expect(eul.blood).toBe(0);
    expect(eul.locked).toBe(true);
    expect(seatOf(state, "Alice").library.map((c) => c.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(false);
  });

  it("LSJ 20030512 / LSJ 20060620: legal with an empty library — pays 1 blood and unlocks without hanging", () => {
    const { state, eul, engine } = eulogioGame([], 2);
    goToMinion(engine);
    choosePrefix(engine, "act:Eulogio");
    finishAction(engine, state);
    expect(seatOf(state, "Alice").library).toEqual([]);
    expect(eul.blood).toBe(1);
    expect(eul.locked).toBe(false);
  });

  it("is restricted to Eulogio himself and follows control transfer", () => {
    const { state, eul, engine } = eulogioGame(["a", "b"], 3);
    seatOf(state, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 3, capacity: 5 }));
    goToMinion(engine);
    expect(optionIds(engine).some((o) => o.startsWith("act:Eulogio") && o.includes(":V2:"))).toBe(false);
    expect(optionIds(engine).some((o) => o.startsWith("act:Eulogio") && o.includes(":V1:"))).toBe(true);

    engine.changeMinionControl("V1", "Bob");
    expect(optionIds(engine).some((o) => o.startsWith("act:Eulogio"))).toBe(false);
    seatOf(state, "Bob").library = [{ id: "x", name: "Aire of Elation" }, { id: "y", name: "Aire of Elation" }];
    advance(engine, (d) => d.seat === "Bob" && d.window === "turn.minion");
    choosePrefix(engine, "act:Eulogio");
    advance(engine, (d) => d.window === "choice");
    choosePrefix(engine, "choice:Eulogio Sánchez de los Reyes (G6):V1:reorderTop:y");
    finishAction(engine, state);
    expect(seatOf(state, "Bob").library.map((c) => c.id)).toEqual(["y", "x"]);
    expect(eul.blood).toBe(2);
    expect(eul.locked).toBe(false);
  });
});

// ===========================================================================
// 7. 4.183 Frau Schädel (G6) (201752)
// ===========================================================================
describe("Frau Schädel (G6) (201752)", () => {
  it("gets +1 stealth on recruit ally (2 total: 1 intercept fails, 2 blocks) and employ retainer", () => {
    // Recruit ally: 1 inherent + 1 Frau Schädel = 2 stealth.
    const rFail = threeSeatGame();
    const v1 = asVampire(find(rFail, "V1"), 201752);
    v1.clan = "Hecata";
    seatOf(rFail, "Alice").hand = [{ id: "bs", name: "Bone Shambler" }];
    attachIntercept(find(rFail, "M"), "krcg", 1);
    const e1 = new VtesEngine(rFail, testRegistry);
    goToMinion(e1);
    choosePrefix(e1, "play:Bone Shambler:basic:V1");
    settlePlay(e1, rFail);
    expect(currentStealth(rFail, actionFrame(rFail).actionId)).toBe(2);
    passToBlock(e1, "M");
    finishAction(e1, rFail);
    expect(find(rFail, "bs").kind).toBe("ally");

    // 2 intercept blocks recruit.
    const rBlock = threeSeatGame();
    const v2 = asVampire(find(rBlock, "V1"), 201752);
    v2.clan = "Hecata";
    seatOf(rBlock, "Alice").hand = [{ id: "bs", name: "Bone Shambler" }];
    attachIntercept(find(rBlock, "M"), "krcg", 2);
    const e2 = new VtesEngine(rBlock, testRegistry);
    goToMinion(e2);
    choosePrefix(e2, "play:Bone Shambler:basic:V1");
    settlePlay(e2, rBlock);
    passToBlock(e2, "M");
    advance(e2, (d) => d.window === "combat.beforeRange");
    expect(seatOf(rBlock, "Alice").minions.some((m) => m.id === "bs")).toBe(false);

    // Employ retainer: 1 inherent + 1 Frau Schädel = 2 stealth.
    const emp = threeSeatGame();
    const v3 = asVampire(find(emp, "V1"), 201752);
    v3.clan = "Giovanni";
    seatOf(emp, "Alice").hand = [{ id: "z", name: "Zombie" }];
    const e3 = new VtesEngine(emp, testRegistry);
    goToMinion(e3);
    choosePrefix(e3, "play:Zombie:basic:V1");
    settlePlay(e3, emp);
    expect(currentStealth(emp, actionFrame(emp).actionId)).toBe(2);
  });

  it("TOM 19960130 / LSJ 20091207: +1 stealth during employ action card (Biothaumaturgic Experiment [tha]), not on [THA] attachSelf", () => {
    const basic = threeSeatGame();
    asVampire(find(basic, "V1"), 201752);
    seatOf(basic, "Alice").hand = [
      { id: "bio", name: "Biothaumaturgic Experiment" },
      { id: "rs", name: "Raven Spy" },
    ];
    const e1 = new VtesEngine(basic, testRegistry);
    goToMinion(e1);
    choosePrefix(e1, "play:Biothaumaturgic Experiment:basic:V1");
    settlePlay(e1, basic);
    expect(currentStealth(basic, actionFrame(basic).actionId)).toBe(2);

    const sup = threeSeatGame();
    asVampire(find(sup, "V1"), 201752);
    seatOf(sup, "Alice").hand = [
      { id: "bio", name: "Biothaumaturgic Experiment" },
      { id: "rs", name: "Raven Spy" },
    ];
    const e2 = new VtesEngine(sup, testRegistry);
    goToMinion(e2);
    choosePrefix(e2, "play:Biothaumaturgic Experiment:superior:V1");
    settlePlay(e2, sup);
    expect(currentStealth(sup, actionFrame(sup).actionId)).toBe(1);
  });

  it("gives no bonus on bleed, hunt, equip, political action, or when another vampire recruits/employs", () => {
    // Bleed -> 0.
    const bleed = threeSeatGame();
    asVampire(find(bleed, "V1"), 201752);
    const e1 = new VtesEngine(bleed, testRegistry);
    goToMinion(e1);
    e1.choose("bleed:V1");
    expect(currentStealth(bleed, actionFrame(bleed).actionId)).toBe(0);

    // Hunt -> 1.
    const hunt = threeSeatGame();
    asVampire(find(hunt, "V1"), 201752).blood = 2;
    const e2 = new VtesEngine(hunt, testRegistry);
    goToMinion(e2);
    e2.choose("hunt:V1");
    expect(currentStealth(hunt, actionFrame(hunt).actionId)).toBe(1);

    // Equip -> 1.
    const equip = threeSeatGame();
    asVampire(find(equip, "V1"), 201752);
    seatOf(equip, "Alice").hand = [{ id: "lj", name: "Leather Jacket" }];
    const e3 = new VtesEngine(equip, testRegistry);
    goToMinion(e3);
    choosePrefix(e3, "play:Leather Jacket:basic:V1");
    settlePlay(e3, equip);
    expect(currentStealth(equip, actionFrame(equip).actionId)).toBe(1);

    // Political -> 1.
    const pol = threeSeatGame();
    asVampire(find(pol, "V1"), 201752);
    seatOf(pol, "Alice").hand = [{ id: "krc", name: "Kine Resources Contested" }];
    const e4 = new VtesEngine(pol, testRegistry);
    goToMinion(e4);
    choosePrefix(e4, "play:Kine Resources Contested:basic:V1");
    settlePlay(e4, pol);
    expect(currentStealth(pol, actionFrame(pol).actionId)).toBe(1);

    // Another vampire recruiting -> 1, not 2.
    const other = threeSeatGame();
    asVampire(find(other, "V1"), 201752);
    seatOf(other, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 5, capacity: 5, clan: "Hecata", disciplines: { obl: "basic" } }));
    seatOf(other, "Alice").hand = [{ id: "bs", name: "Bone Shambler" }];
    const e5 = new VtesEngine(other, testRegistry);
    goToMinion(e5);
    choosePrefix(e5, "play:Bone Shambler:basic:V2");
    settlePlay(e5, other);
    expect(currentStealth(other, actionFrame(other).actionId)).toBe(1);
  });
});

// ===========================================================================
// 8. 4.188 Huldu, The Desecrator (G6) (201757)
// ===========================================================================
describe("Huldu, The Desecrator (G6) (201757)", () => {
  function setupCombat(opts: { locked?: boolean; inTorpor?: boolean; blood?: number; ally?: boolean } = {}) {
    const state = threeSeatGame();
    const huldu = makeMinion("H", "Alice");
    asVampire(huldu, 201757);
    huldu.blood = opts.blood ?? 4;
    huldu.locked = opts.locked ?? false;
    huldu.inTorpor = opts.inTorpor ?? false;
    seatOf(state, "Alice").minions.push(huldu);

    const actor = find(state, "V1");
    if (opts.ally) Object.assign(actor, makeAlly("V1", "Alice", 6));
    actor.blood = 6;
    actor.strength = 0;

    const foe = find(state, "M");
    foe.strength = 3;
    foe.blood = 6;

    const engine = new VtesEngine(state, testRegistry);
    goToMinion(engine);
    engine.choose("bleed:V1");
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.chooseStrike");
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    expect(engine.decision()?.window).toBe("combat.damageResolution");
    return { state, engine, huldu, actor, foe, cf: combatFrame(state) };
  }

  it("bleeds for 2 pool (+1 bleed vs 1 for a plain vampire)", () => {
    const s1 = threeSeatGame();
    asVampire(find(s1, "V1"), 201757);
    const bob1 = seatOf(s1, "Bob").pool;
    const e1 = new VtesEngine(s1, testRegistry);
    goToMinion(e1);
    e1.choose("bleed:V1");
    finishAction(e1, s1);
    expect(seatOf(s1, "Bob").pool).toBe(bob1 - 2);

    const s2 = threeSeatGame();
    const bob2 = seatOf(s2, "Bob").pool;
    const e2 = new VtesEngine(s2, testRegistry);
    goToMinion(e2);
    e2.choose("bleed:V1");
    finishAction(e2, s2);
    expect(seatOf(s2, "Bob").pool).toBe(bob2 - 1);
  });

  it("prevents 1 strike, environmental, or aggravated damage to another controlled vampire/ally once per combat, and resets next combat", () => {
    // Locked Huldu prevents environmental damage (fromStrike: false) + aggravated.
    const env = setupCombat({ locked: true });
    const id = `ability:Huldu, The Desecrator (G6):H:preventOther`;
    env.cf.pendingDamage[0]!.fromStrike = false;
    env.cf.pendingDamage[0]!.aggravated = true;
    expect(optionIds(env.engine)).toContain(id);
    env.engine.choose(id);
    expect(env.huldu.blood).toBe(3);
    expect(env.cf.pendingDamage[0]!.amount).toBe(2);
    expect(optionIds(env.engine)).not.toContain(id);
    finishAction(env.engine, env.state);
    expect(env.actor.inTorpor).toBe(true);

    // Second combat in a later action (non-aggravated): limit resets and Huldu can prevent again!
    const two = setupCombat({ locked: true });
    expect(optionIds(two.engine)).toContain(id);
    two.engine.choose(id);
    expect(two.huldu.blood).toBe(3);
    expect(two.cf.pendingDamage[0]!.amount).toBe(2);
    expect(optionIds(two.engine)).not.toContain(id);
    finishAction(two.engine, two.state);
    two.actor.locked = false;
    two.foe.locked = false;
    two.actor.blood = 4; // < capacity (5), so hunt:V1 is legal
    two.foe.blood = 6;
    attachIntercept(two.foe, "krcg2", 1); // hunt has +1 inherent stealth
    goToMinion(two.engine);
    two.engine.choose("hunt:V1");
    passToBlock(two.engine, "M");
    advance(two.engine, (d) => d.window === "combat.chooseStrike");
    runTrace(two.engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    expect(optionIds(two.engine)).toContain(id);
    two.engine.choose(id);
    expect(two.huldu.blood).toBe(2);
    expect(combatFrame(two.state).pendingDamage[0]!.amount).toBe(2);

    // Ally combatant.
    const ally = setupCombat({ ally: true });
    expect(optionIds(ally.engine)).toContain(id);
    ally.engine.choose(id);
    expect(ally.cf.pendingDamage[0]!.amount).toBe(2);
    expect(ally.huldu.blood).toBe(3);
  });

  it("rejects torpor, torporPending, 0 blood, self, opponent, bystander, unpreventable, preventOnlyBy, and retainer packets", () => {
    const id = `ability:Huldu, The Desecrator (G6):H:preventOther`;

    const torp = setupCombat({ inTorpor: true });
    expect(optionIds(torp.engine)).not.toContain(id);
    torp.huldu.inTorpor = false;
    expect(optionIds(torp.engine)).toContain(id);

    const tp = setupCombat();
    tp.huldu.torporPending = { other: null, by: null, rushBy: null };
    expect(optionIds(tp.engine)).not.toContain(id);

    const zero = setupCombat({ blood: 0, locked: true });
    expect(optionIds(zero.engine)).not.toContain(id);

    // Unpreventable (fresh combat: settle resolves unpreventable damage directly without offering prevention).
    const unprev = setupCombat();
    const beforeUnprev = unprev.actor.blood;
    unprev.cf.pendingDamage[0]!.unpreventable = true;
    expect(optionIds(unprev.engine), "unpreventable").not.toContain(id);
    expect(unprev.actor.blood).toBe(beforeUnprev - 3);

    const filters = setupCombat();
    const pd = filters.cf.pendingDamage[0]!;
    expect(optionIds(filters.engine), "initial").toContain(id);
    // preventOnlyBy (Fortitude-only).
    pd.preventOnlyBy = ["for"];
    expect(optionIds(filters.engine), "preventOnlyBy").not.toContain(id);
    delete pd.preventOnlyBy;
    expect(optionIds(filters.engine), "after preventOnlyBy").toContain(id);
    // Retainer-targeted damage (Target Retainer).
    filters.actor.attached.push(permEntry("ret1", "Raven Spy", "Alice", { life: 2, tags: ["animal"] }));
    pd.retainer = "ret1";
    expect(optionIds(filters.engine), "retainer").not.toContain(id);
    delete pd.retainer;
    expect(optionIds(filters.engine), "after retainer").toContain(id);
    // Self.
    pd.minion = filters.huldu.id;
    expect(optionIds(filters.engine), "self").not.toContain(id);
    // Opponent.
    pd.minion = filters.foe.id;
    expect(optionIds(filters.engine), "opponent").not.toContain(id);
    // Bystander.
    const by = makeMinion("BY", "Alice");
    seatOf(filters.state, "Alice").minions.push(by);
    pd.minion = by.id;
    expect(optionIds(filters.engine), "bystander").not.toContain(id);
    // Positive control restored.
    pd.minion = filters.actor.id;
    expect(optionIds(filters.engine), "restored").toContain(id);
  });

  it("follows control transfer: stolen Huldu protects Bob's minion and not Alice's", () => {
    const state = threeSeatGame();
    const huldu = makeMinion("H", "Alice");
    asVampire(huldu, 201757);
    huldu.blood = 4;
    seatOf(state, "Alice").minions.push(huldu);
    find(state, "V1").blood = 6;
    find(state, "V1").strength = 3;
    find(state, "M").blood = 6;
    find(state, "M").strength = 3;
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("H", "Bob");

    goToMinion(engine);
    engine.choose("bleed:V1");
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.chooseStrike");
    runTrace(engine, [["Alice", "strike:hand"], ["Bob", "strike:hand"]]);
    const id = `ability:Huldu, The Desecrator (G6):H:preventOther`;
    // Alice's V1 packet first -> stolen Huldu does NOT protect Alice.
    expect(engine.decision()?.seat).toBe("Alice");
    expect(optionIds(engine)).not.toContain(id);
    engine.choose("pass");
    // Bob's M packet next -> stolen Huldu DOES protect Bob!
    const dp = advance(engine, (d) => d.seat === "Bob" && d.window === "combat.damageResolution");
    expect(dp.options.map((o) => o.id)).toContain(id);
    engine.choose(id);
    expect(huldu.blood).toBe(3);
  });
});
