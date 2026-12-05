/** Combat strikes that leave a card behind or strip one (wave 73). */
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
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function combat(alice: string[], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const d = { qui: "superior", nec: "superior", val: "superior", cel: "superior" } as const;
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
/** Play out the combat (and the action it came from). */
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

describe("Scorpion's Touch", () => {
  it("hits by hand and stays on the foe, weakening them", () => {
    const t = combat(["Scorpion's Touch"]);
    take(t, "Alice", "play:Scorpion's Touch:basic");
    end(t);
    expect(has(t, "W", "Scorpion's Touch")).toBe(true);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Mercy for Seth", () => {
  it("[nec] attaches without damage", () => {
    const t = combat(["Mercy for Seth"]);
    take(t, "Alice", "play:Mercy for Seth:basic");
    end(t);
    expect(has(t, "W", "Mercy for Seth")).toBe(true);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("[NEC] also deals 1 damage", () => {
    const t = combat(["Mercy for Seth"]);
    take(t, "Alice", "play:Mercy for Seth:superior");
    end(t);
    expect(has(t, "W", "Mercy for Seth")).toBe(true);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Weakness", () => {
  it("is not offered against a vampire with no Discipline card", () => {
    expect(offered(combat(["Weakness"]), "play:Weakness")).toBe(false);
  });
  it("[QUI] burns the Discipline card and deals damage", () => {
    const t = combat(["Weakness"], (s) => {
      find(s, "W").attached.push({
        card: { id: "disc", name: "Potence" }, tags: ["discipline"], statics: {}, locked: false, counters: 0, controller: "Bob",
      } as never);
    });
    take(t, "Alice", "play:Weakness:superior");
    end(t);
    expect(has(t, "W", "Potence")).toBe(false);
    expect(find(t.state, "W").blood).toBe(5);
  });
});

describe("Morphean Blow", () => {
  it("[val] ends combat and holds the foe until the turn ends", () => {
    const t = combat(["Morphean Blow"]);
    take(t, "Alice", "play:Morphean Blow:basic:V1:val");
    for (let i = 0; i < 60 && !has(t, "W", "Morphean Blow"); i++) passive(t);
    expect(has(t, "W", "Morphean Blow")).toBe(true);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("[cel] ends combat and leaves nothing", () => {
    const t = combat(["Morphean Blow"]);
    take(t, "Alice", "play:Morphean Blow:basic:V1:a0");
    end(t);
    expect(has(t, "W", "Morphean Blow")).toBe(false);
    expect(find(t.state, "V1").blood).toBe(5); // only the card cost
    expect(find(t.state, "W").blood).toBe(6);
  });
});
