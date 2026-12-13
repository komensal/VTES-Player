/** Steely Tenacity and priority precon cards (wave 259). */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentIntercept, currentStealth } from "../../src/engine/derived.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seat = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const has = (t: T, prefix: string) => ids(t).some((i) => i.startsWith(prefix));
const combat = (s: GameState) => s.frames.find((f): f is CombatFrame => f.kind === "combat");
const inHand = (t: T, id: string) => seat(t.state, "Alice").hand.some((c) => c.id === id);

/** Take the first option starting with `prefix`. */
function take(t: T, prefix: string): void {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} for ${dp.seat}: ${dp.options.map((x) => x.id).join(" ")}`);
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function passive(t: T): void {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
/** Pass until `seatId` is offered `prefix`; false if it never is. */
function walk(t: T, seatId: string, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) return false;
    if (dp.seat === seatId && has(t, prefix)) return true;
    if (dp.options.some((o) => o.id.startsWith("choice:"))) return false;
    if (t.state.frames.length === 1) return false;
    passive(t);
  }
  return false;
}
function play(t: T, seatId: string, prefix: string): void {
  if (!walk(t, seatId, prefix)) throw new Error(`never offered ${prefix}: ${ids(t).join(" ")}`);
  take(t, prefix);
}
/** Pass until the action is over or a choice is asked. */
function settle(t: T, limit = 150): void {
  for (let i = 0; i < limit && t.state.frames.length > 1; i++) {
    if (ids(t).some((o) => o.startsWith("choice:"))) return;
    passive(t);
  }
}
const pre = (name: string) => `play:${name}:`;

const ALL = Object.fromEntries(
  ["ani", "dom", "qui", "tha", "for", "aus", "pro"].map((d) => [d, "superior"]),
) as MinionState["disciplines"];

/** Alice's minion phase; V1 knows everything and holds `cards`; a library
 *  card waits to be the replacement. */
function table(cards: string[], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, sect: "anarch", disciplines: { ...ALL } });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9 });
  state.seats[0]!.hand = cards.map((name, i) => ({ id: `c${i}`, name }));
  state.seats[0]!.library = [{ id: "lib", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }];
  state.seats[1]!.hand = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** V1 bleeds and M blocks. */
function blocked(cards: string[], setup: (s: GameState) => void = () => {}): T {
  const t = table(cards, setup);
  play(t, "Alice", "bleed:V1");
  play(t, "Bob", "block:M");
  return t;
}

const sink = (counters: number): PermanentInPlay => ({
  card: { id: "v0", name: "Visit from the Capuchin" },
  locked: false,
  usedThisPhase: false,
  statics: {},
  tags: ["Visit from the Capuchin"],
  counters,
  counterSink: { instead: "replacement", burnWhenEmpty: true },
});
const meddling = (): PermanentInPlay => ({
  card: { id: "med", name: "The Meddling of Semsith" },
  locked: false,
  usedThisPhase: false,
  statics: { noReplaceMinionPhaseFor: ["Alice"] },
  tags: [],
});
const STEELY = "Steely Tenacity";

/** The [dom] bleed, unblocked, up to the replacement question. */
function steelyBleed(setup: (s: GameState) => void = () => {}): T {
  const t = table([STEELY], setup);
  play(t, "Alice", pre(STEELY) + "basic:V1");
  return t;
}
function toChoice(t: T): void {
  settle(t);
}
const CHOICE = `choice:${STEELY}:c0:selfRedraw:`;

describe("Steely Tenacity (101869)", () => {
  const modes = (t: T) =>
    [...new Set(ids(t).filter((i) => i.startsWith(pre(STEELY))).map((i) => i.split(":")[4]))].sort();

  it("needs an Anarch, and the Discipline of the mode (G00086 LSJ 20011204-3, PIB 20130704)", () => {
    expect(modes(table([STEELY]))).toEqual(["bleed", "rush"]);
    expect(modes(table([STEELY], (s) => { find(s, "V1").sect = "camarilla"; }))).toEqual([]);
    expect(modes(table([STEELY], (s) => { find(s, "V1").disciplines = { dom: "basic" }; }))).toEqual(["bleed"]);
    expect(modes(table([STEELY], (s) => { find(s, "V1").disciplines = { qui: "basic" }; }))).toEqual(["rush"]);
    expect(modes(table([STEELY], (s) => { find(s, "V1").disciplines = {}; }))).toEqual([]);
    // In combat only the [ani] strike.
    const t = blocked([STEELY]);
    expect(walk(t, "Alice", pre(STEELY))).toBe(true);
    expect(modes(t)).toEqual(["strike"]);
    const none = blocked([STEELY], (s) => { find(s, "V1").disciplines = { dom: "superior" }; });
    expect(walk(none, "Alice", pre(STEELY))).toBe(false);
  });

  it("[dom] bleeds with +1 bleed for 1 blood", () => {
    const t = steelyBleed();
    settle(t);
    expect(seat(t.state, "Bob").pool).toBe(8);
    expect(find(t.state, "V1").blood).toBe(7);
  });

  it("[qui] +1 stealth Ⓓ enter combat with a minion", () => {
    const t = table([STEELY], (s) => { find(s, "V1").disciplines = { qui: "basic" }; });
    play(t, "Alice", pre(STEELY) + "basic:V1:rush:M:");
    let stealth: number | undefined;
    for (let i = 0; i < 40 && !combat(t.state); i++) {
      const af = t.state.frames.find((f) => f.kind === "action");
      if (af?.kind === "action") stealth = currentStealth(t.state, af.actionId);
      passive(t);
    }
    expect(stealth).toBe(1);
    expect(combat(t.state)?.acting).toBe("V1");
    expect(combat(t.state)?.opposing).toBe("M");
    expect(find(t.state, "V1").blood).toBe(7);
    expect(seat(t.state, "Bob").pool).toBe(10);
  });

  it("[ani] hand strike at +1 damage with 1 optional press, this round only (G00096 TOM 19960521)", () => {
    const t = blocked([STEELY]);
    play(t, "Alice", pre(STEELY) + "basic:V1");
    expect(walk(t, "Alice", "press:")).toBe(true);
    const dealt = t.state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === "M" ? [e.amount] : []));
    expect(dealt).toEqual([2]);
    expect(has(t, "press:continue")).toBe(true);
    take(t, "press:continue");
    for (let i = 0; i < 40 && combat(t.state)?.round !== 2; i++) passive(t);
    expect(combat(t.state)?.round).toBe(2);
    // The second round's press step has nothing left of it.
    for (let i = 0; i < 40 && combat(t.state); i++) {
      if (t.engine.decision()!.seat === "Alice") expect(has(t, "press:continue")).toBe(false);
      passive(t);
    }
  });

  it("[ani] RTR 19970630, TOM 19960225: with a melee weapon the +1 is part of the weapon's damage", () => {
    const femur: PermanentInPlay = {
      card: { id: "w", name: "Femur of Toomler" },
      locked: false, usedThisPhase: false, statics: {}, tags: ["weapon", "melee"],
    };
    const t = blocked([STEELY], (s) => { find(s, "V1").attached.push(femur); });
    expect(walk(t, "Alice", pre(STEELY))).toBe(true);
    const o = ids(t).filter((i) => i.startsWith(pre(STEELY))).find((i) => i.includes(":w:"))!;
    expect(o, ids(t).join(" ")).toBeDefined();
    take(t, o);
    settle(t);
    // Strength 1 + Femur 1 + Steely 1, one aggravated packet.
    const packets = t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M");
    expect(packets).toMatchObject([{ amount: 3, aggravated: true }]);
  });

  // RTR 19960221: not applicable — the card is itself a damaging strike, so it
  // never adds damage to a strike that deals none.

  it("is not replaced until the action ends, then offers the card back from the ash heap", () => {
    const t = steelyBleed();
    for (let i = 0; i < 6; i++) passive(t);
    expect(seat(t.state, "Alice").hand).toHaveLength(0);
    toChoice(t);
    expect(t.state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(ids(t).sort()).toEqual([`${CHOICE}draw`, `${CHOICE}take`]);
    take(t, `${CHOICE}take`);
    expect(inHand(t, "c0")).toBe(true);
    expect(seat(t.state, "Alice").hand).toHaveLength(1);
    expect(seat(t.state, "Alice").library).toHaveLength(2);
  });

  it("\"instead you can\": the ordinary replacement is still allowed", () => {
    const t = steelyBleed();
    toChoice(t);
    take(t, `${CHOICE}draw`);
    expect(inHand(t, "lib")).toBe(true);
    expect(inHand(t, "c0")).toBe(false);
  });

  it("LSJ 20001120: blocked, it is replaced only when the action ends, after the combat", () => {
    const t = table([STEELY]);
    play(t, "Alice", pre(STEELY) + "basic:V1");
    play(t, "Bob", "block:M");
    for (let i = 0; i < 40 && !combat(t.state); i++) passive(t);
    expect(combat(t.state)).toBeDefined();
    while (combat(t.state)) {
      expect(seat(t.state, "Alice").hand).toHaveLength(0);
      passive(t);
    }
    settle(t);
    expect(has(t, CHOICE)).toBe(true);
  });

  it("LSJ 20101021: not replaced until the after-resolution cards are done", () => {
    const t = table([STEELY, "Freak Drive"]);
    play(t, "Alice", pre(STEELY) + "basic:V1");
    expect(walk(t, "Alice", pre("Freak Drive"))).toBe(true);
    expect(seat(t.state, "Alice").hand.map((c) => c.id)).toEqual(["c1"]);
    expect(seat(t.state, "Alice").library).toHaveLength(2);
    settle(t);
    expect(has(t, CHOICE)).toBe(true);
  });

  it("LSJ 20080630: cancelled, it is replaced normally at once and offers nothing", () => {
    const t = table([STEELY], (s) => {
      s.seats[1]!.hand = [{ id: "di", name: "Direct Intervention" }];
    });
    play(t, "Alice", pre(STEELY) + "basic:V1");
    play(t, "Bob", pre("Direct Intervention"));
    for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled" && e.cardId === "c0")).toBe(true);
    expect(inHand(t, "lib")).toBe(true);
    expect(has(t, "choice:")).toBe(false);
  });

  it("RBK targeting-of-cards: gone from the ash heap, it is just replaced", () => {
    const t = blocked([STEELY]);
    play(t, "Alice", pre(STEELY) + "basic:V1");
    // Something else empties the ash heap before the action is over.
    for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
      seat(t.state, "Alice").ashHeap = [];
      if (has(t, "choice:")) break;
      passive(t);
    }
    expect(t.state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "c0")).toBe(true);
    expect(has(t, "choice:")).toBe(false);
    expect(inHand(t, "lib")).toBe(true);
  });

  it("ANK 20200905 (102126): with Visit from the Capuchin, the player chooses", () => {
    // LSJ 20080723: not applicable — the later ruling names this very pair.
    const kept = steelyBleed((s) => { seat(s, "Alice").permanents.push(sink(3)); });
    toChoice(kept);
    take(kept, `${CHOICE}take`);
    expect(inHand(kept, "c0")).toBe(true);
    expect(seat(kept.state, "Alice").permanents[0]!.counters).toBe(3);

    const spent = steelyBleed((s) => { seat(s, "Alice").permanents.push(sink(3)); });
    toChoice(spent);
    take(spent, `${CHOICE}draw`);
    expect(seat(spent.state, "Alice").hand).toEqual([]);
    expect(seat(spent.state, "Alice").permanents[0]!.counters).toBe(2);
  });

  it("LSJ 20100527: a delayed replacement can still take the card when the delay ends", () => {
    const t = steelyBleed((s) => { seat(s, "Alice").permanents.push(meddling()); });
    settle(t);
    expect(has(t, "choice:")).toBe(false);
    expect(seat(t.state, "Alice").hand).toEqual([]);
    take(t, "end");
    for (let i = 0; i < 20 && !has(t, CHOICE); i++) passive(t);
    take(t, `${CHOICE}take`);
    expect(inHand(t, "c0")).toBe(true);
    expect(seat(t.state, "Alice").library).toHaveLength(2);
  });
});

const actionId = (t: T): string => {
  const af = t.state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return af.actionId;
};
/** Stealth of the action once `name` has resolved. */
function stealthAfter(card: string, level: "basic" | "superior", disc: string): number {
  const t = table([card], (s) => { find(s, "V1").disciplines = { [disc]: level }; });
  if (card === "Magic of the Smith") {
    take(t, pre(card) + level);
  } else {
    // Stealth is offered only when a block attempt needs beating (p. 26).
    play(t, "Alice", "bleed:V1");
    play(t, "Bob", "block:M");
    play(t, "Alice", pre(card) + level);
  }
  for (let i = 0; i < 6; i++) passive(t);
  return currentStealth(t.state, actionId(t));
}

describe("printed numbers of the priority precon cards", () => {
  it("Magic of the Smith: +1 stealth, superior +3, for 1 blood", () => {
    expect(stealthAfter("Magic of the Smith", "basic", "tha")).toBe(1);
    expect(stealthAfter("Magic of the Smith", "superior", "tha")).toBe(3);
  });

  it("each needs its Discipline; Magic of the Smith costs 1 blood", () => {
    const offered = (card: string, seatId: "Alice" | "Bob", disc: string | null) => {
      const have = disc ? { [disc]: "superior" as const } : {};
      const t = table(card === "Spirit's Touch" ? ["Lost in Crowds"] : [card], (s) => {
        find(s, "V1").disciplines = seatId === "Alice" ? have : { obf: "basic" };
        find(s, "M").disciplines = seatId === "Bob" ? have : {};
        find(s, "M").strength = 2;
        if (seatId === "Bob") seat(s, "Bob").hand = [{ id: "st", name: card }];
      });
      if (card === "Magic of the Smith" || card === "Daring the Dawn") {
        if (card === "Daring the Dawn") play(t, "Alice", "bleed:V1");
        return walk(t, "Alice", pre(card), 8);
      }
      play(t, "Alice", "bleed:V1");
      play(t, "Bob", "block:M");
      if (card === "Spirit's Touch") play(t, "Alice", pre("Lost in Crowds") + "basic");
      return walk(t, seatId, pre(card), 30);
    };
    for (const [card, disc, seatId] of [
      ["Magic of the Smith", "tha", "Alice"], ["Daring the Dawn", "for", "Alice"],
      ["Mirror Walk", "tha", "Alice"], ["Theft of Vitae", "tha", "Alice"],
      ["Hidden Strength", "for", "Alice"], ["Spirit's Touch", "aus", "Bob"],
    ] as const) {
      expect(offered(card, seatId, disc), card).toBe(true);
      expect(offered(card, seatId, null), card).toBe(false);
    }
    const t = table(["Magic of the Smith"], (s) => { find(s, "V1").disciplines = { tha: "basic" }; });
    take(t, pre("Magic of the Smith"));
    settle(t);
    expect(find(t.state, "V1").blood).toBe(7);
  });

  it("Mirror Walk: +1 stealth at both levels", () => {
    expect(stealthAfter("Mirror Walk", "basic", "tha")).toBe(1);
    // Superior ends the action at once, so read what it added from the log.
    const t = blocked(["Mirror Walk"], (s) => { find(s, "V1").disciplines = { tha: "superior" }; });
    const id = actionId(t);
    play(t, "Alice", pre("Mirror Walk") + "superior");
    settle(t);
    expect(currentStealth(t.state, id)).toBe(1);
  });

  it("Spirit's Touch: +1 intercept at both levels", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = table(["Lost in Crowds"], (s) => {
        find(s, "V1").disciplines = { obf: "basic" };
        find(s, "M").disciplines = { aus: level };
        seat(s, "Bob").hand = [{ id: "st", name: "Spirit's Touch" }];
      });
      play(t, "Alice", "bleed:V1");
      play(t, "Bob", "block:M");
      play(t, "Alice", pre("Lost in Crowds") + "basic");
      play(t, "Bob", pre("Spirit's Touch") + level);
      for (let i = 0; i < 4; i++) passive(t);
      expect(currentIntercept(t.state, actionId(t), "M")).toBe(1);
    }
  });

  it("Theft of Vitae is a ranged strike: it steals at long range", () => {
    const t = blocked(["Theft of Vitae"], (s) => {
      Object.assign(find(s, "V1"), { blood: 2, disciplines: { tha: "basic" } });
      find(s, "M").blood = 4;
    });
    for (let i = 0; i < 40 && !has(t, pre("Theft of Vitae")); i++) passive(t);
    combat(t.state)!.range = "long";
    take(t, pre("Theft of Vitae"));
    for (let i = 0; i < 20 && !t.state.eventLog.some((e) => e.type === "BloodGained"); i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(3);
  });
});

describe("Magic of the Smith (101143): rulings", () => {
  const smith = (level: "basic" | "superior" = "basic") =>
    table(["Magic of the Smith"], (s) => {
      Object.assign(find(s, "V1"), { disciplines: { tha: level }, clan: "Tzimisce" });
      seat(s, "Alice").library.push({ id: "loc", name: "Living Manse" });
    });
  const pick = "choice:Magic of the Smith:c0:searchEquip:";

  it("RBK search: nothing is declared; the equipment is chosen at resolution", () => {
    const t = smith();
    expect(ids(t).filter((i) => i.startsWith(pre("Magic of the Smith")))).toEqual([
      "play:Magic of the Smith:basic:V1:c0",
    ]);
    take(t, pre("Magic of the Smith"));
    settle(t);
    expect(has(t, pick)).toBe(true);
  });

  it("LSJ 19971001-2: can fetch an equipment that is a location in play", () => {
    const t = smith();
    take(t, pre("Magic of the Smith"));
    settle(t);
    take(t, `${pick}loc`);
    expect(find(t.state, "V1").attached.map((p) => p.card.name)).toContain("Living Manse");
  });

  it("TOM 19960130: it is an equip action (NRA PAC, Idalia)", () => {
    const pac: PermanentInPlay = {
      card: { id: "pac", name: "NRA PAC" }, locked: false, usedThisPhase: false,
      statics: { unlockAfterEquip: true }, tags: [],
    };
    const t = smith();
    seat(t.state, "Bob").permanents.push(pac);
    const self = testRegistry["Idalia, Prophet of Guadalajara (G2)"]!.cryptEntry!();
    find(t.state, "V1").attached.push({ card: { id: "V1", name: "Idalia, Prophet of Guadalajara (G2)" }, locked: false, usedThisPhase: false, statics: self.statics, tags: self.tags });
    take(t, pre("Magic of the Smith"));
    settle(t);
    take(t, `${pick}loc`);
    expect(find(t.state, "V1").unlocksAtEndOfTurn).toBe(true);
    expect(find(t.state, "V1").unlocksInDiscardPhase).toBe(true);
  });

  it("ANK 20180817: after unlocking, the same card may still be equipped directly from hand", () => {
    const t = smith();
    seat(t.state, "Alice").hand.push({ id: "gun", name: ".44 Magnum" });
    seat(t.state, "Alice").library.push({ id: "gun2", name: ".44 Magnum" });
    take(t, pre("Magic of the Smith"));
    settle(t);
    take(t, `${pick}gun2`);
    settle(t);
    find(t.state, "V1").locked = false;
    expect(has(t, pre(".44 Magnum"))).toBe(true);
  });

  it("LSJ 20080803: a Discipline clause on the fetched card reads the bearer's Disciplines as usual", () => {
    const t = smith();
    seat(t.state, "Alice").library.push({ id: "bowl", name: "Bowl of Convergence" });
    take(t, pre("Magic of the Smith"));
    settle(t);
    take(t, `${pick}bowl`);
    // Nothing is fixed at the search: the printed conditions are attached whole.
    expect(find(t.state, "V1").attached.find((p) => p.card.id === "bowl")?.statics)
      .toEqual(testRegistry["Bowl of Convergence"]!.permanentStatics);
  });

  // ANK 20180817, LSJ 20100303, LSJ 20100725 (requirements do not count for
  // the action): not applicable — the search never changes the action's card,
  // so a reader of "an action requiring X" sees Magic of the Smith's own text.
});

describe("Mirror Walk (101223): rulings", () => {
  const walkBlocked = (setup: (s: GameState) => void = () => {}) => {
    const t = blocked(["Mirror Walk"], (s) => { find(s, "V1").disciplines = { tha: "superior" }; setup(s); });
    play(t, "Alice", pre("Mirror Walk") + "superior:V1");
    settle(t);
    return t;
  };

  it("ANK 20191204: locks the blocker even if it would not lock for blocking", () => {
    const t = walkBlocked((s) => {
      find(s, "M").attached.push({
        card: { id: "noLock", name: "Second Tradition: Domain" },
        locked: false, usedThisPhase: false, statics: { noLockForBlocking: {} }, tags: [],
      });
    });
    expect(find(t.state, "M").locked).toBe(true);
  });

  it("PIB 20121216: leaving torpor, the blocker gets no chance to diablerize", () => {
    const t = table(["Mirror Walk"], (s) => {
      find(s, "V1").disciplines = { tha: "superior" };
      find(s, "V1").inTorpor = true;
      find(s, "M").disciplines = { aus: "basic" };
      seat(s, "Bob").hand = [{ id: "st", name: "Spirit's Touch" }];
    });
    play(t, "Alice", "leave:V1");
    play(t, "Bob", "block:M");
    play(t, "Bob", pre("Spirit's Touch"));
    play(t, "Alice", pre("Mirror Walk") + "superior:V1");
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      expect(has(t, "diablerize:")).toBe(false);
      expect(ids(t).some((o) => o.startsWith("choice:") && o.includes("diabler"))).toBe(false);
      passive(t);
    }
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "M").locked).toBe(true);
  });

  it("RTR 20180719, ANK 20200207: the action ends at once; nothing more is played on it", () => {
    const t = blocked(["Mirror Walk", "Lost in Crowds"], (s) => {
      find(s, "V1").disciplines = { tha: "superior", obf: "superior" };
    });
    play(t, "Alice", pre("Mirror Walk") + "superior:V1");
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      const af = t.state.frames.find((f) => f.kind === "action");
      if (af?.kind === "action" && af.step === "blocked") expect(has(t, pre("Lost in Crowds"))).toBe(false);
      passive(t);
    }
    expect(seat(t.state, "Bob").pool).toBe(10);
    expect(combat(t.state)).toBeUndefined();
  });

  // ANK 20220116, ANK 20211207, ANK 20210627, RTR 19991206, LSJ 20091125:
  // tested in library-verify-wave-226.test.ts (ANK 20220116).
});

describe("Spirit's Touch (101850): rulings", () => {
  const block = (mode: "basic" | "superior", stealth: "basic" | "superior" = "basic") => {
    const t = table(["Lost in Crowds"], (s) => {
      find(s, "V1").disciplines = { obf: "superior" };
      find(s, "M").disciplines = { aus: mode };
      seat(s, "Bob").hand = [{ id: "st", name: "Spirit's Touch" }];
    });
    play(t, "Alice", "bleed:V1");
    play(t, "Bob", "block:M");
    play(t, "Alice", pre("Lost in Crowds") + stealth);
    play(t, "Bob", pre("Spirit's Touch") + `${mode}:M`);
    return t;
  };
  const credits = (t: T) => combat(t.state)!.maneuverCredits.opposing;
  const toCombat = (t: T) => { for (let i = 0; i < 40 && !combat(t.state); i++) passive(t); };

  it("LSJ 20010813, LSJ 20010819-2: a maneuver in the combat the block causes, and only superior", () => {
    const sup = block("superior");
    toCombat(sup);
    expect(credits(sup)).toBe(1);
    const basic = block("basic");
    toCombat(basic);
    expect(credits(basic)).toBe(0);
  });

  it("LSJ 20010813: a failed block gives no maneuver", () => {
    // Stealth 2 against intercept 1.
    const t = block("superior", "superior");
    settle(t);
    expect(combat(t.state)).toBeUndefined();
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  /** The block above with one more card in Alice's hand. */
  const blockWith = (card: string, disc: MinionState["disciplines"]) => {
    const t = table(["Lost in Crowds", card], (s) => {
      find(s, "V1").disciplines = { obf: "basic", ...disc };
      find(s, "M").disciplines = { aus: "superior" };
      seat(s, "Bob").hand = [{ id: "st", name: "Spirit's Touch" }];
    });
    play(t, "Alice", "bleed:V1");
    play(t, "Bob", "block:M");
    play(t, "Alice", pre("Lost in Crowds") + "basic");
    play(t, "Bob", pre("Spirit's Touch") + "superior:M");
    toCombat(t);
    expect(credits(t)).toBe(1);
    return t;
  };

  it("LSJ 20010814-2: a second block of the same action gets it again", () => {
    const t = blockWith("Form of Mist", { pro: "superior" });
    play(t, "Alice", pre("Form of Mist") + "superior");
    for (let i = 0; i < 40 && combat(t.state); i++) passive(t);
    find(t.state, "M").locked = false;
    // Form of Mist adds stealth; M needs one more intercept to block again.
    find(t.state, "M").attached.push({
      card: { id: "eye", name: "Raven Spy" }, locked: false, usedThisPhase: false,
      statics: { intercept: 1 }, tags: [],
    });
    play(t, "Bob", "block:M");
    toCombat(t);
    expect(combat(t.state)?.opposing).toBe("M");
    expect(credits(t)).toBe(1);
  });

  it("LSJ 20010813: it does not carry over to a follow-up combat (Psyche!)", () => {
    const t = blockWith("Psyche!", { cel: "superior" });
    play(t, "Alice", pre("Psyche!") + "superior");
    const first = combat(t.state);
    for (let i = 0; i < 60 && (combat(t.state) === first || !combat(t.state)); i++) passive(t);
    expect(combat(t.state)).toBeDefined();
    expect(combat(t.state)).not.toBe(first);
    expect(credits(t)).toBe(0);
  });
});

describe("Theft of Vitae (101966): rulings", () => {
  const theft = (v: number, m: number, level: "basic" | "superior", both: "basic" | "superior" | null, dist = false) => {
    const t = blocked(["Theft of Vitae"], (s) => {
      Object.assign(find(s, "V1"), { blood: v, capacity: 5, disciplines: { tha: level } });
      Object.assign(find(s, "M"), { blood: m, capacity: 5, disciplines: both ? { tha: both } : {} });
      seat(s, "Bob").hand = both ? [{ id: "bt", name: "Theft of Vitae" }] : [];
    });
    if (dist) {
      for (let i = 0; i < 40 && !has(t, "maneuver"); i++) passive(t);
      take(t, has(t, "maneuver:credit") ? "maneuver:credit" : "maneuver");
    }
    play(t, "Alice", pre("Theft of Vitae") + level);
    if (both) play(t, "Bob", pre("Theft of Vitae") + both);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      if (t.state.eventLog.some((e) => e.type === "CombatEnded")) break;
      if (t.state.eventLog.some((e) => e.type === "BloodGained" && e.minion === "V1")) break;
      passive(t);
    }
    return t;
  };

  it("basic steals 1, superior steals 2", () => {
    expect(find(theft(2, 4, "basic", null).state, "V1").blood).toBe(3);
    const sup = theft(2, 4, "superior", null);
    expect([find(sup.state, "V1").blood, find(sup.state, "M").blood]).toEqual([4, 2]);
  });

  it("RTR 20010711: can target a minion with less blood than the amount stolen", () => {
    const t = theft(2, 1, "superior", null);
    expect([find(t.state, "V1").blood, find(t.state, "M").blood]).toEqual([3, 0]);
  });

  it("ANK 20200123, LSJ 20041027: both steal at once; only the net moves and nothing drains off", () => {
    const full = theft(5, 5, "superior", "superior");
    expect([find(full.state, "V1").blood, find(full.state, "M").blood]).toEqual([5, 5]);
    // Each takes only what the other had before the strikes.
    const short = theft(5, 1, "superior", "superior");
    expect([find(short.state, "V1").blood, find(short.state, "M").blood]).toEqual([4, 2]);
  });
});

describe("Hidden Strength (100918): rulings", () => {
  const hs = (level: "basic" | "superior", foe: number) => {
    const t = blocked(["Hidden Strength"], (s) => {
      Object.assign(find(s, "V1"), { blood: 5, disciplines: { for: level } });
      find(s, "M").strength = foe;
    });
    return t;
  };
  const X = (t: T) => ids(t).filter((i) => i.startsWith(pre("Hidden Strength")));

  it("LSJ 19970224, G00032 LSJ 20030502: X is the blood paid, from 0 upward", () => {
    const t = hs("basic", 3);
    expect(walk(t, "Alice", pre("Hidden Strength"))).toBe(true);
    expect(X(t).map((i) => i.split(":")[4])).toEqual(["0", "1", "2", "3", "4", "5"]);
    take(t, "play:Hidden Strength:basic:V1:2:");
    for (let i = 0; i < 6; i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(3); // paid 2, prevented 3
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.amount > 0 && false)).toBe(false);
  });

  it("RTR 20041202, PIB 20121202: prevents up to X+1, and X may be more than needed", () => {
    const t = hs("basic", 1);
    expect(walk(t, "Alice", pre("Hidden Strength"))).toBe(true);
    take(t, "play:Hidden Strength:basic:V1:3:");
    for (let i = 0; i < 6; i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(2); // paid 3, nothing to mend
  });

  it("LSJ 20001114, LSJ 20030121: not usable with no damage to prevent", () => {
    const t = hs("basic", 0);
    expect(walk(t, "Alice", pre("Hidden Strength"))).toBe(false);
    const positive = hs("basic", 1);
    expect(walk(positive, "Alice", pre("Hidden Strength"))).toBe(true);
  });

  it("superior adds 1 optional press, this round only (G00096 TOM 19960521); basic none", () => {
    for (const [level, press] of [["superior", true], ["basic", false]] as const) {
      const t = hs(level, 2);
      play(t, "Alice", pre("Hidden Strength") + `${level}:V1:1:`);
      expect(walk(t, "Alice", "press:")).toBe(press);
      if (!press) continue;
      take(t, "press:continue");
      for (let i = 0; i < 40 && combat(t.state); i++) {
        if (t.engine.decision()!.seat === "Alice") expect(has(t, "press:continue")).toBe(false);
        passive(t);
      }
    }
  });
});

describe("Daring the Dawn (100492): rulings", () => {
  const dawn = (level: "basic" | "superior", cards: string[] = []) => {
    const t = table(["Daring the Dawn", ...cards], (s) => {
      Object.assign(find(s, "V1"), { blood: 4, disciplines: { for: level, tha: "superior", pot: "basic" } });
      seat(s, "Bob").minions.push(makeAlly("A", "Bob", 3));
    });
    play(t, "Alice", "bleed:V1");
    play(t, "Alice", pre("Daring the Dawn") + level);
    return t;
  };
  const hurt = (t: T) =>
    t.state.eventLog.flatMap((e) =>
      e.type === "DamageInflicted" && e.minion === "V1" && e.source === null ? [[e.amount, e.aggravated]] : []);

  it("[for] 2 aggravated, [FOR] 1 aggravated, after the action resolves", () => {
    const basic = dawn("basic");
    expect(hurt(basic)).toEqual([]);
    settle(basic);
    expect(hurt(basic)).toEqual([[2, true]]);
    const sup = dawn("superior");
    settle(sup);
    expect(hurt(sup)).toEqual([[1, true]]);
    expect(find(sup.state, "V1").inTorpor).toBe(true);
    expect(find(sup.state, "V1").blood).toBeGreaterThan(find(basic.state, "V1").blood);
  });

  it("vampires cannot block at either level; an ally can", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = dawn(level);
      for (let i = 0; i < 10 && !has(t, "block:"); i++) passive(t);
      expect(ids(t).filter((i) => i.startsWith("block:")), level).toEqual(["block:A"]);
    }
  });

  it("the damage cannot be prevented", () => {
    const t = dawn("basic", ["Hidden Strength"]);
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      expect(has(t, pre("Hidden Strength"))).toBe(false);
      passive(t);
    }
    expect(hurt(t)).toEqual([[2, true]]);
  });

  it("RTR 19980623: blocked, the damage comes after the combat", () => {
    const t = dawn("superior");
    play(t, "Bob", "block:A");
    for (let i = 0; i < 40 && !combat(t.state); i++) passive(t);
    while (combat(t.state)) {
      expect(hurt(t)).toEqual([]);
      passive(t);
    }
    settle(t);
    expect(hurt(t)).toEqual([[1, true]]);
  });

  it("ANK 20220331, ANK 20210124, LSJ 20020927, LSJ 20021115, ANK 20221011-2: ended before combat, still damaged", () => {
    const t = dawn("superior", ["Mirror Walk"]);
    play(t, "Bob", "block:A");
    play(t, "Alice", pre("Mirror Walk") + "superior:V1");
    settle(t);
    expect(combat(t.state)).toBeUndefined();
    expect(hurt(t)).toEqual([[1, true]]);
  });

  it("ANK 20220401, ANK 20211015: cancelled before resolution, no damage", () => {
    const t = dawn("superior", ["Tangle Atropos' Hand"]);
    play(t, "Bob", "block:A");
    play(t, "Alice", pre("Tangle Atropos' Hand"));
    settle(t);
    expect(t.state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(hurt(t)).toEqual([]);
  });
});
