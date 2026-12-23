import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine, vampireVotes } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
function settle(e: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 60 && e.decision() && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function rf(): ReferendumFrame {
  return { kind: "referendum", actionId: "a", caller: "Alice", cardName: "", variant: "political", bloodHuntTarget: null,
    callingMinion: "V1", voteGrants: {}, step: "polling", terms: {}, votes: [], usedSources: [],
    cycle: { order: ["Alice", "Bob", "Carol"], index: 0, passes: 0 } as never } as ReferendumFrame;
}

// ---------------------------------------------------------------------------
// Black Hand Emissary
// ---------------------------------------------------------------------------
/** Alice: V1 (Seraph, Black Hand), V2, V3 (Black Hand). Bob: W Seraph + Black Hand, M plain. */
function emissary() {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blackHand: true, seraph: true, blood: 4 });
  state.seats[0]!.minions.push(
    makeMinion("V2", "Alice", { blackHand: true }),
    makeMinion("V3", "Alice", { blackHand: true }),
  );
  Object.assign(find(state, "W"), { blackHand: true, seraph: true });
  state.seats[0]!.hand = [{ id: "bhe", name: "Black Hand Emissary" }];
  return state;
}

describe("Black Hand Emissary — played", () => {
  it("requires a ready Seraph: a non-Seraph actor is not offered it; positive control — the Seraph is", () => {
    const s = emissary();
    expect(ids(new VtesEngine(s, testRegistry)).some((x) => x.startsWith("play:Black Hand Emissary:basic:V1:"))).toBe(true);
    const t = emissary();
    find(t, "V1").seraph = false;
    expect(ids(new VtesEngine(t, testRegistry)).some((x) => x.startsWith("play:Black Hand Emissary"))).toBe(false);
  });
  it("is put on a READY BLACK HAND vampire: offered for V2, never for a non-Black-Hand vampire or a torpid one", () => {
    const s = emissary();
    state2(s);
    const o = ids(new VtesEngine(s, testRegistry)).filter((x) => x.startsWith("play:Black Hand Emissary"));
    expect(o.some((x) => x.includes(":V2:"))).toBe(true);
    expect(o.some((x) => x.includes("V4"))).toBe(false);
    expect(o.some((x) => x.includes("V5"))).toBe(false);
  });
  it("succeeds: the card sits on the chosen Black Hand vampire", () => {
    const s = emissary();
    const e = new VtesEngine(s, testRegistry);
    const play = ids(e).find((x) => x.startsWith("play:Black Hand Emissary") && x.includes("V2"))!;
    e.choose(play);
    settle(e, () => find(s, "V2").attached.length > 0);
    expect(find(s, "V2").attached.map((p) => p.card.name)).toEqual(["Black Hand Emissary"]);
    expect(find(s, "V1").attached).toHaveLength(0);
  });
});
function state2(s: GameState): void {
  s.seats[0]!.minions.push(
    makeMinion("V4", "Alice", { blackHand: false }),
    makeMinion("V5", "Alice", { blackHand: true, inTorpor: true }),
  );
}

describe("Black Hand Emissary — votes", () => {
  function withCard(controller = "Alice") {
    const s = emissary();
    find(s, "V2").attached.push({
      card: { id: "bhe", name: "Black Hand Emissary" }, controller, owner: controller, locked: false,
      usedThisPhase: false, statics: { votesPerReadyBlackHand: true }, tags: ["Black Hand Emissary"],
    } as never);
    return s;
  }
  it("X = ready Black Hand vampires you control: V1, V2, V3 → 3 extra votes", () => {
    const s = withCard();
    expect(vampireVotes(s, rf(), find(s, "V2")).votes).toBe(3);
  });
  it("a Black Hand vampire that is not ready is not counted; a non-Black-Hand one is not counted", () => {
    const s = withCard();
    find(s, "V3").inTorpor = true;
    expect(vampireVotes(s, rf(), find(s, "V2")).votes).toBe(2);
    find(s, "V1").blackHand = false;
    find(s, "V1").seraph = false;
    expect(vampireVotes(s, rf(), find(s, "V2")).votes).toBe(1);
  });
  it("Black Hand vampires of OTHER Methuselahs are not counted (positive control: they would add one)", () => {
    const s = withCard();
    // W is Bob's Black Hand vampire: still 3, not 4.
    expect(vampireVotes(s, rf(), find(s, "V2")).votes).toBe(3);
  });
  it("the extra votes are the bearer's: another vampire has none", () => {
    const s = withCard();
    expect(vampireVotes(s, rf(), find(s, "V3")).votes).toBe(0);
  });
  it("counts the card's CURRENT controller: moved to Bob's vampire, Bob's one ready Black Hand vampire", () => {
    const s = emissary();
    find(s, "W").attached.push({
      card: { id: "bhe", name: "Black Hand Emissary" }, controller: "Bob", owner: "Alice", locked: false,
      usedThisPhase: false, statics: { votesPerReadyBlackHand: true }, tags: ["Black Hand Emissary"],
    } as never);
    expect(vampireVotes(s, rf(), find(s, "W")).votes).toBe(1);
  });
});

describe("Black Hand Emissary — Seraph move action", () => {
  function inPlay() {
    const s = emissary();
    s.seats[0]!.hand = [];
    find(s, "V2").attached.push({
      card: { id: "bhe", name: "Black Hand Emissary" }, controller: "Alice", owner: "Alice", locked: false,
      usedThisPhase: false, statics: { votesPerReadyBlackHand: true }, tags: ["Black Hand Emissary"],
    } as never);
    return s;
  }
  const moves = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("act:Black Hand Emissary"));
  it("a Seraph is offered to move it to another ready Black Hand vampire, never to the current bearer", () => {
    const e = new VtesEngine(inPlay(), testRegistry);
    const m = moves(e);
    expect(m.some((x) => x.endsWith(":V1:V3"))).toBe(true);
    expect(m.some((x) => x.endsWith(":V2"))).toBe(false);
  });
  it("only a SERAPH may: a non-Seraph vampire is not offered the move (positive control: V1 is)", () => {
    const s = inPlay();
    find(s, "V1").seraph = false;
    const e = new VtesEngine(s, testRegistry);
    expect(moves(e)).toEqual([]);
  });
  it("the target must be a ready Black Hand vampire: not a plain, nor a torpid one", () => {
    const s = inPlay();
    state2(s);
    const m = moves(new VtesEngine(s, testRegistry));
    expect(m.some((x) => x.endsWith(":V3"))).toBe(true);
    expect(m.some((x) => x.endsWith(":V4"))).toBe(false);
    expect(m.some((x) => x.endsWith(":V5"))).toBe(false);
  });
  it("it is a +1 stealth action: moving it onto the new bearer succeeds", () => {
    const s = inPlay();
    const e = new VtesEngine(s, testRegistry);
    e.choose(moves(e).find((x) => x.endsWith(":V1:V3"))!);
    settle(e, () => find(s, "V3").attached.length > 0);
    expect(find(s, "V3").attached.map((p) => p.card.name)).toEqual(["Black Hand Emissary"]);
    expect(find(s, "V2").attached).toHaveLength(0);
    expect(find(s, "V1").locked).toBe(true);
  });
  it("ANY Seraph: Bob's Seraph may move Alice's card to his Black Hand vampire, directed at Alice; control follows the bearer", () => {
    const s = inPlay();
    // Bob's turn.
    (s as { activeSeat?: string }).activeSeat = "Bob";
    const turn = s.frames.find((f) => f.kind === "turn") as { seat?: string } | undefined;
    if (turn) turn.seat = "Bob";
    const e = new VtesEngine(s, testRegistry);
    const m = moves(e);
    expect(m.length).toBeGreaterThan(0);
    expect(m.every((x) => x.includes(":W:"))).toBe(true);
  });
});

describe("Black Hand Emissary — Seraph move by another Methuselah", () => {
  it("directed at the card's controller; the card ends on Bob's vampire, controlled by Bob", () => {
    const s = emissary();
    s.seats[0]!.hand = [];
    find(s, "V2").attached.push({
      card: { id: "bhe", name: "Black Hand Emissary" }, controller: "Alice", owner: "Alice", locked: false,
      usedThisPhase: false, statics: { votesPerReadyBlackHand: true }, tags: ["Black Hand Emissary"],
    } as never);
    const turn = s.frames.find((f) => f.kind === "turn") as { seat?: string } | undefined;
    if (turn) turn.seat = "Bob";
    (s as { activeSeat?: string }).activeSeat = "Bob";
    find(s, "M").blackHand = true;
    const e = new VtesEngine(s, testRegistry);
    const mv = ids(e).find((x) => x.startsWith("act:Black Hand Emissary") && x.endsWith(":W:M"))!;
    e.choose(mv);
    const ann = s.eventLog.find((ev) => ev.type === "ActionAnnounced" && ev.cardName === "Black Hand Emissary");
    expect(ann && ann.type === "ActionAnnounced" ? [ann.directed, ann.target] : null).toEqual([true, "Alice"]);
    expect(s.eventLog.some((ev) => ev.type === "StealthModified" && ev.delta === 1)).toBe(true);
    settle(e, () => find(s, "M").attached.length > 0);
    const moved = find(s, "M").attached[0]!;
    expect(moved.card.name).toBe("Black Hand Emissary");
    expect(moved.controller).toBe("Bob");
  });
});
