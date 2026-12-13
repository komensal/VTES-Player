/**
 * Priority Anarch actions: Chameleon (100320), Make the Misere (101147),
 * and Line Brawl (102229). Official text and the direct/group rulings named
 * below are the expectations; current behaviour is not the source.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

/** Four complete impulse rounds: as played, announce, A, then C. */
function resolveUnblocked(engine: VtesEngine, play: string): void {
  runTrace(engine, [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function chameleonGame(tweak: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    title: "baron", titleCity: "Albany", sect: "anarch", capacity: 6, blood: 4,
  });
  Object.assign(find(state, "W"), {
    name: "Target (G2)", capacity: 2, blood: 1, sect: "camarilla", enteredPlayAt: 0,
  });
  state.seats[0]!.hand = [{ id: "ch", name: "Chameleon" }];
  // Index zero is the first event AFTER the previous minion phase. An entry
  // without a timestamp is a pre-existing fixture minion, not a new one.
  state.lastMinionPhaseEndedAt = { Alice: 0 };
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const chameleonIds = (engine: VtesEngine): string[] =>
  ids(engine).filter((id) => id.startsWith("play:Chameleon"));

describe("Chameleon (100320)", () => {
  it("chooses X and a capacity-of-X target at announcement, paying X immediately", () => {
    const { state, engine } = chameleonGame((s) => {
      find(s, "V1").blood = 2;
      Object.assign(find(s, "M"), { capacity: 3, enteredPlayAt: 0 });
      Object.assign(find(s, "N"), { capacity: 1, enteredPlayAt: 0 });
    });
    // W (capacity 2) fits only X=2. M is too expensive and N is older than
    // the test's actual target set only after Carol's N is made capacity 7.
    find(state, "N").capacity = 7;
    expect(chameleonIds(engine)).toEqual(["play:Chameleon:basic:V1:W:2:ch"]);
    engine.choose("play:Chameleon:basic:V1:W:2:ch");
    expect(find(state, "V1").blood).toBe(0);
  });

  it("printed \"with capacity of X\": X is exactly the capacity, never more", () => {
    const { engine } = chameleonGame(); // V1 has 4 blood, W capacity 2
    expect(chameleonIds(engine).filter((id) => id.includes(":W:"))).toEqual(["play:Chameleon:basic:V1:W:2:ch"]);
  });

  it("is +1 stealth, takes control without combat, and makes the target Anarch", () => {
    const { state, engine } = chameleonGame();
    resolveUnblocked(engine, "play:Chameleon:basic:V1:W:2:ch");
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(state.seats[0]!.minions.some((m) => m.id === "W")).toBe(true);
    expect(state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(find(state, "W")).toMatchObject({ controller: "Alice", sect: "anarch" });
    expect(state.eventLog.some((e) => e.type === "ControlChanged" && e.id === "W")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "MinionSectChanged" && e.minion === "W" && e.sect === "anarch")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    // X was paid at play, not a second time on resolution.
    expect(find(state, "V1").blood).toBe(2);
  });

  it("requires a younger vampire who actually entered since the last minion phase", () => {
    const older = chameleonGame((s) => { find(s, "W").capacity = 6; });
    expect(chameleonIds(older.engine)).toEqual([]);

    const oldEntry = chameleonGame((s) => { s.lastMinionPhaseEndedAt = { Alice: 1 }; });
    expect(chameleonIds(oldEntry.engine)).toEqual([]);

    const newEntry = chameleonGame();
    expect(chameleonIds(newEntry.engine)).toContain("play:Chameleon:basic:V1:W:2:ch");
  });

  it("does not add a ready-only restriction the card does not print", () => {
    const { state, engine } = chameleonGame((s) => { find(s, "W").inTorpor = true; });
    expect(chameleonIds(engine)).toContain("play:Chameleon:basic:V1:W:2:ch");
    resolveUnblocked(engine, "play:Chameleon:basic:V1:W:2:ch");
    expect(find(state, "W")).toMatchObject({ controller: "Alice", inTorpor: true, sect: "anarch" });
  });

  it("LSJ 20080803-2: may target your own vampire to make it Anarch, undirected", () => {
    const { state, engine } = chameleonGame((s) => {
      s.seats[0]!.minions.push(makeMinion("OWN", "Alice", {
        capacity: 3, sect: "camarilla", enteredPlayAt: 0,
      }));
    });
    const play = "play:Chameleon:basic:V1:OWN:3:ch";
    expect(chameleonIds(engine)).toContain(play);
    runTrace(engine, [
      ["Alice", play],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const action = state.frames.find((f) => f.kind === "action");
    if (action?.kind !== "action") throw new Error("no announced action");
    expect(action.directed).toBe(false);
    expect(action.target).toBeNull();
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(find(state, "OWN")).toMatchObject({ controller: "Alice", sect: "anarch" });
    expect(state.eventLog.some((e) => e.type === "ControlChanged" && e.id === "OWN")).toBe(false);
  });

  it("PIB 20150728: merging last turn is not entering play", () => {
    const { state, engine } = chameleonGame((s) => {
      s.seats[1]!.uncontrolled.push({
        card: makeMinion("adv", "Bob", { name: "Target (G2 ADV)", capacity: 3 }),
        counters: 0,
      });
    });
    // Event zero is the old entry. Event one is the recent merge, after the
    // boundary; the merge must not refresh Target's entry timestamp.
    engine.emit({ type: "PoolGained", seat: "Alice", amount: 1 });
    state.lastMinionPhaseEndedAt = { Alice: 1 };
    engine.emit({ type: "VampireMerged", seat: "Bob", controlled: "W", uncontrolled: "adv" });
    expect(state.eventLog.some((e) => e.type === "VampireMerged" && e.controlled === "W")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "VampireEnteredPlay" && e.minion === "W")).toBe(false);
    expect(find(state, "W").enteredPlayAt).toBe(0);
    expect(chameleonIds(engine).some((id) => id.includes(":W:"))).toBe(false);
  });

  it("LSJ 20080603: requiring a Baron also requires an Anarch", () => {
    const { state, engine } = chameleonGame((s) => { find(s, "V1").sect = "camarilla"; });
    expect(find(state, "V1").title).toBe("baron"); // title alone is not enough
    expect(chameleonIds(engine)).toEqual([]);
    find(state, "V1").sect = "anarch";
    expect(chameleonIds(new VtesEngine(state, testRegistry))).toContain(
      "play:Chameleon:basic:V1:W:2:ch",
    );
  });
  // LSJ 20050128: same Require a Baron group rule, asserted by LSJ 20080603 above.
});

function misereGame(disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "anarch", disciplines, blood: 4 });
  find(state, "W").locked = true;
  state.seats[0]!.hand = [{ id: "mm", name: "Make the Misere" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Make the Misere (101147)", () => {
  it("ANK 20210124: an unlocked target at resolution fizzles the successful action", () => {
    const { state, engine } = misereGame({ cel: "basic" });
    runTrace(engine, [
      ["Alice", "play:Make the Misere:basic:V1:W:mm"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    find(state, "W").locked = false;
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "MinionActionSucceeded")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
  // LSJ 20070411 and LSJ 20090514: same locked-target group ruling asserted above.

  it("LSJ 20011204-3: played with Celerity it does not also require Obfuscate or Potence", () => {
    const { state, engine } = misereGame({ cel: "basic" });
    expect(ids(engine)).toContain("play:Make the Misere:basic:V1:W:mm");
    expect(testRegistry["Make the Misere"]!.requiresDisciplines!(null)).toEqual(["cel", "obf", "pot"]);
    resolveUnblocked(engine, "play:Make the Misere:basic:V1:W:mm");
    const combat = state.frames.find((f) => f.kind === "combat");
    expect(combat?.kind === "combat" && combat.maneuverCredits.acting).toBe(1);
    expect(combat?.kind === "combat" && combat.strengthBonus.acting).toBe(0);
    expect(state.eventLog.some((e) => e.type === "StealthModified")).toBe(false);
  });

  it("PIB 20130704: Potence alone uses its rider without requiring Celerity", () => {
    const { state, engine } = misereGame({ pot: "basic" });
    resolveUnblocked(engine, "play:Make the Misere:basic:V1:W:mm");
    const combat = state.frames.find((f) => f.kind === "combat");
    expect(combat?.kind === "combat" && combat.strengthBonus.acting).toBe(1);
    expect(combat?.kind === "combat" && combat.maneuverCredits.acting).toBe(0);
    expect(testRegistry["Make the Misere"]!.requiresDisciplines!(null)).toEqual(["cel", "obf", "pot"]);
  });
});

function lineBrawlGame(disciplines: Record<string, "basic" | "superior">) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "anarch", disciplines, blood: 4 });
  state.seats[0]!.hand = [{ id: "lb", name: "Line Brawl" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Line Brawl (102229)", () => {
  it("LSJ 20011204-3: Celerity alone offers steal, not the other printed modes", () => {
    const { state, engine } = lineBrawlGame({ cel: "basic" });
    const offered = ids(engine).filter((id) => id.startsWith("play:Line Brawl"));
    expect(offered).toHaveLength(2); // Bob and Carol, never Alice
    expect(offered.every((id) => id.includes(":steal:"))).toBe(true);
    expect(testRegistry["Line Brawl"]!.requiresDisciplines!(null)).toEqual(["cel", "pot", "pre"]);
    const bob = state.seats[1]!.pool;
    resolveUnblocked(engine, "play:Line Brawl:basic:V1:steal:Bob:lb");
    expect(state.seats[1]!.pool).toBe(bob - 1);
  });

  it("PIB 20130704: Presence alone bleeds with +1 without Celerity or Potence", () => {
    const { state, engine } = lineBrawlGame({ pre: "basic" });
    expect(ids(engine).filter((id) => id.startsWith("play:Line Brawl"))).toEqual([
      "play:Line Brawl:basic:V1:bleed:lb",
    ]);
    expect(testRegistry["Line Brawl"]!.requiresDisciplines!(null)).toEqual(["cel", "pot", "pre"]);
    const bob = state.seats[1]!.pool;
    resolveUnblocked(engine, "play:Line Brawl:basic:V1:bleed:lb");
    expect(state.seats[1]!.pool).toBe(bob - 2);
  });

  it("Potence alone enters combat and offers no unprinted discipline substitute", () => {
    const { state, engine } = lineBrawlGame({ pot: "basic" });
    const offered = ids(engine).filter((id) => id.startsWith("play:Line Brawl"));
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.every((id) => id.includes(":combat:"))).toBe(true);
    resolveUnblocked(engine, "play:Line Brawl:basic:V1:combat:W:lb");
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });
});
