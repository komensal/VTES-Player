/** Ohoyo Hopoksia, Ossian, Vivienne Géroux (wave 87). */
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

function board(hand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "independent", disciplines: { ser: "superior" } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function give(t: T, name: string, to: string, seat: string, id: string) {
  t.engine.putPermanentInPlay({ card: { id, name }, seat, attachTo: to, statics: { ...testRegistry[name]!.permanentStatics }, tags: [...(testRegistry[name]!.permanentTags ?? [])] });
  t.engine = new VtesEngine(t.state, testRegistry);
}
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

function ally(t: T, seat: string, name: string, id: string) {
  t.state.seats.find((s) => s.id === seat)!.library.push({ id, name });
  t.engine.putAllyFromZone({ seat, cardId: id, zone: "library" });
  t.engine = new VtesEngine(t.state, testRegistry);
}
const combat = (t: T) => t.state.frames.find((f) => f.kind === "combat") as unknown as { acting: string; opposing: string } | undefined;

describe("Ohoyo Hopoksia (Bastet)", () => {
  const blocked = () => {
    const t = board();
    ally(t, "Bob", "Ohoyo Hopoksia (Bastet)", "oho");
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  it("may lock to fight the acting minion instead of the blocker", () => {
    const t = blocked();
    take(t, (o) => o.endsWith(":guard:yes"));
    expect(combat(t)!.opposing).toBe("oho");
    expect(find(t.state, "oho").locked).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
    settle(t);
    expect(find(t.state, "W").blood).toBe(6);
  });
  it("can stay out", () => {
    const t = blocked();
    take(t, (o) => o.endsWith(":guard:no"));
    expect(combat(t)!.opposing).toBe("W");
  });
});

describe("Ossian", () => {
  const hunting = () => {
    const t = board();
    ally(t, "Alice", "Ossian", "oss");
    return t;
  };
  const rush = (o: string) => o.startsWith("act:Ossian:") && o.endsWith(":W");
  it("is on the Red List and gains life as the foe mends", () => {
    const t = hunting();
    expect(find(t.state, "oss").redList).toBe(true);
    const life = find(t.state, "oss").blood;
    take(t, rush);
    expect(until(t, (o) => o === "strike:hand", 20)).toBeDefined();
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "oss").blood).toBeGreaterThanOrEqual(life + 2 - 1);
  });
  it("silences a foe who used Auspex this action", () => {
    const t = hunting();
    take(t, rush);
    (t.state.frames[0] as unknown as { auspexUsers?: string[] }).auspexUsers = ["W"];
    t.engine = new VtesEngine(t.state, testRegistry);
    const asked: string[] = [];
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("strike:"))) asked.push(dp.seat);
      passive(t);
    }
    expect(asked).toContain("Alice");
    expect(asked).not.toContain("Bob");
  });
});

describe("Vivienne Géroux", () => {
  const held = (seat: string) => {
    const t = board();
    ally(t, seat, "Vivienne Géroux", "viv");
    return t;
  };
  const owner = (t: T) => t.state.seats.find((s) => s.minions.some((m) => m.id === "viv"))!.id;
  it("can be given away by her controller's vampire", () => {
    const t = held("Alice");
    expect(find(t.state, "viv").disciplines.cel).toBe("basic");
    take(t, (o) => o === "act:Vivienne Géroux:viv:give:V1:Bob");
    settle(t);
    expect(owner(t)).toBe("Bob");
  });
  it("can be stolen by another Methuselah's vampire", () => {
    const t = held("Bob");
    expect(ids(t).some((o) => o.includes(":give:"))).toBe(false);
    take(t, (o) => o === "act:Vivienne Géroux:viv:stealMe:V1:Bob");
    settle(t);
    expect(owner(t)).toBe("Alice");
  });
});
