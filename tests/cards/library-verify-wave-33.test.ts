/** Seat masters: locks, counters and crypt searches (wave 33). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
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
  // The first card replaces the played one (p. 7).
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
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

function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}

const clanned = (clan: string) => (s: GameState) => { Object.assign(find(s, "V1"), { clan, blood: 3 }); };

describe("Using the Advantage", () => {
  it("offers pool in the unlock phase only with the Edge", () => {
    const t = start("Using the Advantage", clanned("Nosferatu antitribu"));
    play(t);
    expect(abilities(phase(t, "Alice", "unlock"), "Using the Advantage")).toEqual([]);
    t.state.edge = "Alice";
    const u = phase(t, "Alice", "unlock");
    const pool = u.state.seats[0]!.pool;
    runTrace(u.engine, [["Alice", abilities(u, "Using the Advantage")[0]!]]);
    expect(u.state.seats[0]!.pool).toBe(pool + 1);
    expect(abilities(u, "Using the Advantage")).toEqual([]);
  });
});

describe("The Slaughterhouse", () => {
  it("burns two cards of the prey's library once per lock", () => {
    const t = start("The Slaughterhouse", (s) => {
      clanned("Harbinger of Skulls")(s);
      s.seats[1]!.library = ["a", "b", "c"].map((id) => ({ id, name: "Sermon of Caine" }));
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, "The Slaughterhouse")[0]!]]);
    expect(m.state.seats[1]!.library.map((c) => c.id)).toEqual(["c"]);
    expect(abilities(m, "The Slaughterhouse")).toEqual([]);
  });
});

describe("Palla Grande", () => {
  it("counts down on its controller's discard phases and burns", () => {
    const t = start("Palla Grande", clanned("Toreador antitribu"));
    play(t);
    const entry = () => t.state.seats[0]!.permanents.find((p) => p.card.name === "Palla Grande");
    expect(entry()?.counters).toBe(3);
    const m = phase(t, "Alice", "minion");
    expect(ids(m)).toContain("bleed:V1");
    const pool = m.state.seats[1]!.pool;
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 30 && m.state.frames.length > 1; i++) passive(m);
    expect(m.state.seats[1]!.pool).toBe(pool - 2);
    const turnEnds = () => {
      const d = phase(t, "Alice", "influence", { transfersLeft: 0 });
      for (let i = 0; i < 20; i++) {
        const frame = d.state.frames[0]!;
        if (frame.kind !== "turn" || frame.seat !== "Alice") break;
        passive(d);
      }
    };
    for (const left of [2, 1]) {
      turnEnds();
      expect(entry()?.counters).toBe(left);
    }
    turnEnds();
    expect(entry()).toBeUndefined();
  });
});

describe("crypt searches", () => {
  const crypt = (s: GameState) => {
    s.seats[0]!.crypt = [
      { ...find(s, "N"), id: "plain", name: "Plain", controller: "Alice" },
      { ...find(s, "N"), id: "rare", name: "Rare", controller: "Alice", scarce: true },
    ];
  };
  const finds = (t: T) => ids(t).filter((i) => i.includes(":cryptFind:") && !i.endsWith(":none"));
  const upToChoice = (t: T) => {
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 20 && finds(t).length === 0; i++) passive(t);
  };

  it("Recruitment finds any vampire", () => {
    const t = start("Recruitment", crypt);
    upToChoice(t);
    expect(finds(t)).toHaveLength(2);
    runTrace(t.engine, [["Alice", finds(t).find((i) => i.endsWith(":plain"))!]]);
    expect(t.state.seats[0]!.uncontrolled.map((u) => u.card.id)).toEqual(["plain"]);
  });

  it("The Stranger Among Us finds only a scarce one", () => {
    const t = start("The Stranger Among Us", crypt);
    upToChoice(t);
    expect(finds(t).map((i) => i.split(":").pop())).toEqual(["rare"]);
  });
});

describe("Spirit Summoning Chamber", () => {
  it("burns a Tremere antitribu's blood for a Blood Sorcery card", () => {
    const t = start("Spirit Summoning Chamber", (s) => {
      clanned("Tremere antitribu")(s);
      s.seats[0]!.library.push({ id: "t", name: "Theft of Vitae" }, { id: "x", name: ".44 Magnum" });
    });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", abilities(m, "Spirit Summoning Chamber")[0]!]]);
    const offered = ids(m).filter((i) => i.includes(":disciplineTutor:"));
    expect(offered.map((i) => i.split(":").pop()).sort()).toEqual(["none", "t"]);
    runTrace(m.engine, [["Alice", offered.find((i) => i.endsWith(":t"))!]]);
    expect(find(m.state, "V1").blood).toBe(2);
    expect(m.state.seats[0]!.hand.map((c) => c.id)).toContain("t");
  });

  it("is not usable without blood on a Tremere antitribu", () => {
    const t = start("Spirit Summoning Chamber", clanned("Tremere antitribu"));
    play(t);
    find(t.state, "V1").blood = 0;
    expect(abilities(phase(t, "Alice", "master"), "Spirit Summoning Chamber")).toEqual([]);
  });
});

describe("Mapatano Utando", () => {
  it("burns the Edge for four transfers", () => {
    const t = start("Mapatano Utando", clanned("Akunanse"));
    play(t);
    expect(abilities(phase(t, "Alice", "influence", { transfersLeft: 1 }), "Mapatano Utando")).toEqual([]);
    t.state.edge = "Alice";
    const i = phase(t, "Alice", "influence", { transfersLeft: 1 });
    runTrace(i.engine, [["Alice", abilities(i, "Mapatano Utando")[0]!]]);
    const frame = i.state.frames[0]!;
    expect(frame.kind === "turn" && frame.transfersLeft).toBe(5);
    expect(i.state.edge).toBeNull();
  });

  it("locks to shave a bleed against its controller", () => {
    const t = start("Mapatano Utando", clanned("Akunanse"));
    play(t);
    const m = phase(t, "Carol", "minion");
    const pool = m.state.seats[0]!.pool;
    runTrace(m.engine, [["Carol", "bleed:N"]]);
    let used = false;
    for (let i = 0; i < 30 && m.state.frames.length > 1; i++) {
      const a = abilities(m, "Mapatano Utando")[0];
      if (a && !used) { used = true; runTrace(m.engine, [["Alice", a]]); } else passive(m);
    }
    expect(used).toBe(true);
    expect(m.state.seats[0]!.pool).toBe(pool);
  });
});
