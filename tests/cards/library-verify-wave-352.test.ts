import { describe, expect, it } from "vitest";
import { VtesEngine, prospectiveBleed } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
function asVampire(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({ card: { id: m.id, name: cryptName }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags });
  return m;
}
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);

describe("Mithras (G6) in torpor — LSJ 20011022 (group G00107, ability active in torpor)", () => {
  function torpidGame(younger: boolean) {
    const state = threeSeatGame();
    const mithras = asVampire(find(state, "V1"), "Mithras (G6)");
    Object.assign(mithras, { capacity: 10, blood: 3, inTorpor: true });
    Object.assign(find(state, "M"), { capacity: younger ? 5 : 11, blood: 2 });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("LSJ 20011022: a younger vampire blocking his leave-torpor action still pays 1 blood", () => {
    const { state, engine } = torpidGame(true);
    runTrace(engine, [["Alice", "leave:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    const block = engine.decision()!.options.find((o) => o.id === "block:M");
    expect(block?.kind === "declareBlock" ? block.toll : undefined).toBe(1);
    runTrace(engine, [["Bob", "block:M"]]);
    expect(find(state, "M").blood).toBe(1);
  });
  it("LSJ 20011022 control: an older blocker pays nothing against the torpid Mithras", () => {
    const { engine } = torpidGame(false);
    runTrace(engine, [["Alice", "leave:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    const block = engine.decision()!.options.find((o) => o.id === "block:M");
    expect(block?.kind === "declareBlock" ? block.toll : undefined).toBe(0);
  });
});

describe("Alabástrom (G6) — rulebook p. 16 'During X, do Y': one Y per X", () => {
  it("one unlock per turn covers every Gargoyle, not just the first one unlocked", () => {
    const state = threeSeatGame();
    Object.assign(asVampire(find(state, "V1"), "Alabástrom (G6)"), { clan: "Gargoyle", locked: true });
    state.seats[0]!.minions.push(makeMinion("g1", "Alice", { clan: "Gargoyle", locked: true }));
    state.seats[0]!.minions.push(makeMinion("g2", "Alice", { clan: "Gargoyle", locked: true }));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("ability:Alabástrom (G6):V1:unlock:g1");
    expect(ids(engine)).toContain("ability:Alabástrom (G6):V1:unlock:g2");
    engine.choose("ability:Alabástrom (G6):V1:unlock:g1");
    expect(find(state, "g1").locked).toBe(false);
    expect(ids(engine).some((o) => o.startsWith("ability:Alabástrom"))).toBe(false);
    expect(find(state, "g2").locked).toBe(true);
  });
});

describe("Zubeida (G5) — Black Hand group rulings", () => {
  // ANK 20180807 / LSJ 20070322: Black Hand is a trait unrelated to sect; a sect
  // change does not remove it, and Zubeida's +1 bleed reads only her target.
  function bleedWith(sect: string, targetCapacity: number): number {
    const state = threeSeatGame();
    const z = asVampire(find(state, "V1"), "Zubeida (G5)");
    z.sect = sect as never;
    for (const m of state.seats[1]!.minions) Object.assign(m, { capacity: 5, blood: 3 });
    Object.assign(state.seats[1]!.minions[0]!, { capacity: targetCapacity });
    return prospectiveBleed(state, z, "Bob");
  }
  it("ANK 20180807 / LSJ 20070322: +1 bleed with no ready capacity-7 vampire, whatever her sect", () => {
    const base = bleedWith("sabbat", 7);
    expect(bleedWith("sabbat", 5)).toBe(base + 1);
    expect(bleedWith("anarch", 5)).toBe(base + 1);
    expect(bleedWith("anarch", 7)).toBe(base);
  });
  // LSJ 20011015: not applicable — Scarce with apparent clan needs Clan Impersonation / Banishment clan changes, out of scope (CLAUDE.md known deviations).
});

describe("Mithras (G6) printed numbers", () => {
  it("+2 bleed, +1 strength, +2 votes as printed (no ruling beyond LSJ 20011022)", () => {
    const st = handlers["Mithras (G6)"]!.cryptEntry!().statics;
    expect([st.bleed, st.strength, st.votes]).toEqual([2, 1, 2]);
    const state = threeSeatGame();
    const m = find(state, "V1");
    const before = prospectiveBleed(state, m, "Bob");
    asVampire(m, "Mithras (G6)");
    expect(prospectiveBleed(state, m, "Bob")).toBe(before + 2);
  });
});
