/**
 * Wave 475 — Fantasy World (100701). "[chi] Ⓓ Put this card on a ready minion
 * and lock them. The attached minion cannot play cards or cast votes or
 * ballots and does not unlock as normal. During their unlock phase, they can
 * burn 1 life or 1 blood to burn this card. Burn this card if they enter
 * combat. [CHI] As above, and this is a +1 stealth action."
 * Ruling: G00005 LSJ 20050114 — "does not unlock as normal" is redundant with
 * being infernal; an infernal minion can still be unlocked by paying pool.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth, vampireMayVote } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const CARD = "Fantasy World";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision(); i++) passive(t); };
const PLAY = (target: string, level = "superior") => (o: string) => o.startsWith(`play:${CARD}:${level}:`) && o.includes(`:${target}:`);
const held = (t: T, id = "W") => find(t.state, id).attached.some((p) => p.card.name === CARD);

function build(level: "basic" | "superior" = "superior", v1: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "fw1", name: CARD }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { chi: level }, ...v1 });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Played on Bob's W and settled. */
function played(level: "basic" | "superior" = "superior"): T {
  const t = build(level);
  take(t, PLAY("W"));
  settle(t);
  return t;
}

describe("Fantasy World — the action", () => {
  it("is offered on a ready minion of ANOTHER Methuselah and on an own one (positive control)", () => {
    const t = build();
    expect(ids(t).some(PLAY("W"))).toBe(true);
    expect(ids(t).some(PLAY("V1"))).toBe(true);
  });
  it("negative: not offered on a minion in torpor (it must be ready)", () => {
    const t = build();
    find(t.state, "W").inTorpor = true;
    expect(ids(t).some(PLAY("W"))).toBe(false);
    expect(ids(t).some(PLAY("V1"))).toBe(true);
  });
  it("negative: a vampire without [chi] cannot play it", () => {
    const t = build("superior", { disciplines: {} });
    expect(ids(t).some((o) => o.startsWith(`play:${CARD}:`))).toBe(false);
  });
  it("superior [CHI]: the action is +1 stealth", () => {
    const t = build("superior");
    take(t, PLAY("W"));
    for (let i = 0; i < 20 && !t.state.eventLog.some((e) => e.type === "ActionAnnounced") && t.engine.decision(); i++) passive(t);
    const ev = [...t.state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
    if (ev?.type !== "ActionAnnounced") throw new Error("no announced action");
    expect(currentStealth(t.state, ev.actionId)).toBe(1);
  });
  it("basic [chi]: NOT a stealth action (control for the superior)", () => {
    const t = build("basic");
    take(t, PLAY("W", "basic"));
    for (let i = 0; i < 20 && !t.state.eventLog.some((e) => e.type === "ActionAnnounced") && t.engine.decision(); i++) passive(t);
    const ev = [...t.state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
    if (ev?.type !== "ActionAnnounced") throw new Error("no announced action");
    expect(currentStealth(t.state, ev.actionId)).toBe(0);
  });
  it("on success the card goes on the target and LOCKS them; it stays Alice's card", () => {
    const t = build();
    find(t.state, "W").locked = false;
    take(t, PLAY("W"));
    settle(t);
    expect(held(t)).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").attached.find((p) => p.card.name === CARD)!.controller).toBe("Alice");
  });
  it("it does NOT unlock the acting vampire (the old stub did)", () => {
    const t = build();
    take(t, PLAY("W"));
    settle(t);
    // Playing the card is a directed action: V1 locked to announce it and stays so.
    expect(find(t.state, "V1").locked).toBe(true);
  });
});

describe("Fantasy World — the bearer cannot play cards", () => {
  /** Bob's W holds a copy of Fantasy World itself (it needs [chi]) in his own minion phase. */
  const bobOffers = (t: T) => {
    const w = find(t.state, "W");
    Object.assign(w, { disciplines: { chi: "superior" }, locked: false, blood: 5, capacity: 8 });
    t.state.seats[1]!.hand = [{ id: "bh1", name: CARD }];
    Object.assign(t.state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    const e = new VtesEngine(t.state, testRegistry);
    return e.decision()!.options.map((o) => o.id).filter((o) => o.startsWith(`play:${CARD}:`) && o.endsWith(":bh1") && o.includes(":W:"));
  };
  it("negative: the bearer is offered no card play", () => {
    expect(bobOffers(played())).toEqual([]);
  });
  it("positive control: the same minion without the card IS offered the play", () => {
    expect(bobOffers(build()).length).toBeGreaterThan(0);
  });
});

describe("Fantasy World — the bearer cannot cast votes or ballots", () => {
  const rf = { variant: "normal", abstaining: [], usedSources: [] } as unknown as ReferendumFrame;
  it("bearer may not vote; the same vampire without the card may (control)", () => {
    const t = played();
    const w = find(t.state, "W");
    w.locked = false; // ready and unlocked: only the card stands in the way
    expect(vampireMayVote(rf, w)).toBe(false);
    const c = build();
    expect(vampireMayVote(rf, find(c.state, "W"))).toBe(true);
  });
});

describe("Fantasy World — does not unlock as normal; may burn 1 blood or life to burn the card", () => {
  const toChoice = (t: T) => {
    find(t.state, "W").locked = true;
    Object.assign(t.state.frames[0]!, { seat: "Bob" });
    for (let i = 0; i < 400 && t.engine.decision(); i++) {
      if (ids(t).some((o) => o.includes(":payToBurn:"))) return;
      passive(t);
    }
    throw new Error("the unlock choice never came");
  };
  it("the card carries bearerDoesNotUnlock (G00005 LSJ 20050114: redundant with infernal, pool still unlocks)", () => {
    const t = played();
    const p = find(t.state, "W").attached.find((x) => x.card.name === CARD)!;
    expect(p.statics.bearerDoesNotUnlock).toBe(true);
  });
  it("pay: the bearer burns 1 blood and the card burns", () => {
    const t = played();
    const before = find(t.state, "W").blood;
    toChoice(t);
    take(t, (o) => o.endsWith(":payToBurn:pay"));
    expect(find(t.state, "W").blood).toBe(before - 1);
    expect(held(t)).toBe(false);
  });
  it("keep: nothing is burned, the card stays and the bearer stays locked", () => {
    const t = played();
    const before = find(t.state, "W").blood;
    toChoice(t);
    take(t, (o) => o.endsWith(":payToBurn:keep"));
    expect(find(t.state, "W").blood).toBe(before);
    expect(held(t)).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
  });
  it("negative: a bearer with nothing to burn is not asked, and the card stays", () => {
    const t = played();
    find(t.state, "W").blood = 0;
    find(t.state, "W").locked = true;
    Object.assign(t.state.frames[0]!, { seat: "Bob" });
    for (let i = 0; i < 400 && t.engine.decision() && t.state.frames[0]?.kind === "turn"; i++) {
      expect(ids(t).some((o) => o.includes(":payToBurn:"))).toBe(false);
      passive(t);
      if (find(t.state, "V1") && t.state.frames[0]?.kind === "turn" && (t.state.frames[0] as { seat: string }).seat === "Alice") break;
    }
    expect(held(t)).toBe(true);
  });
  it("negative: not asked outside the bearer's controller's unlock phase (right after landing)", () => {
    const t = played();
    expect(ids(t).some((o) => o.includes(":payToBurn:"))).toBe(false);
  });
});

describe("Fantasy World — burn this card if the bearer enters combat", () => {
  it("entering combat burns it; control: the card is there before", () => {
    const t = played();
    expect(held(t)).toBe(true);
    const eng = t.engine as unknown as { pushCombat(a: string, as: string, o: string, os: string, r: null, b: boolean): void };
    eng.pushCombat("W", "Bob", "V1", "Alice", null, false);
    expect(held(t)).toBe(false);
  });
  it("negative: another minion entering combat leaves the card where it is", () => {
    const t = played();
    const eng = t.engine as unknown as { pushCombat(a: string, as: string, o: string, os: string, r: null, b: boolean): void };
    eng.pushCombat("V1", "Alice", "N", "Carol", null, false);
    expect(held(t)).toBe(true);
  });
});
