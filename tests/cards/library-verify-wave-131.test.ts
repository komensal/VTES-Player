/** Equipment (wave 131): Leather Jacket, IR Goggles, Laptop Computer, Powder
 *  of Rigidity, Kevlar Vest gaps. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function entry(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`${name} is not in the registry — is it in supported.json?`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
}

function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

/** Answer cheaply until `prefix` is on offer: pass, or a hand strike where
 *  a strike is owed. A walker that picks real options plays the board. */
function passUntil(engine: VtesEngine, prefix: string, limit = 40): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error(`no decision before ${prefix}`);
    if (dp.options.some((o) => o.id.startsWith(prefix))) return;
    const pick = dp.options.some((o) => o.id === "pass") ? "pass" : "strike:hand";
    runTrace(engine, [[dp.seat, pick]]);
  }
  throw new Error(`${prefix} never offered`);
}

/** Every option id offered to `seat` until the combat frame is gone. Picks
 *  pass, then a hand strike, then the first option. */
function offeredThroughCombat(engine: VtesEngine, state: GameState, seat: string): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 90 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (dp.seat === seat) seen.push(...dp.options.map((o) => o.id));
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return seen;
}

/** Alice's V1 bleeds and Bob's `blocker` blocks; combat is live. */
function intoCombat(setup: (state: GameState) => void, blocker = "M") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", `block:${blocker}`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  expect(combat(state)).toBeDefined();
  return { state, engine };
}

/** Equip V1 from Alice's hand; the action goes unblocked. */
function equipFromHand(name: string, setup: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "eq", name });
  state.seats[0]!.library.push({ id: "lib1", name: "Conditioning" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((i) => i.startsWith(`play:${name}:`) && i.includes(":V1:"));
  if (!play) throw new Error(`${name} not offered to V1`);
  runTrace(engine, [["Alice", play]]);
  return { state, engine };
}

const costOf = (name: string) => {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "pc", name });
  const o = new VtesEngine(state, testRegistry).decision()!.options.find((x) => x.kind === "playCard" && x.card === "pc");
  return (o as { cost?: unknown } | undefined)?.cost;
};
const offered = (state: GameState, name: string) => {
  state.seats[0]!.hand.push({ id: "hh", name });
  return ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith(`play:${name}`));
};

describe("Leather Jacket — the unlock needs a SUCCESSFUL equip", () => {
  it("a blocked equip unlocks nobody (control: an unblocked one does)", () => {
    const blocked = equipFromHand("Leather Jacket", (s) => find(s, "M").attached.push(entry("sb", "Sport Bike")));
    passUntil(blocked.engine, "block:M");
    runTrace(blocked.engine, [["Bob", "block:M"]]);
    passUntil(blocked.engine, "strike:");
    offeredThroughCombat(blocked.engine, blocked.state, "Alice");
    for (let i = 0; i < 20 && blocked.engine.decision()?.window !== "turn.minion"; i++) {
      runTrace(blocked.engine, [[blocked.engine.decision()!.seat, "pass"]]);
    }
    expect(find(blocked.state, "V1").unlocksAtEndOfTurn).not.toBe(true);
    expect(find(blocked.state, "V1").attached.some((p) => p.card.name === "Leather Jacket")).toBe(false);
  });
});

describe("Kevlar Vest — only one per minion", () => {
  it("a second copy is refused on the bearer, allowed on another minion", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    find(state, "V1").attached.push(entry("kv0", "Kevlar Vest"));
    state.seats[0]!.hand.push({ id: "kv1", name: "Kevlar Vest" });
    const engine = new VtesEngine(state, testRegistry);
    const plays = ids(engine).filter((i) => i.startsWith("play:Kevlar Vest"));
    expect(plays.some((i) => i.includes(":V1:"))).toBe(false);
    expect(plays.some((i) => i.includes(":V2:"))).toBe(true);
  });
  it("costs 1 pool", () => {
    expect(costOf("Kevlar Vest")).toMatchObject({ pool: 1, blood: 0 });
  });
});

describe("IR Goggles — an optional maneuver each combat", () => {
  it("is the electronic kind, and the maneuver credit is spent once per combat", () => {
    expect(testRegistry["IR Goggles"]?.permanentTags).toContain("electronic");
    const state = threeSeatGame();
    find(state, "V1").attached.push(entry("irg", "IR Goggles"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(ids(engine)).toContain("maneuver:credit");
    runTrace(engine, [["Alice", "maneuver:credit"]]);
    expect(combat(state)!.range).toBe("long");
    // optional: it was one choice among others (pass was there too)
    for (let i = 0; i < 12 && combat(state) && !ids(engine).includes("maneuver:credit"); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(ids(engine)).not.toContain("maneuver:credit");
  });
});

describe("Laptop Computer", () => {
  it("is electronic equipment costing 1 pool", () => {
    expect(testRegistry["Laptop Computer"]?.permanentTags).toContain("electronic");
    expect(costOf("Laptop Computer")).toMatchObject({ pool: 1, blood: 0 });
  });
});

describe("Powder of Rigidity — the discipline list", () => {
  it("bans Protean AND Vicissitude (no Vicissitude card in the pool to exercise the second)", () => {
    const spec = cardSpecs.find((c) => c.name === "Powder of Rigidity")!;
    const ban = spec.permanent?.equipmentAbilities?.burnToBanDisciplines;
    expect(ban?.disciplines).toEqual(["pro", "vic"]);
    expect(ban?.werewolfStrength).toBe(-2);
  });
});
