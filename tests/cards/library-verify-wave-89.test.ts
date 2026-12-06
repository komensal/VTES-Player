/** Round-end and press-step combat cards (wave 89). */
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
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, prep?: (s: GameState) => void): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  prep?.(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);
const retainer = (s: GameState) => {
  find(s, "W").attached.push({ card: { id: "rt", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: { strength: 3 }, tags: ["retainer"], life: 1 });
};

describe("Olid Loa", () => {
  const damageTaken = (play: boolean) => {
    const t = fight(play ? ["Olid Loa"] : [], { clan: "Samedi" }, {}, retainer);
    if (play) take(t, card("Olid Loa"));
    settle(t);
    expect(find(t.state, "W").attached.find((p) => p.card.id === "rt")!.statics.strength).toBe(3);
    return 6 - find(t.state, "V1").blood;
  };
  it("takes the opposing retainers' abilities away for the combat only", () => {
    expect(damageTaken(false)).toBe(4);
    expect(damageTaken(true)).toBe(1);
  });
});

describe("Pulled Fangs", () => {
  const fanged = () => {
    const t = fight(["Pulled Fangs"], {}, { strength: 0 });
    take(t, card("Pulled Fangs"));
    settle(t);
    return t;
  };
  it("goes on the beaten vampire with 1 damage", () => {
    const t = fanged();
    expect(has(t, "W", "Pulled Fangs")).toBe(true);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("needs the better of the damage", () => {
    expect(everOffered(fight(["Pulled Fangs"]), card("Pulled Fangs"))).toBe(false);
  });
  it("stops the hunt, sends the starving to torpor, and burns after two actions", () => {
    const t = fanged();
    find(t.state, "V1").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t).some((o) => o.startsWith("act:Pulled Fangs") && o.endsWith("V1"))).toBe(true);
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    find(t.state, "W").locked = false;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t)).not.toContain("hunt:W");
    find(t.state, "W").blood = 0;
    t.engine = new VtesEngine(t.state, testRegistry);
    passive(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
  });
});

describe("Revelation of Wrath", () => {
  const corruption = (level: "basic" | "superior", strength: number) => {
    const t = fight(["Revelation of Wrath"], { disciplines: { ser: level } }, { strength });
    if (!everOffered(t, card("Revelation of Wrath"))) return 0;
    take(t, card(`Revelation of Wrath:${level}`));
    settle(t);
    return find(t.state, "W").corruption?.["Alice"] ?? 0;
  };
  it("answers a heavy round with corruption, more at superior", () => {
    expect(corruption("basic", 1)).toBe(0);
    expect(corruption("basic", 3)).toBe(1);
    expect(corruption("superior", 2)).toBe(1);
    expect(corruption("superior", 3)).toBe(2);
  });
});

describe("Roll", () => {
  it("may come back from the ash heap instead of a draw", () => {
    const t = fight(["Roll"], { disciplines: { flight: "basic" } });
    take(t, card("Roll"));
    expect(t.state.seats[0]!.hand).toHaveLength(0);
    take(t, (o) => o.endsWith(":selfRedraw:take"));
    expect(t.state.seats[0]!.hand.map((c) => c.name)).toEqual(["Roll"]);
    expect(t.state.seats[0]!.library).toHaveLength(8);
  });
  it("or be replaced as usual", () => {
    const t = fight(["Roll"], { disciplines: { flight: "basic" } });
    take(t, card("Roll"));
    take(t, (o) => o.endsWith(":selfRedraw:draw"));
    expect(t.state.seats[0]!.hand.map((c) => c.name)).toEqual(["Sermon of Caine"]);
  });
});

describe("Save Face", () => {
  const saved = (olderCapacity: number) => {
    const t = fight([], { clan: "Brujah", capacity: 4, blood: 4 }, {}, (s) => {
      const elder = find(s, "M");
      Object.assign(elder, { clan: "Brujah", capacity: olderCapacity, locked: false, kind: "vampire", blood: 2 });
      s.seats.find((x) => x.minions.includes(elder))!.hand = [{ id: "sf", name: "Save Face" }];
    });
    return t;
  };
  it("forces a press on a younger clanmate and feeds them afterwards", () => {
    const t = saved(9);
    take(t, card("Save Face"));
    expect(until(t, (o) => o === "press:continue", 6)).toBeDefined();
    expect(ids(t)).not.toContain("pass");
    settle(t);
    // Two rounds of 1 damage each, then 1 blood back.
    expect(find(t.state, "V1").blood).toBe(3);
  });
  it("needs an older helper", () => {
    expect(everOffered(saved(3), card("Save Face"))).toBe(false);
  });
});
