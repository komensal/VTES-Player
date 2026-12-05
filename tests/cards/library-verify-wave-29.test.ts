/** Paths, locations and one-shot masters (wave 29). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "master", masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = ReturnType<typeof start>;

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
}

/** Restart the engine on the same table in another seat's phase. */
function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: false, unlockAbilitiesDone: false, masterActionsLeft: 1, ...over });
  for (const s of t.state.seats) for (const p of s.permanents) { p.phaseUses = 0; p.usedThisPhase = false; }
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const inPlay = (t: T, name: string) => t.state.seats[0]!.permanents.find((p) => p.card.name === name);
const uncontrolled = (s: GameState, over: Partial<MinionState>[]) => {
  s.seats[0]!.uncontrolled = over.map((o, i) => ({
    card: { ...find(s, "V1"), id: `u${i}`, name: `U${i}`, attached: [], ...o },
    counters: 0,
  }));
};

describe("the Path masters", () => {
  for (const [name, clan] of [
    ["The Path of Blood", "Banu Haqim"],
    ["The Path of Bone", "Giovanni"],
    ["The Path of Harmony", "Ahrimane"],
    ["The Path of Retribution", "Salubri antitribu"],
    ["The Path of the Feral Heart", "Gangrel antitribu"],
  ] as const) {
    it(`${name} stays in play and costs the vampire who burns it 1 damage`, () => {
      const t = start(name, (s) => void (find(s, "V1").clan = clan));
      play(t);
      expect(inPlay(t, name)?.statics.playCostMod?.requiresClan).toEqual([clan]);
      find(t.state, "M").blood = 3;
      const next = phase(t, "Bob", "minion");
      const burn = ids(next).find((i) => i.startsWith(`act:${name}:`) && i.endsWith(":M"))!;
      runTrace(next.engine, [["Bob", burn]]);
      for (let i = 0; i < 20 && next.state.frames.length > 1; i++) passive(next);
      expect(inPlay(next, name)).toBeUndefined();
      expect(find(next.state, "M").blood).toBe(2);
    });
  }
});

describe("Ventrue masters", () => {
  it("Directorate Assembly gives every Ventrue a vote", () => {
    const t = start("Ventrue Directorate Assembly", (s) => void (find(s, "V1").clan = "Ventrue"));
    play(t);
    expect(inPlay(t, "Ventrue Directorate Assembly")?.aura).toMatchObject({ scope: "global", clan: "Ventrue", votes: 1 });
  });

  it("Ventrue Investment starts with one blood per Ventrue antitribu and pays pool", () => {
    expect(plays(start("Ventrue Investment"))).toEqual([]);
    const t = start("Ventrue Investment", (s) => {
      find(s, "V1").clan = "Ventrue antitribu";
      s.seats[0]!.minions.push({ ...find(s, "V1"), id: "V2", name: "V2", attached: [] });
    });
    play(t);
    expect(inPlay(t, "Ventrue Investment")?.counters).toBe(2);
    const next = phase(t, "Alice", "master");
    const pool = next.state.seats[0]!.pool;
    runTrace(next.engine, [["Alice", abilities(next, "Ventrue Investment")[0]!]]);
    expect([next.state.seats[0]!.pool, inPlay(next, "Ventrue Investment")?.counters]).toEqual([pool + 1, 1]);
  });
});

describe("Weeping Stone", () => {
  it("adds hand size and feeds only a Black Hand vampire", () => {
    const t = start("Weeping Stone");
    const before = handSizeOf(t.state, "Alice");
    play(t);
    expect(handSizeOf(t.state, "Alice")).toBe(before + 1);
    find(t.state, "V1").blood = 1;
    let next = phase(t, "Alice", "unlock");
    expect(abilities(next, "Weeping Stone")).toEqual([]);
    find(t.state, "V1").blackHand = true;
    find(t.state, "V1").usedHuntingGroundThisTurn = true;
    next = phase(t, "Alice", "unlock");
    for (let i = 0; i < 10 && abilities(next, "Weeping Stone").length === 0; i++) passive(next);
    runTrace(next.engine, [["Alice", abilities(next, "Weeping Stone")[0]!]]);
    expect(find(next.state, "V1").blood).toBe(2);
  });

  it("is burnable by Assamites only", () => {
    const t = start("Weeping Stone");
    play(t);
    const acts = () => ids(phase(t, "Bob", "minion")).filter((i) => i.startsWith("act:Weeping Stone:"));
    expect(acts()).toEqual([]);
    find(t.state, "M").clan = "Banu Haqim";
    expect(acts().length).toBeGreaterThan(0);
  });
});

describe("Twisted Forest and Nosferatu Kingdom", () => {
  it("Twisted Forest sneaks only a Gangrel antitribu", () => {
    const offered = (clan: string) => {
      const t = start("Twisted Forest", (s) => void (find(s, "V1").clan = "Gangrel antitribu"));
      play(t);
      find(t.state, "V1").clan = clan;
      const next = phase(t, "Alice", "minion");
      runTrace(next.engine, [["Alice", "bleed:V1"]]);
      for (let i = 0; i < 12 && !ids(next).includes("block:M"); i++) passive(next);
      runTrace(next.engine, [["Bob", "block:M"]]);
      for (let i = 0; i < 4; i++) {
        if (abilities(next, "Twisted Forest").length > 0) return true;
        passive(next);
      }
      return false;
    };
    expect(offered("Gangrel antitribu")).toBe(true);
    expect(offered("Gangrel")).toBe(false);
  });

  it("Nosferatu Kingdom feeds an uncontrolled Nosferatu antitribu", () => {
    const t = start("Nosferatu Kingdom", (s) => {
      find(s, "V1").clan = "Nosferatu antitribu";
      uncontrolled(s, [{ clan: "Nosferatu antitribu" }, { clan: "Nosferatu" }]);
    });
    play(t);
    const next = phase(t, "Alice", "influence", { transfersLeft: 0 });
    expect(abilities(next, "Nosferatu Kingdom")).toHaveLength(1);
    runTrace(next.engine, [["Alice", abilities(next, "Nosferatu Kingdom")[0]!]]);
    expect(next.state.seats[0]!.uncontrolled.map((u) => u.counters)).toEqual([1, 0]);
  });
});

describe("Police Department", () => {
  it("locks to cancel a press to continue", () => {
    const t = start("Police Department");
    play(t);
    const next = phase(t, "Alice", "minion");
    runTrace(next.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 12 && !ids(next).includes("block:M"); i++) passive(next);
    runTrace(next.engine, [["Bob", "block:M"]]);
    for (let i = 0; i < 12 && !next.state.frames.some((f) => f.kind === "combat"); i++) passive(next);
    const cf = next.state.frames.find((f) => f.kind === "combat")!;
    if (cf.kind !== "combat") throw new Error("no combat");
    cf.pressesCombat.opposing = 1;
    for (let i = 0; i < 30 && !ids(next).includes("press:continue"); i++) {
      expect(abilities(next, "Police Department")).toEqual([]);
      passive(next);
    }
    runTrace(next.engine, [["Bob", "press:continue"]]);
    for (let i = 0; i < 6 && abilities(next, "Police Department").length === 0; i++) passive(next);
    runTrace(next.engine, [["Alice", abilities(next, "Police Department")[0]!]]);
    expect(ids(next)).toContain("press:end");
    expect(inPlay(next, "Police Department")?.locked).toBe(true);
  });
});

describe("one-shot masters", () => {
  it("Coroner's Contact fetches a Samedi with 1 blood", () => {
    const t = start("Coroner's Contact", (s) => {
      s.seats[0]!.crypt = ["Samedi", "Brujah"].map((clan, i) => ({ ...find(s, "V1"), id: `k${i}`, name: clan, clan, attached: [] }));
      s.seats[0]!.uncontrolled = [];
    });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 10 && !ids(t).some((x) => x.includes(":cryptFind:")); i++) passive(t);
    const finds = ids(t).filter((x) => x.includes(":cryptFind:"));
    expect(finds).toHaveLength(2); // the Samedi, or nothing
    runTrace(t.engine, [["Alice", finds.find((x) => x.endsWith(":k0"))!]]);
    expect(t.state.seats[0]!.uncontrolled.map((u) => [u.card.id, u.counters])).toEqual([["k0", 1]]);
  });

  it("Zillah's Valley only feeds capacity 8 or more", () => {
    const t = start("Zillah's Valley", (s) => uncontrolled(s, [{ capacity: 7 }, { capacity: 8 }]));
    expect(plays(t)).toHaveLength(1);
    play(t);
    expect(t.state.seats[0]!.uncontrolled.map((u) => u.counters)).toEqual([0, 4]);
  });

  it("Svadharma feeds only a Ravnos", () => {
    expect(plays(start("Svadharma"))).toEqual([]);
    const t = start("Svadharma", (s) => void Object.assign(find(s, "V1"), { clan: "Ravnos", blood: 1, capacity: 6 }));
    expect(plays(t)).toHaveLength(1);
    play(t);
    expect(find(t.state, "V1").blood).toBe(3);
  });
});
