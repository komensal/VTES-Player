/**
 * Wave 531 — TWDA archetype crypt (tier 0): Genevieve, Ingrid Rossler,
 * Hartmut Stover, Mustafa, Victor Donaldson, Edward Vignes, Ranjan Rishi
 * and the vanillas Graham Gottesman, Claus Wegener, Diana Vick, Ingrid
 * Russo, Catherine du Bois. Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
    o.find((x) => x === "press:end") ?? o.find((x) => x === "end") ?? o[0]!);
}

/** Pass until the decision satisfies `want`. */
function seek(e: VtesEngine, want: () => boolean): boolean {
  for (let i = 0; i < 100; i++) {
    if (!e.decision()) return false;
    if (want()) return true;
    step(e);
  }
  return false;
}

const referendum = (s: GameState) => s.frames.find((f) => f.kind === "referendum") as ReferendumFrame | undefined;
const polling = (e: VtesEngine, seat: string) => () =>
  e.decision()!.window === "referendum.polling" && e.decision()!.seat === seat;

/** Alice's V1 calls Kine Resources Contested; stops in the polling step. */
function callReferendum(setup: (s: GameState) => void): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "kr", name: "Kine Resources Contested" }];
  state.seats[1]!.hand = [];
  Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla", blood: 4, capacity: 6 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(ids(engine).find((i) => i.startsWith("play:Kine Resources Contested"))!);
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision()!;
    if (dp.window === "referendum.polling") break;
    if (dp.window === "referendum.terms") engine.choose(dp.options[0]!.id);
    else step(engine);
  }
  expect(engine.decision()!.window).toBe("referendum.polling");
  return { state, engine };
}

/** Pass to the end of the referendum, casting nothing more. */
function tally(state: GameState, engine: VtesEngine): void {
  expect(seek(engine, () => referendum(state) === undefined)).toBe(true);
}

function vote(engine: VtesEngine, seat: string, id: string): void {
  expect(seek(engine, polling(engine, seat))).toBe(true);
  engine.choose(id);
}

// ---------------------------------------------------------------------------
// Genevieve
// ---------------------------------------------------------------------------

describe("Genevieve (200501)", () => {
  const GEN = "Genevieve (G2)";
  const setup = (s: GameState) => {
    Object.assign(find(s, "V1"), { title: "priscus", sect: "sabbat", capacity: 10 });
    withAbility(find(s, "V1"), GEN);
  };

  it("LSJ 20051113-2: her votes and the additional vote are cast on the same side", () => {
    const { state, engine } = callReferendum(setup);
    expect(seek(engine, polling(engine, "Alice"))).toBe(true);
    expect(ids(engine)).toContain("vote:V1:for");
    expect(ids(engine)).toContain("vote:V1:against");
    engine.choose("vote:V1:for");
    const cast = referendum(state)!.votes.filter((v) => v.minion === "V1");
    expect(cast.every((v) => v.inFavor)).toBe(true);
    expect(seek(engine, polling(engine, "Alice"))).toBe(true);
    expect(ids(engine)).not.toContain("vote:V1:against");
    expect(ids(engine)).not.toContain("vote:V1:for"); // nothing left over
  });

  it("she casts one more vote than another priscus", () => {
    const count = (withCard: boolean) => {
      const { state, engine } = callReferendum((s) => {
        setup(s);
        if (!withCard) find(s, "V1").attached = [];
      });
      vote(engine, "Alice", "vote:V1:for");
      return referendum(state)!.votes.filter((v) => v.minion === "V1").reduce((n, v) => n + v.count, 0);
    };
    expect(count(true) - count(false)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Ingrid Rossler
// ---------------------------------------------------------------------------

describe("Ingrid Rossler (200634)", () => {
  const ROSSLER = "Ingrid Rossler (G2)";

  it("+2 transfers in an influence phase that begins with her in play, while she is ready", () => {
    const transfers = (setup: (s: GameState) => void) => {
      const state = threeSeatGame();
      state.seats[0]!.hand = [];
      setup(state);
      Object.assign(state.frames[0]!, { phase: "minion" });
      const engine = new VtesEngine(state, testRegistry);
      const tf = state.frames[0]!;
      expect(seek(engine, () => tf.kind === "turn" && tf.phase === "influence")).toBe(true);
      return tf.kind === "turn" ? tf.transfersLeft : -1;
    };
    const base = transfers(() => {});
    expect(transfers((s) => withAbility(find(s, "V1"), ROSSLER))).toBe(base + 2);
    expect(transfers((s) => { withAbility(find(s, "V1"), ROSSLER); find(s, "V1").inTorpor = true; })).toBe(base);
  });

  it("RTR 20180303: influenced out, she gives no bonus transfers in that influence phase", () => {
    const state = threeSeatGame();
    const c = importCryptCard(200634);
    state.seats[0]!.hand = [];
    const card = makeMinion("I", "Alice", { capacity: c.capacity, name: ROSSLER });
    withAbility(card, ROSSLER); // decks attach the printed ability up front
    state.seats[0]!.uncontrolled = [{ counters: c.capacity, card }];
    Object.assign(state.frames[0]!, { phase: "influence", transfersLeft: 4 });
    const engine = new VtesEngine(state, testRegistry);
    const out = ids(engine).find((i) => i.startsWith("inf:out:"))!;
    expect(out).toBeDefined();
    engine.choose(out);
    const her = state.seats[0]!.minions.find((m) => m.name === ROSSLER)!;
    expect(her.attached.some((p) => p.card.name === ROSSLER)).toBe(true); // her ability is in play
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" ? tf.transfersLeft : -1).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Hartmut Stover
// ---------------------------------------------------------------------------

describe("Hartmut Stover (200575)", () => {
  const HART = "Hartmut Stover (G3)";
  const setup = (s: GameState) => {
    Object.assign(find(s, "V1"), { title: "archbishop", sect: "sabbat", capacity: 10 });
    withAbility(find(s, "V1"), HART);
    Object.assign(find(s, "W"), { title: "prince", sect: "camarilla", blood: 3 });
    Object.assign(find(s, "M"), { title: "primogen", sect: "camarilla", blood: 3 });
  };

  it("vampires who voted against his referendum burn 1 blood once results are tallied", () => {
    const { state, engine } = callReferendum(setup);
    vote(engine, "Bob", "vote:W:against");
    expect(find(state, "W").blood).toBe(3); // not at the casting
    tally(state, engine);
    expect(find(state, "W").blood).toBe(2);
    expect(find(state, "M").blood).toBe(3); // did not vote
  });

  it("a vote in favour costs nothing", () => {
    const { state, engine } = callReferendum(setup);
    vote(engine, "Bob", "vote:W:for");
    tally(state, engine);
    expect(find(state, "W").blood).toBe(3);
  });

  it("a referendum called without him costs nothing", () => {
    const { state, engine } = callReferendum((s) => {
      setup(s);
      find(s, "V1").attached = [];
    });
    vote(engine, "Bob", "vote:W:against");
    tally(state, engine);
    expect(find(state, "W").blood).toBe(3);
  });

  function discardPhase(edge: string | null, setupMore: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "V1"), HART);
    state.edge = edge;
    setupMore(state);
    Object.assign(state.frames[0]!, { phase: "discard" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const burn = (e: VtesEngine) => ids(e).find((i) => i.startsWith(`ability:${HART}:`));

  it("burns the Edge in his controller's discard phase for 1 pool", () => {
    const { state, engine } = discardPhase("Alice");
    engine.choose(burn(engine)!);
    expect(state.seats[0]!.pool).toBe(11);
    expect(state.edge).toBeNull();
  });

  it("is not offered without the Edge, or with Hartmut in torpor", () => {
    expect(burn(discardPhase("Alice").engine)).toBeDefined();
    expect(burn(discardPhase("Bob").engine)).toBeUndefined();
    expect(burn(discardPhase(null).engine)).toBeUndefined();
    expect(burn(discardPhase("Alice", (s) => { find(s, "V1").inTorpor = true; }).engine)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Mustafa
// ---------------------------------------------------------------------------

describe("Mustafa, The Heir (201026)", () => {
  const MUS = "Mustafa, The Heir (G4)";
  const setup = (s: GameState) => {
    Object.assign(find(s, "V1"), { capacity: 6, blood: 3, clan: "Ventrue" });
    withAbility(find(s, "V1"), MUS);
    Object.assign(find(s, "W"), { clan: "Toreador", capacity: 8, blood: 3 });
    Object.assign(find(s, "M"), { clan: "Toreador", capacity: 6, blood: 3 }); // not older
    Object.assign(find(s, "N"), { clan: "Toreador", capacity: 9, blood: 3 });
  };
  const coerce = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`ability:${MUS}:`));
  const own = (s: GameState) => referendum(s)!.votes.filter((v) => v.minion === "V1");

  it("an older Toreador moves 1 blood to him and forces his vote", () => {
    const { state, engine } = callReferendum(setup);
    expect(seek(engine, polling(engine, "Bob"))).toBe(true);
    const list = coerce(engine);
    expect(list).toContain(`ability:${MUS}:V1-self:coerce:W:against`);
    expect(list.some((i) => i.includes(":coerce:M:"))).toBe(false); // not older
    engine.choose(`ability:${MUS}:V1-self:coerce:W:against`);
    expect(find(state, "W").blood).toBe(2);
    expect(find(state, "V1").blood).toBe(4);
    expect(own(state).length).toBeGreaterThan(0);
    expect(own(state).every((v) => !v.inFavor)).toBe(true);
  });

  it("LSJ 20090304-2: whoever uses it last has the final say", () => {
    const { state, engine } = callReferendum(setup);
    expect(seek(engine, polling(engine, "Bob"))).toBe(true);
    engine.choose(`ability:${MUS}:V1-self:coerce:W:against`);
    expect(seek(engine, polling(engine, "Carol"))).toBe(true);
    engine.choose(`ability:${MUS}:V1-self:coerce:N:for`);
    expect(own(state).every((v) => v.inFavor)).toBe(true);
    expect(find(state, "N").blood).toBe(2);
    // His controller cannot take the direction back.
    expect(seek(engine, polling(engine, "Alice"))).toBe(true);
    expect(ids(engine)).not.toContain("vote:V1:against");
  });

  it("not for his own controller, other clans, or an empty Toreador", () => {
    const own = callReferendum((s) => {
      setup(s);
      s.seats[0]!.minions.push(makeMinion("T", "Alice", { clan: "Toreador", capacity: 10, blood: 3 }));
    });
    expect(seek(own.engine, polling(own.engine, "Alice"))).toBe(true);
    expect(coerce(own.engine)).toEqual([]);
    for (const change of [{ clan: "Ventrue" }, { blood: 0 }, { inTorpor: true }] as Partial<MinionState>[]) {
      const g = callReferendum((s) => {
        setup(s);
        Object.assign(find(s, "W"), change);
      });
      expect(seek(g.engine, polling(g.engine, "Bob"))).toBe(true);
      expect(coerce(g.engine)).toEqual([]);
    }
  });

  it("PIB 20150105 / LSJ 19980107: not in an automatically passing referendum", () => {
    const { state, engine } = callReferendum(setup);
    expect(seek(engine, polling(engine, "Bob"))).toBe(true);
    const clone = () => JSON.parse(JSON.stringify(state)) as GameState;
    expect(coerce(new VtesEngine(clone(), testRegistry)).length).toBeGreaterThan(0);
    const auto = clone();
    referendum(auto)!.autoPass = true;
    expect(coerce(new VtesEngine(auto, testRegistry))).toEqual([]);
    const hunt = clone();
    referendum(hunt)!.variant = "bloodHunt"; // "a political action" only
    expect(coerce(new VtesEngine(hunt, testRegistry))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Victor Donaldson
// ---------------------------------------------------------------------------

describe("Victor Donaldson (201438)", () => {
  const VIC = "Victor Donaldson (G5)";
  const GOL = "Golconda: Inner Peace";

  /** Alice plays Golconda on Bob's M; `pay` = Bob cancels it. */
  function game(pay: boolean, setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "g", name: GOL }];
    Object.assign(find(state, "M"), { capacity: 8, blood: 3 });
    withAbility(find(state, "V1"), VIC);
    setup(state);
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((i) => i.startsWith(`play:${GOL}`))!);
    for (let i = 0; i < 6 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
      const cancel = pay ? ids(engine).find((o) => /cancel/i.test(o)) : undefined;
      if (cancel) engine.choose(cancel);
      else step(engine);
    }
    return { state, engine };
  }
  const recover = (e: VtesEngine) => ids(e).find((i) => i.startsWith(`choice:${VIC}:`));
  const inAsh = (s: GameState) => (s.seats[0]!.ashHeap ?? []).some((c) => c.id === "g");

  it("a canceled Golconda may be shuffled from the ash heap into the library", () => {
    const { state, engine } = game(true);
    expect(inAsh(state)).toBe(true);
    engine.choose(recover(engine)!);
    expect(inAsh(state)).toBe(false);
    expect(state.seats[0]!.library.some((c) => c.id === "g")).toBe(true);
  });

  it("it is optional", () => {
    const { state, engine } = game(true);
    expect(ids(engine)).toContain("pass");
    engine.choose("pass");
    expect(inAsh(state)).toBe(true);
  });

  it("only for a card named Golconda: another canceled master stays in the ash heap", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "bd", name: "Blood Doll" }];
    state.seats[1]!.hand = [{ id: "sr", name: "Sudden Reversal" }];
    withAbility(find(state, "V1"), VIC);
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Blood Doll"))!);
    engine.choose("pass"); // Alice holds the first impulse
    const cancel = ids(engine).find((i) => i.startsWith("play:Sudden Reversal"));
    expect(cancel).toBeDefined();
    engine.choose(cancel!);
    for (let i = 0; i < 6 && state.frames.some((f) => f.kind === "cardPlay"); i++) step(engine);
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.id === "bd")).toBe(true); // it was canceled
    expect(recover(engine)).toBeUndefined();
  });

  it("not offered when it resolves, without Victor, or with him in torpor", () => {
    expect(recover(game(false).engine)).toBeUndefined();
    expect(recover(game(true, (s) => { find(s, "V1").attached = []; }).engine)).toBeUndefined();
    expect(recover(game(true, (s) => { find(s, "V1").inTorpor = true; }).engine)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Edward Vignes
// ---------------------------------------------------------------------------

describe("Edward Vignes (200403)", () => {
  const ED = "Edward Vignes (G3)";

  /** Alice's V1 rushes Bob's W, who is Edward. */
  function rush(setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "br", name: "Bum's Rush" }];
    state.seats[1]!.hand = [{ id: "d1", name: "Deflection" }, { id: "br2", name: "Bum's Rush" }];
    withAbility(find(state, "W"), ED);
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Bum's Rush") && i.includes(":W"))!);
    return { state, engine };
  }
  const burns = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`ability:${ED}:`));
  const effects = (e: VtesEngine) => () => e.decision()!.seat === "Bob" && e.decision()!.window === "action.effects";

  it("burns a Dominate card from hand and the action against him fails", () => {
    const { state, engine } = rush();
    expect(seek(engine, effects(engine))).toBe(true);
    expect(burns(engine)).toEqual([`ability:${ED}:W-self:burnToFail:d1`]); // Bum's Rush needs no dom
    engine.choose(burns(engine)[0]!);
    expect((state.seats[1]!.ashHeap ?? []).some((c) => c.id === "d1")).toBe(true);
    seek(engine, () => !state.frames.some((f) => f.kind === "action"));
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("ANK 20260316 / LSJ 20041022: not while a block is attempted, nor after it succeeds", () => {
    const { state, engine } = rush();
    expect(seek(engine, effects(engine))).toBe(true);
    const block = ids(engine).find((i) => i.startsWith("block:"))!;
    engine.choose(block);
    expect(state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      if (engine.decision()!.seat === "Bob") expect(burns(engine)).toEqual([]);
      step(engine);
    }
  });

  it("not in torpor, and not against an action aimed elsewhere", () => {
    const other = rush((s) => {
      s.seats[1]!.hand = [{ id: "d1", name: "Deflection" }];
      find(s, "W").attached = [];
      withAbility(find(s, "M"), ED);
    });
    expect(seek(other.engine, effects(other.engine))).toBe(true);
    expect(burns(other.engine)).toEqual([]);
    const torpid = rush();
    expect(seek(torpid.engine, effects(torpid.engine))).toBe(true);
    find(torpid.state, "W").inTorpor = true;
    const clone = JSON.parse(JSON.stringify(torpid.state)) as GameState;
    expect(burns(new VtesEngine(clone, testRegistry))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Ranjan Rishi
// ---------------------------------------------------------------------------

describe("Ranjan Rishi, Camarilla Scholar (201162)", () => {
  const RAN = "Ranjan Rishi, Camarilla Scholar (G2)";

  function bleed(setup: (s: GameState) => void = () => {}): number {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "V1"), RAN);
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    return currentBleed(state, af);
  }

  it("+1 bleed only against a Methuselah with a ready Brujah", () => {
    const brujah = (s: GameState) => { find(s, "W").clan = "Brujah"; };
    expect(bleed()).toBe(1);
    expect(bleed(brujah)).toBe(2);
    expect(bleed((s) => { brujah(s); find(s, "W").inTorpor = true; })).toBe(1);
    expect(bleed((s) => { find(s, "N").clan = "Brujah"; })).toBe(1); // not the bled seat
    expect(bleed((s) => { find(s, "W").clan = "Brujah antitribu"; })).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Vanillas
// ---------------------------------------------------------------------------

describe("vampires whose text is a sect or title only", () => {
  it.each([
    [200533, "Graham Gottesman (G5)", "camarilla", "prince", 7],
    [200280, "Claus Wegener (G5)", "camarilla", null, 5],
    [200342, "Diana Vick (G3)", "camarilla", null, 3],
    [200635, "Ingrid Russo (G2)", "sabbat", null, 4],
    [200256, "Catherine du Bois (G3)", "camarilla", null, 5],
  ] as const)("%i %s: sect, title and capacity, no ability", (id, name, sect, title, capacity) => {
    const c = importCryptCard(id);
    expect(c.sect).toBe(sect);
    expect(c.title ?? null).toBe(title);
    expect(c.capacity).toBe(capacity);
    const entry = testRegistry[name]!.cryptEntry!();
    expect(entry.statics).toEqual({});
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "V1"), name);
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith(`ability:${name}`))).toBe(false);
  });
});
