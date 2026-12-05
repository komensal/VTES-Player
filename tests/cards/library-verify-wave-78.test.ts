/** Hexaped, Arcane Appraiser and the two werewolves (wave 78). */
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

function recruit(name: string, clan: string, extra: string[] = []): { t: T; me: MinionState } {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [name, ...extra].map((n, i) => ({ id: `a${i}`, name: n }));
  state.seats[0]!.pool = 20;
  state.seats[1]!.pool = 20;
  for (const s of state.seats) s.library = [1, 2, 3, 4, 5].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  const own = find(state, "V1").clan;
  find(state, "V1").clan = clan;
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o.startsWith(`play:${name}:`));
  for (let i = 0; i < 60 && !(named(t, name) && t.state.frames.length === 1); i++) passive(t);
  const me = named(t, name)!;
  me.locked = false;
  me.cannotActThisTurn = false;
  find(t.state, "V1").locked = false;
  if (name !== "Hexaped") find(t.state, "V1").clan = own;
  return { t, me };
}
const grab = (t: T, me: MinionState, tail: string) => take(t, (o) => o.startsWith("act:") && o.includes(`:${me.id}:`) && o.endsWith(tail));

describe("Hexaped", () => {
  it("links a Methuselah, leaves the game, and its recruiter bleeds them for 1 more", () => {
    const { t, me } = recruit("Hexaped", "Tremere antitribu");
    grab(t, me, ":link:Bob");
    settle(t);
    expect(named(t, "Hexaped")).toBeUndefined();
    expect(t.state.seats[0]!.ashHeap?.some((c) => c.name === "Hexaped") ?? false).toBe(false);
    expect(find(t.state, "V1").linkedSeats).toEqual(["Bob"]);
    const before = t.state.seats[1]!.pool;
    take(t, (o) => o === "bleed:V1");
    settle(t);
    expect(before - t.state.seats[1]!.pool).toBe(2);
  });
});

describe("Arcane Appraiser", () => {
  it("moves equipment from a vampire in torpor", () => {
    const { t, me } = recruit("Arcane Appraiser", "Toreador");
    Object.assign(find(t.state, "W"), { inTorpor: true });
    t.engine.putPermanentInPlay({ card: { id: "gun", name: ".44 Magnum" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["equipment"] });
    grab(t, me, ":mv:gun:V1");
    settle(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "gun")).toBe(true);
  });
  const rival = (appraiser: boolean) => {
    const { t, me } = recruit("Arcane Appraiser", "Toreador");
    if (!appraiser) me.inTorpor = true;
    const put = (id: string, seat: string, bearer: string) =>
      t.engine.putPermanentInPlay({ card: { id, name: "Heart of Nizchetus" }, seat, attachTo: bearer, statics: {}, tags: ["equipment"] });
    put("h1", "Alice", "V1");
    put("h2", "Bob", "W");
    passive(t);
    return {
      mine: find(t.state, "V1").attached.some((p) => p.card.id === "h1"),
      theirs: find(t.state, "W").attached.some((p) => p.card.id === "h2"),
      contested: (t.state.seats[0]!.contested ?? []).length,
    };
  };
  it("burns a rival copy of a unique equipment instead of contesting it", () => {
    expect(rival(true)).toEqual({ mine: true, theirs: false, contested: 0 });
    expect(rival(false)).toEqual({ mine: false, theirs: false, contested: 1 });
  });
});

describe("Ananasi Vampirephile", () => {
  it("gains a life as an action", () => {
    const { t, me } = recruit("Ananasi Vampirephile", "Guruhi");
    me.blood = 2;
    take(t, (o) => o.startsWith("act:Ananasi") && o.includes(me.id));
    settle(t);
    expect(find(t.state, me.id).blood).toBe(3);
  });
  it("burns a life for a press and sets the next round's range", () => {
    const { t, me } = recruit("Ananasi Vampirephile", "Guruhi");
    take(t, (o) => o === `bleed:${me.id}`);
    take(t, (o) => o === "block:W");
    take(t, (o) => o.endsWith(":pressrange:long"));
    expect(find(t.state, me.id).blood).toBe(2);
    take(t, (o) => o === "press:continue");
    let seen: string | undefined;
    for (let i = 0; i < 40 && !seen; i++) {
      const cf = t.state.frames.find((f) => f.kind === "combat") as { round: number; range: string } | undefined;
      if (cf && cf.round === 2) seen = cf.range;
      else passive(t);
    }
    expect(seen).toBe("long");
    expect(until(t, (o) => o.includes(":pressrange:"), 20)).toBeUndefined();
  });
});

describe("Samuel Haight", () => {
  it("burns a life for +1 bleed, once", () => {
    const { t, me } = recruit("Samuel Haight", "Ventrue");
    const before = t.state.seats[1]!.pool;
    me.bleedAmount = 1;
    take(t, (o) => o === `bleed:${me.id}`);
    take(t, (o) => o.endsWith(":burnbleed"));
    expect(ids(t).some((o) => o.endsWith(":burnbleed"))).toBe(false);
    settle(t);
    expect(before - t.state.seats[1]!.pool).toBe(2);
    expect(find(t.state, me.id).blood).toBe(3);
  });
  it("can be made Red List by referendum", () => {
    const { t, me } = recruit("Samuel Haight", "Ventrue");
    find(t.state, "V1").title = "prince";
    take(t, (o) => o.startsWith("act:Samuel Haight") && o.endsWith(":referendum:V1"));
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
      const yes = ids(t).find((o) => o.startsWith("vote:") && o.endsWith(":for"));
      if (yes && t.engine.decision()!.seat === "Alice") runTrace(t.engine, [["Alice", yes]]);
      else passive(t);
    }
    expect(find(t.state, me.id).redList).toBe(true);
  });
});
