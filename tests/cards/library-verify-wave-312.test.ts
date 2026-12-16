/**
 * Verification wave 312 — New Blood G6/G7 crypt cards 4.91–4.100.
 * Official text: data/vtes-raw.json. Rulings: npm run rules:lookup.
 *
 * Evan's LSJ 20030214-2 and Nathaniel's G00078 scenarios are named below.
 * Cedrick's pass/cancel/other-caller controls remain in crypt-wave-6;
 * Jason's exact blood-hunt vote counts remain there too.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentStatics } from "../../src/engine/index.ts";
import {
  currentBleed,
  currentIntercept,
  currentStealth,
  handSizeOf,
  VtesEngine,
} from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { rngInt } from "../../src/engine/rng.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
const ABRAHAM = "Abraham DuSable (G6)";
const CEDRICK = "Cedrick Calhoun (G6)";
const EVAN = "Evan Klein (G6)";
const JASON = 'Jason "Son" Newberry (G6)';
const KEVIN = "Kevin Jackson (G7)";
const NATHANIEL = "Nathaniel Bordruff (G6)";

type Table = { state: GameState; engine: VtesEngine };

function asVampire(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function attach(m: MinionState, id: string, name: string, statics: PermanentStatics): void {
  m.attached.push({
    card: { id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics,
    tags: [],
  });
}

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function action(state: GameState) {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no live action");
  return frame;
}

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const pick = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand");
  if (!pick) throw new Error(`no passive option in ${dp.window}: ${ids(engine).join(", ")}`);
  engine.choose(pick.id);
}

function driveUntil(engine: VtesEngine, done: () => boolean, limit = 100): void {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    passive(engine);
  }
  if (!done()) throw new Error(`condition not reached; legal: ${ids(engine).join(", ")}`);
}

function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(engine).some((id) => id.startsWith(prefix))) return true;
    if (!engine.decision()) return false;
    passive(engine);
  }
  return ids(engine).some((id) => id.startsWith(prefix));
}

describe("Amelia Locke, Mason Ha and Mateo García — printed Camarilla only", () => {
  for (const name of ["Amelia Locke (G6)", "Mason Ha (G6)", "Mateo García (G6)"]) {
    it(`${name}: no ability handler or bonus is needed`, () => {
      const state = threeSeatGame();
      const vampire = asVampire(find(state, "V1"), name);
      const own = vampire.attached.find((p) => p.card.name === name);
      expect(own?.statics).toEqual({});
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine).filter((id) => id.startsWith(`ability:${name}:`))).toEqual([]);
      expect(handSizeOf(state, "Alice")).toBe(7);
    });
  }
});

describe("Carmelita Neillson — +1 hand size while ready", () => {
  it("gives her controller exactly +1, including while locked, but not in torpor", () => {
    const state = threeSeatGame();
    const carmelita = asVampire(find(state, "V1"), "Carmelita Neillson (G7)");
    expect(handSizeOf(state, "Alice")).toBe(8);
    expect(handSizeOf(state, "Bob")).toBe(7);
    carmelita.locked = true;
    expect(handSizeOf(state, "Alice")).toBe(8);
    carmelita.inTorpor = true;
    expect(handSizeOf(state, "Alice")).toBe(7);
    carmelita.inTorpor = false;
    carmelita.locked = false;
    expect(handSizeOf(state, "Alice")).toBe(8);
  });
});

describe("Abraham DuSable — discard Blood Sorcery for stealth or intercept", () => {
  it("buys exactly +1 stealth as the actor, discards a [tha] card, and offers neither intercept nor [dom] payment", () => {
    const state = threeSeatGame();
    const abraham = asVampire(find(state, "V1"), ABRAHAM);
    abraham.blood = 2;
    state.seats[0]!.hand.push(
      { id: "tha", name: "Blood Rage" },
      { id: "dom", name: "Conditioning" },
    );
    attach(find(state, "W"), "int", "KRCG News Radio", { intercept: 1 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(walkTo(engine, "block:W")).toBe(true);
    runTrace(engine, [["Bob", "block:W"]]);
    expect(walkTo(engine, `ability:${ABRAHAM}`)).toBe(true);
    const sales = ids(engine).filter((id) => id.startsWith(`ability:${ABRAHAM}:`));
    const stealth = sales.find((id) => id.includes(":discardFor:stealth:tha"));
    expect(stealth).toBeDefined();
    expect(sales.some((id) => id.includes(":discardFor:intercept:"))).toBe(false);
    expect(sales.some((id) => id.endsWith(":dom"))).toBe(false);
    const before = currentStealth(state, action(state).actionId);
    engine.choose(stealth!);
    expect(currentStealth(state, action(state).actionId)).toBe(before + 1);
    expect(state.seats[0]!.hand.map((c) => c.id)).not.toContain("tha");
    expect(state.seats[0]!.hand.map((c) => c.id)).toContain("dom");
    expect(state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === ABRAHAM && e.delta === 1,
    )).toBe(true);
  });

  it("buys exactly +1 intercept as the blocker, with the same [tha]-only cost and no stealth option", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 2;
    asVampire(find(state, "W"), ABRAHAM);
    state.seats[1]!.hand.push(
      { id: "tha", name: "Blood Rage" },
      { id: "dom", name: "Conditioning" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(walkTo(engine, "block:W")).toBe(true);
    runTrace(engine, [["Bob", "block:W"]]);
    expect(walkTo(engine, `ability:${ABRAHAM}`)).toBe(true);
    const sales = ids(engine).filter((id) => id.startsWith(`ability:${ABRAHAM}:`));
    const intercept = sales.find((id) => id.includes(":discardFor:intercept:tha"));
    expect(intercept).toBeDefined();
    expect(sales.some((id) => id.includes(":discardFor:stealth:"))).toBe(false);
    expect(sales.some((id) => id.endsWith(":dom"))).toBe(false);
    const actionId = action(state).actionId;
    expect(currentIntercept(state, actionId, "W")).toBe(0);
    engine.choose(intercept!);
    expect(currentIntercept(state, actionId, "W")).toBe(1);
    expect(state.seats[1]!.hand.map((c) => c.id)).not.toContain("tha");
    expect(state.eventLog.some((e) =>
      e.type === "InterceptModified" && e.source === ABRAHAM && e.minion === "W" && e.delta === 1,
    )).toBe(true);
  });
});

const TO_POLLING: Array<[string, string]> = [
  ["Alice", "play:Anarchist Uprising"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

function politicalGame(): Table {
  const state = threeSeatGame();
  find(state, "V1").title = "prince";
  find(state, "W").title = "prince";
  asVampire(find(state, "V1"), CEDRICK);
  state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Cedrick Calhoun — failed or canceled referendum", () => {
  it("stays ready through the poll of his own failing referendum, then goes to torpor after resolution", () => {
    const { state, engine } = politicalGame();
    runTrace(engine, TO_POLLING);
    expect(find(state, "V1").inTorpor).toBe(false);
    driveUntil(engine, () => state.eventLog.some((e) => e.type === "ReferendumResolved"));
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ passed: false });
    expect(find(state, "V1").inTorpor).toBe(true);
  });
});

function rushAtEvan(sameController: boolean, seed = 1): Table {
  const state = threeSeatGame();
  state.rngState = seed;
  const actor = find(state, "V1");
  actor.disciplines = { cel: "basic", tha: "basic" };
  actor.blood = 4;
  const target = sameController ? makeMinion("V2", "Alice") : find(state, "W");
  if (sameController) state.seats[0]!.minions.push(target);
  asVampire(target, EVAN);
  state.seats[0]!.hand.push({ id: "rush", name: "Hunter's Mark" });
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((id) =>
    id.startsWith("play:Hunter's Mark") && id.includes(`:${target.id}:`),
  );
  expect(play, `rush at ${target.id}; legal: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(play!);
  driveUntil(engine, () => state.eventLog.some((e) =>
    e.type === "ActionAnnounced" && e.targetMinion === target.id,
  ));
  return { state, engine };
}

describe("Evan Klein — directed actions only", () => {
  it("LSJ 20030214-2: a same-controller action targeting Evan is undirected and does not flip", () => {
    const { state } = rushAtEvan(true);
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced" && e.targetMinion === "V2");
    expect(announced).toMatchObject({ directed: false, target: null, targetMinion: "V2" });
    expect(state.eventLog.some((e) => e.type === "CoinFlipped")).toBe(false);

    const directed = rushAtEvan(false);
    expect(directed.state.eventLog.find((e) =>
      e.type === "ActionAnnounced" && e.targetMinion === "W",
    )).toMatchObject({ directed: true, targetMinion: "W" });
    expect(directed.state.eventLog.some((e) => e.type === "CoinFlipped")).toBe(true);
  });

  it("printed: a zero coin is tails and fails; a one coin is heads and continues", () => {
    const outcomes = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      const expectedTails = rngInt({ rngState: seed }, 2) === 0;
      const t = rushAtEvan(false, seed);
      driveUntil(t.engine, () => t.state.eventLog.some((e) =>
        e.type === "ActionResolved" || e.type === "CombatBegan",
      ));
      const flip = t.state.eventLog.find((e) => e.type === "CoinFlipped");
      const failed = t.state.eventLog.some((e) => e.type === "ActionResolved" && !e.success);
      return {
        tails: flip?.type === "CoinFlipped" ? flip.tails : undefined,
        failed,
        expectedTails,
      };
    });
    expect(outcomes.map(({ expectedTails, ...actual }) => actual)).toEqual(
      outcomes.map((o) => ({ tails: o.expectedTails, failed: o.expectedTails })),
    );
    expect(outcomes.some((o) => o.expectedTails)).toBe(true);
    expect(outcomes.some((o) => !o.expectedTails)).toBe(true);
  });
});

describe('Jason "Son" Newberry — +1 bleed', () => {
  it("raises a real announced bleed from 1 to exactly 2", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), JASON);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(currentBleed(state, action(state))).toBe(2);
  });
});

function kevinDuel(clan: string): { kevinDealt: number; kevinTook: number } {
  const state = threeSeatGame();
  const kevin = asVampire(find(state, "V1"), KEVIN);
  kevin.disciplines = { cel: "basic", tha: "basic" };
  kevin.blood = 4;
  const foe = find(state, "W");
  foe.clan = clan;
  foe.blood = 8;
  foe.capacity = 8;
  state.seats[0]!.hand.push({ id: "rush", name: "Hunter's Mark" });
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((id) => id.startsWith("play:Hunter's Mark") && id.includes(":W:"));
  expect(play).toBeDefined();
  engine.choose(play!);
  driveUntil(engine, () => state.eventLog.some((e) => e.type === "CombatEnded"), 160);
  const dealt = state.eventLog.find((e) =>
    e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1",
  );
  const took = state.eventLog.find((e) =>
    e.type === "DamageInflicted" && e.minion === "V1" && e.source === "W",
  );
  return {
    kevinDealt: dealt?.type === "DamageInflicted" ? dealt.amount : 0,
    kevinTook: took?.type === "DamageInflicted" ? took.amount : 0,
  };
}

describe("Kevin Jackson — both strength clauses", () => {
  it("gives exactly +1 to Kevin and exactly +1 to a Brujah fighting him, not to another clan", () => {
    expect(kevinDuel("Brujah")).toEqual({ kevinDealt: 2, kevinTook: 2 });
    expect(kevinDuel("Toreador")).toEqual({ kevinDealt: 1, kevinTook: 1 });
  });
});

function nathanielAction(unlockTarget: boolean): Table {
  const state = threeSeatGame();
  asVampire(find(state, "V1"), NATHANIEL);
  find(state, "W").locked = true;
  find(state, "M").locked = false;
  const engine = new VtesEngine(state, testRegistry);
  const rush = ids(engine).find((id) => id.startsWith(`act:${NATHANIEL}`) && id.endsWith(":W"));
  expect(rush, `Nathaniel rush; legal: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(rush!);
  driveUntil(engine, () => state.eventLog.some((e) => e.type === "ActionAnnounced"));
  if (unlockTarget) find(state, "W").locked = false;
  driveUntil(engine, () =>
    state.frames.some((f) => f.kind === "combat") ||
    (state.eventLog.some((e) => e.type === "MinionActionSucceeded" && e.minion === "V1") &&
      !state.frames.some((f) => f.kind === "action")),
  );
  return { state, engine };
}

describe("Nathaniel Bordruff — locked-vampire rush", () => {
  it("offers locked vampires, including his own side, but no unlocked vampire or ally", () => {
    const state = threeSeatGame();
    asVampire(find(state, "V1"), NATHANIEL);
    find(state, "W").locked = true;
    find(state, "M").locked = false;
    const own = makeMinion("V2", "Alice");
    own.locked = true;
    state.seats[0]!.minions.push(own);
    const ally = makeAlly("ally", "Bob", 2);
    ally.locked = true;
    state.seats[1]!.minions.push(ally);
    const engine = new VtesEngine(state, testRegistry);
    const rushes = ids(engine).filter((id) => id.startsWith(`act:${NATHANIEL}`));
    expect(rushes.some((id) => id.endsWith(":W"))).toBe(true);
    expect(rushes.some((id) => id.endsWith(":V2"))).toBe(true);
    expect(rushes.some((id) => id.endsWith(":M"))).toBe(false);
    expect(rushes.some((id) => id.endsWith(":ally"))).toBe(false);
  });

  it("ANK 20210124: an unlocked target at resolution fizzles the successful action without combat", () => {
    const fizzle = nathanielAction(true);
    expect(
      fizzle.state.eventLog.some((e) => e.type === "MinionActionSucceeded" && e.minion === "V1"),
      JSON.stringify({ events: fizzle.state.eventLog.map((e) => e.type), frames: fizzle.state.frames.map((f) => f.kind) }),
    ).toBe(true);
    expect(fizzle.state.frames.some((f) => f.kind === "combat")).toBe(false);

    const control = nathanielAction(false);
    const combat = control.state.frames.find((f) => f.kind === "combat");
    expect(combat?.kind === "combat" && { acting: combat.acting, opposing: combat.opposing })
      .toEqual({ acting: "V1", opposing: "W" });
  });
});

// LSJ 20070411: not applicable separately — same G00078 ruling asserted by ANK 20210124 above.
// LSJ 20090514: not applicable separately — same G00078 ruling asserted by ANK 20210124 above.
