/** Cards put on any minion, and Canopic Jar (wave 83). */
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
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function board(hand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "laibon", disciplines: { ser: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);
const playOn = (t: T, name: string, target: string, level = "") =>
  take(t, (o) => o.startsWith(`play:${name}:${level}`) && (target === "V1" ? !o.includes("on=") : o.includes(`:on=${target}:`)));
/** Hands the turn to Bob with both vampires ready. */
function bobTurn(t: T) {
  Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
  for (const id of ["V1", "W"]) find(t.state, id).locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
}

describe("Bloodstone", () => {
  const huntBlocked = (stone: boolean) => {
    const t = board(stone ? ["Bloodstone"] : []);
    if (stone) {
      playOn(t, "Bloodstone", "W");
      settle(t);
      expect(has(t, "W", "Bloodstone")).toBe(true);
    }
    find(t.state, "W").blood = 4;
    bobTurn(t);
    take(t, (o) => o === "hunt:W");
    const block = until(t, (o) => o === "block:V1", 20);
    expect(block).toBeDefined();
    take(t, (o) => o === "block:V1");
    return until(t, (o) => o === "strike:hand", 20) !== undefined;
  };
  it("lets the vampire who placed it intercept its bearer", () => {
    expect(huntBlocked(true)).toBe(true);
    expect(huntBlocked(false)).toBe(false);
  });
});

describe("Ilomba", () => {
  const employed = () => {
    const t = board(["Ilomba"]);
    playOn(t, "Ilomba", "V1");
    settle(t);
    return t;
  };
  const card = (t: T) => find(t.state, "V1").attached.find((p) => p.card.name === "Ilomba")!;
  it("has its bearer pay every life it would lose, and survives being burned", () => {
    const t = employed();
    t.engine.burnRetainerLife(card(t).card.id, 3);
    expect(find(t.state, "V1").blood).toBe(3);
    expect(card(t).life).toBe(1);
    t.engine.burnPermanent(card(t).card.id);
    expect(find(t.state, "V1").blood).toBe(2);
    expect(has(t, "V1", "Ilomba")).toBe(true);
  });
  it("burns a bearer who cannot pay", () => {
    const t = employed();
    t.engine.burnRetainerLife(card(t).card.id, 7);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
  });
  it("may go on another Methuselah's minion, one per minion", () => {
    const t = board(["Ilomba"]);
    t.engine.putPermanentInPlay({ card: { id: "il0", name: "Ilomba" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["retainer"] });
    expect(ids(t).some((o) => o.startsWith("play:Ilomba") && o.includes("on=W"))).toBe(false);
    expect(ids(t).some((o) => o.startsWith("play:Ilomba"))).toBe(true);
  });
});

describe("Swarm", () => {
  it("lands on the chosen minion when unblocked", () => {
    const t = board(["Swarm"]);
    playOn(t, "Swarm", "W");
    settle(t);
    expect(has(t, "W", "Swarm")).toBe(true);
  });
  it("lands on the acting minion when blocked", () => {
    const t = board(["Swarm"]);
    playOn(t, "Swarm", "W");
    for (let i = 0; i < 20 && !ids(t).includes("block:W"); i++) passive(t);
    take(t, (o) => o === "block:W");
    // +1 stealth beats 0 intercept: give the blocker the edge.
    find(t.state, "W").attached.push({ card: { id: "sb", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
    settle(t);
    expect(has(t, "V1", "Swarm")).toBe(true);
    expect(has(t, "W", "Swarm")).toBe(false);
  });
  it("steals blood while it has 1 life, then burns the extra life", () => {
    const t = board(["Swarm"]);
    playOn(t, "Swarm", "V1");
    settle(t);
    const swarm = () => find(t.state, "V1").attached.find((p) => p.card.name === "Swarm")!;
    const nextUnlock = () => {
      Object.assign(t.state.frames[0]!, { seat: "Carol", phase: "discard", unlockDone: true });
      t.engine = new VtesEngine(t.state, testRegistry);
      for (let i = 0; i < 40; i++) {
        const turn = t.state.frames[0] as unknown as { seat: string; phase: string };
        if (turn.seat === "Alice" && turn.phase === "minion") return;
        passive(t);
      }
      throw new Error("no unlock");
    };
    const blood = find(t.state, "V1").blood;
    nextUnlock();
    expect(swarm().life).toBe(2);
    expect(find(t.state, "V1").blood).toBe(blood - 1);
    nextUnlock();
    expect(swarm().life).toBe(1);
    expect(find(t.state, "V1").blood).toBe(blood - 1);
  });
});

describe("Canopic Jar", () => {
  const jarred = (level: "basic" | "superior") => {
    const t = board(["Canopic Jar"]);
    playOn(t, "Canopic Jar", "V1", level);
    take(t, (o) => o.endsWith(":watch:W"));
    settle(t);
    find(t.state, "W").blood = 4;
    bobTurn(t);
    take(t, (o) => o === "hunt:W");
    take(t, (o) => o === "block:V1");
    take(t, (o) => o.startsWith("ability:Canopic Jar") && o.endsWith(":jar"));
    settle(t);
    return t;
  };
  it("blocks the watched minion without combat and leaves the bearer unlocked", () => {
    const t = jarred("basic");
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V1").blood).toBe(6);
    expect(find(t.state, "W").blood).toBe(4);
    expect(has(t, "V1", "Canopic Jar")).toBe(false);
  });
  it("also costs the watched minion 1 blood at superior", () => {
    expect(find(jarred("superior").state, "W").blood).toBe(3);
  });
});
