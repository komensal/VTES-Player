/**
 * Secrets of New York / Brazil, wave 3 — rushes, combat-start discards,
 * the card-target intercept and the action surcharge. Text from
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, conditionalStaticFor, playCostFor } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { actorOf, bobOf, combatOf, fight, give } from "./new-sets-helpers.ts";

function rushTargets(actor: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(give(actorOf(state), actor), { capacity: 6, blood: 6 });
  setup(state);
  const bob = bobOf(state).id;
  const offered = new VtesEngine(state, testRegistry).decision()!.options.some((o) => o.id === `act:${actor}:${actorOf(state).id}:${bob}`);
  return offered;
}

describe("Aríete — can enter combat with a non-Sabbat vampire as a Ⓓ action", () => {
  it.each(["camarilla", "anarch", "independent"] as const)("offers a %s vampire", (sect) => {
    expect(rushTargets("Aríete (G6)", (s) => { bobOf(s).sect = sect; })).toBe(true);
  });
  it("does not offer a Sabbat vampire (negative space)", () => {
    expect(rushTargets("Aríete (G6)", (s) => { bobOf(s).sect = "sabbat"; })).toBe(false);
  });
});

describe("Valerie Duval — a younger non-Camarilla vampire", () => {
  const t = (sect: "camarilla" | "sabbat" | "anarch", capacity: number) =>
    rushTargets("Valerie Duval (G7)", (s) => Object.assign(bobOf(s), { sect, capacity, blood: capacity }));
  it("offers a younger Sabbat or Anarch vampire", () => {
    expect(t("sabbat", 3)).toBe(true);
    expect(t("anarch", 5)).toBe(true);
  });
  it("not a Camarilla one, nor one of equal or greater capacity", () => {
    expect(t("camarilla", 3)).toBe(false);
    expect(t("sabbat", 6)).toBe(false);
    expect(t("sabbat", 9)).toBe(false);
  });
});

describe("Torque — titled vampires can enter combat with him; 1 optional additional strike", () => {
  function offers(title: "primogen" | null, sect: "camarilla" | "sabbat" = "camarilla") {
    const state = threeSeatGame();
    const torque = give(bobOf(state), "Torque (G7)");
    actorOf(state).title = title;
    actorOf(state).sect = sect;
    const dp = new VtesEngine(state, testRegistry).decision()!;
    return dp.options.filter((o) => o.id.startsWith("act:Torque (G7):") && o.id.endsWith(`:rushedBy:${actorOf(state).id}`)).length > 0
      && torque.id === bobOf(state).id;
  }
  it("a titled vampire of another Methuselah may", () => {
    expect(offers("primogen")).toBe(true);
  });
  it("an untitled one may not", () => {
    expect(offers(null)).toBe(false);
  });
  it("his own controller's titled vampire may not (it names another Methuselah)", () => {
    const state = threeSeatGame();
    give(actorOf(state), "Torque (G7)");
    state.seats[0]!.minions.push({ ...bobOf(state), id: "V8", name: "V8", controller: "Alice", attached: [], title: "primogen" });
    const dp = new VtesEngine(state, testRegistry).decision()!;
    expect(dp.options.some((o) => o.id.includes(":rushedBy:V8"))).toBe(false);
  });
  it("grants one optional additional strike to his side, whichever side that is", () => {
    expect(fight((a) => give(a, "Torque (G7)")).cf.additionalStrikes).toEqual({ acting: 1, opposing: 0 });
    expect(fight((_a, b) => give(b, "Torque (G7)")).cf.additionalStrikes).toEqual({ acting: 0, opposing: 1 });
  });
});

describe("Caique — after he enters combat, discard 1 card at random", () => {
  const hand = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }));
  it("his controller discards exactly one card, attacking or blocking", () => {
    const attacking = fight((a, _b, s) => { give(a, "Caique (G7)"); s.seats[0]!.hand = hand(3); s.seats[1]!.hand = hand(3); });
    expect(attacking.state.seats[0]!.hand.length).toBe(2);
    expect(attacking.state.seats[1]!.hand.length).toBe(3);
    const blocking = fight((_a, b, s) => { give(b, "Caique (G7)"); s.seats[0]!.hand = hand(3); s.seats[1]!.hand = hand(3); });
    expect(blocking.state.seats[1]!.hand.length).toBe(2);
    expect(blocking.state.seats[0]!.hand.length).toBe(3);
  });
  it("an empty hand is no error", () => {
    const f = fight((a, _b, s) => { give(a, "Caique (G7)"); s.seats[0]!.hand = []; });
    expect(f.state.seats[0]!.hand.length).toBe(0);
    expect(combatOf(f.state)).toBeDefined();
  });
  it("a vampire without him discards nothing", () => {
    const f = fight((_a, _b, s) => { s.seats[0]!.hand = hand(3); });
    expect(f.state.seats[0]!.hand.length).toBe(3);
  });
});

describe("Padraic Conroy — if he blocks an older vampire, discard 1 card at random", () => {
  const hand = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }));
  it("discards when blocking an older vampire", () => {
    const f = fight((a, b, s) => { give(b, "Padraic Conroy (G7)"); a.capacity = 9; b.capacity = 4; b.blood = 4; s.seats[1]!.hand = hand(3); });
    expect(f.state.seats[1]!.hand.length).toBe(2);
  });
  it("not when blocking a younger or equal vampire", () => {
    const young = fight((a, b, s) => { give(b, "Padraic Conroy (G7)"); a.capacity = 3; b.capacity = 4; b.blood = 4; s.seats[1]!.hand = hand(3); });
    expect(young.state.seats[1]!.hand.length).toBe(3);
    const equal = fight((a, b, s) => { give(b, "Padraic Conroy (G7)"); a.capacity = 4; b.capacity = 4; b.blood = 4; s.seats[1]!.hand = hand(3); });
    expect(equal.state.seats[1]!.hand.length).toBe(3);
  });
  it("not when he is the one who entered combat (he did not block)", () => {
    const f = fight((a, b, s) => { give(a, "Padraic Conroy (G7)"); a.capacity = 4; b.capacity = 9; s.seats[0]!.hand = hand(3); });
    expect(f.state.seats[0]!.hand.length).toBe(3);
  });
});

describe("Dorinha — action cards cost her +1 blood", () => {
  const action = { name: "Dorinha test action", types: ["action"] as ("action" | "reaction")[], bloodCost: 0, poolCost: 0, requires: [] as string[] };
  it("an action card costs one more blood; other types cost the same", () => {
    const state = threeSeatGame();
    const dorinha = give(actorOf(state), "Dorinha, a Confusa (G7)");
    const plain = bobOf(state);
    expect(playCostFor(state, action, dorinha, null, null)).toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, action, plain, null, null)).toEqual({ blood: 0, pool: 0 });
    expect(playCostFor(state, { ...action, types: ["reaction"] }, dorinha, null, null)).toEqual({ blood: 0, pool: 0 });
    expect(playCostFor(state, { ...action, bloodCost: 2 }, dorinha, null, null)).toEqual({ blood: 3, pool: 0 });
  });
});

describe("Durok — +1 intercept during actions directed at a card you control", () => {
  function bonus(setup: (s: GameState) => void) {
    const state = threeSeatGame();
    const durok = give(bobOf(state), "Durok (G6)");
    setup(state);
    const announced = { type: "ActionAnnounced", actionId: "a1", actionKind: "cardEffect", acting: actorOf(state).id,
      seat: "Alice", target: "Bob", directed: true, targetSeats: ["Bob"] } as const;
    return { state, durok, announced };
  }
  it("a directed action naming one of Bob's minions counts", () => {
    const { state, durok, announced } = bonus(() => {});
    const a = { ...announced, targetMinion: bobOf(state).id } as never;
    expect(conditionalStaticFor(state, a as never, durok, "intercept")).toBe(1);
  });
  it("a bleed against Bob himself is not a card (negative space)", () => {
    const { state, durok, announced } = bonus(() => {});
    expect(conditionalStaticFor(state, { ...announced, actionKind: "bleed" } as never as never, durok, "intercept")).toBe(0);
  });
  it("an action at another Methuselah's card does not count", () => {
    const { state, durok, announced } = bonus(() => {});
    const a = { ...announced, target: "Carol", targetSeats: ["Carol"], targetMinion: state.seats[2]!.minions[0]!.id } as never;
    expect(conditionalStaticFor(state, a as never, durok, "intercept")).toBe(0);
  });
});

void runTrace;
