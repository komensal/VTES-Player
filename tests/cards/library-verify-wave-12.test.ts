/**
 * Action modifiers and reactions, second batch. openspec change weryfikacja-zasad-i-kart; text from
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (options: Opt[]) =>
  options.find((o) => o.id === "pass") ?? options.find((o) => o.id === "strike:hand") ??
  options.find((o) => o.id === "press:end") ?? options.find((o) => o.id === "end") ?? options[0]!;

interface Setup {
  mine?: string[];
  theirs?: string[];
  third?: string[];
  disciplines?: GameState["seats"][number]["minions"][number]["disciplines"] | undefined;
  foeDisciplines?: GameState["seats"][number]["minions"][number]["disciplines"] | undefined;
  tweak?: (s: GameState) => void;
}

/** Alice's V1 (capacity 5) and Bob's W (capacity 8). */
function table(o: Setup = {}) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [];
  Object.assign(v1(state), { blood: 5, capacity: 5, disciplines: o.disciplines ?? {} });
  Object.assign(w(state), { blood: 6, capacity: 8, disciplines: o.foeDisciplines ?? {} });
  o.mine?.forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
  o.theirs?.forEach((name, i) => state.seats[1]!.hand.push({ id: `b${i}`, name }));
  o.third?.forEach((name, i) => state.seats[2]!.hand.push({ id: `c${i}`, name }));
  o.tweak?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** V1 bleeds and W starts a block attempt. */
function attempt(o: Setup = {}) {
  const t = table(o);
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  expect(take(t.engine, (x) => x.id === "block:W")).not.toBeNull();
  return t;
}

/** Step until `seat` is offered an option matching `want`; take it. Never
 *  starts a block on the way. */
function take(engine: VtesEngine, want: (o: Opt) => boolean, limit = 60): Opt | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    const hit = dp.options.find(want);
    if (hit) { runTrace(engine, [[dp.seat, hit.id]]); return hit; }
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
  return null;
}

const play = (name: string, mode: "basic" | "superior" = "basic", part = "") => (o: Opt) =>
  o.id.startsWith(`play:${name}:${mode}`) && o.id.includes(part);
const anyPlay = (name: string) => (o: Opt) => o.id.startsWith(`play:${name}:`);

const action = (s: GameState) => {
  const f = [...s.frames].reverse().find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const combat = (s: GameState): CombatFrame | undefined => {
  const f = [...s.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};

/** Pass until `done`, collecting every option seen on the way. */
function run(engine: VtesEngine, done: () => boolean) {
  const seen: Array<{ seat: string; id: string }> = [];
  for (let i = 0; i < 80 && !done(); i++) {
    const dp = engine.decision();
    if (!dp) break;
    for (const o of dp.options) seen.push({ seat: dp.seat, id: o.id });
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
  return seen;
}
const offered = (engine: VtesEngine, state: GameState, name: string) =>
  run(engine, () => !action(state) && !combat(state)).some((o) => o.id.startsWith(`play:${name}:`));

describe("actions made to fail", () => {
  it("Faerie Wards [MYT] fails a younger vampire's bleed and holds it locked", () => {
    const { state, engine } = table({ theirs: ["Faerie Wards"], foeDisciplines: { myt: "superior" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, play("Faerie Wards", "superior"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(state.seats[1]!.pool).toBe(10);
    expect(w(state).locked).toBe(true);
    expect(v1(state).skipNextUnlock).toBe(true);
  });

  it("Faerie Wards is not offered against an older vampire", () => {
    const { state, engine } = table({
      theirs: ["Faerie Wards"], foeDisciplines: { myt: "superior" },
      tweak: (s) => { v1(s).capacity = 10; },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(offered(engine, state, "Faerie Wards")).toBe(false);
  });

  it("Army of Apparitions [CHI] needs an action at a minion, not a bleed", () => {
    const { state, engine } = table({ theirs: ["Army of Apparitions"], foeDisciplines: { chi: "superior" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(offered(engine, state, "Army of Apparitions")).toBe(false);
  });
});

describe("after resolution", () => {
  it("As the Crow unlocks after a successful action only", () => {
    const { state, engine } = table({ mine: ["As the Crow"], disciplines: { flight: "basic" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, anyPlay("As the Crow"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(v1(state).locked).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("Forced March [cel][for] needs both Disciplines", () => {
    for (const disciplines of [{ cel: "basic", for: "basic" }, { cel: "basic" }] as const) {
      const { engine } = table({ mine: ["Forced March"], disciplines });
      runTrace(engine, [["Alice", "bleed:V1"]]);
      expect(take(engine, anyPlay("Forced March"), 30) !== null).toBe("for" in disciplines);
    }
  });

  it("Truth of a Thousand Lies [ser] is a +2 limited bleed", () => {
    const { state, engine } = table({ mine: ["Truth of a Thousand Lies"], disciplines: { ser: "basic" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, anyPlay("Truth of a Thousand Lies"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(state.seats[1]!.pool).toBe(7);
  });

  it("Seraph's Second lets another Seraph unlock a Black Hand actor", () => {
    for (const actorSeraph of [false, true]) {
      const { state, engine } = table({
        mine: ["Seraph's Second"],
        tweak: (s) => {
          v1(s).blackHand = true;
          v1(s).seraph = actorSeraph;
          s.seats[0]!.minions.push(makeMinion("V2", "Alice", { seraph: true, blackHand: true }));
        },
      });
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const hit = take(engine, anyPlay("Seraph's Second"), 30);
      expect(hit !== null).toBe(!actorSeraph);
      if (!hit) continue;
      run(engine, () => !action(state));
      expect(v1(state).locked).toBe(false);
    }
  });

  it("Friend of Mine [obt] drains a vampire that bled you", () => {
    const { state, engine } = table({
      theirs: ["Friend of Mine"], foeDisciplines: { obt: "basic" },
      tweak: (s) => { w(s).sect = "anarch"; },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, play("Friend of Mine", "basic", "obt"), 30)).not.toBeNull();
    run(engine, () => !action(state));
    expect(v1(state).blood).toBe(3);
  });
});

describe("bleed, intercept and blocking", () => {
  it("Empowering the Puppet King is played by another unlocked vampire", () => {
    const { state, engine } = table({
      mine: ["Empowering the Puppet King"],
      tweak: (s) => { s.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { dom: "basic" }, blood: 3 })); },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, anyPlay("Empowering the Puppet King"))?.id).toContain(":V2:");
    run(engine, () => !action(state));
    expect(state.seats[1]!.pool).toBe(8);
  });

  it("Virtuosa [MEL] makes the action unblockable", () => {
    const { state, engine } = table({ mine: ["Virtuosa"], disciplines: { mel: "superior" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, play("Virtuosa", "superior"), 4)).not.toBeNull();
    const seen = run(engine, () => !action(state) && !combat(state));
    expect(seen.some((o) => o.id.startsWith("block:"))).toBe(false);
  });

  it("Rooftop Shadow is not usable against Celerity", () => {
    for (const cel of [false, true]) {
      const { state, engine } = table({
        theirs: ["Rooftop Shadow"], foeDisciplines: { cel: "basic" },
        tweak: (s) => { if (cel) v1(s).disciplines = { cel: "basic" }; },
      });
      runTrace(engine, [["Alice", "hunt:V1"]]);
      expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
      expect(offered(engine, state, "Rooftop Shadow")).toBe(!cel);
    }
  });

  it("Black Sunrise is for a locked vampire", () => {
    for (const locked of [true, false]) {
      const { state, engine } = table({
        theirs: ["Black Sunrise"], foeDisciplines: { qui: "superior" },
        tweak: (s) => { w(s).locked = locked; s.seats[1]!.minions[1]!.locked = false; },
      });
      runTrace(engine, [["Alice", "bleed:V1"]]);
      expect(offered(engine, state, "Black Sunrise")).toBe(locked);
    }
  });

  it("Eyes of the Dead is not offered against a bleed", () => {
    const { state, engine } = table({ theirs: ["Eyes of the Dead"], foeDisciplines: { nec: "superior" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(offered(engine, state, "Eyes of the Dead")).toBe(false);
  });
});

describe("remaining positives", () => {
  it("Eyes of the Dead answers a diablerie on your own vampire", () => {
    const { state, engine } = table({
      theirs: ["Eyes of the Dead"], foeDisciplines: { nec: "superior" },
      tweak: (s) => {
        Object.assign(s.seats[1]!.minions[1]!, { inTorpor: true, locked: false });
      },
    });
    runTrace(engine, [["Alice", "diablerize:V1:M"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    // A directed action has no stealth of its own: give it some.
    const af = action(state)!;
    state.eventLog.push({ type: "StealthModified", actionId: af.actionId, delta: 1, source: "test" });
    expect(take(engine, play("Eyes of the Dead", "superior"), 8)).not.toBeNull();
  });

  it("Army of Apparitions [CHI] burns 2 blood and fails a rush on a minion", () => {
    const { state, engine } = table({
      mine: ["Bum's Rush"], theirs: ["Army of Apparitions"], foeDisciplines: { chi: "superior" },
    });
    runTrace(engine, [["Alice", "play:Bum's Rush:basic:V1:M:a0"]]);
    expect(take(engine, play("Army of Apparitions", "superior"), 12)).not.toBeNull();
    run(engine, () => !action(state));
    expect(combat(state)).toBeUndefined();
    expect(w(state).blood).toBe(4);
  });
});
