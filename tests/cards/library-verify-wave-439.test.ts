/**
 * Wave 439 — Despiral (100530). "+1 stealth action. Put this card on this
 * Ishtarri and put 1 counter on this card. This Ishtarri gets +X bleed,
 * where X is the number of counters on this card. This Ishtarri can add a
 * counter to this card as a +1 stealth action that costs X blood."
 * Ruling: G00138 / LSJ 20080604 — the clan icon is a requirement of the
 * action the card provides.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const DS = "Despiral";
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${DS}`));
const actionFrame = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action");
  return f;
};
/** The id of the most recently announced action (the frame can already be gone). */
const lastActionId = (s: GameState): string => {
  const ev = [...s.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (!ev || ev.type !== "ActionAnnounced") throw new Error("no action announced");
  return ev.actionId;
};

function hand(clan = "Ishtarri") {
  const s = threeSeatGame();
  Object.assign(find(s, "V1"), { blood: 5, capacity: 6, clan, disciplines: {} });
  s.seats[0]!.hand = [{ id: "ds", name: DS }];
  return s;
}
function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}
function inPlay(s: GameState, id: string, counters: number): PermanentInPlay {
  const h = testRegistry[DS]!;
  const p: PermanentInPlay = {
    card: { id, name: DS },
    locked: false,
    usedThisPhase: false,
    statics: { bleedPerCounter: true },
    tags: [DS],
    counters,
    controller: "Alice",
  };
  void h;
  find(s, "V1").attached.push(p);
  return p;
}
const counterOpt = (e: VtesEngine, id = "ds") => ids(e).find((x) => x.startsWith(`act:${DS}:${id}:granted:V1:counter`));

describe("Despiral (100530) — playing it", () => {
  it("LSJ 20080604: offered to an Ishtarri (positive control)", () => {
    const e = new VtesEngine(hand(), testRegistry);
    expect(offers(e).length).toBeGreaterThan(0);
  });
  it("LSJ 20080604 negative: a vampire of another clan cannot play it", () => {
    const e = new VtesEngine(hand("Toreador"), testRegistry);
    expect(offers(e)).toEqual([]);
  });
  it("it is a +1 stealth action", () => {
    const s = hand();
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e)[0]!);
    expect(currentStealth(s, lastActionId(s))).toBe(1);
  });
  it("resolved: it sits on the acting Ishtarri with exactly 1 counter and is not in the ash heap", () => {
    const s = hand();
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e)[0]!);
    const p = find(s, "V1").attached.find((x) => x.card.id === "ds")!;
    expect(p).toBeTruthy();
    expect(p.counters).toBe(1);
    expect(p.statics.bleedPerCounter).toBe(true);
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.id === "ds")).toBe(false);
  });
});

describe("Despiral (100530) — +X bleed", () => {
  it("the Ishtarri bleeds for its base amount plus the counters on the card", () => {
    const s = hand();
    inPlay(s, "ds", 3);
    const e = new VtesEngine(s, testRegistry);
    const base = find(s, "V1").bleedAmount;
    runTrace(e, [[e.decision()!.seat, ids(e).find((x) => x.startsWith("bleed:V1"))!]]);
    expect(currentBleed(s, actionFrame(s))).toBe(base + 3);
  });
  it("positive control with 1 counter: base + 1 (not base + 3)", () => {
    const s = hand();
    inPlay(s, "ds", 1);
    const e = new VtesEngine(s, testRegistry);
    const base = find(s, "V1").bleedAmount;
    runTrace(e, [[e.decision()!.seat, ids(e).find((x) => x.startsWith("bleed:V1"))!]]);
    expect(currentBleed(s, actionFrame(s))).toBe(base + 1);
  });
});

describe("Despiral (100530) — add a counter, a +1 stealth action costing X blood", () => {
  it("offered to the bearer when it can pay X; resolves for X blood and one more counter", () => {
    const s = hand();
    const p = inPlay(s, "ds", 2);
    const e = new VtesEngine(s, testRegistry);
    const o = counterOpt(e)!;
    expect(o).toBeTruthy();
    runTrace(e, [[e.decision()!.seat, o]]);
    expect(currentStealth(s, lastActionId(s))).toBe(1);
    for (let i = 0; i < 40 && s.frames.some((f) => f.kind === "action"); i++) {
      const d = e.decision()!;
      runTrace(e, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    expect(p.counters).toBe(3);
    expect(find(s, "V1").blood).toBe(3); // 5 - X(2)
  });
  it("X is the counters NOW: with 1 counter it costs 1 blood", () => {
    const s = hand();
    const p = inPlay(s, "ds", 1);
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [[e.decision()!.seat, counterOpt(e)!]]);
    for (let i = 0; i < 40 && s.frames.some((f) => f.kind === "action"); i++) {
      const d = e.decision()!;
      runTrace(e, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    expect(p.counters).toBe(2);
    expect(find(s, "V1").blood).toBe(4);
  });
  it("negative: not offered when the Ishtarri has less blood than X (positive control: exactly X)", () => {
    const poor = hand();
    Object.assign(find(poor, "V1"), { blood: 2 });
    inPlay(poor, "ds", 3);
    expect(counterOpt(new VtesEngine(poor, testRegistry))).toBeUndefined();
    const exact = hand();
    Object.assign(find(exact, "V1"), { blood: 3 });
    inPlay(exact, "ds", 3);
    expect(counterOpt(new VtesEngine(exact, testRegistry))).toBeTruthy();
  });
  it("negative: offered to nobody but the bearer", () => {
    const s = hand();
    inPlay(s, "ds", 1);
    const e = new VtesEngine(s, testRegistry);
    expect(ids(e).some((x) => x.startsWith(`act:${DS}:ds:granted:W`) || x.startsWith(`act:${DS}:ds:granted:N`))).toBe(false);
  });
  it("two copies on one vampire each price and count their own counters", () => {
    const s = hand();
    const a = inPlay(s, "ds", 1);
    const b = inPlay(s, "ds2", 3);
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [[e.decision()!.seat, counterOpt(e, "ds2")!]]);
    for (let i = 0; i < 40 && s.frames.some((f) => f.kind === "action"); i++) {
      const d = e.decision()!;
      runTrace(e, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    expect(a.counters).toBe(1);
    expect(b.counters).toBe(4);
    expect(find(s, "V1").blood).toBe(2); // 5 - 3
  });
});
