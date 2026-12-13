/** Reactions that fail actions, trim bleeds or vote them down (wave 60). */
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
const of = (t: T, minion: string) => plays(t).filter((i) => i.split(":")[3] === minion);
const choices = (t: T) => ids(t).filter((i) => i.startsWith("choice:"));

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

/** Alice's V1 takes an action; Bob holds the reaction. */
function acting(name: string, setup: (s: GameState) => void, action = "hunt:V1"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [{ id: "r", name }];
  state.seats[1]!.library = [{ id: "f", name: "Sermon of Caine" }, { id: "g", name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 4, blood: 3 });
  for (const id of ["W", "M"]) Object.assign(find(state, id), { capacity: 9, blood: 5, locked: false, disciplines: {} });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  return t;
}
const bob = (t: T, minion = "W") => until(t, (x) => x.engine.decision()?.seat === "Bob" && of(x, minion).length > 0);
function never(t: T) {
  for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
    expect(plays(t)).toEqual([]);
    passive(t);
  }
}
const use = (t: T, match: string, minion = "W") => runTrace(t.engine, [["Bob", of(t, minion).find((i) => i.includes(match))!]]);
const answer = (t: T, what: string) => {
  until(t, (x) => choices(x).length > 0);
  runTrace(t.engine, [["Alice", choices(t).find((i) => i.endsWith(`:${what}`))!]]);
};

describe("Hide the Heart", () => {
  const name = "Hide the Heart";
  const val = (s: GameState) => { find(s, "W").disciplines = { val: "basic" }; find(s, "M").disciplines = { val: "basic" }; };
  it("[val] fails the action unless a blood is burned, once an action", () => {
    for (const [what, blood] of [["fail", 3], ["burn", 2]] as const) {
      const t = acting(name, (s) => { val(s); s.seats[1]!.hand.push({ id: "r2", name }); });
      bob(t);
      use(t, ":");
      answer(t, what);
      expect(find(t.state, "V1").blood).toBe(blood);
      for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
        expect(plays(t)).toEqual([]);
        passive(t);
      }
      expect(find(t.state, "V1").blood).toBe(3);
    }
  });
  it("[VAL] may lock to trim a bleed", () => {
    const t = acting(name, (s) => { find(s, "W").disciplines = { val: "superior" }; }, "bleed:V1");
    bob(t);
    const pool = t.state.seats[1]!.pool;
    use(t, "any");
    over(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(t.state.seats[1]!.pool).toBe(pool);
  });
});

describe("Ignis Fatuus", () => {
  it("takes a stealth off the actor for the turn", () => {
    const t = acting("Ignis Fatuus", (s) => { find(s, "W").disciplines = { chi: "basic" }; });
    until(t, (x) => ids(x).includes("block:W"));
    runTrace(t.engine, [["Bob", "block:W"]]);
    bob(t);
    use(t, ":");
    until(t, (x) => find(x.state, "V1").turnStealth === -1);
    until(t, (x) => x.state.frames.some((f) => f.kind === "combat"));
  });
});

describe("Scobax", () => {
  it("[STR] also charges blood or the action fails", () => {
    const t = acting("Scobax", (s) => { find(s, "W").disciplines = { str: "superior" }; });
    bob(t);
    use(t, "superior");
    answer(t, "fail");
    over(t);
    expect(find(t.state, "V1").blood).toBe(3);
  });
});

describe("Detect Authority", () => {
  const name = "Detect Authority";
  const anarch = (s: GameState) => { Object.assign(find(s, "W"), { sect: "anarch", disciplines: { ani: "basic" } }); find(s, "M").inTorpor = true; find(s, "V1").blood = 3; };
  it("[ani] guards your minions, not your pool", () => {
    never(acting(name, anarch, "bleed:V1"));
    const t = acting(name, anarch, "diablerize:V1:M");
    bob(t);
    use(t, ":");
    answer(t, "burn");
    until(t, (x) => find(x.state, "V1").blood <= 1 || !x.state.seats[1]!.minions.some((m) => m.id === "M"));
  });
});

describe("Mistaken Identity", () => {
  const name = "Mistaken Identity";
  it("sends a hunting Ventrue antitribu to torpor", () => {
    never(acting(name, () => {}));
    const t = acting(name, (s) => { find(s, "V1").clan = "Ventrue antitribu"; });
    bob(t);
    use(t, ":");
    over(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
  });
});

describe("The Mole", () => {
  const name = "The Mole";
  const dom = (s: GameState) => { Object.assign(find(s, "W"), { sect: "anarch", disciplines: { dom: "basic" } }); };
  it("[dom] locks to stop a younger vampire's bleed, never an anarch's", () => {
    never(acting(name, (s) => { dom(s); find(s, "V1").sect = "anarch"; }, "bleed:V1"));
    const t = acting(name, dom, "bleed:V1");
    bob(t);
    const pool = t.state.seats[1]!.pool;
    use(t, ":");
    over(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(t.state.seats[1]!.pool).toBe(pool);
  });
});

describe("Loyalist and Wrong and Crosswise", () => {
  const referendum = (name: string, setup: (s: GameState) => void) => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    state.seats[0]!.hand = [{ id: "p", name: "Kine Resources Contested" }];
    state.seats[1]!.hand = [{ id: "r", name }];
    for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
    Object.assign(find(state, "V1"), { capacity: 6, blood: 5 });
    Object.assign(find(state, "W"), { capacity: 9, blood: 3, locked: false });
    setup(state);
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    runTrace(t.engine, [["Alice", plays(t).find((i) => i.endsWith(":p"))!]]);
    until(t, (x) => x.engine.decision()?.seat === "Bob" && plays(x).some((i) => i.endsWith(":r")));
    runTrace(t.engine, [["Bob", plays(t).find((i) => i.endsWith(":r"))!]]);
    // Gaining votes against casts them at once [LSJ 20031119].
    until(t, (x) => x.state.eventLog.some((e) => e.type === "VoteCast" && e.minion === "W" && !e.inFavor));
    over(t);
    return t;
  };
  it("Loyalist takes two blood from a Sabbat caller who fails", () => {
    const t = referendum("Loyalist", (s) => { find(s, "V1").sect = "sabbat"; find(s, "W").clan = "Ventrue antitribu"; });
    expect(find(t.state, "V1").blood).toBe(3);
    expect(find(t.state, "W").blood).toBe(5);
  });
  it("Wrong and Crosswise casts four against", () => {
    const t = referendum("Wrong and Crosswise", (s) => { find(s, "W").disciplines = { dem: "superior" }; });
    const done = t.state.eventLog.find((e) => e.type === "ReferendumResolved") as { passed: boolean; votesAgainst: number };
    expect(done.passed).toBe(false);
    expect(done.votesAgainst).toBeGreaterThanOrEqual(4);
  });
});
