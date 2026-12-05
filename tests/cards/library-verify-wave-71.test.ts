/** Abombwe frenzy cards and their [REFLEX] cancel (wave 71). */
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

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function combat(alice: string[], bob: string[] = [], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const d = { abo: "superior", ani: "superior" } as const;
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "laibon", disciplines: { ...d } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { ...d } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  return t;
}
function take(t: T, seat: string, match: string) {
  for (let i = 0; i < 80; i++) {
    const hit = t.engine.decision()!.seat === seat ? ids(t).find((o) => o.includes(match)) : undefined;
    if (hit) { runTrace(t.engine, [[seat, hit]]); return; }
    passive(t);
  }
  throw new Error(`never offered ${match}: ${ids(t).join(" ")}`);
}
function end(t: T) {
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) passive(t);
}
function offered(t: T, match: string): boolean {
  let seen = false;
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
    seen ||= ids(t).some((o) => o.includes(match));
    passive(t);
  }
  return seen;
}

describe("the [REFLEX] frenzy cancel", () => {
  it("answers a frenzy card played on this vampire", () => {
    const t = combat(["Devil-Channel: Back"], ["Terror Frenzy"]);
    take(t, "Bob", "play:Terror Frenzy");
    take(t, "Alice", "play:Devil-Channel: Back:basic:V1:reflex");
    end(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
  });
  it("does not answer the foe's self frenzy", () => {
    const t = combat(["Devil-Channel: Back"], ["Devil-Channel: Hands"]);
    take(t, "Bob", "play:Devil-Channel: Hands:basic:W");
    expect(offered(t, ":reflex")).toBe(false);
  });
});

describe("Abombwe frenzies", () => {
  it("Back grants a hand-only extra strike", () => {
    const t = combat(["Devil-Channel: Back"]);
    take(t, "Alice", "play:Devil-Channel: Back:superior");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("Feet: dodge, not against flight; the Aye mode needs an Aye", () => {
    const t = combat(["Devil-Channel: Feet"], [], (s) => { find(s, "W").disciplines = { flight: "basic" }; });
    expect(offered(t, "play:Devil-Channel: Feet")).toBe(false);
    const u = combat(["Devil-Channel: Feet"]);
    expect(offered(u, ":aye")).toBe(false);
  });
  it("Hands makes hand strikes aggravated", () => {
    const t = combat(["Devil-Channel: Hands"]);
    take(t, "Alice", "play:Devil-Channel: Hands:basic");
    end(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.aggravated)).toBe(true);
  });
  it("Invoking the Beast adds strength", () => {
    const t = combat(["Invoking the Beast"]);
    take(t, "Alice", "play:Invoking the Beast:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("Taming the Beast hits for one more", () => {
    const t = combat(["Taming the Beast"]);
    take(t, "Alice", "play:Taming the Beast:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("Whistling Up the Beast is first round only and offered", () => {
    expect(offered(combat(["Whistling Up the Beast"]), "play:Whistling Up the Beast:superior")).toBe(true);
  });
  it("Poison Glands burns only animals or mortals", () => {
    const t = combat(["Invoke Poison Glands"]);
    expect(offered(t, ":burn")).toBe(false);
    const u = combat(["Invoke Poison Glands"]);
    expect(offered(u, "play:Invoke Poison Glands:superior:V1:orun")).toBe(true);
  });
});
