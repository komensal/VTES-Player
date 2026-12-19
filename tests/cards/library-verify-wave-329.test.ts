/**
 * Verification wave 329 — priority T2 top-of-list:
 * Graverobbing (100852), Raising the Portcullis (102303),
 * Umbrous Clutch (102306), Phantasmagoria (102358),
 * Hafthor Thorsteinsson (G7) (201783), Noluthando (G7) (201785),
 * Dawn Operation (100501), Golconda: Inner Peace (100842),
 * Sight Beyond Sight (101780), Vast Wealth (102092).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook. Each negative
 * assertion has a positive control on the same fixture with only the tested
 * condition changed.
 *
 * Ruling citations covered here:
 *  - Graverobbing: ANK 20210226 (G00065), ANK 20210124 (G00080)
 *  - Raising the Portcullis: ANK 20191228 (G00158)
 *  - Phantasmagoria: ANK 20220116 (G00105)
 *  - Dawn Operation: LSJ 20020314, PIB 20130319, PIB 20150603-1
 *  - Sight Beyond Sight: LSJ 20100203-2 (G00092)
 *  - Vast Wealth: TOM 19960130, RTR 19960124, TOM 19951107,
 *    RTR 19941109, RTR 20010711, TOM 19950407, RTR 19951017,
 *    PIB 20121028
 *  - the remaining group-ruling citations are marked not applicable on
 *    named comment lines beside their group's test.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import {
  capacityOf,
  currentBleed,
  currentIntercept,
  currentStealth,
  VtesEngine,
} from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Opt = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function maybe(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function options(engine: VtesEngine): Opt[] {
  return engine.decision()?.options ?? [];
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

function choose(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision for ${prefix}`);
  const opt =
    dp.options.find((o) => o.id === prefix) ??
    dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`no option ${prefix}; legal: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
  return opt.id;
}

function walkUntil(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 220,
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

function walkTo(engine: VtesEngine, prefix: string, limit = 220): boolean {
  return walkUntil(engine, (dp) => dp.options.some((o) => o.id.startsWith(prefix)), limit);
}

function passAll(engine: VtesEngine, state: GameState, limit = 260): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function actionOf(state: GameState) {
  const f = state.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
}

/** Choose `blockId` when offered, then pass the block-attempt cycle until the
 *  attempt resolves (BlockSucceeded / BlockFailed), returning the event mark
 *  taken just before the block choice. */
function blockAndSettle(engine: VtesEngine, state: GameState, blockId: string): number {
  let mark = -1;
  for (let i = 0; i < 160; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (mark < 0) {
      if (dp.options.some((o) => o.id === blockId)) {
        mark = state.eventLog.length;
        engine.choose(blockId);
        continue;
      }
    } else if (
      state.eventLog.slice(mark).some(
        (e) =>
          e.type === "BlockSucceeded" ||
          e.type === "BlockFailed" ||
          e.type === "BlockAttemptCancelled",
      )
    ) {
      break;
    }
    const pick = passivePick(dp);
    if (!pick) break;
    engine.choose(pick.id);
  }
  return mark;
}

function combatOf(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

/** Answer cheaply until no combat frame remains (pass, hand strike, press:end). */
function drainCombat(engine: VtesEngine, state: GameState, limit = 80): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "combat")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id.startsWith("strike:hand")) ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
}

/** Give a minion its printed crypt card's self-attached entry. */
function giveCrypt(minion: MinionState, cryptName: string): MinionState {
  const entry = testRegistry[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  minion.attached.push({
    card: { id: minion.id, name: cryptName },
    controller: minion.controller,
    owner: minion.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return minion;
}

function entryFrom(
  id: string,
  name: string,
  over: Partial<PermanentInPlay> = {},
): PermanentInPlay {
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

function attach(minion: MinionState, p: PermanentInPlay): PermanentInPlay {
  minion.attached.push(p);
  return p;
}

function masterPhaseGame(
  cards: string[],
  setup: (state: GameState) => void = () => {},
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `mc${i}`, name }));
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function resolvePolitical(
  engine: VtesEngine,
  state: GameState,
  opts: { callerSeat?: string; againstSeat?: string; againstMinion?: string } = {},
): void {
  for (let i = 0; i < 260; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    if (opts.againstSeat === dp.seat && opts.againstMinion) {
      const against = dp.options.find(
        (o) => o.id === `vote:${opts.againstMinion}:against`,
      );
      if (against) {
        engine.choose(against.id);
        continue;
      }
    } else if (opts.againstSeat === dp.seat) {
      const against = dp.options.find(
        (o) => o.id.startsWith("vote:") && o.id.endsWith(":against"),
      );
      if (against) {
        engine.choose(against.id);
        continue;
      }
    }
    if (!opts.againstSeat && dp.options.some((o) => o.id === "vote:caller:for")) {
      engine.choose("vote:caller:for");
      continue;
    }
    if (!opts.againstSeat && dp.seat === opts.callerSeat) {
      const forVote = dp.options.find(
        (o) => o.id.startsWith("vote:") && o.id.endsWith(":for"),
      );
      if (forVote) {
        engine.choose(forVote.id);
        continue;
      }
    }
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

// ===========================================================================
// Graverobbing (100852)
// ===========================================================================

describe("Graverobbing (100852)", () => {
  function graveGame(level: "basic" | "superior", reducer = false) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = { dom: level };
    v1.blood = 5;
    find(state, "M").inTorpor = true;
    if (reducer) {
      v1.attached.push(
        entryFrom("red", "Test cost reducer", {
          controller: "Alice",
          statics: {
            playCostMod: {
              amount: -1,
              pays: "blood",
              cardName: "Graverobbing",
              minions: "bearer",
            },
          },
          tags: [],
        }),
      );
    }
    state.seats[0]!.hand.push({ id: "gr", name: "Graverobbing" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: steals a vampire in torpor from ANOTHER Methuselah; [DOM] may burn 2 blood to ready it", () => {
    const basic = graveGame("basic");
    const basicIds = ids(basic.engine).filter((i) => i.startsWith("play:Graverobbing:basic"));
    expect(basicIds.some((i) => i.includes(":M:"))).toBe(true);
    // "controlled by another Methuselah": own torpid vampire is not a target.
    basic.state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { inTorpor: true, blood: 2 }),
    );
    const withOwn = ids(new VtesEngine(basic.state, testRegistry)).filter((i) =>
      i.startsWith("play:Graverobbing:basic"),
    );
    expect(withOwn.some((i) => i.split(":")[4] === "V2")).toBe(false);
    expect(withOwn.some((i) => i.split(":")[4] === "M")).toBe(true);
    expect(withOwn.some((i) => i.split(":")[4] === "W")).toBe(false); // W is NOT in torpor

    choose(basic.engine, "play:Graverobbing:basic:V1:M");
    passAll(basic.engine, basic.state);
    expect(find(basic.state, "M").controller).toBe("Alice");
    expect(find(basic.state, "M").inTorpor).toBe(true);
    expect(find(basic.state, "V1").blood).toBe(5);

    const superior = graveGame("superior");
    const readyIds = ids(superior.engine).filter((i) => i.startsWith("play:Graverobbing:superior"));
    expect(readyIds.some((i) => i.includes(":M:1:"))).toBe(true);
    choose(superior.engine, readyIds.find((i) => i.includes(":M:1:"))!);
    passAll(superior.engine, superior.state);
    expect(find(superior.state, "M").controller).toBe("Alice");
    expect(find(superior.state, "M").inTorpor).toBe(false);
    expect(find(superior.state, "V1").blood).toBe(3);

    const decline = graveGame("superior");
    choose(decline.engine, ids(decline.engine).find((i) => i.includes(":M:0:"))!);
    passAll(decline.engine, decline.state);
    expect(find(decline.state, "M").controller).toBe("Alice");
    expect(find(decline.state, "M").inTorpor).toBe(true);
    expect(find(decline.state, "V1").blood).toBe(5);
  });

  it("ANK 20210226 (G00065): burning 2 blood for the move is NOT reduced by a card-cost reducer", () => {
    const t = graveGame("superior", true);
    const option = ids(t.engine).find((i) => i.startsWith("play:Graverobbing:superior") && i.includes(":M:1:"));
    expect(option).toBeDefined();
    choose(t.engine, option!);
    passAll(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(3); // exactly 2 burned, not 1
    expect(
      t.state.eventLog
        .filter((e) => e.type === "BloodBurned" && e.minion === "V1")
        .map((e) => (e.type === "BloodBurned" ? e.amount : 0)),
    ).toEqual([2]);
  });

  it("ANK 20210124 (G00080): target no longer in torpor at resolution fizzles — successful, no effect, no blood burned", () => {
    const t = graveGame("superior");
    choose(
      t.engine,
      ids(t.engine).find((i) => i.startsWith("play:Graverobbing:superior") && i.includes(":M:1:"))!,
    );
    for (let i = 0; i < 40; i++) {
      if (t.state.eventLog.some((e) => e.type === "ActionAnnounced")) break;
      const dp = t.engine.decision()!;
      t.engine.choose(passivePick(dp)!.id);
    }
    find(t.state, "M").inTorpor = false; // rescued before resolution
    passAll(t.engine, t.state);
    expect(t.state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
    expect(find(t.state, "M").controller).toBe("Bob"); // no steal
    expect(find(t.state, "V1").blood).toBe(5); // no blood burned
    expect(t.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1")).toBe(false);

    // Positive control: identical fixture, target still in torpor.
    const ok = graveGame("superior");
    choose(
      ok.engine,
      ids(ok.engine).find((i) => i.startsWith("play:Graverobbing:superior") && i.includes(":M:1:"))!,
    );
    passAll(ok.engine, ok.state);
    expect(find(ok.state, "M").controller).toBe("Alice");
    expect(find(ok.state, "M").inTorpor).toBe(false);
    expect(find(ok.state, "V1").blood).toBe(3);
  });
  // LSJ 20070411: not applicable separately — same group ruling G00080, asserted by the ANK 20210124 test above.
  // LSJ 20090514: not applicable separately — same group ruling G00080, asserted by the ANK 20210124 test above.
});

// ===========================================================================
// Raising the Portcullis (102303)
// ===========================================================================

describe("Raising the Portcullis (102303)", () => {
  function portcullisGame(setup: (state: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Lasombra" });
    state.seats[0]!.hand.push({ id: "rtp", name: "Raising the Portcullis" });
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function played(setup: (state: GameState) => void = () => {}): GameState {
    const t = portcullisGame(setup);
    choose(t.engine, "play:Raising the Portcullis");
    resolvePolitical(t.engine, t.state, { callerSeat: "Alice" });
    return t.state;
  }

  it("printed: a Lasombra political action; a successful referendum puts it in play", () => {
    const ok = portcullisGame();
    expect(ids(ok.engine).some((i) => i.startsWith("play:Raising the Portcullis"))).toBe(true);
    choose(ok.engine, "play:Raising the Portcullis");
    resolvePolitical(ok.engine, ok.state, { callerSeat: "Alice" });
    const entry = seatOf(ok.state, "Alice").permanents.find((p) => p.card.id === "rtp");
    expect(entry).toBeDefined();
    expect(entry!.tags).toContain("Raising the Portcullis");
    expect(entry!.aura).toEqual({
      scope: "controller",
      bleed: 1,
      whilePreyHasTorporVampire: true,
    });

    // Negative: a non-Lasombra cannot play it.
    const wrong = portcullisGame((s) => {
      find(s, "V1").clan = "Brujah";
    });
    expect(ids(wrong.engine).some((i) => i.startsWith("play:Raising the Portcullis"))).toBe(false);
  });

  it("printed: a FAILED referendum does not put it in play (burned as the held card)", () => {
    const t = portcullisGame((s) => {
      Object.assign(find(s, "W"), { title: "prince" }); // 2 votes against
    });
    choose(t.engine, "play:Raising the Portcullis");
    resolvePolitical(t.engine, t.state, {
      callerSeat: "Alice",
      againstSeat: "Bob",
      againstMinion: "W",
    });
    expect(seatOf(t.state, "Alice").permanents.some((p) => p.card.name === "Raising the Portcullis")).toBe(false);
    expect(
      t.state.eventLog.some((e) => e.type === "CardBurned" && e.name === "Raising the Portcullis"),
    ).toBe(true);
  });

  it("printed: +1 bleed for your vampires ONLY while your prey controls a vampire in torpor", () => {
    function bleedValue(setup: (state: GameState) => void): number {
      const state = played(setup);
      const v1 = find(state, "V1");
      v1.locked = false;
      v1.bledThisTurn = false;
      const engine = new VtesEngine(state, testRegistry);
      choose(engine, "bleed:V1");
      const af = actionOf(state);
      if (!af) throw new Error("no action");
      return currentBleed(state, af);
    }
    expect(bleedValue((s) => {
      find(s, "M").inTorpor = true;
    })).toBe(2); // prey Bob has a torpid vampire
    expect(bleedValue(() => {})).toBe(1); // control: no torpid vampire
    expect(bleedValue((s) => {
      find(s, "N").inTorpor = true; // Carol is Alice's predator, not prey
    })).toBe(1);
  });

  it("printed: any vampire can call a +1 stealth political referendum to burn it; passing burns it, failing keeps it", () => {
    // Positive: A2 calls, titled for 2 votes; passes and burns the card.
    const state = played((s) => {
      s.seats[0]!.minions.push(makeMinion("A2", "Alice", { title: "prince", blood: 3 }));
    });
    const v1 = find(state, "V1");
    v1.locked = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:Raising the Portcullis:rtp:vote:A2");
    choose(engine, "act:Raising the Portcullis:rtp:vote:A2");
    const af = actionOf(state)!;
    expect(af.political).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(1);
    resolvePolitical(engine, state, { callerSeat: "Alice" });
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "rtp")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "rtp")).toBe(true);

    // Negative: a failed burn referendum leaves the card in play.
    const failed = played((s) => {
      s.seats[0]!.minions.push(makeMinion("A2", "Alice", { title: "prince", blood: 3 }));
      Object.assign(find(s, "W"), { title: "prince" }); // Bob votes 2 against
    });
    find(failed, "V1").locked = false;
    const e2 = new VtesEngine(failed, testRegistry);
    choose(e2, "act:Raising the Portcullis:rtp:vote:A2");
    resolvePolitical(e2, failed, {
      callerSeat: "Alice",
      againstSeat: "Bob",
      againstMinion: "W",
    });
    expect(seatOf(failed, "Alice").permanents.some((p) => p.card.id === "rtp")).toBe(true);
  });

  it("ANK 20191228 (G00158): a second copy cannot be played while you already control one (uniqueness term)", () => {
    const state = portcullisGame().state;
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("play:Raising the Portcullis"))).toBe(true);
    seatOf(state, "Alice").permanents.push(
      entryFrom("rtp-own", "Raising the Portcullis", { controller: "Alice" }),
    );
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("play:Raising the Portcullis"))).toBe(false);
    expect(testRegistry["Raising the Portcullis"]!.isUnique).not.toBe(true);

    // Positive control: another Methuselah's copy does not bar Alice.
    const other = portcullisGame().state;
    seatOf(other, "Bob").permanents.push(
      entryFrom("rtp-bob", "Raising the Portcullis", { controller: "Bob" }),
    );
    expect(ids(new VtesEngine(other, testRegistry)).some((i) => i.startsWith("play:Raising the Portcullis"))).toBe(true);
  });
  // LSJ 20100129: not applicable separately — same group ruling G00158, asserted by the ANK 20191228 test above.
});

// ===========================================================================
// Umbrous Clutch (102306)
// ===========================================================================

describe("Umbrous Clutch (102306)", () => {
  function clutchGame(level: "basic" | "superior" | null, setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = level ? { obl: level } : {};
    state.seats[0]!.hand.push({ id: "uc", name: "Umbrous Clutch" });
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: requires [obl]; +1 stealth action entering combat with a ready minion (not itself or a torpid one)", () => {
    const none = clutchGame(null);
    expect(ids(none.engine).some((i) => i.startsWith("play:Umbrous Clutch"))).toBe(false);

    const basic = clutchGame("basic", (s) => {
      find(s, "M").inTorpor = true;
      s.seats[1]!.minions.push(makeAlly("AL", "Bob", 2));
    });
    const opts = ids(basic.engine).filter((i) => i.startsWith("play:Umbrous Clutch"));
    const targets = opts.map((i) => i.split(":")[4]);
    expect(opts.some((i) => i.startsWith("play:Umbrous Clutch:basic:V1:W"))).toBe(true);
    expect(targets).toContain("AL");
    expect(targets).not.toContain("M"); // torpid cannot fight
    expect(targets).not.toContain("V1"); // not itself
    expect(opts.some((i) => i.startsWith("play:Umbrous Clutch:superior"))).toBe(false);

    choose(basic.engine, "play:Umbrous Clutch:basic:V1:W");
    for (let i = 0; i < 12 && !actionOf(basic.state); i++) {
      basic.engine.choose(passivePick(basic.engine.decision()!)!.id);
    }
    const af = actionOf(basic.state)!;
    expect(currentStealth(basic.state, af.actionId)).toBe(1);
    expect(af.rushRiders?.maneuver ?? 0).toBe(0);
    passAll(basic.engine, basic.state);
    expect(basic.state.eventLog.some((e) => e.type === "CombatBegan" && e.acting === "V1" && e.opposing === "W")).toBe(true);
    expect(basic.state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "uc")).toBe(true);
  });

  it("printed: [OBL] adds 1 optional maneuver during that combat (basic offers none)", () => {
    function run(level: "basic" | "superior") {
      const t = clutchGame(level);
      expect(ids(t.engine).some((i) => i.startsWith("play:Umbrous Clutch:superior"))).toBe(level === "superior");
      choose(t.engine, `play:Umbrous Clutch:${level}:V1:W`);
      for (let i = 0; i < 12 && !actionOf(t.state); i++) {
        t.engine.choose(passivePick(t.engine.decision()!)!.id);
      }
      expect(actionOf(t.state)?.rushRiders?.maneuver ?? 0).toBe(level === "superior" ? 1 : 0);
      const seen: string[] = [];
      for (let i = 0; i < 120; i++) {
        const dp = t.engine.decision();
        if (!dp) break;
        seen.push(...dp.options.map((o) => o.id));
        if (dp.window === "combat.chooseStrike") break;
        const pick = passivePick(dp);
        if (!pick) break;
        t.engine.choose(pick.id);
      }
      return { t, seen };
    }
    const sup = run("superior");
    expect(sup.seen).toContain("maneuver:credit");
    expect(sup.t.state.frames.some((f) => f.kind === "combat")).toBe(true);
    const bas = run("basic");
    expect(bas.seen).not.toContain("maneuver:credit");
  });
});

// ===========================================================================
// Phantasmagoria (102358)
// ===========================================================================

describe("Phantasmagoria (102358)", () => {
  function phantomGame(level: "basic" | "superior", setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.clan = "Ravnos";
    v1.disciplines = { pre: level };
    v1.blood = 4;
    state.seats[0]!.hand.push({ id: "ph", name: "Phantasmagoria" });
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: costs 1 blood, is a +1 stealth action, attaches to ANY minion for -1 stealth (still yours)", () => {
    const t = phantomGame("basic");
    const opts = ids(t.engine).filter((i) => i.startsWith("play:Phantasmagoria:basic"));
    const targets = opts.map((i) => i.split(":")[4]);
    for (const target of ["V1", "W", "M", "N"]) {
      expect(targets, target).toContain(target);
    }
    const wrongClan = phantomGame("basic", (s) => {
      find(s, "V1").clan = "Brujah";
    });
    expect(ids(wrongClan.engine).some((i) => i.startsWith("play:Phantasmagoria"))).toBe(false);
    choose(t.engine, "play:Phantasmagoria:basic:V1:W");
    for (let i = 0; i < 12 && !actionOf(t.state); i++) {
      t.engine.choose(passivePick(t.engine.decision()!)!.id);
    }
    const af = actionOf(t.state)!;
    expect(currentStealth(t.state, af.actionId)).toBe(1); // +1 stealth action
    passAll(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(3); // 1-blood cost paid on success
    const attached = find(t.state, "W").attached.find((p) => p.card.name === "Phantasmagoria")!;
    expect(attached.controller).toBe("Alice"); // still Alice's card
    expect(attached.statics.stealth).toBe(-1);
    expect(attached.statics.blockedToll).toBeUndefined(); // basic has no toll

    // Actual -1 stealth on the attached minion's action; positive control 0.
    function stealthOfAttached(toggle: boolean): number {
      const state = phantomGame("basic").state;
      if (toggle) {
        const engine = new VtesEngine(state, testRegistry);
        choose(engine, "play:Phantasmagoria:basic:V1:V1");
        passAll(engine, state);
        find(state, "V1").locked = false;
        find(state, "V1").bledThisTurn = false;
      }
      const e = new VtesEngine(state, testRegistry);
      choose(e, "bleed:V1");
      return currentStealth(state, actionOf(state)!.actionId);
    }
    expect(stealthOfAttached(false)).toBe(0);
    expect(stealthOfAttached(true)).toBe(-1);
  });

  it("printed: a blocked action does not pay the card's 1-blood cost and does not attach", () => {
    const t = phantomGame("basic", (s) => {
      find(s, "M").strength = 0; // no damage mending noise after the combat
      find(s, "M").attached.push(
        entryFrom("ic", "Test Intercept", { statics: { intercept: 1 }, tags: [] }),
      );
    });
    choose(t.engine, "play:Phantasmagoria:basic:V1:V1");
    let sawBlock = false;
    for (let i = 0; i < 100; i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob") {
        const block = dp.options.find((o) => o.id === "block:M");
        if (block) {
          t.engine.choose(block.id);
          sawBlock = true;
          break;
        }
      }
      t.engine.choose(passivePick(dp)!.id);
    }
    expect(sawBlock).toBe(true);
    passAll(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(4); // cost not paid on a blocked action (p. 27)
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Phantasmagoria")).toBe(false);
  });

  it("[PRE]: the attached minion burns 1 blood when blocked, BEFORE block resolution and combat", () => {
    function tollRun(level: "basic" | "superior") {
      const t = phantomGame(level);
      choose(t.engine, `play:Phantasmagoria:${level}:V1:W`);
      passAll(t.engine, t.state);
      const attached = find(t.state, "W").attached.find((p) => p.card.name === "Phantasmagoria")!;
      if (level === "superior") {
        expect(attached.statics.blockedToll).toEqual({ amount: 1, payWith: "bloodOrLife" });
      } else {
        expect(attached.statics.blockedToll).toBeUndefined();
      }
      // Bob's turn: W bleeds Carol, Carol's N blocks (W stealth is -1).
      const tf = t.state.frames[0]!;
      if (tf.kind === "turn") {
        tf.seat = "Bob";
        tf.phase = "minion";
        tf.unlockDone = true;
      }
      find(t.state, "W").blood = 4;
      const engine = new VtesEngine(t.state, testRegistry);
      choose(engine, "bleed:W");
      const mark = blockAndSettle(engine, t.state, "block:N");
      expect(mark).toBeGreaterThan(-1);
      const events = t.state.eventLog.slice(mark);
      const types = events.map((e) => e.type);
      return { state: t.state, engine, events, types };
    }
    const sup = tollRun("superior");
    expect(find(sup.state, "W").blood).toBe(3); // 4 - 1
    expect(typesHasBurn(sup.events)).toBe(true);
    const blockIdx = sup.types.indexOf("BlockSucceeded");
    const burnIdx = sup.events.findIndex((e) => e.type === "BloodBurned" && e.minion === "W");
    expect(blockIdx).toBeGreaterThan(-1);
    expect(burnIdx).toBeGreaterThan(blockIdx); // after BlockSucceeded, before consequences
    const combatIdx = sup.types.indexOf("CombatBegan");
    if (combatIdx > -1) expect(burnIdx).toBeLessThan(combatIdx);

    const bas = tollRun("basic");
    expect(find(bas.state, "W").blood).toBe(4);
    expect(bas.events.some((e) => e.type === "BloodBurned" && e.minion === "W")).toBe(false);

    // NEGATIVE: the superior toll applies only when the bearer IS blocked.
    const unblocked = phantomGame("superior");
    choose(unblocked.engine, "play:Phantasmagoria:superior:V1:W");
    passAll(unblocked.engine, unblocked.state);
    const utf = unblocked.state.frames[0]!;
    if (utf.kind === "turn") {
      utf.seat = "Bob";
      utf.phase = "minion";
      utf.unlockDone = true;
    }
    find(unblocked.state, "W").blood = 4;
    const ue = new VtesEngine(unblocked.state, testRegistry);
    choose(ue, "bleed:W");
    passAll(ue, unblocked.state);
    expect(find(unblocked.state, "W").blood).toBe(4);
    expect(unblocked.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "W")).toBe(false);
  });

  function typesHasBurn(events: GameState["eventLog"]): boolean {
    return events.some((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 1);
  }

  it("printed: superior 'blood or life' charges an allied bearer 1 life; basic charges nothing", () => {
    function allyToll(level: "basic" | "superior"): { blood: number; events: GameState["eventLog"] } {
      const t = phantomGame(level, (s) => {
        s.seats[1]!.minions.push(makeAlly("AL", "Bob", 3, { bleedAmount: 1 }));
      });
      choose(t.engine, `play:Phantasmagoria:${level}:V1:AL`);
      passAll(t.engine, t.state);
      const tf = t.state.frames[0]!;
      if (tf.kind === "turn") {
        tf.seat = "Bob";
        tf.phase = "minion";
        tf.unlockDone = true;
      }
      const engine = new VtesEngine(t.state, testRegistry);
      choose(engine, "bleed:AL");
      expect(blockAndSettle(engine, t.state, "block:N")).toBeGreaterThan(-1);
      return { blood: find(t.state, "AL").blood, events: t.state.eventLog };
    }
    const sup = allyToll("superior");
    expect(sup.blood).toBe(2);
    expect(sup.events.some((e) => e.type === "BloodBurned" && e.minion === "AL" && e.amount === 1)).toBe(true);
    const bas = allyToll("basic");
    expect(bas.blood).toBe(3);
    expect(bas.events.some((e) => e.type === "BloodBurned" && e.minion === "AL")).toBe(false);
  });

  it("printed: 'Minions can burn this card as a Ⓓ action'", () => {
    const t = phantomGame("basic");
    choose(t.engine, "play:Phantasmagoria:basic:V1:W");
    passAll(t.engine, t.state);
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "minion";
      tf.unlockDone = true;
    }
    const engine = new VtesEngine(t.state, testRegistry);
    // Bob's W can burn the card even though Alice controls it.
    expect(ids(engine)).toContain("act:Phantasmagoria:ph:burn:W");
    choose(engine, "act:Phantasmagoria:ph:burn:W");
    const burnAf = actionOf(t.state)!;
    // The burn action has no stealth bonus of its own; W's attached -1 applies.
    expect(currentStealth(t.state, burnAf.actionId)).toBe(-1);
    passAll(engine, t.state);
    expect(find(t.state, "W").attached.some((p) => p.card.name === "Phantasmagoria")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "ph")).toBe(true);

    // Negative: a locked minion is not offered the burn action.
    const locked = phantomGame("basic");
    choose(locked.engine, "play:Phantasmagoria:basic:V1:W");
    passAll(locked.engine, locked.state);
    const ltf = locked.state.frames[0]!;
    if (ltf.kind === "turn") {
      ltf.seat = "Bob";
      ltf.phase = "minion";
      ltf.unlockDone = true;
    }
    find(locked.state, "W").locked = true;
    const le = new VtesEngine(locked.state, testRegistry);
    expect(ids(le).some((i) => i.startsWith("act:Phantasmagoria:ph:burn:W"))).toBe(false);
  });

  it("ANK 20220116 (G00105): all 'if blocked' effects apply at the block, ordered before any effect and before combat", () => {
    const t = phantomGame("superior");
    choose(t.engine, "play:Phantasmagoria:superior:V1:W");
    passAll(t.engine, t.state);
    attach(find(t.state, "W"), entryFrom("tc", "Unlicensed Taxicab"));
    Object.assign(find(t.state, "N"), { title: "prince" }); // prince blocker burns the Taxicab
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "minion";
      tf.unlockDone = true;
    }
    find(t.state, "W").blood = 4;
    const engine = new VtesEngine(t.state, testRegistry);
    choose(engine, "bleed:W");
    const mark = blockAndSettle(engine, t.state, "block:N");
    expect(mark).toBeGreaterThan(-1);
    const events = t.state.eventLog.slice(mark);
    const types = events.map((e) => e.type);
    // Phantasmagoria superior toll landed: W burns 1 blood.
    expect(find(t.state, "W").blood).toBe(3);
    // The Taxicab burned at the block as the other "if blocked" effect.
    expect(types.indexOf("PermanentBurned")).toBeGreaterThan(-1);
    const burnBlood = events.findIndex((e) => e.type === "BloodBurned" && e.minion === "W");
    const burnTaxi = types.indexOf("PermanentBurned");
    const began = types.indexOf("CombatBegan");
    expect(burnBlood).toBeGreaterThan(-1);
    expect(types.indexOf("BlockDeclared")).toBeLessThan(burnBlood);
    if (began > -1) {
      expect(burnBlood).toBeLessThan(began);
      expect(burnTaxi).toBeLessThan(began);
    }
  });
  // G00105 ordering by the acting Methuselah: not applicable as a choice — the
  // automatic "if blocked" effects here do not change each other's outcome, so
  // every order gives the same state; what the ruling fixes (all applied before
  // any other card or effect) is asserted by the ANK 20220116 test above.
  // ANK 20211207: not applicable separately — same group ruling G00105, asserted by the ANK 20220116 test above.
  // ANK 20210627: not applicable separately — same group ruling G00105, asserted by the ANK 20220116 test above.
  // RTR 19991206: not applicable separately — same group ruling G00105, asserted by the ANK 20220116 test above.
  // LSJ 20091125: not applicable separately — same group ruling G00105, asserted by the ANK 20220116 test above.
});

// ===========================================================================
// Hafthor Thorsteinsson (G7) (201783)
// ===========================================================================

describe("Hafthor Thorsteinsson (G7) (201783)", () => {
  function interceptWith(crypt: boolean, target = "W"): number {
    const state = threeSeatGame();
    if (crypt) giveCrypt(find(state, "W"), "Hafthor Thorsteinsson (G7)");
    const engine = new VtesEngine(state, testRegistry);
    choose(engine, "bleed:V1");
    const af = actionOf(state);
    if (!af) throw new Error("no action");
    return currentIntercept(state, af.actionId, target);
  }

  it("printed: Anarch: +1 intercept on Hafthor himself (not another minion)", () => {
    expect(testRegistry["Hafthor Thorsteinsson (G7)"]!.cryptEntry?.().statics.intercept).toBe(1);
    expect(interceptWith(true)).toBe(interceptWith(false) + 1);
    expect(interceptWith(false)).toBe(0);
    expect(interceptWith(true)).toBe(1);
    // NEGATIVE: the bonus belongs to Hafthor, not to Bob's other minion M.
    expect(interceptWith(true, "M")).toBe(interceptWith(false, "M"));
  });
});

// ===========================================================================
// Noluthando (G7) (201785)
// ===========================================================================

describe("Noluthando (G7) (201785)", () => {
  function strikeDamage(crypt: boolean, card: "Aid from Bats" | null): number {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, {
      clan: "Ravnos",
      sect: "anarch",
      capacity: 8,
      blood: 6,
      strength: 1,
      disciplines: { ani: "superior" },
    });
    if (crypt) giveCrypt(v1, "Noluthando (G7)");
    Object.assign(find(state, "M"), { blood: 8, capacity: 8, strength: 0 });
    if (card) state.seats[0]!.hand.push({ id: "a0", name: card });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // block → combat
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before range
      ["Alice", "pass"], ["Bob", "pass"], // range: close
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before strikes
    ]);
    expect(combatOf(state)?.range).toBe("close");
    if (card) {
      choose(engine, "play:Aid from Bats:basic:V1");
      for (let i = 0; i < 10 && engine.decision()?.window === "card.asPlayed"; i++) {
        engine.choose(passivePick(engine.decision()!)!.id);
      }
    } else {
      choose(engine, "strike:hand");
    }
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (state.eventLog.some((e) => e.type === "CombatEnded")) break;
      const pick =
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0];
      if (!pick) break;
      engine.choose(pick.id);
    }
    const hit = state.eventLog.find(
      (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
    );
    return hit && hit.type === "DamageInflicted" ? hit.amount : 0;
  }

  it("printed: +1 damage with ranged strikes — EVEN AT CLOSE RANGE — and not with hand strikes", () => {
    expect(testRegistry["Noluthando (G7)"]!.cryptEntry?.().statics.rangedDamageBonus).toBe(1);
    // Ranged strike at close range: 1 (Aid from Bats) + 1 (Noluthando).
    expect(strikeDamage(true, "Aid from Bats")).toBe(2);
    expect(strikeDamage(false, "Aid from Bats")).toBe(1); // positive/negative control
    // Hand strike is not ranged: the +1 never applies.
    expect(strikeDamage(true, null)).toBe(strikeDamage(false, null));
  });
});

// ===========================================================================
// Dawn Operation (100501)
// ===========================================================================

describe("Dawn Operation (100501) — rulings", () => {
  /** Play Dawn Operation at the block attempt and stop at combat.beforeRange/chooseStrike. */
  function dawnFight(
    withDawn: boolean,
    hand: string[],
    setup: (s: GameState) => void = () => {},
    level: "basic" | "superior" = "superior",
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { for: "superior", pre: "superior", ani: "basic" },
      blood: 5,
      strength: 1,
    });
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    state.seats[0]!.hand.push({ id: "dawn", name: "Dawn Operation" });
    hand.forEach((name, i) => state.seats[0]!.hand.push({ id: `h${i}`, name }));
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    if (withDawn) {
      choose(engine, `play:Dawn Operation:${level}:V1`);
      for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) {
        engine.choose(passivePick(engine.decision()!)!.id);
      }
      // block attempt cycle → combat
      for (let i = 0; i < 20; i++) {
        if (state.frames.some((f) => f.kind === "combat")) break;
        engine.choose(passivePick(engine.decision()!)!.id);
      }
    } else {
      for (let i = 0; i < 30; i++) {
        if (state.frames.some((f) => f.kind === "combat")) break;
        engine.choose(passivePick(engine.decision()!)!.id);
      }
    }
    return { state, engine };
  }

  function catatonicFearDamage(withDawn: boolean): {
    bloodBefore: number;
    bloodAfter: number;
    mended: number;
    torpid: boolean;
  } {
    const t = dawnFight(withDawn, ["Catatonic Fear"]);
    const bloodBefore = find(t.state, "M").blood;
    // Wait for chooseStrike, play Catatonic Fear superior (combat ends + post-combat damage).
    expect(walkTo(t.engine, "play:Catatonic Fear:superior")).toBe(true);
    choose(t.engine, "play:Catatonic Fear:superior:V1");
    for (let i = 0; i < 12 && t.engine.decision()?.window === "card.asPlayed"; i++) {
      t.engine.choose(passivePick(t.engine.decision()!)!.id);
    }
    drainCombat(t.engine, t.state);
    const mended = t.state.eventLog.filter(
      (e) => e.type === "DamageMended" && e.minion === "M",
    ).length;
    return {
      bloodBefore,
      bloodAfter: find(t.state, "M").blood,
      mended,
      torpid: find(t.state, "M").inTorpor,
    };
  }

  function strikeAggravated(withDawn: boolean, level: "basic" | "superior" = "superior"): boolean {
    const t = dawnFight(withDawn, [], () => {}, level);
    expect(walkUntil(t.engine, (dp) => dp.window === "combat.chooseStrike")).toBe(true);
    choose(t.engine, "strike:hand");
    for (let i = 0; i < 80; i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.source === "V1")) break;
      const pick =
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0];
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    const hit = t.state.eventLog.find(
      (e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1",
    );
    return !!hit && hit.type === "DamageInflicted" && hit.aggravated === true;
  }

  it("LSJ 20020314: Dawn Operation aggravates combat damage, NOT damage done after combat like Catatonic Fear", () => {
    expect(strikeAggravated(true)).toBe(true); // positive control: in-combat damage IS aggravated
    expect(strikeAggravated(true, "basic")).toBe(true); // basic also aggravates
    expect(strikeAggravated(false)).toBe(false);
    const fear = catatonicFearDamage(true);
    // Catatonic Fear's post-combat damage is normal, so it is mended with 1 blood.
    expect(fear.bloodAfter).toBe(fear.bloodBefore - 1);
    expect(fear.mended).toBeGreaterThanOrEqual(1);
    expect(fear.torpid).toBe(false);
  });

  it("PIB 20130319: same ruling — post-combat Catatonic Fear damage stays normal", () => {
    const fear = catatonicFearDamage(true);
    expect(fear.bloodAfter).toBe(fear.bloodBefore - 1);
    expect(fear.mended).toBeGreaterThanOrEqual(1);
    // Control: without Dawn Operation the same damage is also normal.
    const control = catatonicFearDamage(false);
    expect(control.bloodAfter).toBe(control.bloodBefore - 1);
    expect(control.mended).toBeGreaterThanOrEqual(1);
  });

  it("printed: only VAMPIRE damage is aggravated — an ally blocker takes normal damage", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { for: "superior" },
      blood: 5,
      strength: 2,
    });
    state.seats[0]!.hand.push({ id: "dawn", name: "Dawn Operation" });
    state.seats[1]!.minions.push(makeAlly("AL", "Bob", 3, { strength: 0, bleedAmount: 0 }));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "block:AL"],
    ]);
    choose(engine, "play:Dawn Operation:superior:V1");
    for (let i = 0; i < 12 && engine.decision()?.window === "card.asPlayed"; i++) {
      engine.choose(passivePick(engine.decision()!)!.id);
    }
    expect(walkUntil(engine, (dp) => dp.window === "combat.chooseStrike")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan" && e.opposing === "AL")).toBe(true);
    choose(engine, "strike:hand");
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "AL")) break;
      const pick =
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0];
      if (!pick) break;
      engine.choose(pick.id);
    }
    const hit = state.eventLog.find(
      (e) => e.type === "DamageInflicted" && e.minion === "AL",
    );
    expect(hit).toBeDefined();
    expect(hit && hit.type === "DamageInflicted" && hit.aggravated === true).toBe(false);
  });

  it("PIB 20150603-1: environmental and retainer damage during the combat is aggravated too", () => {
    function run(withDawn: boolean): boolean[] {
      const t = dawnFight(withDawn, ["Carrion Crows"], (s) => {
        attach(
          find(s, "V1"),
          entryFrom("ret", "Dread Mastiff", {
            controller: "Alice",
            owner: "Alice",
            life: 2,
          }),
        );
      });
      const tf = t.state.frames[0]!;
      const v1 = find(t.state, "V1");
      if (v1.disciplines.ani !== "superior") v1.disciplines.ani = "basic";
      expect(walkTo(t.engine, "play:Carrion Crows:basic")).toBe(true);
      choose(t.engine, "play:Carrion Crows:basic:V1");
      for (let i = 0; i < 12 && t.engine.decision()?.window === "card.asPlayed"; i++) {
        t.engine.choose(passivePick(t.engine.decision()!)!.id);
      }
      // Continue through range/strikes; both sides hand strike.
      drainCombat(t.engine, t.state);
      void tf;
      const hits = t.state.eventLog.filter(
        (e) => e.type === "DamageInflicted" && e.minion === "M" && (e as { source: string | null }).source === null,
      );
      return hits.map((e) => (e.type === "DamageInflicted" ? e.aggravated === true : false));
    }
    const withDawn = run(true);
    expect(withDawn.length).toBeGreaterThanOrEqual(2); // environmental + retainer
    expect(withDawn.every((a) => a)).toBe(true);
    const control = run(false);
    expect(control.length).toBe(withDawn.length);
    expect(control.every((a) => !a)).toBe(true);
  });
});

// ===========================================================================
// Golconda: Inner Peace (100842)
// ===========================================================================

describe("Golconda: Inner Peace (100842)", () => {
  function golcondaGame(setup: (s: GameState) => void = () => {}) {
    return masterPhaseGame(["Golconda: Inner Peace"], (s) => {
      Object.assign(find(s, "M"), { capacity: 8, blood: 3 });
      setup(s);
    });
  }

  it("printed: removes ANY Methuselah's capacity-8+ VAMPIRE from the game; controller gains its capacity in pool", () => {
    const t = golcondaGame((s) => {
      Object.assign(find(s, "V1"), { capacity: 9 });
      Object.assign(find(s, "W"), { capacity: 7 });
      Object.assign(find(s, "N"), { capacity: 8, inTorpor: true });
      s.seats[1]!.minions.push(makeAlly("AL", "Bob", 8, { capacity: 8 }));
    });
    const opts = ids(t.engine).filter((i) => i.startsWith("play:Golconda: Inner Peace"));
    expect(opts.some((i) => i.includes(":M:"))).toBe(true); // another's 8+
    expect(opts.some((i) => i.includes(":V1:"))).toBe(true); // own 9
    expect(opts.some((i) => i.includes(":N:"))).toBe(true); // torpid vampire is still a vampire
    expect(opts.some((i) => i.includes(":W:"))).toBe(false); // capacity 7
    expect(opts.some((i) => i.includes(":AL:"))).toBe(false); // ally, not a vampire

    choose(t.engine, opts.find((i) => i.includes(":M:"))!);
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(maybe(t.state, "M")).toBeUndefined();
    expect(t.state.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === "M")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "M")).toBe(false);
    expect(seatOf(t.state, "Bob").pool).toBe(18); // 10 + capacity 8
  });

  it("printed: removes your own capacity-9 vampire and you gain 9 pool", () => {
    const t = masterPhaseGame(["Golconda: Inner Peace"], (s) => {
      Object.assign(find(s, "V1"), { capacity: 9, blood: 3 });
    });
    choose(t.engine, ids(t.engine).find((i) => i.startsWith("play:Golconda: Inner Peace") && i.includes(":V1"))!);
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(maybe(t.state, "V1")).toBeUndefined();
    expect(seatOf(t.state, "Alice").pool).toBe(19); // 10 + 9
  });

  it("printed: the target's controller can burn 2 pool to cancel it as it is played; other seats cannot", () => {
    const t = golcondaGame();
    choose(t.engine, ids(t.engine).find((i) => i.startsWith("play:Golconda: Inner Peace") && i.includes(":M:"))!);
    // Alice's as-played decision: she cannot cancel for Bob.
    expect(ids(t.engine).some((i) => i.startsWith("cancelpay:"))).toBe(false);
    runTrace(t.engine, [["Alice", "pass"]]);
    expect(t.engine.decision()!.seat).toBe("Bob");
    expect(ids(t.engine).some((i) => i.startsWith("cancelpay:"))).toBe(true);
    choose(t.engine, "cancelpay:");
    for (let i = 0; i < 12 && t.engine.decision(); i++) {
      if (t.state.frames.every((f) => f.kind === "turn")) break;
      t.engine.choose(passivePick(t.engine.decision()!)!.id);
    }
    expect(maybe(t.state, "M")).toBeDefined();
    expect(seatOf(t.state, "Bob").pool).toBe(8); // burned exactly 2
    expect(t.state.eventLog.some((e) => e.type === "MinionRemovedFromGame")).toBe(false);

    // Negative: Carol cannot pay to cancel Bob's card; Bob's cancellation is
    // also not offered below the 2-pool threshold (never oust yourself).
    const t2 = golcondaGame();
    choose(t2.engine, ids(t2.engine).find((i) => i.startsWith("play:Golconda: Inner Peace") && i.includes(":M:"))!);
    runTrace(t2.engine, [["Alice", "pass"], ["Bob", "pass"]]);
    expect(t2.engine.decision()!.seat).toBe("Carol");
    expect(ids(t2.engine).some((i) => i.startsWith("cancelpay:"))).toBe(false);
    runTrace(t2.engine, [["Carol", "pass"]]);
    expect(maybe(t2.state, "M")).toBeUndefined();
    expect(seatOf(t2.state, "Bob").pool).toBe(18);
  });
});

// ===========================================================================
// Sight Beyond Sight (101780)
// ===========================================================================

describe("Sight Beyond Sight (101780)", () => {
  it("printed: Unique; put on a Salubri you control (including torpid) for +1 intercept", () => {
    const t = masterPhaseGame(["Sight Beyond Sight"], (s) => {
      const v1 = find(s, "V1");
      Object.assign(v1, { clan: "Salubri", title: null });
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah" }));
      s.seats[0]!.minions.push(makeMinion("V3", "Alice", { clan: "Salubri", inTorpor: true }));
      Object.assign(find(s, "W"), { clan: "Salubri" });
    });
    const opts = ids(t.engine).filter((i) => i.startsWith("play:Sight Beyond Sight"));
    expect(opts.some((i) => i.includes(":V1"))).toBe(true);
    expect(opts.some((i) => i.includes(":V3"))).toBe(true); // torpid Salubri still controlled (p. 34)
    expect(opts.some((i) => i.includes(":V2"))).toBe(false);
    expect(opts.some((i) => i.includes(":W"))).toBe(false); // opponent's Salubri

    choose(t.engine, opts.find((i) => i.includes(":V1"))!);
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const attached = find(t.state, "V1").attached.find((p) => p.card.name === "Sight Beyond Sight");
    expect(attached?.statics.intercept).toBe(1);

    // Actual +1 intercept on the Salubri; control without it is 0.
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "minion";
      tf.unlockDone = true;
    }
    const engine = new VtesEngine(t.state, testRegistry);
    choose(engine, "bleed:W");
    const af = actionOf(t.state)!;
    expect(currentIntercept(t.state, af.actionId, "V1")).toBe(1);

    const control = masterPhaseGame(["Sight Beyond Sight"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri" });
    }).state;
    const ctf = control.frames[0]!;
    if (ctf.kind === "turn") {
      ctf.seat = "Bob";
      ctf.phase = "minion";
      ctf.unlockDone = true;
    }
    const ce = new VtesEngine(control, testRegistry);
    choose(ce, "bleed:W");
    expect(currentIntercept(control, actionOf(control)!.actionId, "V1")).toBe(0);

    // Unique: a second copy cannot be played while you control one.
    const unique = masterPhaseGame(["Sight Beyond Sight"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri" });
      attach(find(s, "V1"), entryFrom("sbs0", "Sight Beyond Sight", { controller: "Alice" }));
    });
    expect(ids(unique.engine).some((i) => i.startsWith("play:Sight Beyond Sight"))).toBe(false);
  });

  it("LSJ 20100203-2 (G00092): Unique has no bearing on the burn option — still not usable while a Salubri is controlled, even with a copy in play", () => {
    function unlockGame(clan: string, withSalubri: boolean): GameState {
      const state = threeSeatGame();
      const tf = state.frames[0]!;
      if (tf.kind === "turn") {
        tf.phase = "unlock";
        tf.unlockDone = false;
        tf.unlockAbilitiesDone = false;
        tf.edgeDone = true;
      }
      const v1 = find(state, "V1");
      v1.clan = clan;
      v1.inTorpor = !withSalubri && clan === "Salubri";
      attach(v1, entryFrom("sbs0", "Sight Beyond Sight", { controller: "Alice" }));
      state.seats[0]!.hand = [{ id: "sbs1", name: "Sight Beyond Sight" }];
      state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
      return state;
    }
    // Meets requirement + already a copy in play: burn option NOT offered.
    const meets = new VtesEngine(unlockGame("Salubri", true), testRegistry);
    expect(ids(meets).some((i) => i.startsWith("burnOption:sbs1"))).toBe(false);
    // ... even a torpid Salubri still meets the requirement.
    const torpid = new VtesEngine(unlockGame("Salubri", false), testRegistry);
    expect(ids(torpid).some((i) => i.startsWith("burnOption:sbs1"))).toBe(false);
    // Control: no Salubri (copy still in play — uniqueness has no bearing):
    // the burn option IS offered.
    const noSalubri = new VtesEngine(unlockGame("Brujah", false), testRegistry);
    expect(ids(noSalubri).some((i) => i.startsWith("burnOption:sbs1"))).toBe(true);
  });
});

// ===========================================================================
// Vast Wealth (102092)
// ===========================================================================

describe("Vast Wealth (102092)", () => {
  function vastAttached(
    setup: (s: GameState) => void = () => {},
    library: string[] = [],
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { blood: 3 });
    attach(v1, {
      card: { id: "vw", name: "Vast Wealth" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Vast Wealth"],
    });
    state.seats[0]!.library = library.map((name, i) => ({ id: `l${i}`, name }));
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function runVast(engine: VtesEngine, state: GameState, minion = "V1"): void {
    choose(engine, `act:Vast Wealth:vw:equip:${minion}`);
    passAll(engine, state);
  }

  it("printed: put on a ready minion you control; while you control it, provides a +1 stealth equip action", () => {
    const t = masterPhaseGame(["Vast Wealth"], (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { inTorpor: true }));
    });
    const opts = ids(t.engine).filter((i) => i.startsWith("play:Vast Wealth"));
    expect(opts.some((i) => i.includes(":V1"))).toBe(true);
    expect(opts.some((i) => i.includes(":V2"))).toBe(false); // not ready
    expect(opts.some((i) => i.includes(":W"))).toBe(false); // not yours
    choose(t.engine, opts.find((i) => i.includes(":V1"))!);
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "minion";
      tf.masterActionsLeft = 0;
    }
    t.state.seats[0]!.library = [{ id: "l1", name: ".44 Magnum" }];
    const engine = new VtesEngine(t.state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("act:Vast Wealth:") && i.includes(":equip:V1"))).toBe(true);
    choose(engine, "act:Vast Wealth:");
    expect(actionOf(t.state)?.equipAction).toBe(true);
    expect(currentStealth(t.state, actionOf(t.state)!.actionId)).toBe(1);
    passAll(engine, t.state);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
  });

  it("RTR 19951017: ability not usable when the bearer does not share Vast Wealth's controller (positive control offered)", () => {
    const t = vastAttached(() => {}, ["Sport Bike"]);
    expect(ids(t.engine).some((i) => i.startsWith("act:Vast Wealth:vw:equip:V1"))).toBe(true);
    const bearer = find(t.state, "V1");
    t.state.seats[0]!.minions = t.state.seats[0]!.minions.filter((m) => m.id !== "V1");
    bearer.controller = "Bob";
    t.state.seats[1]!.minions.push(bearer);
    expect(ids(new VtesEngine(t.state, testRegistry)).some((i) => i.startsWith("act:Vast Wealth:vw:equip:V1"))).toBe(false);
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "minion";
      tf.unlockDone = true;
    }
    expect(ids(new VtesEngine(t.state, testRegistry)).some((i) => i.startsWith("act:Vast Wealth:vw:equip:V1"))).toBe(false);
  });

  it("TOM 19960130: the provided action IS an equip action — onlyDuringEquip modifiers are playable during it", () => {
    const t = vastAttached((s) => {
      Object.assign(find(s, "V1"), { disciplines: { thn: "superior" } });
      s.seats[0]!.hand.push({ id: "hw", name: "Hag's Wrinkles" });
    }, [".44 Magnum"]);
    choose(t.engine, "act:Vast Wealth:vw:equip:V1");
    expect(walkUntil(t.engine, (dp) =>
      dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Hag's Wrinkles:basic:V1:thn")),
      40,
    )).toBe(true);

    // Negative control: the same modifier is not offered in a bleed.
    const bleed = vastAttached((s) => {
      Object.assign(find(s, "V1"), { disciplines: { thn: "superior" } });
      s.seats[0]!.hand.push({ id: "hw", name: "Hag's Wrinkles" });
    }, [".44 Magnum"]);
    choose(bleed.engine, "bleed:V1");
    let offered = false;
    for (let i = 0; i < 40; i++) {
      const dp = bleed.engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Hag's Wrinkles"))) {
        offered = true;
        break;
      }
      bleed.engine.choose(passivePick(dp)!.id);
    }
    expect(offered).toBe(false);
  });

  it("RTR 19960124: the provided action IS an equip action — NRA PAC and Idalia trigger on its success", () => {
    const t = vastAttached((s) => {
      giveCrypt(find(s, "V1"), "Idalia, Prophet of Guadalajara (G2)");
      seatOf(s, "Alice").permanents.push(
        entryFrom("nra", "NRA PAC", { controller: "Alice" }),
      );
    }, [".44 Magnum"]);
    runVast(t.engine, t.state);
    const v1 = find(t.state, "V1");
    expect(v1.attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(v1.unlocksAtEndOfTurn).toBe(true); // NRA PAC
    expect(v1.unlocksInDiscardPhase).toBe(true); // Idalia
  });

  it("RTR 19941109: paying for the equipment found is not optional — paying the last pool ousts the controller", () => {
    const t = vastAttached((s) => {
      seatOf(s, "Alice").pool = 1;
    }, ["Sport Bike"]);
    choose(t.engine, "act:Vast Wealth:vw:equip:V1");
    for (let i = 0; i < 120; i++) {
      if (seatOf(t.state, "Alice").ousted) break;
      const dp = t.engine.decision();
      if (!dp) break;
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(t.state.eventLog.some((e) => e.type === "PermanentEnteredPlay" && e.name === "Sport Bike")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1)).toBe(true);
    expect(seatOf(t.state, "Alice").ousted).toBe(true);
  });

  it("RTR 20010711: paying is mandatory — an equipment cost equal to pool is paid in full and ousts", () => {
    const t = vastAttached((s) => {
      seatOf(s, "Alice").pool = 2;
    }, [".44 Magnum"]);
    choose(t.engine, "act:Vast Wealth:vw:equip:V1");
    for (let i = 0; i < 120; i++) {
      if (seatOf(t.state, "Alice").ousted) break;
      const dp = t.engine.decision();
      if (!dp) break;
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(t.state.eventLog.some((e) => e.type === "PermanentEnteredPlay" && e.name === ".44 Magnum")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 2)).toBe(true);
    expect(seatOf(t.state, "Alice").ousted).toBe(true);

    // Positive control: one more pool survives the same payment.
    const ok = vastAttached((s) => {
      seatOf(s, "Alice").pool = 3;
    }, [".44 Magnum"]);
    runVast(ok.engine, ok.state);
    expect(find(ok.state, "V1").attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(seatOf(ok.state, "Alice").pool).toBe(1);
    expect(seatOf(ok.state, "Alice").ousted).toBe(false);
  });

  it("TOM 19950407: a second vehicle or a second Laptop Computer cannot be legally placed; it is burned without cost", () => {
    function run(existing: string | null, found: string) {
      const t = vastAttached((s) => {
        if (existing) attach(find(s, "V1"), entryFrom("old", existing, { controller: "Alice" }));
      }, [found]);
      runVast(t.engine, t.state);
      return t.state;
    }
    for (const [existing, found] of [
      ["Sport Bike", "Sport Bike"],
      ["Laptop Computer", "Laptop Computer"],
    ] as const) {
      const burned = run(existing, found);
      expect(find(burned, "V1").attached.filter((p) => p.card.name === found)).toHaveLength(1);
      expect(find(burned, "V1").attached.find((p) => p.card.name === found)!.card.id).toBe("old");
      expect(seatOf(burned, "Alice").ashHeap?.map((c) => c.id)).toContain("l0");
      expect(seatOf(burned, "Alice").library.length).toBe(0);
      expect(seatOf(burned, "Alice").pool).toBe(10); // burned WITHOUT cost
      expect(burned.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);

      // Positive control: no existing copy — the same found card equips.
      const equipped = run(null, found);
      expect(find(equipped, "V1").attached.some((p) => p.card.name === found && p.card.id === "l0")).toBe(true);
      expect(seatOf(equipped, "Alice").pool).toBeLessThan(10);
    }
  });

  it("TOM 19951107: only search the library if the action is successful", () => {
    const blocked = vastAttached((s) => {
      attach(find(s, "M"), entryFrom("ic", "Test Intercept", {
        controller: "Bob",
        statics: { intercept: 1 },
        tags: [],
      }));
    }, ["Sport Bike"]);
    choose(blocked.engine, "act:Vast Wealth:vw:equip:V1");
    let sawBlock = false;
    for (let i = 0; i < 120; i++) {
      const dp = blocked.engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob") {
        const b = dp.options.find((o) => o.id === "block:M");
        if (b) {
          blocked.engine.choose(b.id);
          sawBlock = true;
          break;
        }
      }
      blocked.engine.choose(passivePick(dp)!.id);
    }
    expect(sawBlock).toBe(true);
    passAll(blocked.engine, blocked.state);
    expect(blocked.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(blocked.state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(false);
    expect(seatOf(blocked.state, "Alice").library.some((c) => c.id === "l0")).toBe(true);
    expect(blocked.state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(false);
    expect(find(blocked.state, "V1").attached.some((p) => p.card.name === "Sport Bike")).toBe(false);

    // Positive control: the same fixture with nobody blocking searches and equips.
    const ok = vastAttached(() => {}, ["Sport Bike"]);
    runVast(ok.engine, ok.state);
    expect(find(ok.state, "V1").attached.some((p) => p.card.name === "Sport Bike")).toBe(true);
    expect(ok.state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });

  it("PIB 20121028: you do not show cards when you search — deterministic first equipment, no reveal or choice", () => {
    const t = vastAttached(() => {}, ["Conditioning", "Sport Bike", ".44 Magnum"]);
    choose(t.engine, "act:Vast Wealth:vw:equip:V1");
    let sawChoice = false;
    for (let i = 0; i < 160; i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.window === "choice") sawChoice = true;
      if (t.state.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      t.engine.choose(pick.id);
    }
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Sport Bike")).toBe(true);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Conditioning")).toBe(false);
    expect(sawChoice).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "CardsRevealed")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "LibraryTopRevealed")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });
});
