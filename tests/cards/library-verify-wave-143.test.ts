/**
 * Jar of Skin Eaters (101020) — the Gargoyle clause:
 * "Any Gargoyle enslaved to this vampire may move 1 blood to this card as
 * a +1 stealth action." docs/jar-of-skin-eaters-design.md §3.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { slaveOfClan } from "../../src/cards/effects/slaves.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
function equip(state: GameState, minion: string, id: string, name: string, counters = 0): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [], ...(counters ? { counters } : {}) };
  find(state, minion).attached.push(p);
  return p;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const SB = "act:Jar of Skin Eaters:jar:slaveblood:";

function table(bearerClan = "Tremere") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: bearerClan, blood: 5 });
  const jar = equip(state, "V1", "jar", "Jar of Skin Eaters", 0);
  const add = (id: string, name: string, owner: "Alice" | "Bob", blood = 3) =>
    state.seats[owner === "Alice" ? 0 : 1]!.minions.push(makeMinion(id, owner, { name, clan: "Gargoyle", blood }));
  return { state, jar, add, engine: () => new VtesEngine(state, testRegistry) };
}

describe("slave table", () => {
  it("reads the printed master clan, ignoring the group suffix", () => {
    expect(slaveOfClan("Cedric (G4)")).toBe("Tremere");
    expect(slaveOfClan("Pugfar (G2)")).toBe("Tremere antitribu");
    expect(slaveOfClan("Handsome Dan (G6)")).toBeUndefined();
  });
});

describe("Jar of Skin Eaters — Gargoyle blood move", () => {
  it("offers a slave of the bearer's clan; not a non-slave, nor a slave of another clan", () => {
    const t = table();
    t.add("G1", "Cedric (G4)", "Alice");
    t.add("G2", "Handsome Dan (G6)", "Alice");
    t.add("G3", "Pugfar (G2)", "Alice");
    const o = ids(t.engine()).filter((i) => i.startsWith(SB));
    expect(o).toEqual([`${SB}G1`]);
  });
  it("a Tremere antitribu bearer is served by antitribu slaves only", () => {
    const t = table("Tremere antitribu");
    t.add("G1", "Cedric (G4)", "Alice");
    t.add("G3", "Pugfar (G2)", "Alice");
    expect(ids(t.engine()).filter((i) => i.startsWith(SB))).toEqual([`${SB}G3`]);
  });
  it("is not offered for a slave with no blood or another Methuselah's slave", () => {
    const t = table();
    t.add("G1", "Cedric (G4)", "Alice", 0);
    t.add("G4", "Ublo-Satha (G2)", "Bob");
    expect(ids(t.engine()).some((i) => i.startsWith(SB))).toBe(false);
  });
  it("resolving moves 1 blood from the Gargoyle to the card (and enables the strike)", () => {
    const t = table();
    t.add("G1", "Cedric (G4)", "Alice", 3);
    const e = t.engine();
    runTrace(e, [["Alice", `${SB}G1`]]);
    for (let i = 0; i < 20 && e.decision() && !(t.jar.counters ?? 0); i++) {
      const dp = e.decision()!;
      runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(t.jar.counters).toBe(1);
    expect(find(t.state, "G1").blood).toBe(2);
    expect(find(t.state, "G1").locked).toBe(true);
  });
  it("blood is conserved: what leaves the Gargoyle lands on the card (an undirected action cannot be blocked)", () => {
    const t = table();
    t.add("G1", "Cedric (G4)", "Alice", 3);
    const e = t.engine();
    runTrace(e, [["Alice", `${SB}G1`], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // an undirected action cannot be blocked: finish it, then compare.
    for (let i = 0; i < 20 && e.decision() && !(t.jar.counters ?? 0); i++) {
      const dp = e.decision()!;
      runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect((t.jar.counters ?? 0) + find(t.state, "G1").blood).toBe(3);
  });
});
