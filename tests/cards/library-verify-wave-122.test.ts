/** Mundane (wave 122): the attachment, its blood tax and burn, and the as-played cancel. */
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
function master(name: string, v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const t = board([name], v1, w);
  Object.assign(t.state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const attach = (t: T) => ids(t).filter(card("Mundane")).filter((o) => !o.includes(":cancel:"));
const orun = { card: { id: "or", name: "Orun" }, statics: {}, tags: ["Orun"], locked: false } as never;

describe("Mundane", () => {
  it("cancels a Discipline action card as it is played, and the actor does not lock", () => {
    const t = board(["Scouting Mission"], { disciplines: { dom: "superior" } }, {}, ["Mundane"]);
    take(t, card("Scouting Mission"));
    const cancel = until(t, (o) => o.startsWith("play:Mundane:-:cancel"));
    expect(cancel, ids(t).join(" ")).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, cancel!]]);
    settle(t);
    expect(t.state.seats[1]!.ashHeap!.some((c) => c.name === "Mundane")).toBe(true);
    expect(t.state.seats[1]!.hand.some((c) => c.name === "Mundane")).toBe(false);
    expect(find(t.state, "V1").locked).toBe(false);
  });

  it("is not offered when the actor has an Orun", () => {
    const t = board(["Scouting Mission"], { disciplines: { dom: "superior" }, sect: "laibon" }, {}, ["Mundane"]);
    find(t.state, "V1").attached.push(orun);
    take(t, card("Scouting Mission"));
    expect(everOffered(t, (o) => o.startsWith("play:Mundane:-:cancel"))).toBe(false);
  });

  it("is not offered against a card that requires no Discipline", () => {
    const t = board(["Computer Hacking"], {}, {}, ["Mundane"]);
    take(t, card("Computer Hacking"));
    expect(everOffered(t, (o) => o.startsWith("play:Mundane:-:cancel"))).toBe(false);
  });

  it("attaches only to a Laibon with no Orun and no Mundane", () => {
    const t = master("Mundane", { sect: "anarch" });
    expect(attach(t)).toHaveLength(0);
    find(t.state, "V1").sect = "laibon";
    find(t.state, "W").sect = "laibon";
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(attach(t).some((o) => o.includes(":V1:"))).toBe(true);
    find(t.state, "V1").attached.push(orun);
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(attach(t).some((o) => o.includes(":V1:"))).toBe(false);
    expect(attach(t).some((o) => o.includes(":W:"))).toBe(true);
  });

  it("charges the bearer 1 more blood for Discipline cards, and burns when the bearer gets an Orun", () => {
    const t = master("Mundane", { sect: "laibon" });
    take(t, (o) => o.startsWith("play:Mundane:") && o.includes(":V1:"));
    settle(t);
    const m = find(t.state, "V1");
    const mundane = m.attached.find((p) => p.card.name === "Mundane")!;
    expect(mundane).toBeDefined();
    expect(mundane.statics.playCostMods?.[0]).toMatchObject({ amount: 1, pays: "blood", anyDiscipline: true });
    expect(mundane.statics.burnIfBearerHas).toEqual(["Orun"]);
  });
});
