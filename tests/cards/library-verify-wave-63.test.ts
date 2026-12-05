/** Action modifiers that stop reactions and blocks (wave 63). */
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
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const mineFor = (t: T, card: string) => plays(t).filter((i) => i.endsWith(`:${card}`));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, done: (t: T) => boolean) {
  for (let i = 0; i < 120 && !done(t); i++) passive(t);
  expect(done(t)).toBe(true);
}
const over = (t: T) => until(t, (x) => x.state.frames.length === 1);

function table(mine: string, reaction: string | null, setup: (s: GameState) => void, action = "bleed:V1"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: mine }];
  state.seats[1]!.hand = reaction ? [{ id: "r", name: reaction }] : [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 5, disciplines: { pre: "superior", chi: "superior", dai: "superior", obf: "superior", aus: "superior" } });
  Object.assign(find(state, "W"), { capacity: 5, blood: 4, locked: false, disciplines: { aus: "basic" } });
  Object.assign(find(state, "M"), { capacity: 9, blood: 4, locked: false, disciplines: { aus: "basic" } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  return t;
}
const alice = (t: T, card = "a") => until(t, (x) => x.engine.decision()?.seat === "Alice" && mineFor(x, card).length > 0);
const play = (t: T, match: string, card = "a") => runTrace(t.engine, [[t.engine.decision()!.seat, mineFor(t, card).find((i) => i.includes(match))!]]);
const block = (t: T, who = "W") => {
  until(t, (x) => ids(x).includes(`block:${who}`));
  runTrace(t.engine, [["Bob", `block:${who}`]]);
};
const bobReacts = (t: T) => {
  until(t, (x) => x.engine.decision()?.seat === "Bob" && mineFor(x, "r").length > 0);
  play(t, ":basic:", "r");
};
const canceled = (t: T) => t.state.eventLog.flatMap((e) => (e.type === "CardCanceled" ? [e.cardId] : []));

describe("Approximation of Loyalty", () => {
  it("[pre] bars a small minion, not a big one, as announced", () => {
    const t = table("Approximation of Loyalty", null, () => {});
    alice(t);
    const mine = mineFor(t, "a").filter((i) => i.includes(":basic:"));
    expect(mine.some((i) => i.includes(":W:"))).toBe(true);
    expect(mine.some((i) => i.includes(":M:"))).toBe(false);
    play(t, ":basic:V1:W:");
    until(t, (x) => ids(x).includes("block:M"));
    expect(ids(t)).not.toContain("block:W");
  });
  it("[PRE] cancels a small vampire's reaction and closes modifiers", () => {
    const t = table("Approximation of Loyalty", "Enhanced Senses", (s) => { s.seats[0]!.hand.push({ id: "b", name: "Lost in Crowds" }); }, "hunt:V1");
    block(t);
    bobReacts(t);
    alice(t);
    play(t, ":superior:");
    until(t, (x) => canceled(x).includes("r"));
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      if (t.engine.decision()!.seat === "Alice") expect(mineFor(t, "b")).toEqual([]);
      passive(t);
    }
  });
});

describe("False Resonance", () => {
  it("[chi] cancels an Auspex reaction", () => {
    const t = table("False Resonance", "Enhanced Senses", () => {}, "hunt:V1");
    block(t);
    bobReacts(t);
    alice(t);
    play(t, ":basic:");
    until(t, (x) => canceled(x).includes("r"));
    expect(find(t.state, "V1").blood).toBe(4);
  });
  it("[CHI] gives stealth and one paid cancel", () => {
    const t = table("False Resonance", "Enhanced Senses", () => {});
    block(t);
    alice(t);
    play(t, ":superior:");
    bobReacts(t);
    until(t, (x) => ids(x).includes("cancelgrant:r"));
    runTrace(t.engine, [["Alice", "cancelgrant:r"]]);
    until(t, (x) => canceled(x).includes("r"));
    expect(find(t.state, "V1").blood).toBe(3);
  });
});

describe("I am Legion", () => {
  it("[DAI][OBF] can be used just to gain pool on success", () => {
    const t = table("I am Legion", null, () => {});
    alice(t);
    const pool = t.state.seats[0]!.pool;
    play(t, "pool");
    over(t);
    expect(t.state.seats[0]!.pool).toBe(pool + 1);
  });
});

describe("Crocodile's Tongue", () => {
  it("fails a younger blocker and bars its controller", () => {
    const t = table("Crocodile's Tongue", null, () => {});
    block(t);
    alice(t);
    play(t, ":basic:");
    until(t, (x) => x.state.eventLog.some((e) => e.type === "BlockFailed"));
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      expect(ids(t).filter((x) => x.startsWith("block:") && x !== "block:C")).not.toContain("block:M");
      passive(t);
    }
  });
  it("can be cancelled with the blocker's blood", () => {
    const t = table("Crocodile's Tongue", null, () => {});
    block(t);
    alice(t);
    play(t, ":superior:");
    until(t, (x) => ids(x).includes("cancelpay:a"));
    runTrace(t.engine, [["Bob", "cancelpay:a"]]);
    expect(find(t.state, "W").blood).toBe(2);
    until(t, (x) => canceled(x).includes("a"));
  });
  it("is not for an older blocker", () => {
    const t = table("Crocodile's Tongue", null, () => {});
    block(t, "M");
    for (let i = 0; i < 6 && t.state.frames.some((f) => f.kind === "blockAttempt"); i++) {
      expect(mineFor(t, "a")).toEqual([]);
      passive(t);
    }
  });
});

describe("Into Thin Air", () => {
  it("lets the vampire burn blood to lower a younger blocker's intercept once", () => {
    const t = table("Into Thin Air", "Enhanced Senses", () => {});
    block(t);
    alice(t);
    play(t, ":basic:");
    bobReacts(t);
    until(t, (x) => ids(x).includes("penalty:intercept:W"));
    runTrace(t.engine, [["Alice", "penalty:intercept:W"]]);
    expect(find(t.state, "V1").blood).toBe(4);
    expect(ids(t)).not.toContain("penalty:intercept:W");
  });
});

describe("Gang Tactics", () => {
  it("makes the combat of a block close, with no maneuver", () => {
    const t = table("Gang Tactics", null, (s) => { find(s, "V1").clan = "Nosferatu antitribu"; });
    alice(t);
    play(t, ":basic:");
    block(t);
    until(t, (x) => x.state.frames.some((f) => f.kind === "combat"));
    const cf = t.state.frames.find((f) => f.kind === "combat") as { range: string; rangeLocked?: string };
    expect(cf.range).toBe("close");
    expect(cf.rangeLocked).toBe("close");
  });
});
