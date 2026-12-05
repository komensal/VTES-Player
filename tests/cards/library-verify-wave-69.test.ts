/** Action modifier / combat dual cards (wave 69). */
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
const mine = (t: T, card: string) => ids(t).filter((i) => i.startsWith(`play:${card}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function table(card: string, action = "bleed:V1", setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: card }];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 5,
    disciplines: { dem: "superior", ser: "superior", chi: "superior", vic: "superior", spi: "superior", cel: "superior", nec: "superior", myt: "superior", obt: "superior" },
  });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  return t;
}

/** Walks the whole action, W blocking; returns every option Alice saw, by window. */
function seen(card: string, setup?: (s: GameState) => void): Map<string, Set<string>> {
  const t = table(card, "bleed:V1", setup);
  const out = new Map<string, Set<string>>();
  let blocked = false;
  for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
    const dp = t.engine.decision()!;
    if (dp.seat === "Alice") {
      for (const o of mine(t, card)) (out.get(dp.window) ?? out.set(dp.window, new Set()).get(dp.window)!).add(o);
    }
    if (!blocked && ids(t).includes("block:W")) {
      blocked = true;
      runTrace(t.engine, [["Bob", "block:W"]]);
    } else passive(t);
  }
  return out;
}
const flat = (m: Map<string, Set<string>>) => [...m.values()].flatMap((s) => [...s]);
const has = (m: Map<string, Set<string>>, window: RegExp, part: string) =>
  [...m].some(([w, s]) => window.test(w) && [...s].some((o) => o.includes(part)));

describe("modifier / combat duals", () => {
  it("Deny: inferior presses, superior hides", () => {
    const s = seen("Deny");
    expect(has(s, /^action/, ":superior:")).toBe(true);
    expect(has(s, /^action/, ":basic:")).toBe(false);
    expect(has(s, /^combat.*press/i, ":basic:")).toBe(true);
  });
  it("Form of the Serpent maneuvers only at superior", () => {
    const s = seen("Form of the Serpent");
    expect(has(s, /^action/, ":basic:")).toBe(true);
    expect(has(s, /^combat.*range/i, ":superior:")).toBe(true);
    expect(has(s, /^combat/, ":basic:")).toBe(false);
  });
  for (const card of ["Occlusion", "Plasmic Form"]) {
    it(`${card} dodges as a strike`, () => {
      const s = seen(card);
      expect(has(s, /^combat.*strike/i, card === "Occlusion" ? ":basic:" : ":superior:")).toBe(true);
      expect(has(s, /^action/, card === "Occlusion" ? ":superior:" : ":basic:")).toBe(true);
    });
  }
  it("Swiftness of the Stag offers maneuver and press", () => {
    const s = seen("Swiftness of the Stag");
    expect(has(s, /range/i, "maneuver")).toBe(true);
    expect(has(s, /press/i, "press")).toBe(true);
  });
  it("Eyes of the Serpent [SER] needs an ally opponent", () => {
    const s = seen("Eyes of the Serpent");
    expect(flat(s).some((o) => o.includes(":superior:"))).toBe(false);
    const a = seen("Eyes of the Serpent", (st) => { find(st, "W").kind = "ally"; });
    expect(has(a, /^combat.*strike/i, ":superior:")).toBe(true);
  });
  it("Breath of Thanatos: stealth only for wraith recruitment, strike at superior", () => {
    const s = seen("Breath of Thanatos");
    expect(flat(s).some((o) => o.includes(":basic:"))).toBe(false);
    expect(has(s, /^combat.*strike/i, ":superior:")).toBe(true);
  });
  it("Mirror Image [CHI] ends combat", () => {
    expect(has(seen("Mirror Image"), /^combat.*strike/i, ":superior:")).toBe(true);
  });
  it("Fae Contortion maneuvers with Mytherceria", () => {
    const s = seen("Fae Contortion");
    expect(has(s, /range/i, "myt")).toBe(true);
    expect(has(s, /^action/, ":superior:")).toBe(true);
  });
});
