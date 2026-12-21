/**
 * Verification wave 338 — priority T2 Death and the Soul library & crypt:
 * 3.2311 Dance of the Dead (102314)
 * 3.2319 Fiorella, Empty One (102322)
 * 3.2321 Freakish Conglomeration (102324)
 * 3.2323 Gravebound Drone (102326)
 * 3.2324 Heartrender (102327)
 * 3.2332 Putrescent Sustenance (102335)
 * 4.196  Nadezhda (G6) (201765)
 * 4.202  Sakura, The Merciless (G6) (201771)
 * 4.210  Yurena, The Boor (G6) (201779)
 * 4.211  Zbigniew, Hunter of Mekhet (G6) (201780)
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup (ANK 20180517, LSJ 20011204-3, PIB 20130704),
 * plus VEKN rulebook & rulings (LSJ 20110121, ANK 20171109, ANK 20210124).
 */
import { describe, expect, it } from "vitest";
import rawCards from "../../data/vtes-raw.json";
import catalogData from "../../src/cards/catalog.json";
import registryData from "../../src/cards/registry.json";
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
  currentBleed,
  currentIntercept,
  currentStealth,
  isUndeadAlly,
  locquipmentTargets,
  minionTags,
  vampirePath,
} from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Opt = DecisionPoint["options"][number];

type LooseOpt = {
  id: string;
  kind: string;
  name?: string;
  minion?: string;
  mode?: string;
  cost?: { blood: number; pool: number };
  params: Record<string, string>;
};
function loose(engine: VtesEngine): LooseOpt[] {
  return engine.decision()!.options as unknown as LooseOpt[];
}

const DEATH = "Death and the Soul" as const;
const CATHARI = "Cathari" as const;

function seatOf(state: GameState, id: SeatId): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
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

function maybeAdvance(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 120,
): boolean {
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

function settleCardPlay(engine: VtesEngine, state: GameState, limit = 24): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

function finishAction(engine: VtesEngine, state: GameState, limit = 160): void {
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

function putAlly(
  state: GameState,
  seat: SeatId,
  id: string,
  name: string,
  mode: "basic" | "superior" = "basic",
  over: Partial<MinionState> = {},
): MinionState {
  const h = testRegistry[name]!;
  const spec = h.allyEntry!(mode);
  const self: PermanentInPlay = {
    card: { id, name },
    controller: seat,
    owner: seat,
    locked: false,
    usedThisPhase: false,
    statics: { ...spec.statics },
    tags: [...spec.tags],
  };
  const m = makeAlly(id, seat, spec.life, {
    name,
    capacity: spec.life,
    strength: spec.strength,
    bleedAmount: spec.bleed,
    attached: [self],
    ...over,
  });
  seatOf(state, seat).minions.push(m);
  return m;
}

function attachCompiledRetainer(
  bearer: MinionState,
  id: string,
  name: string,
  mode: "basic" | "superior" = "basic",
): PermanentInPlay {
  const h = testRegistry[name]!;
  const entrySpec = h.permanentEntry!(mode);
  const p: PermanentInPlay = {
    card: { id, name },
    controller: bearer.controller,
    owner: bearer.controller,
    locked: false,
    usedThisPhase: false,
    statics: { ...entrySpec.statics },
    tags: [...entrySpec.tags],
    ...(entrySpec.life !== undefined ? { life: entrySpec.life } : {}),
  };
  bearer.attached.push(p);
  return p;
}

function permEntry(
  id: string,
  name: string,
  controller: SeatId,
  over: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  const h = testRegistry[name];
  return {
    card: { id, name },
    controller,
    owner: controller,
    locked: false,
    usedThisPhase: false,
    statics: { ...(h?.permanentStatics ?? {}) },
    tags: [...(h?.permanentTags ?? [])],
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

function setUnlockPhase(state: GameState, seat: SeatId = "Alice"): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("expected turn frame");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.unlockDone = false;
  tf.edgeDone = true;
  tf.unlockAbilitiesDone = false;
  tf.unlockOthersDone = [];
}

function fourSeatGame(): GameState {
  const state = threeSeatGame();
  state.seats.push({
    id: "Dave",
    pool: 10,
    hand: [],
    library: [{ id: "d-lib-1", name: "Govern the Unaligned" }],
    crypt: [],
    uncontrolled: [],
    ashHeap: [],
    minions: [makeMinion("D1", "Dave", { blood: 5, capacity: 5 })],
    permanents: [],
    ousted: false,
  } as unknown as GameState["seats"][number]);
  return state;
}

// ===========================================================================
// 1. Dance of the Dead (102314)
// ===========================================================================
describe("Dance of the Dead (102314)", () => {
  it("enforces printed Path of Death and the Soul, 0 cost, +1 stealth, and 4 counters on entry", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", path: DEATH, blood: 3 });
    seatOf(state, "Alice").pool = 2;
    seatOf(state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    // Negative actors: no path, wrong path, non-Sabbat with stored path, undead ally.
    seatOf(state, "Alice").minions.push(
      makeMinion("Vno", "Alice", { sect: "sabbat", blood: 5 }),
      makeMinion("Vcath", "Alice", { sect: "sabbat", path: CATHARI, blood: 5 }),
      makeMinion("Vcam", "Alice", { sect: "camarilla", path: DEATH, blood: 5 }),
    );
    putAlly(state, "Alice", "fio", "Fiorella, Empty One");

    const engine = new VtesEngine(state, testRegistry);
    const opts = loose(engine).filter((o) => o.kind === "playCard" && o.name === "Dance of the Dead");
    expect(opts.map((o) => o.minion)).toEqual(["V1"]);
    expect(opts[0]!.cost).toEqual({ blood: 0, pool: 0 });

    engine.choose(opts[0]!.id);
    settleCardPlay(engine, state);
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
    finishAction(engine, state);

    const inPlay = seatOf(state, "Alice").permanents.find((p) => p.card.id === "dod");
    expect(inPlay).toBeDefined();
    expect(inPlay!.counters).toBe(4);
    expect(find(state, "V1").blood).toBe(3);
    expect(seatOf(state, "Alice").pool).toBe(2);
  });

  it("blocked Dance of the Dead goes to ash heap without entering play", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH, blood: 5 });
    find(state, "M").attached.push(permEntry("int1", "KRCG News Radio", "Bob", { statics: { intercept: 1 } }));
    seatOf(state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });

    const engine = new VtesEngine(state, testRegistry);
    const play = optionIds(engine).find((o) => o.startsWith("play:Dance of the Dead"))!;
    engine.choose(play);
    advance(engine, (d) => d.options.some((o) => o.id === "block:M"));
    engine.choose("block:M");
    finishAction(engine, state);

    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "dod")).toBe(false);
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "dod")).toBe(true);
  });

  it("is Unique: bars own second copy and contests a rival copy", () => {
    const ownState = threeSeatGame();
    Object.assign(find(ownState, "V1"), { sect: "sabbat", path: DEATH });
    seatOf(ownState, "Alice").permanents.push(permEntry("dod1", "Dance of the Dead", "Alice", { counters: 4 }));
    seatOf(ownState, "Alice").hand.push({ id: "dod2", name: "Dance of the Dead" });
    const ownEng = new VtesEngine(ownState, testRegistry);
    expect(optionIds(ownEng).some((o) => o.startsWith("play:Dance of the Dead"))).toBe(false);

    const rivalState = threeSeatGame();
    Object.assign(find(rivalState, "V1"), { sect: "sabbat", path: DEATH });
    seatOf(rivalState, "Bob").permanents.push(permEntry("dodBob", "Dance of the Dead", "Bob", { counters: 4 }));
    seatOf(rivalState, "Alice").hand.push({ id: "dodAlice", name: "Dance of the Dead" });
    const rivalEng = new VtesEngine(rivalState, testRegistry);
    const play = optionIds(rivalEng).find((o) => o.startsWith("play:Dance of the Dead"))!;
    expect(play).toBeDefined();
    rivalEng.choose(play);
    finishAction(rivalEng, rivalState);
    expect(rivalState.eventLog.some((e) => e.type === "ContestBegan" && e.name === "Dance of the Dead")).toBe(true);
  });

  it("burns 1 counter once each combat for maneuver or press on acting/blocking wraith or zombie ally, not vampires/non-undead/opponents, and burns when empty", () => {
    function combatBoard(
      who: "wraith" | "zombie" | "blockingZombie" | "vampire" | "mortalAlly" | "opponentZombie",
      counters = 4,
    ) {
      const state = threeSeatGame();
      seatOf(state, "Alice").permanents.push(permEntry("dod", "Dance of the Dead", "Alice", { counters }));
      let actingSeat: SeatId = "Alice";
      let actingId = "V1";
      let blockerId = "M";
      if (who === "wraith") {
        putAlly(state, "Alice", "u1", "Fiorella, Empty One", "basic", { blood: 3, capacity: 3 });
        actingId = "u1";
      } else if (who === "zombie") {
        putAlly(state, "Alice", "u1", "Gravebound Drone", "basic", { blood: 3, capacity: 3 });
        actingId = "u1";
      } else if (who === "mortalAlly") {
        putAlly(state, "Alice", "pa1", "Political Ally", "basic", { blood: 3, capacity: 3 });
        actingId = "pa1";
      } else if (who === "opponentZombie") {
        putAlly(state, "Bob", "bobZ", "Gravebound Drone", "basic", { blood: 3, capacity: 3 });
        blockerId = "bobZ";
      } else if (who === "blockingZombie") {
        // In threeSeatGame (Alice -> Bob -> Carol -> Alice), Carol's prey is Alice.
        const tf = state.frames[0]!;
        if (tf.kind === "turn") tf.seat = "Carol";
        actingSeat = "Carol";
        actingId = "N";
        putAlly(state, "Alice", "aliceZ", "Gravebound Drone", "basic", { blood: 3, capacity: 3 });
        blockerId = "aliceZ";
      }
      const engine = new VtesEngine(state, testRegistry);
      engine.choose(`bleed:${actingId}`);
      advance(engine, (d) => d.options.some((o) => o.id === `block:${blockerId}`));
      engine.choose(`block:${blockerId}`);
      advance(engine, (d) => d.window === "combat.range" && d.seat === "Alice");
      void actingSeat;
      return { state, engine };
    }

    // Positive: acting wraith gets maneuver and spends it to go to long range; once-each-combat enforced.
    const wraith = combatBoard("wraith", 4);
    const manId = "ability:Dance of the Dead:dod:combatgrant:maneuver:u1";
    const pressId = "ability:Dance of the Dead:dod:combatgrant:press:u1";
    expect(optionIds(wraith.engine)).toContain(manId);
    expect(optionIds(wraith.engine)).toContain(pressId);
    wraith.engine.choose(manId);
    expect(seatOf(wraith.state, "Alice").permanents.find((p) => p.card.id === "dod")!.counters).toBe(3);
    // Once each combat: no second offer in same combat.
    expect(optionIds(wraith.engine).some((o) => o.startsWith("ability:Dance of the Dead"))).toBe(false);
    expect(optionIds(wraith.engine)).toContain("maneuver:credit");
    wraith.engine.choose("maneuver:credit");
    expect(combatFrame(wraith.state).range).toBe("long");
    finishAction(wraith.engine, wraith.state);

    // Positive: blocking zombie ally controlled by Alice gets press and can spend last counter -> burns Dance of the Dead.
    const blocking = combatBoard("blockingZombie", 1);
    const blockPress = "ability:Dance of the Dead:dod:combatgrant:press:aliceZ";
    expect(optionIds(blocking.engine)).toContain(blockPress);
    blocking.engine.choose(blockPress);
    expect(seatOf(blocking.state, "Alice").permanents.some((p) => p.card.id === "dod")).toBe(false);
    expect(seatOf(blocking.state, "Alice").ashHeap?.some((c) => c.id === "dod")).toBe(true);
    advance(blocking.engine, (d) => d.window === "combat.press" && d.seat === "Alice");
    expect(optionIds(blocking.engine)).toContain("press:continue");

    // Negatives: vampire, non-undead ally, opponent's zombie ally.
    for (const neg of ["vampire", "mortalAlly", "opponentZombie"] as const) {
      const { engine } = combatBoard(neg, 4);
      expect(optionIds(engine).some((o) => o.startsWith("ability:Dance of the Dead")), neg).toBe(false);
    }

    // External counter depletion to 0 also burns Dance of the Dead via burnWhenCountersEmpty.
    const ext = threeSeatGame();
    seatOf(ext, "Alice").permanents.push(permEntry("dodExt", "Dance of the Dead", "Alice", { counters: 1 }));
    const extEng = new VtesEngine(ext, testRegistry);
    extEng.addCounters("dodExt", -1);
    extEng.decision();
    expect(seatOf(ext, "Alice").permanents.some((p) => p.card.id === "dodExt")).toBe(false);
    expect(seatOf(ext, "Alice").ashHeap?.some((c) => c.id === "dodExt")).toBe(true);
  });

  it("can be used again in a second combat while counters remain", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(permEntry("dod", "Dance of the Dead", "Alice", { counters: 3 }));
    putAlly(state, "Alice", "z1", "Gravebound Drone", "basic", { blood: 4, capacity: 4 });
    putAlly(state, "Alice", "z2", "Gravebound Drone", "basic", { blood: 4, capacity: 4 });
    const engine = new VtesEngine(state, testRegistry);

    // Combat 1: z1 uses Dance of the Dead.
    engine.choose("bleed:z1");
    advance(engine, (d) => d.options.some((o) => o.id === "block:M"));
    engine.choose("block:M");
    advance(engine, (d) => d.window === "combat.range" && d.seat === "Alice");
    engine.choose("ability:Dance of the Dead:dod:combatgrant:maneuver:z1");
    expect(optionIds(engine).some((o) => o.startsWith("ability:Dance of the Dead"))).toBe(false);
    finishAction(engine, state);

    // Combat 2: z2 can use Dance of the Dead again.
    engine.choose("bleed:z2");
    advance(engine, (d) => d.options.some((o) => o.id === "block:W"));
    engine.choose("block:W");
    advance(engine, (d) => d.window === "combat.range" && d.seat === "Alice");
    expect(optionIds(engine)).toContain("ability:Dance of the Dead:dod:combatgrant:maneuver:z2");
  });
});

// ===========================================================================
// 2. Fiorella, Empty One (102322)
// ===========================================================================
describe("Fiorella, Empty One (102322)", () => {
  it("enforces Path of Death and the Soul, 1 pool cost, +1 stealth recruit, Unique, and printed stats", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", path: DEATH });
    seatOf(state, "Alice").minions.push(makeMinion("Vno", "Alice", { sect: "sabbat" }));
    // With a +1 pool ally tax (cost 2) and only 1 pool, Alice cannot afford Fiorella.
    seatOf(state, "Alice").pool = 1;
    v1.attached.push(permEntry("ptax", "Tax", "Alice", {
      statics: { playCostMods: [{ amount: 1, pays: "pool", cardTypes: ["ally"] }] },
    }));
    seatOf(state, "Alice").hand.push({ id: "fio1", name: "Fiorella, Empty One" });
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).some((o) => o.startsWith("play:Fiorella, Empty One"))).toBe(false);

    // Remove tax and give 2 pool: only Death-and-the-Soul V1 can recruit, paying 1 pool.
    v1.attached = v1.attached.filter((p) => p.card.id !== "ptax");
    seatOf(state, "Alice").pool = 2;
    const opts = loose(engine).filter((o) => o.kind === "playCard" && o.name === "Fiorella, Empty One");
    expect(opts.map((o) => o.minion)).toEqual(["V1"]);
    expect(opts[0]!.cost).toEqual({ blood: 0, pool: 1 });
    engine.choose(opts[0]!.id);
    settleCardPlay(engine, state);
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
    finishAction(engine, state);

    expect(seatOf(state, "Alice").pool).toBe(1);
    const fio = find(state, "fio1");
    expect(fio.kind).toBe("ally");
    expect(fio.blood).toBe(1);
    expect(fio.strength).toBe(1);
    expect(fio.bleedAmount).toBe(1);
    expect(fio.cannotActThisTurn).toBe(true);
    expect(minionTags(fio)).toContain("wraith");
    expect(isUndeadAlly(fio)).toBe(true);

    // Unique: second copy cannot be played by Alice while she controls Fiorella.
    seatOf(state, "Alice").pool = 5;
    find(state, "V1").locked = false;
    seatOf(state, "Alice").hand.push({ id: "fio2", name: "Fiorella, Empty One" });
    expect(optionIds(engine).some((o) => o.startsWith("play:Fiorella, Empty One"))).toBe(false);
  });

  it("ANK 20180517: Fiorella can lock to use her ability the turn she was recruited while still barred from acting", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH });
    putAlly(state, "Alice", "z1", "Gravebound Drone");
    seatOf(state, "Alice").pool = 5;
    seatOf(state, "Alice").hand.push({ id: "fio1", name: "Fiorella, Empty One" });
    const engine = new VtesEngine(state, testRegistry);

    engine.choose(optionIds(engine).find((o) => o.startsWith("play:Fiorella, Empty One"))!);
    finishAction(engine, state);

    // Recruited this turn: Fiorella cannot bleed...
    expect(optionIds(engine)).not.toContain("bleed:fio1");
    // ...but CAN lock to give another undead ally +1 stealth when needed!
    engine.choose("bleed:z1");
    advance(engine, (d) => d.options.some((o) => o.id === "block:M"));
    engine.choose("block:M");
    advance(engine, (d) => d.window === "action.effects" && d.seat === "Alice");

    const id = "ability:Fiorella, Empty One:fio1:grant:stealth:z1";
    expect(optionIds(engine)).toContain(id);
    engine.choose(id);
    expect(find(state, "fio1").locked).toBe(true);
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
  });

  it("locks for +1 intercept on another blocking wraith or zombie ally when needed, with negative controls", () => {
    // Carol's prey is Alice in threeSeatGame (Alice -> Bob -> Carol -> Alice).
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Carol";
    // Carol bleeds Alice with +1 stealth so Alice's 0-intercept blocker needs +1 intercept.
    find(state, "N").attached.push(permEntry("st1", "Secure Haven", "Carol", { statics: { stealth: 1 } }));
    putAlly(state, "Alice", "fio", "Fiorella, Empty One");
    putAlly(state, "Alice", "z1", "Gravebound Drone");
    putAlly(state, "Alice", "pa1", "Political Ally");

    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:N");
    advance(engine, (d) => d.options.some((o) => o.id === "block:z1"));
    engine.choose("block:z1");
    advance(engine, (d) => d.window === "action.effects" && d.seat === "Alice");

    const intId = "ability:Fiorella, Empty One:fio:grant:intercept:z1";
    expect(optionIds(engine)).toContain(intId);
    engine.choose(intId);
    expect(find(state, "fio").locked).toBe(true);
    expect(currentIntercept(state, actionFrame(state).actionId, "z1")).toBe(1);

    // Negative: self-blocking Fiorella cannot give intercept to herself.
    const negSelf = threeSeatGame();
    if (negSelf.frames[0]!.kind === "turn") negSelf.frames[0]!.seat = "Carol";
    find(negSelf, "N").attached.push(permEntry("st1", "Secure Haven", "Carol", { statics: { stealth: 1 } }));
    putAlly(negSelf, "Alice", "fio", "Fiorella, Empty One");
    const negSelfEng = new VtesEngine(negSelf, testRegistry);
    negSelfEng.choose("bleed:N");
    advance(negSelfEng, (d) => d.options.some((o) => o.id === "block:fio"));
    negSelfEng.choose("block:fio");
    advance(negSelfEng, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(optionIds(negSelfEng).some((o) => o.includes("Fiorella"))).toBe(false);

    // Negative: non-undead ally blocking gets no offer.
    const negMortal = threeSeatGame();
    if (negMortal.frames[0]!.kind === "turn") negMortal.frames[0]!.seat = "Carol";
    find(negMortal, "N").attached.push(permEntry("st1", "Secure Haven", "Carol", { statics: { stealth: 1 } }));
    putAlly(negMortal, "Alice", "fio", "Fiorella, Empty One");
    putAlly(negMortal, "Alice", "pa1", "Political Ally");
    const negMortalEng = new VtesEngine(negMortal, testRegistry);
    negMortalEng.choose("bleed:N");
    advance(negMortalEng, (d) => d.options.some((o) => o.id === "block:pa1"));
    negMortalEng.choose("block:pa1");
    advance(negMortalEng, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(optionIds(negMortalEng).some((o) => o.includes("Fiorella"))).toBe(false);

    // Negative: p. 26 not needed when stealth is 0 and intercept is already 0.
    const notNeeded = threeSeatGame();
    if (notNeeded.frames[0]!.kind === "turn") notNeeded.frames[0]!.seat = "Carol";
    putAlly(notNeeded, "Alice", "fio", "Fiorella, Empty One");
    putAlly(notNeeded, "Alice", "z1", "Gravebound Drone");
    const nnEng = new VtesEngine(notNeeded, testRegistry);
    nnEng.choose("bleed:N");
    advance(nnEng, (d) => d.options.some((o) => o.id === "block:z1"));
    nnEng.choose("block:z1");
    advance(nnEng, (d) => d.window === "action.effects" && d.seat === "Alice");
    expect(optionIds(nnEng).some((o) => o.includes("Fiorella"))).toBe(false);
  });
});

// ===========================================================================
// 3. Freakish Conglomeration (102324)
// ===========================================================================
describe("Freakish Conglomeration (102324)", () => {
  it("enforces Path, 2 blood cost, [obl]/[tha] basic (3 life) vs [OBL]/[THA] superior (4 life), 3 strength, 1 bleed, non-unique", () => {
    for (const [disc, expectedLevel, expectedLife] of [
      [{ obl: "basic" as const }, "basic", 3],
      [{ tha: "basic" as const }, "basic", 3],
      [{ obl: "superior" as const }, "superior", 4],
      [{ tha: "superior" as const }, "superior", 4],
    ] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH, blood: 1, disciplines: disc });
      seatOf(state, "Alice").hand.push({ id: "fc1", name: "Freakish Conglomeration" });
      const engine = new VtesEngine(state, testRegistry);
      // 1 blood: barred by 2 blood cost.
      expect(optionIds(engine).some((o) => o.startsWith("play:Freakish Conglomeration"))).toBe(false);

      // 2 blood: playable.
      find(state, "V1").blood = 2;
      const opts = loose(engine).filter((o) => o.kind === "playCard" && o.name === "Freakish Conglomeration");
      expect(opts.some((o) => o.mode === expectedLevel)).toBe(true);
      if (expectedLevel === "basic") expect(opts.some((o) => o.mode === "superior")).toBe(false);
      const chosen = opts.find((o) => o.mode === expectedLevel)!;
      expect(chosen.cost).toEqual({ blood: 2, pool: 0 });
      engine.choose(chosen.id);
      settleCardPlay(engine, state);
      expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
      finishAction(engine, state);

      expect(find(state, "V1").blood).toBe(0);
      const ally = find(state, "fc1");
      expect(ally.blood).toBe(expectedLife);
      expect(ally.capacity).toBe(expectedLife);
      expect(ally.strength).toBe(3);
      expect(ally.bleedAmount).toBe(1);
      expect(minionTags(ally)).toContain("zombie");
    }

    // Negative: without Path or without obl/tha, not playable.
    const noDisc = threeSeatGame();
    Object.assign(find(noDisc, "V1"), { sect: "sabbat", path: DEATH, blood: 5, disciplines: { dom: "superior" } });
    seatOf(noDisc, "Alice").hand.push({ id: "fc1", name: "Freakish Conglomeration" });
    expect(optionIds(new VtesEngine(noDisc, testRegistry)).some((o) => o.startsWith("play:Freakish Conglomeration"))).toBe(false);
  });

  it("LSJ 20011204-3: when played, Freakish Conglomeration counts as requiring only the Discipline used ([obl] vs [tha])", () => {
    const h = testRegistry["Freakish Conglomeration"]!;
    expect(h.requiresDisciplines!("basic", "obl")).toEqual(["obl"]);
    expect(h.requiresDisciplines!("basic", "tha")).toEqual(["tha"]);
    expect(h.requiresDisciplines!("superior", "obl")).toEqual(["obl"]);
    expect(h.requiresDisciplines!("superior", "tha")).toEqual(["tha"]);

    // Live play-cost modifier taxing Blood Sorcery cards (+1 blood) taxes [tha] play (3 blood) but NOT [obl] play (2 blood).
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", path: DEATH, blood: 2, disciplines: { obl: "basic", tha: "basic" } });
    v1.attached.push(permEntry("tax", "Tax", "Alice", {
      statics: { playCostMods: [{ amount: 1, pays: "blood", requiresDiscipline: ["tha"] }] },
    }));
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Freakish Conglomeration" });
    const engine = new VtesEngine(state, testRegistry);
    const opts = loose(engine).filter((o) => o.kind === "playCard" && o.name === "Freakish Conglomeration");
    expect(opts.some((o) => o.params["variant"] === "obl" && o.cost?.blood === 2)).toBe(true);
    expect(opts.some((o) => o.params["variant"] === "tha")).toBe(false);
  });

  it("PIB 20130704: in hand, library, or ash heap, Freakish Conglomeration counts as requiring both Oblivion and Blood Sorcery", () => {
    const h = testRegistry["Freakish Conglomeration"]!;
    expect(h.requiresDisciplines!(null)).toEqual(["obl", "tha"]);
  });

  it("LSJ 20110121: controller orders Freakish Conglomeration's mandatory 1-life unlock burn with Burial Site Hunting Ground", () => {
    // Order A: Burial Site Hunting Ground first (1 -> 2), then Freakish Conglomeration upkeep (2 -> 1) -> SURVIVES!
    const survive = threeSeatGame();
    putAlly(survive, "Alice", "fc1", "Freakish Conglomeration", "basic", { blood: 1, capacity: 3 });
    seatOf(survive, "Alice").permanents.push(permEntry("bshg", "Burial Site Hunting Ground", "Alice"));
    setUnlockPhase(survive, "Alice");
    const engA = new VtesEngine(survive, testRegistry);

    const dpA = engA.decision()!;
    expect(dpA.window).toBe("turn.unlock");
    expect(dpA.options.some((o) => o.id === "unlockEffect:fc1:burnLife")).toBe(true);
    expect(dpA.options.some((o) => o.id === "pass")).toBe(false);
    const healOpt = dpA.options.find((o) => o.id === "ability:Burial Site Hunting Ground:bshg:life:fc1");
    expect(healOpt).toBeDefined();
    engA.choose(healOpt!.id);
    expect(find(survive, "fc1").blood).toBe(2);
    // Still cannot pass until mandatory upkeep resolves.
    expect(optionIds(engA)).not.toContain("pass");
    engA.choose("unlockEffect:fc1:burnLife");
    expect(find(survive, "fc1").blood).toBe(1);
    expect(optionIds(engA)).toContain("pass");

    // Order B: upkeep first (1 -> 0) -> Freakish Conglomeration burns!
    const die = threeSeatGame();
    putAlly(die, "Alice", "fc1", "Freakish Conglomeration", "basic", { blood: 1, capacity: 3 });
    seatOf(die, "Alice").permanents.push(permEntry("bshg", "Burial Site Hunting Ground", "Alice"));
    setUnlockPhase(die, "Alice");
    const engB = new VtesEngine(die, testRegistry);
    engB.choose("unlockEffect:fc1:burnLife");
    engB.decision();
    expect(seatOf(die, "Alice").minions.some((m) => m.id === "fc1")).toBe(false);

    // Does NOT fire during opponent's unlock phase; DOES fire on new controller after control change.
    const stolen = threeSeatGame();
    putAlly(stolen, "Alice", "fc1", "Freakish Conglomeration", "basic", { blood: 3, capacity: 3 });
    setUnlockPhase(stolen, "Bob");
    const engS = new VtesEngine(stolen, testRegistry);
    engS.decision();
    expect(find(stolen, "fc1").blood).toBe(3);
    engS.changeMinionControl("fc1", "Bob");
    setUnlockPhase(stolen, "Bob");
    const dpBob = engS.decision()!;
    expect(dpBob.seat).toBe("Bob");
    expect(dpBob.options.some((o) => o.id === "unlockEffect:fc1:burnLife")).toBe(true);
    engS.choose("unlockEffect:fc1:burnLife");
    expect(find(stolen, "fc1").blood).toBe(2);
  });

  it("can enter combat with any ready minion as a (D) action, respecting torpor, Secure Haven, and once-per-turn", () => {
    const state = threeSeatGame();
    putAlly(state, "Alice", "fc1", "Freakish Conglomeration");
    putAlly(state, "Bob", "pa1", "Political Ally");
    find(state, "W").inTorpor = true;
    find(state, "M").attached.push(permEntry("sh", "Secure Haven", "Bob", { statics: { untargetableByOthers: true } }));

    const engine = new VtesEngine(state, testRegistry);
    const rushes = optionIds(engine).filter((o) => o.startsWith("act:Freakish Conglomeration:fc1:"));
    expect(rushes).toContain("act:Freakish Conglomeration:fc1:pa1");
    expect(rushes).not.toContain("act:Freakish Conglomeration:fc1:W"); // torpor
    expect(rushes).not.toContain("act:Freakish Conglomeration:fc1:M"); // Secure Haven

    engine.choose("act:Freakish Conglomeration:fc1:pa1");
    expect(actionFrame(state).directed).toBe(true);
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(0);
    advance(engine, (d) => d.window === "combat.range");
    expect(combatFrame(state).acting).toBe("fc1");
    expect(combatFrame(state).opposing).toBe("pa1");
  });
});

// ===========================================================================
// 4. Gravebound Drone (102326)
// ===========================================================================
describe("Gravebound Drone (102326)", () => {
  it("enforces Path, 2 blood cost, [obl]/[OBL] modes, and zombie stats (2 life, 1 strength, 1 bleed)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH, blood: 1, disciplines: { obl: "superior" } });
    seatOf(state, "Alice").hand.push({ id: "gd1", name: "Gravebound Drone" });
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).some((o) => o.startsWith("play:Gravebound Drone"))).toBe(false);

    find(state, "V1").blood = 2;
    const sup = optionIds(engine).find((o) => o.startsWith("play:Gravebound Drone:superior"))!;
    expect(sup).toBeDefined();
    engine.choose(sup);
    finishAction(engine, state);

    const gd = find(state, "gd1");
    expect(gd.blood).toBe(2);
    expect(gd.strength).toBe(1);
    expect(gd.bleedAmount).toBe(1);
    expect(minionTags(gd)).toContain("zombie");
  });

  it("[obl] burns 1 life to prevent 1 damage to another copy you control in combat (even if locked, repeatable, sacrifices last life), and not for self/non-copy/opponent/retainer", () => {
    const state = threeSeatGame();
    putAlly(state, "Alice", "gd1", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    putAlly(state, "Alice", "gd2", "Gravebound Drone", "basic", { blood: 2, capacity: 2, locked: true });
    putAlly(state, "Bob", "bobGd", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    find(state, "M").strength = 2; // deals 2 hand damage to gd1

    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:gd1");
    advance(engine, (d) => d.options.some((o) => o.id === "block:M"));
    engine.choose("block:M");
    advance(engine, (d) => d.window === "combat.damageResolution" && d.seat === "Alice");

    // gd2 (locked!) can prevent damage to gd1; gd1 cannot prevent damage to itself; Bob's copy cannot prevent Alice's.
    expect(optionIds(engine)).toContain("ability:Gravebound Drone:gd2:copyprevent");
    expect(optionIds(engine)).not.toContain("ability:Gravebound Drone:gd1:copyprevent");
    engine.choose("ability:Gravebound Drone:gd2:copyprevent");
    expect(find(state, "gd2").blood).toBe(1);
    // Repeatable: burn gd2's last life to prevent the 2nd point, burning gd2 while gd1 stays at 2 life!
    expect(optionIds(engine)).toContain("ability:Gravebound Drone:gd2:copyprevent");
    engine.choose("ability:Gravebound Drone:gd2:copyprevent");
    finishAction(engine, state);
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "gd2")).toBe(false);
    expect(find(state, "gd1").blood).toBe(2);

    // Negative: retainer damage packet on another Gravebound Drone must NOT offer copyprevent.
    const retState = threeSeatGame();
    const g1 = putAlly(retState, "Alice", "gd1", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    putAlly(retState, "Alice", "gd2", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    attachCompiledRetainer(g1, "rv1", "Raven Spy");
    const retEng = new VtesEngine(retState, testRegistry);
    retEng.choose("bleed:gd1");
    advance(retEng, (d) => d.options.some((o) => o.id === "block:M"));
    retEng.choose("block:M");
    advance(retEng, (d) => d.window === "combat.beforeRange");
    const cf = combatFrame(retState);
    cf.step = "damageResolution";
    cf.pendingDamage = [{ minion: "gd1", amount: 1, source: "M", aggravated: false, retainer: "rv1" }];
    (cf as unknown as { damageCycle: unknown }).damageCycle = undefined;
    expect(optionIds(retEng)).not.toContain("ability:Gravebound Drone:gd2:copyprevent");
  });

  it("cannot have or use equipment (hand equip, minion equip, locquipment), but CAN employ a retainer", () => {
    const state = threeSeatGame();
    const gd = putAlly(state, "Alice", "gd1", "Gravebound Drone");
    find(state, "V1").attached.push(permEntry("gun", ".44 Magnum", "Alice", { tags: ["equipment", "weapon", "gun"] }));
    seatOf(state, "Alice").pool = 10;
    seatOf(state, "Alice").hand.push(
      { id: "kv", name: "Kevlar Vest" },
      { id: "rs", name: "Raven Spy" },
    );
    const engine = new VtesEngine(state, testRegistry);
    const ids = optionIds(engine);
    // Positive control: V1 can equip Kevlar Vest; gd1 cannot.
    expect(ids.some((o) => o.startsWith("play:Kevlar Vest:") && o.includes(":V1:"))).toBe(true);
    expect(ids.some((o) => o.startsWith("play:Kevlar Vest:") && o.includes(":gd1:"))).toBe(false);
    // Cannot equip from another minion (V1's .44 Magnum).
    expect(ids.some((o) => o.startsWith("equip:gd1:"))).toBe(false);
    // locquipmentTargets excludes gd1.
    const lm = permEntry("lm", "Living Manse", "Alice");
    expect(locquipmentTargets(state, "Alice", lm, "V1", testRegistry).map((m) => m.id)).not.toContain("gd1");
    // Positive contrast: retainers are NOT barred (card says "equipment" only).
    Object.assign(gd, { disciplines: { ani: "basic" }, blood: 2 });
    expect(optionIds(engine).some((o) => o.startsWith("play:Raven Spy:") && o.includes(":gd1:"))).toBe(true);
  });

  it("[OBL] burns 1 life from another copy you control during its bleed action for +1 bleed (repeatable; basic copy does not have it)", () => {
    // Superior Drone bleeding can burn life from a basic copy (even burning its last life).
    const state = threeSeatGame();
    putAlly(state, "Alice", "gdSup", "Gravebound Drone", "superior", { blood: 2, capacity: 2 });
    putAlly(state, "Alice", "gdBas", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    putAlly(state, "Bob", "bobGd", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    const engine = new VtesEngine(state, testRegistry);

    engine.choose("bleed:gdSup");
    const boostId = "ability:Gravebound Drone:gdSup:copybleed:gdBas";
    expect(optionIds(engine)).toContain(boostId);
    expect(optionIds(engine)).not.toContain("ability:Gravebound Drone:gdSup:copybleed:gdSup");
    expect(optionIds(engine)).not.toContain("ability:Gravebound Drone:gdSup:copybleed:bobGd");

    engine.choose(boostId);
    expect(currentBleed(state, actionFrame(state))).toBe(2);
    expect(find(state, "gdBas").blood).toBe(1);
    // Repeatable: burn gdBas's last life -> +1 more bleed (total 3) and gdBas burns.
    engine.choose(boostId);
    expect(currentBleed(state, actionFrame(state))).toBe(3);
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "gdBas")).toBe(false);
    finishAction(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(7);

    // Negative: basic Drone bleeding has NO copybleed.
    const basState = threeSeatGame();
    putAlly(basState, "Alice", "gdBas", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
    putAlly(basState, "Alice", "gdSup", "Gravebound Drone", "superior", { blood: 2, capacity: 2 });
    const basEng = new VtesEngine(basState, testRegistry);
    basEng.choose("bleed:gdBas");
    expect(optionIds(basEng).some((o) => o.includes("copybleed"))).toBe(false);
  });
});

// ===========================================================================
// 5. Heartrender (102327)
// ===========================================================================
describe("Heartrender (102327)", () => {
  it("enforces Path, 1 pool cost, Unique, wraith stats, and burns a non-wraith non-zombie ally or real compiled retainer (+1 stealth D), excluding undead/non-retainers/untargetable", () => {
    // Recruit checks.
    const rec = threeSeatGame();
    const recV1 = find(rec, "V1");
    Object.assign(recV1, { sect: "sabbat", path: DEATH });
    seatOf(rec, "Alice").pool = 1;
    recV1.attached.push(permEntry("ptax", "Tax", "Alice", {
      statics: { playCostMods: [{ amount: 1, pays: "pool", cardTypes: ["ally"] }] },
    }));
    seatOf(rec, "Alice").hand.push({ id: "hr1", name: "Heartrender" });
    const recEng = new VtesEngine(rec, testRegistry);
    expect(optionIds(recEng).some((o) => o.startsWith("play:Heartrender"))).toBe(false);
    recV1.attached = recV1.attached.filter((p) => p.card.id !== "ptax");
    seatOf(rec, "Alice").pool = 2;
    const hrOpt = loose(recEng).find((o) => o.kind === "playCard" && o.name === "Heartrender")!;
    expect(hrOpt.cost).toEqual({ blood: 0, pool: 1 });
    recEng.choose(hrOpt.id);
    finishAction(recEng, rec);
    expect(seatOf(rec, "Alice").pool).toBe(1);
    expect(find(rec, "hr1").blood).toBe(1);
    expect(find(rec, "hr1").cannotActThisTurn).toBe(true);
    expect(minionTags(find(rec, "hr1"))).toContain("wraith");

    // Target filtering + real compiled retainers (no hand-written "retainer" tag!).
    const state = threeSeatGame();
    putAlly(state, "Alice", "hr", "Heartrender");
    seatOf(state, "Alice").permanents.push(permEntry("ca", "Cursed Abattoir", "Alice", { counters: 0 }));
    // Eligible allies: Political Ally, War Ghoul (ghoul != wraith/zombie).
    putAlly(state, "Bob", "pa", "Political Ally");
    putAlly(state, "Bob", "wg", "War Ghoul");
    // Ineligible allies: wraith, zombie, untargetable ally.
    putAlly(state, "Bob", "fio", "Fiorella, Empty One");
    putAlly(state, "Bob", "gd", "Gravebound Drone");
    const prot = putAlly(state, "Bob", "prot", "Political Ally");
    prot.attached.push(permEntry("sh", "Secure Haven", "Bob", { statics: { untargetableByOthers: true } }));
    // Eligible real compiled retainers: Raven Spy (animal) on ready M, J. S. Simmons (mortal) on torpid W.
    attachCompiledRetainer(find(state, "M"), "rv", "Raven Spy");
    find(state, "W").inTorpor = true;
    attachCompiledRetainer(find(state, "W"), "js", "J. S. Simmons, Esq.");
    // Ineligible retainers & non-retainers: Zombie retainer, Charigger (wraith retainer), Kevlar Vest (equipment), Blood Doll (master).
    attachCompiledRetainer(find(state, "M"), "zr", "Zombie");
    attachCompiledRetainer(find(state, "M"), "ch", "Charigger, The Axe");
    find(state, "M").attached.push(permEntry("kv", "Kevlar Vest", "Bob"));
    find(state, "M").attached.push(permEntry("bd", "Blood Doll", "Bob", { tags: [] }));

    const engine = new VtesEngine(state, testRegistry);
    const rends = optionIds(engine).filter((o) => o.startsWith("act:Heartrender:hr:rend:"));
    expect(rends).toContain("act:Heartrender:hr:rend:hr:pa");
    expect(rends).toContain("act:Heartrender:hr:rend:hr:wg");
    expect(rends).toContain("act:Heartrender:hr:rend:hr:rv");
    expect(rends).toContain("act:Heartrender:hr:rend:hr:js");
    // Negatives:
    expect(rends.some((o) => o.endsWith(":hr"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":fio"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":gd"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":prot"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":zr"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":ch"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":kv"))).toBe(false);
    expect(rends.some((o) => o.endsWith(":bd"))).toBe(false);

    // Execute burning the real Raven Spy retainer.
    engine.choose("act:Heartrender:hr:rend:hr:rv");
    expect(actionFrame(state).directed).toBe(true);
    expect(actionFrame(state).target).toBe("Bob");
    expect(currentStealth(state, actionFrame(state).actionId)).toBe(1);
    finishAction(engine, state);

    expect(find(state, "M").attached.some((p) => p.card.id === "rv")).toBe(false);
    expect(seatOf(state, "Bob").ashHeap?.some((c) => c.id === "rv")).toBe(true);
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "hr")).toBe(false);
    expect((seatOf(state, "Alice").ashHeap ?? []).some((c) => c.id === "hr")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === "hr")).toBe(true);
  });

  it("blocked Heartrender is NOT removed from the game; ANK 20210124 fizzle when target retainer left play mid-action", () => {
    // Blocked: enters combat, Heartrender is not removed before resolution.
    const blk = threeSeatGame();
    putAlly(blk, "Alice", "hr", "Heartrender", "basic", { blood: 3, capacity: 3 });
    putAlly(blk, "Bob", "pa", "Political Ally");
    find(blk, "M").attached.push(permEntry("int1", "KRCG News Radio", "Bob", { statics: { intercept: 1 } }));
    const blkEng = new VtesEngine(blk, testRegistry);
    blkEng.choose("act:Heartrender:hr:rend:hr:pa");
    advance(blkEng, (d) => d.options.some((o) => o.id === "block:M"));
    blkEng.choose("block:M");
    advance(blkEng, (d) => d.window === "combat.range");
    expect(blk.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === "hr")).toBe(false);
    expect(find(blk, "pa")).toBeDefined();

    // Fizzle: target retainer leaves play before resolution -> does NOT throw, Heartrender still removes itself.
    const fiz = threeSeatGame();
    putAlly(fiz, "Alice", "hr", "Heartrender");
    attachCompiledRetainer(find(fiz, "M"), "rv", "Raven Spy");
    const fizEng = new VtesEngine(fiz, testRegistry);
    fizEng.choose("act:Heartrender:hr:rend:hr:rv");
    fizEng.burnPermanent("rv");
    expect(() => finishAction(fizEng, fiz)).not.toThrow();
    expect(fiz.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === "hr")).toBe(true);
  });
});

// ===========================================================================
// 6. Putrescent Sustenance (102335)
// ===========================================================================
describe("Putrescent Sustenance (102335)", () => {
  it("enforces Path, 0 cost, +1 stealth UNDIRECTED even on cross-table ash heap, and removes ally from game for 2/3 blood", () => {
    const state = fourSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH, blood: 1, capacity: 6, disciplines: { obl: "basic" } });
    seatOf(state, "Alice").hand.push({ id: "ps1", name: "Putrescent Sustenance" });
    seatOf(state, "Carol").ashHeap = [{ id: "deadAlly", name: "Political Ally" }];
    // Give Carol +1 intercept so she could block if it were directed at her.
    find(state, "N").attached.push(permEntry("intC", "KRCG News Radio", "Carol", { statics: { intercept: 1 } }));
    const engine = new VtesEngine(state, testRegistry);

    const opt = optionIds(engine).find((o) => o.startsWith("play:Putrescent Sustenance:basic:") && o.includes(":gain:"))!;
    expect(opt).toBeDefined();
    engine.choose(opt);
    settleCardPlay(engine, state);
    const af = actionFrame(state);
    expect(af.directed).toBe(false);
    expect(currentStealth(state, af.actionId)).toBe(1);
    // Carol is cross-table (neither prey Bob nor predator Dave), so she must NOT get a block option.
    expect(maybeAdvance(engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id.startsWith("block:")), 40)).toBe(false);
    finishAction(engine, state);

    expect(find(state, "V1").blood).toBe(3); // +2 blood
    expect(seatOf(state, "Carol").ashHeap).toEqual([]);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "deadAlly")).toBe(true);
  });

  it("ANK 20171109: Putrescent Sustenance offers a full-life zombie ally and adds 2 / 3 life above its starting life, excluding wraiths/mortals/opponents", () => {
    for (const [level, delta] of [["basic", 2], ["superior", 3]] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { sect: "sabbat", path: DEATH, blood: 5, capacity: 5, disciplines: { tha: level } });
      seatOf(state, "Alice").hand.push({ id: "ps1", name: "Putrescent Sustenance" });
      seatOf(state, "Bob").ashHeap = [{ id: "a1", name: "Underbridge Stray" }];
      putAlly(state, "Alice", "gd", "Gravebound Drone", "basic", { blood: 2, capacity: 2 });
      putAlly(state, "Alice", "fio", "Fiorella, Empty One");
      putAlly(state, "Alice", "pa", "Political Ally");
      putAlly(state, "Bob", "bobGd", "Gravebound Drone");

      const engine = new VtesEngine(state, testRegistry);
      const lifeOpts = loose(engine).filter(
        (o) => o.kind === "playCard" && o.name === "Putrescent Sustenance" && o.mode === level && o.params["payoff"] === "life",
      );
      expect(lifeOpts.map((o) => o.params["recipient"])).toEqual(["gd"]);
      engine.choose(lifeOpts[0]!.id);
      finishAction(engine, state);
      expect(find(state, "gd").blood).toBe(2 + delta); // exceeds starting life 2!
    }
  });

  it("LSJ 20011204-3: when played, Putrescent Sustenance counts as requiring only the chosen Discipline ([obl] vs [tha])", () => {
    const h = testRegistry["Putrescent Sustenance"]!;
    expect(h.requiresDisciplines!("basic", "obl")).toEqual(["obl"]);
    expect(h.requiresDisciplines!("basic", "tha")).toEqual(["tha"]);
    expect(h.requiresDisciplines!("superior", "obl")).toEqual(["obl"]);
    expect(h.requiresDisciplines!("superior", "tha")).toEqual(["tha"]);

    // Live tax on [tha] makes [tha] cost 2 blood (unplayable at 1 blood) while [obl] stays free (0 blood).
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", path: DEATH, blood: 1, disciplines: { obl: "basic", tha: "basic" } });
    v1.attached.push(permEntry("tax", "Tax", "Alice", {
      statics: { playCostMods: [{ amount: 2, pays: "blood", requiresDiscipline: ["tha"] }] },
    }));
    seatOf(state, "Alice").hand.push({ id: "ps1", name: "Putrescent Sustenance" });
    seatOf(state, "Bob").ashHeap = [{ id: "a1", name: "Political Ally" }];
    const engine = new VtesEngine(state, testRegistry);
    const opts = loose(engine).filter((o) => o.kind === "playCard" && o.name === "Putrescent Sustenance");
    expect(opts.some((o) => o.params["variant"] === "obl")).toBe(true);
    expect(opts.some((o) => o.params["variant"] === "tha")).toBe(false);
  });

  it("PIB 20130704: in hand, library, or ash heap, Putrescent Sustenance counts as requiring both Oblivion and Blood Sorcery", () => {
    expect(testRegistry["Putrescent Sustenance"]!.requiresDisciplines!(null)).toEqual(["obl", "tha"]);
  });

  it("requires a real ally in an ash heap (ignores burnt crypt vampires/retainers) and fizzles if target left ash heap before resolution", () => {
    const empty = threeSeatGame();
    Object.assign(find(empty, "V1"), { sect: "sabbat", path: DEATH, disciplines: { obl: "basic" } });
    seatOf(empty, "Alice").hand.push({ id: "ps1", name: "Putrescent Sustenance" });
    seatOf(empty, "Bob").ashHeap = [
      { id: "vampDead", name: "Nadezhda (G6)", crypt: true, capacity: 3 },
      { id: "retDead", name: "Raven Spy" },
      { id: "actDead", name: "Govern the Unaligned" },
    ];
    expect(optionIds(new VtesEngine(empty, testRegistry)).some((o) => o.startsWith("play:Putrescent Sustenance"))).toBe(false);

    // Fizzle if targeted ash-heap ally leaves before resolution -> no blood gained.
    const fiz = threeSeatGame();
    Object.assign(find(fiz, "V1"), { sect: "sabbat", path: DEATH, blood: 1, capacity: 5, disciplines: { obl: "basic" } });
    seatOf(fiz, "Alice").hand.push({ id: "ps1", name: "Putrescent Sustenance" });
    seatOf(fiz, "Bob").ashHeap = [{ id: "a1", name: "Political Ally" }];
    const fizEng = new VtesEngine(fiz, testRegistry);
    fizEng.choose(optionIds(fizEng).find((o) => o.startsWith("play:Putrescent Sustenance:basic:"))!);
    settleCardPlay(fizEng, fiz);
    seatOf(fiz, "Bob").ashHeap = [];
    finishAction(fizEng, fiz);
    expect(find(fiz, "V1").blood).toBe(1);
  });
});

// ===========================================================================
// 7–10. Death and the Soul G6 Crypt Vampires
//       Nadezhda (201765), Sakura (201771), Yurena (201779), Zbigniew (201780)
// ===========================================================================
describe("Death and the Soul G6 crypt vampires — metadata & vanilla checks", () => {
  const expected = [
    {
      id: 201765,
      name: "Nadezhda (G6)",
      clan: "Hecata",
      capacity: 3,
      group: 6,
      disciplines: { aus: "basic", obl: "basic" },
      sect: "sabbat",
      path: DEATH,
      title: null,
      text: "Sabbat.",
      vanilla: true,
    },
    {
      id: 201771,
      name: "Sakura, The Merciless (G6)",
      clan: "Lasombra",
      capacity: 7,
      group: 6,
      disciplines: { aus: "basic", pot: "basic", dom: "superior", obl: "superior", tha: "superior" },
      sect: "sabbat",
      path: DEATH,
      title: null,
      text: "Sabbat: During your turn, Sakura can burn 1 blood to unlock after performing a successful action requiring the Path of Death and the Soul.",
      vanilla: false,
    },
    {
      id: 201779,
      name: "Yurena, The Boor (G6)",
      clan: "Tremere",
      capacity: 2,
      group: 6,
      disciplines: { tha: "basic" },
      sect: "sabbat",
      path: DEATH,
      title: null,
      text: "Sabbat.",
      vanilla: true,
    },
    {
      id: 201780,
      name: "Zbigniew, Hunter of Mekhet (G6)",
      clan: "Lasombra",
      capacity: 5,
      group: 6,
      disciplines: { aus: "basic", dom: "basic", tha: "basic", obl: "superior" },
      sect: "sabbat",
      path: DEATH,
      title: null,
      text: "Sabbat.",
      vanilla: true,
    },
  ] as const;

  const rawById = new Map((rawCards as Array<{ id: number; card_text: string; path?: string; capacity?: number; group?: string; clans?: string[] }>).map((c) => [c.id, c]));
  const catById = new Map((catalogData as { cards: Array<{ id: number; name: string; clans: string[]; capacity: number; group: string; sect: string; path: string | null; title: string | null; text: string }> }).cards.map((c) => [c.id, c]));
  const regEntries = (registryData as unknown as { entries: Record<string, { card: { kind: string; id: number; name: string; clan?: string; capacity?: number; group?: number; path?: string; cardText: string }; supported: boolean }> }).entries;

  for (const e of expected) {
    it(`${e.name} (${e.id}) matches raw, registry, catalog, and importCryptCard metadata`, () => {
      const raw = rawById.get(e.id)!;
      expect(raw.card_text).toBe(e.text);
      expect(raw.path).toBe(e.path);
      expect(raw.capacity).toBe(e.capacity);
      expect(raw.group).toBe(String(e.group));
      expect(raw.clans).toEqual([e.clan]);

      const reg = regEntries[String(e.id)]!;
      expect(reg.supported).toBe(true);
      expect(reg.card.name).toBe(e.name);
      expect(reg.card.clan).toBe(e.clan);
      expect(reg.card.capacity).toBe(e.capacity);
      expect(reg.card.group).toBe(e.group);
      expect(reg.card.path).toBe(e.path);
      expect(reg.card.cardText).toBe(e.text);

      const cat = catById.get(e.id)!;
      expect(cat.name).toBe(e.name);
      expect(cat.sect).toBe("Sabbat");
      expect(cat.path).toBe(e.path);
      expect(cat.title).toBeNull();
      expect(cat.text).toBe(e.text);

      const imp = importCryptCard(e.id);
      expect(imp.name).toBe(e.name);
      expect(imp.clan).toBe(e.clan);
      expect(imp.capacity).toBe(e.capacity);
      expect(imp.disciplines).toEqual(e.disciplines);
      expect(imp.sect).toBe(e.sect);
      expect(imp.path).toBe(e.path);
      expect(imp.title).toBe(e.title);
      expect(imp.title ? TITLE_VOTES[imp.title] : 0).toBe(0);
      expect(imp.hasUnimplementedAbility).toBe(false);
    });
  }

  it.each([
    [201765, "Nadezhda (G6)", "Putrescent Sustenance", "basic"],
    [201779, "Yurena, The Boor (G6)", "Putrescent Sustenance", "basic"],
    [201780, "Zbigniew, Hunter of Mekhet (G6)", "Gravebound Drone", "superior"],
  ] as const)("%i %s is a bare Sabbat Death-and-the-Soul vampire with no stray abilities and plays matching Path cards", (id, name, cardName, mode) => {
    const h = testRegistry[name]!;
    expect(h.cryptEntry?.().statics).toEqual({});
    expect(h.abilityOptions).toBeUndefined();

    const state = threeSeatGame();
    const v = asVampire(find(state, "V1"), id);
    expect(vampirePath(v)).toBe(DEATH);
    expect(v.title).toBeNull();
    // With empty hand, only built-in bleed/hunt/end are offered (no stray granted actions).
    const bareEngine = new VtesEngine(state, testRegistry);
    expect(optionIds(bareEngine)).toEqual(["bleed:V1", "hunt:V1", "end"]);

    seatOf(state, "Bob").ashHeap = [{ id: "a1", name: "Political Ally" }];
    seatOf(state, "Alice").hand.push(
      { id: "ok", name: cardName },
      { id: "wrongPath", name: "Hedonism" }, // Cathari
    );
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).some((o) => o.startsWith(`play:${cardName}:${mode}:V1:`))).toBe(true);
    expect(optionIds(engine).some((o) => o.startsWith("play:Hedonism:"))).toBe(false);

    // Already on a Path -> influence phase must NOT offer inf:path: for this vampire.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "influence";
      tf.transfersLeft = 4;
    }
    expect(optionIds(engine).some((o) => o.startsWith("inf:path:V1:"))).toBe(false);
  });
});

// ===========================================================================
// 8. Sakura, The Merciless (G6) (201771)
// ===========================================================================
describe("Sakura, The Merciless (G6) (201771)", () => {
  function sakuraGame(over: Partial<MinionState> = {}) {
    const state = threeSeatGame();
    const sakura = asVampire(find(state, "V1"), 201771);
    Object.assign(sakura, over);
    return { state, sakura, engine: new VtesEngine(state, testRegistry) };
  }

  it("burns 1 blood to unlock after a successful Death-and-the-Soul action or ally recruit, repeatable, optional, including last blood", () => {
    const { state, sakura, engine } = sakuraGame({ blood: 2 });
    seatOf(state, "Alice").pool = 5;
    seatOf(state, "Alice").hand.push(
      { id: "dod", name: "Dance of the Dead" },
      { id: "fio", name: "Fiorella, Empty One" },
    );

    // Action 1: Dance of the Dead -> choice offered (optional: pass also present); accept burns 1 blood and unlocks.
    engine.choose(optionIds(engine).find((o) => o.startsWith("play:Dance of the Dead:"))!);
    const dp1 = advance(engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura, The Merciless (G6):")));
    expect(dp1.options.some((o) => o.id === "pass")).toBe(true);
    const yes1 = dp1.options.find((o) => o.id.endsWith(":yes"))!;
    engine.choose(yes1.id);
    expect(sakura.locked).toBe(false);
    expect(sakura.blood).toBe(1);

    // Action 2 (same turn, last 1 blood): recruit Fiorella, Empty One (also requires Death and the Soul) -> burns last 1 blood (1 -> 0) and unlocks!
    engine.choose(optionIds(engine).find((o) => o.startsWith("play:Fiorella, Empty One:"))!);
    const dp2 = advance(engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura, The Merciless (G6):")));
    engine.choose(dp2.options.find((o) => o.id.endsWith(":yes"))!.id);
    expect(sakura.locked).toBe(false);
    expect(sakura.blood).toBe(0);

    // Decline path keeps Sakura locked and spends 0 blood.
    const dec = sakuraGame({ blood: 3 });
    seatOf(dec.state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    dec.engine.choose(optionIds(dec.engine).find((o) => o.startsWith("play:Dance of the Dead:"))!);
    advance(dec.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura, The Merciless (G6):")));
    dec.engine.choose("pass");
    expect(dec.sakura.locked).toBe(true);
    expect(dec.sakura.blood).toBe(3);
  });

  it("negatives: no unlock at 0 blood, on non-Path action (even with Path modifier), on blocked/canceled action, on another vampire's action, or on another Methuselah's turn", () => {
    // 0 blood at resolution (starts with 2 blood, spends 2 blood on Freakish Conglomeration): NOT offered.
    const empty = sakuraGame({ blood: 2 });
    seatOf(empty.state, "Alice").hand.push({ id: "fc", name: "Freakish Conglomeration" });
    empty.engine.choose(optionIds(empty.engine).find((o) => o.startsWith("play:Freakish Conglomeration:basic:"))!);
    let sawSakuraChoice = false;
    for (let i = 0; i < 60 && empty.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "choice"); i++) {
      const dp = empty.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("choice:Sakura"))) { sawSakuraChoice = true; break; }
      empty.engine.choose(passivePick(dp)!.id);
    }
    expect(sawSakuraChoice).toBe(false);
    expect(empty.sakura.blood).toBe(0);
    expect(empty.sakura.locked).toBe(true);

    // Positive control on the SAME card with 3 blood (1 left after resolution -> burns last 1 blood and unlocks).
    const oneLeft = sakuraGame({ blood: 3 });
    seatOf(oneLeft.state, "Alice").hand.push({ id: "fc", name: "Freakish Conglomeration" });
    oneLeft.engine.choose(optionIds(oneLeft.engine).find((o) => o.startsWith("play:Freakish Conglomeration:basic:"))!);
    const dpOne = advance(oneLeft.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura")));
    oneLeft.engine.choose(dpOne.options.find((o) => o.id.endsWith(":yes"))!.id);
    expect(oneLeft.sakura.blood).toBe(0);
    expect(oneLeft.sakura.locked).toBe(false);

    // Non-Path action (Govern the Unaligned) even when a Death-and-the-Soul modifier (Gifts From Hereafter) is played -> NOT offered.
    const mod = sakuraGame({ blood: 4 });
    seatOf(mod.state, "Alice").hand.push(
      { id: "gov", name: "Govern the Unaligned" },
      { id: "gfh", name: "Gifts From Hereafter" },
    );
    mod.engine.choose(optionIds(mod.engine).find((o) => o.startsWith("play:Govern the Unaligned:basic:"))!);
    settleCardPlay(mod.engine, mod.state);
    // Notice Sakura's own unlock does NOT trigger for Govern the Unaligned.
    expect(maybeAdvance(mod.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura")), 60)).toBe(false);

    // Blocked Death-and-the-Soul action -> NOT offered.
    const blk = sakuraGame({ blood: 4 });
    find(blk.state, "M").attached.push(permEntry("int1", "KRCG News Radio", "Bob", { statics: { intercept: 1 } }));
    seatOf(blk.state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    blk.engine.choose(optionIds(blk.engine).find((o) => o.startsWith("play:Dance of the Dead:"))!);
    advance(blk.engine, (d) => d.options.some((o) => o.id === "block:M"));
    blk.engine.choose("block:M");
    expect(maybeAdvance(blk.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura")), 80)).toBe(false);

    // Canceled Death-and-the-Soul action (Direct Intervention) -> NOT offered.
    const can = sakuraGame({ blood: 4 });
    seatOf(can.state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    seatOf(can.state, "Bob").hand.push({ id: "di", name: "Direct Intervention" });
    can.engine.choose(optionIds(can.engine).find((o) => o.startsWith("play:Dance of the Dead:"))!);
    advance(can.engine, (d) => d.seat === "Bob" && d.options.some((o) => o.id.startsWith("play:Direct Intervention:")));
    can.engine.choose(optionIds(can.engine).find((o) => o.startsWith("play:Direct Intervention:"))!);
    expect(maybeAdvance(can.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura")), 60)).toBe(false);

    // Another Death-and-the-Soul vampire performs Dance of the Dead -> Sakura does NOT unlock.
    const other = sakuraGame({ blood: 4 });
    other.sakura.locked = true;
    const v2 = makeMinion("V2", "Alice", { sect: "sabbat", path: DEATH, blood: 5 });
    seatOf(other.state, "Alice").minions.push(v2);
    seatOf(other.state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    other.engine.choose(optionIds(other.engine).find((o) => o.startsWith("play:Dance of the Dead:") && o.includes(":V2:"))!);
    expect(maybeAdvance(other.engine, (d) => d.options.some((o) => o.id.startsWith("choice:Sakura")), 60)).toBe(false);

    // Out-of-turn action (Bob's turn, Enkil Cog lets Sakura act): ownTurnOnly -> NOT offered.
    const oot = sakuraGame({ blood: 4 });
    const tf = oot.state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    oot.sakura.attached.push(permEntry("ec", "Enkil Cog", "Alice"));
    seatOf(oot.state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    // Trigger Sakura's out-of-turn action in Bob's minion phase if offered, or directly verify ownTurnOnly via onActionResolved.
    // Bob passes minion phase / or simulate action frame on Bob's turn:
    oot.sakura.locked = true;
    oot.state.frames.push(({
      kind: "action",
      actionId: "oot-act",
      acting: "V1",
      actingSeat: "Alice",
      actionKind: "cardEffect",
      directed: false,
      target: null,
      step: "effects" as never,
      cycle: { order: ["Bob", "Carol", "Alice"], index: 0, passed: [] } as never,
      card: { instance: { id: "dod", name: "Dance of the Dead" }, mode: "basic", params: {} },
      blockedBy: null,
      blockDeclined: [],
      blockerCombatRiders: {},
      actorCombatRider: { maneuver: 0, press: 0, prevent: 0, strength: 0 } as never,
      playCostMods: [],
      delayReplaceTypes: [],
      blockPenalties: [],
      notBlockPenalties: [],
      played: [],
    } as unknown) as GameState["frames"][number]);
    const sakHandler = testRegistry["Sakura, The Merciless (G6)"]!;
    const sakEntry = oot.sakura.attached.find((p) => p.card.id === "V1")!;
    sakHandler.onActionResolved?.(
      sakEntry,
      { seat: "Alice", minion: "V1" },
      { actionId: "oot-act", success: true, acting: "V1", actingSeat: "Alice", actionKind: "cardEffect" },
      oot.engine,
    );
    expect(actionFrame(oot.state).afterResolutionUnlocks ?? []).toEqual([]);
    // Positive control on the SAME frame: flipping turn seat to Alice registers the unlock offer!
    if (tf.kind === "turn") tf.seat = "Alice";
    sakHandler.onActionResolved?.(
      sakEntry,
      { seat: "Alice", minion: "V1" },
      { actionId: "oot-act", success: true, acting: "V1", actingSeat: "Alice", actionKind: "cardEffect" },
      oot.engine,
    );
    expect(actionFrame(oot.state).afterResolutionUnlocks?.length).toBe(1);
  });
});
