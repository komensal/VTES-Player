/**
 * Verification wave 350 — Direct Intervention (100545), the cancel-group
 * assertions wave 349 left open, named against Direct Intervention itself.
 * G00058: ANK 20190104 / LSJ 19980212 (a canceled card was still played),
 * LSJ 20080630 / LSJ 20011023 (the "do not replace until" clause is canceled
 * with the card). G00061: RTR 20001020 (not a card played via Piper).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    if (!t.engine.decision()) return undefined;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const inPlay = (t: T) => t.state.frames.some((f) => f.kind === "cardPlay");

function board(aliceHand: string[], bobHand: string[], v1: Partial<MinionState>): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = aliceHand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  Object.assign(find(state, "M"), { locked: false, blood: 3, disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Alice's V1 (ani) plays Terror Frenzy at superior in a combat Bob's W blocked. */
function terror(bobHand: string[]): T {
  const t = board(["Terror Frenzy", "Terror Frenzy"], bobHand, { disciplines: { ani: "superior" } });
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  take(t, (o) => o.startsWith("play:Terror Frenzy:superior:"));
  return t;
}
const againOffered = (t: T): boolean => {
  let again = false;
  for (let i = 0; i < 60 && t.engine.decision() && combat(t.state); i++) {
    if (ids(t).some((o) => o.startsWith("play:Terror Frenzy:superior:"))) again = true;
    passive(t);
  }
  return again;
};

describe("Direct Intervention — G00058 / G00061 cancel rulings", () => {
  it("ANK 20190104 / LSJ 19980212: a card canceled by Direct Intervention was still played — Terror Frenzy superior cannot be played again", () => {
    const t = terror(["Direct Intervention"]);
    take(t, card("Direct Intervention"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Terror Frenzy")).toBe(true);
    expect(againOffered(t)).toBe(false);
  });

  it("ANK 20190104 (control): without the cancel the first superior stands and no second is offered either; nothing is canceled", () => {
    const t = terror([]);
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(againOffered(t)).toBe(false);
  });

  it("LSJ 20080630 / LSJ 20011023: canceling Bum's Rush ('do not replace until after this action') replaces it normally at once", () => {
    const t = board(["Bum's Rush"], ["Direct Intervention"], {});
    t.state.seats[0]!.library.unshift({ id: "repl", name: "Threats" });
    take(t, card("Bum's Rush"));
    take(t, card("Direct Intervention"));
    for (let i = 0; i < 12 && inPlay(t); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Bum's Rush")).toBe(true);
    expect(t.state.seats[0]!.delayedDraws).toBe(0);
    expect(t.state.seats[0]!.hand.map((c) => c.id)).toContain("repl");
  });

  it("LSJ 20011023 (control): uncanceled, the replacement is held until after the action", () => {
    const t = board(["Bum's Rush"], [], {});
    t.state.seats[0]!.library.unshift({ id: "repl", name: "Threats" });
    take(t, card("Bum's Rush"));
    for (let i = 0; i < 4 && inPlay(t); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(false);
    expect(t.state.seats[0]!.hand.map((c) => c.id)).not.toContain("repl");
  });

  it("RTR 20001020: an ally put into play through Piper is not a card played from the hand — Direct Intervention is not offered against it", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1 });
    for (const s of state.seats) s.pool = 20;
    Object.assign(find(state, "V1"), { sect: "anarch", locked: false, blood: 5 });
    state.seats[0]!.hand.push({ id: "piper", name: "Piper" }, { id: "cw", name: "Cry Wolf" });
    state.seats[2]!.hand.push({ id: "di1", name: "Direct Intervention" });
    const t: T = { state, engine: new VtesEngine(state, testRegistry) };
    const piper = ids(t).find((o) => o.startsWith("play:Piper") && o.includes(":V1:"));
    expect(piper).toBeDefined();
    runTrace(t.engine, [["Alice", piper!]]);
    let offered = false;
    let sawAllyPlayFrame = false;
    for (let i = 0; i < 40 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (state.frames.some((f) => f.kind === "cardPlay" && f.card.name === "Cry Wolf")) sawAllyPlayFrame = true;
      if (dp.seat === "Carol" && dp.options.some((o) => o.id.startsWith("play:Direct Intervention"))) {
        // Piper itself is a master card: Direct Intervention must not answer the ally.
        if (state.frames.some((f) => f.kind === "cardPlay" && f.card.name === "Cry Wolf")) offered = true;
      }
      if (state.seats[0]!.minions.some((m) => m.id === "cw")) break;
      passive(t);
    }
    expect(offered).toBe(false);
    // Not vacuous: the ally DID enter play, and never through a card-play frame
    // (so there was never a window in which Direct Intervention could answer it).
    expect(state.seats[0]!.minions.some((m) => m.name === "Cry Wolf" || m.id === "cw")).toBe(true);
    expect(sawAllyPlayFrame).toBe(false);
  });
});
