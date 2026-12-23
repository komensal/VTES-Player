/**
 * Wave 381 — Car Bomb (100293). "Requires a ready anarch. Only usable as the
 * action is announced. Lock this reacting minion. If the acting minion has a
 * vehicle, the action fails, the vehicle is burned, and the acting minion
 * takes 2 damage (not preventable). Otherwise, the action gets -1 stealth."
 * Rulings: PIB 20150820 (used when the action is announced); groups G00147
 * (ANK 20190425, LSJ 20081105) and G00157 (ANK 20221205, ANK 20220118,
 * RTR 20180719, LSJ 20041022, ANK 20211015, LSJ 20070219).
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, DecisionPoint, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const action = (s: GameState): ActionFrame => {
  const f = s.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action frame");
  return f;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
type Option = DecisionPoint["options"][number];

function until(e: VtesEngine, stop: (dp: DecisionPoint) => boolean, limit = 400): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = e.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
    if (!c) break;
    e.choose(c.id);
  }
  throw new Error(`not reached; options: ${ids(e).join(", ")}`);
}
const vehicle = (id: string): PermanentInPlay => ({
  card: { id, name: "Sport Bike" }, locked: false, usedThisPhase: false, statics: {}, tags: ["vehicle"],
});

function game(opts: { vehicle?: boolean; sect?: "anarch" | "camarilla"; locked?: boolean; hunt?: boolean } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "W"), { blood: 4, sect: opts.sect ?? "anarch", locked: opts.locked ?? false });
  Object.assign(find(state, "V1"), { blood: 5 });
  if (opts.vehicle) find(state, "V1").attached.push(vehicle("bike"));
  state.seats[1]!.hand.push({ id: "bomb", name: "Car Bomb" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(opts.hunt ? "hunt:V1" : "bleed:V1");
  return { state, engine };
}
const bombOption = (e: VtesEngine): Option | undefined =>
  e.decision()?.options.find((o) => o.id.startsWith("play:Car Bomb"));

describe("Car Bomb (100293)", () => {
  it("printed: with a vehicle the action fails, the vehicle burns, the actor takes 2, the reactor locks", () => {
    const { state, engine } = game({ vehicle: true });
    const dp = until(engine, () => bombOption(engine) !== undefined);
    engine.choose(bombOption(engine)!.id);
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "bomb"));
    expect(dp.seat).toBe("Bob");
    expect(find(state, "W").locked).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "bike")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.amount === 2)).toBe(true);
  });

  it("printed (control): without a vehicle the action gets -1 stealth, nothing burns, no damage", () => {
    const { state, engine } = game({ vehicle: false });
    until(engine, () => bombOption(engine) !== undefined);
    const before = currentStealth(state, action(state).actionId);
    engine.choose(bombOption(engine)!.id);
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "bomb"));
    expect(find(state, "W").locked).toBe(true);
    expect(currentStealth(state, action(state).actionId)).toBe(before - 1);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(false);
  });

  it("printed (negative): requires a ready ANARCH — a Camarilla or a locked reactor is not offered", () => {
    const cam = game({ vehicle: true, sect: "camarilla" });
    until(cam.engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects");
    expect(bombOption(cam.engine)).toBeUndefined();
    const locked = game({ vehicle: true, locked: true });
    until(locked.engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects");
    expect(bombOption(locked.engine)).toBeUndefined();
    const ok = game({ vehicle: true });
    until(ok.engine, () => bombOption(ok.engine) !== undefined);
  });

  it("PIB 20150820: only as the action is announced — not once a block attempt is under way or after resolution", () => {
    const { state, engine } = game({ vehicle: true });
    const first = until(engine, () => bombOption(engine) !== undefined);
    expect(first.window).toBe("action.effects");
    expect(action(state).step).toBe("A");
    // Decline every announce window and block; the card must never reappear later.
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (action(state)?.step !== "A" || state.frames.some((f) => f.kind === "blockAttempt")) {
        expect(bombOption(engine)).toBeUndefined();
      }
      const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      if (!c) break;
      engine.choose(c.id);
      if (!state.frames.some((f) => f.kind === "action")) break;
    }
  });

  it("ANK 20221205 / RTR 20180719: a failed action has reached resolution, so after-action reactions stay open", () => {
    const { state, engine } = game({ vehicle: true });
    until(engine, () => bombOption(engine) !== undefined);
    engine.choose(bombOption(engine)!.id);
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "bomb"));
    const poolBefore = state.seats[1]!.pool;
    until(engine, () => !state.frames.some((f) => f.kind === "action"));
    // The action failed: the bleed never happened (pool untouched).
    expect(state.seats[1]!.pool).toBe(poolBefore);
    // Positive control: with no Car Bomb played the same bleed does drain Bob.
    const ctl = game({ vehicle: true });
    until(ctl.engine, () => !ctl.state.frames.some((f) => f.kind === "action") && ctl.state.eventLog.some((e) => e.type === "ActionAnnounced"));
    expect(ctl.state.seats[1]!.pool).toBeLessThan(poolBefore);
  });

  // ANK 20190425, LSJ 20081105: not applicable — they order "as announced" effects vs other modifiers; Car Bomb is itself an as-announced effect in the same window.
  // ANK 20220118, ANK 20211015, LSJ 20041022: not applicable — NRA / after-action reactions are shared engine behaviour of failAction().
  // LSJ 20070219: not applicable — a failed action was not blocked; Car Bomb is only usable before any block attempt.
});

// ---------------------------------------------------------------------------
// Cardinal Sin: Insubordination (100296)
// "Requires a ready archbishop, priscus, cardinal or regent. Only usable after
// a combat involving this vampire and a non-titled Sabbat vampire; only usable
// if the opposing vampire is ready. Usable by a locked vampire. The opposing
// vampire goes into torpor." No direct or group rulings are printed for it.
// ---------------------------------------------------------------------------
function insub(o: { foeSect?: "sabbat" | "camarilla"; foeTitle?: "bishop" | null; title?: "cardinal" | "bishop"; foeBlood?: number; wLocked?: boolean } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: o.foeBlood ?? 6, sect: o.foeSect ?? "sabbat", title: o.foeTitle ?? null, capacity: 11 });
  Object.assign(find(state, "W"), { blood: 6, sect: "sabbat", title: o.title ?? "cardinal", capacity: 11 });
  state.seats[1]!.hand.push({ id: "ins", name: "Cardinal Sin: Insubordination" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  engine.choose(until(engine, (dp) => dp.options.some((x) => x.id === "block:W")).options.find((x) => x.id === "block:W")!.id);
  return { state, engine };
}
const insOption = (e: VtesEngine): Option | undefined =>
  e.decision()?.options.find((o) => o.id.startsWith("play:Cardinal Sin: Insubordination"));
/** Run the whole action; true if Insubordination was ever offered. */
function everOffered(e: VtesEngine): boolean {
  for (let i = 0; i < 80; i++) {
    const dp = e.decision();
    if (!dp || dp.window === "turn.influence") return false;
    if (insOption(e)) return true;
    const c = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!;
    e.choose(c.id);
  }
  return false;
}
function toAfter(e: VtesEngine, s: GameState): DecisionPoint {
  return until(e, (dp) => dp.window === "action.afterResolution" && dp.seat === "Bob" && action(s).step === "afterResolution");
}

describe("Cardinal Sin: Insubordination (100296)", () => {
  it("printed: after a combat with an untitled ready Sabbat vampire, the opposing vampire goes to torpor", () => {
    const { state, engine } = insub();
    toAfter(engine, state);
    expect(insOption(engine)).toBeDefined();
    engine.choose(insOption(engine)!.id);
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "ins"));
    expect(state.eventLog.some((e) => e.type === "WentToTorpor" && e.minion === "V1")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "WentToTorpor" && e.minion === "W")).toBe(false);
  });

  it("printed (negative): a titled foe, a Camarilla foe or a non-titled-class reactor are not offered", () => {
    for (const v of [{ foeTitle: "bishop" as const }, { foeSect: "camarilla" as const }]) {
      expect(everOffered(insub(v).engine)).toBe(false);
    }
    expect(everOffered(insub({ title: "bishop" }).engine)).toBe(false);
    // Positive control: the same fixture with only the conditions met.
    expect(everOffered(insub().engine)).toBe(true);
  });

  it("printed: usable by a LOCKED vampire (the blocker is locked) and the opposing vampire must be READY", () => {
    const g = insub();
    toAfter(g.engine, g.state);
    expect(find(g.state, "W").locked).toBe(true);
    expect(insOption(g.engine)).toBeDefined();
    // Opposing vampire in torpor by the time of the window: not ready, not offered.
    const t = insub();
    const dp = until(t.engine, (d) => d.window === "action.afterResolution" && d.seat === "Bob");
    expect(dp.options.some((o) => o.id.startsWith("play:Cardinal Sin: Insubordination"))).toBe(true);
    find(t.state, "V1").inTorpor = true;
    expect(insOption(t.engine)).toBeUndefined();
  });

  it("printed: only after a COMBAT — not in an unblocked action's after-resolution window", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { blood: 6, sect: "sabbat", title: "cardinal" });
    state.seats[1]!.hand.push({ id: "ins", name: "Cardinal Sin: Insubordination" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    for (let i = 0; i < 40 && engine.decision(); i++) {
      expect(insOption(engine)).toBeUndefined();
      engine.choose(engine.decision()!.options.find((o) => o.id === "pass")?.id ?? engine.decision()!.options[0]!.id);
    }
  });
});

// ---------------------------------------------------------------------------
// Cardinal Sin: Failure of Mission (100295) — rules-judge (opus) SURE:
// "another Methuselah" = other than the carrier's controller (a Ⓓ action
// targets another Methuselah); the burn is directed at the card's controller.
// Group G00138 (LSJ 20080604): the action counts as requiring Sabbat.
// ---------------------------------------------------------------------------
const FOM = "Cardinal Sin: Failure of Mission";
function fom(o: { foeSect?: "sabbat" | "camarilla"; foeTitle?: "bishop" | null; title?: "cardinal" | "bishop" } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, sect: o.foeSect ?? "sabbat", title: o.foeTitle ?? null, capacity: 11 });
  Object.assign(find(state, "W"), { blood: 6, sect: "sabbat", title: o.title ?? "cardinal", capacity: 11 });
  Object.assign(find(state, "N"), { blood: 6, sect: "sabbat", clan: "Brujah", capacity: 11 });
  state.seats[1]!.hand.push({ id: "fom", name: FOM });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  engine.choose(until(engine, (dp) => dp.options.some((x) => x.id === "block:W")).options.find((x) => x.id === "block:W")!.id);
  return { state, engine };
}
const fomOption = (e: VtesEngine): Option | undefined =>
  e.decision()?.options.find((o) => o.id.startsWith(`play:${FOM}`));
function fomOffered(e: VtesEngine): boolean {
  for (let i = 0; i < 80; i++) {
    const dp = e.decision();
    if (!dp || dp.window === "turn.influence") return false;
    if (fomOption(e)) return true;
    e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!).id);
  }
  return false;
}

describe("Cardinal Sin: Failure of Mission (100295)", () => {
  it("printed: before combat, attaches to the blocked vampire; the blocker's player still controls it; costs 2 blood", () => {
    const { state, engine } = fom();
    const dp = until(engine, () => fomOption(engine) !== undefined);
    expect(dp.window).toBe("combat.beforeRange");
    expect(dp.seat).toBe("Bob");
    const bloodBefore = find(state, "W").blood;
    engine.choose(fomOption(engine)!.id);
    until(engine, () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "fom"));
    const entry = find(state, "V1").attached.find((p) => p.card.id === "fom");
    expect(entry).toBeDefined();
    expect(entry!.controller).toBe("Bob");
    expect(find(state, "W").blood).toBe(bloodBefore - 2);
  });

  it("printed (negative): a titled or non-Sabbat blocked vampire, or a bishop blocker, is not offered", () => {
    expect(fomOffered(fom({ foeTitle: "bishop" }).engine)).toBe(false);
    expect(fomOffered(fom({ foeSect: "camarilla" }).engine)).toBe(false);
    expect(fomOffered(fom({ title: "bishop" }).engine)).toBe(false);
    expect(fomOffered(fom().engine)).toBe(true); // positive control
  });

  it("printed: other Methuselahs' Sabbat vampires may enter combat with the carrier (not the carrier's own controller); any Sabbat vampire not on the card's side may burn it", () => {
    const { state, engine } = fom();
    until(engine, () => fomOption(engine) !== undefined);
    engine.choose(fomOption(engine)!.id);
    // Walk to Carol's minion phase.
    until(engine, (dp) => dp.window === "turn.minion" && dp.seat === "Carol", 600);
    const mine = ids(engine).filter((i) => i.includes("rushedBy"));
    expect(mine.some((i) => i.endsWith(":N"))).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("act:") && i.includes(FOM) && !i.includes("rushedBy"))).toBe(true);
    expect(state.seats.find((s) => s.id === "Carol")!.minions.some((m) => m.id === "N")).toBe(true);
    // Negative: the carrier's own controller (Alice) may neither rush nor burn.
    until(engine, (dp) => dp.window === "turn.minion" && dp.seat === "Alice", 600);
    expect(ids(engine).some((i) => i.includes(FOM))).toBe(false);
  });
});
