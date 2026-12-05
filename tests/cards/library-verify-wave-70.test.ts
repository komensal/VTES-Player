/** Combat cards (wave 70). */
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

/** V1 bleeds, W blocks; V1 and W fight. */
function combat(alice: string[], bob: string[] = [], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const d = { dem: "superior", flight: "superior", thn: "superior", vis: "superior", tha: "superior", myt: "superior", obt: "superior" } as const;
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ...d } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { ...d } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  return t;
}
/** Passes until `seat` is offered an option containing `match`, then takes it. */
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

describe("Pounce", () => {
  it("hits for strength +2 and silences the foe's additional strikes", () => {
    const t = combat(["Pounce"]);
    take(t, "Alice", "play:Pounce");
    end(t);
    expect(find(t.state, "W").blood).toBeLessThanOrEqual(3);
  });
  it("hurts the striker when dodged", () => {
    const t = combat(["Pounce"], ["Rockheart"]);
    take(t, "Alice", "play:Pounce");
    take(t, "Bob", "play:Rockheart:basic:W:b0");
    end(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "W").blood).toBe(6);
  });
});

describe("Personal Scourge", () => {
  it("[dem] does one damage at close range", () => {
    const t = combat(["Personal Scourge"]);
    take(t, "Alice", "play:Personal Scourge:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Groaning Corpse", () => {
  it("deals damage in resolution, even against a dodge", () => {
    const t = combat(["Groaning Corpse"], ["Rockheart"]);
    take(t, "Alice", "play:Groaning Corpse:superior");
    take(t, "Bob", "play:Rockheart:basic:W:b0");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(6);
  });
  it("costs one more for each one already played", () => {
    const t = combat(["Groaning Corpse"], ["Groaning Corpse"]);
    take(t, "Alice", "play:Groaning Corpse:basic");
    take(t, "Bob", "play:Groaning Corpse:basic");
    end(t);
    const burned = t.state.eventLog.filter((e) => e.type === "BloodBurned" && e.minion === "W");
    expect(burned.length).toBeGreaterThan(0);
    expect(find(t.state, "V1").blood).toBeLessThan(6);
    expect(find(t.state, "W").blood).toBeLessThan(find(t.state, "V1").blood);
  });
});

describe("Rockheart", () => {
  it("[vis] halves strike damage rounding the prevention up", () => {
    const t = combat([], ["Rockheart"], (s) => { find(s, "V1").strength = 3; });
    take(t, "Bob", "play:Rockheart:basic:W:vis");
    end(t);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Darkling Trickery", () => {
  it("[MYT] needs a ranged weapon strike", () => {
    expect(offered(combat(["Darkling Trickery"]), "Darkling Trickery:superior")).toBe(false);
  });
  it("[obt] presses only to end", () => {
    const t = combat(["Darkling Trickery"]);
    expect(offered(t, "Darkling Trickery:basic:V1:maneuver")).toBe(true);
  });
});

describe("Righteous Aura", () => {
  it("attaches only after the foe falls", () => {
    const t = combat(["Righteous Aura"], [], (s) => {
      find(s, "V1").clan = "Salubri antitribu";
      find(s, "W").blood = 0;
    });
    take(t, "Alice", "play:Righteous Aura");
    end(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Righteous Aura")).toBe(true);
  });
  it("is not offered while both are ready", () => {
    const t = combat(["Righteous Aura"], [], (s) => { find(s, "V1").clan = "Salubri antitribu"; });
    expect(offered(t, "play:Righteous Aura")).toBe(false);
  });
});
