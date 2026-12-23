/**
 * Coordinate Attacks (100423) — rebuilt whole, docs/coordinate-attacks-design.md.
 * "Requires a ready unlocked Blood Brother of the same circle as another one
 * you control in combat. [san] Only usable at the end of a round if the minion
 * opposing the Blood Brother you control is still ready and combat is about to
 * end. After this round, this Blood Brother locks and enters combat with the
 * opposing minion. The first round of combat, the opposing minion cannot play
 * any strike cards. [SAN] As [san] above, and this Blood Brother gets an
 * optional maneuver on the first round of combat."
 * RTR 20030519, Circle LSJ 20020609.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Coordinate Attacks";
const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};

interface Opts {
  helper?: Partial<MinionState>;
  actor?: Partial<MinionState>;
  foe?: Partial<MinionState>;
}

function game(o: Opts = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 3, clan: "Blood Brother", printedCircle: "Chicago", disciplines: { san: "superior" }, ...o.actor,
  });
  Object.assign(find(state, "M"), { ...o.foe });
  state.seats[0]!.minions.push(
    makeMinion("BB2", "Alice", {
      blood: 3, clan: "Blood Brother", printedCircle: "Chicago", disciplines: { san: "superior" }, ...o.helper,
    }),
  );
  state.seats[0]!.hand.push({ id: "ca", name: N });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  for (let i = 0; i < 10 && engine.decision()?.window !== "combat.beforeRange"; i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
  return { state, engine };
}

/** Everybody passes until the End of Round window opens. */
function toEndOfRound(engine: VtesEngine): void {
  for (let i = 0; i < 60 && engine.decision() && engine.decision()!.window !== "combat.endOfRound"; i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
}
const offered = (engine: VtesEngine): string[] =>
  (engine.decision()?.options ?? []).filter((x) => x.id.includes(`play:${N}`)).map((x) => x.id);


const combat = (state: GameState) => state.frames.find((f) => f.kind === "combat");
const passAll = (engine: VtesEngine, until: (dp: NonNullable<ReturnType<VtesEngine["decision"]>>) => boolean, max = 80): void => {
  for (let i = 0; i < max && engine.decision() && !until(engine.decision()!); i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
};
/** Plays the card at End of Round and passes until the NEW combat opens. */
function playAndOpenNewCombat(level: "basic" | "superior", o: Opts = {}, dodge = false): { state: GameState; engine: VtesEngine } {
  const g = game(o);
  if (dodge) g.state.seats[1]!.hand.push({ id: "dg", name: "Dodge" });
  toEndOfRound(g.engine);
  runTrace(g.engine, [["Alice", `play:${N}:${level}:BB2:V1:ca`]]);
  // The first combat ends; the new one is the next combat frame whose acting minion is BB2.
  passAll(g.engine, () => { const c = combat(g.state); return c?.kind === "combat" && c.acting === "BB2"; });
  return g;
}

describe("Coordinate Attacks (100423)", () => {
  it("fixture sanity: both Blood Brothers share the Chicago circle and the combat is V1 vs M", () => {
    const { state } = game();
    const cf = combat(state);
    expect(cf?.kind === "combat" && [cf.acting, cf.opposing]).toEqual(["V1", "M"]);
    expect(find(state, "BB2").printedCircle).toBe(find(state, "V1").printedCircle);
  });

  it("[san] / [SAN] are offered at the end of a round to an outside same-circle Blood Brother, naming the combatant", () => {
    const { engine } = game();
    toEndOfRound(engine);
    expect(engine.decision()?.window).toBe("combat.endOfRound");
    expect(offered(engine)).toEqual([`play:${N}:basic:BB2:V1:ca`, `play:${N}:superior:BB2:V1:ca`]);
  });

  it("only at the END of a round: not offered before range", () => {
    const { engine } = game();
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    expect(offered(engine)).toEqual([]);
  });

  it("requirement: a LOCKED Blood Brother may not play it (ready unlocked)", () => {
    const { engine } = game({ helper: { locked: true } });
    toEndOfRound(engine);
    expect(offered(engine)).toEqual([]);
  });

  it("LSJ 20020609: a Blood Brother of ANOTHER circle may not play it; no-circle vampires share nothing (a circle of one)", () => {
    const other = game({ helper: { printedCircle: "Kiev" } });
    toEndOfRound(other.engine);
    expect(offered(other.engine)).toEqual([]);
    // Group G00003: no circle designation = a circle of one.
    const none = game();
    delete find(none.state, "BB2").printedCircle;
    delete find(none.state, "V1").printedCircle;
    toEndOfRound(none.engine);
    expect(offered(none.engine)).toEqual([]);
  });

  it("requirement: the player must be a Blood Brother (positive control above: same fixture, clan Blood Brother)", () => {
    const { engine } = game({ helper: { clan: "Brujah" } });
    toEndOfRound(engine);
    expect(offered(engine)).toEqual([]);
  });

  it("requirement: the combatant of the same circle must be one the player CONTROLS (a foe Blood Brother of the circle does not count)", () => {
    const { engine } = game({ actor: { printedCircle: "Kiev" }, foe: { clan: "Blood Brother", printedCircle: "Chicago" } });
    toEndOfRound(engine);
    expect(offered(engine)).toEqual([]);
  });

  it("requires [san]: a Blood Brother without Sanguinus cannot play it", () => {
    const { engine } = game({ helper: { disciplines: {} } });
    toEndOfRound(engine);
    expect(offered(engine)).toEqual([]);
  });

  it("only if the opposing minion is still ready", () => {
    const { state, engine } = game();
    toEndOfRound(engine);
    find(state, "M").inTorpor = true;
    expect(engine.decision()?.window).toBe("combat.endOfRound");
    expect(offered(engine)).toEqual([]);
    find(state, "M").inTorpor = false;
    expect(offered(engine)).toHaveLength(2);
  });

  it("RTR 20030519: playable when the round ends prematurely, after the presses are handled", () => {
    const { state, engine } = game();
    toEndOfRound(engine);
    const cf = combat(state);
    if (cf?.kind !== "combat") throw new Error("no combat");
    // It is the End of Round step: the presses were handled before it.
    expect(cf.step).toBe("endOfRound");
    cf.endedPrematurely = true;
    expect(offered(engine)).toHaveLength(2);
    cf.endedPrematurely = false;
  });

  it("only if combat is about to end: not offered once the combat continues", () => {
    const { state, engine } = game();
    toEndOfRound(engine);
    const cf = combat(state);
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.willContinue = true;
    expect(offered(engine)).toEqual([]);
    cf.willContinue = false;
    expect(offered(engine)).toHaveLength(2);
  });

  it("after the round: this Blood Brother locks and enters combat with the opposing minion (new combat, round 1)", () => {
    const { state } = playAndOpenNewCombat("basic");
    const cf = combat(state);
    expect(cf?.kind === "combat" && [cf.acting, cf.opposing, cf.round]).toEqual(["BB2", "M", 1]);
    expect(find(state, "BB2").locked).toBe(true);
    expect(find(state, "BB2").blood).toBe(3); // no cost printed
  });

  it("the Blood Brother is NOT locked while the first combat is still going on (before the end of the round)", () => {
    const g = game();
    toEndOfRound(g.engine);
    runTrace(g.engine, [["Alice", `play:${N}:basic:BB2:V1:ca`]]);
    expect(find(g.state, "BB2").locked).toBe(false);
  });

  it("a combat that CONTINUES drops it: nobody enters combat afterwards", () => {
    const g = game();
    toEndOfRound(g.engine);
    runTrace(g.engine, [["Alice", `play:${N}:basic:BB2:V1:ca`]]);
    g.engine.startNewRound();
    const cf = combat(g.state);
    expect(cf?.kind === "combat" && cf.afterCombatEnds.some((r) => r.kind === "coordinateAttacks")).toBe(false);
  });

  it("the first round: the opposing minion cannot play any strike cards (Dodge offered in a plain combat, not here)", () => {
    // Control: the same fixture without Coordinate Attacks offers the strike.
    const plain = game();
    plain.state.seats[1]!.hand.push({ id: "dg", name: "Dodge" });
    passAll(plain.engine, (dp) => dp.options.some((o) => o.id.includes("play:Dodge")));
    expect(plain.engine.decision()!.options.some((o) => o.id.includes("play:Dodge"))).toBe(true);

    const { state, engine } = playAndOpenNewCombat("basic", {}, true);
    expect(combat(state)?.kind === "combat" && combat(state)).toBeTruthy();
    let seen = false;
    for (let i = 0; i < 60 && engine.decision() && combat(state)?.kind === "combat" && (combat(state) as any).round === 1; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.includes("play:Dodge"))) seen = true;
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(seen).toBe(false);
  });

  it("the bar is for the FIRST round only: from round 2 the strike card is offered again", () => {
    const { state, engine } = playAndOpenNewCombat("basic", {}, true);
    const cf = combat(state);
    if (cf?.kind !== "combat") throw new Error("no combat");
    expect(cf.noStrikeCardsFirstRound).toEqual({ acting: false, opposing: true });
    cf.round = 2;
    passAll(engine, (dp) => dp.options.some((o) => o.id.includes("play:Dodge")) || combat(state)?.kind !== "combat");
    expect(engine.decision()?.options.some((o) => o.id.includes("play:Dodge"))).toBe(true);
  });

  it("[san] basic: no optional maneuver for this Blood Brother", () => {
    const { state } = playAndOpenNewCombat("basic");
    const cf = combat(state);
    expect(cf?.kind === "combat" && (cf.firstRoundCredits?.acting.maneuver ?? 0)).toBe(0);
  });

  it("[SAN] superior: this Blood Brother gets an optional maneuver on the first round", () => {
    const { state } = playAndOpenNewCombat("superior");
    const cf = combat(state);
    expect(cf?.kind === "combat" && cf.firstRoundCredits?.acting.maneuver).toBe(1);
    expect(cf?.kind === "combat" && cf.firstRoundCredits?.opposing.maneuver).toBe(0);
  });

  it("the opposing minion must still be ready when the round is over: if it left play, nobody locks or enters combat", () => {
    const g = game();
    toEndOfRound(g.engine);
    runTrace(g.engine, [["Alice", `play:${N}:basic:BB2:V1:ca`]]);
    find(g.state, "M").inTorpor = true;
    passAll(g.engine, () => combat(g.state)?.kind !== "combat", 40);
    expect(find(g.state, "BB2").locked).toBe(false);
    const cf = combat(g.state);
    expect(cf?.kind === "combat" && cf.acting === "BB2").toBe(false);
  });
});
