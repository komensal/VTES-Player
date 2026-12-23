/**
 * Verification wave 303 — queued hard cases (Bujo + Delaying Tactics,
 * The Erciyes Fragments on an action card, Shattering Crescendo rebuilt
 * from its printed text with Secure Haven ruling 8269) and the fresh
 * library cards Fleetness, Market Square, Mr. Winthrop, Monkey Wrench,
 * Earth Control, Ecoterrorists, Rewilding, Thing, 47th Street Royals,
 * Deep Ecology, Double Deuce, Eyes of the Wild, Form of the Wolf and
 * Club Illusion (7316.100366). Test names begin with the ruling id
 * (`<number>.<card id>`) of the tasks.md item they close where one
 * exists; "printed:" tests close the card item itself. Assertions the
 * numbers hinge on were break-checked (+1/-1 and clause deletions),
 * recorded in .claude/muse-report.md.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Seen = { seat: string; window: string; ids: string[] };

/** Answer decisions until back at the bare turn frame, taking the
 *  script's head when offered (wave-300 driver). */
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
    else pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "press:end") ?? ids.find((id) => id === "end") ?? ids[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const count = (state: GameState, type: string) => state.eventLog.filter((e) => e.type === type).length;
const inHand = (state: GameState, seat: string, cardId: string) =>
  seatOf(state, seat).hand.some((c) => c.id === cardId);
const inAsh = (state: GameState, seat: string, cardId: string) =>
  (seatOf(state, seat).ashHeap ?? []).some((c) => c.id === cardId);
const anywhereAfter = (state: GameState, cardId: string) =>
  state.seats.some((s) => inHand(state, s.id, cardId) || inAsh(state, s.id, cardId));
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function loc(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return entry(id, name, { tags: ["location"], ...over });
}
function turnFrame(state: GameState) {
  const tf = state.frames.find((f) => f.kind === "turn");
  if (!tf || tf.kind !== "turn") throw new Error("no turn frame");
  return tf;
}
function havenOn(state: GameState, minionId: string, id = "sh1"): void {
  find(state, minionId).attached.push({
    card: { id, name: "Secure Haven" }, locked: false, usedThisPhase: false,
    statics: {
      untargetableByOthers: true,
      playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
    },
    tags: ["Secure Haven", "location", "haven"],
  } as never);
}

// ---------------------------------------------------------------------------
// Bujo (100265) + Delaying Tactics (100519)
// ---------------------------------------------------------------------------

function bujoGame(): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 4 });
  state.seats[0]!.hand.push({ id: "bujo1", name: "Bujo" });
  state.seats[1]!.ashHeap = [{ id: "au9", name: "Anarchist Uprising" }];
  return state;
}
const BUJO: [string, string] = ["Alice", "play:Bujo:basic:V1:au9:bujo1"];

describe("Bujo (100265)", () => {
  it("printed: calls the chosen card's referendum, removes it from the game, +3 votes", () => {
    const state = bujoGame();
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [BUJO, ["Alice", "vote:V1:for"]]);
    expect(state.eventLog.some((e) => e.type === "ReferendumCalled" && e.cardName === "Anarchist Uprising")).toBe(true);
    expect(count(state, "ReferendumResolved")).toBe(1);
    // Anarchist Uprising applied: each Methuselah burns 1 pool per minion.
    expect(state.seats.map((s) => s.pool)).toEqual([9, 8, 9]);
    // The chosen card is gone from every zone (removed from the game).
    expect(anywhereAfter(state, "au9")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au9")).toBe(true);
    // +3 votes: V1 (untitled, so no base votes in this engine's model)
    // casts exactly the 3 Bujo grants.
    const v1vote = state.eventLog.find((e) => e.type === "VoteCast" && e.minion === "V1");
    expect(v1vote).toMatchObject({ count: 3, inFavor: true });
  });

  it("7225.100265: the chosen card provides no +1 calling vote; a discarded political card can still give one", () => {
    const state = bujoGame();
    // A second political action in Alice's hand, discardable for +1 vote.
    state.seats[0]!.hand.push({ id: "au2", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [BUJO, ["Alice", "vote:V1:for"]]);
    // No caller-vote source was ever offered to Alice in polling.
    const alicePolling = seen.filter((s) => s.seat === "Alice" && s.window === "referendum.polling");
    expect(alicePolling.length).toBeGreaterThan(0);
    expect(alicePolling.some((s) => s.ids.some((i) => i.startsWith("vote:caller:")))).toBe(false);
    // CONTROL: the discarded-political-card vote source IS offered (the
    // ordinary hand-card +1 the ruling keeps open).
    expect(alicePolling.some((s) => s.ids.some((i) => i.startsWith("vote:card:au2:")))).toBe(true);
  });

  it("7227.100265 + 7402.100519: Delaying Tactics on a Bujo referendum returns nothing", () => {
    const state = bujoGame();
    state.seats[1]!.hand.push({ id: "dt1", name: "Delaying Tactics" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [BUJO, ["Bob", "play:Delaying Tactics:basic:W"]]);
    expect(count(state, "ReferendumCancelled")).toBe(1);
    expect(count(state, "ReferendumResolved")).toBe(0);
    // Not returned to anyone's hand and not in any ash heap: removed.
    expect(anywhereAfter(state, "au9")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au9")).toBe(true);
    // Delaying still unlocks the acting vampire and bars the repeat.
    expect(find(state, "V1").locked).toBe(false);
    const ids = engine.decision()?.options.map((o) => o.id) ?? [];
    expect(ids.some((i) => i.startsWith("play:Bujo"))).toBe(false);
  });

  it("7226.100265: cannot choose a political action that cannot be played anymore (once-per-game Reins of Power already called)", () => {
    const state = bujoGame();
    state.seats[1]!.ashHeap!.push({ id: "rp1", name: "Reins of Power" });
    // CONTROL: not yet called this game, it is choosable.
    const open = new VtesEngine(state, testRegistry);
    expect(open.decision()!.options.some((o) => o.id === "play:Bujo:basic:V1:rp1:bujo1")).toBe(true);
    // The ruling's own thread [LSJ 20050308]: a Reins of Power already
    // called this game cannot be called again via Bujo, though Bujo does
    // not "play" it. (The Veles' Hunt bar is the same principle, but a
    // Ravnos could never meet Veles' Gangrel requirement anyway.)
    state.eventLog.push({
      type: "CardPlayed", cardId: "rp0", name: "Reins of Power",
      seat: "Bob", minion: "W", mode: "basic",
    });
    const barred = new VtesEngine(state, testRegistry);
    const ids = barred.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i === "play:Bujo:basic:V1:rp1:bujo1")).toBe(false);
    // The ordinary card in the same ash heap is still choosable.
    expect(ids.some((i) => i === "play:Bujo:basic:V1:au9:bujo1")).toBe(true);
  });

  it("printed: only another Methuselah's ash heap, only by a Ravnos meeting the chosen card's requirements", () => {
    const state = bujoGame();
    // Alice's OWN ash heap card is not choosable.
    state.seats[0]!.ashHeap = [{ id: "auOwn", name: "Anarchist Uprising" }];
    // A chosen card whose requirement V1 does not meet (Empires Fall needs
    // a Sabbat vampire) is not choosable; granting it makes it choosable.
    // (Charming Lobby is an Action, not a political action CARD, so it is
    // never choosable [LSJ 20070927] — asserted below and in wave-393.)
    state.seats[1]!.ashHeap!.push({ id: "cl9", name: "Empires Fall" });
    const engine = new VtesEngine(state, testRegistry);
    let ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":auOwn:"))).toBe(false);
    expect(ids.some((i) => i.includes(":cl9:"))).toBe(false);
    expect(ids.some((i) => i.includes(":au9:"))).toBe(true);
    find(state, "V1").sect = "sabbat";
    ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":cl9:"))).toBe(true);
    state.seats[1]!.ashHeap!.push({ id: "cl8", name: "Charming Lobby" });
    ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":cl8:"))).toBe(false);
    // A non-Ravnos cannot play Bujo at all.
    find(state, "V1").clan = "Toreador";
    ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.startsWith("play:Bujo"))).toBe(false);
  });

  it("printed: a blocked Bujo removes nothing and calls no referendum", () => {
    const state = bujoGame();
    find(state, "M").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [BUJO, ["Bob", "block:M"]]);
    expect(count(state, "BlockSucceeded")).toBe(1);
    expect(count(state, "ReferendumCalled")).toBe(0);
    expect(inAsh(state, "Bob", "au9")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au9")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The Erciyes Fragments (100656) — action cards burned off the store
// ---------------------------------------------------------------------------

describe("The Erciyes Fragments (100656) on an action card", () => {
  function erciyesGame(): GameState {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    state.seats[0]!.hand = [];
    state.seats[0]!.permanents.push(entry("ef", "The Erciyes Fragments", {
      controller: "Alice",
      tags: ["The Erciyes Fragments"],
      stored: [{ id: "au9", name: "Anarchist Uprising", owner: "Bob" }],
    }));
    return state;
  }

  it("printed: a political action played from the Fragments is removed from the game when burned, not filed in the acting seat's ash heap", () => {
    const state = erciyesGame();
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising:basic:V1:au9"]]);
    expect(count(state, "ReferendumResolved")).toBe(1);
    expect(anywhereAfter(state, "au9")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au9")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "au9")).toBe(false);
    expect(seatOf(state, "Alice").permanents.find((p) => p.card.id === "ef")!.stored ?? []).toHaveLength(0);
  });

  it("printed: a BLOCKED action played from the Fragments is likewise removed, never filed", () => {
    const state = erciyesGame();
    find(state, "M").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising:basic:V1:au9"], ["Bob", "block:M"]]);
    expect(count(state, "BlockSucceeded")).toBe(1);
    expect(count(state, "ReferendumCalled")).toBe(0);
    expect(anywhereAfter(state, "au9")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au9")).toBe(true);
  });

  it("CONTROL: the same political action played from hand burns into its player's ash heap as usual", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Anarchist Uprising:basic:V1:au1"]]);
    expect(count(state, "ReferendumResolved")).toBe(1);
    expect(inAsh(state, "Alice", "au1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "au1")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Shattering Crescendo (101761), rebuilt
// ---------------------------------------------------------------------------

function shatteringGame(disc: Record<string, "basic" | "superior"> = { pro: "basic", mel: "superior" }): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: disc, blood: 4 });
  Object.assign(find(state, "W"), { blood: 5 });
  Object.assign(find(state, "M"), { blood: 5 });
  state.seats[0]!.hand.push({ id: "sc1", name: "Shattering Crescendo" });
  return state;
}

describe("Shattering Crescendo (101761)", () => {
  it("printed [pro]: 1 unpreventable damage on an ally; vampires are not targets", () => {
    const state = shatteringGame();
    state.seats[2]!.minions.push(makeAlly("AL", "Carol", 2, { name: "AL" }));
    const engine = new VtesEngine(state, testRegistry);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("play:Shattering Crescendo:basic:V1:pro:AL:sc1");
    // No [pro] option targets a vampire (W, M, N).
    expect(ids.some((i) => i.startsWith("play:Shattering Crescendo:basic:V1:pro:W"))).toBe(false);
    drive(engine, state, [["Alice", "play:Shattering Crescendo:basic:V1:pro:AL:sc1"]]);
    expect(find(state, "AL").blood).toBe(1);
    expect(find(state, "V1").blood).toBe(3); // 1 blood cost at resolution
    expect(find(state, "V1").locked).toBe(true);
    expect(inAsh(state, "Alice", "sc1")).toBe(true);
  });

  it("printed [pro]: 1 damage on a retainer burns life, not the bearer's blood", () => {
    const state = shatteringGame();
    find(state, "W").attached.push(entry("ret", "Mr. Winthrop", { life: 2, tags: ["mortal"] }));
    const engine = new VtesEngine(state, testRegistry);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("play:Shattering Crescendo:basic:V1:pro:ret:sc1");
    drive(engine, state, [["Alice", "play:Shattering Crescendo:basic:V1:pro:ret:sc1"]]);
    const ret = find(state, "W").attached.find((p) => p.card.id === "ret")!;
    expect(ret.life).toBe(1);
    expect(find(state, "W").blood).toBe(5);
  });

  it("8307.101761: [mel] cannot be announced without a second Shattering Crescendo in hand; discarding it deals 3 (superior)", () => {
    const state = shatteringGame();
    const engine = new VtesEngine(state, testRegistry);
    let ids = engine.decision()!.options.map((o) => o.id);
    // No second copy: no [mel]/[MEL] option at all (and no [pro] target
    // exists in this fixture either).
    expect(ids.some((i) => i.includes("Shattering Crescendo") && i.includes(":mel:"))).toBe(false);
    state.seats[0]!.hand.push({ id: "sc2", name: "Shattering Crescendo" });
    ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":mel:"))).toBe(true);
    // One- and two-minion sets from a single Methuselah are offered.
    expect(ids.some((i) => i.includes(":W|M:"))).toBe(true);
    expect(ids.some((i) => i.includes(":W:sc"))).toBe(true);
    drive(engine, state, [["Alice", "play:Shattering Crescendo:superior:V1:mel:W|M:sc2"]]);
    // 3 unpreventable damage each (superior), both of Bob's minions.
    expect(find(state, "W").blood).toBe(2);
    expect(find(state, "M").blood).toBe(2);
    // The discarded copy is in the ash heap; the played card burned there too.
    expect(inAsh(state, "Alice", "sc2")).toBe(true);
    expect(inAsh(state, "Alice", "sc1")).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("8307.101761: basic [mel] deals exactly 2 to a single chosen minion", () => {
    const state = shatteringGame({ mel: "basic" });
    state.seats[0]!.hand.push({ id: "sc2", name: "Shattering Crescendo" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Shattering Crescendo:basic:V1:mel:W:sc2"]]);
    expect(find(state, "W").blood).toBe(3); // 5 − 2
    expect(find(state, "M").blood).toBe(5);
    expect(inAsh(state, "Alice", "sc2")).toBe(true);
  });

  it("8307.101761: basic [mel] deals 2 each, and the discard is paid even when blocked (no damage then)", () => {
    const state = shatteringGame({ mel: "basic" });
    state.seats[0]!.hand.push({ id: "sc2", name: "Shattering Crescendo" });
    find(state, "M").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "play:Shattering Crescendo:basic:V1:mel:W|M:sc2"],
      ["Bob", "block:M"],
    ]);
    expect(count(state, "BlockSucceeded")).toBe(1);
    expect(find(state, "W").blood).toBe(5);
    expect(find(state, "M").blood).toBe(4); // 1 hand-strike damage in the combat, no Crescendo damage
    expect(inAsh(state, "Alice", "sc2")).toBe(true);
  });

  it("8269.101711: a Secure Haven bars its bearer from the [mel] choice; others remain choosable", () => {
    const state = shatteringGame();
    state.seats[0]!.hand.push({ id: "sc2", name: "Shattering Crescendo" });
    const engine = new VtesEngine(state, testRegistry);
    // CONTROL: without a haven, W is in the choice set.
    let ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":mel:") && i.includes("W"))).toBe(true);
    havenOn(state, "W");
    ids = engine.decision()!.options.map((o) => o.id);
    const mel = ids.filter((i) => i.includes(":mel:"));
    expect(mel.length).toBeGreaterThan(0);
    expect(mel.some((i) => i.includes("W") && i.split(":").includes("W"))).toBe(false);
    expect(mel.some((i) => i.includes(":M:") || i.includes(":M|") || i.endsWith(":M:sc1") || i.includes("M:sc"))).toBe(true);
    drive(engine, state, [["Alice", "play:Shattering Crescendo:superior:V1:mel:M:sc2"]]);
    expect(find(state, "W").blood).toBe(5);
    expect(find(state, "M").blood).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Fresh cards: the clauses earlier tests did not pin
// ---------------------------------------------------------------------------

describe("Fleetness (100747)", () => {
  it("printed [CEL]: enter combat with a locked minion, 1 optional maneuver, 1 blood", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.disciplines = { cel: "superior" };
    alice.minions[0]!.blood = 4;
    alice.hand.push({ id: "fl1", name: "Fleetness" });
    find(state, "W").locked = true;
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "play:Fleetness:superior:V1:W:fl1"],
      ["Alice", "maneuver:credit"],
    ]);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    // The maneuver credit was there to spend (range step) and moved range.
    expect(seen.some((s) => s.ids.includes("maneuver:credit"))).toBe(true);
    expect(state.eventLog.some((e) => e.type === "RangeSet" && e.range === "long")).toBe(true);
    expect(find(state, "V1").blood).toBe(3); // cost paid on success
    expect(state.eventLog.some((e) => e.type === "CardBurned" && e.cardId === "fl1")).toBe(true);
    // "+1 stealth action": the superior mode's inherent stealth is exactly 1.
    const stealthEv = state.eventLog.filter((e) => e.type === "StealthModified" && e.source === "Fleetness");
    expect(stealthEv).toHaveLength(1);
    expect(stealthEv[0]).toMatchObject({ delta: 1 });
  });
});

describe("Market Square (101171)", () => {
  it("printed: gives +1 intercept only to a Banu Haqim the controller controls", () => {
    const state = threeSeatGame();
    const bob = state.seats[1]!;
    // M is NOT Banu Haqim in this fixture (control: the clan-sect test
    // has the same trace succeed for a Banu Haqim M).
    bob.permanents.push(loc("ms0", "Market Square"));
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "hunt:V1"],
      ["Bob", "block:M"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Market Square")))).toBe(false);
    expect(count(state, "BlockFailed")).toBe(1);
    expect(bob.permanents[0]!.locked).toBe(false);
  });

  it("printed: exactly +1 — a Banu Haqim blocker still fails against 2 stealth (the +1 case is clan-sect's)", () => {
    const state = threeSeatGame();
    const bob = state.seats[1]!;
    bob.minions.find((x) => x.id === "M")!.clan = "Banu Haqim";
    bob.permanents.push(loc("ms0", "Market Square"));
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic" } });
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    const engine = new VtesEngine(state, testRegistry);
    // Market Square first (+1 = hunt's 1 stealth, so more stealth is
    // needed and offered), then Lost in Crowds makes it 2 vs 1.
    drive(engine, state, [
      ["Alice", "hunt:V1"],
      ["Bob", "block:M"],
      ["Bob", "ability:Market Square"],
      ["Alice", "play:Lost in Crowds"],
    ]);
    expect(count(state, "BlockFailed")).toBe(1);
    expect(bob.permanents[0]!.locked).toBe(true); // he did lock it to try
  });
});

describe("Mr. Winthrop (101249) in play", () => {
  it("printed: the employer gets +1 intercept — enough to block a stealthed bleed", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.hand.push({ id: "mw1", name: "Mr. Winthrop" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Mr. Winthrop"]]);
    const mw = find(state, "V1").attached.find((p) => p.card.name === "Mr. Winthrop")!;
    expect(mw.life).toBe(1);
    expect(mw.statics.intercept).toBe(1);
    // Carol's turn (later, in game time); she bleeds Alice (her prey)
    // and buys +1 stealth. Employing locked V1 this turn; the scenario
    // is on a later turn, so she is ready again.
    find(state, "V1").locked = false;
    turnFrame(state).seat = "Carol";
    Object.assign(find(state, "N"), { disciplines: { obf: "basic" } });
    state.seats[2]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    drive(engine, state, [
      ["Carol", "bleed:N"],
      ["Alice", "block:V1"],
      ["Carol", "play:Lost in Crowds:basic"],
    ]);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "V1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("CONTROL: without Winthrop the same block attempt fails", () => {
    const state = threeSeatGame();
    turnFrame(state).seat = "Carol";
    Object.assign(find(state, "N"), { disciplines: { obf: "basic" } });
    state.seats[2]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Carol", "bleed:N"],
      ["Alice", "block:V1"],
      ["Carol", "play:Lost in Crowds:basic"],
    ]);
    expect(count(state, "BlockFailed")).toBe(1);
    expect(seatOf(state, "Alice").pool).toBe(9);
  });
});

describe("Monkey Wrench (101239)", () => {
  function wrenchGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    find(state, "V1").sect = "anarch";
    state.seats[0]!.hand = [{ id: "mw", name: "Monkey Wrench" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: X=1 adds exactly 1 bleed, X=2 exactly 2 (X=3 and the 1..3 cap are pinned in last-equipment-modifiers)", () => {
    for (const [x, pool] of [[1, 8], [2, 7]] as const) {
      const { state, engine } = wrenchGame();
      drive(engine, state, [
        ["Alice", "bleed:V1"],
        ["Alice", `play:Monkey Wrench:basic:V1:${x}:mw`],
      ]);
      expect(seatOf(state, "Bob").pool).toBe(pool); // bleed 1 + X
    }
  });
});

describe("Earth Control (100600)", () => {
  it("printed: [pro] is +1 stealth, [PRO] is +2 stealth, each for 1 blood", () => {
    for (const [level, delta] of [["basic", 1], ["superior", 2]] as const) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { disciplines: { pro: level }, blood: 3 });
      state.seats[0]!.hand.push({ id: "ec1", name: "Earth Control" });
      const engine = new VtesEngine(state, testRegistry);
      drive(engine, state, [
        ["Alice", "bleed:V1"],
        ["Bob", "block:M"],
        ["Alice", `play:Earth Control:${level}`],
      ]);
      const ev = state.eventLog.find((e) => e.type === "StealthModified" && e.source === "Earth Control");
      expect(ev).toMatchObject({ delta });
      expect(find(state, "V1").blood).toBe(2);
      expect(count(state, "BlockFailed")).toBe(1);
    }
  });
});

describe("Ecoterrorists (100609)", () => {
  it("printed: lock during the influence phase to add 1 blood to a Gangrel uncontrolled", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.pool = 10;
    alice.hand.push({ id: "eco1", name: "Ecoterrorists" });
    alice.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Gangrel", capacity: 5, blood: 0 }), counters: 0 });
    alice.uncontrolled.push({ card: makeMinion("X", "Alice", { clan: "Ventrue", capacity: 5, blood: 0 }), counters: 0 });
    const tf = turnFrame(state);
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    // The printed Gangrel icon: with no Gangrel controlled the master
    // cannot be played; with one it can.
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Ecoterrorists"))).toBe(false);
    find(state, "V1").clan = "Gangrel";
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Ecoterrorists"))).toBe(true);
    drive(engine, state, [["Alice", "play:Ecoterrorists"]]);
    expect(alice.pool).toBe(8); // 2 pool on play
    const eco = alice.permanents.find((p) => p.card.id === "eco1")!;
    // Not in the master phase…
    expect(engine.decision()?.options.some((o) => o.id.startsWith("ability:Ecoterrorists"))).toBe(false);
    // …only in the influence phase, only for the Gangrel.
    tf.phase = "influence";
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("ability:Ecoterrorists:eco1:U");
    expect(ids.some((i) => i.startsWith("ability:Ecoterrorists") && i.includes(":X"))).toBe(false);
    drive(engine, state, [["Alice", "ability:Ecoterrorists:eco1:U"]], () => alice.uncontrolled[0]!.counters === 1);
    expect(alice.uncontrolled.find((u) => u.card.id === "U")!.counters).toBe(1);
    expect(alice.uncontrolled.find((u) => u.card.id === "X")!.counters).toBe(0);
    expect(eco.locked).toBe(true);
    // Locked: no second use this phase.
    expect(engine.decision()?.options.some((o) => o.id.startsWith("ability:Ecoterrorists"))).toBe(false);
  });
});

describe("Rewilding (101632)", () => {
  function rewildingGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Gangrel", blood: 4 });
    state.seats[0]!.hand.push({ id: "rw1", name: "Rewilding" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: burning Carol's location burns 2 pool from CAROL (its controller), directed at her", () => {
    const { state, engine } = rewildingGame();
    state.seats[2]!.permanents.push(loc("cloc", "Alamut"));
    const seen = drive(engine, state, [["Alice", "play:Rewilding:basic:V1:cloc:rw1"]]);
    expect(state.seats[2]!.permanents.some((p) => p.card.id === "cloc")).toBe(false);
    // Burned, not stolen: it is in nobody's permanents and in Carol's ash heap.
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "cloc")).toBe(false);
    expect(inAsh(state, "Carol", "cloc")).toBe(true);
    expect(seatOf(state, "Carol").pool).toBe(8);
    expect(seatOf(state, "Alice").pool).toBe(10);
    expect(seatOf(state, "Bob").pool).toBe(10);
    // Directed: only Carol was ever offered the block.
    expect(seen.some((s) => s.seat === "Carol" && s.ids.some((i) => i.startsWith("block:")))).toBe(true);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("block:")))).toBe(false);
  });

  it("printed: a successful block leaves the location and every pool untouched; a non-Gangrel cannot act", () => {
    const { state, engine } = rewildingGame();
    state.seats[1]!.permanents.push(loc("bloc", "Alamut"));
    find(state, "W").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    drive(engine, state, [
      ["Alice", "play:Rewilding:basic:V1:bloc:rw1"],
      ["Bob", "block:W"],
    ]);
    expect(count(state, "BlockSucceeded")).toBe(1);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "bloc")).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(10);

    const other = rewildingGame();
    find(other.state, "V1").clan = "Ventrue";
    other.state.seats[1]!.permanents.push(loc("bloc", "Alamut"));
    expect(other.engine.decision()!.options.some((o) => o.id.startsWith("play:Rewilding"))).toBe(false);
  });
});

describe("Thing (101972)", () => {
  it("printed: +1 stealth action; the Gangrel icon is required", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Gangrel", capacity: 5, blood: 0 }), counters: 0 });
    alice.hand.push({ id: "th1", name: "Thing" });
    find(state, "V1").clan = "Gangrel";
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Thing:basic:V1:U"]]);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(alice.uncontrolled[0]!.counters).toBe(2);

    const other = threeSeatGame();
    other.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Gangrel", capacity: 5, blood: 0 }), counters: 0 });
    other.seats[0]!.hand.push({ id: "th1", name: "Thing" });
    find(other, "V1").clan = "Ventrue";
    expect(new VtesEngine(other, testRegistry).decision()!.options.some((o) => o.id.startsWith("play:Thing"))).toBe(false);
  });
});

describe("47th Street Royals (102217)", () => {
  it("printed: burns to reduce a 4 bleed by exactly 3, against its controller only", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { bleedAmount: 4 });
    state.seats[1]!.minions.push(makeAlly("sr1", "Bob", 2, {
      name: "47th Street Royals", strength: 1, bleedAmount: 0,
      attached: [entry("sr1", "47th Street Royals")],
    }));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "ability:47th Street Royals"],
    ]);
    expect(seatOf(state, "Bob").pool).toBe(9); // 4 − 3
    expect(state.seats[1]!.minions.some((m) => m.id === "sr1")).toBe(false);

    // Negative space: Bob himself bleeds Carol — the bleed is not
    // against Bob, so his Royals are never offered and stay in play.
    const other = threeSeatGame();
    turnFrame(other).seat = "Bob";
    other.seats[1]!.minions.push(makeAlly("sr1", "Bob", 2, {
      name: "47th Street Royals", strength: 1, bleedAmount: 0,
      attached: [entry("sr1", "47th Street Royals")],
    }));
    const e2 = new VtesEngine(other, testRegistry);
    const seen = drive(e2, other, [["Bob", "bleed:W"]]);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("ability:47th Street Royals")))).toBe(false);
    expect(other.seats[1]!.minions.some((m) => m.id === "sr1")).toBe(true);
    expect(seatOf(other, "Carol").pool).toBe(9);
  });
});

describe("Deep Ecology (102219)", () => {
  it("printed [ani]: +2 intercept during an action directed at you breaks a 2-stealth bleed", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic", pro: "basic" }, blood: 4 });
    Object.assign(find(state, "M"), { disciplines: { ani: "basic" }, sect: "anarch", blood: 4 });
    // M's Sport Bike makes his printed intercept 1, so each of Alice's
    // stealth buys is "needed" (p. 26) and offered.
    find(state, "M").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" }, { id: "ec", name: "Earth Control" });
    state.seats[1]!.hand.push({ id: "de", name: "Deep Ecology" });
    const engine = new VtesEngine(state, testRegistry);
    // The [ani] intercept is played by the BLOCKER during the attempt,
    // after Alice buys her stealth (the Elder Intervention shape).
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:M"],
      ["Alice", "play:Lost in Crowds"],
      ["Alice", "play:Earth Control:basic"],
      ["Bob", "play:Deep Ecology:basic:M:intercept"],
    ], () => state.eventLog.some((e) => e.type === "CombatBegan"));
    // Exactly +2: bike 1 + Deep Ecology 2 = 3 intercept against 2 stealth.
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    expect(announced.type === "ActionAnnounced" ? currentIntercept(state, announced.actionId, "M") : undefined).toBe(3);
    drive(engine, state, []);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("printed: the [ani] mode needs Animalism — a [pro]-only vampire is offered unlock, not intercept", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "M"), { disciplines: { pro: "basic" }, sect: "anarch", locked: true, blood: 3 });
    state.seats[1]!.hand.push({ id: "de", name: "Deep Ecology" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes("Deep Ecology") && i.includes("unlock"))).toBe(true);
    expect(ids.some((i) => i.includes("Deep Ecology") && i.includes("intercept"))).toBe(false);
  });
});

describe("Double Deuce (102220)", () => {
  function ddGame(life: number, turnSeat = "Alice"): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(makeAlly("dd1", "Alice", life, {
      name: "Double Deuce", capacity: 3, strength: 1, bleedAmount: 1,
      attached: [entry("dd1", "Double Deuce", { statics: { stealth: 1 }, tags: ["werewolf"] })],
    }));
    const tf = turnFrame(state);
    tf.seat = turnSeat;
    tf.phase = "unlock";
    tf.unlockDone = false;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: gains 1 life at 2 or fewer during his controller's unlock phase — 1→2 here, 3 stays 3, another seat's phase does nothing", () => {
    const one = ddGame(1);
    one.engine.decision();
    expect(find(one.state, "dd1").blood).toBe(2);

    const three = ddGame(3);
    three.engine.decision();
    expect(find(three.state, "dd1").blood).toBe(3);

    const wrongTurn = ddGame(2, "Bob");
    wrongTurn.engine.decision();
    expect(find(wrongTurn.state, "dd1").blood).toBe(2);
  });

  it("printed: recruited by a Gangrel for 2 pool as a 3-life 1/1 werewolf with +1 stealth", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Gangrel";
    state.seats[0]!.hand.push({ id: "dd1", name: "Double Deuce" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Double Deuce"]]);
    const dd = find(state, "dd1");
    expect(dd.kind).toBe("ally");
    expect({ blood: dd.blood, strength: dd.strength, bleed: dd.bleedAmount }).toEqual({ blood: 3, strength: 1, bleed: 1 });
    expect(seatOf(state, "Alice").pool).toBe(8); // printed pool cost 2
    expect(find(state, "V1").blood).toBe(2); // printed blood cost: none
    const self = dd.attached.find((p) => p.card.name === "Double Deuce")!;
    expect(self.tags).toContain("werewolf");
    expect(self.statics.stealth).toBe(1);
  });
});

describe("Eyes of the Wild (102222)", () => {
  function eyesGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { obf: "basic", pro: "basic" }, blood: 4 });
    Object.assign(find(state, "M"), { clan: "Gangrel", locked: true, blood: 4 });
    state.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" }, { id: "ec", name: "Earth Control" });
    state.seats[1]!.hand.push({ id: "ew1", name: "Eyes of the Wild" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: may burn 1 blood for +1 intercept REPEATEDLY during the action", () => {
    const { state, engine } = eyesGame();
    // Stealth modifiers are offered only when needed (p. 26), so the
    // burns and Alice's stealth buys interleave: each burn makes the
    // block live again, each buy answers it.
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:Eyes of the Wild:basic:M"],
      ["Alice", "play:Lost in Crowds"],
      ["Bob", "burn:intercept:M"],
      ["Alice", "play:Earth Control:basic"],
      ["Bob", "burn:intercept:M"],
    ]);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M")).toBe(true);
    // 4 − 2 burns − 1 hand-strike damage in the combat that followed.
    expect(find(state, "M").blood).toBe(1);
  });

  it("printed: locked after resolution if it did not block (the failed attempt re-locks)", () => {
    const { state, engine } = eyesGame();
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "play:Eyes of the Wild:basic:M"],
      ["Alice", "play:Lost in Crowds"],
    ]);
    expect(count(state, "BlockFailed")).toBe(1);
    expect(seatOf(state, "Bob").pool).toBe(9); // the bleed landed
    expect(find(state, "M").locked).toBe(true);
    const unlocks = state.eventLog.filter((e) => e.type === "MinionUnlocked" && e.minion === "M");
    expect(unlocks.length).toBeGreaterThanOrEqual(1); // Eyes unlocked him to attempt
  });

  it("printed: only a locked Gangrel — unlocked or non-Gangrel is not offered", () => {
    for (const tweak of [
      (s: GameState) => Object.assign(find(s, "M"), { locked: false }),
      (s: GameState) => Object.assign(find(s, "M"), { clan: "Brujah" }),
    ]) {
      const { state, engine } = eyesGame();
      tweak(state);
      // Positive control for the same tweaked fixture shape is the locked
      // Gangrel in the tests above, where Eyes IS offered and played.
      const seen = drive(engine, state, [["Alice", "bleed:V1"]], () => {
        const dp = engine.decision();
        return !!dp && dp.seat === "Bob" && dp.window === "action.effects";
      });
      expect(seen.some((s) => s.ids.some((i) => i.startsWith("play:Eyes of the Wild")))).toBe(false);
    }
  });
});

describe("Form of the Wolf (102225)", () => {
  function wolfGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.strength = 1;
    v1.disciplines = { pro: "superior" };
    Object.assign(find(state, "W"), { blood: 5, capacity: 5 });
    state.seats[0]!.hand.push({ id: "fw1", name: "Form of the Wolf" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: only usable before range is determined — absent once strikes are being chosen", () => {
    const { engine } = wolfGame();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const beforeRange = engine.decision()!;
    expect(beforeRange.window).toBe("combat.beforeRange");
    expect(beforeRange.options.some((o) => o.id.startsWith("play:Form of the Wolf:superior"))).toBe(true);
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // finish before range
      ["Alice", "pass"], ["Bob", "pass"], // range → close
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before strikes
    ]);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.startsWith("play:Form of the Wolf"))).toBe(false);
  });

  it("printed [PRO]: +1 strength and 1 optional press — the press buys a second round", () => {
    const { state, engine } = wolfGame();
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "play:Form of the Wolf:superior"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as-played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // finish before range
      ["Alice", "pass"], ["Bob", "pass"], // range → close
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before strikes
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
      ["Alice", "pass"], ["Bob", "pass"], // damage (W takes 2)
    ]);
    expect(find(state, "W").blood).toBe(3);
    const press = engine.decision()!;
    expect(press.options.some((o) => o.id === "press:continue")).toBe(true);
    runTrace(engine, [["Alice", "press:continue"]]);
    drive(engine, state, []); // round 2 plays out on passes/strikes
    expect(find(state, "W").blood).toBe(1); // a second boosted strike landed
  });

  it("printed [PRO]: the optional press is for THIS COMBAT — a per-round press spent first leaves it for round 2", () => {
    const { state, engine } = wolfGame();
    // Alice also gains a PER-ROUND press this round (Resist Earth's
    // Grasp [cel] maneuver mode). Press spending drains per-round
    // credits before combat ones, so round 1's continue spends the
    // per-round press and Form's combat press survives into round 2 —
    // where a merely per-round Form credit would have been reset away.
    Object.assign(find(state, "V1"), { disciplines: { pro: "superior", cel: "basic" }, blood: 5 });
    state.seats[0]!.hand.push({ id: "reg1", name: "Resist Earth's Grasp" });
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", "play:Form of the Wolf:superior"],
      ["Alice", "play:Resist Earth's Grasp:basic:V1:maneuver"],
      ["Alice", "press:continue"], // round-1 press spends the per-round credit
    ], () => {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (!cf || cf.kind !== "combat" || cf.round < 2) return false;
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.window === "combat.press";
    });
    // Round 2 press step: the combat-scoped credit is still offerable…
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.press");
    expect(dp.options.some((o) => o.id === "press:continue")).toBe(true);
    // …and spending it buys round 3: the press passes to Bob in the
    // same press window with the continuation accepted.
    runTrace(engine, [["Alice", "press:continue"]]);
    const after = engine.decision();
    expect(after?.window).toBe("combat.press");
    expect(after?.seat).toBe("Bob");
  });
});

describe("Club Illusion (100366)", () => {
  it("7316.100366: the +1 bleed does NOT make the action an action requiring an Anarch", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", blood: 4 });
    state.seats[0]!.permanents.push(loc("ci", "Club Illusion"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    runTrace(engine, [["Alice", "ability:Club Illusion:ci:bleed"]]);
    // The Club bonus landed…
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Club Illusion" && e.delta === 1)).toBe(true);
    // …but the action still requires no sect: a plain bleed names no card
    // (the sect requirement rides on the ActionAnnounced event).
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    expect(announced.type === "ActionAnnounced" ? announced.cardSects : undefined).toBeUndefined();
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(8); // bleed 1 + Club 1
  });

  it("7316.100366 CONTROL: an action CARD requiring an Anarch does stamp the action (Line Brawl)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", blood: 4, disciplines: { pre: "basic" } });
    state.seats[0]!.hand.push({ id: "lb1", name: "Line Brawl" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Line Brawl"))!;
    runTrace(engine, [
      ["Alice", play.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ]);
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced" && e.cardName === "Line Brawl")!;
    expect(announced.type === "ActionAnnounced" ? announced.cardSects : undefined).toEqual(["anarch"]);
  });
});

// ---------------------------------------------------------------------------
// Reviewer break-checks (wave 303 follow-up): each test below fails under
// the named spec break; breaks themselves are recorded in
// .claude/muse-report.md. Clan requirements are derived from the printed
// icon (withPrintedClan, cards.ts) — deleting spec.requiresClan is a
// no-op BY DESIGN (p. 10), so those breaks are run against the printed
// derivation instead and recorded as such.
// ---------------------------------------------------------------------------

describe("Monkey Wrench (101239) — limited slot and base amount", () => {
  function wrenchLimitedGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { dom: "basic" }, blood: 3 });
    state.seats[0]!.hand = [
      { id: "mw", name: "Monkey Wrench" },
      { id: "th", name: "Threats" },
    ];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("printed: (limited) — a second, DIFFERENT limited bleed bonus is not offered after Monkey Wrench", () => {
    const { state, engine } = wrenchLimitedGame();
    // Positive control: both limited bonuses are offered before either plays.
    runTrace(engine, [["Alice", "bleed:V1"]]);
    drive(engine, state, [], () => {
      const dp = engine.decision();
      return dp?.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Monkey Wrench"));
    });
    const before = engine.decision()!;
    expect(before.options.some((o) => o.id.startsWith("play:Monkey Wrench"))).toBe(true);
    expect(before.options.some((o) => o.id.startsWith("play:Threats"))).toBe(true);
    // Play Monkey Wrench X=1; the event is stamped limited…
    drive(engine, state, [["Alice", "play:Monkey Wrench:basic:V1:1:mw"]],
      () => state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Monkey Wrench"));
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "Monkey Wrench")!;
    expect(ev.type === "BleedAmountModified" ? ev.limited : undefined).toBe(true);
    // …and now Threats (a different limited bonus) is NOT offered to Alice.
    const seen = drive(engine, state, [], () => {
      const dp = engine.decision();
      return !dp || dp.window === "turn.minion";
    });
    expect(seen.some((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:Threats")))).toBe(false);
    expect(find(state, "V1").blood).toBe(3); // printed cost: 0 blood, 0 pool
    expect(seatOf(state, "Alice").pool).toBe(10);
  });

  it("printed: (limited) slot works the other way too — Threats first bars Monkey Wrench", () => {
    const { state, engine } = wrenchLimitedGame();
    const seen = drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Alice", "play:Threats:basic"],
    ]);
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Threats" && e.limited === true)).toBe(true);
    expect(seen.some((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:Monkey Wrench")) && s.window === "action.effects")).toBe(true); // control: offered before Threats
    const after = seen.slice(seen.findIndex((s) => s.ids.some((i) => i.startsWith("play:Threats"))) + 1);
    expect(after.some((s) => s.seat === "Alice" && s.ids.some((i) => i.startsWith("play:Monkey Wrench")))).toBe(false);
  });
});

describe("Club Illusion (100366) — printed pool cost and vampire-only", () => {
  it("printed: playing it from hand costs exactly 1 pool", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.hand.push({ id: "ci1", name: "Club Illusion" });
    const tf = turnFrame(state);
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Club Illusion"))).toBe(true);
    drive(engine, state, [["Alice", "play:Club Illusion"]]);
    expect(alice.pool).toBe(9);
  });

  it("printed: vampireOnly — an ally's bleed gets no Club bonus (a vampire's does)", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.permanents.push(loc("ci", "Club Illusion"));
    const bob = state.seats[1]!;
    // Sect anarch, so ONLY vampireOnly can gate this ally out.
    bob.minions.push(makeAlly("AL", "Bob", 2, { name: "AL", strength: 1, bleedAmount: 1, sect: "anarch" }));
    find(state, "AL").blood = 3;
    turnFrame(state).seat = "Bob";
    const engine = new VtesEngine(state, testRegistry);
    // Bob's ally bleeds Carol; the acting controller (Bob) is asked in
    // state A — Club Illusion is Alice's, and the actor is an ally.
    const seen = drive(engine, state, [["Bob", "bleed:AL"]]);
    expect(seen.some((s) => s.seat === "Bob" && s.ids.some((i) => i.startsWith("ability:Club Illusion")))).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.source === "Club Illusion")).toBe(false);
    // Positive control (existing tests): a vampire actor DOES get it.
  });
});

describe("Market Square (101171) — printed pool cost and ownOnly", () => {
  it("printed: playing it from hand costs exactly 1 pool", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    find(state, "V1").clan = "Banu Haqim"; // the printed master icon
    alice.hand.push({ id: "ms1", name: "Market Square" });
    const tf = turnFrame(state);
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:Market Square"]]);
    expect(alice.pool).toBe(9);
    expect(alice.permanents.some((p) => p.card.id === "ms1")).toBe(true);
  });

  it("printed: ownOnly — your Market Square does not help ANOTHER Methuselah's Banu Haqim blocker", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.permanents.push(loc("ms0", "Market Square"));
    find(state, "M").clan = "Banu Haqim"; // Bob's blocker
    turnFrame(state).seat = "Carol"; // Carol hunts Alice (her prey)
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Carol", "hunt:N"],
      ["Bob", "block:M"],
    ]);
    expect(seen.some((s) => s.ids.some((i) => i.startsWith("ability:Market Square")))).toBe(false);
    expect(alice.permanents[0]!.locked).toBe(false);
    // Positive control is clan-sect's: Bob's OWN Market Square + Banu
    // blocker IS offered and locks.
  });
});

describe("47th Street Royals (102217) — recruited stats, cost and clan", () => {
  it("printed: recruited by a Brujah for no pool/blood as a 2-life 1-strength 0-bleed mortal", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Brujah";
    state.seats[0]!.hand.push({ id: "sr9", name: "47th Street Royals" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Alice", "play:47th Street Royals"]]);
    const sr = find(state, "sr9");
    expect(sr.kind).toBe("ally");
    expect({ life: sr.blood, strength: sr.strength, bleed: sr.bleedAmount }).toEqual({ life: 2, strength: 1, bleed: 0 });
    expect(seatOf(state, "Alice").pool).toBe(10); // printed cost: nothing
    expect(find(state, "V1").blood).toBe(2); // unchanged (fixture default)
  });

  it("printed: a non-Brujah cannot recruit them", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Ventrue";
    state.seats[0]!.hand.push({ id: "sr9", name: "47th Street Royals" });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:47th Street Royals"))).toBe(false);
  });
});

describe("Double Deuce (102220) — clan gate", () => {
  it("printed: a non-Gangrel cannot recruit Double Deuce", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Ventrue";
    state.seats[0]!.hand.push({ id: "dd9", name: "Double Deuce" });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Double Deuce"))).toBe(false);
  });
});

describe("Fleetness (100747) — exactly one maneuver credit", () => {
  it("printed [CEL]: exactly 1 optional maneuver — no second credit is offered after spending it", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.disciplines = { cel: "superior" };
    alice.minions[0]!.blood = 4;
    alice.hand.push({ id: "fl1", name: "Fleetness" });
    find(state, "W").locked = true;
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [
      ["Alice", "play:Fleetness:superior:V1:W:fl1"],
      ["Alice", "maneuver:credit"],
    ]);
    expect(state.eventLog.some((e) => e.type === "RangeSet" && e.range === "long")).toBe(true);
    const creditOffers = seen.filter((s) => s.seat === "Alice" && s.ids.includes("maneuver:credit"));
    expect(creditOffers).toHaveLength(1);
  });
});

describe("Deep Ecology (102219) — the [for] mode is not (limited)", () => {
  it("printed: the bleed reduction event is stamped limited:false (Monkey Wrench's is true)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "M"), { disciplines: { for: "basic" }, sect: "anarch", blood: 4 });
    state.seats[1]!.hand.push({ id: "de", name: "Deep Ecology" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const opt = engine.decision()!.options.find((o) => o.id.includes("Deep Ecology") && o.id.includes("reduce"))!;
    expect(opt).toBeDefined();
    runTrace(engine, [
      ["Bob", opt.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played → resolves
    ]);
    const ev = state.eventLog.find((e) => e.type === "BleedAmountModified" && e.source === "Deep Ecology")!;
    expect(ev.type === "BleedAmountModified" ? ev.limited : undefined).toBe(false);
    expect(ev.type === "BleedAmountModified" ? ev.delta : undefined).toBe(-2);
  });
});

describe("Form of the Wolf (102225) — this combat only", () => {
  it("printed: the +1 strength does not leak into the next combat", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.strength = 1;
    v1.disciplines = { pro: "basic" };
    v1.blood = 4;
    Object.assign(find(state, "W"), { blood: 5, capacity: 5 });
    state.seats[0]!.hand.push({ id: "fw1", name: "Form of the Wolf" });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
      ["Alice", "play:Form of the Wolf:basic"],
    ]);
    expect(find(state, "W").blood).toBe(3); // 5 − (1 strength + 1 Form)
    expect(v1.blood).toBe(3); // Form costs no blood; the 1 lost is W's hand strike

    // A later combat (fresh fixture state for the same two minions):
    // ready again, no Form played — damage is the base 1.
    v1.locked = false;
    find(state, "W").locked = false;
    Object.assign(find(state, "W"), { blood: 5 });
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Bob", "block:W"],
    ], () => find(state, "W").blood < 5);
    expect(find(state, "W").blood).toBe(4); // −1 only: no leaked bonus
  });
});

describe("Bujo (100265) — cannot choose Bujo itself", () => {
  it("printed: a Bujo in another ash heap is not choosable (it lists no referendum)", () => {
    const state = bujoGame();
    state.seats[1]!.ashHeap!.push({ id: "bujo9", name: "Bujo" });
    const engine = new VtesEngine(state, testRegistry);
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((i) => i.includes(":bujo9:"))).toBe(false);
    // Control: the ordinary political action beside it still is.
    expect(ids.some((i) => i.includes(":au9:"))).toBe(true);
  });
});

describe("Zero printed costs stay zero (reviewer sweep)", () => {
  it("printed: Rewilding and Thing cost no blood; Bujo costs no blood or pool", () => {
    // Rewilding: acting Gangrel's blood unchanged (pool charge hits Carol).
    const rw = threeSeatGame();
    Object.assign(find(rw, "V1"), { clan: "Gangrel", blood: 4 });
    rw.seats[0]!.hand.push({ id: "rw1", name: "Rewilding" });
    rw.seats[2]!.permanents.push(loc("cloc", "Alamut"));
    drive(new VtesEngine(rw, testRegistry), rw, [["Alice", "play:Rewilding:basic:V1:cloc:rw1"]]);
    expect(find(rw, "V1").blood).toBe(4);
    expect(seatOf(rw, "Alice").pool).toBe(10);

    // Thing: no blood or pool spent by Alice.
    const th = threeSeatGame();
    find(th, "V1").clan = "Gangrel";
    th.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { clan: "Gangrel", capacity: 5, blood: 0 }), counters: 0 });
    th.seats[0]!.hand.push({ id: "th1", name: "Thing" });
    drive(new VtesEngine(th, testRegistry), th, [["Alice", "play:Thing:basic:V1:U"]]);
    expect(find(th, "V1").blood).toBe(2);
    expect(seatOf(th, "Alice").pool).toBe(10);

    // Bujo: no blood or pool spent by Alice (the untallied referendum
    // fails on no votes, so AU's own burn never lands either).
    const bj = bujoGame();
    find(bj, "V1").blood = 4;
    drive(new VtesEngine(bj, testRegistry), bj, [BUJO]);
    expect(find(bj, "V1").blood).toBe(4);
    expect(seatOf(bj, "Alice").pool).toBe(10);
  });
});
