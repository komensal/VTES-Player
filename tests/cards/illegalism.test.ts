/**
 * Illegalism (100952): "Requires an Anarch. More than one Discipline can be used to play this card. Ⓓ Bleed.
 * [cel] Unlock this Anarch if the bleed is successful. [chi] This is a +1 stealth action.
 * [pre] The bleed is with +1 bleed."
 * The bulk import gave every mode +1 bleed and +1 stealth as a modifier and no bleed action (owner review,
 * 2026-12-28). Multi-discipline: the clauses the actor's Disciplines allow all apply [LSJ 20011204-3].
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const afOf = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
};

function passive(e: VtesEngine): void {
  const dp = e.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ?? dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id.startsWith("strike:")) ?? dp.options[0]!;
  runTrace(e, [[dp.seat, pick.id]]);
}

function setup(disc: Record<string, string>, sect = "anarch") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: disc, blood: 4, sect });
  seatOf(state, "Alice").hand.push({ id: "il", name: "Illegalism" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const plays = (e: VtesEngine) => ids(e).filter((o) => o.startsWith("play:Illegalism"));

/** Play it, stop in the action, and report bleed and stealth; then finish unblocked. */
function run(disc: Record<string, string>) {
  const { state, engine } = setup(disc);
  const play = plays(engine)[0]!;
  runTrace(engine, [["Alice", play]]);
  for (let i = 0; i < 50 && !afOf(state); i++) passive(engine);
  const af = afOf(state)!;
  expect(af.actionKind).toBe("bleed");
  const bleed = currentBleed(state, af);
  const stealth = currentStealth(state, af.actionId);
  const pool = seatOf(state, "Bob").pool;
  for (let i = 0; i < 200 && afOf(state); i++) passive(engine);
  return { bleed, stealth, burned: pool - seatOf(state, "Bob").pool, locked: find(state, "V1").locked };
}

describe("Illegalism (100952)", () => {
  it("printed: a bleed action at +0 with [cel] alone, and the Anarch unlocks when it succeeds", () => {
    const r = run({ cel: "basic" });
    expect(r.bleed).toBe(1);
    expect(r.stealth).toBe(0);
    expect(r.burned).toBe(1);
    expect(r.locked).toBe(false);
  });

  it("printed: [chi] alone is a +1 stealth bleed, no bonus, and the actor stays locked", () => {
    const r = run({ chi: "basic" });
    expect(r.bleed).toBe(1);
    expect(r.stealth).toBe(1);
    expect(r.locked).toBe(true);
  });

  it("printed: [pre] alone bleeds with +1 bleed, no stealth", () => {
    const r = run({ pre: "basic" });
    expect(r.bleed).toBe(2);
    expect(r.stealth).toBe(0);
    expect(r.burned).toBe(2);
  });

  it("LSJ 20011204-3: with [cel] [chi] [pre] every clause applies at once", () => {
    const r = run({ cel: "basic", chi: "basic", pre: "basic" });
    expect(r.bleed).toBe(2);
    expect(r.stealth).toBe(1);
    expect(r.burned).toBe(2);
    expect(r.locked).toBe(false);
  });

  it("printed (negative): not playable by a non-Anarch, nor without any of its Disciplines", () => {
    expect(plays(setup({ pre: "basic" }, "camarilla").engine)).toEqual([]);
    expect(plays(setup({ pot: "basic" }).engine)).toEqual([]);
    expect(plays(setup({}).engine)).toEqual([]);
    expect(plays(setup({ pre: "basic" }).engine).length).toBe(1);
  });
});

describe("multi-Discipline cards need one printed Discipline [LSJ 20011204-3]", () => {
  it("Break the Bonds: not playable by an Anarch with none of [ani] [obf] [pre]; playable with [ani]", () => {
    for (const [disc, n] of [[{}, 0], [{ pot: "basic" }, 0], [{ ani: "basic" }, 1]] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: disc, blood: 4, sect: "anarch" });
      seatOf(state, "Alice").hand.push({ id: "bb", name: "Break the Bonds" });
      const e = new VtesEngine(state, testRegistry);
      expect(ids(e).filter((o) => o.startsWith("play:Break the Bonds")).length).toBe(n);
    }
  });
});
