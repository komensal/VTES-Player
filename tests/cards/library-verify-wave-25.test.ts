/** Actions that stay on a vampire (wave 25). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, isBlackHand } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(name: string, actor: Partial<MinionState>, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 6, ...actor });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
type T = ReturnType<typeof start>;

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t.engine).filter((i) => i.startsWith("play:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

function resolve(t: T, id: string) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}

const on = (t: T, minion: string, name: string) => find(t.state, minion).attached.find((p) => p.card.name === name);

/** Announce a bleed and report whether `blocker` is offered a block. */
function mayBlock(t: T, blocker: string): boolean {
  find(t.state, "V1").locked = false;
  const engine = new VtesEngine(t.state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision()!;
    if (dp.options.some((o) => o.id.startsWith("block:"))) return dp.options.some((o) => o.id === `block:${blocker}`);
    runTrace(engine, [[dp.seat, "pass"]]);
  }
  return false;
}

describe("Blood Bond", () => {
  it("stays on the target, who can no longer block that vampire", () => {
    const t = start("Blood Bond", {});
    const play = plays(t).find((i) => i.includes(":M:"))!;
    resolve(t, play);
    expect(on(t, "M", "Blood Bond")?.linkedMinion).toBe("V1");
    expect(mayBlock(t, "M")).toBe(false);
  });

  it("leaves other vampires free to block", () => {
    const t = start("Blood Bond", {});
    resolve(t, plays(t).find((i) => i.includes(":W:"))!);
    expect(mayBlock(t, "M")).toBe(true);
  });
});

describe("Blackmail", () => {
  it("basic only locks; superior stays and may be burned for 2 blood", () => {
    const t = start("Blackmail", { disciplines: { obf: "superior" } }, (s) => void (find(s, "M").blood = 3));
    const sup = plays(t).find((i) => i.includes(":superior:") && i.includes(":M:"))!;
    resolve(t, sup);
    expect(on(t, "M", "Blackmail")).toBeDefined();
    expect(find(t.state, "M").locked).toBe(false);
    const turn = t.state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const engine = new VtesEngine(t.state, testRegistry);
    let shed: string | undefined;
    for (let i = 0; i < 20 && !shed; i++) {
      shed = ids(engine).find((x) => x.startsWith("ability:Blackmail:") && x.endsWith(":shed"));
      if (!shed) passive({ state: t.state, engine });
    }
    expect(shed).toBeDefined();
    runTrace(engine, [["Bob", shed!]]);
    expect(find(t.state, "M").blood).toBe(1);
    expect(on(t, "M", "Blackmail")).toBeUndefined();
  });

  it("is not offered without Obfuscate", () => {
    expect(plays(start("Blackmail", {}))).toEqual([]);
  });
});

/** Put the card on V1, then have M block V1's bleed so a combat begins. */
function fight(name: string, actor: Partial<MinionState>, level: "basic" | "superior", blood: number) {
  const first = start(name, actor);
  resolve(first, plays(first).find((i) => i.includes(`:${level}:`))!);
  Object.assign(find(first.state, "V1"), { locked: false, blood });
  find(first.state, "M").attached.push({ card: { id: "eye", name: "Eye" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
  const t = { state: first.state, engine: new VtesEngine(first.state, testRegistry) };
  runTrace(t.engine, [["Alice", blood === 0 ? "hunt:V1" : "bleed:V1"]]);
  for (let i = 0; i < 12 && !ids(t.engine).includes("block:M"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:M"]]);
  for (let i = 0; i < 12 && !t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
  return t;
}

describe("Blithe Acceptance", () => {
  const obf = { disciplines: { obf: "superior" as const } };

  it("burns when its basic bearer enters combat", () => {
    const t = fight("Blithe Acceptance", obf, "basic", 6);
    expect(on(t, "V1", "Blithe Acceptance")).toBeUndefined();
  });

  it("superior lets the bearer burn 1 blood instead", () => {
    const t = fight("Blithe Acceptance", obf, "superior", 6);
    const pay = ids(t.engine).find((i) => i.endsWith(":keepOnCombat:pay"))!;
    expect(pay).toBeDefined();
    runTrace(t.engine, [["Alice", pay]]);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(on(t, "V1", "Blithe Acceptance")).toBeDefined();
  });

  it("superior burns when there is no blood to pay", () => {
    const t = fight("Blithe Acceptance", obf, "superior", 0);
    expect(on(t, "V1", "Blithe Acceptance")).toBeUndefined();
  });

  it("is one per vampire", () => {
    const first = start("Blithe Acceptance", obf);
    resolve(first, plays(first)[0]!);
    const again = start("Blithe Acceptance", obf, (s) => void (find(s, "V1").attached = [...find(first.state, "V1").attached]));
    expect(plays(again)).toEqual([]);
  });
});

describe("Black Metamorphosis", () => {
  it("offers an additional strike in combat", () => {
    const t = fight("Black Metamorphosis", { disciplines: { obt: "basic" as const } }, "basic", 4);
    let offered = false;
    for (let i = 0; i < 20 && !offered; i++) {
      offered = ids(t.engine).some((x) => x.startsWith("ability:Black Metamorphosis:") && x.endsWith(":additionalStrike"));
      if (!offered) passive(t);
    }
    expect(offered).toBe(true);
  });
});

describe("Blooding", () => {
  it("needs a Sabbat vampire, adds a blood and makes them Black Hand", () => {
    expect(plays(start("Blooding", { sect: "camarilla" }))).toEqual([]);
    const t = start("Blooding", { sect: "sabbat" });
    resolve(t, plays(t)[0]!);
    expect(find(t.state, "V1").blood).toBe(7);
    expect(isBlackHand(find(t.state, "V1"))).toBe(true);
    expect(isBlackHand(find(t.state, "M"))).toBe(false);
  });
});

describe("Bloodbath and Blood of the Sabbat", () => {
  const prisci = { sect: "sabbat" as const, title: "priscus" as const };

  it("need the printed titles", () => {
    expect(plays(start("Bloodbath", { sect: "camarilla", title: "prince" }, (s) =>
      void Object.assign(find(s, "M"), { sect: "sabbat", capacity: 6 })))).toEqual([]);
  });

  it("Bloodbath reaches only a Sabbat vampire above capacity 4", () => {
    const t = start("Bloodbath", { ...prisci, capacity: 4, blood: 4 }, (s) => {
      Object.assign(find(s, "M"), { sect: "sabbat", capacity: 6, blood: 1 });
      Object.assign(find(s, "W"), { sect: "sabbat", capacity: 4 });
    });
    expect(plays(t)).toHaveLength(1);
    resolve(t, plays(t)[0]!);
    expect(find(t.state, "M").blood).toBe(3);
    expect(on(t, "M", "Bloodbath")).toBeDefined();
  });

  it("Blood of the Sabbat feeds after a successful directed action", () => {
    const t = start("Blood of the Sabbat", { ...prisci }, (s) => void Object.assign(find(s, "M"), { sect: "sabbat", blood: 1, capacity: 6 }));
    expect(plays(t).some((i) => i.includes(":V1:V1"))).toBe(false);
    resolve(t, plays(t).find((i) => i.includes(":M:"))!);
    expect(on(t, "M", "Blood of the Sabbat")).toBeDefined();
    const turn = t.state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Bob", phase: "minion" });
    const engine = new VtesEngine(t.state, testRegistry);
    const bleed = ids(engine).find((x) => x === "bleed:M")!;
    runTrace(engine, [["Bob", bleed]]);
    const s = { state: t.state, engine };
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(s);
    expect(find(t.state, "M").blood).toBe(2);
  });
});
