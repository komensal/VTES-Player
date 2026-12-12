/**
 * Wave 246 — priority masters and their open ruling items.
 * Official text: data/vtes-raw.json. Rulings: rules:lookup and the cited
 * official threads/rulebook passages. No assertion is copied from a handler.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
  ReferendumFrame,
  SeatId,
} from "../../src/engine/index.ts";
import { currentStealth, handSizeOf, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Table = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}
function seatOf(state: GameState, id: SeatId): GameState["seats"][number] {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}
function permanent(id: string, name: string, controller?: SeatId): PermanentInPlay {
  const handler = testRegistry[name];
  if (!handler) throw new Error(`missing handler ${name}`);
  return {
    card: { id, name },
    ...(controller ? { controller } : {}),
    locked: false,
    usedThisPhase: false,
    statics: handler.permanentStatics ?? {},
    tags: handler.permanentTags ?? [],
  };
}
function masterPhase(state: GameState, seat: SeatId = "Alice", actions = 1): void {
  const frame = state.frames[0];
  if (frame?.kind !== "turn") throw new Error("fixture");
  frame.seat = seat;
  frame.phase = "master";
  frame.masterActionsLeft = actions;
}
function minionPhase(state: GameState, seat: SeatId = "Alice"): void {
  const frame = state.frames[0];
  if (frame?.kind !== "turn") throw new Error("fixture");
  frame.seat = seat;
  frame.phase = "minion";
}
function unlockPhase(state: GameState, seat: SeatId = "Alice"): void {
  const frame = state.frames[0];
  if (frame?.kind !== "turn") throw new Error("fixture");
  frame.seat = seat;
  frame.phase = "unlock";
  frame.unlockDone = false;
  frame.unlockAbilitiesDone = false;
}
function play(engine: VtesEngine, name: string): string {
  const option = ids(engine).find((id) => id.startsWith(`play:${name}`));
  if (!option) throw new Error(`${name} not offered: ${ids(engine).join(", ")}`);
  engine.choose(option);
  return option;
}
function settlePlays(engine: VtesEngine, state: GameState, limit = 100): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((frame) => frame.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pass = dp.options.find((option) => option.id === "pass");
    if (!pass) throw new Error(`no pass in ${dp.window}: ${ids(engine).join(", ")}`);
    engine.choose(pass.id);
  }
  throw new Error("card-play stack did not settle");
}
function cheapest(dp: DecisionPoint): string {
  const option = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ?? dp.options[0];
  if (!option) throw new Error(`no option in ${dp.window}`);
  return option.id;
}
function turnNumber(state: GameState): number {
  const frame = state.frames.find((f) => f.kind === "turn");
  return frame?.kind === "turn" ? frame.turnNumber : 0;
}
function drift(engine: VtesEngine, stop: () => boolean, limit = 250): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    if (stop()) return engine.decision()!;
    const dp = engine.decision();
    if (!dp || dp.window === "choice") return dp!;
    engine.choose(cheapest(dp));
  }
  throw new Error(`drift limit: ${ids(engine).join(", ")}`);
}
function filler(prefix: string, count: number): Array<{ id: string; name: string }> {
  return Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, name: "Threats" }));
}
function pushReferendum(state: GameState, variant: "political" | "bloodHunt"): void {
  state.frames.push({
    kind: "referendum",
    actionId: "verify-246",
    variant,
    caller: "Alice",
    callingMinion: variant === "political" ? "V1" : null,
    cardName: variant === "political" ? "Anarchist Uprising" : "",
    cardInstanceId: null,
    step: "polling",
    terms: {},
    votes: [],
    usedSources: [],
    voteGrants: {},
    cycle: { order: ["Alice", "Bob", "Carol"], cursor: 0, passes: 0 },
    bloodHuntTarget: null,
  } as ReferendumFrame);
}
function referendum(state: GameState): ReferendumFrame {
  const frame = state.frames.find((f) => f.kind === "referendum");
  if (frame?.kind !== "referendum") throw new Error("no referendum");
  return frame;
}
function dreamState(phase: "master" | "minion" | "unlock" = "master"): GameState {
  const state = threeSeatGame();
  if (phase === "unlock") unlockPhase(state);
  else if (phase === "minion") minionPhase(state);
  else masterPhase(state);
  state.seats[0]!.permanents.push({ ...permanent("ds1", "Dreams of the Sphinx"), counters: 0 });
  return state;
}

// ---------------------------------------------------------------------------
// Political Hunting Ground (101415)
// ---------------------------------------------------------------------------
describe("Political Hunting Ground (101415)", () => {
  it("rulebook pp. 7–8: the Lasombra icon requires a ready Lasombra, not an unlocked one", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "ph", name: "Political Hunting Ground" });
    const engine = new VtesEngine(state, testRegistry);
    const offered = () => ids(engine).some((id) => id.startsWith("play:Political Hunting Ground"));

    find(state, "V1").clan = "Tremere";
    expect(offered()).toBe(false);
    find(state, "V1").clan = "Lasombra";
    find(state, "V1").locked = true;
    expect(offered()).toBe(true);
    find(state, "V1").inTorpor = true;
    expect(offered()).toBe(false);
    find(state, "V1").inTorpor = false;
    expect(offered()).toBe(true);
  });

  it("printed text: costs 2 pool, is unique, and feeds one own ready vampire once each unlock", () => {
    const state = threeSeatGame();
    masterPhase(state);
    Object.assign(find(state, "V1"), { clan: "Lasombra", blood: 2 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1 }));
    seatOf(state, "Alice").hand.push({ id: "ph1", name: "Political Hunting Ground" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Political Hunting Ground");
    settlePlays(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(8);

    seatOf(state, "Alice").hand.push({ id: "ph2", name: "Political Hunting Ground" });
    expect(ids(engine).some((id) => id.startsWith("play:Political Hunting Ground"))).toBe(false);

    unlockPhase(state);
    state.seats[0]!.permanents.push(permanent("park", "Park Hunting Ground"));
    expect(ids(engine)).toContain("ability:Political Hunting Ground:ph1:gain:V1");
    expect(ids(engine)).toContain("ability:Political Hunting Ground:ph1:gain:V2");
    expect(ids(engine)).not.toContain("ability:Political Hunting Ground:ph1:gain:M");
    runTrace(engine, [["Alice", "ability:Political Hunting Ground:ph1:gain:V1"]]);
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "V1").usedHuntingGroundThisTurn).toBe(true);
    expect(ids(engine)).not.toContain("ability:Park Hunting Ground:park:gain:V1");
    expect(ids(engine)).not.toContain("ability:Political Hunting Ground:ph1:gain:V2");
    expect(find(state, "V2").blood).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Power Structure (101430)
// ---------------------------------------------------------------------------
describe("Power Structure (101430)", () => {
  it("RTR 20001020: the Lasombra icon is a play requirement; the card itself costs no pool", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "ps1", name: "Power Structure" });
    const engine = new VtesEngine(state, testRegistry);
    const offered = () => ids(engine).some((id) => id.startsWith("play:Power Structure"));
    find(state, "V1").clan = "Tremere";
    expect(offered()).toBe(false);
    find(state, "V1").clan = "Lasombra";
    expect(offered()).toBe(true);
    find(state, "V1").inTorpor = true;
    expect(offered()).toBe(false);
    find(state, "V1").inTorpor = false;

    play(engine, "Power Structure");
    settlePlays(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(10);
    expect(seatOf(state, "Alice").permanents.map((p) => p.card.id)).toContain("ps1");
    seatOf(state, "Alice").hand.push({ id: "ps2", name: "Power Structure" });
    expect(offered()).toBe(false);
  });

  it("printed text: one lock gives +1 vote to each of your ready Lasombra and nobody else", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Lasombra";
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { clan: "Lasombra" }),
      makeMinion("V3", "Alice", { clan: "Tremere" }),
      makeMinion("V4", "Alice", { clan: "Lasombra", inTorpor: true }),
    );
    find(state, "M").clan = "Lasombra";
    state.seats[0]!.permanents.push(permanent("ps", "Power Structure"));
    pushReferendum(state, "political");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Power Structure:ps:votes"]]);

    const grants = referendum(state).minionVoteGrants;
    expect(grants?.["V1"]).toEqual({ any: 1, for: 0, against: 0 });
    expect(grants?.["V2"]).toEqual({ any: 1, for: 0, against: 0 });
    expect(grants?.["V3"]).toBeUndefined();
    expect(grants?.["V4"]).toBeUndefined();
    expect(grants?.["M"]).toBeUndefined();
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(ids(engine)).not.toContain("ability:Power Structure:ps:votes");
  });

  it("ANK 20190606-2 (8089.101430): unavailable in a blood hunt, available in political polling", () => {
    const political = threeSeatGame();
    find(political, "V1").clan = "Lasombra";
    political.seats[0]!.permanents.push(permanent("ps", "Power Structure"));
    pushReferendum(political, "political");
    const control = new VtesEngine(political, testRegistry);
    expect(ids(control)).toContain("ability:Power Structure:ps:votes");

    const bloodHunt = threeSeatGame();
    find(bloodHunt, "V1").clan = "Lasombra";
    bloodHunt.seats[0]!.permanents.push(permanent("ps", "Power Structure"));
    pushReferendum(bloodHunt, "bloodHunt");
    const engine = new VtesEngine(bloodHunt, testRegistry);
    expect(ids(engine)).not.toContain("ability:Power Structure:ps:votes");
  });

  // 8090.101430: not applicable — the ruling concerns Church of the Order of
  // St. Blaise adding a counter to a counter-card before it burns. Power
  // Structure has no counters and no burn-at-zero clause.
  // 8091.101430 / LSJ 19970414: not applicable — a Ventrue action moving blood
  // to a powerbase is not an ability printed on Power Structure.
  // 8092.101430 / LSJ 20080604: not applicable — same Ventrue powerbase action;
  // Power Structure grants no action and no blood movement.
  // 8093.101430 / LSJ 20050128 / LSJ 20080603: not applicable — the ruling says
  // a Baron requirement is also an Anarch requirement (Open War), not a Lasombra
  // requirement. The Lasombra requirement is tested above instead.
  // 8094.101430 / RTR 19980928: not applicable — stealing blood from your own
  // powerbase concerns powerbase raid actions, absent from Power Structure.
  // 8095.101430 / ANK 20230814: not applicable — Deep Song changes the acting
  // minion in combat; Power Structure has no combat or acting-minion read.
  // 8096.101430 / ANK 20221102: not applicable — a cost reduction for minion
  // cards belongs to another location; Power Structure has no cost reduction.
});

// ---------------------------------------------------------------------------
// Elder Library (100620)
// ---------------------------------------------------------------------------
describe("Elder Library (100620)", () => {
  it("ANK 20221028 (7491.100620): the second copy contests without adding hand size", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "el1", name: "Elder Library" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Elder Library");
    settlePlays(engine, state);
    expect(handSizeOf(state, "Alice")).toBe(8);
    expect(seatOf(state, "Alice").pool).toBe(9);

    masterPhase(state, "Bob");
    seatOf(state, "Bob").hand.push({ id: "el2", name: "Elder Library" });
    play(engine, "Elder Library");
    expect(handSizeOf(state, "Bob")).toBe(7);
    settlePlays(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(9);
    expect(handSizeOf(state, "Alice")).toBe(7);
    expect(handSizeOf(state, "Bob")).toBe(7);
    expect(seatOf(state, "Alice").permanents).toEqual([]);
    expect(seatOf(state, "Bob").permanents).toEqual([]);
    expect(seatOf(state, "Alice").contested?.map((p) => p.card.id)).toEqual(["el1"]);
    expect(seatOf(state, "Bob").contested?.map((p) => p.card.id)).toEqual(["el2"]);
    expect(state.eventLog.some((event) => event.type === "PermanentBurned")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Life in the City (101104)
// ---------------------------------------------------------------------------
describe("Life in the City (101104)", () => {
  it("rulebook p. 49: gives 1 blood to another Methuselah's ready vampire and refunds one MPA", () => {
    const state = threeSeatGame();
    masterPhase(state);
    Object.assign(find(state, "W"), { blood: 3 });
    find(state, "M").locked = true;
    find(state, "N").inTorpor = true;
    state.seats[0]!.minions.push(makeMinion("A", "Alice", { kind: "ally" }));
    seatOf(state, "Alice").hand.push({ id: "lit", name: "Life in the City" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("play:Life in the City:-:W:lit");
    expect(ids(engine)).toContain("play:Life in the City:-:M:lit"); // locked is still ready
    expect(ids(engine)).not.toContain("play:Life in the City:-:N:lit");
    expect(ids(engine)).not.toContain("play:Life in the City:-:A:lit");

    runTrace(engine, [["Alice", "play:Life in the City:-:W:lit"]]);
    settlePlays(engine, state);
    expect(find(state, "W").blood).toBe(4);
    const turn = state.frames[0];
    expect(turn?.kind === "turn" && turn.masterActionsLeft).toBe(1);
    expect(turn?.kind === "turn" && turn.trifleGained).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Guardian Angel (100866)
// ---------------------------------------------------------------------------
describe("Guardian Angel (100866)", () => {
  it("printed text: attaches for 2 pool only to your own ready vampire", () => {
    const state = threeSeatGame();
    masterPhase(state);
    find(state, "N").inTorpor = true;
    state.seats[0]!.minions.push(makeMinion("A", "Alice", { kind: "ally" }));
    seatOf(state, "Alice").hand.push({ id: "ga", name: "Guardian Angel" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("play:Guardian Angel:-:V1:ga");
    expect(ids(engine)).not.toContain("play:Guardian Angel:-:M:ga");
    expect(ids(engine)).not.toContain("play:Guardian Angel:-:N:ga");
    expect(ids(engine)).not.toContain("play:Guardian Angel:-:A:ga");
    runTrace(engine, [["Alice", "play:Guardian Angel:-:V1:ga"]]);
    settlePlays(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(8);
    expect(find(state, "V1").attached.map((p) => p.card.id)).toContain("ga");
  });

  it("printed text: prevents 1 damage once each combat, not once each round", () => {
    function intoCombat(): Table {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
      Object.assign(find(state, "M"), { blood: 5, strength: 1 });
      find(state, "M").attached.push(permanent("ga", "Guardian Angel", "Bob"));
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      return { state, engine };
    }
    function walkToPrevent(engine: VtesEngine): boolean {
      for (let i = 0; i < 100; i++) {
        const dp = engine.decision();
        if (!dp) return false;
        if (ids(engine).includes("ability:Guardian Angel:ga:prevent")) return true;
        engine.choose(cheapest(dp));
      }
      return false;
    }

    const { state, engine } = intoCombat();
    expect(walkToPrevent(engine)).toBe(true);
    runTrace(engine, [["Bob", "ability:Guardian Angel:ga:prevent"]]);
    expect(state.eventLog.some((event) =>
      event.type === "DamagePrevented" && event.minion === "M" && event.amount === 1)).toBe(true);
    const combat = state.frames.find((frame) => frame.kind === "combat");
    expect(combat?.kind === "combat" && combat.usedThisCombat).toContain("ga");

    // Force a second round. The same copy stays spent for this whole combat.
    if (combat?.kind !== "combat") throw new Error("no combat");
    combat.presses.acting = 1;
    const round = combat.round;
    for (let i = 0; i < 100; i++) {
      const live = state.frames.find((frame) => frame.kind === "combat");
      if (live?.kind !== "combat") throw new Error("combat ended before round two");
      if (live.round > round) break;
      const dp = engine.decision()!;
      engine.choose(dp.options.find((option) => option.id === "press:continue")?.id ?? cheapest(dp));
    }
    expect(walkToPrevent(engine)).toBe(false);

    const fresh = intoCombat();
    expect(walkToPrevent(fresh.engine)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Haven Uncovered (100897)
// ---------------------------------------------------------------------------
describe("Haven Uncovered (100897)", () => {
  it("printed text: any ready vampire is a legal bearer; torpor and allies are not", () => {
    const state = threeSeatGame();
    masterPhase(state);
    find(state, "W").locked = true;
    find(state, "N").inTorpor = true;
    state.seats[0]!.minions.push(makeMinion("A", "Alice", { kind: "ally" }));
    seatOf(state, "Alice").hand.push({ id: "hu", name: "Haven Uncovered" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("play:Haven Uncovered:-:W:hu");
    expect(ids(engine)).not.toContain("play:Haven Uncovered:-:N:hu");
    expect(ids(engine)).not.toContain("play:Haven Uncovered:-:A:hu");
  });

  it("rulebook p. 49: the bearer's burn action has +1 stealth and targets the card's controller", () => {
    const state = threeSeatGame();
    minionPhase(state, "Bob");
    find(state, "W").attached.push(permanent("hu", "Haven Uncovered", "Alice"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Bob", "act:Haven Uncovered:hu:burn:W"]]);
    const action = [...state.frames].reverse().find((frame) => frame.kind === "action");
    if (action?.kind !== "action") throw new Error("no action");
    expect(action.target).toBe("Alice");
    expect(currentStealth(state, action.actionId)).toBe(1);

    runTrace(engine, [
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"],
    ]);
    expect(find(state, "W").attached).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Dreams of the Sphinx (100588)
// ---------------------------------------------------------------------------
describe("Dreams of the Sphinx (100588)", () => {
  it("printed text: enters play for 1 pool and is unique", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "ds", name: "Dreams of the Sphinx" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Dreams of the Sphinx");
    settlePlays(engine, state);
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(seatOf(state, "Alice").permanents[0]).toMatchObject({ counters: 0, locked: false });
    seatOf(state, "Alice").hand.push({ id: "ds2", name: "Dreams of the Sphinx" });
    expect(ids(engine).some((id) => id.startsWith("play:Dreams of the Sphinx"))).toBe(false);
  });

  it("printed text: the Edge pool ability is only for your unlock phase and locks the card", () => {
    const state = dreamState("unlock");
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).not.toContain("ability:Dreams of the Sphinx:ds1:pool");
    state.edge = "Bob";
    expect(ids(engine)).not.toContain("ability:Dreams of the Sphinx:ds1:pool");
    state.edge = "Alice";
    expect(ids(engine)).toContain("ability:Dreams of the Sphinx:ds1:pool");
    runTrace(engine, [["Alice", "ability:Dreams of the Sphinx:ds1:pool"]]);
    expect(seatOf(state, "Alice").pool).toBe(11);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(1);
    expect(ids(engine)).not.toContain("ability:Dreams of the Sphinx:ds1:pool");

    const wrongPhase = dreamState("master");
    wrongPhase.edge = "Alice";
    expect(ids(new VtesEngine(wrongPhase, testRegistry))).not.toContain("ability:Dreams of the Sphinx:ds1:pool");
  });

  it("LSJ 20070516 (7458.100588): adds blood only to your uncontrolled vampires, never imbued", () => {
    const state = dreamState();
    state.seats[0]!.uncontrolled.push(
      { card: makeMinion("U", "Alice", { blood: 0 }), counters: 0 },
      { card: makeMinion("I", "Alice", { kind: "ally" }), counters: 0 },
    );
    state.seats[1]!.uncontrolled.push({ card: makeMinion("Other", "Bob"), counters: 0 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("ability:Dreams of the Sphinx:ds1:blood:U");
    expect(ids(engine)).not.toContain("ability:Dreams of the Sphinx:ds1:blood:I");
    expect(ids(engine)).not.toContain("ability:Dreams of the Sphinx:ds1:blood:Other");
    runTrace(engine, [["Alice", "ability:Dreams of the Sphinx:ds1:blood:U"]]);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(1);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(1);
  });

  it("RTR 20040501 (7459.100588): cannot draw a cancel during another card's as-played window", () => {
    const state = dreamState("minion");
    find(state, "V1").disciplines.dom = "superior";
    seatOf(state, "Alice").hand.push({ id: "mod", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(ids(engine)).toContain("ability:Dreams of the Sphinx:ds1:hand");
    for (let i = 0; i < 20; i++) {
      const option = ids(engine).find((id) => id.startsWith("play:Conditioning"));
      if (option) {
        engine.choose(option);
        break;
      }
      engine.choose(cheapest(engine.decision()!));
    }
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(ids(engine).some((id) => id.startsWith("ability:Dreams of the Sphinx:"))).toBe(false);
  });

  it("ANK 20180318 (7460.100588): pending replacements and hand-size changes are cumulative", () => {
    const state = dreamState();
    seatOf(state, "Alice").hand = filler("h", 6);
    seatOf(state, "Alice").library = filler("L", 12);
    seatOf(state, "Alice").delayedDraws = 1;
    const engine = new VtesEngine(state, testRegistry);
    // ANK's full answer: the DNR card counts against hand size; it does NOT
    // itself reduce the hand-size value from 7 to 6.
    expect(handSizeOf(state, "Alice")).toBe(7);
    runTrace(engine, [["Alice", "ability:Dreams of the Sphinx:ds1:hand"]]);
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(seatOf(state, "Alice").hand).toHaveLength(8); // six present + one DNR + two drawn = nine
    expect(seatOf(state, "Alice").delayedDraws).toBe(1);

    const turn = turnNumber(state);
    drift(engine, () => turnNumber(state) > turn);
    expect(engine.decision()!.window).toBe("choice");
    expect(handSizeOf(state, "Alice")).toBe(7);
    const first = seatOf(state, "Alice").hand[0]!.id;
    runTrace(engine, [["Alice", `choice:Dreams of the Sphinx:ds1:handSizeDown:${first}`]]);
    expect(engine.decision()!.window).toBe("choice");
    const second = seatOf(state, "Alice").hand[0]!.id;
    runTrace(engine, [["Alice", `choice:Dreams of the Sphinx:ds1:handSizeDown:${second}`]]);
    expect(seatOf(state, "Alice").hand).toHaveLength(6); // six present + one DNR = seven
    expect(seatOf(state, "Alice").delayedDraws).toBe(1);
  });

  it("LSJ 20100812 / LSJ 20020904-2 (7461.100588): discard-phase actions precede expiry", () => {
    const state = dreamState();
    seatOf(state, "Alice").hand = filler("h", 7);
    seatOf(state, "Alice").library = filler("L", 12);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Dreams of the Sphinx:ds1:hand"]]);
    expect(seatOf(state, "Alice").hand).toHaveLength(9);
    drift(engine, () => engine.decision()?.window === "turn.discard");
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(ids(engine).some((id) => id.startsWith("discard:"))).toBe(true);

    const turn = turnNumber(state);
    drift(engine, () => turnNumber(state) > turn);
    expect(engine.decision()!.window).toBe("choice");
    expect(handSizeOf(state, "Alice")).toBe(7);
    const first = seatOf(state, "Alice").hand[0]!.id;
    runTrace(engine, [["Alice", `choice:Dreams of the Sphinx:ds1:handSizeDown:${first}`]]);
    const second = seatOf(state, "Alice").hand[0]!.id;
    runTrace(engine, [["Alice", `choice:Dreams of the Sphinx:ds1:handSizeDown:${second}`]]);
    expect(seatOf(state, "Alice").hand).toHaveLength(7);
  });

  it("RBK 2-card-types (7462.100588): cannot lock in response to a rival copy being played", () => {
    const state = dreamState();
    masterPhase(state, "Bob");
    seatOf(state, "Bob").hand.push({ id: "ds2", name: "Dreams of the Sphinx" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Dreams of the Sphinx");
    for (let i = 0; i < 30 && state.frames.some((frame) => frame.kind === "cardPlay"); i++) {
      expect(ids(engine).some((id) => id.startsWith("ability:Dreams of the Sphinx:"))).toBe(false);
      engine.choose("pass");
    }
    expect(state.seats[0]!.permanents).toEqual([]);
    expect(state.seats[1]!.permanents).toEqual([]);
    expect(state.seats[0]!.contested?.map((p) => p.card.id)).toEqual(["ds1"]);
    expect(state.seats[1]!.contested?.map((p) => p.card.id)).toEqual(["ds2"]);
  });

  it("ANK 20200616: can be used during an action whenever its controller has an impulse", () => {
    const state = dreamState("minion");
    seatOf(state, "Alice").hand = filler("h", 7);
    seatOf(state, "Alice").library = filler("L", 4);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(state.frames.some((frame) => frame.kind === "action")).toBe(true);
    expect(ids(engine)).toContain("ability:Dreams of the Sphinx:ds1:hand");
    runTrace(engine, [["Alice", "ability:Dreams of the Sphinx:ds1:hand"]]);
    expect(handSizeOf(state, "Alice")).toBe(9);
    expect(state.seats[0]!.permanents[0]!.counters).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Sudden Reversal (101896)
// ---------------------------------------------------------------------------
describe("Sudden Reversal (101896)", () => {
  it("RTR 20001020 (8411.101896): cancels a normal hand play, not an effect putting a master in play", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "el", name: "Elder Library" });
    seatOf(state, "Bob").hand.push({ id: "sr", name: "Sudden Reversal" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Elder Library");
    runTrace(engine, [["Alice", "pass"]]);
    expect(ids(engine)).toContain("play:Sudden Reversal:-:sr");

    const direct = threeSeatGame();
    masterPhase(direct);
    seatOf(direct, "Bob").hand.push({ id: "sr", name: "Sudden Reversal" });
    const directEngine = new VtesEngine(direct, testRegistry);
    directEngine.putPermanentInPlay({
      card: { id: "el", name: "Elder Library" },
      seat: "Alice",
      attachTo: null,
      statics: { handSize: 1 },
      tags: ["location"],
    });
    expect(direct.frames.some((frame) => frame.kind === "cardPlay")).toBe(false);
    expect(ids(directEngine).some((id) => id.startsWith("play:Sudden Reversal"))).toBe(false);
  });

  it("LSJ 20090626 / RBK trifle (8412.101896): canceled trifle gives no MPA; the next uncanceled one does", () => {
    const state = threeSeatGame();
    // Two ordinary MPAs (for example Parthenon) let the player try another
    // trifle after Sudden Reversal spends the first one's ordinary MPA.
    masterPhase(state, "Alice", 2);
    find(state, "V1").blood = 1;
    seatOf(state, "Alice").hand.push(
      { id: "lit1", name: "Life in the City" },
      { id: "lit2", name: "Life in the City" },
      { id: "mis", name: "Misdirection" },
    );
    seatOf(state, "Bob").hand.push({ id: "sr", name: "Sudden Reversal" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Life in the City:-:V1:lit1"], ["Alice", "pass"]]);
    play(engine, "Sudden Reversal");
    settlePlays(engine, state);
    let turn = state.frames[0];
    expect(turn?.kind === "turn" && turn.masterActionsLeft).toBe(1);
    expect(turn?.kind === "turn" && turn.trifleGained).toBe(false);
    expect(find(state, "V1").blood).toBe(1);
    expect(ids(engine).some((id) => id.startsWith("play:Misdirection"))).toBe(true);

    runTrace(engine, [["Alice", "play:Life in the City:-:V1:lit2"]]);
    settlePlays(engine, state);
    turn = state.frames[0];
    expect(find(state, "V1").blood).toBe(2);
    expect(turn?.kind === "turn" && turn.masterActionsLeft).toBe(1);
    expect(turn?.kind === "turn" && turn.trifleGained).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Misdirection"))).toBe(true);
    // ANK 20190104 / RBK cancel-a-card / LSJ 19980212: the canceled first
    // trifle was still played and spent the ordinary master action, asserted
    // by two ordinary MPAs becoming one above; its per-minion reaction clause is inapplicable.
  });

  it("LSJ 20080630 / LSJ 20011023: canceling Wash also cancels its delayed replacement", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand.push({ id: "mis", name: "Misdirection" });
    seatOf(state, "Bob").hand.push({ id: "wash", name: "Wash" });
    seatOf(state, "Bob").library.push({ id: "replacement", name: "Threats" });
    seatOf(state, "Carol").hand.push({ id: "sr", name: "Sudden Reversal" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Misdirection:-:M"], ["Alice", "pass"]]);
    play(engine, "Wash");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"]]);
    play(engine, "Sudden Reversal");
    settlePlays(engine, state);

    expect(seatOf(state, "Bob").delayedDraws).toBe(0);
    expect(seatOf(state, "Bob").library).toEqual([]);
    expect(seatOf(state, "Bob").hand.map((card) => card.id)).toContain("replacement");
    expect(seatOf(state, "Bob").ashHeap?.map((card) => card.id)).toContain("wash");
    // Wash was canceled, so it did not cancel Misdirection.
    expect(find(state, "M").locked).toBe(true);
  });

  it("LSJ 20061207 / RBK playing-a-card / LSJ 20061013: only the cancel, not Dreams, answers as played", () => {
    const state = dreamState();
    seatOf(state, "Alice").hand.push({ id: "el", name: "Elder Library" });
    seatOf(state, "Bob").hand.push({ id: "sr", name: "Sudden Reversal" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "Elder Library");
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(ids(engine).some((id) => id.startsWith("ability:Dreams of the Sphinx:"))).toBe(false);
    runTrace(engine, [["Alice", "pass"]]);
    expect(ids(engine)).toContain("play:Sudden Reversal:-:sr");
  });

  // LSJ 20030224: not applicable — Sudden Reversal cancels masters, not a
  // limited bleed or additional-strike effect.
  // LSJ 20060106: not applicable in the current pool — the implemented stores
  // that play "as if from hand" hold minion cards, which Sudden Reversal cannot
  // cancel. Their plays nevertheless use the same card.asPlayed machinery.
});
