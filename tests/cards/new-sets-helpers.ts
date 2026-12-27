/**
 * Shared scaffolding for the Secrets of New York / Brazil scenario tests
 * (docs/new-sets-sony-nbr-design.md). The fixtures are the same ones the
 * crypt-verify waves use: a three-seat table, a crypt vampire attached to
 * a hand-built minion, and a stepper that passes by default.
 */
import { expect } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

export const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
export const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;
export const combatOf = (s: GameState) => s.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
export const ids = (dp: DecisionPoint) => dp.options.map((o) => o.id);
export const inWindow = (seat: string, window: string) => (dp: DecisionPoint) => dp.seat === seat && dp.window === window;

/** Give a minion the printed ability of a crypt card, by registry name. */
export function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

export function step(engine: VtesEngine, id?: string) {
  const dp = engine.decision()!;
  const pick = id !== undefined
    ? dp.options.find((o) => o.id === id)
    : dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0];
  if (!pick) throw new Error(`no option ${id} in ${dp.options.map((o) => o.id).join(",")}`);
  runTrace(engine, [[dp.seat, pick.id]]);
}

/** Advance (passing) until `want` matches the current decision; null if the
 *  game ends the window first. */
export function until(engine: VtesEngine, want: (dp: DecisionPoint) => boolean, limit = 120): DecisionPoint | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    if (want(dp)) return dp;
    step(engine);
  }
  return null;
}

/** Alice bleeds, Bob blocks; returns the engine with the combat frame up. */
export function fight(setup: (a: MinionState, b: MinionState, s: GameState) => void) {
  const state = threeSeatGame();
  const a = actorOf(state);
  const b = bobOf(state);
  Object.assign(a, { blood: 6, capacity: 6 });
  Object.assign(b, { blood: 6, capacity: 6 });
  setup(a, b, state);
  const engine = new VtesEngine(state, testRegistry);
  step(engine, `bleed:${a.id}`);
  for (let i = 0; i < 40 && !combatOf(state); i++) {
    const dp = engine.decision()!;
    const block = dp.options.find((o) => o.id === `block:${b.id}`);
    step(engine, block?.id);
  }
  expect(combatOf(state), "combat started").toBeDefined();
  return { state, engine, a, b, cf: combatOf(state)! };
}

// ---------------------------------------------------------------------------
// Actions and referendums
// ---------------------------------------------------------------------------
import type { ActionFrame } from "../../src/engine/index.ts";

export const actionOf = (s: GameState) => s.frames.find((f) => f.kind === "action") as ActionFrame;
export const offer = (dp: DecisionPoint, part: string) => dp.options.find((o) => o.id.includes(part))?.id;
export const has = (part: string) => (dp: DecisionPoint) => offer(dp, part) !== undefined;

export function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

/** Pass until `want` matches; Bob blocks with `blocker` when asked. */
export function seek(engine: VtesEngine, want: (dp: DecisionPoint) => boolean, blocker?: string): DecisionPoint | null {
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    if (want(dp)) return dp;
    if (!engine.state.frames.some((f) => f.kind === "action")) return null;
    const block = blocker ? dp.options.find((o) => o.id === `block:${blocker}`) : undefined;
    step(engine, block?.id);
  }
  return null;
}

/** Alice's first minion starts a bleed/hunt; blood 4, capacity 6 each side. */
export function start(kind: "bleed" | "hunt", setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(actorOf(state), { blood: 4, capacity: 6 });
  Object.assign(bobOf(state), { blood: 4, capacity: 6 });
  setup(state);
  if (kind === "hunt") actorOf(state).blood = 0;
  const engine = new VtesEngine(state, testRegistry);
  step(engine, `${kind}:${actorOf(state).id}`);
  return { state, engine };
}

export const TO_POLLING: Array<[string, string]> = [
  ["Alice", "play:Anarchist Uprising"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → polling
];

/** A three-seat game with a titled vampire per seat, Alice holding Anarchist Uprising. */
export function politicalGame(setUp: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  find(state, "V1").title = "prince";
  find(state, "W").title = "prince";
  state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
  setUp(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Keep passing until the referendum has resolved (or the game stops asking). */
export function resolveReferendum(engine: VtesEngine, state: GameState) {
  for (let i = 0; i < 30; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
}
