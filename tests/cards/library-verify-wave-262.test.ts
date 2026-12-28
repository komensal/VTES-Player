/**
 * Wave 262 — priority precon combat cards and a wake: Wake with Evening's
 * Freshness, Flash, Quickness, Rego Motum, Walk of Flame, Hunger of Marduk,
 * Claws of the Dead, Body Arsenal, Wolf Claws (+ the G00112 siblings Blood
 * Agony and Chiropteran Marauder) and the dodge rulings of Soul Burn and
 * Blood Rage. Expectations come from the printed cards and the rulings.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const entry = (id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over });
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const offers = (engine: VtesEngine, frag: string): boolean => ids(engine).some((i) => i.includes(frag));

type Game = { state: GameState; engine: VtesEngine };

/** Alice's V1 (every tested discipline, superior) bleeds, Bob's M blocks. */
function fight(
  alice: string[],
  bob: string[] = [],
  setup: (state: GameState) => void = () => {},
): Game {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    disciplines: { tha: "superior", cel: "superior", pro: "superior", vic: "superior", qui: "superior" },
    blood: 5, capacity: 9, strength: 1,
  });
  Object.assign(find(state, "M"), {
    disciplines: { cel: "superior", for: "superior", tha: "superior" }, blood: 6, capacity: 9, strength: 1,
  });
  alice.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
  bob.forEach((n, i) => state.seats[1]!.hand.push({ id: `b${i}`, name: n }));
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  until(engine, (dp) => dp.options.some((o) => o.id === "block:M"));
  engine.choose("block:M");
  until(engine, (dp) => dp.window.startsWith("combat."));
  return { state, engine };
}

/** Passes (and takes hand strikes / ends presses) until `stop`. */
function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  seen: (dp: DecisionPoint) => void = () => {},
): DecisionPoint {
  for (let i = 0; i < 300; i++) {
    const dp = engine.decision();
    if (!dp) break;
    seen(dp);
    if (stop(dp)) return dp;
    const next = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
    engine.choose(next.id);
  }
  throw new Error(`not reached; options: ${ids(engine).join(", ")}`);
}

/** Take the first option with this prefix, when it comes up. */
function take(engine: VtesEngine, prefix: string): void {
  const dp = until(engine, (d) => d.options.some((o) => o.id.startsWith(prefix)));
  engine.choose(dp.options.find((o) => o.id.startsWith(prefix))!.id);
}
/** Like `take`, then let the card resolve (three as-played passes). */
function play(engine: VtesEngine, state: GameState, prefix: string): void {
  const dp = until(engine, (d) => d.options.some((o) => o.id.startsWith(prefix)));
  const option = dp.options.find((o) => o.id.startsWith(prefix))!;
  if (option.kind !== "playCard") throw new Error(`not a card: ${option.id}`);
  engine.choose(option.id);
  until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === option.card));
}
const atWindow = (engine: VtesEngine, window: string): DecisionPoint =>
  until(engine, (dp) => dp.window === window);
/** Plays the combat out, reporting whether any decision offered `frag`. */
function everOffered(engine: VtesEngine, state: GameState, frag: string): boolean {
  let seen = false;
  for (let i = 0; i < 200 && combat(state); i++) {
    const dp = engine.decision()!;
    if (dp.options.some((o) => o.id.includes(frag))) seen = true;
    const next = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
    engine.choose(next.id);
  }
  return seen;
}
function finish(engine: VtesEngine, state: GameState): void {
  everOffered(engine, state, "\u0000");
}
const hits = (state: GameState, minion: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === minion
    ? [{ amount: e.amount, aggravated: e.aggravated === true }] : []));

// ---------------------------------------------------------------------------
// Wake with Evening's Freshness (102137)
// ---------------------------------------------------------------------------

const WEF = "Wake with Evening's Freshness";
const WEF_PLAY = `play:${WEF}:`;

function wakeGame(setup: (state: GameState) => void = () => {}, name = WEF): Game {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, disciplines: { dom: "basic" } });
  Object.assign(find(state, "W"), { blood: 4, locked: true, disciplines: { pot: "basic" } });
  find(state, "M").locked = true;
  state.seats[1]!.hand = [{ id: "wake", name }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}
const mended = (state: GameState, minion: string): number[] =>
  state.eventLog.flatMap((e) => (e.type === "DamageMended" && e.minion === minion ? [e.amount] : []));
const actionOver = (state: GameState) => !state.frames.some((f) => f.kind === "action" || f.kind === "combat");

describe(WEF, () => {
  it("printed: a locked vampire wakes and may block", () => {
    const { state, engine } = wakeGame();
    until(engine, (dp) => dp.options.some((o) => o.id.startsWith(WEF_PLAY)));
    expect(offers(engine, "block:W")).toBe(false);
    play(engine, state, `${WEF_PLAY}basic:W`);
    until(engine, (dp) => dp.options.some((o) => o.id === "block:W"));
    expect(find(state, "W")).toMatchObject({ locked: true, awake: true });
  });

  it("printed (negative): only a LOCKED vampire — not an unlocked one, not a locked ally", () => {
    const unlocked = wakeGame((s) => { find(s, "W").locked = false; find(s, "M").locked = false; });
    let seen = false;
    until(unlocked.engine, () => actionOver(unlocked.state), (dp) => {
      if (dp.options.some((o) => o.id.startsWith(WEF_PLAY))) seen = true;
    });
    expect(seen).toBe(false);

    const ally = wakeGame((s) => {
      s.seats[1]!.minions = [makeAlly("AL", "Bob", 3)];
      s.seats[1]!.minions[0]!.locked = true;
    });
    until(ally.engine, () => actionOver(ally.state), (dp) => {
      if (dp.options.some((o) => o.id.startsWith(WEF_PLAY))) seen = true;
    });
    expect(seen).toBe(false);
  });

  for (const ruling of ["ANK 20200629-2", "LSJ 20091208", "RTR 19951017"]) {
    it(`${ruling}: replaced at the next unlock phase, BEFORE anything unlocks`, () => {
      const { state, engine } = wakeGame((s) => {
        s.seats[1]!.library.push({ id: "lib1", name: "Dodge" });
      });
      play(engine, state, `${WEF_PLAY}basic:W`);
      expect(state.seats[1]!.hand.some((c) => c.id === "lib1")).toBe(false);
      until(engine, () => actionOver(state));
      expect(state.seats[1]!.hand.some((c) => c.id === "lib1")).toBe(false);
      const before = state.eventLog.length;
      for (let i = 0; i < 80 && !state.eventLog.slice(before).some((e) => e.type === "MinionUnlocked"); i++) {
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      const after = state.eventLog.slice(before);
      const drawn = after.findIndex((e) => e.type === "CardDrawn" && e.cardId === "lib1");
      const unlockedAt = after.findIndex((e) => e.type === "MinionUnlocked" && e.minion === "W");
      expect(drawn).toBeGreaterThanOrEqual(0);
      expect(unlockedAt).toBeGreaterThan(drawn);
    });
  }

  it("TOM 19951129: the woken vampire need not block", () => {
    const { state, engine } = wakeGame();
    play(engine, state, `${WEF_PLAY}basic:W`);
    until(engine, (dp) => dp.options.some((o) => o.id === "block:W"));
    expect(offers(engine, "pass")).toBe(true);
    until(engine, () => actionOver(state));
    expect(state.eventLog.some((e) => e.type === "BlockDeclared")).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("LSJ 20091123: playable after action resolution", () => {
    const { state, engine } = wakeGame((s) => {
      find(s, "W").disciplines = { pot: "basic" };
      s.seats[1]!.hand.push({ id: "tp", name: "Touch of Pain" });
    });
    until(engine, (dp) => dp.window === "action.afterResolution" && dp.options.some((o) => o.id.startsWith(WEF_PLAY)));
    expect(offers(engine, "play:Touch of Pain")).toBe(false);
    play(engine, state, `${WEF_PLAY}basic:W`);
    until(engine, (dp) => dp.options.some((o) => o.id.startsWith("play:Touch of Pain:basic:W")));
    expect(find(state, "W").locked).toBe(true);
  });

  it("ANK 20210817: playable while another card is being played, outside combat", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "basic" }, blood: 4 });
    find(state, "W").locked = true;
    state.seats[0]!.hand = [{ id: "cond", name: "Conditioning" }];
    state.seats[1]!.hand = [{ id: "wake", name: WEF }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    take(engine, "play:Conditioning:basic:V1");
    expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(true);
    play(engine, state, `${WEF_PLAY}basic:W`);
    expect(find(state, "W")).toMatchObject({ locked: true, awake: true });
  });

  it("ANK 20210817 (negative): not with no action, not while a combat card is being played", () => {
    const idle = threeSeatGame();
    find(idle, "W").locked = true;
    idle.seats[1]!.hand = [{ id: "wake", name: WEF }];
    expect(offers(new VtesEngine(idle, testRegistry), WEF_PLAY)).toBe(false);

    const { state, engine } = fight(["Flash"], [WEF], (s) => { find(s, "W").locked = true; });
    take(engine, "play:Flash:superior:V1");
    expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(true);
    let seen = false;
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "a0"), (dp) => {
      if (dp.options.some((o) => o.id.startsWith(WEF_PLAY))) seen = true;
    });
    expect(seen).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Flash (100744)
// ---------------------------------------------------------------------------

describe("Flash", () => {
  it("[cel]: a maneuver OR a press, one of them", () => {
    const m = fight(["Flash"]);
    atWindow(m.engine, "combat.range");
    play(m.engine, m.state, "play:Flash:basic:V1");
    until(m.engine, (dp) => dp.window === "combat.chooseStrike");
    expect(combat(m.state)!.range).toBe("long");
    expect(combat(m.state)!.presses.acting).toBe(0);

    const p = fight(["Flash"]);
    until(p.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    expect(offers(p.engine, "play:Flash:basic:V1:press:continue")).toBe(true);
    expect(offers(p.engine, "play:Flash:superior")).toBe(false);
    take(p.engine, "play:Flash:basic:V1:press:continue");
    until(p.engine, () => combat(p.state)?.round === 2);
  });

  it("[cel] press: it can also END a press the opponent used (control: none pending, no such option)", () => {
    const run = (cancel: boolean): number => {
      const g = fight(["Flash"], ["Flash"]);
      until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
      expect(offers(g.engine, "play:Flash:basic:V1:press:cancel")).toBe(false);
      g.engine.choose("pass");
      play(g.engine, g.state, "play:Flash:basic:M:press:continue");
      until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
      if (cancel) play(g.engine, g.state, "play:Flash:basic:V1:press:cancel");
      let rounds = 1;
      until(g.engine, () => !combat(g.state), () => { rounds = Math.max(rounds, combat(g.state)?.round ?? 0); });
      return rounds;
    };
    expect(run(true)).toBe(1);
    expect(run(false)).toBe(2);
  });

  it("[CEL]: a maneuver plus one optional press; the basic-only vampire has no such mode", () => {
    const g = fight(["Flash"]);
    atWindow(g.engine, "combat.range");
    play(g.engine, g.state, "play:Flash:superior:V1");
    expect(combat(g.state)!.presses.acting).toBe(1);
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    expect(offers(g.engine, "press:continue")).toBe(true);
    expect(offers(g.engine, "press:end")).toBe(false);
    expect(offers(g.engine, "pass")).toBe(true); // optional

    const basic = fight(["Flash"], [], (s) => { find(s, "V1").disciplines = { cel: "basic" }; });
    atWindow(basic.engine, "combat.range");
    expect(offers(basic.engine, "play:Flash:basic")).toBe(true);
    expect(offers(basic.engine, "play:Flash:superior")).toBe(false);
  });

  it("TOM 19960521: the optional press is for the current round only", () => {
    const g = fight(["Flash", "Flash"]);
    atWindow(g.engine, "combat.range");
    play(g.engine, g.state, "play:Flash:superior:V1");
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    take(g.engine, "play:Flash:basic:V1:press:continue"); // continue without spending the credit
    until(g.engine, () => combat(g.state)?.round === 2);
    expect(combat(g.state)!.presses.acting).toBe(0);
    expect(everOffered(g.engine, g.state, "press:continue")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Quickness (101532)
// ---------------------------------------------------------------------------

describe("Quickness", () => {
  // LSJ 20001206 / ANK 20211124 are asserted below, both orders.
  const strikes = (g: Game) =>
    g.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M").length;

  it("[cel]: a LIMITED additional strike — no Blur after it; [cel] has no superior mode", () => {
    const g = fight(["Quickness", "Blur"], [], (s) => { find(s, "V1").disciplines = { cel: "basic" }; });
    until(g.engine, (dp) => dp.options.some((o) => o.id.startsWith("play:Quickness:basic")));
    expect(offers(g.engine, "play:Quickness:superior")).toBe(false);
    play(g.engine, g.state, "play:Quickness:basic:V1");
    expect(everOffered(g.engine, g.state, "play:Blur")).toBe(false);
    expect(strikes(g)).toBe(2);
  });

  for (const ruling of ["LSJ 20001206", "ANK 20211124"]) {
    it(`${ruling}: with [CEL] Quickness a limited additional strike can be played before or after`, () => {
      for (const order of [["Quickness:superior", "Blur:basic"], ["Blur:basic", "Quickness:superior"]]) {
        const g = fight(["Quickness", "Blur"]);
        for (const card of order) play(g.engine, g.state, `play:${card}:V1`);
        finish(g.engine, g.state);
        expect(strikes(g)).toBe(3);
      }
    });
  }

  it("only one Quickness each round", () => {
    const g = fight(["Quickness", "Quickness"]);
    play(g.engine, g.state, "play:Quickness:superior:V1");
    expect(everOffered(g.engine, g.state, "play:Quickness")).toBe(false);
    expect(strikes(g)).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Rego Motum (101588)
// ---------------------------------------------------------------------------

describe("Rego Motum", () => {
  const REGO = "play:Rego Motum:";
  const toResolution = (g: Game) =>
    until(g.engine, (dp) => dp.window === "combat.damageResolution" && dp.seat === "Bob");

  it("printed: [tha] prevents 2, [THA] 4, for 1 blood; no [tha], no card", () => {
    for (const [mode, prevented] of [["basic", 2], ["superior", 4]] as const) {
      const g = fight([], ["Rego Motum"], (s) => { find(s, "V1").strength = 5; });
      toResolution(g);
      play(g.engine, g.state, `${REGO}${mode}:M`);
      finish(g.engine, g.state);
      expect(mended(g.state, "M")).toEqual([5 - prevented]);
      expect(g.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "M" && e.amount === 1)).toBe(true);
    }
    const basicOnly = fight([], ["Rego Motum"], (s) => { find(s, "M").disciplines = { tha: "basic" }; });
    toResolution(basicOnly);
    expect(offers(basicOnly.engine, `${REGO}basic`)).toBe(true);
    expect(offers(basicOnly.engine, `${REGO}superior`)).toBe(false);
    const none = fight([], ["Rego Motum"], (s) => { find(s, "M").disciplines = { for: "superior" }; });
    expect(everOffered(none.engine, none.state, REGO)).toBe(false);
  });

  it("printed: only one Rego Motum each round", () => {
    const g = fight([], ["Rego Motum", "Rego Motum"], (s) => { find(s, "V1").strength = 6; });
    toResolution(g);
    play(g.engine, g.state, `${REGO}basic:M`);
    expect(everOffered(g.engine, g.state, REGO)).toBe(false);
    expect(mended(g.state, "M")).toEqual([4]);
  });

  it("RTR 20041202: fewer points than the card prevents — all of them are prevented", () => {
    const g = fight([], ["Rego Motum"], (s) => { find(s, "V1").strength = 3; });
    toResolution(g);
    play(g.engine, g.state, `${REGO}superior:M`);
    finish(g.engine, g.state);
    expect(mended(g.state, "M")).toEqual([]);
  });

  for (const ruling of ["ANK 20200318", "LSJ 20001114"]) {
    it(`${ruling}: unused prevention points are not carried over to the next strike`, () => {
      const g = fight(["Blur"], ["Rego Motum"]);
      play(g.engine, g.state, "play:Blur:basic:V1");
      toResolution(g);
      play(g.engine, g.state, `${REGO}superior:M`);
      finish(g.engine, g.state);
      expect(mended(g.state, "M")).toEqual([1]); // only the additional strike
    });
  }

  it("LSJ 20001114: cannot be used when there is no damage to prevent (control: at close range it can)", () => {
    const g = fight([], ["Rego Motum"]);
    combat(g.state)!.range = "long"; // the hand strike does not reach
    expect(everOffered(g.engine, g.state, REGO)).toBe(false);
    const control = fight([], ["Rego Motum"]);
    expect(everOffered(control.engine, control.state, REGO)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Walk of Flame (102139)
// ---------------------------------------------------------------------------

describe("Walk of Flame", () => {
  function secondRound(setup: (s: GameState) => void = () => {}): Game {
    const g = fight(["Walk of Flame"], [], setup);
    combat(g.state)!.round = 2;
    return g;
  }

  it("printed: not usable during the first round", () => {
    const g = fight(["Walk of Flame"]);
    atWindow(g.engine, "combat.chooseStrike");
    expect(offers(g.engine, "play:Walk of Flame")).toBe(false);
  });

  it("printed: [tha] 1R aggravated, [THA] 2R aggravated — reaching long range", () => {
    for (const [mode, amount] of [["basic", 1], ["superior", 2]] as const) {
      const g = secondRound();
      combat(g.state)!.range = "long";
      play(g.engine, g.state, `play:Walk of Flame:${mode}:V1`);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")).toEqual([{ amount, aggravated: true }]);
    }
  });

  it("printed (negative): needs Thaumaturgy, and [tha] has no superior mode", () => {
    const basic = secondRound((s) => { find(s, "V1").disciplines = { tha: "basic" }; });
    atWindow(basic.engine, "combat.chooseStrike");
    expect(offers(basic.engine, "play:Walk of Flame:basic")).toBe(true);
    expect(offers(basic.engine, "play:Walk of Flame:superior")).toBe(false);
    const none = secondRound((s) => { find(s, "V1").disciplines = { cel: "superior" }; });
    atWindow(none.engine, "combat.chooseStrike");
    expect(offers(none.engine, "play:Walk of Flame")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Hunger of Marduk (102227)
// ---------------------------------------------------------------------------

describe("Hunger of Marduk", () => {
  const HOM = "play:Hunger of Marduk:";
  const hunger = (bob: string[] = [], alice: string[] = [], setup: (s: GameState) => void = () => {}) =>
    fight(["Hunger of Marduk", ...alice], bob, (s) => {
      find(s, "V1").clan = "Banu Haqim";
      setup(s);
    });

  it("printed: before range only; Banu Haqim with [tha] only", () => {
    const g = hunger();
    expect(g.engine.decision()!.window).toBe("combat.beforeRange");
    expect(offers(g.engine, `${HOM}superior`)).toBe(true);
    atWindow(g.engine, "combat.range");
    expect(everOffered(g.engine, g.state, HOM)).toBe(false);

    const otherClan = hunger([], [], (s) => { find(s, "V1").clan = "Tremere"; });
    expect(everOffered(otherClan.engine, otherClan.state, HOM)).toBe(false);
    const basic = hunger([], [], (s) => { find(s, "V1").disciplines = { tha: "basic" }; });
    expect(offers(basic.engine, `${HOM}basic`)).toBe(true);
    expect(offers(basic.engine, `${HOM}superior`)).toBe(false);
  });

  it("printed: a ranged strike stealing 1 / 2 blood, or life that becomes blood", () => {
    for (const [mode, amount] of [["basic", 1], ["superior", 2]] as const) {
      for (const kind of ["vampire", "ally"] as const) {
        const g = hunger([], [], (s) => { if (kind === "ally") Object.assign(find(s, "M"), { kind: "ally" }); });
        play(g.engine, g.state, `${HOM}${mode}:V1`);
        atWindow(g.engine, "combat.chooseStrike");
        combat(g.state)!.range = "long";
        take(g.engine, "strike:stealBlood");
        finish(g.engine, g.state);
        expect(find(g.state, "M").blood).toBe(6 - amount);
        expect(find(g.state, "V1").blood).toBe(5 + amount);
      }
    }
  });

  it("ANK 20220207: the provided strike can be chosen more than once in the round", () => {
    const g = hunger([], ["Blur"]);
    play(g.engine, g.state, `${HOM}basic:V1`);
    atWindow(g.engine, "combat.chooseStrike");
    take(g.engine, "strike:stealBlood");
    play(g.engine, g.state, "play:Blur:basic:V1");
    take(g.engine, "strike:stealBlood");
    finish(g.engine, g.state);
    expect(find(g.state, "M").blood).toBe(4);
    expect(find(g.state, "V1").blood).toBe(5); // 5 - 1 damage - 1 Blur + 2 stolen
  });

  it("ANK 20220207: still offered on Blur's additional strikes after a different first strike", () => {
    const g = hunger([], ["Blur"]);
    play(g.engine, g.state, `${HOM}superior:V1`);
    atWindow(g.engine, "combat.chooseStrike");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
    take(g.engine, "strike:hand");
    until(g.engine, (dp) => dp.options.some((o) => o.id.startsWith("play:Blur:superior:V1")));
    take(g.engine, "play:Blur:superior:V1");
    until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
  });

  it("ANK 20220207: in a combat queued by Psyche! [CEL], played before range, offered first and on Blur's strikes", () => {
    const g = hunger([], ["Psyche!", "Blur"]);
    take(g.engine, "strike:hand");
    take(g.engine, "play:Psyche!:superior:V1");
    until(g.engine, (dp) => dp.window === "combat.beforeRange" && dp.options.some((o) => o.id.startsWith(`${HOM}superior`)));
    play(g.engine, g.state, `${HOM}superior:V1`);
    until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
    take(g.engine, "strike:hand");
    take(g.engine, "play:Blur:superior:V1");
    until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
  });

  it("ANK 20220207: at long range after a .44 Magnum strike, offered on Blur's additional strikes (owner report)", () => {
    const g = hunger([], ["Blur"], (s) => {
      find(s, "V1").attached.push({ card: { id: "gun", name: ".44 Magnum" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon", "gun"] });
    });
    play(g.engine, g.state, `${HOM}superior:V1`);
    until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    combat(g.state)!.range = "long";
    const first = until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
    take(g.engine, "ability:.44 Magnum:gun");
    take(g.engine, "play:Blur:superior:V1");
    const next = until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
  });

  it("owner report 2026-12-28: after the gun's maneuver, the initial strike is the gun's, Blur's strike may steal", () => {
    const g = hunger([], ["Blur"], (s) => {
      find(s, "V1").attached.push({ card: { id: "gun", name: ".44 Magnum" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon", "gun"] });
    });
    play(g.engine, g.state, `${HOM}superior:V1`);
    take(g.engine, "ability:.44 Magnum:gun:maneuver");
    const first = until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    expect(combat(g.state)!.range).toBe("long");
    // The maneuver committed the gun for the INITIAL strike (rulebook, Choose Strike).
    expect(first.options.map((o) => o.id)).toEqual(["ability:.44 Magnum:gun:strike"]);
    take(g.engine, "ability:.44 Magnum:gun:strike");
    take(g.engine, "play:Blur:superior:V1");
    const next = until(g.engine, (dp) => dp.window === "combat.chooseStrike" && dp.seat === "Alice");
    // "For additional strikes, any strike can be chosen" — hand and the steal included.
    expect(next.options.some((o) => o.id === "strike:hand")).toBe(true);
    expect(offers(g.engine, "strike:stealBlood")).toBe(true);
  });

  it("printed: the strike is for THIS round only", () => {
    const g = hunger([], ["Flash"]);
    play(g.engine, g.state, `${HOM}basic:V1`);
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    take(g.engine, "play:Flash:basic:V1:press:continue");
    until(g.engine, () => combat(g.state)?.round === 2);
    expect(everOffered(g.engine, g.state, "strike:stealBlood")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Aggravated hand strikes: group G00112 (RTR 19960112)
// ---------------------------------------------------------------------------

/** [card, discipline, mode, blood cost] */
const AGGRAVATORS = [
  ["Claws of the Dead", "pro", "basic", 1],
  ["Wolf Claws", "pro", "basic", 1],
  ["Body Arsenal", "vic", "basic", 2],
  ["Body Arsenal", "vic", "superior", 2],
  ["Chiropteran Marauder", "vic", "superior", 1],
] as const;

/** Play the card in a round fought at long range, then continue to round 2. */
function secondRoundAfter(card: string, mode: string): Game {
  const g = fight([card, "Flash"]);
  atWindow(g.engine, "combat.range");
  play(g.engine, g.state, "play:Flash:superior:V1");
  play(g.engine, g.state, `play:${card}:${mode}:V1`);
  until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
  g.engine.choose("press:continue");
  until(g.engine, () => combat(g.state)?.round === 2);
  return g;
}

describe("RTR 19960112 — aggravated hand strikes", () => {
  for (const [card, discipline, mode, cost] of AGGRAVATORS) {
    const PLAY = `play:${card}:${mode}:V1`;

    it(`RTR 19960112: ${card} [${mode}] may be played after both strikes are chosen, and then affects them`, () => {
      const g = fight([card]);
      until(g.engine, (dp) => dp.window === "combat.beforeResolution" && dp.seat === "Alice");
      expect(combat(g.state)!.strikes.acting).toBeTruthy();
      expect(combat(g.state)!.strikes.opposing).toBeTruthy();
      play(g.engine, g.state, PLAY);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")[0]!.aggravated).toBe(true);
    });

    it(`RTR 19960112: ${card} [${mode}] is not offered once damage is being resolved`, () => {
      const g = fight([card]);
      atWindow(g.engine, "combat.damageResolution");
      expect(everOffered(g.engine, g.state, PLAY)).toBe(false);
    });

    it(`${card} [${mode}]: hand strikes aggravated, ${cost} blood, [${discipline}] needed`, () => {
      const g = fight([card]);
      play(g.engine, g.state, PLAY);
      expect(find(g.state, "V1").blood).toBe(5 - cost);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")[0]!.aggravated).toBe(true);
      expect(hits(g.state, "V1")[0]!.aggravated).toBe(false);
      const without = fight([card], [], (s) => { find(s, "V1").disciplines = { cel: "superior" }; });
      expect(everOffered(without.engine, without.state, `play:${card}:`)).toBe(false);
    });
  }

  for (const [card, discipline] of [["Claws of the Dead", "pro"], ["Wolf Claws", "pro"], ["Body Arsenal", "vic"]] as const) {
    it(`${card}: lasts this round only, and a [${discipline}] vampire has no superior mode`, () => {
      const g = secondRoundAfter(card, "basic");
      expect(combat(g.state)!.handStrikesAggravated.acting).toBe(false);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")[0]!.aggravated).toBe(false);

      const basic = fight([card], [], (s) => { find(s, "V1").disciplines = { [discipline]: "basic" }; });
      expect(everOffered(basic.engine, basic.state, `play:${card}:superior`)).toBe(false);
    });
  }

  it("Claws of the Dead [PRO]: a maneuver, and nothing aggravated", () => {
    const g = fight(["Claws of the Dead"]);
    atWindow(g.engine, "combat.range");
    play(g.engine, g.state, "play:Claws of the Dead:superior:V1");
    until(g.engine, (dp) => dp.window === "combat.chooseStrike");
    expect(combat(g.state)!.range).toBe("long");
    expect(combat(g.state)!.handStrikesAggravated.acting).toBe(false);
  });

  it("Wolf Claws [PRO]: a press, and nothing aggravated", () => {
    const g = fight(["Wolf Claws"]);
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    play(g.engine, g.state, "play:Wolf Claws:superior:V1:continue");
    until(g.engine, () => combat(g.state)?.round === 2);
    finish(g.engine, g.state);
    expect(hits(g.state, "M").every((h) => !h.aggravated)).toBe(true);
  });

  it("Wolf Claws [PRO]: the press can also end a press the opponent used", () => {
    const g = fight(["Wolf Claws"], ["Flash"]);
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    g.engine.choose("pass");
    play(g.engine, g.state, "play:Flash:basic:M:press:continue");
    until(g.engine, (dp) => dp.window === "combat.press" && dp.seat === "Alice");
    expect(offers(g.engine, "play:Wolf Claws:superior:V1:cancel")).toBe(true);
  });

  it("Body Arsenal [VIC]: +1 strength for the combat; [vic] gets none", () => {
    for (const [mode, strength] of [["basic", 1], ["superior", 2]] as const) {
      const g = secondRoundAfter("Body Arsenal", mode);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")[0]!.amount).toBe(strength);
    }
  });

  it("RTR 19960112: Blood Agony too may be played after both strikes are chosen", () => {
    for (const mode of ["basic", "superior"] as const) {
      const g = fight(["Blood Agony"]);
      combat(g.state)!.round = 2;
      until(g.engine, (dp) => dp.window === "combat.beforeResolution" && dp.seat === "Alice");
      play(g.engine, g.state, `play:Blood Agony:${mode}:V1`);
      finish(g.engine, g.state);
      expect(hits(g.state, "M")[0]!.aggravated).toBe(true);
    }
    const first = fight(["Blood Agony"]);
    until(first.engine, (dp) => dp.window === "combat.beforeResolution" || dp.window === "combat.damageResolution");
    expect(offers(first.engine, "play:Blood Agony")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// LSJ 20040928: a dodged Soul Burn / Blood Rage does not nullify weapons
// ---------------------------------------------------------------------------

describe("LSJ 20040928: the dodge", () => {
  for (const [name, mode] of [["Soul Burn", "superior"], ["Blood Rage", "superior"]] as const) {
    it(`LSJ 20040928: ${name} dodged — the foe's later weapon strike this round does its damage`, () => {
      const run = (dodge: boolean): number[] => {
        const g = fight([name], ["Dodge", "Blur"], (s) => {
          find(s, "M").attached.push(entry("gun1", ".44 Magnum", { tags: ["weapon", "gun"] }));
        });
        play(g.engine, g.state, `play:${name}:${mode}:V1`);
        if (dodge) play(g.engine, g.state, "play:Dodge:basic:M");
        else {
          until(g.engine, (dp) => dp.seat === "Bob" && dp.window === "combat.chooseStrike");
          g.engine.choose("strike:hand");
        }
        play(g.engine, g.state, "play:Blur:basic:M");
        take(g.engine, "ability:.44 Magnum:gun1:strike");
        finish(g.engine, g.state);
        return hits(g.state, "V1").map((h) => h.amount);
      };
      expect(run(true)).toEqual([2]); // the .44 lands
      expect(run(false)).toEqual([1]); // resolved: only the earlier hand strike, the .44 is nullified
    });
  }
});
