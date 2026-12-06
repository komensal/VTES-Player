/**
 * Jar of Skin Eaters (101020) — the weapon strike, the Ⓓ damage action,
 * the clan requirement. The Gargoyle blood-move clause is NOT covered:
 * it is queued (docs/jar-of-skin-eaters-design.md §3).
 *
 * "Weapon. The bearer may use this weapon only if it has a blood on it.
 * Strike: 3R aggravated damage. This minion may inflict 3 aggravated
 * damage on another minion as a Ⓓ action. Burn after either use."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const JAR = "ability:Jar of Skin Eaters:jar:strike";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string, counters = 0): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [], ...(counters ? { counters } : {}) };
  find(state, minion).attached.push(p);
  return p;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function pass(e: VtesEngine): void {
  const dp = e.decision()!;
  runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    pass(engine);
  }
  return false;
}
const jarOn = (s: GameState, m: string) => find(s, m).attached.some((p) => p.card.id === "jar");

/** Alice's Tremere V1 (with a Jar carrying `counters`) bleeds; Bob's M blocks. */
function intoStrike(counters: number) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Tremere", blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 6, strength: 1 });
  equip(state, "V1", "jar", "Jar of Skin Eaters", counters);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

describe("Jar of Skin Eaters — requirement", () => {
  const table = (clan: string) => {
    const state = threeSeatGame();
    state.seats[0]!.pool = 10;
    Object.assign(find(state, "V1"), { clan, blood: 6 });
    state.seats[0]!.hand.push({ id: "hand1", name: "Jar of Skin Eaters" });
    return new VtesEngine(state, testRegistry);
  };
  it("a Tremere and a Tremere antitribu may equip it (either clan suffices) [ANK 20190203]", () => {
    expect(ids(table("Tremere")).some((i) => i.startsWith("play:Jar of Skin Eaters:"))).toBe(true);
    expect(ids(table("Tremere antitribu")).some((i) => i.startsWith("play:Jar of Skin Eaters:"))).toBe(true);
  });
  it("another clan may not", () => {
    expect(ids(table("Brujah")).some((i) => i.startsWith("play:Jar of Skin Eaters:"))).toBe(false);
  });
});

describe("Jar of Skin Eaters — the strike", () => {
  it("is not offered without a blood on the card", () => {
    const { engine } = intoStrike(0);
    expect(walkTo(engine, JAR, 12)).toBe(false);
  });
  it("is offered with a blood on the card, deals 3 aggravated, and the Jar burns when it resolves", () => {
    const { state, engine } = intoStrike(1);
    expect(walkTo(engine, JAR)).toBe(true);
    expect(jarOn(state, "V1")).toBe(true);
    const before = find(state, "M").blood;
    runTrace(engine, [["Alice", JAR]]);
    for (let i = 0; i < 40 && engine.decision() && !state.frames.every((f) => f.kind !== "combat") ; i++) pass(engine);
    expect(jarOn(state, "V1")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M" && e.amount === 3 && e.aggravated === true)).toBe(true);
    expect(find(state, "M").blood).toBeLessThan(before);
  });
});

describe("Jar of Skin Eaters — the Ⓓ damage action", () => {
  function table() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Tremere", blood: 5 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah", blood: 6 }));
    equip(state, "V1", "jar", "Jar of Skin Eaters", 0);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const act = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("act:Jar of Skin Eaters:jar:granted:V1:"));
  it("is offered against another minion (own side's too), never the bearer, with no blood needed", () => {
    const { engine } = table();
    const a = act(engine);
    expect(a.some((i) => i.endsWith(":V2"))).toBe(true);
    expect(a.some((i) => i.endsWith(":M"))).toBe(true);
    expect(a.some((i) => i.endsWith(":V1"))).toBe(false);
  });

  it("resolving it deals 3 aggravated to the target and burns the Jar", () => {
    const { state, engine } = table();
    const id = act(engine).find((i) => i.endsWith(":V2"))!;
    runTrace(engine, [["Alice", id]]);
    for (let i = 0; i < 40 && engine.decision() && jarOn(state, "V1"); i++) pass(engine);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V2" && e.amount === 3 && e.aggravated === true)).toBe(true);
    expect(jarOn(state, "V1")).toBe(false);
  });
  it("a BLOCKED action does not resolve: no damage and the Jar is not burned", () => {
    const { state, engine } = table();
    const id = act(engine).find((i) => i.endsWith(":M"))!;
    runTrace(engine, [["Alice", id], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.amount === 3)).toBe(false);
    expect(jarOn(state, "V1")).toBe(true);
  });
});
