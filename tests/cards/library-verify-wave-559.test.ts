/**
 * Wave 559 — Shadow Court Satyr [101737]: the combat card lying on him.
 * Official text: data/vtes-raw.json. docs/shadow-court-satyr-design.md
 *
 * Group rulings of "allies who can play as a vampire" are engine-wide, not
 * this card's clauses:
 * // G00011 ANK 20180928-1, LSJ 20060409, LSJ 20080512: life paid and lost
 * // is the ordinary ally life rule, not changed here. RTR 19970630 (no
 * // diablerie) is asserted below; LSJ 20080717 too.
 * // G00083 ANK 20180111, G00084 LSJ 20011217, LSJ 20090508 and G00085
 * // LSJ 19980303, LSJ 20020218, LSJ 20080205-2, LSJ 20060417: one basic
 * // Discipline per use, asserted by the {all} card below.
 * // G00111 LSJ 20020503, LSJ 20060126: independent — the sect test below.
 * // G00150 ANK 20170309-2: the fill hangs on the entry hook of every path.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const NAME = "Shadow Court Satyr";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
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
/** Every option seen from here to the end of the action. */
function seen(t: T): string[] {
  const out: string[] = [];
  for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
    out.push(...ids(t));
    passive(t);
  }
  return out;
}
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function base(): GameState {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  return state;
}

/** Alice's Satyr with `stored` lying on him. */
function withSatyr(stored: string | null, tweak: (s: GameState, satyr: MinionState) => void = () => {}): T {
  const state = base();
  const satyr = makeAlly("S", "Alice", 3, { name: NAME, clan: null, sect: null, strength: 1 });
  satyr.attached.push({
    card: { id: "S", name: NAME }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false,
    statics: {}, tags: ["changeling"],
    ...(stored ? { stored: [{ id: "st", name: stored, owner: "Alice" }] } : {}),
  });
  state.seats[0]!.minions.push(satyr);
  tweak(state, satyr);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** `actor` bleeds, W blocks. */
function fight(t: T, actor = "S"): T {
  take(t, (o) => o === `bleed:${actor}`);
  take(t, (o) => o === "block:W");
  return t;
}
const storedOn = (t: T) => (find(t.state, "S").attached.find((p) => p.card.id === "S")!.stored ?? []).map((c) => c.name);
const borrowed = (name: string) => (o: string) => o.startsWith(`play:${name}:`) && o.includes(":S:");

describe("Shadow Court Satyr: the card put on him", () => {
  function recruit(hand: string[]): T {
    const state = base();
    state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
    find(state, "V1").clan = "Gangrel antitribu";
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    take(t, card(NAME));
    return t;
  }
  const fillIds = (o: string) => o.includes(":fillStore:");

  it("offers only combat cards from the hand, and may take none; the hand refills", () => {
    const t = recruit([NAME, "Torn Signpost", "Deflection"]);
    until(t, fillIds);
    const offered = ids(t).filter(fillIds);
    expect(offered.some((o) => o.endsWith(":a1"))).toBe(true);
    expect(offered.some((o) => o.endsWith(":a2"))).toBe(false);
    expect(offered.some((o) => o.endsWith(":none"))).toBe(true);
    take(t, (o) => fillIds(o) && o.endsWith(":a1"));
    const satyr = t.state.seats[0]!.minions.find((m) => m.name === NAME)!;
    expect(satyr.attached.flatMap((p) => p.stored ?? []).map((c) => c.name)).toEqual(["Torn Signpost"]);
    expect(t.state.seats[0]!.hand.length).toBe(7); // drawn back up (p. 7)
    expect(ids(t).some(fillIds)).toBe(false); // one card only
  });

  it("is a changeling ally with 3 life, 1 strength, 1 bleed", () => {
    const t = recruit([NAME]);
    until(t, () => !t.state.seats[0]!.minions.every((m) => m.name !== NAME));
    const satyr = t.state.seats[0]!.minions.find((m) => m.name === NAME)!;
    expect([satyr.kind, satyr.blood, satyr.strength, satyr.bleedAmount]).toEqual(["ally", 3, 1, 1]);
    expect(satyr.attached[0]!.tags).toContain("changeling");
  });

  it("ANK 20190629: the card put on him is not in play", () => {
    const t = recruit([NAME, "Weighted Walking Stick"]);
    take(t, (o) => fillIds(o) && o.endsWith(":a1"));
    const satyr = t.state.seats[0]!.minions.find((m) => m.name === NAME)!;
    expect(satyr.attached.map((p) => p.card.name)).toEqual([NAME]);
  });
});

describe("Shadow Court Satyr: using it", () => {
  const post = borrowed("Torn Signpost");

  it("LSJ 20080717: basic only, the card stays on him, once each combat, again in the next", () => {
    const t = fight(withSatyr("Torn Signpost"));
    until(t, post);
    expect(ids(t).some((o) => o.startsWith("play:Torn Signpost:superior"))).toBe(false);
    const hand = t.state.seats[0]!.hand.length;
    take(t, post);
    expect(seen(t).some(post)).toBe(false);
    expect(storedOn(t)).toEqual(["Torn Signpost"]);
    expect(t.state.seats[0]!.ashHeap ?? []).toEqual([]);
    expect(t.state.seats[0]!.hand.length).toBe(hand);
    // the ally is an ally again
    const s = find(t.state, "S");
    expect([s.kind, s.sect, s.disciplines]).toEqual(["ally", null, {}]);
    Object.assign(s, { locked: false, bledThisTurn: false });
    Object.assign(find(t.state, "W"), { locked: false });
    t.engine = new VtesEngine(t.state, testRegistry);
    fight(t);
    expect(until(t, post)).toBeDefined();
  });

  it("LSJ 20060502: only while he is in the combat", () => {
    const t = fight(withSatyr("Torn Signpost"), "V1");
    expect(seen(t).some(card("Torn Signpost"))).toBe(false);
    expect(until(fight(withSatyr("Torn Signpost")), post)).toBeDefined();
  });

  it("LSJ 20080717: pays a printed blood cost in life", () => {
    const t = fight(withSatyr("Pushing the Limit"));
    take(t, borrowed("Pushing the Limit"));
    expect(find(t.state, "S").blood).toBe(2);
  });

  it("LSJ 20080717: plays a card needing no Discipline as a vampire (Taste of Vitae)", () => {
    const t = fight(withSatyr("Taste of Vitae"));
    expect(seen(t).some(borrowed("Taste of Vitae"))).toBe(true);
  });

  it("LSJ 20021210-2: any one Discipline effect of a split card, chosen each use", () => {
    const t = fight(withSatyr("Dust Up", (_s, satyr) => { satyr.sect = "anarch"; }));
    until(t, borrowed("Dust Up"));
    const offered = ids(t).filter(borrowed("Dust Up"));
    for (const v of ["ani", "cel", "pot"]) expect(offered.some((o) => o.includes(`:${v}:`))).toBe(true);
  });

  it("G00111: without a sect he is independent, so an anarch-only card is not offered", () => {
    const t = fight(withSatyr("Dust Up"));
    expect(seen(t).some(borrowed("Dust Up"))).toBe(false);
  });

  it("only one Discipline: a card requiring two is not offered", () => {
    const t = fight(withSatyr("Shadow Boxing"));
    expect(seen(t).some(borrowed("Shadow Boxing"))).toBe(false);
    const own = fight(withSatyr(null, (s) => {
      find(s, "V1").disciplines = { obf: "basic", pot: "basic" };
      s.seats[0]!.hand = [{ id: "h", name: "Shadow Boxing" }];
    }), "V1");
    expect(seen(own).some(card("Shadow Boxing"))).toBe(true);
  });

  it("RTR 19970630: cannot commit diablerie with it (Amaranth)", () => {
    const setup = (tweak: (s: GameState) => void, actor: string) => fight(withSatyr("Amaranth", (s, satyr) => {
      find(s, "W").blood = 0;
      satyr.strength = 1;
      tweak(s);
    }), actor);
    expect(seen(setup(() => {}, "S")).some(borrowed("Amaranth"))).toBe(false);
    // control: the same victim, a vampire holding the card, is offered it
    const own = setup((s) => { s.seats[0]!.hand = [{ id: "h", name: "Amaranth" }]; }, "V1");
    expect(seen(own).some(card("Amaranth"))).toBe(true);
  });

  it("the window for additional strikes opens for the card on him (Blur)", () => {
    const t = fight(withSatyr("Blur"));
    expect(seen(t).some(borrowed("Blur"))).toBe(true);
    expect(find(t.state, "S").blood).toBe(2);
  });

  it("LSJ 20010716: a card that moves elsewhere is gone from him", () => {
    const t = fight(withSatyr("Weighted Walking Stick"));
    take(t, borrowed("Weighted Walking Stick"));
    seen(t);
    expect(storedOn(t)).toEqual([]);
    expect(find(t.state, "S").attached.some((p) => p.card.name === "Weighted Walking Stick")).toBe(true);
    Object.assign(find(t.state, "S"), { locked: false, bledThisTurn: false });
    Object.assign(find(t.state, "W"), { locked: false });
    t.engine = new VtesEngine(t.state, testRegistry);
    fight(t);
    expect(seen(t).some(borrowed("Weighted Walking Stick"))).toBe(false);
  });

  /** Does Carol get Direct Intervention on the play? */
  function intervened(t: T, play: (o: string) => boolean): boolean {
    take(t, play);
    for (let i = 0; i < 12 && t.state.frames.at(-1)?.kind === "cardPlay"; i++) {
      if (ids(t).some(card("Direct Intervention"))) return true;
      passive(t);
    }
    return false;
  }
  const carol = (s: GameState) => { s.seats[2]!.hand = [{ id: "di", name: "Direct Intervention" }]; };

  it("LSJ 20010716: cannot be canceled as he plays it (Direct Intervention)", () => {
    const t = fight(withSatyr("Torn Signpost", carol));
    expect(intervened(t, post)).toBe(false);
    const own = fight(withSatyr(null, (s) => {
      carol(s);
      find(s, "V1").disciplines = { pot: "basic" };
      s.seats[0]!.hand = [{ id: "h", name: "Torn Signpost" }];
    }), "V1");
    expect(intervened(own, card("Torn Signpost"))).toBe(true);
  });

  it("ANK 20221011: a cancel the card itself prints still works (Target Vitals)", () => {
    const t = fight(withSatyr("Target Vitals", (s) => {
      s.seats[1]!.hand = [{ id: "b1", name: "Torn Signpost" }, { id: "b2", name: "Taste of Vitae" }];
    }));
    take(t, borrowed("Target Vitals"));
    expect(until(t, (o) => o.startsWith("cancelpay:st:"), 6)).toBeDefined();
  });
});
