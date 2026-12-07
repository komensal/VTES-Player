/**
 * Wave 182 — Bliss (100189), Tranquility (102008), Bollix (100232): the
 * ruling assertions waves 157/180/181 did not name.
 * G00058 cancel rulings (LSJ 20061207 / 20061013 immediacy, ANK 20190104 /
 * LSJ 19980212 canceled card still played), G00155 (cost still paid),
 * TOM 19960521 (optional press only this round), TOM 19960225 (Bollix [tha]
 * +1 damage inherits the base damage's properties).
 *
 * Not applicable here (no such frenzy card exists, or the card never does it):
 *  // LSJ 20030224: not applicable — no frenzy card carries a limited effect.
 *  // LSJ 20080630: not applicable — no frenzy card has a "do not replace until" clause.
 *  // LSJ 20011023: not applicable — same: no frenzy card has an alternate replacement.
 *  // LSJ 20060106: not applicable — a frenzy card is never played "as if from hand".
 *  // RTR 20001020: not applicable — Bliss cancels frenzy cards played from the hand (Piper plays allies, not frenzy).
 *  // ANK 20200813-2: not applicable — the action frenzy card (Deep Song) is a plain action card, canceled in wave 181.
 *  // LSJ 20021011: not applicable — the immediacy it states is asserted below under LSJ 20061207.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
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
    if (!t.engine.decision()) return undefined;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const inPlay = (t: T) => t.state.frames.some((f) => f.kind === "cardPlay");

function board(aliceHand: string[], bobHand: string[], v1: Partial<MinionState>, w: Partial<MinionState>,
  m: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = aliceHand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  Object.assign(find(state, "M"), { locked: false, blood: 3, disciplines: {}, ...m });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Alice's V1 (ani) plays Terror Frenzy at `mode`; Bob's M holds the canceller. */
function terror(bobHand: string[], m: Partial<MinionState>, mode = "basic", aliceHand = ["Terror Frenzy"],
  v1: Partial<MinionState> = {}): T {
  const t = board(aliceHand, bobHand, { disciplines: { ani: mode === "basic" ? "basic" : "superior" }, ...v1 }, {}, m);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  take(t, (o) => o.startsWith(`play:Terror Frenzy:${mode}:`));
  return t;
}
const bothDisc = { disciplines: { dom: "basic", pre: "basic" } } as Partial<MinionState>;

describe("Bliss — cancel rulings", () => {
  it("G00155: the canceled frenzy card's blood cost is still paid", () => {
    const t = terror(["Bliss"], bothDisc);
    // Terror Frenzy costs 1 blood, paid as it is played.
    const paid = find(t.state, "V1").blood;
    expect(paid).toBe(5);
    take(t, card("Bliss:basic"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(5); // canceled, yet not refunded
    // Control: the cancel did take effect (nothing barred the foe's press).
    expect(combat(t.state)?.restrict.opposing.press).toBe(false);
  });

  it("ANK 20190104 / LSJ 19980212: the canceled card has still been played — Terror Frenzy superior cannot be played again", () => {
    const t = terror(["Bliss"], bothDisc, "superior", ["Terror Frenzy", "Terror Frenzy"]);
    take(t, card("Bliss:basic"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    // "A vampire can play only one Terror Frenzy at superior each combat."
    let again = false;
    for (let i = 0; i < 60 && t.engine.decision() && combat(t.state); i++) {
      if (ids(t).some((o) => o.startsWith("play:Terror Frenzy:superior:"))) again = true;
      passive(t);
    }
    expect(again).toBe(false);
  });

  it("ANK 20190104 (control): without a cancel the first superior is played and the second is not offered either", () => {
    const t = terror([], {}, "superior", ["Terror Frenzy", "Terror Frenzy"]);
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    let again = false;
    for (let i = 0; i < 60 && t.engine.decision() && combat(t.state); i++) {
      if (ids(t).some((o) => o.startsWith("play:Terror Frenzy:superior:"))) again = true;
      passive(t);
    }
    expect(again).toBe(false);
  });

  it("LSJ 20061207 / LSJ 20061013: while the frenzy card is being played only cancels (and wakes) are offered — no strike, dodge or press", () => {
    const t = terror(["Bliss", "Dodge"], { disciplines: { dom: "basic", pre: "basic", cel: "basic" } });
    expect(inPlay(t)).toBe(true);
    while (inPlay(t) && !ids(t).some(card("Bliss"))) passive(t);
    expect(inPlay(t)).toBe(true);
    const all = ids(t);
    expect(all.some(card("Bliss"))).toBe(true);
    expect(all.some((o) => o.startsWith("play:Dodge"))).toBe(false);
    expect(all.some((o) => o.startsWith("strike:") || o.startsWith("press:") || o.startsWith("block:"))).toBe(false);
  });
});

describe("Tranquility — TOM 19960521: the optional press can only be used during the current round", () => {
  it("superior: the cancelled card's target gets ONE ending-only press this round, gone when the round turns", () => {
    const t = terror(["Tranquility"], { disciplines: { dom: "superior" } });
    take(t, card("Tranquility:superior"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    const cf = combat(t.state)!;
    // Terror Frenzy was played ON the blocker W by V1 — W is the "opposing" side of V1's frenzy.
    const side = (cf.pressesEndOnlyRound?.acting ?? 0) > 0 ? "acting" : "opposing";
    expect(cf.pressesEndOnlyRound?.[side]).toBe(1);
    const round = cf.round;
    // Walk (passing / not pressing) until the round changes or combat ends.
    let leftover: number | undefined;
    for (let i = 0; i < 80 && t.engine.decision(); i++) {
      const c = combat(t.state);
      if (!c) { leftover = 0; break; }
      if (c.round !== round) { leftover = c.pressesEndOnlyRound?.[side] ?? 0; break; }
      const cont = ids(t).find((o) => o === "press:continue");
      if (cont && c.awaiting === side) runTrace(t.engine, [[t.engine.decision()!.seat, cont]]);
      else passive(t);
    }
    expect(leftover, "the round turned or combat ended").toBeDefined();
    expect(leftover).toBe(0);
  });
  it("basic: no optional press is granted", () => {
    const t = terror(["Tranquility"], { disciplines: { dom: "basic" } });
    take(t, card("Tranquility:basic"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    const cf = combat(t.state)!;
    expect((cf.pressesEndOnlyRound?.acting ?? 0) + (cf.pressesEndOnlyRound?.opposing ?? 0)).toBe(0);
  });
});

describe("Bollix [tha] — TOM 19960225: the +1 inherits the base damage's properties", () => {
  /** Bob's W (anarch, [tha]) strikes Alice's V1 with Bollix; Alice holds Skin of Steel ([for]). */
  function hit(withBollix: boolean): T {
    const t = board(["Skin of Steel"], withBollix ? ["Bollix"] : [],
      { disciplines: { for: "basic" }, blood: 6 },
      { sect: "anarch", disciplines: { tha: "basic" }, strength: 1 } as Partial<MinionState>);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    for (let i = 0; i < 40 && !combat(t.state); i++) passive(t);
    combat(t.state)!.range = "close";
    return t;
  }
  it("one hand-strike packet: the wearer's source, strength + 1, not environmental", () => {
    const t = hit(true);
    take(t, (o) => o.startsWith("play:Bollix:") && o.includes(":W:"));
    for (let i = 0; i < 40 && t.engine.decision() && combat(t.state); i++) {
      const dmg = ids(t).find((o) => o.startsWith("play:Skin of Steel"));
      if (dmg) throw new Error("Skin of Steel must not be offered against Bollix [tha]");
      passive(t);
    }
    const hits = t.state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === "V1" ? [e] : []));
    const fromW = hits.filter((h) => h.source === "W");
    expect(fromW.length).toBeGreaterThanOrEqual(1);
    expect(fromW[0]!.amount).toBe(2); // strength 1 + 1, one packet
    expect(hits.some((h) => h.source === null)).toBe(false);
  });
  it("[tha]: Fortitude prevention is not offered against it (control: offered against a plain hand strike)", () => {
    const plain = hit(false);
    let offeredPlain = false;
    for (let i = 0; i < 60 && plain.engine.decision() && combat(plain.state); i++) {
      if (ids(plain).some((o) => o.startsWith("play:Skin of Steel"))) offeredPlain = true;
      passive(plain);
    }
    expect(offeredPlain).toBe(true);
  });
});

describe("Bollix [cel] — maneuver and press modes do what they print", () => {
  function setup(): T {
    const t = board([], ["Bollix"], {}, { sect: "anarch", disciplines: { cel: "basic" } } as Partial<MinionState>);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    for (let i = 0; i < 40 && !combat(t.state); i++) passive(t);
    return t;
  }
  const variant = (t: T, v: string) =>
    t.engine.decision()?.options.find((o) => o.id.startsWith("play:Bollix") && o.kind === "playCard" && o.params["variant"] === v);
  function untilVariant(t: T, v: string) {
    for (let i = 0; i < 60 && t.engine.decision() && !variant(t, v); i++) passive(t);
    return variant(t, v);
  }
  it("maneuver: at the opening close range the blocker's Bollix [cel] maneuver moves the combat to long", () => {
    const t = setup();
    const m = untilVariant(t, "maneuver");
    expect(m).toBeDefined();
    expect(combat(t.state)!.range).toBe("close");
    runTrace(t.engine, [[t.engine.decision()!.seat, m!.id]]);
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(combat(t.state)!.range).toBe("long");
  });
  it("maneuver: not offered to a blocker without Celerity (negative)", () => {
    const t = setup();
    find(t.state, "W").disciplines = {};
    let seen = false;
    for (let i = 0; i < 40 && t.engine.decision() && combat(t.state); i++) {
      if (variant(t, "maneuver")) seen = true;
      passive(t);
    }
    expect(seen).toBe(false);
  });
  it("press: the Bollix [cel] press continues combat into a further round", () => {
    const t = setup();
    const round = combat(t.state)!.round;
    const p = untilVariant(t, "press");
    expect(p).toBeDefined();
    runTrace(t.engine, [[t.engine.decision()!.seat, p!.id]]);
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    for (let i = 0; i < 40 && t.engine.decision() && combat(t.state)?.round === round; i++) passive(t);
    expect(combat(t.state)?.round ?? 0).toBeGreaterThan(round);
  });
});

describe("Bollix [pre] cancel — cost is NOT paid, only aim/frenzy/grapple", () => {
  function against(card1: string, v1: Partial<MinionState>): T {
    const t = board([card1], ["Bollix"], v1, { sect: "anarch", disciplines: { pre: "basic" } } as Partial<MinionState>);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith(`play:${card1}:`));
    return t;
  }
  it("cancelling Terror Frenzy: its 1 blood is not paid (printed: 'its cost is not paid')", () => {
    const t = against("Terror Frenzy", { disciplines: { ani: "basic" } });
    while (inPlay(t) && !ids(t).some(card("Bollix"))) passive(t);
    take(t, card("Bollix:basic"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(find(t.state, "V1").blood).toBe(6);
    // Control: uncancelled, the cost is paid.
    const c = against("Terror Frenzy", { disciplines: { ani: "basic" } });
    for (let i = 0; i < 12 && inPlay(c); i++) passive(c);
    expect(find(c.state, "V1").blood).toBe(5);
  });
  it("is not offered against a card that is neither aim, frenzy nor grapple (negative)", () => {
    const t = against("Quick Jab", { disciplines: { cel: "basic" } });
    let seen = false;
    for (let i = 0; i < 20 && t.engine.decision() && inPlay(t); i++) {
      if (ids(t).some(card("Bollix"))) seen = true;
      passive(t);
    }
    expect(seen).toBe(false);
  });
});
