/**
 * Verification wave 507 — Gift of Sleep [100828].
 * Group rulings: G00166 RTR 20180719 / ANK 20200207 (an action ended by an
 * effect ends unsuccessfully at once, nothing more can be played),
 * G00086 LSJ 20011204-3 / PIB 20130704 (multi-Discipline card counts as the
 * Discipline being used).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((seat) => seat.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((c) => c.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Gift of Sleep:"));
const actionOpen = (s: GameState) => s.frames.some((f) => f.kind === "action");
const combatBegan = (s: GameState) => s.eventLog.some((e) => e.type === "CombatBegan");
type Level = "basic" | "superior";

function pick(engine: VtesEngine, prefix: string, part = ""): void {
  const id = ids(engine).find((i) => i.startsWith(prefix) && i.includes(part));
  expect(id, ids(engine).join(", ")).toBeDefined();
  engine.choose(id!);
}

/** Pass until `stop`, or until the action is gone. */
function passUntil(engine: VtesEngine, stop: () => boolean): void {
  for (let i = 0; i < 80 && !stop(); i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
  expect(stop()).toBe(true);
}

const ally = (s: GameState, id: string) =>
  Object.assign(find(s, id), { kind: "ally", blood: 8, disciplines: {} });

/** Alice's V1 bleeds, Bob's M blocks; the block attempt is still open. */
function blocked(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 3 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  pick(engine, "bleed:V1");
  for (let i = 0; i < 4 && engine.decision()!.window === "action.announce"; i++) engine.choose("pass");
  for (let i = 0; i < 8 && !ids(engine).includes("block:M"); i++) engine.choose("pass");
  engine.choose("block:M");
  return { state, engine };
}

function reacting(level: Level, actorIsAlly = true) {
  return blocked((s) => {
    if (actorIsAlly) ally(s, "V1");
    find(s, "M").disciplines = { obe: level };
    seatOf(s, "Bob").hand.push({ id: "gs", name: "Gift of Sleep" });
  });
}

function acting(disciplines: Record<string, Level>, blockerIsAlly = true) {
  return blocked((s) => {
    if (blockerIsAlly) ally(s, "M");
    find(s, "V1").disciplines = disciplines;
    seatOf(s, "Alice").hand.push({ id: "gs", name: "Gift of Sleep" });
  });
}

describe("Gift of Sleep (100828) [obe]: about to enter combat with an ally", () => {
  it("reaction: the blocker locks the acting ally, ends the action and is not locked", () => {
    const { state, engine } = reacting("basic");
    find(state, "V1").locked = false; // prove the CARD locks the ally
    passUntil(engine, () => offers(engine).length > 0);
    expect(engine.decision()!.seat).toBe("Bob");
    const pool = seatOf(state, "Bob").pool;
    pick(engine, "play:Gift of Sleep:basic:M");
    passUntil(engine, () => !actionOpen(state));
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "M").locked).toBe(false);
    expect(combatBegan(state)).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(pool);
  });

  it("reaction: not offered against an acting vampire", () => {
    const { engine } = reacting("basic", false);
    for (let i = 0; i < 6; i++) {
      expect(offers(engine)).toEqual([]);
      engine.choose("pass");
    }
  });

  it("action modifier: the acting vampire locks a blocking ally and no combat happens", () => {
    const { state, engine } = acting({ obe: "basic" });
    passUntil(engine, () => offers(engine).length > 0);
    expect(engine.decision()!.seat).toBe("Alice");
    pick(engine, "play:Gift of Sleep:basic:V1");
    passUntil(engine, () => !actionOpen(state));
    expect(find(state, "M").locked).toBe(true);
    expect(combatBegan(state)).toBe(false);
  });

  it("action modifier: not offered against a blocking vampire", () => {
    const { engine } = acting({ obe: "basic" }, false);
    for (let i = 0; i < 6; i++) {
      expect(offers(engine).filter((i) => i.split(":")[2] === "basic")).toEqual([]);
      engine.choose("pass");
    }
  });

  it("G00166 RTR 20180719 / ANK 20200207: the action ends at once, nothing more is playable", () => {
    const { state, engine } = acting({ obe: "basic" });
    seatOf(state, "Alice").hand.push({ id: "gs2", name: "Gift of Sleep" });
    passUntil(engine, () => offers(engine).length > 0);
    pick(engine, "play:Gift of Sleep:basic:V1");
    while (actionOpen(state)) {
      expect(offers(engine)).toEqual([]);
      engine.choose("pass");
    }
  });

  it("a successful rush on an ally: played before resolution, the ally is locked", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { obe: "basic" } });
    ally(state, "M");
    seatOf(state, "Alice").hand.push({ id: "br", name: "Bum's Rush" }, { id: "gs", name: "Gift of Sleep" });
    const engine = new VtesEngine(state, testRegistry);
    pick(engine, "play:Bum's Rush", ":M:");
    passUntil(engine, () => offers(engine).length > 0);
    pick(engine, "play:Gift of Sleep:basic:V1");
    passUntil(engine, () => !actionOpen(state));
    expect(find(state, "M").locked).toBe(true);
    expect(combatBegan(state)).toBe(false);
  });

  it("a successful rush BY an ally: the defending vampire locks it", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3 });
    find(state, "M").disciplines = { obe: "basic" };
    seatOf(state, "Alice").hand.push({ id: "br", name: "Bum's Rush" });
    seatOf(state, "Bob").hand.push({ id: "gs", name: "Gift of Sleep" });
    const engine = new VtesEngine(state, testRegistry);
    pick(engine, "play:Bum's Rush", ":M:");
    Object.assign(find(state, "V1"), { kind: "ally", locked: false }); // the rusher is an ally
    passUntil(engine, () => offers(engine).length > 0);
    pick(engine, "play:Gift of Sleep:basic:M");
    passUntil(engine, () => !actionOpen(state));
    expect(find(state, "V1").locked).toBe(true);
    expect(combatBegan(state)).toBe(false);
  });

  it("a queued second combat with an ally: offered before it begins", () => {
    for (const who of ["actorAllyDefends", "allyDefends"] as const) {
      const actorIsAlly = who === "actorAllyDefends";
      const { state, engine } = actorIsAlly ? reacting("basic") : acting({ obe: "basic" });
      if (actorIsAlly) seatOf(state, "Bob").hand = [{ id: "gs", name: "Gift of Sleep" }];
      find(state, "V1").blood = 8;
      find(state, "M").blood = 8;
      // Let the first combat happen, then queue a second one.
      const declineUntil = (stop: () => boolean) => {
        for (let i = 0; i < 80 && !stop(); i++) {
          const dp = engine.decision()!;
          engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!).id);
        }
        expect(stop()).toBe(true);
      };
      declineUntil(() => state.frames.some((f) => f.kind === "combat"));
      const cf = state.frames.find((f) => f.kind === "combat")!;
      if (cf.kind !== "combat") throw new Error("fixture");
      cf.queuedFollowupCombat = { acting: "V1", opposing: "M", via: "psyche" };
      // Only an unlocked defender may react (it stands for a woken or
      // unlocked vampire); the ACTING vampire may answer while locked.
      if (actorIsAlly) find(state, "M").locked = false;
      declineUntil(() => engine.decision()!.window === "action.preCombat");
      expect(engine.decision()!.seat).toBe(actorIsAlly ? "Bob" : "Alice");
      const allyId = actorIsAlly ? "V1" : "M";
      find(state, allyId).locked = false;
      pick(engine, "play:Gift of Sleep:basic:");
      passUntil(engine, () => !actionOpen(state));
      expect(find(state, allyId).locked).toBe(true);
      expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(1);
    }
  });
});

describe("Gift of Sleep (100828) stealth modes", () => {
  it("[obf] +1 stealth and nothing else", () => {
    const { state, engine } = acting({ obf: "basic" });
    passUntil(engine, () => offers(engine).length > 0);
    pick(engine, "play:Gift of Sleep:basic:V1");
    passUntil(engine, () => !actionOpen(state));
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(find(state, "M").locked).toBe(false);
    expect(combatBegan(state)).toBe(false);
  });

  it("[OBE] +1 stealth needs superior Obeah; G00086: the Discipline used is what counts", () => {
    const basic = acting({ obe: "basic" }, false);
    for (let i = 0; i < 6; i++) {
      expect(offers(basic.engine)).toEqual([]);
      basic.engine.choose("pass");
    }
    const { state, engine } = acting({ obe: "superior" }, false);
    passUntil(engine, () => offers(engine).length > 0);
    expect(offers(engine).every((i) => i.split(":")[2] === "superior")).toBe(true);
    pick(engine, "play:Gift of Sleep:superior:V1");
    passUntil(engine, () => !actionOpen(state));
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(combatBegan(state)).toBe(false);
  });
});
