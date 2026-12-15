/**
 * Verification wave 304 — crypt G6 vampires Asmin Kobane, Atiena, Bijou,
 * Brandon Grime, Farah Sarroub, Greg Mazouni, Warmaksan, Kalinda,
 * Kasim Bayar, Khadija Al-Kindi, Kassandra Tassaki, Nayarana (4.53-4.82
 * selections) and library Earth Meld (3.601 + ruling 7477.100601),
 * Entrancement (3.652), Form of Mist (3.771), Opium Den (3.1326),
 * True Love's Face (3.2038), Enchanting Gaze (3.2218), Form of the Cobra
 * (3.2221), Party Out Of Bounds (3.2228) and The Platinum Protocol
 * (3.2229 + rulings 8642.102232, 8643.102232). Test names begin with the
 * ruling id (`<number>.<card id>`) they close where one exists;
 * "printed:" tests close the card item itself. Every number/clause was
 * break-checked (+1/-1 and clause deletions), recorded in
 * .claude/muse-report.md.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

/** Answer decisions until back at the bare turn frame, taking the
 *  script's head when offered (wave-300 driver). */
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

/** Pass (or strike hand) until `pred` holds; stops BEFORE choosing. */
function advance(engine: VtesEngine, pred: () => boolean, max = 300): void {
  for (let i = 0; i < max && !pred(); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  expect(pred()).toBe(true);
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const count = (state: GameState, type: string) => state.eventLog.filter((e) => e.type === type).length;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const cfOf = (state: GameState) => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf : undefined;
};
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function loc(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return entry(id, name, { tags: ["location"], ...over });
}
function turnFrame(state: GameState) {
  const tf = state.frames.find((f) => f.kind === "turn");
  if (!tf || tf.kind !== "turn") throw new Error("no turn frame");
  return tf;
}
/** Give a fixture minion exactly 1 intercept (attached static). */
function giveIntercept1(m: MinionState): void {
  m.attached.push({
    card: { id: `int-${m.id}`, name: "Fixture Intercept" },
    locked: false,
    usedThisPhase: false,
    statics: { intercept: 1 },
    tags: [],
  } as PermanentInPlay);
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

// ---------------------------------------------------------------------------
// Crypt (G6): printed metadata for all twelve; abilities for Kalinda/Kasim
// ---------------------------------------------------------------------------

describe("G6 crypt metadata (Asmin Kobane … Nayarana)", () => {
  const cards = [
    [201578, "Asmin Kobane (G6)", "Banu Haqim", 5, "camarilla", null, undefined, { dom: "basic", obf: "basic", tha: "basic", cel: "superior" }],
    [201579, "Atiena (G6)", "Brujah", 6, "anarch", "baron", "Mombasa", { obf: "basic", pot: "basic", pre: "basic", cel: "superior" }],
    [201580, "Bijou (G6)", "Banu Haqim", 3, "camarilla", null, undefined, { cel: "basic", tha: "basic" }],
    [201581, "Brandon Grime (G6)", "Brujah", 5, "anarch", null, undefined, { pot: "basic", pre: "basic", tha: "basic", cel: "superior" }],
    [201587, "Farah Sarroub (G6)", "Banu Haqim", 7, "camarilla", "prince", "Detroit", { aus: "basic", obf: "basic", cel: "superior", tha: "superior" }],
    [201589, "Greg Mazouni (G6)", "Banu Haqim", 4, "camarilla", null, undefined, { cel: "basic", obf: "basic", tha: "basic" }],
    [201594, "Warmaksan (G6)", "Banu Haqim", 5, "camarilla", "prince", "Algiers", { cel: "basic", obf: "basic", tha: "superior" }],
    [201596, "Kalinda (G6)", "Banu Haqim", 6, "camarilla", "primogen", undefined, { tha: "basic", cel: "superior", obf: "superior" }],
    [201598, "Kasim Bayar (G6)", "Banu Haqim", 9, "camarilla", "justicar", undefined, { aus: "basic", pot: "basic", cel: "superior", obf: "superior", tha: "superior" }],
    [201599, "Khadija Al-Kindi (G6)", "Banu Haqim", 6, "camarilla", "primogen", undefined, { cel: "superior", obf: "superior", tha: "superior" }],
    [201604, "Kassandra Tassaki (G6)", "Banu Haqim", 6, "camarilla", "prince", "Thessaloniki", { obf: "basic", cel: "superior", tha: "superior" }],
    [201607, "Nayarana (G6)", "Banu Haqim", 4, "camarilla", null, undefined, { cel: "basic", tha: "superior" }],
  ] as const;

  it("printed: imports the printed clan, capacity, sect, title, title city and disciplines", () => {
    for (const [id, name, clan, capacity, sect, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan, capacity, sect, title, disciplines, hasUnimplementedAbility: false });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });

  it("printed: the ten bare sect/title vampires invent no ability (empty statics, no ability offered)", () => {
    const bare = ["Asmin Kobane (G6)", "Atiena (G6)", "Bijou (G6)", "Brandon Grime (G6)", "Farah Sarroub (G6)",
      "Greg Mazouni (G6)", "Warmaksan (G6)", "Khadija Al-Kindi (G6)", "Kassandra Tassaki (G6)", "Nayarana (G6)"];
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

describe("Kalinda (201596)", () => {
  function kalindaGame(turnSeat = "Alice") {
    const state = threeSeatGame();
    const v = giveCrypt(find(state, "V1"), "Kalinda (G6)");
    v.locked = true;
    state.edge = "Alice";
    turnFrame(state).seat = turnSeat;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: during your turn, burn the Edge to unlock Kalinda — no blood or pool moves", () => {
    const { state, engine } = kalindaGame();
    const seen = drive(engine, state, [["Alice", "ability:Kalinda (G6)"]]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Kalinda (G6)")))).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
    expect(state.edge).toBeNull();
    expect(count(state, "EdgeBurned")).toBe(1);
    expect(find(state, "V1").blood).toBe(2); // fixture default, unchanged
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: not offered during another Methuselah's turn", () => {
    const { state, engine } = kalindaGame("Bob");
    const seen = drive(engine, state, [["Bob", "bleed:W"]]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Kalinda (G6)")))).toBe(false);
    expect(find(state, "V1").locked).toBe(true);
    expect(count(state, "EdgeBurned")).toBe(0); // the Edge was never burned for her
  });

  it("printed: a torpid Kalinda still unlocks (and stays in torpor)", () => {
    const { state, engine } = kalindaGame();
    const v = find(state, "V1");
    v.inTorpor = true;
    drive(engine, state, [["Alice", "ability:Kalinda (G6)"]]);
    expect(v.locked).toBe(false);
    expect(v.inTorpor).toBe(true);
    expect(state.edge).toBeNull();
  });
});

describe("Kasim Bayar (201598)", () => {
  function kasimGame(hand: Array<{ id: string; name: string }>) {
    const state = threeSeatGame();
    const v1 = giveCrypt(find(state, "V1"), "Kasim Bayar (G6)");
    v1.disciplines = { cel: "basic", tha: "basic" };
    v1.blood = 4;
    find(state, "W").blood = 6;
    state.seats[0]!.hand.push(...hand, { id: "rush9", name: "Hunter's Mark" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Hunter's Mark") && i.includes(":W:"))!]]);
    return { state, engine };
  }

  it("printed: +1 bleed, and discard a political action for exactly +2 strength that combat", () => {
    const { state, engine } = kasimGame([{ id: "pol", name: "Parity Shift" }]);
    advance(engine, () => ids(engine).some((i) => i.includes(":discardFor:combatStrength:")));
    const opt = ids(engine).find((i) => i.includes(":discardFor:combatStrength:"))!;
    expect(opt).toContain(":pol");
    const poolBefore = seatOf(state, "Alice").pool;
    const bloodBefore = find(state, "V1").blood;
    runTrace(engine, [["Alice", opt]]);
    // Cost: the card is in Alice's ash heap; no blood/pool moved.
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "pol")).toBe(true);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "pol")).toBe(false);
    expect(find(state, "V1").blood).toBe(bloodBefore);
    expect(seatOf(state, "Alice").pool).toBe(poolBefore);
    const cf = cfOf(state)!;
    expect(cf.strengthBonus[cf.acting === "V1" ? "acting" : "opposing"]).toBe(2);
    // Spent for this combat.
    expect(ids(engine).some((i) => i.includes(":discardFor:combatStrength:"))).toBe(false);
    // The +2 is real damage: strength 1 + 2 = a 3-damage hand strike on W.
    advance(engine, () => engine.decision()?.seat === "Alice" && ids(engine).includes("strike:hand"));
    runTrace(engine, [["Alice", "strike:hand"]]);
    advance(engine, () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W"));
    const dmg = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W")!;
    expect(dmg.type === "DamageInflicted" ? dmg.amount : undefined).toBe(3);
  });

  it("printed: its printed +1 bleed — a plain bleed by Kasim is for 2", () => {
    const state = threeSeatGame();
    giveCrypt(find(state, "V1"), "Kasim Bayar (G6)");
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"]]);
    expect(seatOf(state, "Bob").pool).toBe(8); // 10 - (1 base + 1 printed)
  });

  it("printed: once each combat — no second offer in round 2 of the same combat", () => {
    const { state, engine } = kasimGame([{ id: "pol", name: "Parity Shift" }, { id: "pol2", name: "Parity Shift" }]);
    advance(engine, () => ids(engine).some((i) => i.includes(":discardFor:combatStrength:")));
    runTrace(engine, [["Alice", ids(engine).find((i) => i.includes(":discardFor:combatStrength:") && i.endsWith(":pol"))!]]);
    // Strike hand round 1, press to continue, then watch round 2's windows.
    advance(engine, () => engine.decision()?.seat === "Alice" && ids(engine).includes("strike:hand"));
    runTrace(engine, [["Alice", "strike:hand"]]);
    const round2Offers: string[][] = [];
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp || !cfOf(state)) break;
      if (cfOf(state)!.round === 2) round2Offers.push(dp.options.map((o) => o.id));
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("press:"))) {
        const cont = dp.options.find((o) => o.id === "press:continue");
        engine.choose(cont?.id ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
        continue;
      }
      if (dp.seat === "Alice" && cfOf(state)!.round === 2 && dp.options.includes("strike:hand" as never)) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
      engine.choose(pick.id);
      if (cfOf(state)?.round === 2 && engine.decision()?.options.some((o) => o.id === "strike:hand")) break;
    }
    expect(cfOf(state)?.round).toBe(2);
    expect(round2Offers.flat().some((i) => i.includes(":discardFor:combatStrength:"))).toBe(false);
    // The second political card is still in hand: the latch, not the cost, barred it.
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "pol2")).toBe(true);
  });

  it("printed: a non-political-action card cannot be discarded for the strength", () => {
    const { state, engine } = kasimGame([{ id: "a1", name: "Aire of Elation" }]);
    const seenOffers: string[] = [];
    advance(engine, () => {
      for (const i of ids(engine)) seenOffers.push(i);
      return engine.decision()?.seat === "Alice" && ids(engine).includes("strike:hand");
    });
    expect(seenOffers.some((i) => i.includes(":discardFor:combatStrength:"))).toBe(false);
    expect(ids(engine).some((i) => i.includes(":discardFor:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Earth Meld (100601) + ruling 7477.100601
// ---------------------------------------------------------------------------

describe("Earth Meld (100601)", () => {
  function intoCombat(level: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: level }, blood: 4, strength: 1 });
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    state.seats[0]!.hand.push({ id: "em1", name: "Earth Meld" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  it("printed: [pro] strike combat ends, free, and does NOT unlock", () => {
    const { state, engine } = intoCombat("basic");
    expect(ids(engine).some((i) => i.startsWith("play:Earth Meld:basic"))).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Earth Meld:basic"))!]]);
    drive(engine, state, []);
    expect(count(state, "DamageInflicted")).toBe(0);
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "V1").blood).toBe(4); // unchanged
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: [PRO] as above, and unlock this vampire before combat ends", () => {
    const { state, engine } = intoCombat("superior");
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Earth Meld:superior"))!]]);
    drive(engine, state, []);
    expect(count(state, "DamageInflicted")).toBe(0);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(true);
  });

  it("7477.100601: the vampire still unlocks if an effect begins a new combat (Psyche! follow-up)", () => {
    const { state, engine } = intoCombat("superior");
    Object.assign(find(state, "V1"), { strength: 0, blood: 5 });
    Object.assign(find(state, "M"), { strength: 0, blood: 5, disciplines: { cel: "superior" } });
    state.seats[1]!.hand.push({ id: "psy1", name: "Psyche!" });
    // Alice chooses Earth Meld superior as her strike…
    advance(engine, () => ids(engine).some((i) => i.startsWith("play:Earth Meld:superior")));
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Earth Meld:superior"))!]]);
    // …Bob answers with Psyche! superior, beginning a new combat after this one.
    advance(engine, () => ids(engine).some((i) => i.startsWith("play:Psyche!:superior")));
    runTrace(engine, [["Bob", ids(engine).find((i) => i.startsWith("play:Psyche!:superior"))!]]);
    advance(engine, () => count(state, "CombatBegan") === 2);
    expect(count(state, "CombatEnded")).toBe(1);
    // The unlock happened before combat ended, follow-up combat notwithstanding.
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(5);
    expect(count(state, "DamageInflicted")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Entrancement (100652)
// ---------------------------------------------------------------------------

describe("Entrancement (100652)", () => {
  function entrGame(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 3 });
    state.seats[0]!.hand.push({ id: "en1", name: "Entrancement" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: [pre] Ⓓ bleed with +1 bleed — exactly 2 to Bob, actor locked, no blood/pool spent", () => {
    const { state, engine } = entrGame({ pre: "basic" });
    drive(engine, state, [["Alice", "play:Entrancement:basic:V1:en1"]]);
    expect(seatOf(state, "Bob").pool).toBe(8);
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: [PRE] is a +1 stealth action (exactly +1)", () => {
    const { state, engine } = entrGame({ pre: "superior" });
    seatOf(state, "Bob").minions.push(makeAlly("BA", "Bob", 2));
    drive(engine, state, [["Alice", "play:Entrancement:superior:V1:BA:en1"]], () => {
      const af = afOf(state);
      return !!af && currentStealth(state, af.actionId) >= 1;
    });
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1);
  });

  it("printed: [PRE] steals an ally controlled by ANOTHER Methuselah (Carol's), on success", () => {
    const { state, engine } = entrGame({ pre: "superior" });
    seatOf(state, "Carol").minions.push(makeAlly("CA", "Carol", 2));
    seatOf(state, "Bob").minions.push(makeAlly("BA", "Bob", 2));
    expect(ids(engine).some((i) => i.startsWith("play:Entrancement:superior:V1:CA"))).toBe(true);
    drive(engine, state, [["Alice", "play:Entrancement:superior:V1:CA:en1"]]);
    expect(find(state, "CA").controller).toBe("Alice");
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "CA")).toBe(true);
    expect(seatOf(state, "Carol").minions.some((m) => m.id === "CA")).toBe(false);
    expect(find(state, "BA").controller).toBe("Bob"); // untouched
    expect(find(state, "CA").blood).toBe(2); // life unchanged by the theft
  });

  it("printed: no steal when the bleed is blocked — the ally stays with its controller", () => {
    const { state, engine } = entrGame({ pre: "superior" });
    // M has 1 intercept, so the +1-stealth bleed is still blocked.
    giveIntercept1(find(state, "M"));
    find(state, "M").strength = 0;
    seatOf(state, "Bob").minions.push(makeAlly("BA", "Bob", 2));
    const seen = drive(engine, state, [
      ["Alice", "play:Entrancement:superior:V1:BA:en1"],
      ["Bob", "block:M"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i === "block:M"))).toBe(true);
    expect(find(state, "BA").controller).toBe("Bob");
    expect(seatOf(state, "Bob").minions.some((m) => m.id === "BA")).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(10); // bleed never landed
  });

  it("printed: basic needs [pre], superior needs [PRE] — neither is offered without it", () => {
    const noPre = entrGame({});
    expect(ids(noPre.engine).some((i) => i.startsWith("play:Entrancement"))).toBe(false);
    const basicOnly = entrGame({ pre: "basic" });
    expect(ids(basicOnly.engine).some((i) => i.startsWith("play:Entrancement:basic"))).toBe(true);
    expect(ids(basicOnly.engine).some((i) => i.startsWith("play:Entrancement:superior"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Form of Mist (100771)
// ---------------------------------------------------------------------------

describe("Form of Mist (100771)", () => {
  function mistGame(cards: string[], level: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: level, cel: "basic" }, blood: 4, strength: 1 });
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    cards.forEach((n, i) => state.seats[0]!.hand.push({ id: `fm${i}`, name: n }));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  function drainToTurn(engine: VtesEngine, state: GameState): void {
    drive(engine, state, [], () => state.frames.every((f) => f.kind === "turn"));
  }

  it("printed: [pro] strike dodge — no damage either way, blood unchanged, combat continues", () => {
    const { state, engine } = mistGame(["Form of Mist"], "basic");
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:basic"))!]]);
    advance(engine, () => state.eventLog.some((e) => e.type === "StrikeChosen" && e.minion === "M"));
    expect(count(state, "DamageInflicted")).toBe(0);
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "M").blood).toBe(4);
    // Combat did not end on the strike: the press step still comes.
    const sawPress = drive(engine, state, [], () => state.frames.every((f) => f.kind === "turn"))
      .some((s) => s.window === "combat.press");
    expect(sawPress).toBe(true);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed: [PRO] blocked — burn exactly 1 blood to continue at +1 stealth as if unblocked", () => {
    const { state, engine } = mistGame(["Form of Mist"], "superior");
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:superior"))!]]);
    advance(engine, () => {
      const af = afOf(state);
      return !!af && af.step === "A" && currentStealth(state, af.actionId) >= 1;
    });
    const af = afOf(state)!;
    expect(af.blockedBy).toBeNull();
    expect(find(state, "V1").blood).toBe(3); // exactly 1 burned to continue
    expect(currentStealth(state, af.actionId)).toBe(1);
    drainToTurn(engine, state);
  });

  it("printed: [PRO] not usable to continue an unblocked action — a rush combat burns no blood after", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior", cel: "basic", tha: "basic" }, blood: 5, strength: 1 });
    state.seats[0]!.hand.push({ id: "hm1", name: "Hunter's Mark" }, { id: "fm0", name: "Form of Mist" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Hunter's Mark") && i.includes(":W:"))!]]);
    advance(engine, () => ids(engine).some((i) => i.startsWith("play:Form of Mist:superior")));
    const bloodBefore = find(state, "V1").blood;
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:superior"))!]]);
    drainToTurn(engine, state);
    expect(find(state, "V1").blood).toBe(bloodBefore); // no continuation burn
    expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(true);
  });

  it("printed: a vampire can play only one Form of Mist at superior each action (basic stays free)", () => {
    const { state, engine } = mistGame(["Form of Mist", "Form of Mist"], "superior");
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:superior"))!]]);
    advance(engine, () => {
      const af = afOf(state);
      return !!af && af.step === "A";
    });
    // Bob blocks again with W (M is locked); second combat, same action.
    // W needs 1 intercept or the continuation stealth (+1) beats the block outright.
    giveIntercept1(find(state, "W"));
    drive(engine, state, [["Bob", "block:W"]], () => engine.decision()?.seat === "Alice" && ids(engine).includes("strike:hand") && ids(engine).some((i) => i.startsWith("play:Form of Mist")));
    const offered = ids(engine).filter((i) => i.startsWith("play:Form of Mist"));
    expect(offered.some((i) => i.startsWith("play:Form of Mist:superior"))).toBe(false);
    expect(offered.some((i) => i.startsWith("play:Form of Mist:basic")), JSON.stringify(offered)).toBe(true);
  });

  it("printed: continuing costs 1 blood — with 0 blood there is no continuation", () => {
    const { state, engine } = mistGame(["Form of Mist"], "superior");
    find(state, "V1").blood = 0;
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:superior"))!]]);
    drainToTurn(engine, state);
    expect(find(state, "V1").blood).toBe(0);
    const res = state.eventLog.find((e) => e.type === "ActionResolved");
    expect(res?.type === "ActionResolved" ? res.success : undefined).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Opium Den (101326)
// ---------------------------------------------------------------------------

describe("Opium Den (101326)", () => {
  it("printed: playing it costs exactly 1 pool, no blood, and goes to Alice's permanents", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Ministry";
    seatOf(state, "Alice").hand.push({ id: "od1", name: "Opium Den" });
    turnFrame(state).phase = "master";
    turnFrame(state).masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("play:Opium Den"))).toBe(true);
    drive(engine, state, [["Alice", "play:Opium Den"]]);
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(find(state, "V1").blood).toBe(2);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "od1")).toBe(true);
  });

  it("printed: unique — a second copy is not offered while the first is in play", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Ministry";
    seatOf(state, "Alice").permanents.push(loc("od0", "Opium Den"));
    seatOf(state, "Alice").hand.push({ id: "od1", name: "Opium Den" });
    turnFrame(state).phase = "master";
    turnFrame(state).masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("play:Opium Den"))).toBe(false);
  });

  it("printed: lock to give a Ministry minion you control exactly +1 stealth", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Ministry";
    giveIntercept1(find(state, "M")); // 1 intercept vs the +1 stealth: block stands
    find(state, "M").strength = 0;
    seatOf(state, "Alice").permanents.push(loc("od0", "Opium Den"));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "ability:Opium Den"],
    ]);
    const ev = state.eventLog.find((e) => e.type === "StealthModified" && e.source === "Opium Den")!;
    expect(ev.type === "StealthModified" ? ev.delta : undefined).toBe(1);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
    expect(count(state, "BlockFailed")).toBe(0); // M's intercept was met, not beaten by more
  });

  it("printed: does not help a non-Ministry minion you control", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Brujah";
    seatOf(state, "Alice").permanents.push(loc("od0", "Opium Den"));
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Opium Den")))).toBe(false);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(false);
  });

  it("printed: own only — Alice's Den cannot give Bob's Ministry actor stealth", () => {
    const state = threeSeatGame();
    find(state, "W").clan = "Ministry";
    seatOf(state, "Alice").permanents.push(loc("od0", "Opium Den"));
    turnFrame(state).seat = "Bob"; // Bob bleeds Carol; Alice decides in the cycles
    const engine = new VtesEngine(state, testRegistry);
    // Carol's block attempt is what makes stealth "needed" (p. 26) — without
    // it the ownOnly gate cannot be observed at all.
    const seen = drive(engine, state, [
      ["Bob", "bleed:W"],
      ["Carol", "block:N"],
    ]);
    expect(seen.some((s) => s.ids.includes("block:N"))).toBe(true);
    expect(seen.some((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("ability:Opium Den")))).toBe(false);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// True Love's Face (102041)
// ---------------------------------------------------------------------------

describe("True Love's Face (102041)", () => {
  function tlfGame(disc: Record<string, "basic" | "superior">, extraHand: Array<{ id: string; name: string }> = []) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 4 });
    find(state, "M").strength = 0; // a stood block deals no damage back
    seatOf(state, "Alice").hand.push({ id: "tlf", name: "True Love's Face" }, ...extraHand);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: [obf][pre] +1 bleed (limited) — exactly +1, stamped limited, and it takes the limited slot", () => {
    const { state, engine } = tlfGame({ obf: "basic", pre: "basic", dom: "basic" }, [{ id: "th1", name: "Threats" }]);
    // Positive control: both limited bonuses are on offer in the same window.
    drive(engine, state, [["Alice", "bleed:V1"]], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:True Love's Face:basic"));
    });
    const before = ids(engine);
    expect(before.some((i) => i.startsWith("play:Threats"))).toBe(true);
    const seen = drive(engine, state, [["Alice", "play:True Love's Face:basic"]]);
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "True Love's Face")!;
    expect(ev.type === "BleedAmountModified" ? [ev.delta, ev.limited] : undefined).toEqual([1, true]);
    // seen[0] is the decision TLF was chosen at (Threats legitimately offered there);
    // from the next decision on, the limited slot is taken.
    expect(seen.slice(1).some((s) => s.ids.some((i) => i.startsWith("play:Threats")) && s.window === "action.effects")).toBe(false);
    expect(find(state, "V1").blood).toBe(4); // zero cost
    expect(seatOf(state, "Alice").pool).toBe(10);
    expect(seatOf(state, "Bob").pool).toBe(8); // 1 base + 1 limited
  });

  it("printed: requires BOTH [obf] and [pre] — obf alone is not offered, both together is", () => {
    const onlyObf = tlfGame({ obf: "basic" });
    const seen1 = drive(onlyObf.engine, onlyObf.state, [["Alice", "bleed:V1"]]);
    expect(seen1.some((s) => s.ids.some((i) => i.startsWith("play:True Love's Face")))).toBe(false);
    const both = tlfGame({ obf: "basic", pre: "basic" });
    const seen2 = drive(both.engine, both.state, [["Alice", "bleed:V1"]]);
    expect(seen2.some((s) => s.ids.some((i) => i.startsWith("play:True Love's Face:basic")))).toBe(true);
  });

  it("printed: [OBF][PRE] only if a minion attempts to block; that attempt fails and they cannot block again", () => {
    const { state, engine } = tlfGame({ obf: "superior", pre: "superior" });
    // At announcement (no block attempt yet) superior is absent, basic present.
    drive(engine, state, [["Alice", "bleed:V1"]], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:True Love's Face:basic"));
    });
    expect(ids(engine).some((i) => i.startsWith("play:True Love's Face:superior"))).toBe(false);
    const seen = drive(engine, state, [
      ["Bob", "block:M"],
      ["Alice", "play:True Love's Face:superior"],
    ]);
    expect(count(state, "BlockFailed")).toBe(1);
    const playIdx = seen.findIndex((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:True Love's Face:superior")));
    const reopened = seen.slice(playIdx).find((s) => s.seat === "Bob" && s.ids.includes("block:W"));
    expect(reopened).toBeDefined();
    expect(reopened!.ids).not.toContain("block:M");
    expect(seatOf(state, "Bob").pool).toBe(9); // declined the buy-off; bleed landed for 1
  });

  it("printed: the blocking minion's controller may burn exactly 1 pool to cancel it as played", () => {
    const { state, engine } = tlfGame({ obf: "superior", pre: "superior" });
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "play:True Love's Face:superior"],
      ["Bob", "cancelpay:tlf"],
    ]);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i === "cancelpay:tlf"))).toBe(true);
    expect(seen.some((s) => s.seat === "Alice" && s.ids.some((i) => i === "cancelpay:tlf"))).toBe(false);
    expect(count(state, "CardCanceled")).toBe(1);
    expect(count(state, "BlockFailed")).toBe(0); // cancelled: M's block stands
    expect(seatOf(state, "Bob").pool).toBe(9); // exactly the 1 pool buy-off; blocked bleed burns no more
    expect(seatOf(state, "Alice").pool).toBe(10);
    expect(find(state, "V1").blood).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Enchanting Gaze (102221)
// ---------------------------------------------------------------------------

describe("Enchanting Gaze (102221)", () => {
  function egGame(blockerCorruption: Record<string, number>, disc: Record<string, "basic" | "superior"> = { pre: "superior", pro: "superior" }) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 3 });
    Object.assign(find(state, "M"), { corruption: blockerCorruption });
    seatOf(state, "Alice").hand.push({ id: "eg1", name: "Enchanting Gaze" }, { id: "eg2", name: "Enchanting Gaze" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: [pre][pro] +1 stealth exactly — basic mode, no corruption burned", () => {
    const { state, engine } = egGame({ Alice: 1 }, { pre: "basic", pro: "basic" });
    giveIntercept1(find(state, "M")); // block still succeeds against the +1 stealth
    find(state, "M").strength = 0;
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "play:Enchanting Gaze:basic"],
    ], () => state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Enchanting Gaze"));
    const ev = state.eventLog.find((e) => e.type === "StealthModified" && e.source === "Enchanting Gaze")!;
    expect(ev.type === "StealthModified" ? ev.delta : undefined).toBe(1);
    drive(engine, state, []);
    expect(find(state, "M").corruption?.["Alice"]).toBe(1);
    expect(count(state, "BlockFailed")).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(10); // blocked: bleed never landed
  });

  it("printed: [PRE][PRO] burn exactly 1 of YOUR corruption counters from the blocker to fail their block; they cannot block again", () => {
    const { state, engine } = egGame({ Alice: 2 });
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "play:Enchanting Gaze:superior"],
    ]);
    // +1 stealth rode along with the superior mode.
    const sev = state.eventLog.find((e) => e.type === "StealthModified" && e.source === "Enchanting Gaze");
    expect(sev?.type === "StealthModified" ? sev.delta : undefined).toBe(1);
    expect(count(state, "BlockFailed")).toBe(1);
    expect(find(state, "M").corruption?.["Alice"]).toBe(1); // 2 - exactly 1
    const playIdx = seen.findIndex((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:Enchanting Gaze:superior")));
    const reopened = seen.slice(playIdx).find((s) => s.seat === "Bob" && s.ids.includes("block:W"));
    expect(reopened).toBeDefined();
    expect(reopened!.ids).not.toContain("block:M");
    expect(seatOf(state, "Bob").pool).toBe(9);
    expect(find(state, "V1").blood).toBe(3); // zero cost
  });

  it("printed: superior needs YOUR counter ON the blocking minion — none, or another Methuselah's, is not enough", () => {
    for (const corruption of [{}, { Bob: 1 }, { Carol: 1 }]) {
      const { state, engine } = egGame(corruption);
      const seen = drive(engine, state, [
        ["Alice", "bleed:V1"],
        ["Bob", "block:M"],
      ]);
      expect(seen.some((s) => s.ids.some((i) => i.startsWith("play:Enchanting Gaze:superior"))), JSON.stringify(corruption)).toBe(false);
      expect(find(state, "M").corruption).toEqual(corruption);
    }
  });

  // "Once this action" is enforced by the generic p. 10 rule (same
  // modifier once per action per minion): the acting minion is the only
  // legal player, so a second copy cannot be played at all.
  it("printed: once this action — a second blocking minion's block cannot be failed by it again", () => {
    const { state, engine } = egGame({ Alice: 1 });
    find(state, "W").corruption = { Alice: 1 };
    giveIntercept1(find(state, "W")); // the first Gaze's +1 stealth must not beat W by itself
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "play:Enchanting Gaze:superior"],
      ["Bob", "block:W"],
    ]);
    expect(count(state, "BlockFailed")).toBe(1); // only M's
    expect(find(state, "M").corruption?.["Alice"]).toBe(0);
    expect(find(state, "W").corruption?.["Alice"]).toBe(1); // never burned
    const firstUse = seen.findIndex((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:Enchanting Gaze:superior")));
    expect(firstUse).toBeGreaterThan(-1);
    expect(seen.slice(firstUse + 1).some((s) => s.ids.some((i) => i.startsWith("play:Enchanting Gaze:superior")))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Form of the Cobra (102224)
// ---------------------------------------------------------------------------

describe("Form of the Cobra (102224)", () => {
  it("printed: [pro] [COMBAT] strike steals exactly 1 blood (becoming blood)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "basic" }, blood: 1, strength: 0 });
    Object.assign(find(state, "M"), { blood: 3, strength: 0 });
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of the Cobra:basic"))!]]);
    drive(engine, state, []);
    expect(find(state, "M").blood).toBe(2); // -1 stolen
    expect(find(state, "V1").blood).toBe(2); // +1 (0-strength hand strikes mend nothing)
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: [pro] combat steal takes life from an ally (becoming blood), exactly 1", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "basic", cel: "basic", tha: "basic" }, blood: 1, strength: 0 });
    seatOf(state, "Bob").minions = seatOf(state, "Bob").minions.filter((m) => m.id !== "M");
    seatOf(state, "Bob").minions.push(makeAlly("AM", "Bob", 3, { strength: 0 }));
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" }, { id: "hm1", name: "Hunter's Mark" });
    const engine = new VtesEngine(state, testRegistry);
    const rush = ids(engine).find((i) => i.startsWith("play:Hunter's Mark") && i.includes(":AM:"));
    expect(rush).toBeDefined();
    runTrace(engine, [["Alice", rush!]]);
    advance(engine, () => ids(engine).some((i) => i.startsWith("play:Form of the Cobra:basic")));
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of the Cobra:basic"))!]]);
    drive(engine, state, []);
    expect(find(state, "AM").blood).toBe(2); // life 3 -> 2
    expect(find(state, "V1").blood).toBe(2); // gained the stolen life as blood, took no damage back
  });

  it("printed: [PRO] only usable as the action is announced (+1 stealth even if not needed)", () => {
    // Positive control: at announcement, before any block attempt, it is offered.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "bleed:V1"]], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Form of the Cobra:superior"));
    });
    expect(ids(engine).some((i) => i.startsWith("play:Form of the Cobra:superior"))).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of the Cobra:superior"))!]]);
    advance(engine, () => {
      const af = afOf(state);
      return !!af && currentStealth(state, af.actionId) >= 1;
    });
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(1);
    expect(find(state, "V1").blood).toBe(3); // zero cost
  });

  it("printed: [PRO] is NOT offered once a block attempt is underway (announcement has passed)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
    ]);
    const blockIdx = seen.findIndex((s) => s.ids.includes("block:M"));
    expect(blockIdx).toBeGreaterThan(-1);
    expect(seen.slice(blockIdx).some((s) => s.ids.some((i) => i.startsWith("play:Form of the Cobra:superior")))).toBe(false);
  });

  it("printed: without [pro] neither mode is offered; superior mode is not a strike", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const offered = ids(engine).filter((i) => i.startsWith("play:Form of the Cobra"));
    expect(offered.some((i) => i.startsWith("play:Form of the Cobra:basic"))).toBe(true);
    expect(offered.some((i) => i.startsWith("play:Form of the Cobra:superior"))).toBe(false);
    const noPro = threeSeatGame();
    Object.assign(find(noPro, "V1"), { disciplines: {}, blood: 3 });
    seatOf(noPro, "Alice").hand.push({ id: "fc1", name: "Form of the Cobra" });
    const e2 = new VtesEngine(noPro, testRegistry);
    runTrace(e2, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(ids(e2).some((i) => i.includes("Form of the Cobra"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Party Out Of Bounds (102231)
// ---------------------------------------------------------------------------

describe("Party Out Of Bounds (102231)", () => {
  it("printed: [obf] reduce a bleed against you by exactly 2 (3-bleed lands for 1)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { bleedAmount: 3 });
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { obf: "basic" }, blood: 3 });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    turnFrame(state).seat = "Alice";
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:Party Out Of Bounds"],
    ]);
    expect(seatOf(state, "Bob").pool).toBe(9); // 3 - 2
    expect(find(state, "W").blood).toBe(3); // zero cost
  });

  it("printed: [pre] only during polling — this vampire gets exactly +2 votes", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {} });
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { pre: "basic" } });
    seatOf(state, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "play:Anarchist Uprising"],
      ["Bob", "play:Party Out Of Bounds"],
      ["Bob", "vote:W:for"],
    ]);
    expect(seen.some((s) => s.window === "referendum.polling" && s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(true);
    const vote = state.eventLog.find((e) => e.type === "VoteCast" && e.minion === "W")!;
    expect(vote).toMatchObject({ count: 2, inFavor: true }); // untitled base 0 + exactly 2
  });

  it("printed: [pre] is not offered outside the polling step", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { pre: "basic" } });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(false);
  });

  it("printed: [pro] +1 intercept, exactly", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic" } });
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { pro: "basic" } });
    seatOf(state, "Alice").hand.push({ id: "lic", name: "Lost in Crowds" }); // +1 stealth, so intercept is needed
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", "play:Lost in Crowds"],
      ["Bob", "play:Party Out Of Bounds"],
    ], () => state.eventLog.some((e) => e.type === "InterceptModified" && e.source === "Party Out Of Bounds"));
    const ev = state.eventLog.find((e) => e.type === "InterceptModified" && e.source === "Party Out Of Bounds")!;
    expect(ev.type === "InterceptModified" ? [ev.minion, ev.delta] : undefined).toEqual(["W", 1]);
    const af = afOf(state)!;
    expect(currentIntercept(state, af.actionId, "W")).toBe(1);
  });

  it("printed: requires an Anarch — a Camarilla vampire gets none of its modes", () => {
    // Bleed modes ([obf] reduce / [pro] intercept):
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { sect: "camarilla", disciplines: { obf: "basic", pro: "basic" } });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(false);
    // Polling mode ([pre] votes):
    const state2 = threeSeatGame();
    Object.assign(find(state2, "W"), { sect: "camarilla", disciplines: { pre: "basic" } });
    seatOf(state2, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    seatOf(state2, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine2 = new VtesEngine(state2, testRegistry);
    const seen2 = drive(engine2, state2, [["Alice", "play:Anarchist Uprising"]]);
    expect(seen2.some((s) => s.window === "referendum.polling" && s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(false);
  });

  it("printed: [pre] cannot be used during a referendum that is automatically passing (G00022 PIB 20150105)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { pre: "basic" } });
    seatOf(state, "Alice").hand.push({ id: "au1", name: "Anarchist Uprising" });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    (state as unknown as { autoPassNextReferendum?: boolean }).autoPassNextReferendum = true;
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Alice", "play:Anarchist Uprising"]]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(false);
    expect(count(state, "VoteCast")).toBe(0); // polling never happened
    expect(count(state, "ReferendumResolved")).toBe(1);
    expect(state.seats.map((s) => s.pool)).toEqual([9, 8, 9]); // AU applied: 1 pool per minion
  });
});

// ---------------------------------------------------------------------------
// The Platinum Protocol (102232) + rulings 8642/8643.102232
// ---------------------------------------------------------------------------

describe("The Platinum Protocol (102232)", () => {
  function platGame(disc: Record<string, "basic" | "superior">, sect: string | null = "anarch") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 3, sect });
    seatOf(state, "Alice").hand.push({ id: "pp1", name: "The Platinum Protocol" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("8642.102232: [pro] the corruption target is chosen at resolution, not declaration; all three riders apply", () => {
    const { state, engine } = platGame({ obf: "basic", pre: "basic", pro: "basic" });
    // Declaration: exactly ONE option for V1, and it names no corruption target.
    const decl = ids(engine).filter((i) => i.startsWith("play:The Platinum Protocol"));
    expect(decl).toHaveLength(1);
    expect(decl[0]).not.toContain(":W");
    expect(decl[0]).not.toContain(":M");
    const seen = drive(engine, state, [
      ["Alice", "play:The Platinum Protocol"],
      ["Alice", "choice:The Platinum Protocol:pp1:corrupt:M"],
    ]);
    // The choice exists, at resolution, listing Bob's minions.
    const choiceSeen = seen.find((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol:pp1:corrupt:")));
    expect(choiceSeen).toBeDefined();
    expect(choiceSeen!.ids).toContain("choice:The Platinum Protocol:pp1:corrupt:M");
    expect(choiceSeen!.ids).toContain("choice:The Platinum Protocol:pp1:corrupt:W");
    expect(find(state, "M").corruption?.["Alice"]).toBe(1);
    expect(find(state, "W").corruption?.["Alice"] ?? 0).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(8); // 1 base + [pre] 1
    expect(find(state, "V1").blood).toBe(3); // zero cost, Ⓓ only locks
    expect(find(state, "V1").locked).toBe(true);
  });

  it("8642.102232: the choice is re-derived at resolution — a minion no longer controlled by the target gets no counter", () => {
    const { state, engine } = platGame({ pro: "basic" });
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:The Platinum Protocol"))!]]);
    // Standing in for a control-change effect during the action: M is now Carol's.
    const m = find(state, "M");
    seatOf(state, "Bob").minions = seatOf(state, "Bob").minions.filter((x) => x.id !== "M");
    m.controller = "Carol";
    seatOf(state, "Carol").minions.push(m);
    const seen = drive(engine, state, [["Alice", "choice:The Platinum Protocol:pp1:corrupt:W"]]);
    const choiceSeen = seen.find((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol:pp1:corrupt:")));
    expect(choiceSeen).toBeDefined();
    expect(choiceSeen!.ids).toContain("choice:The Platinum Protocol:pp1:corrupt:W");
    expect(choiceSeen!.ids).not.toContain("choice:The Platinum Protocol:pp1:corrupt:M");
    expect(find(state, "W").corruption?.["Alice"]).toBe(1);
    expect(find(state, "M").corruption?.["Alice"] ?? 0).toBe(0);
  });

  it("8643.102232: putting the counter gives no opportunity to steal it (even at capacity)", () => {
    const { state, engine } = platGame({ pro: "basic" });
    Object.assign(find(state, "M"), { capacity: 1 }); // 1 counter will reach capacity
    const seen = drive(engine, state, [
      ["Alice", "play:The Platinum Protocol"],
      ["Alice", "choice:The Platinum Protocol:pp1:corrupt:M"],
    ]);
    expect(find(state, "M").corruption?.["Alice"]).toBe(1);
    expect(seen.some((s) => s.ids.some((i) => i.includes(":steal")))).toBe(false);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("choice:") && !i.startsWith("choice:The Platinum Protocol")))).toBe(false);
    expect(find(state, "M").controller).toBe("Bob"); // not stolen
    expect(seatOf(state, "Bob").pool).toBe(9); // plain 1-bleed, pro only
  });

  it("printed: [obf] alone is +1 stealth with NO bleed bonus and NO corruption; bare Anarch is a plain bleed", () => {
    const obfOnly = platGame({ obf: "basic" });
    drive(obfOnly.engine, obfOnly.state, [["Alice", "play:The Platinum Protocol"]], () => {
      const af = afOf(obfOnly.state);
      return !!af && af.step === "A";
    });
    expect(currentStealth(obfOnly.state, afOf(obfOnly.state)!.actionId)).toBe(1);
    const seen = drive(obfOnly.engine, obfOnly.state, []);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol")))).toBe(false);
    expect(seatOf(obfOnly.state, "Bob").pool).toBe(9);
    expect(find(obfOnly.state, "M").corruption?.["Alice"] ?? 0).toBe(0);

    const bare = platGame({});
    drive(bare.engine, bare.state, [["Alice", "play:The Platinum Protocol"]]);
    expect(seatOf(bare.state, "Bob").pool).toBe(9); // plain bleed for 1
    expect(find(bare.state, "M").corruption?.["Alice"] ?? 0).toBe(0);
    expect(find(bare.state, "V1").blood).toBe(3);
  });

  it("printed: requires an Anarch, ready — Camarilla and torpor Anarchs are not offered it", () => {
    const cam = platGame({ pro: "basic" }, "camarilla");
    expect(ids(cam.engine).some((i) => i.startsWith("play:The Platinum Protocol"))).toBe(false);
    const torpid = platGame({ pro: "basic" });
    find(torpid.state, "V1").inTorpor = true;
    expect(ids(torpid.engine).some((i) => i.startsWith("play:The Platinum Protocol"))).toBe(false);
  });

  it("printed: no counter when the bleed is blocked", () => {
    const { state, engine } = platGame({ pre: "basic", pro: "basic" });
    const seen = drive(engine, state, [
      ["Alice", "play:The Platinum Protocol"],
      ["Bob", "block:M"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i === "block:M"))).toBe(true);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol")))).toBe(false);
    expect(find(state, "M").corruption?.["Alice"] ?? 0).toBe(0);
    expect(find(state, "W").corruption?.["Alice"] ?? 0).toBe(0);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });

  it("printed: no counter when the bleed succeeds for 0 (reduced by 2)", () => {
    const { state, engine } = platGame({ pro: "basic" });
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { obf: "basic" } });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const seen = drive(engine, state, [
      ["Alice", "play:The Platinum Protocol"],
      ["Bob", "play:Party Out Of Bounds"],
    ]);
    expect(seatOf(state, "Bob").pool).toBe(10); // 1 - 2, floored at 0
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol")))).toBe(false);
    expect(find(state, "M").corruption?.["Alice"] ?? 0).toBe(0);
    expect(find(state, "W").corruption?.["Alice"] ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Review of cae8f45 — breaks that went unnoticed, now pinned. Each test
// carries its positive control in the same fixture pair. (TLF payToCancel
// `who` deletion and Opium Den master bloodCost are documented no-ops in
// .claude/muse-report.md — no test can fail under them, by design.)
// ---------------------------------------------------------------------------

describe("review breaks (cae8f45)", () => {
  /** Bleed, Bob blocks with M, walk the combat windows to a strike decision. */
  function intoStrikes(state: GameState, engine: VtesEngine): void {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
  }

  it("printed: Form of Mist [PRO] does NOT unlock (unlockSelf=false) — the acting vampire stays locked through the continuation", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 4, strength: 1 });
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "fm0", name: "Form of Mist" });
    const engine = new VtesEngine(state, testRegistry);
    intoStrikes(state, engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Form of Mist:superior"))!]]);
    advance(engine, () => {
      const af = afOf(state);
      return !!af && af.step === "A";
    });
    // Continuation happened (blood burned, action reopened)…
    expect(find(state, "V1").blood).toBe(3);
    // …but superior Form of Mist prints no unlock: still locked as the acting minion.
    expect(find(state, "V1").locked).toBe(true);
  });

  it("printed: control — Earth Meld [PRO] DOES unlock in the same strike window (unlockSelf=true)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior" }, blood: 4, strength: 1 });
    Object.assign(find(state, "M"), { blood: 4, strength: 1 });
    seatOf(state, "Alice").hand.push({ id: "em0", name: "Earth Meld" });
    const engine = new VtesEngine(state, testRegistry);
    intoStrikes(state, engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.startsWith("play:Earth Meld:superior"))!]]);
    drive(engine, state, []);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed: Party Out Of Bounds [obf] bleed reduction is NOT (limited) — event stamped limited:false, delta exactly -2", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { bleedAmount: 3 });
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { obf: "basic" }, blood: 3 });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:Party Out Of Bounds"],
    ]);
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "Party Out Of Bounds")!;
    expect(ev.type === "BleedAmountModified" ? [ev.delta, ev.limited] : undefined).toEqual([-2, false]);
    expect(seatOf(state, "Bob").pool).toBe(9); // effect itself landed (positive control)
  });

  it("printed: control — True Love's Face [obf][pre] bleed bonus IS (limited) — event stamped limited:true", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic", pre: "basic" }, blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "tlf", name: "True Love's Face" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Alice", "play:True Love's Face:basic"],
    ], () => state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "True Love's Face"));
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "True Love's Face")!;
    expect(ev.type === "BleedAmountModified" ? [ev.delta, ev.limited] : undefined).toEqual([1, true]);
  });

  it("printed: Opium Den lock costs the acting vampire no blood (acting side's blood unchanged; the pool was paid when played)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ministry", blood: 3 });
    giveIntercept1(find(state, "M"));
    find(state, "M").strength = 0;
    seatOf(state, "Alice").permanents.push(loc("od0", "Opium Den"));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "ability:Opium Den"],
    ], () => state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Opium Den"));
    // Positive control: the grant happened.
    const ev = state.eventLog.find((e) => e.type === "StealthModified" && e.source === "Opium Den")!;
    expect(ev.type === "StealthModified" ? ev.delta : undefined).toBe(1);
    expect(find(state, "V1").blood).toBe(3); // acting recipient pays nothing
    expect(seatOf(state, "Alice").pool).toBe(10); // locking a location in play costs no pool either
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
  });

  it("printed: Platinum [pro] rider fires iff the bleed succeeds for 1 or more — exactly 1 raises the choice, 0 does not", () => {
    // Positive control: plain successful bleed for exactly 1.
    const ok = threeSeatGame();
    Object.assign(find(ok, "V1"), { disciplines: { pro: "basic" }, blood: 3, sect: "anarch" });
    seatOf(ok, "Alice").hand.push({ id: "pp1", name: "The Platinum Protocol" });
    const okEngine = new VtesEngine(ok, testRegistry);
    const okSeen = drive(okEngine, ok, [
      ["Alice", "play:The Platinum Protocol"],
      ["Alice", "choice:The Platinum Protocol:pp1:corrupt:M"],
    ]);
    expect(okSeen.some((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol")))).toBe(true);
    expect(find(ok, "M").corruption?.["Alice"]).toBe(1);
    expect(seatOf(ok, "Bob").pool).toBe(9); // exactly 1 bled

    // Negative: same bleed reduced to 0 — no choice, no counter.
    const zero = threeSeatGame();
    Object.assign(find(zero, "V1"), { disciplines: { pro: "basic" }, blood: 3, sect: "anarch" });
    Object.assign(find(zero, "W"), { sect: "anarch", disciplines: { obf: "basic" } });
    seatOf(zero, "Alice").hand.push({ id: "pp1", name: "The Platinum Protocol" });
    seatOf(zero, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const zeroEngine = new VtesEngine(zero, testRegistry);
    const zeroSeen = drive(zeroEngine, zero, [
      ["Alice", "play:The Platinum Protocol"],
      ["Bob", "play:Party Out Of Bounds"],
    ]);
    expect(seatOf(zero, "Bob").pool).toBe(10); // reduced to 0
    expect(zeroSeen.some((s) => s.ids.some((i) => i.startsWith("choice:The Platinum Protocol")))).toBe(false);
    expect(find(zero, "M").corruption?.["Alice"] ?? 0).toBe(0);
    expect(find(zero, "W").corruption?.["Alice"] ?? 0).toBe(0);
  });

  it("printed: Platinum is an ACTION card — a vampire who cannot pay the action toll is not offered it", () => {
    const tollGame = (blood: number) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: { pro: "basic" }, blood, sect: "anarch" });
      find(state, "V1").attached.push({
        card: { id: "toll1", name: "Fixture Toll" },
        locked: false,
        usedThisPhase: false,
        statics: { actionToll: { blood: 5, exempt: [] } },
        tags: [],
      } as never);
      seatOf(state, "Alice").hand.push({ id: "pp1", name: "The Platinum Protocol" });
      return new VtesEngine(state, testRegistry);
    };
    // Toll is 5 blood, Platinum itself costs 0: blood 2 cannot pay the toll.
    expect(ids(tollGame(2)).some((i) => i.startsWith("play:The Platinum Protocol"))).toBe(false);
    // Positive control: blood 6 covers toll + cost, so the option appears.
    expect(ids(tollGame(6)).some((i) => i.startsWith("play:The Platinum Protocol"))).toBe(true);
  });

  it("printed: Party Out Of Bounds [obf] only usable when the bleed is against YOU — a bystander cannot reduce someone else's bleed", () => {
    // Carol bleeds Alice (Carol's prey); Bob is a bystander with [obf] Party.
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { sect: "anarch", disciplines: { obf: "basic" }, blood: 3 });
    seatOf(state, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    turnFrame(state).seat = "Carol";
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Carol", "bleed:N"]]);
    // Positive control: the bleed really happened and landed on Alice.
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(10);
    expect(find(state, "W").blood).toBe(3); // zero cost, and never played

    // Positive control: same W, bleed against Bob himself — reduce IS offered and works.
    const targeted = threeSeatGame();
    Object.assign(find(targeted, "V1"), { bleedAmount: 3 });
    Object.assign(find(targeted, "W"), { sect: "anarch", disciplines: { obf: "basic" }, blood: 3 });
    seatOf(targeted, "Bob").hand.push({ id: "po1", name: "Party Out Of Bounds" });
    const engine2 = new VtesEngine(targeted, testRegistry);
    const seen2 = drive(engine2, targeted, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:Party Out Of Bounds"],
    ]);
    expect(seen2.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("play:Party Out Of Bounds")))).toBe(true);
    expect(seatOf(targeted, "Bob").pool).toBe(9); // 3 - 2, as in the main obf test
  });
});
