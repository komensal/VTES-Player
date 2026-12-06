/**
 * Wave 155 — Bestial Vengeance (100153), rebuilt from the printed text
 * (docs/bestial-vengeance-design.md). The spec was a bare `maneuver`.
 *
 * "Requires a Laibon. [ani] Only usable before range is determined. Choose a
 * retainer on this Laibon. This combat, this Laibon is immune to frenzy cards
 * and the opposing minion takes 1 damage during strike resolution if the
 * retainer is ready. A vampire can play only one Bestial Vengeance each
 * combat. [ANI] As above, but for 2 damage."
 */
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const bv = (level: string) => (o: string) => o.startsWith(`play:Bestial Vengeance:${level}:`);
const any = bv("");
const anyBv = (o: string) => o.startsWith("play:Bestial Vengeance:");
const play = (t: T, o: string) => {
  runTrace(t.engine, [[t.engine.decision()!.seat, o]]);
  for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
};
const act = (t: T, o: string) => runTrace(t.engine, [[t.engine.decision()!.seat, o]]);
void any;

function attachRetainer(state: GameState, minion: string, id: string) {
  find(state, minion).attached.push({
    card: { id, name: "Raven Spy" }, locked: false, usedThisPhase: false,
    statics: {}, tags: ["retainer"], controller: "Alice",
  } as never);
}

function fight(v1: Partial<MinionState>, retainers: string[] = ["r1"], hand = 1): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = Array.from({ length: hand }, (_, i) => ({ id: `bv${i}`, name: "Bestial Vengeance" }));
  Object.assign(find(state, "V1"), {
    capacity: 8, blood: 6, strength: 0, sect: "laibon", disciplines: { ani: "basic" }, ...v1,
  });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, strength: 0, locked: false, disciplines: {} });
  for (const r of retainers) attachRetainer(state, "V1", r);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  act(t, "bleed:V1");
  for (let i = 0; i < 12 && !ids(t).includes("block:W"); i++) passive(t);
  act(t, "block:W");
  for (let i = 0; i < 12 && t.engine.decision()?.window !== "combat.beforeRange"; i++) passive(t);
  return t;
}

describe("Bestial Vengeance — requirements and window", () => {
  it("is offered to a Laibon with a retainer, before range", () => {
    const t = fight({});
    expect(t.engine.decision()!.window).toBe("combat.beforeRange");
    expect(ids(t).some(bv("basic"))).toBe(true);
  });
  it("is not offered to a non-Laibon", () => {
    expect(everOffered(fight({ sect: "sabbat" }), anyBv)).toBe(false);
  });
  it("is not offered when the Laibon has no retainer to choose", () => {
    expect(everOffered(fight({}, []), anyBv)).toBe(false);
  });
  it("is not offered once range has been determined", () => {
    const t = fight({});
    for (let i = 0; i < 12 && t.engine.decision()!.window === "combat.beforeRange"; i++) passive(t);
    expect(everOffered(t, anyBv)).toBe(false);
  });
  it("offers one option per retainer", () => {
    const t = fight({}, ["r1", "r2"]);
    const opts = ids(t).filter(bv("basic"));
    expect(opts.length).toBe(2);
    expect(opts.some((o) => o.includes("r1"))).toBe(true);
    expect(opts.some((o) => o.includes("r2"))).toBe(true);
  });
  it("[ANI] is offered only to a vampire with superior Animalism", () => {
    expect(ids(fight({})).some(bv("superior"))).toBe(false);
    expect(ids(fight({ disciplines: { ani: "superior" } })).some(bv("superior"))).toBe(true);
  });
});

describe("Bestial Vengeance — the damage", () => {
  it("[ani] the opposing minion takes exactly 1 damage", () => {
    const t = fight({});
    const start = find(t.state, "W").blood;
    play(t, ids(t).find(bv("basic"))!);
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 1);
  });
  it("[ANI] the opposing minion takes exactly 2 damage", () => {
    const t = fight({ disciplines: { ani: "superior" } });
    const start = find(t.state, "W").blood;
    play(t, ids(t).find(bv("superior"))!);
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 2);
  });
  it("the Laibon itself takes none of it", () => {
    const t = fight({});
    const start = find(t.state, "V1").blood;
    play(t, ids(t).find(bv("basic"))!);
    settle(t);
    expect(find(t.state, "V1").blood).toBe(start);
  });
  it("no damage if the chosen retainer is no longer ready (left the vampire)", () => {
    const t = fight({});
    const start = find(t.state, "W").blood;
    play(t, ids(t).find(bv("basic"))!);
    find(t.state, "V1").attached.length = 0;
    settle(t);
    expect(find(t.state, "W").blood).toBe(start);
  });
  it("no damage if the chosen retainer is silenced", () => {
    const t = fight({});
    const start = find(t.state, "W").blood;
    play(t, ids(t).find(bv("basic"))!);
    const rt = find(t.state, "V1").attached[0]!;
    rt.silenced = rt.statics; rt.statics = {};
    settle(t);
    expect(find(t.state, "W").blood).toBe(start);
  });
  it("only the CHOSEN retainer counts: removing the other one changes nothing", () => {
    const t = fight({}, ["r1", "r2"]);
    const start = find(t.state, "W").blood;
    play(t, ids(t).find((o) => bv("basic")(o) && o.includes("r1"))!);
    const v1 = find(t.state, "V1");
    v1.attached = v1.attached.filter((p) => p.card.id === "r1");
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 1);
  });
  it("one chosen retainer, one blow: two retainers do not double the damage", () => {
    const t = fight({}, ["r1", "r2"]);
    const start = find(t.state, "W").blood;
    play(t, ids(t).find(bv("basic"))!);
    settle(t);
    expect(find(t.state, "W").blood).toBe(start - 1);
  });
});

describe("Bestial Vengeance — frenzy immunity and the once-per-combat limit", () => {
  it("makes this Laibon immune to frenzy for the combat, the foe not", () => {
    const t = fight({});
    play(t, ids(t).find(bv("basic"))!);
    const cf = t.state.frames.find((f) => f.kind === "combat") as never as { frenzyImmune: { acting: boolean; opposing: boolean } };
    expect(cf.frenzyImmune).toEqual({ acting: true, opposing: false });
  });
  it("no frenzy immunity before it is played", () => {
    const t = fight({});
    const cf = t.state.frames.find((f) => f.kind === "combat") as never as { frenzyImmune: { acting: boolean; opposing: boolean } };
    expect(cf.frenzyImmune.acting).toBe(false);
  });
  it("a vampire can play only one Bestial Vengeance each combat", () => {
    const t = fight({ disciplines: { ani: "superior" } }, ["r1"], 2);
    play(t, ids(t).find(bv("basic"))!);
    expect(everOffered(t, anyBv)).toBe(false);
  });
});
