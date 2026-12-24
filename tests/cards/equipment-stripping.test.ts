/**
 * Stripping the gear (docs/equipment-stripping-design.md).
 *
 * Fractured Armament (100784), Shattering Blow (101760),
 * Canine Horde (100290), Fast Hands (100704), Blessing of Durga Syn (100183).
 *
 * Four strikes that take an opponent's equipment away. The tests are about
 * the contrasts: destroy versus STEAL (where the card survives and changes
 * bearer), with and without damage on top, and the negative space — a card
 * that can only take gear is not offered when there is none to take.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

/**
 * Alice's V1 bleeds, Bob's M blocks, and M is carrying `gear`. The card
 * instance ids are `eq*` / `gear1`, never `c1` — `threeSeatGame` already uses
 * that for Conditioning (docs/positional-combat-design.md §5).
 */
function inCombat(
  card: string,
  disciplines: Record<string, "basic" | "superior">,
  // `readonly` because the table below builds these with `as const`, and
  // vitest does not typecheck — only `npm run typecheck` sees this.
  gear: { name: string; tags: readonly string[] } | null = {
    name: "Leather Jacket",
    tags: ["equipment"],
  },
): { state: GameState; engine: VtesEngine; v1: MinionState; m: MinionState } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  Object.assign(v1, { blood: 4, capacity: 4, disciplines });
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  m.blood = m.capacity;
  if (gear) {
    m.attached.push({
      card: { id: "gear1", name: gear.name },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [...gear.tags],
    });
  }
  state.seats[0]!.hand.push({ id: "eq1", name: card });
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

/** Walk to the strike step and return Alice's options. */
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

/**
 * Let a card play RESOLVE. `chooseCardStrike` runs in `resolve`, which is
 * AFTER the as-played window has gone round the table — so reading
 * `cf.strikes` straight after `choose` reads it before the strike exists.
 */
function settle(engine: VtesEngine, steps = 4): void {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "card.asPlayed") return;
    const pick = dp.options.find((o) => o.id === "pass");
    if (!pick) return;
    engine.choose(pick.id);
  }
}

/** Finish the combat, passing and hand-striking. */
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

const inPlay = (state: GameState, cardId: string): boolean =>
  state.seats.some((s) =>
    s.minions.some((m) => m.attached.some((p) => p.card.id === cardId)),
  );

const heldBy = (state: GameState, cardId: string): string | null => {
  for (const s of state.seats) {
    for (const m of s.minions) {
      if (m.attached.some((p) => p.card.id === cardId)) return m.id;
    }
  }
  return null;
};

// ---------------------------------------------------------------------------

describe("equipment restrictions on stealing strikes", () => {
  it("rechecks a possession restriction at strike resolution", () => {
    const a = inCombat("Fast Hands", { cel: "basic" }, { name: ".44 Magnum", tags: ["equipment", "weapon"] });
    const id = atStrike(a.engine).find((option) => option.startsWith("play:Fast Hands"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    // Model an intervening effect after the strike was chosen.
    const self = testRegistry["Helen Fairchild (G6)"]!.cryptEntry!();
    a.v1.attached.push({ card: { id: "V1", name: "Helen Fairchild (G6)" }, locked: false,
      usedThisPhase: false, statics: self.statics, tags: self.tags });
    playOut(a.engine, a.state);
    expect(heldBy(a.state, "gear1")).toBe("M");
    expect(a.state.eventLog.some((e) => e.type === "EquipmentMoved" && e.cardId === "gear1")).toBe(false);
  });

  it("Helen cannot steal a weapon but Howler can possess one", () => {
    for (const [name, offered] of [["Helen Fairchild (G6)", false], ["Howler (G2)", true]] as const) {
      const a = inCombat("Fast Hands", { cel: "basic" }, { name: ".44 Magnum", tags: ["equipment", "weapon"] });
      const self = testRegistry[name]!.cryptEntry!();
      a.v1.attached.push({ card: { id: "V1", name }, locked: false, usedThisPhase: false, statics: self.statics, tags: self.tags });
      const opts = atStrike(a.engine);
      expect(opts.some((id) => id.startsWith("play:Fast Hands"))).toBe(offered);
      if (offered) {
        a.engine.choose(opts.find((id) => id.startsWith("play:Fast Hands"))!);
        playOut(a.engine, a.state);
        expect(heldBy(a.state, "gear1")).toBe("V1");
      }
    }
  });
});

describe("destroying equipment", () => {
  for (const card of ["Fractured Armament", "Shattering Blow"] as const) {
    it(`${card} offers one option per equipment and destroys the chosen one`, () => {
      const a = inCombat(card, { pot: "superior" });
      const ids = atStrike(a.engine);
      const id = ids.find((x) => x.startsWith(`play:${card}:basic`));
      expect(id, "not offered against a carried equipment").toBeDefined();
      // The chosen card rides in the option id — that is the whole of how
      // "destroy equipment" picks its target.
      expect(id).toContain("gear1");
      a.engine.choose(id!);
      playOut(a.engine, a.state);
      expect(inPlay(a.state, "gear1")).toBe(false);
    });

    it(`${card} is NOT offered when the opposing minion carries nothing`, () => {
      const a = inCombat(card, { pot: "superior" }, null);
      const ids = atStrike(a.engine);
      // The window is open and Alice is being asked, so the negative is real.
      expect(ids).toContain("strike:hand");
      expect(ids.some((x) => x.startsWith(`play:${card}`))).toBe(false);
    });
  }

  it("Fractured Armament's superior destroys AND deals its 1 damage", () => {
    const a = inCombat("Fractured Armament", { pot: "superior" });
    const before = a.m.blood;
    const ids = atStrike(a.engine);
    a.engine.choose(ids.find((x) => x.startsWith("play:Fractured Armament:superior"))!);
    playOut(a.engine, a.state);
    expect(inPlay(a.state, "gear1")).toBe(false);
    // The damage used to be unreachable: the resolution returned as soon as
    // it had burned the card (§2).
    expect(a.m.blood).toBe(before - 1);
  });

  it("LSJ 19970225: Fractured Armament [pot] is not a damaging strike, [POT] is", () => {
    const basic = inCombat("Fractured Armament", { pot: "basic" });
    const b0 = basic.m.blood;
    basic.engine.choose(atStrike(basic.engine).find((x) => x.startsWith("play:Fractured Armament:basic"))!);
    playOut(basic.engine, basic.state);
    expect(inPlay(basic.state, "gear1")).toBe(false);
    expect(basic.m.blood).toBe(b0);
    const sup = inCombat("Fractured Armament", { pot: "superior" });
    const s0 = sup.m.blood;
    sup.engine.choose(atStrike(sup.engine).find((x) => x.startsWith("play:Fractured Armament:superior"))!);
    playOut(sup.engine, sup.state);
    expect(sup.m.blood).toBe(s0 - 1);
  });

  it("RTR 19980928: Fractured Armament cannot be used if there is no equipment to destroy", () => {
    const none = inCombat("Fractured Armament", { pot: "superior" }, null);
    const ids = atStrike(none.engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Fractured Armament"))).toBe(false);
    const some = inCombat("Fractured Armament", { pot: "superior" });
    expect(atStrike(some.engine).some((x) => x.startsWith("play:Fractured Armament"))).toBe(true);
  });

  it("Shattering Blow's superior destroys and deals NO damage", () => {
    // The pair with the assertion above: same discipline, same basic, and the
    // superiors buy different things. Without this, a spec that copied
    // Fractured Armament's `damage: 1` onto Shattering Blow would pass.
    const a = inCombat("Shattering Blow", { pot: "superior" });
    const before = a.m.blood;
    const ids = atStrike(a.engine);
    a.engine.choose(ids.find((x) => x.startsWith("play:Shattering Blow:superior"))!);
    playOut(a.engine, a.state);
    expect(inPlay(a.state, "gear1")).toBe(false);
    expect(a.m.blood).toBe(before);
  });
});

describe("Donnybrook (100576)", () => {
  it.each([["equipment", ["equipment"]], ["retainer", ["retainer"]]] as const)(
    "Obfuscate burns an opposing %s with first strike, without hand damage",
    (variant, tags) => {
      const a = inCombat("Donnybrook", { obf: "basic" }, { name: "Target", tags });
      a.v1.sect = "anarch";
      const before = a.m.blood;
      const id = atStrike(a.engine).find((x) => x.includes(`:V1:${variant}:`) && x.includes("gear1"));
      expect(id).toBeDefined();
      a.engine.choose(id!);
      settle(a.engine);
      const cf = a.state.frames.find((f) => f.kind === "combat");
      if (cf?.kind !== "combat") throw new Error("no combat frame");
      expect(cf.strikes.acting?.firstStrike).toBe(true);
      playOut(a.engine, a.state);
      expect(inPlay(a.state, "gear1")).toBe(false);
      expect(a.m.blood).toBe(before);
    },
  );

  it("Protean uses ordinary strength as aggravated damage, without a bonus", () => {
    const a = inCombat("Donnybrook", { pro: "basic" }, null);
    a.v1.sect = "anarch";
    const id = atStrike(a.engine).find((x) => x.includes(":V1:pro:"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    expect(cf.strikes.acting).toMatchObject({ handStrike: true, handBonus: 0, aggravated: true });
  });

  it("Serpentis steals two blood instead of dealing hand damage", () => {
    const a = inCombat("Donnybrook", { ser: "basic" }, null);
    a.v1.sect = "anarch";
    a.v1.blood = 2;
    const before = a.m.blood;
    const id = atStrike(a.engine).find((x) => x.includes(":V1:ser:"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    playOut(a.engine, a.state);
    expect(a.m.blood).toBe(before - 2);
    expect(a.v1.blood).toBeGreaterThan(2);
  });

  it.each([[1, 1], [0, 0]])(
    "RTR 20010711: [ser] can target a minion with less than 2 blood (opponent at %i blood loses %i)",
    (oppBlood, lost) => {
      const a = inCombat("Donnybrook", { ser: "basic" }, null);
      a.v1.sect = "anarch";
      a.v1.blood = 2;
      a.m.blood = oppBlood;
      const id = atStrike(a.engine).find((x) => x.includes(":V1:ser:"));
      expect(id).toBeDefined();
      a.engine.choose(id!);
      settle(a.engine);
      playOut(a.engine, a.state);
      expect(a.m.blood).toBe(oppBlood - lost);
      // CONTROL: the same strike against a full target steals the full 2.
      const full = inCombat("Donnybrook", { ser: "basic" }, null);
      full.v1.sect = "anarch";
      full.v1.blood = 2;
      const fid = atStrike(full.engine).find((x) => x.includes(":V1:ser:"));
      full.engine.choose(fid!);
      settle(full.engine);
      playOut(full.engine, full.state);
      expect(full.m.blood).toBe(full.m.capacity - 2);
    },
  );

  it("printed: [ser] steals 2 LIFE from an ally, which becomes the vampire's blood", () => {
    const a = inCombat("Donnybrook", { ser: "basic" }, null);
    a.v1.sect = "anarch";
    a.v1.blood = 1;
    // Strength 0: the ally's own hand strike (strength 1) would otherwise
    // wound the vampire after the steal and blur the blood count.
    Object.assign(a.m, { kind: "ally", blood: 5, strength: 0 });
    const id = atStrike(a.engine).find((x) => x.includes(":V1:ser:"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    playOut(a.engine, a.state);
    expect(a.m.blood).toBe(3);
    expect(a.v1.blood).toBe(3);
  });

  it("LSJ 20011204-3 / PIB 20130704: a multi-discipline card counts as requiring only the discipline being used", () => {
    // Donnybrook is offered with ONLY Serpentis (no obf, no pro) — each
    // mode needs just its own discipline.
    const a = inCombat("Donnybrook", { ser: "basic" }, null);
    a.v1.sect = "anarch";
    const ids = atStrike(a.engine).filter((x) => x.startsWith("play:Donnybrook"));
    expect(ids.some((x) => x.includes(":ser:"))).toBe(true);
    expect(ids.some((x) => x.includes(":pro:") || x.includes(":obf:"))).toBe(false);
  });

  it("is not offered at long range even with Protean and Anarch", () => {
    const a = inCombat("Donnybrook", { pro: "basic" }, null);
    a.v1.sect = "anarch";
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    cf.range = "long";
    const ids = atStrike(a.engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Donnybrook"))).toBe(false);
  });

  it("requires an Anarch and an equipment or retainer target for Obfuscate", () => {
    const wrongSect = inCombat("Donnybrook", { obf: "basic" });
    wrongSect.v1.sect = "camarilla";
    expect(atStrike(wrongSect.engine).some((x) => x.startsWith("play:Donnybrook"))).toBe(false);
    const noTarget = inCombat("Donnybrook", { obf: "basic" }, null);
    noTarget.v1.sect = "anarch";
    expect(atStrike(noTarget.engine).some((x) => x.startsWith("play:Donnybrook"))).toBe(false);
  });
});

describe("Canine Horde (100290) — two different KINDS of strike", () => {
  it("basic deals 1R damage and takes nothing", () => {
    const a = inCombat("Canine Horde", { ani: "superior" });
    const before = a.m.blood;
    const ids = atStrike(a.engine);
    a.engine.choose(ids.find((x) => x.startsWith("play:Canine Horde:basic"))!);
    playOut(a.engine, a.state);
    expect(a.m.blood).toBe(before - 1);
    expect(inPlay(a.state, "gear1")).toBe(true);
  });

  it("superior takes the equipment and deals nothing", () => {
    const a = inCombat("Canine Horde", { ani: "superior" });
    const before = a.m.blood;
    const ids = atStrike(a.engine);
    a.engine.choose(ids.find((x) => x.startsWith("play:Canine Horde:superior"))!);
    playOut(a.engine, a.state);
    expect(inPlay(a.state, "gear1")).toBe(false);
    expect(a.m.blood).toBe(before);
  });

  it("rulebook p. 30: the 'R' in '1R damage' works at any range (basic offered AND deals damage at long range)", () => {
    // The rulebook names "ranged" and "R damage" as two properties with the
    // same range effect; the spec models 1R as the ranged strike flag.
    const a = inCombat("Canine Horde", { ani: "superior" });
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    cf.range = "long";
    const before = a.m.blood;
    const ids = atStrike(a.engine);
    a.engine.choose(ids.find((x) => x.startsWith("play:Canine Horde:basic"))!);
    playOut(a.engine, a.state);
    expect(a.m.blood).toBe(before - 1);
  });

  it("RTR 19980928: [ANI] cannot be used with no equipment to destroy; its BASIC is still offered with nothing to destroy", () => {
    // Only the superior takes gear, so the range gate on the card as a whole
    // must not follow: a gate that hid the whole card would look identical in
    // a test that only checked the superior was gone.
    const a = inCombat("Canine Horde", { ani: "superior" }, null);
    const ids = atStrike(a.engine);
    expect(ids.some((x) => x.startsWith("play:Canine Horde:basic"))).toBe(true);
    expect(ids.some((x) => x.startsWith("play:Canine Horde:superior"))).toBe(false);
  });
});

describe("the first-strike flag reaches the strike", () => {
  /** The strike Alice has chosen, straight off the combat frame. */
  function actingStrike(state: GameState): { firstStrike?: boolean } | null {
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    return cf.strikes.acting;
  }

  // Three of these superiors print "with first strike" and their basics do
  // not. Nothing else in this file reads the flag, so without this pair a
  // spec that dropped `firstStrike` would pass every other assertion here.
  for (const [card, d, gear] of [
    ["Shattering Blow", { pot: "superior" as const }, null],
    ["Canine Horde", { ani: "superior" as const }, null],
    [
      "Fast Hands",
      { cel: "superior" as const },
      { name: "Bowl of Convergence", tags: ["equipment", "weapon", "melee"] },
    ],
    ["Blessing of Durga Syn", { chi: "superior" as const }, null],
  ] as const) {
    it(`${card}: superior strikes first, basic does not`, () => {
      const sup = inCombat(card, d, gear ?? undefined);
      const sIds = atStrike(sup.engine);
      sup.engine.choose(sIds.find((x) => x.startsWith(`play:${card}:superior`))!);
      settle(sup.engine);
      expect(actingStrike(sup.state)?.firstStrike, `${card} superior`).toBe(true);

      const bas = inCombat(card, d, gear ?? undefined);
      const bIds = atStrike(bas.engine);
      bas.engine.choose(bIds.find((x) => x.startsWith(`play:${card}:basic`))!);
      settle(bas.engine);
      expect(actingStrike(bas.state)?.firstStrike ?? false, `${card} basic`).toBe(false);
    });
  }
});

describe("Fast Hands (100704) — STEALING, not destroying", () => {
  const weapon = { name: "Bowl of Convergence", tags: ["equipment", "weapon", "melee"] };

  it("moves the weapon to the striker instead of burning it", () => {
    const a = inCombat("Fast Hands", { cel: "superior" }, weapon);
    const ids = atStrike(a.engine);
    const id = ids.find((x) => x.startsWith("play:Fast Hands:basic"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    playOut(a.engine, a.state);
    // Still in play — and on V1 now. This is the assertion that separates
    // stealing from destroying; `inPlay` alone would pass for neither.
    expect(inPlay(a.state, "gear1")).toBe(true);
    expect(heldBy(a.state, "gear1")).toBe("V1");
  });

  it("RTR 19980928: no weapon to steal — takes a WEAPON only, not any equipment", () => {
    // The destroy cards take any equipment; "steal weapon" does not. A plain
    // piece of equipment leaves Fast Hands with nothing to take.
    const a = inCombat("Fast Hands", { cel: "superior" }, {
      name: "Leather Jacket",
      tags: ["equipment"],
    });
    const ids = atStrike(a.engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Fast Hands"))).toBe(false);
  });

  it("RTR 19980928: cannot be used if there is no weapon to steal (nothing carried at all)", () => {
    const ids = atStrike(inCombat("Fast Hands", { cel: "superior" }, null).engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Fast Hands"))).toBe(false);
  });
});

describe("Blessed Blade (100180)", () => {
  it("offers only a melee-weapon strike, at +2 damage", () => {
    const a = inCombat("Blessed Blade", { val: "basic" });
    const v1 = a.state.seats[0]!.minions.find((m) => m.id === "V1")!;
    v1.attached.push({
      card: { id: "own-melee", name: "Bowl of Convergence" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["equipment", "weapon", "melee"],
    });
    const ids = atStrike(a.engine);
    const id = ids.find((x) => x.startsWith("play:Blessed Blade:basic"));
    expect(id).toBeDefined();
    expect(id).toContain("own-melee");
    a.engine.choose(id!);
    settle(a.engine);
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    expect(cf.strikes.acting?.source).toBe("weapon");
    expect(cf.strikes.acting?.name).toBe("Bowl of Convergence");
    expect(cf.strikes.acting?.handBonus).toBe(2);
  });

  it("is not offered without a melee weapon", () => {
    const a = inCombat("Blessed Blade", { val: "basic" }, null);
    const ids = atStrike(a.engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Blessed Blade:basic"))).toBe(false);
  });

  it("offers the reflex variant only against an opposing grapple as played", () => {
    const a = inCombat("Blessed Blade", { val: "basic" }, null);
    const alice = a.state.seats[0]!.minions.find((m) => m.id === "V1")!;
    alice.disciplines = { ...alice.disciplines, pot: "basic" };
    a.state.seats[0]!.hand.push({ id: "grapple", name: "Immortal Grapple" });
    const bob = a.state.seats[1]!.minions.find((m) => m.id === "M")!;
    bob.disciplines = { ...bob.disciplines, val: "basic" };
    a.state.seats[0]!.hand = a.state.seats[0]!.hand.filter((c) => c.name !== "Blessed Blade");
    a.state.seats[1]!.hand.push({ id: "bb-reflex", name: "Blessed Blade" });

    const findWindow = (window: string, seat: string, limit = 50) => {
      for (let i = 0; i < limit; i++) {
        const dp = a.engine.decision();
        if (!dp) return null;
        if (dp.window === window && dp.seat === seat) return dp;
        const pass = dp.options.find((o) => o.id === "pass");
        if (!pass) return null;
        a.engine.choose(pass.id);
      }
      return null;
    };
    const strikeStep = findWindow("combat.beforeStrikes", "Alice");
    const grapple = strikeStep?.options.find((o) => o.id.startsWith("play:Immortal Grapple"));
    expect(grapple).toBeDefined();
    a.engine.choose(grapple!.id);
    const response = findWindow("card.asPlayed", "Bob");
    const cancel = response?.options.find((o) => o.kind === "playCard" && o.id.startsWith("play:Blessed Blade") && o.params["variant"] === "cancelGrapple");
    expect(cancel).toBeDefined();
  });
});

describe("Blessing of Durga Syn (100183)", () => {
  it("steals the opposing minion's equipment", () => {
    const a = inCombat("Blessing of Durga Syn", { chi: "basic" });
    const ids = atStrike(a.engine);
    const id = ids.find((x) => x.startsWith("play:Blessing of Durga Syn:basic"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    playOut(a.engine, a.state);
    expect(inPlay(a.state, "gear1")).toBe(true);
    expect(heldBy(a.state, "gear1")).toBe("V1");
  });

  it("is not offered if the opposing minion has no equipment", () => {
    const ids = atStrike(inCombat("Blessing of Durga Syn", { chi: "superior" }, null).engine);
    expect(ids).toContain("strike:hand");
    expect(ids.some((x) => x.startsWith("play:Blessing of Durga Syn"))).toBe(false);
  });
});

describe("Blessed Blade / Blessing of Durga Syn — verify wave 163", () => {
  it("Blessed Blade superior strikes with the weapon at +3 damage", () => {
    const a = inCombat("Blessed Blade", { val: "superior" });
    const v1 = a.state.seats[0]!.minions.find((m) => m.id === "V1")!;
    v1.attached.push({
      card: { id: "own-melee", name: "Bowl of Convergence" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["equipment", "weapon", "melee"],
    });
    const id = atStrike(a.engine).find((x) => x.startsWith("play:Blessed Blade:superior"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    expect(cf.strikes.acting?.handBonus).toBe(3);
    expect(cf.strikes.acting?.handBonus).not.toBe(2);
  });

  it("Blessing of Durga Syn costs 2 blood (basic), none for a vampire without the discipline", () => {
    const a = inCombat("Blessing of Durga Syn", { chi: "basic" });
    const before = a.v1.blood;
    const id = atStrike(a.engine).find((x) => x.startsWith("play:Blessing of Durga Syn:basic"));
    expect(id).toBeDefined();
    a.engine.choose(id!);
    settle(a.engine);
    expect(a.v1.blood).toBe(before - 2);
    const none = inCombat("Blessing of Durga Syn", {});
    expect(atStrike(none.engine).some((x) => x.startsWith("play:Blessing of Durga Syn"))).toBe(false);
  });
});

describe("Blessed Blade — verify wave 164", () => {
  it("strikes with the weapon whose maneuver was just used [ANK 20180704]", () => {
    const a = inCombat("Blessed Blade", { val: "basic" }, null);
    a.v1.attached.push({
      card: { id: "bell", name: "Blade of Bellona" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["equipment", "weapon", "melee"],
    });
    (a.state.frames.find((f) => f.kind === "combat") as { range: string }).range = "long";
    const maneuver = (() => {
      for (let i = 0; i < 12; i++) {
        const dp = a.engine.decision()!;
        const m = dp.options.find((o) => o.id === "ability:Blade of Bellona:bell:maneuver");
        if (m) return m;
        a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
      }
      return undefined;
    })();
    expect(maneuver).toBeDefined();
    a.engine.choose(maneuver!.id);
    const ids = atStrike(a.engine);
    // Committed to Bellona: no hand strike, but Blessed Blade WITH Bellona.
    expect(ids).not.toContain("strike:hand");
    expect(ids).toContain("ability:Blade of Bellona:bell:strike");
    const bb = ids.find((x) => x.startsWith("play:Blessed Blade:basic") && x.includes(":bell:"));
    expect(bb).toBeDefined();
    a.engine.choose(bb!);
    settle(a.engine);
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat frame");
    expect(cf.strikes.acting?.name).toBe("Blade of Bellona");
    expect(cf.strikes.acting?.handBonus).toBe(3); // Bellona +1, Blessed Blade +2
  });

  it("negative: a committed weapon is not replaced by a different weapon", () => {
    const a = inCombat("Blessed Blade", { val: "basic" }, null);
    for (const [id, name] of [["bell", "Blade of Bellona"], ["other", "Bowl of Convergence"]] as const) {
      a.v1.attached.push({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon", "melee"] });
    }
    (a.state.frames.find((f) => f.kind === "combat") as { range: string }).range = "long";
    for (let i = 0; i < 12; i++) {
      const dp = a.engine.decision()!;
      const m = dp.options.find((o) => o.id === "ability:Blade of Bellona:bell:maneuver");
      if (m) { a.engine.choose(m.id); break; }
      a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    const ids = atStrike(a.engine);
    expect(ids.some((x) => x.startsWith("play:Blessed Blade") && x.includes(":bell:"))).toBe(true);
    expect(ids.some((x) => x.startsWith("play:Blessed Blade") && x.includes(":other:"))).toBe(false);
  });

  it("canceling a grapple still costs its player the grapple's blood [RBK, ANK 20260216]", () => {
    const a = inCombat("Blessed Blade", { val: "basic" }, null);
    a.state.seats[0]!.hand = [{ id: "gp", name: "Grasp of the Python" }];
    a.v1.disciplines = { ser: "basic" };
    a.state.seats[1]!.hand.push({ id: "bb-reflex", name: "Blessed Blade" });
    a.m.disciplines = { val: "basic" };
    const before = a.v1.blood;
    let grapple: string | undefined;
    for (let i = 0; i < 12 && !grapple; i++) {
      const dp = a.engine.decision()!;
      grapple = dp.options.find((o) => o.id.startsWith("play:Grasp of the Python"))?.id;
      if (!grapple) a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(grapple).toBeDefined();
    a.engine.choose(grapple!);
    let cancel: string | undefined;
    for (let i = 0; i < 6 && !cancel; i++) {
      const dp = a.engine.decision()!;
      cancel = dp.options.find((o) => o.kind === "playCard" && o.id.startsWith("play:Blessed Blade") && o.params["variant"] === "cancelGrapple")?.id;
      if (!cancel) a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(cancel).toBeDefined();
    a.engine.choose(cancel!);
    for (let i = 0; i < 8 && a.state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const dp = a.engine.decision()!;
      a.engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(a.v1.blood).toBe(before - 1); // the grapple's cost is paid anyway
    expect(a.state.eventLog.some((e) => e.type === "CardCanceled" && e.cardId === "gp")).toBe(true);
    const cf = a.state.frames.find((f) => f.kind === "combat");
    if (cf?.kind === "combat") expect(cf.strikes.acting).toBeNull();
    expect(a.state.seats[0]!.hand.some((c) => c.id === "gp")).toBe(false);
  });
});
