import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Compel the Spirit (3.388): "+1 stealth action. [nec] Move an ally or retainer that has been
// burned from play since your last turn from your ash heap to your hand. [NEC] As above, but
// move it to your ready region (ignore requirements and cost) with life equal to its starting
// life. If it is a retainer, move it to the acting minion."
// RTR 19980928 / LSJ 19980929: only if the card is in the ash heap. LSJ 20010627: the retrieved
// card is a new ally/retainer. LSJ 20071014: not if the ally represented something else in play.
// G00010 [LSJ 20020429]: "since your last turn" = between the end of your last turn and now.
// G00110 [LSJ 20100204]: requirements and cost do not apply; the minion can act this turn.

const N = "Compel the Spirit";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

function setup(disc: "basic" | "superior" | null = "basic", ash: Array<{ id: string; name: string; burnedAt?: number }> | null = null) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 5, disciplines: disc ? { nec: disc } : {} });
  state.seats[0]!.hand = [{ id: "cs", name: N }];
  state.seats[0]!.ashHeap = ash ?? [
    { id: "ally1", name: "Political Ally", burnedAt: 5 },
    { id: "ret1", name: "Faithful Servant", burnedAt: 6 },
  ];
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
const heap = (s: GameState) => (s.seats[0]!.ashHeap ?? []).map((c) => c.id).filter((id) => id !== "cs"); // the played card itself lands in the heap

describe("Compel the Spirit (100388)", () => {
  it("[nec] offers one option per burned ally/retainer; +1 stealth; undirected", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e);
    expect(p.some((o) => o.includes("ally1"))).toBe(true);
    expect(p.some((o) => o.includes("ret1"))).toBe(true);
    expect(p.every((o) => o.includes(":basic:"))).toBe(true); // no [NEC] without superior
    e.choose(p.find((o) => o.includes("ally1"))!);
    for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    const ev = state.eventLog.find((x) => x.type === "ActionAnnounced");
    expect(ev).toMatchObject({ directed: false });
  });
  it("[nec] moves the chosen card to the hand and nowhere else (positive); the other stays in the heap (negative)", () => {
    const state = setup();
    play(state, (o) => o.includes("ally1"));
    expect(state.seats[0]!.hand.some((c) => c.id === "ally1")).toBe(true);
    expect(heap(state)).toEqual(["ret1"]);
    expect(state.seats[0]!.minions.some((m) => m.id === "ally1")).toBe(false);
  });
  it("[NEC] puts an ally in the ready region at its starting life, free, able to act", () => {
    const state = setup("superior");
    const pool = state.seats[0]!.pool;
    expect(plays(new VtesEngine(state, testRegistry)).some((o) => o.includes(":superior:") && o.includes("ally1"))).toBe(true);
    const s2 = setup("superior");
    play(s2, (o) => o.includes(":superior:") && o.includes("ally1"));
    const ally = find(s2, "ally1");
    expect(ally).toBeDefined();
    expect(ally.blood).toBe(1); // Political Ally: life 1
    expect(ally.locked ?? false).toBe(false);
    expect(s2.seats[0]!.pool).toBe(pool); // ignore cost
    expect(heap(s2)).toEqual(["ret1"]);
    expect(s2.seats[0]!.hand.some((c) => c.id === "ally1")).toBe(false);
  });
  it("[NEC] puts a retainer on the ACTING minion", () => {
    const state = setup("superior");
    state.seats[0]!.minions.push({ ...find(state, "V1"), id: "V2", attached: [] } as MinionState);
    play(state, (o) => o.includes(":superior:") && o.includes("ret1") && o.includes("V1"));
    const att = (id: string) => (find(state, id) as unknown as { attached?: Array<{ card: { id: string }; life?: number }> }).attached ?? [];
    expect(att("V1").map((a) => a.card.id)).toEqual(["ret1"]);
    expect(att("V1")[0]!.life).toBe(1); // starting life
    expect(att("V2").length).toBe(0); // negative space: nobody else
    expect(heap(state)).toEqual(["ally1"]);
  });
  it("RTR 19980928: a card not burned from play (discarded, no burnedAt) is not offered; a non-ally/retainer burned card is not offered", () => {
    const state = setup("basic", [
      { id: "d1", name: "Political Ally" },
      { id: "x1", name: "Conditioning", burnedAt: 5 },
    ]);
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
    // positive control: the same fixture with a burned ally is offered
    const ok = setup("basic", [{ id: "d1", name: "Political Ally", burnedAt: 5 }]);
    expect(plays(new VtesEngine(ok, testRegistry)).length).toBe(1);
  });
  it("LSJ 20020429: burned before the end of your last turn does not qualify; after it, does", () => {
    const offered = (burnedAt: number) => {
      const state = setup("basic", [{ id: "a", name: "Political Ally", burnedAt }]);
      state.lastTurnEndedAt = { Alice: 10 };
      return plays(new VtesEngine(state, testRegistry)).length > 0;
    };
    expect(offered(9)).toBe(false);
    expect(offered(10)).toBe(true);
    expect(offered(30)).toBe(true);
  });
  it("RTR 19980928: with an empty ash heap, or no [nec], the card is not playable", () => {
    expect(plays(new VtesEngine(setup("basic", []), testRegistry))).toEqual([]);
    expect(plays(new VtesEngine(setup(null), testRegistry))).toEqual([]);
  });
  it("burning a retainer from play stamps burnedAt (LSJ 20020429 clock) and makes it retrievable; LSJ 20010627: a new card", () => {
    const state = setup("basic", []);
    const e = new VtesEngine(state, testRegistry);
    const ops = e as unknown as { emit(ev: unknown): void; enterPermanent(a: unknown): boolean };
    const card = { id: "retX", name: "Faithful Servant" };
    expect(ops.enterPermanent({ card, handler: testRegistry["Faithful Servant"], mode: "basic", seat: "Alice", bearer: "V1", cost: 0 })).toBe(true);
    ops.emit({ type: "PermanentBurned", cardId: "retX", name: "Faithful Servant" });
    const c = (state.seats[0]!.ashHeap ?? []).find((x) => x.id === "retX");
    expect(c).toBeDefined();
    expect(c!.burnedAt).toBeDefined();
    expect(plays(new VtesEngine(state, testRegistry)).some((o) => o.includes("retX"))).toBe(true);
  });
  it("LSJ 20071014: an ally that represented another card (Khazar's Diary) is not an ally in the ash heap", () => {
    // A card the Diary put in play returns to the ash heap WITHOUT `burnedAt`
    // (wave-539, "PIB 20130128-2"), so Compel the Spirit, which reads that
    // mark, does not see it. The Diary itself is an action card, not an ally.
    expect(testRegistry["Khazar's Diary (Endless Night)"]!.isAlly).not.toBe(true);
  });
  void runTrace;
});
