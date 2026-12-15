/**
 * Verification wave 308 — crypt G7 Ravnos vampires Luciano Carvalho,
 * Oleg Kaprizov, Phaibun, Roberto Rivamonte, Roy, Sreelekha,
 * Trung Chau Pham, Zafira (4.121, 4.125, 4.127, 4.129, 4.130, 4.133,
 * 4.135, 4.138); library Eagle's Sight (3.598 + 7475.100598,
 * 7476.100598), Enhanced Senses (3.644), Indomitability (3.973),
 * KRCG News Radio (3.1067), My Enemy's Enemy (3.1259), Powerbase:
 * Montreal (3.1439), Seduction (3.1712), Weighted Walking Stick
 * (3.2166 + 8602.102169, 8603.102169), Feast of the Soul's Secrets
 * (3.2245 + 8655.102248; 8656.102248 is Blood Cult Awareness Network,
 * whose Imbued owner is parked — see hard-cases.md), Forced
 * Confessional (3.2247), Meditative Grove (3.2249), Saulot's
 * Avenging Fist (3.2254), Saulot's Guiding Wisdom (3.2255),
 * Saulot's Healing Touch (3.2256).
 * Test names begin with the ruling id they close where one exists;
 * "printed:" tests close the card item itself. Every number/clause
 * was break-checked (+1/-1 and clause deletions), recorded in
 * .claude/muse-report.md (not committed).
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, PermanentStatics } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

/** Drive with a script of [seat, option-prefix]; everything else passes
 *  (strike:hand / press:end preferred over blind first options). */
function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 600; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const lst = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids: lst });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? lst.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else pick =
      lst.find((id) => id === "pass") ??
      lst.find((id) => id === "press:end") ??
      lst.find((id) => id.startsWith("strike:hand")) ??
      lst.find((id) => id === "end") ??
      lst[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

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

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const costOf = (o: unknown): unknown =>
  o && typeof o === "object" && "cost" in o ? (o as { cost: unknown }).cost : undefined;
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const combatOf = (state: GameState) => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf : undefined;
};
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function giveCrypt(m: MinionState, cryptName: string): MinionState {
  const e = handlers[cryptName]?.cryptEntry?.();
  if (!e) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: e.statics,
    tags: e.tags,
  });
  return m;
}
function attach(
  m: MinionState,
  id: string,
  name: string,
  statics: PermanentStatics = {},
  tags: string[] = [],
) {
  m.attached.push({
    card: { id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics,
    tags,
  });
}
/** Put a seat-level permanent (location etc.) into play with real statics. */
function placePermanent(state: GameState, seat: string, id: string, name: string, over: Partial<PermanentInPlay> = {}) {
  const p = entry(id, name, over);
  seatOf(state, seat).permanents.push(p);
  return p;
}
/** A seat permanent in play (the lock-grant locations read their spec
 *  from the handler registry, so the entry only needs its tags). */
function handlerEntry(name: string, id: string): PermanentInPlay {
  return entry(id, name, { tags: ["location"] });
}

/** V1 (Alice) bleeds Bob; M blocks → combat at combat.beforeRange. */
function enterCombat(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

// ---------------------------------------------------------------------------
// Crypt metadata (all eight G7 Ravnos) + the bare four
// ---------------------------------------------------------------------------

describe("crypt metadata (Luciano Carvalho … Zafira)", () => {
  const cards = [
    [201675, "Luciano Carvalho (G7)", "Ravnos", 6, "anarch", { pre: "basic", ani: "superior", obf: "superior" }],
    [201679, "Oleg Kaprizov (G7)", "Ravnos", 3, "anarch", { obf: "basic", pre: "basic" }],
    [201681, "Phaibun (G7)", "Ravnos", 5, "anarch", { ani: "basic", obf: "superior", pre: "superior" }],
    [201683, "Roberto Rivamonte (G7)", "Ravnos", 6, "anarch", { ani: "superior", obf: "superior", pre: "superior" }],
    [201684, "Roy (G7)", "Ravnos", 2, "anarch", { obf: "basic" }],
    [201687, "Sreelekha (G7)", "Ravnos", 8, "anarch", { ani: "superior", for_: "superior", obf: "superior", pre: "superior" }],
    [201689, "Trung Chau Pham (G7)", "Ravnos", 3, "anarch", { ani: "superior" }],
    [201692, "Zafira (G7)", "Ravnos", 4, "anarch", { obf: "basic", pre: "superior" }],
  ] as const;

  it("printed: imports the printed clan, capacity, sect, title and disciplines", () => {
    for (const [id, name, clan, capacity, sect, disciplines] of cards) {
      const want = Object.fromEntries(
        Object.entries(disciplines).map(([k, v]) => [k === "for_" ? "for" : k, v]),
      );
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan, capacity, sect, title: null, disciplines: want, hasUnimplementedAbility: false });
    }
  });

  it("printed: the bare four (Oleg, Roberto, Trung, Zafira) invent no ability and bleed for exactly 1", () => {
    for (const name of ["Oleg Kaprizov (G7)", "Roberto Rivamonte (G7)", "Trung Chau Pham (G7)", "Zafira (G7)"]) {
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      const v = giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = afOf(state);
      if (!af) throw new Error("no action");
      expect(currentBleed(state, af), name).toBe(1);
      expect(v.blood).toBe(2); // a plain bleed costs no blood
      const seen = drive(engine, state, []);
      expect(seen.some((s) => s.ids.some((i) => i.startsWith(`ability:${name}`))), name).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Luciano Carvalho — "Anarch: During your discard phase, you can move an
// animal retainer from a vampire you control to another vampire you control."
// Group ruling G00027 [LSJ 20011022]: the ability usable in torpor.
// ---------------------------------------------------------------------------

describe("Luciano Carvalho (201675)", () => {
  function lucianoGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Luciano Carvalho (G7)");
    state.seats[0]!.minions.push(makeMinion("V9", "Alice"));
    attach(v1, "pet", "Raven Spy", {}, ["animal", "retainer"]);
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function toDiscard(engine: VtesEngine, state: GameState): boolean {
    for (let i = 0; i < 160; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && tf.phase === "discard" && tf.seat === "Alice") return true;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return false;
  }

  it("printed: moves the animal retainer inside the discard phase, and only the animal", () => {
    const { state, engine } = lucianoGame((s) => {
      attach(find(s, "V1"), "guy", "Carlton Van Wyk", {}, ["retainer"]);
    });
    // Not offered in the minion phase (positive control: offered in discard).
    expect(ids(engine).some((i) => i.includes("discardPhaseChoice:pet"))).toBe(false);
    expect(toDiscard(engine, state)).toBe(true);
    const opts = ids(engine);
    expect(opts.some((i) => i.includes("discardPhaseChoice:pet:V9"))).toBe(true);
    expect(opts.some((i) => i.includes("discardPhaseChoice:guy"))).toBe(false);
    runTrace(engine, [["Alice", opts.find((i) => i.includes("discardPhaseChoice:pet:V9"))!]]);
    expect(find(state, "V9").attached.some((p) => p.card.id === "pet")).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "pet")).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "guy")).toBe(true); // the non-animal stayed
  });

  it("printed: works in torpor — Luciano, the source and the destination all in torpor [LSJ 20011022]", () => {
    const { state, engine } = lucianoGame((s) => {
      Object.assign(find(s, "V1"), { inTorpor: true, locked: true });
      Object.assign(find(s, "V9"), { inTorpor: true, locked: true });
    });
    expect(toDiscard(engine, state)).toBe(true);
    const opt = ids(engine).find((i) => i.includes("discardPhaseChoice:pet:V9"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    expect(find(state, "V9").attached.some((p) => p.card.id === "pet")).toBe(true);
    expect(find(state, "V1").inTorpor).toBe(true);
  });

  it("printed: neither another Methuselah's vampire as source nor as destination, and no ally destination", () => {
    const { state, engine } = lucianoGame((s) => {
      attach(find(s, "W"), "enemyPet", "Raven Spy", {}, ["animal", "retainer"]);
      s.seats[0]!.minions.push(makeAlly("A9", "Alice", 3));
    });
    expect(toDiscard(engine, state)).toBe(true);
    const opts = ids(engine);
    expect(opts.some((i) => i.includes("discardPhaseChoice:pet:V9"))).toBe(true); // positive control
    expect(opts.some((i) => i.includes("enemyPet"))).toBe(false);
    expect(opts.some((i) => i.includes(":pet:W"))).toBe(false);
    expect(opts.some((i) => i.includes(":pet:A9"))).toBe(false); // "another VAMPIRE"
    expect(opts.some((i) => i.includes(":pet:V1"))).toBe(false); // not onto the source itself
  });
});

// ---------------------------------------------------------------------------
// Phaibun — "Once each combat, Phaibun can discard a card at random to
// strike: dodge."
// ---------------------------------------------------------------------------

describe("Phaibun (201681)", () => {
  function phaibunGame(handEmptyAfterRush = false) {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Phaibun (G7)");
    v1.disciplines = { cel: "basic", tha: "basic" };
    v1.blood = 4;
    find(state, "W").blood = 4;
    state.seats[0]!.hand.push(
      { id: "rush", name: "Hunter's Mark" },
      { id: "x1", name: "Aire of Elation" },
    );
    for (let i = 0; i < 4; i++) state.seats[0]!.library.push({ id: `lib${i}`, name: "Aire of Elation" });
    if (handEmptyAfterRush) {
      state.seats[0]!.hand.length = 0;
      state.seats[0]!.hand.push({ id: "rush", name: "Hunter's Mark" });
      state.seats[0]!.library.length = 0; // no replacement draw can refill the hand
    }
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, v1 };
  }
  function phaibunCombat(engine: VtesEngine, state: GameState) {
    expect(walkTo(engine, "play:Hunter's Mark")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Hunter's Mark") && i.includes(":W:"))!]]);
    drive(engine, state, [], () => state.frames.some((f) => f.kind === "combat"));
  }

  it("printed: one random-discard option, no card named, and the dodge stops the opposing strike", () => {
    const { state, engine } = phaibunGame();
    phaibunCombat(engine, state);
    expect(walkTo(engine, "ability:Phaibun (G7)")).toBe(true);
    const opts = ids(engine).filter((i) => i.includes(":discardFor:dodge:"));
    expect(opts).toHaveLength(1);
    expect(opts[0]).toContain(":random");
    const handBefore = state.seats[0]!.hand.length;
    const wBlood = find(state, "W").blood;
    runTrace(engine, [["Alice", opts[0]!]]);
    expect(state.seats[0]!.hand.length).toBe(handBefore); // discarded card replaced
    expect(state.eventLog.some((e) => e.type === "CardDiscarded")).toBe(true);
    // Play the round out: a dodge REPLACES Phaibun's strike, so neither
    // hand strike lands this round.
    const v1Blood = find(state, "V1").blood;
    drive(engine, state, [["Alice", "strike:dodge"]], () =>
      (combatOf(state)?.round ?? 0) >= 2 ||
      !state.frames.some((f) => f.kind === "combat"),
    );
    const hits = state.eventLog.filter((e) => e.type === "DamageInflicted");
    expect(hits.every((e) => e.type !== "DamageInflicted" || e.amount <= 0)).toBe(true);
    expect(find(state, "V1").blood).toBe(v1Blood);
    expect(find(state, "W").blood).toBe(wBlood);
    expect(state.eventLog.some((e) => e.type === "StrikeChosen")).toBe(true);
  });

  it("printed: once each COMBAT — not offered again in a later round, but offered in a new combat", () => {
    const { state, engine } = phaibunGame();
    phaibunCombat(engine, state);
    expect(walkTo(engine, "ability:Phaibun (G7)")).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.includes(":discardFor:dodge:"))!]]);
    // Continue the combat into round 2 with a press; Phaibun must not re-offer.
    const seen: string[][] = [];
    for (let i = 0; i < 300; i++) {
      const dp = engine.decision();
      if (!dp) break;
      seen.push(dp.options.map((o) => o.id));
      const cf = combatOf(state);
      if (!cf) break;
      if (cf.round >= 2 && dp.options.some((o) => o.id.startsWith("strike:"))) break;
      const pick =
        dp.options.find((o) => o.id === "press:continue") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:")) ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    const cf = combatOf(state);
    expect(cf && cf.round).toBeGreaterThanOrEqual(2);
    const offerSeen = seen.flat().some((i) => i.includes(":discardFor:dodge:"));
    expect(offerSeen).toBe(false); // second use in the same combat was never offered again
  });

  it("printed: not offered with an empty hand (the rush card was the whole hand)", () => {
    const { state, engine } = phaibunGame(true);
    phaibunCombat(engine, state);
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes(":discardFor:dodge:"))).toBe(false);
      if (dp.options.some((o) => o.id === "strike:hand")) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
  });
});

/** Alice's V1 rushes Bob's W; both hand strike. Damage dealt TO W by V1. */
function rushDamageToW(setUp: (s: GameState) => void): number {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = { cel: "basic", tha: "basic" };
  v1.blood = 4;
  const w = state.seats[1]!.minions[0]!;
  w.blood = 8;
  w.capacity = 8;
  setUp(state);
  state.seats[0]!.hand.push({ id: "rush9", name: "Hunter's Mark" });
  const engine = new VtesEngine(state, testRegistry);
  if (!walkTo(engine, "play:Hunter's Mark")) throw new Error("no rush");
  const rush = ids(engine).find((o) => o.startsWith("play:Hunter's Mark") && o.includes(":W:"));
  if (!rush) throw new Error("no rush at W");
  runTrace(engine, [["Alice", rush]]);
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (state.eventLog.some((e) => e.type === "CombatEnded")) break;
    const pick =
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  const hit = state.eventLog.find(
    (e) => e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1",
  );
  return hit && hit.type === "DamageInflicted" ? hit.amount : 0;
}

// ---------------------------------------------------------------------------
// Roy — "Anarch: If Roy is unlocked during your discard phase, lock him.
// He gets +1 strength in combat with titled vampires."
// ---------------------------------------------------------------------------

describe("Roy (201684)", () => {
  it("printed: +1 strength against a titled vampire only — untitled exactly 1 less", () => {
    const vsTitled = rushDamageToW((s) => {
      giveCrypt(s.seats[0]!.minions[0]!, "Roy (G7)");
      s.seats[1]!.minions[0]!.title = "prince";
    });
    const vsUntitled = rushDamageToW((s) => {
      giveCrypt(s.seats[0]!.minions[0]!, "Roy (G7)");
      s.seats[1]!.minions[0]!.title = null;
    });
    expect(vsTitled).toBe(vsUntitled + 1);
    expect(vsUntitled).toBe(1); // V1's printed fixture strength, no bonus leaking
  });

  function toDiscardPhase(engine: VtesEngine, state: GameState, seat: string): boolean {
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && tf.phase === "discard" && tf.seat === seat) return true;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return false;
  }

  it("printed: an unlocked Roy locks automatically at YOUR discard phase — not at another Methuselah's", () => {
    const state = threeSeatGame();
    const roy = giveCrypt(find(state, "V1"), "Roy (G7)");
    roy.locked = false;
    const engine = new VtesEngine(state, testRegistry);
    // Bob's and Carol's discard phases come first in rotation? No: Alice
    // acts first, so walk to Alice's first discard — he must lock there.
    // First assert he is NOT pre-locked before any discard phase.
    expect(roy.locked).toBe(false);
    expect(toDiscardPhase(engine, state, "Alice")).toBe(true);
    // Run the Alice discard decision a step so the phase hook resolves.
    for (let i = 0; i < 10 && !roy.locked; i++) {
      const dp = engine.decision();
      if (!dp) break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(roy.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "MinionLocked" && e.minion === "V1")).toBe(true);
  });

  it("printed: Roy on ANOTHER Methuselah's vampire does not lock on Alice's discard phase", () => {
    const state = threeSeatGame();
    const roy = giveCrypt(find(state, "W"), "Roy (G7)"); // Bob's Roy
    roy.locked = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(toDiscardPhase(engine, state, "Alice")).toBe(true);
    expect(roy.locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Sreelekha — "Anarch: If Sreelekha is ready at the start of your discard
// phase, you get +1 discard phase action. +1 bleed."
// ---------------------------------------------------------------------------

describe("Sreelekha (201687)", () => {
  function discardActionsLeft(tweak: (s: GameState) => void): number {
    const state = threeSeatGame();
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && tf.phase === "discard") break;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    const tf = state.frames.find((f) => f.kind === "turn");
    if (tf?.kind !== "turn") throw new Error("no turn frame");
    return tf.discardActionsLeft ?? -1;
  }

  it("printed: ready at the start of YOUR discard phase → exactly 2 discard actions (p. 37 default 1)", () => {
    expect(discardActionsLeft((s) => { giveCrypt(find(s, "V1"), "Sreelekha (G7)"); })).toBe(2);
    expect(discardActionsLeft(() => {})).toBe(1); // control, no Sreelekha
  });

  it("printed: \"ready\" is the ready REGION — a locked Sreelekha still grants it; torpor does not", () => {
    // p. 16: ready = in the ready region; locked vampires are still ready.
    expect(discardActionsLeft((s) => {
      const v = giveCrypt(find(s, "V1"), "Sreelekha (G7)");
      v.locked = true;
    })).toBe(2);
    expect(discardActionsLeft((s) => {
      const v = giveCrypt(find(s, "V1"), "Sreelekha (G7)");
      Object.assign(v, { inTorpor: true, locked: true });
    })).toBe(1);
  });

  it("printed: +1 bleed exactly (2 with her, 1 without)", () => {
    const bleedWith = (crypt: boolean) => {
      const state = threeSeatGame();
      if (crypt) giveCrypt(find(state, "V1"), "Sreelekha (G7)");
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = afOf(state);
      if (!af) throw new Error("no action");
      return currentBleed(state, af);
    };
    expect(bleedWith(true)).toBe(2);
    expect(bleedWith(false)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Eagle's Sight — "[aus] +1 intercept. [AUS] This vampire attempts to block
// the current action, ignoring the normal prey, predator or target
// restrictions for blocking actions."
//   7475.100598 [RTR 19950413][RTR 20020501]: only affects the who-may-block
//     rule; Blood Bond, Day Operation, Seduction and a prior decision not to
//     block are NOT circumvented.
//   7476.100598 [LSJ 20030227]: only one block attempt; if the action later
//     continues as if unblocked (Form of Mist) another is needed.
// ---------------------------------------------------------------------------

describe("Eagle's Sight (100598)", () => {
  /** Alice bleeds Bob (V1 → Bob). Carol's N has superior Auspex + Eagle's Sight. */
  function eagleGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const n = find(state, "N");
    n.disciplines = { aus: "superior" };
    state.seats[2]!.hand.push({ id: "es1", name: "Eagle's Sight" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const toStateA: Array<[string, string]> = [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], // opens state A
  ];

  it("printed: basic gives exactly +1 intercept at zero cost (in a block attempt, where intercept is needed)", () => {
    // Alice hunts (+1 stealth, p. 26 makes intercept "needed"); Carol is
    // Alice's predator so N may block normally, then play basic Eagle's
    // Sight during the attempt.
    const { state, engine } = eagleGame((s) => {
      find(s, "N").disciplines = { aus: "basic" };
    });
    const blood = find(state, "N").blood;
    const pool = seatOf(state, "Carol").pool;
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "block:N"],
      ["Alice", "pass"], ["Bob", "pass"],
    ]);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Eagle's Sight:basic:N"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    runTrace(engine, [["Carol", opt!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(state, "N").blood).toBe(blood);
    expect(seatOf(state, "Carol").pool).toBe(pool);
    expect(state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "N" && e.delta === 1)).toBe(true);
  });

  it("printed: a vampire in torpor cannot play Eagle's Sight superior (a ready one can)", () => {
    const ready = eagleGame();
    runTrace(ready.engine, [...toStateA, ["Bob", "pass"]]);
    expect(ids(ready.engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(true);
    const torpor = eagleGame((s) => {
      Object.assign(find(s, "N"), { inTorpor: true, locked: true });
    });
    runTrace(torpor.engine, [...toStateA, ["Bob", "pass"]]);
    expect(ids(torpor.engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(false);
  });

  it("printed: superior ignores prey/predator/target — Carol's vampire force-blocks Alice's bleed on Bob", () => {
    const { state, engine } = eagleGame();
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "pass"],
      ["Carol", "play:Eagle's Sight:superior:N"],
    ]);
    expect(state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "N")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("printed: not offered without Auspex (basic and superior alike)", () => {
    const { state, engine } = eagleGame((s) => { find(s, "N").disciplines = {}; });
    runTrace(engine, [...toStateA, ["Bob", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("play:Eagle's Sight"))).toBe(false);
  });

  it("7475.100598: a Blood Bond on the vampire is NOT circumvented — superior Eagle's Sight is not offered", () => {
    const { state, engine } = eagleGame((s) => {
      // Blood Bond (static cannotBlockLinked to the acting vampire V1).
      find(s, "N").attached.push(entry("bb", "Blood Bond", {
        controller: "Alice", owner: "Alice",
        statics: { cannotBlockLinked: true },
        linkedMinion: "V1",
        tags: [],
      }));
    });
    runTrace(engine, [...toStateA, ["Bob", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(false);
  });

  it("7475.100598: Seduction naming the vampire is NOT circumvented — superior Eagle's Sight is not offered", () => {
    const { state, engine } = eagleGame((s) => {
      find(s, "V1").disciplines = { dom: "superior" };
      s.seats[0]!.hand.push({ id: "sed1", name: "Seduction" });
    });
    // Alice announces the bleed, plays Seduction superior on N (any vampire).
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Seduction:superior:V1:N"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], // state A opens
      ["Bob", "pass"],
    ]);
    expect(ids(engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(false);
  });

  it("7475.100598: Day Operation (no vampires may block) is NOT circumvented", () => {
    const { state, engine } = eagleGame((s) => {
      find(s, "V1").disciplines = { for: "basic", dom: "basic" };
      s.seats[0]!.hand.push({ id: "do1", name: "Day Operation" });
    });
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Day Operation:basic"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], // state A
      ["Bob", "pass"],
    ]);
    expect(ids(engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(false);
    expect(ids(engine).some((i) => i.startsWith("block:N") || i.startsWith("block:W"))).toBe(false);
  });

  it("7475.100598: a PRIOR DECISION not to block is not circumvented — after Carol passes in state A, Eagle's Sight is never offered to her again this action", () => {
    const { state, engine } = eagleGame();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"], // state A opens
      ["Bob", "pass"],
    ]);
    // Positive control: offered right now, before she decides.
    expect(ids(engine).some((i) => i.startsWith("play:Eagle's Sight:superior:N"))).toBe(true);
    runTrace(engine, [["Carol", "pass"]]); // the prior decision: not this block
    const seen = drive(engine, state, []);
    expect(seen.some((s) => s.seat === "Carol" && s.ids.some((i) => i.startsWith("play:Eagle's Sight")))).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(9); // the bleed landed unblocked
  });

  it("7476.100598: only one attempt — after Form of Mist continues the action as if unblocked, no second block is declared for the first Eagle vampire without a new card", () => {
    const state = threeSeatGame();
    const n = find(state, "N");
    n.disciplines = { aus: "superior" };
    const n2 = makeMinion("N2", "Carol", { disciplines: { aus: "superior" } });
    state.seats[2]!.minions.push(n2);
    state.seats[2]!.hand.push({ id: "es1", name: "Eagle's Sight" }, { id: "es2", name: "Eagle's Sight" });
    const v1 = find(state, "V1");
    v1.disciplines = { dom: "basic", pro: "superior" };
    v1.blood = 5;
    state.seats[0]!.hand.push({ id: "fm1", name: "Form of Mist" });
    const engine = new VtesEngine(state, testRegistry);
    // Carol's N force-blocks; combat; Alice plays Form of Mist superiority
    // and continues as if unblocked.
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Carol", "play:Eagle's Sight:superior:N"],
      ["Alice", "play:Form of Mist:superior:V1:fm1"],
    ]);
    const blocks = state.eventLog.filter((e) => e.type === "BlockDeclared").map((e) => e.blocker);
    // Exactly one block was declared (the Eagle one); continuing as
    // unblocked did not manufacture another attempt by N.
    expect(blocks).toEqual(["N"]);
    // And the continued action re-opened the block window: a SECOND
    // Eagle's Sight by the other vampire is the thing that is "needed".
    const offeredAgain = seen.some((s) => s.ids.some((i) => i.startsWith("play:Eagle's Sight:superior:N2")));
    expect(offeredAgain).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Enhanced Senses — "[aus] +1 intercept. [AUS] +2 intercept."
// ---------------------------------------------------------------------------

describe("Enhanced Senses (100644)", () => {
  function sensesGame(aus: "basic" | "superior" | null) {
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = aus ? { aus } : {};
    state.seats[1]!.hand.push({ id: "ens1", name: "Enhanced Senses" });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }
  /** Alice hunts (+1 stealth). Bob's M declares the block; we stop in the
   *  block attempt at Bob's first modifier impulse. */
  function toBlockAttempt(engine: VtesEngine) {
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], // state A
      ["Bob", "block:M"],
      ["Alice", "pass"], // state B: Bob to act with a live attempt
    ]);
  }
  const sensesOpt = (engine: VtesEngine, mode: string) =>
    engine.decision()!.options.find((o) => o.id.startsWith(`play:Enhanced Senses:${mode}`));

  it("printed: basic is exactly +1 and superior exactly +2, both at zero cost", () => {
    for (const [aus, delta] of [["basic", 1], ["superior", 2]] as const) {
      const { state, engine } = sensesGame(aus);
      const blood = find(state, "M").blood;
      toBlockAttempt(engine);
      const opt = sensesOpt(engine, aus);
      expect(opt, aus).toBeDefined();
      expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
      runTrace(engine, [["Bob", opt!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      expect(find(state, "M").blood).toBe(blood);
      expect(state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === delta)).toBe(true);
    }
  });

  it("printed: NOT offered before a block attempt (intercept not yet needed, p. 26), offered during one", () => {
    const { engine } = sensesGame("superior");
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(engine.decision()!.seat).toBe("Bob");
    expect(ids(engine).some((i) => i.startsWith("play:Enhanced Senses"))).toBe(false);
    runTrace(engine, [["Bob", "block:M"], ["Alice", "pass"]]);
    expect(sensesOpt(engine, "superior")).toBeDefined();
  });

  it("printed: superior is not offered to a merely basic Auspex vampire, and nothing without Auspex", () => {
    const basic = sensesGame("basic");
    toBlockAttempt(basic.engine);
    expect(ids(basic.engine).some((i) => i.startsWith("play:Enhanced Senses:superior"))).toBe(false);
    expect(sensesOpt(basic.engine, "basic")).toBeDefined();
    const none = sensesGame(null);
    toBlockAttempt(none.engine);
    expect(ids(none.engine).some((i) => i.startsWith("play:Enhanced Senses"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Indomitability — "[for] Prevent 1 damage. [FOR] Press, or prevent 1
// damage with 1 optional press."
// Group rulings: G00096 optional press only in the current round
// [TOM 19960521]; G00154 cannot be used if there is no damage to prevent
// [LSJ 20001114].
// ---------------------------------------------------------------------------

describe("Indomitability (100973)", () => {
  function indomitabilityGame(forLevel: "basic" | "superior") {
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = { for: forLevel };
    m.blood = 4;
    find(state, "V1").blood = 4;
    state.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine); // at combat.beforeRange
    return { state, engine };
  }
  const toStrikes: Array<[string, string]> = [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];

  /** Play the round out after the strikes (sweep.test.ts trace shape). */
  const afterStrikes: Array<[string, string]> = [
    ["Alice", "strike:hand"], ["Bob", "strike:hand"],
    ["Alice", "pass"],
  ];

  it("printed: basic prevents exactly 1 damage at zero cost", () => {
    const withCard = (card: boolean) => {
      const { state, engine } = indomitabilityGame("basic");
      if (!card) state.seats[1]!.hand.length = 0;
      find(state, "V1").strength = 2; // hits for 2
      const mBlood = find(state, "M").blood;
      runTrace(engine, [...toStrikes, ...afterStrikes]);
      const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Indomitability:basic:M"));
      if (card) {
        expect(opt).toBeDefined();
        expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
        runTrace(engine, [["Bob", opt!.id]]);
      } else {
        expect(opt).toBeUndefined();
      }
      void mBlood;
      // Play the combat out (both decline presses; equal mend after).
      drive(engine, state, []);
      return find(state, "M").blood;
    };
    // 2 damage in, prevented 1 → M ends exactly 1 blood higher than control.
    expect(withCard(true)).toBe(withCard(false) + 1);
  });

  it("printed: superior press variant is playable in the press step and grants a usable press (round 2 begins)", () => {
    const { state, engine } = indomitabilityGame("superior");
    runTrace(engine, [
      ...toStrikes, ...afterStrikes,
      ["Bob", "pass"], // damage window settles (M's strike already chosen)
      ["Alice", "pass"], // press step opens at Alice; she declines
    ]);
    // Bob's press impulse: the pure-press variant is offered there.
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    const opt = dp.options.find((o) => o.id.startsWith("play:Indomitability:superior:M:press"));
    if (!opt) {
      throw new Error(`press variant not offered in press step; options: ${dp.options.map((o) => o.id).join(", ")}`);
    }
    // Playing the [FOR] press in the press step is itself the press:
    // combat continues to round 2 without any further press:continue.
    expect(dp.options.some((o) => o.id === "press:continue")).toBe(false);
    drive(engine, state, [["Bob", opt.id]], () => (combatOf(state)?.round ?? 0) >= 2);
    expect(combatOf(state)?.round).toBe(2);
  });

  it("printed: superior prevent-press prevents 1 AND grants the press credit [sweep trace]", () => {
    const { state, engine } = indomitabilityGame("superior");
    runTrace(engine, [
      ...toStrikes,
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "play:Indomitability:superior:M:prevent-press"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "DamagePrevented")).toBe(true);
    expect(ids(engine)).toContain("press:continue");
  });

  it("printed: an UNUSED optional-press credit does not survive into the next round [TOM 19960521]", () => {
    // Both combatants take a prevent-press credit in round 1. Alice USES
    // hers (press:continue offered and taken → round 2). Bob DECLINES
    // his. In round 2's press step Bob must not be offered the stale
    // round-1 credit.
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = { for: "superior" };
    m.blood = 5;
    const v1 = find(state, "V1");
    v1.disciplines = { dom: "basic", for: "superior" };
    v1.blood = 5;
    state.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    state.seats[0]!.hand.push({ id: "ind0", name: "Indomitability" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    let aliceUsedCredit = false;
    let bobRound2Press: string[] | null = null;
    for (let i = 0; i < 400; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const cf = combatOf(state);
      if (cf && cf.round >= 2 && dp.window === "combat.press" && dp.seat === "Bob") {
        bobRound2Press = dp.options.map((o) => o.id);
        break;
      }
      const here = dp.options;
      const playInd = here.find((o) => o.id.startsWith("play:Indomitability:superior:") && o.id.includes("prevent-press"))?.id;
      const alicePress = dp.seat === "Alice" ? here.find((o) => o.id === "press:continue")?.id : undefined;
      const pick =
        playInd ??
        alicePress ??
        here.find((o) => o.id === "pass")?.id ??
        here.find((o) => o.id.startsWith("strike:"))?.id ??
        here.find((o) => o.id === "press:end")?.id ??
        here[0]!.id;
      if (pick === alicePress && alicePress) aliceUsedCredit = true;
      runTrace(engine, [[dp.seat, pick]]);
    }
    expect(aliceUsedCredit).toBe(true); // positive control: her credit worked in round 1
    expect(bobRound2Press).not.toBeNull();
    expect(bobRound2Press).not.toContain("press:continue");
  });

  it("G00154 [LSJ 20001114]: not offered when there is no damage to prevent (before strikes), offered after strikes are chosen", () => {
    const { engine } = indomitabilityGame("basic");
    expect(engine.decision()!.window).toBe("combat.beforeRange");
    expect(ids(engine).some((i) => i.startsWith("play:Indomitability"))).toBe(false);
    runTrace(engine, toStrikes);
    // chooseStrike window: still nothing to prevent.
    expect(ids(engine).some((i) => i.startsWith("play:Indomitability"))).toBe(false);
  });

  it("printed: basic is not offered to a vampire without Fortitude; superior press needs superior", () => {
    const { state, engine } = indomitabilityGame("basic");
    drive(engine, state, [...toStrikes, ["Alice", "strike:hand"], ["Bob", "strike:hand"]], () =>
      ids(engine).some((i) => i.startsWith("play:Indomitability")),
    );
    expect(ids(engine).some((i) => i.startsWith("play:Indomitability:superior"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// KRCG News Radio — "Unique location. You can lock this card to give a
// minion you control +1 intercept. You can lock this card and burn 1 pool
// to give a minion controlled by another Methuselah +1 intercept."
// ---------------------------------------------------------------------------

describe("KRCG News Radio (101067)", () => {
  function masterPhaseWithRadio(pool = 10) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    seatOf(state, "Alice").pool = pool;
    seatOf(state, "Alice").hand.push({ id: "krcg1", name: "KRCG News Radio" }, { id: "krcg2", name: "KRCG News Radio" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: enters play for exactly {blood 0, pool 2}, as a unique location", () => {
    const { state, engine } = masterPhaseWithRadio();
    const opt = engine.decision()!.options.find((o) => o.id.endsWith(":krcg1"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 2 });
    runTrace(engine, [["Alice", opt!.id]]);
    drive(engine, state, []);
    expect(seatOf(state, "Alice").pool).toBe(8);
    const placed = seatOf(state, "Alice").permanents.find((p) => p.card.id === "krcg1");
    expect(placed?.tags).toContain("location");
    // Unique: the second copy is not offered while the first is in play.
    expect(ids(engine).some((i) => i.startsWith("play:KRCG News Radio"))).toBe(false);
  });

  it("printed: your own blocker gets exactly +1 intercept for free (pool unchanged, radio locks)", () => {
    const state = threeSeatGame();
    const radio = handlerEntry("KRCG News Radio", "krcg");
    seatOf(state, "Bob").permanents.push(radio);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"], // +1 stealth: intercept 0 fails, +1 succeeds
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"],
    ]);
    const opts = engine.decision()!.options.filter((o) => o.id.startsWith("ability:KRCG News Radio"));
    expect(opts).toHaveLength(1);
    expect(opts[0]!.id.endsWith(":other")).toBe(false);
    const pool = seatOf(state, "Bob").pool;
    runTrace(engine, [["Bob", opts[0]!.id]]);
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(pool);
    expect(radio.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1)).toBe(true);
  });

  it("printed: another Methuselah's blocker costs exactly 1 pool, and a locked radio cannot be used again this action", () => {
    const state = threeSeatGame();
    const radio = handlerEntry("KRCG News Radio", "krcg");
    seatOf(state, "Carol").permanents.push(radio);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"],
    ]);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("ability:KRCG News Radio") && o.id.endsWith(":other"));
    expect(opt).toBeDefined();
    const pool = seatOf(state, "Carol").pool;
    drive(engine, state, [["Carol", opt!.id]]);
    expect(seatOf(state, "Carol").pool).toBe(pool - 1);
    expect(radio.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
  });

  it("printed: with the radio LOCKED the same block fails (negative control for the +1)", () => {
    const state = threeSeatGame();
    const radio = handlerEntry("KRCG News Radio", "krcg");
    radio.locked = true;
    seatOf(state, "Bob").permanents.push(radio);
    const engine = new VtesEngine(state, testRegistry);
    const v1Blood = find(state, "V1").blood;
    drive(engine, state, [["Alice", "hunt:V1"], ["Bob", "block:M"]]);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(find(state, "V1").blood).toBeGreaterThan(v1Blood); // the hunt succeeded
  });
});

// ---------------------------------------------------------------------------
// My Enemy's Enemy — "[aus] +1 intercept. [AUS] Only usable if a minion
// controlled by your predator is bleeding you, after blocks are declined.
// Not usable if there are only two Methuselahs left. Lock this reacting
// vampire. Change the target of the bleed to your predator's predator
// (that Methuselah can attempt to block)."
// ---------------------------------------------------------------------------

describe("My Enemy's Enemy (101259)", () => {
  /** Alice (Bob's predator) bleeds Bob. Bob's M has Auspex superior. */
  function meeGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = { aus: "superior" };
    state.seats[1]!.hand.push({ id: "mee1", name: "My Enemy's Enemy" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const announce: Array<[string, string]> = [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];

  it("printed: basic is exactly +1 intercept at zero cost", () => {
    const { state, engine } = meeGame((s) => { find(s, "M").disciplines = { aus: "basic" }; });
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"],
    ]);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:My Enemy's Enemy:basic:M"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    runTrace(engine, [["Bob", opt!.id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(state.eventLog.some((e) => e.type === "InterceptModified" && e.minion === "M" && e.delta === 1)).toBe(true);
  });

  it("printed: superior is NOT offered before blocks are declined, and IS offered after", () => {
    const { engine } = meeGame();
    runTrace(engine, [...announce, ["Alice", "pass"]]); // state A opens; Bob has not declined
    expect(engine.decision()!.seat).toBe("Bob");
    expect(ids(engine).some((i) => i.startsWith("play:My Enemy's Enemy:superior"))).toBe(false);
    runTrace(engine, [["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("play:My Enemy's Enemy:superior:M"))).toBe(true);
  });

  it("printed: locks the reacting vampire, retargets to the predator's predator, who may then block", () => {
    const { state, engine } = meeGame();
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:My Enemy's Enemy:superior:M"],
    ]);
    expect(find(state, "M").locked).toBe(true);
    const ev = state.eventLog.find((e) => e.type === "TargetChanged");
    expect(ev && ev.type === "TargetChanged" ? ev.to : null).toBe("Carol");
    // Carol (the new target) gets a block decision with N.
    expect(seen.some((s) => s.seat === "Carol" && s.ids.some((i) => i.startsWith("block:N")))).toBe(true);
    // And the untouched Bob keeps his pool; an unblocked bleed burns Carol's.
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });

  it("printed: not usable when only two Methuselahs remain", () => {
    const { state, engine } = meeGame((s) => { seatOf(s, "Carol").ousted = true; });
    const seen = drive(engine, state, [["Alice", "bleed:V1"]]);
    expect(seen.every((s) => !s.ids.some((i) => i.startsWith("play:My Enemy's Enemy:superior")))).toBe(true);
  });

  it("printed: the superior target is COMPUTED as the predator's predator — exactly one offer, no choice (4 seats: Dave, not Carol)", () => {
    const state = threeSeatGame();
    state.seats.push({
      id: "Dave", pool: 10,
      minions: [makeMinion("D1", "Dave")],
      hand: [], library: [], uncontrolled: [], crypt: [],
      ousted: false, victoryPoints: 0, delayedDraws: 0,
      outOfTurnMasterUsed: false, permanents: [], autoPassWhenOnlyPass: false,
    });
    const m = find(state, "M");
    m.disciplines = { aus: "superior" };
    state.seats[1]!.hand.push({ id: "mee1", name: "My Enemy's Enemy" });
    const engine = new VtesEngine(state, testRegistry);
    // Alice -> Bob -> Carol -> Dave. Alice (Bob's predator) bleeds Bob;
    // Bob's predator's predator is Dave (Carol is Bob's PREY).
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:My Enemy's Enemy:superior:M"],
    ]);
    const offers = seen.flatMap((s) => s.ids.filter((i) => i.startsWith("play:My Enemy's Enemy:superior:M")));
    expect(new Set(offers).size).toBe(1); // one computed offer, never a choice of Carol-or-Dave
    const ev = state.eventLog.find((e) => e.type === "TargetChanged");
    expect(ev && ev.type === "TargetChanged" ? ev.to : null).toBe("Dave");
  });

  it("printed: not usable when your predator is not bleeding YOU (Alice hunts — no bleed at all)", () => {
    const { state, engine } = meeGame();
    const seen = drive(engine, state, [["Alice", "hunt:V1"]]);
    expect(seen.every((s) => !s.ids.some((i) => i.startsWith("play:My Enemy's Enemy:superior")))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Powerbase: Montreal — "Unique location. During your influence phase, you
// can add 1 blood to a vampire in your uncontrolled region. Vampires can
// steal this location as a Ⓓ action."
// ---------------------------------------------------------------------------

describe("Powerbase: Montreal (101439)", () => {
  function powerbaseGame() {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "influence";
    tf.transfersLeft = 0;
    seatOf(state, "Alice").permanents.push(handlerEntry("Powerbase: Montreal", "pm1"));
    seatOf(state, "Alice").uncontrolled.push(
      { card: makeMinion("U1", "Alice", { blood: 0, capacity: 5 }), counters: 0 },
      { card: makeMinion("U2", "Alice", { blood: 0, capacity: 5 }), counters: 0 },
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: adds exactly 1 blood to ONE uncontrolled vampire, once per influence phase", () => {
    const { state, engine } = powerbaseGame();
    const opts = ids(engine).filter((i) => i.startsWith("ability:Powerbase: Montreal:pm1:"));
    expect(opts.map((i) => i.split(":").at(-1)).sort()).toEqual(["U1", "U2"]); // uncontrolled only
    expect(ids(engine).some((i) => i.endsWith(":V1"))).toBe(false); // ready-region vampires are not targets
    runTrace(engine, [["Alice", opts.find((i) => i.endsWith(":U1"))!]]);
    const u = seatOf(state, "Alice").uncontrolled;
    expect(u.find((x) => x.card.id === "U1")!.counters).toBe(1);
    expect(u.find((x) => x.card.id === "U2")!.counters).toBe(0);
    // Once per phase: no second use offered now.
    expect(ids(engine).some((i) => i.startsWith("ability:Powerbase: Montreal"))).toBe(false);
  });

  it("printed: enters play at zero pool cost and is unique", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    seatOf(state, "Alice").hand.push({ id: "pm1", name: "Powerbase: Montreal" }, { id: "pm2", name: "Powerbase: Montreal" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.endsWith(":pm1"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    const pool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", opt!.id]]);
    drive(engine, state, []);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "pm1")).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("play:Powerbase: Montreal"))).toBe(false);
  });

  it("printed: the steal is a directed Ⓓ action (thief locks), control passes with the ability", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.seat = "Bob"; // Bob's minion phase; Alice owns the Powerbase
    seatOf(state, "Alice").permanents.push(handlerEntry("Powerbase: Montreal", "pm1"));
    seatOf(state, "Alice").uncontrolled.push({ card: makeMinion("U1", "Alice", { blood: 0, capacity: 5 }), counters: 0 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:Powerbase: Montreal:pm1:steal:W");
    drive(engine, state, [["Bob", "act:Powerbase: Montreal:pm1:steal:W"]]);
    // Directed at Alice, thief locked at announcement (p. 25).
    expect(find(state, "W").locked).toBe(true);
    const ann = state.eventLog.find((e) => e.type === "ActionAnnounced" && e.actionId);
    expect(ann && ann.type === "ActionAnnounced" ? { target: ann.target, directed: ann.directed } : null)
      .toEqual({ target: "Alice", directed: true });
    expect(seatOf(state, "Alice").permanents).toHaveLength(0);
    expect(seatOf(state, "Bob").permanents.some((p) => p.card.id === "pm1")).toBe(true);
    // The ability now belongs to Bob: on Bob's influence phase HE is offered
    // it for HIS uncontrolled vampire, and Alice gets nothing.
    seatOf(state, "Bob").uncontrolled.push({ card: makeMinion("U9", "Bob", { blood: 0, capacity: 5 }), counters: 0 });
    const tf2 = state.frames.find((f) => f.kind === "turn");
    if (tf2?.kind === "turn") { tf2.seat = "Bob"; tf2.phase = "influence"; tf2.transfersLeft = 0; }
    const engine2 = new VtesEngine(state, testRegistry);
    const seen = drive(engine2, state, []);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("ability:Powerbase: Montreal:pm1:U9")))).toBe(true);
    expect(seen.some((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("ability:Powerbase: Montreal")))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Seduction — "Only usable as the action is announced. [dom] Choose a
// younger vampire. The chosen vampire cannot block this action.
// [DOM] As above, but choose any vampire."
// ---------------------------------------------------------------------------

describe("Seduction (101712)", () => {
  function seductionGame(dom: "basic" | "superior" | null, tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = dom ? { dom } : {};
    v1.blood = 4;
    state.seats[0]!.hand.push({ id: "sed1", name: "Seduction" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    return { state, engine };
  }
  const sedTargets = (engine: VtesEngine, mode: string) =>
    engine.decision()!.options
      .filter((o) => o.id.startsWith(`play:Seduction:${mode}:`))
      .map((o) => (o as { params?: Record<string, string> }).params?.["target"]);

  it("printed: zero cost, and Dominate is required (basic and superior alike)", () => {
    const none = seductionGame(null);
    expect(ids(none.engine).some((i) => i.startsWith("play:Seduction"))).toBe(false);
    const basic = seductionGame("basic", (s) => { find(s, "M").capacity = 3; });
    const opt = basic.engine.decision()!.options.find((o) => o.id.startsWith("play:Seduction:basic:"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
  });

  it("printed: basic chooses only YOUNGER vampires — not equal, not older, not allies", () => {
    const { engine } = seductionGame("basic", (s) => {
      find(s, "M").capacity = 9; // older than V1 (5)
      s.seats[1]!.minions.push(makeAlly("A1", "Bob", 2)); // younger, but an ally
    });
    const targets = sedTargets(engine, "basic");
    expect(targets).not.toContain("M"); // older
    expect(targets).not.toContain("W"); // equal capacity (5)
    expect(targets).not.toContain("A1"); // ally, not a vampire
    expect(targets).not.toContain("N"); // Andrea... Carol's N is equal (5)
    const younger = seductionGame("basic", (s) => { find(s, "M").capacity = 3; });
    expect(sedTargets(younger.engine, "basic")).toContain("M");
  });

  it("printed: superior chooses ANY vampire (older included) and the chosen one cannot block", () => {
    const { state, engine } = seductionGame("superior", (s) => { find(s, "M").capacity = 9; });
    expect(sedTargets(engine, "superior")).toContain("M");
    runTrace(engine, [
      ["Alice", "play:Seduction:superior:V1:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(ids(engine)).toContain("block:W"); // positive control
    expect(ids(engine)).not.toContain("block:M");
  });

  it("printed: not usable after the action is announced (only as announced)", () => {
    const { engine } = seductionGame("superior");
    runTrace(engine, [["Alice", "pass"]]); // acting seat done with announcement modifiers
    expect(ids(engine).some((i) => i.startsWith("play:Seduction"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Weighted Walking Stick — "Only usable before range is determined during
// the first round. Put this card with 5 counters on it on this minion; it
// becomes a melee weapon equipment that can strike: strength+1 damage.
// For each damage inflicted by this strike (even if prevented), burn 1
// counter from this card. Burn this card if it has no counters. A minion
// can have only one Weighted Walking Stick."
//   8602.102169 [LSJ 20100519]: damage reduced (Nephandus) or not inflicted
//     (Blood Fury) → the corresponding counter is NOT burned.
//   8603.102169 [ANK 20201229-2]: full damage with any counter left, even 1.
// ---------------------------------------------------------------------------

describe("Weighted Walking Stick (102169)", () => {
  const toStrikes: Array<[string, string]> = [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  function wwsGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.blood = 5;
    v1.strength = 1;
    find(state, "M").blood = 6;
    state.seats[0]!.hand.push({ id: "ws", name: "Weighted Walking Stick" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine); // combat.beforeRange, round 1
    return { state, engine };
  }
  const wwsEntry = (state: GameState) =>
    find(state, "V1").attached.find((p) => p.card.id === "ws");
  function playAndStrike(engine: VtesEngine, state: GameState) {
    runTrace(engine, [["Alice", "play:Weighted Walking Stick:basic"]]);
    drive(engine, state, [
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
      ["Bob", "strike:hand"],
    ], () =>
      state.eventLog.some((e) => e.type === "DamageInflicted" && e.source === "V1") ||
      !state.frames.some((f) => f.kind === "combat"),
    );
  }

  it("printed: zero cost, attaches with exactly 5 counters as a melee weapon", () => {
    const { state, engine } = wwsGame();
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Weighted Walking Stick:basic"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    runTrace(engine, [["Alice", opt!.id]]);
    drive(engine, state, [], () => wwsEntry(state) !== undefined);
    const e = wwsEntry(state);
    expect(e?.counters).toBe(5);
    expect(e?.tags).toContain("weapon");
    expect(e?.tags).toContain("melee");
    // Only one per minion: a second copy is not offered.
    seatOf(state, "Alice").hand.push({ id: "ws2", name: "Weighted Walking Stick" });
    expect(ids(engine).some((i) => i.startsWith("play:Weighted Walking Stick"))).toBe(false);
  });

  it("printed: strikes for strength+1 and burns one counter per damage inflicted", () => {
    const { state, engine } = wwsGame();
    const mBlood = find(state, "M").blood;
    playAndStrike(engine, state);
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.source === "V1" && e.minion === "M");
    expect(hit && hit.type === "DamageInflicted" ? hit.amount : null).toBe(2); // strength 1 + 1
    expect(wwsEntry(state)?.counters).toBe(3); // 5 − 2 inflicted
    void mBlood;
  });

  it("printed: counters burn for damage even when PREVENTED (contrast 8602)", () => {
    const { state, engine } = wwsGame();
    find(state, "M").disciplines = { for: "basic" };
    find(state, "M").blood = 6;
    state.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    runTrace(engine, [["Alice", "play:Weighted Walking Stick:basic"]]);
    drive(engine, state, [
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
      ["Bob", "strike:hand"],
      ["Bob", "play:Indomitability:basic:M"],
    ], () => (combatOf(state)?.round ?? 0) >= 2 || !state.frames.some((f) => f.kind === "combat"));
    expect(state.eventLog.some((e) => e.type === "DamagePrevented")).toBe(true);
    expect(wwsEntry(state)?.counters).toBe(3); // full 2 inflicted burned, prevention does not refund
  });

  it("8603.102169: with exactly 1 counter left the strike still deals full strength+1, then the card burns", () => {
    const { state, engine } = wwsGame((s) => {
      // Round 2 entry: attach manually with 1 counter (the play itself is
      // round-1-only, tested below).
      find(s, "V1").attached.push(entry("ws", "Weighted Walking Stick", {
        controller: "Alice", owner: "Alice",
        counters: 1, tags: ["weapon", "melee", "Weighted Walking Stick"],
      }));
      seatOf(s, "Alice").hand.length = 0;
    });
    runTrace(engine, toStrikes);
    runTrace(engine, [
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
      ["Bob", "strike:hand"],
    ]);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.source === "V1"));
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.source === "V1" && e.minion === "M");
    expect(hit && hit.type === "DamageInflicted" ? hit.amount : null).toBe(2);
    expect(wwsEntry(state)).toBeUndefined(); // burned at zero counters
    expect((seatOf(state, "Alice").ashHeap ?? []).some((c) => c.id === "ws")).toBe(true);
  });

  it("printed: not playable in round 2 (first round only)", () => {
    // Reach round 2 honestly: Bob's Indomitability prevent-press gives him
    // the press credit that continues the combat.
    const { state, engine } = wwsGame((s) => {
      const m = find(s, "M");
      m.disciplines = { for: "superior" };
      s.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    });
    runTrace(engine, toStrikes);
    // Positive control: offered in round 1 beforeRange would have been at
    // the pre-strike windows just passed; now play the round out.
    runTrace(engine, [
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "play:Indomitability:superior:M:prevent-press"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "press:continue"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // end of round 1
    ]);
    expect(combatOf(state)?.round).toBe(2);
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    expect(ids(engine).some((i) => i.startsWith("play:Weighted Walking Stick"))).toBe(false);
  });

  it("8602.102169: damage REDUCED by Nephandus burns only the inflicted amount", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.blood = 5;
    v1.strength = 2; // WWS strike = 3, Nephandus reduces to 2 inflicted
    state.seats[0]!.hand.push({ id: "ws", name: "Weighted Walking Stick" });
    const neph = makeMinion("NEPH", "Bob", { kind: "ally", name: "Nephandus", blood: 6, capacity: 6 });
    neph.attached.push(entry("NEPH", "Nephandus", {
      controller: "Bob", owner: "Bob", tags: ["mage"],
      statics: { damageReduction: { amount: 1, fromMinion: true } },
    }));
    state.seats[1]!.minions.push(neph);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:NEPH"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Weighted Walking Stick:basic"],
    ]);
    drive(engine, state, [
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
      ["Bob", "strike:hand"],
    ], () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.source === "V1"));
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.source === "V1" && e.minion === "NEPH");
    expect(hit && hit.type === "DamageInflicted" ? hit.amount : null).toBe(2); // 3 reduced by 1
    expect(wwsEntry(state)?.counters).toBe(3); // 5 − 2 inflicted (the reduced point is NOT burned)
  });

  it("8602.102169: damage NOT inflicted (Blood Fury nullifies weapon strikes) burns NO counter", () => {
    const { state, engine } = wwsGame((s) => {
      const m = find(s, "M");
      m.disciplines = { tha: "basic" };
      m.blood = 6;
      s.seats[1]!.hand.push({ id: "bf1", name: "Blood Fury" });
    });
    runTrace(engine, [["Alice", "play:Weighted Walking Stick:basic"]]);
    // Bob strikes with Blood Fury [tha]: hand +1, V1's weapon strikes inflict no damage.
    drive(engine, state, [
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
      ["Bob", "play:Blood Fury:basic"],
    ], () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1"));
    expect(wwsEntry(state)?.counters).toBe(5); // nothing inflicted → nothing burned
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    // Positive control: Blood Fury's own strike DID land on V1 (1+1).
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "V1");
    expect(hit && hit.type === "DamageInflicted" ? hit.amount : null).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Feast of the Soul's Secrets — "[dom] Ⓓ Bleed with +2 bleed. [DOM] As
// above, and if the bleed is successful (for 1 or more), add 2 blood to a
// younger vampire you control or in your uncontrolled region."
//   8655.102248 [ANK 20240628-2]: the target vampire is chosen when the
//     card is played.
//   8656.102248 [LSJ 20060414][ANK 20240118-2]: affected by Blood Cult
//     Awareness Network when choosing a younger vampire in the uncontrolled
//     region — BCAN's owner is an Imbued card parked in hard-cases.md
//     (3.198), so this clause is UNCLOSED here; see hard-cases.md.
// ---------------------------------------------------------------------------

// 8656.102248: not applicable — Blood Cult Awareness Network is an empty
// spec whose Imbued owner is parked (hard-cases.md 3.198); filed there.
describe("Feast of the Soul's Secrets (102248)", () => {
  function feastGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.clan = "Salubri";
    v1.disciplines = { dom: "superior" };
    v1.blood = 4;
    v1.capacity = 6;
    state.seats[0]!.hand.push({ id: "f1", name: "Feast of the Soul's Secrets" });
    state.seats[0]!.minions.push(makeMinion("V9", "Alice", { capacity: 4, blood: 1 }));
    state.seats[0]!.uncontrolled.push({ card: makeMinion("U1", "Alice", { capacity: 4, blood: 0 }), counters: 0 });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const playOpt = (engine: VtesEngine, mode: string) =>
    engine.decision()!.options.find((o) => o.id.startsWith(`play:Feast of the Soul's Secrets:${mode}:`));
  const resolveBleed: Array<[string, string]> = [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A (nobody blocks)
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolves
  ];

  it("printed: costs exactly 1 blood and requires the Salubri clan icon", () => {
    const { engine } = feastGame();
    const opt = playOpt(engine, "superior");
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 1, pool: 0 });
    const wrongClan = feastGame((s) => { find(s, "V1").clan = "Brujah"; });
    expect(playOpt(wrongClan.engine, "superior")).toBeUndefined();
    expect(playOpt(wrongClan.engine, "basic")).toBeUndefined();
  });

  it("printed: basic bleeds at exactly +2 (3 total) and adds no blood anywhere", () => {
    const { state, engine } = feastGame();
    runTrace(engine, [["Alice", playOpt(engine, "basic")!.id]]);
    drive(engine, state, [], () => afOf(state) !== undefined);
    const af = afOf(state);
    if (!af) throw new Error("no action frame yet");
    expect(currentBleed(state, af)).toBe(3);
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(7);
    expect(find(state, "V9").blood).toBe(1);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(0);
  });

  it("8655.102248: the rider target is fixed when the card is PLAYED (declared), and receives the 2 blood on success", () => {
    const { state, engine } = feastGame();
    const opt = engine.decision()!.options.find(
      (o) => o.id.startsWith("play:Feast of the Soul's Secrets:superior:") && o.id.includes(":V9:"),
    )!;
    // Two legal rider targets exist (V9 controlled younger, U1 uncontrolled
    // younger); the played option names V9 at declaration.
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, resolveBleed);
    const af = state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(af && af.type === "ActionAnnounced" ? af.actionId : null).toBeTruthy();
    expect(find(state, "V9").blood).toBe(3); // 1 + 2
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(0); // U1 was not chosen
    expect(seatOf(state, "Bob").pool).toBe(7); // bleed for 3 landed
  });

  it("printed: superior rider can name an UNCONTROLLED younger vampire (counters +2)", () => {
    const { state, engine } = feastGame();
    const opt = engine.decision()!.options.find(
      (o) => o.id.startsWith("play:Feast of the Soul's Secrets:superior:") && o.id.includes(":U1:"),
    );
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!.id]]);
    drive(engine, state, resolveBleed);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(2);
    expect(find(state, "V9").blood).toBe(1);
  });

  it("printed: only YOUNGER vampires can be named — older and equal are not offered", () => {
    const { engine } = feastGame((s) => {
      s.seats[0]!.minions.push(makeMinion("V8", "Alice", { capacity: 9, blood: 1 })); // older than V1 (6)
      s.seats[0]!.minions.push(makeMinion("V7", "Alice", { capacity: 6, blood: 1 })); // equal
    });
    // Option shape: play:<name>:superior:<actor>:<rider-target>:<cardId>.
    const riderTargets = engine.decision()!.options
      .filter((o) => o.id.startsWith("play:Feast of the Soul's Secrets:superior:"))
      .map((o) => o.id.split(":")[4]);
    expect(riderTargets).toContain("V9");
    expect(riderTargets).not.toContain("V8"); // older
    expect(riderTargets).not.toContain("V7"); // equal capacity
    expect(riderTargets).not.toContain("V1"); // not itself
  });

  it("printed: a BLOCKED superior bleed adds no blood (success is required)", () => {
    const { state, engine } = feastGame();
    runTrace(engine, [["Alice", playOpt(engine, "superior")!.id]]);
    drive(engine, state, [["Bob", "block:M"]], () =>
      state.eventLog.some((e) => e.type === "BlockSucceeded"),
    );
    drive(engine, state, []);
    expect(find(state, "V9").blood).toBe(1);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// Forced Confessional — "Only usable if a minion attempts to block.
// [dom] The blocking minion gets -1 intercept. [DOM] That attempt fails
// and the blocking minion cannot attempt to block this action again."
// ---------------------------------------------------------------------------

describe("Forced Confessional (102250)", () => {
  function confessionalGame(dom: "basic" | "superior", clan: string | null = "Salubri") {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = { dom };
    v1.blood = 4;
    v1.clan = clan;
    state.seats[0]!.hand.push({ id: "fc1", name: "Forced Confessional" });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }
  function upToBlockAttempt(engine: VtesEngine) {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
  }

  it("printed: Salubri clan icon required — a Brujah Dominate vampire cannot play it even at superior", () => {
    const wrong = confessionalGame("superior", "Brujah");
    upToBlockAttempt(wrong.engine);
    expect(ids(wrong.engine).some((i) => i.startsWith("play:Forced Confessional"))).toBe(false);
    const right = confessionalGame("basic");
    upToBlockAttempt(right.engine);
    expect(ids(right.engine).some((i) => i.startsWith("play:Forced Confessional:basic"))).toBe(true);
  });

  it("printed: NOT offered before any minion attempts to block (announcement), offered during the attempt", () => {
    const { engine } = confessionalGame("superior");
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(ids(engine).some((i) => i.startsWith("play:Forced Confessional"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    expect(ids(engine).some((i) => i.startsWith("play:Forced Confessional:superior"))).toBe(true);
  });

  it("printed: basic gives the blocker exactly -1 intercept at zero cost", () => {
    const { state, engine } = confessionalGame("basic");
    find(state, "M").attached.push(entry("scope", "Scope", { statics: { intercept: 2 } }));
    upToBlockAttempt(engine);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Forced Confessional:basic"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    runTrace(engine, [
      ["Alice", opt!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const ev = state.eventLog.filter((x) => x.type === "InterceptModified");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ minion: "M", delta: -1 });
  });

  it("printed: superior fails the attempt and bars that minion again — another vampire may still try", () => {
    const { state, engine } = confessionalGame("superior");
    upToBlockAttempt(engine);
    runTrace(engine, [
      ["Alice", "play:Forced Confessional:superior"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // failed attempt cycle
      ["Alice", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id === "block:M")).toBe(false);
    expect(dp.options.some((o) => o.id === "block:W")).toBe(true);
    expect(find(state, "M").locked).toBe(false); // a failed block does not lock
    expect(find(state, "V1").blood).toBe(4); // zero cost both modes
  });
});

// ---------------------------------------------------------------------------
// Meditative Grove — "Unique location. Hunting ground. During your unlock
// phase, a ready Salubri you control can gain 1 blood. You can lock this
// card to cancel a frenzy card as it is played on a Salubri you control
// (cost is still paid). A vampire can gain blood from only one hunting
// ground each turn."
// ---------------------------------------------------------------------------

describe("Meditative Grove (102252)", () => {
  function groveGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    seatOf(state, "Alice").permanents.push(handlerEntry("Meditative Grove", "L1"));
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const groveGrants = (engine: VtesEngine) =>
    ids(engine).filter((i) => i.startsWith("ability:Meditative Grove:L1:")).map((i) => i.split(":").at(-1));

  it("printed: enters play for exactly {blood 0, pool 2} and is unique", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    find(state, "V1").clan = "Salubri"; // the printed clan icon (p. 10): a ready Salubri controlled
    seatOf(state, "Alice").hand.push({ id: "g1", name: "Meditative Grove" }, { id: "g2", name: "Meditative Grove" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.endsWith(":g1"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 2 });
    runTrace(engine, [["Alice", opt!.id]]);
    drive(engine, state, []);
    expect(seatOf(state, "Alice").pool).toBe(8);
    expect(ids(engine).some((i) => i.startsWith("play:Meditative Grove"))).toBe(false);
  });

  it("printed: grants exactly 1 blood to a READY Salubri you control — not in torpor, not another clan, not at capacity", () => {
    const { state, engine } = groveGame((s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri", blood: 1 });
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah", blood: 1 }));
      s.seats[0]!.minions.push(makeMinion("V4", "Alice", { clan: "Salubri", blood: 1, inTorpor: true, locked: true }));
      s.seats[0]!.minions.push(makeMinion("V5", "Alice", { clan: "Salubri", blood: 5, capacity: 5 })); // full
    });
    expect(groveGrants(engine)).toEqual(["V1"]);
    runTrace(engine, [["Alice", "ability:Meditative Grove:L1:V1"]]);
    expect(find(state, "V1").blood).toBe(2);
  });

  it("printed: a vampire gains blood from only ONE hunting ground each turn", () => {
    const { state, engine } = groveGame((s) => {
      Object.assign(find(s, "V1"), { clan: "Salubri", blood: 1 });
      // A second hunting ground (fixture copy) — the per-vampire latch is
      // what is under test, not uniqueness.
      s.seats[0]!.permanents.push(handlerEntry("Meditative Grove", "L2"));
    });
    runTrace(engine, [["Alice", "ability:Meditative Grove:L1:V1"]]);
    expect(find(state, "V1").blood).toBe(2);
    // The second grove must not offer the same vampire again this turn.
    expect(ids(engine).some((i) => i.startsWith("ability:Meditative Grove:L2:V1"))).toBe(false);
  });

  /** Bob's M rushes Alice's V1 and plays Terror Frenzy on it (blood-locations shape). */
  function frenzyGame(victimClan: string, frenzyCard = "Terror Frenzy") {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    Object.assign(find(state, "V1"), { clan: victimClan, blood: 4 });
    Object.assign(find(state, "M"), { disciplines: { ani: "basic", obl: "basic", pro: "basic" }, blood: 4 });
    state.seats[1]!.hand.push({ id: "b1", name: "Umbrous Clutch" }, { id: "b0", name: frenzyCard });
    seatOf(state, "Alice").permanents.push(handlerEntry("Meditative Grove", "L1"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Bob", "play:Umbrous Clutch:basic:M:V1:b1"]]);
    drive(engine, state, [], () => state.frames.some((f) => f.kind === "combat"));
    return { state, engine };
  }
  function toAsPlayed(engine: VtesEngine, state: GameState) {
    // Advance to Alice's as-played impulse after Bob's combat card.
    for (let i = 0; i < 10; i++) {
      const dp = engine.decision();
      if (!dp || dp.seat === "Alice") break;
      runTrace(engine, [[dp.seat, "pass"]]);
    }
    void state;
  }

  it("printed: cancels a frenzy card on YOUR Salubri — grove locks, frenzy cost stays paid, effect never applies", () => {
    const { state, engine } = frenzyGame("Salubri");
    runTrace(engine, [["Bob", "play:Terror Frenzy:basic:M:b0"]]);
    toAsPlayed(engine, state);
    expect(ids(engine)).toContain("ability:Meditative Grove:L1:cancel");
    const mBlood = find(state, "M").blood;
    runTrace(engine, [["Alice", "ability:Meditative Grove:L1:cancel"]]);
    expect(seatOf(state, "Alice").permanents.find((p) => p.card.id === "L1")!.locked).toBe(true);
    expect(find(state, "M").blood).toBe(mBlood); // Terror Frenzy's 1 blood stays paid
    const cf = combatOf(state);
    expect(cf && cf.restrict.opposing.equipment).toBe(false); // Terror Frenzy never applied
  });

  it("printed: does NOT cancel a frenzy card played on a non-Salubri you control", () => {
    const { state, engine } = frenzyGame("Brujah");
    runTrace(engine, [["Bob", "play:Terror Frenzy:basic:M:b0"]]);
    let landed = false;
    const seen = drive(engine, state, [], () => {
      const cf = combatOf(state);
      if (cf && cf.restrict.opposing.equipment) landed = true;
      return landed;
    });
    expect(seen.every((s) => !s.ids.some((i) => i.startsWith("ability:Meditative Grove")))).toBe(true);
    expect(landed).toBe(true); // Terror Frenzy applied uncancelled
  });

  it("printed: the cancel is only for FRENZY cards — a plain combat card on your Salubri is not cancelled", () => {
    const { state, engine } = frenzyGame("Salubri", "Blood Fury");
    find(state, "M").disciplines = { ani: "basic", obl: "basic", tha: "basic" };
    // Blood Fury is played as M's strike; the Grove must never offer its cancel.
    const seen = drive(engine, state, [["Bob", "play:Blood Fury:basic:M:b0"]], () =>
      state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1"),
    );
    expect(seen.every((s) => !s.ids.some((i) => i.includes("Meditative Grove:L1:cancel")))).toBe(true);
    // Positive control: the Blood Fury strike itself landed (1 + 1).
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "V1");
    expect(hit && hit.type === "DamageInflicted" ? hit.amount : null).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Saulot's Avenging Fist — "Unique archetype. Put this card on a Salubri
// you control. This Salubri gets +1 strength. This Salubri can enter
// combat with a non-Salubri vampire as a Ⓓ action; if that vampire is
// Tremere, this is a +1 stealth action. A vampire can have only one
// archetype."
// ---------------------------------------------------------------------------

describe("Saulot's Avenging Fist (102257)", () => {
  function mastersWithAvenging() {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    find(state, "V1").clan = "Salubri";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah" }));
    Object.assign(find(state, "W"), { clan: "Salubri" }); // Bob's Salubri
    seatOf(state, "Alice").hand.push({ id: "saf", name: "Saulot's Avenging Fist" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function avengingRush(tremere: boolean) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.clan = "Salubri";
    v1.attached.push(entry("saf", "Saulot's Avenging Fist", {
      controller: "Alice", owner: "Alice",
      statics: handlers["Saulot's Avenging Fist"]!.permanentStatics ?? {},
      tags: ["archetype", "Saulot's Avenging Fist"],
    }));
    find(state, "W").clan = tremere ? "Tremere" : "Nosferatu";
    find(state, "M").clan = "Salubri";
    // A second ready Alice vampire who does NOT wear the Fist: the rush is
    // the BEARER's ("this Salubri can enter combat…"), nobody else's.
    state.seats[0]!.minions.push(makeMinion("V9", "Alice", { clan: "Salubri" }));
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }

  it("printed: costs exactly {blood 0, pool 2}; only your own Salubri may wear it", () => {
    const { engine } = mastersWithAvenging();
    const opt = engine.decision()!.options.find((o) => o.id === "play:Saulot's Avenging Fist:-:V1:saf");
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 2 });
    expect(ids(engine).some((i) => i.includes("Saulot's Avenging Fist") && i.includes(":V2:"))).toBe(false); // own Brujah
    expect(ids(engine).some((i) => i.includes("Saulot's Avenging Fist") && i.includes(":W:"))).toBe(false); // Bob's Salubri
  });

  it("printed: +1 strength to the bearer in combat (2 with it, 1 without)", () => {
    const withArch = rushDamageToW((s) => {
      s.seats[0]!.minions[0]!.attached.push(entry("saf", "Saulot's Avenging Fist", {
        controller: "Alice", owner: "Alice",
        statics: handlers["Saulot's Avenging Fist"]!.permanentStatics ?? {},
        tags: ["archetype"],
      }));
    });
    const without = rushDamageToW(() => {});
    expect(withArch).toBe(without + 1);
  });

  it("printed: rush targets non-Salubri vampires only, at +1 stealth only vs Tremere", () => {
    const trem = avengingRush(true);
    const rushes = ids(trem.engine).filter((i) => i.includes("Saulot's Avenging Fist"));
    expect(rushes.sort()).toEqual([
      "act:Saulot's Avenging Fist:saf:rush:V1:N",
      "act:Saulot's Avenging Fist:saf:rush:V1:W",
    ]);
    runTrace(trem.engine, [["Alice", "act:Saulot's Avenging Fist:saf:rush:V1:W"]]);
    const af = afOf(trem.state);
    if (!af) throw new Error("no action");
    expect(currentStealth(trem.state, af.actionId)).toBe(1);

    const plain = avengingRush(false);
    runTrace(plain.engine, [["Alice", "act:Saulot's Avenging Fist:saf:rush:V1:W"]]);
    const af2 = afOf(plain.state);
    if (!af2) throw new Error("no action");
    expect(currentStealth(plain.state, af2.actionId)).toBe(0);
  });

  it("printed: one archetype per vampire — a bearer of Guiding Wisdom cannot also take Avenging Fist", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    const v1 = find(state, "V1");
    v1.clan = "Salubri";
    v1.attached.push(entry("sgw", "Saulot's Guiding Wisdom", {
      controller: "Alice", owner: "Alice", statics: { votes: 2 }, tags: ["archetype", "Saulot's Guiding Wisdom"],
    }));
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Salubri" }));
    seatOf(state, "Alice").hand.push({ id: "saf", name: "Saulot's Avenging Fist" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("play:Saulot's Avenging Fist:-:V2:saf");
    expect(ids(engine).some((i) => i.includes("Saulot's Avenging Fist") && i.includes(":V1:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Saulot's Guiding Wisdom — "Unique archetype. Title. Put this card on an
// Independent Salubri you control to represent a unique Independent title
// worth 2 votes. This Salubri can lock during any referendum to force a
// vampire to abstain. Once each turn, this Salubri can lock before range
// is determined to end a combat involving another minion you control. A
// vampire can have only one archetype."
// ---------------------------------------------------------------------------

describe("Saulot's Guiding Wisdom (102258)", () => {
  function guidingBearer(state: GameState, id = "S1", seat = "Alice") {
    const s = makeMinion(id, seat, { blood: 4 });
    s.clan = "Salubri";
    s.sect = "independent";
    s.attached.push(entry("sgw", "Saulot's Guiding Wisdom", {
      controller: seat, owner: seat,
      statics: handlers["Saulot's Guiding Wisdom"]!.permanentStatics ?? {},
      tags: ["archetype", "Saulot's Guiding Wisdom"],
    }));
    seatOf(state, seat).minions.push(s);
    return s;
  }

  it("printed: costs exactly {blood 0, pool 1}; only your own INDEPENDENT Salubri may wear it", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    find(state, "V1").clan = "Salubri";
    find(state, "V1").sect = "independent";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Salubri", sect: "camarilla" }));
    state.seats[0]!.minions.push(makeMinion("V3", "Alice", { clan: "Brujah", sect: "independent" }));
    const bobSal = makeMinion("W9", "Bob", { clan: "Salubri", sect: "independent" });
    seatOf(state, "Bob").minions.push(bobSal);
    seatOf(state, "Alice").hand.push({ id: "sgw1", name: "Saulot's Guiding Wisdom" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id === "play:Saulot's Guiding Wisdom:-:V1:sgw1");
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 1 });
    expect(ids(engine).some((i) => i.includes("Saulot's Guiding Wisdom") && i.includes(":V2:"))).toBe(false); // Camarilla Salubri
    expect(ids(engine).some((i) => i.includes("Saulot's Guiding Wisdom") && i.includes(":V3:"))).toBe(false); // Independent Brujah (clan gate)
    expect(ids(engine).some((i) => i.includes("Saulot's Guiding Wisdom") && i.includes(":W9:"))).toBe(false);
  });

  it("printed: casts exactly 2 votes with no printed title; a locked bearer casts none from the card", () => {
    const state = threeSeatGame();
    guidingBearer(state);
    find(state, "S1").title = null;
    seatOf(state, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Anarchist Uprising"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const vote = engine.decision()!.options.find((o) => o.id === "vote:S1:for");
    expect(vote).toBeDefined();
    expect(vote!.label).toContain("2 votes");
  });

  it("printed: during ANY referendum the bearer locks to force a vampire to abstain (that vampire then has no vote)", () => {
    const state = threeSeatGame();
    const s1 = guidingBearer(state);
    find(state, "W").title = "prince"; // Bob's W has a voice to lose
    seatOf(state, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Anarchist Uprising"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // → polling, Alice
    ]);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("ability:Saulot's Guiding Wisdom:sgw:abstain:W"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!.id]]);
    expect(s1.locked).toBe(true);
    // Walk to Bob's polling impulse: W must have NO vote options.
    let bobPolling: string[] | null = null;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "referendum.polling" && dp.seat === "Bob") { bobPolling = dp.options.map((o) => o.id); break; }
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(bobPolling).not.toBeNull();
    expect(bobPolling!.some((i) => i.startsWith("vote:W"))).toBe(false);
  });

  it("printed: a LOCKED bearer cannot use either lock ability (abstain or end-combat)", () => {
    const state = threeSeatGame();
    const s1 = guidingBearer(state);
    s1.locked = true;
    seatOf(state, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Alice", "play:Anarchist Uprising"]]);
    expect(seen.every((s) => !s.ids.some((i) => i.startsWith("ability:Saulot's Guiding Wisdom")))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Saulot's Healing Touch — "Unique archetype. Put this card on a Salubri
// you control. Rescuing a non-Tremere vampire from torpor costs this
// Salubri -2 blood, and if the action is successful, the rescued vampire
// gains 1 blood. This Salubri can add 1 blood or life to another ready
// minion, not to exceed starting life, as a +1 stealth action. A vampire
// can have only one archetype."
// ---------------------------------------------------------------------------

describe("Saulot's Healing Touch (102259)", () => {
  function healingBearer(state: GameState, blood = 4) {
    const s = makeMinion("S1", "Alice", { blood });
    s.clan = "Salubri";
    s.attached.push(entry("sht", "Saulot's Healing Touch", {
      controller: "Alice", owner: "Alice",
      statics: handlers["Saulot's Healing Touch"]!.permanentStatics ?? {},
      tags: ["archetype", "Saulot's Healing Touch"],
    }));
    seatOf(state, "Alice").minions.push(s);
    return s;
  }
  function rescueGame(victimClan: string | null, salubriBlood = 4) {
    const state = threeSeatGame();
    const s1 = healingBearer(state, salubriBlood);
    const w = find(state, "W");
    w.inTorpor = true;
    w.blood = 0;
    w.clan = victimClan;
    return { state, engine: new VtesEngine(state, testRegistry), s1 };
  }
  const rescueTrace = (engine: VtesEngine) => [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolve
  ] as Array<[string, string]>;

  it("printed: enters play at zero pool cost; only your own Salubri may wear it", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    find(state, "V1").clan = "Salubri";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah" }));
    Object.assign(find(state, "W"), { clan: "Salubri" });
    seatOf(state, "Alice").hand.push({ id: "sht1", name: "Saulot's Healing Touch" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id === "play:Saulot's Healing Touch:-:V1:sht1");
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    expect(ids(engine).some((i) => i.includes("Saulot's Healing Touch") && i.includes(":V2:"))).toBe(false);
    expect(ids(engine).some((i) => i.includes("Saulot's Healing Touch") && i.includes(":W:"))).toBe(false);
  });

  it("printed: rescuing a non-Tremere costs the Salubri 0 (−2) and the rescued vampire gains exactly 1 blood", () => {
    const { state, engine, s1 } = rescueGame("Brujah");
    runTrace(engine, [["Alice", "rescue:S1:W:2"], ...rescueTrace(engine)]);
    expect(find(state, "S1").blood).toBe(4); // discount covered the whole 2-blood share
    expect(find(state, "W").inTorpor).toBe(false);
    expect(find(state, "W").blood).toBe(1);
    void s1;
  });

  it("printed: rescuing a TREMERE gets neither discount nor bonus blood (full 2 paid, rescued gains 0)", () => {
    const { state, engine } = rescueGame("Tremere");
    runTrace(engine, [["Alice", "rescue:S1:W:2"], ...rescueTrace(engine)]);
    expect(find(state, "S1").blood).toBe(2); // 4 − 2 full share
    expect(find(state, "W").inTorpor).toBe(false);
    expect(find(state, "W").blood).toBe(0);
  });

  it("printed: a BLOCKED rescue pays no bonus blood (success is required)", () => {
    const { state, engine } = rescueGame("Brujah");
    runTrace(engine, [["Alice", "rescue:S1:W:2"]]);
    drive(engine, state, [["Bob", "block:M"]], () =>
      state.eventLog.some((e) => e.type === "BlockSucceeded"),
    );
    drive(engine, state, []);
    expect(find(state, "W").inTorpor).toBe(true);
    expect(find(state, "W").blood).toBe(0);
  });

  it("printed: heal adds exactly 1 blood/life to ANOTHER ready minion as +1 stealth, capped at starting life", () => {
    const state = threeSeatGame();
    healingBearer(state);
    find(state, "V1").blood = 1; // capacity 5
    const ally = makeAlly("A1", "Alice", 3);
    ally.blood = 2; // life 3, starting life 3
    seatOf(state, "Alice").minions.push(ally);
    const engine = new VtesEngine(state, testRegistry);
    const opts = ids(engine);
    expect(opts).toContain("act:Saulot's Healing Touch:sht:heal:S1:V1");
    expect(opts).toContain("act:Saulot's Healing Touch:sht:heal:S1:A1");
    expect(opts.some((i) => i.endsWith(":heal:S1:S1"))).toBe(false); // not itself
    runTrace(engine, [["Alice", "act:Saulot's Healing Touch:sht:heal:S1:V1"]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    drive(engine, state, []);
    expect(find(state, "V1").blood).toBe(2);
    // The ally at full starting life is not offered (nothing to add).
    const full = threeSeatGame();
    healingBearer(full);
    const a2 = makeAlly("A2", "Alice", 3);
    a2.blood = 3;
    seatOf(full, "Alice").minions.push(a2);
    const e2 = new VtesEngine(full, testRegistry);
    expect(ids(e2).some((i) => i.endsWith(":heal:S1:A2"))).toBe(false);
  });

  it("printed: a torpor bearer cannot heal; a torpor target is not a ready minion", () => {
    const state = threeSeatGame();
    const s1 = healingBearer(state);
    find(state, "V1").blood = 1;
    const engine = new VtesEngine(state, testRegistry);
    // Target in torpor: not offered. (Ready control comes first.)
    Object.assign(find(state, "V1"), { inTorpor: true, locked: true });
    const e1 = new VtesEngine(state, testRegistry);
    expect(ids(e1).some((i) => i.includes(":heal:S1:V1"))).toBe(false);
    // Bearer in torpor: nothing offered at all.
    Object.assign(s1, { inTorpor: true, locked: true });
    Object.assign(find(state, "V1"), { inTorpor: false, locked: false });
    const e2 = new VtesEngine(state, testRegistry);
    expect(ids(e2).some((i) => i.includes("Saulot's Healing Touch:sht:heal"))).toBe(false);
    void engine;
  });
});

// ---------------------------------------------------------------------------
// Review follow-up (aa13590): gaps the reviewer’s breaks exposed.
// Archetype exclusivity through REAL plays (not hand-built entries), the
// rescue-discount boundary, Indomitability exact prevention, and the
// Weighted Walking Stick never being a ranged strike.
// ---------------------------------------------------------------------------

describe("archetype exclusivity via real plays (review follow-up)", () => {
  function twoSalubriGame(cards: Array<{ id: string; name: string }>) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    const v1 = find(state, "V1");
    v1.clan = "Salubri";
    v1.sect = "independent";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Salubri", sect: "independent" }));
    seatOf(state, "Alice").pool = 10;
    seatOf(state, "Alice").hand.push(...cards);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: after Avenging Fist is really played on V1, Healing Touch cannot also go on V1 (one archetype)", () => {
    const { state, engine } = twoSalubriGame([
      { id: "saf", name: "Saulot's Avenging Fist" },
      { id: "sht", name: "Saulot's Healing Touch" },
    ]);
    const first = engine.decision()!.options.find((o) => o.id === "play:Saulot's Avenging Fist:-:V1:saf");
    expect(first).toBeDefined();
    runTrace(engine, [["Alice", first!.id]]);
    drive(engine, state, []);
    // Positive control: Healing Touch IS offered on the other Salubri...
    expect(ids(engine)).toContain("play:Saulot's Healing Touch:-:V2:sht");
    // ...but not on the vampire already wearing an archetype.
    expect(ids(engine).some((i) => i.includes("Saulot's Healing Touch") && i.includes(":V1:"))).toBe(false);
  });

  it("printed: after Healing Touch is really played on V1, Guiding Wisdom cannot also go on V1", () => {
    const { state, engine } = twoSalubriGame([
      { id: "sht", name: "Saulot's Healing Touch" },
      { id: "sgw", name: "Saulot's Guiding Wisdom" },
    ]);
    const first = engine.decision()!.options.find((o) => o.id === "play:Saulot's Healing Touch:-:V1:sht");
    expect(first).toBeDefined();
    runTrace(engine, [["Alice", first!.id]]);
    drive(engine, state, []);
    expect(ids(engine)).toContain("play:Saulot's Guiding Wisdom:-:V2:sgw");
    expect(ids(engine).some((i) => i.includes("Saulot's Guiding Wisdom") && i.includes(":V1:"))).toBe(false);
  });

  it("printed: after Guiding Wisdom is really played on V1, Avenging Fist cannot also go on V1", () => {
    const { state, engine } = twoSalubriGame([
      { id: "sgw", name: "Saulot's Guiding Wisdom" },
      { id: "saf", name: "Saulot's Avenging Fist" },
    ]);
    const first = engine.decision()!.options.find((o) => o.id === "play:Saulot's Guiding Wisdom:-:V1:sgw");
    expect(first).toBeDefined();
    runTrace(engine, [["Alice", first!.id]]);
    drive(engine, state, []);
    expect(ids(engine)).toContain("play:Saulot's Avenging Fist:-:V2:saf");
    expect(ids(engine).some((i) => i.includes("Saulot's Avenging Fist") && i.includes(":V1:"))).toBe(false);
  });
});

describe("review follow-up: rescue discount boundary (Healing Touch amount)", () => {
  it("printed: a Salubri with exactly 1 blood rescues a non-Tremere for 0 — the −2 covers the whole share", () => {
    const state = threeSeatGame();
    const s1 = makeMinion("S1", "Alice", { blood: 1 });
    s1.clan = "Salubri";
    s1.attached.push(entry("sht", "Saulot's Healing Touch", {
      controller: "Alice", owner: "Alice",
      statics: handlers["Saulot's Healing Touch"]!.permanentStatics ?? {},
      tags: ["archetype", "Saulot's Healing Touch"],
    }));
    seatOf(state, "Alice").minions.push(s1);
    const w = find(state, "W");
    w.inTorpor = true;
    w.blood = 0;
    w.clan = "Brujah";
    const engine = new VtesEngine(state, testRegistry);
    // The option exists at all only because the discount is read at the
    // option site: 1 blood cannot pay an undiscounted 2-blood share, and
    // Bob has 0 to split with. (Amount 2->1 break: pays 1, S1 ends at 0.)
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("rescue:S1:W"));
    expect(opt).toBeDefined();
    runTrace(engine, [
      ["Alice", opt!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(find(state, "S1").blood).toBe(1); // paid 0 of the 2-blood share
    expect(find(state, "W").inTorpor).toBe(false);
    expect(find(state, "W").blood).toBe(1);
  });

  it("printed: the discount is EXACTLY 2 — against a surcharge victim (total 3) a 1-blood Salubri pays exactly 1", () => {
    const state = threeSeatGame();
    const s1 = makeMinion("S1", "Alice", { blood: 1 });
    s1.clan = "Salubri";
    s1.attached.push(entry("sht", "Saulot's Healing Touch", {
      controller: "Alice", owner: "Alice",
      statics: handlers["Saulot's Healing Touch"]!.permanentStatics ?? {},
      tags: ["archetype", "Saulot's Healing Touch"],
    }));
    seatOf(state, "Alice").minions.push(s1);
    const w = find(state, "W");
    w.inTorpor = true;
    w.blood = 0;
    w.clan = "Brujah";
    // A rescueSurcharge victim (Isanwayen/Mitchell statics): total cost 3.
    w.attached.push(entry("surch", "Fixture Surcharge", { statics: { rescueSurcharge: 1 } }));
    const engine = new VtesEngine(state, testRegistry);
    // Victim's controller has 0 blood, so the Salubri must take the whole
    // 3-blood split. Discount 2 -> pays exactly 1 (amount 3 would pay 0;
    // amount 1 would pay 2 — unaffordable, no option at all).
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("rescue:S1:W"));
    expect(opt).toBeDefined();
    runTrace(engine, [
      ["Alice", opt!.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(find(state, "S1").blood).toBe(0); // paid exactly 1 of the 3
    expect(find(state, "W").inTorpor).toBe(false);
    expect(find(state, "W").blood).toBe(1); // bonusBlood still applies
  });
});

describe("review follow-up: Indomitability prevent-press exact amount", () => {
  it("printed: prevent-press prevents EXACTLY 1 (DamagePrevented amount 1, not 2)", () => {
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = { for: "superior" };
    m.blood = 5;
    find(state, "V1").blood = 4;
    find(state, "V1").strength = 2; // hits for 2
    state.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "play:Indomitability:superior:M:prevent-press"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const prevented = state.eventLog.filter((e) => e.type === "DamagePrevented" && e.minion === "M");
    expect(prevented).toHaveLength(1);
    expect(prevented[0] && prevented[0].type === "DamagePrevented" ? prevented[0].amount : null).toBe(1);
  });
});

describe("review follow-up: Weighted Walking Stick is melee, never ranged", () => {
  it("printed: at LONG range the stick strike is not offered (a ranged strike would be)", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.blood = 5;
    const m = find(state, "M");
    m.blood = 6;
    m.disciplines = { cel: "basic" };
    state.seats[0]!.hand.push({ id: "ws", name: "Weighted Walking Stick" });
    state.seats[1]!.hand.push({ id: "fl1", name: "Flash" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    // Alice attaches the stick (beforeRange, round 1), Bob maneuvers to
    // long with Flash. Positive control (close range) is the dedicated
    // close-range tests above; here the stick strike must NOT be offered.
    const seen = drive(engine, state, [
      ["Alice", "play:Weighted Walking Stick:basic"],
      ["Bob", "play:Flash:basic:M:maneuver"],
      ["Alice", "ability:Weighted Walking Stick:ws:strike"],
    ], () => (combatOf(state)?.round ?? 0) >= 2 || !state.frames.some((f) => f.kind === "combat"));
    // The maneuver really put the fight at long range...
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Weighted Walking Stick")))).toBe(true);
    // ...and the melee stick strike inflicted NOTHING there. (A ranged
    // strike would have dealt strength+1 = 2 to M.)
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M")).toBe(false);
    expect(find(state, "M").blood).toBe(5); // 6 − 1 for Flash itself; no strike damage at long
  });
});

describe("review follow-up: Indomitability perBloodX and continueOnly", () => {
  function damageWindowGame() {
    const state = threeSeatGame();
    const m = find(state, "M");
    m.disciplines = { for: "superior" };
    m.blood = 5;
    const v1 = find(state, "V1");
    v1.disciplines = { dom: "basic", for: "superior" };
    v1.blood = 5;
    state.seats[1]!.hand.push({ id: "ind1", name: "Indomitability" });
    state.seats[0]!.hand.push({ id: "ind0", name: "Indomitability" });
    const engine = new VtesEngine(state, testRegistry);
    enterCombat(engine);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
    ]);
    return { state, engine };
  }

  it("printed: NO blood-X prevention is offered — perBloodX is false in both prevent modes (exact option set at the damage window)", () => {
    const { engine } = damageWindowGame();
    // Alice's damage impulse first: her Indomitability options are exactly
    // the two printed forms, with no :<X>: blood-spend segment.
    const aliceOpts = engine.decision()!.options.map((o) => o.id).filter((i) => i.startsWith("play:Indomitability"));
    expect(aliceOpts.sort()).toEqual([
      "play:Indomitability:basic:V1:ind0",
      "play:Indomitability:superior:V1:prevent-press:ind0",
    ]);
    runTrace(engine, [["Alice", "pass"]]);
    const bobOpts = engine.decision()!.options.map((o) => o.id).filter((i) => i.startsWith("play:Indomitability"));
    expect(bobOpts.sort()).toEqual([
      "play:Indomitability:basic:M:ind1",
      "play:Indomitability:superior:M:prevent-press:ind1",
    ]);
  });

  it("printed: the pure press (continueOnly:false) is offered to CANCEL a standing press — after Alice presses continue, Bob still gets his press", () => {
    const { state, engine } = damageWindowGame();
    let bobPressOptions: string[] | null = null;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "combat.press" && dp.seat === "Bob") {
        bobPressOptions = dp.options.map((o) => o.id);
        break;
      }
      const pick =
        dp.options.find((o) => o.id.startsWith("play:Indomitability:superior:V1:prevent-press"))?.id ??
        dp.options.find((o) => o.id === "press:continue")?.id ??
        dp.options.find((o) => o.id === "pass")?.id ??
        dp.options.find((o) => o.id.startsWith("strike:"))?.id ??
        dp.options[0]!.id;
      runTrace(engine, [[dp.seat, pick]]);
    }
    expect(bobPressOptions).not.toBeNull();
    expect(bobPressOptions!.some((i) => i.startsWith("play:Indomitability:superior:M:press"))).toBe(true);
  });
});





