/**
 * Wave 319 — priority T2 Masters: the blood/pool-transfer family.
 *
 * Minion Tap (101217) and rulings 7947.101217 / 7948.101217,
 * Grooming the Protégé (100860), Giant's Blood (100824) and ruling
 * 7631.100824, Powerbase: Munich (102301) and group ruling G00138,
 * Tribute to the Master (102023) and ruling 8504.102023,
 * Cappadocian Crypt (102298), Unholy Sacrament (102345).
 *
 * Evidence: data/vtes-raw.json, every direct/group ruling printed by
 * rules:lookup, and the rulebook (p. 6 blood capacity, p. 34 torpor,
 * p. 11 capacity/younger). Each negative assertion is paired with a
 * positive control on the same fixture with only the tested condition
 * changed.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  LegalOption,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function permanent(
  id: string,
  name: string,
  over: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [],
    ...over,
  };
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

type PlayCardOption = Extract<LegalOption, { kind: "playCard" }>;

function playCardOptions(engine: VtesEngine, name: string): PlayCardOption[] {
  return (engine.decision()?.options ?? []).filter(
    (o): o is PlayCardOption => o.kind === "playCard" && o.name === name,
  );
}

/** Alice's master phase with 1 MPA, the given cards in hand (ids w0…). */
function masterPhase(
  cards: string[] = [],
  setup: (s: GameState) => void = () => {},
): T {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  setup(state);
  cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `w${i}`, name }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function finishCardPlay(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("card play ended without a decision");
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(false);
}

function playMaster(engine: VtesEngine, state: GameState, prefix: string): void {
  const option = engine.decision()!.options.find((o) => o.id.startsWith(prefix));
  expect(option, `${prefix}; legal: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!.id);
  finishCardPlay(engine, state);
}

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  limit = 300,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before condition");
    if (stop(dp)) return dp;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) throw new Error("no option to walk with");
    engine.choose(pick.id);
  }
  throw new Error("walk limit reached");
}

// ---------------------------------------------------------------------------
// Minion Tap (101217)
// ---------------------------------------------------------------------------

describe("Minion Tap (101217)", () => {
  it("moves an announced amount from an own vampire to the controller's pool only", () => {
    const { state, engine } = masterPhase(["Minion Tap"], (s) => {
      find(s, "V1").blood = 2;
    });
    const taps = playCardOptions(engine, "Minion Tap");
    expect(taps.map((o) => o.id).sort()).toEqual([
      "play:Minion Tap:-:V1:1:w0",
      "play:Minion Tap:-:V1:2:w0",
    ]);
    // "a vampire you control" — Bob's W has 3 blood and is never a target.
    expect(taps.some((o) => o.params["target"] === "W")).toBe(false);

    playMaster(engine, state, "play:Minion Tap:-:V1:2:");
    expect(find(state, "V1").blood).toBe(0);
    expect(seatOf(state, "Alice").pool).toBe(12);
    expect(find(state, "W").blood).toBe(3);
    expect(seatOf(state, "Bob").pool).toBe(10);
  });

  it("offers nothing at 0 blood, and a torpid vampire you control is still a legal target", () => {
    const empty = masterPhase(["Minion Tap"], (s) => {
      find(s, "V1").blood = 0;
    });
    expect(ids(empty.engine).some((id) => id.startsWith("play:Minion Tap"))).toBe(false);

    const torpid = masterPhase(["Minion Tap"], (s) => {
      Object.assign(find(s, "V1"), { blood: 2, inTorpor: true });
    });
    expect(ids(torpid.engine)).toContain("play:Minion Tap:-:V1:1:w0");
    playMaster(torpid.engine, torpid.state, "play:Minion Tap:-:V1:2:");
    expect(find(torpid.state, "V1").blood).toBe(0);
    expect(seatOf(torpid.state, "Alice").pool).toBe(12);
  });

  it("7947.101217: pays a target surcharge at the same time as the pool gain — the last pool is legal and no oust happens between", () => {
    // Villein on the target: "Cards named /Minion Tap/ cost you +1 pool
    // to play." At 1 pool the surcharge is exactly the controller's pool.
    const { state, engine } = masterPhase(["Minion Tap"], (s) => {
      Object.assign(find(s, "V1"), { blood: 2, capacity: 5 });
      seatOf(s, "Alice").pool = 1;
      find(s, "V1").attached.push(
        permanent("vil", "Villein", {
          tags: ["Villein"],
          statics: {
            playCostMods: [
              { amount: 1, pays: "pool", cardName: "Minion Tap", controllerOnly: true },
              { amount: 1, pays: "pool", cardName: "Villein", onTarget: true },
            ],
          },
        }),
      );
    });
    const opt = engine.decision()!.options.find(
      (o) =>
        o.kind === "playCard" &&
        o.name === "Minion Tap" &&
        o.params["target"] === "V1" &&
        o.params["x"] === "2",
    );
    expect(opt, `options: ${ids(engine).join(", ")}`).toBeDefined();
    expect(opt!.kind === "playCard" && opt!.cost?.pool).toBe(1);
    const eventStart = state.eventLog.length;
    engine.choose(opt!.id);
    finishCardPlay(engine, state);
    expect(find(state, "V1").blood).toBe(0);
    expect(seatOf(state, "Alice").pool).toBe(2); // 1 - 1 surcharge + 2 payout
    expect(seatOf(state, "Alice").ousted).toBe(false);
    const events = state.eventLog.slice(eventStart);
    const paid = events.findIndex(
      (e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1,
    );
    const gained = events.findIndex(
      (e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 2,
    );
    expect(paid).toBeGreaterThanOrEqual(0);
    expect(gained).toBeGreaterThan(paid);
    expect(events.slice(paid, gained + 1).some((e) => e.type === "Ousted")).toBe(false);

    // Secure Haven on the target: "Master cards targeting this minion
    // cost 1 additional pool." Same last-pool outcome.
    const haven = masterPhase(["Minion Tap"], (s) => {
      find(s, "V1").blood = 1;
      seatOf(s, "Alice").pool = 1;
      find(s, "V1").attached.push(
        permanent("sh", "Secure Haven", {
          tags: ["Secure Haven", "location"],
          statics: {
            playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
          },
        }),
      );
    });
    const havenOpt = haven.engine.decision()!.options.find(
      (o) =>
        o.kind === "playCard" &&
        o.name === "Minion Tap" &&
        o.params["target"] === "V1" &&
        o.params["x"] === "1",
    );
    expect(havenOpt).toBeDefined();
    expect(havenOpt!.kind === "playCard" && havenOpt!.cost?.pool).toBe(1);
    haven.engine.choose(havenOpt!.id);
    finishCardPlay(haven.engine, haven.state);
    expect(seatOf(haven.state, "Alice").pool).toBe(1); // 1 - 1 + 1
    expect(seatOf(haven.state, "Alice").ousted).toBe(false);

    // NEGATIVE: a surcharge larger than the pool is unplayable, even though
    // the same fixture at enough pool IS offered.
    const broke = masterPhase(["Minion Tap"], (s) => {
      Object.assign(find(s, "V1"), { blood: 2, capacity: 5 });
      seatOf(s, "Alice").pool = 1;
      find(s, "V1").attached.push(
        permanent("vil", "Villein", {
          tags: ["Villein"],
          statics: {
            playCostMods: [
              { amount: 1, pays: "pool", cardName: "Minion Tap", controllerOnly: true },
            ],
          },
        }),
        permanent("sh", "Secure Haven", {
          tags: ["Secure Haven", "location"],
          statics: {
            playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
          },
        }),
      );
    });
    expect(
      broke.engine.decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Minion Tap",
      ),
    ).toBe(false);
    seatOf(broke.state, "Alice").pool = 2;
    expect(
      new VtesEngine(broke.state, testRegistry).decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Minion Tap",
      ),
    ).toBe(true);
  });

  it("7948.101217: takes only what blood is left at resolution, not the announced amount", () => {
    const { state, engine } = masterPhase(["Minion Tap"], (s) => {
      Object.assign(find(s, "V1"), { blood: 3, capacity: 5 });
    });
    const opt = engine.decision()!.options.find(
      (o) => o.kind === "playCard" && o.name === "Minion Tap" && o.params["x"] === "3",
    )!;
    expect(opt).toBeDefined();
    engine.choose(opt.id);
    // Before the as-played window closes, 2 blood leave the target.
    engine.emit({ type: "BloodBurned", minion: "V1", amount: 2 });
    finishCardPlay(engine, state);
    expect(find(state, "V1").blood).toBe(0);
    expect(seatOf(state, "Alice").pool).toBe(11); // +1 what was left, not +3
    expect(
      state.eventLog.some(
        (e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 3,
      ),
    ).toBe(false);

    // POSITIVE CONTROL: with the full announced blood still there, all 3 move.
    const full = masterPhase(["Minion Tap"], (s) => {
      Object.assign(find(s, "V1"), { blood: 3, capacity: 5 });
    });
    playMaster(full.engine, full.state, "play:Minion Tap:-:V1:3:");
    expect(find(full.state, "V1").blood).toBe(0);
    expect(seatOf(full.state, "Alice").pool).toBe(13);
  });
});

// ---------------------------------------------------------------------------
// Grooming the Protégé (100860)
// ---------------------------------------------------------------------------

describe("Grooming the Protégé (100860)", () => {
  function groomGame(setup: (s: GameState) => void = () => {}): T {
    return masterPhase(["Grooming the Protégé"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Brujah", capacity: 8, blood: 5 });
      seatOf(s, "Alice").uncontrolled.push(
        { card: makeMinion("U-young", "Alice", { clan: "Brujah", capacity: 4 }), counters: 0 },
        { card: makeMinion("U-equal", "Alice", { clan: "Brujah", capacity: 8 }), counters: 0 },
        { card: makeMinion("U-old", "Alice", { clan: "Brujah", capacity: 9 }), counters: 0 },
        { card: makeMinion("U-other", "Alice", { clan: "Ventrue", capacity: 3 }), counters: 0 },
      );
      seatOf(s, "Bob").uncontrolled.push({
        card: makeMinion("U-bob", "Bob", { clan: "Brujah", capacity: 3 }),
        counters: 0,
      });
      setup(s);
    });
  }

  it("moves up to 3 blood to a younger same-clan vampire in your uncontrolled region", () => {
    const { state, engine } = groomGame();
    const opts = playCardOptions(engine, "Grooming the Protégé");
    const young = opts
      .filter((o) => o.params["target"] === "U-young")
      .map((o) => o.params["x"])
      .sort();
    expect(young).toEqual(["1", "2", "3"]); // capped at 3 though the donor has 5
    expect(opts.every((o) => o.params["from"] === "V1")).toBe(true);
    // NEGATIVE SPACE: not younger, not same clan, not yours.
    expect(opts.some((o) => o.params["target"] === "U-equal")).toBe(false);
    expect(opts.some((o) => o.params["target"] === "U-old")).toBe(false);
    expect(opts.some((o) => o.params["target"] === "U-other")).toBe(false);
    expect(opts.some((o) => o.params["target"] === "U-bob")).toBe(false);

    playMaster(engine, state, "play:Grooming the Protégé:-:V1:U-young:3:");
    expect(find(state, "V1").blood).toBe(2);
    const u = seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "U-young")!;
    expect(u.counters).toBe(3);
  });

  it("requires a ready vampire YOU control as donor, and caps the amount at its blood", () => {
    const torpid = groomGame((s) => {
      find(s, "V1").inTorpor = true;
    });
    expect(ids(torpid.engine).some((id) => id.startsWith("play:Grooming the Protégé"))).toBe(
      false,
    );

    const ready = groomGame((s) => {
      find(s, "V1").blood = 2;
    });
    const opts = playCardOptions(ready.engine, "Grooming the Protégé");
    expect(
      opts
        .filter((o) => o.params["target"] === "U-young")
        .map((o) => o.params["x"])
        .sort(),
    ).toEqual(["1", "2"]);

    // A locked vampire is still ready (ready is the opposite of torpor).
    const locked = groomGame((s) => {
      find(s, "V1").locked = true;
    });
    expect(
      locked.engine.decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Grooming the Protégé",
      ),
    ).toBe(true);

    // Bob's Brujah is a ready same-clan vampire, but not one you control.
    const opponent = groomGame((s) => {
      Object.assign(find(s, "W"), { clan: "Brujah", capacity: 8, blood: 3 });
    });
    expect(
      opponent.engine.decision()!.options.some(
        (o) =>
          o.kind === "playCard" &&
          o.name === "Grooming the Protégé" &&
          o.params["from"] === "W",
      ),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Giant's Blood (100824)
// ---------------------------------------------------------------------------

describe("Giant's Blood (100824)", () => {
  function gbGame(cards: string[], setup: (s: GameState) => void = () => {}): T {
    return masterPhase(cards, (s) => {
      Object.assign(find(s, "V1"), { blood: 1, capacity: 5 });
      Object.assign(find(s, "W"), { blood: 1, capacity: 5 });
      setup(s);
    });
  }

  it("7631.100824: cannot target an uncontrolled vampire, while controlled vampires are offered", () => {
    const { engine } = gbGame(["Giant's Blood"], (s) => {
      seatOf(s, "Alice").uncontrolled.push({
        card: makeMinion("U1", "Alice", { capacity: 5 }),
        counters: 0,
      });
      seatOf(s, "Bob").uncontrolled.push({
        card: makeMinion("U2", "Bob", { capacity: 5 }),
        counters: 0,
      });
    });
    const opts = ids(engine).filter((id) => id.startsWith("play:Giant's Blood"));
    expect(opts.some((id) => id.includes(":U1:"))).toBe(false);
    expect(opts.some((id) => id.includes(":U2:"))).toBe(false);
    // Positive control: controlled vampires (own and another's) are offered.
    expect(opts.some((id) => id.includes(":V1:"))).toBe(true);
    expect(opts.some((id) => id.includes(":W:"))).toBe(true);
  });

  it("fills the chosen vampire to capacity; full vampires and non-vampires are not offered", () => {
    const { state, engine } = gbGame(["Giant's Blood"], (s) => {
      Object.assign(find(s, "W"), { blood: 2, capacity: 6 });
      Object.assign(find(s, "M"), { blood: 5, capacity: 5 }); // full
      seatOf(s, "Alice").minions.push(makeAlly("A1", "Alice", 1, { capacity: 3 }));
    });
    const opts = ids(engine).filter((id) => id.startsWith("play:Giant's Blood"));
    expect(opts.some((id) => id.includes(":V1:"))).toBe(true);
    expect(opts.some((id) => id.includes(":W:"))).toBe(true);
    expect(opts.some((id) => id.includes(":M:"))).toBe(false);
    expect(opts.some((id) => id.includes(":A1:"))).toBe(false);

    playMaster(engine, state, "play:Giant's Blood:-:W:");
    expect(find(state, "W").blood).toBe(6); // reaches full capacity exactly
    expect(find(state, "V1").blood).toBe(1); // only the chosen vampire
  });

  it("only one Giant's Blood can be played in a game, by any Methuselah", () => {
    const { state, engine } = gbGame(["Giant's Blood"]);
    expect(ids(engine).some((id) => id.startsWith("play:Giant's Blood"))).toBe(true);
    playMaster(engine, state, "play:Giant's Blood:-:V1:");

    seatOf(state, "Bob").hand.push({ id: "gbB", name: "Giant's Blood" });
    const bob = until(engine, (dp) => dp.seat === "Bob" && dp.window === "turn.master");
    expect(bob.options.some((o) => o.kind === "playCard" && o.name === "Giant's Blood")).toBe(
      false,
    );

    // Positive control: Bob's copy IS offered when no copy was played yet.
    const fresh = masterPhase([], (s) => {
      const tf = s.frames[0]!;
      if (tf.kind === "turn") {
        tf.seat = "Bob";
        tf.phase = "master";
        tf.masterActionsLeft = 1;
      }
      Object.assign(find(s, "M"), { blood: 1, capacity: 5 });
      seatOf(s, "Bob").hand.push({ id: "gbB", name: "Giant's Blood" });
    });
    expect(
      fresh.engine.decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Giant's Blood",
      ),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Powerbase: Munich (102301)
// ---------------------------------------------------------------------------

describe("Powerbase: Munich (102301)", () => {
  function munichGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    Object.assign(find(state, "V1"), { blood: 2, capacity: 5, disciplines: { obl: "basic" } });
    seatOf(state, "Alice").permanents.push(
      permanent("pm1", "Powerbase: Munich", { tags: ["location"] }),
    );
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("locks in its controller's master phase to move 1 blood from an Oblivion vampire you control to pool", () => {
    const { state, engine } = munichGame((s) => {
      // Oblivion granted by a card static counts as "a vampire with Oblivion".
      find(s, "V1").disciplines = {};
      find(s, "V1").attached.push(
        permanent("grant", "Grant", {
          statics: { disciplineGrant: { discipline: "obl", level: "basic" } },
        }),
      );
      seatOf(s, "Alice").minions.push(
        makeMinion("O2", "Alice", { disciplines: { obl: "superior" }, blood: 1, capacity: 5 }),
        makeMinion("T1", "Alice", {
          disciplines: { obl: "basic" },
          blood: 1,
          capacity: 5,
          inTorpor: true,
        }),
        makeMinion("F1", "Alice", { disciplines: { obl: "basic" }, blood: 5, capacity: 5 }),
        makeMinion("Z0", "Alice", { disciplines: { obl: "basic" }, blood: 0, capacity: 5 }),
        makeMinion("N1", "Alice", { blood: 2, capacity: 5 }),
      );
      Object.assign(find(s, "W"), { disciplines: { obl: "superior" }, blood: 2 });
    });
    const before = ids(engine);
    expect(before).toContain("ability:Powerbase: Munich:pm1:toPool:V1");
    expect(before).toContain("ability:Powerbase: Munich:pm1:toPool:O2");
    // "from a vampire with Oblivion you control": torpor does not remove
    // control; only the pool -> vampire direction prints "ready".
    expect(before).toContain("ability:Powerbase: Munich:pm1:toPool:T1");
    expect(before).toContain("ability:Powerbase: Munich:pm1:toPool:F1");
    expect(before).toContain("ability:Powerbase: Munich:pm1:toVampire:V1");
    expect(before).toContain("ability:Powerbase: Munich:pm1:toVampire:Z0");
    // NEGATIVE SPACE: another Methuselah's Oblivion vampire, a vampire
    // without Oblivion, a torpid vampire and a full vampire as recipient,
    // and a bloodless vampire as donor.
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toPool:W");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toVampire:W");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toPool:M");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toPool:N1");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toVampire:N1");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toPool:Z0");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toVampire:T1");
    expect(before).not.toContain("ability:Powerbase: Munich:pm1:toVampire:F1");

    engine.choose("ability:Powerbase: Munich:pm1:toPool:V1");
    expect(find(state, "V1").blood).toBe(1);
    expect(seatOf(state, "Alice").pool).toBe(11);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("ability:Powerbase: Munich"))).toBe(false);
  });

  it("locks to move 1 pool to a ready Oblivion vampire with room", () => {
    const { state, engine } = munichGame((s) => {
      seatOf(s, "Alice").pool = 3;
    });
    expect(ids(engine)).toContain("ability:Powerbase: Munich:pm1:toVampire:V1");
    engine.choose("ability:Powerbase: Munich:pm1:toVampire:V1");
    expect(find(state, "V1").blood).toBe(3);
    expect(seatOf(state, "Alice").pool).toBe(2);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);

    // At 1 pool the direction is still offered (the printed price is 1
    // pool); at 0 pool no master-phase ability is offered at all.
    const onePool = munichGame((s) => {
      seatOf(s, "Alice").pool = 1;
    });
    expect(ids(onePool.engine)).toContain("ability:Powerbase: Munich:pm1:toVampire:V1");
    const emptyPool = munichGame((s) => {
      seatOf(s, "Alice").pool = 0;
    });
    expect(ids(emptyPool.engine).some((id) => id.startsWith("ability:Powerbase: Munich"))).toBe(
      false,
    );
    // Positive control: the blood -> pool direction does not need pool.
    expect(ids(onePool.engine)).toContain("ability:Powerbase: Munich:pm1:toPool:V1");
  });

  it("offers nothing outside its controller's master phase or while locked", () => {
    const minion = munichGame((s) => {
      const tf = s.frames[0]!;
      if (tf.kind === "turn") tf.phase = "minion";
    });
    expect(ids(minion.engine).some((id) => id.startsWith("ability:Powerbase: Munich"))).toBe(
      false,
    );

    const locked = munichGame((s) => {
      seatOf(s, "Alice").permanents[0]!.locked = true;
    });
    expect(ids(locked.engine).some((id) => id.startsWith("ability:Powerbase: Munich"))).toBe(
      false,
    );

    const unlocked = munichGame();
    expect(ids(unlocked.engine).some((id) => id.startsWith("ability:Powerbase: Munich"))).toBe(
      true,
    );

    // Alice's location is not usable during Bob's master phase.
    const bobMaster = threeSeatGame();
    const tf = bobMaster.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    Object.assign(find(bobMaster, "V1"), { blood: 2, disciplines: { obl: "basic" } });
    seatOf(bobMaster, "Alice").permanents.push(
      permanent("pm1", "Powerbase: Munich", { tags: ["location"] }),
    );
    expect(
      ids(new VtesEngine(bobMaster, testRegistry)).some((id) =>
        id.startsWith("ability:Powerbase: Munich"),
      ),
    ).toBe(false);
  });

  // G00138 / LSJ 20080604: the burn action is considered an action
  // requiring the listed sect (Independent). No supported card reads an
  // action requiring a sect (docs/granted-action-requirements-design.md
  // §3.4: clans only by owner decision), so the observable half is that
  // the grant is offered only to Independent vampires.
  it("G00138: the burn action is offered only to Independent vampires and costs 1 blood", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(
      permanent("pm1", "Powerbase: Munich", { tags: ["location"] }),
    );
    Object.assign(find(state, "W"), { sect: "independent", blood: 3 });
    find(state, "M").sect = "camarilla";
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "act:Powerbase: Munich:pm1:burn:W")).toBe(true);
    expect(dp.options.some((o) => o.id.startsWith("act:Powerbase: Munich:pm1:burn:M"))).toBe(
      false,
    );

    // Resolve it: the cost is exactly 1 blood, paid on success (p. 27).
    runTrace(engine, [
      ["Bob", "act:Powerbase: Munich:pm1:burn:W"],
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"], // announce
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"], // A
      ["Bob", "pass"], ["Alice", "pass"], ["Carol", "pass"], // C -> resolves
    ]);
    expect(state.seats[0]!.permanents).toEqual([]);
    expect(find(state, "W").blood).toBe(2); // 3 - 1
  });
});

// ---------------------------------------------------------------------------
// Tribute to the Master (102023)
// ---------------------------------------------------------------------------

describe("Tribute to the Master (102023)", () => {
  it("8504.102023: can be played with no ready vampire, moving nothing", () => {
    const torpid = masterPhase(["Tribute to the Master"], (s) => {
      Object.assign(find(s, "V1"), { blood: 2, inTorpor: true });
    });
    expect(ids(torpid.engine).some((id) => id.startsWith("play:Tribute to the Master"))).toBe(
      true,
    );
    playMaster(torpid.engine, torpid.state, "play:Tribute to the Master");
    expect(seatOf(torpid.state, "Alice").pool).toBe(10);
    expect(find(torpid.state, "V1").blood).toBe(2);

    // Positive control: the same fixture with V1 ready moves 1.
    const ready = masterPhase(["Tribute to the Master"], (s) => {
      find(s, "V1").blood = 2;
    });
    expect(ids(ready.engine).some((id) => id.startsWith("play:Tribute to the Master"))).toBe(
      true,
    );
    playMaster(ready.engine, ready.state, "play:Tribute to the Master");
    expect(seatOf(ready.state, "Alice").pool).toBe(11);
    expect(find(ready.state, "V1").blood).toBe(1);
  });

  it("moves exactly 1 blood from each READY vampire you control, not torpid/ally/opponents/empty", () => {
    const { state, engine } = masterPhase(["Tribute to the Master"], (s) => {
      Object.assign(find(s, "V1"), { blood: 3, capacity: 5, locked: true });
      seatOf(s, "Alice").minions.push(
        makeMinion("E1", "Alice", { blood: 0 }),
        makeMinion("T1", "Alice", { blood: 2, inTorpor: true }),
        makeAlly("A1", "Alice", 2, { capacity: 4 }),
      );
      find(s, "W").blood = 3;
    });
    playMaster(engine, state, "play:Tribute to the Master");
    expect(find(state, "V1").blood).toBe(2); // exactly 1, even though locked
    expect(find(state, "E1").blood).toBe(0);
    expect(find(state, "T1").blood).toBe(2);
    expect(find(state, "A1").blood).toBe(2);
    expect(find(state, "W").blood).toBe(3);
    expect(seatOf(state, "Alice").pool).toBe(11);
    expect(seatOf(state, "Bob").pool).toBe(10);

    const two = masterPhase(["Tribute to the Master"], (s) => {
      find(s, "V1").blood = 2;
      seatOf(s, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 2 }));
    });
    playMaster(two.engine, two.state, "play:Tribute to the Master");
    expect(find(two.state, "V1").blood).toBe(1);
    expect(find(two.state, "V2").blood).toBe(1);
    expect(seatOf(two.state, "Alice").pool).toBe(12);
  });
});

// ---------------------------------------------------------------------------
// Cappadocian Crypt (102298)
// ---------------------------------------------------------------------------

describe("Cappadocian Crypt (102298)", () => {
  function cryptGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: "Hecata",
      blood: 4,
      capacity: 5,
      disciplines: { obl: "superior", dom: "superior" },
    });
    seatOf(state, "Alice").minions.push(
      makeMinion("H2", "Alice", { clan: "Hecata", blood: 1, capacity: 5 }),
      makeMinion("X1", "Alice", { clan: "Tzimisce", blood: 1, capacity: 5 }),
      makeMinion("F1", "Alice", { clan: "Hecata", blood: 5, capacity: 5 }),
      makeMinion("T1", "Alice", {
        clan: "Hecata",
        blood: 0,
        capacity: 5,
        inTorpor: true,
      }),
    );
    Object.assign(find(state, "W"), { clan: "Hecata", blood: 1, capacity: 5 });
    seatOf(state, "Alice").permanents.push(
      permanent("L1", "Cappadocian Crypt", { tags: ["location"] }),
    );
    seatOf(state, "Alice").hand.push({ id: "a0", name: "Pit of Contemplation" });
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  /** Play Pit of Contemplation (an action card requiring Hecata) and walk
   *  until the Crypt ability is offered, or the action resolution passes
   *  without opening the window (null). */
  function playPit(engine: VtesEngine, state: GameState): DecisionPoint | null {
    const opt = engine
      .decision()!
      .options.find((o) => o.id.startsWith("play:Pit of Contemplation:basic:V1:"));
    expect(opt, ids(engine).join(", ")).toBeDefined();
    engine.choose(opt!.id);
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) return null;
      if (dp.options.some((o) => o.id.startsWith("ability:Cappadocian Crypt"))) return dp;
      if (
        dp.window.startsWith("turn.") &&
        state.eventLog.some((e) => e.type === "ActionResolved")
      ) {
        return null;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    throw new Error("action walk limit reached");
  }

  it("after a successful action requiring Hecata, locks to add 1 blood to a Hecata you control", () => {
    const { state, engine } = cryptGame();
    const dp = playPit(engine, state);
    expect(dp).not.toBeNull();
    expect(dp!.window).toBe("action.afterResolution");
    const offered = dp!.options
      .filter((o) => o.id.startsWith("ability:Cappadocian Crypt:L1:blood:"))
      .map((o) => o.id.split(":").pop())
      .sort();
    // "a Hecata you control": ready or torpid, with room; not another
    // Methuselah's Hecata, not a non-Hecata, not a full vampire.
    expect(offered).toEqual(["H2", "T1", "V1"]);
    expect(offered).not.toContain("W");
    expect(offered).not.toContain("X1");
    expect(offered).not.toContain("F1");

    engine.choose("ability:Cappadocian Crypt:L1:blood:T1");
    expect(find(state, "T1").blood).toBe(1);
    expect(find(state, "H2").blood).toBe(1);
    expect(find(state, "V1").blood).toBe(4);
    expect(seatOf(state, "Alice").permanents[0]!.locked).toBe(true);
  });

  it("offers nothing while locked (positive control: the same fixture unlocked)", () => {
    const locked = cryptGame((s) => {
      seatOf(s, "Alice").permanents[0]!.locked = true;
    });
    expect(locked.state.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(playPit(locked.engine, locked.state)).toBeNull();
    expect(
      locked.state.eventLog.some((e) => e.type === "ActionResolved" && e.success),
    ).toBe(true);

    const unlocked = cryptGame();
    const dp = playPit(unlocked.engine, unlocked.state);
    expect(dp?.options.some((o) => o.id.startsWith("ability:Cappadocian Crypt"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Unholy Sacrament (102345)
// ---------------------------------------------------------------------------

describe("Unholy Sacrament (102345)", () => {
  function sacGame(setup: (s: GameState) => void = () => {}): T {
    return masterPhase(["Unholy Sacrament"], (s) => {
      seatOf(s, "Alice").uncontrolled.push(
        { card: makeMinion("U", "Alice", { sect: "sabbat", title: "bishop", capacity: 5 }), counters: 0 },
        { card: makeMinion("Y", "Alice", { sect: "sabbat", title: null, capacity: 5 }), counters: 0 },
        { card: makeMinion("X", "Alice", { sect: "camarilla", title: "prince", capacity: 5 }), counters: 0 },
        { card: makeMinion("B", "Alice", { sect: "anarch", title: "baron", capacity: 5 }), counters: 0 },
      );
      seatOf(s, "Bob").uncontrolled.push({
        card: makeMinion("BU", "Bob", { sect: "sabbat", title: "bishop", capacity: 5 }),
        counters: 0,
      });
      setup(s);
    });
  }

  it("adds 3 blood to a titled Sabbat vampire in YOUR uncontrolled region and pays 3 pool", () => {
    const { state, engine } = sacGame((s) => {
      seatOf(s, "Alice").uncontrolled[0]!.counters = 2;
    });
    expect(ids(engine)).toContain("play:Unholy Sacrament:-:U:w0");
    const opts = ids(engine);
    expect(opts.some((id) => id.startsWith("play:Unholy Sacrament:-:Y"))).toBe(false); // untitled
    expect(opts.some((id) => id.startsWith("play:Unholy Sacrament:-:X"))).toBe(false); // not Sabbat
    expect(opts.some((id) => id.startsWith("play:Unholy Sacrament:-:B"))).toBe(false); // Anarch
    expect(opts.some((id) => id.includes(":BU:"))).toBe(false); // Bob's uncontrolled

    playMaster(engine, state, "play:Unholy Sacrament:-:U:");
    expect(seatOf(state, "Alice").uncontrolled.find((u) => u.card.id === "U")!.counters).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(7);
    expect(seatOf(state, "Bob").uncontrolled[0]!.counters).toBe(0);
  });

  it("is not offered at 3 pool or less, nor without a valid target", () => {
    const broke = sacGame((s) => {
      seatOf(s, "Alice").pool = 3;
    });
    expect(ids(broke.engine).some((id) => id.startsWith("play:Unholy Sacrament"))).toBe(false);

    const ok = sacGame((s) => {
      seatOf(s, "Alice").pool = 4;
    });
    expect(ids(ok.engine).some((id) => id.startsWith("play:Unholy Sacrament"))).toBe(true);
    playMaster(ok.engine, ok.state, "play:Unholy Sacrament:-:U:");
    expect(seatOf(ok.state, "Alice").pool).toBe(1);
    expect(seatOf(ok.state, "Alice").uncontrolled.find((u) => u.card.id === "U")!.counters).toBe(3);

    const none = masterPhase(["Unholy Sacrament"], (s) => {
      seatOf(s, "Alice").uncontrolled.push({
        card: makeMinion("C", "Alice", { sect: "camarilla", title: "prince", capacity: 5 }),
        counters: 0,
      });
    });
    expect(ids(none.engine).some((id) => id.startsWith("play:Unholy Sacrament"))).toBe(false);
  });
});
