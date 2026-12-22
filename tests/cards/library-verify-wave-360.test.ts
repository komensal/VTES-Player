/**
 * Wave 360 — Brute Force (100264), Burst of Sunlight (100273),
 * Burnt Offerings (100272). openspec change weryfikacja-zasad-i-kart.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Attach = "none" | "cleaver" | "bundi";

function inCombat(
  card: string,
  disciplines: Record<string, "basic" | "superior">,
  o: { attach?: Attach; strength?: number } = {},
): { state: GameState; engine: VtesEngine; v1: MinionState; m: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 6, capacity: 6, disciplines, strength: o.strength ?? 1 });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  m.blood = m.capacity;
  const attach = o.attach ?? "none";
  if (attach !== "none") {
    v1.attached.push({
      card: { id: "club1", name: attach === "bundi" ? "Bundi" : "Meat Cleaver" },
      locked: false,
      usedThisPhase: false,
      statics: attach === "bundi" ? { preventMeleeStrike: 1 } : {},
      tags: ["equipment", "weapon", "melee"],
    });
  }
  state.seats[0]!.hand.push({ id: "bs1", name: card });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine, v1, m };
}

function cfOf(state: GameState) {
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat frame");
  return cf;
}

function atStrike(engine: VtesEngine, limit = 12): string[] {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.window === "combat.chooseStrike") return dp.options.map((o) => o.id);
    const pick = dp.options.find((o) => o.id === "pass");
    if (!pick) return [];
    engine.choose(pick.id);
  }
  return [];
}

function settle(engine: VtesEngine, steps = 4): void {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return;
    const pick = dp.options.find((o) => o.id === "pass");
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function playOut(engine: VtesEngine, state: GameState, limit = 24): void {
  for (let i = 0; i < limit; i++) {
    if (!state.frames.some((f) => f.kind === "combat")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id.startsWith("strike:"));
    if (!pick) return;
    engine.choose(pick.id);
  }
}

const BF = "Brute Force";

/** Play `mode` of `card` (weapon variant if asked) and finish the combat. */
function strikeWith(a: ReturnType<typeof inCombat>, card: string, mode: string, weapon = false): string[] {
  const offered = atStrike(a.engine).filter((x) => x.startsWith(`play:${card}:${mode}`));
  const id = weapon ? offered.find((x) => x.includes("club1")) : offered.find((x) => !x.includes("club1"));
  if (!id) throw new Error(`${card}:${mode} ${weapon ? "weapon" : "hand"} not offered`);
  a.engine.choose(id);
  settle(a.engine);
  playOut(a.engine, a.state);
  return offered;
}

describe("Brute Force (100264) — rulings", () => {
  it("LSJ 20090114: the melee option is offered with Bundi while Immortal Grapple limits to hand strikes, and hits for strength + Bundi 1 + 2", () => {
    const a = inCombat(BF, { pot: "superior" }, { attach: "bundi" });
    cfOf(a.state).handStrikesOnly = true; // Immortal Grapple's effect
    const before = a.m.blood;
    const offered = strikeWith(a, BF, "basic", true);
    expect(offered.length).toBe(2); // hand and Bundi
    expect(before - a.m.blood).toBe(4); // 1 strength + 1 Bundi + 2 melee bonus
  });

  it("LSJ 20090114 (negative control): with no weapon, only the hand variant is offered", () => {
    const a = inCombat(BF, { pot: "superior" });
    cfOf(a.state).handStrikesOnly = true;
    const offered = atStrike(a.engine).filter((x) => x.startsWith(`play:${BF}:basic`));
    expect(offered.length).toBe(1);
    expect(offered[0]!.includes("club1")).toBe(false);
  });

  it("RTR 19970630 / TOM 19960225: the added damage inherits the base damage's properties (aggravated hand strike -> torpor)", () => {
    const aggr = inCombat(BF, { pot: "superior" });
    cfOf(aggr.state).handStrikesAggravated.acting = true;
    strikeWith(aggr, BF, "basic");
    expect(aggr.m.inTorpor).toBe(true);
    // control: the same strike without the flag is mended, not torpor
    const plain = inCombat(BF, { pot: "superior" });
    strikeWith(plain, BF, "basic");
    expect(plain.m.inTorpor).toBeFalsy();
    expect(plain.m.blood).toBe(plain.m.capacity - 2);
  });

  // RTR 19960221 (G00148): not applicable — that ruling stops an ADDED bonus
  // (an aim, Target Head) from making a strike that already deals no damage
  // (dodged, prevented) deal some. Brute Force is itself the strike and states
  // its own damage ("hand strike at +1 damage"), it is not added to another.
});

describe("Burst of Sunlight (100273) — environmental self-damage", () => {
  it("LSJ 19970801 / ANK 20221212: the striker takes the damage even at long range (basic 1, superior 2)", () => {
    for (const [mode, vBlood, mBlood] of [["basic", 6, 5], ["superior", 5, 4]] as const) {
      const a = inCombat("Burst of Sunlight", { tha: "superior" });
      cfOf(a.state).range = "long";
      expect(a.v1.inTorpor).toBeFalsy();
      strikeWith(a, "Burst of Sunlight", mode);
      // aggravated: no mending, so any point is torpor; blood shows the amount
      // (1 aggravated = wound only; 2 = wound + 1 blood). M's hand strike
      // cannot reach at long range, so the blood is Burst's alone.
      expect(a.v1.inTorpor, `${mode}`).toBe(true);
      expect(a.v1.blood, `${mode} self damage`).toBe(vBlood);
      expect(a.m.inTorpor, `${mode} target`).toBe(true);
      expect(a.m.blood, `${mode} ranged damage`).toBe(mBlood);
    }
  });

  it("control: at close range the opposing hand strike also lands, so the long-range case is not vacuous", () => {
    const a = inCombat("Burst of Sunlight", { tha: "superior" });
    strikeWith(a, "Burst of Sunlight", "basic");
    expect(a.v1.blood).toBe(5); // 6 - M's 1 normal hand damage; the recoil only wounds
  });
});

describe("Burnt Offerings (100272) — basic +1 intercept", () => {
  function bobReacts(disciplines: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 5, capacity: 5, disciplines: {} });
    const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
    Object.assign(m, { blood: m.capacity, disciplines });
    state.seats[1]!.hand.push({ id: "rob0", name: "Burnt Offerings" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("hunt:V1");
    return { state, engine, m };
  }
  const actionId = (s: GameState) => {
    const f = s.frames.find((x) => x.kind === "action");
    if (f?.kind !== "action") throw new Error("no action");
    return f.actionId;
  };
  function offer(engine: VtesEngine, prefix: string): string | null {
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) return null;
      const hit = dp.options.find((o) => o.id.startsWith(prefix));
      if (hit) return hit.id;
      // The reaction is played by the BLOCKER, after the block (Precognition).
      const block = dp.options.find((o) => o.id.startsWith("block:M"));
      if (block) { engine.choose(block.id); continue; }
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) return null;
      engine.choose(pass.id);
    }
    return null;
  }

  it("basic gives the reacting vampire exactly +1 intercept and costs 1 blood", () => {
    const a = bobReacts({ aus: "basic" });
    const base = 0; // M has no intercept of its own in the fixture
    const id = offer(a.engine, "play:Burnt Offerings:basic");
    expect(id, "basic never offered to the defender").not.toBeNull();
    a.engine.choose(id!);
    settle(a.engine);
    expect(currentIntercept(a.state, actionId(a.state), "M")).toBe(base + 1);
    expect(a.m.blood).toBe(a.m.capacity - 1);
  });

  it("negative: without [aus] nothing is offered; with only basic [aus] the superior is not", () => {
    const none = bobReacts({});
    expect(offer(none.engine, "play:Burnt Offerings")).toBeNull();
    const basicOnly = bobReacts({ aus: "basic" });
    expect(offer(basicOnly.engine, "play:Burnt Offerings:superior")).toBeNull();
  });
});
