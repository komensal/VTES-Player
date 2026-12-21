/**
 * Wave 323 — priority T2 cards: stun (Mind Numb, Kiss of Cathari), ally
 * (Political Ally), pool drain (Judgment: Camarilla Segregation), masters
 * (The Khabar: Community, Libertas, Brujah Debate rulings), Banu Haqim
 * action (Khabar: Glory) and New Blood II crypt (Arjun Shah,
 * Oluwafunmilayo, Anita Wainwright).
 *
 * Evidence: data/vtes-raw.json (official text), rules:lookup (all direct
 * and group rulings, cited in test names below), and the V5 rulebook.
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import {
  currentIntercept,
  currentStealth,
  playCostFor,
  stunned,
  VtesEngine,
} from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame, type TraceStep } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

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

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function options(engine: VtesEngine): DecisionPoint["options"] {
  return engine.decision()?.options ?? [];
}

function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? [],
    ...over,
  };
}

function actionIdOf(state: GameState): string {
  const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no announced action");
  return ev.actionId;
}

function settleCardPlay(engine: VtesEngine): void {
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return;
    engine.choose(pass.id);
  }
}

/** Pass as-played windows and walk a card action to ActionResolved. */
function resolveAction(engine: VtesEngine, state: GameState, playId: string): void {
  const before = state.eventLog.filter((e) => e.type === "ActionResolved").length;
  const first = engine.decision();
  if (!first) throw new Error("no decision to play action");
  runTrace(engine, [[first.seat, playId]]);
  for (let i = 0; i < 80; i++) {
    if (state.eventLog.filter((e) => e.type === "ActionResolved").length > before) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
  throw new Error("action did not resolve");
}

/** Pass as-played windows of a master card play (no action frame follows). */
function resolveMasterPlay(engine: VtesEngine, playId: string): void {
  const first = engine.decision();
  if (!first) throw new Error("no decision to play master");
  runTrace(engine, [[first.seat, playId]]);
  settleCardPlay(engine);
}

function walkToPlay(engine: VtesEngine, prefix: string, limit = 60): string {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const opt = dp.options.find((o) => o.id.startsWith(prefix));
    if (opt) return opt.id;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end");
    if (!pick) {
      throw new Error(`cannot walk to ${prefix} at ${dp.seat} ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`);
    }
    engine.choose(pick.id);
  }
  throw new Error(`never offered ${prefix}`);
}

function advanceUntil(engine: VtesEngine, pred: () => boolean, limit = 100): void {
  for (let i = 0; i < limit && !pred(); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) break;
    engine.choose(pick.id);
  }
  expect(pred()).toBe(true);
}

function drainCombat(engine: VtesEngine, state: GameState, limit = 80): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (!state.frames.some((f) => f.kind === "combat")) break;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) break;
    engine.choose(pick.id);
  }
}

function unlockPhase(state: GameState, seat: string): VtesEngine {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  Object.assign(tf, {
    seat,
    phase: "unlock",
    unlockDone: false,
    edgeDone: true,
    unlockAbilitiesDone: false,
    unlockOthersDone: [],
  });
  return new VtesEngine(state, testRegistry);
}

function runUnlockDrains(engine: VtesEngine): void {
  for (let i = 0; i < 20; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pending = dp.options.find((o) => o.id.startsWith("unlockEffect:"));
    if (pending) {
      engine.choose(pending.id);
      continue;
    }
    if (dp.window === "turn.unlock" && dp.options.some((o) => o.id === "pass")) {
      engine.choose("pass");
    }
    break;
  }
}

function giveCrypt(minion: MinionState, cryptName: string): MinionState {
  const crypt = handlers[cryptName]?.cryptEntry?.();
  if (!crypt) throw new Error(`no crypt entry for ${cryptName}`);
  minion.attached.push({
    card: { id: minion.id, name: cryptName },
    controller: minion.controller,
    owner: minion.controller,
    locked: false,
    usedThisPhase: false,
    statics: crypt.statics,
    tags: crypt.tags,
  });
  return minion;
}

// ---------------------------------------------------------------------------
// Mind Numb (101211)
// ---------------------------------------------------------------------------

describe("Mind Numb (101211)", () => {
  function mindGame(level: "basic" | "superior" = "basic", blood = 3): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: level }, blood });
    state.seats[0]!.hand = [{ id: "mn", name: "Mind Numb" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function mindTrace(mode: "basic" | "superior", target = "W"): TraceStep[] {
    return [
      ["Alice", `play:Mind Numb:${mode}:V1:${target}:mn`],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // state A
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // blocks declined
    ];
  }

  it("printed: [pre] stuns an unlocked vampire for 1 blood at 0 stealth; [PRE] adds exactly +1 stealth", () => {
    const basic = mindGame("basic", 3);
    // The actor itself is never offered (it locks at announcement); an ally is not a vampire.
    find(basic.state, "M").kind = "ally";
    find(basic.state, "W").locked = true;
    expect(ids(basic.engine).filter((i) => i.startsWith("play:Mind Numb:basic:V1"))).toEqual(["play:Mind Numb:basic:V1:N:mn"]);
    find(basic.state, "W").locked = false;

    runTrace(basic.engine, mindTrace("basic"));
    expect(find(basic.state, "V1").blood).toBe(2);
    expect(find(basic.state, "W").locked).toBe(true);
    expect(stunned(find(basic.state, "W"))).toBe(true);
    expect(basic.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(false);
    expect(basic.state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
    expect(basic.state.frames.some((f) => f.kind === "combat")).toBe(false);

    const sup = mindGame("superior", 3);
    runTrace(sup.engine, mindTrace("superior"));
    expect(find(sup.state, "V1").blood).toBe(2);
    expect(stunned(find(sup.state, "W"))).toBe(true);
    expect(sup.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("printed: 'unlocked vampire' includes an unlocked torpid vampire (rulebook p. 8/34), never a locked one", () => {
    const { state, engine } = mindGame();
    const w = find(state, "W");
    Object.assign(w, { inTorpor: true, locked: false });
    const torpidTarget = ids(engine).filter((i) => i.startsWith("play:Mind Numb:basic:V1"));
    expect(torpidTarget).toContain("play:Mind Numb:basic:V1:W:mn"); // torpid + unlocked
    expect(torpidTarget).toContain("play:Mind Numb:basic:V1:M:mn"); // ready + unlocked control

    w.locked = true;
    expect(ids(engine).some((i) => i === "play:Mind Numb:basic:V1:W:mn")).toBe(false);
  });

  it("ANK 20210124: if the target is locked at resolution, the action fizzles — successful, cost paid, no stun counter", () => {
    const { state, engine } = mindGame("basic", 3);
    runTrace(engine, [
      ["Alice", "play:Mind Numb:basic:V1:W:mn"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ]);
    find(state, "W").locked = true; // target locked before resolution
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // state A
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // blocks declined → resolves
    ]);
    expect(state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
    expect(find(state, "V1").blood).toBe(2); // cost paid (p. 27)
    expect(find(state, "W").locked).toBe(true);
    expect(stunned(find(state, "W"))).toBe(false); // no stun counter added
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    // Positive control: identical fixture, only the lock changed.
    const unlocked = mindGame("basic", 3);
    runTrace(unlocked.engine, mindTrace("basic"));
    expect(stunned(find(unlocked.state, "W"))).toBe(true);
  });
  // LSJ 20070411: not applicable separately — same group ruling G00081, asserted by the ANK 20210124 test above.
  // LSJ 20090514: not applicable separately — same group ruling G00081, asserted by the ANK 20210124 test above.

  it("LSJ 20050114: a stunned infernal vampire can still be unlocked by burning 1 pool", () => {
    const { state, engine } = mindGame("basic", 3);
    find(state, "W").infernal = true;
    runTrace(engine, mindTrace("basic"));
    expect(stunned(find(state, "W"))).toBe(true);
    const bob = unlockPhase(state, "Bob");
    seatOf(state, "Bob").pool = 5;
    expect(ids(bob)).toContain("infernal:unlock:W");
    runTrace(bob, [["Bob", "infernal:unlock:W"]]);
    expect(find(state, "W").locked).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(4);
    expect(stunned(find(state, "W"))).toBe(false);

    // Negative control: a non-infernal stunned vampire is not offered the paid unlock.
    const plain = mindGame("basic", 3);
    runTrace(plain.engine, mindTrace("basic"));
    const plainBob = unlockPhase(plain.state, "Bob");
    expect(ids(plainBob)).not.toContain("infernal:unlock:W");
  });
});

// ---------------------------------------------------------------------------
// Kiss of Cathari (102330)
// ---------------------------------------------------------------------------

describe("Kiss of Cathari (102330)", () => {
  function kissStrikes(opts: {
    aliceDisc?: Record<string, "basic" | "superior">;
    bobDisc?: Record<string, "basic" | "superior">;
    aliceHand?: { id: string; name: string }[];
    bobHand?: { id: string; name: string }[];
    aliceBlood?: number;
  } = {}): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: opts.aliceDisc ?? { pre: "superior" },
      blood: opts.aliceBlood ?? 4,
      strength: 0,
      sect: "sabbat",
      path: "Cathari",
    });
    Object.assign(find(state, "M"), {
      disciplines: opts.bobDisc ?? {},
      blood: 5,
      strength: 0,
      locked: false,
    });
    state.seats[0]!.hand = opts.aliceHand ?? [{ id: "kc", name: "Kiss of Cathari" }];
    state.seats[1]!.hand = opts.bobHand ?? [];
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
    return { state, engine };
  }

  it("printed: costs 1 blood, needs [obf] or [pre]; with neither it is not offered and 0 blood cannot pay", () => {
    for (const disc of ["obf", "pre"] as const) {
      const g = kissStrikes({ aliceDisc: { [disc]: "basic" } });
      expect(ids(g.engine).some((i) => i.startsWith("play:Kiss of Cathari:basic:V1")), disc).toBe(true);
    }
    const none = kissStrikes({ aliceDisc: {} });
    expect(ids(none.engine).some((i) => i.startsWith("play:Kiss of Cathari:"))).toBe(false);
    const broke = kissStrikes({ aliceDisc: { pre: "superior" }, aliceBlood: 4 });
    find(broke.state, "V1").blood = 0; // no blood to pay the printed 1
    expect(ids(broke.engine).some((i) => i.startsWith("play:Kiss of Cathari:"))).toBe(false);

    const g = kissStrikes({ aliceDisc: { pre: "superior" }, aliceBlood: 4 });
    const opt = walkToPlay(g.engine, "play:Kiss of Cathari:superior:V1");
    const first = g.engine.decision()!;
    runTrace(g.engine, [[first.seat, opt]]);
    settleCardPlay(g.engine);
    drainCombat(g.engine, g.state);
    expect(find(g.state, "V1").blood).toBe(3); // printed 1 blood
    expect(find(g.state, "M").locked).toBe(true);
    expect(stunned(find(g.state, "M"))).toBe(true);
  });

  it("LSJ 20070124: if the strike is dodged, the opposing minion is not stunned", () => {
    const dodged = kissStrikes({
      aliceDisc: { pre: "superior" },
      bobHand: [{ id: "dodge", name: "Dodge" }],
    });
    const kissOpt = walkToPlay(dodged.engine, "play:Kiss of Cathari:superior:V1");
    const kissSeat = dodged.engine.decision()!.seat;
    runTrace(dodged.engine, [[kissSeat, kissOpt]]);
    settleCardPlay(dodged.engine);
    const dodgeOpt = walkToPlay(dodged.engine, "play:Dodge");
    const dodgeSeat = dodged.engine.decision()!.seat;
    runTrace(dodged.engine, [[dodgeSeat, dodgeOpt]]);
    settleCardPlay(dodged.engine);
    drainCombat(dodged.engine, dodged.state);
    expect(dodged.state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(stunned(find(dodged.state, "M"))).toBe(false);

    // Positive control: identical fixture without Dodge IS stunned.
    const control = kissStrikes({ aliceDisc: { pre: "superior" } });
    const ctrlOpt = walkToPlay(control.engine, "play:Kiss of Cathari:superior:V1");
    const ctrlSeat = control.engine.decision()!.seat;
    runTrace(control.engine, [[ctrlSeat, ctrlOpt]]);
    settleCardPlay(control.engine);
    drainCombat(control.engine, control.state);
    expect(stunned(find(control.state, "M"))).toBe(true);
  });

  it("RTR 20020501: a new combat from Psyche! cancels the after-combat stun", () => {
    const g = kissStrikes({
      aliceDisc: { pre: "superior" },
      bobDisc: { cel: "superior" },
      bobHand: [{ id: "psyche", name: "Psyche!" }],
    });
    const kissOpt = walkToPlay(g.engine, "play:Kiss of Cathari:superior:V1");
    const kissSeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[kissSeat, kissOpt]]);
    settleCardPlay(g.engine);
    const psycheOpt = walkToPlay(g.engine, "play:Psyche!:superior");
    const psycheSeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[psycheSeat, psycheOpt]]);
    settleCardPlay(g.engine);
    advanceUntil(g.engine, () => g.state.eventLog.filter((e) => e.type === "CombatBegan").length === 2);
    expect(stunned(find(g.state, "M"))).toBe(false);

    const control = kissStrikes({ aliceDisc: { pre: "superior" }, bobDisc: { cel: "superior" } });
    const ctrlOpt = walkToPlay(control.engine, "play:Kiss of Cathari:superior:V1");
    const ctrlSeat = control.engine.decision()!.seat;
    runTrace(control.engine, [[ctrlSeat, ctrlOpt]]);
    settleCardPlay(control.engine);
    drainCombat(control.engine, control.state);
    expect(stunned(find(control.state, "M"))).toBe(true);
  });

  it("LSJ 19980109: Telepathic Tracking's new round cancels/no after-combat stun triggers", () => {
    const g = kissStrikes({
      aliceDisc: { pre: "superior" },
      bobDisc: { aus: "superior" },
      bobHand: [{ id: "tracking", name: "Telepathic Tracking" }],
    });
    const kissOpt = walkToPlay(g.engine, "play:Kiss of Cathari:superior:V1");
    const kissSeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[kissSeat, kissOpt]]);
    settleCardPlay(g.engine);
    const trackOpt = walkToPlay(g.engine, "play:Telepathic Tracking:superior");
    const trackSeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[trackSeat, trackOpt]]);
    settleCardPlay(g.engine);
    advanceUntil(g.engine, () => {
      const cf = g.state.frames.find((f) => f.kind === "combat");
      return cf?.kind === "combat" && cf.round === 2;
    });
    expect(stunned(find(g.state, "M"))).toBe(false);

    const control = kissStrikes({ aliceDisc: { pre: "superior" }, bobDisc: { aus: "superior" } });
    const ctrlOpt = walkToPlay(control.engine, "play:Kiss of Cathari:superior:V1");
    const ctrlSeat = control.engine.decision()!.seat;
    runTrace(control.engine, [[ctrlSeat, ctrlOpt]]);
    settleCardPlay(control.engine);
    drainCombat(control.engine, control.state);
    expect(stunned(find(control.state, "M"))).toBe(true);
  });

  it("LSJ 20040601: if the opponent unlocks before combat ends (Majesty), Kiss locks them again after it ends", () => {
    const g = kissStrikes({
      aliceDisc: { pre: "superior" },
      bobDisc: { pre: "superior" },
      bobHand: [{ id: "majesty", name: "Majesty" }],
    });
    const kissOpt = walkToPlay(g.engine, "play:Kiss of Cathari:superior:V1");
    const kissSeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[kissSeat, kissOpt]]);
    settleCardPlay(g.engine);
    const majestyOpt = walkToPlay(g.engine, "play:Majesty:superior");
    const majestySeat = g.engine.decision()!.seat;
    runTrace(g.engine, [[majestySeat, majestyOpt]]);
    settleCardPlay(g.engine);
    drainCombat(g.engine, g.state);
    expect(g.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "M")).toBe(true);
    expect(find(g.state, "M").locked).toBe(true); // locked AGAIN after combat ends
    expect(stunned(find(g.state, "M"))).toBe(true);
  });

  it("LSJ 20011204-3: played with either listed Discipline, it counts as requiring that Discipline", () => {
    for (const disc of ["obf", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = kissStrikes({ aliceDisc: { [disc]: level } });
        expect(
          ids(g.engine).some((i) => i.startsWith(`play:Kiss of Cathari:${level}:V1`)),
          `${disc}/${level}`,
        ).toBe(true);
      }
    }
    expect(testRegistry["Kiss of Cathari"]!.requiresDisciplines!(null).sort()).toEqual(["obf", "pre"]);
  });

  it("PIB 20130704: the other printed Discipline is not required", () => {
    for (const disc of ["obf", "pre"] as const) {
      for (const level of ["basic", "superior"] as const) {
        const g = kissStrikes({ aliceDisc: { [disc]: level } });
        expect(
          ids(g.engine).some((i) => i.startsWith(`play:Kiss of Cathari:${level}:V1`)),
          `${disc} alone, ${level}`,
        ).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Political Ally (101411)
// ---------------------------------------------------------------------------

describe("Political Ally (101411)", () => {
  function allyGame(clan: string, pool = 10): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const alice = seatOf(state, "Alice");
    alice.pool = pool;
    alice.minions[0]!.clan = clan;
    alice.hand = [{ id: "pa", name: "Political Ally" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: Ventrue recruit action for 2 pool; Unique mortal with 1 life, 0 strength, 3 bleed", () => {
    const { state, engine } = allyGame("Ventrue");
    const opt = walkToPlay(engine, "play:Political Ally");
    resolveAction(engine, state, opt);
    const ally = find(state, "pa");
    expect(ally.kind).toBe("ally");
    expect(state.seats[0]!.pool).toBe(8); // printed 2 pool
    expect(ally.blood).toBe(1); // 1 life
    expect(ally.strength).toBe(0);
    expect(ally.bleedAmount).toBe(3);
    expect(ally.attached.some((p) => p.tags.includes("mortal"))).toBe(true);

    // Unique: a second copy cannot be played while this seat controls one.
    state.seats[0]!.hand = [{ id: "pa2", name: "Political Ally" }];
    state.seats[0]!.minions[0]!.locked = false;
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("play:Political Ally"))).toBe(false);
  });

  it("printed: requires a Ventrue minion and enough pool", () => {
    const wrongClan = allyGame("Brujah");
    expect(ids(wrongClan.engine).some((i) => i.startsWith("play:Political Ally"))).toBe(false);
    expect(ids(allyGame("Ventrue").engine).some((i) => i.startsWith("play:Political Ally"))).toBe(true); // positive control

    const broke = allyGame("Ventrue", 1);
    expect(ids(broke.engine).some((i) => i.startsWith("play:Political Ally"))).toBe(false);
    const exact = allyGame("Ventrue", 2);
    expect(ids(exact.engine).some((i) => i.startsWith("play:Political Ally"))).toBe(true);
  });

  it("printed: bleeds for its printed 3 on a later turn", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(makeAlly("pa", "Alice", 1, { name: "Political Ally", bleedAmount: 3 }));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:pa"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[1]!.pool).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// Judgment: Camarilla Segregation (101028)
// ---------------------------------------------------------------------------

describe("Judgment: Camarilla Segregation (101028)", () => {
  it("printed: +1 stealth action requiring a prince or justicar; puts itself in play on success for 1 blood", () => {
    const allowed = (title: string | null, sect: string | null) => {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      Object.assign(v1, { title, sect, blood: 3 });
      state.seats[0]!.hand = [{ id: "jc", name: "Judgment: Camarilla Segregation" }];
      return { state, engine: new VtesEngine(state, testRegistry) };
    };
    const playable = (title: string | null, sect: string | null): boolean =>
      options(new VtesEngine(allowed(title, sect).state, testRegistry)).some(
        (o) => o.kind === "playCard" && o.name === "Judgment: Camarilla Segregation",
      );
    expect(playable("prince", "camarilla")).toBe(true);
    expect(playable("justicar", "camarilla")).toBe(true);
    expect(playable(null, "camarilla")).toBe(false);
    expect(playable("primogen", "camarilla")).toBe(false);
    expect(playable("baron", "anarch")).toBe(false);

    const { state, engine } = allowed("prince", "camarilla");
    const opt = walkToPlay(engine, "play:Judgment: Camarilla Segregation");
    resolveAction(engine, state, opt);
    expect(find(state, "V1").blood).toBe(2); // printed 1 blood
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    const played = seatOf(state, "Alice").permanents.find((p) => p.card.id === "jc");
    expect(played).toBeDefined();
    expect(played!.tags).toContain("Judgment: Camarilla Segregation");
  });

  it("printed: each Methuselah controlling a non-Camarilla vampire burns 1 pool in their unlock phase (controller included; torpor counts; Dominate-only does not affect)", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("jc", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    // Alice's V1 has no sect (non-Camarilla): she pays too.
    const aliceBefore = seatOf(state, "Alice").pool;
    const e1 = unlockPhase(state, "Alice");
    runUnlockDrains(e1);
    expect(seatOf(state, "Alice").pool).toBe(aliceBefore - 1);

    // Camarilla-only seat pays nothing; a torpid non-Camarilla vampire still counts.
    const state2 = threeSeatGame();
    seatOf(state2, "Alice").permanents.push(entry("jc", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    find(state2, "W").sect = "camarilla";
    find(state2, "M").sect = "sabbat";
    find(state2, "M").inTorpor = true; // still controlled (p. 34)
    find(state2, "V1").sect = "camarilla";
    const bobBefore = seatOf(state2, "Bob").pool;
    const cBefore = seatOf(state2, "Carol").pool;
    runUnlockDrains(unlockPhase(state2, "Alice"));
    expect(seatOf(state2, "Alice").pool).toBe(10); // all-Camarilla: no burn
    runUnlockDrains(unlockPhase(state2, "Bob"));
    expect(seatOf(state2, "Bob").pool).toBe(bobBefore - 1); // torpid non-Cam still controlled
    // Carol's N has no sect (non-Camarilla) too.
    runUnlockDrains(unlockPhase(state2, "Carol"));
    expect(seatOf(state2, "Carol").pool).toBe(cBefore - 1);
  });

  it("printed: any Methuselah can burn a non-Camarilla vampire they control during their master phase to burn this card", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("jc", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { seat: "Bob", phase: "master", masterActionsLeft: 1 });
    find(state, "W").sect = "camarilla";
    find(state, "M").sect = "sabbat";
    const engine = new VtesEngine(state, testRegistry);
    const opts = options(engine).filter((o) => o.id.includes("razeMaster")).map((o) => o.id);
    expect(opts).toEqual(["ability:Judgment: Camarilla Segregation:jc:razeMaster:M:-"]);
    runTrace(engine, [["Bob", opts[0]!]]);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "jc")).toBe(false);
    expect(seatOf(state, "Bob").minions.some((m) => m.id === "M")).toBe(false);
    const tf2 = state.frames[0]!;
    if (tf2.kind !== "turn") throw new Error("no turn frame");
    expect(tf2.masterActionsLeft).toBe(1); // not a master phase action
  });

  it("ANK 20200703-4: multiple copies in play stack — one pool burn for each copy", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("jc1", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    seatOf(state, "Carol").permanents.push(entry("jc2", "Judgment: Camarilla Segregation", { controller: "Carol" }));
    find(state, "W").sect = "camarilla";
    find(state, "M").sect = "sabbat"; // Bob controls one non-Camarilla vampire
    const engine = unlockPhase(state, "Bob");
    const first = ids(engine).filter((i) => i.startsWith("unlockEffect:"));
    expect(first.sort()).toEqual([
      "unlockEffect:jc1:unlockDrain",
      "unlockEffect:jc2:unlockDrain",
    ]);
    for (let i = 0; i < 2; i++) {
      const dp = engine.decision()!;
      const opt = dp.options.find((o) => o.id.startsWith("unlockEffect:"));
      expect(opt).toBeDefined();
      engine.choose(opt!.id);
    }
    expect(seatOf(state, "Bob").pool).toBe(8); // 10 - 1 per copy on the table
    const burns = state.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob");
    expect(burns.map((e) => (e.type === "PoolBurned" ? e.amount : 0))).toEqual([1, 1]);

    // Negative control: all-Camarilla Bob pays nothing, and no copy is pending.
    const control = threeSeatGame();
    seatOf(control, "Alice").permanents.push(entry("jc1", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    find(control, "W").sect = "camarilla";
    find(control, "M").sect = "camarilla";
    const ctrlEngine = unlockPhase(control, "Bob");
    expect(ids(ctrlEngine).some((i) => i.startsWith("unlockEffect:"))).toBe(false);
    expect(seatOf(control, "Bob").pool).toBe(10);
  });

  it("ANK 20181016: another effect applied first can burn the last non-Camarilla vampire — then no pool is lost", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("jc", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    find(state, "W").sect = "camarilla";
    const m = find(state, "M");
    Object.assign(m, { sect: "sabbat", blood: 0 });
    m.attached.push(entry("sol", "Society of Leopold", { controller: "Alice" }));
    const engine = unlockPhase(state, "Bob");
    const start = options(engine).map((o) => o.id);
    expect(start).toEqual(
      expect.arrayContaining(["unlockEffect:jc:unlockDrain", "unlockEffect:sol:upkeep"]),
    );
    engine.choose("unlockEffect:sol:upkeep");
    const choice = ids(engine);
    expect(choice).toContain("choice:Society of Leopold:sol:upkeep:burn");
    engine.choose("choice:Society of Leopold:sol:upkeep:burn");
    const afterBurn = options(engine).map((o) => o.id);
    expect(afterBurn).toContain("unlockEffect:jc:unlockDrain");
    engine.choose("unlockEffect:jc:unlockDrain");
    expect(seatOf(state, "Bob").minions.some((x) => x.id === "M")).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(10); // no pool lost: the last non-Camarilla vampire is gone
    expect(
      state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob"),
    ).toBe(false);

    // Positive control: resolving Judgment first burns 1 pool before the vampire leaves.
    const control = threeSeatGame();
    seatOf(control, "Alice").permanents.push(entry("jc", "Judgment: Camarilla Segregation", { controller: "Alice" }));
    find(control, "W").sect = "camarilla";
    const cm = find(control, "M");
    Object.assign(cm, { sect: "sabbat", blood: 0 });
    cm.attached.push(entry("sol", "Society of Leopold", { controller: "Alice" }));
    const ctrl = unlockPhase(control, "Bob");
    ctrl.choose("unlockEffect:jc:unlockDrain");
    expect(seatOf(control, "Bob").pool).toBe(9);
  });
});

// ---------------------------------------------------------------------------
// The Khabar: Community (101042)
// ---------------------------------------------------------------------------

describe("The Khabar: Community (101042)", () => {
  const khabarAura = { scope: "global" as const, clan: "Banu Haqim", bleedStealth: 1 };

  function masterGame(pool = 10): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "master", masterActionsLeft: 1 });
    seatOf(state, "Alice").pool = pool;
    seatOf(state, "Alice").minions[0]!.clan = "Banu Haqim";
    seatOf(state, "Alice").hand = [{ id: "kh", name: "The Khabar: Community" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: requires a ready Banu Haqim, Unique master costing 2 pool; put into play with the global Assamite bleed aura", () => {
    const { state, engine } = masterGame(10);
    const opt = options(engine).find((o) => o.kind === "playCard" && o.name === "The Khabar: Community");
    expect(opt).toBeDefined();
    resolveMasterPlay(engine, opt!.id);
    expect(seatOf(state, "Alice").pool).toBe(8);
    const played = seatOf(state, "Alice").permanents.find((p) => p.card.id === "kh");
    expect(played).toBeDefined();
    expect(played!.aura).toEqual(khabarAura);

    // Unique: a second copy is not offered while this seat controls one.
    seatOf(state, "Alice").hand = [{ id: "kh2", name: "The Khabar: Community" }];
    const tf = state.frames.find((f) => f.kind === "turn");
    if (tf?.kind === "turn") tf.masterActionsLeft = 1;
    expect(
      options(new VtesEngine(state, testRegistry)).some((o) => o.kind === "playCard" && o.name === "The Khabar: Community"),
    ).toBe(false);

    // Negative: wrong clan, a torpid Banu Haqim (not ready, p. 9) and 1 pool cannot play it.
    const wrongClan = masterGame(10);
    wrongClan.state.seats[0]!.minions[0]!.clan = "Brujah";
    expect(
      options(new VtesEngine(wrongClan.state, testRegistry)).some(
        (o) => o.kind === "playCard" && o.name === "The Khabar: Community",
      ),
    ).toBe(false);
    const torpid = masterGame(10);
    torpid.state.seats[0]!.minions[0]!.inTorpor = true;
    expect(
      options(new VtesEngine(torpid.state, testRegistry)).some(
        (o) => o.kind === "playCard" && o.name === "The Khabar: Community",
      ),
    ).toBe(false);
    const broke = masterGame(1);
    expect(options(broke.engine).some((o) => o.kind === "playCard" && o.name === "The Khabar: Community")).toBe(false);
  });

  it("printed: Assamites get +1 stealth when bleeding (any Methuselah), not on other actions or other clans", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Banu Haqim";
    seatOf(state, "Carol").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(currentStealth(state, actionIdOf(state))).toBe(1);

    const other = threeSeatGame();
    find(other, "V1").clan = "Brujah";
    seatOf(other, "Carol").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    const e2 = new VtesEngine(other, testRegistry);
    e2.choose("bleed:V1");
    expect(currentStealth(other, actionIdOf(other))).toBe(0); // wrong clan
    const e3 = new VtesEngine(threeSeatGame(), testRegistry);
    e3.choose("hunt:V1");
    expect(currentStealth(e3.state, actionIdOf(e3.state))).toBe(1); // hunt's own +1 only (p. 21)
  });

  it("printed: minions can burn this card as a directed action; Tremere get +1 stealth during that action only", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    find(state, "W").clan = "Tremere";
    find(state, "M").clan = "Toreador";
    const engine = new VtesEngine(state, testRegistry);
    const wOpt = options(engine).find((o) => o.id === "act:The Khabar: Community:kh:burn:W");
    const mOpt = options(engine).find((o) => o.id === "act:The Khabar: Community:kh:burn:M");
    expect(wOpt).toBeDefined();
    expect(mOpt).toBeDefined();

    engine.choose(mOpt!.id);
    const burnAction = state.frames.find((f) => f.kind === "action");
    expect(burnAction?.kind === "action" && burnAction.directed).toBe(true); // Ⓓ action at Alice's card
    expect(currentStealth(state, actionIdOf(state))).toBe(0); // non-Tremere: no stealth bonus
    advanceUntil(engine, () => !seatOf(state, "Alice").permanents.some((p) => p.card.id === "kh"));
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "kh")).toBe(false);

    // Positive control for the Tremere stealth bonus.
    const tremere = threeSeatGame();
    const tf2 = tremere.frames[0]!;
    if (tf2.kind === "turn") tf2.seat = "Bob";
    seatOf(tremere, "Alice").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    find(tremere, "W").clan = "Tremere";
    const e2 = new VtesEngine(tremere, testRegistry);
    e2.choose("act:The Khabar: Community:kh:burn:W");
    expect(currentStealth(tremere, actionIdOf(tremere))).toBe(1);

    // Negative: Tremere does not get that bonus on an ordinary bleed.
    const bleed = threeSeatGame();
    const tf3 = bleed.frames[0]!;
    if (tf3.kind === "turn") tf3.seat = "Bob";
    seatOf(bleed, "Alice").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    find(bleed, "W").clan = "Tremere";
    const e3 = new VtesEngine(bleed, testRegistry);
    e3.choose("bleed:W");
    expect(currentStealth(bleed, actionIdOf(bleed))).toBe(0);
  });

  it("printed: allies are minions too — they can burn the card; a locked minion cannot", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(entry("kh", "The Khabar: Community", { aura: khabarAura }));
    seatOf(state, "Bob").minions.push(makeAlly("BA", "Bob", 2));
    find(state, "W").locked = true;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:The Khabar: Community:kh:burn:BA");
    expect(ids(engine)).not.toContain("act:The Khabar: Community:kh:burn:W");
  });
});

// ---------------------------------------------------------------------------
// Khabar: Glory (101043)
// ---------------------------------------------------------------------------

describe("Khabar: Glory (101043)", () => {
  function gloryGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Banu Haqim", blood: 4 });
    state.seats[0]!.hand = [{ id: "kg", name: "Khabar: Glory" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function playGlory(): { state: GameState; engine: VtesEngine } {
    const { state, engine } = gloryGame();
    const opt = walkToPlay(engine, "play:Khabar: Glory:basic:V1");
    // Capture the +1 stealth value while the action is open.
    runTrace(engine, [["Alice", opt]]);
    settleCardPlay(engine);
    expect(currentStealth(state, actionIdOf(state))).toBe(1); // printed +1 stealth
    advanceUntil(engine, () => state.eventLog.some((e) => e.type === "ActionResolved"));
    return { state, engine };
  }

  it("printed: +1 stealth action; puts itself on this Assamite, unlocks them, grants +1 bleed, costs no blood", () => {
    const { state } = playGlory();
    const v1 = find(state, "V1");
    expect(v1.blood).toBe(4); // no cost
    expect(v1.locked).toBe(false); // "and unlock them"
    const card = v1.attached.find((p) => p.card.name === "Khabar: Glory");
    expect(card).toBeDefined();
    expect(card!.statics.bleed).toBe(1);
    expect(card!.controller).toBe("Alice");
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(true);
  });

  it("printed: Unique — own second copy is not offered; requires an Assamite (Banu Haqim) and no prior non-mandatory action", () => {
    const own = gloryGame();
    own.state.seats[0]!.minions[0]!.attached.push(entry("kg0", "Khabar: Glory", { controller: "Alice" }));
    expect(ids(own.engine).some((i) => i.startsWith("play:Khabar: Glory"))).toBe(false);
    expect(ids(gloryGame().engine).some((i) => i.startsWith("play:Khabar: Glory"))).toBe(true);
    const wrongClan = threeSeatGame();
    Object.assign(find(wrongClan, "V1"), { clan: "Brujah", blood: 4 });
    wrongClan.seats[0]!.hand = [{ id: "kg", name: "Khabar: Glory" }];
    expect(ids(new VtesEngine(wrongClan, testRegistry)).some((i) => i.startsWith("play:Khabar: Glory"))).toBe(false);
  });

  it("printed: a blocked action neither attaches nor unlocks", () => {
    const { state, engine } = gloryGame();
    find(state, "W").attached.push({
      card: { id: "bike", name: "Sport Bike" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 2 },
      tags: ["equipment"],
    });
    const opt = walkToPlay(engine, "play:Khabar: Glory:basic:V1");
    runTrace(engine, [["Alice", opt]]);
    settleCardPlay(engine);
    const blockOpt = walkToPlay(engine, "block:W");
    const blockSeat = engine.decision()!.seat;
    runTrace(engine, [[blockSeat, blockOpt]]);
    drainCombat(engine, state);
    advanceUntil(engine, () => state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(find(state, "V1").locked).toBe(true); // not unlocked
    expect(find(state, "V1").attached.some((p) => p.card.name === "Khabar: Glory")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(false);
  });

  it("printed: burns during its controller's unlock phase, not another Methuselah's", () => {
    const { state } = playGlory();
    const v1 = find(state, "V1");
    expect(v1.attached.some((p) => p.card.name === "Khabar: Glory")).toBe(true);

    // Bob's unlock phase leaves it alone.
    const bobUnlock = unlockPhase(state, "Bob");
    bobUnlock.decision();
    expect(v1.attached.some((p) => p.card.name === "Khabar: Glory")).toBe(true);

    // Alice's unlock phase burns it.
    const aliceUnlock = unlockPhase(state, "Alice");
    aliceUnlock.decision();
    expect(v1.attached.some((p) => p.card.name === "Khabar: Glory")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "kg")).toBe(true);
  });

  it("printed: if your prey is ousted, you gain 4 additional pool", () => {
    const { state } = playGlory();
    const before = seatOf(state, "Alice").pool;
    seatOf(state, "Bob").pool = 0;
    new VtesEngine(state, testRegistry).decision(); // settling ousts Bob
    expect(seatOf(state, "Bob").ousted).toBe(true);
    // 4 from the card + ordinary 6 for ousting your prey (p. 36).
    expect(seatOf(state, "Alice").pool).toBe(before + 4 + 6);
    expect(
      state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 4),
    ).toBe(true);

    // Negative control: no card in play gives only the ordinary 6.
    const plain = threeSeatGame();
    const plainBefore = seatOf(plain, "Alice").pool;
    seatOf(plain, "Bob").pool = 0;
    new VtesEngine(plain, testRegistry).decision();
    expect(seatOf(plain, "Alice").pool).toBe(plainBefore + 6);
    expect(
      plain.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 4),
    ).toBe(false);

    // Negative: ousting someone who is NOT your prey does not trigger the +4.
    const other = playGlory();
    const otherBefore = seatOf(other.state, "Alice").pool;
    seatOf(other.state, "Carol").pool = 0; // Alice's predator, not her prey
    new VtesEngine(other.state, testRegistry).decision();
    expect(seatOf(other.state, "Carol").ousted).toBe(true);
    expect(seatOf(other.state, "Alice").pool).toBe(otherBefore);
    expect(
      other.state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 4),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Libertas (101100)
// ---------------------------------------------------------------------------

describe("Libertas (101100)", () => {
  const LIB_STATICS = {
    alliesCannotBlock: true,
    playCostMod: {
      amount: 1,
      pays: "blood",
      requiresDiscipline: ["dom", "pre"],
      minions: "others",
      whileBearerEngaged: true,
    },
  };
  function withLibertas(target: MinionState, controller = target.controller): void {
    target.attached.push(entry("lib", "Libertas", {
      controller,
      statics: LIB_STATICS as PermanentInPlay["statics"],
      tags: ["Libertas"],
    }));
  }
  function masterGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "master", masterActionsLeft: 1 });
    seatOf(state, "Alice").hand = [{ id: "lib", name: "Libertas" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: requires a ready Anarch you control, and puts the card on ANY Anarch in play (including torpid / another Methuselah's)", () => {
    const none = masterGame();
    find(none.state, "V1").sect = "camarilla";
    expect(options(none.engine).some((o) => o.kind === "playCard" && o.name === "Libertas")).toBe(false);

    // An Anarch in torpor does not satisfy the ready-minion requirement (p. 9).
    const torpidReq = masterGame();
    Object.assign(find(torpidReq.state, "V1"), { sect: "anarch", inTorpor: true });
    expect(options(torpidReq.engine).some((o) => o.kind === "playCard" && o.name === "Libertas")).toBe(false);

    const { state, engine } = masterGame();
    find(state, "V1").sect = "anarch";
    Object.assign(find(state, "W"), { sect: "anarch", inTorpor: true });
    find(state, "M").sect = "camarilla";
    find(state, "N").sect = "anarch";
    const playOpts = options(engine).filter((o) => o.kind === "playCard" && o.name === "Libertas");
    const targets = playOpts.map((o) => ("params" in o ? o.params["target"] : undefined));
    expect(targets).toContain("V1"); // own Anarch
    expect(targets).toContain("N"); // another Methuselah's ready Anarch
    expect(targets).toContain("W"); // another Methuselah's torpid Anarch (p. 8)
    expect(targets).not.toContain("M"); // not an Anarch

    const onW = playOpts.find((o) => "params" in o && o.params["target"] === "W")!;
    resolveMasterPlay(engine, onW.id);
    expect(seatOf(state, "Alice").pool).toBe(9); // printed 1 pool
    const attached = find(state, "W").attached.find((p) => p.card.name === "Libertas")!;
    expect(attached.controller).toBe("Alice"); // card stays controlled by player (p. 16)
  });

  it("printed: a Libertas actually played from hand carries the ally block ban and the live +1 Dominate/Pre tax", () => {
    const { state, engine } = masterGame();
    const v1 = find(state, "V1");
    v1.sect = "anarch";
    const opt = options(engine).find(
      (o) => o.kind === "playCard" && o.name === "Libertas" && "params" in o && o.params["target"] === "V1",
    );
    expect(opt).toBeDefined();
    resolveMasterPlay(engine, opt!.id);
    const lib = v1.attached.find((p) => p.card.name === "Libertas")!;
    expect(lib.statics.alliesCannotBlock).toBe(true);
    expect(lib.statics.playCostMod).toMatchObject({
      amount: 1,
      pays: "blood",
      requiresDiscipline: ["dom", "pre"],
      minions: "others",
      whileBearerEngaged: true,
    });

    Object.assign(find(state, "W"), { disciplines: { dom: "basic", pre: "basic" }, blood: 3 });
    const af = { acting: "V1", blockedBy: null, playCostMods: [] } as unknown as Parameters<typeof playCostFor>[3];
    const dom = playCostFor(state, { name: "Bonding", bloodCost: 1, poolCost: 0, types: ["actionModifier"], requires: ["dom"] }, find(state, "W"), af, null);
    expect(dom.blood).toBe(2);
    const pre = playCostFor(state, { name: "Aire of Elation", bloodCost: 1, poolCost: 0, types: ["actionModifier"], requires: ["pre"] }, find(state, "W"), af, null);
    expect(pre.blood).toBe(2);

    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "minion", masterActionsLeft: 0 });
    state.seats[1]!.minions.push(makeAlly("BA", "Bob", 2));
    state.seats[1]!.hand = [];
    state.seats[0]!.hand = [];
    const e2 = new VtesEngine(state, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const dp = e2.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id === "block:W")).toBe(true); // positive control: a vampire may block
    expect(dp.options.some((o) => o.id === "block:BA")).toBe(false); // ally cannot block this Anarch
  });

  it("printed: cards requiring Dominate/Pre cost OTHER minions +1 blood; bearer is exempt; cards requiring neither are untouched", () => {
    const state = threeSeatGame();
    const m = find(state, "M");
    Object.assign(m, { sect: "anarch" });
    withLibertas(m);
    Object.assign(find(state, "V1"), { disciplines: { dom: "basic", pre: "basic" } });
    const af = { acting: "M", blockedBy: null, playCostMods: [] } as unknown as Parameters<typeof playCostFor>[3];

    const dom = playCostFor(state, { name: "Bonding", bloodCost: 1, poolCost: 0, types: ["actionModifier"], requires: ["dom"] }, find(state, "V1"), af, null);
    expect(dom.blood).toBe(2); // other minion: printed 1 + 1
    const pre = playCostFor(state, { name: "Aire of Elation", bloodCost: 0, poolCost: 0, types: ["actionModifier"], requires: ["pre"] }, find(state, "V1"), af, null);
    expect(pre.blood).toBe(1); // surcharge turns 0 into 1
    const own = playCostFor(state, { name: "Bonding", bloodCost: 1, poolCost: 0, types: ["actionModifier"], requires: ["dom"] }, m, af, null);
    expect(own.blood).toBe(1); // bearer exempt ("others")
    const other = playCostFor(state, { name: "Soak", bloodCost: 1, poolCost: 0, types: ["combat"], requires: ["for"] }, find(state, "V1"), af, null);
    expect(other.blood).toBe(1); // neither Discipline
  });

  it("printed: during the acting-Bearer's block attempt, another minion's Dominate card costs +1 blood", () => {
    function bondDuringBlock(withLibertasCard: boolean): { state: GameState; engine: VtesEngine; blood: number } {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: { dom: "basic" }, blood: 4, strength: 0 });
      Object.assign(find(state, "M"), { sect: "anarch", blood: 3, strength: 0, locked: false });
      if (withLibertasCard) withLibertas(find(state, "M"));
      state.seats[0]!.hand = [{ id: "b", name: "Bonding" }];
      state.seats[1]!.hand = [];
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      const bond = walkToPlay(engine, "play:Bonding:basic:V1");
      const seat = engine.decision()!.seat;
      runTrace(engine, [[seat, bond]]);
      settleCardPlay(engine);
      return { state, engine, blood: find(state, "V1").blood };
    }
    const taxed = bondDuringBlock(true);
    expect(taxed.blood).toBe(3); // printed 0 + 1 while M is attempting to block
    expect(find(taxed.state, "M").locked).toBe(false); // attempt not resolved yet
    const plain = bondDuringBlock(false);
    expect(plain.blood).toBe(4); // positive control: printed 0 without Libertas
  });

  it("LSJ 20080818: once the minion has failed to block, the extra cost does not apply to the action card", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "superior" }, blood: 2 });
    const m = find(state, "M");
    m.sect = "anarch";
    withLibertas(m); // M attempts to block Mind Numb superior (+1 stealth) with intercept 0 → fails
    find(state, "W").locked = false;
    state.seats[0]!.hand = [{ id: "mn", name: "Mind Numb" }];
    const engine = new VtesEngine(state, testRegistry);
    const play = walkToPlay(engine, "play:Mind Numb:superior:V1:W");
    const seat = engine.decision()!.seat;
    runTrace(engine, [[seat, play]]);
    settleCardPlay(engine);
    // Reach Bob's state A and declare the failing block attempt.
    advanceUntil(engine, () => options(engine).some((o) => o.id === "block:M"));
    engine.choose("block:M");
    // Let the attempt fail and the action resolve; pass every window.
    advanceUntil(engine, () => state.eventLog.some((e) => e.type === "ActionResolved"), 120);
    expect(state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "M")).toBe(true);
    expect(find(state, "V1").blood).toBe(1); // printed 1 blood only — no surcharge after the failed block
    expect(stunned(find(state, "W"))).toBe(true);
  });

  it("printed: while the bearer is in combat, another minion's Presence card costs +1 blood", () => {
    function combatCost(withLibertasCard: boolean): { blood: number; stunnedM: boolean } {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: { pre: "basic", obl: "basic" }, sect: "sabbat", path: "Cathari", blood: 3, strength: 0 });
      const m = find(state, "M");
      Object.assign(m, { sect: "anarch", blood: 5, strength: 0, locked: false });
      if (withLibertasCard) withLibertas(m);
      state.seats[0]!.hand = [
        { id: "uc", name: "Umbrous Clutch" },
        { id: "kc", name: "Kiss of Cathari" },
      ];
      state.seats[1]!.hand = [];
      const engine = new VtesEngine(state, testRegistry);
      // Rush M so the bearer is in combat without having blocked or acted.
      runTrace(engine, [
        ["Alice", "play:Umbrous Clutch:basic:V1:M:uc"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ]);
      advanceUntil(engine, () => engine.decision()?.window === "combat.chooseStrike", 120);
      const play = walkToPlay(engine, "play:Kiss of Cathari:basic:V1");
      const seat = engine.decision()!.seat;
      runTrace(engine, [[seat, play]]);
      settleCardPlay(engine);
      drainCombat(engine, state);
      return { blood: find(state, "V1").blood, stunnedM: stunned(find(state, "M")) };
    }
    const taxed = combatCost(true);
    expect(taxed.blood).toBe(1); // 3 - (1 printed + 1 Libertas)
    expect(taxed.stunnedM).toBe(false); // basic Kiss never stuns
    const plain = combatCost(false);
    expect(plain.blood).toBe(2); // 3 - printed 1
  });
});

// ---------------------------------------------------------------------------
// Brujah Debate (100260) — open ruling items 7216/7217
// ---------------------------------------------------------------------------

describe("Brujah Debate (100260) — ruling tests", () => {
  const aura = { scope: "global" as const, clan: "Brujah", strength: 1, maneuverPerCombat: 1 };
  function masterPhase(seat: string): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      Object.assign(tf, {
        seat,
        phase: "unlock",
        unlockDone: true,
        edgeDone: true,
        unlockAbilitiesDone: true,
        unlockOthersDone: [],
      });
    }
    return state;
  }

  it("LSJ 19980224: on a tie for the highest capacity the controller chooses which Brujah to lock during their master phase", () => {
    const state = masterPhase("Alice");
    const alice = seatOf(state, "Alice");
    Object.assign(alice.minions[0]!, { clan: "Brujah", capacity: 6 });
    alice.minions.push(makeMinion("B2", "Alice", { clan: "Brujah", capacity: 6 }));
    alice.minions.push(makeMinion("B3", "Alice", { clan: "Brujah", capacity: 3 }));
    alice.permanents.push(entry("bd1", "Brujah Debate", { aura, controller: "Alice" }));
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.options.map((o) => o.id).sort()).toEqual([
      "choice:Brujah Debate:bd1:lockBrujah:B2",
      "choice:Brujah Debate:bd1:lockBrujah:V1",
    ]); // younger B3 not offered
    engine.choose("choice:Brujah Debate:bd1:lockBrujah:B2");
    expect(find(state, "B2").locked).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "B3").locked).toBe(false);
  });

  it("LSJ 20010508: can lock a Brujah that is already locked (it still counts as the oldest)", () => {
    const state = masterPhase("Alice");
    const alice = seatOf(state, "Alice");
    Object.assign(alice.minions[0]!, { clan: "Brujah", capacity: 7, locked: true });
    alice.minions.push(makeMinion("B2", "Alice", { clan: "Brujah", capacity: 3 }));
    alice.permanents.push(entry("bd1", "Brujah Debate", { aura, controller: "Alice" }));
    new VtesEngine(state, testRegistry).decision();
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "B2").locked).toBe(false); // the lock was spent on the locked elder
  });

  it("printed: played from hand costs 1 pool and carries the printed global Brujah aura (+1 strength, 1 maneuver)", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "master", masterActionsLeft: 1 });
    const alice = seatOf(state, "Alice");
    alice.minions[0]!.clan = "Brujah";
    alice.hand = [{ id: "bd", name: "Brujah Debate" }];
    const engine = new VtesEngine(state, testRegistry);
    const opt = options(engine).find((o) => o.kind === "playCard" && o.name === "Brujah Debate");
    expect(opt).toBeDefined();
    resolveMasterPlay(engine, opt!.id);
    expect(alice.pool).toBe(9); // printed 1 pool
    expect(alice.permanents.find((p) => p.card.id === "bd")?.aura).toEqual({
      scope: "global",
      clan: "Brujah",
      strength: 1,
      maneuverPerCombat: 1,
    });
  });

  it("printed: each Methuselah locks their OWN oldest Brujah during THEIR master phase, wherever the card was played", () => {
    const state = masterPhase("Bob");
    const alice = seatOf(state, "Alice");
    const bob = seatOf(state, "Bob");
    Object.assign(alice.minions[0]!, { clan: "Brujah", capacity: 9, locked: false });
    Object.assign(find(state, "W"), { clan: "Brujah", capacity: 7, locked: false });
    Object.assign(find(state, "M"), { clan: "Brujah", capacity: 2, locked: false });
    alice.permanents.push(entry("bd1", "Brujah Debate", { aura, controller: "Alice" }));
    new VtesEngine(state, testRegistry).decision();
    expect(find(state, "W").locked).toBe(true);
    expect(find(state, "M").locked).toBe(false);
    expect(alice.minions[0]!.locked).toBe(false); // Alice does not lock on Bob's master phase
  });
});

// ---------------------------------------------------------------------------
// New Blood II crypt: no-ability vampires and Oluwafunmilayo
// ---------------------------------------------------------------------------

describe("Arjun Shah (G6) (201655) and Anita Wainwright (G6) (201657)", () => {
  const cards = [
    [201655, "Arjun Shah (G6)", 4, "Banu Haqim", "camarilla", { obf: "basic", tha: "superior" }],
    [201657, "Anita Wainwright (G6)", 3, "Brujah", "anarch", { cel: "basic", pre: "basic" }],
  ] as const;

  it("import only the printed sect/title/disciplines; no ability handler is needed or invented", () => {
    for (const [id, name, capacity, clan, sect, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id,
        name,
        capacity,
        clan,
        sect,
        title: null,
        disciplines,
        hasUnimplementedAbility: false,
      });
      expect(card.titleCity).toBeUndefined();
      expect(handlers[name]?.cryptEntry?.().statics).toEqual({});
      expect(handlers[name]?.cryptEntry?.().tags).toEqual([]);
    }
  });
});

describe("Oluwafunmilayo (G6) (201656)", () => {
  it("imports Camarilla Prince of Lagos with all four superior Disciplines and the printed ability implemented", () => {
    const card = importCryptCard(201656);
    expect(card).toMatchObject({
      id: 201656,
      name: "Oluwafunmilayo (G6)",
      capacity: 8,
      clan: "Banu Haqim",
      sect: "camarilla",
      title: "prince",
      titleCity: "Lagos",
      disciplines: { aus: "superior", cel: "superior", obf: "superior", tha: "superior" },
      hasUnimplementedAbility: false,
    });
    expect(handlers["Oluwafunmilayo (G6)"]?.cryptEntry?.().statics).toBeDefined();
  });

  it("printed: +1 intercept during political actions (native and granted), not during other actions", () => {
    function interceptOn(ability: boolean, action: "political" | "bleed"): { intercept: number; baseline: number } {
      const withAbility = threeSeatGame();
      if (ability) giveCrypt(find(withAbility, "M"), "Oluwafunmilayo (G6)");
      const without = threeSeatGame();
      if (action === "political") {
        withAbility.seats[0]!.hand = [{ id: "krc", name: "Kine Resources Contested" }];
        without.seats[0]!.hand = [{ id: "krc", name: "Kine Resources Contested" }];
        const e1 = new VtesEngine(withAbility, testRegistry);
        e1.choose(walkToPlay(e1, "play:Kine Resources Contested"));
        settleCardPlay(e1);
        const e2 = new VtesEngine(without, testRegistry);
        e2.choose(walkToPlay(e2, "play:Kine Resources Contested"));
        settleCardPlay(e2);
        return {
          intercept: currentIntercept(withAbility, actionIdOf(withAbility), "M"),
          baseline: currentIntercept(without, actionIdOf(without), "M"),
        };
      }
      const e1 = new VtesEngine(withAbility, testRegistry);
      e1.choose("bleed:V1");
      const e2 = new VtesEngine(without, testRegistry);
      e2.choose("bleed:V1");
      return {
        intercept: currentIntercept(withAbility, actionIdOf(withAbility), "M"),
        baseline: currentIntercept(without, actionIdOf(without), "M"),
      };
    }
    const political = interceptOn(true, "political");
    expect(political.baseline).toBe(0);
    expect(political.intercept).toBe(1);
    const bleed = interceptOn(true, "bleed");
    expect(bleed.baseline).toBe(0);
    expect(bleed.intercept).toBe(0);
    // Negative control: no ability → no bonus on a political action either.
    expect(interceptOn(false, "political").intercept).toBe(0);
  });

  it("printed: Camarilla Prince of Lagos counts as a prince for Camarilla title requirements", () => {
    const state = threeSeatGame();
    giveCrypt(find(state, "V1"), "Oluwafunmilayo (G6)");
    Object.assign(find(state, "V1"), { sect: "camarilla", title: "prince" });
    state.seats[0]!.hand = [{ id: "jc", name: "Judgment: Camarilla Segregation" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(options(engine).some((o) => o.kind === "playCard" && o.name === "Judgment: Camarilla Segregation")).toBe(true);
  });
});
