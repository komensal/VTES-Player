/**
 * Wave 190 — political actions: Alastor 3.38, Anarch Salon 3.56,
 * Anarchist Uprising 3.59, Ancient Influence 3.64, Ancilla Empowerment 3.65.
 *
 * Ruling ids are the first words of the test names.
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function politicalActionTrace(cardPrefix: string): Array<[string, string]> {
  return [
    ["Alice", cardPrefix],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}

function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

// ---------------------------------------------------------------------------
// Ancilla Empowerment 100065 / Anarchist Uprising 100059 — burn 1 pool per minion
// ---------------------------------------------------------------------------

describe("Ancilla Empowerment (100065) — each Methuselah burns 1 pool per minion they control", () => {
  it("burns one pool per controlled minion, locked or not, every Methuselah included", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "ae1", name: "Ancilla Empowerment" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ...politicalActionTrace("play:Ancilla Empowerment"),
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // Alice's only minion is locked by the political action and still counts.
    expect(state.seats[0]!.pool).toBe(9);
    expect(state.seats[1]!.pool).toBe(8); // two minions
    expect(state.seats[2]!.pool).toBe(9);
  });

  it("a failed referendum burns nothing", () => {
    const state = threeSeatGame();
    state.seats[1]!.minions.find((x) => x.id === "W")!.title = "primogen";
    state.seats[0]!.hand.push({ id: "ae1", name: "Ancilla Empowerment" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ...politicalActionTrace("play:Ancilla Empowerment"),
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"],
      ["Bob", "vote:W:against"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === false)).toBe(true);
    expect(state.seats.map((s) => s.pool)).toEqual([10, 10, 10]);
  });
});

/**
 * Four seats so the last survivor is not a game-over special case:
 * Alice → Bob → Carol → Dave → Alice. Bob (2 minions, 2 pool) and Carol
 * (1 minion, 1 pool) burn out at once; Alice and Dave survive.
 */
function multiOust(card: string): GameState {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "x1", name: card });
  state.seats[1]!.pool = 2;
  state.seats[2]!.pool = 1;
  state.seats.push({
    ...structuredClone(state.seats[2]!),
    id: "Dave",
    pool: 10,
    minions: [makeMinion("D", "Dave")],
  });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(`play:${card}:basic:V1:x1`);
  let voted = false;
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    if (!voted && ids.includes("vote:caller:for")) {
      engine.choose("vote:caller:for");
      voted = true;
      continue;
    }
    if (voted && state.frames.every((f) => f.kind === "turn")) break;
    engine.choose(ids.includes("pass") ? "pass" : ids[0]!);
  }
  return state;
}

for (const card of ["Anarchist Uprising", "Ancilla Empowerment"]) {
  describe(`${card} — Vote damaging multiple players`, () => {
    it("LSJ 20000309: a predator ousted in the same vote still gets the victory point; only survivors get the 6 pool", () => {
      const state = multiOust(card);
      const [alice, bob, carol, dave] = state.seats;
      expect(bob!.ousted).toBe(true);
      expect(carol!.ousted).toBe(true);
      // Alice survives; her prey Bob is ousted: 1 VP and 6 pool (9 + 6).
      expect(alice!.victoryPoints).toBe(1);
      expect(alice!.pool).toBe(15);
      // Bob's prey Carol was ousted: a VP even though Bob is out, but no pool.
      expect(bob!.victoryPoints).toBe(1);
      expect(bob!.pool).toBe(0);
      // Carol's prey (Alice) was not ousted: nothing.
      expect(carol!.victoryPoints).toBe(0);
      // Dave's prey (Alice) was not ousted: nothing, and he is not paid.
      expect(dave!.victoryPoints).toBe(0);
      expect(dave!.pool).toBe(9);
    });
  });
}

// ---------------------------------------------------------------------------
// Anarch Salon 100056 — no rulings; text clauses
// ---------------------------------------------------------------------------

describe("Anarch Salon (100056) — requirement and payout boundaries", () => {
  it("requires an Anarch: not offered to a non-Anarch table, offered once the actor is Anarch", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "as1", name: "Anarch Salon" });
    state.seats[0]!.minions[0]!.sect = "camarilla";
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Anarch Salon"))).toBe(false);
    state.seats[0]!.minions[0]!.sect = "anarch";
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Anarch Salon"))).toBe(true);
  });

  it("only READY Anarchs gain blood (a torpid Anarch does not)", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "as1", name: "Anarch Salon" });
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { sect: "anarch", blood: 1, capacity: 6 });
    const tor = makeMinion("T", "Carol", { sect: "anarch", blood: 0, capacity: 6 });
    tor.inTorpor = true;
    state.seats[2]!.minions.push(tor);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ...politicalActionTrace("play:Anarch Salon"),
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(v1.blood).toBe(2);
    expect(tor.blood).toBe(0);
    expect(state.seats[0]!.pool).toBe(11);
  });
});

// ---------------------------------------------------------------------------
// Ancient Influence 100064
// ---------------------------------------------------------------------------

describe("Ancient Influence (100064) — once per game", () => {
  it("ANK 20210309-2: burning a copy for a vote is not playing it — another copy is still playable", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { title: "prince" });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 5, blood: 3 }));
    // Called by a card IN PLAY (Anarch Revolt), so Alice's one political-card vote is free for the burned copy:
    // a referendum called by a political card from hand already gives its caller that vote (p. 28).
    state.seats[0]!.permanents.push({ card: { id: "ar", name: "Anarch Revolt" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: {}, tags: [] });
    state.seats[0]!.hand.push({ id: "ai1", name: "Ancient Influence" });
    state.seats[0]!.hand.push({ id: "ai2", name: "Ancient Influence" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      // No card.asPlayed window: the referendum is granted by a card in play.
      ["Alice", "act:Anarch Revolt:ar:"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "vote:card:ai1:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ai1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Ancient Influence")).toBe(false);
    expect(optionIds(engine).some((o) => o.startsWith("play:Ancient Influence"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Alastor 100038
// ---------------------------------------------------------------------------

function alastorGame(equipment: { id: string; name: string }, actorOver: Record<string, unknown> = {}) {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { title: "justicar", sect: "camarilla", blood: 3, ...actorOver });
  state.seats[0]!.hand.push({ id: "al", name: "Alastor" });
  state.seats[0]!.library.push({ id: "filler", name: "Conditioning" }, equipment);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "play:Alastor:basic:V1:al"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "terms:V1"],
    ["Alice", "vote:caller:for"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, actor, engine };
}

describe("Alastor (100038) — put card in play ignoring requirements", () => {
  it("LSJ 20100204: the equipment's clan requirement does not apply (Kali's Fang on a Camarilla non-Haqim)", () => {
    const { state, actor, engine } = alastorGame({ id: "kf", name: "Kali's Fang" });
    expect(optionIds(engine)).toContain("choice:Alastor:al:searchEquipment:kf");
    engine.choose("choice:Alastor:al:searchEquipment:kf");
    expect(actor.attached.some((a) => a.card.id === "kf")).toBe(true);
    expect(state.seats[0]!.pool).toBe(9); // half of 2 pool
  });

  it("LSJ 20100204: a discipline-requiring equipment (Baleful Doll, nec) comes in on a vampire without it", () => {
    const { actor, engine } = alastorGame({ id: "bd", name: "Baleful Doll" });
    engine.choose("choice:Alastor:al:searchEquipment:bd");
    expect(actor.attached.some((a) => a.card.id === "bd")).toBe(true);
  });

  // RBK equip: not applicable — no equipment card prints separate inferior/superior effects (every discipline-requiring equipment has one text; the requirement is the only discipline use), so there is no version to pick.

  it("LSJ 20040518-2: requirements do not apply to the search either — a non-equipment card is not offered", () => {
    const { engine } = alastorGame({ id: "kf", name: "Kali's Fang" });
    const picks = optionIds(engine).filter((o) => o.startsWith("choice:Alastor:al:searchEquipment:"));
    expect(picks).toContain("choice:Alastor:al:searchEquipment:kf");
    expect(picks).toContain("choice:Alastor:al:searchEquipment:none");
    expect(picks.some((o) => o.endsWith(":filler"))).toBe(false);
  });

  // LSJ 20100302-1: not applicable — about putting a minion/other card into play; Alastor puts equipment only.
  // RBK recruit-ally / RBK employ-retainer: not applicable — Alastor fetches equipment, never an ally or retainer.
});

describe("Alastor (100038) — Political action with illegal terms", () => {
  it("LSJ 20100129: cannot be played when no ready Camarilla vampire can be chosen", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { title: "justicar", sect: "sabbat" });
    state.seats[0]!.hand.push({ id: "al", name: "Alastor" });
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Alastor"))).toBe(false);
  });

  it("ANK 20191228: a second Alastor on every legal target (one per vampire) leaves no legal selection", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { title: "justicar", sect: "camarilla" });
    v1.attached.push({ card: { id: "al0", name: "Alastor" }, locked: false, usedThisPhase: false, statics: {}, tags: ["Alastor"] });
    for (const s of state.seats) for (const m of s.minions) { m.sect = "sabbat"; }
    v1.sect = "camarilla";
    state.seats[0]!.hand.push({ id: "al", name: "Alastor" });
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Alastor"))).toBe(false);
    // Positive control: without the existing Alastor the same table offers it.
    v1.attached.length = 0;
    expect(optionIds(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Alastor"))).toBe(true);
  });
});
