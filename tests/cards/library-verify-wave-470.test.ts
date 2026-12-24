/**
 * Wave 470 — Erosion (100658) and Epiphany (100655). openspec change
 * weryfikacja-zasad-i-kart.
 *
 * Erosion: "+1 stealth action. [qui] Ⓓ Put this card on a minion controlled by
 * another Methuselah. The attached minion gets a strength of 0 and cannot use
 * melee weapons. They can burn this card as a +1 stealth action. [QUI] As
 * above, but the action to burn this card does not get +1 stealth."
 * LSJ 19971211-2: Erosion resets base strength; modifiers apply after it.
 *
 * Epiphany: "+2 stealth action. Requires an unmerged base vampire. Unlock this
 * acting vampire and search your crypt, uncontrolled region, or ash heap for
 * his or her advanced version to move to him or her. Shuffle your crypt
 * afterward." No rulings.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { cannotUseEquipmentEntry } from "../../src/engine/derived.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function erosionSetup(level: "basic" | "superior" = "basic") {
  const state: GameState = threeSeatGame();
  const alice = state.seats[0]!;
  Object.assign(alice.minions[0]!, { disciplines: { qui: level }, capacity: 6, blood: 5, locked: false });
  alice.hand.push({ id: "er1", name: "Erosion" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const erosionIds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Erosion:"));
function runUntilAction(engine: VtesEngine, id: string): void {
  engine.choose(id);
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || engine.state.eventLog.some((e) => e.type === "MinionActionSucceeded")) return;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}

const find = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const erosionOn = (s: GameState, id: string) => find(s, id)!.attached.find((p) => p.card.name === "Erosion");
const entry = (id: string, name: string, statics: object, tags: string[] = []): never =>
  ({ card: { id, name }, statics, tags, locked: false }) as never;
const strike = (engine: VtesEngine, id: string, override: object = {}): number =>
  (engine as any).strikeStrength(
    { acting: id, opposing: "V1", strengthOverride: override, strengthBonus: { acting: 0, opposing: 0 },
      strengthBonusRound: { acting: 0, opposing: 0 }, round: 1, strikeRound: "normal" }, "acting");

describe("Erosion (100658) — put on a minion controlled by another Methuselah", () => {
  it("offers only OTHER Methuselahs' minions, never the acting vampire", () => {
    const o = erosionIds(erosionSetup().engine);
    expect(o.length).toBeGreaterThan(0);
    expect(o.every((i) => /:(W|M|N):er1$/.test(i))).toBe(true);
  });
  it("needs [qui]: a vampire without Quietus is not offered it", () => {
    const { state, engine } = erosionSetup();
    state.seats[0]!.minions[0]!.disciplines = {};
    expect(erosionIds(engine)).toEqual([]);
  });
  it("is +1 stealth", () => {
    const { state, engine } = erosionSetup();
    engine.choose(erosionIds(engine)[0]!);
    for (let i = 0; i < 10 && !state.frames.some((x) => x.kind === "action"); i++) {
      const dp = engine.decision();
      engine.choose(dp!.options.find((o) => o.id === "pass")?.id ?? dp!.options[0]!.id);
    }
    const f = state.frames.find((x) => x.kind === "action");
    if (!f || f.kind !== "action") throw new Error("no action frame");
    expect(currentStealth(state, f.actionId)).toBe(1);
  });
  it("on success the card sits on the chosen minion only, with the reset and the melee ban", () => {
    const { state, engine } = erosionSetup();
    runUntilAction(engine, erosionIds(engine).find((i) => i.includes(":W:"))!);
    const e = erosionOn(state, "W");
    expect(e).toBeDefined();
    expect(e!.statics.baseStrengthReset).toBe(0);
    expect(e!.statics.cannotUseMeleeWeapons).toBe(true);
    expect(erosionOn(state, "M")).toBeUndefined();
  });
});

describe("Erosion (100658) — LSJ 19971211-2: a strength of 0 is a base; modifiers apply after", () => {
  it("LSJ 19971211-2: printed 3 strikes with 0; an attached +2 adds to the reset base", () => {
    const { state, engine } = erosionSetup();
    const w = find(state, "W")!;
    w.strength = 3;
    expect(strike(engine, "W")).toBe(3); // positive control: no Erosion yet
    w.attached.push(entry("ero", "Erosion", { baseStrengthReset: 0 }, ["Erosion"]));
    expect(strike(engine, "W")).toBe(0);
    w.attached.push(entry("pp", "Pump", { strength: 2 }));
    expect(strike(engine, "W")).toBe(2);
  });
  it("LSJ 19971211-2: a LATER reset wins (a combat override replaces the Erosion base)", () => {
    const { state, engine } = erosionSetup();
    const w = find(state, "W")!;
    w.strength = 3;
    w.attached.push(entry("ero", "Erosion", { baseStrengthReset: 0 }, ["Erosion"]));
    expect(strike(engine, "W", { acting: 2 })).toBe(2);
  });
});

describe("Erosion (100658) — cannot use melee weapons", () => {
  it("melee weapons are barred, other weapons are not, and without Erosion neither is", () => {
    const { state } = erosionSetup();
    const w = find(state, "W")!;
    const sword = entry("sw", "Sword", {}, ["weapon", "melee"]);
    const gun = entry("gn", "Gun", {}, ["weapon", "ranged"]);
    expect(cannotUseEquipmentEntry(w, sword, true)).toBe(false);
    w.attached.push(entry("ero", "Erosion", { cannotUseMeleeWeapons: true }, ["Erosion"]));
    expect(cannotUseEquipmentEntry(w, sword, true)).toBe(true);
    expect(cannotUseEquipmentEntry(w, gun, true)).toBe(false);
  });
});

describe("Erosion (100658) — the bearer's burn action", () => {
  function bobsTurn(level: "basic" | "superior") {
    const { state, engine } = erosionSetup(level);
    runUntilAction(engine, erosionIds(engine).find((i) => i.includes(`:${level}:`) && i.includes(":W:"))!);
    const turn = state.frames.find((f) => f.kind === "turn")!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Bob", phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
    Object.assign(find(state, "W")!, { locked: false, blood: 4 });
    return { state, engine };
  }
  const burnId = (e: VtesEngine) => ids(e).find((i) => i.startsWith("act:Erosion:"));
  function stealthOfBurn(level: "basic" | "superior"): number {
    const { state, engine } = bobsTurn(level);
    const id = burnId(engine);
    expect(id).toBeDefined();
    engine.choose(id!);
    for (let i = 0; i < 10 && !state.frames.some((x) => x.kind === "action"); i++) {
      const dp = engine.decision();
      engine.choose(dp!.options.find((o) => o.id === "pass")?.id ?? dp!.options[0]!.id);
    }
    const f = state.frames.find((x) => x.kind === "action");
    if (!f || f.kind !== "action") throw new Error("no action frame");
    return currentStealth(state, f.actionId);
  }
  it("the bearer is offered the burn as a +1 stealth action", () => {
    expect(stealthOfBurn("basic")).toBe(1);
  });
  it("[QUI]: the burn action does not get +1 stealth", () => {
    expect(stealthOfBurn("superior")).toBe(0);
  });
  it("only the bearer may burn it", () => {
    const { engine } = bobsTurn("basic");
    const opts = ids(engine).filter((i) => i.startsWith("act:Erosion:"));
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.every((i) => i.endsWith(":W"))).toBe(true);
  });
});

describe("Epiphany (100655) — merge the advanced version onto an unmerged base vampire", () => {
  function setup(where: "crypt" | "uncontrolled" | "ash" | "none", opts: { advancedActor?: boolean } = {}) {
    const state: GameState = threeSeatGame();
    const alice = state.seats[0]!;
    const v1 = alice.minions[0]!;
    Object.assign(v1, { name: opts.advancedActor ? "Foo (G2 ADV)" : "Foo", locked: false, blood: 3, capacity: 5 });
    alice.hand.push({ id: "ep1", name: "Epiphany" });
    const adv = makeMinion("FOOADV", "Alice", { name: "Foo (G2 ADV)", capacity: 9 } as never);
    if (where === "crypt") alice.crypt.push(adv);
    if (where === "uncontrolled") {
      Object.assign(adv, { inUncontrolledRegion: true });
      alice.uncontrolled.push({ card: adv, counters: 2 } as never);
    }
    if (where === "ash") (alice.ashHeap ??= []).push({ id: "FOOADV", name: "Foo (G2 ADV)", crypt: true, burntVampire: adv } as never);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const epIds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Epiphany:"));
  const play = (engine: VtesEngine, id: string) => runUntilAction(engine, id);

  it("offered to an unmerged base vampire; not to an advanced (merged) one — positive control", () => {
    expect(epIds(setup("crypt").engine).length).toBeGreaterThan(0);
    expect(epIds(setup("crypt", { advancedActor: true }).engine)).toEqual([]);
  });
  for (const where of ["crypt", "uncontrolled", "ash"] as const) {
    it(`searches the ${where}: the advanced version merges onto the actor, who unlocks`, () => {
      const { state, engine } = setup(where);
      play(engine, epIds(engine)[0]!);
      const v1 = state.seats[0]!.minions[0]!;
      expect(v1.name).toBe("Foo (G2 ADV)");
      expect(v1.capacity).toBe(9);
      expect(v1.locked).toBe(false); // locked by the action, unlocked by Epiphany
      expect(state.seats[0]!.crypt.some((c) => c.id === "FOOADV")).toBe(false);
      expect(state.seats[0]!.uncontrolled.length).toBe(0);
      expect((state.seats[0]!.ashHeap ?? []).some((c) => c.id === "FOOADV")).toBe(false);
    });
  }
  it("merging costs no pool and no transfers", () => {
    const { state, engine } = setup("crypt");
    const pool = state.seats[0]!.pool;
    play(engine, epIds(engine)[0]!);
    expect(state.seats[0]!.pool).toBe(pool);
  });
  it("with no advanced version anywhere the vampire still unlocks and the crypt is still shuffled", () => {
    const { state, engine } = setup("none");
    play(engine, epIds(engine)[0]!);
    expect(state.seats[0]!.minions[0]!.name).toBe("Foo");
    expect(state.seats[0]!.minions[0]!.locked).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CryptShuffled")).toBe(true);
  });
  it("shuffles the crypt afterward when it found something too", () => {
    const { state, engine } = setup("crypt");
    play(engine, epIds(engine)[0]!);
    expect(state.eventLog.some((e) => e.type === "CryptShuffled")).toBe(true);
  });
  it("a card of ANOTHER vampire's advanced version is not taken", () => {
    const { state, engine } = setup("crypt");
    state.seats[0]!.crypt[0]!.name = "Bar (G2 ADV)";
    play(engine, epIds(engine)[0]!);
    expect(state.seats[0]!.minions[0]!.name).toBe("Foo");
  });
});
