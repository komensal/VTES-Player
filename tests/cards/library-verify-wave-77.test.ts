/** Allies that guard, discount, raid and bank (wave 77). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { untargetableBy } from "../../src/engine/derived.ts";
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
  for (const s of state.seats) s.library = [1, 2, 3, 4, 5].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, infernal: true, disciplines: {} });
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
  find(t.state, "V1").clan = own;
  return { t, me };
}

describe("Veneficti", () => {
  it("burns a demon retainer as a directed action", () => {
    const { t, me } = recruit("Veneficti", "Baali");
    t.engine.putPermanentInPlay({ card: { id: "imp", name: "Raptor" }, seat: "Bob", attachTo: "W", statics: {}, tags: ["retainer", "demon"] });
    take(t, (o) => o.startsWith("act:Veneficti") && o.endsWith(`:${me.id}:burn:imp`));
    settle(t);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "imp")).toBe(false);
  });
  it("cannot be targeted by an ally or a vampire of capacity 6 or less", () => {
    const { me } = recruit("Veneficti", "Baali");
    const { t } = recruit("Veneficti", "Baali");
    const actor = find(t.state, "W");
    expect(untargetableBy(me, "Bob", { ...actor, capacity: 6 })).toBe(true);
    expect(untargetableBy(me, "Bob", { ...actor, capacity: 7 })).toBe(false);
  });
});

describe("Guardian Ghoul", () => {
  const raid = () => {
    const { t, me } = recruit("Guardian Ghoul", "Tzimisce", ["Arson"]);
    t.state.seats[0]!.minions = t.state.seats[0]!.minions.filter((m) => m.id !== me.id);
    t.state.seats[1]!.minions.push(me);
    me.controller = "Bob";
    t.engine.putPermanentInPlay({ card: { id: "loc", name: "Barrens, The" }, seat: "Bob", attachTo: null, statics: {}, tags: ["location"] });
    take(t, (o) => o.startsWith("play:Arson") && o.includes("loc"));
    return { t };
  };
  const held = (t: T) => t.state.seats[1]!.permanents.some((p) => p.card.id === "loc");
  it("burns instead of the location", () => {
    const { t } = raid();
    take(t, (o) => o.endsWith(":guard:ghoul"));
    settle(t);
    expect(held(t)).toBe(true);
    expect(named(t, "Guardian Ghoul")).toBeUndefined();
  });
  it("may let the location burn", () => {
    const { t } = raid();
    take(t, (o) => o.endsWith(":guard:location"));
    settle(t);
    expect(held(t)).toBe(false);
    expect(named(t, "Guardian Ghoul")).toBeDefined();
  });
});

describe("Eccentric Billionaire", () => {
  const equip = (use: boolean) => {
    const { t, me } = recruit("Eccentric Billionaire", "Toreador antitribu", [".44 Magnum"]);
    const before = t.state.seats[0]!.pool;
    take(t, (o) => o.startsWith("play:.44 Magnum") && o.includes(":V1"));
    if (use) take(t, (o) => o.endsWith(":discount"));
    settle(t);
    return { paid: before - t.state.seats[0]!.pool, locked: find(t.state, me.id).locked };
  };
  it("locks to take 1 pool off an equipment", () => {
    expect(equip(true)).toEqual({ paid: 1, locked: true });
    expect(equip(false)).toEqual({ paid: 2, locked: false });
  });
});

describe("The Ghouls of Plaza Morería", () => {
  it("draws blood into a counter that a Banu Haqim can drink", () => {
    const { t, me } = recruit("The Ghouls of Plaza Morería", "Banu Haqim");
    const card = () => find(t.state, me.id).attached.find((p) => p.card.id === me.id)!;
    take(t, (o) => o.startsWith("act:The Ghouls") && o.endsWith(`:${me.id}:blood:W`));
    settle(t);
    expect(find(t.state, "W").blood).toBe(5);
    expect(card().counters).toBe(1);
    expect(ids(t).some((o) => o.includes(":drain:"))).toBe(false);
    find(t.state, "V1").clan = "Banu Haqim";
    find(t.state, "V1").locked = false;
    const blood = find(t.state, "V1").blood;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o.endsWith(":drain:V1:1"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(blood + 1);
    expect(card().counters).toBe(0);
  });
});
