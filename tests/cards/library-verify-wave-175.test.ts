/** Wave 175 — Blackmail and Edged Illusion: lock really locks, target gates. */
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
  Object.assign(find(state, "V1"), { capacity: 9, blood: 6, ...actor });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = ReturnType<typeof start>;
const plays = (t: T) => (t.engine.decision()?.options.map((o) => o.id) ?? []).filter((i) => i.startsWith("play:"));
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
const targets = (t: T, level: string) => plays(t).filter((i) => i.includes(`:${level}:`));

describe("Blackmail (wave 175)", () => {
  it("basic locks the chosen ready vampire and leaves no card on it", () => {
    const t = start("Blackmail", { disciplines: { obf: "basic" } });
    resolve(t, targets(t, "basic").find((i) => i.includes(":M:"))!);
    expect(find(t.state, "M").locked).toBe(true);
    expect(find(t.state, "M").attached.some((p) => p.card.name === "Blackmail")).toBe(false);
  });

  it("basic is not offered on a torpid vampire (not ready)", () => {
    const t = start("Blackmail", { disciplines: { obf: "basic" } }, (s) => void (find(s, "W").inTorpor = true));
    const offered = targets(t, "basic");
    expect(offered.some((i) => i.includes(":W:"))).toBe(false);
    expect(offered.some((i) => i.includes(":M:"))).toBe(true);
  });

  it("basic offers a LOCKED ready vampire and succeeds with no further lock effect", () => {
    const t = start("Blackmail", { disciplines: { obf: "basic" } }, (s) => void (find(s, "M").locked = true));
    const target = targets(t, "basic").find((i) => i.includes(":M:"));
    expect(target).toBeDefined();
    resolve(t, target!);
    expect(find(t.state, "M").locked).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "MinionLocked" && e.minion === "M")).toBe(false);
  });

  it("superior does not lock the bearer", () => {
    const t = start("Blackmail", { disciplines: { obf: "superior" } });
    resolve(t, targets(t, "superior").find((i) => i.includes(":M:"))!);
    expect(find(t.state, "M").locked).toBe(false);
  });
});

describe("Edged Illusion (wave 175)", () => {
  it("basic offers only ready minions: a torpid one is out, a locked one still takes the damage", () => {
    const t = start("Edged Illusion", { disciplines: { chi: "basic" } }, (s) => {
      find(s, "M").locked = true;
      find(s, "M").blood = 3;
      find(s, "W").inTorpor = true;
    });
    const offered = targets(t, "basic");
    expect(offered.some((i) => i.includes(":W:"))).toBe(false);
    const m = offered.find((i) => i.includes(":M:"));
    expect(m).toBeDefined();
    resolve(t, m!);
    expect([find(t.state, "M").locked, find(t.state, "M").blood]).toEqual([true, 2]);
  });

  it("superior leaves a torpid minion of the chosen Methuselah undamaged", () => {
    const t = start("Edged Illusion", { disciplines: { chi: "superior" } }, (s) => {
      find(s, "M").blood = 3;
      find(s, "W").blood = 3;
      find(s, "W").inTorpor = true;
    });
    resolve(t, targets(t, "superior").find((i) => i.includes("Bob"))!);
    expect(find(t.state, "M").blood).toBe(2);
    expect(find(t.state, "W").blood).toBe(3);
  });
});

describe("Edged Illusion superior vs untargetable minions [RTR 20080808]", () => {
  it("a Secure-Haven'd minion takes nothing, its siblings still do", () => {
    const t = start("Edged Illusion", { disciplines: { chi: "superior" } }, (s) => {
      find(s, "M").blood = 3;
      find(s, "W").blood = 3;
      find(s, "M").attached.push({ card: { id: "haven", name: "Secure Haven" }, locked: false, usedThisPhase: false,
        tags: ["Secure Haven"], statics: { untargetableByOthers: true } });
    });
    resolve(t, targets(t, "superior").find((i) => i.includes("Bob"))!);
    expect(find(t.state, "M").blood).toBe(3);
    expect(find(t.state, "W").blood).toBe(2);
  });
});
