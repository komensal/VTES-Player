/**
 * The Shard, London (102244): "Unique location. If you have the Edge, you can
 * lock this card to reduce the cost of a card you play by 2 pool or blood.
 * Vampires can steal this location as a Ⓓ action; Ventrue get +1 stealth
 * during that action." Basic offers and the steal are also in
 * library-verify-wave-116. Procurer costs 2 blood.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, SeatId } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const SHARD = "ability:The Shard, London:shard:discount:";
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const shard = (s: GameState) => s.seats.flatMap((x) => x.permanents).find((p) => p.card.id === "shard")!;

function game(owner: SeatId, hands: Partial<Record<SeatId, string[]>>, edge: SeatId | null = owner) {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.hand = (hands[s.id] ?? []).map((name, i) => ({ id: `${s.id}${i}`, name }));
  }
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  state.edge = edge;
  const start = () => {
    const e = new VtesEngine(state, testRegistry);
    e.putPermanentInPlay({ card: { id: "shard", name: "The Shard, London" }, seat: owner, attachTo: null, statics: {}, tags: ["location"] });
    return e;
  };
  return { state, start };
}

const take = (e: VtesEngine, prefix: string) => {
  const o = ids(e).find((x) => x.startsWith(prefix));
  expect(o, `${prefix} in ${ids(e).join(", ")}`).toBeDefined();
  e.choose(o!);
};
const passUntil = (e: VtesEngine, done: () => boolean) => {
  for (let i = 0; i < 60 && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ?? o.find((x) => x === "press:end") ?? o[0]!);
  }
};

describe("The Shard, London (102244)", () => {
  it("LSJ 20090705: locked at announcement, it pays for a card the vampire could not afford", () => {
    const g = game("Alice", { Alice: ["Procurer"] });
    find(g.state, "V1").blood = 1;
    const e = g.start();
    expect(ids(e).some((o) => o.startsWith("play:Procurer:"))).toBe(false);
    take(e, `${SHARD}Procurer`);
    take(e, "play:Procurer:");
    passUntil(e, () => g.state.seats[0]!.minions.length > 1);
    expect(g.state.seats[0]!.minions).toHaveLength(2);
    expect(find(g.state, "V1").blood).toBe(1);
    expect(shard(g.state).locked).toBe(true);
  });

  it("LSJ 20030917: without the Edge the card that could not be afforded stays unplayable", () => {
    const g = game("Alice", { Alice: ["Procurer"] }, "Bob");
    find(g.state, "V1").blood = 1;
    const e = g.start();
    expect(ids(e).some((o) => o.startsWith(SHARD) || o.startsWith("play:Procurer:"))).toBe(false);
  });

  it("ANK 20230620: it can be locked after the announcement, before the cost is paid", () => {
    const g = game("Alice", { Alice: ["Procurer"] });
    find(g.state, "V1").blood = 3;
    const e = g.start();
    take(e, "play:Procurer:");
    passUntil(e, () => ids(e).some((o) => o.startsWith(SHARD)));
    take(e, `${SHARD}Procurer`);
    expect(ids(e).some((o) => o.startsWith(SHARD))).toBe(false);
    passUntil(e, () => g.state.seats[0]!.minions.length > 1);
    expect(find(g.state, "V1").blood).toBe(3);
  });

  it("ANK 20170605: not offered once the action card is paid for", () => {
    const g = game("Alice", { Alice: ["Procurer"] });
    find(g.state, "V1").blood = 3;
    const e = g.start();
    take(e, "play:Procurer:");
    passUntil(e, () => g.state.seats[0]!.minions.length > 1);
    expect(find(g.state, "V1").blood).toBe(1);
    expect(ids(e).some((o) => o.startsWith(SHARD))).toBe(false);
  });

  it("LSJ 20090705: cancelled as it is played, the location is not locked", () => {
    const g = game("Alice", { Alice: ["Procurer"], Bob: ["Direct Intervention"] });
    find(g.state, "V1").blood = 1;
    const e = g.start();
    take(e, `${SHARD}Procurer`);
    take(e, "play:Procurer:");
    for (let i = 0; i < 6 && !ids(e).some((o) => o.startsWith("play:Direct Intervention:")); i++) e.choose("pass");
    expect(shard(g.state).locked).toBe(true);
    take(e, "play:Direct Intervention:");
    passUntil(e, () => !shard(g.state).locked);
    expect(shard(g.state).locked).toBe(false);
    expect(g.state.seats[0]!.playCostMods ?? []).toEqual([]);
  });

  it("ANK 20221102: a combat card, a minion card, is a card you play", () => {
    const g = game("Bob", { Bob: ["Channeling the Beast"] });
    find(g.state, "M").blood = 0;
    const e = g.start();
    take(e, "bleed:");
    passUntil(e, () => ids(e).includes("block:M"));
    e.choose("block:M");
    passUntil(e, () => e.decision()?.window === "combat.chooseStrike" && e.decision()?.seat === "Bob");
    expect(ids(e).some((o) => o.startsWith("play:Channeling the Beast"))).toBe(false);
    take(e, `${SHARD}Channeling the Beast`);
    take(e, "play:Channeling the Beast");
    expect(find(g.state, "M").blood).toBe(0);
    expect(g.state.seats[1]!.playCostMods ?? []).toEqual([]);
  });

  it("ANK 20230721: an ally can play a blood-cost card that needs no vampire, through the discount", () => {
    const g = game("Alice", { Alice: ["Procurer"] });
    g.state.seats[0]!.minions = [makeAlly("A1", "Alice", 3, { disciplines: {} })];
    const e = g.start();
    // "An ally has life, not blood, he cannot pay" [ANK 20190701].
    expect(ids(e).some((o) => o.startsWith("play:Procurer:"))).toBe(false);
    take(e, `${SHARD}Procurer`);
    take(e, "play:Procurer:");
    passUntil(e, () => g.state.seats[0]!.minions.length > 1);
    expect(find(g.state, "A1").blood).toBe(3);
  });

  it("ANK 20230824 / RTR 20070707: an action card put in play outside an action is discounted too", () => {
    const g = game("Alice", { Alice: ["Procurer", "Ivory Bow"] });
    const e = g.start();
    const before = g.state.seats[0]!.pool;
    take(e, `${SHARD}Ivory Bow`);
    e.equipFromHand("Alice", "Alice1", "V1");
    expect(testRegistry["Ivory Bow"]!.poolCost).toBeGreaterThan(0);
    expect(g.state.seats[0]!.pool).toBe(before - Math.max(0, testRegistry["Ivory Bow"]!.poolCost! - 2));
    expect(g.state.seats[0]!.playCostMods ?? []).toEqual([]);
  });

  it("the discount waits for the named card, not another card played first", () => {
    const g = game("Alice", { Alice: ["Procurer", "Ivory Bow"] });
    find(g.state, "V1").blood = 3;
    const e = g.start();
    take(e, `${SHARD}Procurer`);
    const before = g.state.seats[0]!.pool;
    e.equipFromHand("Alice", "Alice1", "V1");
    expect(g.state.seats[0]!.pool).toBe(before - testRegistry["Ivory Bow"]!.poolCost!);
    expect(g.state.seats[0]!.playCostMods).toHaveLength(1);
  });

  it("only its holder's own cards spend the discount", () => {
    const g = game("Bob", { Alice: ["Procurer"], Bob: ["Procurer"] });
    find(g.state, "V1").blood = 2;
    const e = g.start();
    g.state.seats[1]!.playCostMods = [{ amount: -2, pays: "bloodOrPool", once: true, cardName: "Procurer", lockSource: "shard", untilTurn: 1 }];
    take(e, "play:Procurer:");
    passUntil(e, () => g.state.seats[0]!.minions.length > 1);
    expect(find(g.state, "V1").blood).toBe(0);
    expect(g.state.seats[1]!.playCostMods).toHaveLength(1);
  });
});
