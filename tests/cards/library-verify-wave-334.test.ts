/**
 * Verification wave 334 — priority T2 Sabbat Path & Wall Street Night:
 * Forward Momentum (102323), Hedonism (102328 + 8670/8671/8672),
 * Seeds of Terror (102338), Subversion (102341), Swift Cover (102342),
 * Terrifying Visage (102343), Gifts From Hereafter (102325),
 * Wall Street Night, Financial Newspaper (102142),
 * Burial Site Hunting Ground (102311), Cursed Abattoir (102313).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, Fifth Edition rulebook, and rules-judge verdicts.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
  SeatId,
} from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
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
function maybeWalkTo(engine: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 30): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (pred(dp)) return true;
    const pick = passivePick(dp);
    if (!pick) return false;
    engine.choose(pick.id);
  }
  return false;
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
function actionIdOf(state: GameState): string {
  const af = [...state.frames].reverse().find((f) => f.kind === "action");
  if (af?.kind === "action") return af.actionId;
  const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
  if (ev?.type === "ActionAnnounced") return ev.actionId;
  throw new Error("no actionId");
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
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [...(testRegistry[name]?.permanentTags ?? [])],
    ...over,
  };
}
function setMasterPhase(state: GameState, pool = 10): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("expected turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  state.seats[0]!.pool = pool;
}
function setUnlockPhase(state: GameState): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("expected turn frame");
  tf.phase = "unlock";
  tf.unlockDone = true;
  tf.unlockAbilitiesDone = false;
}
function putAlly(
  state: GameState,
  seatId: SeatId,
  id: string,
  name: string,
  over: Partial<MinionState> = {},
): MinionState {
  const ally = makeAlly(id, seatId, over.capacity ?? 2, {
    name,
    blood: over.blood ?? over.capacity ?? 2,
    strength: over.strength ?? 1,
    bleedAmount: over.bleedAmount ?? 1,
    ...over,
  });
  const tags = [...(testRegistry[name]?.permanentTags ?? [])];
  ally.attached.push({
    card: { id, name },
    controller: seatId,
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags,
  });
  seatOf(state, seatId).minions.push(ally);
  return ally;
}
function attachRetainer(
  state: GameState,
  seatId: SeatId,
  minionId: string,
  retId: string,
  name: string,
  life = 2,
): PermanentInPlay {
  const entry = permEntry(retId, name, seatId, { life });
  find(state, minionId).attached.push(entry);
  return entry;
}
function passToStepA(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "pass"],
    ["Bob", "pass"],
    ["Carol", "pass"],
  ]);
}
function passToBlock(engine: VtesEngine, blocker = "M"): void {
  runTrace(engine, [
    ["Alice", "pass"],
    ["Bob", "pass"],
    ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", `block:${blocker}`],
  ]);
}
function tollOf(dp: DecisionPoint, id: string): number | null {
  const opt = dp.options.find((o) => o.id === id);
  expect(opt, `missing ${id}`).toBeDefined();
  return opt?.kind === "declareBlock" ? opt.toll : null;
}
function combatOf(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

// ===========================================================================
// 1. Forward Momentum (102323)
// ===========================================================================
describe("Forward Momentum (102323)", () => {
  function withFM(counters = 0, actorPath: string | null = "Cathari") {
    const state = threeSeatGame();
    find(state, "V1").sect = "sabbat";
    if (actorPath !== null) find(state, "V1").path = actorPath;
    else delete find(state, "V1").path;
    find(state, "V1").blood = 5;
    find(state, "V1").strength = 1;
    state.seats[0]!.permanents.push(permEntry("fm", "Forward Momentum", "Alice", { counters }));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is unique and costs 0 pool", () => {
    const state = threeSeatGame();
    setMasterPhase(state, 5);
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Cathari" });
    state.seats[0]!.hand = [{ id: "fm1", name: "Forward Momentum" }];
    const engine = new VtesEngine(state, testRegistry);
    choosePrefix(engine, "play:Forward Momentum");
    settlePlay(engine, state);
    expect(state.seats[0]!.pool).toBe(5);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Forward Momentum")).toBe(true);

    // Second copy barred while controlling one.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "fm2", name: "Forward Momentum" }];
    expect(optionIds(engine).some((o) => o.startsWith("play:Forward Momentum"))).toBe(false);
  });

  it("adds 1 counter on successful Cathari bleed (1+) and immediately offers unlock at 2 counters", () => {
    const { state, engine } = withFM(1, "Cathari");
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const dp = advance(engine, (d) => d.window === "action.afterResolution" && d.seat === "Alice");
    expect(state.seats[1]!.pool).toBe(bobPool - 1);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(2);
    expect(dp.options.some((o) => o.id === "ability:Forward Momentum:fm:unlock")).toBe(true);
    engine.choose("ability:Forward Momentum:fm:unlock");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(0);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("burns 1 counter on a blocked Cathari bleed, including when the actor is burned in combat", () => {
    const { state, engine } = withFM(3, "Cathari");
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    finishAction(engine, state);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(2);

    // Now the acting Cathari vampire is burned during the block combat.
    const dead = withFM(3, "Cathari");
    find(dead.state, "V1").blood = 1;
    find(dead.state, "V1").strength = 0;
    find(dead.state, "M").strength = 5;
    dead.state.seats[1]!.minions.find((m) => m.id === "M")!.attached.push(
      permEntry("claw", "Flamethrower", "Bob"),
    );
    find(dead.state, "V1").inTorpor = false;
    runTrace(dead.engine, [["Alice", "bleed:V1"]]);
    passToBlock(dead.engine, "M");
    // Advance into combat and burn V1 directly before strike resolution ends.
    advance(dead.engine, (d) => d.window === "combat.beforeRange");
    dead.engine.burnMinion("V1");
    finishAction(dead.engine, dead.state);
    expect(dead.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
    expect(dead.state.seats[0]!.permanents[0]!.counters).toBe(2);
  });

  it("burns 1 counter when bleed is reduced to 0 and clamps at 0 without burning the card", () => {
    const { state, engine } = withFM(1, "Cathari");
    state.seats[1]!.hand = [{ id: "def", name: "Powerbase: Montreal" }];
    // Add a bleed-reduction reaction: Telepathic Counter (requires aus).
    find(state, "M").disciplines = { aus: "basic" };
    state.seats[1]!.hand = [{ id: "tc", name: "Telepathic Counter" }];
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const dp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Telepathic Counter")));
    engine.choose(dp.options.find((o) => o.id.startsWith("play:Telepathic Counter"))!.id);
    finishAction(engine, state);
    expect(state.seats[1]!.pool).toBe(bobPool);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(0);

    // At 0 counters, another unsuccessful bleed clamps at 0 and keeps the card.
    find(state, "V1").locked = false;
    find(state, "V1").bledThisTurn = false;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    finishAction(engine, state);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fm")).toBe(true);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(0);
  });

  it("ignores non-Cathari bleeds and opponent Cathari bleeds", () => {
    const nonCathari = withFM(2, null);
    runTrace(nonCathari.engine, [["Alice", "bleed:V1"]]);
    finishAction(nonCathari.engine, nonCathari.state);
    expect(nonCathari.state.seats[0]!.permanents[0]!.counters).toBe(2);

    const opp = threeSeatGame();
    opp.seats[1]!.permanents.push(permEntry("fm", "Forward Momentum", "Bob", { counters: 2 }));
    Object.assign(find(opp, "V1"), { sect: "sabbat", path: "Cathari" });
    const oppEngine = new VtesEngine(opp, testRegistry);
    runTrace(oppEngine, [["Alice", "bleed:V1"]]);
    finishAction(oppEngine, opp);
    expect(opp.seats[1]!.permanents[0]!.counters).toBe(2);
  });

  it("offers unlock for 2 counters after any Cathari action (hunt or blocked bleed) and withholds when invalid", () => {
    // Successful hunt with 2 counters -> offers unlock.
    const hunt = withFM(2, "Cathari");
    find(hunt.state, "V1").blood = 2;
    runTrace(hunt.engine, [["Alice", "hunt:V1"]]);
    const dp = advance(hunt.engine, (d) => d.window === "action.afterResolution" && d.seat === "Alice");
    expect(dp.options.some((o) => o.id === "ability:Forward Momentum:fm:unlock")).toBe(true);
    hunt.engine.choose("ability:Forward Momentum:fm:unlock");
    expect(hunt.state.seats[0]!.permanents[0]!.counters).toBe(0);
    expect(find(hunt.state, "V1").locked).toBe(false);

    // Blocked bleed starting at 3 counters -> drops to 2, still offers unlock.
    const blocked = withFM(3, "Cathari");
    runTrace(blocked.engine, [["Alice", "bleed:V1"]]);
    passToBlock(blocked.engine, "M");
    const bdp = advance(blocked.engine, (d) => d.window === "action.afterResolution" && d.seat === "Alice");
    expect(blocked.state.seats[0]!.permanents[0]!.counters).toBe(2);
    expect(bdp.options.some((o) => o.id === "ability:Forward Momentum:fm:unlock")).toBe(true);

    // Negative: only 1 counter.
    const low = withFM(1, "Cathari");
    runTrace(low.engine, [["Alice", "hunt:V1"]]);
    expect(maybeWalkTo(low.engine, (d) => d.options.some((o) => o.id.includes("Forward Momentum")))).toBe(false);

    // Negative: non-Cathari vampire.
    const other = withFM(3, null);
    runTrace(other.engine, [["Alice", "hunt:V1"]]);
    expect(maybeWalkTo(other.engine, (d) => d.options.some((o) => o.id.includes("Forward Momentum")))).toBe(false);
  });
});

// ===========================================================================
// 2. Hedonism (102328) + rulings 8670, 8671, 8672 + G00086
// ===========================================================================
describe("Hedonism (102328)", () => {
  function setupHed(opts: {
    helperDisc?: Record<string, "basic" | "superior">;
    actorDisc?: Record<string, "basic" | "superior">;
    v3Disc?: Record<string, "basic" | "superior">;
    extraAlice?: MinionState[];
    extraBob?: MinionState[];
    hand?: { id: string; name: string }[];
  } = {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      blood: 5,
      strength: 0,
      disciplines: opts.actorDisc ?? { for: "superior", pre: "superior" },
    });
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", {
        blood: 5,
        strength: 0,
        sect: "sabbat",
        path: "Cathari",
        disciplines: opts.helperDisc ?? { for: "basic" },
      }),
    );
    if (opts.v3Disc) {
      state.seats[0]!.minions.push(
        makeMinion("V3", "Alice", { blood: 5, strength: 0, sect: "sabbat", path: "Cathari", disciplines: opts.v3Disc }),
      );
    }
    if (opts.extraAlice) state.seats[0]!.minions.push(...opts.extraAlice);
    if (opts.extraBob) state.seats[1]!.minions.push(...opts.extraBob);
    for (const m of state.seats[1]!.minions) {
      if (m.blood < 5) m.blood = 5;
      m.strength = 0;
    }
    state.seats[0]!.hand = opts.hand ?? [{ id: "hed", name: "Hedonism" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("LSJ 20011204-3 / PIB 20130704: multi-discipline requires [for]/[pre] or [FOR]/[PRE]", () => {
    expect(testRegistry["Hedonism"]!.requiresDisciplines!(null).sort()).toEqual(["for", "pre"]);
    for (const disc of ["for", "pre"] as const) {
      const b = setupHed({ helperDisc: { [disc]: "basic" } });
      runTrace(b.engine, [["Alice", "bleed:V1"]]);
      passToBlock(b.engine, "M");
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Hedonism:basic:V2"))).toBe(true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Hedonism:superior:V2"))).toBe(false);

      const s = setupHed({ helperDisc: { [disc]: "superior" } });
      runTrace(s.engine, [["Alice", "bleed:V1"]]);
      passToBlock(s.engine, "M");
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Hedonism:superior:V2"))).toBe(true);
    }
    const none = setupHed({ helperDisc: { aus: "superior" }, actorDisc: {} });
    runTrace(none.engine, [["Alice", "bleed:V1"]]);
    passToBlock(none.engine, "M");
    expect(optionIds(none.engine).some((o) => o.startsWith("play:Hedonism"))).toBe(false);
  });

  it("restricts play to a ready unlocked vampire other than the acting minion during a block attempt", () => {
    const locked = makeMinion("VL", "Alice", { blood: 5, locked: true, sect: "sabbat", path: "Cathari", disciplines: { for: "superior" } });
    const torpid = makeMinion("VT", "Alice", { blood: 5, inTorpor: true, sect: "sabbat", path: "Cathari", disciplines: { for: "superior" } });
    const ally = makeAlly("AL", "Alice", 2, { sect: "sabbat", path: "Cathari", disciplines: { for: "superior" } });
    const { state, engine } = setupHed({ extraAlice: [locked, torpid, ally] });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    // Negative: before any block attempt.
    expect(optionIds(engine).some((o) => o.startsWith("play:Hedonism"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    const ids = optionIds(engine).filter((o) => o.startsWith("play:Hedonism"));
    // Positive control: V2 is offered.
    expect(ids.some((o) => o.startsWith("play:Hedonism:basic:V2"))).toBe(true);
    // Negatives: actor V1, locked VL, torpid VT, ally AL.
    expect(ids.some((o) => o.includes(":V1:"))).toBe(false);
    expect(ids.some((o) => o.includes(":VL:"))).toBe(false);
    expect(ids.some((o) => o.includes(":VT:"))).toBe(false);
    expect(ids.some((o) => o.includes(":AL:"))).toBe(false);
  });

  it("fails the block, bars retry, locks both safely (including woken blocker), and queues combat at basic only", () => {
    const { state, engine } = setupHed({ helperDisc: { for: "basic" } });
    find(state, "M").locked = true;
    find(state, "M").awake = true;
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    choosePrefix(engine, "play:Hedonism:basic:V2:hed");
    settlePlay(engine, state);
    expect(find(state, "V2").locked).toBe(true);
    expect(find(state, "M").locked).toBe(true);
    // No duplicate MinionLocked emitted for an already-locked woken blocker.
    const lockEventsForM = state.eventLog.filter((e) => e.type === "MinionLocked" && e.minion === "M");
    expect(lockEventsForM).toHaveLength(0);
    // Back in step A, M cannot attempt again.
    const bobDec = advance(engine, (d) => d.seat === "Bob");
    expect(bobDec.options.some((o) => o.id === "block:M")).toBe(false);
    // Bleed lands, then queued combat V2 vs M runs.
    const cf = advance(engine, (d) => d.window === "combat.beforeRange");
    expect(cf.window).toBe("combat.beforeRange");
    expect(state.seats[1]!.pool).toBe(bobPool - 1);
    expect(combatOf(state)?.acting).toBe("V2");
    expect(combatOf(state)?.opposing).toBe("M");

    // Superior queues no combat.
    const sup = setupHed({ helperDisc: { pre: "superior" } });
    runTrace(sup.engine, [["Alice", "bleed:V1"]]);
    passToBlock(sup.engine, "M");
    choosePrefix(sup.engine, "play:Hedonism:superior:V2:hed");
    finishAction(sup.engine, sup.state);
    expect(sup.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("LSJ 20021121: blocks a second basic Hedonism while one combat is queued, but allows superior Hedonism", () => {
    // Positive control: without a prior queued combat, V3 IS offered basic Hedonism.
    const control = setupHed({
      helperDisc: { for: "superior" },
      v3Disc: { for: "superior" },
      hand: [{ id: "h1", name: "Hedonism" }, { id: "h2", name: "Hedonism" }],
    });
    runTrace(control.engine, [["Alice", "bleed:V1"]]);
    passToBlock(control.engine, "M");
    choosePrefix(control.engine, "play:Hedonism:superior:V2:h1");
    settlePlay(control.engine, control.state);
    advance(control.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    control.engine.choose("block:W");
    expect(optionIds(control.engine).some((o) => o.startsWith("play:Hedonism:basic:V3"))).toBe(true);

    // With basic Hedonism's combat already queued, V3 CANNOT play basic Hedonism, CAN play superior.
    const g = setupHed({
      helperDisc: { for: "basic" },
      v3Disc: { for: "superior" },
      hand: [
        { id: "h1", name: "Hedonism" },
        { id: "h2", name: "Hedonism" },
        { id: "psy", name: "Psyche!" },
      ],
    });
    find(g.state, "V1").disciplines = { cel: "superior" };
    runTrace(g.engine, [["Alice", "bleed:V1"]]);
    passToBlock(g.engine, "M");
    choosePrefix(g.engine, "play:Hedonism:basic:V2:h1");
    settlePlay(g.engine, g.state);
    advance(g.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    g.engine.choose("block:W");
    const ids = optionIds(g.engine);
    expect(ids.some((o) => o.startsWith("play:Hedonism:basic:V3"))).toBe(false);
    expect(ids.some((o) => o.startsWith("play:Hedonism:superior:V3"))).toBe(true);

    // Also Psyche! superior (queues a new combat) is barred during V1 vs W combat
    // in combat.endOfRound while Hedonism's combat is queued.
    const endDp = advance(g.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(endDp.options.some((o) => o.id.startsWith("play:Psyche!:superior"))).toBe(false);

    // Positive control: exact same fixture, except V2 plays superior Hedonism
    // (no queued combat); in combat.endOfRound Alice IS offered superior Psyche!.
    const psyControl = setupHed({
      helperDisc: { for: "superior" },
      v3Disc: { for: "superior" },
      hand: [
        { id: "h1", name: "Hedonism" },
        { id: "h2", name: "Hedonism" },
        { id: "psy", name: "Psyche!" },
      ],
    });
    find(psyControl.state, "V1").disciplines = { cel: "superior" };
    runTrace(psyControl.engine, [["Alice", "bleed:V1"]]);
    passToBlock(psyControl.engine, "M");
    choosePrefix(psyControl.engine, "play:Hedonism:superior:V2:h1");
    settlePlay(psyControl.engine, psyControl.state);
    advance(psyControl.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    psyControl.engine.choose("block:W");
    const psyCtrlEndDp = advance(psyControl.engine, (d) => d.window === "combat.endOfRound" && d.seat === "Alice");
    expect(psyCtrlEndDp.options.some((o) => o.id.startsWith("play:Psyche!:superior"))).toBe(true);
  });

  it("LSJ 20090826: ending the action prematurely cancels queued Hedonism combat; normal second block does not", () => {
    // Change of Target ends the action -> no queued combat runs.
    const cot = setupHed({
      helperDisc: { for: "basic" },
      hand: [{ id: "h1", name: "Hedonism" }, { id: "cot", name: "Change of Target" }],
    });
    runTrace(cot.engine, [["Alice", "bleed:V1"]]);
    passToBlock(cot.engine, "M");
    choosePrefix(cot.engine, "play:Hedonism:basic:V2:h1");
    settlePlay(cot.engine, cot.state);
    advance(cot.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    cot.engine.choose("block:W");
    choosePrefix(cot.engine, "play:Change of Target");
    finishAction(cot.engine, cot.state);
    expect(cot.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);

    // Mirror Walk superior ends the action -> no queued combat runs.
    const mw = setupHed({
      helperDisc: { for: "basic" },
      actorDisc: { tha: "superior" },
      hand: [{ id: "h1", name: "Hedonism" }, { id: "mw", name: "Mirror Walk" }],
    });
    runTrace(mw.engine, [["Alice", "bleed:V1"]]);
    passToBlock(mw.engine, "M");
    choosePrefix(mw.engine, "play:Hedonism:basic:V2:h1");
    settlePlay(mw.engine, mw.state);
    advance(mw.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    mw.engine.choose("block:W");
    choosePrefix(mw.engine, "play:Mirror Walk:superior");
    finishAction(mw.engine, mw.state);
    expect(mw.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);

    // Positive control: normal second block runs V1 vs W AND then queued V2 vs M.
    const normal = setupHed({ helperDisc: { for: "basic" } });
    runTrace(normal.engine, [["Alice", "bleed:V1"]]);
    passToBlock(normal.engine, "M");
    choosePrefix(normal.engine, "play:Hedonism:basic:V2:hed");
    settlePlay(normal.engine, normal.state);
    advance(normal.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    normal.engine.choose("block:W");
    finishAction(normal.engine, normal.state);
    const combats = normal.state.eventLog.filter((e) => e.type === "CombatBegan");
    expect(combats).toHaveLength(2);
    expect(combats[0]).toMatchObject({ acting: "V1", opposing: "W" });
    expect(combats[1]).toMatchObject({ acting: "V2", opposing: "M" });
  });

  it("ANK 20170918-2: Heidelberg Castle is not usable before the queued Hedonism combat finishes", () => {
    const { state, engine } = setupHed({ helperDisc: { for: "basic" } });
    state.seats[0]!.permanents.push(permEntry("hc", "Heidelberg Castle, Germany", "Alice"));
    find(state, "V1").attached.push(permEntry("gun", ".44 Magnum", "Alice"));
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    choosePrefix(engine, "play:Hedonism:basic:V2:hed");
    settlePlay(engine, state);
    // Advance until queued combat V2 vs M starts; Heidelberg must not appear before it.
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      expect(dp.options.some((o) => o.id.includes("Heidelberg"))).toBe(false);
      if (dp.window === "combat.beforeRange") break;
      engine.choose(passivePick(dp)!.id);
    }
    expect(combatOf(state)).toMatchObject({ acting: "V2", opposing: "M" });
    // After the queued combat and action end, Heidelberg IS usable in turn.minion.
    finishAction(engine, state);
    const turnDp = advance(engine, (d) => d.window === "turn.minion" && d.seat === "Alice");
    expect(turnDp.options.some((o) => o.id.includes("Heidelberg"))).toBe(true);
  });

  it("not offered once another effect has already forced the block attempt to fail (Elder Impersonation), offered on an ordinary attempt", () => {
    const { state, engine } = setupHed({
      actorDisc: { obf: "superior" },
      helperDisc: { for: "superior" },
      hand: [
        { id: "ei", name: "Elder Impersonation" },
        { id: "hed", name: "Hedonism" },
      ],
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    // Positive control: on an ordinary block attempt, both basic and superior Hedonism are offered.
    const before = advance(engine, (d) => d.seat === "Alice");
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(before.options.some((o) => o.id.startsWith("play:Hedonism:basic:V2"))).toBe(true);
    expect(before.options.some((o) => o.id.startsWith("play:Hedonism:superior:V2"))).toBe(true);

    // Elder Impersonation [OBF] forces the block attempt to fail (ba.forceFail = true).
    choosePrefix(engine, "play:Elder Impersonation:superior");
    settlePlay(engine, state);
    const ba = state.frames.find((f) => f.kind === "blockAttempt");
    expect(ba?.kind === "blockAttempt" && ba.forceFail).toBe(true);
    const after = advance(engine, (d) => d.seat === "Alice");
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(after.options.some((o) => o.id.startsWith("play:Hedonism"))).toBe(false);
  });
});

// ===========================================================================
// 3. Seeds of Terror (102338) + G00052 + G00086 + G00088
// ===========================================================================
// LSJ 20031121-2: not applicable — Seeds of Terror is only usable as the action is announced, before any block attempt can exist.
describe("Seeds of Terror (102338)", () => {
  function setupSoT(opts: {
    disc?: Record<string, "basic" | "superior">;
    blood?: number;
    hand?: { id: string; name: string }[];
    library?: { id: string; name: string }[];
  } = {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      blood: opts.blood ?? 5,
      sect: "sabbat",
      path: "Cathari",
      disciplines: opts.disc ?? { obf: "superior" },
    });
    state.seats[0]!.hand = opts.hand ?? [{ id: "sot", name: "Seeds of Terror" }];
    if (opts.library) state.seats[0]!.library = opts.library;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("costs 1 blood and is withheld at 0 blood", () => {
    const ok = setupSoT({ blood: 1 });
    runTrace(ok.engine, [["Alice", "bleed:V1"]]);
    passToStepA(ok.engine);
    choosePrefix(ok.engine, "play:Seeds of Terror:basic:V1:sot");
    settlePlay(ok.engine, ok.state);
    expect(find(ok.state, "V1").blood).toBe(0);

    const dry = setupSoT({ blood: 0 });
    runTrace(dry.engine, [["Alice", "hunt:V1"]]);
    passToStepA(dry.engine);
    expect(optionIds(dry.engine).some((o) => o.startsWith("play:Seeds of Terror"))).toBe(false);
  });

  it("LSJ 20011204-3 / PIB 20130704: multi-discipline requires [obf]/[pre] or [OBF]/[PRE]", () => {
    expect(testRegistry["Seeds of Terror"]!.requiresDisciplines!(null).sort()).toEqual(["obf", "pre"]);
    for (const disc of ["obf", "pre"] as const) {
      const b = setupSoT({ disc: { [disc]: "basic" } });
      runTrace(b.engine, [["Alice", "bleed:V1"]]);
      passToStepA(b.engine);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Seeds of Terror:basic:V1"))).toBe(true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Seeds of Terror:superior:V1"))).toBe(false);

      const s = setupSoT({ disc: { [disc]: "superior" } });
      runTrace(s.engine, [["Alice", "bleed:V1"]]);
      passToStepA(s.engine);
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Seeds of Terror:superior:V1"))).toBe(true);
    }
    const none = setupSoT({ disc: { aus: "superior" } });
    runTrace(none.engine, [["Alice", "bleed:V1"]]);
    passToStepA(none.engine);
    expect(optionIds(none.engine).some((o) => o.startsWith("play:Seeds of Terror"))).toBe(false);
  });

  it("ANK 20190425: offered as announced, NOT after Conditioning is played in step A", () => {
    const g = setupSoT({
      disc: { obf: "basic", dom: "basic" },
      hand: [
        { id: "sot", name: "Seeds of Terror" },
        { id: "cond", name: "Conditioning" },
      ],
    });
    runTrace(g.engine, [["Alice", "bleed:V1"]]);
    passToStepA(g.engine);
    // Positive control: offered right at announcement.
    expect(optionIds(g.engine).some((o) => o.startsWith("play:Seeds of Terror:basic:V1"))).toBe(true);
    // Play Conditioning (not as-announced) -> closes the as-announced window.
    choosePrefix(g.engine, "play:Conditioning:basic:V1");
    settlePlay(g.engine, g.state);
    expect(optionIds(g.engine).some((o) => o.startsWith("play:Seeds of Terror"))).toBe(false);
  });

  it("ANK 20181208: replaces the action card before Seeds of Terror is played", () => {
    const g = setupSoT({
      disc: { obf: "basic", dom: "basic" },
      hand: [
        { id: "gov", name: "Govern the Unaligned" },
        { id: "sot", name: "Seeds of Terror" },
      ],
      library: [
        { id: "rep1", name: "Conditioning" },
        { id: "rep2", name: "Deflection" },
      ],
    });
    choosePrefix(g.engine, "play:Govern the Unaligned:basic:V1");
    settlePlay(g.engine, g.state);
    passToStepA(g.engine);
    // Action card has already been replaced into hand before Seeds of Terror is offered.
    expect(g.state.seats[0]!.hand.some((c) => c.id === "rep1")).toBe(true);
    expect(optionIds(g.engine).some((o) => o.startsWith("play:Seeds of Terror:basic:V1"))).toBe(true);
  });

  it("basic taxes blockers 1 blood (allies and 0-blood vampires barred)", () => {
    const { state, engine } = setupSoT({ disc: { obf: "basic" } });
    state.seats[1]!.minions.push(makeAlly("AL", "Bob", 2));
    find(state, "W").blood = 0;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    choosePrefix(engine, "play:Seeds of Terror:basic:V1:sot");
    settlePlay(engine, state);
    const bobDp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:M"));
    expect(tollOf(bobDp, "block:M")).toBe(1);
    expect(bobDp.options.some((o) => o.id === "block:AL")).toBe(false);
    expect(bobDp.options.some((o) => o.id === "block:W")).toBe(false);
    const mBefore = find(state, "M").blood;
    engine.choose("block:M");
    expect(find(state, "M").blood).toBe(mBefore - 1);
  });

  it("superior chooses a ready or torpid vampire (never an ally) and bars it from blocking", () => {
    const { state, engine } = setupSoT({ disc: { pre: "superior" } });
    const torp = makeMinion("VT", "Bob", { blood: 3, inTorpor: true });
    const ally = makeAlly("AL", "Bob", 2);
    state.seats[1]!.minions.push(torp, ally);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    const ids = optionIds(engine).filter((o) => o.startsWith("play:Seeds of Terror:superior:V1:"));
    // Both ready M and torpid VT are valid targets (rulebook p. 8, 34, 44); ally AL is not.
    expect(ids.some((o) => o.includes(":M:"))).toBe(true);
    expect(ids.some((o) => o.includes(":VT:"))).toBe(true);
    expect(ids.some((o) => o.includes(":AL:"))).toBe(false);
    choosePrefix(engine, "play:Seeds of Terror:superior:V1:M");
    settlePlay(engine, state);
    const bobDp = advance(engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id === "block:W"));
    expect(bobDp.options.some((o) => o.id === "block:M")).toBe(false);
    expect(tollOf(bobDp, "block:W")).toBe(1);
  });
});

// ===========================================================================
// 4. Subversion (102341) + G00086
// ===========================================================================
describe("Subversion (102341)", () => {
  function setupSub(disc: Record<string, "basic" | "superior">, hand?: { id: string; name: string }[]) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, sect: "sabbat", path: "Cathari", disciplines: disc });
    state.seats[0]!.hand = hand ?? [{ id: "sub", name: "Subversion" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("LSJ 20011204-3 / PIB 20130704: multi-discipline requires [cel]/[pre] or [CEL]/[PRE]", () => {
    expect(testRegistry["Subversion"]!.requiresDisciplines!(null).sort()).toEqual(["cel", "pre"]);
    for (const disc of ["cel", "pre"] as const) {
      const b = setupSub({ [disc]: "basic" });
      runTrace(b.engine, [["Alice", "bleed:V1"]]);
      passToBlock(b.engine, "M");
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Subversion:basic:V1"))).toBe(true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Subversion:superior:V1"))).toBe(false);

      const s = setupSub({ [disc]: "superior" });
      runTrace(s.engine, [["Alice", "bleed:V1"]]);
      passToBlock(s.engine, "M");
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Subversion:superior:V1:bleed"))).toBe(true);
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Subversion:superior:V1:stealth-bleed"))).toBe(true);
    }
    const none = setupSub({ aus: "superior" });
    runTrace(none.engine, [["Alice", "bleed:V1"]]);
    passToBlock(none.engine, "M");
    expect(optionIds(none.engine).some((o) => o.startsWith("play:Subversion"))).toBe(false);
  });

  it("basic +1 stealth is offered only when stealth is needed", () => {
    const { state, engine } = setupSub({ cel: "basic" }, [
      { id: "sub", name: "Subversion" },
      { id: "sub2", name: "Subversion" },
    ]);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Subversion:basic"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    expect(optionIds(engine).some((o) => o.startsWith("play:Subversion:basic:V1"))).toBe(true);
    choosePrefix(engine, "play:Subversion:basic:V1:sub");
    settlePlay(engine, state);
    expect(currentStealth(state, actionIdOf(state))).toBe(1);
    // Stealth 1 > intercept 0: no longer needed, second copy withheld.
    expect(optionIds(engine).some((o) => o.startsWith("play:Subversion:basic"))).toBe(false);
  });

  it("superior bleed variant respects bleed-only and limited gate (blocks Conditioning)", () => {
    // Non-bleed (hunt): bleed variant withheld.
    const hunt = setupSub({ pre: "superior" });
    runTrace(hunt.engine, [["Alice", "hunt:V1"]]);
    expect(optionIds(hunt.engine).some((o) => o.includes("Subversion:superior"))).toBe(false);

    // Bleed without block attempt: bleed variant IS offered, stealth-bleed is NOT.
    const { state, engine } = setupSub({ pre: "superior", dom: "basic" }, [
      { id: "sub", name: "Subversion" },
      { id: "cond", name: "Conditioning" },
    ]);
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Subversion:superior:V1:bleed"))).toBe(true);
    expect(optionIds(engine).some((o) => o.includes("stealth-bleed"))).toBe(false);
    choosePrefix(engine, "play:Subversion:superior:V1:bleed");
    settlePlay(engine, state);
    // Limited bleed slot consumed -> Conditioning withheld.
    expect(optionIds(engine).some((o) => o.startsWith("play:Conditioning"))).toBe(false);
    finishAction(engine, state);
    expect(state.seats[1]!.pool).toBe(bobPool - 2);
  });

  it("superior stealth-bleed adds both +1 stealth and +1 bleed (limited) when stealth is needed", () => {
    const { state, engine } = setupSub({ cel: "superior", dom: "basic" }, [
      { id: "sub", name: "Subversion" },
      { id: "cond", name: "Conditioning" },
    ]);
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    choosePrefix(engine, "play:Subversion:superior:V1:stealth-bleed");
    settlePlay(engine, state);
    expect(currentStealth(state, actionIdOf(state))).toBe(1);
    expect(optionIds(engine).some((o) => o.startsWith("play:Conditioning"))).toBe(false);
    finishAction(engine, state);
    expect(state.seats[1]!.pool).toBe(bobPool - 2);
  });
});

// ===========================================================================
// 5. Swift Cover (102342) + G00086
// ===========================================================================
describe("Swift Cover (102342)", () => {
  function setupSC(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, strength: 1, sect: "sabbat", path: "Cathari", disciplines: disc });
    Object.assign(find(state, "M"), { blood: 3, strength: 1 });
    state.seats[0]!.hand = [{ id: "sc", name: "Swift Cover" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("LSJ 20011204-3 / PIB 20130704: multi-discipline requires [cel]/[obf] or [CEL]/[OBF]", () => {
    expect(testRegistry["Swift Cover"]!.requiresDisciplines!(null).sort()).toEqual(["cel", "obf"]);
    for (const disc of ["cel", "obf"] as const) {
      const b = setupSC({ [disc]: "basic" });
      runTrace(b.engine, [["Alice", "bleed:V1"]]);
      passToBlock(b.engine, "M");
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Swift Cover:superior"))).toBe(false);
      const strikeDp = advance(b.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
      expect(strikeDp.options.some((o) => o.id.startsWith("play:Swift Cover:basic:V1"))).toBe(true);

      const s = setupSC({ [disc]: "superior" });
      runTrace(s.engine, [["Alice", "bleed:V1"]]);
      passToBlock(s.engine, "M");
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Swift Cover:superior:V1"))).toBe(true);
    }
    const none = setupSC({ pot: "superior" });
    runTrace(none.engine, [["Alice", "bleed:V1"]]);
    passToBlock(none.engine, "M");
    const strikeDp = advance(none.engine, (d) => d.window === "combat.chooseStrike" && d.seat === "Alice");
    expect(strikeDp.options.some((o) => o.id.startsWith("play:Swift Cover"))).toBe(false);
  });

  it("basic dodges in chooseStrike (not earlier combat windows) and prevents damage both ways", () => {
    const { state, engine } = setupSC({ cel: "superior" });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    // Advance through action-end & pre-strike combat windows asserting basic dodge is absent,
    // and superior stealth is absent inside combat windows.
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") break;
      expect(dp.options.some((o) => o.id.startsWith("play:Swift Cover:basic"))).toBe(false);
      if (dp.window.startsWith("combat.")) {
        expect(dp.options.some((o) => o.id.startsWith("play:Swift Cover:superior"))).toBe(false);
      }
      engine.choose(passivePick(dp)!.id);
    }
    choosePrefix(engine, "play:Swift Cover:basic:V1:sc");
    finishAction(engine, state);
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "M").blood).toBe(3);
  });

  it("superior grants +1 stealth only when needed and never in combat", () => {
    const { state, engine } = setupSC({ obf: "superior" });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Swift Cover:superior"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    choosePrefix(engine, "play:Swift Cover:superior:V1:sc");
    settlePlay(engine, state);
    expect(currentStealth(state, actionIdOf(state))).toBe(1);
  });
});

// ===========================================================================
// 6. Terrifying Visage (102343) + G00105
// ===========================================================================
describe("Terrifying Visage (102343)", () => {
  it("costs 1 pool, targets any ready Cathari vampire, rejects torpor/non-Cathari/ally/duplicate", () => {
    const state = threeSeatGame();
    setMasterPhase(state, 2);
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Cathari" });
    const w = find(state, "W");
    const m = find(state, "M");
    Object.assign(w, { sect: "sabbat", path: "Cathari" });
    Object.assign(m, { sect: "sabbat", path: "Cathari", inTorpor: true });
    const ally = makeAlly("AL", "Bob", 2);
    state.seats[1]!.minions.push(ally);
    state.seats[0]!.hand = [{ id: "tv", name: "Terrifying Visage" }];
    const engine = new VtesEngine(state, testRegistry);

    const tvOpts = engine.decision()!.options.filter((o) => o.kind === "playCard" && o.name === "Terrifying Visage");
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "V1")).toBe(true);
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "W")).toBe(true);
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "M")).toBe(false);
    expect(tvOpts.some((o) => o.kind === "playCard" && o.params["target"] === "AL")).toBe(false);

    // Attach to Bob's W and pay 1 pool.
    engine.choose(tvOpts.find((o) => o.kind === "playCard" && o.params["target"] === "W")!.id);
    settlePlay(engine, state);
    expect(state.seats[0]!.pool).toBe(1);
    expect(w.attached.some((p) => p.card.name === "Terrifying Visage")).toBe(true);

    // 1 pool left (cannot pay last pool, p. 9) -> withheld.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "tv2", name: "Terrifying Visage" }];
    expect(optionIds(engine).some((o) => o.startsWith("play:Terrifying Visage"))).toBe(false);

    // Duplicate on W barred even with pool.
    state.seats[0]!.pool = 5;
    const dupOpts = new VtesEngine(state, testRegistry)
      .decision()!
      .options.filter((o) => o.kind === "playCard" && o.name === "Terrifying Visage");
    expect(dupOpts.some((o) => o.kind === "playCard" && o.params["target"] === "W")).toBe(false);
    expect(dupOpts.some((o) => o.kind === "playCard" && o.params["target"] === "V1")).toBe(true);
  });

  it("burns 1 pool from the blocking vampire's or ally's controller on block, and 0 when block fails", () => {
    const state = threeSeatGame();
    find(state, "V1").path = "Cathari";
    find(state, "V1").attached.push(permEntry("tv", "Terrifying Visage", "Alice", { statics: { blockedPoolToll: { amount: 1 } } }));
    const bobPool = state.seats[1]!.pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    passToBlock(engine, "M");
    advance(engine, (d) => d.window === "combat.beforeRange");
    expect(state.seats[1]!.pool).toBe(bobPool - 1);

    // Ally blocker.
    const allyGame = threeSeatGame();
    find(allyGame, "V1").path = "Cathari";
    find(allyGame, "V1").attached.push(permEntry("tv", "Terrifying Visage", "Alice", { statics: { blockedPoolToll: { amount: 1 } } }));
    allyGame.seats[1]!.minions.push(makeAlly("AL", "Bob", 2));
    const bobPool2 = allyGame.seats[1]!.pool;
    const allyEngine = new VtesEngine(allyGame, testRegistry);
    runTrace(allyEngine, [["Alice", "bleed:V1"]]);
    passToBlock(allyEngine, "AL");
    advance(allyEngine, (d) => d.window === "combat.beforeRange");
    expect(allyGame.seats[1]!.pool).toBe(bobPool2 - 1);

    // Failed block (stealth > intercept) -> no pool burned.
    const failGame = threeSeatGame();
    find(failGame, "V1").path = "Cathari";
    find(failGame, "V1").attached.push(permEntry("tv", "Terrifying Visage", "Alice", { statics: { blockedPoolToll: { amount: 1 } } }));
    find(failGame, "V1").disciplines = { obf: "basic" };
    failGame.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
    const bobPool3 = failGame.seats[1]!.pool;
    const failEngine = new VtesEngine(failGame, testRegistry);
    runTrace(failEngine, [["Alice", "bleed:V1"]]);
    passToBlock(failEngine, "M");
    choosePrefix(failEngine, "play:Lost in Crowds:basic:V1");
    settlePlay(failEngine, failGame);
    // Pass block attempt so block fails and action resolves without toll.
    finishAction(failEngine, failGame);
    expect(failGame.seats[1]!.pool).toBe(bobPool3 - 1); // only the bleed, NO block toll
  });

  it("ANK 20220116 / ANK 20211207 / ANK 20210627 / RTR 19991206 / LSJ 20091125: toll burns before Change of Target or Crypt's Sons resolves", () => {
    // Change of Target ends the action, but the toll still burns first.
    const cot = threeSeatGame();
    find(cot, "V1").path = "Cathari";
    find(cot, "V1").attached.push(permEntry("tv", "Terrifying Visage", "Alice", { statics: { blockedPoolToll: { amount: 1 } } }));
    cot.seats[0]!.hand = [{ id: "cot", name: "Change of Target" }];
    const bobPool = cot.seats[1]!.pool;
    const cotEngine = new VtesEngine(cot, testRegistry);
    runTrace(cotEngine, [["Alice", "bleed:V1"]]);
    passToBlock(cotEngine, "M");
    choosePrefix(cotEngine, "play:Change of Target");
    finishAction(cotEngine, cot);
    expect(cot.seats[1]!.pool).toBe(bobPool - 1);

    // Crypt's Sons continues the action after the block would succeed; toll still burns.
    const cs = threeSeatGame();
    find(cs, "V1").path = "Cathari";
    find(cs, "V1").sect = "anarch";
    find(cs, "V1").attached.push(
      permEntry("tv", "Terrifying Visage", "Alice", { statics: { blockedPoolToll: { amount: 1 } } }),
      permEntry("cs", "Crypt's Sons", "Alice", { life: 2 }),
    );
    const bobPoolCs = cs.seats[1]!.pool;
    const csEngine = new VtesEngine(cs, testRegistry);
    runTrace(csEngine, [["Alice", "bleed:V1"]]);
    passToBlock(csEngine, "M");
    choosePrefix(csEngine, "ability:Crypt's Sons:cs:breakblock");
    finishAction(csEngine, cs);
    // 1 pool toll + 1 pool bleed.
    expect(cs.seats[1]!.pool).toBe(bobPoolCs - 2);
  });
});

// ===========================================================================
// 7. Gifts From Hereafter (102325) + G00086
// ===========================================================================
describe("Gifts From Hereafter (102325)", () => {
  function setupGFH(opts: {
    actorKind?: "wraith" | "zombie" | "vampire" | "plainAlly";
    disc?: Record<string, "basic" | "superior">;
    v1Blood?: number;
    v1Locked?: boolean;
    v1Torpor?: boolean;
    hand?: { id: string; name: string }[];
  } = {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      sect: "sabbat",
      path: "Death and the Soul",
      disciplines: opts.disc ?? { dom: "superior" },
      blood: opts.v1Blood ?? 5,
      locked: opts.v1Locked ?? false,
      inTorpor: opts.v1Torpor ?? false,
    });
    let actorId = "V1";
    if (opts.actorKind === "wraith" || opts.actorKind === undefined) {
      putAlly(state, "Alice", "scr", "Screamer", { bleedAmount: 1 });
      actorId = "scr";
    } else if (opts.actorKind === "zombie") {
      putAlly(state, "Alice", "ac", "Aggressive Corpse", { bleedAmount: 1 });
      actorId = "ac";
    } else if (opts.actorKind === "plainAlly") {
      putAlly(state, "Alice", "pa", "Thug", { bleedAmount: 1 });
      actorId = "pa";
    } else {
      state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 5 }));
      actorId = "V2";
    }
    state.seats[0]!.hand = opts.hand ?? [{ id: "gfh", name: "Gifts From Hereafter" }];
    return { state, engine: new VtesEngine(state, testRegistry), actorId };
  }

  it("LSJ 20011204-3 / PIB 20130704: multi-discipline requires [dom]/[obl] or [DOM]/[OBL]", () => {
    expect(testRegistry["Gifts From Hereafter"]!.requiresDisciplines!(null).sort()).toEqual(["dom", "obl"]);
    for (const disc of ["dom", "obl"] as const) {
      const b = setupGFH({ disc: { [disc]: "basic" } });
      runTrace(b.engine, [["Alice", `bleed:${b.actorId}`]]);
      passToStepA(b.engine);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Gifts From Hereafter:basic:V1"))).toBe(true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Gifts From Hereafter:superior:V1"))).toBe(false);

      const s = setupGFH({ disc: { [disc]: "superior" } });
      runTrace(s.engine, [["Alice", `bleed:${s.actorId}`]]);
      passToStepA(s.engine);
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Gifts From Hereafter:superior:V1"))).toBe(true);
    }
    const none = setupGFH({ disc: { aus: "superior" } });
    runTrace(none.engine, [["Alice", `bleed:${none.actorId}`]]);
    passToStepA(none.engine);
    expect(optionIds(none.engine).some((o) => o.startsWith("play:Gifts From Hereafter"))).toBe(false);
  });

  it("gates on undead ally actor, ready unlocked vampire player, and bleed action", () => {
    // Positive: zombie ally too.
    const z = setupGFH({ actorKind: "zombie", disc: { obl: "basic" } });
    runTrace(z.engine, [["Alice", `bleed:${z.actorId}`]]);
    passToStepA(z.engine);
    expect(optionIds(z.engine).some((o) => o.startsWith("play:Gifts From Hereafter:basic:V1"))).toBe(true);

    // Negatives: vampire actor, non-undead ally actor, locked V1, torpid V1, non-bleed action.
    for (const bad of [
      setupGFH({ actorKind: "vampire" }),
      setupGFH({ actorKind: "plainAlly" }),
      setupGFH({ v1Locked: true }),
      setupGFH({ v1Torpor: true }),
    ]) {
      runTrace(bad.engine, [["Alice", `bleed:${bad.actorId}`]]);
      passToStepA(bad.engine);
      expect(optionIds(bad.engine).some((o) => o.startsWith("play:Gifts From Hereafter"))).toBe(false);
    }

    const nonBleed = setupGFH({ actorKind: "zombie" });
    runTrace(nonBleed.engine, [["Alice", `act:Aggressive Corpse:${nonBleed.actorId}:M`]]);
    passToStepA(nonBleed.engine);
    expect(optionIds(nonBleed.engine).some((o) => o.startsWith("play:Gifts From Hereafter"))).toBe(false);
  });

  it("basic gives +1 limited bleed; superior also offers optional 1-blood unlock after resolution", () => {
    // Basic respects limited gate.
    const basic = setupGFH({
      disc: { dom: "basic" },
      hand: [
        { id: "gfh", name: "Gifts From Hereafter" },
        { id: "gfh2", name: "Gifts From Hereafter" },
      ],
    });
    const bobPoolB = basic.state.seats[1]!.pool;
    runTrace(basic.engine, [["Alice", "bleed:scr"]]);
    passToStepA(basic.engine);
    choosePrefix(basic.engine, "play:Gifts From Hereafter:basic:V1:gfh");
    settlePlay(basic.engine, basic.state);
    expect(optionIds(basic.engine).some((o) => o.startsWith("play:Gifts From Hereafter"))).toBe(false);
    finishAction(basic.engine, basic.state);
    expect(basic.state.seats[1]!.pool).toBe(bobPoolB - 2);

    // Superior accept: burns 1 blood from V1, unlocks Screamer.
    const acc = setupGFH({ disc: { obl: "superior" }, v1Blood: 3 });
    runTrace(acc.engine, [["Alice", "bleed:scr"]]);
    passToStepA(acc.engine);
    choosePrefix(acc.engine, "play:Gifts From Hereafter:superior:V1:gfh");
    const cdp = advance(acc.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Gifts From Hereafter")));
    expect(cdp.options.some((o) => o.id.endsWith(":yes"))).toBe(true);
    choosePrefix(acc.engine, "choice:Gifts From Hereafter:gfh:unlockAfterResolution:yes");
    expect(find(acc.state, "V1").blood).toBe(2);
    expect(find(acc.state, "scr").locked).toBe(false);

    // Superior decline: V1 keeps blood, Screamer stays locked.
    const dec = setupGFH({ disc: { obl: "superior" }, v1Blood: 3 });
    runTrace(dec.engine, [["Alice", "bleed:scr"]]);
    passToStepA(dec.engine);
    choosePrefix(dec.engine, "play:Gifts From Hereafter:superior:V1:gfh");
    advance(dec.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Gifts From Hereafter")));
    dec.engine.choose("pass");
    expect(find(dec.state, "V1").blood).toBe(3);
    expect(find(dec.state, "scr").locked).toBe(true);

    // Negative: V1 at 0 blood at resolution -> no unlock choice offered.
    const dry = setupGFH({ disc: { obl: "superior" }, v1Blood: 1 });
    runTrace(dry.engine, [["Alice", "bleed:scr"]]);
    passToStepA(dry.engine);
    choosePrefix(dry.engine, "play:Gifts From Hereafter:superior:V1:gfh");
    find(dry.state, "V1").blood = 0;
    expect(maybeWalkTo(dry.engine, (d) => d.options.some((o) => o.id.includes("unlockAfterResolution")))).toBe(false);

    // Negative: acting ally already unlocked at resolution -> no unlock choice offered.
    const unlocked = setupGFH({ disc: { obl: "superior" }, v1Blood: 3 });
    runTrace(unlocked.engine, [["Alice", "bleed:scr"]]);
    passToStepA(unlocked.engine);
    choosePrefix(unlocked.engine, "play:Gifts From Hereafter:superior:V1:gfh");
    find(unlocked.state, "scr").locked = false;
    expect(maybeWalkTo(unlocked.engine, (d) => d.options.some((o) => o.id.includes("unlockAfterResolution")))).toBe(false);
  });
});

// ===========================================================================
// 8. Wall Street Night, Financial Newspaper (102142)
// ===========================================================================
describe("Wall Street Night, Financial Newspaper (102142)", () => {
  it("is a unique location costing 1 pool", () => {
    const state = threeSeatGame();
    setMasterPhase(state, 5);
    state.seats[0]!.hand = [{ id: "wsn1", name: "Wall Street Night, Financial Newspaper" }];
    const engine = new VtesEngine(state, testRegistry);
    choosePrefix(engine, "play:Wall Street Night");
    settlePlay(engine, state);
    expect(state.seats[0]!.pool).toBe(4);
    expect(state.seats[0]!.permanents[0]!.tags).toContain("location");

    // Unique: second copy barred.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "wsn2", name: "Wall Street Night, Financial Newspaper" }];
    expect(optionIds(engine).some((o) => o.startsWith("play:Wall Street Night"))).toBe(false);
  });

  it("locks for +1 intercept only for own blocker during an undirected action when needed", () => {
    const setup = (locked = false) => {
      const state = threeSeatGame();
      state.seats[1]!.permanents.push(permEntry("wsn", "Wall Street Night, Financial Newspaper", "Bob", { locked }));
      return { state, engine: new VtesEngine(state, testRegistry) };
    };

    // Positive: undirected hunt with +1 stealth, Bob blocks with M.
    const ok = setup(false);
    runTrace(ok.engine, [["Alice", "hunt:V1"]]);
    passToBlock(ok.engine, "M");
    runTrace(ok.engine, [["Alice", "pass"]]);
    expect(optionIds(ok.engine)).toContain("ability:Wall Street Night, Financial Newspaper:wsn:intercept");
    ok.engine.choose("ability:Wall Street Night, Financial Newspaper:wsn:intercept");
    expect(ok.state.seats[1]!.permanents[0]!.locked).toBe(true);
    expect(currentIntercept(ok.state, actionIdOf(ok.state), "M")).toBe(1);

    // Negative: already locked.
    const lck = setup(true);
    runTrace(lck.engine, [["Alice", "hunt:V1"]]);
    passToBlock(lck.engine, "M");
    runTrace(lck.engine, [["Alice", "pass"]]);
    expect(optionIds(lck.engine).some((o) => o.includes("Wall Street Night"))).toBe(false);

    // Negative: directed bleed.
    const dir = setup(false);
    runTrace(dir.engine, [["Alice", "bleed:V1"]]);
    passToBlock(dir.engine, "M");
    runTrace(dir.engine, [["Alice", "pass"]]);
    expect(optionIds(dir.engine).some((o) => o.includes("Wall Street Night"))).toBe(false);

    // Negative: intercept not needed (blocker already has >= stealth).
    const noNeed = setup(false);
    find(noNeed.state, "M").attached.push(permEntry("rs", "Raven Spy", "Bob", { statics: { intercept: 1 } }));
    runTrace(noNeed.engine, [["Alice", "hunt:V1"]]);
    passToBlock(noNeed.engine, "M");
    runTrace(noNeed.engine, [["Alice", "pass"]]);
    expect(optionIds(noNeed.engine).some((o) => o.includes("Wall Street Night"))).toBe(false);

    // Negative: opponent's blocker (ownOnly: true) — Carol blocks Alice's hunt, Bob's WSN NOT offered.
    const oppBlk = setup(false);
    runTrace(oppBlk.engine, [["Alice", "hunt:V1"]]);
    passToStepA(oppBlk.engine);
    const carolDp = advance(oppBlk.engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id === "block:N"));
    expect(carolDp.seat).toBe("Carol");
    oppBlk.engine.choose("block:N");
    const bobDuringCarol = advance(oppBlk.engine, (d) => d.seat === "Bob");
    expect(bobDuringCarol.options.some((o) => o.id.includes("Wall Street Night"))).toBe(false);
  });

  it("locks to raid a real Short-Term Investment (+1 stealth Ⓓ), burns it when empty, and guards missing target", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(permEntry("wsn", "Wall Street Night, Financial Newspaper", "Alice"));
    state.seats[1]!.permanents.push(
      permEntry("sti", "Short-Term Investment", "Bob", { counters: 1 }),
    );
    const alicePool = state.seats[0]!.pool;
    const engine = new VtesEngine(state, testRegistry);

    choosePrefix(engine, "act:Wall Street Night:wsn:invest:V1:sti");
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(currentStealth(state, actionIdOf(state))).toBe(1);
    finishAction(engine, state);
    expect(state.seats[0]!.pool).toBe(alicePool + 1);
    // Last counter removed -> Short-Term Investment burned.
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "sti")).toBe(false);

    // Missing/emptied target before resolution -> no pool gained.
    const gone = threeSeatGame();
    gone.seats[0]!.permanents.push(permEntry("wsn", "Wall Street Night, Financial Newspaper", "Alice"));
    gone.seats[1]!.permanents.push(permEntry("sti", "Short-Term Investment", "Bob", { counters: 1 }));
    const alicePool2 = gone.seats[0]!.pool;
    const goneEngine = new VtesEngine(gone, testRegistry);
    choosePrefix(goneEngine, "act:Wall Street Night:wsn:invest:V1:sti");
    gone.seats[1]!.permanents = [];
    finishAction(goneEngine, gone);
    expect(gone.seats[0]!.pool).toBe(alicePool2);

    // Blocked raid -> WSN remains locked, investment untouched.
    const blk = threeSeatGame();
    blk.seats[0]!.permanents.push(permEntry("wsn", "Wall Street Night, Financial Newspaper", "Alice"));
    blk.seats[1]!.permanents.push(permEntry("sti", "Short-Term Investment", "Bob", { counters: 2 }));
    find(blk, "M").attached.push(permEntry("rs", "Raven Spy", "Bob", { statics: { intercept: 1 } }));
    const blkEngine = new VtesEngine(blk, testRegistry);
    choosePrefix(blkEngine, "act:Wall Street Night:wsn:invest:V1:sti");
    passToBlock(blkEngine, "M");
    finishAction(blkEngine, blk);
    expect(blk.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(blk.seats[1]!.permanents[0]!.counters).toBe(2);

    // Per-minion once-per-turn action limit on WSN even if both WSN and V1 unlock again this turn.
    blk.seats[0]!.permanents[0]!.locked = false;
    find(blk, "V1").locked = false;
    const afterUnlock = advance(blkEngine, (d) => d.window === "turn.minion" && d.seat === "Alice");
    expect(afterUnlock.options.some((o) => o.id.startsWith("act:Wall Street Night:wsn:invest:V1:"))).toBe(false);
  });
});

// ===========================================================================
// 9. Burial Site Hunting Ground (102311)
// ===========================================================================
describe("Burial Site Hunting Ground (102311)", () => {
  function setupBSHG(setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    setUnlockPhase(state);
    state.seats[0]!.permanents.push(
      permEntry("bs", "Burial Site Hunting Ground", "Alice"),
    );
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is a unique location and hunting ground costing 2 pool", () => {
    const state = threeSeatGame();
    setMasterPhase(state, 5);
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Death and the Soul" });
    state.seats[0]!.hand = [{ id: "bs1", name: "Burial Site Hunting Ground" }];
    const engine = new VtesEngine(state, testRegistry);
    choosePrefix(engine, "play:Burial Site Hunting Ground");
    settlePlay(engine, state);
    expect(state.seats[0]!.pool).toBe(3);
    const entry = state.seats[0]!.permanents.find((p) => p.card.name === "Burial Site Hunting Ground")!;
    expect(entry.tags).toContain("location");
    expect(entry.tags).toContain("hunting ground");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "bs2", name: "Burial Site Hunting Ground" }];
    expect(optionIds(engine).some((o) => o.startsWith("play:Burial Site Hunting Ground"))).toBe(false);
  });

  it("gives 1 blood to a ready Path of Death and the Soul vampire, excluding non-Path/torpid/full/used-HG", () => {
    const { state, engine } = setupBSHG((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", path: "Death and the Soul", blood: 2, capacity: 5 });
      s.seats[0]!.minions.push(
        makeMinion("V_NO", "Alice", { blood: 2, capacity: 5, sect: "sabbat", path: "Cathari" }),
        makeMinion("V_TORP", "Alice", { blood: 2, capacity: 5, sect: "sabbat", path: "Death and the Soul", inTorpor: true }),
        makeMinion("V_FULL", "Alice", { blood: 5, capacity: 5, sect: "sabbat", path: "Death and the Soul" }),
        makeMinion("V_USED", "Alice", { blood: 2, capacity: 5, sect: "sabbat", path: "Death and the Soul", usedHuntingGroundThisTurn: true }),
      );
      putAlly(s, "Alice", "scr", "Screamer", { blood: 1, capacity: 3 });
    });

    const ids = optionIds(engine).filter((o) => o.startsWith("ability:Burial Site Hunting Ground:bs:"));
    expect(ids).toContain("ability:Burial Site Hunting Ground:bs:V1");
    expect(ids).toContain("ability:Burial Site Hunting Ground:bs:life:scr");
    expect(ids.some((o) => o.endsWith(":V_NO"))).toBe(false);
    expect(ids.some((o) => o.endsWith(":V_TORP"))).toBe(false);
    expect(ids.some((o) => o.endsWith(":V_FULL"))).toBe(false);
    expect(ids.some((o) => o.endsWith(":V_USED"))).toBe(false);

    // Using vampire branch closes ally branch (once per unlock phase).
    engine.choose("ability:Burial Site Hunting Ground:bs:V1");
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "V1").usedHuntingGroundThisTurn).toBe(true);
    expect(optionIds(engine).some((o) => o.startsWith("ability:Burial Site Hunting Ground"))).toBe(false);
  });

  it("gives 1 life to an undead ally capped at starting life, excluding full and non-undead allies", () => {
    const { state, engine } = setupBSHG((s) => {
      putAlly(s, "Alice", "scr", "Screamer", { blood: 1, capacity: 3 });
      putAlly(s, "Alice", "full", "Aggressive Corpse", { blood: 3, capacity: 3 });
      putAlly(s, "Alice", "pa", "Thug", { blood: 1, capacity: 3 });
    });

    const ids = optionIds(engine).filter((o) => o.startsWith("ability:Burial Site Hunting Ground:bs:"));
    expect(ids).toContain("ability:Burial Site Hunting Ground:bs:life:scr");
    expect(ids.some((o) => o.endsWith(":full"))).toBe(false);
    expect(ids.some((o) => o.endsWith(":pa"))).toBe(false);
    engine.choose("ability:Burial Site Hunting Ground:bs:life:scr");
    expect(find(state, "scr").blood).toBe(2);
  });
});

// ===========================================================================
// 10. Cursed Abattoir (102313)
// ===========================================================================
describe("Cursed Abattoir (102313)", () => {
  function withCA(counters = 0) {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(
      permEntry("ca", "Cursed Abattoir", "Alice", { counters }),
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is a unique location costing 0 pool", () => {
    const state = threeSeatGame();
    setMasterPhase(state, 5);
    Object.assign(find(state, "V1"), { sect: "sabbat", path: "Death and the Soul" });
    state.seats[0]!.hand = [{ id: "ca1", name: "Cursed Abattoir" }];
    const engine = new VtesEngine(state, testRegistry);
    choosePrefix(engine, "play:Cursed Abattoir");
    settlePlay(engine, state);
    expect(state.seats[0]!.pool).toBe(5);
    expect(state.seats[0]!.permanents.find((p) => p.card.name === "Cursed Abattoir")!.tags).toContain("location");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    state.seats[0]!.hand = [{ id: "ca2", name: "Cursed Abattoir" }];
    expect(optionIds(engine).some((o) => o.startsWith("play:Cursed Abattoir"))).toBe(false);
  });

  it("adds 1 counter when own zombie ALLY or RETAINER burns, never for wraith/animal/opponent zombies", () => {
    const { state, engine } = withCA(0);
    // Zombie ally burned -> +1 (no double-count from self-entry).
    putAlly(state, "Alice", "ac", "Aggressive Corpse");
    engine.burnMinion("ac");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(1);

    // Zombie retainer burned directly -> +1.
    attachRetainer(state, "Alice", "V1", "z1", "Zombie", 2);
    engine.burnPermanent("z1");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(2);

    // Zombie retainer burned when its bearer burns -> +1.
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 2 }));
    attachRetainer(state, "Alice", "V2", "z2", "Zombie", 2);
    engine.burnMinion("V2");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(3);

    // Negatives: wraith ally, animal retainer, opponent zombie ally, opponent zombie retainer.
    putAlly(state, "Alice", "scr", "Screamer");
    engine.burnMinion("scr");
    attachRetainer(state, "Alice", "V1", "rs", "Raven Spy", 1);
    engine.burnPermanent("rs");
    putAlly(state, "Bob", "oac", "Aggressive Corpse");
    engine.burnMinion("oac");
    attachRetainer(state, "Bob", "M", "oz", "Zombie", 2);
    engine.burnPermanent("oz");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(3);
  });

  it("burns counters during a zombie ally bleed for +1 bleed each (stackable), withholding invalid cases", () => {
    const { state, engine } = withCA(2);
    putAlly(state, "Alice", "ac", "Aggressive Corpse", { bleedAmount: 1 });
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "bleed:ac"]]);
    expect(optionIds(engine)).toContain("ability:Cursed Abattoir:ca:bleedcounter");
    engine.choose("ability:Cursed Abattoir:ca:bleedcounter");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(1);
    // Stackable with a second counter.
    expect(optionIds(engine)).toContain("ability:Cursed Abattoir:ca:bleedcounter");
    engine.choose("ability:Cursed Abattoir:ca:bleedcounter");
    expect(state.seats[0]!.permanents[0]!.counters).toBe(0);
    expect(optionIds(engine).some((o) => o.includes("Cursed Abattoir"))).toBe(false);
    expect(currentBleed(state, state.frames.find((f) => f.kind === "action")!)).toBe(3);
    finishAction(engine, state);
    expect(state.seats[1]!.pool).toBe(bobPool - 3);

    // Negatives: non-bleed action, vampire bleed, wraith ally bleed.
    const nonBleed = withCA(2);
    putAlly(nonBleed.state, "Alice", "ac", "Aggressive Corpse");
    runTrace(nonBleed.engine, [["Alice", "act:Aggressive Corpse:ac:M"]]);
    expect(optionIds(nonBleed.engine).some((o) => o.includes("Cursed Abattoir"))).toBe(false);

    const vamp = withCA(2);
    runTrace(vamp.engine, [["Alice", "bleed:V1"]]);
    expect(optionIds(vamp.engine).some((o) => o.includes("Cursed Abattoir"))).toBe(false);

    const wraith = withCA(2);
    putAlly(wraith.state, "Alice", "scr", "Screamer");
    runTrace(wraith.engine, [["Alice", "bleed:scr"]]);
    expect(optionIds(wraith.engine).some((o) => o.includes("Cursed Abattoir"))).toBe(false);

    // Stacks with a limited bleed modifier (Gifts From Hereafter).
    const stack = withCA(1);
    putAlly(stack.state, "Alice", "ac", "Aggressive Corpse", { bleedAmount: 1 });
    Object.assign(find(stack.state, "V1"), { blood: 5, sect: "sabbat", path: "Death and the Soul", disciplines: { dom: "basic" } });
    stack.state.seats[0]!.hand = [{ id: "gfh", name: "Gifts From Hereafter" }];
    const bobPoolStack = stack.state.seats[1]!.pool;
    runTrace(stack.engine, [["Alice", "bleed:ac"]]);
    passToStepA(stack.engine);
    choosePrefix(stack.engine, "play:Gifts From Hereafter:basic:V1:gfh");
    settlePlay(stack.engine, stack.state);
    expect(optionIds(stack.engine)).toContain("ability:Cursed Abattoir:ca:bleedcounter");
    stack.engine.choose("ability:Cursed Abattoir:ca:bleedcounter");
    finishAction(stack.engine, stack.state);
    expect(stack.state.seats[1]!.pool).toBe(bobPoolStack - 3);
  });
});
