/** Simple actions with one bespoke clause (wave 26). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, actor: Partial<MinionState>, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 4, ...actor });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
type T = ReturnType<typeof start>;

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t.engine).filter((i) => i.startsWith("play:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function resolve(t: T, id: string) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}

const pool = (t: T, i: number) => t.state.seats[i]!.pool;

describe("Cat Burglary", () => {
  it("ignores bleed above 1 and needs Celerity", () => {
    expect(plays(start("Cat Burglary", {}))).toEqual([]);
    const t = start("Cat Burglary", { disciplines: { cel: "basic" }, bleedAmount: 3 });
    const before = pool(t, 1);
    resolve(t, plays(t)[0]!);
    expect(pool(t, 1)).toBe(before - 1);
  });

  it("superior may bleed another Methuselah", () => {
    const t = start("Cat Burglary", { disciplines: { cel: "superior" } });
    expect(plays(t).some((i) => i.includes(":superior:") && i.includes("Carol"))).toBe(true);
  });
});

describe("Enforcer", () => {
  it("gives the acting Osebo +1 strength", () => {
    expect(plays(start("Enforcer", { clan: "Brujah" }))).toEqual([]);
    const t = start("Enforcer", { clan: "Osebo" });
    resolve(t, plays(t)[0]!);
    expect(find(t.state, "V1").attached.find((p) => p.card.name === "Enforcer")?.statics.strength).toBe(1);
  });
});

describe("Engling Fury", () => {
  const run = (disc: Record<string, "basic" | "superior">, level: string) => {
    const t = start("Engling Fury", { disciplines: disc });
    resolve(t, plays(t).find((i) => i.includes(`:${level}:`))!);
    return find(t.state, "V1");
  };

  it("[for] only feeds", () => {
    const v = run({ for: "basic" }, "basic");
    expect([v.blood, v.locked]).toEqual([6, true]);
  });

  it("[SPI] feeds and unlocks", () => {
    const v = run({ spi: "superior" }, "superior");
    expect([v.blood, v.locked]).toEqual([6, false]);
  });
});

describe("Force of Will", () => {
  it("is only for a locked vampire", () => {
    expect(plays(start("Force of Will", { disciplines: { for: "basic" } }))).toEqual([]);
  });

  it("bleeds at +1 and burns the actor with 2 aggravated", () => {
    const t = start("Force of Will", { disciplines: { for: "basic" }, locked: true });
    const before = pool(t, 1);
    resolve(t, plays(t)[0]!);
    expect(pool(t, 1)).toBe(before - 2);
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });

  it("still burns the actor when blocked", () => {
    const t = start("Force of Will", { disciplines: { for: "superior" }, locked: true });
    runTrace(t.engine, [["Alice", plays(t).find((i) => i.includes(":superior:"))!]]);
    for (let i = 0; i < 12 && !ids(t.engine).includes("block:M"); i++) passive(t);
    const before = pool(t, 1);
    runTrace(t.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) passive(t);
    expect(pool(t, 1)).toBe(before);
    // 1 aggravated damage wounds the vampire into torpor.
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });
});

describe("Concert Tour", () => {
  it("is burned in the unlock phase to fill the vampire", () => {
    const t = start("Concert Tour", { clan: "Daughter of Cacophony" });
    resolve(t, plays(t)[0]!);
    const turn = t.state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Alice", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const next = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    let fill: string | undefined;
    for (let i = 0; i < 20 && !fill; i++) {
      fill = ids(next.engine).find((x) => x.endsWith(":fill"));
      if (!fill) passive(next);
    }
    runTrace(next.engine, [["Alice", fill!]]);
    expect(find(t.state, "V1").blood).toBe(9);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Concert Tour")).toBe(false);
  });
});

describe("Edged Illusion", () => {
  it("locks and damages one minion", () => {
    const t = start("Edged Illusion", { disciplines: { chi: "basic" } }, (s) => void (find(s, "M").blood = 3));
    resolve(t, plays(t).find((i) => i.includes(":M:"))!);
    expect([find(t.state, "M").locked, find(t.state, "M").blood]).toEqual([true, 2]);
  });

  it("superior damages every ready minion of one Methuselah only", () => {
    const t = start("Edged Illusion", { disciplines: { chi: "superior" } }, (s) => {
      find(s, "M").blood = 3;
      find(s, "W").blood = 3;
      find(s, "N").blood = 3;
    });
    resolve(t, plays(t).find((i) => i.includes(":superior:") && i.includes("Bob"))!);
    expect([find(t.state, "M").blood, find(t.state, "W").blood, find(t.state, "N").blood]).toEqual([2, 2, 3]);
  });
});
