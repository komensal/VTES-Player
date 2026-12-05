/** Combat cards that restrict or tax the opposing minion (wave 72). */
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
  const d = { vic: "superior", qui: "superior", cel: "superior", flight: "basic" } as const;
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ...d } });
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
/** Passes until `seat` is asked for a strike, and returns what is offered. */
function strikeMenu(t: T, seat: string): string[] {
  for (let i = 0; i < 80; i++) {
    const dp = t.engine.decision()!;
    if (dp.seat === seat && ids(t).some((o) => o.startsWith("strike:"))) return ids(t);
    passive(t);
  }
  throw new Error("no strike menu");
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

describe("Skin Trap", () => {
  it("[vic] takes the foe's dodge away", () => {
    const t = combat(["Skin Trap"], ["Stutter-Step"]);
    take(t, "Alice", "play:Skin Trap:basic");
    expect(offered(t, "play:Stutter-Step")).toBe(false);
  });
  it("[VIC] the foe may burn 1 blood to strike", () => {
    const t = combat(["Skin Trap"]);
    take(t, "Alice", "play:Skin Trap:superior");
    take(t, "Bob", "strikeUnlessBurn:burn");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(4); // 6 - 1 cost - 1 damage
  });
  it("[VIC] refusing means no strike", () => {
    const t = combat(["Skin Trap"]);
    take(t, "Alice", "play:Skin Trap:superior");
    take(t, "Bob", "strikeUnlessBurn:refuse");
    end(t);
    expect(find(t.state, "V1").blood).toBe(5);
  });
});

describe("Wave of Lethargy", () => {
  it("[qui] makes a maneuver card cost the foe a blood", () => {
    const t = combat(["Wave of Lethargy", "Pursuit"], ["Swoop"]);
    take(t, "Alice", "play:Wave of Lethargy:basic");
    take(t, "Alice", "play:Pursuit:basic:V1");
    take(t, "Bob", "play:Swoop");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(3);
  });
  it("without it, the same card is free", () => {
    const t = combat(["Pursuit"], ["Swoop"]);
    take(t, "Alice", "play:Pursuit:basic:V1");
    take(t, "Bob", "play:Swoop");
    end(t);
    expect(find(t.state, "W").blood).toBe(5);
    expect(find(t.state, "V1").blood).toBe(4);
  });
});

describe("Dam the Heart's River", () => {
  it("[qui] the foe takes one more damage", () => {
    const t = combat(["Dam the Heart's River"]);
    take(t, "Alice", "play:Dam the Heart's River:basic");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(5);
  });
  it("[QUI] each strike costs the foe a blood, and may be declined", () => {
    const t = combat(["Dam the Heart's River"]);
    take(t, "Alice", "play:Dam the Heart's River:superior");
    expect(strikeMenu(t, "Alice")).not.toContain("strike:decline");
    take(t, "Alice", "strike:hand");
    expect(strikeMenu(t, "Bob")).toContain("strike:decline");
    take(t, "Bob", "strike:hand");
    end(t);
    expect(find(t.state, "W").blood).toBe(3); // 1 tax + 2 damage
  });
  it("[QUI] declining costs nothing and deals nothing", () => {
    const t = combat(["Dam the Heart's River"]);
    take(t, "Alice", "play:Dam the Heart's River:superior");
    take(t, "Bob", "strike:decline");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("Swoop", () => {
  it("adds strength to the initial strike", () => {
    const t = combat(["Swoop"], ["Pursuit"]);
    take(t, "Bob", "play:Pursuit:basic:W");
    take(t, "Alice", "play:Swoop");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
});

describe("Stutter-Step", () => {
  it("[CEL] strikes by hand and dodges", () => {
    const t = combat(["Stutter-Step"]);
    take(t, "Alice", "play:Stutter-Step:superior");
    end(t);
    expect(find(t.state, "W").blood).toBe(5);
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("Shoulder Drop", () => {
  it("follows a hand strike's damage with one more", () => {
    const t = combat(["Shoulder Drop"]);
    take(t, "Alice", "play:Shoulder Drop");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("is not offered when the foe dodged", () => {
    const t = combat(["Shoulder Drop"], ["Stutter-Step"]);
    take(t, "Bob", "play:Stutter-Step:basic");
    expect(offered(t, "play:Shoulder Drop")).toBe(false);
  });
});
