/** Allies rewritten to their printed text (wave 20). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

/** Put the compiled ally into a seat; `replace` swaps out a fixture minion. */
function addAlly(state: GameState, seat: SeatId, name: string, id: string, life?: number): MinionState {
  const stats = testRegistry[name]!.allyEntry!("basic");
  const m = makeAlly(id, seat, stats.life, { name, strength: stats.strength, bleedAmount: stats.bleed });
  if (life !== undefined) m.blood = life;
  m.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === seat)!.minions.push(m);
  return m;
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

/** Alice's V1 bleeds and `blocker` blocks; stops as soon as combat exists. */
function blockWith(t: ReturnType<typeof start>, blocker: string) {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", `block:${blocker}`],
  ]);
  for (let i = 0; i < 12 && !combat(t.state); i++) passive(t.engine);
  expect(combat(t.state)).toBeDefined();
}

function walkTo(t: ReturnType<typeof start>, prefix: string): boolean {
  for (let i = 0; i < 80; i++) {
    if (ids(t.engine).some((x) => x.startsWith(prefix))) return true;
    if (!combat(t.state)) return false;
    passive(t.engine);
  }
  return false;
}

/** Put the table at the start of Bob's unlock phase and play through it. */
function toBobsTurn(t: ReturnType<typeof start>) {
  const turn = t.state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
  const engine = new VtesEngine(t.state, testRegistry);
  for (let i = 0; i < 20 && (turn.phase as string) !== "minion"; i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass" || o.id === "end") ?? dp.options[0]!).id]]);
  }
}

describe("Asanbonsam Ghoul", () => {
  it("has +1 intercept against a directed action and opens that combat at close range", () => {
    const t = start((s) => void addAlly(s, "Bob", "Asanbonsam Ghoul", "ag"));
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(currentIntercept(t.state, action(t.state).actionId, "ag")).toBe(1);
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:ag"]]);
    for (let i = 0; i < 12 && !combat(t.state); i++) passive(t.engine);
    expect(combat(t.state)!.range).toBe("close");
    expect(walkTo(t, "maneuver")).toBe(false);
  });

  it("has no intercept against a hunt", () => {
    const t = start((s) => void addAlly(s, "Bob", "Asanbonsam Ghoul", "ag"));
    runTrace(t.engine, [["Alice", "hunt:V1"]]);
    expect(currentIntercept(t.state, action(t.state).actionId, "ag")).toBe(0);
  });
});

describe("Black Spiral Buddy", () => {
  it("is granted the extra strike in the first round only", () => {
    const t = start((s) => void addAlly(s, "Bob", "Black Spiral Buddy", "bs"));
    blockWith(t, "bs");
    expect(combat(t.state)!.additionalStrikes.opposing).toBe(1);
    expect(combat(t.state)!.additionalStrikes.acting).toBe(0);
  });

  it("gains 1 life in its unlock phase below 3, not at 3", () => {
    for (const [life, after] of [[2, 3], [3, 3]] as const) {
      const t = start((s) => void addAlly(s, "Bob", "Black Spiral Buddy", "bs", life));
      toBobsTurn(t);
      expect(find(t.state, "bs").blood).toBe(after);
    }
  });
});

describe("Harzomatuili", () => {
  it("burns 1 life for +1 intercept, once, in a directed action", () => {
    const t = start((s) => {
      addAlly(s, "Bob", "Harzomatuili", "hz");
      find(s, "V1").attached.push({ card: { id: "st", name: "st" }, locked: false, usedThisPhase: false, statics: { stealth: 2 }, tags: [] });
    });
    runTrace(t.engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:hz"]]);
    const option = "ability:Harzomatuili:hz:interceptForLife";
    for (let i = 0; i < 8 && !ids(t.engine).includes(option); i++) passive(t.engine);
    runTrace(t.engine, [["Bob", option]]);
    expect(find(t.state, "hz").blood).toBe(3);
    expect(currentIntercept(t.state, action(t.state).actionId, "hz")).toBe(1);
    for (let i = 0; i < 6 && t.state.frames.some((f) => f.kind === "action"); i++) {
      expect(ids(t.engine)).not.toContain(option);
      passive(t.engine);
    }
  });
});

describe("Hellhound", () => {
  it("cannot take actions", () => {
    const t = start((s) => void addAlly(s, "Alice", "Hellhound", "hh"));
    expect(ids(t.engine)).toContain("bleed:V1");
    expect(ids(t.engine).filter((i) => i.includes(":hh"))).toEqual([]);
  });

  it("gains 1 life in its unlock phase from 1", () => {
    const t = start((s) => void addAlly(s, "Bob", "Hellhound", "hh", 1));
    toBobsTurn(t);
    expect(find(t.state, "hh").blood).toBe(2);
  });
});

describe("Ghouled Street Thug", () => {
  it("plays basic Potence as a 2-capacity vampire", () => {
    const stats = testRegistry["Ghouled Street Thug"]!.allyEntry!("basic");
    expect(stats.disciplines).toEqual({ pot: "basic" });
    expect(stats.playsAsCapacity).toBe(2);
  });

  it("can strike for 1 ranged damage", () => {
    const t = start((s) => void addAlly(s, "Bob", "Ghouled Street Thug", "gt"));
    blockWith(t, "gt");
    expect(walkTo(t, "ability:Ghouled Street Thug:gt:")).toBe(true);
  });
});

describe("Rafastio Ghoul", () => {
  it("meets a capacity requirement of 3 with only 2 life", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    const stats = testRegistry["Rafastio Ghoul"]!.allyEntry!("basic");
    expect(stats.life).toBe(2);
    expect(stats.playsAsCapacity).toBe(3);
    const ghoul = makeAlly("rg", "Alice", stats.life, { playsAsCapacity: stats.playsAsCapacity! });
    const need = (requiresCapacity: number) => meetsRequirements(ghoul, { requiresCapacity } as never);
    expect(need(3)).toBe(true);
    expect(need(4)).toBe(false);
  });
});

describe("Gargoyle Slave", () => {
  const offered = (life: number) => {
    const t = start((s) => void addAlly(s, "Alice", "Gargoyle Slave", "gs", life));
    return ids(t.engine).filter((i) => i.startsWith("act:Gargoyle Slave:"));
  };

  it("may gain life as an action only while below 3, and only itself", () => {
    expect(offered(3)).toEqual([]);
    expect(offered(2)).toHaveLength(1);
  });
});

describe("Giulia Giovanni Abruzzina", () => {
  const run = (clan: string) => {
    const t = start((s) => {
      find(s, "V1").clan = clan;
      addAlly(s, "Alice", "Giulia Giovanni Abruzzina", "gg");
    });
    blockWith(t, "M");
    return { t, found: walkTo(t, "ability:Giulia Giovanni Abruzzina:gg:lockClose") };
  };

  it("locks to set close range when a Giovanni of yours is fighting", () => {
    const { t, found } = run("Giovanni");
    expect(found).toBe(true);
    runTrace(t.engine, [[t.engine.decision()!.seat, "ability:Giulia Giovanni Abruzzina:gg:lockClose"]]);
    expect(find(t.state, "gg").locked).toBe(true);
    expect(combat(t.state)!.range).toBe("close");
  });

  it("is not offered for any other clan", () => {
    expect(run("Brujah").found).toBe(false);
  });
});
