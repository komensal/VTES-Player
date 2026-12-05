/** Combat cards: bulk specs verified against, or rewritten to, their text (wave 14). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const combat = (state: GameState) =>
  state.frames.find((f): f is CombatFrame => f.kind === "combat");

/** Alice's V1 bleeds, Bob's M blocks; Alice holds `card`. */
function table(card: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const all = Object.fromEntries(
    ["nec", "qui", "thn", "obf", "str", "dai", "vic", "tem", "obt", "ser", "dom", "chi"].map((d) => [d, "superior"]),
  ) as MinionState["disciplines"];
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1, disciplines: all });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [{ id: "c1", name: card }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, state: GameState, prefix: string, maneuver = false, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(state)) return false;
    const long = maneuver && combat(state)!.range === "close" ? dp.options.find((o) => o.id === "maneuver:credit") : undefined;
    runTrace(engine, [[dp.seat, (long ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

function take(engine: VtesEngine, prefix: string) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${dp.options.map((x) => x.id).join(", ")}`);
  runTrace(engine, [[dp.seat, o.id]]);
}

function drain(engine: VtesEngine, state: GameState, limit = 120): void {
  for (let i = 0; i < limit && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  }
}

const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) =>
    e.type === "DamageInflicted" && e.minion === to ? [`${e.amount}${e.aggravated ? "a" : ""}`] : []);

function strike(name: string, mode: "basic" | "superior", disc?: string, setup?: (s: GameState) => void) {
  const t = table(name, setup);
  const prefix = `play:${name}:${mode}:V1:${disc ? `${disc}:` : ""}`;
  const ok = walkTo(t.engine, t.state, prefix);
  if (!ok) throw new Error(`${name} never offered: ${prefix}`);
  take(t.engine, prefix);
  drain(t.engine, t.state);
  return t.state;
}

/** Range set to long by giving the foe-side a maneuver is not needed: set it. */
function atLong(name: string, mode: "basic" | "superior") {
  const t = table(name);
  expect(walkTo(t.engine, t.state, "strike:hand")).toBe(true);
  expect(ids(t.engine).some((i) => i.startsWith(`play:${name}:`))).toBe(false); // close range
  const l = table(name);
  expect(walkTo(l.engine, l.state, "pass")).toBe(true);
  combat(l.state)!.range = "long";
  const prefix = `play:${name}:${mode}:V1:`;
  expect(walkTo(l.engine, l.state, prefix)).toBe(true);
  take(l.engine, prefix);
  drain(l.engine, l.state);
  return l.state;
}

describe("strikes that already matched their text", () => {
  it("Dead Hand: strength+1", () => {
    expect(dealt(strike("Dead Hand", "basic"), "M")).toEqual(["2"]);
  });
  it.each(["basic", "superior"] as const)("Disease %s lowers the foe's strength", (mode) => {
    const state = strike("Disease", mode, undefined, (s) => { find(s, "M").strength = 3; });
    expect(dealt(state, "V1")).toEqual([mode === "basic" ? "2" : "1"]);
  });
  it("Dust to Dust: the superior dodge takes no damage", () => {
    expect(dealt(strike("Dust to Dust", "superior"), "V1")).toEqual([]);
  });
  it("Entombment: superior sends the vampire to torpor", () => {
    expect(find(strike("Entombment", "superior"), "M").inTorpor).toBe(true);
  });
  it("Hexe: 1R aggravated at [str]", () => {
    expect(dealt(strike("Hexe", "basic", "str"), "M")).toEqual(["1a"]);
    expect(dealt(strike("Hexe", "basic", "dai"), "M")).toEqual(["2"]);
  });
  it("Horrid Form: +1 strength", () => {
    expect(dealt(strike("Horrid Form", "basic"), "M")).toEqual(["2"]);
  });
  it("Outside the Hourglass: superior inflicts 2 before range", () => {
    expect(dealt(strike("Outside the Hourglass", "superior"), "M")).toContain("2");
  });
  it("Shadow Strike: strength damage", () => {
    expect(dealt(strike("Shadow Strike", "basic"), "M")).toEqual(["1"]);
  });
  it("Starvation of Marena: 2R and 3R", () => {
    expect(dealt(strike("Starvation of Marena", "basic"), "M")).toEqual(["2"]);
    expect(dealt(strike("Starvation of Marena", "superior"), "M")).toEqual(["3"]);
  });
  it("Tongue of the Serpent: steals 2 blood at superior", () => {
    const state = strike("Tongue of the Serpent", "superior", undefined, (s) => { find(s, "V1").blood = 5; });
    expect(find(state, "M").blood).toBeLessThanOrEqual(6);
    expect(find(state, "V1").blood).toBeGreaterThanOrEqual(6);
  });
  it("Torment the Soul: not in the first round", () => {
    const t = table("Torment the Soul");
    expect(walkTo(t.engine, t.state, "play:Torment the Soul:")).toBe(false);
  });
  it.each([
    ["Exuding Blood", "superior", "2"],
    ["Shadow Parasite", "basic", "3"],
    ["Taste of Death", "superior", "2a"],
  ] as const)("%s: long range only", (name, mode, expected) => {
    expect(dealt(atLong(name, mode), "M")).toEqual([expected]);
  });
});

describe("rewritten cards", () => {
  it("Cobra Fangs: a damaged vampire is marked for torpor only at superior", () => {
    expect(find(strike("Cobra Fangs", "basic"), "M").torporNextUnlock).toBeUndefined();
    expect(find(strike("Cobra Fangs", "superior"), "M").torporNextUnlock).toBe(true);
  });
  it("Cobra Fangs: a damaged ally is burned after the action", () => {
    const state = strike("Cobra Fangs", "basic", undefined, (s) => {
      const bob = s.seats[1]!;
      bob.minions[bob.minions.findIndex((m) => m.id === "M")] = makeAlly("M", "Bob", 5, { strength: 1 });
    });
    for (let i = 0; i < 10; i++) expect(dealt(state, "M")).toEqual(["1"]);
    expect(state.seats[1]!.minions.some((m) => m.id === "M")).toBe(false);
  });
  it("Fleshcraft: 1 damage and a -2 stealth card on the foe", () => {
    const state = strike("Fleshcraft", "superior");
    expect(dealt(state, "M")).toEqual(["1"]);
    expect(find(state, "M").attached.map((p) => p.statics.stealth)).toEqual([-2]);
  });
  it("Still the Mortal Flesh: not against an older vampire or a zombie ally", () => {
    const older = table("Still the Mortal Flesh", (s) => { find(s, "M").capacity = 11; });
    expect(walkTo(older.engine, older.state, "play:Still the Mortal Flesh:")).toBe(false);
    const young = table("Still the Mortal Flesh", (s) => { find(s, "M").capacity = 3; find(s, "M").blood = 3; });
    expect(walkTo(young.engine, young.state, "play:Still the Mortal Flesh:")).toBe(true);
    const zombie = table("Still the Mortal Flesh", (s) => {
      const bob = s.seats[1]!;
      bob.minions[bob.minions.findIndex((m) => m.id === "M")] = makeAlly("M", "Bob", 3, { strength: 1 });
      find(s, "M").attached.push({ card: { id: "M", name: "M" }, locked: false, usedThisPhase: false, statics: {}, tags: ["zombie"] });
    });
    expect(walkTo(zombie.engine, zombie.state, "play:Still the Mortal Flesh:")).toBe(false);
  });
  it("Imposing Phantasm: +1 strength, and the foe regains what it lost", () => {
    const state = strike("Imposing Phantasm", "basic");
    expect(dealt(state, "M")).toEqual(["2"]);
    expect(find(state, "M").blood).toBe(8);
  });
});
