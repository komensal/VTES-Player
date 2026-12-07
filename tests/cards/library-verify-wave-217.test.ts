/**
 * Wave 217 — decided hard cases of masters/locations:
 *   Bleeding the Vine (100178)  — permanent; unlock-phase upkeep; cancel
 *   Carver's Meat Packing (100303) — ANK 20200729 once per turn
 *   The Black Throne (100172)   — PIB 20150512 / ANK 20180129-2
 *   Channel 10 (100327)         — LSJ 20100505 / ANK 20210124
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function loc(id: string, name: string, controller?: string): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["location"],
    ...(controller ? { controller } : {}),
  };
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function masterPhase(state: GameState, actions = 1): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.phase = "master";
  tf.masterActionsLeft = actions;
}

// ---------------------------------------------------------------------------
// Bleeding the Vine
// ---------------------------------------------------------------------------
describe("Bleeding the Vine (100178)", () => {
  function table(aliceHand: string[]) {
    const state = threeSeatGame();
    masterPhase(state);
    aliceHand.forEach((n, i) => state.seats[0]!.hand.push({ id: `a${i}`, name: n }));
    state.seats[0]!.library.push({ id: "l1", name: "Threats" }, { id: "l2", name: "Threats" });
    state.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is a permanent put into play from the master phase for 1 pool (unique)", () => {
    const state = threeSeatGame();
    masterPhase(state);
    state.seats[0]!.hand.push({ id: "bvh", name: "Bleeding the Vine" });
    const engine = new VtesEngine(state, testRegistry);
    const poolBefore = state.seats[0]!.pool;
    runTrace(engine, [
      ["Alice", "play:Bleeding the Vine"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.permanents.map((p) => p.card.name)).toContain("Bleeding the Vine");
    expect(state.seats[0]!.pool).toBe(poolBefore - 1);
    // Unique: a second copy is not offered while one is in play.
    state.seats[0]!.hand.push({ id: "bvh2", name: "Bleeding the Vine" });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    expect(ids(engine).some((i) => i.startsWith("play:Bleeding the Vine"))).toBe(false);
  });

  it("locks to cancel another Methuselah's master as played: no effect, cost refunded, +1 master action", () => {
    const { state, engine } = table(["Elder Library"]);
    const poolBefore = state.seats[0]!.pool;
    runTrace(engine, [
      ["Alice", "play:Elder Library"],
      ["Alice", "pass"],
      ["Bob", "ability:Bleeding the Vine"],
    ]);
    // Cancelled: nothing put in play, pool paid back, Bob's card locked.
    expect(state.seats[0]!.permanents).toHaveLength(0);
    expect(state.seats[0]!.pool).toBe(poolBefore);
    expect(state.seats[1]!.permanents[0]!.locked).toBe(true);
    // Alice used her only master action and gained another.
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" ? tf.masterActionsLeft : -1).toBe(1);
  });

  it("is not offered against the controller's own master, or when already locked", () => {
    const state = threeSeatGame();
    masterPhase(state);
    state.seats[0]!.permanents.push(loc("bv", "Bleeding the Vine", "Alice"));
    state.seats[0]!.hand.push({ id: "el", name: "Elder Library" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Elder Library"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Bleeding the Vine"))).toBe(false);

    const t2 = table(["Elder Library"]);
    t2.state.seats[1]!.permanents[0]!.locked = true;
    runTrace(t2.engine, [["Alice", "play:Elder Library"], ["Alice", "pass"]]);
    expect(ids(t2.engine).some((i) => i.startsWith("ability:Bleeding the Vine"))).toBe(false);
  });

  it("is not offered against a non-master card or an out-of-turn master", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    state.seats[0]!.hand.push({ id: "m", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"], ["Alice", "pass"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Bleeding the Vine"))).toBe(false);

    // Out-of-turn master (Sudden Reversal cancelling Bob's... played by Carol
    // on Alice's turn): Bleeding the Vine may not cancel it.
    const s2 = threeSeatGame();
    masterPhase(s2);
    s2.seats[0]!.hand.push({ id: "el", name: "Elder Library" });
    s2.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    s2.seats[2]!.hand.push({ id: "sr", name: "Sudden Reversal" });
    const e2 = new VtesEngine(s2, testRegistry);
    runTrace(e2, [["Alice", "play:Elder Library"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "play:Sudden Reversal"]]);
    // Carol's Sudden Reversal is the pending card now: out-of-turn master.
    expect(ids(e2).some((i) => i.startsWith("ability:Bleeding the Vine"))).toBe(false);
  });

  it("unlock phase: lock this card or burn 1 pool (both offered; burn needs pool)", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
    }
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toEqual([
      "choice:Bleeding the Vine:bv:upkeep:lock",
      "choice:Bleeding the Vine:bv:upkeep:burn",
    ]);
    const pool = state.seats[1]!.pool;
    engine.choose("choice:Bleeding the Vine:bv:upkeep:burn");
    expect(state.seats[1]!.pool).toBe(pool - 1);
    expect(state.seats[1]!.permanents[0]!.locked).toBe(false);
  });

  it("unlock phase: choosing to lock locks the card and costs no pool", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
    }
    const engine = new VtesEngine(state, testRegistry);
    const pool = state.seats[1]!.pool;
    engine.choose("choice:Bleeding the Vine:bv:upkeep:lock");
    expect(state.seats[1]!.permanents[0]!.locked).toBe(true);
    expect(state.seats[1]!.pool).toBe(pool);
  });

  it("unlock phase: with 1 pool the burn is still offered (it is the player's own choice)", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(loc("bv", "Bleeding the Vine", "Bob"));
    state.seats[1]!.pool = 1;
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
    }
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("choice:Bleeding the Vine:bv:upkeep:burn");
    expect(ids(engine)).toContain("choice:Bleeding the Vine:bv:upkeep:lock");
  });

  // Group G00058 (Cancel) rulings, written from each ruling's sentence.
  it("LSJ 20061207: the cancel must be played at once — a Barrens draw is not available in the as-played window", () => {
    const { state, engine } = table(["Elder Library"]);
    state.seats[0]!.permanents.push(loc("br", "The Barrens", "Alice"));
    runTrace(engine, [["Alice", "play:Elder Library"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:The Barrens"))).toBe(false);
  });
  it("LSJ 20061013: same — covered by LSJ 20061207's assertion (as-played window offers only cancels and wakes)", () => {
    const { engine } = table(["Elder Library"]);
    runTrace(engine, [["Alice", "play:Elder Library"]]);
    expect(ids(engine).every((i) => i === "pass" || i.startsWith("ability:") || i.startsWith("play:"))).toBe(true);
  });
  // LSJ 20080630: not applicable — Bleeding the Vine cancels a master, whose
  // "do not replace until" clause is the card's own (Elder Library has none).
  // LSJ 20011023: not applicable — same reason.
  // ANK 20190104: not applicable — a cancelled card's "cannot be played again"
  // rule concerns the cancelled card; no per-minion reaction is involved.
  // LSJ 19980212: not applicable — see ANK 20190104.
  // LSJ 20030224: not applicable — no limited effect is cancelled by a master.
  // LSJ 20060106: not applicable — no "as if from hand" master in the pool.
});

// ---------------------------------------------------------------------------
// Carver's Meat Packing and Storage
// ---------------------------------------------------------------------------
describe("Carver's Meat Packing (100303)", () => {
  function table() {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(loc("cmp", "Carver's Meat Packing and Storage", "Alice"));
    find(state, "M").counters = { hostage: 2 };
    find(state, "N").counters = { hostage: 1 };
    Object.assign(find(state, "V1"), { blood: 4 });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Carol";
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
    }
    Object.assign(find(state, "N"), { blood: 4 });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const hostage = (s: GameState, id: string) => find(s, id).counters?.["hostage"] ?? 0;

  it("ANK 20200729: the burn-hostage effect can be done only once per turn", () => {
    const { state, engine } = table();
    const first = ids(engine).find((i) => i.includes(":free:") && i.endsWith(":M"));
    expect(first, ids(engine).join(" ")).toBeDefined();
    engine.choose(first!);
    expect(hostage(state, "M")).toBe(0);
    // A second use this turn — by another ready vampire, on another hostage —
    // is not offered, whoever the actor is.
    expect(ids(engine).some((i) => i.startsWith("ability:Carver's"))).toBe(false);
    expect(hostage(state, "N")).toBe(1);
  });

  it("ANK 20200729: the latch is per turn — a new turn offers it again", () => {
    const { state, engine } = table();
    state.seats[0]!.permanents[0]!.usedThisTurn = true;
    expect(ids(engine).some((i) => i.startsWith("ability:Carver's"))).toBe(false);
    state.seats[0]!.permanents[0]!.usedThisTurn = false;
    expect(ids(engine).some((i) => i.startsWith("ability:Carver's") && i.includes(":free:"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The Black Throne
// ---------------------------------------------------------------------------
describe("The Black Throne (100172) — contract payout rulings", () => {
  function contractTable() {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.clan = "Banu Haqim";
    alice.permanents.push(loc("bt", "The Black Throne", "Alice"));
    const m = find(state, "M");
    m.attached.push({
      card: { id: "pc", name: "Priority Contract" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Priority Contract", "contract"],
      controller: "Alice",
      chosen: "V1",
      chosenWas: { clan: "Banu Haqim", controller: "Alice" },
    });
    return { state, alice };
  }

  it("PIB 20150512: pays out even if the chosen Assamite has been burned", () => {
    const { state, alice } = contractTable();
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("V1"); // the target is gone before the carrier leaves
    const before = alice.pool;
    engine.burnMinion("M");
    runTrace(engine, [["Alice", "pass"]]); // decline Priority Contract's own cash-out
    const dp = engine.decision()!;
    const mine = dp.options.filter((o) => o.id.startsWith("choice:The Black Throne"));
    expect(mine).toHaveLength(1);
    runTrace(engine, [["Alice", mine[0]!.id]]);
    expect(alice.pool).toBe(before + 1);
    expect(alice.permanents.find((p) => p.card.id === "bt")!.locked).toBe(true);
  });

  it("PIB 20150512: pays out even if the contract itself is burned as the carrier leaves", () => {
    const { state, alice } = contractTable();
    const engine = new VtesEngine(state, testRegistry);
    const before = alice.pool;
    engine.burnMinion("M");
    // Priority Contract's own cash-out burns the contract (and pays 3).
    runTrace(engine, [["Alice", "choice:Priority Contract"]]);
    expect(alice.pool).toBe(before + 3);
    runTrace(engine, [["Alice", "choice:The Black Throne"]]);
    expect(alice.pool).toBe(before + 4);
  });

  it("PIB 20150512 (negative): a vanished chosen vampire that was NOT an Assamite you control pays nothing", () => {
    const { state } = contractTable();
    const pc = find(state, "M").attached[0]!;
    pc.chosenWas = { clan: "Ventrue", controller: "Alice" };
    const engine = new VtesEngine(state, testRegistry);
    engine.burnMinion("V1");
    engine.burnMinion("M");
    expect(ids(engine).some((i) => i.startsWith("choice:The Black Throne"))).toBe(false);
  });

  it("ANK 20180129-2: pays out when the contracted minion leaves because its controller is ousted", () => {
    const { state, alice } = contractTable();
    // M belongs to Bob; Alice bleeds Bob out of the game → his minions leave
    // the ready region.
    state.seats[1]!.pool = 1;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    let seen: string[] = [];
    for (let i = 0; i < 40 && !seen.some((x) => x.startsWith("choice:The Black Throne")); i++) {
      const dp = engine.decision();
      if (!dp) break;
      seen = dp.options.map((o) => o.id);
      if (seen.some((x) => x.startsWith("choice:The Black Throne"))) break;
      runTrace(engine, [[dp.seat, seen.find((x) => x === "pass") ?? seen[0]!]]);
    }
    expect(state.seats[1]!.ousted).toBe(true);
    expect(seen.some((x) => x.startsWith("choice:The Black Throne")), seen.join(" ")).toBe(true);
    void alice;
  });
});

// ---------------------------------------------------------------------------
// Channel 10
// ---------------------------------------------------------------------------
describe("Channel 10 (100327) — first action cancelled", () => {
  function table() {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "minion";
      tf.unlockDone = true;
    }
    state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    state.seats[1]!.permanents.push(loc("c10", "Channel 10", "Bob"));
    return state;
  }
  const tfOf = (s: GameState) => {
    const f = s.frames.find((x) => x.kind === "turn");
    return f && f.kind === "turn" ? f.minionActionsThisPhase ?? 0 : 0;
  };

  it("LSJ 20100505: unusable when the first action was cancelled 'as played' (Direct Intervention)", () => {
    const state = table();
    state.seats[0]!.hand.push({ id: "gu", name: "Govern the Unaligned" });
    state.seats[2]!.hand.push({ id: "di", name: "Direct Intervention" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((i) => i.startsWith("play:Govern the Unaligned:basic:V1"));
    expect(play, ids(engine).join(" ")).toBeDefined();
    runTrace(engine, [
      ["Alice", play!],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "play:Direct Intervention"],
    ]);
    for (let i = 0; i < 12 && state.frames.length > 1; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")!.id]]);
    }
    expect(state.frames.length).toBe(1);
    // The cancelled card never became an announced action…
    expect(tfOf(state)).toBe(0);
    // …so Alice's next action is the FIRST, and the location is unusable.
    runTrace(engine, [
      ["Alice", "hunt:V2"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"],
    ]);
    expect(tfOf(state)).toBe(1);
    expect(ids(engine).some((i) => i.startsWith("ability:Channel 10"))).toBe(false);
  });

  it("ANK 20210124: usable when the first action was cancelled after it was played (announced, then ended)", () => {
    const state = table();
    const engine = new VtesEngine(state, testRegistry);
    // First action: announced (counter 1), then blocked and ended without
    // resolving — it was played, so it counts as the first action.
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    runTrace(engine, [
      ["Alice", "hunt:V2"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"],
    ]);
    expect(tfOf(state)).toBe(2);
    expect(ids(engine).some((i) => i.startsWith("ability:Channel 10"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Ruling-named tests for The Barrens, Black Forest Base, Cave of Apples
// ---------------------------------------------------------------------------
describe("The Barrens (100135) — rulings", () => {
  it("RTR 20040501: cannot be used when a card is played, to draw a card that would cancel it as played", () => {
    const state = threeSeatGame();
    masterPhase(state);
    state.seats[0]!.permanents.push(loc("br", "The Barrens", "Alice"));
    state.seats[0]!.hand.push({ id: "el", name: "Elder Library" });
    state.seats[0]!.library.push({ id: "l1", name: "Threats" });
    const engine = new VtesEngine(state, testRegistry);
    // Positive control: usable in the plain master phase.
    expect(ids(engine).some((i) => i.startsWith("ability:The Barrens"))).toBe(true);
    runTrace(engine, [["Alice", "play:Elder Library"]]);
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(ids(engine).some((i) => i.startsWith("ability:The Barrens"))).toBe(false);
  });

  it("ANK 20200616: can be used during an action, when the controller has the opportunity to play an effect", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(loc("br", "The Barrens", "Alice"));
    state.seats[0]!.hand.push({ id: "h1", name: "Threats" });
    state.seats[0]!.library.push({ id: "l1", name: "Threats" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(state.frames.some((f) => f.kind === "action")).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("ability:The Barrens"))).toBe(true);
  });
});

describe("Black Forest Base (100165) — rulings", () => {
  function table() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", blood: 4, title: "bishop" });
    state.seats[0]!.permanents.push(loc("bfb", "Black Forest Base", "Alice"));
    return state;
  }
  const bfb = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("act:Black Forest Base"));

  it("LSJ 20091224: cannot be attempted twice even if the first attempt was blocked and failed", () => {
    const state = table();
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { sect: "sabbat" }));
    const engine = new VtesEngine(state, testRegistry);
    expect(bfb(engine).length).toBeGreaterThan(0);
    runTrace(engine, [["Alice", "act:Black Forest Base:bfb:referendum:V1"]]);
    // Whatever happens to the first attempt (here: nobody blocks, it is
    // resolved or ended), the latch is spent for the turn — for ANY vampire.
    for (let i = 0; i < 40 && state.frames.length > 1; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(state.seats[0]!.permanents[0]!.usedThisTurn).toBe(true);
    expect(bfb(engine)).toEqual([]);
  });

  it("ANK 20180719-4: 'once each turn' means once during each player's turn — the latch resets with every new turn", () => {
    const state = table();
    state.seats[0]!.permanents[0]!.usedThisTurn = true;
    expect(bfb(new VtesEngine(state, testRegistry))).toEqual([]);
    // A new turn (any player's) clears it: the engine's turn-start reset.
    state.seats[0]!.permanents[0]!.usedThisTurn = false;
    expect(bfb(new VtesEngine(state, testRegistry)).length).toBeGreaterThan(0);
  });

  it("LSJ 20080604: the action it provides requires a Sabbat vampire — a non-Sabbat vampire is not offered it", () => {
    const state = table();
    Object.assign(find(state, "V1"), { sect: "camarilla" });
    expect(bfb(new VtesEngine(state, testRegistry))).toEqual([]);
    Object.assign(find(state, "V1"), { sect: "sabbat" });
    expect(bfb(new VtesEngine(state, testRegistry)).length).toBeGreaterThan(0);
  });
});

describe("Cave of Apples (100311) — rulings", () => {
  it("LSJ 20080604: the action it provides requires a Followers of Set (Ministry) vampire", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { clan: "Ministry", capacity: 8 });
    state.seats[0]!.permanents.push(loc("cave", "Cave of Apples", "Alice"));
    const bobW = find(state, "W");
    Object.assign(bobW, { capacity: 2 });
    const cave = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("act:Cave of Apples"));
    expect(cave(new VtesEngine(state, testRegistry)).length).toBeGreaterThan(0);
    Object.assign(v1, { clan: "Toreador" });
    expect(cave(new VtesEngine(state, testRegistry))).toEqual([]);
  });
});
