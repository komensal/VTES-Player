/** Combat cards that stay with the combatant (wave 88). */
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
/** Walks the fight, reporting whether an option was ever offered. */
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

/** V1 bleeds and W blocks. */
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "sabbat", disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, sect: "camarilla", disciplines: {}, ...w });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
/** The Black Beast prints a clan icon. */
const beastBearer = { clan: "Salubri antitribu" };
const has = (t: T, id: string, name: string) => find(t.state, id).attached.some((p) => p.card.name === name);

describe("The Black Beast", () => {
  const beast = (o: string) => o.startsWith("play:The Black Beast");
  it("adds strength against the Camarilla and burns for a press", () => {
    const t = fight(["The Black Beast"], beastBearer);
    take(t, beast);
    take(t, (o) => o.startsWith("ability:The Black Beast"));
    expect(has(t, "V1", "The Black Beast")).toBe(false);
    expect(until(t, (o) => o === "press:continue", 4)).toBeDefined();
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("is not usable against another sect, nor twice", () => {
    expect(everOffered(fight(["The Black Beast"], beastBearer, { sect: "sabbat" }), beast)).toBe(false);
    const t = fight(["The Black Beast", "The Black Beast"], beastBearer);
    take(t, beast);
    expect(everOffered(t, beast)).toBe(false);
  });
});

describe("Gemini's Mirror", () => {
  const mirror = (o: string) => o.startsWith("play:Gemini's Mirror:superior");
  it("flips for the strike against its user, once per combat", () => {
    const t = fight(["Gemini's Mirror", "Gemini's Mirror"], { disciplines: { obf: "superior" } });
    take(t, mirror);
    for (let i = 0; i < 20 && !ids(t).includes("strike:hand"); i++) {
      expect(ids(t).some(mirror)).toBe(false);
      passive(t);
    }
    for (let i = 0; i < 12 && !t.state.eventLog.some((e) => e.type === "CoinFlipped"); i++) passive(t);
    const flip = t.state.eventLog.find((e) => e.type === "CoinFlipped");
    expect(flip).toBeDefined();
    settle(t);
    // Cost 1, and the strike lands only if the flip came up heads.
    expect(find(t.state, "V1").blood).toBe(flip?.type === "CoinFlipped" && flip.tails ? 5 : 4);
    expect(find(t.state, "W").blood).toBe(5);
  });
  it("keeps the basic version a dodge", () => {
    const t = fight(["Gemini's Mirror"], { disciplines: { obf: "basic" } });
    expect(everOffered(t, mirror)).toBe(false);
  });
});

describe("Disguised Weapon", () => {
  const disguise = (o: string) => o.startsWith("play:Disguised Weapon");
  it("equips a weapon from hand before range, paying for it", () => {
    const t = fight(["Disguised Weapon", ".44 Magnum"], { disciplines: { obf: "basic" } });
    take(t, disguise);
    expect(until(t, (o) => o.startsWith("strike:"), 20)).toBeDefined();
    expect(has(t, "V1", ".44 Magnum")).toBe(true);
    expect(t.state.seats[0]!.pool).toBe(18);
  });
  it("needs a weapon in hand", () => {
    expect(everOffered(fight(["Disguised Weapon"], { disciplines: { obf: "superior" } }), disguise)).toBe(false);
  });
  it("is usable at the strike only at superior", () => {
    const atStrike = (level: "basic" | "superior") => {
      const t = fight(["Disguised Weapon", ".44 Magnum"], { disciplines: { obf: level } });
      expect(until(t, (o) => o === "strike:hand", 20)).toBeDefined();
      return ids(t).some(disguise);
    };
    expect(atStrike("superior")).toBe(true);
    expect(atStrike("basic")).toBe(false);
  });
});

describe("Darkness Within", () => {
  const dark = (o: string) => o.startsWith("play:Darkness Within:basic");
  it("draws blood each round and returns half when combat ends", () => {
    const t = fight(["Darkness Within"], { disciplines: { obt: "basic" } });
    take(t, dark);
    settle(t);
    // 6 - 1 cost - 1 damage + 1 returned; the foe: 6 - 1 damage - 1 drawn.
    expect(find(t.state, "V1").blood).toBe(5);
    expect(find(t.state, "W").blood).toBe(4);
    expect(has(t, "V1", "Darkness Within")).toBe(false);
  });
});

describe("Eye of Unforgiving Heaven", () => {
  const eye = (level: string) => (o: string) => o.startsWith(`play:Eye of Unforgiving Heaven:${level}`);
  it("sears both vampires and their demon retainers", () => {
    const t = fight(["Eye of Unforgiving Heaven"], { disciplines: { aus: "superior", val: "superior" } });
    find(t.state, "W").attached.push({ card: { id: "imp", name: "Sermon of Caine" }, locked: false, usedThisPhase: false, statics: {}, tags: ["retainer", "demon"], life: 3 });
    take(t, eye("superior"));
    settle(t);
    const w = find(t.state, "W");
    expect(w.attached.find((p) => p.card.id === "imp")!.life).toBe(1);
    expect(w.inTorpor).toBe(true);
    expect(find(t.state, "V1").inTorpor).toBe(false);
  });
  it("pays 2 pool when the striker burns", () => {
    const t = fight(["Eye of Unforgiving Heaven"], { disciplines: { aus: "basic", val: "basic" } });
    expect(until(t, eye("basic"), 20)).toBeDefined();
    find(t.state, "V1").blood = 0;
    take(t, eye("basic"));
    const pool = t.state.seats[0]!.pool;
    settle(t);
    expect(t.state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(false);
    expect(t.state.seats[0]!.pool).toBe(pool + 2);
  });
  it("needs both disciplines", () => {
    expect(everOffered(fight(["Eye of Unforgiving Heaven"], { disciplines: { aus: "superior" } }), eye(""))).toBe(false);
  });
});
