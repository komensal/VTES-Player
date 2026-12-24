import { describe, expect, it } from "vitest";
import type { CardInstance, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Ghost-Eater (3.816): "+1 stealth hunt action. Choose a minion or retainer in any ash heap who
// was burned from play since your last turn. Remove the chosen minion or retainer from the game
// to add X blood to this Harbinger of Skulls, where X is the capacity of the chosen vampire or
// the starting life of the chosen ally or retainer." docs/ghost-eater-design.md
// G00010 LSJ 20020429: "since your last turn" = between the end of your last turn and now.
// G00064 RBK special hunt: once per turn per minion — "G00064" test below.
// G00122 LSJ 20010627, ANK 20180202: undirected even on another Methuselah's heap;
//   ANK 20200420-3: cannot be played with no target in any heap.

const N = "Ghost-Eater";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

const vamp = (id: string, name: string, cap: number, burnedAt = 5, owner = "Bob"): CardInstance => ({
  id, name, crypt: true, capacity: cap, burnedAt,
  burntVampire: makeMinion(id, owner, { name, capacity: cap, owner, disciplines: {} }),
} as CardInstance);
const card = (id: string, name: string, burnedAt: number | null = 5): CardInstance =>
  ({ id, name, ...(burnedAt === null ? {} : { burnedAt }) }) as CardInstance;

function setup(clan: string, bob: CardInstance[], blood = 2) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan, blood, capacity: 12 });
  state.seats[0]!.hand = [{ id: "ge", name: N }];
  state.seats[1]!.ashHeap = bob;
  return state;
}
function play(state: GameState, opt: (o: string) => boolean): VtesEngine {
  const e = new VtesEngine(state, testRegistry);
  const o = plays(e).find(opt);
  expect(o).toBeDefined();
  e.choose(o!);
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const os = ids(e);
    e.choose(os.find((x) => x === "pass") ?? os[0]!);
  }
  return e;
}
const heap = (s: GameState, i = 1) => (s.seats[i]!.ashHeap ?? []).map((c) => c.id);

describe("Ghost-Eater (100816)", () => {
  it("a vampire: X is its CAPACITY; it leaves the game, the hunter gains X; undirected hunt", () => {
    const state = setup("Harbinger of Skulls", [vamp("BV", "Burnt Guy", 7)]);
    const e = new VtesEngine(state, testRegistry);
    const o = plays(e).find((x) => x.includes("BV"))!;
    expect(o).toBeDefined();
    e.choose(o);
    for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
      const os = ids(e);
      e.choose(os.find((x) => x === "pass") ?? os[0]!);
    }
    expect(state.eventLog.find((x) => x.type === "ActionAnnounced")).toMatchObject({ directed: false, actionKind: "hunt" });
    for (let i = 0; i < 80 && e.decision() && state.frames.some((f) => f.kind === "action"); i++) {
      const os = ids(e);
      e.choose(os.find((x) => x === "pass") ?? os[0]!);
    }
    expect(find(state, "V1").blood).toBe(2 + 7);
    expect(heap(state)).toEqual([]);
    expect(state.eventLog.some((x) => x.type === "CardRemovedFromGame" && (x as { cardId: string }).cardId === "BV")).toBe(true);
  });

  it("an ally: X is its STARTING LIFE (Double Deuce 3), not its capacity", () => {
    const state = setup("Harbinger of Skulls", [card("al", "Double Deuce")]);
    play(state, (o) => o.includes("al"));
    expect(find(state, "V1").blood).toBe(2 + 3);
    expect(heap(state)).toEqual([]);
  });

  it("a retainer: X is its starting life (Ghoul Retainer 2)", () => {
    const state = setup("Harbinger of Skulls", [card("gr", "Ghoul Retainer")]);
    play(state, (o) => o.includes("gr"));
    expect(find(state, "V1").blood).toBe(2 + 2);
    expect(heap(state)).toEqual([]);
  });

  it("works on ANOTHER Methuselah's heap and on the actor's own heap", () => {
    const state = setup("Harbinger of Skulls", [card("al", "Political Ally")]);
    state.seats[0]!.ashHeap = [card("own", "Ghoul Retainer")];
    state.seats[2]!.ashHeap = [vamp("CV", "Carol Guy", 4, 5, "Carol")];
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e);
    expect(p.some((o) => o.includes(":al"))).toBe(true);
    expect(p.some((o) => o.includes(":own"))).toBe(true);
    expect(p.some((o) => o.includes(":CV"))).toBe(true);
  });

  it("LSJ 20020429: burned BEFORE the end of your last turn is not a target; after it is", () => {
    const state = setup("Harbinger of Skulls", [card("old", "Political Ally", 5), card("new", "Ghoul Retainer", 12)]);
    state.lastTurnEndedAt = { Alice: 10 };
    const p = plays(new VtesEngine(state, testRegistry));
    expect(p.some((o) => o.includes(":old"))).toBe(false);
    expect(p.some((o) => o.includes(":new"))).toBe(true);
  });

  it("only cards BURNED from play count: a discarded card (no burnedAt) is not a target", () => {
    const state = setup("Harbinger of Skulls", [card("disc", "Political Ally", null), card("b", "Ghoul Retainer")]);
    const p = plays(new VtesEngine(state, testRegistry));
    expect(p.some((o) => o.includes(":disc"))).toBe(false);
    expect(p.some((o) => o.includes(":b"))).toBe(true);
  });

  it("ANK 20200420-3: not playable with no target in any heap", () => {
    const state = setup("Harbinger of Skulls", []);
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
  });

  it("requires a Harbinger of Skulls (the blood goes to 'this Harbinger of Skulls')", () => {
    const state = setup("Brujah", [card("al", "Political Ally")]);
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
    const ok = setup("Harbinger of Skulls", [card("al", "Political Ally")]);
    expect(plays(new VtesEngine(ok, testRegistry)).length).toBeGreaterThan(0);
  });

  it("a card library card that is not a minion or retainer (e.g. an action) is not a target", () => {
    const state = setup("Harbinger of Skulls", [card("act", "Govern the Unaligned")]);
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
  });

  it("G00064 RBK: a special hunt once per turn per minion — a second Ghost-Eater by the same vampire is not offered; another vampire may", () => {
    const state = setup("Harbinger of Skulls", [card("a1", "Ghoul Retainer"), vamp("BV", "Burnt Guy", 3)], 2);
    state.seats[0]!.hand = [{ id: "ge", name: N }, { id: "ge2", name: N }];
    const e = play(state, (o) => o.includes("a1"));
    expect(find(state, "V1").blood).toBe(2 + 2);
    expect(e.decision()).toBeTruthy();
    const again = e.decision() ? plays(e).filter((o) => o.includes(":V1:")) : [];
    expect(again).toEqual([]);
  });
});

describe("Ghost-Eater: the PLAYED version of a retainer sets X", () => {
  it("a Shade played as its SUPERIOR version (3 life) burns; X is 3, not the basic 2", () => {
    const state = threeSeatGame();
    const e = new VtesEngine(state, testRegistry);
    const sh: CardInstance = { id: "sh", name: "Shade" };
    const ok = (e as unknown as { enterPermanent(a: object): boolean }).enterPermanent({
      card: sh, handler: testRegistry["Shade"], mode: "superior", seat: "Alice", bearer: "V1", cost: 0,
    });
    expect(ok).toBe(true);
    e.burnPermanent("sh", true);
    const filed = (state.seats[0]!.ashHeap ?? []).find((c) => c.id === "sh");
    expect(filed?.startingLife).toBe(3);
    expect(filed?.burnedAt).toBeDefined();
  });

  it("a Shade burned as its BASIC version records 2 (positive control)", () => {
    const state = threeSeatGame();
    const e = new VtesEngine(state, testRegistry);
    (e as unknown as { enterPermanent(a: object): boolean }).enterPermanent({
      card: { id: "sh", name: "Shade" }, handler: testRegistry["Shade"], mode: "basic", seat: "Alice", bearer: "V1", cost: 0,
    });
    e.burnPermanent("sh", true);
    expect((state.seats[0]!.ashHeap ?? []).find((c) => c.id === "sh")?.startingLife).toBe(2);
  });

  it("Ghost-Eater adds the recorded starting life (3); with no record it falls back to basic (2)", () => {
    const sup = setup("Harbinger of Skulls", [{ ...card("s3", "Shade"), startingLife: 3 } as CardInstance]);
    play(sup, (o) => o.includes("s3"));
    expect(find(sup, "V1").blood).toBe(2 + 3);
    const bas = setup("Harbinger of Skulls", [card("s2", "Shade")]);
    play(bas, (o) => o.includes("s2"));
    expect(find(bas, "V1").blood).toBe(2 + 2);
  });

  it("two Shades burned as different versions are two distinct targets; same version is one", () => {
    const state = setup("Harbinger of Skulls", [
      { ...card("s3", "Shade"), startingLife: 3 } as CardInstance, card("s2", "Shade"), card("s2b", "Shade"),
    ]);
    const e = new VtesEngine(state, testRegistry);
    const shade = plays(e).filter((o) => /s[23]/.test(o));
    expect(shade.length).toBe(2);
  });
});
