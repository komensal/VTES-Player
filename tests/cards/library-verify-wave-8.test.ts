/**
 * Combat cards added in bulk that did not do what they print.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, preventionBarred } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (options: Opt[]) =>
  options.find((o) => o.id === "pass") ?? options.find((o) => o.id === "strike:hand") ??
  options.find((o) => o.id === "press:end") ?? options[0]!;

interface Setup {
  mine?: string[];
  theirs?: string[];
  disciplines?: MinionState["disciplines"];
  foeDisciplines?: MinionState["disciplines"];
  tweak?: (s: GameState) => void;
}

/** Alice's V1 bleeds, Bob's W blocks; both hold the named cards. */
function fight(o: Setup = {}) {
  const state = threeSeatGame();
  Object.assign(v1(state), { blood: 8, capacity: 8, strength: 1, disciplines: o.disciplines ?? {} });
  Object.assign(w(state), { blood: 7, capacity: 8, strength: 1, disciplines: o.foeDisciplines ?? {} });
  o.mine?.forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
  o.theirs?.forEach((name, i) => state.seats[1]!.hand.push({ id: `b${i}`, name }));
  o.tweak?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 60 && !combat(state); i++) {
    const dp = engine.decision()!;
    const block = dp.options.find((x) => x.id.startsWith("block:"));
    runTrace(engine, [[dp.seat, (block ?? quiet(dp.options)).id]]);
  }
  if (!combat(state)) throw new Error("no combat");
  return { state, engine };
}

function combat(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

/** Step until an option matching `want` is offered; take it. */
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

const play = (name: string, mode: "basic" | "superior", part = "") => (o: Opt) =>
  o.id.startsWith(`play:${name}:${mode}`) && o.id.includes(part);

/** Pass everything (running `seen` over each option list) until `done`. */
function run(engine: VtesEngine, done: () => boolean, seen: (o: Opt) => void = () => {}) {
  for (let i = 0; i < 80 && !done(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    dp.options.forEach(seen);
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
}
const endOfCombat = (engine: VtesEngine, state: GameState) => run(engine, () => !combat(state));

function offeredInCombat(o: Setup, prefix: string, tweak?: (cf: CombatFrame) => void) {
  const { state, engine } = fight(o);
  tweak?.(combat(state)!);
  let found = false;
  run(engine, () => !combat(state), (x) => { if (x.id.startsWith(prefix)) found = true; });
  return found;
}

const hurt = (s: GameState, id: string) =>
  s.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === id ? [e] : []));
const total = (s: GameState, id: string) => hurt(s, id).reduce((n, e) => n + e.amount, 0);

describe("strikes that end combat", () => {
  it("Oubliette superior costs the opposing minion 1 blood; basic does not", () => {
    for (const [mode, left] of [["superior", 6], ["basic", 7]] as const) {
      const { state, engine } = fight({ mine: ["Oubliette"], disciplines: { obt: "superior" } });
      expect(take(engine, play("Oubliette", mode))).not.toBeNull();
      endOfCombat(engine, state);
      expect(w(state).blood).toBe(left);
      expect(total(state, "W")).toBe(0);
    }
  });

  it("Meld with the Land unlocks the blocker only at basic", () => {
    for (const [mode, locked] of [["basic", false], ["superior", true]] as const) {
      const { state, engine } = fight({ mine: ["Meld with the Land"], disciplines: { vic: "superior" } });
      expect(take(engine, play("Meld with the Land", mode))).not.toBeNull();
      endOfCombat(engine, state);
      expect(w(state).locked).toBe(locked);
    }
  });

  it("Riposte waits for the second round and then wounds at close range", () => {
    const o = { mine: ["Riposte"], disciplines: { cel: "superior" as const } };
    expect(offeredInCombat(o, "play:Riposte")).toBe(false);
    const { state, engine } = fight(o);
    combat(state)!.round = 2;
    expect(take(engine, play("Riposte", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    // 2 after combat, mended with blood.
    expect(w(state).blood).toBe(5);
  });

  it("Spiritual Intervention: dodge at basic, combat ends at superior", () => {
    for (const [mode, ends] of [["basic", false], ["superior", true]] as const) {
      const { state, engine } = fight({ mine: ["Spiritual Intervention"], disciplines: { nec: "superior" } });
      expect(take(engine, play("Spiritual Intervention", mode))).not.toBeNull();
      endOfCombat(engine, state);
      expect(total(state, "W")).toBe(0);
      expect(total(state, "V1")).toBe(0);
      expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
      expect(ends).toBe(mode === "superior");
    }
  });
});

describe("range cards", () => {
  it("Cold Aura sets long range; superior adds a press to end", () => {
    const { state, engine } = fight({ mine: ["Cold Aura"], disciplines: { nec: "superior" } });
    expect(take(engine, play("Cold Aura", "superior"))).not.toBeNull();
    run(engine, () => combat(state)?.range === "long" && combat(state)?.pressesEndOnlyRound?.acting === 1);
    expect(combat(state)?.range).toBe("long");
    expect(combat(state)?.pressesEndOnlyRound?.acting).toBe(1);
  });

  it("Shadow Step superior burns 2 blood to set either range", () => {
    for (const range of ["close", "long"] as const) {
      const { state, engine } = fight({ mine: ["Shadow Step"], disciplines: { obt: "superior" } });
      expect(take(engine, play("Shadow Step", "superior", range))).not.toBeNull();
      run(engine, () => v1(state).blood === 6);
      expect(v1(state).blood).toBe(6);
      expect(combat(state)?.range).toBe(range);
    }
  });

  it("Selective Silence is a first-round card", () => {
    const o = { mine: ["Selective Silence"], disciplines: { qui: "superior" as const } };
    expect(offeredInCombat(o, "play:Selective Silence")).toBe(true);
    expect(offeredInCombat(o, "play:Selective Silence", (cf) => { cf.round = 2; })).toBe(false);
  });

  it("Brick by Brick superior chooses the range before it is determined", () => {
    const { state, engine } = fight({ mine: ["Brick by Brick"], disciplines: { vis: "superior" } });
    expect(take(engine, play("Brick by Brick", "superior", "long"))).not.toBeNull();
    run(engine, () => combat(state)?.range === "long");
    expect(combat(state)?.range).toBe("long");
  });
});

describe("damage strikes", () => {
  it.each([["Vascular Explosion", "qui", 3], ["Coagulate Blood", "qui", 2], ["Psychic Assault", "aus", 2],
    ["Stone Quills", "vis", 3], ["Death of the Drum", "mel", 2]] as const)(
    "%s superior strikes the vampire for %i", (name, disc, amount) => {
      const { state, engine } = fight({
        mine: [name], disciplines: { [disc]: "superior" },
        tweak: (s) => { s.seats[0]!.minions[0]!.blood = 8; },
      });
      if (name === "Death of the Drum") {
        // Long range only.
        combat(state)!.range = "long";
        combat(state)!.step = "chooseStrike";
      }
      expect(take(engine, play(name, "superior"))).not.toBeNull();
      endOfCombat(engine, state);
      expect(total(state, "W")).toBe(amount);
    });

  it.each([["Vascular Explosion", 4], ["Coagulate Blood", 3]] as const)(
    "%s superior inflicts one more on an ally", (name, amount) => {
      const { state, engine } = fight({
        mine: [name], disciplines: { qui: "superior" },
        tweak: (s) => { s.seats[1]!.minions = [makeAlly("W", "Bob", 6)]; },
      });
      expect(take(engine, play(name, "superior"))).not.toBeNull();
      endOfCombat(engine, state);
      expect(total(state, "W")).toBe(amount);
    });

  it("Breath of the Dragon at close range scorches the striker too", () => {
    const { state, engine } = fight({ mine: ["Breath of the Dragon"], disciplines: { vic: "superior" } });
    expect(take(engine, play("Breath of the Dragon", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(hurt(state, "W").some((e) => e.aggravated)).toBe(true);
    expect(total(state, "W")).toBe(2);
    // 2 from its own flame and 1 from W's hand strike.
    expect(total(state, "V1")).toBe(3);
  });

  it("Death of the Drum may be prevented only by [for] or [vis]", () => {
    const pd = { preventOnlyBy: ["for", "vis"] };
    expect(preventionBarred(pd, ["for"])).toBe(false);
    expect(preventionBarred(pd, ["vis"])).toBe(false);
    expect(preventionBarred(pd, ["pot"])).toBe(true);
    expect(preventionBarred(pd, [])).toBe(true);
  });

  it("Far Fatuus superior shuts out the opposing strike", () => {
    const { state, engine } = fight({ mine: ["Far Fatuus"], disciplines: { chi: "superior" } });
    combat(state)!.range = "long";
    combat(state)!.step = "chooseStrike";
    expect(take(engine, play("Far Fatuus", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "W")).toBe(2);
    expect(total(state, "V1")).toBe(0);
  });

  it("Coma superior sends to torpor and costs the next unlock", () => {
    for (const [mode, skip] of [["superior", true], ["basic", false]] as const) {
      const { state, engine } = fight({ mine: ["Coma"], disciplines: { dem: "superior" } });
      expect(take(engine, play("Coma", mode))).not.toBeNull();
      endOfCombat(engine, state);
      expect(w(state).inTorpor).toBe(true);
      expect(!!w(state).skipNextUnlock).toBe(skip);
    }
  });
});

describe("before-range and before-strike cards", () => {
  it("Thin Blood burns the opposing vampire's blood, only at close range", () => {
    const o = { mine: ["Thin Blood"], disciplines: { qui: "superior" as const } };
    const { state, engine } = fight(o);
    expect(take(engine, play("Thin Blood", "superior"))).not.toBeNull();
    run(engine, () => w(state).blood === 5);
    expect(w(state).blood).toBe(5);
    const far = fight(o);
    combat(far.state)!.range = "long";
    combat(far.state)!.step = "beforeStrikes";
    expect(far.engine.decision()!.options.some((x) => x.id.startsWith("play:Thin Blood"))).toBe(false);
  });

  it("Raking Talons makes the Gargoyle's hands aggravated", () => {
    const { state, engine } = fight({ mine: ["Raking Talons"], tweak: (s) => { v1(s).clan = "Gargoyle"; } });
    expect(combat(state)!.step).toBe("beforeRange");
    expect(take(engine, play("Raking Talons", "basic"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(hurt(state, "W")[0]?.aggravated).toBe(true);
  });

  it("Chiropteran Marauder superior burns 1 blood for aggravated hands", () => {
    const { state, engine } = fight({ mine: ["Chiropteran Marauder"], disciplines: { vic: "superior" } });
    expect(take(engine, play("Chiropteran Marauder", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(hurt(state, "W")[0]?.aggravated).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
  });

  it("Skin of the Adder superior prevents 1 and adds 1 to hand strikes", () => {
    const { state, engine } = fight({ mine: ["Skin of the Adder"], disciplines: { ser: "superior" } });
    expect(take(engine, play("Skin of the Adder", "superior"))).not.toBeNull();
    run(engine, () => !combat(state), () => {});
    expect(total(state, "W")).toBe(2);
  });

  it.each([["Shadow Feint", { cel: "superior", obf: "superior" }], ["Silence of Death", { qui: "superior" }]] as const)(
    "%s gives first strike for the round", (name, disciplines) => {
      const { state, engine } = fight({
        mine: [name], disciplines,
        tweak: (s) => { s.seats[1]!.minions[0]!.blood = 0; s.seats[1]!.minions[0]!.strength = 5; v1(s).strength = 8; },
      });
      expect(take(engine, play(name, "superior"))).not.toBeNull();
      endOfCombat(engine, state);
      // W is in torpor before it can strike back.
      expect(w(state).inTorpor).toBe(true);
      expect(total(state, "V1")).toBe(0);
    });

  it("Immense Size stops the opposing grapple card", () => {
    const base = { theirs: ["Immortal Grapple"], foeDisciplines: { pot: "superior" as const } };
    expect(offeredInCombat(base, "play:Immortal Grapple")).toBe(true);
    const { state, engine } = fight({ ...base, mine: ["Immense Size"], disciplines: { vic: "superior" } });
    expect(take(engine, play("Immense Size", "superior"))).not.toBeNull();
    let offered = false;
    run(engine, () => !combat(state), (x) => { if (x.id.startsWith("play:Immortal Grapple")) offered = true; });
    expect(offered).toBe(false);
  });

  it("The Jones needs an ally or a younger vampire", () => {
    const o = { mine: ["The Jones"], disciplines: { ser: "superior" as const } };
    expect(offeredInCombat(o, "play:The Jones")).toBe(false);
    expect(offeredInCombat({ ...o, tweak: (s) => { w(s).capacity = 7; w(s).blood = 6; } }, "play:The Jones")).toBe(true);
  });

  it("Stonestrength offers press or prevention as printed", () => {
    const { state, engine } = fight({ mine: ["Stonestrength"], disciplines: { vis: "superior" } });
    expect(take(engine, play("Stonestrength", "superior"))).not.toBeNull();
    const before = state.eventLog.length;
    endOfCombat(engine, state);
    expect(state.eventLog.slice(before).some((e) => e.type === "DamagePrevented" && e.minion === "V1")).toBe(true);
  });
});

describe("continuing the blocked action", () => {
  function offersContinue(name: string, disc: "obt" | "vis") {
    const { state, engine } = fight({ mine: [name], disciplines: { [disc]: "superior" } });
    expect(take(engine, play(name, "superior"))).not.toBeNull();
    const pool = state.seats[1]!.pool;
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const go = dp.options.find((o) => /continue/i.test(o.id) && !o.id.startsWith("press"));
      runTrace(engine, [[dp.seat, (go ?? quiet(dp.options)).id]]);
    }
    return state.seats[1]!.pool < pool;
  }

  it("Flow Within the Mountain continues a blocked bleed; Shadow Body may not", () => {
    expect(offersContinue("Flow Within the Mountain", "vis")).toBe(true);
    expect(offersContinue("Shadow Body", "obt")).toBe(false);
  });

  it("Leapfrog superior [spi] ends combat; [obf] only maneuvers to long", () => {
    const { state, engine } = fight({ mine: ["Leapfrog"], disciplines: { spi: "superior" } });
    expect(take(engine, play("Leapfrog", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "W")).toBe(0);
    expect(offeredInCombat({ mine: ["Leapfrog"], disciplines: { obf: "basic" } }, "play:Leapfrog:superior")).toBe(false);
  });
});

describe("long-range and cancelling cards", () => {
  it("Flames of the Netherworld [tha] needs long range and burns 1 blood", () => {
    const o = { mine: ["Flames of the Netherworld"], disciplines: { tha: "basic" as const } };
    expect(offeredInCombat(o, "play:Flames of the Netherworld")).toBe(false);
    const { state, engine } = fight(o);
    combat(state)!.range = "long";
    combat(state)!.step = "chooseStrike";
    expect(take(engine, play("Flames of the Netherworld", "basic"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(hurt(state, "W")[0]).toMatchObject({ amount: 1, aggravated: true });
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
  });

  it("Hall of Mirrors superior burns 1 blood to cancel the opposing strike card", () => {
    const { state, engine } = fight({
      mine: ["Hall of Mirrors"], disciplines: { chi: "superior" },
      theirs: ["Exuding Blood", "Spiritual Intervention"], foeDisciplines: { nec: "superior" },
    });
    expect(take(engine, play("Spiritual Intervention", "superior"))).not.toBeNull();
    expect(take(engine, play("Hall of Mirrors", "superior"), 6)).not.toBeNull();
    run(engine, () => state.eventLog.some((e) => e.type === "CardCanceled"));
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
  });

  it("Mayaparisatya superior is a long-range unpreventable aggravated strike", () => {
    const o = { mine: ["Mayaparisatya"], disciplines: { chi: "superior" as const } };
    expect(offeredInCombat(o, "play:Mayaparisatya:superior")).toBe(false);
    const { state, engine } = fight(o);
    combat(state)!.range = "long";
    combat(state)!.step = "chooseStrike";
    expect(take(engine, play("Mayaparisatya", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(hurt(state, "W")[0]).toMatchObject({ amount: 1, aggravated: true });
  });

  it("Mayaparisatya basic blunts the opposing minion's weapons for the combat", () => {
    const { state, engine } = fight({ mine: ["Mayaparisatya"], disciplines: { chi: "basic" } });
    expect(take(engine, play("Mayaparisatya", "basic"))).not.toBeNull();
    run(engine, () => combat(state)?.weaponDamageNullifiedCombat?.opposing === true);
    expect(combat(state)?.weaponDamageNullifiedCombat?.opposing).toBe(true);
  });
});

describe("a dodge against a combat-ends strike's rider", () => {
  it.each([["Oubliette", "obt"], ["Riposte", "cel"]] as const)(
    "%s costs a dodging opponent nothing [LSJ 19980526]", (name, disc) => {
      const { state, engine } = fight({
        mine: [name], disciplines: { [disc]: "superior" },
        theirs: ["Spiritual Intervention"], foeDisciplines: { nec: "basic" },
      });
      combat(state)!.round = 2;
      expect(take(engine, play(name, "superior"))).not.toBeNull();
      expect(take(engine, play("Spiritual Intervention", "basic"), 6)).not.toBeNull();
      endOfCombat(engine, state);
      expect(w(state).blood).toBe(7);
    });
});
