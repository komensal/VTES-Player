/**
 * Wave 525 — Gift of Bellona (3.825).
 * "[aus] If this action is blocked, your hand size is one card larger during
 * the resulting combat. [val] Only usable when an action to equip with a weapon
 * is successful. Unlock this acting vampire. [VAL] Only usable when an action
 * to equip with a weapon from your hand is blocked. Before combat begins, equip
 * this vampire with the weapon instead of placing it in your ash heap (pay cost
 * as normal). During the first round of this combat, that weapon cannot be
 * used."
 * docs/gift-of-bellona-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { handSizeOf, VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const gift = (level: string) => (i: string) => i.startsWith(`play:Gift of Bellona:${level}:V1`);
const has = (s: GameState, name: string) => find(s, "V1").attached.some((p) => p.card.name === name);
const inAsh = (s: GameState, id: string) => (s.seats[0]!.ashHeap ?? []).some((c) => c.id === id);

function arrange(o: { val?: "basic" | "superior"; aus?: "basic"; card?: string; pool?: number; extra?: string[] } = {}) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  Object.assign(find(state, "V1"), {
    disciplines: { ...(o.val ? { val: o.val } : {}), ...(o.aus ? { aus: o.aus } : {}) },
    blood: 5,
    capacity: 8,
  });
  state.seats[0]!.pool = o.pool ?? 10;
  state.seats[0]!.hand = [
    { id: "w1", name: o.card ?? "Dagger" },
    { id: "gb", name: "Gift of Bellona" },
    ...(o.extra ?? []).map((name, i) => ({ id: `x${i}`, name })),
  ];
  state.seats[0]!.library = Array.from({ length: 6 }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
  // Equip is a +1 stealth action: give Bob's W the intercept to block it.
  find(state, "W").attached.push({ card: { id: "eye", name: "Lookout" }, statics: { intercept: 1 }, tags: [], locked: false, usedThisPhase: false, counters: 0 });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

type Game = ReturnType<typeof arrange>;

/** Pass (or take the first option) until `want` appears or the walk is over.
 *  Never plays Gift and never blocks on its own. */
function walk(g: Game, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(g.engine);
    if (o.some(want)) return true;
    const dp = g.engine.decision();
    if (!dp) return false;
    const next = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id.startsWith("strike:hand")) ??
      dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    if (dp.options.some((x) => x.id === "end")) return false;
    g.engine.choose(next.id);
  }
  return false;
}
const take = (g: Game, want: (id: string) => boolean): void => {
  if (!walk(g, want)) throw new Error(`not offered: ${ids(g.engine).join(", ")}`);
  g.engine.choose(ids(g.engine).find(want)!);
};
const announce = (g: Game) => take(g, (i) => i.startsWith("play:") && i.includes(":V1") && i.endsWith(":w1"));
const block = (g: Game) => take(g, (i) => i.startsWith("block:"));
const combat = (g: Game) => {
  const cf = g.state.frames.find((f) => f.kind === "combat");
  return cf && cf.kind === "combat" ? cf : null;
};
const unlockPlay = (g: Game) => (i: string) =>
  gift("basic")(i) && g.engine.decision()!.window === "action.afterResolution";
/** Is Gift [val] ever offered during an unblocked equip? */
const offeredAfterSuccess = (g: Game): boolean => {
  announce(g);
  return walk(g, unlockPlay(g));
};

describe("Gift of Bellona [val] — after a successful weapon equip", () => {
  it("printed: offered after a successful weapon equip and unlocks the acting vampire", () => {
    const g = arrange({ val: "basic" });
    expect(offeredAfterSuccess(g)).toBe(true);
    expect(find(g.state, "V1").locked).toBe(true);
    take(g, unlockPlay(g));
    walk(g, () => false);
    expect(find(g.state, "V1").locked).toBe(false);
    expect(has(g.state, "Dagger")).toBe(true);
  });

  it("printed: not offered for a non-weapon equipment (negative space)", () => {
    expect(offeredAfterSuccess(arrange({ val: "basic", card: "Leather Jacket" }))).toBe(false);
  });

  it("printed: not offered without [val] (negative space)", () => {
    expect(offeredAfterSuccess(arrange({ aus: "basic" }))).toBe(false);
  });

  it("printed: not offered when the equip is blocked (only a successful one)", () => {
    const g = arrange({ val: "basic" });
    announce(g);
    block(g);
    expect(walk(g, unlockPlay(g))).toBe(false);
  });

  it("ANK 20170326 (7632.100825): fetching a weapon from another minion counts, even with other equipment", () => {
    for (const [weapon, expected] of [["Dagger", true], ["Leather Jacket", false]] as const) {
      const g = arrange({ val: "basic" });
      const donor = find(g.state, "V1");
      const other: MinionState = { ...structuredClone(donor), id: "V2", name: "V2", attached: [] };
      const tags = (n: string) => testRegistry[n]!.permanentTags ?? [];
      other.attached = [weapon, "Leather Jacket"].map((name, i) => ({
        card: { id: `d${i}`, name }, statics: testRegistry[name]!.permanentStatics ?? {}, tags: tags(name), locked: false, usedThisPhase: false, counters: 0,
      }));
      g.state.seats[0]!.minions.push(other);
      take(g, (i) => i === "equipfrom:V1:d0");
      expect(walk(g, unlockPlay(g))).toBe(expected);
    }
  });
});

describe("Gift of Bellona [aus] — larger hand in the resulting combat", () => {
  const play = (g: Game) => {
    announce(g);
    take(g, gift("basic"));
  };
  it("printed: +1 hand size during the combat of a block, gone afterwards", () => {
    const g = arrange({ aus: "basic" });
    const base = handSizeOf(g.state, "Alice");
    play(g);
    expect(handSizeOf(g.state, "Alice")).toBe(base);
    block(g);
    expect(walk(g, () => combat(g) !== null)).toBe(true);
    expect(handSizeOf(g.state, "Alice")).toBe(base + 1);
    walk(g, () => false);
    expect(handSizeOf(g.state, "Alice")).toBe(base);
  });
  it("printed: not blocked, no bonus (negative space)", () => {
    const g = arrange({ aus: "basic" });
    const base = handSizeOf(g.state, "Alice");
    play(g);
    walk(g, () => false);
    expect(handSizeOf(g.state, "Alice")).toBe(base);
  });
  it("printed: not offered without [aus]; the [aus] play is not offered to a [val]-only vampire during the action", () => {
    const g = arrange({ val: "superior" });
    announce(g);
    expect(walk(g, (i) => gift("basic")(i) && g.engine.decision()!.window === "action.effects")).toBe(false);
    expect(has(g.state, "Dagger")).toBe(true); // control: the action went through
  });
});

describe("Gift of Bellona [aus] — only a block's combat", () => {
  it("printed: the combat of an unblocked rush gets no bonus (negative space)", () => {
    const g = arrange({ aus: "basic", card: "Bum's Rush" });
    const base = handSizeOf(g.state, "Alice");
    take(g, (i) => i.startsWith("play:Bum's Rush:") && i.includes(":V1"));
    take(g, gift("basic"));
    expect(walk(g, () => combat(g) !== null)).toBe(true);
    expect(handSizeOf(g.state, "Alice")).toBe(base);
  });
});

describe("Gift of Bellona [VAL] — equip on a block", () => {
  const blocked = (o: Parameters<typeof arrange>[0]) => {
    const g = arrange(o);
    announce(g);
    block(g);
    return g;
  };

  it("printed: equips before combat, pays the cost, and the card is not placed in the ash heap", () => {
    const g = blocked({ val: "superior" });
    expect(walk(g, gift("superior"))).toBe(true);
    expect(combat(g)).toBeNull();
    const pool = g.state.seats[0]!.pool;
    take(g, gift("superior"));
    expect(walk(g, () => combat(g) !== null)).toBe(true);
    expect(has(g.state, "Dagger")).toBe(true);
    expect(g.state.seats[0]!.pool).toBe(pool - 1);
    walk(g, () => false);
    expect(inAsh(g.state, "w1")).toBe(false);
    expect(has(g.state, "Dagger")).toBe(true);
  });

  it("control: declined, the card goes to the ash heap and nothing is paid", () => {
    const g = blocked({ val: "superior" });
    expect(walk(g, gift("superior"))).toBe(true);
    const pool = g.state.seats[0]!.pool;
    g.engine.choose("pass");
    walk(g, () => false);
    expect(has(g.state, "Dagger")).toBe(false);
    expect(inAsh(g.state, "w1")).toBe(true);
    expect(g.state.seats[0]!.pool).toBe(pool);
  });

  it("printed: the weapon cannot be used in the first round, and can from the second", () => {
    const g = blocked({ val: "superior" });
    take(g, gift("superior"));
    const seen = new Set<number>();
    let strikeRounds = new Set<number>();
    for (let i = 0; i < 80; i++) {
      const dp = g.engine.decision();
      if (!dp) break;
      if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") {
        strikeRounds.add(combat(g)!.round);
        if (dp.options.some((x) => x.id.includes("w1"))) seen.add(combat(g)!.round);
      }
      const next = dp.options.find((x) => x.id === "press:continue" && combat(g)?.round === 1) ??
        dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "strike:hand") ?? dp.options[0]!;
      if (next.id === "end") break;
      // Force a second round.
      const cf = combat(g);
      if (cf && cf.round === 1) cf.willContinue = true;
      g.engine.choose(next.id);
    }
    expect([...strikeRounds].sort()).toEqual([1, 2]);
    expect([...seen]).toEqual([2]);
  });

  it("printed: not offered to basic [val] (negative space)", () => {
    expect(walk(blocked({ val: "basic" }), gift("superior"))).toBe(false);
  });

  it("printed: not offered for a blocked non-weapon equip (negative space)", () => {
    expect(walk(blocked({ val: "superior", card: "Leather Jacket" }), gift("superior"))).toBe(false);
  });

  it("printed 'pay cost as normal': not offered when the pool cannot pay", () => {
    for (const [pool, offered] of [[2, false], [3, true]] as const) {
      const g = arrange({ val: "superior", card: "Talbot's Chainsaw" });
      announce(g);
      g.state.seats[0]!.pool = pool;
      block(g);
      expect(walk(g, gift("superior"))).toBe(offered);
    }
  });

  it("printed 'from your hand': a blocked equip from another minion does not offer it (negative space)", () => {
    const g = arrange({ val: "superior" });
    const other: MinionState = { ...structuredClone(find(g.state, "V1")), id: "V2", name: "V2" };
    other.attached = [{ card: { id: "d0", name: "Dagger" }, statics: {}, tags: ["weapon", "melee", "equipment"], locked: false, usedThisPhase: false }];
    g.state.seats[0]!.minions.push(other);
    take(g, (i) => i === "equipfrom:V1:d0");
    block(g);
    expect(walk(g, gift("superior"))).toBe(false);
  });

  it("LSJ 20090115-1, ANK 20170309 (G00131): a discount on equip ACTIONS does not reduce this equip", () => {
    const cheap = () => {
      const g = arrange({ val: "superior", card: "Talbot's Chainsaw" });
      find(g.state, "V1").attached.push({
        card: { id: "disc", name: "Discount" },
        statics: { playCostMod: { amount: -1, pays: "bloodOrPool", cardTypes: ["equipment"], actionOnly: true, minions: "bearer" } },
        tags: [], locked: false, usedThisPhase: false,
      });
      return g;
    };
    const action = cheap();
    announce(action);
    walk(action, () => false);
    expect(action.state.seats[0]!.pool).toBe(8); // control: the action costs 2
    const g = cheap();
    announce(g);
    block(g);
    take(g, gift("superior"));
    walk(g, () => combat(g) !== null);
    expect(g.state.seats[0]!.pool).toBe(7);
  });

  it("ANK 20200517-3 (7104.100137): Baseball Bat played normally is not replaced until the action ends", () => {
    const g = blocked({ val: "superior", card: "Baseball Bat" });
    take(g, gift("superior"));
    expect(walk(g, () => combat(g) !== null)).toBe(true);
    expect(has(g.state, "Baseball Bat")).toBe(true);
    // Gift's own replacement has been drawn; the Bat's has not.
    expect(g.state.seats[0]!.hand).toHaveLength(1);
    walk(g, () => false);
    expect(g.state.seats[0]!.hand).toHaveLength(2);
    // Blocked: not a successful action, so the Bat does not unlock (G00131).
    expect(find(g.state, "V1").unlocksAtEndOfTurn ?? false).toBe(false);
  });
});

describe("Dagger — a second Dagger when it is equipped another way (LSJ 20100421)", () => {
  const second = (i: string) => i.startsWith("choice:Dagger:") && i.includes(":second:");
  const daggers = (s: GameState) => find(s, "V1").attached.filter((p) => p.card.name === "Dagger").length;

  it("LSJ 20100421 (7372.100487): asked when equipped by Gift of Bellona", () => {
    const g = arrange({ val: "superior", extra: ["Dagger"] });
    announce(g);
    block(g);
    take(g, gift("superior"));
    take(g, second);
    expect(daggers(g.state)).toBe(2);
  });

  it("not asked for a blocked equip that nothing rescues (negative space)", () => {
    const g = arrange({ extra: ["Dagger"] });
    announce(g);
    block(g);
    expect(walk(g, second)).toBe(false);
  });

  it("LSJ 20100421 (7372.100487): asked for an equip from hand outside an equip action; the second is not a third", () => {
    const g = arrange({ extra: ["Dagger", "Dagger"] });
    g.engine.equipFromHand("Alice", "w1", "V1");
    g.engine.choose(ids(g.engine).find(second)!);
    expect(daggers(g.state)).toBe(2);
    expect(ids(g.engine).some(second)).toBe(false);
  });
});
// 7464-like group rulings on 3.825:
// LSJ 20011204-3: not applicable — multi-discipline requirement is the shared spec reader.
// PIB 20130704: not applicable — same.
// LSJ 20100725: not applicable — no weapon's card requirement counts for this action beyond the equip itself.
// LSJ 20100303: not applicable — same group sentence.
// ANK 20180817: not applicable — same group sentence.
// LSJ 20080815: not applicable — no action is performed, so no once-per-turn action record is written (the equip is not an action).
// LSJ 20090115-1: tested above — is priced outside an action (equipBlockPrice).
// ANK 20170309: tested above with LSJ 20090115-1.
// ANK 20201229: not applicable — the weapon is not played here, no as-played window opens for it.
// ANK 20230824: not applicable — reductions that do not speak of actions reach priceOf as usual.
// RTR 20070707: as above.
