/**
 * Clotho's Gift (100365).
 * "+1 stealth action. [obf] Draw 1 card from your crypt. [tem] Add 2 blood to
 * a younger vampire in your uncontrolled region. [TEM] Put this card on this
 * vampire, locked. During your minion phase, this vampire can lock this card
 * and burn 1 blood to unlock."
 *
 * G00086 [LSJ 20011204-3] [PIB 20130704]: multi-discipline, the mode played
 * is the discipline used. G00160 [LSJ 20060620]: draw from an empty crypt is
 * legal. The "unlock" is the bearer's, as Rutor's Hand [LSJ 20031106]
 * (rules-judge SURE, rules-judge-verdicts.md).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Clotho's Gift";
const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(id);
  return m;
};
const entry = (s: GameState, id: string): PermanentInPlay | undefined =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.id === id);
const offered = (e: VtesEngine): string[] => (e.decision()?.options ?? []).map((o) => o.id);

function game(disc: Record<string, string>, o: { young?: boolean; crypt?: boolean } = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: disc, blood: 4, capacity: 5 });
  state.seats[0]!.hand.push({ id: "a0", name: N });
  state.seats[0]!.uncontrolled.push({
    card: makeMinion("Y", "Alice", { blood: 0, capacity: o.young === false ? 7 : 3 }), counters: 0,
  });
  if (o.crypt !== false) state.seats[0]!.crypt.push(makeMinion("C1", "Alice", { blood: 0, capacity: 3 }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function resolve(engine: VtesEngine, state: GameState, id: string): void {
  const before = state.eventLog.filter((e) => e.type === "ActionResolved").length;
  runTrace(engine, [["Alice", id]]);
  for (let i = 0; i < 40 && state.eventLog.filter((e) => e.type === "ActionResolved").length === before; i++) {
    const dp = engine.decision();
    if (!dp) return;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
}
const plays = (e: VtesEngine): string[] => offered(e).filter((i) => i.startsWith(`play:${N}`));

describe("Clotho's Gift (100365)", () => {
  it("[obf]: draws 1 card from the crypt to the uncontrolled region; costs 1 blood; no attach", () => {
    const { state, engine } = game({ obf: "basic" });
    expect(plays(engine)).toEqual([`play:${N}:basic:V1:obf:a0`]);
    resolve(engine, state, `play:${N}:basic:V1:obf:a0`);
    expect(state.seats[0]!.crypt).toHaveLength(0);
    expect(state.seats[0]!.uncontrolled.some((u) => u.card.id === "C1")).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
    expect(entry(state, "a0")).toBeUndefined();
  });

  it("G00160 [LSJ 20060620]: [obf] from an empty crypt is still legal and draws nothing", () => {
    const { state, engine } = game({ obf: "basic" }, { crypt: false });
    expect(plays(engine)).toEqual([`play:${N}:basic:V1:obf:a0`]);
    resolve(engine, state, `play:${N}:basic:V1:obf:a0`);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(state.seats[0]!.uncontrolled).toHaveLength(1);
  });

  it("[tem]: adds 2 blood to a YOUNGER vampire in the uncontrolled region", () => {
    const { state, engine } = game({ tem: "basic" });
    const ids = plays(engine);
    expect(ids).toHaveLength(1);
    expect(ids[0]).toContain(":Y:");
    resolve(engine, state, ids[0]!);
    expect(state.seats[0]!.uncontrolled.find((u) => u.card.id === "Y")!.counters).toBe(2);
    expect(state.seats[0]!.crypt).toHaveLength(1); // [obf] draw did not happen
    expect(entry(state, "a0")).toBeUndefined();
  });

  it("[tem]: an OLDER uncontrolled vampire is not a target (control: younger is)", () => {
    const { engine } = game({ tem: "basic" }, { young: false });
    expect(plays(engine)).toEqual([]);
  });

  it("[TEM]: goes on the acting vampire LOCKED, one mode only (no draw, no blood)", () => {
    const { state, engine } = game({ tem: "superior" });
    expect(plays(engine)).toContain(`play:${N}:superior:V1:a0`);
    resolve(engine, state, `play:${N}:superior:V1:a0`);
    expect(entry(state, "a0")?.locked).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "a0")).toBe(true);
    expect(state.seats[0]!.crypt).toHaveLength(1);
    expect(state.seats[0]!.uncontrolled.find((u) => u.card.id === "Y")!.counters).toBe(0);
  });

  it("the bearer can lock the card and burn 1 blood to unlock (once; not while the card is locked)", () => {
    const { state, engine } = game({ tem: "superior" });
    resolve(engine, state, `play:${N}:superior:V1:a0`);
    expect(offered(engine).some((i) => i.startsWith(`ability:${N}`))).toBe(false); // card still locked
    entry(state, "a0")!.locked = false;
    const blood = find(state, "V1").blood;
    expect(find(state, "V1").locked).toBe(true);
    expect(offered(engine)).toContain(`ability:${N}:a0:unlock`);
    runTrace(engine, [["Alice", `ability:${N}:a0:unlock`]]);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(blood - 1);
    expect(entry(state, "a0")!.locked).toBe(true);
    expect(offered(engine).some((i) => i.startsWith(`ability:${N}`))).toBe(false);
  });

  it("not offered with no blood to burn (control: offered with 1)", () => {
    const { state, engine } = game({ tem: "superior" });
    resolve(engine, state, `play:${N}:superior:V1:a0`);
    entry(state, "a0")!.locked = false;
    find(state, "V1").blood = 0;
    expect(offered(engine).some((i) => i.startsWith(`ability:${N}`))).toBe(false);
    find(state, "V1").blood = 1;
    expect(offered(engine)).toContain(`ability:${N}:a0:unlock`);
  });

  it("not offered when the bearer is already unlocked (control: locked is)", () => {
    const { state, engine } = game({ tem: "superior" });
    resolve(engine, state, `play:${N}:superior:V1:a0`);
    entry(state, "a0")!.locked = false;
    find(state, "V1").locked = false;
    expect(offered(engine).some((i) => i.startsWith(`ability:${N}`))).toBe(false);
    find(state, "V1").locked = true;
    expect(offered(engine)).toContain(`ability:${N}:a0:unlock`);
  });
});
