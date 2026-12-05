/** Combat cards: presses, immunity, random discards, long-range combat (wave 15). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const combat = (state: GameState) =>
  state.frames.find((f): f is CombatFrame => f.kind === "combat");

/** Alice's V1 bleeds, Bob's M blocks; Alice holds `card`. */
function table(card: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const all = Object.fromEntries(
    ["qui", "obf", "dai", "vic", "ser", "pot", "tha", "vis", "aus"].map((d) => [d, "superior"]),
  ) as MinionState["disciplines"];
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1, disciplines: all });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [{ id: "c1", name: card }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, state: GameState, prefix: string, maneuver = false, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(state)) return false;
    const long = maneuver && combat(state)!.range === "close" ? dp.options.find((o) => o.id === "maneuver:credit") : undefined;
    runTrace(engine, [[dp.seat, (long ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

function take(engine: VtesEngine, prefix: string) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${dp.options.map((x) => x.id).join(", ")}`);
  runTrace(engine, [[dp.seat, o.id]]);
}

function drain(engine: VtesEngine, state: GameState, limit = 120): void {
  for (let i = 0; i < limit && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  }
}

const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) =>
    e.type === "DamageInflicted" && e.minion === to ? [`${e.amount}${e.aggravated ? "a" : ""}`] : []);

function strike(name: string, mode: "basic" | "superior", disc?: string, setup?: (s: GameState) => void) {
  const t = table(name, setup);
  const prefix = `play:${name}:${mode}:V1:${disc ? `${disc}:` : ""}`;
  const ok = walkTo(t.engine, t.state, prefix);
  if (!ok) throw new Error(`${name} never offered: ${prefix}`);
  take(t.engine, prefix);
  drain(t.engine, t.state);
  return t.state;
}

/** Pass until `done` holds; presses nothing unless asked. */
function until(engine: VtesEngine, state: GameState, done: () => boolean, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    if (done()) return true;
    const dp = engine.decision();
    if (!dp || !combat(state)) return false;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

const play = (name: string, mode: "basic" | "superior", disc = "") => `play:${name}:${mode}:V1:${disc ? `${disc}:` : ""}`;

function use(t: ReturnType<typeof table>, prefix: string) {
  expect(walkTo(t.engine, t.state, prefix)).toBe(true);
  take(t.engine, prefix);
}

describe("press strikes", () => {
  it("Mighty Grapple [POT]: +1 and a continue press that lapses with the round", () => {
    const t = table("Mighty Grapple");
    use(t, play("Mighty Grapple", "superior"));
    expect(walkTo(t.engine, t.state, "press:continue")).toBe(true);
    expect(dealt(t.state, "M")).toEqual(["2"]);
    take(t.engine, "press:continue");
    expect(until(t.engine, t.state, () => combat(t.state)?.round === 2)).toBe(true);
    expect(walkTo(t.engine, t.state, "press:continue")).toBe(false);
  });
  it("Mighty Grapple [pot] is a press, not a strike", () => {
    const t = table("Mighty Grapple", (s) => { find(s, "V1").disciplines = { pot: "basic" }; });
    expect(walkTo(t.engine, t.state, "strike:hand")).toBe(true);
    expect(ids(t.engine).some((i) => i.startsWith("play:Mighty Grapple:"))).toBe(false);
    expect(walkTo(t.engine, t.state, play("Mighty Grapple", "basic"))).toBe(true);
    expect(combat(t.state)!.step).toBe("press");
  });
  it("Grasp of the Python [SER]: the next round is close and hand strikes only", () => {
    const t = table("Grasp of the Python");
    use(t, play("Grasp of the Python", "superior"));
    expect(walkTo(t.engine, t.state, "press:continue")).toBe(true);
    take(t.engine, "press:continue");
    expect(until(t.engine, t.state, () => combat(t.state)?.round === 2)).toBe(true);
    expect(combat(t.state)!.handStrikesOnly).toBe(true);
    expect(combat(t.state)!.range).toBe("close");
  });
  it("Lead Fist [VIS]: +2, and a press bought with 1 blood", () => {
    const t = table("Lead Fist");
    use(t, play("Lead Fist", "superior"));
    expect(walkTo(t.engine, t.state, "press:paidContinue")).toBe(true);
    expect(dealt(t.state, "M")).toEqual(["3"]);
    const before = find(t.state, "V1").blood;
    take(t.engine, "press:paidContinue");
    expect(find(t.state, "V1").blood).toBe(before - 1);
    expect(until(t.engine, t.state, () => combat(t.state)?.round === 2)).toBe(true);
  });
  it("Lead Fist [tha] buys no press", () => {
    const t = table("Lead Fist");
    use(t, play("Lead Fist", "basic"));
    expect(walkTo(t.engine, t.state, "press:paidContinue")).toBe(false);
    expect(dealt(t.state, "M")).toEqual(["2"]);
  });
});

describe("Ignore the Searing Flames", () => {
  const burning = () => {
    const t = table("Ignore the Searing Flames");
    expect(walkTo(t.engine, t.state, "strike:hand")).toBe(true);
    combat(t.state)!.handStrikesAggravated.opposing = true;
    return t;
  };
  it("[DAI] burns 1 and the aggravated damage is never inflicted", () => {
    const t = burning();
    use(t, play("Ignore the Searing Flames", "superior"));
    drain(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(7);
    expect(find(t.state, "V1").inTorpor).toBe(false);
  });
  it("[ser] mends it as normal damage", () => {
    const t = burning();
    use(t, play("Ignore the Searing Flames", "basic"));
    drain(t.engine, t.state);
    expect(find(t.state, "V1").inTorpor).toBe(false);
    expect(find(t.state, "V1").blood).toBe(7);
  });
  it("is not offered against normal damage", () => {
    const t = table("Ignore the Searing Flames");
    expect(walkTo(t.engine, t.state, "play:Ignore the Searing Flames:")).toBe(false);
  });
});

describe("before range", () => {
  const deck = (s: GameState) => {
    s.seats[1]!.hand = ["b1", "b2", "b3"].map((id) => ({ id, name: "Dead Hand" }));
    s.seats[1]!.library = ["l1", "l2", "l3", "l4"].map((id) => ({ id, name: "Dead Hand" }));
  };
  it("Masque of Judas [AUS][OBF]: two random discards, redrawn after combat", () => {
    const t = table("Masque of Judas", (s) => { deck(s); find(s, "M").capacity = 4; find(s, "M").blood = 4; });
    use(t, play("Masque of Judas", "superior"));
    expect(until(t.engine, t.state, () => t.state.seats[1]!.hand.length === 1)).toBe(true);
    drain(t.engine, t.state);
    expect(t.state.seats[1]!.hand.length).toBe(3);
  });
  it("Masque of Judas is not usable against an older vampire", () => {
    const t = table("Masque of Judas", (s) => { find(s, "M").capacity = 11; });
    expect(walkTo(t.engine, t.state, "play:Masque of Judas:")).toBe(false);
  });
  it("Inner Essence [VIC]: gains 1 blood and discounts the next combat card", () => {
    const t = table("Inner Essence", (s) => { find(s, "V1").blood = 5; });
    use(t, play("Inner Essence", "superior"));
    expect(until(t.engine, t.state, () => find(t.state, "V1").blood === 6)).toBe(true);
    expect(combat(t.state)!.playCostMods).toHaveLength(1);
  });
  it("Fear of the Void Below [DAI]: long range, an end press and a random discard each round", () => {
    const t = table("Fear of the Void Below", deck);
    use(t, play("Fear of the Void Below", "superior"));
    expect(until(t.engine, t.state, () => combat(t.state)?.range === "long")).toBe(true);
    expect(combat(t.state)!.pressesEndOnlyRound?.acting).toBe(1);
    drain(t.engine, t.state);
    expect(t.state.seats[1]!.hand.length).toBe(3);
    expect(t.state.eventLog.some((e) => e.type === "CardDiscarded" && e.seat === "Bob")).toBe(true);
  });
});

describe("Eruption of Vitae", () => {
  const late = () => {
    const t = table("Eruption of Vitae", (s) => {
      s.seats[0]!.hand.push({ id: "x1", name: "Dead Hand" }, { id: "x2", name: "Dead Hand" });
    });
    expect(walkTo(t.engine, t.state, "strike:hand")).toBe(true);
    expect(ids(t.engine).some((i) => i.startsWith("play:Eruption"))).toBe(false); // round 1, close
    const l = table("Eruption of Vitae", (s) => {
      s.seats[0]!.hand.push({ id: "x1", name: "Dead Hand" }, { id: "x2", name: "Dead Hand" });
    });
    expect(walkTo(l.engine, l.state, "pass")).toBe(true);
    combat(l.state)!.round = 2;
    combat(l.state)!.range = "long";
    return l;
  };
  it("[QUI] X=2: 2R aggravated and 2 more normal for 2 blood and 2 cards", () => {
    const t = late();
    expect(walkTo(t.engine, t.state, "play:Eruption of Vitae:superior:V1:2:")).toBe(true);
    take(t.engine, "play:Eruption of Vitae:superior:V1:2:");
    drain(t.engine, t.state);
    expect(dealt(t.state, "M").sort()).toEqual(["2", "2a"]);
    expect(find(t.state, "V1").blood).toBeLessThanOrEqual(5);
  });
});
