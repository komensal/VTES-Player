/** Weapons and equipment rewritten to their printed text (wave 18). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, playCostFor } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

const combat = (state: GameState) => state.frames.find((f): f is CombatFrame => f.kind === "combat");

function equip(state: GameState, minion: string, id: string, name: string, counters?: number): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
    ...(counters === undefined ? {} : { counters }),
  };
  find(state, minion).attached.push(p);
  return p;
}

/** Alice's V1 bleeds, Bob's M blocks. */
function table(setup: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [];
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

function walkTo(engine: VtesEngine, state: GameState, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(state)) return false;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}

function take(engine: VtesEngine, prefix: string) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${dp.options.map((x) => x.id).join(", ")}`);
  runTrace(engine, [[dp.seat, o.id]]);
}

function drain(engine: VtesEngine, state: GameState, limit = 160): void {
  for (let i = 0; i < limit && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  }
}

const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === to ? [e.amount] : []));

const strikeWith = (t: ReturnType<typeof table>, name: string, id: string, action = "strike") => {
  const option = `ability:${name}:${id}:${action}`;
  expect(walkTo(t.engine, t.state, option)).toBe(true);
  take(t.engine, option);
};

describe("Bundi", () => {
  it("strikes for strength+1 and guards 1 damage against a melee weapon strike", () => {
    const t = table((s) => equip(s, "V1", "b", "Bundi"));
    strikeWith(t, "Bundi", "b");
    drain(t.engine, t.state);
    expect(dealt(t.state, "M")).toEqual([2]);

    const vs = table((s) => {
      equip(s, "V1", "x", "Joumlon's Axe");
      equip(s, "M", "b", "Bundi");
    });
    strikeWith(vs, "Joumlon's Axe", "x");
    drain(vs.engine, vs.state);
    expect(dealt(vs.state, "M")).toEqual([1]);
  });

  it("does not guard against a plain hand strike", () => {
    const t = table((s) => equip(s, "M", "b", "Bundi"));
    drain(t.engine, t.state);
    expect(dealt(t.state, "M")).toEqual([1]);
  });
});

describe("Blood Shield", () => {
  it("prevents 1 strike damage once a round; a young hand striker burns 2 blood", () => {
    const run = (capacity: number) => {
      const t = table((s) => {
        Object.assign(find(s, "V1"), { capacity, blood: capacity });
        equip(s, "M", "bs", "Blood Shield");
        find(s, "M").strength = 1;
        find(s, "V1").strength = 2;
      });
      expect(walkTo(t.engine, t.state, "ability:Blood Shield:bs:preventSelf")).toBe(true);
      const before = find(t.state, "V1").blood;
      take(t.engine, "ability:Blood Shield:bs:preventSelf");
      const after = find(t.state, "V1").blood;
      expect(ids(t.engine).some((i) => i.startsWith("ability:Blood Shield:"))).toBe(false);
      return before - after;
    };
    expect(run(6)).toBe(2);
    expect(run(9)).toBe(0);
  });
});

describe("The Crimson Sentinel", () => {
  it("gains a soul counter after inflicting damage, and hits harder with them", () => {
    const t = table((s) => equip(s, "V1", "cs", "The Crimson Sentinel"));
    strikeWith(t, "The Crimson Sentinel", "cs");
    drain(t.engine, t.state);
    expect(dealt(t.state, "M")).toEqual([2]);
    expect(find(t.state, "V1").attached[0]!.counters).toBe(1);

    const loaded = table((s) => equip(s, "V1", "cs", "The Crimson Sentinel", 2));
    strikeWith(loaded, "The Crimson Sentinel", "cs");
    drain(loaded.engine, loaded.state);
    expect(dealt(loaded.state, "M")).toEqual([4]);
  });
});

describe("Joumlon's Axe", () => {
  it("cancels an opposing grapple, and not once another strike is chosen", () => {
    const t = table((s) => {
      equip(s, "M", "ax", "Joumlon's Axe");
      Object.assign(find(s, "V1"), { disciplines: { pot: "superior" } });
      s.seats[0]!.hand = [{ id: "g", name: "Immortal Grapple" }];
    });
    expect(walkTo(t.engine, t.state, "play:Immortal Grapple:")).toBe(true);
    take(t.engine, "play:Immortal Grapple:");
    expect(walkTo(t.engine, t.state, "ability:Joumlon's Axe:ax:cancelkw")).toBe(true);
    take(t.engine, "ability:Joumlon's Axe:ax:cancelkw");
    expect(combat(t.state)!.committedStrike.opposing).toBe("ax");
    expect(combat(t.state)!.handStrikesOnly ?? false).toBe(false);
  });
});

describe("Argent Baton", () => {
  it("burns 4 life from a werewolf with a ranged strike, offered only against one", () => {
    const plain = table((s) => equip(s, "V1", "ab", "Argent Baton"));
    expect(walkTo(plain.engine, plain.state, "ability:Argent Baton:ab:strike")).toBe(true);
    expect(ids(plain.engine)).not.toContain("ability:Argent Baton:ab:burnLife");

    const wolf = table((s) => {
      equip(s, "V1", "ab", "Argent Baton");
      const bob = s.seats[1]!;
      bob.minions[bob.minions.findIndex((m) => m.id === "M")] = makeAlly("M", "Bob", 6, { strength: 1 });
      find(s, "M").attached.push({ card: { id: "M", name: "M" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
    });
    strikeWith(wolf, "Argent Baton", "ab", "burnLife");
    drain(wolf.engine, wolf.state);
    expect(find(wolf.state, "M").blood).toBe(2);
  });
});

describe("The Ankara Citadel", () => {
  it("halves blood costs, rounded down, but not for action modifiers", () => {
    const state = threeSeatGame();
    equip(state, "V1", "an", "The Ankara Citadel, Turkey");
    const v = find(state, "V1");
    const price = (bloodCost: number, types: string[]) =>
      playCostFor(state, { bloodCost, poolCost: 0, types } as never, v, null, null).blood;
    expect(price(3, ["combat"])).toBe(1);
    expect(price(4, ["reaction"])).toBe(2);
    expect(price(3, ["actionModifier"])).toBe(3);
  });
});
