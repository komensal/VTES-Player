/** Reactions that cancel the actor's cards as they are played (wave 62). */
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
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const cancels = (t: T) => plays(t).filter((i) => i.endsWith(":r"));
const canceled = (t: T) => t.state.eventLog.flatMap((e) => (e.type === "CardCanceled" ? [e.cardId] : []));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}

function table(reaction: string, mine: string, setup: (s: GameState) => void, action: string): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: mine }];
  state.seats[1]!.hand = [{ id: "r", name: reaction }];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 6, blood: 5, disciplines: { pre: "basic", dom: "basic", obf: "basic" } });
  for (const id of ["W", "M"]) Object.assign(find(state, id), { capacity: 9, blood: 5, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action === "call" ? plays(t).find((i) => i.endsWith(":a"))! : action]]);
  return t;
}
const alicePlays = (t: T) => {
  until(t, (x) => x.engine.decision()?.seat === "Alice" && plays(x).some((i) => i.endsWith(":a")));
  runTrace(t.engine, [["Alice", plays(t).find((i) => i.endsWith(":a"))!]]);
};
/** Walk the as-played window to Bob and report what Bob may cancel with. */
function bobWindow(t: T): string[] {
  for (let i = 0; i < 10; i++) {
    if (!t.state.frames.some((f) => f.kind === "cardPlay")) return [];
    if (t.engine.decision()?.seat === "Bob") return cancels(t);
    passive(t);
  }
  return [];
}

describe("Iron Heart", () => {
  const heart = (level: string) => (s: GameState) => { find(s, "W").disciplines = { pot: level as "basic", pre: level as "basic" }; };
  it("cancels a Presence modifier, and Dominate only at superior", () => {
    for (const [level, modifier, offered] of [["basic", "Aire of Elation", 1], ["basic", "Conditioning", 0], ["superior", "Conditioning", 1]] as const) {
      const t = table("Iron Heart", modifier, heart(level), "bleed:V1");
      alicePlays(t);
      const mine = bobWindow(t);
      expect(mine.length).toBe(offered);
      if (offered === 0) continue;
      runTrace(t.engine, [["Bob", mine.find((i) => i.includes(`:${level}:`))!]]);
      const pool = t.state.seats[1]!.pool;
      until(t, (x) => x.state.frames.length === 1);
      expect(canceled(t)).toEqual(["a"]);
      expect(t.state.seats[1]!.pool).toBe(pool - 1);
    }
  });
});

describe("Pseudo-Blindness", () => {
  it("is for the blocker alone", () => {
    for (const who of ["W", "M"]) {
      const t = table("Pseudo-Blindness", "Lost in Crowds", (s) => { find(s, who).disciplines = { chi: "superior" }; }, "bleed:V1");
      until(t, (x) => ids(x).includes("block:W"));
      runTrace(t.engine, [["Bob", "block:W"]]);
      alicePlays(t);
      const mine = bobWindow(t);
      expect(mine.length > 0).toBe(who === "W");
      if (who !== "W") continue;
      runTrace(t.engine, [["Bob", mine.find((i) => i.includes(":superior:"))!]]);
      until(t, (x) => x.state.frames.some((f) => f.kind === "combat"));
      const cf = t.state.frames.find((f) => f.kind === "combat") as { barredDisciplines?: unknown };
      expect(cf.barredDisciplines).toEqual({ minion: "V1", disciplines: ["chi", "obf"] });
    }
  });
});

describe("Scry the Hearthstone", () => {
  it("[VIS] cancels an Obfuscate modifier aimed past you, but not other actions", () => {
    for (const [action, offered] of [["bleed:V1", true], ["hunt:V1", false]] as const) {
      const t = table("Scry the Hearthstone", "Lost in Crowds", (s) => { find(s, "W").disciplines = { vis: "superior" }; }, action);
      until(t, (x) => ids(x).includes("block:W"));
      runTrace(t.engine, [["Bob", "block:W"]]);
      if (action === "bleed:V1") {
        // Stealth is only needed once intercept matches it, which a bleed does from the start.
        alicePlays(t);
        const mine = bobWindow(t);
        expect(mine.some((i) => i.includes(":superior:"))).toBe(offered);
        runTrace(t.engine, [["Bob", mine.find((i) => i.includes(":superior:"))!]]);
        until(t, (x) => x.state.frames.length === 1 || x.state.frames.some((f) => f.kind === "combat"));
        expect(canceled(t)).toEqual(["a"]);
      }
    }
  });
});

describe("Ophidian Gaze", () => {
  const gaze = (s: GameState) => { find(s, "W").disciplines = { pre: "superior", ser: "superior" }; };
  it("cancels a polling modifier of a political action", () => {
    const t = table("Ophidian Gaze", "Kine Resources Contested", (s) => {
      gaze(s);
      s.seats[0]!.hand.push({ id: "b", name: "Bewitching Oration" });
    }, "call");
    until(t, (x) => x.engine.decision()?.seat === "Alice" && plays(x).some((i) => i.endsWith(":b")));
    runTrace(t.engine, [["Alice", plays(t).find((i) => i.endsWith(":b"))!]]);
    const mine = bobWindow(t);
    expect(mine.length).toBe(1);
    runTrace(t.engine, [["Bob", mine[0]!]]);
    until(t, (x) => canceled(x).includes("b"));
  });
});
