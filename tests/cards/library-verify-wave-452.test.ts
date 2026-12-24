/**
 * Wave 452 — Drink the Blood of Ahriman (100589), rebuilt whole (the spec
 * was only +1 strength / +1 stealth on the action).
 *
 * Printed: "+1 stealth action. Put this card on this Lasombra. This Lasombra
 * gets +1 strength and cards requiring Obtenebration [obt] cost them 1 fewer
 * blood. During your unlock phase, this Lasombra burns 1 blood or this card
 * is burned. Burn this card if any ranged aggravated damage is inflicted on
 * this vampire (even if prevented)."
 *
 * Ruling: ANK 20220503 — during the unlock phase the controller chooses
 * between burning 1 blood and burning the card.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth, playCostFor } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const CARD = "Drink the Blood of Ahriman";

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
const PLAY = (o: string) => o.startsWith(`play:${CARD}:`);
const held = (t: T, id = "V1") => find(t.state, id).attached.some((p) => p.card.name === CARD);

function build(v1: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "dba1", name: CARD }];
  Object.assign(find(state, "V1"), { clan: "Lasombra", capacity: 8, blood: 6, strength: 1, disciplines: { obt: "basic" }, ...v1 });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** The card played and settled: it is on V1. */
function played(v1: Partial<MinionState> = {}): T {
  const t = build(v1);
  take(t, PLAY);
  settle(t);
  return t;
}

describe("Drink the Blood of Ahriman — the action", () => {
  it("is a +1 stealth action: the Lasombra plays it and the card goes on this vampire", () => {
    const t = build();
    take(t, PLAY);
    for (let i = 0; i < 20 && !t.state.eventLog.some((e) => e.type === "ActionAnnounced") && t.engine.decision(); i++) passive(t);
    const ev = [...t.state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
    if (ev?.type !== "ActionAnnounced") throw new Error("no announced action");
    const stealth = currentStealth(t.state, ev.actionId);
    // V1's plain stealth is 0 here: the card's +1 is all there is.
    expect(stealth).toBe(1);
    settle(t);
    expect(held(t)).toBe(true);
  });

  it("negative: only a Lasombra may play it", () => {
    const t = build({ clan: "Brujah" });
    expect(until(t, PLAY, 20)).toBeUndefined();
  });

  it("the attached card gives +1 strength", () => {
    const t = played();
    const e = find(t.state, "V1").attached.find((p) => p.card.name === CARD)!;
    expect(e.statics.strength).toBe(1);
  });

  it("negative: only one copy per vampire is not asked — a second play is simply another Lasombra action (control)", () => {
    const t = played();
    expect(held(t)).toBe(true);
  });
});

describe("Drink the Blood of Ahriman — cards requiring [obt] cost the bearer 1 fewer blood", () => {
  const priced = (requires: string[], bloodCost = 2) =>
    ({ name: "Test Card", bloodCost, poolCost: 0, types: ["actionModifier" as const], requires });

  it("an [obt] card costs the bearer 1 less", () => {
    const t = played();
    const withCard = playCostFor(t.state, priced(["obt"]), find(t.state, "V1"), null, null).blood;
    expect(withCard).toBe(1);
  });

  it("negative: a card not requiring [obt] costs the full price", () => {
    const t = played();
    expect(playCostFor(t.state, priced(["dom"]), find(t.state, "V1"), null, null).blood).toBe(2);
  });

  it("negative: it does not help another minion of the same player", () => {
    const t = played();
    t.state.seats[0]!.minions.push({ ...find(t.state, "V1"), id: "V2", attached: [] });
    expect(playCostFor(t.state, priced(["obt"]), find(t.state, "V2"), null, null).blood).toBe(2);
  });

  it("control: without the card the [obt] price is full", () => {
    const t = build();
    expect(playCostFor(t.state, priced(["obt"]), find(t.state, "V1"), null, null).blood).toBe(2);
  });
});

describe("Drink the Blood of Ahriman — unlock phase: burn 1 blood or burn this card (ANK 20220503)", () => {
  const toUnlockChoice = (t: T) => {
    find(t.state, "V1").locked = true;
    for (let i = 0; i < 400 && t.engine.decision(); i++) {
      if (ids(t).some((o) => o.includes(":bloodOrCard:"))) return;
      passive(t);
    }
    throw new Error("the unlock choice never came");
  };

  it("ANK 20220503: the controller may choose to burn 1 blood — the card stays", () => {
    const t = played();
    const before = find(t.state, "V1").blood;
    toUnlockChoice(t);
    take(t, (o) => o.endsWith(":bloodOrCard:blood"));
    expect(find(t.state, "V1").blood).toBe(before - 1);
    expect(held(t)).toBe(true);
  });

  it("ANK 20220503: or burn the card — the blood stays", () => {
    const t = played();
    const before = find(t.state, "V1").blood;
    toUnlockChoice(t);
    take(t, (o) => o.endsWith(":bloodOrCard:card"));
    expect(find(t.state, "V1").blood).toBe(before);
    expect(held(t)).toBe(false);
  });

  it("a vampire with no blood to burn has no choice: the card is burned", () => {
    const t = played();
    find(t.state, "V1").blood = 0;
    find(t.state, "V1").locked = true;
    for (let i = 0; i < 400 && t.engine.decision() && held(t); i++) {
      // No question at all: neither the blood nor the card is offered.
      expect(ids(t).some((o) => o.includes(":bloodOrCard:"))).toBe(false);
      passive(t);
    }
    expect(held(t)).toBe(false);
  });

  it("negative: the choice is asked in the bearer's controller's unlock phase only, not before", () => {
    const t = played();
    expect(ids(t).some((o) => o.includes(":bloodOrCard:"))).toBe(false);
    expect(held(t)).toBe(true);
  });
});

describe("Drink the Blood of Ahriman — burns on ranged aggravated damage, even if prevented", () => {
  function inCombat(): { t: T; cf: unknown } {
    const t = played();
    const eng = t.engine as unknown as { pushCombat(a: string, as: string, o: string, os: string, r: null, b: boolean): void };
    eng.pushCombat("V1", "Alice", "W", "Bob", null, false);
    const cf = t.state.frames.find((f) => f.kind === "combat");
    if (!cf) throw new Error("no combat");
    return { t, cf };
  }
  const hit = (t: T, cf: unknown, over: Record<string, unknown>) =>
    (t.engine as unknown as { pushPendingDamage(cf: unknown, pd: unknown): void })
      .pushPendingDamage(cf, { minion: "V1", amount: 1, source: "W", aggravated: false, ...over });

  it("ranged aggravated damage burns the card", () => {
    const { t, cf } = inCombat();
    hit(t, cf, { aggravated: true, ranged: true });
    expect(held(t)).toBe(false);
  });

  it("negative: ranged but NOT aggravated damage leaves it", () => {
    const { t, cf } = inCombat();
    hit(t, cf, { aggravated: false, ranged: true });
    expect(held(t)).toBe(true);
  });

  it("negative: aggravated but NOT ranged (a hand strike) leaves it", () => {
    const { t, cf } = inCombat();
    hit(t, cf, { aggravated: true, ranged: false });
    expect(held(t)).toBe(true);
  });

  it("negative: ranged aggravated damage inflicted on ANOTHER vampire leaves it", () => {
    const { t, cf } = inCombat();
    hit(t, cf, { minion: "W", source: "V1", aggravated: true, ranged: true });
    expect(held(t)).toBe(true);
  });
});
