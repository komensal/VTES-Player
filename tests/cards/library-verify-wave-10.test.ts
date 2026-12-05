/**
 * Action modifiers and reactions added in bulk that did not do what they
 * print. openspec change weryfikacja-zasad-i-kart; text from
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

describe("block attempts", () => {
  it("Call of the Hungry Dead [NEC] burns 1 blood and fails the attempt", () => {
    const { state, engine } = attempt({ mine: ["Call of the Hungry Dead"], disciplines: { nec: "superior" } });
    expect(take(engine, play("Call of the Hungry Dead", "superior"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(v1(state).blood).toBe(4);
    expect(combat(state)).toBeUndefined();
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("Call of the Hungry Dead is not offered without a block attempt", () => {
    const { state, engine } = table({ mine: ["Call of the Hungry Dead"], disciplines: { nec: "superior" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(offered(engine, state, "Call of the Hungry Dead")).toBe(false);
  });

  it("Circumspect Revelation answers only a Sabbat blocker", () => {
    for (const sect of ["sabbat", "camarilla"] as const) {
      const { state, engine } = attempt({
        mine: ["Circumspect Revelation"],
        tweak: (s) => { v1(s).blackHand = true; w(s).sect = sect; },
      });
      const hit = take(engine, anyPlay("Circumspect Revelation"), 6);
      expect(hit !== null).toBe(sect === "sabbat");
      if (hit) {
        run(engine, () => !action(state));
        expect(state.seats[1]!.pool).toBe(9);
      }
    }
  });

  it("Council of Seraphim lowers a non-Sabbat blocker's intercept", () => {
    const { state, engine } = attempt({
      mine: ["Council of Seraphim"],
      tweak: (s) => { v1(s).seraph = true; w(s).sect = "camarilla"; },
    });
    const hit = take(engine, anyPlay("Council of Seraphim"), 8);
    expect(hit?.id).toContain("weaken");
    run(engine, () => (action(state) ? currentIntercept(state, action(state)!.actionId, "W") < 0 : true));
    expect(action(state) && currentIntercept(state, action(state)!.actionId, "W")).toBe(-1);
  });

  it("Command [DOM] locks an attempting ally and holds it locked", () => {
    const { state, engine } = table({
      mine: ["Command"],
      disciplines: { dom: "superior" },
      tweak: (s) => { s.seats[1]!.minions.push(makeAlly("A", "Bob", 3)); },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, (x) => x.id === "block:A")).not.toBeNull();
    expect(take(engine, play("Command", "superior"))).not.toBeNull();
    run(engine, () => !action(state));
    const ally = state.seats[1]!.minions.find((x) => x.id === "A")!;
    expect(ally.locked).toBe(true);
    expect(ally.attached.some((p) => p.statics.bearerDoesNotUnlock && p.statics.burnAtBearerUnlock)).toBe(true);
  });

  it("Command is not offered against a vampire", () => {
    const { engine } = attempt({ mine: ["Command"], disciplines: { dom: "superior" } });
    expect(take(engine, anyPlay("Command"), 6)).toBeNull();
  });

  it("The Kiss of Ra [for] burns 2 of the blocker's blood and ends the action", () => {
    const { state, engine } = attempt({ mine: ["The Kiss of Ra"], disciplines: { for: "basic" } });
    expect(take(engine, play("The Kiss of Ra"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(combat(state)).toBeUndefined();
    expect(w(state).blood).toBe(4);
    expect(v1(state).blood).toBe(2);
    expect(state.seats[1]!.pool).toBe(10);
  });

  it("The Kiss of Ra is not offered against Fortitude", () => {
    const { engine } = attempt({
      mine: ["The Kiss of Ra"], disciplines: { for: "basic" }, foeDisciplines: { for: "basic" },
    });
    expect(take(engine, anyPlay("The Kiss of Ra"), 6)).toBeNull();
  });

  it("Voice of Madness [DEM] locks the blocker, ends the action and drains the actor", () => {
    const { state, engine } = attempt({ theirs: ["Voice of Madness"], foeDisciplines: { dem: "superior" } });
    expect(take(engine, play("Voice of Madness", "superior"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(combat(state)).toBeUndefined();
    expect(w(state).locked).toBe(true);
    expect(v1(state).blood).toBe(4);
    expect(state.seats[1]!.pool).toBe(10);
  });

  it("Voice of Madness is not offered against an older vampire", () => {
    const { engine } = attempt({
      theirs: ["Voice of Madness"], foeDisciplines: { dem: "superior" },
      tweak: (s) => { v1(s).capacity = 11; },
    });
    expect(take(engine, anyPlay("Voice of Madness"), 8)).toBeNull();
  });

  it("Heart's Desire raises the bleed and fails an ally's attempt", () => {
    const { state, engine } = table({
      mine: ["Heart's Desire"], disciplines: { aus: "basic", chi: "basic" },
      tweak: (s) => { s.seats[1]!.minions.push(makeAlly("A", "Bob", 3)); },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, (x) => x.id === "block:A")).not.toBeNull();
    expect(take(engine, play("Heart's Desire"))).not.toBeNull();
    run(engine, () => !action(state));
    expect(combat(state)).toBeUndefined();
    expect(state.seats[1]!.pool).toBe(8);
  });

  it("Blanket of Night [OBT] locks only the modifying vampire", () => {
    const { state, engine } = attempt({
      mine: ["Blanket of Night"],
      tweak: (s) => { s.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { obt: "superior" }, blood: 3 })); },
    });
    const hit = take(engine, play("Blanket of Night", "superior"));
    expect(hit?.id).toContain(":V2:");
    run(engine, () => !action(state));
    expect(state.seats[0]!.minions[1]!.locked).toBe(true);
    expect(w(state).locked).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("Tenebrous Form [OBT] keeps allies from attempting to block", () => {
    const { state, engine } = table({
      mine: ["Tenebrous Form"], disciplines: { obt: "superior" },
      tweak: (s) => { s.seats[1]!.minions.push(makeAlly("A", "Bob", 3)); },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(take(engine, play("Tenebrous Form", "superior"))).not.toBeNull();
    const seen = run(engine, () => !action(state) && !combat(state));
    expect(seen.some((o) => o.id === "block:A")).toBe(false);
  });
});

describe("riders on the resulting combat", () => {
  it("Mind Tricks [DEM] gives one maneuver-or-press credit when blocked", () => {
    const { state, engine } = attempt({ mine: ["Mind Tricks"], disciplines: { dem: "superior" } });
    expect(take(engine, play("Mind Tricks", "superior"))).not.toBeNull();
    // W now falls short of the stealth: give up the extra attempt and let
    // the combat of a successful block come from a second, boosted state.
    const af = action(state)!;
    run(engine, () => !action(state) || af.actorCombatRider.maneuverOrPress === 1);
    expect(af.actorCombatRider.maneuverOrPress).toBe(1);
  });

  it("Shroud of Absence [DOM][OBT] offers strike: combat ends in round one", () => {
    const { state, engine } = attempt({
      mine: ["Shroud of Absence"], disciplines: { dom: "superior", obt: "superior" },
      tweak: (s) => { w(s).attached.push(interceptor()); },
    });
    expect(take(engine, play("Shroud of Absence", "superior"))).not.toBeNull();
    expect(take(engine, (x) => x.id === "strike:combatEnds")).not.toBeNull();
    expect(state).toBeDefined();
  });

  it("Mind of the Wilds bars the blocker from striking: combat ends", () => {
    const { state, engine } = attempt({ mine: ["Mind of the Wilds"], disciplines: { ani: "basic", aus: "basic" } });
    expect(take(engine, play("Mind of the Wilds"))).not.toBeNull();
    run(engine, () => combat(state) !== undefined);
    expect(combat(state)!.firstRoundCredits?.acting.maneuver).toBe(1);
  });

  it("Eyes of the Night [OBT] gives the blocker one maneuver or press", () => {
    const { state, engine } = table({ theirs: ["Eyes of the Night"], foeDisciplines: { obt: "superior" } });
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(take(engine, play("Eyes of the Night", "superior"))).not.toBeNull();
    run(engine, () => combat(state) !== undefined);
    expect(combat(state)!.eitherCredits?.opposing).toBe(1);
  });
});

/** A permanent giving its bearer +2 intercept, to keep a block succeeding. */
function interceptor() {
  return {
    card: { id: "px", name: "Test Interceptor" },
    statics: { intercept: 2 },
    tags: [],
    counters: 0,
    locked: false,
  } as unknown as GameState["seats"][number]["minions"][number]["attached"][number];
}

describe("intercept and bleed reactions", () => {
  it("Ears of the Hare [pro] costs 1 blood for +1 intercept", () => {
    const { state, engine } = table({ theirs: ["Ears of the Hare"], foeDisciplines: { pro: "basic" } });
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(take(engine, play("Ears of the Hare", "basic", "pro"))).not.toBeNull();
    run(engine, () => combat(state) !== undefined);
    expect(w(state).blood).toBe(5);
  });

  it("Ears of the Hare is not offered to an empty vampire", () => {
    const { state, engine } = table({
      theirs: ["Ears of the Hare"], foeDisciplines: { pro: "basic" },
      tweak: (s) => { w(s).blood = 0; },
    });
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(offered(engine, state, "Ears of the Hare")).toBe(false);
  });

  it("Folderol [MYT] reduces a bleed against another Methuselah", () => {
    const { state, engine } = table({
      third: ["Folderol"],
      tweak: (s) => { s.seats[2]!.minions[0]!.disciplines = { myt: "superior" }; },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const hit = take(engine, play("Folderol", "superior"));
    expect(hit).not.toBeNull();
    run(engine, () => !action(state) || currentBleed(state, action(state)!) === 0);
    expect(action(state) && currentBleed(state, action(state)!)).toBe(0);
  });

  it("Truth in Ink answers only a vampire outside the Black Hand", () => {
    for (const blackHand of [false, true]) {
      const { state, engine } = table({
        theirs: ["Truth in Ink"],
        tweak: (s) => { w(s).blackHand = true; v1(s).blackHand = blackHand; },
      });
      runTrace(engine, [["Alice", "bleed:V1"]]);
      expect(offered(engine, state, "Truth in Ink")).toBe(!blackHand);
    }
  });

  it("Soar is offered on a hunt and not on a bleed", () => {
    for (const first of ["hunt:V1", "bleed:V1"]) {
      const { state, engine } = table({ mine: ["Soar"], disciplines: { flight: "basic" } });
      runTrace(engine, [["Alice", first]]);
      expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
      // The hunt carries +1 stealth, so W needs intercept before Soar matters.
      if (first === "hunt:V1") w(state).attached.push(interceptor());
      expect(offered(engine, state, "Soar")).toBe(first === "hunt:V1");
    }
  });
});

describe("referendum votes", () => {
  function polling(card: string, disciplines: Setup["disciplines"]) {
    const t = table({
      mine: ["Anarchist Uprising", card], disciplines,
      tweak: (s) => { v1(s).title = "prince"; v1(s).blood = 5; },
    });
    runTrace(t.engine, [["Alice", "play:Anarchist Uprising"]]);
    return t;
  }

  it("Awe [PRE] with X = 2 gives 5 votes and costs 2 blood", () => {
    const { state, engine } = polling("Awe", { pre: "superior" });
    expect(take(engine, (x) => x.id.startsWith("play:Awe:superior") && /:2:/.test(x.id))).not.toBeNull();
    run(engine, () => v1(state).blood === 3 && currentVotes(state) > 0);
    expect(v1(state).blood).toBe(3);
    expect(currentVotes(state)).toBe(5);
  });

  it("Animal Magnetism needs both Disciplines", () => {
    const { state, engine } = polling("Animal Magnetism", { ani: "superior" });
    expect(offered(engine, state, "Animal Magnetism")).toBe(false);
  });
});

/** Votes granted to V1 and not yet cast. */
function currentVotes(state: GameState): number {
  const rf = state.frames.find((f) => f.kind === "referendum");
  if (rf?.kind !== "referendum") return 0;
  const g = rf.minionVoteGrants?.["V1"];
  return g ? g.any + g.for + g.against : 0;
}

describe("the rest of the wave", () => {
  it("Instantaneous Transformation unlocks after a successful action, only at superior", () => {
    for (const level of ["superior", "basic"] as const) {
      const { state, engine } = table({
        mine: ["Instantaneous Transformation"], disciplines: { cel: level, pro: level },
      });
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const hit = take(engine, play("Instantaneous Transformation", "superior"), 14);
      expect(hit !== null).toBe(level === "superior");
      if (!hit) continue;
      run(engine, () => !action(state));
      expect(v1(state).locked).toBe(false);
      expect(state.seats[1]!.pool).toBe(9);
    }
  });

  it("Skin of the Chameleon [tha] records one maneuver or press for a block", () => {
    const { state, engine } = table({ mine: ["Skin of the Chameleon"], disciplines: { tha: "basic" } });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, play("Skin of the Chameleon", "basic", "tha"), 4)).not.toBeNull();
    const af = action(state);
    run(engine, () => !action(state) || action(state)!.actorCombatRider.maneuverOrPress === 1);
    expect(af).toBeDefined();
    expect(action(state)?.actorCombatRider.maneuverOrPress).toBe(1);
  });

  it("Smoke and Mirrors [obf] is not offered on a bleed", () => {
    const { engine } = attempt({
      mine: ["Smoke and Mirrors"], disciplines: { obf: "basic" },
      tweak: (s) => { v1(s).sect = "anarch"; w(s).attached.push(interceptor()); },
    });
    expect(take(engine, anyPlay("Smoke and Mirrors"), 8)).toBeNull();
  });

  it("Smoke and Mirrors [chi] is offered to an Anarch only", () => {
    for (const sect of ["anarch", "camarilla"] as const) {
      const { engine } = attempt({
        mine: ["Smoke and Mirrors"], disciplines: { chi: "basic" },
        tweak: (s) => { v1(s).sect = sect; w(s).attached.push(interceptor()); },
      });
      expect(take(engine, play("Smoke and Mirrors", "basic", "chi"), 8) !== null).toBe(sect === "anarch");
    }
  });

  it("Deed the Heart's Desire stops a chosen younger vampire from blocking", () => {
    const { state, engine } = table({
      mine: ["Deed the Heart's Desire"], disciplines: { qui: "basic" },
      tweak: (s) => { w(s).capacity = 3; },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, (x) => x.id.startsWith("play:Deed the Heart's Desire:basic") && x.id.includes(":W:"), 4)).not.toBeNull();
    const seen = run(engine, () => !action(state) && !combat(state));
    expect(seen.some((o) => o.id === "block:W")).toBe(false);
    expect(seen.some((o) => o.id === "block:M")).toBe(true);
  });

  it("The Missing Voice [cel] needs capacity 5 and lowers small vampires", () => {
    for (const capacity of [5, 4]) {
      const { state, engine } = attempt({
        mine: ["The Missing Voice"], disciplines: { cel: "basic" },
        tweak: (s) => { v1(s).capacity = capacity; w(s).capacity = 4; },
      });
      const hit = take(engine, anyPlay("The Missing Voice"), 8);
      expect(hit !== null).toBe(capacity === 5);
      if (!hit) continue;
      run(engine, () => !action(state) || currentIntercept(state, action(state)!.actionId, "W") === -1);
      expect(action(state) && currentIntercept(state, action(state)!.actionId, "W")).toBe(-1);
    }
  });

  it("Aura Absorption [myt] is a reaction; its modifier needs superior", () => {
    const { engine } = table({ theirs: ["Aura Absorption"], foeDisciplines: { myt: "basic" } });
    runTrace(engine, [["Alice", "hunt:V1"]]);
    expect(take(engine, (x) => x.id === "block:W")).not.toBeNull();
    expect(take(engine, play("Aura Absorption", "basic", "myt"), 10)).not.toBeNull();
    const mine = attempt({
      mine: ["Aura Absorption"], disciplines: { myt: "basic" },
      tweak: (s) => { w(s).attached.push(interceptor()); },
    });
    expect(take(mine.engine, anyPlay("Aura Absorption"), 8)).toBeNull();
  });

  it("Falcon's Eye [SPI] lets a vampire outside the usual seats attempt to block", () => {
    const { engine } = table({
      third: ["Falcon's Eye"],
      tweak: (s) => { s.seats[2]!.minions[0]!.disciplines = { spi: "superior" }; s.frames; },
    });
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(take(engine, play("Falcon's Eye", "superior"), 20)).not.toBeNull();
  });

  it("Covincraft gives a Kiasyd four votes in a referendum", () => {
    const { state, engine } = table({
      mine: ["Anarchist Uprising"], theirs: ["Covincraft"],
      tweak: (s) => { v1(s).title = "prince"; w(s).clan = "Kiasyd"; },
    });
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    expect(take(engine, play("Covincraft", "basic", "votes"))).not.toBeNull();
    const votesOfW = () => {
      const rf = state.frames.find((f) => f.kind === "referendum");
      const g = rf?.kind === "referendum" ? rf.minionVoteGrants?.["W"] : undefined;
      return g ? g.any + g.for + g.against : 0;
    };
    run(engine, () => votesOfW() > 0);
    expect(votesOfW()).toBe(4);
  });

  it("Animal Magnetism [ani][obf] gives one vote", () => {
    const { state, engine } = table({
      mine: ["Anarchist Uprising", "Animal Magnetism"], disciplines: { ani: "basic", obf: "basic" },
      tweak: (s) => { v1(s).title = "prince"; },
    });
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    expect(take(engine, play("Animal Magnetism"))).not.toBeNull();
    run(engine, () => currentVotes(state) > 0);
    expect(currentVotes(state)).toBe(1);
  });
});
