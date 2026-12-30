/**
 * Ghoul Retainer [100819] (docs/ghoul-retainer-design.md).
 *
 * "Ghoul with 2 life. 1 strength. During the initial strike resolution each
 * round, the Ghoul Retainer inflicts 1 damage or may use a weapon not used
 * by the employing minion (or another retainer) that round (either before or
 * after). This is not a strike, although it does count as "using" the weapon."
 */

import { describe, expect, it } from "vitest";
import type { CombatFrame, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ghoul(id: string): PermanentInPlay {
  const statics = testRegistry["Ghoul Retainer"]!.permanentStatics ?? {};
  return { card: { id, name: "Ghoul Retainer" }, locked: false, usedThisPhase: false, statics, tags: ["retainer", "ghoul"], life: 2 };
}

function weapon(id: string, name: string): PermanentInPlay {
  const handler = testRegistry[name]!;
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: handler.permanentStatics ?? {}, tags: ["equipment", "weapon"] };
}

const optionIds = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

/** Alice's V1 bleeds carrying `attached`; Bob's W blocks. Walks to the
 *  first decision that satisfies `stop`, passing (or striking by hand). */
function fight(attached: PermanentInPlay[]) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
  v1.blood = 5;
  w.blood = 5;
  v1.attached.push(...attached);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const combat = () => state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
  const walk = (stop: (ids: string[]) => boolean, limit = 40): boolean => {
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      const ids = dp.options.map((o) => o.id);
      if (stop(ids)) return true;
      const next = ids.find((o) => o === "pass") ?? ids.find((o) => o === "strike:hand") ?? ids[0]!;
      runTrace(engine, [[dp.seat, next]]);
    }
    return false;
  };
  const answer = (suffix: string): void => {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id.endsWith(suffix))!.id]]);
  };
  return { state, engine, v1, w, combat, walk, answer };
}

const asking = (ids: string[]): boolean => ids.some((o) => o.startsWith("choice:Ghoul Retainer"));
const pendingFrom = (cf: CombatFrame, minion: string) =>
  cf.pendingDamage.filter((d) => d.minion === minion && d.fromRetainer);

describe("Ghoul Retainer (100819)", () => {
  it("with no weapon, inflicts 1 environmental damage, with no question asked", () => {
    const g = fight([ghoul("g1")]);
    let asked = false;
    expect(g.walk((ids) => (asked ||= asking(ids)) || g.combat()?.step === "endOfRound" || !g.combat())).toBe(true);
    expect(asked).toBe(false);
    // 5 blood, 1 from V1's hand strike and 1 from the Ghoul.
    expect(g.w.blood).toBe(3);
  });

  it("comes into play with 2 life", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "gr1", name: "Ghoul Retainer" });
    const engine = new VtesEngine(state, testRegistry);
    const attached = () => state.seats[0]!.minions.flatMap((m) => m.attached).find((p) => p.card.id === "gr1");
    for (let i = 0; i < 30 && !attached(); i++) {
      const dp = engine.decision()!;
      const id = dp.options.find((o) => o.id.startsWith("play:Ghoul Retainer"))?.id
        ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id;
      runTrace(engine, [[dp.seat, id]]);
    }
    expect(attached()?.life).toBe(2);
  });

  it("ANK 20210929: the 1 damage is not inflicted at long range", () => {
    const g = fight([ghoul("g1")]);
    g.combat()!.range = "long";
    // Hold the range there: walk passes the range step.
    g.walk(() => g.combat()?.step === "endOfRound" || !g.combat());
    expect(g.w.blood).toBe(5);
  });

  it("LSJ 20080210: may use the employer's weapon; the damage is the retainer's", () => {
    const g = fight([ghoul("g1"), weapon("ak", ".44 Magnum")]);
    expect(g.walk(asking)).toBe(true);
    expect(optionIds(g.engine)).toContain("choice:Ghoul Retainer:g1:wield:damage");
    g.answer("ak:strike");
    const packets = pendingFrom(g.combat()!, "W");
    expect(packets.map((d) => [d.amount, d.source])).toEqual([[2, null]]);
    // Not a strike: the employer is granted nothing.
    expect(g.combat()!.additionalStrikes.acting).toBe(0);
    expect(g.combat()!.retainerWeapons).toEqual({ round: 1, cards: ["ak"] });
  });

  it("may not use a weapon the employer used that round", () => {
    const g = fight([ghoul("g1"), weapon("ak", ".44 Magnum")]);
    let struck = false;
    for (let i = 0; i < 20 && !struck; i++) {
      const dp = g.engine.decision()!;
      const id = dp.options.find((o) => o.id === "ability:.44 Magnum:ak:strike")?.id;
      struck = !!id;
      runTrace(g.engine, [[dp.seat, id ?? "pass"]]);
    }
    expect(struck).toBe(true);
    expect(g.walk(asking, 12)).toBe(false);
  });

  it("another retainer may not use the same weapon that round", () => {
    const g = fight([ghoul("g1"), ghoul("g2"), weapon("ak", ".44 Magnum")]);
    expect(g.walk(asking)).toBe(true);
    expect(optionIds(g.engine).some((o) => o.endsWith("ak:strike"))).toBe(true);
    g.answer("ak:strike");
    expect(asking(optionIds(g.engine))).toBe(true);
    expect(optionIds(g.engine).some((o) => o.endsWith("ak:strike"))).toBe(false);
    expect(optionIds(g.engine).some((o) => o.endsWith(":wield:damage"))).toBe(true);
  });

  it("measures a strength-based weapon off its own 1 strength, not the employer's", () => {
    const g = fight([ghoul("g1"), weapon("sw", "Sword of Judgment")]);
    g.v1.strength = 3;
    expect(g.walk(asking)).toBe(true);
    g.answer("sw:strike");
    const bonus = testRegistry["Sword of Judgment"]!.weaponStrike!.handBonus;
    expect(pendingFrom(g.combat()!, "W").map((d) => d.amount)).toEqual([1 + bonus]);
  });

  it("TOM 19951114: the gun's damage to its user goes to the employer", () => {
    const g = fight([ghoul("g1"), weapon("zg", "Zip Gun")]);
    expect(g.walk(asking)).toBe(true);
    g.answer("zg:strike");
    const cf = g.combat()!;
    expect(cf.pendingDamage.some((d) => d.minion === "V1" && d.source === null)).toBe(true);
    expect(cf.pendingDamage.some((d) => d.minion === "g1")).toBe(false);
  });

  it("at long range offers a ranged weapon and doing nothing, not the 1 damage", () => {
    const g = fight([ghoul("g1"), weapon("ak", ".44 Magnum")]);
    g.combat()!.range = "long";
    expect(g.walk(asking)).toBe(true);
    const ids = optionIds(g.engine);
    expect(ids.some((o) => o.endsWith(":wield:nothing"))).toBe(true);
    expect(ids.some((o) => o.endsWith(":wield:damage"))).toBe(false);
    expect(ids.some((o) => o.endsWith("ak:strike"))).toBe(true);
  });
});

describe("Ghoul Retainer (100819) — rulings", () => {
  it("LSJ 20080210: all side effects, not only damage (Rowan Ring sends to torpor)", () => {
    const g = fight([ghoul("g1"), weapon("rr", "Rowan Ring")]);
    expect(g.walk(asking)).toBe(true);
    g.answer("rr:strike");
    g.walk(() => g.w.inTorpor || !g.combat());
    expect(g.w.inTorpor).toBe(true);
  });

  it("LSJ 20080210: all side effects (Flash Grenade ends the combat after the damage)", () => {
    const g = fight([ghoul("g1"), weapon("fg", "Flash Grenade")]);
    expect(g.walk(asking)).toBe(true);
    expect(g.combat()!.combatEndsAfterDamage).toBeFalsy();
    g.answer("fg:strike");
    expect(g.combat()!.combatEndsAfterDamage).toBe(true);
  });

  it("LSJ 20080210: is not a strike, so it gives no press (Meat Hook)", () => {
    const g = fight([ghoul("g1"), weapon("mh", "Meat Hook")]);
    expect(g.walk(asking)).toBe(true);
    g.answer("mh:strike");
    expect(pendingFrom(g.combat()!, "W").length).toBe(1);
    expect(g.combat()!.pressesContinueRound?.acting ?? 0).toBe(0);
  });

  it("LSJ 20080210: benefits from ammo the employer loaded earlier", () => {
    const g = fight([ghoul("g1"), weapon("ak", ".44 Magnum")]);
    g.combat()!.ammo["ak"] = { cardId: "am", name: "Manstopper Rounds", damage: 1 };
    expect(g.walk(asking)).toBe(true);
    g.answer("ak:strike");
    expect(pendingFrom(g.combat()!, "W").map((d) => d.amount)).toEqual([3]);
  });

  it("ANK 20171003: not being the bearer, it can use an empty Jar of Skin Eaters", () => {
    const g = fight([ghoul("g1"), weapon("j", "Jar of Skin Eaters")]);
    let employer = false;
    expect(g.walk((ids) => {
      employer ||= ids.some((o) => o.startsWith("ability:Jar of Skin Eaters"));
      return asking(ids);
    })).toBe(true);
    // The bearer is held to the counter; the Ghoul is not.
    expect(employer).toBe(false);
    expect(optionIds(g.engine).some((o) => o.endsWith("j:strike"))).toBe(true);
  });

  it("TOM 19951114: the Ghoul's Garrote does not arm the bearer's burn", () => {
    const by = (strikes: "ghoul" | "bearer") => {
      const wire = weapon("gr", "Garrote");
      const g = fight(strikes === "ghoul" ? [ghoul("g1"), wire] : [wire]);
      if (strikes === "ghoul") {
        expect(g.walk(asking)).toBe(true);
        g.answer("gr:strike");
      } else {
        expect(g.walk((ids) => ids.includes("ability:Garrote:gr:strike"))).toBe(true);
        g.answer("gr:strike");
        g.walk(() => wire.chosen !== undefined || !g.combat());
      }
      return wire.chosen;
    };
    expect(by("ghoul")).toBeUndefined();
    expect(by("bearer")).toBe("round:1");
  });

  it("G00017: a dodge does not stop it", () => {
    const g = fight([ghoul("g1"), weapon("ak", ".44 Magnum")]);
    expect(g.walk(asking)).toBe(true);
    g.combat()!.strikes.opposing = { ...g.combat()!.strikes.opposing!, dodge: true };
    g.answer("ak:strike");
    expect(pendingFrom(g.combat()!, "W").map((d) => d.amount)).toEqual([2]);
  });

  it("G00017: a \"combat ends\" strike ends combat before the Ghoul does anything", () => {
    const g = fight([ghoul("g1")]);
    g.combat()!.grantedCombatEnds.opposing = true;
    expect(g.walk((ids) => ids.includes("strike:combatEnds"))).toBe(true);
    g.answer("strike:combatEnds");
    g.walk(() => !g.combat());
    expect([g.v1.blood, g.w.blood]).toEqual([5, 5]);
  });

  it("G00016: the retainer is the source, so immunity to retainers works against it", () => {
    const g = fight([ghoul("g1")]);
    g.combat()!.retainerImmuneRound = { acting: false, opposing: true };
    g.walk(() => g.combat()?.step === "endOfRound" || !g.combat());
    // Only V1's hand strike: 5 - 1.
    expect(g.w.blood).toBe(4);
  });

  it("G00044: a Ghoul is not mortal", () => {
    const tags = testRegistry["Ghoul Retainer"]!.permanentTags ?? [];
    expect(tags).toContain("ghoul");
    expect(tags).not.toContain("mortal");
  });
});

describe("Ghoul Retainer (100819) — a used weapon is used up", () => {
  /** After the Ghoul answers, give V1 an additional strike and walk to it. */
  function additional(answerWith: string, cards: string[] = []) {
    const sword = weapon("sw", "Sword of Judgment");
    sword.tags = ["equipment", "weapon", "melee"];
    const g = fight([ghoul("g1"), sword]);
    g.v1.disciplines = { ...g.v1.disciplines, val: "basic" };
    for (const [i, name] of cards.entries()) g.state.seats[0]!.hand.push({ id: `h${i}`, name });
    expect(g.walk(asking)).toBe(true);
    g.answer(answerWith);
    g.combat()!.additionalStrikes.acting = 1;
    expect(g.walk((ids) => ids.includes("strike:hand"))).toBe(true);
    return optionIds(g.engine);
  }

  it("the employer cannot strike with it afterwards, and can if the Ghoul did not", () => {
    expect(additional("sw:strike").some((o) => o.startsWith("ability:Sword of Judgment"))).toBe(false);
    expect(additional(":wield:damage").some((o) => o.startsWith("ability:Sword of Judgment"))).toBe(true);
  });

  it("nor through a card that uses a weapon strike", () => {
    const card = "Sword of the Righteous";
    const withSword = (ids: string[]) => ids.some((o) => o.startsWith(`play:${card}`) && o.includes(":sw"));
    expect(withSword(additional("sw:strike", [card]))).toBe(false);
    expect(withSword(additional(":wield:damage", [card]))).toBe(true);
  });
});

// 7626.100819 (LSJ 20080210, ammo), the other half — "cannot play ammo cards":
// not applicable — the Ghoul opens no card-play window of its own, so there
// is nothing through which it could play one.
