/**
 * Wave 162 — Blissful Agony [VAL], both vampires play it: "the acting
 * Methuselah decides which resolves first. The other is lost" [PIB 20120225,
 * LSJ 20011215]. A choice frame (`choice:Blissful Agony:…:resolve:acting|opposing`)
 * is raised only when BOTH follow-ups are valid; a dodged side leaves none.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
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
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

function board(hand: string[], bobHand: string[], v1: Partial<MinionState> = {}, m: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {} });
  Object.assign(find(state, "M"), { locked: false, blood: 3, disciplines: {}, ...m });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Alice's V1 (animalism) plays Terror Frenzy against Bob's W; Bliss is in
 *  Bob's hand, to be played by Bob's third vampire M. */
function frenzied(m: Partial<MinionState>, bobHand = ["Bliss"]): T {
  const t = board(["Terror Frenzy"], bobHand, { disciplines: { ani: "basic" } }, m);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  take(t, card("Terror Frenzy"));
  return t;
}


const plays = (t: T) => ids(t).filter((o) => o.startsWith("play:Blissful Agony:superior:"));
const resolveOpts = (t: T) => ids(t).filter((o) => o.includes(":resolve:"));

/** Alice picks N (her other vampire); Bob picks the first offered. */
const pickPlay = (t: T) => {
  const all = plays(t);
  return t.engine.decision()!.seat === "Alice" ? all.find((o) => o.includes(":V1:N:")) : all[0];
};

/** Both V1 (Alice) and W (Bob) have [VAL] and a Blissful Agony. */
function both(bobExtra: string[] = []): T {
  const t = board(["Blissful Agony"], ["Blissful Agony", ...bobExtra], { disciplines: { val: "superior" } }, {});
  Object.assign(find(t.state, "W"), { disciplines: { val: "superior" } });
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
/** Each side plays its card as soon as it is offered; returns the combat
 *  that was queued, if any, once the choice (if any) has been answered. */
function playBoth(t: T, answer: "acting" | "opposing" | null, lockAfterPlays: string | null = null) {
  let played = 0;
  let asked = false;
  let queued: { acting: string; opposing: string } | null = null;
  let seen: string[] = [];
  for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
    const r = resolveOpts(t);
    if (r.length) {
      asked = true;
      seen = r;
      const pick = r.find((o) => o.endsWith(`:${answer}`))!;
      runTrace(t.engine, [[t.engine.decision()!.seat, pick]]);
      continue;
    }
    for (const cf of t.state.frames) {
      if (cf.kind !== "combat") continue;
      if (cf.queuedFollowupCombat) queued = { ...cf.queuedFollowupCombat };
      // A NEW combat: not the original V1-vs-W fight.
      if (!(cf.acting === "V1" && cf.opposing === "W")) queued ??= { acting: cf.acting, opposing: cf.opposing };
    }
    const dp = t.engine.decision()!;
    const play = pickPlay(t);
    if (play) { runTrace(t.engine, [[dp.seat, play]]);
      if (++played === 2 && lockAfterPlays) find(t.state, lockAfterPlays).inTorpor = true;
      continue;
    }
    passive(t);
  }
  return { asked, queued, seen };
}

describe("Blissful Agony [VAL] — both vampires play it", () => {
  it("PIB 20120225 / LSJ 20011215: the acting Methuselah is asked which resolves; 'acting' queues the acting side's combat", () => {
    const t = both();
    const r = playBoth(t, "acting");
    expect(r.asked).toBe(true);
    expect(r.seen.sort()).toEqual(r.seen.slice().sort());
    expect(r.seen.length).toBe(2);
    // [LSJ 20011214-3] the opponent goes first: foe W acts, chosen N opposes.
    expect(r.queued?.acting).toBe("W");
    expect(r.queued?.opposing).toBe("N");
  });
  it("'opposing' queues the OTHER side's combat instead; the acting side's is lost", () => {
    const t = both();
    const r = playBoth(t, "opposing");
    expect(r.asked).toBe(true);
    expect(r.queued?.acting).toBe("V1");
    expect(r.queued?.opposing).not.toBe("N");
  });
  it("only the acting Methuselah (Alice) is asked", () => {
    const t = both();
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) {
      if (resolveOpts(t).length) {
        expect(t.engine.decision()!.seat).toBe("Alice");
        return;
      }
      const play = ids(t).find((o) => o.startsWith("play:Blissful Agony:superior:"));
      if (play) { runTrace(t.engine, [[t.engine.decision()!.seat, play]]); continue; }
      passive(t);
    }
    throw new Error("never asked");
  });
});

describe("Blissful Agony [VAL] — one side only: no choice", () => {
  it("Bob has no Blissful Agony: no question, the acting side's combat is queued", () => {
    const t = board(["Blissful Agony"], [], { disciplines: { val: "superior" } }, {});
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    const r = playBoth(t, null);
    expect(r.asked).toBe(false);
    expect(r.queued).toMatchObject({ acting: "W", opposing: "N" });
  });
  it("Alice's chosen minion is in torpor at resolution: only Bob's follow-up is valid, no question, Bob's combat is queued", () => {
    const t = both();
    const r = playBoth(t, null, "N");
    expect(r.asked).toBe(false);
    expect(r.queued?.acting).toBe("V1");
    expect(r.queued?.opposing).not.toBe("N");
  });
  it("control: with N still ready the same fixture DOES ask", () => {
    const t = both();
    expect(playBoth(t, "acting").asked).toBe(true);
  });
});
