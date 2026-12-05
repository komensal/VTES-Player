/** Support allies rewritten to their printed text (wave 22). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function addAlly(state: GameState, seat: SeatId, name: string, id: string): MinionState {
  const stats = testRegistry[name]!.allyEntry!("basic");
  const m = makeAlly(id, seat, stats.life, { name, strength: stats.strength, bleedAmount: stats.bleed });
  m.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === seat)!.minions.push(m);
  return m;
}

const combat = (state: GameState) => state.frames.find((f): f is CombatFrame => f.kind === "combat");
const action = (state: GameState) => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action");
  return f;
};
const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function passive(engine: VtesEngine) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
}

function start(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Pass until the option shows up, while the action is still open. */
function seek(t: ReturnType<typeof start>, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(t.engine).some((x) => x.startsWith(prefix))) return true;
    if (!t.state.frames.some((f) => f.kind === "action" || f.kind === "combat")) return false;
    passive(t.engine);
  }
  return false;
}

function take(t: ReturnType<typeof start>, id: string) {
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
}

const toBlock = (t: ReturnType<typeof start>, actionId: string, blocker: string) =>
  runTrace(t.engine, [["Alice", actionId], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", `block:${blocker}`]]);

const stealthy = (s: GameState) =>
  find(s, "V1").attached.push({ card: { id: "st", name: "st" }, locked: false, usedThisPhase: false, statics: { stealth: 2 }, tags: [] });

describe("Leonardo, Mortician", () => {
  it("can feed any ready vampire, whoever controls it", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Leonardo, Mortician", "x");
      find(s, "M").blood = 1;
      find(s, "V1").blood = 1;
    });
    const acts = ids(t.engine).filter((i) => i.startsWith("act:Leonardo, Mortician:"));
    expect(acts.some((i) => i.includes("blood:M"))).toBe(true);
    expect(acts.some((i) => i.includes("blood:V1"))).toBe(true);
    expect(acts.some((i) => i.includes("blood:x"))).toBe(false);
  });
});

describe("Mylan Horseed", () => {
  it("unlocks only a large non-Camarilla vampire", () => {
    const run = (sect: "camarilla" | "sabbat", capacity: number) => {
      const t = start((s) => {
        addAlly(s, "Alice", "Mylan Horseed", "x");
        Object.assign(find(s, "V1"), { sect, capacity, locked: true });
      });
      return ids(t.engine).some((i) => i.startsWith("act:Mylan Horseed:"));
    };
    expect(run("sabbat", 8)).toBe(true);
    expect(run("camarilla", 8)).toBe(false);
    expect(run("sabbat", 7)).toBe(false);
  });

  it("cannot block a vampire", () => {
    const t = start((s) => void addAlly(s, "Bob", "Mylan Horseed", "x"));
    runTrace(t.engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    expect(ids(t.engine)).toContain("block:M");
    expect(ids(t.engine)).not.toContain("block:x");
  });

  it("dodges once each combat", () => {
    const t = start((s) => void addAlly(s, "Alice", "Mylan Horseed", "x"));
    toBlock(t, "bleed:x", "M");
    expect(seek(t, "ability:Mylan Horseed:x:dodge")).toBe(true);
    take(t, "ability:Mylan Horseed:x:dodge");
    expect(combat(t.state)!.strikes.acting?.dodge).toBe(true);
  });
});

describe("intercept-giving allies", () => {
  const offered = (name: string, clan: string, actionId: string) => {
    const t = start((s) => {
      addAlly(s, "Bob", name, "x");
      find(s, "M").clan = clan;
      stealthy(s);
    });
    toBlock(t, actionId, "M");
    const option = `ability:${name}:x:intercept`;
    for (let i = 0; i < 4 && !ids(t.engine).includes(option); i++) passive(t.engine);
    return { t, found: ids(t.engine).includes(option) };
  };

  it("Ponticulus locks to help a Tremere only", () => {
    const { t, found } = offered("Ponticulus", "Tremere", "bleed:V1");
    expect(found).toBe(true);
    take(t, "ability:Ponticulus:x:intercept");
    expect(find(t.state, "x").locked).toBe(true);
    expect(currentIntercept(t.state, action(t.state).actionId, "M")).toBe(1);
    expect(offered("Ponticulus", "Brujah", "bleed:V1").found).toBe(false);
  });

  it("Ponticulus intercepts actions at its controller and shrugs off normal damage", () => {
    const t = start((s) => void addAlly(s, "Bob", "Ponticulus", "x"));
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(currentIntercept(t.state, action(t.state).actionId, "x")).toBe(1);
    t.engine.applyEnvironmentalDamage("x", 3, false);
    expect(find(t.state, "x").blood).toBe(1);
  });

  it("Political Antagonist does nothing outside a political action", () => {
    expect(offered("Political Antagonist", "Ventrue antitribu", "bleed:V1").found).toBe(false);
  });
});

describe("Survivalist", () => {
  const found = (clan: string) => {
    const t = start((s) => {
      addAlly(s, "Alice", "Survivalist", "x");
      find(s, "V1").clan = clan;
    });
    toBlock(t, "bleed:V1", "M");
    return { t, ok: seek(t, "ability:Survivalist:x:maneuver:V1") };
  };

  it("locks to give its controller's Brujah antitribu a maneuver", () => {
    const { t, ok } = found("Brujah antitribu");
    expect(ok).toBe(true);
    take(t, "ability:Survivalist:x:maneuver:V1");
    expect(find(t.state, "x").locked).toBe(true);
    expect(seek(t, "maneuver:credit")).toBe(true);
  });

  it("does nothing for another clan", () => {
    expect(found("Brujah").ok).toBe(false);
  });
});

describe("Neighborhood Watch Commander", () => {
  it("punishes an unsuccessful action once", () => {
    const t = start((s) => {
      addAlly(s, "Carol", "Neighborhood Watch Commander", "a");
      addAlly(s, "Carol", "Neighborhood Watch Commander", "b");
    });
    toBlock(t, "bleed:V1", "M");
    expect(seek(t, "ability:Neighborhood Watch Commander:a:punish")).toBe(true);
    const before = t.state.eventLog.length;
    take(t, "ability:Neighborhood Watch Commander:a:punish");
    expect(t.state.eventLog.slice(before).some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
    expect(seek(t, "ability:Neighborhood Watch Commander:b:punish", 6)).toBe(false);
  });

  it("does not punish a successful bleed", () => {
    const t = start((s) => void addAlly(s, "Carol", "Neighborhood Watch Commander", "a"));
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(seek(t, "ability:Neighborhood Watch Commander:a:punish")).toBe(false);
  });
});

describe("Arms Dealer", () => {
  it("offers its weapon search as an action", () => {
    const t = start((s) => void addAlly(s, "Alice", "Arms Dealer", "x"));
    expect(ids(t.engine).some((i) => i.startsWith("act:Arms Dealer:"))).toBe(true);
  });
});
