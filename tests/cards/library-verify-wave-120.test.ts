/** Mobile HQ, Operation Antigen (wave 120). */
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
const withAlly = (blood = 3) => {
  const t = board([]);
  place(t, "Mobile HQ, Operation Antigen");
  const v1 = find(t.state, "V1");
  const ally = { ...JSON.parse(JSON.stringify(v1)), id: "ECTU", name: "ECTU Operative", kind: "ally", clan: null, blood, capacity: 3,
    locked: false, attached: [{ card: { id: "ECTU", name: "ECTU Operative" }, statics: {}, tags: ["mortal", "antigen"] }] } as unknown as MinionState;
  t.state.seats[0]!.minions.push(ally);
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
};
describe("Mobile HQ, Operation Antigen", () => {
  it("an Operation Antigen ally can lock it to enter combat with a vampire", () => {
    const t = withAlly();
    const o = ids(t).find((x) => x.startsWith("act:Mobile HQ, Operation Antigen:") && x.endsWith(":ECTU:W"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    expect(inPlay(t, "Mobile HQ, Operation Antigen")[0]!.locked).toBe(true);
    expect(find(t.state, "ECTU").locked).toBe(true);
  });
  it("a vampire, or any other ally, cannot use it", () => {
    const t = withAlly();
    expect(ids(t).some((x) => x.startsWith("act:Mobile HQ, Operation Antigen:") && x.includes(":V1:"))).toBe(false);
    find(t.state, "ECTU").attached[0]!.tags = ["mortal"];
    expect(ids(t).some((x) => x.startsWith("act:Mobile HQ, Operation Antigen:"))).toBe(false);
  });
  it("only enters combat with a vampire, never an ally", () => {
    const t = withAlly();
    expect(ids(t).some((x) => x.startsWith("act:Mobile HQ, Operation Antigen:") && x.endsWith(":ECTU:ECTU"))).toBe(false);
  });
  it("locks to restore an ally to its starting life", () => {
    const t = withAlly(1);
    const o = ids(t).find((x) => x.startsWith("ability:Mobile HQ, Operation Antigen:") && x.includes(":life:ECTU"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    expect(find(t.state, "ECTU").blood).toBe(3);
    expect(inPlay(t, "Mobile HQ, Operation Antigen")[0]!.locked).toBe(true);
  });
  it("offers no life restoration to an ally already at starting life", () => {
    const t = withAlly(3);
    expect(ids(t).some((x) => x.includes(":life:"))).toBe(false);
  });
  it("lock and 2 pool cancels an action card aimed at an Antigen ally", () => {
    const t = withAlly();
    const entry = inPlay(t, "Mobile HQ, Operation Antigen")[0]!;
    const h = testRegistry["Mobile HQ, Operation Antigen"]!;
    const ctx = (target: string, asAction = true) => ({ state: t.state, seat: "Alice", turnSeat: "Bob", window: "card.asPlayed",
      pendingCard: { asAction, params: { target }, card: { name: "Some Action" } }, registry: testRegistry }) as never;
    const offered = (c: never) => (h.abilityOptions?.(entry, { seat: "Alice", minion: null }, c) ?? []).some((o) => o.id.endsWith(":cancel"));
    expect(offered(ctx("ECTU"))).toBe(true);
    expect(offered(ctx("V1"))).toBe(false);
    expect(offered(ctx("ECTU", false))).toBe(false);
    t.state.seats[0]!.pool = 2;
    expect(offered(ctx("ECTU"))).toBe(false);
  });
});
