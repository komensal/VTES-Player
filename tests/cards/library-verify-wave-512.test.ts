/**
 * The Laibon Kholo titles (Guruhi 100874, Ishtarri 101011, Osebo 101332):
 * "Only usable during a referendum. Usable by a locked vampire. Title. Put
 *  this card on this Laibon <clan> to represent the unique Laibon title of
 *  <clan> Kholo (worth 2 votes). Not usable if there are any older ready
 *  untitled Laibon <clan>. Whenever this vampire is not a ready Laibon <clan>
 *  or there is an older ready untitled Laibon <clan>, move this card to (one
 *  of) the oldest ready untitled Laibon <clan> (if any)."
 * Ruling: G00022 (not in an automatically passing referendum).
 *
 * Hall of Hades' Court (100878): "Only usable during the polling step of a
 * political action. [dom] [ACTION MODIFIER] Requires a vampire with capacity
 * 5 or more. This vampire gets +2 votes. [tem] [ACTION MODIFIER][REACTION]
 * Cancel a reaction card as it is played by a younger vampire without
 * Temporis [tem], and its cost is not paid. [TEM] [ACTION MODIFIER][REACTION]
 * Multiplier. Only usable by a ready unlocked vampire other than the acting
 * vampire. The acting vampire's votes are doubled when tallying results. Only
 * one multiplier can be played on a vampire each action."
 * Rulings: G00022 (polling), G00058 (cancel), G00062 (cancel as a reaction),
 * G00086 (multi-Discipline card counts as the Discipline used).
 * Per ruling id:
 * PIB 20150105, LSJ 19980107: covered by the G00022 tests.
 * LSJ 20061207, LSJ 20061013 (cancel at once, no replacement in the window),
 *   ANK 20190104, LSJ 19980212 (a canceled card was still played, not
 *   replayable by that minion): engine-wide cancel behaviour, covered by the
 *   cancel test and tests/cards/out-of-turn-cancels.test.ts.
 * LSJ 20080630, LSJ 20011023: not applicable — no polling reaction in the
 *   pool prints "do not replace until".
 * LSJ 20030224: not applicable — the canceled cards are reaction cards in the
 *   polling step, none of them limited.
 * LSJ 20060106: not applicable — "as if from hand" plays use the same window.
 * LSJ 20021011: covered by the as-played window tests (G00062).
 * LSJ 20011204-3, PIB 20130704: covered by the per-Discipline gates (G00086).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { vampireVotes, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const minion = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((seat) => seat.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const frame = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "referendum");
  if (f?.kind !== "referendum") throw new Error("no referendum");
  return f;
};
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);

/** Pass until `seat` is asked during the referendum's polling step. */
function toPolling(e: VtesEngine, seat = "Alice"): void {
  for (let i = 0; i < 40; i++) {
    const dp = e.decision()!;
    if (dp.window === "referendum.polling" && dp.seat === seat) return;
    runTrace(e, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  throw new Error("polling never reached");
}

const KHOLOS = [
  ["Guruhi Kholo", "Guruhi", "guruhiKholo"],
  ["Ishtarri Kholo", "Ishtarri", "ishtarriKholo"],
  ["Osebo Kholo", "Osebo", "oseboKholo"],
] as const;

describe.each(KHOLOS)("%s", (card, clan, title) => {
  function game() {
    const state = threeSeatGame();
    Object.assign(minion(state, "V1"), { clan, sect: "laibon", capacity: 5, blood: 3 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan, sect: "laibon", capacity: 6, blood: 3 }));
    Object.assign(minion(state, "M"), { clan, sect: "laibon", capacity: 4 });
    state.seats[0]!.hand.push({ id: "dc", name: "Domain Challenge" }, { id: "kh", name: card });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Domain Challenge:basic:V1:dc"]]);
    toPolling(engine);
    return { state, engine };
  }
  const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${card}:`));
  const play = (e: VtesEngine) =>
    runTrace(e, [[e.decision()!.seat, `play:${card}:basic:V2:kh`], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);

  it("is usable by a locked vampire, only on the oldest untitled one, and is worth 2 votes", () => {
    const { state, engine } = game();
    minion(state, "V2").locked = true;
    expect(plays(engine)).toEqual([`play:${card}:basic:V2:kh`]); // not the younger V1
    play(engine);
    expect(minion(state, "V2").title).toBe(title);
    expect(vampireVotes(state, frame(state), minion(state, "V2")).votes).toBe(2);
  });

  it("a younger vampire may use it once the older one is titled; another clan or sect may not", () => {
    const { state, engine } = game();
    minion(state, "V2").title = "magaji";
    // V1 is free to claim it now: the older one is no longer untitled.
    expect(plays(engine)).toEqual([`play:${card}:basic:V1:kh`, `play:${card}:basic:V2:kh`]);
    minion(state, "V1").clan = "Akunanse";
    expect(plays(engine)).toEqual([`play:${card}:basic:V2:kh`]);
    minion(state, "V1").clan = clan;
    minion(state, "V1").sect = "camarilla";
    expect(plays(engine)).toEqual([`play:${card}:basic:V2:kh`]);
  });

  it("moves to an older ready untitled one, or away when the bearer stops being ready", () => {
    const { state, engine } = game();
    play(engine);
    minion(state, "M").capacity = 7;
    engine.decision();
    expect(minion(state, "M").title).toBe(title);
    expect(minion(state, "V2").title).toBeNull();
    minion(state, "M").inTorpor = true;
    engine.decision();
    expect(minion(state, "V2").title).toBe(title);
  });

  it("G00022: not offered during an automatically passing referendum", () => {
    const { state, engine } = game();
    expect(plays(engine)).not.toEqual([]); // positive control
    frame(state).autoPass = true;
    expect(plays(engine)).toEqual([]);
  });
});

const HALL = "Hall of Hades' Court";

/** Alice's V1 (a prince, the caller) and V2; Bob's W, Carol's C. */
function hall(o: {
  v1?: Partial<MinionState>;
  v2?: Partial<MinionState>;
  w?: Partial<MinionState>;
  bobHand?: string[];
  carolHand?: string[];
} = {}) {
  const state = threeSeatGame();
  Object.assign(minion(state, "V1"), { capacity: 7, blood: 5, title: "prince", sect: "camarilla", disciplines: { dom: "basic", tem: "superior" }, ...o.v1 });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 4, blood: 3, disciplines: { tem: "superior" }, ...o.v2 }));
  Object.assign(minion(state, "W"), { capacity: 3, blood: 3, disciplines: {}, ...o.w });
  state.seats[0]!.hand = [{ id: "dc", name: "Domain Challenge" }, { id: "h1", name: HALL }, { id: "h2", name: HALL }];
  state.seats[1]!.hand = (o.bobHand ?? []).map((name, i) => ({ id: `b${i}`, name }));
  state.seats[2]!.hand = (o.carolHand ?? []).map((name, i) => ({ id: `c${i}`, name }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Domain Challenge:basic:V1:dc"]]);
  toPolling(engine);
  return { state, engine };
}
const hallPlays = (e: VtesEngine, variant: string, m = "") =>
  ids(e).filter((x) => x.startsWith(`play:${HALL}:`) && x.includes(m) && x.includes(`:${variant}:`));
const settle = (e: VtesEngine) => {
  for (let i = 0; i < 6 && e.decision()?.window === "card.asPlayed"; i++) {
    runTrace(e, [[e.decision()!.seat, "pass"]]);
  }
};

describe("Hall of Hades' Court [dom] — +2 votes", () => {
  it("gives the calling vampire +2 votes for 1 blood", () => {
    const { state, engine } = hall({ v1: { disciplines: { dom: "basic" } } });
    runTrace(engine, [["Alice", `play:${HALL}:basic:V1:votes:h1`]]);
    settle(engine);
    expect(minion(state, "V1").blood).toBe(4);
    expect(frame(state).minionVoteGrants?.["V1"]?.any).toBe(2);
  });

  it("requires capacity 5 or more, and Dominate", () => {
    expect(hallPlays(hall({ v1: { disciplines: { dom: "basic" }, capacity: 5 } }).engine, "votes")).not.toEqual([]);
    expect(hallPlays(hall({ v1: { disciplines: { dom: "basic" }, capacity: 4 } }).engine, "votes")).toEqual([]);
    expect(hallPlays(hall({ v1: { disciplines: {} } }).engine, "votes")).toEqual([]);
  });

  it("G00022: not offered in an automatically passing referendum", () => {
    const { state, engine } = hall({ v1: { disciplines: { dom: "basic" } } });
    frame(state).autoPass = true;
    expect(ids(engine).filter((x) => x.startsWith(`play:${HALL}:`))).toEqual([]);
  });
});

describe("Hall of Hades' Court [tem] — cancel a reaction", () => {
  /** Bob's W plays Surprise Influence; Alice is asked in the as-played window. */
  function cancelable(o: Parameters<typeof hall>[0] = {}) {
    const t = hall({ bobHand: ["Surprise Influence"], ...o });
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "play:Surprise Influence:"]]);
    for (let i = 0; i < 3 && t.engine.decision()?.seat !== "Alice" && t.engine.decision()?.window === "card.asPlayed"; i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    return t;
  }
  const cancels = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${HALL}:basic:V1:`) || x.startsWith(`play:${HALL}:basic:V2:`));

  it("G00058 / G00062 / G00086: cancels a younger vampire's reaction card as it is played", () => {
    const { state, engine } = cancelable();
    expect(engine.decision()!.window).toBe("card.asPlayed");
    const offered = cancels(engine);
    expect(offered).toEqual([`play:${HALL}:basic:V1:cancel:h1`, `play:${HALL}:basic:V1:cancel:h2`]);
    runTrace(engine, [["Alice", offered[0]!]]);
    settle(engine);
    expect(frame(state).minionVoteGrants?.["W"]).toBeUndefined();
    expect(state.seats[1]!.hand.some((c) => c.name === "Surprise Influence")).toBe(false);
  });

  it("the canceled card's cost is not paid", () => {
    const t = hall({ bobHand: ["Irregular Protocol"] });
    runTrace(t.engine, [["Alice", "pass"]]);
    const irregular = ids(t.engine).find((x) => x.startsWith("play:Irregular Protocol"))!;
    runTrace(t.engine, [["Bob", irregular]]);
    for (let i = 0; i < 3 && t.engine.decision()?.seat !== "Alice" && t.engine.decision()?.window === "card.asPlayed"; i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    runTrace(t.engine, [["Alice", cancels(t.engine)[0]!]]);
    settle(t.engine);
    expect(minion(t.state, "W").blood).toBe(3);
    expect(frame(t.state).abstaining ?? []).not.toContain("V1");
  });

  it("not against a vampire with Temporis, nor an older one", () => {
    expect(cancels(cancelable().engine)).not.toEqual([]); // positive control
    expect(cancels(cancelable({ w: { disciplines: { tem: "basic" } } }).engine)).toEqual([]);
    expect(cancels(cancelable({ w: { capacity: 9 } }).engine)).toEqual([]);
  });

  it("only during the polling step: not against a reaction played while the action is under way", () => {
    const state = threeSeatGame();
    Object.assign(minion(state, "V1"), { capacity: 7, blood: 5, title: "prince", sect: "camarilla", disciplines: { tem: "basic" } });
    Object.assign(minion(state, "W"), { capacity: 3, locked: true, disciplines: {} });
    state.seats[0]!.hand = [{ id: "dc", name: "Domain Challenge" }, { id: "h1", name: HALL }];
    state.seats[1]!.hand = [{ id: "b0", name: "Forced Awakening" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Domain Challenge:basic:V1:dc"]]);
    for (let i = 0; i < 10 && !ids(engine).some((x) => x.startsWith("play:Forced Awakening")); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    runTrace(engine, [["Bob", "play:Forced Awakening"]]);
    for (let i = 0; i < 3 && engine.decision()?.window === "card.asPlayed"; i++) {
      expect(ids(engine).filter((x) => x.startsWith(`play:${HALL}:`))).toEqual([]);
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
  });

  it("another Methuselah's vampire may cancel it as a reaction", () => {
    const t = hall({ bobHand: ["Surprise Influence"], carolHand: [HALL] });
    Object.assign(t.state.seats[2]!.minions[0]!, { capacity: 8, blood: 2, disciplines: { tem: "basic" } });
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "play:Surprise Influence:"]]);
    for (let i = 0; i < 3 && t.engine.decision()?.seat !== "Carol" && t.engine.decision()?.window === "card.asPlayed"; i++) {
      runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    expect(ids(t.engine).some((x) => x.startsWith(`play:${HALL}:basic:`))).toBe(true);
  });
});

describe("Hall of Hades' Court [TEM] — multiplier", () => {
  it("doubles the calling vampire's votes at the tally", () => {
    const { state, engine } = hall();
    runTrace(engine, [["Alice", `play:${HALL}:superior:V2:multiplier:h1`]]);
    settle(engine);
    expect(frame(state).doubledVotes).toBe("V1");
    // Only one multiplier per vampire each action.
    expect(hallPlays(engine, "multiplier")).toEqual([]);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "referendum"); i++) {
      const dp = engine.decision()!;
      const own = dp.options.find((o) => o.id.startsWith("vote:V1:for"));
      runTrace(engine, [[dp.seat, own ? own.id : "pass"]]);
    }
    const done = state.eventLog.find((x) => x.type === "ReferendumResolved");
    // The prince's 2 votes count as 4.
    expect(done && done.type === "ReferendumResolved" && done.votesFor).toBe(4);
  });

  it("is for a ready unlocked vampire other than the acting one, at superior Temporis", () => {
    const { engine } = hall();
    expect(hallPlays(engine, "multiplier", ":V2:")).not.toEqual([]);
    expect(hallPlays(engine, "multiplier", ":V1:")).toEqual([]);
    expect(hallPlays(hall({ v2: { locked: true } }).engine, "multiplier")).toEqual([]);
    expect(hallPlays(hall({ v2: { disciplines: { tem: "basic" } } }).engine, "multiplier")).toEqual([]);
    expect(hallPlays(hall({ v2: { inTorpor: true } }).engine, "multiplier")).toEqual([]);
  });
});
