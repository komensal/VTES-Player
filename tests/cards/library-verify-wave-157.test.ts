/**
 * Wave 157 — Bliss (100189): "[dom][pre] [COMBAT][REACTION] Cancel a frenzy
 * card as it is played. Usable by a vampire not involved in the current
 * combat, if any. [DOM][PRE] [COMBAT] Strike: combat ends."
 * Rulings: LSJ 20020416 (torpor vampire may use it), ANK 20181101 (a minion
 * of a Methuselah not in the combat), RBK cancel-a-card.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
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
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function board(hand: string[], bobHand: string[], v1: Partial<MinionState> = {}, m: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  Object.assign(find(state, "M"), { locked: false, blood: 3, disciplines: {}, ...m });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Alice's V1 (animalism) plays Terror Frenzy against Bob's W; Bliss is in
 *  Bob's hand, to be played by Bob's third vampire M. */
function frenzied(m: Partial<MinionState>, bobHand = ["Bliss"]): T {
  const t = board(["Terror Frenzy"], bobHand, { disciplines: { ani: "basic" } }, m);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  take(t, card("Terror Frenzy"));
  return t;
}

describe("Bliss — cancel a frenzy card (reaction)", () => {
  it("lets an outside vampire with BOTH [dom] and [pre] cancel the frenzy card", () => {
    const t = frenzied({ disciplines: { dom: "basic", pre: "basic" } });
    take(t, card("Bliss:basic"));
    expect(until(t, (o) => o === "strike:hand", 20)).toBeDefined();
    const cf = t.state.frames.find((f) => f.kind === "combat");
    // Terror Frenzy would have barred the foe's press; cancelled, it did not.
    expect(cf?.kind === "combat" && cf.restrict.opposing.press).toBe(false);
  });

  it("is not offered with only [dom]", () => {
    expect(everOffered(frenzied({ disciplines: { dom: "basic" } }), card("Bliss"))).toBe(false);
  });

  it("is not offered with only [pre]", () => {
    expect(everOffered(frenzied({ disciplines: { pre: "basic" } }), card("Bliss"))).toBe(false);
  });

  it("is not offered to a vampire involved in the combat", () => {
    const t = board(["Terror Frenzy"], ["Bliss"], { disciplines: { ani: "basic" } }, {});
    Object.assign(find(t.state, "W"), { disciplines: { dom: "basic", pre: "basic" } });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, card("Terror Frenzy"));
    expect(everOffered(t, card("Bliss:basic"))).toBe(false);
  });

  it("can be played by an outside vampire in torpor [LSJ 20020416]", () => {
    const t = frenzied({ disciplines: { dom: "basic", pre: "basic" }, inTorpor: true });
    expect(everOffered(t, card("Bliss:basic"))).toBe(true);
  });

  it("is not offered when no frenzy card is being played", () => {
    const t = board(["Sermon of Caine"], ["Bliss"], {}, { disciplines: { dom: "basic", pre: "basic" } });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    expect(everOffered(t, card("Bliss:basic"))).toBe(false);
  });
});

describe("Bliss — [DOM][PRE] strike: combat ends", () => {
  const strike = (disc: Record<string, "basic" | "superior">) => {
    const t = board([], ["Bliss"], {}, {});
    Object.assign(find(t.state, "W"), { disciplines: disc });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  it("is offered at superior [DOM][PRE] to a combatant", () => {
    expect(everOffered(strike({ dom: "superior", pre: "superior" }), card("Bliss:superior"))).toBe(true);
  });
  it("is not offered as a strike with only one superior discipline", () => {
    const t = strike({ dom: "superior", pre: "basic" });
    expect(everOffered(t, card("Bliss:superior"))).toBe(false);
  });
  it("is not offered as a strike with only [DOM]", () => {
    expect(everOffered(strike({ dom: "superior" }), card("Bliss"))).toBe(false);
  });
});

describe("Blissful Agony", () => {
  const fight = (v1: Partial<MinionState>, foe: Partial<MinionState> = {}) => {
    const t = board(["Blissful Agony"], [], v1, {});
    Object.assign(find(t.state, "W"), foe);
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    return t;
  };
  const toStrikes = (t: T) => { until(t, (o) => o.startsWith('play:Blissful Agony:basic:V1:val'), 20); };
  it('[val] is offered close-range before strikes, burns 1 blood, and deals 1 unpreventable damage at strike resolution', () => {
    const t = fight({ disciplines: { val: 'basic' } });
    const before = find(t.state, 'W').blood;
    take(t, (o) => o.startsWith('play:Blissful Agony:basic:V1:val'));
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
    // 1 environmental damage per round (>=1 round); card cost 1 blood paid by V1.
    expect(find(t.state, 'W').blood).toBeLessThan(before);
    expect(find(t.state, 'V1').blood).toBeLessThanOrEqual(5);
  });
  it('[val] is not offered without [val]', () => {
    expect(everOffered(fight({ disciplines: { ani: 'basic' } }), (o) => o.includes(':val:'))).toBe(false);
  });
  it('[val] is offered only before strikes are chosen (never in choose-strike)', () => {
    const t = fight({ disciplines: { val: 'basic' } });
    let late = false;
    for (let i = 0; i < 30 && t.state.frames.length > 1; i++) {
      const w = t.engine.decision()?.window;
      if (w !== 'combat.beforeStrikes' && ids(t).some((o) => o.includes(':val:'))) late = true;
      passive(t);
    }
    expect(late).toBe(false);
  });
  it('[val] can be played only once per vampire per combat', () => {
    const t = board(['Blissful Agony', 'Blissful Agony'], [], { disciplines: { val: 'basic' } }, {});
    take(t, (o) => o === 'bleed:V1');
    take(t, (o) => o === 'block:W');
    take(t, (o) => o.startsWith('play:Blissful Agony:basic:V1:val'));
    expect(everOffered(t, (o) => o.startsWith('play:Blissful Agony:basic:V1:val'))).toBe(false);
  });
  it('LSJ 20011214-3 / LSJ 20031212: [VAL] the opposing vampire enters combat with the chosen minion and goes first (acting = foe)', () => {
    const t = fight({ disciplines: { val: 'superior' } });
    take(t, (o) => o.startsWith('play:Blissful Agony:superior:V1:N:'));
    let seen: { acting: string; opposing: string } | null = null;
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      const cf = t.state.frames.find((f) => f.kind === 'combat');
      if (cf && cf.kind === 'combat' && cf.opposing === 'N') seen = { acting: cf.acting, opposing: cf.opposing };
      passive(t);
    }
    // "In the new combat, the opponent goes first": W (the foe) is acting, N (chosen) is opposing.
    expect(seen).toEqual({ acting: 'W', opposing: 'N' });
  });
  it('[VAL] offers no minion of the opposing vampire controller as the chosen minion', () => {
    const t = fight({ disciplines: { val: 'superior' } });
    const o = until(t, (x) => x.startsWith('play:Blissful Agony:superior:V1:'), 20);
    expect(o).toBeDefined();
    expect(ids(t).filter((x) => x.startsWith('play:Blissful Agony:superior:')).some((x) => x.includes(':M:') || x.includes(':W:'))).toBe(false);
  });
  it('[VAL] is not offered against an ally [PIB 20111105]', () => {
    const t = board(['Blissful Agony'], [], { disciplines: { val: 'superior' } }, {});
    t.state.seats[1]!.library.push({ id: 'wg', name: 'War Ghoul' });
    t.engine.putAllyFromZone({ seat: 'Bob', cardId: 'wg', zone: 'library' });
    Object.assign(find(t.state, 'wg'), { locked: false });
    find(t.state, 'W').locked = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    take(t, (o) => o === 'bleed:V1');
    take(t, (o) => o === 'block:wg');
    expect(everOffered(t, (o) => o.startsWith('play:Blissful Agony:superior'))).toBe(false);
  });
  it('[VAL] with a dodge makes no new combat [LSJ 20051020]', () => {
    const t = board(['Blissful Agony'], ['Dodge'], { disciplines: { val: 'superior' } }, {});
    take(t, (o) => o === 'bleed:V1');
    take(t, (o) => o === 'block:W');
    take(t, (o) => o.startsWith('play:Blissful Agony:superior:V1:N:'));
    let newCombat = false;
    let dodged = false;
    for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
      const cf = t.state.frames.find((f) => f.kind === 'combat');
      if (cf && cf.kind === 'combat' && cf.opposing === 'N') newCombat = true;
      const dodge = ids(t).find((o) => o.startsWith('play:Dodge:'));
      if (dodge) { dodged = true; runTrace(t.engine, [[t.engine.decision()!.seat, dodge]]); continue; }
      passive(t);
    }
    expect(dodged).toBe(true); // the control: the dodge really was played
    expect(newCombat).toBe(false);
  });
});
