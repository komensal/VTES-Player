/**
 * Wave 455 (section 3, 09:50 batch test gaps): Elemental Stoicism (100625,
 * three modes + G00033 / G00154), Eldritch Glimmer (100624, the printed
 * blood cost and "not usable on the first round"), Eluding the Arms of
 * Morpheus (100628, LSJ 20010714-2) and Elysium: The Arboretum (100631).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ES = "Elemental Stoicism";

function combatState(opts: {
  mDisc?: Record<string, "basic" | "superior">;
  aggFromAlice?: boolean;
  v1Strength?: number;
  mBlood?: number;
}): { state: GameState; engine: VtesEngine; v1: MinionState; m: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 4, capacity: 4, strength: opts.v1Strength ?? 2 });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  Object.assign(m, {
    blood: opts.mBlood ?? 4,
    capacity: 4,
    strength: 1,
    disciplines: opts.mDisc ?? { for: "basic", obf: "basic" },
  });
  state.seats[1]!.hand.push({ id: "es", name: ES });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat frame");
  if (opts.aggFromAlice) (cf as any).handStrikesAggravated = { acting: true, opposing: false };
  return { state, engine, v1, m };
}

/** Walk (passing / hand strikes) to Bob's damage-resolution window. */
function toBobDamage(engine: VtesEngine): string[] {
  for (let i = 0; i < 20; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.window === "combat.damageResolution" && dp.seat === "Bob") return dp.options.map((o) => o.id);
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options[0]!;
    engine.choose(pick.id);
  }
  return [];
}

function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40; i++) {
    if (!state.frames.some((f) => f.kind === "combat")) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options[0]!;
    engine.choose(pick.id);
  }
}

describe("Elemental Stoicism (100625)", () => {
  it("[for] prevents 1 non-aggravated damage: offered, and the damage is 1 lower", () => {
    const a = combatState({ mDisc: { for: "basic" } });
    const ids = toBobDamage(a.engine);
    const id = ids.find((x) => x.startsWith(`play:${ES}:basic:M:`));
    expect(id).toBeDefined();
    const before = a.m.blood;
    a.engine.choose(id!);
    finish(a.engine, a.state);
    // V1's hand strike is strength 2; 1 is prevented.
    expect(before - a.m.blood).toBe(1);
  });

  it("G00033 LSJ 20040812-2 / PIB 20130327: [for] cannot prevent AGGRAVATED damage (negative); the non-aggravated control offers it", () => {
    const agg = combatState({ mDisc: { for: "basic" }, aggFromAlice: true });
    const aggIds = toBobDamage(agg.engine);
    expect(aggIds.some((x) => x.startsWith(`play:${ES}`))).toBe(false);
    const norm = combatState({ mDisc: { for: "basic" } });
    expect(toBobDamage(norm.engine).some((x) => x.startsWith(`play:${ES}`))).toBe(true);
  });

  it("G00154 LSJ 20001114: not usable when there is no damage to prevent", () => {
    // V1 strength 0 deals no hand damage to M.
    const none = combatState({ mDisc: { for: "basic" }, v1Strength: 0 });
    expect(toBobDamage(none.engine).some((x) => x.startsWith(`play:${ES}`))).toBe(false);
    const some = combatState({ mDisc: { for: "basic" }, v1Strength: 1 });
    expect(toBobDamage(some.engine).some((x) => x.startsWith(`play:${ES}`))).toBe(true);
  });

  it("[for][obf]: treats aggravated damage as normal — the damage is mended at the end of combat; without the card it is not", () => {
    const mended = (st: GameState) =>
      st.eventLog.filter((e) => e.type === "DamageMended" && (e as { minion?: string }).minion === "M").length;
    const agg = combatState({ aggFromAlice: true, mBlood: 4 });
    const id = toBobDamage(agg.engine).find((x) => x.startsWith(`play:${ES}`));
    expect(id).toBeDefined();
    agg.engine.choose(id!);
    finish(agg.engine, agg.state);
    expect(agg.m.blood).toBe(2);
    expect(mended(agg.state)).toBe(1);

    // Control: the same fight without the card — aggravated damage is not mended.
    const ctl = combatState({ aggFromAlice: true, mBlood: 4 });
    toBobDamage(ctl.engine);
    finish(ctl.engine, ctl.state);
    expect(mended(ctl.state)).toBe(0);

    // Negative: with only [for] (no [obf]) the aggravated-as-normal mode is not on offer.
    const forOnly = combatState({ mDisc: { for: "basic" }, aggFromAlice: true });
    expect(toBobDamage(forOnly.engine).some((x) => x.startsWith(`play:${ES}`))).toBe(false);
  });
});

describe("Elemental Stoicism (100625) — [FOR][obf] action", () => {
  function actionGame(disc: Record<string, "basic" | "superior">): { state: GameState; engine: VtesEngine; v1: MinionState } {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 4, capacity: 6, disciplines: disc });
    state.seats[0]!.hand = [{ id: "es", name: ES }];
    return { state, engine: new VtesEngine(state, testRegistry), v1 };
  }
  const plays = (e: VtesEngine) => e.decision()!.options.map((o) => o.id).filter((x) => x.startsWith(`play:${ES}`));

  it("at superior [FOR] with [obf] it is offered as an action; the card goes on the acting vampire", () => {
    const a = actionGame({ for: "superior", obf: "basic" });
    const id = plays(a.engine).find((x) => x.includes(":superior:"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    for (let i = 0; i < 60 && a.engine.decision(); i++) {
      if (a.v1.attached.some((p) => p.card.name === ES)) break;
      const o = a.engine.decision()!.options.map((x) => x.id);
      a.engine.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    const p = a.v1.attached.find((x) => x.card.name === ES);
    expect(p).toBeDefined();
    expect(p!.statics.treatsAggravatedAsNormalInCombat).toBe(true);
  });

  it("\"Burn this card if the vampire goes to torpor\": the bearer in torpor burns it; another vampire in torpor does not", () => {
    const a = actionGame({ for: "superior", obf: "basic" });
    a.engine.choose(plays(a.engine).find((x) => x.includes(":superior:"))!);
    for (let i = 0; i < 60 && a.engine.decision(); i++) {
      if (a.v1.attached.some((p) => p.card.name === ES)) break;
      const o = a.engine.decision()!.options.map((x) => x.id);
      a.engine.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(a.v1.attached.some((p) => p.card.name === ES)).toBe(true);
    // Control: somebody else going to torpor leaves the card where it is.
    (a.engine as any).notifyLeaveReady("W", "torpor");
    expect(a.v1.attached.some((p) => p.card.name === ES)).toBe(true);
    (a.engine as any).notifyLeaveReady("V1", "torpor");
    expect(a.v1.attached.some((p) => p.card.name === ES)).toBe(false);
    expect(a.state.seats[0]!.ashHeap?.some((c) => c.name === ES)).toBe(true);
  });

  it("negative: [FOR] without [obf] — no superior play", () => {
    const a = actionGame({ for: "superior" });
    expect(plays(a.engine).some((x) => x.includes(":superior:"))).toBe(false);
  });

  it("negative: [obf] with only inferior [for] — no superior play", () => {
    const a = actionGame({ for: "basic", obf: "superior" });
    expect(plays(a.engine).some((x) => x.includes(":superior:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Elysium: The Arboretum (100631) — "Any Camarilla vampire can call a
// referendum to burn this card as a +1 stealth political action."
// ---------------------------------------------------------------------------

function arboretumTable(wSect: string): GameState {
  const state = threeSeatGame();
  state.seats[0]!.permanents.push({
    card: { id: "ar", name: "Elysium: The Arboretum" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["Elysium: The Arboretum", "location", "elysium"],
    controller: "Alice",
  } as never);
  const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
  Object.assign(w, { sect: wSect, title: "prince", titleCity: "Dallas" });
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") {
    tf.phase = "minion";
    tf.seat = "Bob";
  }
  return state;
}
const idsOf = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

describe("Elysium: The Arboretum (100631) — the referendum that burns it", () => {
  it("a Camarilla vampire may call it; passing burns the card, with the printed +1 stealth", () => {
    const state = arboretumTable("camarilla");
    const engine = new VtesEngine(state, testRegistry);
    const act = idsOf(engine).find((i) => i.startsWith("act:Elysium: The Arboretum"));
    expect(act).toBeDefined();
    runTrace(engine, [["Bob", act!]]);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (!state.frames.some((f) => f.kind === "action" || f.kind === "referendum") &&
          state.seats[0]!.ashHeap?.some((c) => c.id === "ar")) break;
      const pick = dp.options.find((o) => o.id.endsWith(":for")) ??
        dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "ar")).toBe(false);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ar")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("negative: a Sabbat vampire cannot call it (same fixture, only the sect differs)", () => {
    const state = arboretumTable("sabbat");
    const engine = new VtesEngine(state, testRegistry);
    expect(idsOf(engine).some((i) => i.startsWith("act:Elysium: The Arboretum"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Eldritch Glimmer (100624) — "Not usable on the first round of combat."
// The blood cost (1) is printed in the raw record ("blood_cost": "1").
// ---------------------------------------------------------------------------

function glimmerCombat(round: number): { engine: VtesEngine; v1: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 3, capacity: 4, disciplines: { tha: "superior" as const }, strength: 1 });
  Object.assign(state.seats[1]!.minions.find((x) => x.id === "M")!, { strength: 1 });
  state.seats[0]!.hand.push({ id: "th1", name: "Eldritch Glimmer" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat frame");
  cf.range = "long";
  cf.round = round;
  return { engine, v1 };
}
function glimmerOffers(engine: VtesEngine): string[] {
  for (let i = 0; i < 14; i++) {
    const dp = engine.decision();
    if (!dp) return [];
    if (dp.window === "combat.chooseStrike") return dp.options.map((o) => o.id).filter((x) => x.startsWith("play:Eldritch Glimmer"));
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return [];
}

describe("Eldritch Glimmer (100624)", () => {
  it("not usable on the first round of combat (negative), usable on the second (positive control)", () => {
    expect(glimmerOffers(glimmerCombat(1).engine)).toEqual([]);
    expect(glimmerOffers(glimmerCombat(2).engine).length).toBeGreaterThan(0);
  });

  it("the card's own 1 blood is paid on top of X (printed blood cost 1)", () => {
    const a = glimmerCombat(2);
    const zero = glimmerOffers(a.engine).find((x) => x.includes(":0:"));
    expect(zero).toBeDefined();
    a.engine.choose(zero!);
    for (let i = 0; i < 4; i++) {
      const dp = a.engine.decision();
      if (!dp || dp.window !== "card.asPlayed") break;
      a.engine.choose("pass");
    }
    expect(a.v1.blood).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Eluding the Arms of Morpheus (100628)
// ---------------------------------------------------------------------------

describe("Eluding the Arms of Morpheus (100628)", () => {
  function bleedWith(daring: boolean): { engine: VtesEngine; state: GameState; bobSaw: () => boolean } {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { for: "basic" as const }, blood: 5, capacity: 6 });
    state.seats[0]!.hand = daring ? [{ id: "dd", name: "Daring the Dawn" }] : [];
    state.seats[1]!.hand.push({ id: "el", name: "Eluding the Arms of Morpheus" });
    state.seats[1]!.minions.find((x) => x.id === "W")!.locked = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    if (daring) {
      // Alice plays the modifier in the as-played window of her own action.
      for (let i = 0; i < 8; i++) {
        const dp = engine.decision();
        if (!dp) break;
        const dd = dp.options.find((o) => o.id.startsWith("play:Daring the Dawn"));
        if (dd && dp.seat === "Alice") { engine.choose(dd.id); break; }
        engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
      }
    }
    let saw = false;
    for (let i = 0; i < 16; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Eluding the Arms"))) { saw = true; break; }
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    return { engine, state, bobSaw: () => saw };
  }

  it("positive control: a locked vampire is offered the card against a plain bleed", () => {
    expect(bleedWith(false).bobSaw()).toBe(true);
  });

  it("LSJ 20010714-2: not usable when the vampire cannot attempt to block (Daring the Dawn: vampires cannot block)", () => {
    const r = bleedWith(true);
    // The fixture is real: Daring the Dawn was played this action.
    expect(r.state.eventLog.some((e) => e.type === "CardPlayed" && (e as { name?: string }).name === "Daring the Dawn")).toBe(true);
    expect(r.bobSaw()).toBe(false);
  });
});
