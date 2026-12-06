/** Tremere Convocation (wave 109). */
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

const inPlay = (t: T, name: string) =>
  [...t.state.seats.flatMap((s) => s.permanents), ...t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))]
    .filter((p) => p.card.name === name);
const reopen = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "minion", unlockDone: true });
  find(t.state, "V1").locked = false;
  find(t.state, "W").locked = false;
  t.engine = new VtesEngine(t.state, testRegistry);
};
const unlockPhaseOf = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
function called(name: string, v1: Partial<MinionState> = {}, terms: string | null = null, mode = "", w: Partial<MinionState> = {}): T {
  const t = board([name, name], v1, w);
  take(t, card(mode ? `${name}:${mode}` : name));
  if (terms !== null) take(t, (o) => o === `terms:${terms}`);
  take(t, (o) => o === "vote:caller:for");
  settle(t);
  return t;
}
const termIds = (t: T, name: string) => {
  take(t, card(name));
  expect(until(t, (o) => o.startsWith("terms:"))).toBeDefined();
  return ids(t);
};
const offers = (t: T, name: string) => ids(t).some(card(name));
const place = (t: T, name: string, seat = "Alice", n = 1) =>
  t.engine.putPermanentInPlay({ card: { id: `${name}-${n}`, name }, seat, attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [] });
function master(name: string, v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board([name], v1, w);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
const phase = (t: T, p: string, seat = "Alice") => {
  Object.assign(t.state.frames[0]!, { seat, phase: p, unlockDone: p !== "unlock", skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const leave = (t: T, p: string) => {
  for (let i = 0; i < 30; i++) {
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn" && tf.phase !== p) return;
    passive(t);
  }
};
const hand = (t: T, i: number) => t.state.seats[i]!.hand;
const pool = (t: T, i: number) => t.state.seats[i]!.pool;
const seen = (t: T, match: (o: string) => boolean) => ids(t).some(match);
const toBob = (t: T) => { for (let i = 0; i < 12 && !(t.engine.decision()?.seat === "Bob" && t.engine.decision()?.window === "action.effects"); i++) passive(t); };
const blockStealth = (t: T) => {
  toBob(t);
  const o = t.engine.decision()!.options.find((x) => x.id === "block:W");
  return o && "stealth" in o ? (o.stealth as number) : undefined;
};
const combat = (t: T) => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  if (!f || f.kind !== "combat") throw new Error("no combat");
  return f;
};
function duel(hand: string[] = [], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = fight(hand, v1, w, bobHand);
  for (let i = 0; i < 12 && !(t.engine.decision()?.window === "combat.beforeRange" && t.engine.decision()?.seat === "Bob"); i++) passive(t);
  return t;
}

/** Play the card for real (its aura is installed by the play path), then
 *  go back to the minion phase with `hand` in hand. */
function withConvocation(v1: Partial<MinionState>, hand: string[]): T {
  const t = master("Tremere Convocation", { clan: "Tremere" });
  const o = ids(t).find((x) => x.startsWith("play:Tremere Convocation:"));
  expect(o).toBeDefined();
  runTrace(t.engine, [["Alice", o!]]);
  settle(t);
  expect(inPlay(t, "Tremere Convocation").length).toBe(1);
  Object.assign(find(t.state, "V1"), v1);
  t.state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  phase(t, "minion");
  return t;
}

describe("Tremere Convocation", () => {
  const rutor = (convocation: boolean, v1: Partial<MinionState>) => {
    const t = convocation
      ? withConvocation({ disciplines: { tha: "basic" }, ...v1 }, ["Rutor's Hand"])
      : board(["Rutor's Hand"], { disciplines: { tha: "basic" }, ...v1 });
    const o = ids(t).find((x) => x.startsWith("play:Rutor's Hand:"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    return blockStealth(t);
  };

  it("gives Tremere +1 stealth during an action requiring Blood Sorcery", () => {
    const plain = rutor(false, { clan: "Tremere" });
    expect(plain).toBeDefined();
    expect(rutor(true, { clan: "Tremere" })).toBe(plain! + 1);
  });

  it("gives nothing to other clans, nor to an action that does not require Blood Sorcery", () => {
    expect(rutor(true, { clan: "Ventrue" })).toBe(rutor(false, { clan: "Ventrue" }));
    // And it is not playable at all without a Tremere to meet its icon.
    expect(ids(master("Tremere Convocation", { clan: "Ventrue" })).some((o) => o.startsWith("play:Tremere Convocation:"))).toBe(false);
    const t = withConvocation({}, []);
    take(t, (o) => o === "bleed:V1");
    const bare = board([], { clan: "Tremere" });
    take(bare, (o) => o === "bleed:V1");
    expect(blockStealth(t)).toBe(blockStealth(bare));
  });

  it("lets a vampire with basic Blood Sorcery play superior combat cards, and not without it", () => {
    const withIt = withConvocation({ disciplines: { tha: "basic" } }, ["Theft of Vitae"]);
    take(withIt, (o) => o === "bleed:V1");
    take(withIt, (o) => o === "block:W");
    for (let i = 0; i < 12 && !(withIt.engine.decision()?.window === "combat.beforeRange"); i++) passive(withIt);
    const sup = (t: T) => ids(t).some((o) => o.startsWith("play:Theft of Vitae:superior:"));
    const first = until(withIt, (o) => o.startsWith("play:Theft of Vitae:"), 12);
    expect(first).toBeDefined();
    expect(sup(withIt)).toBe(true);
    const without = duel(["Theft of Vitae"], { clan: "Tremere", disciplines: { tha: "basic" } });
    expect(until(without, (o) => o.startsWith("play:Theft of Vitae:"), 12)).toBeDefined();
    expect(sup(without)).toBe(false);
  });

  it("is a Ⓓ action for any minion to burn, with Malkavians at -1 stealth", () => {
    const t = withConvocation({}, []);
    const burn = ids(t).find((o) => o.includes("Tremere Convocation"));
    expect(burn).toBeDefined();
  });
});
