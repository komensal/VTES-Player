/**
 * Wave 192 — Anarch Secession 3.57.
 *
 * "+1 stealth action. Requires a ready, non-anarch, titled vampire. This
 * vampire becomes Anarch. If he or she had a city title, put this card on
 * him or her as a title card to represent the title of baron of the same
 * city. Minions without titles cannot block this action."
 *
 * The snapshot carries no rulings for this card (`rules:lookup` prints
 * "brak wpisu"), so there is no ruling id to name — the printed clauses
 * are asserted, each positive and negative. docs/anarch-secession-design.md
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const playId = (e: VtesEngine): string | undefined => ids(e).find((i) => i.startsWith("play:Anarch Secession"));

function table(who: Partial<MinionState>): GameState {
  const state = threeSeatGame();
  state.seats[0]!.hand.push({ id: "as", name: "Anarch Secession" });
  Object.assign(find(state, "V1"), { sect: "camarilla", capacity: 5, ...who });
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  return state;
}

/** Everyone passes until `stop` holds or no decision is left. */
function settle(engine: VtesEngine, stop?: () => boolean): void {
  for (let i = 0; i < 60; i++) {
    if (stop?.()) return;
    const dp = engine.decision();
    if (!dp) return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
}

function playOut(state: GameState): VtesEngine {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", playId(engine)!]]);
  settle(engine, () => find(state, "V1").sect === "anarch");
  return engine;
}

describe("the gate — requires a ready, non-anarch, titled vampire", () => {
  it("offered to a titled Camarilla vampire", () => {
    expect(playId(new VtesEngine(table({ title: "prince", titleCity: "Dallas" }), testRegistry))).toBeDefined();
  });
  it("NEGATIVE: not offered to an untitled vampire", () => {
    expect(playId(new VtesEngine(table({ title: null }), testRegistry))).toBeUndefined();
  });
  it("NEGATIVE: not offered to an Anarch, even a titled one", () => {
    expect(playId(new VtesEngine(table({ sect: "anarch", title: "baron", titleCity: "Boston" }), testRegistry))).toBeUndefined();
  });
  it("NEGATIVE: not offered to a locked (not ready) titled vampire", () => {
    expect(playId(new VtesEngine(table({ title: "prince", titleCity: "Dallas", locked: true }), testRegistry))).toBeUndefined();
  });
});

describe("a city title — becomes Anarch and the card is a baron title card", () => {
  it("prince of Dallas: Anarch, baron of Dallas, the card stays in play", () => {
    const state = table({ title: "prince", titleCity: "Dallas" });
    playOut(state);
    const v1 = find(state, "V1");
    expect(v1.sect).toBe("anarch");
    expect(v1.title).toBe("baron");
    expect(v1.titleCity).toBe("Dallas");
    const card = v1.attached.find((p) => p.card.name === "Anarch Secession");
    expect(card).toBeDefined();
    expect(card!.tags).toContain("title");
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.name === "Anarch Secession")).toBe(false);
  });

  it("the change is permanent: the sect is not an override that lifts", () => {
    const state = table({ title: "prince", titleCity: "Dallas" });
    playOut(state);
    expect(find(state, "V1").underlyingSect).toBeUndefined();
  });
});

describe("a title without a city — becomes Anarch, no title card", () => {
  it("primogen: Anarch, the card goes to the ash heap, no baron", () => {
    const state = table({ title: "primogen" });
    playOut(state);
    const v1 = find(state, "V1");
    expect(v1.sect).toBe("anarch");
    expect(v1.title).not.toBe("baron");
    expect(v1.attached.some((p) => p.card.name === "Anarch Secession")).toBe(false);
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.name === "Anarch Secession")).toBe(true);
  });
});

describe("Minions without titles cannot block this action", () => {
  function blockers(titleOfBobsMinion: MinionState["title"]): string[] {
    const state = table({ title: "prince", titleCity: "Dallas" });
    find(state, "M").title = titleOfBobsMinion;
    find(state, "M").sect = "camarilla";
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", playId(engine)!]]);
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("block:"))) return dp.options.map((o) => o.id).filter((o) => o.startsWith("block:"));
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    return [];
  }
  it("a titled minion may block", () => {
    expect(blockers("primogen")).toContain("block:M");
  });
  it("NEGATIVE: an untitled minion may not block", () => {
    expect(blockers(null)).not.toContain("block:M");
  });
});

describe("a blocked action changes nothing", () => {
  it("NEGATIVE: a titled blocker stops the secession — still Camarilla, still prince", () => {
    const state = table({ title: "prince", titleCity: "Dallas" });
    find(state, "M").title = "primogen";
    find(state, "M").sect = "camarilla";
    find(state, "M").attached.push({ card: { id: "int", name: "intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", playId(engine)!]]);
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === "block:M")) { runTrace(engine, [[dp.seat, "block:M"]]); settle(engine, () => state.eventLog.some((e) => e.type === "BlockSucceeded" || e.type === "BlockFailed")); break; }
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    const v1 = find(state, "V1");
    expect(v1.sect).toBe("camarilla");
    expect(v1.title).toBe("prince");
    expect(v1.attached.some((p) => p.card.name === "Anarch Secession")).toBe(false);
  });
});
