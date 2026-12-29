/**
 * Verification wave 232 — priority retainers, modifiers, and combat cards.
 * Every ruling printed by rules:lookup is either named on a test below or
 * explicitly marked not applicable with the reason and rulebook timing.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((candidate) => candidate.id === id);
  if (!minion) throw new Error(`missing minion ${id}`);
  return minion;
}
function seatOf(state: GameState, id: string): GameState["seats"][number] {
  const seat = state.seats.find((candidate) => candidate.id === id);
  if (!seat) throw new Error(`missing seat ${id}`);
  return seat;
}
function combat(state: GameState): CombatFrame | undefined {
  const frame = state.frames.find((candidate) => candidate.kind === "combat");
  return frame?.kind === "combat" ? frame : undefined;
}
function action(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  if (frame?.kind !== "action") throw new Error("missing action");
  return frame;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((option) => option.id === "pass") ??
    dp.options.find((option) => option.id === "strike:hand") ??
    dp.options.find((option) => option.id === "press:end") ?? dp.options[0]!;
  engine.choose(pick.id);
}
function settleCard(engine: VtesEngine): void {
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}
function play(engine: VtesEngine, prefix: string): string {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  expect(option, `missing ${prefix}; offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  settleCard(engine);
  return option!;
}
function walkTo(engine: VtesEngine, prefix: string, limit = 100): boolean {
  for (let i = 0; i < limit; i++) {
    if (!engine.decision()) return false;
    if (ids(engine).some((id) => id.startsWith(prefix))) return true;
    passive(engine);
  }
  return false;
}
function drive(engine: VtesEngine, state: GameState, choose?: (dp: ReturnType<VtesEngine["decision"]>) => string | undefined): void {
  for (let i = 0; i < 180 && combat(state) && engine.decision(); i++) {
    const dp = engine.decision()!;
    const wanted = choose?.(dp);
    if (wanted) engine.choose(wanted);
    else passive(engine);
  }
}
function attach(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const handler = testRegistry[name];
  if (!handler) throw new Error(`missing handler ${name}`);
  const made = handler.permanentEntry?.("basic");
  const entry: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: { ...(made?.statics ?? handler.permanentStatics ?? {}) },
    tags: [...(made?.tags ?? handler.permanentTags ?? [])],
    ...(made?.life !== undefined ? { life: made.life } : {}),
  };
  find(state, minion).attached.push(entry);
  return entry;
}
type FightOptions = {
  alice?: string[]; bob?: string[];
  v1?: Partial<MinionState>; m?: Partial<MinionState>;
};
function fight(options: FightOptions = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8, strength: 1 }, options.v1);
  Object.assign(find(state, "M"), { blood: 8, capacity: 8, strength: 1 }, options.m);
  seatOf(state, "Alice").hand.push(...(options.alice ?? []).map((name, i) => ({ id: `a${i}`, name })));
  seatOf(state, "Bob").hand.push(...(options.bob ?? []).map((name, i) => ({ id: `b${i}`, name })));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  expect(combat(state)).toBeDefined();
  return { state, engine };
}
function environmentalHits(state: GameState, minion: string) {
  return state.eventLog.filter((event) => event.type === "DamageInflicted" && event.minion === minion && event.source === null);
}

// ---------------------------------------------------------------------------
// Crypt's Sons (100476)

function blockedSons(extra: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "anarch", blood: 8, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  attach(state, "V1", "cs", "Crypt's Sons");
  extra(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  return { state, engine };
}

describe("Crypt's Sons (100476)", () => {
  it("prints a unique 3-life mortal retainer, costs 1 pool, and requires an Anarch", () => {
    const handler = testRegistry["Crypt's Sons"]!;
    expect(handler.isUnique).toBe(true);
    const made = handler.permanentEntry!("basic");
    expect(made.life).toBe(3);
    expect(made.tags).toContain("mortal");
    expect(made.statics.combatRoundDamage).toEqual({ amount: 1, ranged: true });
    const state = threeSeatGame();
    seatOf(state, "Alice").hand.push({ id: "cs", name: "Crypt's Sons" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("play:Crypt's Sons"))).toBe(false);
    find(state, "V1").sect = "anarch";
    const option = ids(engine).find((id) => id.startsWith("play:Crypt's Sons"));
    expect(option).toBeDefined();
    play(engine, option!);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) passive(engine);
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(find(state, "V1").attached.find((entry) => entry.card.id === "cs")?.life).toBe(3);
  });

  it("LSJ 20080611: canceling combat still locks the blocker and burns exactly 1 life", () => {
    const { state, engine } = blockedSons();
    expect(walkTo(engine, "ability:Crypt's Sons:cs:breakblock")).toBe(true);
    play(engine, "ability:Crypt's Sons:cs:breakblock");
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "V1").attached.find((entry) => entry.card.id === "cs")?.life).toBe(2);
    expect(combat(state)).toBeUndefined();
    for (let i = 0; i < 8 && action(state).step !== "A"; i++) passive(engine);
    expect(action(state).step).toBe("A");
  });

  it("ANK 20210131: Obedience cannot respond to the canceled combat (positive control without Sons)", () => {
    const { state, engine } = blockedSons((s) => {
      Object.assign(find(s, "M"), { disciplines: { dom: "basic" } });
      seatOf(s, "Bob").hand.push({ id: "ob", name: "Obedience" });
    });
    play(engine, "ability:Crypt's Sons:cs:breakblock");
    const seen: string[] = [];
    for (let i = 0; i < 35 && state.frames.some((frame) => frame.kind === "action"); i++) {
      seen.push(...ids(engine));
      passive(engine);
    }
    expect(seen.some((id) => id.startsWith("play:Obedience"))).toBe(false);

    const control = threeSeatGame();
    Object.assign(find(control, "V1"), { capacity: 5 });
    Object.assign(find(control, "M"), { capacity: 8, disciplines: { dom: "basic" } });
    seatOf(control, "Bob").hand.push({ id: "ob", name: "Obedience" });
    const ce = new VtesEngine(control, testRegistry);
    runTrace(ce, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"],
    ]);
    expect(ids(ce).some((id) => id.startsWith("play:Obedience"))).toBe(true);
  });

  it("RTR 19941109: a modifier played before the block remains in effect after continuing", () => {
    const { state, engine } = blockedSons((s) => {
      Object.assign(find(s, "V1"), { bleedAmount: 4, disciplines: { dom: "basic" } });
      seatOf(s, "Alice").hand.push({ id: "c1", name: "Conditioning" });
    });
    // Replay the announcement with the modifier before the block. The helper
    // is already at the block attempt, so establish the same legal state from
    // a fresh game instead of rewinding the event log.
    const fresh = threeSeatGame();
    Object.assign(find(fresh, "V1"), { sect: "anarch", bleedAmount: 4, disciplines: { dom: "basic" }, blood: 8 });
    attach(fresh, "V1", "cs", "Crypt's Sons");
    seatOf(fresh, "Alice").hand.push({ id: "c1", name: "Conditioning" });
    const fe = new VtesEngine(fresh, testRegistry);
    runTrace(fe, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Conditioning:basic:V1:c1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    play(fe, "ability:Crypt's Sons:cs:breakblock");
    expect(currentBleed(fresh, action(fresh))).toBe(6);
    expect(state.frames.some((frame) => frame.kind === "action")).toBe(true);
  });

  it("ANK 20190116: a Methuselah who declined gets no new block opportunity", () => {
    const { state, engine } = blockedSons();
    const af = action(state);
    af.declinedBlocks = ["Carol"];
    play(engine, "ability:Crypt's Sons:cs:breakblock");
    for (let i = 0; i < 25 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      expect(dp.seat === "Carol" && dp.options.some((option) => option.id.startsWith("block:"))).toBe(false);
      passive(engine);
    }
    expect(af.declinedBlocks).toContain("Carol");
  });

  it("LSJ 20070808-1: an ordinary action card is back in limbo after the continuation", () => {
    // The ruling moves the card from the ash heap back to limbo, so after
    // continuing it is in neither the ash heap nor out of the action. The
    // case where the card is NOT in the ash heap (Reinforcements,
    // Massassi's Honor) is queued in hard-cases.md: those cards are stubs.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { cel: "basic" }, blood: 8 });
    find(state, "W").locked = true;
    attach(state, "V1", "cs", "Crypt's Sons");
    seatOf(state, "Alice").hand.push({ id: "mm", name: "Make the Misere" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Make the Misere:basic:V1:W:mm"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect((seatOf(state, "Alice").ashHeap ?? []).some((card) => card.id === "mm")).toBe(false);
    play(engine, "ability:Crypt's Sons:cs:breakblock");
    expect((seatOf(state, "Alice").ashHeap ?? []).some((card) => card.id === "mm")).toBe(false);
    expect(combat(state)).toBeUndefined();
    expect(action(state).step).not.toBe("blocked");
  });

  it("RTR 19941109: the retainer strikes only once per round, not for the employer's additional strikes", () => {
    const { state, engine } = fight({
      alice: ["Blur"], v1: { sect: "anarch", disciplines: { cel: "basic" } },
    });
    attach(state, "V1", "cs", "Crypt's Sons");
    expect(walkTo(engine, "play:Blur:basic")).toBe(true);
    play(engine, "play:Blur:basic");
    drive(engine, state);
    expect(state.eventLog.filter((event) => event.type === "StrikeChosen" && event.minion === "V1").length).toBe(2);
    expect(environmentalHits(state, "M")).toHaveLength(1);
  });

  function dodgeScenario(withSons: boolean) {
    const game = fight({ alice: withSons ? [] : [], bob: ["Dodge"] });
    if (withSons) attach(game.state, "V1", "cs", "Crypt's Sons");
    let dodged = false;
    drive(game.engine, game.state, (dp) => {
      const dodge = dp?.options.find((option) => option.id.startsWith("play:Dodge"));
      if (dodge) { dodged = true; return dodge.id; }
      return undefined;
    });
    expect(dodged).toBe(true);
    return environmentalHits(game.state, "M").length;
  }
  for (const ruling of ["RTR 19941109", "TOM 19951216"]) {
    it(`${ruling}: retainer damage lands through a dodge (ordinary control has none)`, () => {
      expect(dodgeScenario(true)).toBe(1);
      expect(dodgeScenario(false)).toBe(0);
    });
  }

  it("PIB 20140324: strike combat ends prevents normal-resolution retainer damage", () => {
    const ended = fight({ bob: ["Majesty"], m: { disciplines: { pre: "superior" } } });
    attach(ended.state, "V1", "cs", "Crypt's Sons");
    drive(ended.engine, ended.state, (dp) => dp?.options.find((option) => option.id.startsWith("play:Majesty:superior"))?.id);
    expect(combat(ended.state)).toBeUndefined();
    expect(environmentalHits(ended.state, "M")).toHaveLength(0);
    const control = fight();
    attach(control.state, "V1", "cs", "Crypt's Sons");
    drive(control.engine, control.state);
    expect(environmentalHits(control.state, "M")).toHaveLength(1);
  });

  it("ANK 20200422: first-strike torpor ends combat before the retainer's normal damage", () => {
    const first = fight({ alice: ["Quick Jab"], m: { blood: 0 } });
    attach(first.state, "V1", "cs", "Crypt's Sons");
    drive(first.engine, first.state, (dp) => dp?.options.find((option) => option.id.startsWith("play:Quick Jab"))?.id);
    expect(find(first.state, "M").inTorpor).toBe(true);
    expect(environmentalHits(first.state, "M")).toHaveLength(0);
    const control = fight();
    attach(control.state, "V1", "cs", "Crypt's Sons");
    drive(control.engine, control.state);
    expect(environmentalHits(control.state, "M")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// J. S. Simmons, Esq. (101015) and Iron Glare (101008)

describe("J. S. Simmons, Esq. (101015)", () => {
  it("is a free unique 1-life mortal who gives only the employer +1 bleed", () => {
    const handler = testRegistry["J. S. Simmons, Esq."]!;
    expect(handler.isUnique).toBe(true);
    const made = handler.permanentEntry!("basic");
    expect(made.life).toBe(1);
    expect(made.tags).toContain("mortal");
    expect(made.statics.bleed).toBe(1);
    const state = threeSeatGame();
    attach(state, "V1", "js", "J. S. Simmons, Esq.");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "action"); i++) passive(engine);
    expect(seatOf(state, "Bob").pool).toBe(8);
    const control = threeSeatGame();
    const ce = new VtesEngine(control, testRegistry);
    runTrace(ce, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && control.frames.some((frame) => frame.kind === "action"); i++) passive(ce);
    expect(seatOf(control, "Bob").pool).toBe(9);
  });
});

function pollingTrace(): Array<[string, string]> {
  return [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}
function ironGlareAutoPass(auto: boolean) {
  const state = threeSeatGame();
  const alice = seatOf(state, "Alice");
  alice.minions[0]!.disciplines = { pot: "basic", pre: "basic" };
  alice.hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "ig", name: "Iron Glare" });
  if (auto) alice.autoPassReferendum = {};
  const engine = new VtesEngine(state, testRegistry);
  let offered = false;
  for (let i = 0; i < 60 && !state.eventLog.some((event) => event.type === "ReferendumResolved"); i++) {
    if (ids(engine).some((id) => id.startsWith("play:Iron Glare"))) offered = true;
    const option = ids(engine).find((id) => id.startsWith("play:Anarchist Uprising")) ??
      ids(engine).find((id) => id === "pass") ?? ids(engine)[0];
    if (!option) break;
    engine.choose(option);
  }
  return { offered, passed: state.eventLog.some((event) => event.type === "ReferendumResolved" && event.passed) };
}

describe("Iron Glare (101008)", () => {
  it("basic requires Potence and Presence and adds exactly 2 votes during polling", () => {
    const state = threeSeatGame();
    const alice = seatOf(state, "Alice");
    alice.minions[0]!.disciplines = { pot: "superior", pre: "superior" };
    alice.hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "ig", name: "Iron Glare" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, pollingTrace());
    expect(ids(engine).some((id) => id.startsWith("play:Iron Glare:superior"))).toBe(false);
    play(engine, "play:Iron Glare:basic");
    runTrace(engine, [
      ["Alice", "vote:V1:for"], ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.find((event) => event.type === "ReferendumResolved")).toMatchObject({ votesFor: 3, votesAgainst: 0, passed: true });

    const missing = threeSeatGame();
    const ma = seatOf(missing, "Alice");
    ma.minions[0]!.disciplines = { pot: "basic" };
    ma.hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "ig", name: "Iron Glare" });
    const me = new VtesEngine(missing, testRegistry);
    runTrace(me, pollingTrace());
    expect(ids(me).some((id) => id.startsWith("play:Iron Glare"))).toBe(false);
  });

  it("superior is +2 limited bleed, not a vote mode or a second limited bonus", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pot: "superior", pre: "superior" } });
    seatOf(state, "Alice").hand.push({ id: "i1", name: "Iron Glare" }, { id: "i2", name: "Iron Glare" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(walkTo(engine, "play:Iron Glare:superior")).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Iron Glare:basic"))).toBe(false);
    play(engine, "play:Iron Glare:superior");
    expect(ids(engine).some((id) => id.startsWith("play:Iron Glare:superior"))).toBe(false);
    for (let i = 0; i < 35 && state.frames.some((frame) => frame.kind === "action"); i++) passive(engine);
    expect(seatOf(state, "Bob").pool).toBe(7);
  });

  for (const ruling of ["PIB 20150105", "LSJ 19980107"]) {
    it(`${ruling}: no votes during an automatically passing referendum, with a normal polling control`, () => {
      expect(ironGlareAutoPass(true)).toEqual({ offered: false, passed: true });
      expect(ironGlareAutoPass(false).offered).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// Roundhouse (102215) and Dust Up (100597)

describe("Roundhouse (102215)", () => {
  for (const [level, damage] of [["basic", 3], ["superior", 4]] as const) {
    it(`${level}: declares a Potence hand strike at +${damage - 1} damage`, () => {
      const { state, engine } = fight({ alice: ["Roundhouse"], v1: { disciplines: { pot: level } } });
      expect(walkTo(engine, `play:Roundhouse:${level}`)).toBe(true);
      play(engine, `play:Roundhouse:${level}`);
      expect(combat(state)?.strikes.acting).toMatchObject({ source: "card", handStrike: true, handBonus: damage - 1 });
      drive(engine, state);
      expect(state.eventLog.some((event) => event.type === "DamageInflicted" && event.minion === "M" && event.source === "V1" && event.amount === damage)).toBe(true);
    });
  }
  it("offers neither mode without Potence", () => {
    const { state, engine } = fight({ alice: ["Roundhouse"], v1: { disciplines: {} } });
    let offered = false;
    drive(engine, state, (dp) => {
      if (dp?.options.some((option) => option.id.startsWith("play:Roundhouse"))) offered = true;
      return undefined;
    });
    expect(offered).toBe(false);
  });
});

function dustDodge(withDust: boolean) {
  const game = fight({
    alice: withDust ? ["Dust Up"] : [], bob: ["Dodge"],
    v1: { sect: "anarch", disciplines: { ani: "basic" } },
  });
  if (withDust) {
    expect(walkTo(game.engine, "play:Dust Up:basic:V1:ani")).toBe(true);
    play(game.engine, "play:Dust Up:basic:V1:ani");
  }
  let dodged = false;
  drive(game.engine, game.state, (dp) => {
    const dodge = dp?.options.find((option) => option.id.startsWith("play:Dodge"));
    if (dodge) { dodged = true; return dodge.id; }
    return undefined;
  });
  expect(dodged).toBe(true);
  return game.state.eventLog.filter((event) => event.type === "DamageInflicted" && event.minion === "M" && event.source === "V1");
}

describe("Dust Up (100597)", () => {
  it("[cel] dodges the initial strike and then uses its one limited additional strike", () => {
    const { state, engine } = fight({
      alice: ["Dust Up"], v1: { sect: "anarch", disciplines: { cel: "basic" } },
    });
    expect(walkTo(engine, "play:Dust Up:basic:V1:cel")).toBe(true);
    play(engine, "play:Dust Up:basic:V1:cel");
    drive(engine, state);
    expect(state.eventLog.filter((event) => event.type === "StrikeChosen" && event.minion === "V1")).toHaveLength(2);
    expect(find(state, "V1").blood).toBe(8);
    expect(find(state, "M").blood).toBe(7);
  });

  it("TOM 19960225: the +2 inherits the hand strike's aggravated property in one packet", () => {
    const { state, engine } = fight({
      alice: ["Claws of the Dead", "Dust Up"],
      v1: { sect: "anarch", disciplines: { pro: "basic", pot: "basic" } },
    });
    expect(walkTo(engine, "play:Claws of the Dead:basic")).toBe(true);
    play(engine, "play:Claws of the Dead:basic");
    expect(walkTo(engine, "play:Dust Up:basic:V1:pot")).toBe(true);
    play(engine, "play:Dust Up:basic:V1:pot");
    drive(engine, state);
    const hits = state.eventLog.filter((event) => event.type === "DamageInflicted" && event.minion === "M" && event.source === "V1");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: 3, aggravated: true });
  });

  it("ANK 20220204: Celerity cannot be played only for its dodge after a limited additional strike", () => {
    const positive = fight({ alice: ["Dust Up"], v1: { sect: "anarch", disciplines: { cel: "basic" } } });
    expect(walkTo(positive.engine, "play:Dust Up:basic:V1:cel")).toBe(true);
    const used = fight({ alice: ["Dust Up"], v1: { sect: "anarch", disciplines: { cel: "basic" } } });
    combat(used.state)!.usedLimitedAddl.acting = true;
    let offered = false;
    drive(used.engine, used.state, (dp) => {
      if (dp?.options.some((option) => option.id.startsWith("play:Dust Up:basic:V1:cel"))) offered = true;
      return undefined;
    });
    expect(offered).toBe(false);
  });

  it("LSJ 20011204-3: Animalism alone plays only [ani], while all printed disciplines remain zone metadata", () => {
    const { engine } = fight({ alice: ["Dust Up"], v1: { sect: "anarch", disciplines: { ani: "basic" } } });
    expect(walkTo(engine, "play:Dust Up")).toBe(true);
    const offered = ids(engine).filter((id) => id.startsWith("play:Dust Up"));
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.every((id) => id.includes(":ani"))).toBe(true);
    expect(testRegistry["Dust Up"]!.requiresDisciplines!(null)).toEqual(["ani", "cel", "pot"]);
  });
  it("PIB 20130704: Potence alone plays only [pot] without requiring Animalism or Celerity", () => {
    const { engine } = fight({ alice: ["Dust Up"], v1: { sect: "anarch", disciplines: { pot: "basic" } } });
    expect(walkTo(engine, "play:Dust Up")).toBe(true);
    const offered = ids(engine).filter((id) => id.startsWith("play:Dust Up"));
    expect(offered.every((id) => id.includes(":pot"))).toBe(true);
    expect(testRegistry["Dust Up"]!.requiresDisciplines!(null)).toEqual(["ani", "cel", "pot"]);
  });
  for (const ruling of ["LSJ 20030902-2", "LSJ 20060808-1"]) {
    it(`${ruling}: the opponent may choose dodge, but it has no effect against [ani]`, () => {
      expect(dustDodge(true)).toHaveLength(1);
      expect(dustDodge(true)[0]).toMatchObject({ amount: 2 });
      expect(dustDodge(false)).toHaveLength(0);
    });
  }
});

// ---------------------------------------------------------------------------
// Diversion (100563)

function diversionSteal(blood: number) {
  const game = fight({
    alice: ["Diversion"], v1: { sect: "anarch", disciplines: { tha: "basic" }, blood: 4 },
    m: { blood, strength: 0 },
  });
  expect(walkTo(game.engine, "play:Diversion:basic:V1:tha")).toBe(true);
  play(game.engine, "play:Diversion:basic:V1:tha");
  expect(combat(game.state)?.strikes.acting).toMatchObject({ name: "Diversion", ranged: true, stealBlood: 1 });
  expect(combat(game.state)?.maneuverCredits.acting).toBe(1);
  const before = find(game.state, "V1").blood;
  drive(game.engine, game.state);
  return { actor: find(game.state, "V1").blood - before, target: find(game.state, "M").blood };
}
function diversionPrevention() {
  const game = fight({
    alice: ["Diversion"], v1: { sect: "anarch", disciplines: { for: "basic" }, strength: 0 },
    m: { strength: 1 },
  });
  expect(walkTo(game.engine, "play:Diversion:basic:V1:for")).toBe(true);
  const before = find(game.state, "V1").blood;
  play(game.engine, "play:Diversion:basic:V1:for");
  for (let i = 0; i < 20 && !game.state.eventLog.some((event) => event.type === "DamagePrevented"); i++) passive(game.engine);
  expect(game.state.eventLog.filter((event) => event.type === "DamagePrevented" && event.minion === "V1")).toHaveLength(1);
  expect(game.state.eventLog.find((event) => event.type === "DamagePrevented" && event.minion === "V1")).toMatchObject({ amount: 1 });
  return { ...game, before };
}

describe("Diversion (100563)", () => {
  it("RTR 20010711: [tha] may target a vampire with no blood; a 1-blood control steals 1", () => {
    expect(diversionSteal(0)).toEqual({ actor: 0, target: 0 });
    expect(diversionSteal(1)).toEqual({ actor: 1, target: 0 });
  });
  it("RTR 20041202: 1 pending damage is fully prevented by the printed 2 points", () => {
    const game = diversionPrevention();
    expect(find(game.state, "V1").blood).toBe(game.before);
    drive(game.engine, game.state);
    expect(find(game.state, "V1").blood).toBe(game.before);
  });
  for (const ruling of ["ANK 20200318", "LSJ 20001114"]) {
    it(`${ruling}: the unused second point does not carry into another damage packet`, () => {
      const game = diversionPrevention();
      combat(game.state)!.pendingDamage.push({ minion: "V1", amount: 1, source: "M", aggravated: false });
      drive(game.engine, game.state);
      expect(game.state.eventLog.filter((event) => event.type === "DamagePrevented" && event.minion === "V1")).toHaveLength(1);
      expect(game.state.eventLog.some((event) => event.type === "DamageInflicted" && event.minion === "V1" && event.amount === 1)).toBe(true);
    });
  }
  it("LSJ 20001114: [for] is not offered when there is no damage to prevent", () => {
    const { state, engine } = fight({
      alice: ["Diversion"], v1: { sect: "anarch", disciplines: { for: "basic" }, strength: 0 }, m: { strength: 0 },
    });
    let offered = false;
    drive(engine, state, (dp) => {
      if (dp?.options.some((option) => option.id.startsWith("play:Diversion:basic:V1:for"))) offered = true;
      return undefined;
    });
    expect(offered).toBe(false);
  });
  it("LSJ 20011204-3: Celerity alone grants one limited additional strike and no second source", () => {
    const { state, engine } = fight({
      alice: ["Diversion", "Diversion"], v1: { sect: "anarch", disciplines: { cel: "basic" } },
    });
    expect(walkTo(engine, "play:Diversion:basic:V1:cel")).toBe(true);
    play(engine, "play:Diversion:basic:V1:cel:a0");
    expect(combat(state)?.additionalStrikes.acting).toBe(1);
    expect(ids(engine).some((id) => id.startsWith("play:Diversion:basic:V1:cel:a1"))).toBe(false);
    expect(testRegistry["Diversion"]!.requiresDisciplines!(null)).toEqual(["cel", "for", "tha"]);
  });
  it("PIB 20130704: Thaumaturgy alone offers only the ranged steal mode", () => {
    const { engine } = fight({ alice: ["Diversion"], v1: { sect: "anarch", disciplines: { tha: "basic" } } });
    expect(walkTo(engine, "play:Diversion")).toBe(true);
    const offered = ids(engine).filter((id) => id.startsWith("play:Diversion"));
    expect(offered.every((id) => id.includes(":tha"))).toBe(true);
    expect(testRegistry["Diversion"]!.requiresDisciplines!(null)).toEqual(["cel", "for", "tha"]);
  });
});

// ---------------------------------------------------------------------------
// Immortal Grapple (100959)

function committedWeapon(withGrapple: boolean) {
  const game = fight({ alice: withGrapple ? ["Immortal Grapple"] : [], v1: { disciplines: { pot: "basic" }, strength: 0 } });
  attach(game.state, "M", "gun", "Assault Rifle");
  combat(game.state)!.committedStrike.opposing = "gun";
  combat(game.state)!.range = "close";
  if (withGrapple) {
    expect(walkTo(game.engine, "play:Immortal Grapple:basic")).toBe(true);
    play(game.engine, "play:Immortal Grapple:basic");
  }
  drive(game.engine, game.state);
  return game.state.eventLog.filter((event) => event.type === "StrikeChosen" && event.minion === "M");
}

describe("Immortal Grapple (100959)", () => {
  it("is close-range and pre-strike only, and allows a vampire just one copy each round", () => {
    const long = fight({ alice: ["Immortal Grapple"], v1: { disciplines: { pot: "basic" } } });
    combat(long.state)!.range = "long";
    let offeredAtLong = false;
    drive(long.engine, long.state, (dp) => {
      if (dp?.options.some((option) => option.id.startsWith("play:Immortal Grapple"))) offeredAtLong = true;
      return undefined;
    });
    expect(offeredAtLong).toBe(false);

    const close = fight({ alice: ["Immortal Grapple", "Immortal Grapple"], v1: { disciplines: { pot: "basic" } } });
    expect(walkTo(close.engine, "play:Immortal Grapple:basic")).toBe(true);
    play(close.engine, "play:Immortal Grapple:basic:V1:a0");
    expect(walkTo(close.engine, "strike:hand", 20)).toBe(true);
    expect(close.engine.decision()?.window).toBe("combat.chooseStrike");
    expect(ids(close.engine).some((id) => id.startsWith("play:Immortal Grapple:basic:V1:a1"))).toBe(false);
  });

  it("TOM 19951217: a combatant committed to a weapon strike gets no strike", () => {
    expect(committedWeapon(true)).toHaveLength(0);
    expect(committedWeapon(false)).toHaveLength(1);
  });
  it("TOM 19951217: a strike card already chosen with its maneuver (Aid from Bats) is no strike after a Grapple (owner report)", () => {
    const struck = (withGrapple: boolean) => {
      const game = fight({ alice: withGrapple ? ["Immortal Grapple"] : [], v1: { disciplines: { pot: "basic" }, strength: 0 } });
      const cf = combat(game.state)!;
      cf.range = "close";
      // As the range step leaves it when Aid from Bats is played for its maneuver: the strike is chosen.
      cf.strikes.opposing = { source: "card", name: "Aid from Bats", handBonus: 0, damage: 1, ranged: true,
        combatEnds: false, unlockSelf: false, dodge: false, aggravated: false, stealBlood: 0 } as never;
      if (withGrapple) {
        expect(walkTo(game.engine, "play:Immortal Grapple:basic")).toBe(true);
        play(game.engine, "play:Immortal Grapple:basic");
      }
      drive(game.engine, game.state);
      return game.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === "M").length;
    };
    expect(struck(true)).toBe(0);
    // Negative control: without the Grapple the chosen 1R strike lands.
    expect(struck(false)).toBe(1);
  });
  it("TOM 19951217: the .44 Magnum's maneuver, a Pursuit back to close, then a Grapple: the gunman gets NO strike (owner report)", () => {
    const game = fight({ bob: ["Pursuit", "Immortal Grapple"], m: { disciplines: { cel: "basic", pot: "superior" } } });
    attach(game.state, "V1", "mag", ".44 Magnum");
    combat(game.state)!.range = "close";
    expect(walkTo(game.engine, "ability:.44 Magnum:mag:maneuver")).toBe(true);
    game.engine.choose("ability:.44 Magnum:mag:maneuver");
    expect(walkTo(game.engine, "play:Pursuit:basic")).toBe(true);
    play(game.engine, "play:Pursuit:basic");
    expect(walkTo(game.engine, "play:Immortal Grapple:superior")).toBe(true);
    play(game.engine, "play:Immortal Grapple:superior");
    let offeredHand = false;
    drive(game.engine, game.state, (dp) => {
      if (dp?.seat === "Alice" && dp.options.some((o) => o.id === "strike:hand")) offeredHand = true;
      return undefined;
    });
    expect(offeredHand).toBe(false);
    expect(game.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.source === "V1")).toHaveLength(0);
  });
  it("ANK 20200525-2: a canceled Grapple still counts as played; a second is barred", () => {
    const { state, engine } = fight({
      alice: ["Immortal Grapple", "Immortal Grapple"], bob: ["Charismatic Aura"],
      v1: { disciplines: { pot: "basic" } }, m: { disciplines: { aus: "basic", pre: "basic" } },
    });
    expect(walkTo(engine, "play:Immortal Grapple:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Immortal Grapple:basic"))!);
    expect(walkTo(engine, "play:Charismatic Aura:basic", 8)).toBe(true);
    play(engine, "play:Charismatic Aura:basic");
    expect(combat(state)?.handStrikesOnly).not.toBe(true);
    expect(walkTo(engine, "strike:hand", 20)).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Immortal Grapple:basic"))).toBe(false);
  });
  it("TOM 19960521: the superior press is current-round only and basic grants none", () => {
    const basic = fight({ alice: ["Immortal Grapple"], v1: { disciplines: { pot: "basic" } } });
    expect(walkTo(basic.engine, "play:Immortal Grapple:basic")).toBe(true);
    play(basic.engine, "play:Immortal Grapple:basic");
    expect(combat(basic.state)?.presses.acting).toBe(0);

    const sup = fight({ alice: ["Immortal Grapple"], v1: { disciplines: { pot: "superior" } } });
    expect(walkTo(sup.engine, "play:Immortal Grapple:superior")).toBe(true);
    play(sup.engine, "play:Immortal Grapple:superior");
    expect(combat(sup.state)?.presses.acting).toBe(1);
    for (let i = 0; i < 100 && combat(sup.state)?.round === 1; i++) {
      const dp = sup.engine.decision()!;
      const press = dp.options.find((option) => option.id === "press:continue");
      sup.engine.choose((press ?? dp.options.find((option) => option.id === "pass") ?? dp.options.find((option) => option.id === "strike:hand") ?? dp.options[0]!).id);
    }
    expect(combat(sup.state)?.round).toBe(2);
    expect(combat(sup.state)?.presses.acting).toBe(0);
  });

  function nextRound(withPriorityRange = false) {
    const game = fight({
      alice: ["Immortal Grapple", "Torn Signpost", "High Ground"],
      v1: { disciplines: { pot: "superior" } },
    });
    expect(walkTo(game.engine, "play:Immortal Grapple:superior")).toBe(true);
    play(game.engine, "play:Immortal Grapple:superior");
    if (withPriorityRange) combat(game.state)!.nextRoundRange = "long";
    for (let i = 0; i < 100 && combat(game.state)?.round === 1; i++) {
      const dp = game.engine.decision()!;
      const press = dp.options.find((option) => option.id === "press:continue");
      game.engine.choose((press ?? dp.options.find((option) => option.id === "pass") ?? dp.options.find((option) => option.id === "strike:hand") ?? dp.options[0]!).id);
    }
    expect(combat(game.state)?.round).toBe(2);
    return game;
  }
  for (const ruling of ["RTR 19970630", "ANK 20180720"]) {
    it(`${ruling}: next round skips range, still allows pre-range cards, and bars maneuvers`, () => {
      const game = nextRound();
      expect(game.engine.decision()?.window).toBe("combat.beforeRange");
      expect(combat(game.state)?.range).toBe("close");
      expect(ids(game.engine).some((id) => id.startsWith("play:Torn Signpost:superior"))).toBe(true);
      expect(ids(game.engine).some((id) => id.startsWith("play:High Ground"))).toBe(false);
      play(game.engine, "play:Torn Signpost:superior");
      for (let i = 0; i < 20 && game.engine.decision()?.window !== "combat.beforeStrikes"; i++) {
        expect(game.engine.decision()?.window).not.toBe("combat.range");
        passive(game.engine);
      }
      expect(game.engine.decision()?.window).toBe("combat.beforeStrikes");
    });
  }
  it("PIB 20120214: a range already set for the next round has priority over Grapple's close range", () => {
    const game = nextRound(true);
    expect(combat(game.state)?.range).toBe("long");
    expect(combat(game.state)?.skipRangeNextRound).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Zephyr (102205)

function failedAction(cards: string[], disciplines: Record<string, "basic" | "superior"> = { cel: "superior", for: "superior" }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 8, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  seatOf(state, "Alice").hand.push(...cards.map((name, i) => ({ id: `z${i}`, name })));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  for (let i = 0; i < 140 && engine.decision()?.window !== "action.afterResolution"; i++) passive(engine);
  expect(engine.decision()?.window).toBe("action.afterResolution");
  return { state, engine };
}
function zephyrOrdering() {
  const first = failedAction(["Zephyr", "Freak Drive"]);
  play(first.engine, "play:Zephyr:basic");
  expect(ids(first.engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(true);
  play(first.engine, "play:Freak Drive:superior");
  expect(find(first.state, "V1").locked).toBe(false);

  const second = failedAction(["Zephyr", "Freak Drive"]);
  play(second.engine, "play:Freak Drive:superior");
  expect(ids(second.engine).some((id) => id.startsWith("play:Zephyr:basic"))).toBe(true);
  play(second.engine, "play:Zephyr:basic");
  const turn = second.state.frames.find((frame) => frame.kind === "turn");
  expect(turn?.kind === "turn" ? turn.unlockAfterTurn : []).toContain("V1");
}

describe("Zephyr (102205)", () => {
  it("RTR 20180719: a failed blocked action offers superior and unlocks immediately", () => {
    const { state, engine } = failedAction(["Zephyr"]);
    expect(find(state, "V1").locked).toBe(true);
    play(engine, "play:Zephyr:superior");
    expect(find(state, "V1").locked).toBe(false);
  });
  it("ANK 20220218: an unblocked action that fizzles is successful and never offers Zephyr", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { cel: "basic" }, blood: 8 });
    find(state, "W").locked = true;
    seatOf(state, "Alice").hand.push({ id: "mm", name: "Make the Misere" }, { id: "z", name: "Zephyr" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Make the Misere:basic:V1:W:mm"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    find(state, "W").locked = false;
    let offered = false;
    for (let i = 0; i < 60 && state.frames.some((frame) => frame.kind === "action"); i++) {
      if (ids(engine).some((id) => id.startsWith("play:Zephyr"))) offered = true;
      passive(engine);
    }
    expect(state.eventLog.some((event) => event.type === "ActionResolved" && event.success)).toBe(true);
    expect(offered).toBe(false);
  });
  for (const ruling of ["PIB 20150915", "LSJ 19981028", "ANK 20190425"]) {
    it(`${ruling}: after resolution Zephyr works before or after another after-resolution modifier`, () => {
      zephyrOrdering();
    });
  }
  it("LSJ 20030130: after combat it can be played by the acting vampire in torpor", () => {
    const { state, engine } = failedAction(["Zephyr"]);
    find(state, "V1").inTorpor = true;
    play(engine, "play:Zephyr:superior");
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
  });
  for (const ruling of ["ANK 20181219", "ANK 20180906"]) {
    it(`${ruling}: Zephyr waits for all combats, including a Psyche! follow-up`, () => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: { cel: "superior" }, blood: 8, capacity: 8 });
      Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
      seatOf(state, "Alice").hand.push({ id: "z", name: "Zephyr" }, { id: "p", name: "Psyche!" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      let psyche = false;
      let early = false;
      for (let i = 0; i < 240 && engine.decision()?.window !== "action.afterResolution"; i++) {
        if (ids(engine).some((id) => id.startsWith("play:Zephyr"))) early = true;
        const option = !psyche ? ids(engine).find((id) => id.startsWith("play:Psyche!:superior")) : undefined;
        if (option) { psyche = true; engine.choose(option); settleCard(engine); }
        else passive(engine);
      }
      expect(psyche).toBe(true);
      expect(state.eventLog.filter((event) => event.type === "CombatBegan")).toHaveLength(2);
      expect(state.eventLog.filter((event) => event.type === "CombatEnded")).toHaveLength(2);
      expect(early).toBe(false);
      expect(ids(engine).some((id) => id.startsWith("play:Zephyr:superior"))).toBe(true);
    });
  }
});
