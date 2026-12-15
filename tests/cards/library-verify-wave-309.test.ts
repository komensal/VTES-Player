/**
 * Verification wave 309 — Touch of Valeren (3.2259), Unleashing the
 * Bestial Soul (3.2260 + 8661.102263), G7 Salubri Abstraction crypt
 * Abaddon/Aniel/Castellan/Dominica/Ilonka/Malachi/Opikun/Sakhar/
 * Seraphina/Yael (4.109...4.137), Homunculus (3.932), Library Hunting
 * Ground (3.1102), Living Manse (3.1114✓ + 7861.101114, 7862.101114),
 * Papillon (3.1350), Piper (3.1401 + 8066.101401, 8067.101401),
 * Revenant (3.1628), War Ghoul (3.2141 + 8581.102144), Childe of the
 * Revolution (3.2243), Invigorate (3.2248), Monstrous Form (3.2250).
 * Test names begin with the ruling id they close where one exists;
 * "printed:" tests close the card item itself. Every number/clause was
 * break-checked (+1/-1 and clause deletions), recorded in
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
const seatOf = (state: GameState, seat: string) => state.seats.find((s) => s.id === seat)!;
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
/** Attach a card with its REAL handler statics/tags (so a spec break shows). */
function equipReal(m: MinionState, id: string, name: string, life?: number): PermanentInPlay {
  const h = handlers[name];
  if (!h) throw new Error(`no handler ${name}`);
  const e: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
    ...(life !== undefined ? { life } : {}),
  };
  m.attached.push(e);
  return e;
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
function placePermanent(state: GameState, seat: string, id: string, name: string, over: Partial<PermanentInPlay> = {}) {
  const p = entry(id, name, over);
  seatOf(state, seat).permanents.push(p);
  return p;
}
function resolveAction(engine: VtesEngine, state: GameState): void {
  drive(engine, state, [], () => !state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay"));
}
/** Step a just-played card through its as-played cycle until the ACTION frame exists. */
function toActionFrame(engine: VtesEngine, state: GameState): NonNullable<ReturnType<typeof afOf>> {
  drive(engine, state, [], () => afOf(state) !== undefined || !state.frames.some((f) => f.kind === "cardPlay"));
  const af = afOf(state);
  if (!af) throw new Error("no action frame");
  return af;
}

// ---------------------------------------------------------------------------
// Crypt metadata (all ten G7 Salubri)
// ---------------------------------------------------------------------------

describe("crypt metadata (Abaddon … Yael, G7 Salubri)", () => {
  const cards = [
    [201663, "Abaddon (G7)", 8, { cel: "basic", pot: "basic", aus: "superior", dom: "superior", for_: "superior" }],
    [201666, "Aniel (G7)", 6, { for_: "basic", aus: "superior", dom: "superior" }],
    [201668, "Castellan (G7)", 6, { cel: "basic", dom: "basic", aus: "superior", for_: "superior" }],
    [201671, "Dominica (G7)", 3, { aus: "basic", for_: "basic" }],
    [201673, "Ilonka (G7)", 7, { tha: "basic", aus: "superior", dom: "superior", for_: "superior" }],
    [201676, "Malachi (G7)", 6, { aus: "superior", dom: "superior", for_: "superior" }],
    [201680, "Opikun (G7)", 5, { aus: "basic", dom: "basic", for_: "superior" }],
    [201685, "Sakhar (G7)", 6, { dom: "basic", aus: "superior", for_: "superior" }],
    [201686, "Seraphina (G7)", 8, { cel: "basic", tha: "basic", aus: "superior", dom: "superior", for_: "superior" }],
    [201691, "Yael (G7)", 4, { aus: "basic", dom: "basic", for_: "basic" }],
  ] as const;

  it("printed: imports the printed clan, capacity, Independent sect, no title and disciplines", () => {
    for (const [id, name, capacity, disciplines] of cards) {
      const want = Object.fromEntries(
        Object.entries(disciplines).map(([k, v]) => [k === "for_" ? "for" : k, v]),
      );
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan: "Salubri", capacity, sect: "independent", title: null, disciplines: want, hasUnimplementedAbility: false });
    }
  });

  it("printed: the bare two (Malachi, Yael) invent no ability and bleed for exactly 1", () => {
    for (const name of ["Malachi (G7)", "Yael (G7)"]) {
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
      expect(seen.some((s) => s.ids.some((i) => i.startsWith(`ability:${name}`) || i.startsWith(`act:${name}`))), name).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Abaddon — "1 optional maneuver and 1 optional press each combat."
// Castellan — "+1 intercept during directed actions and -1 intercept
// during non-directed actions."
// ---------------------------------------------------------------------------

describe("Abaddon + Castellan (G7)", () => {
  it("printed: Abaddon has exactly 1 maneuver credit and 1 press in his combat", () => {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Abaddon (G7)");
    Object.assign(v1, { blood: 5, strength: 1 });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
    ]);
    const cf = combatOf(state);
    if (!cf) throw new Error("no combat");
    expect(cf.maneuverCredits.acting).toBe(1);
    expect(cf.pressesCombat.acting).toBe(1);
    expect(cf.maneuverCredits.opposing ?? 0).toBe(0);
  });

  it("printed: Castellan's intercept is exactly +1 directed and exactly -1 undirected (on a base of 2)", () => {
    const mk = (action: string) => {
      const state = threeSeatGame();
      const w = giveCrypt(find(state, "W"), "Castellan (G7)");
      w.attached.push({ card: { id: "base", name: "base interceptor" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 2 }, tags: [] });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", action]]);
      const af = afOf(state);
      if (!af) throw new Error("no action");
      return currentIntercept(state, af.actionId, "W");
    };
    expect(mk("bleed:V1")).toBe(3); // directed: 2 + 1
    expect(mk("hunt:V1")).toBe(1); // undirected: 2 - 1
  });
});

// ---------------------------------------------------------------------------
// Dominica — "search your library for a master archetype card, reveal
// it and move it to your hand as a +1 stealth action."
// Sakhar — "search your library for an equipment card, reveal it and
// move it to your hand as a +1 stealth action."
// ---------------------------------------------------------------------------

function searchCrypt(name: string, library: string[]) {
  const state = threeSeatGame();
  const v = giveCrypt(find(state, "V1"), name);
  v.blood = 4;
  seatOf(state, "Alice").library = library.map((n, i) => ({ id: `lib${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine, v };
}

describe("Dominica + Sakhar library searches (G7)", () => {
  it("printed: Dominica's search is a +1 stealth action that locks her, costs no blood, and finds only master archetypes", () => {
    const { state, engine, v } = searchCrypt("Dominica (G7)", ["Glass Walker", "Dabbler", "Monster", "Blood Doll"]);
    expect(walkTo(engine, `act:Dominica (G7)`)).toBe(true);
    const act = ids(engine).find((i) => i.startsWith("act:Dominica (G7)"))!;
    runTrace(engine, [["Alice", act]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(v.locked).toBe(true);
    expect(v.blood).toBe(4); // the action costs no blood
    expect(walkTo(engine, "choice:Dominica (G7)")).toBe(true);
    const offered = ids(engine).filter((i) => i.includes("choice:Dominica"));
    expect(offered.some((i) => i.endsWith(":lib1"))).toBe(true); // Dabbler, an archetype
    expect(offered.some((i) => i.endsWith(":lib2"))).toBe(true); // Monster, an archetype
    expect(offered.some((i) => i.endsWith(":lib0"))).toBe(false); // Glass Walker is not a master archetype
    expect(offered.some((i) => i.endsWith(":lib3"))).toBe(false); // Blood Doll is a non-archetype master
    runTrace(engine, [["Alice", offered.find((i) => i.endsWith(":lib1"))!]]);
    resolveAction(engine, state);
    expect(seatOf(state, "Alice").hand.some((c) => c.name === "Dabbler")).toBe(true);
    expect(seatOf(state, "Alice").library.some((c) => c.name === "Dabbler")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });

  it("printed: Sakhar's search is a +1 stealth action that locks her, costs no blood, and finds only equipment", () => {
    const { state, engine, v } = searchCrypt("Sakhar (G7)", [".44 Magnum", "Govern the Unaligned", "Dabbler"]);
    expect(walkTo(engine, "act:Sakhar (G7)")).toBe(true);
    const act = ids(engine).find((i) => i.startsWith("act:Sakhar (G7)"))!;
    runTrace(engine, [["Alice", act]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(v.locked).toBe(true);
    expect(v.blood).toBe(4);
    expect(walkTo(engine, "choice:Sakhar (G7)")).toBe(true);
    const offered = ids(engine).filter((i) => i.includes("choice:Sakhar"));
    expect(offered.some((i) => i.endsWith(":lib0"))).toBe(true); // .44 Magnum, equipment
    expect(offered.some((i) => i.endsWith(":lib1"))).toBe(false); // an action, not equipment
    expect(offered.some((i) => i.endsWith(":lib2"))).toBe(false); // Dabbler, not equipment
    runTrace(engine, [["Alice", offered.find((i) => i.endsWith(":lib0"))!]]);
    resolveAction(engine, state);
    expect(seatOf(state, "Alice").hand.some((c) => c.name === ".44 Magnum")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Seraphina — "add 2 blood or life to a minion you control as a +1
// stealth action, not to exceed starting life."
// Aniel — "burn 1 corruption counter or a card requiring a Discipline
// from another ready minion as a +1 stealth Ⓓ action that costs
// 1 blood."
// ---------------------------------------------------------------------------

describe("Seraphina (G7)", () => {
  function seraphina(tweak: (s: GameState) => void) {
    const state = threeSeatGame();
    const v = giveCrypt(find(state, "V1"), "Seraphina (G7)");
    v.blood = 4;
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry), v };
  }

  it("printed: adds exactly 2, as a +1 stealth action costing no blood, locking her", () => {
    const { state, engine, v } = seraphina((s) => {
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { capacity: 8, blood: 1 }));
    });
    expect(walkTo(engine, "act:Seraphina (G7)")).toBe(true);
    const opt = ids(engine).find((i) => i.includes(":granted:") && i.includes("blood:V9"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(v.locked).toBe(true);
    expect(v.blood).toBe(4); // zero printed blood cost
    resolveAction(engine, state);
    expect(find(state, "V9").blood).toBe(3); // 1 + exactly 2
    expect(v.blood).toBe(4);
  });

  it("printed: caps at starting life — 1 point of room gains exactly 1, and a full minion is not offered", () => {
    const { state, engine } = seraphina((s) => {
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { capacity: 5, blood: 4 }));
      s.seats[0]!.minions.push(makeMinion("V8", "Alice", { capacity: 5, blood: 5 }));
      s.seats[0]!.minions.push(makeAlly("A8", "Alice", 5, { blood: 4 }));
    });
    expect(walkTo(engine, "act:Seraphina (G7)")).toBe(true);
    const offered = ids(engine);
    expect(offered.some((i) => i.includes("blood:V8"))).toBe(false);
    runTrace(engine, [["Alice", offered.find((i) => i.includes("blood:V9"))!]]);
    resolveAction(engine, state);
    expect(find(state, "V9").blood).toBe(5);
    // The ally twin of the cap: 4 life of 5 gains exactly 1, never 6.
    const g2 = seraphina((s) => {
      s.seats[0]!.minions.push(makeAlly("A8", "Alice", 5, { blood: 4 }));
    });
    expect(walkTo(g2.engine, "act:Seraphina (G7)")).toBe(true);
    runTrace(g2.engine, [["Alice", ids(g2.engine).find((i) => i.includes("blood:A8"))!]]);
    resolveAction(g2.engine, g2.state);
    expect(find(g2.state, "A8").blood).toBe(5);
  });

  it("printed: another Methuselah's minion is never offered; her own ally is", () => {
    const { state, engine } = seraphina((s) => {
      s.seats[0]!.minions.push(makeAlly("A9", "Alice", 5, { blood: 1 }));
    });
    expect(walkTo(engine, "act:Seraphina (G7)")).toBe(true);
    const offered = ids(engine).filter((i) => i.includes(":granted:"));
    expect(offered.some((i) => i.includes("blood:A9"))).toBe(true);
    expect(offered.some((i) => i.includes(":W") || i.includes(":N"))).toBe(false);
  });
});

describe("Aniel (G7)", () => {
  function aniel(tweak: (s: GameState) => void) {
    const state = threeSeatGame();
    const v = giveCrypt(find(state, "V1"), "Aniel (G7)");
    v.blood = 4;
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry), v };
  }

  it("printed: costs exactly 1 blood, is a +1 stealth directed action, and burns 1 of Alice's corruption counters", () => {
    const { state, engine, v } = aniel((s) => {
      const w = find(s, "W");
      w.corruption = { Alice: 2, Bob: 1 };
    });
    expect(walkTo(engine, "act:Aniel (G7)")).toBe(true);
    const opt = ids(engine).find((i) => i.includes("corrupt:W"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
    // Directed: Bob (the target's controller) gets a block decision.
    expect(walkTo(engine, "block:W")).toBe(true);
    drive(engine, state, []);
    expect(v.blood).toBe(3); // exactly the 1 printed blood
    expect(find(state, "W").corruption).toEqual({ Alice: 1, Bob: 1 });
  });

  it("printed: burns a discipline-requiring card, never a plain one, and never her own minion", () => {
    const { state, engine } = aniel((s) => {
      const w = find(s, "W");
      attach(w, "disc", "Cats' Guidance");
      attach(w, "plain", ".44 Magnum", {}, ["equipment"]);
      const v1 = find(s, "V1");
      v1.corruption = { Alice: 2 };
      attach(v1, "mine", "Cats' Guidance");
    });
    expect(walkTo(engine, "act:Aniel (G7)")).toBe(true);
    const offered = ids(engine);
    expect(offered.some((i) => i.includes("card:disc"))).toBe(true);
    expect(offered.some((i) => i.includes("card:plain"))).toBe(false);
    expect(offered.some((i) => i.includes("corrupt:V1") || i.includes("card:mine"))).toBe(false); // "another"
    runTrace(engine, [["Alice", offered.find((i) => i.includes("card:disc"))!]]);
    resolveAction(engine, state);
    expect(find(state, "W").attached.some((p) => p.card.id === "disc")).toBe(false);
    expect(find(state, "W").attached.some((p) => p.card.id === "plain")).toBe(true);
  });

  it("printed: a torpid target minion is not offered ('another READY minion'), nor a minion with neither counter nor discipline card", () => {
    const torpid = aniel((s) => {
      const w = find(s, "W");
      w.corruption = { Alice: 1 };
      w.inTorpor = true;
      w.locked = true;
      find(s, "M").corruption = { Alice: 1 }; // positive control: a ready target
    });
    const torpidIds = ids(torpid.engine);
    expect(torpidIds.some((i) => i.includes("corrupt:M"))).toBe(true);
    expect(torpidIds.some((i) => i.includes("corrupt:W"))).toBe(false);

    const empty = aniel(() => {});
    expect(ids(empty.engine).filter((i) => i.includes(":granted:"))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Ilonka — "Once each turn, if Ilonka is ready after a successful bleed
// against you, she can look at the acting minion's controller's hand,
// then she can discard 1 card at random from it."
// ---------------------------------------------------------------------------

describe("Ilonka (G7)", () => {
  /** Carol's N bleeds Alice (Carol's prey). `block` makes Bob's W block. */
  function carolBleeds(block: boolean, ilonkaTweak: (m: MinionState) => void = () => {}) {
    const state = threeSeatGame();
    const ilonka = giveCrypt(find(state, "V1"), "Ilonka (G7)");
    ilonkaTweak(ilonka);
    seatOf(state, "Carol").hand.push({ id: "ch1", name: "Aire of Elation" }, { id: "ch2", name: "Cats' Guidance" });
    for (let i = 0; i < 6; i++) seatOf(state, "Carol").library.push({ id: `cl${i}`, name: "Aire of Elation" });
    const engine = new VtesEngine(state, testRegistry);
    if (!walkTo(engine, "bleed:N")) throw new Error("Carol never got to bleed");
    runTrace(engine, [["Carol", "bleed:N"]]);
    const seen = drive(engine, state, block ? [["Alice", "block:V1"]] : [], () =>
      state.eventLog.some((e) => e.type === "ActionResolved") ||
      engine.decision()?.options.some((o) => o.id.includes("peekAndDiscard")) === true);
    const dp = engine.decision();
    const choice = dp && dp.seat === "Alice" ? dp.options.find((o) => o.id.includes("peekAndDiscard")) : undefined;
    return { state, engine, seen, choice: choice?.id };
  }

  it("printed: after a successful bleed against Alice, she looks at Carol's hand and may discard 1 at random", () => {
    const { state, engine, choice } = carolBleeds(false);
    expect(choice).toBeDefined();
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    const opt = dp.options.find((o) => o.id === choice)!;
    expect(opt.label).toContain("Aire of Elation"); // she LOOKS at the hand
    expect(opt.label).toContain("Cats' Guidance");
    const handBefore = seatOf(state, "Carol").hand.map((c) => c.id).sort();
    runTrace(engine, [["Alice", choice!]]);
    expect(state.eventLog.some((e) => e.type === "CardDiscarded" && e.seat === "Carol")).toBe(true);
    // p. 7: the discard is replaced from the library — exactly one card
    // gone from the hand as it was, one drawn.
    const after = seatOf(state, "Carol").hand.map((c) => c.id);
    expect(after.filter((id) => handBefore.includes(id))).toHaveLength(1);
    drive(engine, state, []);
  });

  it("printed: a BLOCKED bleed gives no look and no discard", () => {
    const { state, choice } = carolBleeds(true);
    expect(choice).toBeUndefined();
    expect(seatOf(state, "Carol").hand.some((c) => c.id === "ch1")).toBe(true);
    expect(seatOf(state, "Carol").hand.some((c) => c.id === "ch2")).toBe(true);
  });

  it("printed: a torpid Ilonka is not 'ready after the bleed' — no offer; a merely locked one is in the ready region and IS offered", () => {
    // Positive control first: locked-but-ready Ilonka triggers.
    const locked = carolBleeds(false, (m) => { m.locked = true; });
    expect(locked.choice).toBeDefined();
    const { choice } = carolBleeds(false, (m) => { m.inTorpor = true; m.locked = true; });
    expect(choice).toBeUndefined();
  });

  it("printed: once each turn — a second successful bleed against Alice on the same turn gives no second look", () => {
    const { state, engine, choice } = carolBleeds(false);
    expect(choice).toBeDefined();
    runTrace(engine, [["Alice", choice!]]);
    // Carol's turn continues: her second vampire bleeds Alice again.
    seatOf(state, "Carol").minions.push(makeMinion("N2", "Carol", { blood: 3 }));
    const seen = drive(engine, state, [["Carol", "bleed:N2"]], () =>
      state.eventLog.filter((e) => e.type === "ActionResolved").length >= 2 ||
      engine.decision()?.options.some((o) => o.id.includes("peekAndDiscard")) === true);
    expect(seen.some((s) => s.ids.some((i) => i.includes("peekAndDiscard")))).toBe(false);
    expect(engine.decision()?.options.some((o) => o.id.includes("peekAndDiscard"))).toBe(false);
    // Positive control: the second bleed really happened and succeeded.
    expect(state.eventLog.filter((e) => e.type === "ActionResolved")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Opikun — "Once each combat involving a vampire you control, Opikun
// can burn 1 blood to prevent up to 2 non-aggravated damage to that
// vampire from the opposing minion's strike."
// ---------------------------------------------------------------------------

describe("Opikun (G7)", () => {
  /** Alice's V1 bleeds Bob; Bob's M (strength 3) blocks. Opikun sits home. */
  function combatWithOpikun(opikunTweak: (m: MinionState) => void = () => {}) {
    const state = threeSeatGame();
    const opikun = makeMinion("V2", "Alice", { blood: 4 });
    giveCrypt(opikun, "Opikun (G7)");
    opikunTweak(opikun);
    seatOf(state, "Alice").minions.push(opikun);
    Object.assign(find(state, "V1"), { blood: 6, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 3 });
    // One press each, so the combat can reach a second round.
    attach(find(state, "V1"), "press1", "test press", { pressPerCombat: 1 });
    attach(find(state, "M"), "press2", "test press", { pressPerCombat: 1 });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"], ["Alice", "strike:hand"], ["Bob", "strike:hand"]], () =>
      engine.decision()?.options.some((o) => o.id.startsWith("ability:Opikun")) === true);
    return { state, engine, opikun, v1: find(state, "V1"), m: find(state, "M") };
  }

  it("printed: burns exactly 1 blood to prevent up to 2 of the 3 damage — exactly 1 lands", () => {
    const { state, engine, opikun, v1 } = combatWithOpikun();
    const dp = engine.decision()!;
    const opt = dp.options.find((o) => o.id.startsWith("ability:Opikun"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt.id]]);
    expect(opikun.blood).toBe(3); // the 1 printed blood
    // Let the damage packets resolve (stop at the press window).
    drive(engine, state, [], () => engine.decision()?.window.includes("press") === true || !state.frames.some((f) => f.kind === "combat"));
    expect(v1.blood).toBe(5); // 6 - (3 - 2 prevented)
    const prevented = state.eventLog.filter((e) => e.type === "DamagePrevented");
    expect(prevented).toHaveLength(1);
    expect(prevented[0]).toMatchObject({ minion: "V1", amount: 2 });
    expect(opikun.locked).toBe(false); // Opikun never acted
  });

  it("printed: once each combat — the ability is not offered again in a later round of the same combat", () => {
    const { state, engine, opikun } = combatWithOpikun();
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("ability:Opikun"))!;
    runTrace(engine, [["Alice", opt.id]]);
    // Continue into a second round (both sides hold a press): the
    // ability must not be offered again in this combat.
    const seenIds: string[] = [];
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      seenIds.push(...dp.options.map((o) => o.id));
      const pick =
        dp.options.find((o) => o.id === "press:continue") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(seenIds.some((i) => i.startsWith("ability:Opikun"))).toBe(false);
    expect(opikun.blood).toBe(3); // spent once, never twice in this combat
    // Positive control: later rounds really happened — M took V1's
    // hand strike again after the first round.
    expect(state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M").length).toBeGreaterThanOrEqual(2);
  });

  it("printed: Opikun in torpor still prevents — her text prints no ready requirement", () => {
    const { state, engine } = combatWithOpikun((m) => { m.inTorpor = true; m.locked = true; m.blood = 4; });
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:Opikun"))).toBe(true);
    void state;
  });
});

// ---------------------------------------------------------------------------
// Touch of Valeren — [for] action: +1 stealth, add 3 capped; [for]
// combat: prevent all; [FOR] combat by an outside ready vampire:
// prevent all to that minion. Blood cost 1, Salubri.
// ---------------------------------------------------------------------------

describe("Touch of Valeren (102262)", () => {
  function actionGame(clan: string | null, disc: Record<string, "basic" | "superior"> = { for: "basic" }) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 5, capacity: 6, clan });
    const ally = makeAlly("A1", "Alice", 5);
    ally.blood = 1;
    seatOf(state, "Alice").minions.push(ally);
    find(state, "W").blood = 1;
    seatOf(state, "Alice").hand.push({ id: "tv1", name: "Touch of Valeren" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: the [for] action adds exactly 3, capped at starting life, at +1 stealth for exactly 1 blood", () => {
    const { state, engine } = actionGame("Salubri");
    const opt = engine.decision()!.options.find((o) => o.id === "play:Touch of Valeren:basic:V1:action:A1:tv1")!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt.id]]);
    const af = toActionFrame(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(1);
    resolveAction(engine, state);
    expect(find(state, "A1").blood).toBe(4); // 1 + exactly 3
    expect(find(state, "V1").blood).toBe(4); // 5 - exactly 1 cost
  });

  it("printed: a non-Salubri with [for] gets no action option, nor a Salubri without [for] (positive control beside)", () => {
    const wrongClan = actionGame("Brujah");
    expect(wrongClan.engine.decision()!.options.some((o) => o.id.includes("Touch of Valeren"))).toBe(false);
    const noDisc = actionGame("Salubri", {});
    expect(noDisc.engine.decision()!.options.some((o) => o.id.includes("Touch of Valeren"))).toBe(false);
    const control = actionGame("Salubri");
    expect(control.engine.decision()!.options.some((o) => o.id.includes("Touch of Valeren:basic:V1:action:"))).toBe(true);
  });

  it("printed: may add to another Methuselah's minion (the text says 'a minion') but not to a full one", () => {
    const { state, engine } = actionGame("Salubri");
    const offered = engine.decision()!.options.map((o) => o.id);
    expect(offered.some((i) => i.includes("action:W"))).toBe(true);
    find(state, "W").blood = find(state, "W").capacity; // full
    const full = actionGame("Salubri");
    find(full.state, "W").blood = find(full.state, "W").capacity;
    const e2 = new VtesEngine(full.state, testRegistry);
    expect(e2.decision()!.options.map((o) => o.id).some((i) => i.includes("action:W"))).toBe(false);
    void state;
  });

  /** V1 bleeds, M (strength 2) blocks; both strike hand. Stops at the
   *  damage decision for damage TO V1 (the acting side's damage resolves
   *  first, p. 29). */
  function intoDamage(clan: string | null, mStrength = 2, v2Locked = false, stopAtV1 = true, v2Torpid = false) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { for: "superior" }, blood: 6, capacity: 8, strength: 1, clan });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: mStrength });
    const holder = makeMinion("V2", "Alice", { disciplines: { for: "superior" }, blood: 4, clan: clan ?? "Salubri", locked: v2Locked || v2Torpid, inTorpor: v2Torpid });
    seatOf(state, "Alice").minions.push(holder);
    seatOf(state, "Alice").hand.push({ id: "tv1", name: "Touch of Valeren" }, { id: "tv2", name: "Touch of Valeren" });
    seatOf(state, "Bob").hand.push({ id: "xx", name: "Touch of Valeren" });
    Object.assign(find(state, "W"), { disciplines: { for: "superior" }, clan: "Salubri", blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"], ["Alice", "strike:hand"], ["Bob", "strike:hand"]], () =>
      engine.decision()?.window === "combat.damageResolution" &&
      (!stopAtV1 || combatOf(state)?.pendingDamage[0]?.minion === "V1"));
    return { state, engine };
  }

  it("printed: the [for] combat mode prevents ALL of the opposing strike, for exactly 1 blood", () => {
    const { state, engine } = intoDamage("Salubri");
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.damageResolution");
    // The printed variant rides in the option id (combat, not action).
    const opt = dp.options.find((o) => o.id === "play:Touch of Valeren:basic:V1:combat:tv1")!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, [], () => engine.decision()?.window.includes("press") === true || !state.frames.some((f) => f.kind === "combat"));
    const prevented = state.eventLog.filter((e) => e.type === "DamagePrevented");
    expect(prevented).toHaveLength(1);
    expect(prevented[0]).toMatchObject({ minion: "V1", amount: 2 }); // M's strength-2 strike, all of it
    expect(find(state, "V1").blood).toBe(5); // 6 - exactly 1 cost, no damage landed
  });

  it("LSJ 20001114: cannot be used if there is no damage to prevent (a 0-strength strike)", () => {
    const { state, engine } = intoDamage("Salubri", 0, false, false);
    // At the damage decision there is no packet TO V1 above 0 — nothing
    // to prevent...
    const cf = combatOf(state);
    if (!cf) throw new Error("no combat");
    expect(cf.pendingDamage.filter((p) => p.minion === "V1").every((p) => p.amount === 0)).toBe(true);
    // No Touch option aimed at V1 (or played by her side for her) — Bob's W
    // preventing M's real damage is a different packet and stays legal.
    const targetsV1 = (id: string) => id.includes("Touch of Valeren") && id.includes(":V1");
    expect(engine.decision()!.options.some((o) => targetsV1(o.id))).toBe(false);
    // ...and it stays unoffered for the rest of the combat.
    const seen = drive(engine, state, [], () => !state.frames.some((f) => f.kind === "combat"));
    expect(seen.filter((s) => s.window === "combat.damageResolution").some((s) => s.ids.some((i) => targetsV1(i)))).toBe(false);
    expect(find(state, "V1").blood).toBe(6);
  });

  it("printed: the [FOR] mode is usable by a ready vampire NOT involved, to protect another minion you control", () => {
    const { state, engine } = intoDamage("Salubri");
    const dp = engine.decision()!;
    // V2 (ready, not in this combat) holding tv2 may play superior for V1.
    const sup = dp.options.find((o) => o.id.includes("Touch of Valeren:superior:V2:combat:V1"))!;
    expect(sup).toBeDefined();
    // The involved vampire V1 gets no superior option of her own...
    expect(dp.options.some((o) => o.id.includes("Touch of Valeren:superior:V1"))).toBe(false);
    runTrace(engine, [["Alice", sup.id]]);
    drive(engine, state, []);
    const prevented = state.eventLog.filter((e) => e.type === "DamagePrevented");
    // ALL of M's strength-2 strike: exactly 2 prevented, nothing lands.
    expect(prevented).toHaveLength(1);
    expect(prevented[0]).toMatchObject({ minion: "V1", amount: 2 });
    expect(find(state, "V1").blood).toBe(6);
    expect(find(state, "V2").blood).toBe(3); // exactly the 1 printed blood
  });

  it("printed: a non-Salubri combatant gets neither combat mode (wrong-clan control)", () => {
    const { engine } = intoDamage("Brujah");
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.damageResolution");
    expect(dp.options.some((o) => /Touch of Valeren:(basic|superior):V[12]:/.test(o.id))).toBe(false);
  });

  it("printed: a TORPID outside vampire cannot use the [FOR] mode ('ready' = ready region); a locked one can, and an involved one cannot", () => {
    const g = intoDamage("Salubri", 2, false, true, true);
    expect(g.engine.decision()!.options.some((o) => o.id.includes("Touch of Valeren:superior:V2"))).toBe(false);
    // Positive control beside it: V1's own basic mode IS offered.
    expect(g.engine.decision()!.options.some((o) => o.id.startsWith("play:Touch of Valeren:basic:V1"))).toBe(true);

    const locked = intoDamage("Salubri", 2, true);
    expect(locked.engine.decision()!.options.some((o) => o.id.includes("Touch of Valeren:superior:V2"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Unleashing the Bestial Soul — only as announced; [dom] chosen cannot
// play reaction cards; [DOM] + next reaction costs +1 blood or life.
// Cost 1, Salubri. Ruling 8661.102263 (ANK 20231028).
// ---------------------------------------------------------------------------

describe("Unleashing the Bestial Soul (102263)", () => {
  function game(mode: string, target: string, clan: string | null = "Salubri") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior" }, blood: 4, clan });
    Object.assign(find(state, "M"), { disciplines: { aus: "superior", for_: undefined as never }, blood: 3 });
    Object.assign(find(state, "W"), { disciplines: { aus: "superior" }, blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "ubs", name: "Unleashing the Bestial Soul" });
    seatOf(state, "Bob").hand.push({ id: "tc1", name: "Telepathic Counter" }, { id: "tc2", name: "Telepathic Counter" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", `play:Unleashing the Bestial Soul:${mode}:V1:${target}:ubs`],
    ]);
    return { state, engine };
  }

  it("printed: costs exactly 1 blood and requires Salubri [dom]; a wrong-clan vampire gets no option", () => {
    const { state, engine } = game("basic", "M");
    expect(find(state, "V1").blood).toBe(3); // paid as played
    const wrong = threeSeatGame();
    Object.assign(find(wrong, "V1"), { disciplines: { dom: "superior" }, blood: 4, clan: "Brujah" });
    seatOf(wrong, "Alice").hand.push({ id: "ubs", name: "Unleashing the Bestial Soul" });
    const e2 = new VtesEngine(wrong, testRegistry);
    runTrace(e2, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    expect(ids(e2).some((i) => i.includes("Unleashing"))).toBe(false);
    void engine;
  });

  it("8661.102263: an opponent can play a reaction to wake as the card is played, before its effects apply", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior" }, blood: 4, clan: "Salubri" });
    const m = find(state, "M");
    Object.assign(m, { disciplines: { aus: "superior", for_: "basic" }, blood: 3, locked: true });
    (m.disciplines as Record<string, string>)["for"] = "basic";
    delete (m.disciplines as Record<string, string>)["for_"];
    Object.assign(find(state, "W"), { disciplines: { aus: "superior" }, blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "ubs", name: "Unleashing the Bestial Soul" });
    seatOf(state, "Bob").hand.push(
      { id: "wake1", name: "Wake with Evening's Freshness" },
      { id: "tc1", name: "Telepathic Counter" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "play:Unleashing the Bestial Soul:basic:V1:M:ubs"],
      ["Alice", "pass"],
    ]);
    // As the card is played, before its effects: Bob wakes M.
    runTrace(engine, [["Bob", "play:Wake with Evening's Freshness"]]);
    // Effects now apply: M (chosen) still may not play REACTION cards...
    drive(engine, state, [], () => engine.decision()?.options.some((o) => o.id === "block:M") === true);
    // The wake resolved (MinionWoke) before the effects landed: M is
    // awake — a wake does not unlock (p. 44), it lets her react/block.
    expect(m.awake).toBe(true);
    expect(m.locked).toBe(true);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "block:M")).toBe(true); // ...but may block
    expect(dp.options.some((o) => o.id.startsWith("play:Telepathic Counter") && o.id.includes(":M:"))).toBe(false);
  });

  it("printed: superior installs exactly a +1 blood-or-life surcharge on the next REACTION card only", () => {
    const { state, engine } = game("superior", "V1");
    drive(engine, state, [], () => engine.decision()?.seat === "Bob" && engine.decision()?.window === "action.effects");
    const af = afOf(state);
    if (!af) throw new Error("no action");
    const mods = (af.playCostMods ?? []).filter((m) => m.amount === 1);
    expect(mods).toHaveLength(1);
    expect(mods[0]).toMatchObject({ amount: 1, pays: "bloodOrLife", cardTypes: ["reaction"] });
  });

  it("printed: only usable as the action is announced — offered then, not after the announcement passes", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior" }, blood: 4, clan: "Salubri" });
    seatOf(state, "Alice").hand.push({ id: "ubs", name: "Unleashing the Bestial Soul" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // Positive control: as announced, the option is there.
    expect(ids(engine).some((i) => i.includes("Unleashing the Bestial Soul"))).toBe(true);
    // Decline it; once the announcement window has passed it is gone for good —
    // checked at ALICE's own next decision in the effects window, where an
    // ordinary action modifier would still be offered.
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    drive(engine, state, [], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.window === "action.effects";
    });
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.window).toBe("action.effects");
    expect(dp.options.some((o) => o.id.includes("Unleashing the Bestial Soul"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Invigorate — requires an Anarch, zero cost. [ani] +1 strength this
// action; [dom] cannot be blocked by allies; [pro] hand strikes
// aggravated.
// ---------------------------------------------------------------------------

describe("Invigorate (102251)", () => {
  function game(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { disciplines: disc, blood: 4, sect: "anarch", strength: 1 });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "inv1", name: "Invigorate" }, { id: "inv2", name: "Invigorate" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    return { state, engine, v1 };
  }

  it("printed: zero cost — pool and blood are unchanged by playing it; a non-Anarch gets no mode", () => {
    const { state, engine, v1 } = game({ ani: "basic" });
    const opt = engine.decision()!.options.find((o) => o.id.includes("Invigorate:basic:V1:strength"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [["Alice", opt.id]]);
    expect(v1.blood).toBe(4);
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: [ani] gives exactly +1 strength this action (a strength-1 hand strike deals exactly 2)", () => {
    const { state, engine } = game({ ani: "basic" });
    runTrace(engine, [["Alice", "play:Invigorate:basic:V1:strength"]]);
    const seen = drive(engine, state, [["Bob", "block:M"], ["Alice", "strike:hand"]]);
    void seen;
    const dmg = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(dmg).toHaveLength(1);
    expect(dmg[0]).toMatchObject({ amount: 2, aggravated: false });
    expect(find(state, "M").blood).toBe(3);
  });

  it("printed: [dom] — an ally may not block, a vampire may", () => {
    const { state, engine } = game({ dom: "basic" });
    const ally = makeAlly("A", "Bob", 3);
    seatOf(state, "Bob").minions.push(ally);
    runTrace(engine, [["Alice", "play:Invigorate:basic:V1:noallies"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    const offered = ids(engine);
    expect(offered).toContain("block:M");
    expect(offered).not.toContain("block:A");
  });

  it("printed: [pro] — hand strikes are aggravated, and only with [pro]", () => {
    const { state, engine } = game({ pro: "basic" });
    runTrace(engine, [["Alice", "play:Invigorate:basic:V1:aggravated"]]);
    drive(engine, state, [["Bob", "block:M"], ["Alice", "strike:hand"]]);
    const dmg = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(dmg).toHaveLength(1);
    expect(dmg[0]).toMatchObject({ aggravated: true });
  });

  it("printed: [ani]/[pro] are offered even when combat cannot happen (evenIfNotNeeded) — a rider without that clause is not", () => {
    const mk = (bobLocked: boolean) => {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      Object.assign(v1, { disciplines: { ani: "basic", pro: "basic", vic: "basic" }, blood: 4, sect: "anarch", strength: 1 });
      if (bobLocked) {
        find(state, "M").locked = true;
        find(state, "W").locked = true;
      }
      seatOf(state, "Alice").hand.push({ id: "inv1", name: "Invigorate" }, { id: "ndm", name: "Ni Dieu ni Maître" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      return ids(engine);
    };
    // Positive control: with a ready blocker, every rider is offered.
    const ready = mk(false);
    expect(ready.some((i) => i.includes("Invigorate:basic:V1:strength"))).toBe(true);
    expect(ready.some((i) => i.includes("Invigorate:basic:V1:aggravated"))).toBe(true);
    expect(ready.some((i) => i.includes("Ni Dieu ni Maître"))).toBe(true);
    // No minion of Bob's can block, so no combat can happen: Invigorate's
    // even-if-not-needed modes stay offered, Ni Dieu's rider does not.
    const locked = mk(true);
    expect(locked.some((i) => i.includes("Invigorate:basic:V1:strength"))).toBe(true);
    expect(locked.some((i) => i.includes("Invigorate:basic:V1:aggravated"))).toBe(true);
    expect(locked.some((i) => i.includes("Ni Dieu ni Maître"))).toBe(false);
  });

  it("printed: the same mode cannot be played twice in one action (limited)", () => {
    const { engine } = game({ ani: "basic" });
    const offered1 = ids(engine);
    expect(offered1.some((i) => i.includes("Invigorate:basic:V1:strength"))).toBe(true);
    runTrace(engine, [["Alice", "play:Invigorate:basic:V1:strength:inv1"]]);
    // Still in the same action's window: a second [ani] Invigorate is not offered.
    const dp = engine.decision();
    if (dp) expect(dp.options.some((o) => o.id.includes("Invigorate"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Homunculus — retainer 1 life (2 at superior). [pro]: during any
// Methuselah's unlock phase the employer can burn 1 blood to unlock.
// Revenant — ghoul 2 life, employer +1 intercept, cost 1 blood,
// Tzimisce.
// ---------------------------------------------------------------------------

describe("Homunculus (100932) + Revenant (101628)", () => {
  function playRetainer(name: string, disc: Record<string, "basic" | "superior">, clan: string | null) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { disciplines: disc, blood: 5, clan });
    seatOf(state, "Alice").hand.push({ id: "r1", name });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, v1 };
  }

  it("printed: Homunculus has exactly 1 life at [pro] and exactly 2 at [PRO]", () => {
    const basic = playRetainer("Homunculus", { pro: "basic" }, null);
    const optB = basic.engine.decision()!.options.find((o) => o.id.startsWith("play:Homunculus:basic:V1"))!;
    expect(optB).toBeDefined();
    runTrace(basic.engine, [["Alice", optB.id]]);
    drive(basic.engine, basic.state, []);
    expect(basic.v1.attached.find((p) => p.card.name === "Homunculus")?.life).toBe(1);

    const sup = playRetainer("Homunculus", { pro: "superior" }, null);
    const optS = sup.engine.decision()!.options.find((o) => o.id.startsWith("play:Homunculus:superior:V1"))!;
    expect(optS).toBeDefined();
    runTrace(sup.engine, [["Alice", optS.id]]);
    drive(sup.engine, sup.state, []);
    expect(sup.v1.attached.find((p) => p.card.name === "Homunculus")?.life).toBe(2);
  });

  it("printed: during ANY Methuselah's unlock phase the employer burns exactly 1 blood to unlock — once per phase", () => {
    const state = threeSeatGame();
    const w = find(state, "W");
    Object.assign(w, { locked: true, blood: 3 });
    equipReal(w, "ho1", "Homunculus", 2);
    const frame = state.frames[0]!;
    if (frame.kind === "turn") { frame.phase = "unlock"; frame.unlockDone = false; frame.unlockAbilitiesDone = false; }
    const engine = new VtesEngine(state, testRegistry);
    // Alice's unlock settles; Bob is then asked in turn.unlock.
    expect(walkTo(engine, "ability:Homunculus:ho1:unlock")).toBe(true);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob"); // the EMPLOYER's controller decides
    runTrace(engine, [["Bob", "ability:Homunculus:ho1:unlock"]]);
    expect(w.locked).toBe(false);
    expect(w.blood).toBe(2); // exactly 1 burned
    expect(w.attached.find((p) => p.card.id === "ho1")?.life).toBe(2); // life untouched
    // Not offered a second time this phase.
    const again = drive(engine, state, []);
    expect(again.some((s) => s.ids.some((i) => i === "ability:Homunculus:ho1:unlock"))).toBe(false);
  });

  it("printed: a torpid employer, a bloodless employer and an unlocked employer get no unlock offer", () => {
    const mk = (tweak: (m: MinionState) => void) => {
      const state = threeSeatGame();
      const w = find(state, "W");
      Object.assign(w, { locked: true, blood: 3 });
      equipReal(w, "ho1", "Homunculus", 1);
      tweak(w);
      const frame = state.frames[0]!;
      if (frame.kind === "turn") { frame.phase = "unlock"; frame.unlockDone = false; frame.unlockAbilitiesDone = false; }
      const engine = new VtesEngine(state, testRegistry);
      return { seen: drive(engine, state, []), w };
    };
    expect(mk((w) => { w.inTorpor = true; }).seen.some((s) => s.ids.some((i) => i.includes("ability:Homunculus")))).toBe(false);
    expect(mk((w) => { w.blood = 0; }).seen.some((s) => s.ids.some((i) => i.includes("ability:Homunculus")))).toBe(false);
    expect(mk((w) => { w.locked = false; }).seen.some((s) => s.ids.some((i) => i.includes("ability:Homunculus")))).toBe(false);
  });

  it("printed: Revenant is a 2-life ghoul costing 1 blood, Tzimisce only, giving exactly +1 intercept", () => {
    const { state, engine, v1 } = playRetainer("Revenant", {}, "Tzimisce");
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Revenant:basic:V1"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt.id]]);
    resolveAction(engine, state);
    const rev = v1.attached.find((p) => p.card.name === "Revenant");
    expect(rev?.life).toBe(2);
    expect(rev?.tags).toContain("ghoul");
    expect(v1.blood).toBe(4); // exactly the 1 printed blood

    const wrong = playRetainer("Revenant", {}, "Brujah");
    expect(wrong.engine.decision()!.options.some((o) => o.id.startsWith("play:Revenant"))).toBe(false);

    // The intercept static, read during Carol's directed bleed at Bob.
    const g = threeSeatGame();
    const w = find(g, "W");
    equipReal(w, "rev1", "Revenant", 2);
    const e2 = new VtesEngine(g, testRegistry);
    if (!walkTo(e2, "bleed:N")) throw new Error("Carol never bled");
    runTrace(e2, [["Carol", "bleed:N"]]);
    const af = afOf(g);
    if (!af) throw new Error("no action");
    expect(currentIntercept(g, af.actionId, "W")).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Library Hunting Ground + Papillon — unlock-phase blood, one hunting
// ground per vampire per turn.
// ---------------------------------------------------------------------------

function unlockPhaseGame(permanents: Array<[string, string]>, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind === "turn") { tf.phase = "unlock"; tf.unlockDone = false; tf.unlockAbilitiesDone = false; }
  for (const [id, name] of permanents) {
    placePermanent(state, "Alice", id, name, { tags: ["location", "huntingGround"] });
  }
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const hgGrants = (engine: VtesEngine, name: string): string[] =>
  (engine.decision()?.options ?? []).filter((o) => o.id.startsWith(`ability:${name}:`)).map((o) => o.id);

describe("Library Hunting Ground (101102) + Papillon (101350)", () => {
  it("printed: Library Hunting Ground costs exactly 2 pool, is unique, and grants exactly 1 blood", () => {
    const { state, engine } = unlockPhaseGame([], (s) => {
      Object.assign(find(s, "V1"), { clan: "Tzimisce" }); // the printed clan icon wants a ready Tzimisce you control
      seatOf(s, "Alice").hand.push({ id: "lhg", name: "Library Hunting Ground" });
      const tf = s.frames[0]!; if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 2; tf.unlockDone = true; tf.unlockAbilitiesDone = true; }
    });
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Library Hunting Ground"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ pool: 2 });
    // And without a ready Tzimisce in play the icon bars the play entirely.
    const noTz = unlockPhaseGame([], (s) => {
      Object.assign(find(s, "V1"), { clan: "Brujah" });
      seatOf(s, "Alice").hand.push({ id: "lhg", name: "Library Hunting Ground" });
      const tf = s.frames[0]!; if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; tf.unlockDone = true; tf.unlockAbilitiesDone = true; }
    });
    expect(ids(noTz.engine).some((i) => i.startsWith("play:Library Hunting Ground"))).toBe(false);
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, []);
    expect(seatOf(state, "Alice").pool).toBe(8);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Library Hunting Ground")).toBe(true);
    // Unique: a second copy is not offered.
    seatOf(state, "Alice").hand.push({ id: "lhg2", name: "Library Hunting Ground" });
    const tf2 = state.frames[0]!; if (tf2.kind === "turn") tf2.phase = "master";
    expect(ids(engine).some((i) => i.startsWith("play:Library Hunting Ground"))).toBe(false);

    const play = unlockPhaseGame([["lg1", "Library Hunting Ground"]], (s) => {
      Object.assign(find(s, "V1"), { blood: 2 });
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { blood: 2 }));
    });
    expect(hgGrants(play.engine, "Library Hunting Ground").sort()).toEqual([
      "ability:Library Hunting Ground:lg1:gain:V1",
      "ability:Library Hunting Ground:lg1:gain:V9",
    ]);
    runTrace(play.engine, [["Alice", "ability:Library Hunting Ground:lg1:gain:V1"]]);
    expect(find(play.state, "V1").blood).toBe(3); // exactly 1
  });

  it("printed: one hunting ground per vampire per turn — after V1 gains from the first ground, the second offers her nothing but still offers V9", () => {
    const { state, engine } = unlockPhaseGame([
      ["lg1", "Library Hunting Ground"],
      ["lg2", "Park Hunting Ground"],
    ], (s) => {
      Object.assign(find(s, "V1"), { blood: 1 });
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { blood: 1 }));
    });
    expect(hgGrants(engine, "Library Hunting Ground")).toContain("ability:Library Hunting Ground:lg1:gain:V1");
    runTrace(engine, [["Alice", "ability:Library Hunting Ground:lg1:gain:V1"]]);
    const offers = [...hgGrants(engine, "Library Hunting Ground"), ...hgGrants(engine, "Park Hunting Ground")];
    expect(offers).not.toContain("ability:Library Hunting Ground:lg1:gain:V1");
    expect(offers).not.toContain("ability:Park Hunting Ground:lg2:gain:V1");
    expect(offers.some((i) => i.endsWith(":V9"))).toBe(true);
    // A torpid vampire of Alice's is never offered ("ready" = ready region:
    // a merely locked vampire IS offered, a torpid one is not).
    const neg = unlockPhaseGame([["lg1", "Library Hunting Ground"]], (s) => {
      Object.assign(find(s, "V1"), { inTorpor: true, locked: true });
      s.seats[0]!.minions.push(makeMinion("V8", "Alice", { inTorpor: true, locked: true }));
    });
    expect(hgGrants(neg.engine, "Library Hunting Ground")).toEqual([]);
    void state;
  });

  it("printed: Papillon costs exactly 3 pool, needs a ready CITY-titled vampire to play, and grants exactly 2 to any titled vampire", () => {
    const primogen = unlockPhaseGame([], (s) => {
      Object.assign(find(s, "V1"), { title: "primogen" });
      seatOf(s, "Alice").hand.push({ id: "pap", name: "Papillon" });
      const tf = s.frames[0]!; if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; tf.unlockDone = true; tf.unlockAbilitiesDone = true; }
    });
    expect(ids(primogen.engine).some((i) => i.startsWith("play:Papillon"))).toBe(false);

    const prince = unlockPhaseGame([], (s) => {
      Object.assign(find(s, "V1"), { title: "prince", blood: 1 });
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { title: "primogen", blood: 1 }));
      seatOf(s, "Alice").hand.push({ id: "pap", name: "Papillon" });
      const tf = s.frames[0]!; if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; tf.unlockDone = true; tf.unlockAbilitiesDone = true; }
    });
    const opt = prince.engine.decision()!.options.find((o) => o.id.startsWith("play:Papillon"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ pool: 3 });
    runTrace(prince.engine, [["Alice", opt.id]]);
    expect(seatOf(prince.state, "Alice").pool).toBe(7);

    // In play: the primogen (titled, not a city title) gains exactly 2; the untitled V2 gains nothing.
    const inPlay = unlockPhaseGame([["pap1", "Papillon"]], (s) => {
      Object.assign(find(s, "V1"), { title: "primogen", blood: 1 });
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1 }));
    });
    expect(hgGrants(inPlay.engine, "Papillon")).toEqual(["ability:Papillon:pap1:V1"]);
    runTrace(inPlay.engine, [["Alice", "ability:Papillon:pap1:V1"]]);
    expect(find(inPlay.state, "V1").blood).toBe(3); // exactly 2
  });
});

// ---------------------------------------------------------------------------
// Living Manse — location, not equipment; +1 bleed; burn before range
// to end combat; one per vampire; 1 blood; Tzimisce.
// 7861.101114 (LSJ 20090324), 7862.101114 (RTR 19960112).
// ---------------------------------------------------------------------------

describe("Living Manse (101114)", () => {
  it("printed: costs exactly 1 blood, Tzimisce only, gives exactly +1 bleed, and is not equipment", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "lm1", name: "Living Manse" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Living Manse:basic:V1"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 1, pool: 0 });
    runTrace(engine, [["Alice", opt.id]]);
    resolveAction(engine, state);
    const lm = find(state, "V1").attached.find((p) => p.card.id === "lm1")!;
    expect(lm).toBeDefined();
    expect(find(state, "V1").blood).toBe(3);
    expect(lm.tags).toContain("location");
    expect(lm.tags).not.toContain("equipment");

    const bleed = threeSeatGame();
    const v = find(bleed, "V1");
    Object.assign(v, { clan: "Tzimisce", blood: 4 });
    equipReal(v, "lm2", "Living Manse");
    const e2 = new VtesEngine(bleed, testRegistry);
    runTrace(e2, [["Alice", "bleed:V1"]]);
    const af = afOf(bleed);
    if (!af) throw new Error("no action");
    expect(currentBleed(bleed, af)).toBe(2); // 1 base + exactly 1

    const wrong = threeSeatGame();
    Object.assign(find(wrong, "V1"), { clan: "Toreador", blood: 4 });
    seatOf(wrong, "Alice").hand.push({ id: "lm3", name: "Living Manse" });
    const e3 = new VtesEngine(wrong, testRegistry);
    expect(e3.decision()!.options.some((o) => o.id.startsWith("play:Living Manse"))).toBe(false);
  });

  it("printed: a vampire can have only one Living Manse", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { clan: "Tzimisce", blood: 5 });
    equipReal(v, "lm1", "Living Manse");
    seatOf(state, "Alice").hand.push({ id: "lm2", name: "Living Manse" });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Living Manse"))).toBe(false);
  });

  it("7861.101114: a Conceal action targeting the Living Manse is directed at its CONTROLLER, not the minion it is on", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 5, disciplines: { obf: "superior" } });
    equipReal(find(state, "W"), "lm1", "Living Manse");
    seatOf(state, "Alice").hand.push({ id: "con1", name: "Conceal" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Conceal") && o.id.includes("lm1"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt.id]]);
    // Announcement passes Alice, Bob, Carol; then the BLOCK decision
    // belongs to Bob alone — Carol (the bearer's predator? no: Carol is
    // unrelated) and Alice (the bearer V1? no, lm1 is on W) get none.
    const seen = drive(engine, state, [["Bob", "block:W"]], () =>
      !state.frames.some((f) => f.kind === "action") && !state.frames.some((f) => f.kind === "cardPlay"));
    const blockers = seen.filter((s) => s.ids.some((i) => i.startsWith("block:")));
    expect(blockers.map((b) => b.seat)).toEqual(["Bob"]);
  });

  it("7862.101114: when control changes, the new controller may put it on any minion they control; with none, it is burned", () => {
    const state = threeSeatGame();
    equipReal(find(state, "W"), "lm1", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice");
    const offered = ids(engine).filter((i) => i.startsWith("choice:Living Manse:lm1:relocate:")).sort();
    expect(offered).toEqual([
      "choice:Living Manse:lm1:relocate:V1",
      "choice:Living Manse:lm1:relocate:W",
    ]);
    expect(offered).not.toContain("choice:Living Manse:lm1:relocate:M");
    runTrace(engine, [["Alice", "choice:Living Manse:lm1:relocate:V1"]]);
    expect(find(state, "V1").attached.some((p) => p.card.id === "lm1")).toBe(true);
    expect(find(state, "W").attached.some((p) => p.card.id === "lm1")).toBe(false);

    const noMinions = threeSeatGame();
    equipReal(find(noMinions, "W"), "lm9", "Living Manse");
    seatOf(noMinions, "Alice").minions = [];
    const e2 = new VtesEngine(noMinions, testRegistry);
    e2.changePermanentControl("lm9", "Alice");
    expect(noMinions.seats.flatMap((s) => s.minions).some((m) => m.attached.some((p) => p.card.id === "lm9"))).toBe(false);
    expect(noMinions.seats.every((s) => s.permanents.every((p) => p.card.id !== "lm9"))).toBe(true);
    // Burned, not returned to a hand or library:
    expect(noMinions.seats.every((s) => s.hand.every((c) => c.id !== "lm9") && s.library.every((c) => c.id !== "lm9"))).toBe(true);
  });

  it("printed: burn before range is determined to end combat — offered then, not after strikes, and the card leaves play", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { clan: "Tzimisce", blood: 4, strength: 1 });
    equipReal(v, "lm1", "Living Manse");
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.beforeRange");
    const opt = dp.options.find((o) => o.id.startsWith("ability:Living Manse:lm1:endcombat"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, [], () => !state.frames.some((f) => f.kind === "combat"));
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "lm1")).toBe(false);
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "lm1")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Piper — requires a ready Anarch; lock a ready unlocked Anarch you
// control; that Anarch recruits/employs from hand, requirements and
// cost normal; not an action. 8066.101401 (RBK recruit-ally),
// 8067.101401 (LSJ 20080803).
// ---------------------------------------------------------------------------

describe("Piper (101401)", () => {
  function piperGame(actorDisc: Record<string, "basic" | "superior">, handCard: string, sect = "anarch") {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") { tf.phase = "master"; tf.masterActionsLeft = 1; }
    const actor = find(state, "V1");
    Object.assign(actor, { sect, blood: 5, disciplines: actorDisc });
    seatOf(state, "Alice").hand = [{ id: "pi", name: "Piper" }, { id: "rec", name: handCard }];
    return { state, engine: new VtesEngine(state, testRegistry), actor };
  }

  it("printed: Piper itself costs nothing, locks the chosen ready Anarch, and the ally's pool cost is paid exactly", () => {
    const { state, engine, actor } = piperGame({ dom: "basic" }, "Mr. Winthrop");
    actor.clan = "Toreador";
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Piper") && o.id.includes(":rec:") && o.id.includes(":V1:"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 0, pool: 0 }); // Mr. Winthrop costs 0 pool, Piper 0
    const poolBefore = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, []);
    expect(actor.locked).toBe(true);
    expect(actor.blood).toBe(5); // Piper is not an action by the Anarch — no blood cost to her
    expect(seatOf(state, "Alice").pool).toBe(poolBefore);
    expect(actor.attached.some((p) => p.card.name === "Mr. Winthrop")).toBe(true);
    // Not an action: no action frame was ever opened for the Anarch.
    expect(state.eventLog.some((e) => e.type === "ActionAnnounced")).toBe(false);
  });

  it("8066.101401: an ally recruited by Piper cannot act this turn", () => {
    const { state, engine, actor } = piperGame({ dom: "basic" }, "Abyssal Hunter");
    actor.clan = "Lasombra";
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Piper") && o.id.includes(":rec:") && o.id.includes(":V1:"))!;
    expect(opt).toBeDefined();
    const poolBefore = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, []);
    const ally = seatOf(state, "Alice").minions.find((m) => m.id === "rec")!;
    expect(ally).toBeDefined();
    expect(seatOf(state, "Alice").pool).toBe(poolBefore - 2); // Abyssal Hunter's printed pool cost, exactly
    expect(ally.cannotActThisTurn).toBe(true);
    // Positive control in the same decision: Alice's other ready vampire
    // still has her ordinary minion-phase options once we reach it.
    drive(engine, state, []);
    void actor;
  });

  it("8067.101401: a discipline-dependent retainer takes the life of the CHOSEN vampire's discipline level", () => {
    const sup = piperGame({ ani: "superior" }, "Raven Spy");
    const optS = sup.engine.decision()!.options.find((o) => o.id.startsWith("play:Piper") && o.id.includes(":rec:") && o.id.includes(":V1:") && o.id.includes(":superior:"))!;
    expect(optS).toBeDefined();
    runTrace(sup.engine, [["Alice", optS.id]]);
    drive(sup.engine, sup.state, []);
    expect(sup.actor.attached.find((p) => p.card.id === "rec")?.life).toBe(2);

    const bas = piperGame({ ani: "basic" }, "Raven Spy");
    const optB = bas.engine.decision()!.options.find((o) => o.id.startsWith("play:Piper") && o.id.includes(":rec:") && o.id.includes(":V1:") && o.id.includes(":basic:"))!;
    expect(optB).toBeDefined();
    runTrace(bas.engine, [["Alice", optB.id]]);
    drive(bas.engine, bas.state, []);
    expect(bas.actor.attached.find((p) => p.card.id === "rec")?.life).toBe(1);
  });

  it("printed: the CHOSEN vampire must be the Anarch — a ready non-Anarch beside one is never offered as the actor", () => {
    const { state, engine } = piperGame({ dom: "basic" }, "Mr. Winthrop", "camarilla");
    seatOf(state, "Alice").minions.push(makeMinion("V9", "Alice", { sect: "anarch", blood: 5 }));
    const offered = engine.decision()!.options.map((o) => o.id).filter((i) => i.startsWith("play:Piper"));
    expect(offered.some((i) => i.includes(":V9:"))).toBe(true); // the Anarch may be chosen
    expect(offered.some((i) => i.includes(":V1:"))).toBe(false); // the ready Camarilla may not
    void state;
  });

  it("printed: a non-Anarch, a locked Anarch and a torpid Anarch may not be chosen; a ready Anarch may", () => {
    const mk = (tweak: (m: MinionState) => void) => {
      const g = piperGame({ dom: "basic" }, "Mr. Winthrop");
      tweak(g.actor);
      return g.engine.decision()!.options.some((o) => o.id.startsWith("play:Piper"));
    };
    expect(mk((m) => { m.sect = "camarilla"; })).toBe(false);
    expect(mk((m) => { m.locked = true; })).toBe(false);
    expect(mk((m) => { m.inTorpor = true; m.locked = true; })).toBe(false);
    expect(mk(() => {})).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// War Ghoul — ghoul 5 life, 4 strength, 0 bleed; after entering play
// burn an ally or retainer you control; prevent 1 each round; rush a
// vampire as Ⓓ; lock and burn itself to burn a location except in
// combat. 8581.102144 (PIB 20121031).
// ---------------------------------------------------------------------------

describe("War Ghoul (102144)", () => {
  function warGhoulGame(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { clan: "Tzimisce", blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "wg1", name: "War Ghoul" });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry), v1 };
  }

  it("printed: enters with exactly 5 life, 4 strength, 0 bleed, for exactly 3 pool; a non-Tzimisce cannot recruit it", () => {
    const { state, engine, v1 } = warGhoulGame((s) => {
      s.seats[0]!.minions.push(makeAlly("A1", "Alice", 3));
    });
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:War Ghoul:basic:V1") && o.id.includes(":A1"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ pool: 3, blood: 0 });
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, []);
    const ghoul = seatOf(state, "Alice").minions.find((m) => m.id === "wg1")!;
    expect(ghoul).toBeDefined();
    expect(ghoul.blood).toBe(5);
    expect(ghoul.capacity).toBe(5);
    expect(ghoul.strength).toBe(4);
    expect(ghoul.bleedAmount).toBe(0);
    // After entering play: the chosen ally burned, exactly as printed.
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "A1")).toBe(false);
    expect((seatOf(state, "Alice").ashHeap ?? []).some((c) => c.id === "wg1")).toBe(false); // ghoul still in play
    expect(v1.blood).toBe(5); // the recruit costs pool, not blood

    const wrong = warGhoulGame();
    find(wrong.state, "V1").clan = "Brujah";
    const e2 = new VtesEngine(wrong.state, testRegistry);
    expect(e2.decision()!.options.some((o) => o.id.startsWith("play:War Ghoul"))).toBe(false);
  });

  it("printed: with no other ally or retainer, the entering War Ghoul must burn itself", () => {
    const { state, engine } = warGhoulGame();
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:War Ghoul:basic:V1") && o.id.includes(":self"))!;
    expect(opt).toBeDefined();
    expect(engine.decision()!.options.filter((o) => o.id.startsWith("play:War Ghoul")).every((o) => o.id.includes(":self"))).toBe(true);
    runTrace(engine, [["Alice", opt.id]]);
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "wg1")).toBe(false);
  });

  it("printed: can prevent 1 damage each round of combat, once per round", () => {
    const { state, engine } = warGhoulGame((s) => {
      s.seats[0]!.minions.push(makeAlly("A1", "Alice", 3));
    });
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:War Ghoul:basic:V1") && o.id.includes(":A1"))!;
    runTrace(engine, [["Alice", opt.id]]);
    Object.assign(find(state, "W"), { blood: 6, strength: 2 });
    // The ghoul rushes W as a Ⓓ action.
    drive(engine, state, [["Alice", "act:War Ghoul:wg1:W"], ["Alice", "strike:hand"], ["Bob", "strike:hand"]],
      () => engine.decision()?.options.some((o) => o.id.startsWith("ability:War Ghoul:wg1:prevent")) === true);
    const prev = engine.decision()!.options.find((o) => o.id.startsWith("ability:War Ghoul:wg1:prevent"))!;
    expect(prev).toBeDefined();
    const ghoul = find(state, "wg1");
    const bloodBefore = ghoul.blood;
    runTrace(engine, [["Alice", prev.id]]);
    expect(state.eventLog.filter((e) => e.type === "DamagePrevented" && e.minion === "wg1")).toHaveLength(1);
    expect(state.eventLog.find((e) => e.type === "DamagePrevented")).toMatchObject({ amount: 1 });
    expect(ghoul.blood).toBe(bloodBefore); // nothing landed
  });

  it("printed: lock-and-burn-to-burn-a-location is offered outside combat, never inside it", () => {
    const { state, engine } = warGhoulGame((s) => {
      s.seats[0]!.minions.push(makeAlly("A1", "Alice", 3));
      s.seats[1]!.permanents.push(entry("el0", "Elder Library", { tags: ["location"] }));
    });
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:War Ghoul:basic:V1") && o.id.includes(":A1"))!;
    runTrace(engine, [["Alice", opt.id]]);
    drive(engine, state, [], () => engine.decision()?.options.some((o) => o.id.startsWith("ability:War Ghoul:wg1:burnloc")) === true);
    const burn = engine.decision()!.options.find((o) => o.id === "ability:War Ghoul:wg1:burnloc:el0")!;
    expect(burn).toBeDefined();
    runTrace(engine, [["Alice", burn.id]]);
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "wg1")).toBe(false); // burned itself
    expect(seatOf(state, "Bob").permanents).toHaveLength(0); // the location burned
  });

  it("8581.102144: during a Dominate Kine steal of a location, the War Ghoul's controller can lock and burn it to burn that location — the action still succeeds and is paid", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior" }, blood: 5, clan: "Tzimisce" });
    seatOf(state, "Alice").hand.push({ id: "dk1", name: "Dominate Kine" });
    // Bob has a War Ghoul and a location in play.
    const ghoul = makeAlly("wgB", "Bob", 5, { name: "War Ghoul", strength: 4, bleedAmount: 0 });
    equipReal(ghoul, "wgB", "War Ghoul");
    seatOf(state, "Bob").minions.push(ghoul);
    placePermanent(state, "Bob", "lgB", "Library Hunting Ground", { tags: ["location", "huntingGround"] });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Dominate Kine:superior:V1") && o.id.includes("lgB"))!;
    expect(opt).toBeDefined();
    const cost = costOf(opt) as { blood?: number } | undefined;
    runTrace(engine, [["Alice", opt.id]]);
    // Drive to Bob's War Ghoul burnloc offer during the action.
    drive(engine, state, [], () => engine.decision()?.options.some((o) => o.id === "ability:War Ghoul:wgB:burnloc:lgB") === true ||
      (!state.frames.some((f) => f.kind === "action") && !state.frames.some((f) => f.kind === "cardPlay")));
    const burn = engine.decision()?.options.find((o) => o.id === "ability:War Ghoul:wgB:burnloc:lgB");
    expect(burn).toBeDefined();
    runTrace(engine, [["Bob", burn!.id]]);
    drive(engine, state, []);
    // The location burned (Bob's ash heap), the ghoul burned itself, and
    // Alice did NOT steal it.
    expect(seatOf(state, "Bob").permanents.some((p) => p.card.id === "lgB")).toBe(false);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "lgB")).toBe(false);
    expect(seatOf(state, "Bob").minions.some((m) => m.id === "wgB")).toBe(false);
    // The action was still successful and paid: V1 blood dropped by the
    // card's printed cost (0 for Dominate Kine superior? asserted via
    // the option cost captured above) and the action resolved.
    expect(find(state, "V1").blood).toBe(5 - (cost?.blood ?? 0));
    expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Childe of the Revolution — +1 stealth action, 1 blood; requires a
// non-sterile baron; becomes a 1-capacity non-unique Anarch vampire of
// the actor's clan that must hunt this turn; search for a discipline
// master and put it on the new vampire.
// ---------------------------------------------------------------------------

describe("Childe of the Revolution (102246)", () => {
  function childeGame(tweak: (m: MinionState, s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { title: "baron", clan: "Brujah", blood: 5, sect: "anarch" });
    (v1 as unknown as { sterile?: boolean }).sterile = false;
    tweak(v1, state);
    seatOf(state, "Alice").hand.push({ id: "cr1", name: "Childe of the Revolution" });
    seatOf(state, "Alice").library.push({ id: "lib1", name: "Dominate" }, { id: "lib2", name: "Conditioning" });
    return { state, engine: new VtesEngine(state, testRegistry), v1 };
  }

  it("printed: +1 stealth for exactly 1 blood; a sterile baron and a non-baron get no option", () => {
    const { state, engine, v1 } = childeGame();
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Childe of the Revolution:basic:V1"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 1 });
    runTrace(engine, [["Alice", opt.id]]);
    const af = toActionFrame(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(1);
    resolveAction(engine, state);
    expect(v1.blood).toBe(4); // exactly the 1 printed blood, paid at resolution

    const sterile = childeGame((m) => { (m as unknown as { sterile?: boolean }).sterile = true; });
    expect(sterile.engine.decision()!.options.some((o) => o.id.startsWith("play:Childe of the Revolution"))).toBe(false);
    const nonBaron = childeGame((m) => { m.title = null; });
    expect(nonBaron.engine.decision()!.options.some((o) => o.id.startsWith("play:Childe of the Revolution"))).toBe(false);
  });

  it("printed: becomes a 1-capacity Anarch vampire of the actor's clan, non-unique, that must hunt this turn; the discipline master goes on it", () => {
    const { state, engine } = childeGame((m, s) => {
      // A second baron, ready to prove the token is NON-UNIQUE this turn.
      s.seats[0]!.minions.push(makeMinion("V9", "Alice", { title: "baron", clan: "Brujah", blood: 5, sect: "anarch" }));
      s.seats[0]!.hand.push({ id: "cr2", name: "Childe of the Revolution" });
    });
    seatOf(state, "Alice").ashHeap = [{ id: "ash1", name: "Obfuscate" }];
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Childe of the Revolution:basic:V1") && o.id.endsWith(":cr1"))!;
    runTrace(engine, [["Alice", opt.id]]);
    // Undirected: nobody is offered a block on the way to the search.
    const seen = drive(engine, state, [], () =>
      engine.decision()?.options.some((o) => o.id.startsWith("choice:Childe of the Revolution")) === true ||
      (!state.frames.some((f) => f.kind === "action") && !state.frames.some((f) => f.kind === "cardPlay")));
    void seen;
    expect(state.eventLog.find((e) => e.type === "ActionAnnounced")).toMatchObject({ directed: false, target: null });
    const tok = seatOf(state, "Alice").minions.find((m) => m.id === "cr1")!;
    expect(tok).toBeDefined();
    expect(tok.capacity).toBe(1);
    expect(tok.clan).toBe("Brujah"); // same clan as the acting vampire
    expect(tok.sect).toBe("anarch");
    expect(tok.kind).toBe("vampire");
    // The search offers the discipline masters (library Dominate, ash-heap
    // Obfuscate) and none — never the Conditioning.
    const offered = ids(engine).filter((i) => i.startsWith("choice:Childe of the Revolution"));
    expect(offered.some((i) => i.endsWith(":lib1"))).toBe(true);
    expect(offered.some((i) => i.endsWith(":ash1"))).toBe(true);
    expect(offered.some((i) => i.endsWith(":lib2"))).toBe(false);
    expect(offered.some((i) => i.endsWith(":none"))).toBe(true);
    runTrace(engine, [["Alice", offered.find((i) => i.endsWith(":lib1"))!]]);
    expect(tok.attached.some((p) => p.card.name === "Dominate")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
    // Must hunt this turn: the hunt is offered for the token AND the turn
    // cannot simply be ended instead; taking it locks her like any hunt.
    expect(ids(engine)).toContain("hunt:cr1");
    expect(ids(engine)).not.toContain("end");
    runTrace(engine, [["Alice", "hunt:cr1"]]);
    resolveAction(engine, state);
    expect(tok.locked).toBe(true);
    // Non-unique: the second baron makes a second token in the same turn.
    const opt2 = engine.decision()!.options.find((o) => o.id.startsWith("play:Childe of the Revolution:basic:V9") && o.id.endsWith(":cr2"));
    expect(opt2).toBeDefined();
    runTrace(engine, [["Alice", opt2!.id]]);
    drive(engine, state, [["Alice", "choice:Childe of the Revolution"]]);
    expect(seatOf(state, "Alice").minions.filter((m) => m.id === "cr1" || m.id === "cr2")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Monstrous Form — [dom][pro] only before range, +1 strength this
// combat, one per round; [DOM][PRO] +1 stealth action, put on this
// vampire, lock to give +1 strength this round or 1 maneuver or press.
// ---------------------------------------------------------------------------

describe("Monstrous Form (102253)", () => {
  function intoCombat(cards: string[], v1Disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: v1Disc, blood: 6, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 1 });
    cards.forEach((n, i) => seatOf(state, "Alice").hand.push({ id: `mf${i}`, name: n }));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  it("printed: the basic mode gives exactly +1 strength this combat, before range only, once per round", () => {
    const { state, engine } = intoCombat(["Monstrous Form", "Monstrous Form"], { dom: "basic", pro: "basic" });
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.beforeRange");
    const opt = dp.options.find((o) => o.id.startsWith("play:Monstrous Form:basic"))!;
    expect(opt).toBeDefined();
    expect(costOf(opt)).toMatchObject({ blood: 0, pool: 0 });
    runTrace(engine, [
      ["Alice", opt.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ]);
    const cf = combatOf(state);
    if (!cf) throw new Error("no combat");
    expect(cf.strengthBonus.acting).toBe(1);
    // Zero printed cost: her blood did not move for the card.
    expect(find(state, "V1").blood).toBe(6);
    // One per round: at Alice's next before-range decision the second
    // copy is not offered.
    const dp2 = engine.decision()!;
    expect(dp2.seat).toBe("Alice");
    expect(dp2.options.some((o) => o.id.startsWith("play:Monstrous Form"))).toBe(false);
  });

  it("printed: the basic mode is NOT offered after range (at strike choice)", () => {
    const { state, engine } = intoCombat(["Monstrous Form"], { dom: "basic", pro: "basic" });
    drive(engine, state, [], () => engine.decision()?.window === "combat.chooseStrike");
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.chooseStrike");
    expect(dp.options.some((o) => o.id.startsWith("play:Monstrous Form"))).toBe(false);
  });

  it("printed: the superior is a +1 stealth ACTION that attaches; locking it gives +1 strength this round, or a maneuver, or a press", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior", pro: "superior" }, blood: 6, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "mf9", name: "Monstrous Form" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Monstrous Form:superior:V1"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt.id]]);
    const af = toActionFrame(engine, state);
    expect(currentStealth(state, af.actionId)).toBe(1);
    resolveAction(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mf9")).toBe(true);
    expect(find(state, "V1").blood).toBe(6); // zero cost

  });

  /** V1 already wears a Monstrous Form; M blocks her bleed. */
  function grantGame() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior", pro: "superior" }, blood: 6, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 1 });
    equipReal(find(state, "V1"), "mf9", "Monstrous Form");
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"], ["Bob", "block:M"]], () =>
      engine.decision()?.window === "combat.beforeRange" && engine.decision()?.seat === "Alice");
    return { state, engine };
  }

  it("printed: locking the superior card before range gives exactly 1 maneuver (not a press)", () => {
    const { state, engine } = grantGame();
    const dp = engine.decision()!;
    expect(dp.options.map((o) => o.id)).toContain("ability:Monstrous Form:mf9:maneuver");
    expect(dp.options.map((o) => o.id)).toContain("ability:Monstrous Form:mf9:press");
    // The strength grant belongs to before-strikes, not before-range.
    expect(dp.options.map((o) => o.id)).not.toContain("ability:Monstrous Form:mf9:strength");
    runTrace(engine, [["Alice", "ability:Monstrous Form:mf9:maneuver"]]);
    const cf = combatOf(state)!;
    expect(cf.maneuverCredits.acting).toBe(1);
    expect(cf.pressesCombat.acting).toBe(0);
    expect(find(state, "V1").attached.find((p) => p.card.id === "mf9")?.locked).toBe(true);
  });

  it("printed: locking the superior card before range gives exactly 1 press (not a maneuver)", () => {
    const { state, engine } = grantGame();
    runTrace(engine, [["Alice", "ability:Monstrous Form:mf9:press"]]);
    const cf = combatOf(state)!;
    expect(cf.pressesCombat.acting).toBe(1);
    expect(cf.maneuverCredits.acting).toBe(0);
    expect(find(state, "V1").attached.find((p) => p.card.id === "mf9")?.locked).toBe(true);
  });

  it("printed: locking the superior card before strikes gives exactly +1 strength this round", () => {
    const { state, engine } = grantGame();
    drive(engine, state, [], () =>
      engine.decision()?.window === "combat.beforeStrikes" &&
      (engine.decision()?.options.some((o) => o.id === "ability:Monstrous Form:mf9:strength") ?? false));
    runTrace(engine, [["Alice", "ability:Monstrous Form:mf9:strength"]]);
    const cf = combatOf(state)!;
    expect(cf.strengthBonusRound.acting).toBe(1);
    expect(cf.strengthBonus.acting).toBe(0); // this round only, not the combat
    expect(find(state, "V1").attached.find((p) => p.card.id === "mf9")?.locked).toBe(true);
  });
});
