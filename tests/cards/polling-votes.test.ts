/**
 * Votes granted by cards during polling (docs/polling-votes-design.md):
 * the polling step accepting card plays, the `modifyVotes` action
 * modifiers/reactions, and location vote-grants.
 */

import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function loc(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] };
}

/** Alice calls Anarchist Uprising (a terms-less referendum) and reaches
 *  the polling step. Requires "au1" (Anarchist Uprising) in Alice's hand. */
function toPolling(): Array<[string, string]> {
  return [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → referendum polling
  ];
}

describe("Bewitching Oration (100157) — action-modifier votes", () => {
  it("the caller plays it during polling to add votes it then casts", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.disciplines = { pre: "basic" };
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    alice.hand.push({ id: "bo1", name: "Bewitching Oration" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ...toPolling(),
      ["Alice", "play:Bewitching Oration:basic"], // V1 gets +2 votes
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as-played
      ["Alice", "vote:V1:for"], // the 2 granted votes are V1's own (p. 47)
      ["Alice", "vote:caller:for"], // +1 from the calling card
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // quiesce
    ]);

    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 3, votesAgainst: 0 });
  });

  it("is not offered to a non-caller during polling (it is an action modifier)", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.disciplines = { pre: "basic" };
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const bob = state.seats[1]!;
    bob.minions.find((x) => x.id === "W")!.disciplines = { pre: "basic" };
    bob.hand.push({ id: "bo1", name: "Bewitching Oration" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [...toPolling(), ["Alice", "pass"]]); // Alice done → Bob polls
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id.startsWith("play:Bewitching Oration"))).toBe(false);
  });
});

describe("Bewitching Oration (100157) — automatically passing referendum", () => {
  function offeredBewitching(autoPass: boolean): { offered: boolean; stillInHand: boolean; passed: boolean } {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.disciplines = { pre: "basic" };
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    alice.hand.push({ id: "bo1", name: "Bewitching Oration" });
    if (autoPass) alice.autoPassReferendum = {};
    const engine = new VtesEngine(state, testRegistry);
    let offered = false;
    let played = false;
    for (let i = 0; i < 60; i++) {
      if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
      const dp = engine.decision();
      if (!dp) break;
      const ids = dp.options.map((o) => o.id);
      if (ids.some((id) => id.startsWith("play:Bewitching Oration"))) offered = true;
      const pick = !played ? ids.find((id) => id.startsWith("play:Anarchist Uprising")) : undefined;
      if (pick) played = true;
      engine.choose(pick ?? ids.find((id) => id === "pass") ?? ids[0]!);
    }
    return {
      offered,
      stillInHand: alice.hand.some((c) => c.id === "bo1"),
      passed: state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === true),
    };
  }

  it("PIB 20150105 / LSJ 19980107: cannot be used during a referendum that is automatically passing", () => {
    const auto = offeredBewitching(true);
    expect(auto.passed).toBe(true);
    expect(auto.offered).toBe(false);
    expect(auto.stillInHand).toBe(true);
  });

  it("PIB 20150105 / LSJ 19980107 (positive control): the same game without the automatic pass offers it in polling", () => {
    expect(offeredBewitching(false).offered).toBe(true);
  });
});

describe("Ominous Chorus (102278) — dual action-modifier/reaction", () => {
  it("is playable by the caller (as a modifier)", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.clan = "Lasombra";
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    alice.hand.push({ id: "oc1", name: "Ominous Chorus" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [...toPolling()]);
    expect(
      engine.decision()!.options.some((o) => o.id.startsWith("play:Ominous Chorus")),
    ).toBe(true);
  });

  it("is playable by a non-caller Lasombra (as a reaction)", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const bob = state.seats[1]!;
    bob.minions.find((x) => x.id === "W")!.clan = "Lasombra";
    bob.hand.push({ id: "oc1", name: "Ominous Chorus" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [...toPolling(), ["Alice", "pass"]]); // → Bob polls
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id.startsWith("play:Ominous Chorus"))).toBe(true);

    runTrace(engine, [
      ["Bob", "play:Ominous Chorus:basic:W"], // "This Lasombra gets +3 votes"
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as-played
      ["Alice", "pass"], // impulse rewound to the caller; Alice declines
      ["Bob", "vote:W:against"], // W casts its 3 against
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // quiesce
    ]);

    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    // Alice cast nothing (no title/vote); Bob cast 3 against → fails.
    expect(resolved).toMatchObject({ passed: false, votesAgainst: 3 });
  });
});

describe("Ventrue Headquarters (102109) / Oxford University (101341) — location votes", () => {
  it("Ventrue Headquarters locks during polling for +3 votes", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.permanents.push(loc("vh0", "Ventrue Headquarters"));
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ...toPolling(),
      ["Alice", "ability:Ventrue Headquarters"], // lock → +3 votes
      ["Alice", "vote:grant:vh0:for"], // the card is its own source (p. 28)
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);

    expect(alice.permanents[0]!.locked).toBe(true);
    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 3 });
  });

  it("Oxford University burns X pool for +2X votes", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.pool = 5;
    alice.permanents.push(loc("ox0", "Oxford University, England"));
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);

    runTrace(engine, [
      ...toPolling(),
      ["Alice", "ability:Oxford University, England:ox0:votes:2"], // burn 2 → +4 votes
      ["Alice", "vote:grant:ox0:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);

    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 4 });
    // Anarchist Uprising passed: Alice burns 2 (Oxford) + 1 (one minion).
    expect(alice.pool).toBe(2); // 5 − 2 (Oxford) − 1 (Anarchist Uprising)
  });
});

describe("Protected District (102214) — a grant the CARD aims", () => {
  /** Bob's W is the primogen the card requires. A primogen also votes on
   *  its own title. Both are W's votes, so they are ONE group (p. 28): the
   *  card's +3 can only go against, and so the title vote goes with it or
   *  the +3 is left uncast. docs/vampire-votes-design.md §4.3 (this
   *  reverses polling-votes-design.md §3, which made them two sources). */
  function districtGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const bob = state.seats[1]!;
    bob.minions.find((x) => x.id === "W")!.title = "primogen";
    bob.hand.push({ id: "pd1", name: "Protected District" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  const play: Array<[string, string]> = [
    ["Alice", "pass"], // → Bob polls
    ["Bob", "play:Protected District:basic:W:votes"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as-played
  ];

  const wCast = (state: GameState): Array<[boolean, number]> => {
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no referendum");
    return rf.votes.filter((v) => v.minion === "W").map((v) => [v.inFavor, v.count]);
  };

  it("LSJ 20031119: gaining the votes forces the vampire to vote against at once", () => {
    const { state, engine } = districtGame();
    runTrace(engine, [...toPolling(), ...play]);
    // 1 (primogen) + 3, cast without a further choice.
    expect(wCast(state)).toEqual([[false, 4]]);
    runTrace(engine, [["Alice", "pass"]]);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("vote:W:"))).toBe(false);
    runTrace(engine, [["Bob", "pass"], ["Carol", "pass"]]);
    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: false, votesFor: 0, votesAgainst: 4 });
  });

  it("LSJ 20031119: a vampire that already voted against just adds the 3", () => {
    const { state, engine } = districtGame();
    runTrace(engine, [...toPolling(), ["Alice", "pass"], ["Bob", "vote:W:against"]]);
    for (let i = 0; i < 6 && engine.decision()!.seat !== "Bob"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    runTrace(engine, [
      ["Bob", "play:Protected District:basic:W:votes"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(wCast(state)).toEqual([[false, 1], [false, 3]]);
  });

  it("LSJ 20031115: cannot be used by a minion voting in favor", () => {
    const { engine } = districtGame();
    runTrace(engine, [...toPolling(), ["Alice", "pass"], ["Bob", "vote:W:for"]]);
    for (let i = 0; i < 6 && engine.decision()!.seat !== "Bob"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Protected District"))).toBe(false);
    // Positive control: the same seat before casting is offered it.
    const control = districtGame().engine;
    runTrace(control, [...toPolling(), ["Alice", "pass"]]);
    expect(control.decision()!.options.some((o) => o.id === "play:Protected District:basic:W:votes:pd1" ||
      o.id.startsWith("play:Protected District:basic:W:votes"))).toBe(true);
  });

  it("LSJ 20031115: forced to vote for, the provided votes are not counted until forced against again", () => {
    const { state, engine } = districtGame();
    runTrace(engine, [...toPolling(), ...play]);
    engine.changeVotes("W", true);
    expect(wCast(state)).toEqual([[true, 1]]);
    engine.changeVotes("W", false);
    expect(wCast(state)).toEqual([[false, 4]]);
    engine.changeVotes("W", true);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 1, votesAgainst: 0 });
  });
});
