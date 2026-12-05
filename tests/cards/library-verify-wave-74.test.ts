/** Retainers with combat and intercept abilities (wave 74). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const retainer = (t: T, name: string) => find(t.state, "V1").attached.find((p) => p.card.name === name);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function game(hand: string[]): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "laibon", disciplines: { vic: "superior", pro: "superior", ser: "superior", nec: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function employ(name: string, level: string): T {
  const t = game([name]);
  const hit = ids(t).find((o) => o.startsWith(`play:${name}:${level}:V1`));
  if (!hit) throw new Error(`not offered ${name} ${level}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", hit]]);
  for (let i = 0; i < 60 && !retainer(t, name); i++) passive(t);
  return t;
}

describe("Hatch the Viper", () => {
  it("[pro][ser] bites once for 1; the superior bites for 2", () => {
    expect(retainer(employ("Hatch the Viper", "basic"), "Hatch the Viper")?.statics.combatRoundDamage?.amount).toBe(1);
    expect(retainer(employ("Hatch the Viper", "superior"), "Hatch the Viper")?.statics.combatRoundDamage?.amount).toBe(2);
  });
  it("needs both Disciplines", () => {
    const t = game(["Hatch the Viper"]);
    find(t.state, "V1").disciplines = { pro: "superior" };
    expect(ids(t).some((o) => o.startsWith("play:Hatch the Viper"))).toBe(false);
  });
});

describe("Masquer", () => {
  it("[NEC] has 2 life, +1 intercept and shrugs off normal damage", () => {
    const p = retainer(employ("Masquer", "superior"), "Masquer");
    expect(p?.statics.intercept).toBe(1);
    expect(p?.statics.retainerImmuneNonAggravated).toBe(true);
  });
});

describe("Corpse Balloon", () => {
  it("[VIC] gives intercept during directed actions only at superior", () => {
    expect(retainer(employ("Corpse Balloon", "basic"), "Corpse Balloon")?.statics.interceptDirected).toBeUndefined();
    const p = retainer(employ("Corpse Balloon", "superior"), "Corpse Balloon");
    expect(p?.statics.interceptDirected).toBe(1);
    expect(p?.statics.directedBlockManeuver).toBe(true);
  });
});

describe("Shaman", () => {
  it("can be shuffled back for stealth while its employer is being blocked", () => {
    const t = employ("Shaman", "basic");
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) passive(t);
    find(t.state, "V1").locked = false;
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
    runTrace(t.engine, [["Bob", "block:W"]]);
    let used: string | undefined;
    for (let i = 0; i < 40 && !used; i++) {
      used = ids(t).find((o) => o.endsWith(":shufflestealth"));
      if (!used) passive(t);
    }
    expect(used).toBeDefined();
    runTrace(t.engine, [["Alice", used!]]);
    expect(retainer(t, "Shaman")).toBeUndefined();
    expect(t.state.seats[0]!.library.some((c) => c.name === "Shaman")).toBe(true);
  });
});
