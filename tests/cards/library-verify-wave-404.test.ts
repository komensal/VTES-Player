/**
 * Cold Amber's Hold (100375).
 * "Ⓓ Give this card to another Methuselah and move an action card from that
 * Methuselah's ash heap to this card. The chosen action costs that
 * Methuselah's vampires an additional blood. Any vampire can move up to 4
 * blood to this card as a +1 stealth action. Burn this card when it has 4
 * blood counters. A Methuselah can have only 1 Cold Amber's Hold."
 * G00028 [LSJ 20021128]: If it leaves play, the card on it is burned.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { playCostFor } from "../../src/engine/derived.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Cold Amber's Hold";
const ACT = "Govern the Unaligned";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()!.options.map((o) => o.id);

function setup(): GameState {
  const s = threeSeatGame();
  Object.assign(find(s, "V1"), { blood: 6, capacity: 8 });
  s.seats[0]!.hand = [{ id: "cah", name: N }];
  s.seats[1]!.ashHeap = [{ id: "a1", name: ACT }, { id: "a2", name: ACT }];
  s.seats[2]!.ashHeap = [];
  return s;
}
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}`));
const hold = (s: GameState, seat: number) => s.seats[seat]!.permanents.find((p) => p.card.name === N);
function passUntil(e: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 60 && e.decision() && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}

describe("Cold Amber's Hold — giving", () => {
  it("offered only against a Methuselah whose ash heap holds an action card (one option per card name)", () => {
    const s = setup();
    const e = new VtesEngine(s, testRegistry);
    const o = plays(e);
    expect(o.length).toBe(1); // a1/a2 are the same name; seat 2's heap is empty
    expect(o[0]).toContain(s.seats[1]!.id);
  });
  it("not offered to a Methuselah who already has a Cold Amber's Hold in play (positive control above)", () => {
    const s = setup();
    s.seats[1]!.permanents.push({ card: { id: "old", name: N }, tags: [], statics: {}, locked: false } as never);
    expect(plays(new VtesEngine(s, testRegistry)).length).toBe(0);
  });
  it("a non-action card in the ash heap is not choosable", () => {
    const s = setup();
    s.seats[1]!.ashHeap = [{ id: "m1", name: "Sudario Refugio" }];
    expect(plays(new VtesEngine(s, testRegistry)).length).toBe(0);
  });
});

describe("Cold Amber's Hold — resolution", () => {
  function give(): { s: GameState; e: VtesEngine } {
    const s = setup();
    const e = new VtesEngine(s, testRegistry);
    e.choose(plays(e)[0]!);
    passUntil(e, () => hold(s, 1) !== undefined);
    return { s, e };
  }
  it("on success the card enters play under the OTHER Methuselah, holding the chosen card", () => {
    const { s } = give();
    const h = hold(s, 1)!;
    expect(h).toBeDefined();
    expect(hold(s, 0)).toBeUndefined();
    expect((h.stored ?? []).map((c) => c.name)).toEqual([ACT]);
    expect(s.seats[1]!.ashHeap!.filter((c) => c.name === ACT).length).toBe(1);
    expect(s.seats[0]!.ashHeap?.some((c) => c.name === N) ?? false).toBe(false);
  });
  it("the chosen action costs that Methuselah's vampires +1 blood", () => {
    const { s } = give();
    expect(hold(s, 1)!.statics.playCostMod).toMatchObject({ cardName: ACT, amount: 1, pays: "blood", controllerOnly: true });
  });
  it("G00028 [LSJ 20021128]: when it leaves play the held card is burned to the ash heap", () => {
    const { s, e } = give();
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("cah");
    expect(hold(s, 1)).toBeUndefined();
    expect(s.seats[1]!.ashHeap!.filter((c) => c.name === ACT).length).toBe(2);
  });
});

describe("Cold Amber's Hold — moving blood", () => {
  function inPlay(): { s: GameState; e: VtesEngine } {
    const s = setup();
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 5, capacity: 8 }));
    const e = new VtesEngine(s, testRegistry);
    e.choose(plays(e)[0]!);
    passUntil(e, () => hold(s, 1) !== undefined && ids(e).some((x) => x.startsWith(`act:${N}`)));
    return { s, e };
  }
  const acts = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`act:${N}`));
  it("any ready vampire (here the giver's) is offered 1..min(blood,4) blood moves — and no more", () => {
    const { e } = inPlay();
    const a = acts(e).filter((x) => x.endsWith(":V2"));
    expect(a.map((x) => x.split(":")[3])).toEqual(["1", "2", "3", "4"]);
    expect(acts(e).some((x) => x.endsWith(":V1"))).toBe(false); // V1 is locked from giving
  });
  it("a vampire with 2 blood is offered only 1 and 2 (positive control for the cap)", () => {
    const { e, s } = inPlay();
    find(s, "V2").blood = 2;
    expect(acts(e).filter((x) => x.endsWith(":V2")).map((x) => x.split(":")[3])).toEqual(["1", "2"]);
  });
  it("a successful move puts the blood on the card as counters, off the vampire", () => {
    const { e, s } = inPlay();
    e.choose(acts(e).find((x) => x.includes(":2:V2"))!);
    passUntil(e, () => (hold(s, 1)?.counters ?? 0) > 0);
    expect(hold(s, 1)!.counters).toBe(2);
    expect(find(s, "V2").blood).toBe(3);
  });
  it("4 counters burn the card, and the held card goes to the ash heap with it", () => {
    const { e, s } = inPlay();
    e.choose(acts(e).find((x) => x.includes(":4:V2"))!);
    passUntil(e, () => hold(s, 1) === undefined);
    expect(hold(s, 1)).toBeUndefined();
    expect(s.seats[1]!.ashHeap!.filter((c) => c.name === ACT).length).toBe(2);
    expect(find(s, "V2").blood).toBe(1);
  });
  it("once per vampire per turn (p. 20): after acting, V2 is not offered it again", () => {
    const { e, s } = inPlay();
    e.choose(acts(e).find((x) => x.includes(":1:V2"))!);
    passUntil(e, () => (hold(s, 1)?.counters ?? 0) > 0);
    expect(acts(e).some((x) => x.endsWith(":V2"))).toBe(false);
  });
});

describe("Cold Amber's Hold — the tax", () => {
  const priced = (name: string) => ({ name, bloodCost: 0, poolCost: 0, types: ["action"], requires: [] }) as never;
  it("the held card's name costs the controller's vampires +1 blood; other names and other Methuselahs' vampires pay nothing extra", () => {
    const s = setup();
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 5, capacity: 8 }));
    const e = new VtesEngine(s, testRegistry);
    e.choose(plays(e)[0]!);
    passUntil(e, () => hold(s, 1) !== undefined);
    const theirs = s.seats[1]!.minions[0]!;
    const costFor = (m: MinionState, name: string, payer: string) => playCostFor(s, priced(name), m, null, null, undefined, payer).blood;
    expect(costFor(theirs, ACT, s.seats[1]!.id)).toBe(1);
    expect(costFor(theirs, "Bleed Something Else", s.seats[1]!.id)).toBe(0);
    expect(costFor(find(s, "V2"), ACT, s.seats[0]!.id)).toBe(0);
  });
});
