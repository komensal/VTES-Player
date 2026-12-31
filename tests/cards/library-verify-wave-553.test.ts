/**
 * Wave 553 — TWDA tier-0 cards: The Capuchin, The Dracon, Baba Yaga, and the
 * open rulings of Heidelberg Castle, The Kiss of Ra, Nightmares upon
 * Nightmares, Anathema and Maabara. Official text: data/vtes-raw.json.
 *
 * Rulings without a test of their own:
 * // RTR 19960221 (Dracon): the bonus is added only to a strike that deals
 * // damage (`amount > 0` at the damage chokepoint).
 * // RTR 19970630, TOM 19960225 (Dracon): the bonus is added into the same
 * // damage packet, so it inherits its properties.
 * // ANK 20180719-4 (Baba Yaga): "once each turn" is each player's turn — the
 * // latch is cleared at every TurnBegan.
 * // RTR 20180719, ANK 20200207 (Kiss of Ra): the action ends at once —
 * // tests/cards/library-verify-wave-10.test.ts.
 * // ANK 20211112 (Anathema): same sentence as LSJ 20021122-2, asserted here.
 * // ANK 20210608 (Heidelberg, 7694): not implemented — queued in hard-cases.md.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { redactFor } from "../../src/engine/agent.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { handSizeOf, playCostFor } from "../../src/engine/derived.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const alive = (t: T, id: string) => t.state.seats.some((s) => s.minions.some((m) => m.id === id));
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => {
  for (let i = 0; i < 160 && t.state.frames.length > 1; i++) passive(t);
};
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function withAbility(m: MinionState, name: string): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
  return m;
}
const card = (id: string, name: string, controller: string) => {
  const h = testRegistry[name]!;
  return {
    card: { id, name }, controller, owner: controller, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  };
};

function game(tweak: (s: GameState) => void = () => {}, phase = "minion"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, phase === "unlock"
    ? { phase, unlockDone: false, unlockAbilitiesDone: false, edgeDone: true }
    : { phase, unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const hand = (s: GameState, id: string, name: string) => s.seats[0]!.hand.push({ id, name });
const burn = (t: T, id: string) => (t.engine as unknown as { burnMinion(m: string): void }).burnMinion(id);

/** Alice's V1 bleeds, Bob's W blocks. */
const fight = (t: T) => {
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
};

// ---------------------------------------------------------------------------
describe("The Capuchin (200242)", () => {
  const capuchin = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => { withAbility(find(s, "V1"), "The Capuchin (G5)"); tweak(s); });

  it("printed text", () => {
    expect(text(200242)).toBe(
      "Independent: If The Capuchin is burned, move him to his owner's uncontrolled region and you get +3 transfers at the start of your next influence phase. +1 bleed. +2 hand size. +1 intercept.");
  });
  it("+1 bleed, +1 intercept, +2 hand size (also from torpor)", () => {
    const t = capuchin();
    const plain = game();
    expect(handSizeOf(t.state, "Alice")).toBe(handSizeOf(plain.state, "Alice") + 2);
    expect(find(t.state, "V1").attached[0]!.statics.bleed).toBe(1);
    expect(find(t.state, "V1").attached[0]!.statics.intercept).toBe(1);
    find(t.state, "V1").inTorpor = true;
    expect(handSizeOf(t.state, "Alice")).toBe(handSizeOf(plain.state, "Alice") + 2);
  });
  it("ANK 20200417 (8742): burned, he loses his cards and blood and is a new vampire in the uncontrolled region", () => {
    const t = capuchin((s) => {
      find(s, "V1").attached.push(card("g", ".44 Magnum", "Alice"));
      s.seats[1]!.permanents.push({ card: { id: "rk", name: "Barrens, The" }, controller: "Bob", owner: "Bob",
        locked: false, usedThisPhase: false, statics: {}, tags: ["location"], chosen: "V1" });
    });
    t.engine.decision();
    burn(t, "V1");
    const alice = t.state.seats[0]!;
    expect(alive(t, "V1")).toBe(false);
    expect(alice.uncontrolled.map((u) => u.card.id)).toContain("V1");
    const u = alice.uncontrolled.find((x) => x.card.id === "V1")!;
    expect(u.card.blood).toBe(0);
    expect(u.counters).toBe(0);
    expect(u.card.attached.map((p) => p.card.id)).toEqual(["V1"]);
    expect((alice.ashHeap ?? []).some((c) => c.id === "V1")).toBe(false);
    expect((alice.ashHeap ?? []).some((c) => c.id === "g")).toBe(true);
    expect(t.state.seats[1]!.permanents[0]!.chosen).toBeUndefined();
  });
  it("another burned vampire stays in the ash heap and earns no transfers", () => {
    const t = game();
    t.engine.decision();
    burn(t, "V1");
    expect((t.state.seats[0]!.ashHeap ?? []).some((c) => c.id === "V1")).toBe(true);
    expect(t.state.seats[0]!.uncontrolled).toHaveLength(0);
    expect(t.state.seats[0]!.nextInfluenceTransfers ?? 0).toBe(0);
  });
  it("+3 transfers at the start of the next influence phase, once", () => {
    const t = capuchin();
    const plain = game();
    for (const g of [t, plain]) {
      g.engine.decision();
      burn(g, "V1");
      for (let i = 0; i < 20 && (g.state.frames[0] as { phase: string }).phase !== "influence"; i++) passive(g);
      g.engine.decision();
    }
    const left = (g: T) => (g.state.frames[0] as { transfersLeft: number }).transfersLeft;
    expect(left(t)).toBe(left(plain) + 3);
    expect(t.state.seats[0]!.nextInfluenceTransfers).toBeUndefined();
  });
  it("ANK 20200417 (8743): stolen, he goes to his owner's uncontrolled region and his controller gets the transfers", () => {
    const t = capuchin((s) => { find(s, "V1").owner = "Bob"; });
    t.engine.decision();
    burn(t, "V1");
    expect(t.state.seats[1]!.uncontrolled.map((u) => u.card.id)).toContain("V1");
    expect(t.state.seats[0]!.uncontrolled).toHaveLength(0);
    expect(t.state.seats[0]!.nextInfluenceTransfers).toBe(3);
    expect(t.state.seats[1]!.nextInfluenceTransfers ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("The Dracon (200385)", () => {
  const dracon = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => { withAbility(find(s, "V1"), "The Dracon (G5)"); tweak(s); });

  it("printed text", () => {
    expect(text(200385)).toBe(
      "Independent: Cards requiring Vicissitude [vic] cost The Dracon -1 blood. He inflicts +1 damage or steals 1 additional blood or life with ranged strikes (even at close range). Flight [FLIGHT]. +1 bleed. +2 strength.");
  });
  it("cards requiring [vic] cost him 1 blood less; other cards and other vampires do not", () => {
    const t = dracon();
    const price = (requires: string[], m: MinionState) => playCostFor(t.state,
      { name: "X", bloodCost: 2, poolCost: 0, types: ["combat"], requires, requiresClans: [], tags: [] } as never,
      m, null, null).blood;
    expect(price(["vic"], find(t.state, "V1"))).toBe(1);
    expect(price(["tha"], find(t.state, "V1"))).toBe(2);
    expect(price(["vic"], find(t.state, "W"))).toBe(2);
  });
  const armed = (s: GameState) => { find(s, "V1").attached.push(card("g", ".44 Magnum", "Alice")); };
  const shoot = (t: T) => {
    fight(t);
    take(t, (o) => o.endsWith(":g:strike"));
    settle(t);
  };
  const dealt = (t: T) => t.state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === "W" ? [e.amount] : []));
  it("+1 damage with a ranged strike, even at close range", () => {
    const t = dracon(armed);
    shoot(t);
    const plain = game(armed);
    shoot(plain);
    expect(dealt(t)[0]).toBe(dealt(plain)[0]! + 1);
  });
  it("no bonus with a hand strike", () => {
    const t = dracon();
    fight(t);
    settle(t);
    // Strength 1 + 2.
    expect(dealt(t)).toEqual([3]);
  });
  const theft = (make: (s: GameState) => void) => (s: GameState) => {
    make(s);
    find(s, "V1").disciplines = { tha: "basic" };
    hand(s, "tv", "Theft of Vitae");
  };
  const stolen = (t: T) => {
    fight(t);
    take(t, (o) => o.startsWith("play:Theft of Vitae"));
    for (let i = 0; i < 40 && find(t.state, "W").blood === 6; i++) passive(t);
    return 6 - find(t.state, "W").blood;
  };
  it("steals 1 additional blood with a ranged strike", () => {
    expect(stolen(game(theft((s) => withAbility(find(s, "V1"), "The Dracon (G5)"))))).toBe(2);
    expect(stolen(game(theft(() => {})))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe("Baba Yaga, the Iron Hag (200157)", () => {
  const baba = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      withAbility(find(s, "V1"), "Baba Yaga, the Iron Hag (G5)").disciplines = { ani: "basic" };
      tweak(s);
    });
  const aggro = (o: string) => o.startsWith("ability:Baba Yaga") && o.endsWith(":aggravated");
  const unlockChoice = (o: string) => o.endsWith(":recruitUnlock:unlock");

  it("printed text", () => {
    expect(text(200157)).toBe(
      "Independent: Once each turn, Baba Yaga can unlock when she successfully recruits an ally or employs a retainer. Once each round, she can burn 1 blood to make the damage from her hand strikes aggravated that round. +1 strength. +1 bleed.");
  });
  it("+1 strength, +1 bleed", () => {
    const e = find(baba().state, "V1").attached[0]!.statics;
    expect([e.strength, e.bleed]).toEqual([1, 1]);
  });
  it("RTR 19960112: burns 1 blood to make her hand strikes aggravated, once in the round", () => {
    const t = baba();
    fight(t);
    take(t, aggro);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(ids(t).some(aggro)).toBe(false);
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.aggravated)).toBe(true);
  });
  it("not offered with no blood to burn", () => {
    const t = baba();
    fight(t);
    find(t.state, "V1").blood = 0;
    expect(everOffered(t, aggro)).toBe(false);
  });
  const employ = (t: T) => take(t, (o) => o.startsWith("play:Raven Spy:basic:V1"));
  const interceptor = (s: GameState) => {
    find(s, "W").attached.push({ card: { id: "eye", name: "Eye" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: { intercept: 2 }, tags: [] });
  };
  const ravens = (n: number) => (s: GameState) => {
    for (let i = 0; i < n; i++) hand(s, `r${i}`, "Raven Spy");
  };
  it("unlocks after successfully employing a retainer, once each turn", () => {
    const t = baba((s) => { ravens(1)(s); hand(s, "us", "Underbridge Stray"); });
    employ(t);
    take(t, unlockChoice);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(t.state.frames.filter((f) => f.kind === "choice")).toEqual([]);
    settle(t);
    // A different action the same turn: the unlock is used up.
    take(t, (o) => o.startsWith("play:Underbridge Stray"));
    expect(t.state.eventLog.filter((e) => e.type === "TurnBegan").length).toBe(0);
    expect(everOffered(t, unlockChoice)).toBe(false);
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("may decline and stays locked", () => {
    const t = baba(ravens(1));
    employ(t);
    take(t, (o) => o.endsWith(":recruitUnlock:decline"));
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("a blocked employ action gives no unlock", () => {
    const t = baba((s) => { ravens(1)(s); interceptor(s); });
    employ(t);
    take(t, (o) => o === "block:W");
    expect(everOffered(t, unlockChoice)).toBe(false);
  });
  it("another vampire does not unlock", () => {
    const t = game((s) => { find(s, "V1").disciplines = { ani: "basic" }; ravens(1)(s); });
    employ(t);
    expect(everOffered(t, unlockChoice)).toBe(false);
  });
  it("unlocks after successfully recruiting an ally", () => {
    const t = baba((s) => hand(s, "us", "Underbridge Stray"));
    take(t, (o) => o.startsWith("play:Underbridge Stray"));
    take(t, unlockChoice);
    expect(find(t.state, "V1").locked).toBe(false);
  });
  it("PIB 20150105-2: also when the retainer arrives in a non-normal way (Pack Alpha)", () => {
    const t = baba((s) => { ravens(1)(s); find(s, "V1").locked = true; });
    t.engine.decision();
    t.engine.playCardFromHand({ cardId: "r0", seat: "Alice", minion: "V1", mode: "basic" });
    expect(ids(t).some(unlockChoice)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Heidelberg Castle, Germany (100908)", () => {
  const castle = "ability:Heidelberg Castle, Germany";
  const offered = (o: string) => o.startsWith(castle);
  const keep = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      s.seats[0]!.permanents.push(card("hc", "Heidelberg Castle, Germany", "Alice"));
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1, capacity: 4 }));
      tweak(s);
    });
  it("LSJ 20010110, ANK 20171124: not usable while an action is in progress, usable between actions", () => {
    const t = keep();
    expect(ids(t).some(offered)).toBe(true);
    take(t, (o) => o === "bleed:V1");
    expect(everOffered(t, offered)).toBe(false);
    expect(ids(t).some(offered)).toBe(true);
  });
  it("LSJ 20090722-2: not usable between a diablerie and its blood hunt", () => {
    const t = keep((s) => { Object.assign(find(s, "W"), { inTorpor: true, capacity: 8, blood: 2 }); });
    take(t, (o) => o.startsWith("diablerize:V1:W"));
    expect(t.state.frames.some((f) => f.kind === "referendum")).toBe(false);
    let sawHunt = false;
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
      sawHunt ||= t.state.frames.some((f) => f.kind === "referendum" && f.variant === "bloodHunt");
      expect(ids(t).some(offered)).toBe(false);
      passive(t);
    }
    expect(sawHunt).toBe(true);
  });
  it("LSJ 19980831: cannot move equipment onto a minion that may not have it", () => {
    const t = keep((s) => {
      find(s, "V1").attached.push(card("g", ".44 Magnum", "Alice"));
      s.seats[0]!.minions.push(withAbility(makeMinion("E", "Alice", { capacity: 11, blood: 3 }), "Enkidu, The Noah (G4)"));
    });
    take(t, offered);
    expect(ids(t).some((o) => o.endsWith(":card:g:V2"))).toBe(true);
    expect(ids(t).some((o) => o.endsWith(":card:g:E"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("The Kiss of Ra (101062)", () => {
  const kiss = (o: string) => o.startsWith("play:The Kiss of Ra");
  const ra = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      find(s, "V1").disciplines = { for: "basic" };
      hand(s, "k", "The Kiss of Ra");
      tweak(s);
    });
  const cancel = (t: T) => {
    fight(t);
    take(t, kiss);
    settle(t);
  };
  it("RBK leave-torpor, LSJ 19970325: from torpor, the blocker gets no diablerie", () => {
    const t = ra((s) => { find(s, "V1").inTorpor = true; });
    take(t, (o) => o.startsWith("leave:") && o.includes("V1"));
    take(t, (o) => o === "block:W");
    take(t, kiss);
    expect(everOffered(t, (o) => o.startsWith("diablerize"))).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(false);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("ANK 20211015: the same vampire can take the same action again", () => {
    const t = ra();
    cancel(t);
    find(t.state, "V1").locked = false;
    expect(ids(t)).toContain("bleed:V1");
    // Control: a bleed that was not canceled cannot be repeated.
    const plain = game();
    take(plain, (o) => o === "bleed:V1");
    settle(plain);
    find(plain.state, "V1").locked = false;
    expect(ids(plain)).not.toContain("bleed:V1");
  });
  it("LSJ 20070709: not after it was blocked and then continued", () => {
    const t = ra();
    fight(t);
    const actionId = t.state.eventLog.flatMap((e) => (e.type === "ActionAnnounced" ? [e.actionId] : []))[0]!;
    t.state.eventLog.push({ type: "ActionContinued", actionId, acting: "V1" });
    take(t, kiss);
    settle(t);
    find(t.state, "V1").locked = false;
    expect(ids(t)).not.toContain("bleed:V1");
  });
  it("ANK 20210124: the action was still taken (a banked Veil stealth is used up)", () => {
    const t = ra((s) => { s.seats[0]!.stealthCharges = 1; });
    cancel(t);
    expect(t.state.seats[0]!.stealthCharges).toBe(0);
    expect(find(t.state, "V1").attemptedActionThisTurn).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("Nightmares upon Nightmares (101285)", () => {
  const lock = "choice:Nightmares upon Nightmares:nn:nightmare:lock";
  const nightmare = (tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      s.seats[0]!.permanents.push(card("nn", "Nightmares upon Nightmares", "Alice"));
      find(s, "V1").capacity = 1;
      tweak(s);
    }, "unlock");
  const asked = (t: T) => {
    const out: string[] = [];
    for (let i = 0; i < 30 && (t.state.frames[0] as { phase: string }).phase === "unlock"; i++) {
      t.engine.decision();
      const top = t.state.frames.at(-1)!;
      if (top.kind === "choice" && top.key === "nightmare") {
        out.push(top.params!["minions"]!.split(",")[0]!);
        runTrace(t.engine, [["Alice", lock]]);
      } else passive(t);
    }
    return out;
  };
  it("ANK 20210322-2: a locked minion can be 'locked' instead of discarding", () => {
    const t = nightmare((s) => {
      Object.assign(find(s, "V1"), { locked: true, infernal: true });
      hand(s, "h", "Sermon of Caine");
    });
    expect(until(t, (o) => o === lock, 10)).toBe(lock);
    runTrace(t.engine, [["Alice", lock]]);
    expect(t.state.seats[0]!.hand.map((c) => c.id)).toEqual(["h"]);
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("LSJ 20040415: mortal allies and vampires above the Gehenna count ignore it", () => {
    const t = nightmare((s) => {
      s.seats[0]!.permanents.push({ ...card("fc", "The Fourth Cycle", "Alice"), tags: ["event", "gehenna"] });
      find(s, "V1").capacity = 3; // two Gehenna events in play
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 2 }));
      const ally = (id: string, mortal: boolean) => {
        const a = makeMinion(id, "Alice", { kind: "ally", name: "War Ghoul", clan: null, sect: null });
        if (mortal) a.attached.push({ card: { id, name: "Mortal" }, controller: "Alice", owner: "Alice",
          locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"] });
        return a;
      };
      s.seats[0]!.minions.push(ally("MA", true), ally("GA", false));
    });
    expect(asked(t).sort()).toEqual(["GA", "V2"]);
  });
  it("ANK 20250121: only once each unlock phase; a later arrival is unaffected", () => {
    const t = nightmare();
    expect(until(t, (o) => o === lock, 10)).toBe(lock);
    t.state.seats[0]!.minions.push(makeMinion("LATE", "Alice", { capacity: 1 }));
    expect(asked(t)).toEqual(["V1"]);
    expect(find(t.state, "LATE").locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("Anathema (100060)", () => {
  const mark = (s: GameState, id: string, controller = "Bob") =>
    find(s, "W").attached.push({
      card: { id, name: "Anathema" }, controller, owner: "Alice", locked: false, usedThisPhase: false,
      statics: { anathema: true }, tags: [],
    });
  const marked = (tweak: (s: GameState) => void = () => {}) => game((s) => { mark(s, "an"); tweak(s); });
  const gained = (t: T) => t.state.eventLog.flatMap((e) => (e.type === "PoolGained" ? [e.amount] : []));
  const theft = (s: GameState) => {
    find(s, "V1").disciplines = { tha: "basic" };
    hand(s, "tv", "Theft of Vitae");
  };
  const steal = (t: T) => {
    fight(t);
    take(t, (o) => o.startsWith("play:Theft of Vitae"));
    settle(t);
  };
  it("RTR 19980623 (7042): blood stolen to 0 in combat burns the vampire, pool to the opposing controller", () => {
    const t = marked((s) => { theft(s); find(s, "W").blood = 1; });
    const pool = t.state.seats[0]!.pool;
    steal(t);
    expect(alive(t, "W")).toBe(false);
    expect(t.state.seats[0]!.pool).toBe(pool + 8);
  });
  it("RTR 19980623 (7043): entering combat at 0 blood, with no blood loss, does not burn", () => {
    const t = marked((s) => { find(s, "W").blood = 0; });
    fight(t);
    settle(t);
    expect(alive(t, "W")).toBe(true);
    expect(gained(t)).toEqual([]);
  });
  it("LSJ 20021122-2: diablerie does not trigger it", () => {
    const t = marked((s) => { Object.assign(find(s, "W"), { inTorpor: true, blood: 2 }); });
    take(t, (o) => o.startsWith("diablerize:V1:W"));
    settle(t);
    expect(alive(t, "W")).toBe(false);
    expect(gained(t)).toEqual([]);
  });
  it("LSJ 20021120: burned by aggravated damage during damage resolution, no pool", () => {
    const t = marked((s) => {
      withAbility(find(s, "V1"), "Baba Yaga, the Iron Hag (G5)");
      Object.assign(find(s, "W"), { blood: 1 });
      find(s, "V1").attached.at(-1)!.statics = { strength: 4 };
    });
    fight(t);
    for (let i = 0; i < 20; i++) {
      const cf = t.state.frames.find((f) => f.kind === "combat");
      if (cf?.kind === "combat") { cf.handStrikesAggravated.acting = true; break; }
      passive(t);
    }
    settle(t);
    expect(alive(t, "W")).toBe(false);
    expect(gained(t)).toEqual([]);
  });
  it("LSJ 19980225: blood lost after combat ends does not trigger it", () => {
    const t = marked((s) => { find(s, "W").blood = 1; });
    t.engine.decision();
    (t.engine as unknown as { emit(e: unknown): void }).emit({ type: "BloodBurned", minion: "W", amount: 1 });
    settle(t);
    passive(t);
    expect(alive(t, "W")).toBe(true);
    expect(gained(t)).toEqual([]);
  });
  it("LSJ 20021117: two Anathemas pay once", () => {
    const t = marked((s) => { theft(s); mark(s, "an2"); find(s, "W").blood = 1; });
    steal(t);
    expect(gained(t)).toEqual([8]);
  });
  it("PIB 20121028: it stays with its bearer when another Methuselah is ousted", () => {
    const t = marked();
    t.engine.decision();
    (t.engine as unknown as { emit(e: unknown): void }).emit({ type: "Ousted", seat: "Alice" });
    expect(find(t.state, "W").attached.some((p) => p.card.id === "an")).toBe(true);
    expect(find(t.state, "W").attached.find((p) => p.card.id === "an")!.controller).toBe("Bob");
  });
});

// ---------------------------------------------------------------------------
describe("Maabara (101136)", () => {
  const maabara = (tweak: (s: GameState) => void = () => {}, phase = "master") =>
    game((s) => {
      s.seats[0]!.permanents.push(card("mb", "Maabara", "Alice"));
      s.seats[0]!.ashHeap = [{ id: "a1", name: "Blood Doll" }, { id: "a2", name: "Vessel" },
        { id: "c", name: "W", crypt: true }];
      Object.assign(s.frames[0]!, { masterActionsLeft: 1 });
      tweak(s);
    }, phase);
  const from = (o: string) => o.startsWith("ability:Maabara:mb:fromash:");
  const toLib = (o: string) => o.startsWith("ability:Maabara:mb:tolib:");
  it("printed text", () => {
    expect(text(101136)).toBe(
      "Master: unique location.\nYou may lock this location to move a library card from your ash heap to this location, face down. You may use a master phase action to move a card from this location to the top of your library. Any vampire may burn this location as a Ⓓ action.");
  });
  it("locks to take one LIBRARY card from your ash heap; ANK 20200523: others see which", () => {
    const t = maabara();
    expect(ids(t).filter(from)).toEqual(["ability:Maabara:mb:fromash:a1", "ability:Maabara:mb:fromash:a2"]);
    take(t, (o) => o === "ability:Maabara:mb:fromash:a1");
    const mb = t.state.seats[0]!.permanents[0]!;
    expect(mb.locked).toBe(true);
    expect(mb.stored!.map((c) => c.id)).toEqual(["a1"]);
    expect(everOffered(t, from)).toBe(false);
    const bob = redactFor(t.state, "Bob");
    expect(bob.eventLog.some((e) => e.type === "CardStored" && e.name === "Blood Doll")).toBe(true);
    expect(bob.seats[0]!.permanents[0]!.stored![0]!.name).not.toBe("Blood Doll");
  });
  it("moving it back to the library costs a master phase action", () => {
    const stock = (s: GameState) => { s.seats[0]!.permanents[0]!.stored = [{ id: "s1", name: "Vessel" }]; };
    const t = maabara(stock);
    take(t, toLib);
    expect(t.state.seats[0]!.library[0]!.id).toBe("s1");
    expect((t.state.frames[0] as { masterActionsLeft: number }).masterActionsLeft).toBe(0);
    const spent = maabara((s) => { stock(s); Object.assign(s.frames[0]!, { masterActionsLeft: 0 }); });
    expect(ids(spent).some(toLib)).toBe(false);
  });
  it("any vampire of another Methuselah may burn it as a Ⓓ action", () => {
    const t = maabara((s) => { Object.assign(s.frames[0]!, { seat: "Bob" }); }, "minion");
    const burnIt = (o: string) => o.includes("mb") && o.includes("W");
    expect(ids(t).some(burnIt)).toBe(true);
    take(t, burnIt);
    settle(t);
    expect(t.state.seats[0]!.permanents).toHaveLength(0);
  });
});
