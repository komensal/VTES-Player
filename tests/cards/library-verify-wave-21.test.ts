/** More allies rewritten to their printed text (wave 21). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, isInfernal, playCostFor } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function addAlly(state: GameState, seat: SeatId, name: string, id: string, life?: number): MinionState {
  const stats = testRegistry[name]!.allyEntry!("basic");
  const m = makeAlly(id, seat, stats.life, {
    name,
    strength: stats.strength,
    bleedAmount: stats.bleed,
    ...(stats.disciplines ? { disciplines: stats.disciplines } : {}),
  });
  if (life !== undefined) m.blood = life;
  m.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === seat)!.minions.push(m);
  return m;
}

function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(state, minion).attached.push(p);
}

const combat = (state: GameState) => state.frames.find((f): f is CombatFrame => f.kind === "combat");
const action = (state: GameState) => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action");
  return f;
};
const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function passive(engine: VtesEngine) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(engine, [[dp.seat, o.id]]);
}

function start(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1 });
  state.seats[0]!.hand = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function blockWith(t: ReturnType<typeof start>, blocker: string) {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", `block:${blocker}`],
  ]);
  for (let i = 0; i < 12 && !combat(t.state); i++) passive(t.engine);
  expect(combat(t.state)).toBeDefined();
}

function drain(t: ReturnType<typeof start>) {
  for (let i = 0; i < 120 && combat(t.state); i++) passive(t.engine);
}

function walkTo(t: ReturnType<typeof start>, prefix: string): boolean {
  for (let i = 0; i < 80; i++) {
    if (ids(t.engine).some((x) => x.startsWith(prefix))) return true;
    if (!combat(t.state)) return false;
    passive(t.engine);
  }
  return false;
}

function throughBobsUnlock(t: ReturnType<typeof start>) {
  const turn = t.state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
  const engine = new VtesEngine(t.state, testRegistry);
  for (let i = 0; i < 30 && (turn.phase as string) !== "minion"; i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass" || o.id === "end") ?? dp.options[0]!).id]]);
  }
}

const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === to ? [e.amount] : []));

/** The ally blocks V1's bleed and the combat is played out. */
function fight(name: string, setup: (s: GameState) => void = () => {}) {
  const t = start((s) => {
    addAlly(s, "Bob", name, "x");
    setup(s);
  });
  blockWith(t, "x");
  drain(t);
  return t;
}

describe("damage limits", () => {
  it("Walks-With-Might takes 1 less from each strike", () => {
    expect(dealt(fight("Walks-With-Might").state, "x")).toEqual([]);
    expect(dealt(fight("Walks-With-Might", (s) => (find(s, "V1").strength = 3)).state, "x")).toEqual([2]);
  });

  it("Walks-With-Might makes only its controller's masters cost 1 more", () => {
    const t = start((s) => void addAlly(s, "Alice", "Walks-With-Might", "x"));
    const price = (seat: SeatId) =>
      playCostFor(t.state, { name: "m", bloodCost: 0, poolCost: 1, types: ["master"] } as never, null, null, null, null, seat).pool;
    expect(price("Alice")).toBe(2);
    expect(price("Bob")).toBe(1);
  });

  it("Nephandus is spared 1 from the opposing minion but not from environmental damage", () => {
    expect(dealt(fight("Nephandus", (s) => (find(s, "V1").strength = 2)).state, "x")).toEqual([1]);
    const t = start((s) => void addAlly(s, "Bob", "Nephandus", "x"));
    t.engine.applyEnvironmentalDamage("x", 1, false);
    expect(dealt(t.state, "x")).toEqual([1]);
  });

  it("Werewolf Pack ignores a melee weapon but not a hand", () => {
    expect(dealt(fight("Werewolf Pack").state, "x")).toEqual([1]);
    const t = start((s) => {
      addAlly(s, "Bob", "Werewolf Pack", "x");
      equip(s, "V1", "ax", "Joumlon's Axe");
    });
    blockWith(t, "x");
    expect(walkTo(t, "ability:Joumlon's Axe:ax:strike")).toBe(true);
    runTrace(t.engine, [["Alice", "ability:Joumlon's Axe:ax:strike"]]);
    drain(t);
    expect(dealt(t.state, "x")).toEqual([]);
  });

  it("Remnant strikes with strength plus life and ignores damage above 2", () => {
    const t = fight("Remnant of the Endless Storm", (s) => (find(s, "V1").strength = 5));
    expect(dealt(t.state, "V1")[0]).toBe(6);
    expect(dealt(t.state, "x")).toEqual([2]);
  });
});

describe("fighting allies", () => {
  it("Renegade Garou and High Top get the additional strike every round", () => {
    for (const name of ["Renegade Garou", "High Top"]) {
      const t = start((s) => void addAlly(s, "Bob", name, "x"));
      blockWith(t, "x");
      expect(combat(t.state)!.additionalStrikes.opposing).toBe(1);
    }
    const t = start((s) => void addAlly(s, "Bob", "High Top", "x"));
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(currentIntercept(t.state, action(t.state).actionId, "x")).toBe(1);
  });

  it("Rock Cat stops a small vampire striking in round one, not a larger one", () => {
    const run = (capacity: number) => {
      const t = start((s) => {
        addAlly(s, "Bob", "Rock Cat", "x");
        Object.assign(find(s, "V1"), { capacity, blood: capacity });
      });
      blockWith(t, "x");
      return combat(t.state)!.cannotStrikeRound?.acting ?? false;
    };
    expect(run(3)).toBe(true);
    expect(run(4)).toBe(false);
  });

  it("Order of Hermes Cabal rushes only another Methuselah's Tremere", () => {
    const t = start((s) => {
      addAlly(s, "Alice", "Order of Hermes Cabal", "x");
      find(s, "V1").clan = "Tremere";
      find(s, "M").clan = "Tremere";
    });
    expect(ids(t.engine).filter((i) => i.startsWith("act:Order of Hermes Cabal:"))).toEqual(["act:Order of Hermes Cabal:x:M"]);
  });

  it("Talaq and Scapelli can use their printed ranged strikes", () => {
    for (const name of ["Talaq, The Immortal", 'Scapelli, The Family "Mechanic"']) {
      const t = start((s) => void addAlly(s, "Bob", name, "x"));
      blockWith(t, "x");
      expect(walkTo(t, `ability:${name}:x:`)).toBe(true);
    }
    expect(testRegistry["Talaq, The Immortal"]!.allyEntry!("basic").playsAsCapacity).toBe(3);
  });

  it("Wendell adds 2 damage with a melee weapon", () => {
    const strike = (name: string) => {
      const t = start((s) => {
        addAlly(s, "Alice", name, "x");
        equip(s, "x", "ax", "Joumlon's Axe");
      });
      runTrace(t.engine, [["Alice", "bleed:x"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
      for (let i = 0; i < 12 && !combat(t.state); i++) passive(t.engine);
      expect(walkTo(t, "ability:Joumlon's Axe:ax:strike")).toBe(true);
      runTrace(t.engine, [["Alice", "ability:Joumlon's Axe:ax:strike"]]);
      drain(t);
      return dealt(t.state, "M")[0]!;
    };
    // Both have strength 0, so the whole difference is the printed bonus.
    expect(strike("Wendell Delburton") - strike("Talaq, The Immortal")).toBe(2);
  });

  it("Wendell deals 2 unpreventable damage to its controller's vampire each unlock", () => {
    const t = start((s) => void addAlly(s, "Bob", "Wendell Delburton", "x"));
    throughBobsUnlock(t);
    const bobsHits = t.state.seats[1]!.minions.flatMap((m) => dealt(t.state, m.id));
    expect(bobsHits).toEqual([2]);
  });
});

describe("Herald of Topheth", () => {
  it("is infernal and stays locked through the unlock sweep", () => {
    const t = start((s) => {
      addAlly(s, "Bob", "Herald of Topheth", "x").locked = true;
    });
    expect(isInfernal(find(t.state, "x"))).toBe(true);
    throughBobsUnlock(t);
    expect(find(t.state, "x").locked).toBe(true);
  });
});

describe("Succubus", () => {
  it("steals from any other minion, her controller's included", () => {
    const t = start((s) => void addAlly(s, "Alice", "Succubus", "x"));
    const acts = ids(t.engine).filter((i) => i.startsWith("act:Succubus:"));
    expect(acts.some((i) => i.includes("blood:M"))).toBe(true);
    expect(acts.some((i) => i.includes("blood:V1"))).toBe(true);
    expect(acts.some((i) => i.includes("blood:x"))).toBe(false);
  });

  it("burns 1 life for +1 bleed once a turn, only while she bleeds", () => {
    const t = start((s) => void addAlly(s, "Alice", "Succubus", "x"));
    const option = "ability:Succubus:x:bleedForLife";
    expect(ids(t.engine)).not.toContain(option);
    runTrace(t.engine, [["Alice", "bleed:x"]]);
    expect(ids(t.engine)).toContain(option);
    runTrace(t.engine, [["Alice", option]]);
    expect(find(t.state, "x").blood).toBe(2);
    expect(ids(t.engine)).not.toContain(option);
  });
});
