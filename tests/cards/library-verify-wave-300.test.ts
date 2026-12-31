/**
 * Verification wave 300 — Delaying Tactics (100519), The Rack (101536),
 * Frontal Assault (100794), Heroic Might (100913), Priority Contract
 * (101487), each with its rulings. Test names begin with the ruling id
 * (`<number>.<card id>`) of the tasks.md item they close.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Seen = { seat: string; window: string; ids: string[] };

/**
 * Answer decisions until the game is back to the bare turn frame and the
 * script is spent. Each decision takes the script's HEAD if it is for that
 * seat and offered, otherwise `pass` (then `end`, then the first option).
 * A script step the engine never offered throws: no silent skips.
 */
function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 400; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "end") ?? ids[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function offered(seen: Seen[], seat: string, prefix: string): boolean {
  return seen.some((s) => s.seat === seat && s.ids.some((id) => id.startsWith(prefix)));
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seatOf(state: GameState, id: string) {
  return state.seats.find((s) => s.id === id)!;
}

function count(state: GameState, type: string): number {
  return state.eventLog.filter((e) => e.type === type).length;
}

function inHand(state: GameState, seat: string, cardId: string): boolean {
  return seatOf(state, seat).hand.some((c) => c.id === cardId);
}

function inAsh(state: GameState, seat: string, cardId: string): boolean {
  return (seatOf(state, seat).ashHeap ?? []).some((c) => c.id === cardId);
}

function inPlayEntry(
  name: string,
  id: string,
  controller: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  return {
    card: { id, name },
    controller,
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [name],
    ...extra,
  };
}

// ---------------------------------------------------------------------------
// Delaying Tactics (100519)
// ---------------------------------------------------------------------------

/**
 * Alice's V1 (a prince, 4 blood) calls Anarchist Uprising; Bob holds
 * Delaying Tactics with W (3 blood). Anarchist Uprising pays nobody
 * anything on a failed or cancelled vote, so any pool change is the card's.
 */
function dtGame(): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
  state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
  state.seats[1]!.hand.push({ id: "dt1", name: "Delaying Tactics" });
  return state;
}

const CALL: [string, string] = ["Alice", "play:Anarchist Uprising:basic:V1"];
const DT: [string, string] = ["Bob", "play:Delaying Tactics:basic:W"];

describe("Delaying Tactics (100519)", () => {
  it("printed: cancels the referendum, unlocks the acting vampire, returns the card to hand", () => {
    const state = dtGame();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(count(state, "ReferendumResolved")).toBe(0);
    expect(find(state, "V1").locked).toBe(false);
    expect(inHand(state, "Alice", "au1")).toBe(true);
    expect(inAsh(state, "Alice", "au1")).toBe(false);
    // 1 blood cost paid by the reacting vampire.
    expect(find(state, "W").blood).toBe(2);
  });

  it("CONTROL: without Delaying Tactics the referendum resolves and the caller stays locked", () => {
    const state = dtGame();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL]);
    expect(count(state, "ReferendumCancelled")).toBe(0);
    expect(count(state, "ReferendumResolved")).toBe(1);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("7399.100519: may be played before votes are cast", () => {
    const state = dtGame();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, DT]);
    expect(count(state, "VoteCast")).toBe(0);
    expect(count(state, "ReferendumCancelled")).toBe(1);
  });

  it("7399.100519: may be played during votes (some cast, others still to come)", () => {
    const state = dtGame();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, ["Alice", "vote:V1:for"], DT]);
    expect(count(state, "VoteCast")).toBe(1);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(count(state, "ReferendumResolved")).toBe(0);
  });

  it("7399.100519: may be played after every vote has been cast", () => {
    const state = dtGame();
    Object.assign(find(state, "N"), { title: "prince" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, ["Alice", "vote:V1:for"], ["Carol", "vote:N:against"], DT]);
    expect(count(state, "VoteCast")).toBe(2);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(count(state, "ReferendumResolved")).toBe(0);
  });
});

function aliceOptions(engine: VtesEngine): string[] {
  const dp = engine.decision();
  expect(dp?.seat).toBe("Alice");
  return dp!.options.map((o) => o.id);
}

describe("Delaying Tactics (100519) — what it does after it cancels", () => {
  it("printed: usable only during the polling step — not offered earlier in the action, offered in polling", () => {
    const state = dtGame();
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [CALL]);
    const bob = seen.filter((s) => s.seat === "Bob");
    const polling = bob.filter((s) => s.window === "referendum.polling");
    const earlier = bob.filter((s) => s.window !== "referendum.polling");
    expect(polling.length).toBeGreaterThan(0);
    expect(polling.every((s) => s.ids.some((i) => i.startsWith("play:Delaying Tactics")))).toBe(true);
    expect(earlier.length).toBeGreaterThan(0);
    expect(earlier.some((s) => s.ids.some((i) => i.startsWith("play:Delaying Tactics")))).toBe(false);
  });

  it("printed: (discard down afterward) — a hand over its size sheds a card; at size it does not", () => {
    // Alice starts the action holding 8 cards (AU included): playing AU
    // leaves 7, the returned AU makes 8 again, one over the hand size.
    const over = dtGame();
    for (let i = 0; i < 6; i++) over.seats[0]!.hand.push({ id: `f${i}`, name: "Conditioning" });
    expect(over.seats[0]!.hand).toHaveLength(8);
    const engineOver = new VtesEngine(over, testRegistry);
    drive(engineOver, over, [CALL, DT], () => engineOver.decision()?.window === "choice");
    const dp = engineOver.decision()!;
    expect(dp.window).toBe("choice");
    expect(dp.seat).toBe("Alice");
    // Asked under DELAYING TACTICS' name (the shared cancel used to name Telepathic Vote Counting whatever
    // cancelled — Antigravity trial 2026-12-31).
    const discard = dp.options.find((o) => o.id.includes(":handSizeDown:"))!;
    expect(discard).toBeDefined();
    expect(discard.id.startsWith("choice:Delaying Tactics:")).toBe(true);
    expect(dp.options.some((o) => o.id.includes("Telepathic Vote Counting"))).toBe(false);
    engineOver.choose(discard.id);
    expect(over.seats[0]!.hand).toHaveLength(7);

    // CONTROL: the same game with one card fewer is exactly at size.
    const atSize = dtGame();
    for (let i = 0; i < 5; i++) atSize.seats[0]!.hand.push({ id: `f${i}`, name: "Conditioning" });
    expect(atSize.seats[0]!.hand).toHaveLength(7);
    const engineAt = new VtesEngine(atSize, testRegistry);
    const seen = drive(engineAt, atSize, [CALL, DT]);
    expect(seen.some((s) => s.window === "choice")).toBe(false);
    expect(atSize.seats[0]!.hand).toHaveLength(7);
    expect(inHand(atSize, "Alice", "au1")).toBe(true);
  });

  it("7400.100519: the acting minion has still taken a political action — unlocked, it cannot call another this turn", () => {
    const state = dtGame();
    state.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3 }));
    state.seats[0]!.hand.push({ id: "kr1", name: "Kine Resources Contested" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, DT]);
    expect(find(state, "V1").locked).toBe(false);
    const ids = aliceOptions(engine);
    // V1 can act (it is unlocked and ready: it may still bleed) ...
    expect(ids.some((i) => i.startsWith("bleed:V1"))).toBe(true);
    // ... but not politically, with any political action card.
    expect(ids.some((i) => i.startsWith("play:Kine Resources Contested") && i.includes(":V1"))).toBe(false);
    // CONTROL: A2, who has not called one, may call a different political action.
    expect(ids.some((i) => i.startsWith("play:Kine Resources Contested") && i.includes(":A2"))).toBe(true);
  });

  it("printed: the whole Methuselah is barred from the SAME political action this turn — A2 cannot play another Anarchist Uprising", () => {
    const state = dtGame();
    state.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3 }));
    state.seats[0]!.hand.push({ id: "au2", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [CALL, DT]);
    const ids = aliceOptions(engine);
    expect(ids.some((i) => i.startsWith("play:Anarchist Uprising"))).toBe(false);
    // CONTROL: with no Delaying Tactics the same second copy is offered to A2.
    const control = dtGame();
    control.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3 }));
    control.seats[0]!.hand.push({ id: "au2", name: "Anarchist Uprising" });
    const e2 = new VtesEngine(control, testRegistry);
    drive(e2, control, [CALL]);
    expect(aliceOptions(e2).some((i) => i.startsWith("play:Anarchist Uprising") && i.includes(":A2"))).toBe(true);
  });

  it("7401.100519: on a Charming Lobby referendum the political card is retrieved and Charming Lobby (not the nested card) is barred", () => {
    const lobby = (): GameState => {
      const state = dtGame();
      Object.assign(find(state, "V1"), { disciplines: { pre: "basic" }, blood: 4 });
      state.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3, disciplines: { pre: "basic" } }));
      state.seats[0]!.hand.push(
        { id: "cl1", name: "Charming Lobby" },
        { id: "cl2", name: "Charming Lobby" },
        { id: "kr1", name: "Kine Resources Contested" },
      );
      return state;
    };
    const LOBBY: [string, string] = ["Alice", "play:Charming Lobby:basic:V1:au1:cl1"];
    const state = lobby();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [LOBBY, DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    // The political action card (if any) is retrieved: once, in hand, in no ash heap.
    expect(state.seats[0]!.hand.filter((c) => c.id === "au1")).toHaveLength(1);
    expect(inAsh(state, "Alice", "au1")).toBe(false);
    const ids = aliceOptions(engine);
    // A2 is forbidden to perform a Charming Lobby ...
    expect(ids.some((i) => i.startsWith("play:Charming Lobby") && i.includes(":A2:"))).toBe(false);
    // ... though not the Anarchist Uprising the Lobby named, which was never played.
    expect(ids.some((i) => i.startsWith("play:Anarchist Uprising") && i.includes(":A2"))).toBe(true);

    // CONTROL: with no Delaying Tactics, A2 can still be offered Charming Lobby
    // (the referendum resolves, but the bar is not set).
    const ctl = lobby();
    const e2 = new VtesEngine(ctl, testRegistry);
    drive(e2, ctl, [LOBBY]);
    expect(count(ctl, "ReferendumCancelled")).toBe(0);
    expect(aliceOptions(e2).some((i) => i.startsWith("play:Charming Lobby") && i.includes(":A2:"))).toBe(true);
  });

  it("7401.100519: a Charming Lobby that calls nothing (\"if any\") retrieves nothing — the Lobby itself is not handed back", () => {
    const state = dtGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "basic" }, blood: 4 });
    state.seats[0]!.hand.push({ id: "cl1", name: "Charming Lobby" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Charming Lobby:basic:V1:au1:cl1"]]);
    // A hand-changing effect takes the announced card away before the call.
    state.seats[0]!.hand = state.seats[0]!.hand.filter((c) => c.id !== "au1");
    drive(engine, state, [DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(inHand(state, "Alice", "cl1")).toBe(false);
    expect(inHand(state, "Alice", "au1")).toBe(false);
  });

  it("7402.100519: retrieves only a card played from the hand — an in-play Rumors of Gehenna stays in play, no copy appears in hand", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    state.seats[0]!.permanents.push(inPlayEntry("Rumors of Gehenna", "rog", "Alice"));
    state.seats[1]!.hand.push({ id: "dt1", name: "Delaying Tactics" });
    const engine = new VtesEngine(state, testRegistry);
    const first = engine.decision()!.options.map((o) => o.id).find((i) => i.startsWith("act:Rumors of Gehenna:rog"));
    expect(first).toBeDefined();
    drive(engine, state, [["Alice", first!], DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "rog")).toBe(true);
    expect(inHand(state, "Alice", "rog")).toBe(false);
    expect(inHand(state, "Bob", "rog")).toBe(false);
    expect(inAsh(state, "Alice", "rog")).toBe(false);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("7403.100519: a card played from The Erciyes Fragments goes back into its OWNER's hand", () => {
    const state = dtGame();
    state.seats[0]!.hand = [];
    state.seats[0]!.permanents.push(
      inPlayEntry("The Erciyes Fragments", "ef", "Alice", {
        stored: [{ id: "au9", name: "Anarchist Uprising", owner: "Bob" }],
      }),
    );
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising:basic:V1:au9"], DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    // Bob owns it (it came out of his ash heap): his hand, nobody's ash heap,
    // not Alice's hand, not left on the Fragments.
    expect(inHand(state, "Bob", "au9")).toBe(true);
    expect(inHand(state, "Alice", "au9")).toBe(false);
    for (const s of ["Alice", "Bob", "Carol"]) expect(inAsh(state, s, "au9")).toBe(false);
    expect(seatOf(state, "Alice").permanents.find((p) => p.card.id === "ef")!.stored ?? []).toHaveLength(0);
  });

  it("7404.100519: results are not tallied — Scorn of Adonis burns nothing", () => {
    // Scorn is an action modifier, played by the ACTING minion, which needs the Toreador icon.
    const build = (): GameState => {
      const state = dtGame();
      Object.assign(find(state, "N"), { title: "prince" });
      find(state, "V1").clan = "Toreador";
      state.seats[0]!.hand.push({ id: "sc1", name: "Scorn of Adonis" });
      return state;
    };
    const script: Array<[string, string]> = [
      CALL,
      ["Alice", "play:Scorn of Adonis:basic:V1"],
      ["Carol", "vote:N:against"],
    ];
    const cancelled = build();
    const e1 = new VtesEngine(cancelled, testRegistry);
    drive(e1, cancelled, [...script, ["Bob", "play:Delaying Tactics:basic:M"]]);
    expect(count(cancelled, "ReferendumCancelled")).toBe(1);
    expect(count(cancelled, "VoteCast")).toBe(1);
    expect(seatOf(cancelled, "Carol").pool).toBe(10);
    // CONTROL: without it the same votes DO tally and Carol, who voted against, burns 1.
    const control = build();
    const e2 = new VtesEngine(control, testRegistry);
    drive(e2, control, script);
    expect(count(control, "ReferendumResolved")).toBe(1);
    expect(seatOf(control, "Carol").pool).toBe(9);
  });

  it("7404.100519: results are not tallied — Bribes pays nobody on the tally", () => {
    const build = (): GameState => {
      const state = dtGame();
      Object.assign(find(state, "N"), { title: "prince" });
      state.seats[0]!.hand.push({ id: "br1", name: "Bribes" });
      return state;
    };
    // Alice votes against so the vote is a tie and Anarchist Uprising burns nobody.
    const script: Array<[string, string]> = [
      CALL,
      ["Alice", "play:Bribes"],
      ["Alice", "vote:V1:against"],
      ["Carol", "vote:N:for"],
    ];
    const cancelled = build();
    const e1 = new VtesEngine(cancelled, testRegistry);
    drive(e1, cancelled, [...script, ["Bob", "play:Delaying Tactics:basic:M"]]);
    expect(count(cancelled, "ReferendumCancelled")).toBe(1);
    expect(count(cancelled, "VoteCast")).toBe(2);
    // Alice's own 1 pool from playing Bribes is immediate; Carol's tally payout never comes.
    expect(seatOf(cancelled, "Alice").pool).toBe(11);
    expect(seatOf(cancelled, "Carol").pool).toBe(10);
    // CONTROL: tallied, Carol (voted for, not against) gains 1.
    const control = build();
    const e2 = new VtesEngine(control, testRegistry);
    drive(e2, control, script);
    expect(count(control, "ReferendumResolved")).toBe(1);
    expect(seatOf(control, "Carol").pool).toBe(11);
  });

  it("7405.100519: a referendum granted by a card in play bars THAT copy's action only — another copy of the card still works", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    state.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3 }));
    state.seats[0]!.permanents.push(
      inPlayEntry("Anarch Revolt", "ar1", "Alice"),
      inPlayEntry("Anarch Revolt", "ar2", "Alice"),
    );
    state.seats[1]!.hand.push({ id: "dt1", name: "Delaying Tactics" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "act:Anarch Revolt:ar1:vote:V1"], DT]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    const ids = aliceOptions(engine);
    // The same copy's action is barred for the Methuselah's other minion ...
    expect(ids.some((i) => i.startsWith("act:Anarch Revolt:ar1:"))).toBe(false);
    // ... but the other copy in play still provides its referendum.
    expect(ids.some((i) => i.startsWith("act:Anarch Revolt:ar2:vote:A2"))).toBe(true);
    // Both copies are still in play: nothing burned.
    expect(seatOf(state, "Alice").permanents.filter((p) => p.card.name === "Anarch Revolt")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// The Rack (101536)
// ---------------------------------------------------------------------------

/** Put the turn frame in `seat`'s unlock phase, abilities still to come. */
function unlockPhase(state: GameState, seat: string): GameState {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.unlockDone = false;
  tf.edgeDone = false;
  tf.unlockAbilitiesDone = false;
  tf.unlockOthersDone = [];
  delete tf.contestsDone;
  delete tf.contestsHandled;
  return state;
}

function decisionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

/** Answer the first option whose id contains `want`. */
function answer(engine: VtesEngine, want: string): void {
  const found = engine.decision()?.options.find((o) => o.id.includes(want));
  if (!found) throw new Error(`no option containing "${want}" in: ${decisionIds(engine).join(", ")}`);
  engine.choose(found.id);
}

/** Alice controls The Rack, aimed at `chosen`, in her unlock phase. */
function rackGame(chosen: string, extra: (s: GameState) => void = () => {}): GameState {
  const state = threeSeatGame();
  state.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 1 }));
  state.seats[0]!.permanents.push(inPlayEntry("The Rack", "rk", "Alice", { tags: ["location"], chosen }));
  extra(state);
  return unlockPhase(state, "Alice");
}

const RACK_A2 = "ability:The Rack:rk:A2";

describe("The Rack (101536)", () => {
  it("printed: the chosen vampire can gain 2 blood in its controller's unlock phase — once, and no other vampire", () => {
    const state = rackGame("A2");
    const engine = new VtesEngine(state, testRegistry);
    const ids = decisionIds(engine);
    expect(ids).toContain(RACK_A2);
    expect(ids).not.toContain("ability:The Rack:rk:V1");
    answer(engine, RACK_A2);
    expect(find(state, "A2").blood).toBe(3);
    // Once per unlock phase: the same phase does not offer it again.
    expect(decisionIds(engine)).not.toContain(RACK_A2);
  });

  it("printed: only in ITS controller's unlock phase — not in another Methuselah's, nor in other phases", () => {
    const state = rackGame("A2");
    unlockPhase(state, "Bob");
    const bobs = new VtesEngine(state, testRegistry);
    // Bob's unlock phase: nobody holds a Rack ability to use.
    expect(decisionIds(bobs).some((i) => i.startsWith("ability:The Rack"))).toBe(false);
    const phase = rackGame("A2");
    const tf = phase.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "minion";
    const e2 = new VtesEngine(phase, testRegistry);
    expect(decisionIds(e2).some((i) => i.startsWith("ability:The Rack"))).toBe(false);
  });

  it("printed: the vampire chosen as it is played must be a READY vampire the controller controls", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    state.seats[0]!.minions.push(
      makeMinion("LK", "Alice", { locked: true }),
      makeMinion("TP", "Alice", { inTorpor: true, blood: 1 }),
    );
    state.seats[0]!.hand.push({ id: "rk", name: "The Rack" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:The Rack:-:rk"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // A locked vampire is still ready; a torpid one and Bob's are not choices.
    expect(decisionIds(engine).sort()).toEqual([
      "choice:The Rack:rk:chooseVampire:LK",
      "choice:The Rack:rk:chooseVampire:V1",
    ]);
  });

  it("8144.101536: it does not choose again when the target merely drops out of contention — it waits for the same vampire", () => {
    // Alice's x1 and Bob's x2 are the same vampire: both go out of play.
    const state = rackGame("x1", (s) => {
      s.seats[0]!.minions.push(makeMinion("x1", "Alice", { name: "Rudolf Bruckner", blood: 1 }));
      s.seats[1]!.minions.push(makeMinion("x2", "Bob", { name: "Rudolf Bruckner", blood: 1 }));
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.decision(); // settle: the contest starts
    expect(seatOf(state, "Alice").contested?.map((c) => c.card.id)).toEqual(["x1"]);
    // Pay to keep contesting. Nothing asks Alice to pick another vampire,
    // and no ability is offered for any other vampire either.
    answer(engine, ":pay");
    const ids = decisionIds(engine);
    expect(ids.some((i) => i.includes("chooseVampire"))).toBe(false);
    expect(engine.decision()?.window).not.toBe("choice");
    expect(ids.some((i) => i.startsWith("ability:The Rack"))).toBe(false);
    expect(seatOf(state, "Alice").permanents.find((p) => p.card.id === "rk")!.chosen).toBe("x1");
  });

  it("8147.101536: tracks a target that left by contesting — when it gets back into play The Rack feeds it again", () => {
    const state = rackGame("x1", (s) => {
      s.seats[0]!.minions.push(makeMinion("x1", "Alice", { name: "Rudolf Bruckner", blood: 1 }));
      s.seats[1]!.minions.push(makeMinion("x2", "Bob", { name: "Rudolf Bruckner", blood: 1 }));
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.decision();
    answer(engine, ":pay");
    expect(decisionIds(engine).some((i) => i.startsWith("ability:The Rack"))).toBe(false);
    // Bob yields on his own unlock phase; Alice's x1 is the last claimant ...
    unlockPhase(state, "Bob");
    const bobs = new VtesEngine(state, testRegistry);
    answer(bobs, ":yield");
    expect(seatOf(state, "Alice").contested?.map((c) => c.card.id)).toEqual(["x1"]);
    // ... and comes back in HER next unlock phase, where The Rack finds it.
    unlockPhase(state, "Alice");
    const again = new VtesEngine(state, testRegistry);
    const ids = decisionIds(again);
    expect(seatOf(state, "Alice").contested ?? []).toEqual([]);
    expect(ids).toContain("ability:The Rack:rk:x1");
    answer(again, "ability:The Rack:rk:x1");
    expect(find(state, "x1").blood).toBe(3);
  });

  it("8147.101536: tracks a target that left by Banishment — back in play, it is fed again; while away it is not", () => {
    const state = rackGame("A2");
    const engine = new VtesEngine(state, testRegistry);
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "A2" });
    expect(state.seats[0]!.minions.some((m) => m.id === "A2")).toBe(false);
    expect(decisionIds(engine).some((i) => i.startsWith("ability:The Rack"))).toBe(false);
    // Influenced back into play (same card, same id): the target again.
    const entry = state.seats[0]!.uncontrolled.find((u) => u.card.id === "A2")!;
    state.seats[0]!.uncontrolled = state.seats[0]!.uncontrolled.filter((u) => u !== entry);
    state.seats[0]!.minions.push(entry.card);
    entry.card.inUncontrolledRegion = false;
    expect(decisionIds(engine)).toContain(RACK_A2);
  });

  it("8145.101536: a new copy of the same vampire is NOT the target when the original is burned", () => {
    const state = rackGame("x1", (s) => {
      s.seats[0]!.minions.push(makeMinion("x1", "Alice", { name: "Rudolf Bruckner", blood: 1 }));
    });
    const engine = new VtesEngine(state, testRegistry);
    // CONTROL: while the original is in play it is offered.
    expect(decisionIds(engine)).toContain("ability:The Rack:rk:x1");
    engine.burnMinion("x1");
    state.seats[0]!.minions.push(makeMinion("x3", "Alice", { name: "Rudolf Bruckner", blood: 1 }));
    const ids = decisionIds(engine);
    expect(ids.some((i) => i.startsWith("ability:The Rack"))).toBe(false);
    expect(engine.decision()?.window).not.toBe("choice");
  });

  it("8146.101536: a target in torpor can still be given blood", () => {
    const state = rackGame("A2", (s) => {
      Object.assign(find(s, "A2"), { inTorpor: true, blood: 0 });
    });
    const engine = new VtesEngine(state, testRegistry);
    expect(decisionIds(engine)).toContain(RACK_A2);
    answer(engine, RACK_A2);
    expect(find(state, "A2").blood).toBe(2);
  });

  it("8146.101536: a target that is not controlled (Banished) is not given blood", () => {
    const state = rackGame("A2");
    const engine = new VtesEngine(state, testRegistry);
    expect(decisionIds(engine)).toContain(RACK_A2); // CONTROL: controlled, offered
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "A2" });
    expect(decisionIds(engine).some((i) => i.startsWith("ability:The Rack"))).toBe(false);
  });

  it("8148.101536: if the target is stolen, its NEW controller chooses whether it gains blood in the Rack controller's unlock phase", () => {
    const state = rackGame("A2");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("A2", "Bob");
    expect(find(state, "A2").controller).toBe("Bob");
    // Alice, whose Rack it is, is not the one asked ...
    const alice = engine.decision()!;
    expect(alice.options.some((o) => o.id.startsWith("ability:The Rack"))).toBe(false);
    runTrace(engine, [["Alice", "pass"]]);
    // ... Bob is, in Alice's unlock phase, and he may use it ...
    const bob = engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.map((o) => o.id)).toContain(RACK_A2);
    runTrace(engine, [["Bob", RACK_A2]]);
    expect(find(state, "A2").blood).toBe(3);
  });

  it("8148.101536: ... or decline, and the stolen target gains nothing", () => {
    const state = rackGame("A2");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("A2", "Bob");
    runTrace(engine, [["Alice", "pass"]]);
    expect(engine.decision()!.seat).toBe("Bob");
    runTrace(engine, [["Bob", "pass"]]);
    expect(find(state, "A2").blood).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Frontal Assault (100794)
// ---------------------------------------------------------------------------

/** Alice's minion phase; Bob (W, M) is her prey, Carol (N) her predator's side. */
function faGame(copies = 1): GameState {
  const state = threeSeatGame();
  state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
  for (let i = 0; i < copies; i++) {
    state.seats[0]!.permanents.push(inPlayEntry("Frontal Assault", `fa${i + 1}`, "Alice"));
  }
  return state;
}

function rushIds(state: GameState): string[] {
  return decisionIds(new VtesEngine(state, testRegistry)).filter((i) => i.startsWith("act:Frontal Assault"));
}

describe("Frontal Assault (100794)", () => {
  it("printed: each READY minion you control can enter combat with a minion your prey controls", () => {
    const state = faGame();
    expect(rushIds(state).sort()).toEqual([
      "act:Frontal Assault:fa1:rush:V1:M",
      "act:Frontal Assault:fa1:rush:V1:W",
      "act:Frontal Assault:fa1:rush:V2:M",
      "act:Frontal Assault:fa1:rush:V2:W",
    ]);
    // A locked minion is not ready to act, so it is offered no rush; V1 still is.
    const locked = faGame();
    find(locked, "V2").locked = true;
    expect(rushIds(locked).sort()).toEqual([
      "act:Frontal Assault:fa1:rush:V1:M",
      "act:Frontal Assault:fa1:rush:V1:W",
    ]);
    // Nor is a minion in torpor (it is not in the ready region).
    const torpor = faGame();
    Object.assign(find(torpor, "V2"), { inTorpor: true });
    expect(rushIds(torpor).every((i) => i.includes(":V1:"))).toBe(true);
    expect(rushIds(torpor)).toHaveLength(2);
  });

  it("printed: only against your PREY's minions, and only for the Methuselah who controls it", () => {
    const state = faGame();
    // Carol's N is not Alice's prey: no rush at it.
    expect(rushIds(state).some((i) => i.endsWith(":N"))).toBe(false);
    // Bob does not control the card, so on Bob's turn it offers him nothing.
    const bobsTurn = faGame();
    const tf = bobsTurn.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    expect(rushIds(bobsTurn)).toEqual([]);
  });

  it("printed: gains 1 pool after a ready prey minion is BURNED", () => {
    const state = faGame();
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("W");
    expect(seatOf(state, "Alice").pool).toBe(11);
    // CONTROL: a minion of someone who is not the prey pays nothing.
    engine.burnMinion("N");
    expect(seatOf(state, "Alice").pool).toBe(11);
  });

  it("printed: gains 1 pool after a ready prey minion is SENT TO TORPOR", () => {
    const state = faGame();
    const engine = new VtesEngine(state, testRegistry);
    engine.sendToTorpor("W");
    expect(find(state, "W").inTorpor).toBe(true);
    expect(seatOf(state, "Alice").pool).toBe(11);
    // The minion was READY when it was sent: one already in torpor, burned
    // later, leaves nothing more to pay for.
    engine.burnMinion("W");
    expect(seatOf(state, "Alice").pool).toBe(11);
  });

  it("printed: a prey minion REMOVED from the game was neither burned nor sent to torpor — no pool", () => {
    const state = faGame();
    const engine = new VtesEngine(state, testRegistry);
    engine.removeMinionFromGame("W");
    expect(seatOf(state, "Alice").pool).toBe(10);
    // CONTROL: burning the other prey minion does pay.
    engine.burnMinion("M");
    expect(seatOf(state, "Alice").pool).toBe(11);
  });

  it("printed: in its controller's influence phase it burns itself and 1 pool per ready prey minion", () => {
    const state = faGame();
    Object.assign(find(state, "M"), { inTorpor: true }); // not ready: not counted
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "end"]]); // end the minion phase
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Frontal Assault")).toBe(false);
    expect(seatOf(state, "Alice").pool).toBe(9); // only W is ready: 1 pool
    // CONTROL: both ready is 2 pool.
    const both = faGame();
    runTrace(new VtesEngine(both, testRegistry), [["Alice", "end"]]);
    expect(seatOf(both, "Alice").pool).toBe(8);
  });

  it("printed: it is only burned in ITS controller's influence phase, not another Methuselah's", () => {
    const state = faGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    runTrace(new VtesEngine(state, testRegistry), [["Bob", "end"]]);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Frontal Assault")).toBe(true);
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("7607.100794: two copies stack — each pays 1 pool for a burned prey minion", () => {
    const state = faGame(2);
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("W");
    expect(seatOf(state, "Alice").pool).toBe(12);
    // CONTROL: one copy pays one.
    const single = faGame(1);
    new VtesEngine(single, testRegistry).burnMinion("W");
    expect(seatOf(single, "Alice").pool).toBe(11);
  });

  it("7607.100794: two copies stack — each burns 1 pool per ready prey minion in the influence phase", () => {
    const state = faGame(2);
    runTrace(new VtesEngine(state, testRegistry), [["Alice", "end"]]);
    expect(seatOf(state, "Alice").permanents.filter((p) => p.card.name === "Frontal Assault")).toHaveLength(0);
    expect(seatOf(state, "Alice").pool).toBe(6); // 2 copies x 2 ready minions
  });
});

// ---------------------------------------------------------------------------
// Heroic Might (100913)
// ---------------------------------------------------------------------------

describe("Heroic Might (100913)", () => {
  const potence = (level: "basic" | "superior", extra: Partial<MinionState> = {}) => (s: GameState): void => {
    Object.assign(find(s, "V1"), {
      disciplines: { pot: level, obl: "basic" },
      blood: 9,
      capacity: 10,
      strength: 1,
      ...extra,
    });
  };

  function resolveUnopposed(engine: VtesEngine, state: GameState, playId: string): void {
    const before = count(state, "ActionResolved");
    runTrace(engine, [["Alice", playId]]);
    for (let i = 0; i < 40 && count(state, "ActionResolved") <= before; i++) {
      const dp = engine.decision();
      if (!dp) return;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
  }

  it("printed: +3 stealth action; the bearer gets +1 strength ([pot]) or +2 ([POT]); costs 3 blood", () => {
    for (const [level, strength] of [["basic", 1], ["superior", 2]] as const) {
      const state = threeSeatGame();
      potence(level, { blood: 5 })(state);
      state.seats[0]!.hand.push({ id: "a0", name: "Heroic Might" });
      const engine = new VtesEngine(state, testRegistry);
      resolveUnopposed(engine, state, `play:Heroic Might:${level}:V1:a0`);
      const e = find(state, "V1").attached.find((p) => p.card.id === "a0");
      expect(e?.statics.strength, level).toBe(strength);
      expect(state.eventLog.some((ev) => ev.type === "StealthModified" && ev.delta === 3), level).toBe(true);
      expect(find(state, "V1").blood, level).toBe(2);
    }
  });

  it("printed: burned if the bearer is in torpor — and kept while the bearer is ready", () => {
    const state = threeSeatGame();
    potence("basic", { blood: 5 })(state);
    state.seats[0]!.hand.push({ id: "a0", name: "Heroic Might" });
    const engine = new VtesEngine(state, testRegistry);
    resolveUnopposed(engine, state, "play:Heroic Might:basic:V1:a0");
    const held = (): boolean => find(state, "V1").attached.some((p) => p.card.id === "a0");
    expect(held()).toBe(true);
    engine.sendToTorpor("V1");
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(held()).toBe(false);
  });

  it("printed: strike: burn equipment — offered only against a minion with equipment, and it burns the chosen card", () => {
    const build = (armed: boolean): { state: GameState; engine: VtesEngine } => {
      const state = threeSeatGame();
      potence("basic")(state);
      if (armed) {
        find(state, "W").attached.push({
          card: { id: "gun", name: ".44 Magnum" },
          locked: false,
          usedThisPhase: false,
          statics: {},
          tags: ["equipment"],
        });
      }
      state.seats[0]!.hand.push({ id: "a0", name: "Heroic Might" }, { id: "uc", name: "Umbrous Clutch" });
      const engine = new VtesEngine(state, testRegistry);
      resolveUnopposed(engine, state, "play:Heroic Might:basic:V1:a0");
      find(state, "V1").locked = false;
      runTrace(engine, [["Alice", "play:Umbrous Clutch:basic:V1:W:uc"]]);
      for (let i = 0; i < 40 && engine.decision()?.window !== "combat.chooseStrike"; i++) {
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      return { state, engine };
    };
    const unarmed = build(false);
    expect(decisionIds(unarmed.engine).some((i) => i.startsWith("ability:Heroic Might"))).toBe(false);
    const armed = build(true);
    expect(decisionIds(armed.engine)).toContain("ability:Heroic Might:a0:strike:gun");
    armed.engine.choose("ability:Heroic Might:a0:strike:gun");
    for (let i = 0; i < 60 && armed.state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = armed.engine.decision()!;
      armed.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(armed.state, "W").attached.some((p) => p.card.id === "gun")).toBe(false);
  });

  it("printed: only one Heroic Might per vampire — a second is not offered to the bearer", () => {
    const state = threeSeatGame();
    potence("basic")(state);
    state.seats[0]!.hand.push({ id: "a0", name: "Heroic Might" }, { id: "a1", name: "Heroic Might" });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { pot: "basic" }, blood: 9 }));
    const engine = new VtesEngine(state, testRegistry);
    // CONTROL: before any is on V1, both vampires are offered it.
    let ids = decisionIds(engine);
    expect(ids.some((i) => i.startsWith("play:Heroic Might:basic:V1"))).toBe(true);
    expect(ids.some((i) => i.startsWith("play:Heroic Might:basic:V2"))).toBe(true);
    resolveUnopposed(engine, state, "play:Heroic Might:basic:V1:a0");
    // A real unlock (it also clears the "already played this card" latch,
    // which would hide a second copy for the wrong reason).
    find(state, "V1").locked = false;
    find(state, "V1").playedSinceUnlock = [];
    ids = decisionIds(engine);
    expect(ids.some((i) => i.startsWith("play:Heroic Might:basic:V1"))).toBe(false);
    expect(ids.some((i) => i.startsWith("play:Heroic Might:basic:V2"))).toBe(true);
  });

  it("printed: the second strike of [POT] — 2R damage — is offered at any range, and the basic mode lacks it", () => {
    const build = (level: "basic" | "superior"): { state: GameState; engine: VtesEngine } => {
      const state = threeSeatGame();
      potence(level)(state);
      Object.assign(find(state, "W"), { blood: 8, capacity: 10 });
      state.seats[0]!.hand.push({ id: "a0", name: "Heroic Might" }, { id: "uc", name: "Umbrous Clutch" });
      const engine = new VtesEngine(state, testRegistry);
      resolveUnopposed(engine, state, `play:Heroic Might:${level}:V1:a0`);
      find(state, "V1").locked = false;
      runTrace(engine, [["Alice", "play:Umbrous Clutch:basic:V1:W:uc"]]);
      for (let i = 0; i < 40 && engine.decision()?.window !== "combat.chooseStrike"; i++) {
        const dp = engine.decision()!;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      return { state, engine };
    };
    const sup = build("superior");
    expect(sup.engine.decision()!.window).toBe("combat.chooseStrike");
    expect(decisionIds(sup.engine)).toContain("ability:Heroic Might:a0:rangedstrike");
    const basic = build("basic");
    expect(basic.engine.decision()!.window).toBe("combat.chooseStrike");
    expect(decisionIds(basic.engine).some((i) => i.startsWith("ability:Heroic Might"))).toBe(false);
  });

  /** Superior Heroic Might on V1, a rush on W, optionally Increased Strength first. */
  function ranged(withIncreasedStrength: boolean, strike: "ranged" | "hand"): number {
    const state = threeSeatGame();
    potence("superior")(state);
    Object.assign(find(state, "W"), { blood: 8, capacity: 10, strength: 1 });
    state.seats[0]!.hand.push(
      { id: "a0", name: "Heroic Might" },
      { id: "uc", name: "Umbrous Clutch" },
      { id: "is1", name: "Increased Strength" },
    );
    const engine = new VtesEngine(state, testRegistry);
    resolveUnopposed(engine, state, "play:Heroic Might:superior:V1:a0");
    find(state, "V1").locked = false;
    runTrace(engine, [["Alice", "play:Umbrous Clutch:basic:V1:W:uc"]]);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp || dp.window === "combat.chooseStrike") break;
      const play = withIncreasedStrength && dp.window === "combat.beforeRange"
        ? dp.options.find((o) => o.id.startsWith("play:Increased Strength:basic:V1"))
        : undefined;
      engine.choose((play ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    const want = strike === "ranged" ? "ability:Heroic Might:a0:rangedstrike" : "strike:hand";
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const pick = dp.window === "combat.chooseStrike" && dp.seat === "Alice"
        ? dp.options.find((o) => o.id === want)
        : undefined;
      engine.choose((pick ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    const hit = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
    if (!hit || hit.type !== "DamageInflicted") throw new Error("W took no damage");
    return hit.amount;
  }

  it("printed: the [POT] ranged strike inflicts 2 damage", () => {
    expect(ranged(false, "ranged")).toBe(2);
  });

  it("7699.100913: the strikes it provides are Potence strikes — Increased Strength adds 1 damage to the ranged strike", () => {
    expect(ranged(true, "ranged")).toBe(3);
  });

  it("7699.100913 (negative): Increased Strength does not touch a plain hand strike by the same vampire", () => {
    // Hand strike: strength 1 + 2 from the card = 3, with or without Increased Strength.
    expect(ranged(false, "hand")).toBe(3);
    expect(ranged(true, "hand")).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Priority Contract (101487)
// ---------------------------------------------------------------------------

describe("Priority Contract (101487)", () => {
  /** Alice's master phase: V1 a ready Assamite, Bob (W, M) her prey. */
  function pcGame(extra: (s: GameState) => void = () => {}): GameState {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    find(state, "V1").clan = "Banu Haqim";
    state.seats[0]!.hand.push({ id: "pc", name: "Priority Contract" });
    extra(state);
    return state;
  }

  const plays = (engine: VtesEngine): string[] =>
    decisionIds(engine).filter((i) => i.startsWith("play:Priority Contract"));

  it("printed: the chosen Assamite must be a READY Assamite you control — a non-Assamite or a torpid one is not offered", () => {
    const state = pcGame((s) => {
      s.seats[0]!.minions.push(
        makeMinion("NA", "Alice", { clan: "Ventrue" }),
        makeMinion("TA", "Alice", { clan: "Banu Haqim", inTorpor: true, blood: 1 }),
      );
    });
    expect(plays(new VtesEngine(state, testRegistry)).sort()).toEqual([
      "play:Priority Contract:-:-:V1:M:pc",
      "play:Priority Contract:-:-:V1:W:pc",
    ]);
    // CONTROL: ready Assamites are offered — a second one adds its pairs.
    const two = pcGame((s) => {
      s.seats[0]!.minions.push(makeMinion("A2", "Alice", { clan: "Banu Haqim" }));
    });
    expect(plays(new VtesEngine(two, testRegistry))).toHaveLength(4);
    // With no ready Assamite at all the card is not playable.
    const none = pcGame((s) => {
      find(s, "V1").clan = "Ventrue";
    });
    expect(plays(new VtesEngine(none, testRegistry))).toEqual([]);
  });

  it("printed: it goes on a minion controlled by your PREY — any minion of theirs, torpid or not, and no one else's", () => {
    const state = pcGame((s) => {
      Object.assign(find(s, "M"), { inTorpor: true, blood: 1 });
    });
    const ids = plays(new VtesEngine(state, testRegistry)).sort();
    // Carol's N and Alice's own V1 are not targets; Bob's torpid M is.
    expect(ids).toEqual([
      "play:Priority Contract:-:-:V1:M:pc",
      "play:Priority Contract:-:-:V1:W:pc",
    ]);
  });

  it("printed: a trifle — the master action it spends is gained back", () => {
    const state = pcGame();
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Priority Contract:-:-:V1:W:pc"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("turn frame");
    expect(tf.trifleGained).toBe(true);
    expect(tf.masterActionsLeft).toBe(1);
    expect(find(state, "W").attached.some((p) => p.card.id === "pc")).toBe(true);
    // CONTROL: an ordinary master (The Rack) leaves no action behind.
    const control = pcGame();
    control.seats[0]!.hand = [{ id: "rk", name: "The Rack" }];
    const e2 = new VtesEngine(control, testRegistry);
    runTrace(e2, [
      ["Alice", "play:The Rack:-:rk"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tf2 = control.frames[0]!;
    if (tf2.kind !== "turn") throw new Error("turn frame");
    expect(tf2.masterActionsLeft).toBe(0);
  });

  it("printed: unique — with a copy already controlled, a second is not offered (CONTROL: with none it is)", () => {
    expect(plays(new VtesEngine(pcGame(), testRegistry))).toHaveLength(2);
    const second = pcGame((s) => {
      s.seats[0]!.hand.push({ id: "pc2", name: "Priority Contract" });
      find(s, "W").attached.push(
        inPlayEntry("Priority Contract", "pcx", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
      );
    });
    expect(plays(new VtesEngine(second, testRegistry))).toEqual([]);
  });

  it("printed: only the chosen Assamite can enter combat with the attached minion, as a +1 stealth action", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Banu Haqim";
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Banu Haqim" }));
    find(state, "W").attached.push(
      inPlayEntry("Priority Contract", "pc", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
    );
    const engine = new VtesEngine(state, testRegistry);
    const ids = decisionIds(engine).filter((i) => i.startsWith("act:Priority Contract"));
    expect(ids).toEqual(["act:Priority Contract:pc:rush:V1:W"]);
    engine.choose("act:Priority Contract:pc:rush:V1:W");
    const af = [...state.frames].reverse().find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action frame");
    expect(currentStealth(state, af.actionId)).toBe(1);
  });

  /** The bearer W leaves the ready region by `how`; Alice is asked about the contract. */
  function leaving(how: "burn" | "torpor" | "remove"): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    find(state, "V1").clan = "Banu Haqim";
    find(state, "W").attached.push(
      inPlayEntry("Priority Contract", "pc", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
    );
    const engine = new VtesEngine(state, testRegistry);
    if (how === "burn") engine.burnMinion("W");
    else if (how === "torpor") engine.sendToTorpor("W");
    else engine.removeMinionFromGame("W");
    return { state, engine };
  }

  for (const how of ["burn", "torpor", "remove"] as const) {
    it(`printed: if the attached minion is about to leave the ready region (${how}), you can burn it to gain 3 pool`, () => {
      const { state, engine } = leaving(how);
      const dp = engine.decision()!;
      expect(dp.seat).toBe("Alice");
      const cash = dp.options.find((o) => o.id.startsWith("choice:Priority Contract:pc:cashOut"))!;
      expect(cash).toBeDefined();
      engine.choose(cash.id);
      expect(seatOf(state, "Alice").pool).toBe(13);
      expect(state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached)).some((p) => p.card.id === "pc")).toBe(false);
    });
  }

  it("printed: it is a 'can' — declining keeps the contract and pays nothing", () => {
    const { state, engine } = leaving("torpor");
    runTrace(engine, [["Alice", "pass"]]);
    expect(seatOf(state, "Alice").pool).toBe(10);
    expect(find(state, "W").attached.some((p) => p.card.id === "pc")).toBe(true);
  });

  it("printed: only when the ATTACHED minion leaves — another prey minion going to torpor asks nothing", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Banu Haqim";
    find(state, "W").attached.push(
      inPlayEntry("Priority Contract", "pc", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.sendToTorpor("M");
    expect(engine.decision()!.window).not.toBe("choice");
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  describe("8110.101487: ousted controller", () => {
    function ousting(bearerTorpor: boolean): { state: GameState; engine: VtesEngine } {
      const state = threeSeatGame();
      find(state, "V1").clan = "Banu Haqim";
      if (bearerTorpor) Object.assign(find(state, "W"), { inTorpor: true, blood: 1 });
      find(state, "W").attached.push(
        inPlayEntry("Priority Contract", "pc", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
      );
      seatOf(state, "Bob").pool = 0; // Bob, the prey, is ousted at the next settle
      return { state, engine: new VtesEngine(state, testRegistry) };
    }

    it("8110.101487: the bearer leaves the ready region because ITS controller is ousted — the contract can be burned for 3 pool", () => {
      const { state, engine } = ousting(false);
      const dp = engine.decision()!;
      expect(seatOf(state, "Bob").ousted).toBe(true);
      expect(dp.seat).toBe("Alice");
      const cash = dp.options.find((o) => o.id.startsWith("choice:Priority Contract:pc:cashOut"));
      expect(cash).toBeDefined();
      engine.choose(cash!.id);
      // 10 + 6 for ousting her prey + 3 for the contract.
      expect(seatOf(state, "Alice").pool).toBe(19);
    });

    it("8110.101487: declining pays only the oust", () => {
      const { state, engine } = ousting(false);
      engine.decision();
      runTrace(engine, [["Alice", "pass"]]);
      expect(seatOf(state, "Alice").pool).toBe(16);
    });

    it("8110.101487 (negative): a bearer already in torpor is not leaving the ready region, so nothing is offered", () => {
      const { state, engine } = ousting(true);
      const dp = engine.decision();
      expect(seatOf(state, "Bob").ousted).toBe(true);
      expect(dp?.options.some((o) => o.id.startsWith("choice:Priority Contract")) ?? false).toBe(false);
      expect(seatOf(state, "Alice").pool).toBe(16);
    });

    it("8110.101487 (negative): a contract on a minion of a seat that is NOT ousted is not offered", () => {
      const state = threeSeatGame();
      find(state, "V1").clan = "Banu Haqim";
      find(state, "N").attached.push(
        inPlayEntry("Priority Contract", "pcN", "Alice", { tags: ["Priority Contract", "contract"], chosen: "V1" }),
      );
      seatOf(state, "Bob").pool = 0;
      const engine = new VtesEngine(state, testRegistry);
      const dp = engine.decision();
      expect(seatOf(state, "Bob").ousted).toBe(true);
      expect(dp?.options.some((o) => o.id.startsWith("choice:Priority Contract")) ?? false).toBe(false);
    });
  });
});
