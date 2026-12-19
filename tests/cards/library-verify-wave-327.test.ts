/**
 * Verification wave 327 — priority T2 top-of-list V5 Bloodlines / Hecata
 * actions and allies:
 * Propaganda (101495), Reckless Agitation (101567 + 8168.101567),
 * Revolutionary Council (101631 + 8202.101631), Waters of Duat (102159),
 * Bone Shambler (102293 + 8666.102293), Split the Veil (102297),
 * Paths in Two Worlds (102300), Psychophagia (102302).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook. Each negative
 * assertion has a positive control on the same fixture with only the tested
 * condition changed.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Opt = DecisionPoint["options"][number];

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

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function options(engine: VtesEngine): Opt[] {
  return engine.decision()?.options ?? [];
}

function actionOf(state: GameState) {
  const f = state.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
}

function perm(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? [],
    ...over,
  };
}

function choose(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision for ${prefix}`);
  const opt = dp.options.find((o) => o.id === prefix) ?? dp.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`no option ${prefix}; legal: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
  return opt.id;
}

function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}

function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pick = passivePick(dp);
    if (!pick) return false;
    engine.choose(pick.id);
  }
  return false;
}

function walkUntil(engine: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 160): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (pred(dp)) return true;
    const pick = passivePick(dp);
    if (!pick) return false;
    engine.choose(pick.id);
  }
  return false;
}

/** Walk to the turn frame again, passing every window (action/combat/choices). */
function finish(engine: VtesEngine, state: GameState, limit = 200): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function setUnlockPhase(state: GameState, seat = "Alice"): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.seat = seat;
  tf.phase = "unlock";
  tf.unlockDone = false;
  tf.unlockAbilitiesDone = false;
}

function politicalTrace(cardPrefix: string): Array<[string, string]> {
  return [
    ["Alice", cardPrefix],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}

function driveToTurn(engine: VtesEngine, state: GameState, limit = 180): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

function closeReferendum(engine: VtesEngine, state: GameState, terms?: string): void {
  if (terms) {
    const opt = engine.decision()?.options.find((o) => o.id === terms);
    expect(opt, `terms ${terms} in ${ids(engine).join(", ")}`).toBeDefined();
    engine.choose(opt!.id);
  }
  const vote = engine.decision()?.options.find((o) => o.id === "vote:caller:for");
  if (vote) engine.choose(vote.id);
  for (const seat of ["Alice", "Bob", "Carol"]) {
    const dp = engine.decision();
    if (dp?.seat === seat && dp.options.some((o) => o.id === "pass")) engine.choose("pass");
  }
  let guard = 0;
  while (state.frames.some((f) => f.kind === "referendum") && guard++ < 60) {
    const dp = engine.decision();
    if (!dp) break;
    const pick = passivePick(dp);
    if (!pick) break;
    engine.choose(pick.id);
  }
  driveToTurn(engine, state);
}

// ===========================================================================
// Propaganda (101495)
// ===========================================================================

describe("Propaganda (101495)", () => {
  function game(mode: "basic" | "superior" = "basic") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: mode === "superior" ? "superior" : "basic" }, blood: 4 });
    seatOf(state, "Alice").hand = [{ id: "prop", name: "Propaganda" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: costs 2 blood and bleeds with +1 bleed (unblocked = 2 pool)", () => {
    const { state, engine } = game("basic");
    const bob = seatOf(state, "Bob").pool;
    choose(engine, "play:Propaganda:basic");
    finish(engine, state);
    expect(find(state, "V1").blood).toBe(2); // 2-blood card cost
    expect(seatOf(state, "Bob").pool).toBe(bob - 2);
    expect(engine.decision()?.window).toBe("turn.minion");
  });

  it("printed: basic — titled vampires cannot block, untitled vampires can (positive control)", () => {
    const { engine } = game("basic");
    find(engine.state, "W").title = "prince";
    choose(engine, "play:Propaganda:basic");
    expect(walkUntil(engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:")))).toBe(true);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "block:W")).toBe(false);
    expect(dp.options.some((o) => o.id === "block:M")).toBe(true);

    const control = game("basic");
    choose(control.engine, "play:Propaganda:basic");
    expect(
      walkUntil(control.engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:"))),
    ).toBe(true);
    expect(control.engine.decision()!.options.some((o) => o.id === "block:W")).toBe(true);

    // The superior version prints "As above", so titled vampires cannot
    // block it either.
    const sup = game("superior");
    find(sup.engine.state, "W").title = "baron";
    choose(sup.engine, "play:Propaganda:superior");
    expect(
      walkUntil(sup.engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:"))),
    ).toBe(true);
    expect(sup.engine.decision()!.options.some((o) => o.id === "block:W")).toBe(false);
    expect(sup.engine.decision()!.options.some((o) => o.id === "block:M")).toBe(true);
  });

  it("printed: superior adds +1 bleed and the TARGET locks a ready unlocked minion they control", () => {
    const { state, engine } = game("superior");
    const bob = seatOf(state, "Bob").pool;
    // Ineligible candidates: locked, torpid, and another seat's minion.
    find(state, "W").locked = true;
    find(state, "M").inTorpor = true;
    seatOf(state, "Bob").minions.push(
      makeMinion("M2", "Bob", { name: "M2" }),
      makeMinion("B3", "Bob", { name: "B3", locked: true }),
    );
    seatOf(state, "Alice").minions.push(makeMinion("A2", "Alice", { name: "A2" }));
    // Keep one eligible Bob minion (M2) and make M eligible too for the choice.
    find(state, "M").inTorpor = false;
    choose(engine, "play:Propaganda:superior");
    expect(walkUntil(engine, (dp) => dp.window === "choice")).toBe(true);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    const lockOpts = dp.options.filter((o) => o.id.includes("lockOwnMinion:"));
    expect(lockOpts.map((o) => o.id)).toEqual(
      expect.arrayContaining([
        "choice:Propaganda:prop:lockOwnMinion:M",
        "choice:Propaganda:prop:lockOwnMinion:M2",
      ]),
    );
    expect(lockOpts.some((o) => o.id.includes("lockOwnMinion:W"))).toBe(false);
    expect(lockOpts.some((o) => o.id.includes("lockOwnMinion:B3"))).toBe(false);
    expect(lockOpts.some((o) => o.id.includes("lockOwnMinion:A2"))).toBe(false);
    engine.choose("choice:Propaganda:prop:lockOwnMinion:M");
    expect(find(state, "M").locked).toBe(true);
    expect(find(state, "M2").locked).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(bob - 2); // superior also bleeds +1
  });

  it("printed: superior target with no ready unlocked minion locks nobody (no choice frame)", () => {
    const { state, engine } = game("superior");
    find(state, "W").locked = true;
    find(state, "M").inTorpor = true;
    const bob = seatOf(state, "Bob").pool;
    choose(engine, "play:Propaganda:superior");
    let sawChoice = false;
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "choice") sawChoice = true;
      if (state.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(sawChoice).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(bob - 2);
  });
});

// ===========================================================================
// Reckless Agitation (101567)
// ===========================================================================

describe("Reckless Agitation (101567)", () => {
  function game(setup: (state: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 5, blood: 4 });
    seatOf(state, "Alice").hand = [{ id: "ra", name: "Reckless Agitation" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function toTerms(t: T): void {
    runTrace(t.engine, politicalTrace("play:Reckless Agitation"));
    expect(t.engine.decision()?.window).toBe("referendum.terms");
  }

  it("printed: requires an Independent or Anarch vampire with capacity 5+; costs 2 blood", () => {
    const anarch = game();
    expect(ids(anarch.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(true);

    const independent = game((s) => {
      Object.assign(find(s, "V1"), { sect: "independent", capacity: 6 });
    });
    expect(ids(independent.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(true);

    const small = game((s) => {
      find(s, "V1").capacity = 4;
    });
    expect(ids(small.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(false);

    const camarilla = game((s) => {
      find(s, "V1").sect = "camarilla";
    });
    expect(ids(camarilla.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(false);

    const paid = game();
    toTerms(paid);
    closeReferendum(paid.engine, paid.state, "terms:Bob=3,Carol=3");
    expect(find(paid.state, "V1").blood).toBe(2);
  });

  it("printed: allocates 6 points among two or more other Methuselahs", () => {
    const t = game();
    toTerms(t);
    const terms = options(t.engine).filter((o) => o.kind === "chooseTerms");
    expect(terms.length).toBeGreaterThan(0);
    for (const o of terms) {
      const parts = o.params["alloc"]!.split(",").map((p) => Number(p.split("=")[1]));
      expect(parts.reduce((a, b) => a + b, 0)).toBe(6);
      expect(parts.filter((n) => n > 0).length).toBeGreaterThanOrEqual(2);
    }
    expect(terms.some((o) => o.params["alloc"] === "Bob=3,Carol=3")).toBe(true);
  });

  it("LSJ 20000622: cannot allocate 6 points to a single Methuselah, nor any point to yourself", () => {
    const t = game();
    toTerms(t);
    const terms = options(t.engine).filter((o) => o.kind === "chooseTerms");
    expect(terms.some((o) => o.params["alloc"] === "Bob=3,Carol=3")).toBe(true); // control
    expect(terms.some((o) => o.params["alloc"] === "Bob=6")).toBe(false);
    expect(terms.some((o) => o.params["alloc"] === "Carol=6")).toBe(false);
    expect(terms.some((o) => o.params["alloc"]!.includes("Alice="))).toBe(false);
    for (const o of terms) {
      const positive = o.params["alloc"]!.split(",").filter((p) => Number(p.split("=")[1]) > 0);
      expect(positive.length, o.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("LSJ 20100129: cannot be played if there is only one opponent left", () => {
    const control = game();
    expect(ids(control.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(true);
    const onlyOne = game((s) => {
      seatOf(s, "Carol").ousted = true;
    });
    expect(ids(onlyOne.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(false);
  });

  it("ANK 20191228 (G00158): cannot be played when the referendum terms cannot legally be met", () => {
    const control = game();
    expect(ids(control.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(true);
    const illegal = game((s) => {
      seatOf(s, "Carol").ousted = true;
      seatOf(s, "Carol").minions = [];
    });
    expect(ids(illegal.engine).some((id) => id.startsWith("play:Reckless Agitation"))).toBe(false);
  });

  it("LSJ 20020819 (G00135): can allocate more points than a Methuselah has pool", () => {
    const t = game((s) => {
      seatOf(s, "Bob").pool = 1;
    });
    toTerms(t);
    closeReferendum(t.engine, t.state, "terms:Bob=3,Carol=3");
    expect(
      t.state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob" && e.amount === 3),
    ).toBe(true);
    expect(seatOf(t.state, "Bob").ousted).toBe(true);
    expect(seatOf(t.state, "Bob").pool).toBe(-2);
  });

  it("LSJ 20000309 (G00015): simultaneous ousts award prey VPs, only survivors gain six pool", () => {
    const t = game((s) => {
      seatOf(s, "Bob").pool = 2;
      seatOf(s, "Carol").pool = 2;
    });
    toTerms(t);
    closeReferendum(t.engine, t.state, "terms:Bob=3,Carol=3");
    const [alice, bob, carol] = t.state.seats;
    expect(alice).toMatchObject({ ousted: false, victoryPoints: 2, pool: 16 });
    expect(bob).toMatchObject({ ousted: true, victoryPoints: 1, pool: -1 });
    expect(carol).toMatchObject({ ousted: true, victoryPoints: 0, pool: -1 });
  });
});

// ===========================================================================
// Revolutionary Council (101631)
// ===========================================================================

describe("Revolutionary Council (101631)", () => {
  function game(setup: (state: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", title: "baron", blood: 4 });
    seatOf(state, "Alice").minions.push(
      makeMinion("V2", "Alice", { name: "V2", sect: "anarch" }),
      makeMinion("V3", "Alice", { name: "V3", sect: "anarch" }),
    );
    seatOf(state, "Alice").hand = [{ id: "rc", name: "Revolutionary Council" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function toTerms(t: T): void {
    runTrace(t.engine, [["Alice", "play:Revolutionary Council"]]);
    expect(walkTo(t.engine, "terms:")).toBe(true);
  }

  it("printed: requires a baron", () => {
    const baron = game();
    expect(ids(baron.engine).some((id) => id.startsWith("play:Revolutionary Council"))).toBe(true);

    const none = game((s) => {
      find(s, "V1").title = null;
    });
    expect(ids(none.engine).some((id) => id.startsWith("play:Revolutionary Council"))).toBe(false);
    const prince = game((s) => {
      find(s, "V1").title = "prince";
    });
    expect(ids(prince.engine).some((id) => id.startsWith("play:Revolutionary Council"))).toBe(false);
  });

  it("printed: chooses X ready unlocked Anarchs you control; 2X points; locations and equipment capped at 1", () => {
    const t = game((s) => {
      seatOf(s, "Bob").permanents.push(perm("loc", "Alamut", { tags: ["location"] }));
      find(s, "W").attached.push(perm("gun", ".44 Magnum", { tags: ["equipment"] }));
    });
    toTerms(t);
    const terms = ids(t.engine).filter((o) => o.startsWith("terms:"));
    expect(terms.some((o) => o.startsWith("terms:V2:"))).toBe(true);
    expect(terms.some((o) => o.startsWith("terms:V2,V3:"))).toBe(true);
    expect(terms.every((o) => !o.startsWith("terms:V1"))).toBe(true); // locked at announcement
    const four = terms.find((o) => o.startsWith("terms:V2,V3:"))!;
    const total = four
      .slice("terms:V2,V3:".length)
      .split(",")
      .reduce((n, part) => n + Number(part.split("=")[1]), 0);
    expect(total).toBe(4); // 2X
    expect(terms.some((o) => o.includes("card:loc=1"))).toBe(true);
    expect(terms.some((o) => o.includes("card:gun=1"))).toBe(true);
    expect(terms.some((o) => /card:loc=[2-9]/.test(o))).toBe(false);
  });

  it("printed: only ready unlocked Anarchs you control may be chosen", () => {
    const t = game((s) => {
      find(s, "V2").locked = true;
      find(s, "V3").sect = "camarilla";
      find(s, "W").sect = "anarch"; // Bob's Anarch
      seatOf(s, "Alice").minions.push(makeMinion("V4", "Alice", { name: "V4", sect: "anarch" }));
    });
    toTerms(t);
    const terms = ids(t.engine).filter((o) => o.startsWith("terms:"));
    expect(terms.length).toBeGreaterThan(0);
    expect(terms.every((o) => o.startsWith("terms:V4:"))).toBe(true);
  });

  it("LSJ 20081203: unlocked Anarchs chosen at terms still count if locked during the vote", () => {
    const control = game();
    toTerms(control);
    expect(ids(control.engine).some((o) => o.startsWith("terms:V2,V3:"))).toBe(true);

    const preLocked = game((s) => {
      find(s, "V2").locked = true;
    });
    toTerms(preLocked);
    expect(ids(preLocked.engine).some((o) => o.startsWith("terms:V2"))).toBe(false);

    const t = game();
    toTerms(t);
    const opt = ids(t.engine).find((o) => o.startsWith("terms:V2,V3:") && o.includes("Carol=4"));
    expect(opt, ids(t.engine).join(", ")).toBeDefined();
    t.engine.choose(opt!);
    // Locked during the polling/vote step, after the terms were chosen.
    find(t.state, "V2").locked = true;
    closeReferendum(t.engine, t.state);
    expect(seatOf(t.state, "Carol").pool).toBe(6); // 2X = 4 still burns
    expect(find(t.state, "V2").locked).toBe(true);
    expect(find(t.state, "V3").locked).toBe(true);
  });

  it("LSJ 20080603 / LSJ 20050128 (G00037): requiring a baron counts as requiring an Anarch", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(perm("gm", "Garibaldi-Meucci Museum", { tags: ["location"] }));
    seatOf(state, "Alice").hand = [{ id: "h1", name: "Conditioning" }];
    seatOf(state, "Alice").ashHeap = [
      { id: "rc", name: "Revolutionary Council" },
      { id: "gv", name: "Govern the Unaligned" },
    ];
    setUnlockPhase(state, "Alice");
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.unlockDone = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Garibaldi-Meucci Museum:gm:exchange"]]);
    const opts = ids(engine);
    expect(opts).toContain("choice:Garibaldi-Meucci Museum:gm:ashExchangeTake:rc");
    expect(opts).not.toContain("choice:Garibaldi-Meucci Museum:gm:ashExchangeTake:gv");
  });

  it("LSJ 20020819 (G00135): can allocate more points than a Methuselah has pool", () => {
    const t = game((s) => {
      seatOf(s, "Bob").pool = 1;
    });
    toTerms(t);
    closeReferendum(t.engine, t.state, "terms:V2:Bob=2");
    expect(
      t.state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob" && e.amount === 2),
    ).toBe(true);
    expect(seatOf(t.state, "Bob").ousted).toBe(true);
    expect(seatOf(t.state, "Bob").pool).toBe(-1);
  });

  it("printed: locks chosen Anarchs, burns pool per point, burns allocated locations and equipment", () => {
    const t = game((s) => {
      seatOf(s, "Bob").permanents.push(perm("loc", "Alamut", { tags: ["location"] }));
      find(s, "W").attached.push(perm("sh", "Secure Haven", { tags: ["location"] }));
      find(s, "M").attached.push(perm("gun", ".44 Magnum", { tags: ["equipment"] }));
    });
    toTerms(t);
    const pick = ids(t.engine).find(
      (o) =>
        o.startsWith("terms:V2,V3:") &&
        o.includes("Bob=1") &&
        o.includes("card:loc=1") &&
        o.includes("card:sh=1") &&
        o.includes("card:gun=1"),
    );
    expect(pick, ids(t.engine).join(", ")).toBeDefined();
    t.engine.choose(pick!);
    closeReferendum(t.engine, t.state);
    expect(find(t.state, "V2").locked).toBe(true);
    expect(find(t.state, "V3").locked).toBe(true);
    expect(seatOf(t.state, "Bob").pool).toBe(9);
    expect(seatOf(t.state, "Bob").permanents.some((p) => p.card.id === "loc")).toBe(false);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "sh")).toBe(false);
    expect(find(t.state, "M").attached.some((p) => p.card.id === "gun")).toBe(false);
  });
});

// ===========================================================================
// Waters of Duat (102159)
// ===========================================================================

describe("Waters of Duat (102159)", () => {
  function game(setup: (state: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: "Ministry",
      sect: "independent",
      capacity: 5,
      blood: 5,
    });
    seatOf(state, "Alice").hand = [{ id: "wd", name: "Waters of Duat" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function play(engine: VtesEngine, state: GameState, searchChoice?: string, stopAtChoice = false): void {
    if (!walkTo(engine, "play:Waters of Duat")) throw new Error("Waters of Duat not offered");
    engine.choose(ids(engine).find((o) => o.startsWith("play:Waters of Duat"))!);
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "choice") {
        if (stopAtChoice) return;
        const pick = searchChoice ?? dp.options.find((o) => o.id.endsWith(":none"))?.id ?? dp.options[0]!.id;
        engine.choose(pick);
        searchChoice = undefined;
        continue;
      }
      if (state.frames.every((f) => f.kind === "turn")) return;
      const pick = passivePick(dp);
      if (!pick) return;
      engine.choose(pick.id);
    }
  }

  it("printed: costs 1 blood, +1 stealth, requires a non-sterile Ministry with capacity 5+", () => {
    const ok = game();
    const actionId: string[] = [];
    const engine = ok.engine;
    expect(walkTo(engine, "play:Waters of Duat")).toBe(true);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Waters of Duat"))!);
    expect(walkUntil(engine, (dp) => dp.window === "action.effects" || dp.window === "action.announce")).toBe(true);
    const af = actionOf(ok.state)!;
    actionId.push(af.actionId);
    expect(currentStealth(ok.state, af.actionId)).toBe(1);
    finish(engine, ok.state);
    expect(find(ok.state, "V1").blood).toBe(4); // paid 1 blood

    const small = game((s) => {
      find(s, "V1").capacity = 4;
    });
    expect(ids(small.engine).some((o) => o.startsWith("play:Waters of Duat"))).toBe(false);

    const wrong = game((s) => {
      find(s, "V1").clan = "Brujah";
    });
    expect(ids(wrong.engine).some((o) => o.startsWith("play:Waters of Duat"))).toBe(false);

    const sterile = game((s) => {
      find(s, "V1").sterile = true;
    });
    expect(ids(sterile.engine).some((o) => o.startsWith("play:Waters of Duat"))).toBe(false);

    const older = game((s) => {
      find(s, "V1").capacity = 7;
    });
    expect(ids(older.engine).some((o) => o.startsWith("play:Waters of Duat"))).toBe(true);
  });

  it("printed: becomes a 1-capacity non-unique Ministry vampire taking the creator's sect; must hunt this turn", () => {
    for (const sect of ["independent", "anarch"] as const) {
      const { state, engine } = game((s) => {
        find(s, "V1").sect = sect;
      });
      play(engine, state);
      const token = find(state, "wd");
      expect(token.kind).toBe("vampire");
      expect(token.capacity).toBe(1);
      expect(token.clan).toBe("Ministry"); // Follower of Set legacy name
      expect(token.sect).toBe(sect); // rulebook glossary: creator's sect
      expect(token.nonUnique).toBe(true);
      expect(token.blood).toBe(0);
      expect(token.locked).toBe(false);
      expect(token.mustHuntThisTurn).toBe(true);
      expect(token.cannotActThisTurn).toBe(false);
    }
    // Positive/negative requirement already covered above; also check the
    // token's hunt obligation blocks other minions until discharged.
    const { state, engine } = game();
    seatOf(state, "Alice").minions.push(makeMinion("V2", "Alice", { name: "V2", blood: 2 }));
    play(engine, state);
    const idsNow = ids(engine);
    expect(idsNow).toContain("hunt:wd");
    expect(idsNow.some((o) => o === "bleed:V2" || o === "bleed:V1")).toBe(false);
  });

  it("printed: can search library, hand and/or ash heap for a Discipline master card and put it on the token", () => {
    const { state, engine } = game((s) => {
      seatOf(s, "Alice").hand.push({ id: "h1", name: "Potence" });
      seatOf(s, "Alice").library = [
        { id: "filler", name: "Conditioning" },
        { id: "l1", name: "Celerity" },
      ];
      seatOf(s, "Alice").ashHeap = [{ id: "a1", name: "Dominate" }];
    });
    play(engine, state, undefined, true);
    const dp = engine.decision()!;
    expect(dp.window).toBe("choice");
    expect(ids(engine)).toEqual(
      expect.arrayContaining([
        "choice:Waters of Duat:wd:searchDiscipline:library:l1",
        "choice:Waters of Duat:wd:searchDiscipline:hand:h1",
        "choice:Waters of Duat:wd:searchDiscipline:ashHeap:a1",
        "choice:Waters of Duat:wd:searchDiscipline:none",
      ]),
    );
    expect(ids(engine).some((o) => o.includes(":filler"))).toBe(false);
    expect(ids(engine).some((o) => o.includes("Conditioning"))).toBe(false);
    engine.choose("choice:Waters of Duat:wd:searchDiscipline:library:l1");
    const token = find(state, "wd");
    expect(token.attached.some((p) => p.card.name === "Celerity")).toBe(true);
    expect(seatOf(state, "Alice").library.some((c) => c.id === "l1")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });

  it("printed: declining the search still shuffles and leaves the library master in place", () => {
    const { state, engine } = game((s) => {
      seatOf(s, "Alice").library = [
        { id: "filler", name: "Conditioning" },
        { id: "l1", name: "Celerity" },
      ];
    });
    play(engine, state, "choice:Waters of Duat:wd:searchDiscipline:none");
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
    expect(seatOf(state, "Alice").library.some((c) => c.id === "l1")).toBe(true);
    expect(find(state, "wd").attached).toHaveLength(1); // only its own self card
  });

  it("LSJ 20020115: burned, the token is a plain action card in the ash heap (not a vampire)", () => {
    const { state, engine } = game();
    play(engine, state);
    const token = find(state, "wd");
    expect(token.kind).toBe("vampire"); // it IS a vampire while in play
    engine.burnMinion("wd");
    const heap = (seatOf(state, "Alice").ashHeap ?? []).filter((c) => c.name === "Waters of Duat");
    expect(heap).toHaveLength(1);
    expect(heap[0]!.crypt).not.toBe(true);
    expect(heap[0]!.burntVampire).toBeUndefined();
    expect(seatOf(state, "Alice").crypt.some((c) => c.id === "wd")).toBe(false);
  });

  it("RTR 19990712: moved to the uncontrolled region it stays a vampire and can be influenced", () => {
    const { state, engine } = game();
    play(engine, state);
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "wd" });
    const u = seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "wd")!;
    expect(u).toBeDefined();
    expect(u.card.kind).toBe("vampire");
    expect(u.card.clan).toBe("Ministry");
    expect(u.card.actionCard).toBe(true);
    u.counters = 1;
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "influence";
      tf.transfersLeft = 0;
    }
    const opt = ids(engine).find((o) => o === "inf:out:wd");
    expect(opt).toBe("inf:out:wd");
    engine.choose("inf:out:wd");
    expect(seatOf(state, "Alice").minions.some((m) => m.id === "wd")).toBe(true);
    expect(seatOf(state, "Alice").uncontrolled.some((x) => x.card.id === "wd")).toBe(false);
  });

  it("LSJ 20041201-2: if it would be put into the crypt it is burned instead", () => {
    const { state, engine } = game();
    play(engine, state);
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "wd" });
    const cryptBefore = seatOf(state, "Alice").crypt.length;
    engine.emit({ type: "UncontrolledReturnedToCrypt", seat: "Alice", minion: "wd" });
    expect(seatOf(state, "Alice").crypt.length).toBe(cryptBefore);
    expect(seatOf(state, "Alice").crypt.some((c) => c.id === "wd")).toBe(false);
    expect(seatOf(state, "Alice").uncontrolled.some((x) => x.card.id === "wd")).toBe(false);
    const heap = (seatOf(state, "Alice").ashHeap ?? []).filter((c) => c.name === "Waters of Duat");
    expect(heap).toHaveLength(1);
    expect(heap[0]!.crypt).not.toBe(true);
  });
});

// ===========================================================================
// Bone Shambler (102293)
// ===========================================================================

describe("Bone Shambler (102293)", () => {
  function selfEntry(id: string, mode: "basic" | "superior" = "basic"): PermanentInPlay {
    return {
      card: { id, name: "Bone Shambler" },
      locked: false,
      usedThisPhase: false,
      statics: testRegistry["Bone Shambler"]!.allyEntry!(mode).statics,
      tags: ["zombie"],
    };
  }

  function inPlay(id: string, mode: "basic" | "superior" = "basic", over: Partial<MinionState> = {}): MinionState {
    return makeAlly(id, "Alice", 1, {
      name: "Bone Shambler",
      bleedAmount: 1,
      attached: [selfEntry(id, mode)],
      ...over,
    });
  }

  function board(mode: "basic" | "superior" = "basic") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: "Hecata",
      disciplines: { obl: mode === "superior" ? "superior" : "basic" },
      blood: 5,
      capacity: 8,
    });
    seatOf(state, "Alice").pool = 10;
    seatOf(state, "Alice").hand = [{ id: "bs", name: "Bone Shambler" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: a Hecata with Oblivion recruits a 1-life, 1-strength, 1-bleed zombie; non-Hecata / no-Oblivion cannot", () => {
    const basic = board("basic");
    const play = ids(basic.engine).find((o) => o.startsWith("play:Bone Shambler"));
    expect(play).toBeDefined();
    expect(ids(basic.engine).some((o) => o.startsWith("play:Bone Shambler:superior"))).toBe(false);
    basic.engine.choose(play!);
    finish(basic.engine, basic.state);
    const bs = find(basic.state, "bs");
    expect(bs.kind).toBe("ally");
    expect(bs.blood).toBe(1);
    expect(bs.capacity).toBe(1);
    expect(bs.strength).toBe(1);
    expect(bs.bleedAmount).toBe(1);
    expect(bs.attached.find((p) => p.card.id === "bs")!.tags).toContain("zombie");
    expect(bs.cannotActThisTurn).toBe(true); // recruited this turn
    expect(find(basic.state, "V1").blood).toBe(4); // 1-blood recruit cost

    const superior = board("superior");
    expect(ids(superior.engine).some((o) => o.startsWith("play:Bone Shambler:superior"))).toBe(true);
    expect(ids(superior.engine).some((o) => o.startsWith("play:Bone Shambler:basic"))).toBe(true);

    const wrongClan = board("superior");
    find(wrongClan.state, "V1").clan = "Brujah";
    expect(ids(wrongClan.engine).some((o) => o.startsWith("play:Bone Shambler"))).toBe(false);

    const noObl = board("basic");
    find(noObl.state, "V1").disciplines = {};
    expect(ids(noObl.engine).some((o) => o.startsWith("play:Bone Shambler"))).toBe(false);
  });

  it("printed: basic — locks another copy for +1 bleed; superior adds a Hecata burning 1 blood for +1 bleed", () => {
    // Basic board: two copies, the first bleeds.
    const basic = threeSeatGame();
    seatOf(basic, "Alice").minions.push(inPlay("bs1", "basic"), inPlay("bs2", "basic"));
    const e1 = new VtesEngine(basic, testRegistry);
    choose(e1, "bleed:bs1");
    expect(walkTo(e1, "ability:Bone Shambler")).toBe(true);
    expect(ids(e1).some((o) => o.startsWith("ability:Bone Shambler:bs1:copybleed:bs2"))).toBe(true);
    expect(ids(e1).some((o) => o.includes(":clanbleed:"))).toBe(false);

    // Superior board: copybleed and Hecata clanbleed both offered.
    const sup = threeSeatGame();
    Object.assign(find(sup, "V1"), { clan: "Hecata", blood: 2 });
    find(sup, "W").clan = "Brujah";
    seatOf(sup, "Alice").minions.push(inPlay("bs1", "superior"), inPlay("bs2", "superior"));
    const e2 = new VtesEngine(sup, testRegistry);
    choose(e2, "bleed:bs1");
    expect(walkUntil(e2, (dp) => dp.options.some((o) => o.id.includes(":clanbleed:")))).toBe(true);
    expect(ids(e2).some((o) => o === "ability:Bone Shambler:bs1:copybleed:bs2")).toBe(true);
    expect(ids(e2).some((o) => o === "ability:Bone Shambler:bs1:clanbleed:V1")).toBe(true);
    expect(ids(e2).some((o) => o.includes("clanbleed:W"))).toBe(false);
    e2.choose("ability:Bone Shambler:bs1:clanbleed:V1");
    expect(find(sup, "V1").blood).toBe(1);
    expect(sup.eventLog.some((e) => e.type === "BleedAmountModified" && e.delta === 1)).toBe(true);
  });

  it("printed: Hecata must have 1 blood to pay the superior bonus (negative) and copy must be another copy you control", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Hecata", blood: 0, locked: true });
    seatOf(state, "Alice").minions.push(inPlay("bs1", "superior"), inPlay("bs2", "superior"));
    // A Bone Shambler owned by Bob is not a copy YOU control.
    seatOf(state, "Bob").minions.push(
      makeAlly("bx", "Bob", 1, { name: "Bone Shambler", attached: [selfEntry("bx", "basic")] }),
    );
    const engine = new VtesEngine(state, testRegistry);
    choose(engine, "bleed:bs1");
    expect(walkUntil(engine, (dp) => dp.options.some((o) => o.id.includes("copybleed")))).toBe(true);
    expect(ids(engine).some((o) => o.includes("clanbleed:V1"))).toBe(false); // 0 blood
    expect(ids(engine).some((o) => o.includes("copybleed:bx"))).toBe(false); // not yours
    expect(ids(engine).some((o) => o === "ability:Bone Shambler:bs1:copybleed:bs2")).toBe(true);

    // Positive control: a Hecata with 1 blood is offered the clanbleed option.
    const control = threeSeatGame();
    Object.assign(find(control, "V1"), { clan: "Hecata", blood: 1, locked: true });
    seatOf(control, "Alice").minions.push(inPlay("bs1", "superior"), inPlay("bs2", "superior"));
    const engine2 = new VtesEngine(control, testRegistry);
    choose(engine2, "bleed:bs1");
    expect(walkUntil(engine2, (dp) => dp.options.some((o) => o.id.includes("clanbleed:V1")))).toBe(true);
  });

  it("ANK 20180517: a copy recruited this turn can be locked to grant the bleed bonus", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").minions.push(
      inPlay("bs1", "basic"),
      inPlay("bs2", "basic", { cannotActThisTurn: true }), // recruited this turn
    );
    const engine = new VtesEngine(state, testRegistry);
    choose(engine, "bleed:bs1");
    expect(walkTo(engine, "ability:Bone Shambler")).toBe(true);
    expect(ids(engine)).toContain("ability:Bone Shambler:bs1:copybleed:bs2");
    engine.choose("ability:Bone Shambler:bs1:copybleed:bs2");
    expect(find(state, "bs2").locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BleedAmountModified" && e.delta === 1)).toBe(true);
  });

  it("ANK 20231124 (G00117): the bleed increase is only offered during a bleed action before Action Resolution", () => {
    // LSJ 19970718: same G00117 timing rule, asserted by this test.
    const state = threeSeatGame();
    seatOf(state, "Alice").minions.push(inPlay("bs1", "basic"), inPlay("bs2", "basic"));
    const engine = new VtesEngine(state, testRegistry);
    choose(engine, "bleed:bs1");
    let offeredBefore = false;
    let resolved = false;
    let offeredAfter = false;
    for (let i = 0; i < 100; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const has = dp.options.some((o) => o.id.includes("copybleed"));
      if (state.eventLog.some((e) => e.type === "ActionResolved")) resolved = true;
      if (has && !resolved) offeredBefore = true;
      if (has && resolved) offeredAfter = true;
      if (state.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(offeredBefore).toBe(true);
    expect(offeredAfter).toBe(false);

    // Non-bleed action: the ability is not offered at all.
    const hunt = threeSeatGame();
    Object.assign(find(hunt, "V1"), { blood: 0 });
    seatOf(hunt, "Alice").minions.push(inPlay("bs1", "basic"), inPlay("bs2", "basic"));
    const e2 = new VtesEngine(hunt, testRegistry);
    choose(e2, "hunt:V1");
    for (let i = 0; i < 60; i++) {
      const dp = e2.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes("copybleed"))).toBe(false);
      if (hunt.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      e2.choose(pick.id);
    }
  });

  it("printed: cannot have or use equipment or retainers", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3 });
    seatOf(state, "Alice").minions.push(inPlay("bs1", "basic"));
    seatOf(state, "Alice").hand = [
      { id: "kv", name: "Kevlar Vest" },
      { id: "js", name: "J. S. Simmons, Esq." },
    ];
    seatOf(state, "Alice").pool = 10;
    const engine = new VtesEngine(state, testRegistry);
    const equip = ids(engine).filter((o) => o.startsWith("play:Kevlar Vest"));
    expect(equip.some((o) => o.includes(":V1"))).toBe(true); // positive control
    expect(equip.some((o) => o.includes(":bs1"))).toBe(false);
    const retainer = ids(engine).filter((o) => o.startsWith("play:J. S. Simmons"));
    expect(retainer.some((o) => o.includes(":V1"))).toBe(true); // positive control
    expect(retainer.some((o) => o.includes(":bs1"))).toBe(false);
  });

  it("printed: cannot USE an attached equipment's maneuver credit", () => {
    function rangeWithGoggles(bearer: "bs1" | "V1"): { offered: boolean } {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 4 });
      const goggles: PermanentInPlay = {
        card: { id: "gog", name: "IR Goggles" },
        locked: false,
        usedThisPhase: false,
        statics: { maneuverPerCombat: 1 },
        tags: ["equipment"],
      };
      if (bearer === "bs1") {
        const bs = inPlay("bs1", "basic", { cannotActThisTurn: false });
        bs.attached.push(goggles);
        seatOf(state, "Alice").minions.push(bs);
      } else {
        find(state, "V1").attached.push(goggles);
      }
      const engine = new VtesEngine(state, testRegistry);
      engine.choose(`bleed:${bearer}`);
      // Bob blocks with M (0 intercept vs 0 stealth).
      expect(walkUntil(engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "block:M"))).toBe(true);
      engine.choose("block:M");
      let offered = false;
      for (let i = 0; i < 120; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.window === "combat.range" && dp.options.some((o) => o.id === "maneuver:credit")) offered = true;
        if (state.frames.every((f) => f.kind === "turn")) break;
        const pick = passivePick(dp);
        if (!pick) break;
        engine.choose(pick.id);
      }
      return { offered };
    }
    expect(rangeWithGoggles("V1").offered).toBe(true); // positive control
    expect(rangeWithGoggles("bs1").offered).toBe(false);
  });
});

// ===========================================================================
// Split the Veil (102297)
// ===========================================================================

describe("Split the Veil (102297)", () => {
  function withVeil(counters: number, heap: Array<{ id: string; name: string }> = []) {
    const state = threeSeatGame();
    setUnlockPhase(state, "Alice");
    seatOf(state, "Alice").permanents.push({
      card: { id: "sv", name: "Split the Veil" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
      counters,
    });
    seatOf(state, "Alice").ashHeap = heap;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: Hecata +1 stealth action puts this card in play with 2 counters; non-Hecata cannot play it", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Hecata", blood: 4 });
    seatOf(state, "Alice").hand = [{ id: "svp", name: "Split the Veil" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(walkTo(engine, "play:Split the Veil")).toBe(true);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Split the Veil"))!);
    expect(walkUntil(engine, (dp) => dp.window === "action.effects" || dp.window === "action.announce")).toBe(true);
    const af = actionOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1);
    finish(engine, state);
    const card = seatOf(state, "Alice").permanents.find((p) => p.card.id === "svp");
    expect(card).toBeDefined();
    expect(card!.counters).toBe(2);
    expect(find(state, "V1").blood).toBe(4); // no blood cost

    const wrong = threeSeatGame();
    Object.assign(find(wrong, "V1"), { clan: "Brujah", blood: 4 });
    seatOf(wrong, "Alice").hand = [{ id: "svp", name: "Split the Veil" }];
    expect(ids(new VtesEngine(wrong, testRegistry)).some((o) => o.startsWith("play:Split the Veil"))).toBe(false);
  });

  it("printed: during YOUR unlock phase you may burn 1 counter; optional and not offered out of turn", () => {
    const mine = withVeil(2, [{ id: "scr", name: "Screamer" }]);
    expect(ids(mine.engine)).toContain("ability:Split the Veil:sv:tick");
    runTrace(mine.engine, [["Alice", "ability:Split the Veil:sv:tick"]]);
    expect(seatOf(mine.state, "Alice").permanents[0]!.counters).toBe(1);
    expect(ids(mine.engine)).not.toContain("ability:Split the Veil:sv:tick"); // once per phase

    const other = withVeil(2, [{ id: "scr", name: "Screamer" }]);
    setUnlockPhase(other.state, "Bob");
    expect(ids(other.engine)).not.toContain("ability:Split the Veil:sv:tick");
  });

  it("printed: at no counters it burns itself and returns a wraith or zombie ally with starting life", () => {
    const { state, engine } = withVeil(1, [
      { id: "pa", name: "Political Ally" },
      { id: "scr", name: "Screamer" },
    ]);
    runTrace(engine, [["Alice", "ability:Split the Veil:sv:tick"]]);
    expect(ids(engine)).toContain("choice:Split the Veil:sv:returnAlly:scr");
    expect(ids(engine)).not.toContain("choice:Split the Veil:sv:returnAlly:pa");
    engine.choose("choice:Split the Veil:sv:returnAlly:scr");
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "sv")).toBe(false);
    const back = find(state, "scr");
    expect(back.kind).toBe("ally");
    expect(back.blood).toBe(1); // starting life
    expect(back.cannotActThisTurn).toBe(false);
  });

  it("printed: with no legal ally the last tick still burns the card", () => {
    const { state, engine } = withVeil(1, [{ id: "cond", name: "Conditioning" }]);
    runTrace(engine, [["Alice", "ability:Split the Veil:sv:tick"]]);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "sv")).toBe(false);
    expect(engine.decision()?.window).not.toBe("choice");
  });

  it("RBK recruit-ally (G00110): a returned ally that requires a Discipline comes back at the BASIC version", () => {
    // Bone Shambler requires Oblivion; the basic version lacks the superior
    // clanbleed clause. Alice has no Hecata / no Oblivion at all.
    const { state, engine } = withVeil(1, [{ id: "bsh", name: "Bone Shambler" }]);
    find(state, "V1").clan = "Brujah";
    runTrace(engine, [["Alice", "ability:Split the Veil:sv:tick"]]);
    engine.choose("choice:Split the Veil:sv:returnAlly:bsh");
    const back = find(state, "bsh");
    const self = back.attached.find((p) => p.card.id === "bsh")!;
    expect(back.kind).toBe("ally");
    expect(back.blood).toBe(1); // printed starting life
    expect(self.statics.bleedFromCopy).toEqual({ cost: "lockCopy", amount: 1 });
    expect(self.statics.bleedFromClanBlood).toBeUndefined();
    // RBK equip: not applicable — Split the Veil moves an ally, never equipment.
    // RBK employ-retainer: not applicable — Split the Veil moves an ally, never a retainer.
  });

  it("LSJ 20100204 / LSJ 20040518-2 / LSJ 20100302-1 (G00110): requirements do not apply and the returned ally can act this turn", () => {
    const { state, engine } = withVeil(1, [{ id: "gd", name: "Gravebound Drone" }]);
    find(state, "V1").clan = "Brujah";
    find(state, "V1").disciplines = {};
    runTrace(engine, [["Alice", "ability:Split the Veil:sv:tick"]]);
    engine.choose("choice:Split the Veil:sv:returnAlly:gd");
    const back = find(state, "gd");
    expect(back.kind).toBe("ally");
    expect(back.blood).toBe(2); // starting life, no requirements or cost paid
    expect(back.cannotActThisTurn).toBe(false);
    expect(seatOf(state, "Alice").pool).toBe(10); // no recruit cost
  });

  it("printed: no more than two Split the Veil cards can burn counters each unlock phase", () => {
    const state = threeSeatGame();
    setUnlockPhase(state, "Alice");
    for (const id of ["sv1", "sv2", "sv3"]) {
      seatOf(state, "Alice").permanents.push({
        card: { id, name: "Split the Veil" },
        locked: false,
        usedThisPhase: false,
        statics: {},
        tags: [],
        counters: 1,
      });
    }
    seatOf(state, "Alice").ashHeap = [];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).filter((o) => o.startsWith("ability:Split the Veil:"))).toHaveLength(3);
    runTrace(engine, [["Alice", "ability:Split the Veil:sv1:tick"]]);
    expect(ids(engine).filter((o) => o.startsWith("ability:Split the Veil:"))).toHaveLength(2);
    runTrace(engine, [["Alice", "ability:Split the Veil:sv2:tick"]]);
    // sv1 and sv2 both burned themselves on their last counter; sv3 must
    // still be barred by the printed per-unlock-phase limit.
    expect(ids(engine).some((o) => o.startsWith("ability:Split the Veil:sv3"))).toBe(false);
  });
});

// ===========================================================================
// Paths in Two Worlds (102300)
// ===========================================================================

describe("Paths in Two Worlds (102300)", () => {
  function recruiting(mode: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { obl: mode === "superior" ? "superior" : "basic" },
      blood: 5,
      clan: "Hecata",
    });
    seatOf(state, "Alice").pool = 10;
    seatOf(state, "Alice").hand = [
      { id: "scr", name: "Screamer" },
      { id: "p2w", name: "Paths in Two Worlds" },
    ];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: only usable as a wraith or zombie recruit/employ is announced; basic +1 stealth even if not needed", () => {
    const { state, engine } = recruiting("basic");
    expect(walkTo(engine, "play:Screamer")).toBe(true);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(engine, "play:Paths in Two Worlds:basic")).toBe(true);
    const af = actionOf(state)!;
    const before = currentStealth(state, af.actionId);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Paths in Two Worlds:basic"))!);
    expect(walkUntil(engine, (dp) => state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Paths in Two Worlds"))).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(before + 1);

    // Zombie recruit also qualifies (Bone Shambler).
    const zombie = threeSeatGame();
    Object.assign(find(zombie, "V1"), {
      clan: "Hecata",
      disciplines: { obl: "basic" },
      blood: 5,
    });
    seatOf(zombie, "Alice").pool = 10;
    seatOf(zombie, "Alice").hand = [
      { id: "bsz", name: "Bone Shambler" },
      { id: "p2w", name: "Paths in Two Worlds" },
    ];
    const ez = new VtesEngine(zombie, testRegistry);
    expect(walkTo(ez, "play:Bone Shambler")).toBe(true);
    ez.choose(ids(ez).find((o) => o.startsWith("play:Bone Shambler"))!);
    expect(walkTo(ez, "play:Paths in Two Worlds:basic")).toBe(true);
    // No wraith/zombie RETAINER exists in the pool; "employ" reads the same
    // announced-card subtype gate as "recruit" (the recruit cases above and
    // the non-undead/bleed negatives pin it).

    // Non-undead recruit does NOT qualify.
    const other = threeSeatGame();
    Object.assign(find(other, "V1"), { disciplines: { obl: "basic" }, blood: 5 });
    seatOf(other, "Alice").pool = 10;
    seatOf(other, "Alice").hand = [
      { id: "pa", name: "Vagabond Mystic" },
      { id: "p2w", name: "Paths in Two Worlds" },
    ];
    const eo = new VtesEngine(other, testRegistry);
    expect(walkTo(eo, "play:Vagabond Mystic")).toBe(true);
    eo.choose(ids(eo).find((o) => o.startsWith("play:Vagabond Mystic"))!);
    expect(walkTo(eo, "play:Paths in Two Worlds", 20)).toBe(false);

    // Non-recruit action (bleed) does NOT qualify.
    const bleed = threeSeatGame();
    Object.assign(find(bleed, "V1"), { disciplines: { obl: "basic" }, blood: 5 });
    seatOf(bleed, "Alice").hand = [{ id: "p2w", name: "Paths in Two Worlds" }];
    const eb = new VtesEngine(bleed, testRegistry);
    eb.choose("bleed:V1");
    for (let i = 0; i < 20; i++) {
      const dp = eb.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Paths in Two Worlds"))).toBe(false);
      if (bleed.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      eb.choose(pick.id);
    }
  });

  it("ANK 20190425 (G00052): must be played before modifiers not played as the action is announced", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: "Hecata",
      disciplines: { obl: "basic", obf: "basic" },
      blood: 5,
    });
    // W has +1 intercept so a +1 stealth recruit can be blocked.
    find(state, "W").attached.push({
      card: { id: "int1", name: "Test Intercept" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 1 },
      tags: [],
    });
    seatOf(state, "Alice").hand = [
      { id: "scr", name: "Screamer" },
      { id: "p2w", name: "Paths in Two Worlds" },
      { id: "clk", name: "Cloak the Gathering" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Screamer"))!);
    // Positive control: at announcement the card is offered.
    expect(walkTo(engine, "play:Paths in Two Worlds:basic")).toBe(true);
    // Do not play it; let Bob declare a block with W.
    expect(
      walkUntil(engine, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "block:W")),
    ).toBe(true);
    engine.choose("block:W");
    // Now a block attempt is underway: Paths (only as announced) is closed,
    // while Cloak the Gathering (an ordinary modifier) is offered because
    // intercept (1) >= stealth (1).
    expect(walkUntil(engine, (dp) => dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Cloak the Gathering")))).toBe(true);
    expect(ids(engine).some((o) => o.startsWith("play:Paths in Two Worlds"))).toBe(false);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Cloak the Gathering"))!);
    // After a non-as-announced modifier is played, Paths is not offered either.
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Paths in Two Worlds"))).toBe(false);
      if (state.frames.every((f) => f.kind !== "action")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      engine.choose(pick.id);
    }
  });

  it("ANK 20181208 (G00052): the action card is replaced before Paths in Two Worlds is offered", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Hecata", disciplines: { obl: "basic" }, blood: 5 });
    seatOf(state, "Alice").hand = [
      { id: "scr", name: "Screamer" },
      { id: "p2w", name: "Paths in Two Worlds" },
    ];
    seatOf(state, "Alice").library = [{ id: "replacement", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(engine, "play:Paths in Two Worlds:basic")).toBe(true);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "replacement")).toBe(true);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "scr")).toBe(false);
  });

  it("printed: superior [OBL] unlock after resolution costs 1 blood, is optional, and needs success", () => {
    const { state, engine } = recruiting("superior");
    expect(walkTo(engine, "play:Screamer")).toBe(true);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(engine, "play:Paths in Two Worlds:superior")).toBe(true);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Paths in Two Worlds:superior"))!);
    expect(walkTo(engine, "choice:Paths in Two Worlds:p2w:unlockAfterResolution")).toBe(true);
    const blood = find(state, "V1").blood;
    // Declining the optional choice keeps the blood and stays locked.
    engine.choose("pass");
    expect(find(state, "V1").blood).toBe(blood);
    expect(find(state, "V1").locked).toBe(true);

    // Accepting burns exactly 1 blood and unlocks.
    const second = recruiting("superior");
    expect(walkTo(second.engine, "play:Screamer")).toBe(true);
    second.engine.choose(ids(second.engine).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(second.engine, "play:Paths in Two Worlds:superior")).toBe(true);
    const supAf = actionOf(second.state)!;
    const supBefore = currentStealth(second.state, supAf.actionId);
    second.engine.choose(ids(second.engine).find((o) => o.startsWith("play:Paths in Two Worlds:superior"))!);
    expect(walkUntil(second.engine, (dp) => second.state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Paths in Two Worlds"))).toBe(true);
    expect(currentStealth(second.state, supAf.actionId)).toBe(supBefore + 1);
    expect(walkTo(second.engine, "choice:Paths in Two Worlds:p2w:unlockAfterResolution")).toBe(true);
    const blood2 = find(second.state, "V1").blood;
    second.engine.choose("choice:Paths in Two Worlds:p2w:unlockAfterResolution:yes");
    expect(find(second.state, "V1").blood).toBe(blood2 - 1);
    expect(find(second.state, "V1").locked).toBe(false);

    // Basic [obl] has no unlock clause at all.
    const basic = recruiting("basic");
    expect(walkTo(basic.engine, "play:Screamer")).toBe(true);
    basic.engine.choose(ids(basic.engine).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(basic.engine, "play:Paths in Two Worlds:basic")).toBe(true);
    basic.engine.choose(ids(basic.engine).find((o) => o.startsWith("play:Paths in Two Worlds:basic"))!);
    finish(basic.engine, basic.state);
    expect(basic.state.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1")).toBe(false);

    // Unsuccessful (blocked) action: no unlock choice offered.
    const blocked = threeSeatGame();
    Object.assign(find(blocked, "V1"), {
      clan: "Hecata",
      disciplines: { obl: "superior" },
      blood: 5,
    });
    find(blocked, "W").attached.push({
      card: { id: "int1", name: "Test Intercept" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 2 },
      tags: [],
    });
    seatOf(blocked, "Alice").hand = [
      { id: "scr", name: "Screamer" },
      { id: "p2w", name: "Paths in Two Worlds" },
    ];
    const eb = new VtesEngine(blocked, testRegistry);
    eb.choose(ids(eb).find((o) => o.startsWith("play:Screamer"))!);
    expect(walkTo(eb, "play:Paths in Two Worlds:superior")).toBe(true);
    eb.choose(ids(eb).find((o) => o.startsWith("play:Paths in Two Worlds:superior"))!);
    expect(walkUntil(eb, (dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "block:W"))).toBe(true);
    eb.choose("block:W");
    let sawUnlockChoice = false;
    for (let i = 0; i < 80; i++) {
      const dp = eb.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes("unlockAfterResolution"))) sawUnlockChoice = true;
      if (blocked.frames.every((f) => f.kind === "turn")) break;
      const pick = passivePick(dp);
      if (!pick) break;
      eb.choose(pick.id);
    }
    expect(sawUnlockChoice).toBe(false);
  });
});

// ===========================================================================
// Psychophagia (102302)
// ===========================================================================

describe("Psychophagia (102302)", () => {
  function game(setup: (state: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: "Hecata",
      blood: 4,
      capacity: 8,
      disciplines: { obl: "superior" },
    });
    seatOf(state, "Alice").hand = [{ id: "ps", name: "Psychophagia" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function playAndResolve(engine: VtesEngine, state: GameState, optId: string): void {
    engine.choose(optId);
    for (let i = 0; i < 100; i++) {
      const dp = engine.decision();
      if (!dp) return;
      if (state.frames.every((f) => f.kind === "turn")) return;
      const pick = passivePick(dp);
      if (!pick) return;
      engine.choose(pick.id);
    }
  }

  it("printed: requires Hecata; +1 stealth hunt action for 3 blood or 2 blood and unlock", () => {
    const t = game((s) => {
      seatOf(s, "Bob").ashHeap = [
        { id: "bA", name: "Political Ally" },
        { id: "bB", name: "Political Ally" },
      ];
    });
    expect(walkTo(t.engine, "play:Psychophagia")).toBe(true);
    const gainOpt = ids(t.engine).find(
      (o) => o.startsWith("play:Psychophagia") && o.includes(":bA:") && o.includes(":gain:"),
    )!;
    expect(gainOpt).toBeDefined();
    t.engine.choose(gainOpt);
    expect(walkUntil(t.engine, (dp) => dp.window === "action.effects" || dp.window === "action.announce" || actionOf(t.state) !== undefined)).toBe(true);
    const af = actionOf(t.state)!;
    expect(currentStealth(t.state, af.actionId)).toBe(1);
    expect(af.actionKind).toBe("hunt");
    finish(t.engine, t.state);
    // Card was played as a hunt action; gain payoff already included in the option.
    expect(find(t.state, "V1").blood).toBe(7); // 4 + 3
    expect((seatOf(t.state, "Bob").ashHeap ?? []).map((c) => c.id)).toEqual(["bB"]);
    expect(
      t.state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "bA"),
    ).toBe(true);

    // Unlock variant: 2 blood and unlock; consumes one ally and leaves the other.
    const unlock = game((s) => {
      seatOf(s, "Bob").ashHeap = [
        { id: "bA", name: "Political Ally" },
        { id: "bB", name: "Political Ally" },
      ];
    });
    const uOpt = ids(unlock.engine).find(
      (o) => o.startsWith("play:Psychophagia") && o.includes(":bB:") && o.includes(":unlock:"),
    )!;
    expect(uOpt).toBeDefined();
    playAndResolve(unlock.engine, unlock.state, uOpt);
    expect(find(unlock.state, "V1").blood).toBe(6); // 4 + 2
    expect(find(unlock.state, "V1").locked).toBe(false);
    expect((seatOf(unlock.state, "Bob").ashHeap ?? []).map((c) => c.id)).toEqual(["bA"]);

    const wrong = game((s) => {
      find(s, "V1").clan = "Brujah";
      seatOf(s, "Bob").ashHeap = [{ id: "bA", name: "Political Ally" }];
    });
    expect(ids(wrong.engine).some((o) => o.startsWith("play:Psychophagia"))).toBe(false);
  });

  it("printed: a mandatory hunter may hunt with Psychophagia and it discharges the obligation", () => {
    const t = game((s) => {
      find(s, "V1").blood = 0;
      seatOf(s, "Bob").ashHeap = [{ id: "bA", name: "Political Ally" }];
    });
    expect(ids(t.engine)).toContain("hunt:V1");
    const opt = ids(t.engine).find((o) => o.startsWith("play:Psychophagia") && o.includes(":gain:"))!;
    expect(opt).toBeDefined();
    playAndResolve(t.engine, t.state, opt);
    expect(find(t.state, "V1").blood).toBe(3);
    expect(find(t.state, "V1").mustHuntThisTurn).toBe(false);
  });

  it("RBK action-card-or-card-in-play (G00064): a minion can perform this special hunt only once per turn", () => {
    const t = game((s) => {
      seatOf(s, "Alice").hand.push({ id: "ps2", name: "Psychophagia" });
      seatOf(s, "Bob").ashHeap = [
        { id: "bA", name: "Political Ally" },
        { id: "bB", name: "Political Ally" },
      ];
    });
    const before = ids(t.engine).filter((o) => o.startsWith("play:Psychophagia"));
    expect(before.length).toBeGreaterThan(0); // positive control
    const unlockOpt = before.find((o) => o.includes(":bA:") && o.includes(":unlock:"))!;
    playAndResolve(t.engine, t.state, unlockOpt);
    // The actor unlocked, a second copy is still in hand and another ally
    // remains, but the same named action card cannot be performed again
    // this turn.
    expect(find(t.state, "V1").locked).toBe(false);
    expect(seatOf(t.state, "Alice").hand.some((c) => c.id === "ps2")).toBe(true);
    expect(ids(t.engine).some((o) => o.startsWith("play:Psychophagia"))).toBe(false);
  });

  it("LSJ 20010627 / ANK 20180202 (G00122): undirected even when targeting another Methuselah's ash heap", () => {
    const t = game((s) => {
      seatOf(s, "Bob").ashHeap = [{ id: "bA", name: "Political Ally" }];
    });
    const opt = ids(t.engine).find((o) => o.startsWith("play:Psychophagia"))!;
    t.engine.choose(opt);
    expect(walkUntil(t.engine, () => actionOf(t.state) !== undefined)).toBe(true);
    const af = actionOf(t.state)!;
    expect(af.directed).toBe(false);
    expect(af.target).toBe(null);
  });

  it("ANK 20200420-3 (G00122): cannot be played when no ally is in any Methuselah's ash heap; any heap qualifies", () => {
    const none = game((s) => {
      for (const seat of s.seats) {
        seat.ashHeap = [{ id: `${seat.id}-c`, name: "Conditioning" }];
      }
    });
    expect(ids(none.engine).some((o) => o.startsWith("play:Psychophagia"))).toBe(false);

    const own = game((s) => {
      seatOf(s, "Alice").ashHeap = [{ id: "ownA", name: "Political Ally" }];
    });
    expect(ids(own.engine).some((o) => o.startsWith("play:Psychophagia") && o.includes(":ownA:"))).toBe(true);

    const third = game((s) => {
      seatOf(s, "Carol").ashHeap = [{ id: "carA", name: "Political Ally" }];
    });
    expect(ids(third.engine).some((o) => o.startsWith("play:Psychophagia") && o.includes(":carA:"))).toBe(true);

    const nonAlly = game((s) => {
      seatOf(s, "Bob").ashHeap = [{ id: "bC", name: "Conditioning" }];
    });
    expect(ids(nonAlly.engine).some((o) => o.startsWith("play:Psychophagia"))).toBe(false);
  });
});
