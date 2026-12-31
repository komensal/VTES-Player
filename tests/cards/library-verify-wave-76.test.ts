/** Allies with abilities in blocks and combat (wave 76). */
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
const named = (t: T, name: string) => t.state.seats.flatMap((s) => s.minions).find((m) => m.name === name);
const inCombat = (t: T) => t.state.frames.some((f) => f.kind === "combat");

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
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

function game(hand: string[]): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[0]!.pool = 20;
  for (const s of state.seats) s.library = [1, 2, 3, 4, 5].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { obf: "superior", chi: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Alice recruits the ally; it is then made ready to act and V1 unlocked. */
function recruit(name: string, extra: string[] = []): { t: T; me: MinionState } {
  const t = game([name, ...extra]);
  const clans: Record<string, string> = { "Member of the Entourage": "Daughter of Cacophony", "Draeven Softfoot": "Kiasyd", "Gianna di Canneto": "Giovanni", "Tunnel Runner": "Akunanse" };
  const own = find(t.state, "V1").clan;
  find(t.state, "V1").clan = clans[name]!;
  t.engine = new VtesEngine(t.state, testRegistry);
  const hit = ids(t).find((o) => o.startsWith(`play:${name}:`));
  if (!hit) throw new Error(`not offered ${name}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [["Alice", hit]]);
  for (let i = 0; i < 60 && !(named(t, name) && t.state.frames.length === 1); i++) passive(t);
  const me = named(t, name)!;
  me.locked = false;
  me.cannotActThisTurn = false;
  find(t.state, "V1").locked = false;
  find(t.state, "V1").clan = own;
  return { t, me };
}
function giveToBob(t: T, me: MinionState) {
  t.state.seats[0]!.minions = t.state.seats[0]!.minions.filter((m) => m.id !== me.id);
  t.state.seats[1]!.minions.push(me);
  me.controller = "Bob";
}

describe("Member of the Entourage", () => {
  it("cannot act", () => {
    const { t, me } = recruit("Member of the Entourage");
    expect(ids(t).some((o) => o.endsWith(`:${me.id}`) && o.startsWith("bleed"))).toBe(false);
    expect(ids(t)).toContain("bleed:V1");
  });
  it("burns a life for intercept, and is burned for blocking a vampire", () => {
    const { t, me } = recruit("Member of the Entourage", ["Lost in Crowds"]);
    giveToBob(t, me);
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    const block = until(t, (o) => o === `block:${me.id}`);
    expect(block).toBeDefined();
    runTrace(t.engine, [["Bob", block!]]);
    runTrace(t.engine, [["Alice", until(t, (o) => o.startsWith("play:Lost in Crowds:basic:V1"))!]]);
    const use = until(t, (o) => o.endsWith(":burnintercept"));
    expect(use).toBeDefined();
    runTrace(t.engine, [["Bob", use!]]);
    expect(find(t.state, me.id).blood).toBe(1);
    const pool = t.state.seats[1]!.pool;
    settle(t);
    expect(named(t, "Member of the Entourage")).toBeUndefined();
    expect(t.state.seats[1]!.pool).toBe(pool);
  });
});

describe("Draeven Softfoot", () => {
  it("locks to prevent 1 combat damage on a Kiasyd", () => {
    const { t } = recruit("Draeven Softfoot");
    find(t.state, "V1").clan = "Kiasyd";
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    runTrace(t.engine, [["Bob", until(t, (o) => o === "block:W")!]]);
    const use = until(t, (o) => o.endsWith(":ward"));
    expect(use).toBeDefined();
    runTrace(t.engine, [["Alice", use!]]);
    settle(t);
    expect(find(t.state, "V1").blood).toBe(6);
  });
  it("does not ward other clans", () => {
    const { t } = recruit("Draeven Softfoot");
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    runTrace(t.engine, [["Bob", until(t, (o) => o === "block:W")!]]);
    expect(until(t, (o) => o.endsWith(":ward"), 12)).toBeUndefined();
  });
  it("Chimerstry cards cannot be played while he is acting or blocking", () => {
    const offered = (blockWithDraeven: boolean) => {
      const { t, me } = recruit("Draeven Softfoot", ["Fata Morgana"]);
      giveToBob(t, me);
      runTrace(t.engine, [["Alice", "bleed:V1"]]);
      runTrace(t.engine, [["Bob", until(t, (o) => o === `block:${blockWithDraeven ? me.id : "W"}`)!]]);
      return until(t, (o) => o.startsWith("play:Fata Morgana"), 6) !== undefined;
    };
    expect(offered(false)).toBe(true);
    expect(offered(true)).toBe(false);
  });
});

describe("Gianna di Canneto", () => {
  const fight = () => {
    const { t, me } = recruit("Gianna di Canneto");
    t.engine.putPermanentInPlay({ card: { id: "gun", name: ".44 Magnum" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["equipment"] });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    runTrace(t.engine, [["Bob", until(t, (o) => o === "block:W")!]]);
    return { t, me };
  };
  it("locks and burns herself to burn the opponent's equipment", () => {
    const { t } = fight();
    const use = until(t, (o) => o.endsWith(":strip:gun"));
    expect(use).toBeDefined();
    runTrace(t.engine, [["Alice", use!]]);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "gun")).toBe(false);
    expect(named(t, "Gianna di Canneto")).toBeUndefined();
  });
  it("locks during strike resolution for 1 unpreventable damage", () => {
    const { t } = fight();
    const use = until(t, (o) => o.includes("Gianna") && o.endsWith(":snipe"));
    expect(use).toBeDefined();
    const before = find(t.state, "W").blood;
    runTrace(t.engine, [["Alice", use!]]);
    expect(named(t, "Gianna di Canneto")!.locked).toBe(true);
    // It waits for normal strike resolution, then adds to V1's 1 damage.
    expect(find(t.state, "W").blood).toBe(before);
    for (let i = 0; i < 40 && inCombat(t); i++) passive(t);
    expect(find(t.state, "W").blood).toBe(before - 2);
  });
});

describe("Tunnel Runner", () => {
  it("burns a life for stealth and looks at the hand after a successful bleed", () => {
    const { t, me } = recruit("Tunnel Runner");
    t.state.seats[1]!.hand = [{ id: "b0", name: "Sermon of Caine" }];
    runTrace(t.engine, [["Alice", `bleed:${me.id}`]]);
    runTrace(t.engine, [["Bob", until(t, (o) => o === "block:W")!]]);
    const use = until(t, (o) => o.endsWith(":burnstealth"));
    expect(use).toBeDefined();
    runTrace(t.engine, [["Alice", use!]]);
    expect(find(t.state, me.id).blood).toBe(2);
    settle(t);
    expect(inCombat(t)).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "CardsRevealed" && e.cards.includes("b0"))).toBe(true);
  });
  it("regains a life in the unlock phase below 3", () => {
    const life = (start: number) => {
      const { t, me } = recruit("Tunnel Runner");
      me.blood = start;
      let left = false;
      for (let i = 0; i < 400; i++) {
        const turn = t.state.frames[0] as { seat?: string; phase?: string };
        if (turn.seat !== "Alice") left = true;
        else if (left && turn.phase !== "unlock") break;
        passive(t);
      }
      expect(left).toBe(true);
      return find(t.state, me.id).blood;
    };
    expect(life(2)).toBe(3);
    expect(life(3)).toBe(3);
  });
});
