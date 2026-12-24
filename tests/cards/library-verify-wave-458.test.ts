/**
 * Wave 458 (section 3, 2026-12-24 11:00 batch): Emergency Powers (100635,
 * rebuilt whole).
 * "+1 stealth action. Requires a ready Seraph. Unique. Put this card on the
 *  acting Seraph. During each political action, this Seraph gets X
 *  additional votes, where X is the number of Gehenna cards in play. If
 *  there are no Gehenna cards in play, burn this card."
 * LSJ 20091203: the burn option can be used if all your Seraph are in torpor.
 * G00092 LSJ 20100203-2: the burn option is not usable while you meet the
 *  requirement, even with a copy already in play.
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function until(engine: VtesEngine, predicate: () => boolean, max = 200): void {
  for (let i = 0; i < max && !predicate(); i++) {
    const dp = engine.decision();
    if (predicate()) return;
    const option = dp?.options.find((o) => o.id === "pass") ?? dp?.options.find((o) => o.id === "strike:hand");
    if (!option) throw new Error(`no pass or strike at ${dp?.window}`);
    engine.choose(option.id);
  }
  expect(predicate()).toBe(true);
}

function gehenna(id: string, seat: "Alice" | "Bob" = "Bob"): PermanentInPlay {
  return {
    card: { id, name: "Rumors of Gehenna" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["gehenna"],
    owner: seat,
    controller: seat,
  };
}

function game(opts: { seraph: boolean; gehennaCount: number }): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.seraph = opts.seraph;
  state.seats[0]!.hand = [{ id: "ep", name: "Emergency Powers" }];
  state.seats[0]!.library = [];
  for (let i = 0; i < opts.gehennaCount; i++) state.seats[1]!.permanents.push(gehenna(`g${i}`));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const plays = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("play:Emergency Powers"));

function play(g: { state: GameState; engine: VtesEngine }): void {
  g.engine.choose(plays(g.engine)[0]!);
  until(g.engine, () => g.state.eventLog.some((e) => e.type === "StealthModified"));
  until(g.engine, () => !g.state.frames.some((f) => f.kind === "action"));
}

const rf = (variant: "political" | "bloodHunt"): ReferendumFrame => ({
  kind: "referendum",
  actionId: "a1",
  caller: "Alice",
  cardName: "Test",
  variant,
  bloodHuntTarget: null,
  callingMinion: "V1",
  voteGrants: {},
  step: "polling",
  terms: {},
  votes: [],
  usedSources: [],
  cycle: { order: ["Alice", "Bob", "Carol"], cursor: 0, passes: 0 },
});

describe("Emergency Powers (100635) — played", () => {
  it("requires a Seraph: offered to one, not to a non-Seraph (positive control)", () => {
    expect(plays(game({ seraph: true, gehennaCount: 1 }).engine).length).toBeGreaterThan(0);
    expect(plays(game({ seraph: false, gehennaCount: 1 }).engine)).toEqual([]);
  });

  it("+1 stealth, and the card goes on the acting Seraph", () => {
    const g = game({ seraph: true, gehennaCount: 1 });
    play(g);
    expect(g.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(g.state.seats[0]!.minions[0]!.attached.map((p) => p.card.name)).toContain("Emergency Powers");
  });

  it("burns at once when no Gehenna card is in play, stays when one is", () => {
    const none = game({ seraph: true, gehennaCount: 0 });
    play(none);
    expect(none.state.seats[0]!.minions[0]!.attached.some((p) => p.card.id === "ep")).toBe(false);
    const one = game({ seraph: true, gehennaCount: 1 });
    play(one);
    expect(one.state.seats[0]!.minions[0]!.attached.some((p) => p.card.id === "ep")).toBe(true);
  });

  it("burns when the last Gehenna card leaves play", () => {
    const g = game({ seraph: true, gehennaCount: 1 });
    play(g);
    g.state.seats[1]!.permanents = [];
    g.state.seats[1]!.hand = [];
    until(g.engine, () => !g.state.seats[0]!.minions[0]!.attached.some((p) => p.card.id === "ep"), 400);
  });
});

describe("Emergency Powers (100635) — votes", () => {
  it("+X votes in a political referendum, X = Gehenna cards in play (attached ones count)", () => {
    const g = game({ seraph: true, gehennaCount: 2 });
    play(g);
    const v1 = g.state.seats[0]!.minions[0]!;
    expect(vampireVotes(g.state, rf("political"), v1).votes).toBe(2);
    g.state.seats[2]!.permanents.push(gehenna("g9", "Alice"));
    expect(vampireVotes(g.state, rf("political"), v1).votes).toBe(3);
  });

  it("nothing in a blood hunt (not a political action)", () => {
    const g = game({ seraph: true, gehennaCount: 2 });
    play(g);
    expect(vampireVotes(g.state, rf("bloodHunt"), g.state.seats[0]!.minions[0]!).votes).toBe(0);
  });
});

describe("Emergency Powers (100635) — burn option", () => {
  function unlockPhase(g: { state: GameState }): void {
    const tf = g.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
      tf.edgeDone = true;
    }
  }
  const burnOffered = (e: VtesEngine): boolean => ids(e).includes("burnOption:ep");

  it("LSJ 20091203: usable when every Seraph is in torpor", () => {
    const g = game({ seraph: true, gehennaCount: 1 });
    g.state.seats[0]!.minions[0]!.inTorpor = true;
    g.state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    unlockPhase(g);
    expect(burnOffered(new VtesEngine(g.state, testRegistry))).toBe(true);
  });

  it("not usable with a ready Seraph; usable with no Seraph at all", () => {
    const ready = game({ seraph: true, gehennaCount: 1 });
    ready.state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    unlockPhase(ready);
    expect(burnOffered(new VtesEngine(ready.state, testRegistry))).toBe(false);
    const none = game({ seraph: false, gehennaCount: 1 });
    none.state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    unlockPhase(none);
    expect(burnOffered(new VtesEngine(none.state, testRegistry))).toBe(true);
  });

  it("G00092 LSJ 20100203-2: a copy already in play does not open it for a ready Seraph", () => {
    const g = game({ seraph: true, gehennaCount: 1 });
    play(g);
    g.state.seats[0]!.hand = [{ id: "ep", name: "Emergency Powers" }];
    g.state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    unlockPhase(g);
    expect(burnOffered(new VtesEngine(g.state, testRegistry))).toBe(false);
  });
});
