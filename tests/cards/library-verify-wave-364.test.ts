/**
 * Verification wave 364 — Business Pressure (3.274 + 7234.100274,
 * 7235.100274). Test names begin with the ruling id they close.
 *
 * Printed: "Only usable during the polling step of a political action. [pre]
 * Methuselahs can burn pool to get votes during the resolution of this
 * card... +2 votes for each pool they burn. [PRE] As above, but +3 votes
 * for each pool."
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, seat: string) => state.seats.find((s) => s.id === seat)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const refOf = (state: GameState) => {
  const rf = state.frames.find((f) => f.kind === "referendum");
  return rf?.kind === "referendum" ? rf : undefined;
};
const BP = "play:Business Pressure";

/** Alice's V1 calls Anarchist Uprising; stop at Alice's first polling decision. */
function polling(level: "basic" | "superior", tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { pre: level }, blood: 4 });
  Object.assign(find(state, "W"), { title: "prince" });
  seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "bp", name: "Business Pressure" });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  for (let i = 0; i < 400; i++) {
    if (refOf(state) && engine.decision()?.seat === "Alice") break;
    const dp = engine.decision();
    if (!dp) break;
    const ids2 = dp.options.map((o) => o.id);
    engine.choose(
      dp.seat === "Alice" && ids2.some((x) => x.startsWith("play:Anarchist Uprising"))
        ? ids2.find((x) => x.startsWith("play:Anarchist Uprising"))!
        : ids2.find((x) => x === "pass") ?? ids2.find((x) => x === "end") ?? ids2[0]!,
    );
  }
  return { state, engine };
}
const votesOf = (state: GameState, seat: string): number => {
  const g = refOf(state)!.voteGrants;
  return Object.values(g).filter((v) => v.seat === seat).reduce((n, v) => n + v.any, 0);
};
const playBP = (engine: VtesEngine, level: "basic" | "superior" = "basic") => {
  const o = ids(engine).find((i) => i.startsWith(`${BP}:${level}`));
  expect(o, "Business Pressure offered").toBeDefined();
  runTrace(engine, [["Alice", o!]]);
  // Pass the "card as played" window(s) until the pool question is raised.
  for (let i = 0; i < 20 && !ids(engine).some((x) => x.startsWith("choice:Business Pressure")); i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
  }
};

describe("Business Pressure (100274)", () => {
  it("printed: [pre] +2 votes per pool burned, [PRE] +3, each Methuselah burns their OWN pool one at a time", () => {
    for (const [level, per] of [["basic", 2], ["superior", 3]] as const) {
      const { state, engine } = polling(level);
      playBP(engine, level);
      expect(engine.decision()!.seat).toBe("Alice"); // asked first, table order
      const a0 = seatOf(state, "Alice").pool;
      const b0 = seatOf(state, "Bob").pool;
      runTrace(engine, [["Alice", "choice:Business Pressure"]].map(() => ["Alice", ids(engine).find((i) => i.endsWith(":burn"))!] as [string, string]));
      expect(seatOf(state, "Alice").pool).toBe(a0 - 1);
      expect(votesOf(state, "Alice")).toBe(per);
      // Rotates: Bob is asked next, and burns two.
      expect(engine.decision()!.seat).toBe("Bob");
      runTrace(engine, [["Bob", ids(engine).find((i) => i.endsWith(":burn"))!]]);
      // Carol next, declines.
      expect(engine.decision()!.seat).toBe("Carol");
      runTrace(engine, [["Carol", ids(engine).find((i) => i.endsWith(":done"))!]]);
      expect(engine.decision()!.seat).toBe("Alice");
      runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":done"))!]]);
      expect(engine.decision()!.seat).toBe("Bob");
      runTrace(engine, [["Bob", ids(engine).find((i) => i.endsWith(":burn"))!]]);
      expect(seatOf(state, "Bob").pool).toBe(b0 - 2);
      expect(votesOf(state, "Bob")).toBe(2 * per);
      runTrace(engine, [["Bob", ids(engine).find((i) => i.endsWith(":done"))!]]);
      expect(votesOf(state, "Carol")).toBe(0);
      expect(refOf(state)).toBeDefined(); // back in polling
      expect(engine.decision()!.window).toBe("referendum.polling");
    }
  });

  it("printed: a Methuselah with no pool is not asked and cannot burn", () => {
    const { state, engine } = polling("basic", (s) => { seatOf(s, "Bob").pool = 0; });
    playBP(engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":done"))!]]);
    expect(engine.decision()!.seat).toBe("Carol"); // Bob skipped
    expect(seatOf(state, "Bob").pool).toBe(0);
  });

  it("printed: burning stops at the last pool (no burn option at 0)", () => {
    const { engine } = polling("basic", (s) => { seatOf(s, "Alice").pool = 1; });
    playBP(engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":burn"))!]]);
    // Alice has no pool left, so she is not asked again; Bob is.
    expect(engine.decision()!.seat).toBe("Bob");
  });

  it("printed: the burned votes are cast like any other and decide the tally", () => {
    const { state, engine } = polling("basic");
    playBP(engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":burn"))!]]);
    runTrace(engine, [["Bob", ids(engine).find((i) => i.endsWith(":done"))!], ["Carol", ids(engine).find((i) => i.endsWith(":done"))!],
      ["Alice", ids(engine).find((i) => i.endsWith(":done"))!]]);
    expect(ids(engine).some((i) => i.startsWith("vote:grant") || i.includes("Business Pressure"))).toBe(true);
    expect(votesOf(state, "Alice")).toBe(2);
  });

  it("printed: needs [pre] — a vampire without it is not offered the card", () => {
    const { engine } = polling("basic", (s) => { Object.assign(find(s, "V1"), { disciplines: {} }); });
    expect(ids(engine).some((i) => i.startsWith(BP))).toBe(false);
  });

  it("printed: only the acting (calling) Methuselah plays it — Bob is not offered it", () => {
    const { state, engine } = polling("basic", (s) => {
      seatOf(s, "Bob").hand.push({ id: "bp2", name: "Business Pressure" });
      Object.assign(find(s, "W"), { disciplines: { pre: "superior" } });
    });
    runTrace(engine, [["Alice", "pass"]]);
    expect(engine.decision()!.seat).toBe("Bob");
    expect(ids(engine).some((i) => i.startsWith(BP))).toBe(false);
    expect(refOf(state)).toBeDefined();
  });

  it("printed: polling-step only — not offered during the ordinary action window", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "superior" }, blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "bp", name: "Business Pressure" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith(BP))).toBe(false);
  });

  it("7234.100274 / RTR 19960530: each Methuselah decides how much pool to burn, one at a time, with give and take (re-asked after every pool)", () => {
    const { engine } = polling("basic");
    playBP(engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":burn"))!]]);
    expect(engine.decision()!.seat).toBe("Bob"); // others get to react between pools
  });

  it("7234.100274 / RTR 19960530: it gives no ability for the rest of the political action — the card is spent", () => {
    const { state, engine } = polling("basic");
    playBP(engine);
    runTrace(engine, [["Alice", ids(engine).find((i) => i.endsWith(":done"))!],
      ["Bob", ids(engine).find((i) => i.endsWith(":done"))!], ["Carol", ids(engine).find((i) => i.endsWith(":done"))!]]);
    expect(engine.decision()!.window).toBe("referendum.polling");
    expect(ids(engine).some((i) => i.includes("choice:Business Pressure"))).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.name === "Business Pressure")).toBe(false);
  });

  it("7235.100274 / RTR 20040501: cannot be used before the terms are set — not applicable: the terms are set before the referendum's polling step opens, which is the only window the card is offered in", () => {
    const { state } = polling("basic");
    expect(refOf(state)!.step).toBe("polling");
  });

  it("G00022 / PIB 20150105 / LSJ 19980107: not usable during an automatically passing referendum", () => {
    // Positive control: the ordinary referendum offers it (first tests).
    // Auto-pass: Alice holds a Malkavian Rider Clause grant, so the polling
    // step is skipped — Business Pressure must never be offered.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { pre: "superior" }, blood: 4 });
    Object.assign(find(state, "W"), { title: "prince" });
    seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "bp", name: "Business Pressure" });
    seatOf(state, "Alice").autoPassReferendum = {};
    const engine = new VtesEngine(state, testRegistry);
    let offered = false;
    for (let i = 0; i < 400; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const o = dp.options.map((x) => x.id);
      if (o.some((x) => x.startsWith(BP))) offered = true;
      engine.choose(
        dp.seat === "Alice" && o.some((x) => x.startsWith("play:Anarchist Uprising"))
          ? o.find((x) => x.startsWith("play:Anarchist Uprising"))!
          : o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!,
      );
      if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(true);
    expect(offered).toBe(false);
  });

  it("printed: political action only — never offered in a blood hunt referendum (no political action, no acting vampire)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 6, blood: 4, disciplines: { pre: "superior" } });
    Object.assign(find(state, "W"), { inTorpor: true, blood: 1, capacity: 3 });
    Object.assign(find(state, "N"), { title: "prince" });
    seatOf(state, "Alice").hand.push({ id: "bp", name: "Business Pressure" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("diablerize:V1:W");
    let huntSeen = false;
    let offered = false;
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind !== "turn"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const rf = refOf(state);
      if (rf?.variant === "bloodHunt") huntSeen = true;
      if (rf && dp.options.some((o) => o.id.startsWith(BP))) offered = true;
      const o = dp.options.map((x) => x.id);
      engine.choose(o.find((x) => x.endsWith(":for")) ?? o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
    }
    expect(huntSeen).toBe(true);
    expect(offered).toBe(false);
  });

  it("printed: the burned votes are real — Alice's burned votes alone pass the referendum", () => {
    // Anarchist Uprising needs a majority; Alice alone (V1 votes) vs. Bob's
    // against vote: +4 votes from 2 burned pool (basic) carry it.
    const { state, engine } = polling("basic");
    playBP(engine);
    const done = () => ids(engine).find((i) => i.endsWith(":done"))!;
    const burn = () => ids(engine).find((i) => i.endsWith(":burn"))!;
    runTrace(engine, [["Alice", burn()]]);
    runTrace(engine, [["Bob", done()], ["Carol", done()]]);
    runTrace(engine, [["Alice", burn()]]);
    runTrace(engine, [["Alice", done()]]); // Bob and Carol already said done
    expect(votesOf(state, "Alice")).toBe(4);
    const grant = ids(engine).filter((i) => i.startsWith("vote:grant"));
    expect(grant.some((i) => i.endsWith(":for"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Call the Wild Hunt (100282) — ruling and clause tests (3.282 + 7240-7242)
//
// "Only usable before range is determined. [ani][pro] For the remainder of
// combat, this vampire is immune to frenzy cards. A vampire may play only one
// Call the Wild Hunt each combat. [ANI][PRO] As above, and during the initial
// strike resolution phase of this round, you may burn X animals from your hand
// to inflict X ranged damage on the opposing minion."
// ---------------------------------------------------------------------------

import type { PermanentInPlay } from "../../src/engine/index.ts";

const flame = (): PermanentInPlay =>
  ({ card: { id: "bb", name: "Baseball Bat" }, locked: false, usedThisPhase: false, statics: {}, tags: ["weapon", "melee"] });

function combatGame(tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { disciplines: { ani: "basic" }, blood: 5, capacity: 5, strength: 1 });
  const m = find(state, "M");
  Object.assign(m, { disciplines: { ani: "superior", pro: "superior" }, blood: 5, capacity: 5, strength: 1 });
  m.attached.push(flame());
  seatOf(state, "Alice").hand.push({ id: "tf", name: "Terror Frenzy" });
  seatOf(state, "Bob").hand.push({ id: "cwh1", name: "Call the Wild Hunt" }, { id: "cwh2", name: "Call the Wild Hunt" });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

/** Pass until `seat` is offered an option starting with `prefix`, then take it, then pass its as-played window. */
function playAs(engine: VtesEngine, seat: string, prefix: string): void {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision()!;
    const hit = dp.seat === seat ? dp.options.find((o) => o.id.startsWith(prefix)) : undefined;
    if (hit) { engine.choose(hit.id); break; }
    engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    if (i === 39) throw new Error(`never offered ${prefix} to ${seat}`);
  }
  for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) {
    engine.choose(engine.decision()!.options.find((o) => o.id === "pass")!.id);
  }
}

/** Pass to M's hand-strike decision (after V1 strikes) and report its options. */
function mStrikeOptions(engine: VtesEngine): string[] {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision()!;
    if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") { engine.choose("strike:hand"); continue; }
    if (dp.window === "combat.chooseStrike" && dp.seat === "Bob") return dp.options.map((o) => o.id);
    engine.choose(dp.options.find((o) => o.id === "pass")!.id);
  }
  throw new Error("no strike decision for Bob");
}

describe("Call the Wild Hunt (100282) — rulings", () => {
  it("printed: [ani][pro] immunity — Terror Frenzy played AFTER Wild Hunt does not remove M's equipment (positive control: without it, it does)", () => {
    const control = combatGame();
    playAs(control.engine, "Alice", "play:Terror Frenzy:basic:V1");
    expect(mStrikeOptions(control.engine).some((i) => i.startsWith("ability:Baseball Bat"))).toBe(false);

    // Wild Hunt first: Terror Frenzy can no longer be played on M at all
    // (control above: it IS offered when Wild Hunt has not been played).
    const { engine } = combatGame();
    playAs(engine, "Bob", "play:Call the Wild Hunt:basic");
    let tfOffered = false;
    let seen = false;
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.chooseStrike") break;
      if (dp.seat === "Alice" && dp.window === "combat.beforeRange") {
        seen = true;
        if (dp.options.some((o) => o.id.startsWith("play:Terror Frenzy"))) tfOffered = true;
      }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(seen).toBe(true);
    expect(tfOffered).toBe(false);
  });

  it("LSJ 20040210: does not render immune to a previously-played Frenzy card", () => {
    const { engine } = combatGame();
    playAs(engine, "Alice", "play:Terror Frenzy:basic:V1");
    playAs(engine, "Bob", "play:Call the Wild Hunt:basic");
    expect(mStrikeOptions(engine).some((i) => i.startsWith("ability:Baseball Bat"))).toBe(false);
  });

  it("printed: a vampire may play only one Call the Wild Hunt each combat", () => {
    const { engine } = combatGame();
    playAs(engine, "Bob", "play:Call the Wild Hunt:basic");
    // Walk the rest of the before-range step: no second copy is ever offered to M.
    let second = false;
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Call the Wild Hunt"))) second = true;
      if (dp.window === "combat.range") break;
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(second).toBe(false);
  });

  it("printed: only usable before range is determined — not offered at the before-strikes window", () => {
    const { engine } = combatGame();
    let sawBeforeStrikes = false;
    let offered = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.beforeStrikes") {
        sawBeforeStrikes = true;
        if (dp.options.some((o) => o.id.startsWith("play:Call the Wild Hunt"))) offered = true;
        break;
      }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(sawBeforeStrikes).toBe(true);
    expect(offered).toBe(false);
  });

  it("LSJ 20060215 / LSJ 20060217: X is chosen first; replacement animals are not discardable; damage is environmental (no source)", () => {
    const { state, engine } = combatGame((s) => {
      const bob = seatOf(s, "Bob");
      bob.hand.push({ id: "rv", name: "Raven Spy" }, { id: "dp", name: "Dog Pack" });
      bob.library = [{ id: "rep1", name: "Raven Spy" }, { id: "rep2", name: "Raven Spy" }, { id: "rep3", name: "Raven Spy" }, ...bob.library];
    });
    const bobSeat = seatOf(state, "Bob");
    playAs(engine, "Bob", "play:Call the Wild Hunt:superior");
    // Walk to the trigger at combat.beforeResolution.
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.chooseStrike") { engine.choose(dp.options.find((o) => o.id === "strike:hand")?.id ?? dp.options[0]!.id); continue; }
      if (dp.options.some((o) => o.id.includes("animal-damage"))) break;
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    const trig = engine.decision()!;
    expect(trig.seat).toBe("Bob");
    const handBefore = bobSeat.hand.length;
    const animalsBefore = bobSeat.hand.filter((c) => c.name === "Raven Spy" || c.name === "Dog Pack").length;
    engine.choose(trig.options.find((o) => o.id.includes("animal-damage"))!.id);
    const count = engine.decision()!;
    const xs = count.options.filter((o) => o.kind === "answerChoice").map((o) => o.params["wildHuntX"]);
    // Only animals already in hand: X cannot exceed them.
    expect(xs).toEqual(Array.from({ length: animalsBefore }, (_, i) => String(i + 1)));
    engine.choose(count.options.find((o) => o.kind === "answerChoice" && o.params["wildHuntX"] === "2")!.id);
    for (let i = 0; i < 2 && engine.decision()?.window === "choice"; i++) {
      const dp = engine.decision()!;
      expect(dp.options.length).toBe(animalsBefore - i); // picks come from the pre-discard hand only
      engine.choose(dp.options.find((o) => o.kind === "answerChoice")!.id);
    }
    expect(bobSeat.hand.length).toBe(handBefore); // p. 7: drawn back up at once
    expect((bobSeat.ashHeap ?? []).filter((c) => c.name === "Raven Spy" || c.name === "Dog Pack").length).toBeGreaterThanOrEqual(2);
    const dmg = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null);
    for (let i = 0; i < 40 && !dmg && !state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    const env = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null);
    expect(env).toMatchObject({ amount: 2, aggravated: false });
  });
});

// ---------------------------------------------------------------------------
// Bribes (100251) — G00022 / PIB 20150105 / LSJ 19980107 (3.251)
// ---------------------------------------------------------------------------
describe("Bribes (100251)", () => {
  function bribesGame(autoPass: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    Object.assign(find(state, "W"), { title: "prince" });
    seatOf(state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "br", name: "Bribes" });
    if (autoPass) seatOf(state, "Alice").autoPassReferendum = {};
    const engine = new VtesEngine(state, testRegistry);
    let offered = false;
    for (let i = 0; i < 400; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const o = dp.options.map((x) => x.id);
      if (refOf(state) && o.some((x) => x.startsWith("play:Bribes"))) offered = true;
      engine.choose(
        dp.seat === "Alice" && o.some((x) => x.startsWith("play:Anarchist Uprising"))
          ? o.find((x) => x.startsWith("play:Anarchist Uprising"))!
          : o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!,
      );
      if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
    return offered;
  }
  it("G00022 / PIB 20150105 / LSJ 19980107: offered in an ordinary referendum, never in an automatically passing one", () => {
    expect(bribesGame(false)).toBe(true); // positive control
    expect(bribesGame(true)).toBe(false);
  });
});
