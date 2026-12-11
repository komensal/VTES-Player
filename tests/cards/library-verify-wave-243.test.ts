/**
 * Wave 243 — the Hecata preconstructed deck's crypt cards. Official text
 * and the named rulings are the oracle; the existing handlers are not.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentBleed, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const seatOf = (state: GameState, id: string): GameState["seats"][number] => {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame => {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
};

function give(minion: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry ${name}`);
  minion.attached.push({
    card: { id: minion.id, name }, controller: minion.controller, owner: minion.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
  return minion;
}

function permanent(id: string, name: string, counters = 0): PermanentInPlay {
  return {
    card: { id, name }, controller: "Alice", owner: "Alice", locked: false,
    usedThisPhase: false, statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? [name], counters,
  };
}

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const option = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0];
  if (!option) throw new Error("no legal option");
  engine.choose(option.id);
}

function walkTo(engine: VtesEngine, prefix: string, limit = 160): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    passive(engine);
  }
  return false;
}

function drive(engine: VtesEngine, predicate: () => boolean, limit = 180): void {
  for (let i = 0; i < limit && !predicate(); i++) passive(engine);
  expect(predicate()).toBe(true);
}

function resolveAction(engine: VtesEngine, state: GameState): void {
  drive(engine, () => !state.frames.some((f) =>
    f.kind === "action" || f.kind === "cardPlay" || f.kind === "blockAttempt"));
}

function toPhase(engine: VtesEngine, state: GameState, phase: string): boolean {
  for (let i = 0; i < 100; i++) {
    const turn = state.frames.find((f) => f.kind === "turn");
    if (turn?.kind === "turn" && turn.phase === phase) return true;
    const dp = engine.decision();
    if (!dp) return false;
    const option = dp.options.find((o) => o.id.startsWith("choice:")) ??
      dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
    if (!option) return false;
    engine.choose(option.id);
  }
  return false;
}

// ---------------------------------------------------------------------------
// All twelve cards' printed crypt data; the six textless abilities need no hook
// ---------------------------------------------------------------------------

describe("Hecata precon crypt cards (201717–201728)", () => {
  it("imports every printed sect, title, capacity and Discipline exactly", async () => {
    const { importCryptCard } = await import("../../src/ui/cardinfo.ts");
    const expected: Array<[number, string, object]> = [
      [201717, "Alek König (G6)", { capacity: 3, disciplines: { obl: "superior" } }],
      [201718, "Gebeyehu Abdu (G6)", { capacity: 5,
        disciplines: { for: "basic", aus: "superior", obl: "superior" } }],
      [201719, "Hiromitsu Asano (G6)", { capacity: 4,
        disciplines: { aus: "basic", for: "basic", obl: "basic" } }],
      [201720, 'Holliday "Burgundy" Hall (G6)', { capacity: 5,
        disciplines: { aus: "basic", for: "superior", obl: "superior" } }],
      [201721, "Lenelle, Mambo of Birmingham (G6)", { capacity: 6,
        disciplines: { aus: "basic", for: "superior", obl: "superior" } }],
      [201722, "Marchesa Liliana (G6)", { capacity: 9,
        disciplines: { dom: "basic", ani: "superior", aus: "superior", for: "superior", obl: "superior" } }],
      [201723, "Monica Giovanni (G6)", { capacity: 6,
        disciplines: { aus: "superior", for: "superior", obl: "superior" } }],
      [201724, "Mora, the Death Seer (G6)", { capacity: 7,
        disciplines: { ani: "basic", aus: "superior", for: "superior", obl: "superior" } }],
      [201725, '"Mother" Anja Giovanni (G6)', { capacity: 8,
        disciplines: { dom: "basic", pot: "basic", aus: "superior", for: "superior", obl: "superior" } }],
      [201726, "Parijat, the Dark Oracle (G6)", { capacity: 7,
        disciplines: { aus: "superior", dom: "superior", for: "superior", obl: "superior" } }],
      [201727, "Peter St. John (G6)", { capacity: 2, disciplines: { obl: "basic" } }],
      [201728, "Tommaso Sforza (G6)", { capacity: 7,
        disciplines: { dom: "basic", for: "basic", aus: "superior", obl: "superior", tha: "superior" } }],
    ];
    for (const [id, name, fields] of expected) {
      expect(importCryptCard(id), name).toMatchObject({
        name, clan: "Hecata", sect: "independent", title: null, ...fields,
      });
    }
  });

  it.each([
    "Alek König (G6)", "Gebeyehu Abdu (G6)", "Hiromitsu Asano (G6)",
    'Holliday "Burgundy" Hall (G6)', "Monica Giovanni (G6)", "Peter St. John (G6)",
  ])("printed 'Independent.' only: %s carries no manufactured static or tag", (name) => {
    const entry = testRegistry[name]?.cryptEntry?.();
    expect(entry).toBeDefined();
    expect(entry!.statics).toEqual({});
    expect(entry!.tags).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Lenelle — both cards are fixed at announcement, then exchanged at resolution
// ---------------------------------------------------------------------------

function lenelleGame(): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Hecata", capacity: 6, blood: 4, locked: false });
  give(find(state, "V1"), "Lenelle, Mambo of Birmingham (G6)");
  seatOf(state, "Alice").hand = [
    { id: "give1", name: "Aire of Elation" }, { id: "give2", name: "Conditioning" },
  ];
  seatOf(state, "Alice").ashHeap = [
    { id: "take1", name: "Cats' Guidance" },
    { id: "vamp", name: "Alek König (G6)", crypt: true },
  ];
  seatOf(state, "Alice").library = [{ id: "lib1", name: "Aire of Elation" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Lenelle, Mambo of Birmingham (201721)", () => {
  it("LSJ 20000222: every action option names both the hand card and the ash-heap library card", () => {
    const { state, engine } = lenelleGame();
    expect(walkTo(engine, "act:Lenelle")).toBe(true);
    const swaps = ids(engine).filter((id) => id.includes(":swap:"));
    expect(swaps).toHaveLength(2); // two hand cards, one eligible ash-heap card
    for (const option of swaps) expect(option).toMatch(/:swap:give[12]:take1(?::|$)/);
    expect(swaps.some((id) => id.includes(":vamp"))).toBe(false);
    engine.choose(swaps.find((id) => id.includes(":swap:give1:take1"))!);
    expect(action(state).grantedEffect?.params).toMatchObject({ give: "give1", take: "take1" });
    expect(currentStealth(state, action(state).actionId)).toBe(1);
  });

  it("LSJ 20011023: later zone changes do not change either card named at announcement", () => {
    const { state, engine } = lenelleGame();
    expect(walkTo(engine, "act:Lenelle")).toBe(true);
    engine.choose(ids(engine).find((id) => id.includes(":swap:give1:take1"))!);
    seatOf(state, "Alice").hand.push({ id: "give3", name: "Aire of Elation" });
    seatOf(state, "Alice").ashHeap!.push({ id: "take2", name: "Aire of Elation" });
    expect(action(state).grantedEffect?.params).toMatchObject({ give: "give1", take: "take1" });
    resolveAction(engine, state);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "take1")).toBe(true);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "give1")).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "take2")).toBe(false);
    expect(find(state, "V1").blood).toBe(3); // the printed one-blood action cost
    expect(seatOf(state, "Alice").library.map((c) => c.id)).toEqual(["lib1"]); // an exchange draws nothing
  });
});

// ---------------------------------------------------------------------------
// Marchesa Liliana and Mora — printed statics and their exact windows
// ---------------------------------------------------------------------------

function bleedGame(name: "Marchesa Liliana (G6)" | "Mora, the Death Seer (G6)", ash = 0): T {
  const state = threeSeatGame();
  give(find(state, "V1"), name);
  seatOf(state, "Alice").ashHeap = Array.from({ length: ash }, (_, i) => ({ id: `ash${i}`, name: "Aire of Elation" }));
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Marchesa Liliana (201722)", () => {
  it("printed: her inherent +1 bleed needs no ash-heap payment", () => {
    const { state } = bleedGame("Marchesa Liliana (G6)");
    expect(currentBleed(state, action(state))).toBe(2);
  });

  it("printed: seven removed cards buy one additional bleed, but only on her own bleed action", () => {
    const { state, engine } = bleedGame("Marchesa Liliana (G6)", 7);
    expect(walkTo(engine, "ability:Marchesa Liliana")).toBe(true);
    engine.choose(ids(engine).find((id) => id.includes(":discardFor:bleed:"))!);
    expect(currentBleed(state, action(state))).toBe(3);
    expect(seatOf(state, "Alice").ashHeap).toHaveLength(0);

    const huntState = threeSeatGame();
    give(find(huntState, "V1"), "Marchesa Liliana (G6)");
    seatOf(huntState, "Alice").ashHeap = Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, name: "Aire of Elation" }));
    const huntEngine = new VtesEngine(huntState, testRegistry);
    huntEngine.choose("hunt:V1");
    expect(ids(huntEngine).some((id) => id.includes(":discardFor:bleed:"))).toBe(false);
  });
});

describe("Mora, the Death Seer (201724)", () => {
  it("printed: her inherent +1 bleed is real", () => {
    const { state } = bleedGame("Mora, the Death Seer (G6)");
    expect(currentBleed(state, action(state))).toBe(2);
  });

  it("printed: a locked but ready Mora may move a library card to the bottom; another Methuselah's discard phase gives no choice", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { locked: true });
    give(find(state, "V1"), "Mora, the Death Seer (G6)");
    seatOf(state, "Alice").ashHeap = [{ id: "ash1", name: "Cats' Guidance" }];
    seatOf(state, "Alice").library = [{ id: "top", name: "Aire of Elation" }, { id: "bottom", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(toPhase(engine, state, "discard")).toBe(true);
    const option = ids(engine).find((id) => id.includes("discardPhaseChoice:ash1"));
    expect(option).toBeDefined();
    engine.choose(option!);
    expect(seatOf(state, "Alice").library.map((c) => c.id)).toEqual(["top", "bottom", "ash1"]);

    const other = threeSeatGame();
    give(find(other, "V1"), "Mora, the Death Seer (G6)");
    seatOf(other, "Alice").ashHeap = [{ id: "ash1", name: "Cats' Guidance" }];
    const turn = other.frames[0];
    if (turn?.kind !== "turn") throw new Error("no turn");
    turn.seat = "Bob";
    const otherEngine = new VtesEngine(other, testRegistry);
    expect(toPhase(otherEngine, other, "discard")).toBe(true);
    expect(ids(otherEngine).some((id) => id.includes("discardPhaseChoice:ash1"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// "Mother" Anja Giovanni — readiness, actual use, once per turn, and fizzles
// ---------------------------------------------------------------------------

function anjaGame(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Hecata", capacity: 6, blood: 4, locked: false });
  state.seats[0]!.minions.push(give(makeMinion("AN", "Alice", { clan: "Hecata", blood: 2 }), '"Mother" Anja Giovanni (G6)'));
  state.seats[0]!.permanents.push(permanent("ga", "The Gate of Acheron", 1));
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function takeGateAction(engine: VtesEngine, id = "ga", actor = "V1"): void {
  engine.choose(`act:The Gate of Acheron:${id}:counter:${actor}`);
}

function declineAnja(engine: VtesEngine): void {
  expect(walkTo(engine, 'choice:"Mother" Anja Giovanni (G6)', 40)).toBe(true);
  engine.choose("pass");
}

describe('"Mother" Anja Giovanni (201725)', () => {
  it("printed: accepting burns her blood and unlocks the other Hecata; declining leaves both unchanged", () => {
    const accepted = anjaGame();
    takeGateAction(accepted.engine);
    expect(walkTo(accepted.engine, 'choice:"Mother" Anja Giovanni (G6)', 40)).toBe(true);
    accepted.engine.choose(ids(accepted.engine).find((id) => id.includes(":unlockAfterResolution:yes"))!);
    expect(find(accepted.state, "AN").blood).toBe(1);
    expect(find(accepted.state, "V1").locked).toBe(false);

    const declined = anjaGame();
    takeGateAction(declined.engine);
    declineAnja(declined.engine);
    expect(find(declined.state, "AN").blood).toBe(2);
    expect(find(declined.state, "V1").locked).toBe(true);
  });

  it("printed: a torpid Anja offers nothing even when the acting Hecata remains locked", () => {
    const { state, engine } = anjaGame((s) => Object.assign(find(s, "AN"), { inTorpor: true, locked: true }));
    takeGateAction(engine);
    resolveAction(engine, state);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(ids(engine).some((id) => id.startsWith('choice:"Mother" Anja Giovanni (G6)'))).toBe(false);
    expect(find(state, "AN").blood).toBe(2);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("printed: a blocked Hecata action offers no unlock and burns none of Anja's blood", () => {
    const { state, engine } = anjaGame((s) => find(s, "M").attached.push({
      card: { id: "bike", name: "Sport Bike" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: { intercept: 2 }, tags: ["equipment"],
    }));
    takeGateAction(engine);
    expect(walkTo(engine, "block:M")).toBe(true);
    engine.choose("block:M");
    resolveAction(engine, state);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && !e.success)).toBe(true);
    expect(ids(engine).some((id) => id.startsWith('choice:"Mother" Anja Giovanni (G6)'))).toBe(false);
    expect(find(state, "AN").blood).toBe(2);
  });

  it("ANK 20220218: an unblocked Hecata action that fizzles is still a successful action", () => {
    const { state, engine } = anjaGame();
    takeGateAction(engine);
    // The granting permanent is gone at resolution: no counter can be moved,
    // so the action succeeds with no effect rather than becoming blocked.
    seatOf(state, "Alice").permanents = [];
    expect(walkTo(engine, 'choice:"Mother" Anja Giovanni (G6)', 60)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
  });

  it("printed: declining the first offer does not spend the once-per-turn ability, but using it does", () => {
    const { state, engine } = anjaGame((s) => {
      s.seats[0]!.permanents.push(permanent("ga2", "The Gate of Acheron", 1));
      s.seats[0]!.minions.push(makeMinion("H2", "Alice", { clan: "Hecata", blood: 3 }));
    });
    takeGateAction(engine);
    declineAnja(engine);

    // A second, different Hecata takes another eligible action this turn.
    takeGateAction(engine, "ga2", "H2");
    expect(walkTo(engine, 'choice:"Mother" Anja Giovanni (G6)', 40)).toBe(true);
    engine.choose(ids(engine).find((id) => id.includes(":unlockAfterResolution:yes"))!);
    expect(find(state, "AN").blood).toBe(1);

    // Reset the two actors' action locks only; Anja's once-per-turn use stays spent.
    find(state, "V1").locked = false;
    find(state, "H2").locked = false;
    const ga = seatOf(state, "Alice").permanents.find((p) => p.card.id === "ga")!;
    const ga2 = seatOf(state, "Alice").permanents.find((p) => p.card.id === "ga2")!;
    ga.counters = 1;
    ga2.counters = 1;
    takeGateAction(engine, "ga2", "V1");
    resolveAction(engine, state);
    expect(ids(engine).some((id) => id.startsWith('choice:"Mother" Anja Giovanni (G6)'))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Parijat — a real library-cost toll, including forced blocks and cancellation
// ---------------------------------------------------------------------------

function parijatGame(options: {
  library?: number; tag?: "wraith" | "zombie"; torpid?: boolean; forced?: boolean; cancel?: boolean;
} = {}): T {
  const state = threeSeatGame();
  const ally = makeAlly("A1", "Alice", 3);
  ally.attached.push({
    card: { id: "A1", name: "Screamer" }, controller: "Alice", owner: "Alice", locked: false,
    usedThisPhase: false, statics: {}, tags: [options.tag ?? "wraith"],
  });
  state.seats[0]!.minions.push(ally);
  state.seats[0]!.minions.push(give(makeMinion("V9", "Alice", {
    blood: 4, inTorpor: options.torpid === true, locked: options.torpid === true,
  }), "Parijat, the Dark Oracle (G6)"));
  Object.assign(find(state, "M"), {
    blood: 3, locked: options.forced === true || options.cancel === true, title: "prince" as const,
  });
  seatOf(state, "Bob").library = Array.from({ length: options.library ?? 3 }, (_, i) => ({
    id: `bl${i}`, name: "Aire of Elation",
  }));
  if (options.forced || options.cancel) seatOf(state, "Bob").hand.push({ id: "std", name: "Second Tradition: Domain" });
  if (options.cancel) seatOf(state, "Carol").hand.push({ id: "di", name: "Direct Intervention" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:A1");
  return { state, engine };
}

describe("Parijat, the Dark Oracle (201726)", () => {
  it("printed: wraith and zombie allies both trigger it, while a torpid Parijat imposes no toll", () => {
    for (const tag of ["wraith", "zombie"] as const) {
      const { state, engine } = parijatGame({ tag });
      expect(walkTo(engine, "block:M")).toBe(true);
      const before = seatOf(state, "Bob").library.length;
      engine.choose("block:M");
      expect(seatOf(state, "Bob").library).toHaveLength(before - 1);
      expect(seatOf(state, "Bob").ashHeap!.some((c) => c.id === "bl0")).toBe(true);
    }
    const torpid = parijatGame({ torpid: true });
    expect(walkTo(torpid.engine, "block:M")).toBe(true);
    const before = seatOf(torpid.state, "Bob").library.length;
    torpid.engine.choose("block:M");
    expect(seatOf(torpid.state, "Bob").library).toHaveLength(before);

    const locked = parijatGame(); // locked is still ready; only torpor turns the static off
    find(locked.state, "V9").locked = true;
    expect(walkTo(locked.engine, "block:M")).toBe(true);
    locked.engine.choose("block:M");
    expect(seatOf(locked.state, "Bob").ashHeap!.some((c) => c.id === "bl0")).toBe(true);
  });

  it("ANK 20260317: a forced block pays after the replacement draw and before BlockDeclared", () => {
    const { state, engine } = parijatGame({ forced: true });
    expect(walkTo(engine, "play:Second Tradition: Domain:basic:M:block")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))!);
    drive(engine, () => state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M"));
    const log = state.eventLog;
    const draw = log.findIndex((e) => e.type === "CardDrawn" && e.seat === "Bob");
    const toll = log.findIndex((e) => e.type === "LibraryTopBurned" && e.seat === "Bob");
    const declared = log.findIndex((e) => e.type === "BlockDeclared" && e.blocker === "M");
    expect(draw).toBeGreaterThanOrEqual(0);
    expect(toll).toBeGreaterThan(draw);
    expect(declared).toBeGreaterThan(toll);
    expect(seatOf(state, "Bob").ashHeap!.some((c) => c.id === "bl1")).toBe(true);
  });

  it("ANK 20260317: a cancelled forced-block card never pays Parijat's library cost", () => {
    const { state, engine } = parijatGame({ cancel: true });
    expect(walkTo(engine, "play:Second Tradition: Domain:basic:M:block")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Second Tradition: Domain:basic:M:block"))!);
    expect(walkTo(engine, "play:Direct Intervention", 30)).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Direct Intervention"))!);
    drive(engine, () => !state.frames.some((f) => f.kind === "cardPlay"));
    expect(state.eventLog.some((e) => e.type === "LibraryTopBurned" && e.seat === "Bob")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "M")).toBe(false);
  });

  it("ANK 20260317: an empty library prevents both a declared and a forced block attempt", () => {
    const declared = parijatGame({ library: 0 });
    expect(walkTo(declared.engine, "block:M", 20)).toBe(false);
    expect(declared.state.eventLog.some((e) => e.type === "LibraryTopBurned")).toBe(false);

    const forced = parijatGame({ library: 0, forced: true });
    expect(walkTo(forced.engine, "play:Second Tradition: Domain:basic:M:block", 30)).toBe(false);
    expect(forced.state.eventLog.some((e) => e.type === "BlockDeclared")).toBe(false);
  });

  it("ANK 20260317: the replacement can consume the only card that would have paid the forced-block cost", () => {
    const { engine } = parijatGame({ library: 1, forced: true });
    expect(walkTo(engine, "play:Second Tradition: Domain:basic:M:block", 30)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Tommaso Sforza — ready, own wraith/zombie, blood, once per turn
// ---------------------------------------------------------------------------

function tommasoGame(options: {
  tag?: "wraith" | "zombie"; torpid?: boolean; blood?: number; allyController?: "Alice" | "Bob";
} = {}): T {
  const state = threeSeatGame();
  const allyController = options.allyController ?? "Alice";
  const ally = makeAlly("A1", allyController, 3);
  ally.attached.push({
    card: { id: "A1", name: "Screamer" }, controller: allyController, owner: allyController, locked: false,
    usedThisPhase: false, statics: {}, tags: [options.tag ?? "wraith"],
  });
  seatOf(state, allyController).minions.push(ally);
  state.seats[0]!.minions.push(give(makeMinion("V9", "Alice", {
    capacity: 7, blood: options.blood ?? 3,
    inTorpor: options.torpid === true, locked: options.torpid === true,
  }), "Tommaso Sforza (G6)"));
  Object.assign(find(state, "V1"), { disciplines: { cel: "basic", tha: "basic" }, blood: 4 });
  Object.assign(find(state, "W"), { disciplines: { cel: "basic", tha: "basic" }, blood: 4 });
  Object.assign(find(state, "M"), { disciplines: { cel: "basic", tha: "basic" }, blood: 4 });
  const rusher = allyController === "Alice" ? "W" : "V1";
  seatOf(state, find(state, rusher).controller).hand.push({ id: "rush1", name: "Hunter's Mark" });
  const engine = new VtesEngine(state, testRegistry);
  expect(walkTo(engine, "play:Hunter's Mark")).toBe(true);
  engine.choose(ids(engine).find((id) => id.startsWith("play:Hunter's Mark") && id.includes(":A1:"))!);
  return { state, engine };
}

describe("Tommaso Sforza (201728)", () => {
  it.each(["wraith", "zombie"] as const)("printed: ends combat involving his controller's %s ally for one blood", (tag) => {
    const { state, engine } = tommasoGame({ tag });
    expect(walkTo(engine, "ability:Tommaso Sforza (G6)")).toBe(true);
    engine.choose(ids(engine).find((id) => id.includes(":endcombat"))!);
    expect(find(state, "V9").blood).toBe(2);
    expect(find(state, "V9").locked).toBe(false);
    expect(find(state, "V9").attached[0]!.usedThisTurn).toBe(true);
  });

  it("printed: another Methuselah's wraith does not qualify as an ally you control", () => {
    const { state, engine } = tommasoGame({ allyController: "Bob" });
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes("Tommaso Sforza") && o.id.includes(":endcombat"))).toBe(false);
      if (dp.options.some((o) => o.id === "strike:hand")) break;
      passive(engine);
    }
    expect(find(state, "V9").blood).toBe(3);
  });

  it("printed: torpor removes the offer even when he has blood", () => {
    const { state, engine } = tommasoGame({ torpid: true });
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes("Tommaso Sforza") && o.id.includes(":endcombat"))).toBe(false);
      if (dp.options.some((o) => o.id === "strike:hand")) break;
      passive(engine);
    }
    expect(find(state, "V9").blood).toBe(3);
  });

  it("printed: a second combat in the same turn gives no second offer", () => {
    const { state, engine } = tommasoGame();
    expect(walkTo(engine, "ability:Tommaso Sforza (G6)")).toBe(true);
    engine.choose(ids(engine).find((id) => id.includes(":endcombat"))!);
    drive(engine, () => !state.frames.some((f) => f.kind === "combat" || f.kind === "action"));
    seatOf(state, "Bob").hand.push({ id: "rush2", name: "Hunter's Mark" });
    expect(walkTo(engine, "play:Hunter's Mark")).toBe(true);
    const rush = ids(engine).find((id) => id.startsWith("play:Hunter's Mark") && id.includes(":M:") && id.includes(":A1:"));
    expect(rush).toBeDefined();
    engine.choose(rush!);
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes("Tommaso Sforza") && o.id.includes(":endcombat"))).toBe(false);
      if (dp.options.some((o) => o.id === "strike:hand")) break;
      passive(engine);
    }
    expect(find(state, "V9").blood).toBe(2);
  });
});
