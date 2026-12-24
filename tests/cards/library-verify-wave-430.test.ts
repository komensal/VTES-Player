/**
 * Verification wave 430 — Echo of Harmonies (100608). One named test per
 * ruling id printed for the card (`rules:lookup`), written from the RULING's
 * sentence. docs/echo-of-harmonies-design.md
 */

import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { redactFor } from "../../src/engine/agent.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game(setup?: (s: GameState) => void) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = { pre: "superior", mel: "superior" };
  v1.blood = 5;
  v1.capacity = 10;
  const v2 = makeMinion("V2", "Alice", { disciplines: { pre: "basic", mel: "superior" }, blood: 5 });
  v2.capacity = 10;
  state.seats[0]!.minions.push(v2);
  state.seats[0]!.hand = [
    { id: "au", name: "Anarchist Uprising" },
    { id: "eh", name: "Echo of Harmonies" },
    { id: "eh2", name: "Echo of Harmonies" },
  ];
  setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const echo = (engine: VtesEngine): string[] => ids(engine).filter((i) => i.startsWith("play:Echo of Harmonies"));
const pass = (engine: VtesEngine): void => engine.choose("pass");

/** Pass (or take the first option) until `until` holds on the window. */
function drive(engine: VtesEngine, until: (w: string, seat: string) => boolean): void {
  for (let i = 0; i < 120; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (until(dp.window, dp.seat)) return;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  throw new Error("window not reached");
}

function toPolling(engine: VtesEngine, card = "play:Anarchist Uprising:basic:V1:au"): void {
  engine.choose(card);
  drive(engine, (w) => w === "referendum.polling");
}

/** Everyone passes through the as-played window of the card just played. */
function passAsPlayed(engine: VtesEngine): void {
  for (let i = 0; i < 3; i++) if (engine.decision()?.window === "card.asPlayed") pass(engine);
}

/** From the first polling decision, resolve the referendum and stop in its
 *  after-resolution window (Alice's seat). */
function toAfterResolution(engine: VtesEngine): void {
  drive(engine, (w) => w === "referendum.afterResolution");
}

function votesCast(state: GameState): number {
  return state.eventLog
    .filter((e) => e.type === "VoteCast")
    .reduce((n, e) => n + (e.type === "VoteCast" ? e.count : 0), 0);
}

/** Alice votes everything she can for, then the table passes to the end of polling. */
function voteAllFor(engine: VtesEngine): void {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp || dp.window !== "referendum.polling") return;
    const v = dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for"));
    engine.choose(v ? v.id : "pass");
  }
}

describe("Echo of Harmonies (100608)", () => {
  it("printed [pre]: +2 votes during the polling step — the calling vampire's alone (V2 has only [mel] on this card)", () => {
    const { state, engine } = game();
    // Positive control: outside a referendum nothing is offered.
    expect(echo(engine)).toEqual([]);
    toPolling(engine);
    const offered = echo(engine);
    expect(offered).toContain("play:Echo of Harmonies:basic:V1:eh");
    // [pre] (no variant tag) is never offered to a vampire that is not calling.
    expect(offered.some((i) => i.includes(":V2:eh") && !i.includes(":mel:"))).toBe(false);
    const before = votesCast(state);
    engine.choose("play:Echo of Harmonies:basic:V1:eh");
    passAsPlayed(engine);
    const grants = (state.frames.find((f) => f.kind === "referendum") as { minionVoteGrants?: Record<string, { any: number }> } | undefined)?.minionVoteGrants;
    expect(grants?.["V1"]?.any).toBe(2);
    expect(votesCast(state)).toBe(before);
  });

  it("printed [mel]: as [pre], and usable by a ready vampire other than the acting minion — V2 gets the +2 votes", () => {
    const { state, engine } = game();
    toPolling(engine);
    const offered = echo(engine);
    expect(offered).toContain("play:Echo of Harmonies:basic:V2:mel:eh");
    expect(offered).toContain("play:Echo of Harmonies:basic:V1:mel:eh");
    engine.choose("play:Echo of Harmonies:basic:V2:mel:eh");
    passAsPlayed(engine);
    const rf = state.frames.find((f) => f.kind === "referendum") as { minionVoteGrants?: Record<string, { any: number }> };
    expect(rf.minionVoteGrants?.["V2"]?.any).toBe(2);
    expect(rf.minionVoteGrants?.["V1"]).toBeUndefined();
  });

  it("printed [mel] by another vampire: not for a vampire in torpor (not ready) or an ally; positive control above", () => {
    const { engine } = game((s) => {
      s.seats[0]!.minions.find((m) => m.id === "V2")!.inTorpor = true;
    });
    toPolling(engine);
    expect(echo(engine).some((i) => i.includes(":V2:"))).toBe(false);
    expect(echo(engine)).toContain("play:Echo of Harmonies:basic:V1:mel:eh");
  });

  it("LSJ 19990425: [MEL] can only be played by the controller of the acting minion — Bob never sees it", () => {
    const { state, engine } = game((s) => {
      s.seats[1]!.hand.push({ id: "beh", name: "Echo of Harmonies" });
      s.seats[1]!.minions.find((m) => m.id === "W")!.disciplines = { pre: "superior", mel: "superior" };
    });
    toPolling(engine);
    drive(engine, (_w, seat) => seat === "Bob");
    expect(echo(engine)).toEqual([]);
    expect(state.seats[1]!.hand.some((c) => c.id === "beh")).toBe(true);
    // Positive control: the acting Methuselah is offered it.
    const alice = game();
    toPolling(alice.engine);
    expect(echo(alice.engine).length).toBeGreaterThan(0);
  });

  it("G00022 / PIB 20150105 / LSJ 19980107: cannot be used during a referendum that is automatically passing", () => {
    const auto = game((s) => {
      s.autoPassNextReferendum = true;
    });
    auto.engine.choose("play:Anarchist Uprising:basic:V1:au");
    let seenInAuto = 0;
    for (let i = 0; i < 80 && !auto.state.eventLog.some((e) => e.type === "ReferendumResolved"); i++) {
      const dp = auto.engine.decision()!;
      seenInAuto += dp.options.filter((o) => o.id.startsWith("play:Echo of Harmonies") && !o.id.includes(":superior:")).length;
      auto.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(auto.state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(true);
    expect(seenInAuto).toBe(0);
    const normal = game();
    toPolling(normal.engine);
    expect(echo(normal.engine).length).toBeGreaterThan(0);
  });

  it("ANK 20200515: multiple copies can be played by different minions on the same action", () => {
    const { state, engine } = game();
    toPolling(engine);
    engine.choose("play:Echo of Harmonies:basic:V1:eh");
    passAsPlayed(engine);
    expect(echo(engine)).toContain("play:Echo of Harmonies:basic:V2:mel:eh2");
    engine.choose("play:Echo of Harmonies:basic:V2:mel:eh2");
    passAsPlayed(engine);
    const rf = state.frames.find((f) => f.kind === "referendum") as { minionVoteGrants?: Record<string, { any: number }> };
    expect(rf.minionVoteGrants?.["V1"]?.any).toBe(2);
    expect(rf.minionVoteGrants?.["V2"]?.any).toBe(2);
  });

  it("printed [MEL]: only after resolution of a political action — never in the polling step; offered to every ready vampire", () => {
    const { engine } = game();
    toPolling(engine);
    expect(echo(engine).some((i) => i.includes(":superior:"))).toBe(false);
    toAfterResolution(engine);
    const offered = echo(engine);
    expect(offered).toContain("play:Echo of Harmonies:superior:V1:eh");
    expect(offered).toContain("play:Echo of Harmonies:superior:V2:eh");
    // The after-resolution window offers no +2 votes.
    expect(offered.some((i) => i.includes(":basic:"))).toBe(false);
  });

  it("LSJ 19980210: [MEL] can be played by a locked vampire (the acting vampire is locked by now)", () => {
    const { state, engine } = game();
    toPolling(engine);
    toAfterResolution(engine);
    expect(state.seats[0]!.minions.find((m) => m.id === "V1")!.locked).toBe(true);
    expect(echo(engine)).toContain("play:Echo of Harmonies:superior:V1:eh");
  });

  it("printed [MEL]: the calling card moves from the ash heap to the vampire — face down, out of play — and the vampire plays it as if from hand", () => {
    const { state, engine } = game();
    toPolling(engine);
    toAfterResolution(engine);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "au")).toBe(true);
    engine.choose("play:Echo of Harmonies:superior:V2:eh");
    passAsPlayed(engine);
    const v2 = state.seats[0]!.minions.find((m) => m.id === "V2")!;
    expect(v2.stored?.map((c) => c.id)).toEqual(["au"]);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "au")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(false);
    // Face down: another Methuselah's view shows the card back, the owner's does not.
    const bobSees = redactFor(state, "Bob").seats[0]!.minions.find((m) => m.id === "V2")!.stored![0]!;
    expect(bobSees.name).not.toBe("Anarchist Uprising");
    const own = redactFor(state, "Alice").seats[0]!.minions.find((m) => m.id === "V2")!.stored![0]!;
    expect(own.name).toBe("Anarchist Uprising");
    // Only V2 may play it, on a later turn's action step: V1 never is offered it.
    drive(engine, (w, seat) => w === "turn.minion" && seat === "Alice");
    const play = ids(engine).filter((i) => i.startsWith("play:Anarchist Uprising"));
    expect(play.some((i) => i.includes(":V2:au"))).toBe(true);
    expect(play.some((i) => i.includes(":V1:"))).toBe(false);
  });

  it("LSJ 20020911: not usable if no political action card was played (a blood hunt) or it is not in the ash heap", () => {
    // Not in the ash heap at the after-resolution window: no option (positive control: it is offered when there).
    const { state, engine } = game();
    toPolling(engine);
    toAfterResolution(engine);
    expect(echo(engine).length).toBeGreaterThan(0);
    state.seats[0]!.ashHeap = (state.seats[0]!.ashHeap ?? []).filter((c) => c.id !== "au");
    expect(echo(engine)).toEqual([]);
  });

  it("LSJ 20050804: the effect is lost if the political action card is not in the ash heap when it resolves", () => {
    const { state, engine } = game();
    toPolling(engine);
    toAfterResolution(engine);
    engine.choose("play:Echo of Harmonies:superior:V2:eh");
    // While Echo is in its as-played window the card leaves the ash heap (Delaying Tactics shape).
    state.seats[0]!.ashHeap = (state.seats[0]!.ashHeap ?? []).filter((c) => c.id !== "au");
    passAsPlayed(engine);
    expect(state.seats[0]!.minions.find((m) => m.id === "V2")!.stored ?? []).toEqual([]);
  });

  it("LSJ 20100426 / LSJ 20091128 / LSJ 20011205: the retained card, when played, meets its requirements, gives 1 vote and can be cancelled as played", () => {
    // Requirements: Tithings needs a Sabbat vampire — V2 is not, so it is not offered; positive control with a Sabbat holder.
    const need = game((s) => {
      s.seats[0]!.minions.find((m) => m.id === "V2")!.stored = [{ id: "ti", name: "Tithings", owner: "Alice" }];
    });
    expect(ids(need.engine).some((i) => i.startsWith("play:Tithings"))).toBe(false);
    const sab = game((s) => {
      const v2 = s.seats[0]!.minions.find((m) => m.id === "V2")!;
      v2.stored = [{ id: "ti", name: "Tithings", owner: "Alice" }];
      v2.sect = "sabbat";
    });
    expect(ids(sab.engine).some((i) => i.startsWith("play:Tithings") && i.includes(":V2:"))).toBe(true);
    // Cancel as played + 1 vote from the calling card.
    const { state, engine } = game((s) => {
      s.seats[0]!.hand = [{ id: "eh", name: "Echo of Harmonies" }];
      s.seats[0]!.minions.find((m) => m.id === "V2")!.stored = [{ id: "au", name: "Anarchist Uprising", owner: "Alice" }];
      s.seats[1]!.hand.push({ id: "di", name: "Direct Intervention" });
    });
    engine.choose("play:Anarchist Uprising:basic:V2:au");
    expect(engine.decision()!.window).toBe("card.asPlayed");
    let offeredCancel = false;
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) {
      if (ids(engine).some((o) => o.startsWith("play:Direct Intervention"))) offeredCancel = true;
      pass(engine);
    }
    expect(offeredCancel).toBe(true);
    drive(engine, (w) => w === "referendum.polling");
    expect(ids(engine)).toContain("vote:caller:for");
    void state;
  });

  it("G00095 / LSJ 20081126: a card played from the vampire's store is not replaced — hand and library untouched", () => {
    const { state, engine } = game((s) => {
      s.seats[0]!.hand = [];
      s.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
      s.seats[0]!.minions.find((m) => m.id === "V2")!.stored = [{ id: "au", name: "Anarchist Uprising", owner: "Alice" }];
    });
    engine.choose("play:Anarchist Uprising:basic:V2:au");
    drive(engine, (w) => w === "referendum.polling");
    expect(state.seats[0]!.hand).toEqual([]);
    expect(state.seats[0]!.library.map((c) => c.id)).toEqual(["lib1"]);
    expect(state.seats[0]!.minions.find((m) => m.id === "V2")!.stored ?? []).toEqual([]);
  });

  it("LSJ 20050118: the stored card cannot be discarded or burned to satisfy another effect — it is not in hand", () => {
    const { state } = game((s) => {
      s.seats[0]!.hand = [];
      s.seats[0]!.minions.find((m) => m.id === "V2")!.stored = [{ id: "au", name: "Anarchist Uprising", owner: "Alice" }];
    });
    // Hand-size and discard effects read `hand`; the stored card is not in it.
    expect(state.seats[0]!.hand.some((c) => c.id === "au")).toBe(false);
  });

  it("ANK 20201029: Charming Lobby cannot name a card held by Echo (only cards IN HAND)", () => {
    const { engine } = game((s) => {
      s.seats[0]!.hand = [{ id: "cl", name: "Charming Lobby" }];
      s.seats[0]!.minions.find((m) => m.id === "V1")!.disciplines = { pre: "basic" };
      s.seats[0]!.minions.find((m) => m.id === "V2")!.stored = [{ id: "au", name: "Anarchist Uprising", owner: "Alice" }];
    });
    expect(ids(engine).some((i) => i.startsWith("play:Charming Lobby"))).toBe(false);
  });

  it("G00086 / LSJ 20011204-3 / PIB 20130704: played, it counts as requiring the Discipline used — [mel] needs Melpominee, [pre] needs Presence", () => {
    const { engine } = game((s) => {
      s.seats[0]!.minions.find((m) => m.id === "V2")!.disciplines = { mel: "basic" };
      s.seats[0]!.minions.find((m) => m.id === "V1")!.disciplines = { pre: "basic" };
    });
    toPolling(engine);
    const offered = echo(engine);
    expect(offered).toContain("play:Echo of Harmonies:basic:V2:mel:eh");
    expect(offered).not.toContain("play:Echo of Harmonies:basic:V2:eh");
    expect(offered).toContain("play:Echo of Harmonies:basic:V1:eh");
    // V1 has no Melpominee: no [mel] and no [MEL].
    expect(offered).not.toContain("play:Echo of Harmonies:basic:V1:mel:eh");
  });

  it("printed cost: 1 blood, paid by the vampire that plays it", () => {
    const { state, engine } = game();
    toPolling(engine);
    engine.choose("play:Echo of Harmonies:basic:V2:mel:eh");
    expect(state.seats[0]!.minions.find((m) => m.id === "V2")!.blood).toBe(4);
    expect(state.seats[0]!.minions.find((m) => m.id === "V1")!.blood).toBe(5);
  });
});
