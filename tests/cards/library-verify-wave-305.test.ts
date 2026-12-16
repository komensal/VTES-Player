/**
 * Verification wave 305 — crypt G6/G5 vampires Rayne, Siarhei Levchenko,
 * Crow, Dario Ziggler, Hanna Nokelainen, Indira, Joaquín de Cádiz,
 * Kamile Paukstys, Martina Srnankova, Massimiliano, Nathan Turner,
 * Ruslan Fedorenko, Aluc Romas de Leon, Crystal Lynn, Doctor Morocco,
 * Elisha Tucker, Faruq Abd al-Qadir, Hesha Ruhadze, Jenny Silver,
 * Marcel, Melech (4.2, 4.52, 4.57-4.59, 4.61, 4.63, 4.65-4.68, 4.70,
 * 4.72, 4.75-4.78, 4.81, 4.85-4.87); library Revelation of the Serpent
 * (3.2230 + ruling 8644.102233) and Haqim's Law: Retribution
 * (3.2223 + rulings 8638.102226, 8639.102226, 8640.102226; Mask of a
 * Thousand Faces takeover is implemented in wave 311).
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
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 500; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "press:end") ?? ids.find((id) => id === "end") ?? ids[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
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
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const turnFrame = (state: GameState) => {
  const tf = state.frames.find((f) => f.kind === "turn");
  if (!tf || tf.kind !== "turn") throw new Error("no turn frame");
  return tf;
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
function attach(m: MinionState, id: string, name: string, statics: PermanentStatics, tags: string[] = []) {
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
function giveIntercept1(m: MinionState): void {
  m.attached.push({
    card: { id: `int-${m.id}`, name: "Fixture Intercept" },
    locked: false,
    usedThisPhase: false,
    statics: { intercept: 1 },
    tags: [],
  } as PermanentInPlay);
}

// ---------------------------------------------------------------------------
// Crypt metadata (all twenty) + the bare sect/title vampires
// ---------------------------------------------------------------------------

describe("crypt metadata (Rayne … Melech)", () => {
  const cards = [
    [201610, "Rayne (G6)", "Brujah", 2, "anarch", null, undefined, { pot: "basic" }],
    [201612, "Siarhei Levchenko (G6)", "Brujah", 5, "anarch", null, undefined, { pot: "basic", cel: "superior", pre: "superior" }],
    [200303, "Crow (G5)", "Gangrel", 5, "anarch", null, undefined, { for: "basic", pro: "basic", tha: "basic", ani: "superior" }],
    [201583, "Dario Ziggler (G6)", "Gangrel", 5, "anarch", null, undefined, { ani: "basic", pro: "basic", tha: "basic", for: "superior" }],
    [201590, "Hanna Nokelainen (G6)", "Gangrel", 4, "anarch", null, undefined, { ani: "basic", for: "basic", pro: "basic" }],
    [201592, "Indira (G6)", "Gangrel", 3, "anarch", null, undefined, { pro: "superior" }],
    [201595, "Joaquín de Cádiz (G6)", "Gangrel", 3, "anarch", null, undefined, { for: "basic", pro: "basic" }],
    [201597, "Kamile Paukstys (G6)", "Gangrel", 5, "anarch", null, undefined, { ani: "basic", for: "basic", pro: "superior" }],
    [201601, "Martina Srnankova (G6)", "Gangrel", 6, "anarch", null, undefined, { ani: "basic", for: "superior", pro: "superior" }],
    [201602, "Massimiliano (G6)", "Gangrel", 7, "anarch", "baron", "Belo Horizonte", { pro: "basic", ani: "superior", for: "superior" }],
    [201606, "Nathan Turner (G6)", "Gangrel", 4, "anarch", null, undefined, { ani: "basic", pro: "superior" }],
    [201611, "Ruslan Fedorenko (G6)", "Gangrel", 2, "anarch", null, undefined, { pro: "basic" }],
    [201577, "Aluc Romas de Leon (G6)", "Ministry", 5, "anarch", null, undefined, { aus: "basic", obf: "basic", pro: "basic", pre: "superior" }],
    [201582, "Crystal Lynn (G6)", "Ministry", 6, "anarch", null, undefined, { obf: "superior", pre: "superior", pro: "superior" }],
    [201584, "Doctor Morocco (G6)", "Ministry", 5, "anarch", null, undefined, { cel: "basic", obf: "basic", pre: "basic", pro: "superior" }],
    [201586, "Elisha Tucker (G6)", "Ministry", 6, "anarch", "baron", "Pittsburgh", { cel: "basic", obf: "basic", pro: "basic", pre: "superior" }],
    [201588, "Faruq Abd al-Qadir (G6)", "Ministry", 8, "anarch", null, undefined, { cel: "basic", obf: "basic", pot: "superior", pre: "superior", pro: "superior" }],
    [201591, "Hesha Ruhadze (G6)", "Ministry", 7, "anarch", null, undefined, { ani: "basic", aus: "basic", obf: "basic", pre: "superior", pro: "superior" }],
    [201593, "Jenny Silver (G6)", "Ministry", 5, "anarch", null, undefined, { obf: "basic", pre: "superior", pro: "superior" }],
    [201600, "Marcel (G6)", "Ministry", 4, "anarch", null, undefined, { obf: "basic", pre: "basic", pro: "basic" }],
    [201603, "Melech (G6)", "Ministry", 4, "anarch", null, undefined, { pro: "basic", obf: "superior" }],
  ] as const;

  it("printed: imports the printed clan, capacity, sect, title, title city and disciplines", () => {
    for (const [id, name, clan, capacity, sect, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan, capacity, sect, title, disciplines, hasUnimplementedAbility: false });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });

  it("printed: the bare sect/title vampires invent no ability (empty statics, no ability offered)", () => {
    const bare = ["Rayne (G6)", "Siarhei Levchenko (G6)", "Crow (G5)", "Dario Ziggler (G6)", "Hanna Nokelainen (G6)",
      "Indira (G6)", "Joaquín de Cádiz (G6)", "Nathan Turner (G6)", "Ruslan Fedorenko (G6)", "Aluc Romas de Leon (G6)",
      "Crystal Lynn (G6)", "Doctor Morocco (G6)", "Elisha Tucker (G6)", "Jenny Silver (G6)", "Marcel (G6)", "Melech (G6)"];
    for (const name of bare) {
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      const seen = drive(engine, state, [["Alice", "bleed:V1"]]);
      expect(seen.some((s) => s.ids.some((i) => i.startsWith(`ability:${name}`))), name).toBe(false);
      expect(seen.some((s) => s.ids.some((i) => i.includes(":discardFor:"))), name).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// Kamile Paukstys — "Anarch: +1 bleed."
// ---------------------------------------------------------------------------

describe("Kamile Paukstys (201597)", () => {
  function bleedWith(crypt: boolean): number {
    const state = threeSeatGame();
    const v = find(state, "V1");
    if (crypt) giveCrypt(v, "Kamile Paukstys (G6)");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    return currentBleed(state, af);
  }

  it("printed: bleeds for exactly 2 (+1), control vampire for 1", () => {
    expect(bleedWith(true)).toBe(2);
    expect(bleedWith(false)).toBe(1);
  });

  it("printed: the +1 bleed burns 2 pool on resolution and moves no blood", () => {
    const state = threeSeatGame();
    const v = giveCrypt(find(state, "V1"), "Kamile Paukstys (G6)");
    const blood = v.blood;
    const bobPool = seatOf(state, "Bob").pool;
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"]]);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);
    expect(v.blood).toBe(blood);
  });
});

// ---------------------------------------------------------------------------
// Martina Srnankova — "Anarch: Martina gets +1 intercept during bleed actions."
// ---------------------------------------------------------------------------

describe("Martina Srnankova (201601)", () => {
  function interceptDuring(cryptName: string | null, action: string, torpor = false): number {
    const state = threeSeatGame();
    const target = find(state, "W");
    if (cryptName) giveCrypt(target, cryptName);
    if (torpor) target.inTorpor = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", action]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    return currentIntercept(state, af.actionId, "W");
  }

  it("printed: +1 intercept during a bleed action (exactly 1 above control)", () => {
    const withBleed = interceptDuring("Martina Srnankova (G6)", "bleed:V1");
    const control = interceptDuring(null, "bleed:V1");
    expect(withBleed).toBe(control + 1);
  });

  it("printed: no intercept bonus during a hunt (negative space)", () => {
    const hunt = interceptDuring("Martina Srnankova (G6)", "hunt:V1");
    const huntControl = interceptDuring(null, "hunt:V1");
    expect(hunt).toBe(huntControl);
  });

  it("printed: a torpid Martina is never offered the block at all", () => {
    for (const torpor of [false, true]) {
      const state = threeSeatGame();
      const w = giveCrypt(find(state, "W"), "Martina Srnankova (G6)");
      if (torpor) w.inTorpor = true;
      const engine = new VtesEngine(state, testRegistry);
      const seen = drive(engine, state, [["Alice", "bleed:V1"]]);
      const offered = seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("block:W")));
      expect(offered, torpor ? "torpor" : "ready").toBe(!torpor);
    }
  });
});

// ---------------------------------------------------------------------------
// Massimiliano — "Anarch Baron of Belo Horizonte: +1 strength."
// Faruq Abd al-Qadir — "+1 strength" half.
// ---------------------------------------------------------------------------

/** Rush W with Hunter's Mark, hand-strike, report damage dealt to W. */
function rushHandDamage(cryptName: string | null): number {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  if (cryptName) giveCrypt(v1, cryptName);
  v1.disciplines = { cel: "basic", tha: "basic" };
  v1.blood = 4;
  const w = find(state, "W");
  w.blood = 6;
  state.seats[0]!.hand.push({ id: "r1", name: "Hunter's Mark" });
  const engine = new VtesEngine(state, testRegistry);
  drive(engine, state, [["Alice", "play:Hunter's Mark"]], () => {
    const dp = engine.decision();
    return !!dp?.options.some((o) => o.id === "strike:hand");
  });
  const dp = engine.decision()!;
  // The drive above stops at the first strike decision; if it stopped at the
  // rush announcement instead, answer the rush here.
  if (!dp.options.some((o) => o.id === "strike:hand")) {
    const rush = dp.options.find((o) => o.id.startsWith("play:Hunter's Mark") && o.id.includes(":W:"))!;
    runTrace(engine, [[dp.seat, rush.id]]);
  }
  for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "CombatEnded"); i++) {
    const d = engine.decision();
    if (!d) break;
    const pick =
      d.options.find((o) => o.id === "strike:hand") ??
      d.options.find((o) => o.id === "press:end") ??
      d.options.find((o) => o.id === "pass") ??
      d.options[0]!;
    runTrace(engine, [[d.seat, pick.id]]);
  }
  const dmg = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
  return dmg && dmg.type === "DamageInflicted" ? dmg.amount : 0;
}

describe("Massimiliano (201602)", () => {
  it("printed: +1 strength reaches combat damage (2), control vampire hits for 1", () => {
    expect(rushHandDamage("Massimiliano (G6)")).toBe(2);
    expect(rushHandDamage(null)).toBe(1);
  });
});

describe("Faruq Abd al-Qadir (201588)", () => {
  it("printed: +1 strength reaches combat damage (2), control vampire hits for 1", () => {
    expect(rushHandDamage("Faruq Abd al-Qadir (G6)")).toBe(2);
    expect(rushHandDamage(null)).toBe(1);
  });

  /** Is Majesty (a combat-ends strike) offered to the corrupted W? */
  function majestyOffered(controller: "Alice" | "Bob", corruption: Record<string, number>): boolean {
    const state = threeSeatGame();
    const w = find(state, "W");
    w.blood = 6;
    w.capacity = 8;
    w.disciplines = { pre: "superior", for: "superior" };
    w.corruption = corruption;
    state.seats[1]!.hand.push({ id: "ce1", name: "Majesty" });
    const v1 = find(state, "V1");
    const faruq = giveCrypt(v1, "Faruq Abd al-Qadir (G6)");
    v1.disciplines = { cel: "basic", tha: "basic" };
    v1.blood = 4;
    state.seats[0]!.hand.push({ id: "rush9", name: "Hunter's Mark" });
    if (controller === "Bob") {
      // The card's CONTROLLER is Bob now (as after Faruq is stolen) — the
      // seat the bar reads corrupted counters against. The minion stays in
      // Alice's seat only so the fixture can still announce the rush; the
      // derived bar reads the entry's controller, which is what p. 16
      // makes decisive.
      const own = faruq.attached.find((p) => p.card.name === "Faruq Abd al-Qadir (G6)")!;
      own.controller = "Bob";
    }
    const engine = new VtesEngine(state, testRegistry);
    let offered = false;
    drive(engine, state, [["Alice", "play:Hunter's Mark"]], () => {
      const d = engine.decision();
      if (!d) return true;
      if (d.options.some((o) => o.id.startsWith("play:Majesty"))) offered = true;
      return d.options.some((o) => o.id.startsWith("play:Majesty")) || (d.seat === "Bob" && d.options.some((o) => o.id === "strike:hand"));
    });
    return offered;
  }

  it("printed: 'YOUR corruption' follows Faruq's CONTROLLER, not his owner", () => {
    // Stolen Faruq (Bob controls): Alice's counters no longer bar, Bob's do.
    expect(majestyOffered("Bob", { Alice: 1 })).toBe(true);
    expect(majestyOffered("Bob", { Bob: 1 })).toBe(false);
    // Owner-controlled Faruq: Alice's counters bar (control case).
    expect(majestyOffered("Alice", { Alice: 1 })).toBe(false);
    expect(majestyOffered("Alice", { Carol: 2 })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Hesha Ruhadze (G6) — "Anarch: Hesha gets +1 bleed for each unique
// equipment attached to him."
// ---------------------------------------------------------------------------

describe("Hesha Ruhadze (201591)", () => {
  function bleedWith(setUp: (s: GameState, h: MinionState) => void): number {
    const state = threeSeatGame();
    const h = giveCrypt(find(state, "V1"), "Hesha Ruhadze (G6)");
    setUp(state, h);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = afOf(state);
    if (!af) throw new Error("no action");
    return currentBleed(state, af);
  }
  const uniqEquip = (m: MinionState, id: string, name: string) => attach(m, id, name, {}, ["equipment", "unique"]);

  it("printed: +1 bleed per unique equipment attached to Hesha (0/1/2 -> 1/2/3)", () => {
    expect(bleedWith(() => {})).toBe(1);
    expect(bleedWith((_s, h) => uniqEquip(h, "e1", "Bowl of Convergence"))).toBe(2);
    expect(bleedWith((_s, h) => { uniqEquip(h, "e1", "Bowl of Convergence"); uniqEquip(h, "e2", "Treasured Samadji"); })).toBe(3);
  });

  it("printed: non-unique equipment and unique non-equipment do not count", () => {
    expect(bleedWith((_s, h) => attach(h, "e1", ".44 Magnum", {}, ["equipment"]))).toBe(1);
    expect(bleedWith((_s, h) => attach(h, "r1", "Raven Spy", {}, ["retainer", "unique"]))).toBe(1);
  });

  it("printed: unique equipment on ANOTHER minion does not count for Hesha", () => {
    expect(bleedWith((s) => uniqEquip(find(s, "M"), "e9", "Bowl of Convergence"))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Revelation of the Serpent (102233)
// "Only usable during a bleed action.
//  [pre][pro] +1 bleed (limited), or +1 stealth and +1 bleed (limited).
//  [PRE][PRO] As above, and if the bleed is successful, this vampire can
//   burn 2 of your corruption counters from a minion controlled by the
//   target Methuselah to unlock."
// ---------------------------------------------------------------------------

describe("Revelation of the Serpent (102233)", () => {
  function revGame(disc: Record<string, string>, extra?: (s: GameState) => void) {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { blood: 3, disciplines: disc });
    state.seats[0]!.hand.push({ id: "rs1", name: "Revelation of the Serpent" });
    extra?.(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    return { state, engine, v };
  }
  const revOptions = (engine: VtesEngine) => ids(engine).filter((i) => i.includes("Revelation of the Serpent"));

  it("printed: basic [pre][pro] gives +1 bleed (limited) at zero blood cost", () => {
    const { state, engine, v } = revGame({ pre: "basic", pro: "basic" });
    expect(revOptions(engine).some((i) => i.includes(":basic:") && i.includes(":bleed"))).toBe(true);
    const bobPool = seatOf(state, "Bob").pool;
    drive(engine, state, [["Alice", "play:Revelation of the Serpent:basic:V1:bleed"]]);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);
    expect(v.blood).toBe(3);
  });

  it("printed: basic stealth variant gives +1 stealth and +1 bleed (limited)", () => {
    // Stealth is only offered when needed (p. 26): Bob must be attempting
    // the block with intercept >= stealth, so W carries 1 and blocks.
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { blood: 3, disciplines: { pre: "basic", pro: "basic" } });
    giveIntercept1(find(state, "W"));
    state.seats[0]!.hand.push({ id: "rs1", name: "Revelation of the Serpent" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", "play:Revelation of the Serpent:basic:V1:sb"],
    ], () => state.eventLog.some((e) => e.type === "StealthModified"));
    const af = afOf(state)!;
    expect(seen.some((s) => s.ids.some((i) => i.includes("Revelation of the Serpent") && i.includes(":basic:") && i.includes(":sb")))).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(currentBleed(state, af)).toBe(2);
    expect(v.blood).toBe(3);
  });

  it("printed: superior stealth variant gives +1 stealth and +1 bleed (limited)", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { blood: 3, disciplines: { pre: "superior", pro: "superior" } });
    find(state, "M").corruption = { Alice: 3 };
    giveIntercept1(find(state, "W"));
    state.seats[0]!.hand.push({ id: "rs1", name: "Revelation of the Serpent" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", "play:Revelation of the Serpent:superior:V1:sb"],
    ], () => state.eventLog.some((e) => e.type === "StealthModified"));
    const af = afOf(state)!;
    expect(seen.some((s) => s.ids.some((i) => i.includes("Revelation of the Serpent") && i.includes(":superior:") && i.includes(":sb")))).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(currentBleed(state, af)).toBe(2);
    expect(v.blood).toBe(3);
  });

  it("printed: superior bleed variant burns exactly 2 corruption (of 3) to unlock", () => {
    const { state, engine, v } = revGame({ pre: "superior", pro: "superior" }, (s) => {
      find(s, "M").corruption = { Alice: 3 };
    });
    drive(engine, state, [
      ["Alice", "play:Revelation of the Serpent:superior:V1:bleed"],
      ["Alice", "choice:Revelation of the Serpent:rs1:corruptionUnlock:M"],
    ]);
    expect(find(state, "M").corruption?.["Alice"]).toBe(1);
    expect(v.locked).toBe(false);
    expect(v.blood).toBe(3);
  });

  it("printed: the bleed bonus is (limited) — basic bleed mode blocks a second limited increase (p. 20)", () => {
    // Positive control: Aire of Elation's [pre] +1 bleed (limited) IS
    // offered on its own. (A second copy of Revelation itself is barred
    // by p. 10's same-card rule, so the limited test needs a second CARD.)
    const control = revGame({ pre: "basic", pro: "basic" }, (s) => {
      s.seats[0]!.hand.push({ id: "aire0", name: "Aire of Elation" });
    });
    expect(ids(control.engine).some((i) => i.includes("Aire of Elation"))).toBe(true);
    // Revelation basic bleed first: Aire's limited increase is then not offered.
    const { engine } = revGame({ pre: "basic", pro: "basic" }, (s) => {
      s.seats[0]!.hand.push({ id: "aire1", name: "Aire of Elation" });
    });
    runTrace(engine, [["Alice", revOptions(engine).find((i) => i.includes(":basic:") && i.includes(":bleed"))!]]);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(engine.decision()?.window).toBe("action.effects");
    expect(ids(engine).some((i) => i.includes("Aire of Elation"))).toBe(false);
  });

  it("printed: the bleed bonus is (limited) — superior bleed mode blocks a second limited increase (p. 20)", () => {
    const { state, engine } = revGame({ pre: "superior", pro: "superior" }, (s) => {
      s.seats[0]!.hand.push({ id: "aire2", name: "Aire of Elation" });
    });
    // Positive controls at the same decision: the superior bleed variant
    // AND Aire are both offered before Revelation is played.
    expect(revOptions(engine).some((i) => i.includes(":superior:") && i.includes(":bleed"))).toBe(true);
    expect(ids(engine).some((i) => i.includes("Aire of Elation"))).toBe(true);
    runTrace(engine, [["Alice", revOptions(engine).find((i) => i.includes(":superior:") && i.includes(":bleed"))!]]);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(engine.decision()?.window).toBe("action.effects");
    expect(ids(engine).some((i) => i.includes("Aire of Elation"))).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Revelation of the Serpent" && e.limited === true && e.delta === 1)).toBe(true);
  });

  // The sb variants are only offered inside a block attempt (p. 26), so
  // the cross-card check reads the recorded decisions: Aire must be
  // offered to Alice up to the decision where the sb variant is played
  // (positive control) and never again on any later Alice decision.
  function sbLimited(level: "basic" | "superior"): void {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, {
      blood: 3,
      disciplines: level === "basic" ? { pre: "basic", pro: "basic" } : { pre: "superior", pro: "superior" },
    });
    giveIntercept1(find(state, "W"));
    state.seats[0]!.hand.push({ id: "rs1", name: "Revelation of the Serpent" }, { id: "aire3", name: "Aire of Elation" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", `play:Revelation of the Serpent:${level}:V1:sb`],
    ]);
    const sbIdx = seen.findIndex((s) => s.seat === "Alice" && s.ids.some((i) => i.includes(`:${level}:`) && i.includes(":sb")));
    expect(sbIdx, "sb variant offered in a block attempt").toBeGreaterThanOrEqual(0);
    expect(
      seen.slice(0, sbIdx + 1).some((s) => s.seat === "Alice" && s.ids.some((i) => i.includes("Aire of Elation"))),
      "Aire offered before Revelation (positive control)",
    ).toBe(true);
    expect(
      seen.slice(sbIdx + 1).some((s) => s.seat === "Alice" && s.ids.some((i) => i.includes("Aire of Elation"))),
      "Aire not offered after the sb variant",
    ).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Revelation of the Serpent" && e.limited === true && e.delta === 1)).toBe(true);
  }

  it("printed: the bleed bonus is (limited) — basic sb mode blocks a second limited increase (p. 20)", () => {
    sbLimited("basic");
  });

  it("printed: the bleed bonus is (limited) — superior sb mode blocks a second limited increase (p. 20)", () => {
    sbLimited("superior");
  });

  it("printed: needs BOTH disciplines — pre alone, pro alone, and mixed levels gate the modes", () => {
    // pre only -> nothing (both modes need [pre][pro])
    expect(revOptions(revGame({ pre: "superior" }).engine)).toHaveLength(0);
    // pro only -> nothing
    expect(revOptions(revGame({ pro: "superior" }).engine)).toHaveLength(0);
    // both basic -> basic variants only, no superior
    const bothBasic = revOptions(revGame({ pre: "basic", pro: "basic" }).engine);
    expect(bothBasic.some((i) => i.includes(":basic:"))).toBe(true);
    expect(bothBasic.some((i) => i.includes(":superior:"))).toBe(false);
    // mixed basic/superior -> basic only (superior needs BOTH superior)
    const mixed = revOptions(revGame({ pre: "basic", pro: "superior" }).engine);
    expect(mixed.some((i) => i.includes(":basic:"))).toBe(true);
    expect(mixed.some((i) => i.includes(":superior:"))).toBe(false);
    // both superior -> superior variants offered
    const bothSup = revOptions(revGame({ pre: "superior", pro: "superior" }).engine);
    expect(bothSup.some((i) => i.includes(":superior:"))).toBe(true);
  });

  it("printed: only usable during a bleed action — not offered on a hunt", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { blood: 3, disciplines: { pre: "superior", pro: "superior" } });
    state.seats[0]!.hand.push({ id: "rs1", name: "Revelation of the Serpent" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Alice", "hunt:V1"]]);
    expect(seen.some((s) => s.ids.some((i) => i.includes("Revelation of the Serpent")))).toBe(false);
    expect(v.blood).toBe(4); // the hunt itself pays 1; Revelation charged nothing
  });

  it("printed: unlock burns exactly 2 of YOUR counters from a minion of the TARGET — not 1, not another seat's, not your own minion's", () => {
    // Only Carol's counters on the target's minion: no choice at all.
    const a = revGame({ pre: "superior", pro: "superior" }, (s) => { find(s, "M").corruption = { Carol: 2 }; });
    drive(a.engine, a.state, []);
    expect(find(a.state, "M").corruption?.["Carol"]).toBe(2);
    expect(a.v.locked).toBe(true);
    // 1 of yours: below the "burn 2" threshold, no choice.
    const b = revGame({ pre: "superior", pro: "superior" }, (s) => { find(s, "M").corruption = { Alice: 1 }; });
    drive(b.engine, b.state, [["Alice", "play:Revelation of the Serpent:superior:V1:bleed"]]);
    expect(find(b.state, "M").corruption?.["Alice"]).toBe(1);
    expect(b.v.locked).toBe(true);
    // Your counters on YOUR OWN other minion does not count: the minion
    // must be controlled by the target Methuselah.
    const c = revGame({ pre: "superior", pro: "superior" }, (s) => {
      const own = makeMinion("V9", "Alice");
      own.corruption = { Alice: 2 };
      s.seats[0]!.minions.push(own);
    });
    drive(c.engine, c.state, [["Alice", "play:Revelation of the Serpent:superior:V1:bleed"]]);
    expect(find(c.state, "V9").corruption?.["Alice"]).toBe(2);
    expect(c.v.locked).toBe(true);
  });

  it("printed: no unlock choice when the bleed is blocked (not successful)", () => {
    const { state, engine, v } = revGame({ pre: "superior", pro: "superior" }, (s) => {
      find(s, "M").corruption = { Alice: 2 };
      giveIntercept1(find(s, "W"));
      s.seats[0]!.hand.push({ id: "rs2", name: "Revelation of the Serpent" });
    });
    const seen = drive(engine, state, [
      ["Alice", "play:Revelation of the Serpent:superior:V1:bleed"],
      ["Bob", "block:W"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.includes(":corruptionUnlock:")))).toBe(false);
    expect(find(state, "M").corruption?.["Alice"]).toBe(2);
    expect(state.eventLog.some((e) => e.type === "CorruptionChanged" && e.delta === -2)).toBe(false);
    expect(v.blood).toBeGreaterThanOrEqual(2); // combat damage may land; no card cost was charged (see basic test)
  });

  it("8644.102233: [PRE][PRO] cannot be used to unlock if the target is ousted by the bleed", () => {
    // Lethal bleed (pool 2, bleed 2): Bob is ousted, so no unlock choice
    // and no counters burn. Positive control: pool 3 survives at 1 and
    // the choice IS offered.
    for (const pool of [2, 3]) {
      let mTarget: MinionState | undefined;
      const { state, engine, v } = revGame({ pre: "superior", pro: "superior" }, (s) => {
        mTarget = find(s, "M");
        mTarget.corruption = { Alice: 2 };
        s.seats[1]!.pool = pool;
      });
      const seen = drive(engine, state, [["Alice", "play:Revelation of the Serpent:superior:V1:bleed"]],
        () => !engine.decision() || engine.decision()!.window === "choice" || state.frames.every((f) => f.kind === "turn"));
      const offered = seen.some((s) => s.ids.some((i) => i.includes(":corruptionUnlock:")))
        || (engine.decision()?.options.some((o) => o.id.includes(":corruptionUnlock:")) ?? false);
      if (pool === 2) {
        expect(state.seats[1]!.ousted).toBe(true);
        expect(offered).toBe(false);
        expect(mTarget!.corruption?.["Alice"]).toBe(2);
        expect(state.eventLog.some((e) => e.type === "CorruptionChanged" && e.delta === -2)).toBe(false);
        expect(v.locked).toBe(true);
      } else {
        expect(state.seats[1]!.ousted).toBe(false);
        expect(offered).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Haqim's Law: Retribution (102226)
// "Put this card in play. During a bleed action, an Assamite you control
//  can discard a combat card to get +1 bleed."
// Rulings 8638 (once per action per copy), 8639 (a copy used before Mask
// stays used) and 8640 (acting bleeding minion only) are exercised here.
// ---------------------------------------------------------------------------

describe("Haqim's Law: Retribution (102226)", () => {
  function lawGame(clan = "Banu Haqim") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan });
    seatOf(state, "Alice").permanents.push({
      card: { id: "hl", name: "Haqim's Law: Retribution" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Haqim's Law: Retribution"],
    });
    seatOf(state, "Alice").hand.push({ id: "soak", name: "Soak" }); // combat card
    seatOf(state, "Alice").library.push({ id: "L1", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine };
  }
  const sale = (i: string) => i.includes(":bleedsale:");

  it("printed: put in play costs 0 pool and 0 blood", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Banu Haqim"; // the card's clan icon
    seatOf(state, "Alice").hand.push({ id: "hl", name: "Haqim's Law: Retribution" });
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    turnFrame(state).phase = "master";
    turnFrame(state).masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("play:Haqim's Law: Retribution"))).toBe(true);
    drive(engine, state, [["Alice", "play:Haqim's Law: Retribution"]]);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Haqim's Law: Retribution")).toBe(true);
  });

  it("printed: discarding a combat card gives exactly +1 bleed, and the discard is replaced", () => {
    const { state, engine } = lawGame();
    const bobPool = seatOf(state, "Bob").pool;
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Alice", "ability:Haqim's Law: Retribution:hl:bleedsale:soak"],
    ]);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);
    expect(state.eventLog.filter((e) => e.type === "BleedAmountModified" && e.source === "Haqim's Law: Retribution"))
      .toEqual([expect.objectContaining({ delta: 1, limited: false })]);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "soak")).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "L1")).toBe(true);
    expect(find(state, "V1").blood).toBe(find(threeSeatGame(), "V1").blood);
  });

  it("printed: only a COMBAT card can be discarded for the bleed", () => {
    const { state, engine } = lawGame();
    seatOf(state, "Alice").hand.push({ id: "cond", name: "Conditioning" }); // action card
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const offered = ids(engine).filter(sale);
    expect(offered.some((i) => i.endsWith(":soak"))).toBe(true);
    expect(offered.some((i) => i.endsWith(":cond"))).toBe(false);
  });

  it("8638.102226: once per action per copy — a second copy can each be used once, the same copy cannot repeat", () => {
    const { state, engine } = lawGame();
    seatOf(state, "Alice").hand.push({ id: "soak2", name: "Soak" });
    const first = seatOf(state, "Alice").permanents[0]!;
    seatOf(state, "Alice").permanents.push({ ...first, card: { id: "hl2", name: first.card.name } });
    seatOf(state, "Alice").library.push({ id: "L2", name: "Conditioning" });
    const bobPool = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const firstId = "ability:Haqim's Law: Retribution:hl:bleedsale:soak";
    expect(walkTo(engine, firstId)).toBe(true);
    runTrace(engine, [["Alice", firstId]]);
    // Same copy spent: not offered again this action; the second copy is.
    const opts1 = ids(engine);
    expect(opts1.some((o) => o.includes(":hl:bleedsale:"))).toBe(false);
    expect(opts1.some((o) => o.includes(":hl2:bleedsale:soak2"))).toBe(true);
    runTrace(engine, [["Alice", "ability:Haqim's Law: Retribution:hl2:bleedsale:soak2"]]);
    expect(ids(engine).some((o) => o.includes(":bleedsale:"))).toBe(false);
    drive(engine, state, []);
    // Two copies, +1 each, on top of the base bleed of 1.
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 3);
    expect(state.eventLog.filter((e) => e.type === "BleedAmountModified" && e.source === "Haqim's Law: Retribution")).toHaveLength(2);
  });

  it("8640.102226: only an acting BLEEDING Banu Haqim you control can use it", () => {
    // Positive control: Alice's Banu Haqim bleeds -> offered.
    {
      const { engine } = lawGame();
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      expect(ids(engine).filter(sale).length).toBeGreaterThan(0);
    }
    // Wrong clan actor (Alice controls a Brujah): not offered.
    {
      const { engine } = lawGame("Brujah");
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      expect(ids(engine).filter(sale)).toHaveLength(0);
    }
    // Same Banu Haqim, but HUNTING (not bleeding): not offered.
    {
      const { state, engine } = lawGame();
      const seen = drive(engine, state, [["Alice", "hunt:V1"]]);
      expect(seen.some((s) => s.ids.some(sale))).toBe(false);
    }
    // Another Methuselah's bleeding Banu Haqim: Alice's Law is not his to use.
    {
      const { state, engine } = lawGame();
      Object.assign(find(state, "W"), { clan: "Banu Haqim" });
      turnFrame(state).seat = "Bob";
      state.seats[1]!.hand.push({ id: "soakB", name: "Soak" });
      const seen = drive(engine, state, [["Bob", "bleed:W"]]);
      expect(seen.some((s) => s.ids.some(sale))).toBe(false);
    }
  });

  it("ANK 20231124 / LSJ 19970718 (G00117): the bleed increase is legal only during a bleed and before action resolution", () => {
    const { state, engine } = lawGame();
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    expect(ids(engine).filter(sale).length, "positive control before block resolution").toBeGreaterThan(0);
    for (let i = 0; i < 30 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(ids(engine).filter(sale)).toHaveLength(0);
    drive(engine, state, []);
    expect(ids(engine).filter(sale)).toHaveLength(0);
  });

  it("8639.102226: a Law used before Mask cannot be used again by the new actor; a second copy still can", () => {
    const { state, engine } = lawGame();
    const first = seatOf(state, "Alice").permanents[0]!;
    seatOf(state, "Alice").permanents.push({ ...first, card: { id: "hl2", name: first.card.name } });
    seatOf(state, "Alice").minions.push(makeMinion("V2", "Alice", {
      clan: "Banu Haqim", disciplines: { obf: "basic" },
    }));
    seatOf(state, "Alice").hand.push(
      { id: "mask", name: "Mask of a Thousand Faces" },
      { id: "soak2", name: "Soak" },
    );
    seatOf(state, "Alice").library.push({ id: "L2", name: "Conditioning" }, { id: "L3", name: "Conditioning" });
    const bobPool = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    runTrace(engine, [["Alice", "ability:Haqim's Law: Retribution:hl:bleedsale:soak"]]);
    const mask = ids(engine).find((id) => id.startsWith("play:Mask of a Thousand Faces:basic:V2"));
    expect(mask, "V2 can take over the same bleed").toBeDefined();
    engine.choose(mask!);
    for (let i = 0; i < 20 && !state.eventLog.some((e) => e.type === "ActingMinionChanged"); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(afOf(state)?.acting).toBe("V2");
    const afterMask = ids(engine).filter(sale);
    expect(afterMask.some((id) => id.includes(":hl:bleedsale:"))).toBe(false);
    expect(afterMask.some((id) => id.includes(":hl2:bleedsale:soak2"))).toBe(true);
    runTrace(engine, [["Alice", "ability:Haqim's Law: Retribution:hl2:bleedsale:soak2"]]);
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 3);
    expect(state.eventLog.filter((e) => e.type === "BleedAmountModified" && e.source === "Haqim's Law: Retribution")).toHaveLength(2);
  });

});
