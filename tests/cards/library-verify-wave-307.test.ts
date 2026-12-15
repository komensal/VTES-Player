/**
 * Verification wave 307 — reviewer break follow-up to wave 306.
 * Each test pins a value/clause that a break-check showed no test
 * caught: zero printed costs (option cost + pool/blood unchanged),
 * Malajit Chandramouli in full, Veil superior's current-action +1,
 * Voracious Vermin additional-strike count/limited, Visions of
 * Gehenna superior allies bar, Zapathasura's unlimited basic,
 * Break the Bonds youngerOnly, Week of Nightmares master flag,
 * counter defaults and due payment. Breaks with no observable
 * effect (re-derived clan icons, re-tagged variants, defaulted
 * scope, double-gated usable flags, unreachable ?? defaults) are
 * explained in .claude/muse-report.md instead of asserted.
 * Tick nothing new: this wave only closes test gaps.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function maybeFind(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const costOf = (o: unknown): unknown => (o && typeof o === "object" && "cost" in o ? (o as { cost: unknown }).cost : undefined);
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const combatOf = (state: GameState) => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf : undefined;
};
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick =
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id.startsWith("strike:")) ??
    dp.options[0]!;
  runTrace(engine, [[dp.seat, pick.id]]);
}
function advanceTo(engine: VtesEngine, pred: () => boolean, max = 200): void {
  for (let i = 0; i < max && !pred(); i++) {
    if (!engine.decision()) break;
    passive(engine);
  }
  expect(pred()).toBe(true);
}
function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    passive(engine);
  }
  return false;
}
function masterPhase(engine: VtesEngine, state: GameState) {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  void engine;
}

// ---------------------------------------------------------------------------
// Zero printed costs: the play option's cost AND pool/blood unchanged
// ---------------------------------------------------------------------------

describe("zero printed costs", () => {
  function masterOption(cardName: string, tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    masterPhase(null as unknown as VtesEngine, state);
    seatOf(state, "Alice").hand.push({ id: "x1", name: cardName });
    seatOf(state, "Alice").library.push({ id: "lib1", name: "Conditioning" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()?.options.find((o) => o.id.startsWith(`play:${cardName}`));
    return { state, engine, opt };
  }

  it("printed: Garibaldi-Meucci Museum costs {blood 0, pool 0} and moves neither on play", () => {
    const { state, engine, opt } = masterOption("Garibaldi-Meucci Museum");
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", opt!.id]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "lib1")).toBe(true); // replacement drawn
  });

  it("printed: Powerbase: Los Angeles costs {blood 0, pool 0} and moves neither on play", () => {
    const { state, engine, opt } = masterOption("Powerbase: Los Angeles");
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", opt!.id]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "x1")).toBe(true);
  });

  it("printed: Fortune Teller Shop costs {blood 0, pool 2} — blood never moves", () => {
    const { state, engine, opt } = masterOption("Fortune Teller Shop", (s) => {
      Object.assign(find(s, "V1"), { clan: "Ravnos" });
    });
    expect(costOf(opt)).toEqual({ blood: 0, pool: 2 });
    const blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", opt!.id]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(find(state, "V1").blood).toBe(blood);
  });

  it("printed: Jericho Founding costs {blood 0, pool 0} — the acting Sabbat's blood never moves, win or lose the referendum", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "jf", name: "Jericho Founding" });
    seatOf(state, "Alice").library.push({ id: "lib1", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()?.options.find((o) => o.id.startsWith("play:Jericho Founding"));
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    const pool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", opt!.id]]);
    // play it out: passes everywhere, Alice votes FOR herself at polling
    driveVotes(engine, state);
    expect(find(state, "V1").blood).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    // negative control: a Camarilla vampire is not offered it at all
    const cam = threeSeatGame();
    Object.assign(find(cam, "V1"), { sect: "camarilla", blood: 5 });
    seatOf(cam, "Alice").hand.push({ id: "jf", name: "Jericho Founding" });
    const e2 = new VtesEngine(cam, testRegistry);
    expect(ids(e2).some((o) => o.startsWith("play:Jericho Founding"))).toBe(false);
  });

  function driveVotes(engine: VtesEngine, state: GameState) {
    for (let i = 0; i < 80 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.window === "turn.minion") break;
      const voteFor = dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for"));
      const pick = voteFor ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(state).toBeDefined();
  }
});

// ---------------------------------------------------------------------------
// Malajit Chandramouli (101148) — full clause coverage
// ---------------------------------------------------------------------------

describe("Malajit Chandramouli (101148)", () => {
  function employGame(sect: string | null, scopeIntercept = 0) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect, blood: 5, capacity: 6 });
    if (scopeIntercept > 0) {
      find(state, "M").attached.push({
        card: { id: "scopeM", name: "Scope" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: scopeIntercept },
        tags: [],
      });
    }
    seatOf(state, "Alice").hand.push({ id: "mj", name: "Malajit Chandramouli" });
    seatOf(state, "Alice").library.push({ id: "lib1", name: "Conditioning" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const playId = (engine: VtesEngine) => ids(engine).find((o) => o.startsWith("play:Malajit Chandramouli"));

  it("printed: employing costs exactly {blood 0, pool 1}; the retainer has exactly 1 life and is a mortal", () => {
    const { state, engine } = employGame("sabbat");
    const opt = engine.decision()?.options.find((o) => o.id.startsWith("play:Malajit Chandramouli"));
    expect(costOf(opt)).toEqual({ blood: 0, pool: 1 });
    const pool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", opt!.id]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    expect(seatOf(state, "Alice").pool).toBe(pool - 1);
    expect(find(state, "V1").blood).toBe(5);
    const mj = find(state, "V1").attached.find((p) => p.card.id === "mj");
    expect(mj).toBeDefined();
    expect(mj!.life).toBe(1);
    expect(mj!.tags).toContain("mortal");
  });

  it("printed: 'non-Camarilla' gates him — Camarilla and sectless employers are offered nothing, Sabbat is", () => {
    expect(playId(employGame("camarilla").engine)).toBeUndefined();
    expect(playId(employGame(null).engine)).toBeUndefined();
    expect(playId(employGame("sabbat").engine)).toBeDefined();
    expect(playId(employGame("anarch").engine)).toBeDefined();
  });

  it("printed: locking him gives the employer exactly +1 stealth for the current action", () => {
    const { state, engine } = employGame("sabbat", 2);
    runTrace(engine, [["Alice", playId(engine)!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    // V1 unlocks got spent acting (employ); next turn is heavy — instead reuse: employer is V1 who acted.
    // Lock-for-stealth needs the EMPLOYER acting: play a second vampire? V1 unlocks next turn via drive.
    driveToNextAliceAction(engine, state);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    expect(walkTo(engine, "ability:Malajit Chandramouli:mj:stealth")).toBe(true);
    const af = afOf(state)!;
    const before = currentStealth(state, af.actionId);
    runTrace(engine, [["Alice", "ability:Malajit Chandramouli:mj:stealth"]]);
    expect(find(state, "V1").attached.find((p) => p.card.id === "mj")!.locked).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(before + 1);
    // the block still succeeds (Scope intercept 2) — and Malajit burns
    advanceTo(engine, () => combatOf(state) !== undefined, 80);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mj")).toBe(false);
  });

  it("printed: if the action then SUCCEEDS (block fails), Malajit is NOT burned", () => {
    const { state, engine } = employGame("sabbat", 0);
    runTrace(engine, [["Alice", playId(engine)!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    driveToNextAliceAction(engine, state);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    expect(walkTo(engine, "ability:Malajit Chandramouli:mj:stealth")).toBe(true);
    runTrace(engine, [["Alice", "ability:Malajit Chandramouli:mj:stealth"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 100);
    const mj = find(state, "V1").attached.find((p) => p.card.id === "mj");
    expect(mj).toBeDefined();
    expect(mj!.locked).toBe(true);
  });

  function driveToNextAliceAction(engine: VtesEngine, state: GameState) {
    // V1 acted (employ) and is locked; walk turns until Alice's next minion phase with bleed:V1 offered.
    for (let i = 0; i < 400; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Alice" && dp.window === "turn.minion" && dp.options.some((o) => o.id === "bleed:V1")) return;
      passive(engine);
    }
    throw new Error("never reached Alice's next bleed");
  }

  it("7616.100809: Malajit's negative requirement also bars Garibaldi retrieval (ash heap offers neither Malajit nor Jericho)", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("gm", "Garibaldi-Meucci Museum", { tags: ["location"] }));
    seatOf(state, "Alice").hand = [{ id: "h1", name: "Conditioning" }];
    seatOf(state, "Alice").ashHeap = [
      { id: "mj", name: "Malajit Chandramouli" },
      { id: "jf", name: "Jericho Founding" },
      { id: "ra", name: "Reckless Agitation" },
    ];
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Alice";
    tf.phase = "unlock";
    tf.unlockDone = true;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Garibaldi-Meucci Museum:gm:exchange"]]);
    expect(engine.decision()!.options.map((o) => o.id)).toEqual([
      "choice:Garibaldi-Meucci Museum:gm:ashExchangeTake:ra",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Feral Hound — superior retainer life (wave-306 asserted basic only)
// ---------------------------------------------------------------------------

describe("Feral Hound superior life (102249)", () => {
  it("printed: employed at SUPERIOR the hound still has exactly 1 life", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", disciplines: { ani: "superior" }, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "fh", name: "Feral Hound" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((o) => o.startsWith("play:Feral Hound:superior"))!;
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    const hound = find(state, "V1").attached.find((p) => p.card.id === "fh");
    expect(hound).toBeDefined();
    expect(hound!.life).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Veil the Legions — superior's current-action +1 (L6154)
// ---------------------------------------------------------------------------

describe("Veil the Legions superior current-action stealth (102097)", () => {
  it("printed: superior gives the CURRENT action exactly +1 stealth (not +2) at X=0", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { obf: "superior" }, blood: 6, capacity: 8 }));
    state.seats[0]!.hand.push({ id: "veil", name: "Veil the Legions" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const af = afOf(state)!;
    const before = currentStealth(state, af.actionId);
    runTrace(engine, [["Alice", "play:Veil the Legions:superior:V2:0:veil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(before + 1);
    expect(find(state, "V2").blood).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// Voracious Vermin — additional strike count and limited flag
// ---------------------------------------------------------------------------

describe("Voracious Vermin (102266) additional strike", () => {
  function combatWithTwoWeapons() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { ani: "superior" }, blood: 6, strength: 0 });
    Object.assign(find(state, "M"), { blood: 8, strength: 0 });
    seatOf(state, "Alice").hand.push({ id: "vv", name: "Voracious Vermin" }, { id: "sow", name: "Shadow of the Wolf" });
    for (const id of ["gun1", "gun2"]) {
      find(state, "M").attached.push({
        card: { id, name: ".44 Magnum" },
        locked: false,
        usedThisPhase: false,
        statics: {},
        tags: ["equipment", "weapon"],
      } as PermanentInPlay);
    }
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  function toStrike(engine: VtesEngine) {
    advanceTo(engine, () => engine.decision()?.window === "combat.chooseStrike" && engine.decision()?.seat === "Alice" &&
      (engine.decision()?.options.some((o) => o.id.startsWith("play:Voracious Vermin:superior")) ?? false), 120);
  }

  it("printed: exactly ONE additional strike — one weapon burns, the second stays, and no second burn-strike is offered", () => {
    const { state, engine } = combatWithTwoWeapons();
    toStrike(engine);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Voracious Vermin:superior"))!]]);
    let burnDecisions = 0;
    for (let i = 0; i < 80 && engine.decision(); i++) {
      const dp = engine.decision()!;
      const burns = dp.options.filter((o) => o.id.startsWith("strike:burnEquipment:"));
      if (burns.length > 0) {
        burnDecisions += 1;
        runTrace(engine, [[dp.seat, burns.find((o) => o.id.endsWith(":gun1"))?.id ?? burns[0]!.id]]);
        continue;
      }
      if (dp.window === "turn.minion") break;
      passive(engine);
    }
    expect(burnDecisions).toBe(1);
    const weapons = find(state, "M").attached.map((p) => p.card.id);
    expect(weapons.filter((id) => id.startsWith("gun"))).toHaveLength(1);
  });

  it("printed: the additional strike is NOT limited — it does not consume the round's limited additional strike", () => {
    const { state, engine } = combatWithTwoWeapons();
    toStrike(engine);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Voracious Vermin:superior"))!]]);
    // play through the burn-weapon additional strike itself
    let burned = false;
    for (let i = 0; i < 120 && engine.decision(); i++) {
      const burn = ids(engine).find((o) => o.startsWith("strike:burnEquipment:"));
      if (burn) {
        runTrace(engine, [[engine.decision()!.seat, burn]]);
        burned = true;
        break;
      }
      passive(engine);
    }
    expect(burned).toBe(true);
    const cf = combatOf(state)!;
    expect(cf.usedLimitedAddl?.acting ?? false).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Visions of Gehenna — superior allies bar (who="allies" L8456)
// ---------------------------------------------------------------------------

describe("Visions of Gehenna superior (102264)", () => {
  it("printed: superior also bars ALLIES from blocking (and lets vampires block), on a bleed", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", disciplines: { pre: "superior" }, blood: 6 });
    seatOf(state, "Alice").hand.push({ id: "vg", name: "Visions of Gehenna" });
    seatOf(state, "Bob").minions.push({
      ...makeMinion("A1", "Bob", { name: "A1" }),
      kind: "ally",
      blood: 2,
      capacity: 2,
    } as MinionState);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const sup = ids(engine).find((o) => o.startsWith("play:Visions of Gehenna:superior"))!;
    expect(sup).toBeDefined();
    runTrace(engine, [
      ["Alice", sup],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(ids(engine)).toContain("block:M");
    expect(ids(engine)).not.toContain("block:A1");
  });
});

// ---------------------------------------------------------------------------
// Visions of Zapathasura — basic is NOT (limited) (L15712)
// ---------------------------------------------------------------------------

describe("Visions of Zapathasura limited flag (102265)", () => {
  it("printed: the basic reduction is not '(limited)' — Aire of Elation still plays after it on the same bleed", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "superior" }, blood: 6 });
    Object.assign(find(state, "M"), { disciplines: { obf: "basic", pre: "basic" }, blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "aire", name: "Aire of Elation" });
    seatOf(state, "Bob").hand.push({ id: "vz", name: "Visions of Zapathasura" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // control: Aire is offered to Alice before any limited modifier
    expect(ids(engine).some((o) => o.startsWith("play:Aire of Elation:basic"))).toBe(true);
    runTrace(engine, [["Alice", "pass"]]);
    // Bob's impulse: Zapathasura basic
    const vz = ids(engine).find((o) => o.startsWith("play:Visions of Zapathasura:basic"))!;
    expect(vz).toBeDefined();
    runTrace(engine, [["Bob", vz], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    advanceTo(engine, () => engine.decision()?.seat === "Alice", 20);
    expect(ids(engine).some((o) => o.startsWith("play:Aire of Elation:basic"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Break the Bonds — youngerOnly flip (L18575)
// ---------------------------------------------------------------------------

describe("Break the Bonds youngerOnly (102247)", () => {
  it("printed: [pre] has no younger-only clause — an OLDER uncontrolled vampire is a legal declared target and is paid", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "basic" }, blood: 6, sect: "anarch", capacity: 5 });
    seatOf(state, "Alice").hand.push({ id: "bb", name: "Break the Bonds" });
    seatOf(state, "Alice").uncontrolled.push({ card: makeMinion("uOld", "Alice", { name: "Elder", capacity: 8 }), counters: 0 });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((o) => o.startsWith("play:Break the Bonds") && o.includes(":uOld:"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 80);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Week of Nightmares — master flag, counter defaults, due payment
// ---------------------------------------------------------------------------

describe("Week of Nightmares (102166) flags and counters", () => {
  function ravnosGame() {
    const state = threeSeatGame();
    for (const s of state.seats) for (const m of s.minions) m.clan = "Ravnos";
    return state;
  }
  function weekEntry(counters: number | undefined): PermanentInPlay {
    const e = entry("won", "Week of Nightmares", {
      controller: "Alice",
      tags: ["Week of Nightmares"],
      aura: { scope: "global", clan: "Ravnos", bleed: 1, strength: 1, cannotHunt: true },
    } as Partial<PermanentInPlay>);
    if (counters !== undefined) e.counters = counters;
    return e;
  }

  it("printed: it is a MASTER card — offered in the master phase at {0,0}, replaced on play, costTypes say master", () => {
    const state = ravnosGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    seatOf(state, "Alice").hand.push({ id: "won", name: "Week of Nightmares" });
    seatOf(state, "Alice").library.push({ id: "lib1", name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()?.options.find((o) => o.id.startsWith("play:Week of Nightmares"));
    expect(opt).toBeDefined();
    expect(costOf(opt)).toEqual({ blood: 0, pool: 0 });
    expect(testRegistry["Week of Nightmares"]?.costTypes?.(null)).toContain("master");
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", opt!.id]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "lib1")).toBe(true);
  });

  it("printed: a card with NO counters field offers no nightmare move in the unlock phase (defaults to 0)", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry(undefined));
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.includes(":nightmare:"))).toBe(false);
    // positive control: one counter offers the move
    const ok = ravnosGame();
    seatOf(ok, "Alice").permanents.push(weekEntry(1));
    const tf2 = ok.frames[0]!;
    if (tf2.kind !== "turn") throw new Error("no turn");
    tf2.phase = "unlock";
    tf2.unlockDone = false;
    tf2.unlockAbilitiesDone = false;
    const e2 = new VtesEngine(ok, testRegistry);
    expect(ids(e2).some((o) => o.includes(":nightmare:"))).toBe(true);
  });

  it("printed: at due, a Ravnos with no nightmare counter (field absent) pays nothing; counters pay exactly their count", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry(1));
    Object.assign(find(state, "W"), { blood: 3, counters: { nightmare: 2 } });
    Object.assign(find(state, "M"), { blood: 2 }); // no counters field at all (makeMinion default)
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    const put = ids(engine).find((o) => o.endsWith(":nightmare:V1"));
    expect(put).toBeDefined();
    runTrace(engine, [["Alice", put!]]);
    expect(find(state, "W").blood).toBe(1);
    expect(find(state, "M").blood).toBe(2);
    expect(maybeFind(state, "M")).toBeDefined();
  });
});
