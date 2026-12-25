/**
 * Wave 516 — Free Fight (100789). openspec change weryfikacja-zasad-i-kart,
 * docs/free-fight-design.md.
 *
 * "Only usable before range is determined. [san] Lock this Blood Brother and
 * any number of ready unlocked members you control of this circle. Once each
 * round before range is determined, or whenever your combatant leaves the
 * ready region, you may choose one of these ready Blood Brothers to become
 * the combatant instead (and combat continues). [SAN] As above, and each of
 * these Blood Brothers gets an optional press this combat."
 *
 * Rulings: LSJ 20020609 (circle), TOM 19960521 (the [SAN] press).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combatOf = (e: VtesEngine): CombatFrame | undefined =>
  e.state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;

/** Alice's V1 bleeds, Bob's W blocks; V1 has two circle mates (B2, B3), one
 *  of another circle (X) and one locked mate (L). */
function setup(level: "basic" | "superior" = "basic", tweak?: (s: GameState) => void) {
  const state = threeSeatGame();
  const alice = state.seats[0]!;
  const v1 = find(state, "V1");
  Object.assign(v1, {
    clan: "Blood Brother", printedCircle: "Kiev", blood: 5,
    disciplines: { san: level }, attached: [],
  });
  const mate = (id: string, more: Partial<MinionState>): MinionState =>
    ({ ...structuredClone(v1), id, name: id, locked: false, attached: [], ...more }) as MinionState;
  alice.minions.push(
    mate("B2", {}), mate("B3", {}),
    mate("X", { printedCircle: "Chicago" }),
    mate("L", { locked: true }),
  );
  Object.assign(find(state, "W"), { blood: 5 });
  alice.hand = [{ id: "ff1", name: "Free Fight" }];
  tweak?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  for (let i = 0; i < 10 && !combatOf(engine); i++) engine.choose("pass");
  return engine;
}

const plays = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Free Fight:"));
const swaps = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("ability:Free Fight:"));

/** Play Free Fight, picking `brothers`. */
function playWith(e: VtesEngine, level: string, brothers: string[]) {
  e.choose(plays(e).find((i) => i.includes(`:${level}:`))!);
  for (const b of brothers) {
    const pick = ids(e).find((i) => i.endsWith(`:${b}`));
    expect(pick, `pick ${b} among ${ids(e).join(",")}`).toBeDefined();
    e.choose(pick!);
  }
  // Stop picking, if the picker is still asking, then let the card resolve.
  const stop = ids(e).find((i) => i.endsWith(":done") || i.endsWith(":stop"));
  if (stop) e.choose(stop);
  for (let i = 0; i < 10 && combatOf(e)?.tagTeams === undefined; i++) {
    e.choose(ids(e).find((o) => o === "pass") ?? ids(e).find((o) => !o.startsWith("play:"))!);
  }
}

describe("Free Fight (100789) — playing it", () => {
  it("is offered before range to a Blood Brother with [san], not to another clan", () => {
    expect(plays(setup()).length).toBeGreaterThan(0);
    const other = setup("basic", (s) => { find(s, "V1").clan = "Brujah"; });
    expect(plays(other)).toEqual([]);
  });

  it("is not offered once range is being determined", () => {
    const e = setup();
    for (let i = 0; i < 6 && combatOf(e)!.step === "beforeRange"; i++) e.choose("pass");
    expect(combatOf(e)!.step).toBe("range");
    expect(plays(e)).toEqual([]);
  });

  it("LSJ 20020609: only ready unlocked members of the same circle can be picked, and they lock", () => {
    const e = setup();
    e.choose(plays(e)[0]!);
    const picks = ids(e).join(" ");
    expect(picks).toContain("B2");
    expect(picks).toContain("B3");
    expect(picks).not.toMatch(/:X(\s|$)/);
    expect(picks).not.toMatch(/:L(\s|$)/);
    const f = setup();
    playWith(f, "basic", ["B2"]);
    expect(combatOf(f)!.tagTeams![0]!.members).toEqual(["V1", "B2"]);
    expect(find(f.state, "B2").locked).toBe(true);
    expect(find(f.state, "B3").locked).toBe(false);
  });
});

describe("Free Fight (100789) — trading places before range", () => {
  it("swaps the combatant once each round; the new one is the acting side's", () => {
    const e = setup();
    playWith(e, "basic", ["B2", "B3"]);
    expect(swaps(e).map((i) => i.split(":").pop()).sort()).toEqual(["B2", "B3"]);
    e.choose(swaps(e).find((i) => i.endsWith(":B2"))!);
    expect(combatOf(e)!.acting).toBe("B2");
    expect(combatOf(e)!.opposing).toBe("W");
    expect(combatOf(e)!.round).toBe(1);
    expect(combatOf(e)!.step).toBe("beforeRange");
    for (let i = 0; i < 3 && combatOf(e)!.step === "beforeRange"; i++) {
      expect(swaps(e)).toEqual([]);
      e.choose("pass");
    }
  });

  it("what belongs to the combatant leaves and returns with them", () => {
    const e = setup();
    playWith(e, "basic", ["B2"]);
    combatOf(e)!.strengthBonus.acting = 3;
    combatOf(e)!.strengthBonus.opposing = 2;
    e.choose(swaps(e)[0]!);
    expect(combatOf(e)!.strengthBonus).toEqual({ acting: 0, opposing: 2 });
    combatOf(e)!.tagTeams![0]!.swappedRound = 0;
    for (let i = 0; i < 6 && swaps(e).length === 0; i++) e.choose("pass");
    e.choose(swaps(e).find((i) => i.endsWith(":V1"))!);
    expect(combatOf(e)!.strengthBonus).toEqual({ acting: 3, opposing: 2 });
  });
});

describe("Free Fight (100789) — the combatant leaves the ready region", () => {
  function toTorpor(brothers: string[]) {
    const e = setup("basic");
    playWith(e, "basic", brothers);
    find(e.state, "V1").blood = 0;
    const offered = (): boolean => ids(e).some((i) => i.startsWith("choice:Free Fight:"));
    for (let i = 0; i < 40 && !offered() && combatOf(e); i++) {
      e.choose(ids(e).find((o) => o === "pass") ?? ids(e).find((o) => o === "strike:hand") ?? ids(e)[0]!);
    }
    return { e, offered: offered() };
  }

  it("offers a Brother to take over, and the same round goes on", () => {
    const { e, offered } = toTorpor(["B2"]);
    expect(offered).toBe(true);
    expect(ids(e).map((i) => i.split(":").pop()).sort()).toEqual(["B2", "no"]);
    e.choose(ids(e).find((i) => i.endsWith(":B2"))!);
    expect(combatOf(e)!.acting).toBe("B2");
    expect(combatOf(e)!.round).toBe(1);
    e.choose("pass");
    expect(combatOf(e)).toBeDefined();
    expect(combatOf(e)!.step).not.toBe("endOfRound");
  });

  it("declining ends the combat", () => {
    const { e } = toTorpor(["B2"]);
    e.choose(ids(e).find((i) => i.endsWith(":no"))!);
    for (let i = 0; i < 20 && combatOf(e); i++) {
      expect(combatOf(e)!.acting).toBe("V1");
      e.choose(ids(e).find((o) => o === "pass") ?? ids(e)[0]!);
    }
    expect(combatOf(e)).toBeUndefined();
  });

  it("nothing is asked when no Brother was locked in", () => {
    expect(toTorpor([]).offered).toBe(false);
  });
});

describe("Free Fight (100789) — [SAN] optional press", () => {
  it("TOM 19960521: every chosen Brother, this one included, gets one press; basic gives none", () => {
    const basic = setup("superior");
    playWith(basic, "basic", ["B2"]);
    expect(combatOf(basic)!.pressesCombat.acting).toBe(0);

    const e = setup("superior");
    playWith(e, "superior", ["B2"]);
    expect(combatOf(e)!.pressesCombat.acting).toBe(1);
    expect(combatOf(e)!.pressesCombat.opposing).toBe(0);
    e.choose(swaps(e)[0]!);
    expect(combatOf(e)!.acting).toBe("B2");
    expect(combatOf(e)!.pressesCombat.acting).toBe(1);
    expect(combatOf(e)!.tagTeams![0]!.press).toEqual([]);
  });
});
