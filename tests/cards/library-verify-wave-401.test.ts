/**
 * Clockwerx (100363).
 * "[san] Only usable before range is determined. Move an equipment from a
 * ready Blood Brother of the same circle to this Blood Brother in combat.
 * [SAN] As above, but usable any time during combat."
 *
 * G00003 [LSJ 20020609]: a vampire with no circle designation is in his own
 * unique circle; same-name vampires do not share a circle by default.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Clockwerx";
const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const gear = (name: string, id: string): PermanentInPlay => ({
  card: { id, name }, controller: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: [name, "equipment"],
});

interface Opts {
  helper?: Partial<MinionState>;
  actor?: Partial<MinionState>;
  level?: "basic" | "superior";
  gear?: PermanentInPlay[];
}

function game(o: Opts = {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 3, clan: "Blood Brother", printedCircle: "Chicago", disciplines: { san: o.level ?? "superior" }, ...o.actor,
  });
  state.seats[0]!.minions.push(
    makeMinion("BB2", "Alice", { blood: 3, clan: "Blood Brother", printedCircle: "Chicago", ...o.helper }),
  );
  find(state, "BB2").attached.push(...(o.gear ?? [gear("Jacket", "g1")]));
  state.seats[0]!.hand.push({ id: "cw", name: N });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
  ]);
  // The block resolves through the action window; pass until combat opens.
  for (let i = 0; i < 10 && engine.decision()?.window !== "combat.beforeRange"; i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
  return { state, engine };
}

const offered = (engine: VtesEngine): string[] =>
  engine.decision()!.options.filter((x) => x.id.includes(`play:${N}`)).map((x) => x.id);
const combatStep = (state: GameState): string => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf.step : "none";
};
const holder = (state: GameState, cardId: string): string | undefined =>
  state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === cardId))?.id;

/** Everybody passes until the combat step changes (or no combat). */
function pastRange(engine: VtesEngine, state: GameState): void {
  const start = combatStep(state);
  for (let i = 0; i < 40 && engine.decision() && combatStep(state) === start; i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("Clockwerx (100363)", () => {
  it("starts in the beforeRange step (fixture sanity)", () => {
    const { state } = game();
    expect(combatStep(state)).toBe("beforeRange");
  });

  it("[san] before range: moves the chosen equipment from the same-circle Blood Brother to the combatant", () => {
    const { state, engine } = game({ level: "basic" });
    expect(offered(engine)).toEqual([`play:${N}:basic:V1:g1:cw`]);
    expect(holder(state, "g1")).toBe("BB2");
    runTrace(engine, [["Alice", `play:${N}:basic:V1:g1:cw`]]);
    while (engine.decision() && holder(state, "g1") === "BB2") {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(holder(state, "g1")).toBe("V1");
    expect(find(state, "V1").blood).toBe(3); // no blood cost printed
  });

  it("one option per equipment card on the source; a non-equipment attachment is not offered", () => {
    const retainer: PermanentInPlay = { ...gear("Fiend", "r1"), tags: ["Fiend", "retainer"] };
    const { engine } = game({ gear: [gear("Jacket", "g1"), gear("Sword", "g2"), retainer] });
    // Before range both the [san] and [SAN] modes are legal: two modes × two cards.
    expect(offered(engine).sort()).toEqual([
      `play:${N}:basic:V1:g1:cw`, `play:${N}:basic:V1:g2:cw`,
      `play:${N}:superior:V1:g1:cw`, `play:${N}:superior:V1:g2:cw`,
    ]);
  });

  it("[san] is NOT offered once range is determined (control: [SAN] is, any time during combat)", () => {
    const basic = game({ level: "basic" });
    expect(offered(basic.engine)).toHaveLength(1);
    pastRange(basic.engine, basic.state);
    expect(combatStep(basic.state)).not.toBe("beforeRange");
    expect(basic.state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(offered(basic.engine)).toEqual([]);

    const sup = game({ level: "superior" });
    pastRange(sup.engine, sup.state);
    expect(combatStep(sup.state)).not.toBe("beforeRange");
    expect(offered(sup.engine)).toEqual([`play:${N}:superior:V1:g1:cw`]);
  });

  it("G00003 / LSJ 20020609: a Blood Brother of a different circle is not a source (control above: same circle)", () => {
    const { engine } = game({ helper: { printedCircle: "Kiev" } });
    expect(offered(engine)).toEqual([]);
  });

  it("G00003 / LSJ 20020609: a Blood Brother with no circle is in his own circle, so no source", () => {
    const { engine } = game({ helper: { printedCircle: "" } });
    expect(offered(engine)).toEqual([]);
  });

  it("the source must be READY: a Blood Brother in torpor is not a source", () => {
    const { engine } = game({ helper: { inTorpor: true } });
    expect(offered(engine)).toEqual([]);
  });

  it("the source must be a Blood Brother", () => {
    const { engine } = game({ helper: { clan: "Brujah" } });
    expect(offered(engine)).toEqual([]);
  });

  it("nothing to move: a same-circle Blood Brother with no equipment offers nothing", () => {
    const { engine } = game({ gear: [] });
    expect(offered(engine)).toEqual([]);
  });

  it("the combatant's OWN equipment is not a source: 'another' Blood Brother is required (control: BB2's gear is offered)", () => {
    const { state, engine } = game({ gear: [] });
    find(state, "V1").attached.push(gear("Own Jacket", "own"));
    expect(offered(engine)).toEqual([]);
    find(state, "BB2").attached.push(gear("Jacket", "g1"));
    expect(offered(engine).every((x) => x.includes(":g1:"))).toBe(true);
    expect(offered(engine)).not.toEqual([]);
  });

  it("the combatant must be a Blood Brother (the card's clan requirement; the helper's guard is a second gate)", () => {
    const { engine } = game({ actor: { clan: "Brujah" } });
    expect(offered(engine)).toEqual([]);
  });
});
