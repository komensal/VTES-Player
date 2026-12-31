/**
 * A weapon commitment is only a commitment while the weapon can be used.
 *
 * Gen-11 self-play game 15151: the blocking minion used Sniper Rifle's
 * before-range ability (setting long range and committing the initial
 * strike to the rifle), then the acting vampire played Drawing Out the
 * Beast (opposing vampire cannot use equipment). The rifle was still in
 * play, so the commitment barred the hand strike, while the equipment
 * restriction removed the rifle's strike — an empty chooseStrike menu.
 *
 * Same family as the Immortal Grapple ruling [TOM 19951217]: a committed
 * minion whose committed strike cannot be used declares no strike.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const cf = (t: T): CombatFrame | undefined => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h?.permanentStatics ?? {}, tags: h?.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
  return p;
}
/** V1 (Alice) bleeds and W (Bob) blocks; the combat is live. */
function fight(alice: string[], bob: string[], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ani: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  for (let i = 0; i < 30 && !cf(t); i++) passive(t);
  if (!cf(t)) throw new Error("combat never began");
  return t;
}
function take(t: T, seat: string, match: string) {
  for (let i = 0; i < 80; i++) {
    const dp = t.engine.decision()!;
    if (dp.options.length === 0) throw new Error(`empty menu ${dp.seat}:${dp.window}`);
    const hit = dp.seat === seat ? ids(t).find((o) => o.startsWith(match)) : undefined;
    if (hit) { runTrace(t.engine, [[seat, hit]]); return; }
    passive(t);
  }
  throw new Error(`never offered ${match}: ${ids(t).join(" ")}`);
}

describe("committed weapon barred by equipment restriction", () => {
  it("Sniper Rifle commitment + Drawing Out the Beast leaves no strike, not an empty menu", () => {
    const t = fight(["Drawing Out the Beast"], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    // Bob blocks and snipes: range long, initial strike committed to the rifle.
    take(t, "Bob", "ability:Sniper Rifle:sr:snipe");
    expect(cf(t)!.committedStrike.opposing).toBe("sr");
    // Alice bars Bob from equipment before strikes are chosen.
    take(t, "Alice", "play:Drawing Out the Beast:superior");
    for (let i = 0; i < 20 && cf(t) && !cf(t)!.restrict.opposing.equipment; i++) {
      expect(t.engine.decision()!.options.length).toBeGreaterThan(0);
      passive(t);
    }
    expect(cf(t)!.restrict.opposing.equipment).toBe(true);

    // Alice (acting) picks the hand strike; Bob must not get an empty menu.
    take(t, "Alice", "strike:hand");
    let bobChooseStrike = false;
    for (let i = 0; i < 40 && cf(t); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      expect(dp.options.length, `${dp.seat} in ${dp.window}`).toBeGreaterThan(0);
      if (dp.seat === "Bob" && dp.window === "combat.chooseStrike") bobChooseStrike = true;
      passive(t);
    }
    expect(bobChooseStrike).toBe(false);
  });
});
