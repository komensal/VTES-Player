/** Horrid Reality: a weapon from the library for one combat (wave 32). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function combat(level: "basic" | "superior", library: string[]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 8, disciplines: { chi: level } });
  state.seats[0]!.hand = [{ id: "c", name: "Horrid Reality" }];
  // The first card replaces the played one (p. 7).
  state.seats[0]!.library = ["Sermon of Caine", ...library].map((name, i) => ({ id: `l${i}`, name }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  const ids = () => engine.decision()?.options.map((o) => o.id) ?? [];
  const passive = () => {
    const dp = engine.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
      dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  };
  for (let i = 0; i < 12 && !ids().includes("block:M"); i++) passive();
  runTrace(engine, [["Bob", "block:M"]]);
  const mine = () => ids().find((x) => x.startsWith(`play:Horrid Reality:${level}:`));
  for (let i = 0; i < 20 && !mine(); i++) passive();
  runTrace(engine, [["Alice", mine()!]]);
  const armed = () => find(state, "V1").attached.map((p) => p.card.name);
  for (let i = 0; i < 10 && armed().length === 0 && state.frames.some((f) => f.kind === "cardPlay"); i++) passive();
  const during = armed();
  for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) passive();
  return { state, during, after: armed() };
}

describe("Horrid Reality", () => {
  it("[chi] equips the first weapon and burns it after combat", () => {
    const r = combat("basic", ["The Parthenon", ".44 Magnum"]);
    expect(r.during).toEqual([".44 Magnum"]);
    expect(r.after).toEqual([]);
    expect(r.state.seats[0]!.library.map((c) => c.name)).toEqual(["The Parthenon"]);
    expect(find(r.state, "V1").blood).toBeLessThan(5);
  });

  it("[CHI] shuffles it back instead", () => {
    const r = combat("superior", [".44 Magnum"]);
    expect(r.during).toEqual([".44 Magnum"]);
    expect(r.after).toEqual([]);
    expect(r.state.seats[0]!.library.map((c) => c.name)).toEqual([".44 Magnum"]);
  });

  it("does nothing but cost blood with no weapon in the library", () => {
    const r = combat("basic", ["The Parthenon"]);
    expect(r.during).toEqual([]);
    expect(r.state.seats[0]!.library).toHaveLength(1);
  });
});
