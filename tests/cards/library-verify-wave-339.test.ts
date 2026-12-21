/**
 * Verification wave 339 — priority T2 Death and the Soul library:
 * 3.307  Catatonic Fear (100307) + rulings 7254.100307, 7255.100307
 * 3.1587 Regent (101587)
 * 3.2309 Cold War (102312)
 * 3.2313 Dominant Personality (102316)
 * 3.2315 Empires Fall (102318)
 * 3.2328 Magnetic Authority (102331)
 * 3.2331 Privileged Position (102334)
 * 3.2334 Relentlessness (102337)
 * 3.2343 Unthinkable Humiliation (102346)
 * 3.2345 War of Ages (102348)
 *
 * Evidence: printed text in data/vtes-raw.json and every direct/group ruling
 * printed by rules:lookup (RTR 19970630, LSJ 19990723, LSJ 19980526,
 * RTR 20041202, LSJ 20070124, RTR 20020501, LSJ 19980109, LSJ 20100204-2,
 * ANK 20170111, PIB 20130319, LSJ 20070808-2, LSJ 20080604, ANK 20190425,
 * ANK 20181208, LSJ 20011204-3, PIB 20130704, LSJ 20031121-2, LSJ 20020612,
 * LSJ 20100129, ANK 20191228).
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
  currentIntercept,
  currentStealth,
} from "../../src/engine/index.ts";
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

function choosePrefix(engine: VtesEngine, prefix: string): void {
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision for ${prefix}`);
  const opt =
    dp.options.find((o) => o.id === prefix) ??
    dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) {
    throw new Error(
      `no option ${prefix} in ${dp.window}; legal: ${dp.options.map((o) => o.id).join(", ")}`,
    );
  }
  engine.choose(opt.id);
}

function settlePlay(engine: VtesEngine, state: GameState, limit = 24): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

/** Run the announce cycle out (action already announced); Alice is asked in step A. */
function passAnnounce(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

/** Bleed with V1 and run the announce cycle out; Alice is asked in step A. */
function passToStepA(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

/** play → as-played (3) → announce (3) → A (3) → C (3): referendum next. */
function politicalTrace(prefix: string): Array<[string, string]> {
  return [
    ["Alice", prefix],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}

/** Let the caller vote (or not) and everyone else decline, until the vote is over. */
function settleReferendum(
  engine: VtesEngine,
  state: GameState,
  callerSeat: string,
  callerMinion: string,
  voteFor: boolean,
): void {
  for (let i = 0; i < 160; i++) {
    if (!state.frames.some((f) => f.kind === "referendum")) return;
    const dp = engine.decision();
    if (!dp) return;
    if (voteFor && dp.window === "referendum.polling" && dp.seat === callerSeat) {
      // A titled caller votes as vote:<minion>:for; an untitled one as
      // vote:caller:for (the implicit single vote).
      const v = dp.options.find(
        (o) => o.id === `vote:${callerMinion}:for` || o.id === "vote:caller:for",
      );
      if (v) {
        engine.choose(v.id);
        continue;
      }
    }
    engine.choose(passivePick(dp)!.id);
  }
  throw new Error("referendum did not settle");
}

function location(id: string, name: string, seat: string): PermanentInPlay {
  return {
    card: { id, name },
    controller: seat,
    owner: seat,
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["location"],
  };
}

function permInPlay(id: string, name: string, seat: string): PermanentInPlay {
  return {
    card: { id, name },
    controller: seat,
    owner: seat,
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [name],
  };
}

// ---------------------------------------------------------------------------
// Catatonic Fear (100307)
// ---------------------------------------------------------------------------

describe("Catatonic Fear (100307)", () => {
  /**
   * Alice's V1 bleeds, Bob's M blocks; stop either at combat.beforeRange
   * (Dam the Heart's River's window) or at the strike choice.
   */
  function intoCombat(
    tweak: (s: GameState) => void,
    stopAt: "beforeRange" | "beforeStrikes",
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    const trace: Array<[string, string]> = [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // attempt → combat
    ];
    if (stopAt === "beforeStrikes") {
      trace.push(
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before range
        ["Alice", "pass"], ["Bob", "pass"], // range (stays close)
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before strikes
      );
    }
    runTrace(engine, trace);
    return { state, engine };
  }

  function playFear(engine: VtesEngine, state: GameState): void {
    choosePrefix(engine, "play:Catatonic Fear:superior");
    settlePlay(engine, state);
  }

  function drainCombat(engine: VtesEngine, state: GameState): void {
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (!state.frames.some((f) => f.kind === "combat")) break;
      const pick = dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
  }

  function fearGame(stopAt: "beforeRange" | "beforeStrikes") {
    return intoCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { pre: "superior" } });
      s.seats[0]!.hand.push({ id: "a0", name: "Catatonic Fear" });
    }, stopAt);
  }

  it("RTR 19970630 / LSJ 19990723: the damage is done BY the vampire, not environmental", () => {
    const { state, engine } = fearGame("beforeStrikes");
    playFear(engine, state);
    drainCombat(engine, state);

    const hits = state.eventLog.filter(
      (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: 1, aggravated: false });
    // And never as environmental (null-source) damage on M.
    expect(
      state.eventLog.some(
        (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === null,
      ),
    ).toBe(false);
    expect(find(state, "M").blood).toBe(4);
  });

  // Unpreventable is not "ignores the victim": immunity, reduction and caps
  // limit this damage as they limit a strike's [LSJ 20010627].
  for (const [label, statics, blood] of [
    ["immune to non-aggravated damage", { immuneNonAggravated: true }, 5],
    ["takes 1 less from a minion", { damageReduction: { amount: 1, fromMinion: true } }, 5],
    ["takes at most 2 per effect (control: 1 lands)", { maxDamagePerEffect: 2 }, 4],
  ] as const) {
    it(`LSJ 20010627: a victim that ${label}`, () => {
      const { state, engine } = intoCombat((s) => {
        Object.assign(find(s, "V1"), { disciplines: { pre: "superior" } });
        s.seats[0]!.hand.push({ id: "a0", name: "Catatonic Fear" });
        find(s, "M").attached.push(
          { card: { id: "x", name: "Probe" }, controller: "Bob", statics, tags: [] } as never,
        );
      }, "beforeStrikes");
      playFear(engine, state);
      drainCombat(engine, state);

      expect(find(state, "M").blood).toBe(blood);
      expect(
        state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M"),
      ).toHaveLength(5 - blood);
    });
  }

  it("printed: the basic mode ends combat and deals nothing", () => {
    const { state, engine } = fearGame("beforeStrikes");
    choosePrefix(engine, "play:Catatonic Fear:basic");
    settlePlay(engine, state);
    drainCombat(engine, state);
    expect(find(state, "M").blood).toBe(5);
    expect(
      state.eventLog.some(
        (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
      ),
    ).toBe(false);
  });

  it("LSJ 19980526 / RTR 20041202 / LSJ 20070124: if the strike is dodged, no damage is done", () => {
    const dodged = intoCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { pre: "superior" } });
      s.seats[0]!.hand.push({ id: "a0", name: "Catatonic Fear" });
      s.seats[1]!.hand.push({ id: "d0", name: "Dodge" });
    }, "beforeStrikes");
    playFear(dodged.engine, dodged.state);
    advance(dodged.engine, (dp) =>
      dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Dodge")));
    choosePrefix(dodged.engine, "play:Dodge:basic:M");
    settlePlay(dodged.engine, dodged.state);
    drainCombat(dodged.engine, dodged.state);
    expect(find(dodged.state, "M").blood).toBe(5);
    expect(
      dodged.state.eventLog.some(
        (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
      ),
    ).toBe(false);

    // CONTROL: the same fixture, Bob strikes instead of dodging — the
    // post-combat damage lands.
    const struck = fearGame("beforeStrikes");
    playFear(struck.engine, struck.state);
    drainCombat(struck.engine, struck.state);
    expect(find(struck.state, "M").blood).toBe(4);
  });

  it("LSJ 20100204-2 (G00091): applied after combat ends, so no combat card can prevent it", () => {
    const { state, engine } = fearGame("beforeStrikes");
    playFear(engine, state);
    drainCombat(engine, state);

    const log = state.eventLog;
    const endedAt = log.findIndex((e) => e.type === "CombatEnded");
    const hitAt = log.findIndex(
      (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
    );
    expect(endedAt).toBeGreaterThanOrEqual(0);
    expect(hitAt).toBeGreaterThan(endedAt);
    expect(find(state, "M").blood).toBe(4);
  });

  it("ANK 20170111 / PIB 20130319 (G00091): Dam the Heart's River adds +1 to the post-combat damage", () => {
    const dammed = intoCombat((s) => {
      Object.assign(find(s, "V1"), { disciplines: { pre: "superior", qui: "basic" } });
      s.seats[0]!.hand.push(
        { id: "dam", name: "Dam the Heart's River" },
        { id: "a0", name: "Catatonic Fear" },
      );
    }, "beforeRange");
    choosePrefix(dammed.engine, "play:Dam the Heart's River:basic:V1");
    settlePlay(dammed.engine, dammed.state);
    advance(dammed.engine, (dp) =>
      dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Catatonic Fear:superior")));
    playFear(dammed.engine, dammed.state);
    drainCombat(dammed.engine, dammed.state);

    const hits = dammed.state.eventLog.filter(
      (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: 2 });
    expect(find(dammed.state, "M").blood).toBe(3);

    // CONTROL: without Dam the same strike inflicts exactly 1 (7254 test).
    const plain = fearGame("beforeStrikes");
    playFear(plain.engine, plain.state);
    drainCombat(plain.engine, plain.state);
    expect(find(plain.state, "M").blood).toBe(4);
  });

  it("RTR 20020501 / LSJ 19980109 (G00071): a followup combat (Psyche!) loses the post-combat damage", () => {
    function psycheGame(withPsyche: boolean): { state: GameState; blockerBlood: number } {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), {
        strength: 0, blood: 5, disciplines: { pre: "superior" },
      });
      Object.assign(find(state, "M"), {
        strength: 0, blood: 5, disciplines: { ani: "superior", cel: "superior" },
      });
      state.seats[0]!.hand.push({ id: "fear", name: "Catatonic Fear" });
      if (withPsyche) state.seats[1]!.hand.push({ id: "psyche", name: "Psyche!" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      advance(engine, () => engine.decision()?.options.some(
        (o) => o.id.startsWith("play:Catatonic Fear:superior")) === true);
      choosePrefix(engine, "play:Catatonic Fear:superior");
      settlePlay(engine, state);
      if (withPsyche) {
        advance(engine, () => engine.decision()?.options.some(
          (o) => o.id.startsWith("play:Psyche!:superior")) === true);
        choosePrefix(engine, "play:Psyche!:superior");
        settlePlay(engine, state);
        advance(engine, () =>
          state.eventLog.filter((e) => e.type === "CombatBegan").length === 2);
      } else {
        advance(engine, () =>
          state.eventLog.filter((e) => e.type === "CombatEnded").length >= 1);
      }
      return { state, blockerBlood: find(state, "M").blood };
    }

    // CONTROL first: no followup combat, the damage lands.
    expect(psycheGame(false).blockerBlood).toBe(4);
    // With Psyche! queueing a second combat, the after-combat effect is lost.
    expect(psycheGame(true).blockerBlood).toBe(5);
  });

  // LSJ 20031123 (G00090): not applicable separately — the group ruling is
  // about blood-loss riders (Oubliette: "burns 1 blood after combat ends",
  // which cannot feed Anathema/Taste of Vitae). Catatonic Fear superior
  // inflicts damage rather than burning blood; its after-combat timing is
  // asserted by the RTR 20020501 / LSJ 19980109 test above.
});

// ---------------------------------------------------------------------------
// Regent (101587)
// ---------------------------------------------------------------------------

describe("Regent (101587)", () => {
  function mastersPhase(...cards: Array<{ id: string; name: string }>): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    state.seats[0]!.hand.push(...cards);
    return state;
  }

  function minionPhase(seat: SeatId): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = seat;
    return state;
  }

  function attach(
    state: GameState,
    minionId: string,
    cardId: string,
    name: string,
    controller: string,
    extra: Record<string, unknown> = {},
  ): void {
    find(state, minionId).attached.push({
      card: { id: cardId, name },
      controller,
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [name],
      ...extra,
    });
  }

  it("printed: only on your own Sabbat vampire of capacity 8 or more (8 itself qualifies)", () => {
    const state = mastersPhase({ id: "rg", name: "Regent" });
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 8 });
    Object.assign(find(state, "W"), { sect: "sabbat", capacity: 10 });
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { sect: "sabbat", capacity: 7 }),
      makeAlly("AL", "Alice", 3, { sect: "sabbat", capacity: 9 }),
    );
    const dp = new VtesEngine(state, testRegistry).decision()!;
    expect(dp.options.some((o) => o.id === "play:Regent:-:V1:rg")).toBe(true);
    expect(dp.options.some((o) => o.id === "play:Regent:-:V2:rg")).toBe(false); // capacity 7
    expect(dp.options.some((o) => o.id === "play:Regent:-:W:rg")).toBe(false); // Bob's
    expect(dp.options.some((o) => o.id === "play:Regent:-:AL:rg")).toBe(false); // an ally
  });

  it("printed: costs 1 pool and grants the regent title (4 votes)", () => {
    const state = mastersPhase({ id: "rg", name: "Regent" });
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9 });
    const engine = new VtesEngine(state, testRegistry);
    const poolBefore = seatOf(state, "Alice").pool;
    runTrace(engine, [
      ["Alice", "play:Regent:-:V1:rg"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(seatOf(state, "Alice").pool).toBe(poolBefore - 1);
    expect(find(state, "V1").title).toBe("regent");
    expect(TITLE_VOTES.regent).toBe(4);
  });

  it("LSJ 20080604 (G00138): only a Sabbat vampire may use the granted rush", () => {
    const state = minionPhase("Bob");
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9 });
    Object.assign(find(state, "W"), { sect: "sabbat" });
    find(state, "M").sect = "camarilla";
    state.seats[1]!.minions.push(makeAlly("A", "Bob", 2, { sect: "sabbat" }));
    attach(state, "V1", "rg", "Regent", "Alice", { tags: ["Regent", "title"] });
    const dp = new VtesEngine(state, testRegistry).decision()!;

    // Positive control: Bob's Sabbat vampire is offered the rush on the bearer.
    expect(dp.options.some((o) => o.id === "act:Regent:rg:rush:W:V1")).toBe(true);
    // The Camarilla vampire and the (Sabbat) ally are not — the grant is for
    // Sabbat VAMPIRES, the sect/kind the granting card lists.
    expect(dp.options.some((o) => o.id === "act:Regent:rg:rush:M:V1")).toBe(false);
    expect(dp.options.some((o) => o.id === "act:Regent:rg:rush:A:V1")).toBe(false);
  });

  it("printed: moves to a Sabbat diablerist with its title, before the blood hunt", () => {
    const state = minionPhase("Bob");
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9, inTorpor: true });
    Object.assign(find(state, "W"), { sect: "sabbat" });
    find(state, "V1").title = "regent";
    attach(state, "V1", "rg", "Regent", "Alice", { tags: ["Regent", "title"] });
    const engine = new VtesEngine(state, testRegistry);

    engine.commitDiablerie("W", "V1");

    const moved = find(state, "W").attached.find((p) => p.card.id === "rg")!;
    expect(moved.controller).toBe("Bob");
    expect(find(state, "W").title).toBe("regent");
    expect(state.frames.some((f) => f.kind === "referendum")).toBe(true);
  });

  it("printed: burns with the victim when the diablerist is not Sabbat", () => {
    const state = minionPhase("Bob");
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9, inTorpor: true });
    find(state, "W").sect = "camarilla";
    attach(state, "V1", "rg", "Regent", "Alice", { tags: ["Regent", "title"] });
    const engine = new VtesEngine(state, testRegistry);

    engine.commitDiablerie("W", "V1");

    expect(find(state, "W").attached).toHaveLength(0);
    expect(find(state, "W").title).toBeNull();
  });

  it("printed: diablerizing somebody else does not move the card off its bearer", () => {
    const state = minionPhase("Bob");
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9 });
    Object.assign(find(state, "W"), { sect: "sabbat" });
    Object.assign(find(state, "M"), { inTorpor: true });
    find(state, "V1").title = "regent";
    attach(state, "V1", "rg", "Regent", "Alice", { tags: ["Regent", "title"] });
    const engine = new VtesEngine(state, testRegistry);

    engine.commitDiablerie("W", "M");

    // Positive control for the move itself is the Sabbat-diablerie test
    // above; here the bearer was not the victim, so nothing moves.
    expect(find(state, "V1").attached.some((p) => p.card.id === "rg")).toBe(true);
    expect(find(state, "V1").title).toBe("regent");
    expect(find(state, "W").attached.some((p) => p.card.id === "rg")).toBe(false);
    expect(find(state, "W").title).toBeNull();
  });

  it("LSJ 20070808-2 (G00042): a contested Regent is face down out of play and its rush cannot be used", () => {
    const state = minionPhase("Bob");
    Object.assign(find(state, "V1"), { sect: "sabbat", capacity: 9, title: "regent" });
    Object.assign(find(state, "W"), { sect: "sabbat", capacity: 10, title: "regent" });
    attach(state, "V1", "rg1", "Regent", "Alice", { tags: ["Regent", "title"] });
    attach(state, "W", "rg2", "Regent", "Bob", { tags: ["Regent", "title"] });
    const engine = new VtesEngine(state, testRegistry);
    engine.decision(); // the contest sweep

    expect(find(state, "V1").title).toBeNull();
    expect(find(state, "W").title).toBeNull();
    expect(seatOf(state, "Alice").contested?.map((c) => c.card.id)).toContain("rg1");
    expect(seatOf(state, "Bob").contested?.map((c) => c.card.id)).toContain("rg2");
    // The provided action cannot be used while the card is out of play.
    expect(engine.decision()!.options.some((o) => o.id.startsWith("act:Regent"))).toBe(false);

    // CONTROL: a single uncontested Regent offers the rush (G00138 test).
    const solo = minionPhase("Bob");
    Object.assign(find(solo, "V1"), { sect: "sabbat", capacity: 9, title: "regent" });
    Object.assign(find(solo, "W"), { sect: "sabbat" });
    attach(solo, "V1", "rg", "Regent", "Alice", { tags: ["Regent", "title"] });
    const soloEngine = new VtesEngine(solo, testRegistry);
    expect(soloEngine.decision()!.options.some((o) => o.id === "act:Regent:rg:rush:W:V1")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Cold War (102312)
// ---------------------------------------------------------------------------

describe("Cold War (102312)", () => {
  function coldWarGame(
    title: "bishop" | "cardinal" | "regent" | "priscus" | null,
    sect: "sabbat" | "camarilla" = "sabbat",
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect, title, blood: 3 });
    seatOf(state, "Bob").permanents.push(location("gm", "Garibaldi-Meucci Museum", "Bob"));
    seatOf(state, "Alice").hand.push({ id: "cw1", name: "Cold War" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: a bishop chooses a Methuselah OR a location, never both", () => {
    const { engine } = coldWarGame("bishop");
    runTrace(engine, politicalTrace("play:Cold War"));
    const terms = optionIds(engine).filter((o) => o.startsWith("terms:"));
    expect(terms).toContain("terms:Bob");
    expect(terms).toContain("terms:loc:gm");
    expect(terms.some((o) => /^terms:\w+:loc:/.test(o))).toBe(false);
  });

  it("printed: chosen Methuselah burns 3 pool on a pass; the location survives", () => {
    const { state, engine } = coldWarGame("bishop");
    runTrace(engine, politicalTrace("play:Cold War"));
    const pool = seatOf(state, "Bob").pool;
    choosePrefix(engine, "terms:Bob");
    settleReferendum(engine, state, "Alice", "V1", true);
    expect(seatOf(state, "Bob").pool).toBe(pool - 3);
    expect(seatOf(state, "Bob").permanents.map((p) => p.card.id)).toContain("gm");
  });

  it("printed: chosen location burns on a pass; the Methuselah keeps his pool", () => {
    const { state, engine } = coldWarGame("bishop");
    runTrace(engine, politicalTrace("play:Cold War"));
    const pool = seatOf(state, "Bob").pool;
    choosePrefix(engine, "terms:loc:gm");
    settleReferendum(engine, state, "Alice", "V1", true);
    expect(seatOf(state, "Bob").pool).toBe(pool);
    expect(seatOf(state, "Bob").permanents).toEqual([]);
  });

  it("printed: a cardinal OR a regent may choose both, and both halves land", () => {
    for (const title of ["cardinal", "regent"] as const) {
      const { state, engine } = coldWarGame(title);
      runTrace(engine, politicalTrace("play:Cold War"));
      expect(optionIds(engine)).toContain("terms:Bob:loc:gm");
      const pool = seatOf(state, "Bob").pool;
      choosePrefix(engine, "terms:Bob:loc:gm");
      settleReferendum(engine, state, "Alice", "V1", true);
      expect(seatOf(state, "Bob").pool).toBe(pool - 3);
      expect(seatOf(state, "Bob").permanents).toEqual([]);
    }
  });

  it("printed: another title (priscus) does not unlock the both-choosing", () => {
    const { engine } = coldWarGame("priscus");
    runTrace(engine, politicalTrace("play:Cold War"));
    const terms = optionIds(engine).filter((o) => o.startsWith("terms:"));
    expect(terms).toContain("terms:Bob");
    expect(terms).toContain("terms:loc:gm");
    expect(terms.some((o) => /^terms:\w+:loc:/.test(o))).toBe(false);
  });

  it("printed: a failed referendum burns nothing", () => {
    const { state, engine } = coldWarGame("cardinal");
    runTrace(engine, politicalTrace("play:Cold War"));
    const pool = seatOf(state, "Bob").pool;
    choosePrefix(engine, "terms:Bob:loc:gm");
    settleReferendum(engine, state, "Alice", "V1", false);
    expect(
      state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === false),
    ).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(pool);
    expect(seatOf(state, "Bob").permanents.map((p) => p.card.id)).toContain("gm");
  });

  it("printed: requires a TITLED Sabbat vampire — untitled or Camarilla cannot play it", () => {
    // Untitled Sabbat: no offer; the same vampire titled: offered (control).
    const untitled = coldWarGame(null);
    expect(optionIds(untitled.engine).some((o) => o.startsWith("play:Cold War"))).toBe(false);
    find(untitled.state, "V1").title = "priscus";
    expect(
      optionIds(new VtesEngine(untitled.state, testRegistry)).some((o) =>
        o.startsWith("play:Cold War")),
    ).toBe(true);

    // Titled but Camarilla: no offer.
    const cam = coldWarGame("bishop", "camarilla");
    expect(optionIds(cam.engine).some((o) => o.startsWith("play:Cold War"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Dominant Personality (102316)
// ---------------------------------------------------------------------------

describe("Dominant Personality (102316)", () => {
  function game(
    disc: Record<string, "basic" | "superior">,
    hand: Array<{ id: string; name: string }> = [{ id: "c", name: "Dominant Personality" }],
    library: Array<{ id: string; name: string }> = [],
  ): GameState {
    const state = threeSeatGame();
    // The printed Path (when a card in hand carries one) is Sabbat+Path,
    // like the fail-block fixture: Dominant Personality requires Power and
    // the Inner Voice — also when a plainer action card precedes it (G00052).
    const reqPath = hand
      .map((c) => testRegistry[c.name]?.requiresPaths?.()?.[0])
      .find((p) => p !== undefined);
    Object.assign(find(state, "V1"), {
      disciplines: disc,
      blood: 4,
      ...(reqPath ? { sect: "sabbat" as const, path: reqPath } : {}),
    });
    state.seats[0]!.hand.push(...hand);
    state.seats[0]!.library.push(...library);
    return state;
  }

  function scopeOn(state: GameState, id: string, intercept: number): void {
    find(state, id).attached.push({
      card: { id: `scope-${id}`, name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept },
      tags: [],
    });
  }

  /** Bleed, and M attempts the block; the impulse is back on Alice. */
  function upToBlockAttempt(engine: VtesEngine): void {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
  }

  it("printed: [pot]/[pre] — the blocking minion gets -1 intercept, only during an attempt", () => {
    for (const disc of [{ pot: "basic" as const }, { pre: "basic" as const }]) {
      const state = game(disc);
      scopeOn(state, "M", 2);
      const engine = new VtesEngine(state, testRegistry);
      // NEGATIVE first: at announcement there is no attempt, so no offer.
      passToStepA(engine);
      expect(
        engine.decision()!.options.some((o) => o.id.includes("Dominant Personality:basic")),
      ).toBe(false);
      runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
      // CONTROL: with an attempt underway (and the block would succeed), offered.
      expect(
        engine.decision()!.options.some((o) => o.id.includes("Dominant Personality:basic")),
      ).toBe(true);
      choosePrefix(engine, "play:Dominant Personality:basic");
      settlePlay(engine, state);
      const ev = state.eventLog.filter((x) => x.type === "InterceptModified" && x.minion === "M");
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({ delta: -1 });
    }
  });

  it("printed: [POT]/[PRE] only as announced — the chosen vampire cannot block this action", () => {
    const state = game({ pot: "superior" });
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    choosePrefix(engine, "play:Dominant Personality:superior:V1:W");
    settlePlay(engine, state);
    runTrace(engine, [["Alice", "pass"]]);

    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id === "block:W")).toBe(false); // chosen
    expect(dp.options.some((o) => o.id === "block:M")).toBe(true); // anyone else still can
  });

  it("printed: the superior choice is a vampire — an ally cannot be chosen", () => {
    const state = game({ pre: "superior" });
    state.seats[1]!.minions.push(makeAlly("A", "Bob", 2));
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    const ids = optionIds(engine).filter((o) => o.includes("Dominant Personality:superior"));
    expect(ids.some((o) => o.includes(":M"))).toBe(true);
    expect(ids.some((o) => o.includes(":A"))).toBe(false);
  });

  it("printed: the superior is not offered once a block attempt is underway", () => {
    const state = game({ pot: "superior" });
    const engine = new VtesEngine(state, testRegistry);
    upToBlockAttempt(engine);
    expect(
      engine.decision()!.options.some((o) => o.id.includes("Dominant Personality:superior")),
    ).toBe(false);
  });

  it("LSJ 20011204-3 / PIB 20130704 (G00086): counts as requiring the discipline being used", () => {
    expect(testRegistry["Dominant Personality"]!.requiresDisciplines!(null).sort())
      .toEqual(["pot", "pre"]);
    for (const disc of ["pot", "pre"] as const) {
      const b = game({ [disc]: "basic" });
      const be = new VtesEngine(b, testRegistry);
      passToStepA(be);
      expect(optionIds(be).some((o) => o.startsWith("play:Dominant Personality:superior"))).toBe(false);

      const s = game({ [disc]: "superior" });
      const se = new VtesEngine(s, testRegistry);
      passToStepA(se);
      expect(optionIds(se).some((o) => o.startsWith("play:Dominant Personality:superior:V1"))).toBe(true);
    }
    const none = game({ aus: "superior" });
    const ne = new VtesEngine(none, testRegistry);
    passToStepA(ne);
    expect(optionIds(ne).some((o) => o.startsWith("play:Dominant Personality"))).toBe(false);
  });

  it("ANK 20190425 (G00052): must be played before a modifier not played as announced", () => {
    const state = game({ pot: "superior", dom: "basic" }, [
      { id: "dp", name: "Dominant Personality" },
      { id: "cond", name: "Conditioning" },
    ]);
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    // Positive control: offered right at announcement.
    expect(optionIds(engine).some((o) => o.startsWith("play:Dominant Personality:superior:V1"))).toBe(true);
    // Play Conditioning (not as-announced) first: the window closes.
    choosePrefix(engine, "play:Conditioning:basic:V1");
    settlePlay(engine, state);
    expect(optionIds(engine).some((o) => o.startsWith("play:Dominant Personality:superior"))).toBe(false);
  });

  it("ANK 20181208 (G00052): the action card is replaced before Dominant Personality is offered as announced", () => {
    const state = game(
      { pot: "superior", dom: "basic" },
      [
        { id: "gov", name: "Govern the Unaligned" },
        { id: "dp", name: "Dominant Personality" },
      ],
      [{ id: "rep1", name: "Conditioning" }],
    );
    const engine = new VtesEngine(state, testRegistry);
    choosePrefix(engine, "play:Govern the Unaligned:basic:V1");
    settlePlay(engine, state);
    passAnnounce(engine);
    // The action card was already replaced into hand before the modifier is offered.
    expect(state.seats[0]!.hand.some((c) => c.id === "rep1")).toBe(true);
    expect(optionIds(engine).some((o) => o.startsWith("play:Dominant Personality:superior:V1"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Empires Fall (102318)
// ---------------------------------------------------------------------------

describe("Empires Fall (102318)", () => {
  function empiresGame(tweak: (s: GameState) => void = () => {}): {
    state: GameState;
    engine: VtesEngine;
  } {
    const state = threeSeatGame();
    find(state, "V1").sect = "sabbat";
    find(state, "V1").blood = 3;
    state.seats[0]!.hand.push({ id: "ef1", name: "Empires Fall" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: requires a Sabbat vampire", () => {
    const { state, engine } = empiresGame((s) => {
      find(s, "V1").sect = "camarilla";
    });
    expect(optionIds(engine).some((o) => o.startsWith("play:Empires Fall"))).toBe(false);
    find(state, "V1").sect = "sabbat";
    expect(
      optionIds(new VtesEngine(state, testRegistry)).some((o) =>
        o.startsWith("play:Empires Fall")),
    ).toBe(true);
  });

  it("printed: choose one or more Methuselahs — every non-empty subset is a term, empty is not", () => {
    const { engine } = empiresGame();
    runTrace(engine, politicalTrace("play:Empires Fall"));
    const terms = optionIds(engine).filter((o) => o.startsWith("terms:"));
    expect(terms).toContain("terms:Alice");
    expect(terms).toContain("terms:Bob");
    expect(terms).toContain("terms:Bob,Carol");
    expect(terms).toContain("terms:Alice,Bob,Carol");
    expect(terms).not.toContain("terms:");
    expect(terms.some((o) => o.includes("none"))).toBe(false);
  });

  it("printed: each chosen burns 1, plus 3 if they control a ready vampire of capacity 8+", () => {
    const { state, engine } = empiresGame((s) => {
      find(s, "W").capacity = 8; // Bob has a ready cap-8
    });
    runTrace(engine, politicalTrace("play:Empires Fall"));
    choosePrefix(engine, "terms:Bob,Carol");
    settleReferendum(engine, state, "Alice", "V1", true);
    expect(seatOf(state, "Bob").pool).toBe(6); // 10 − (1 + 3)
    expect(seatOf(state, "Carol").pool).toBe(9); // 10 − 1
    expect(seatOf(state, "Alice").pool).toBe(10); // not chosen
  });

  it("printed: a capacity-8 vampire in torpor earns no bonus; capacity 7 earns none either", () => {
    for (const tweak of [
      (s: GameState) => Object.assign(find(s, "W"), { capacity: 8, inTorpor: true }),
      (s: GameState) => Object.assign(find(s, "W"), { capacity: 7 }),
    ]) {
      const { state, engine } = empiresGame(tweak);
      runTrace(engine, politicalTrace("play:Empires Fall"));
      choosePrefix(engine, "terms:Bob");
      settleReferendum(engine, state, "Alice", "V1", true);
      expect(seatOf(state, "Bob").pool).toBe(9); // base 1 only
    }
  });

  it("printed: the bonus counts VAMPIRES only — a mighty ally earns none", () => {
    const { state, engine } = empiresGame((s) => {
      s.seats[1]!.minions.push(makeAlly("BIG", "Bob", 3, { capacity: 9 }));
    });
    runTrace(engine, politicalTrace("play:Empires Fall"));
    choosePrefix(engine, "terms:Bob");
    settleReferendum(engine, state, "Alice", "V1", true);
    expect(seatOf(state, "Bob").pool).toBe(9);
  });

  it("printed: the caller may choose herself, and a failed referendum burns nothing", () => {
    const failed = empiresGame((s) => {
      find(s, "W").capacity = 8;
    });
    runTrace(failed.engine, politicalTrace("play:Empires Fall"));
    choosePrefix(failed.engine, "terms:Bob");
    settleReferendum(failed.engine, failed.state, "Alice", "V1", false);
    expect(seatOf(failed.state, "Bob").pool).toBe(10);

    // Positive control on the self-choice: Alice burns her own 1 (+3: her
    // acting vampire is capacity 8 here, ready).
    const self = empiresGame((s) => {
      find(s, "V1").capacity = 8;
    });
    runTrace(self.engine, politicalTrace("play:Empires Fall"));
    choosePrefix(self.engine, "terms:Alice");
    settleReferendum(self.engine, self.state, "Alice", "V1", true);
    expect(seatOf(self.state, "Alice").pool).toBe(6); // 10 − (1 + 3)
  });
});

// ---------------------------------------------------------------------------
// Magnetic Authority (102331)
// ---------------------------------------------------------------------------

describe("Magnetic Authority (102331)", () => {
  function withUncontrolled(
    v1: Partial<MinionState>,
    passRef: boolean,
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      title: "prince", blood: 4, sect: "sabbat", path: "Power and the Inner Voice", ...v1,
    });
    state.seats[0]!.uncontrolled.push(
      { card: makeMinion("U1", "Alice", { sect: "sabbat" }), counters: 0 },
      { card: makeMinion("U2", "Alice", { sect: "sabbat" }), counters: 1 },
      { card: makeMinion("U3", "Alice", { sect: "camarilla" }), counters: 0 },
    );
    state.seats[1]!.uncontrolled.push(
      { card: makeMinion("U4", "Bob", { sect: "sabbat" }), counters: 0 },
    );
    state.seats[0]!.hand.push(
      { id: "kr", name: "Kine Resources Contested" },
      { id: "ma", name: "Magnetic Authority" },
    );
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Kine Resources Contested"))!;
    runTrace(engine, [
      ["Alice", opt.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    for (let i = 0; i < 8; i++) {
      const dp = engine.decision();
      if (!dp || dp.window === "referendum.polling") break;
      runTrace(engine, [[dp.seat, dp.options[0]!.id]]);
    }
    // Not usable DURING the referendum, before resolution.
    expect(optionIds(engine).some((o) => o.startsWith("play:Magnetic Authority"))).toBe(false);
    if (passRef) runTrace(engine, [["Alice", "vote:V1:for"]]);
    for (let i = 0; i < 8; i++) {
      const dp = engine.decision();
      if (!dp || dp.window !== "referendum.polling") break;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    return { state, engine };
  }

  function playMA(engine: VtesEngine, state: GameState, pred: (id: string) => boolean): void {
    const opt = engine.decision()!.options.find((o) => pred(o.id))!;
    expect(opt, "Magnetic Authority option").toBeDefined();
    runTrace(engine, [
      ["Alice", opt.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "ma")).toBe(true);
  }

  it("printed: [dom]/[pot] basic adds 2 blood to ONE Sabbat vampire in your uncontrolled region", () => {
    const { state, engine } = withUncontrolled({ disciplines: { dom: "basic" } }, true);
    const ids = optionIds(engine).filter((o) => o.startsWith("play:Magnetic Authority:basic"));
    expect(ids.length).toBe(2); // U1 and U2 only
    expect(ids.every((i) => !i.includes("U3"))).toBe(true); // Camarilla
    expect(ids.every((i) => !i.includes("U4"))).toBe(true); // Bob's region
    playMA(engine, state, (id) => id.includes("Magnetic Authority:basic") && id.includes("U1"));
    const region = seatOf(state, "Alice").uncontrolled;
    expect(region.find((u) => u.card.id === "U1")!.counters).toBe(2);
    expect(region.find((u) => u.card.id === "U2")!.counters).toBe(1);
    expect(region.find((u) => u.card.id === "U3")!.counters).toBe(0);
  });

  it("printed: [DOM]/[POT] superior adds 1 blood to EACH Sabbat vampire in your uncontrolled region", () => {
    const { state, engine } = withUncontrolled({ disciplines: { dom: "superior" } }, true);
    playMA(engine, state, (id) => id.startsWith("play:Magnetic Authority:superior"));
    const region = seatOf(state, "Alice").uncontrolled;
    expect(region.find((u) => u.card.id === "U1")!.counters).toBe(1);
    expect(region.find((u) => u.card.id === "U2")!.counters).toBe(2);
    expect(region.find((u) => u.card.id === "U3")!.counters).toBe(0);
    expect(seatOf(state, "Bob").uncontrolled.find((u) => u.card.id === "U4")!.counters).toBe(0);
  });

  it("LSJ 20011204-3 / PIB 20130704 (G00086): [dom] or [pot], at the level used", () => {
    expect(testRegistry["Magnetic Authority"]!.requiresDisciplines!(null).sort())
      .toEqual(["dom", "pot"]);
    for (const disc of ["dom", "pot"] as const) {
      const b = withUncontrolled({ disciplines: { [disc]: "basic" } }, true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Magnetic Authority:basic"))).toBe(true);
      expect(optionIds(b.engine).some((o) => o.startsWith("play:Magnetic Authority:superior"))).toBe(false);
      const s = withUncontrolled({ disciplines: { [disc]: "superior" } }, true);
      expect(optionIds(s.engine).some((o) => o.startsWith("play:Magnetic Authority:superior"))).toBe(true);
    }
    const none = withUncontrolled({ disciplines: { aus: "superior" } }, true);
    expect(optionIds(none.engine).some((o) => o.startsWith("play:Magnetic Authority"))).toBe(false);
  });

  it("printed: not usable when the referendum FAILED, nor outside that window", () => {
    const failed = withUncontrolled({ disciplines: { dom: "superior" } }, false);
    expect(
      failed.state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === false),
    ).toBe(true);
    expect(optionIds(failed.engine).some((o) => o.startsWith("play:Magnetic Authority"))).toBe(false);

    // Outside the window entirely: an ordinary bleed's step A offers nothing.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "basic" }, blood: 4 });
    state.seats[0]!.uncontrolled.push(
      { card: makeMinion("U1", "Alice", { sect: "sabbat" }), counters: 0 },
    );
    state.seats[0]!.hand.push({ id: "ma", name: "Magnetic Authority" });
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Magnetic Authority"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Privileged Position (102334)
// ---------------------------------------------------------------------------

describe("Privileged Position (102334)", () => {
  const POWER = "Power and the Inner Voice";

  function mastersPhaseWith(cards: Array<{ id: string; name: string }>): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    state.seats[0]!.hand.push(...cards);
    return state;
  }

  /** Quietest-way walker from path-cards.test.ts (pass, then end, then first). */
  function walkTo(engine: VtesEngine, prefix: string, limit = 160): boolean {
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return false;
  }

  function offersMaster(name: string, tweak: (s: GameState) => void = () => {}): boolean {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "a0", name });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    return walkTo(engine, `play:${name}`);
  }

  function twoPower(s: GameState): void {
    const v1 = s.seats[0]!.minions[0]!;
    Object.assign(v1, { sect: "sabbat", path: POWER });
    s.seats[0]!.minions.push({ ...v1, id: "V2", name: "V2", attached: [] });
  }

  it("printed: requires TWO ready vampires of the Path of Power and the Inner Voice", () => {
    expect(offersMaster("Privileged Position", (s) => {
      Object.assign(s.seats[0]!.minions[0]!, { sect: "sabbat", path: POWER });
    })).toBe(false); // one is not enough
    expect(offersMaster("Privileged Position", twoPower)).toBe(true);
    // A torpid second does not count, and neither does a different Path.
    expect(offersMaster("Privileged Position", (s) => {
      twoPower(s);
      s.seats[0]!.minions[1]!.inTorpor = true;
    })).toBe(false);
    expect(offersMaster("Privileged Position", (s) => {
      twoPower(s);
      s.seats[0]!.minions[1]!.path = "Cathari";
    })).toBe(false);
  });

  it("printed: unique — a second copy cannot be played while one is in play", () => {
    const withOne = offersMaster("Privileged Position", (s) => {
      twoPower(s);
      s.seats[0]!.permanents.push(permInPlay("pp0", "Privileged Position", "Alice"));
    });
    expect(withOne).toBe(false);
    // CONTROL: identical fixture without the copy in play offers it.
    expect(offersMaster("Privileged Position", twoPower)).toBe(true);
  });

  it("printed: costs 0 pool to put in play", () => {
    const state = mastersPhaseWith([{ id: "pp1", name: "Privileged Position" }]);
    twoPower(state);
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    choosePrefix(engine, "play:Privileged Position");
    settlePlay(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "pp1")).toBe(true);
  });

  function referendumFixture(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", path: POWER, title: "prince", blood: 5 });
    state.seats[0]!.minions.push({ ...v1, id: "V2", name: "V2", title: null, attached: [] });
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    state.seats[0]!.permanents.push(permInPlay("pp1", "Privileged Position", "Alice"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: after your referendum passes, lock to burn 1 pool from your prey (only the prey)", () => {
    const { state, engine } = referendumFixture();
    const bobBefore = seatOf(state, "Bob").pool;
    const carolBefore = seatOf(state, "Carol").pool;
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    expect(walkTo(engine, "vote:V1:for")).toBe(true);
    runTrace(engine, [["Alice", "vote:V1:for"]]);
    expect(walkTo(engine, "ability:Privileged Position")).toBe(true);
    choosePrefix(engine, "ability:Privileged Position");
    settlePlay(engine, state);

    expect(seatOf(state, "Bob").pool).toBe(bobBefore - 1); // Alice's prey
    expect(seatOf(state, "Carol").pool).toBe(carolBefore);
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.id === "pp1")!;
    expect(entry.locked).toBe(true);
  });

  it("printed: a FAILED referendum opens no drain", () => {
    const { state, engine } = referendumFixture();
    const bobBefore = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    // Let every vote lapse: the caller abstains, so it fails, and the drain
    // is never offered on the way through the after-resolution window.
    let offered = false;
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Privileged Position"))) offered = true;
      engine.choose(passivePick(dp)!.id);
      if (state.eventLog.some((e) => e.type === "ReferendumResolved")) {
        // Keep walking through the after-resolution window before judging.
        for (let j = 0; j < 60; j++) {
          const d2 = engine.decision();
          if (!d2) break;
          if (d2.options.some((o) => o.id.startsWith("ability:Privileged Position"))) offered = true;
          engine.choose(passivePick(d2)!.id);
        }
        break;
      }
    }
    expect(
      state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === false),
    ).toBe(true);
    expect(offered).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(bobBefore);
  });

  it("printed: a referendum called by ANOTHER Methuselah's vampire opens no drain", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { title: "prince", blood: 5 });
    state.seats[1]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    state.seats[0]!.permanents.push(permInPlay("pp1", "Privileged Position", "Alice"));
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const engine = new VtesEngine(state, testRegistry);
    const bobBefore = seatOf(state, "Bob").pool;

    choosePrefix(engine, "play:Anarchist Uprising");
    let offered = false;
    let passed = false;
    for (let i = 0; i < 240; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Privileged Position"))) offered = true;
      const vote = dp.options.find((o) => o.id === "vote:W:for");
      if (vote) {
        engine.choose(vote.id);
        continue;
      }
      engine.choose(passivePick(dp)!.id);
      if (state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)) passed = true;
      if (passed && i > 40) break;
    }
    // Control: Bob's referendum really passed (prince, 2 votes, unopposed)…
    expect(passed).toBe(true);
    // …but it was not called by a vampire Alice controls.
    expect(offered).toBe(false);
    // The only pool Bob lost is Anarchist Uprising's own burn (one per ready
    // vampire he controls: W and M) — Privileged Position took nothing.
    expect(seatOf(state, "Bob").pool).toBe(bobBefore - 2);
  });
});

// ---------------------------------------------------------------------------
// Relentlessness (102337)
// ---------------------------------------------------------------------------

describe("Relentlessness (102337)", () => {
  function game(
    disc: Record<string, "basic" | "superior">,
    card = "Relentlessness",
  ): GameState {
    const state = threeSeatGame();
    const reqPath = testRegistry[card]?.requiresPaths?.()?.[0];
    Object.assign(state.seats[0]!.minions[0]!, {
      disciplines: disc,
      blood: 4,
      ...(reqPath ? { sect: "sabbat" as const, path: reqPath } : {}),
    });
    state.seats[0]!.hand.push({ id: "c", name: card });
    return state;
  }

  function upToBlockAttempt(engine: VtesEngine): void {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
  }

  function actionIdOf(state: GameState): string {
    const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
    if (!ev || ev.type !== "ActionAnnounced") throw new Error("no actionId");
    return ev.actionId;
  }

  it("printed: [cel] or [for] +1 stealth during a block attempt (costs 1 blood)", () => {
    for (const disc of [{ cel: "basic" as const }, { for: "basic" as const }]) {
      const state = game(disc);
      const engine = new VtesEngine(state, testRegistry);
      upToBlockAttempt(engine);
      const bloodBefore = find(state, "V1").blood;
      choosePrefix(engine, "play:Relentlessness:basic");
      settlePlay(engine, state);
      expect(currentStealth(state, actionIdOf(state))).toBe(1);
      expect(find(state, "V1").blood).toBe(bloodBefore - 1);
    }
  });

  it("printed: the basic stealth is not offered with no block attempt underway", () => {
    const state = game({ cel: "basic" });
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Relentlessness"))).toBe(false);
    // CONTROL: the identical fixture with an attempt underway offers it.
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    expect(optionIds(engine).some((o) => o.startsWith("play:Relentlessness:basic"))).toBe(true);
  });

  it("printed: [CEL] or [FOR] — the attempt fails and that minion cannot attempt again", () => {
    for (const disc of [{ cel: "superior" as const }, { for: "superior" as const }]) {
      const state = game(disc);
      const engine = new VtesEngine(state, testRegistry);
      upToBlockAttempt(engine);
      const bloodBefore = find(state, "V1").blood;
      choosePrefix(engine, "play:Relentlessness:superior");
      settlePlay(engine, state);
      runTrace(engine, [
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // attempt cycle
        ["Alice", "pass"],
      ]);
      expect(find(state, "V1").blood).toBe(bloodBefore - 1); // printed cost
      const dp = engine.decision()!;
      expect(dp.seat).toBe("Bob");
      expect(dp.options.some((o) => o.id === "block:M")).toBe(false); // barred
      expect(dp.options.some((o) => o.id === "block:W")).toBe(true); // Methuselah may retry with another
      expect(find(state, "M").locked).toBe(false); // a failed block does not lock
    }
  });

  it("printed: the superior is not offered with no block attempt underway", () => {
    const state = game({ cel: "superior" });
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.includes("Relentlessness:superior"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    expect(optionIds(engine).some((o) => o.includes("Relentlessness:superior"))).toBe(true);
  });

  it("LSJ 20011204-3 / PIB 20130704 (G00086): counts as requiring [cel] or [for] at the level used", () => {
    expect(testRegistry["Relentlessness"]!.requiresDisciplines!(null).sort())
      .toEqual(["cel", "for"]);
    // cel basic: basic offered in an attempt, superior not.
    const b = game({ cel: "basic" });
    const be = new VtesEngine(b, testRegistry);
    upToBlockAttempt(be);
    expect(optionIds(be).some((o) => o.startsWith("play:Relentlessness:basic"))).toBe(true);
    expect(optionIds(be).some((o) => o.startsWith("play:Relentlessness:superior"))).toBe(false);
    // cel superior: both roads open (superior implies basic).
    const s = game({ cel: "superior" });
    const se = new VtesEngine(s, testRegistry);
    upToBlockAttempt(se);
    expect(optionIds(se).some((o) => o.startsWith("play:Relentlessness:superior"))).toBe(true);
    // Neither discipline: nothing.
    const n = game({ aus: "superior" });
    const ne = new VtesEngine(n, testRegistry);
    upToBlockAttempt(ne);
    expect(optionIds(ne).some((o) => o.startsWith("play:Relentlessness"))).toBe(false);
  });

  it("printed: a vampire who cannot pay the 1 blood is not offered the card (p. 9)", () => {
    const broke = game({ cel: "basic" });
    find(broke, "V1").blood = 0;
    const be = new VtesEngine(broke, testRegistry);
    runTrace(be, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(optionIds(be).some((o) => o.startsWith("play:Relentlessness"))).toBe(false);
    // CONTROL: one blood in hand and it is offered.
    const funded = game({ cel: "basic" });
    find(funded, "V1").blood = 1;
    const fe = new VtesEngine(funded, testRegistry);
    upToBlockAttempt(fe);
    expect(optionIds(fe).some((o) => o.startsWith("play:Relentlessness:basic"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Unthinkable Humiliation (102346)
// ---------------------------------------------------------------------------

describe("Unthinkable Humiliation (102346)", () => {
  function tollOf(dp: DecisionPoint, id: string): number | null {
    const o = dp.options.find((x) => x.id === id);
    return o && o.kind === "declareBlock" ? (o as { toll?: number }).toll ?? null : null;
  }

  function game(
    disc: Record<string, "basic" | "superior">,
    card = "Unthinkable Humiliation",
  ): GameState {
    const state = threeSeatGame();
    const reqPath = testRegistry[card]?.requiresPaths?.()?.[0];
    Object.assign(state.seats[0]!.minions[0]!, {
      disciplines: disc,
      blood: 4,
      ...(reqPath ? { sect: "sabbat" as const, path: reqPath } : {}),
    });
    state.seats[0]!.hand.push({ id: "c", name: card });
    return state;
  }

  function playAtStepA(engine: VtesEngine, state: GameState, prefix: string): void {
    passToStepA(engine);
    choosePrefix(engine, prefix);
    settlePlay(engine, state);
    runTrace(engine, [["Alice", "pass"]]);
  }

  it("printed: [pot] or [pre] — minions must burn 1 blood to attempt to block (0-blood minion barred)", () => {
    const state = game({ pot: "basic" });
    find(state, "W").blood = 0;
    const engine = new VtesEngine(state, testRegistry);
    playAtStepA(engine, state, "play:Unthinkable Humiliation:basic");

    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(tollOf(dp, "block:M")).toBe(1); // CONTROL: M has blood, toll is 1
    expect(dp.options.some((o) => o.id === "block:W")).toBe(false); // no blood to burn
    const before = find(state, "M").blood;
    runTrace(engine, [["Bob", "block:M"]]);
    expect(find(state, "M").blood).toBe(before - 1); // paid for the attempt
  });

  it("printed: an ally pays the toll out of life", () => {
    const state = game({ pre: "basic" });
    state.seats[1]!.minions.push(makeAlly("A", "Bob", 2));
    const engine = new VtesEngine(state, testRegistry);
    playAtStepA(engine, state, "play:Unthinkable Humiliation:basic");

    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "block:A")).toBe(true);
    runTrace(engine, [["Bob", "block:A"]]);
    expect(find(state, "A").blood).toBe(1); // lost 1 life
  });

  it("printed: [POT] or [PRE] as above, and minions get -1 intercept", () => {
    const state = game({ pre: "superior" });
    for (const id of ["M", "W"]) {
      find(state, id).attached.push({
        card: { id: `scope-${id}`, name: "Scope" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 1 },
        tags: [],
      });
    }
    const engine = new VtesEngine(state, testRegistry);
    playAtStepA(engine, state, "play:Unthinkable Humiliation:superior");

    const actionId = [...state.eventLog].reverse()
      .find((e) => e.type === "ActionAnnounced")!.actionId;
    expect(currentIntercept(state, actionId, "M")).toBe(0);
    expect(currentIntercept(state, actionId, "W")).toBe(0);
    // And the tax rides along (superior is "as above").
    const dp = engine.decision()!;
    expect(tollOf(dp, "block:M")).toBe(1);
  });

  it("LSJ 20031121-2 (G00088): a minion who already attempted may resign and pay no blood", () => {
    function resignGame(stay: boolean) {
      const state = game({ pot: "basic" });
      Object.assign(find(state, "M"), { blood: 4 });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce → A
        ["Alice", "pass"],
        ["Bob", "block:M"], // the attempt is declared BEFORE the tax exists
      ]);
      choosePrefix(engine, "play:Unthinkable Humiliation:basic");
      settlePlay(engine, state);
      runTrace(engine, [["Alice", "pass"]]); // into the attempt window
      const dp = engine.decision()!;
      expect(dp.seat).toBe("Bob");
      return { state, engine, dp, stay };
    }

    // Resign: the cancel option is offered, pays nothing, attempt cancelled.
    {
      const { state, engine, dp } = resignGame(false);
      expect(dp.options.some((o) => o.id === "cancelblock:M")).toBe(true);
      const before = find(state, "M").blood;
      engine.choose("cancelblock:M");
      expect(find(state, "M").blood).toBe(before);
      advance(engine, () => state.eventLog.some((e) => e.type === "BlockAttemptCancelled"));
      expect(find(state, "M").blood).toBe(before);
      expect(find(state, "M").locked).toBe(false);
    }
    // CONTROL: staying in the attempt pays the newly imposed toll instead.
    {
      const { state, engine, dp } = resignGame(true);
      expect(dp.options.some((o) => o.id === "cancelblock:M")).toBe(true);
      const before = find(state, "M").blood;
      engine.choose(passivePick(dp)!.id); // pass = stay
      advance(engine, () => state.eventLog.some((e) => e.type === "BlockSucceeded"));
      expect(find(state, "M").blood).toBe(before - 1);
    }
  });

  it("LSJ 20020612 (G00102): playable any time before resolution — no block attempt required, and in state C", () => {
    // In step A, before anyone has attempted anything.
    const a = game({ pot: "superior" });
    const ae = new VtesEngine(a, testRegistry);
    passToStepA(ae);
    expect(optionIds(ae).some((o) => o.startsWith("play:Unthinkable Humiliation:superior"))).toBe(true);

    // During a live block attempt (step B).
    const b = game({ pot: "superior" });
    const be = new VtesEngine(b, testRegistry);
    runTrace(be, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(optionIds(be).some((o) => o.startsWith("play:Unthinkable Humiliation:superior"))).toBe(true);

    // In state C, after blocks are declined, before the action resolves.
    const c = game({ pre: "superior" });
    const ce = new VtesEngine(c, testRegistry);
    runTrace(ce, [["Alice", "bleed:V1"]]);
    let atC = false;
    let played = false;
    for (let i = 0; i < 60 && !atC; i++) {
      const dp = ce.decision();
      const af = c.frames.find((f) => f.kind === "action");
      if (!dp || af?.kind !== "action") break;
      if (af.step === "C" && dp.seat === "Alice") {
        atC = true;
        expect(optionIds(ce).some((o) => o.startsWith("play:Unthinkable Humiliation:superior"))).toBe(true);
        choosePrefix(ce, "play:Unthinkable Humiliation:superior");
        settlePlay(ce, c);
        played = true;
      } else {
        ce.choose(passivePick(dp)!.id);
      }
    }
    expect(atC).toBe(true);
    expect(played).toBe(true);
    expect(c.eventLog.some(
      (e) => e.type === "ActionInterceptModified" && e.source === "Unthinkable Humiliation")).toBe(true);
  });

  it("printed: a vampire with neither [pot] nor [pre] cannot play it", () => {
    const state = game({ aus: "superior" });
    const engine = new VtesEngine(state, testRegistry);
    passToStepA(engine);
    expect(optionIds(engine).some((o) => o.startsWith("play:Unthinkable Humiliation"))).toBe(false);
    // CONTROL: [pot] basic opens the basic mode.
    const control = game({ pot: "basic" });
    const ce = new VtesEngine(control, testRegistry);
    passToStepA(ce);
    expect(optionIds(ce).some((o) => o.startsWith("play:Unthinkable Humiliation:basic"))).toBe(true);
  });

  it("LSJ 20011204-3 / PIB 20130704 (G00086): counts as requiring [pot] or [pre] at the level used", () => {
    expect(testRegistry["Unthinkable Humiliation"]!.requiresDisciplines!(null).sort())
      .toEqual(["pot", "pre"]);
    for (const disc of ["pot", "pre"] as const) {
      const b = game({ [disc]: "basic" });
      const be = new VtesEngine(b, testRegistry);
      passToStepA(be);
      expect(optionIds(be).some((o) => o.startsWith("play:Unthinkable Humiliation:basic"))).toBe(true);
      expect(optionIds(be).some((o) => o.startsWith("play:Unthinkable Humiliation:superior"))).toBe(false);
      const s = game({ [disc]: "superior" });
      const se = new VtesEngine(s, testRegistry);
      passToStepA(se);
      expect(optionIds(se).some((o) => o.startsWith("play:Unthinkable Humiliation:superior"))).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// War of Ages (102348)
// ---------------------------------------------------------------------------

describe("War of Ages (102348)", () => {
  function warGame(v1: Partial<MinionState>): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", title: "bishop", blood: 3, ...v1 });
    state.seats[0]!.hand.push({ id: "wa1", name: "War of Ages" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function inPlayGame(): GameState {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(permInPlay("wa", "War of Ages", "Alice"));
    return state;
  }

  /** Run `seat`'s unlock phase and return the pool each seat lost. */
  function unlockPhase(state: GameState, seat: string): Record<string, number> {
    const before = Object.fromEntries(state.seats.map((s) => [s.id, s.pool]));
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.seat = seat;
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      const pending = dp?.options.find((o) => o.id.startsWith("unlockEffect:"));
      if (!dp || !pending) break;
      engine.choose(pending.id);
    }
    const dp = engine.decision();
    const end = dp?.window === "turn.unlock" && dp.seat === seat
      ? dp.options.find((o) => o.id === "pass")
      : undefined;
    if (end) engine.choose(end.id);
    return Object.fromEntries(
      state.seats.map((s) => [s.id, (before[s.id] ?? 0) - s.pool]),
    );
  }

  it("printed: requires a titled Sabbat vampire", () => {
    const untitled = warGame({ title: null });
    expect(optionIds(untitled.engine).some((o) => o.startsWith("play:War of Ages"))).toBe(false);
    find(untitled.state, "V1").title = "priscus";
    expect(
      optionIds(new VtesEngine(untitled.state, testRegistry)).some((o) =>
        o.startsWith("play:War of Ages")),
    ).toBe(true);

    const camarilla = warGame({ sect: "camarilla" });
    expect(optionIds(camarilla.engine).some((o) => o.startsWith("play:War of Ages"))).toBe(false);
  });

  it("printed: a successful referendum puts this card in play", () => {
    const { state, engine } = warGame({});
    runTrace(engine, politicalTrace("play:War of Ages"));
    settleReferendum(engine, state, "Alice", "V1", true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "wa1")).toBe(true);
  });

  it("printed: a failed referendum does not put it in play", () => {
    const { state, engine } = warGame({});
    runTrace(engine, politicalTrace("play:War of Ages"));
    settleReferendum(engine, state, "Alice", "V1", false);
    expect(
      state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === false),
    ).toBe(true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "wa1")).toBe(false);
  });

  it("LSJ 20100129 / ANK 20191228 (G00158): a second copy cannot be played while one is in play (uniqueness)", () => {
    const state = inPlayGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", title: "bishop", blood: 3 });
    state.seats[0]!.hand.push({ id: "wa2", name: "War of Ages" });
    const engine = new VtesEngine(state, testRegistry);
    expect(optionIds(engine).some((o) => o.startsWith("play:War of Ages"))).toBe(false);
    // CONTROL: identical fixture with no copy in play offers it.
    seatOf(state, "Alice").permanents = [];
    expect(
      optionIds(new VtesEngine(state, testRegistry)).some((o) =>
        o.startsWith("play:War of Ages")),
    ).toBe(true);
  });

  it("printed: during the prey's unlock phase they burn 1 pool — nobody else at their own unlock", () => {
    const state = inPlayGame();
    expect(unlockPhase(state, "Bob")["Bob"]).toBe(1); // Alice's prey
    expect(unlockPhase(state, "Carol")["Carol"]).toBe(0);
    expect(unlockPhase(state, "Alice")["Alice"]).toBe(0);
  });

  it("printed: after the prey is ousted, burn this card and gain 3 additional pool", () => {
    const state = inPlayGame();
    const pool = seatOf(state, "Alice").pool;
    seatOf(state, "Bob").pool = 0;
    new VtesEngine(state, testRegistry).decision(); // settling ousts Bob
    expect(seatOf(state, "Bob").ousted).toBe(true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "wa")).toBe(false);
    // 3 from the card, plus the ordinary 6 for ousting your prey (p. 36).
    expect(seatOf(state, "Alice").pool).toBe(pool + 3 + 6);
  });

  it("printed: vampires can call a referendum to burn it, as a +1 stealth political action costing 1 pool", () => {
    const state = inPlayGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("act:War of Ages:wa:vote:"));
    expect(opt).toBeDefined();
    runTrace(engine, [
      ["Bob", opt!.id],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
      ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"],
    ]);
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no referendum");
    expect(rf.fromCardInPlay).toBe(true);
    // The +1 stealth rides on the granted action itself.
    expect(currentStealth(state, rf.actionId)).toBe(1);

    {
      // CONTROL pair on the pool cost: a caller who cannot pay 1 pool is not
      // offered the call; with pool to spare, he is. (Fresh states: asking
      // at pool 0 settles Bob into an oust.)
      const broke = inPlayGame();
      const tf2 = broke.frames[0]!;
      if (tf2.kind === "turn") tf2.seat = "Bob";
      seatOf(broke, "Bob").pool = 0;
      expect(
        new VtesEngine(broke, testRegistry).decision()?.options.some((o) =>
          o.id.startsWith("act:War of Ages")),
      ).toBeFalsy();

      const funded = inPlayGame();
      const tf3 = funded.frames[0]!;
      if (tf3.kind === "turn") tf3.seat = "Bob";
      expect(
        new VtesEngine(funded, testRegistry).decision()?.options.some((o) =>
          o.id.startsWith("act:War of Ages:wa:vote:")),
      ).toBe(true);
    }
  });
});
