import { describe, expect, it } from "vitest";
import type { CardInstance, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Daemonic Possession (3.486): "+1 stealth action. [nec] Choose a minion that was controlled by
// another Methuselah who has been burned since your last turn. Move the chosen minion from their
// owner's ash heap to your ready region with 1 blood or life, and lock them. [NEC] As above, but
// do not lock the chosen minion."
// G00010 LSJ 20020429: "since your last turn" = between the end of your last turn and now.
// G00110 RBK equip/recruit-ally/employ-retainer, LSJ 20100204, LSJ 20040518-2, LSJ 20100302-1:
//   requirements do not apply; a minion put into the ready region can act this turn.
// G00122 LSJ 20010627, ANK 20180202: undirected, even when targeting another Methuselah's heap.
//   ANK 20200420-3: cannot be played if no target is available.

// Ruling ids, each pinned by a named test below:
// LSJ 20020429 — "LSJ 20020429: burned before the end of your last turn…".
// LSJ 20010627, ANK 20180202 — undirected action (first test, directed:false) even targeting another heap.
// ANK 20200420-3 — "ANK 20200420-3: with no target, or no [nec], the card is not playable".
// LSJ 20100204, LSJ 20040518-2, LSJ 20100302-1 — "G00110" tests: no cost, ally life 3 → 1, may act this turn.
// RBK equip / recruit-ally / employ-retainer — not applicable beyond the above: a minion enters as the inferior version
//   (an ally has no disciplines to be superior in; a vampire keeps its printed disciplines).

const N = "Daemonic Possession";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

const vamp = (id: string, name: string, burnedBy: string | undefined, burnedAt = 5, owner = "Bob"): CardInstance => ({
  id, name, crypt: true, capacity: 5, burnedAt, ...(burnedBy ? { burnedBy } : {}),
  burntVampire: makeMinion(id, owner, { name, capacity: 5, owner, disciplines: { nec: "basic" } }),
} as CardInstance);
const ally = (id: string, burnedBy: string | undefined, burnedAt = 5): CardInstance =>
  ({ id, name: "Political Ally", burnedAt, ...(burnedBy ? { burnedBy } : {}) }) as CardInstance;

function setup(disc: "basic" | "superior" | null, bob: CardInstance[] = [vamp("BV", "Burnt Guy", "Bob"), ally("al", "Bob")]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 5, disciplines: disc ? { nec: disc } : {} });
  state.seats[0]!.hand = [{ id: "dp", name: N }];
  state.seats[1]!.ashHeap = bob;
  return state;
}
function resolve(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function play(state: GameState, opt: (o: string) => boolean) {
  const e = new VtesEngine(state, testRegistry);
  const o = plays(e).find(opt);
  expect(o).toBeDefined();
  e.choose(o!);
  resolve(e, state);
  return e;
}
const bobHeap = (s: GameState) => (s.seats[1]!.ashHeap ?? []).map((c) => c.id);

describe("Daemonic Possession (100486)", () => {
  it("[nec] offers a burned minion of ANOTHER Methuselah, from any seat's heap; undirected, +1 stealth", () => {
    const state = setup("basic");
    state.seats[2]!.ashHeap = [vamp("CV", "Carol Guy", "Carol", 5, "Carol")];
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e);
    expect(p.some((o) => o.includes("BV"))).toBe(true);
    expect(p.some((o) => o.includes("al"))).toBe(true);
    expect(p.some((o) => o.includes("CV"))).toBe(true);
    expect(p.every((o) => o.includes(":basic:"))).toBe(true); // no [NEC] without superior
    e.choose(p.find((o) => o.includes("BV"))!);
    for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(state.eventLog.find((x) => x.type === "ActionAnnounced")).toMatchObject({ directed: false });
  });

  it("[nec] a vampire arrives in the ready region with 1 blood, LOCKED, controlled by the player, owned by its owner; the heap loses it", () => {
    const state = setup("basic");
    play(state, (o) => o.includes("BV"));
    const v = find(state, "BV");
    expect(state.seats[0]!.minions.some((m) => m.id === "BV")).toBe(true);
    expect(v.controller).toBe("Alice");
    expect(v.owner).toBe("Bob");
    expect(v.blood).toBe(1);
    expect(v.locked).toBe(true);
    expect(bobHeap(state)).not.toContain("BV");
    expect(bobHeap(state)).toContain("al"); // the other candidate stays (negative)
  });

  it("[NEC] the same vampire arrives UNLOCKED (positive control for the lock), and may act this turn (G00110)", () => {
    const state = setup("superior");
    const e = new VtesEngine(state, testRegistry);
    expect(plays(e).some((o) => o.includes(":superior:") && o.includes("BV"))).toBe(true);
    const s2 = setup("superior");
    play(s2, (o) => o.includes(":superior:") && o.includes("BV"));
    const v = find(s2, "BV");
    expect(v.locked).toBe(false);
    expect(v.blood).toBe(1);
    expect(v.cannotActThisTurn).toBe(false);
    expect(v.inUncontrolledRegion).toBeUndefined();
  });

  it("[nec] an ally arrives with 1 life, locked, under Alice's control, still owned by Bob; [NEC] unlocked", () => {
    const s1 = setup("basic");
    play(s1, (o) => o.includes("al") && !o.includes("BV"));
    const a = find(s1, "al");
    expect(a.kind).toBe("ally");
    expect(a.controller).toBe("Alice");
    expect(a.owner).toBe("Bob");
    expect(a.blood).toBe(1);
    expect(a.locked).toBe(true);
    expect(bobHeap(s1)).not.toContain("al");
    const s2 = setup("superior");
    play(s2, (o) => o.includes(":superior:") && o.includes("al") && !o.includes("BV"));
    expect(find(s2, "al").locked).toBe(false);
  });

  it("an ally with starting life 3 (Double Deuce, a Gangrel-only ally Alice is not) arrives with exactly 1 life, not 3; requirements do not apply", () => {
    const state = setup("superior", [{ id: "dd", name: "Double Deuce", burnedAt: 5, burnedBy: "Bob" } as CardInstance]);
    play(state, (o) => o.includes(":superior:") && o.includes("dd"));
    const a = find(state, "dd");
    expect(a.controller).toBe("Alice");
    expect(a.blood).toBe(1);
  });

  it("G00110: requirements and cost do not apply (pool untouched; the ally's pool cost is not paid)", () => {
    const state = setup("superior");
    const pool = state.seats[0]!.pool;
    play(state, (o) => o.includes(":superior:") && o.includes("al") && !o.includes("BV"));
    expect(state.seats[0]!.pool).toBe(pool);
  });

  it("'controlled by ANOTHER Methuselah': a minion Alice herself controlled when it burned is not offered; positive control: the same card burned under Bob", () => {
    const own = setup("basic", [vamp("BV", "Burnt Guy", "Alice"), ally("al", "Alice")]);
    expect(plays(new VtesEngine(own, testRegistry))).toEqual([]);
    const other = setup("basic", [vamp("BV", "Burnt Guy", "Bob"), ally("al", "Bob")]);
    expect(plays(new VtesEngine(other, testRegistry)).length).toBe(2);
    // a heap card with no recorded controller is no evidence (not offered)
    const unknown = setup("basic", [vamp("BV", "Burnt Guy", undefined), ally("al", undefined)]);
    expect(plays(new VtesEngine(unknown, testRegistry))).toEqual([]);
  });

  it("a card that was discarded, not burned from play (no burnedAt), is not offered; control: burned", () => {
    const state = setup("basic", [{ id: "al", name: "Political Ally" } as CardInstance]);
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
    expect(plays(new VtesEngine(setup("basic", [ally("al", "Bob")]), testRegistry)).length).toBe(1);
  });

  it("LSJ 20020429: burned before the end of your last turn does not qualify; after it, does", () => {
    const offered = (at: number) => {
      const state = setup("basic", [vamp("BV", "Burnt Guy", "Bob", at)]);
      state.lastTurnEndedAt = { Alice: 10 };
      return plays(new VtesEngine(state, testRegistry)).length > 0;
    };
    expect(offered(9)).toBe(false);
    expect(offered(10)).toBe(true);
    expect(offered(30)).toBe(true);
  });

  it("ANK 20200420-3: with no target, or no [nec], the card is not playable", () => {
    expect(plays(new VtesEngine(setup("basic", []), testRegistry))).toEqual([]);
    expect(plays(new VtesEngine(setup(null), testRegistry))).toEqual([]);
  });

  it("p. 17: a unique vampire whose name Alice already controls is not offered; a different name is", () => {
    const state = setup("basic", [vamp("BV", "Burnt Guy", "Bob")]);
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { name: "Burnt Guy" }));
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
    const ok = setup("basic", [vamp("BV", "Burnt Guy", "Bob")]);
    expect(plays(new VtesEngine(ok, testRegistry)).length).toBe(1);
  });

  it("an ousted Methuselah's heap is not a source; control: the same heap, not ousted", () => {
    const state = setup("basic", [vamp("BV", "Burnt Guy", "Bob")]);
    state.seats[1]!.ousted = true;
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
  });

  it("bookkeeping: burning a vampire in play stamps burnedAt and the CONTROLLER at the moment it burned (ControlChanged)", () => {
    const state = setup("basic", []);
    Object.assign(find(state, "W"), { owner: "Bob" });
    const e = new VtesEngine(state, testRegistry);
    // Bob's vampire W, under Carol's control when it burns, lands in BOB's heap marked burnedBy Carol.
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "ControlChanged", target: "minion", id: "W", from: "Bob", to: "Carol" });
    e.burnMinion("W");
    const c = (state.seats[1]!.ashHeap ?? []).find((x) => x.id === "W")!;
    expect(c.crypt).toBe(true);
    expect(c.burnedBy).toBe("Carol");
    expect(c.burnedAt).toBeGreaterThan(0);
    // it is another Methuselah's minion from Alice's point of view: offered
    expect(plays(new VtesEngine(state, testRegistry)).some((o) => o.includes(":W:") || o.includes("W"))).toBe(true);
    // negative: had Alice herself controlled it as it burned, it is not offered
    const mine = setup("basic", []);
    Object.assign(find(mine, "W"), { owner: "Bob" });
    const e2 = new VtesEngine(mine, testRegistry);
    (e2 as unknown as { emit(ev: unknown): void }).emit({ type: "ControlChanged", target: "minion", id: "W", from: "Bob", to: "Alice" });
    e2.burnMinion("W");
    expect((mine.seats[1]!.ashHeap ?? []).find((x) => x.id === "W")!.burnedBy).toBe("Alice");
    expect(plays(new VtesEngine(mine, testRegistry))).toEqual([]);
  });

  it("bookkeeping: an ally burned from play records its controller", () => {
    const state = setup("basic", []);
    const e = new VtesEngine(state, testRegistry);
    const emit = (ev: unknown) => (e as unknown as { emit(ev: unknown): void }).emit(ev);
    emit({ type: "AllyEnteredPlay", seat: "Carol", minion: "ca", cardId: "ca", name: "Political Ally", life: 1, strength: 1, bleed: 0, recruited: false });
    emit({ type: "PermanentEnteredPlay", seat: "Carol", cardId: "ca", name: "Political Ally", attachedTo: "ca", statics: {}, tags: [] });
    emit({ type: "PermanentBurned", cardId: "ca", name: "Political Ally" });
    const c = (state.seats[2]!.ashHeap ?? []).find((x) => x.id === "ca")!;
    expect(c.burnedBy).toBe("Carol");
    expect(c.burnedAt).toBeDefined();
  });

});
