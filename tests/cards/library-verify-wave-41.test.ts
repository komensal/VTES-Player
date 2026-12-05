/** Attached masters that answer actions and shape combat (wave 41). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { canCommitDiablerie, currentStealth } from "../../src/engine/derived.ts";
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
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const abilities = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`ability:${name}:`));
const acts = (t: T, name: string) => ids(t).filter((i) => i.startsWith(`act:${name}:`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}
function play(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  settle(t);
}
function phase(t: T, seat: string, name: string, over: object = {}): T {
  Object.assign(t.state.frames[0]!, { seat, phase: name, unlockDone: true, unlockAbilitiesDone: false, ...over });
  return { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
}
const entry = (s: GameState, name: string) =>
  s.seats.flatMap((x) => [...x.permanents, ...x.minions.flatMap((m) => m.attached)]).find((p) => p.card.name === name);
const stealthNow = (t: T) => {
  const af = t.state.frames.find((f) => f.kind === "action")!;
  return currentStealth(t.state, af.kind === "action" ? af.actionId : "");
};

describe("Secret Passage", () => {
  const name = "Secret Passage";
  const bleed = (retarget: boolean) => {
    const t = start(name);
    play(t, plays(t).find((i) => i.includes("V1"))!);
    const c = phase(t, "Carol", "minion");
    const pool = c.state.seats[0]!.pool;
    // Carol's prey is Alice; a bleed names the Methuselah, not the minion.
    runTrace(c.engine, [["Carol", "bleed:N"]]);
    if (retarget) Object.assign(c.state.frames.find((f) => f.kind === "action")!, { targetMinion: "V1", directed: true });
    let offered = false;
    for (let i = 0; i < 30 && c.state.frames.length > 1; i++) {
      const a = abilities(c, name)[0];
      if (a) { offered = true; runTrace(c.engine, [["Alice", a]]); }
      else passive(c);
    }
    return { offered, lost: pool - c.state.seats[0]!.pool, kept: entry(c.state, name) !== undefined };
  };
  it("is silent against actions that do not target its minion", () => {
    expect(bleed(false)).toEqual({ offered: false, lost: 1, kept: true });
  });
  it("burns to make a directed action at its minion fail", () => {
    expect(bleed(true)).toEqual({ offered: true, lost: 0, kept: false });
  });
});

describe("Talons of the Dead", () => {
  const name = "Talons of the Dead";
  it("taxes directed actions and can be burned with a master action", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Gangrel antitribu"; });
    play(t);
    const m = phase(t, "Alice", "minion");
    const blood = find(m.state, "V1").blood;
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    expect(find(m.state, "V1").blood).toBeLessThanOrEqual(blood);
    settle(m);
    expect(find(m.state, "V1").blood).toBe(blood - 1);
    const n = phase(m, "Alice", "master", { masterActionsLeft: 1 });
    runTrace(n.engine, [["Alice", abilities(n, name)[0]!]]);
    expect(entry(n.state, name)).toBeUndefined();
  });
});

describe("Humanitas", () => {
  it("stealthier rescues and no diablerie", () => {
    const t = start("Humanitas", (s) => { Object.assign(find(s, "W"), { inTorpor: true }); });
    play(t, plays(t).find((i) => i.includes("V1"))!);
    expect(canCommitDiablerie(t.state, find(t.state, "V1"))).toBe(false);
    const m = phase(t, "Alice", "minion");
    const rescue = ids(m).find((i) => i.startsWith("rescue:V1:W"))!;
    runTrace(m.engine, [["Alice", rescue]]);
    expect(stealthNow(m)).toBeGreaterThanOrEqual(1);
  });
});

describe("Ravager", () => {
  it("lets no ordinary minion block the Kiasyd's hunt", () => {
    const blocks = (cast: boolean) => {
      const t = start("Ravager", (s) => { Object.assign(find(s, "V1"), { clan: "Kiasyd", blood: 1 }); find(s, "M").capacity = 9; });
      if (cast) play(t, plays(t).find((i) => i.includes("V1"))!);
      const m = phase(t, "Alice", "minion");
      runTrace(m.engine, [["Alice", "hunt:V1"]]);
      let seen = false;
      for (let i = 0; i < 20 && m.state.frames.length > 1; i++) {
        seen ||= ids(m).some((x) => x.startsWith("block:"));
        passive(m);
      }
      return seen;
    };
    expect(blocks(false)).toBe(true);
    expect(blocks(true)).toBe(false);
  });
});

describe("Remover", () => {
  const name = "Remover";
  it("needs the Black Hand and locks a minion", () => {
    expect(plays(start(name))).toEqual([]);
    const t = start(name, (s) => { find(s, "V1").blackHand = true; });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", acts(m, name).find((i) => i.includes(":lock:M"))!]]);
    expect(stealthNow(m)).toBe(1);
    settle(m);
    expect(find(m.state, "M").locked).toBe(true);
  });
});

describe("Storm Sewers", () => {
  const name = "Storm Sewers";
  it("skips range determination when the announced action is blocked", () => {
    const t = start(name, (s) => { find(s, "V1").clan = "Nosferatu"; });
    play(t);
    const m = phase(t, "Alice", "minion");
    runTrace(m.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 6 && abilities(m, name).length === 0; i++) passive(m);
    runTrace(m.engine, [["Alice", abilities(m, name)[0]!]]);
    for (let i = 0; i < 12 && !ids(m).includes("block:M"); i++) passive(m);
    runTrace(m.engine, [["Bob", "block:M"]]);
    const windows: string[] = [];
    for (let i = 0; i < 40 && m.state.frames.length > 1; i++) {
      windows.push(m.engine.decision()!.window);
      passive(m);
    }
    expect(windows).toContain("combat.chooseStrike");
    expect(windows).not.toContain("combat.range");
  });
});
