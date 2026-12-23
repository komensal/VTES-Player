/**
 * Wave 418 — CrimethInc. (100446): "Requires an Anarch. Only usable after
 * resolution of a successful action requiring an Anarch or making this
 * vampire Anarch. [pro] Unlock this Anarch. [qui] Unlock another ready
 * Anarch. [tha] Put this card in play. During your minion phase, you can
 * burn 1 pool to unlock a ready Anarch you control."
 * Rulings: LSJ 20070411 (playable on an unblocked action with no suitable
 * target), LSJ 20080603 / LSJ 20050128 (a Baron action requires an Anarch),
 * PIB 20150915 / LSJ 19981028 / ANK 20190425 (after resolution), group
 * Multi-discipline (LSJ 20011204-3 / PIB 20130704). docs/crimethinc-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, LegalOption, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CI = "CrimethInc.";
const ciOptions = (e: VtesEngine): LegalOption[] =>
  (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`play:${CI}`));
const minion = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

type Setup = (s: GameState) => void;

/**
 * Alice's V1 (Anarch baron, locked after acting) plays `action`; everyone
 * passes until CrimethInc. is offered or the action is over. Returns the
 * state, the engine, and whether the window offered the card.
 */
function run(action: string, setup: Setup = () => undefined, actor: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  Object.assign(minion(state, "V1"), { sect: "anarch", title: "baron", blood: 5, capacity: 6,
    disciplines: { pro: "basic", qui: "basic", tha: "basic" }, ...actor });
  state.seats[0]!.hand.push({ id: "ci", name: CI });
  if (action !== "") state.seats[0]!.hand.push({ id: "act", name: action });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  let offered = false;
  if (action === "bleed") engine.choose("bleed:V1");
  else {
    const opt = engine.decision()!.options.find((o) => o.id.startsWith(`play:${action}`));
    if (!opt) throw new Error(`${action} not playable: ${engine.decision()!.options.map((o) => o.id).join(", ")}`);
    engine.choose(opt.id);
  }
  for (let i = 0; i < 80 && !offered; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (ciOptions(engine).length > 0) { offered = true; break; }
    if (dp.window === "turn.minion" && state.frames.every((f) => f.kind !== "action")) break;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return { state, engine, offered };
}

describe("CrimethInc. — the window (requires an Anarch action / makes Anarch)", () => {
  it("LSJ 20080603 / LSJ 20050128: Open War requires a baron, so it requires an Anarch — offered after it resolves", () => {
    expect(testRegistry["Open War"]!.requiresSectsExplicit!()).toContain("anarch");
    expect(run("Open War").offered).toBe(true);
  });
  it("NEGATIVE: a built-in bleed requires no Anarch — never offered", () => {
    expect(run("bleed").offered).toBe(false);
  });
  it("positive: a card that makes the vampire Anarch (Anarch Secession) is a window too", () => {
    expect(testRegistry["Anarch Secession"]!.makesAnarch!()).toBe(true);
    expect(testRegistry["Anarch Secession"]!.requiresSectsExplicit!()).not.toContain("anarch");
  });
});

/** Open War resolves with V2 (a second Anarch of Alice's) locked, then the
 *  window is open; `pick` is the CrimethInc. option id suffix. */
function windowGame(setup: Setup = () => undefined) {
  return run("Open War", (s) => {
    const v1 = minion(s, "V1");
    s.seats[0]!.minions.push({ ...v1, id: "V2", name: "Second", locked: true, title: null, sect: "anarch", attached: [] } as never);
    setup(s);
  });
}
const opt = (e: VtesEngine, suffix: string) => ciOptions(e).find((o) => o.id === `play:${CI}:basic:V1:${suffix}ci`.replace("::", ":"));

function finish(engine: VtesEngine, state: GameState, picks: string[] = []): void {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || (dp.window === "turn.minion" && state.frames.every((f) => f.kind !== "action"))) return;
    const pick = picks.length > 0 ? dp.options.find((o) => o.id.startsWith(picks[0]!)) : undefined;
    if (pick) picks.shift();
    engine.choose((pick ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("CrimethInc. [pro] — unlock this Anarch", () => {
  it("the acting vampire (locked by acting) is unlocked", () => {
    const { state, engine } = windowGame();
    expect(minion(state, "V1").locked).toBe(true);
    engine.choose(ciOptions(engine).find((o) => o.id === `play:${CI}:basic:V1:pro:ci`)!.id);
    finish(engine, state);
    expect(minion(state, "V1").locked).toBe(false);
    // control: the other locked Anarch is untouched by the [pro] mode
    expect(minion(state, "V2").locked).toBe(true);
  });
  it("LSJ 20011204-3: the [pro] mode needs the vampire to hold [pro] — absent without it", () => {
    const { engine } = run("Open War", () => undefined, { disciplines: { qui: "basic", tha: "basic" } });
    expect(ciOptions(engine).map((o) => o.id)).toEqual([`play:${CI}:basic:V1:qui:ci`, `play:${CI}:basic:V1:tha:ci`]);
  });
});

describe("CrimethInc. [qui] — unlock another ready Anarch", () => {
  it("picks another locked ready Anarch and unlocks it, leaving the actor locked", () => {
    const { state, engine } = windowGame();
    engine.choose(ciOptions(engine).find((o) => o.id.includes(":qui:"))!.id);
    const dp = engine.decision()!;
    // the picker: V2 only (the actor is "another" excluded)
    expect(dp.options.map((o) => o.id)).toEqual([expect.stringContaining(":V2")]);
    engine.choose(dp.options[0]!.id);
    finish(engine, state);
    expect(minion(state, "V2").locked).toBe(false);
    expect(minion(state, "V1").locked).toBe(true);
  });
  it("NEGATIVE: not-Anarch, torpor and opponents' unlocked vampires are not candidates; an opponent's locked ready Anarch IS (no 'you control' printed)", () => {
    const { engine } = windowGame((s) => {
      minion(s, "V2").sect = "camarilla"; // locked but not an Anarch
      s.seats[1]!.minions.push(makeMinion("B1", "Bob's Anarch"));
      Object.assign(minion(s, "B1"), { sect: "anarch", locked: true });
      s.seats[1]!.minions.push(makeMinion("B2", "Bob's torpid Anarch"));
      Object.assign(minion(s, "B2"), { sect: "anarch", locked: true, inTorpor: true });
      s.seats[1]!.minions.push(makeMinion("B3", "Bob's unlocked Anarch"));
      Object.assign(minion(s, "B3"), { sect: "anarch", locked: false });
    });
    engine.choose(ciOptions(engine).find((o) => o.id.includes(":qui:"))!.id);
    expect(engine.decision()!.options.map((o) => o.id).filter((i) => !i.endsWith(":done"))).toEqual([expect.stringContaining(":B1")]);
  });
  it("LSJ 20070411: with no suitable target the card is still playable — it is played and does nothing", () => {
    const { state, engine } = windowGame((s) => { minion(s, "V2").sect = "camarilla"; });
    const qui = ciOptions(engine).find((o) => o.id.includes(":qui:"));
    expect(qui).toBeDefined();
    engine.choose(qui!.id);
    finish(engine, state);
    expect(state.seats[0]!.hand.some((c) => c.name === CI)).toBe(false);
    expect(minion(state, "V2").locked).toBe(true); // nothing was unlocked
    expect(minion(state, "V1").locked).toBe(true);
  });
});

describe("CrimethInc. [tha] — put in play; burn 1 pool in your minion phase to unlock a ready Anarch you control", () => {
  const abilities = (e: VtesEngine) =>
    (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`ability:${CI}:`));
  function inPlay() {
    const g = windowGame();
    g.engine.choose(ciOptions(g.engine).find((o) => o.id.includes(":tha:"))!.id);
    finish(g.engine, g.state);
    return g;
  }
  it("the card goes to the seat's play area, not the ash heap", () => {
    const { state } = inPlay();
    expect(getPerms(state)).toHaveLength(1);

  });
  it("burns 1 pool to unlock a locked ready Anarch you control — repeatable, the card never locks", () => {
    const { state, engine } = inPlay();
    const ab = abilities(engine);
    expect(ab.map((o) => o.id)).toEqual(expect.arrayContaining([expect.stringContaining(":V1"), expect.stringContaining(":V2")]));
    const pool = state.seats[0]!.pool;
    engine.choose(ab.find((o) => o.id.endsWith(":V2"))!.id);
    expect(minion(state, "V2").locked).toBe(false);
    expect(state.seats[0]!.pool).toBe(pool - 1);
    expect(getPerms(state)[0]!.locked).toBe(false);
    // again, on the other one
    engine.choose(abilities(engine).find((o) => o.id.endsWith(":V1"))!.id);
    expect(minion(state, "V1").locked).toBe(false);
    expect(state.seats[0]!.pool).toBe(pool - 2);
  });
  function thaGame(setup: Setup) {
    const g = windowGame(setup);
    g.engine.choose(ciOptions(g.engine).find((o) => o.id.includes(":tha:"))!.id);
    finish(g.engine, g.state);
    return g;
  }
  it("NEGATIVE: no pool means no offer (positive control above: pool 9 offers)", () => {
    const g = thaGame(() => undefined);
    expect(abilities(g.engine).length).toBeGreaterThan(0);
    g.state.seats[0]!.pool = 0;
    expect(abilities(g.engine)).toEqual([]);
  });
  it("NEGATIVE: a locked non-Anarch vampire you control is not offered; the locked Anarch is", () => {
    const g = thaGame((s) => { minion(s, "V2").sect = "camarilla"; });
    expect(abilities(g.engine).map((o) => o.id)).toEqual([expect.stringMatching(/:V1$/)]);
  });
  it("NEGATIVE: only in YOUR MINION phase — not in another phase of your turn", () => {
    const g = thaGame(() => undefined);
    expect(g.engine.decision()!.window).toBe("turn.minion");
    expect(abilities(g.engine).length).toBeGreaterThan(0);
    Object.assign(g.state.frames[0]!, { phase: "discard" });
    expect(g.engine.decision()!.window).not.toBe("turn.minion");
    expect(abilities(g.engine)).toEqual([]);
  });
  it("NEGATIVE: an opponent never gets the ability (you control)", () => {
    const g = thaGame((s) => { s.seats[1]!.minions.push(Object.assign(makeMinion("B1", "Bob"), { sect: "anarch", locked: true })); });
    expect(abilities(g.engine).some((o) => o.id.endsWith(":B1"))).toBe(false);
  });
});
function getPerms(state: GameState) {
  return state.seats[0]!.permanents.filter((p) => p.card.name === CI);
}


describe("CrimethInc. — the printed window, clause by clause", () => {
  function openWar(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(minion(state, "V1"), { sect: "anarch", title: "baron", blood: 5, capacity: 6, disciplines: { pro: "basic" } });
    state.seats[0]!.hand.push({ id: "ci", name: CI }, { id: "act", name: "Open War" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("PIB 20150915 / LSJ 19981028 / ANK 20190425: played after resolution, after combats — never before the action resolves", () => {
    const { engine } = openWar();
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Open War"))!.id);
    expect(ciOptions(engine)).toEqual([]);
    let sawWindow = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (ciOptions(engine).length > 0) { sawWindow = true; expect(dp.window).toBe("action.afterResolution"); break; }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(sawWindow).toBe(true);
  });
  it("NEGATIVE: a blocked (unsuccessful) action — not offered (positive control: the unblocked run above)", () => {
    const { state, engine } = openWar();
    // M needs +1 intercept to beat Open War's +1 stealth.
    minion(state, "M").attached.push({ card: { id: "sb1", name: "Sport Bike" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] } as never);
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Open War"))!.id);
    let blocked = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(ciOptions(engine)).toEqual([]);
      if (dp.window === "turn.minion" && state.frames.every((f) => f.kind !== "action")) break;
      const block = blocked ? undefined : dp.options.find((o) => o.id.startsWith("block:M"));
      if (block) blocked = true;
      engine.choose((block ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("press:end")) ?? dp.options[0]!).id);
    }
    expect(blocked).toBe(true);
  });
  it("Requires an Anarch: the printed requirement is the Anarch sect", () => {
    expect(testRegistry[CI]!.requiresSects!()).toEqual(["anarch"]);
  });
  it("a successful action that MAKES this vampire Anarch (Anarch Secession) opens the window", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(minion(state, "V1"), { sect: "camarilla", title: "prince", blood: 5, capacity: 6, disciplines: { pro: "basic" } });
    state.seats[0]!.hand.push({ id: "ci", name: CI }, { id: "act", name: "Anarch Secession" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("play:Anarch Secession"))!.id);
    let seen = false;
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (ciOptions(engine).length > 0) { seen = true; break; }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(minion(state, "V1").sect).toBe("anarch");
    expect(seen).toBe(true);
  });
});
