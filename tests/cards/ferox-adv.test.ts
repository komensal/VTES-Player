/**
 * Ferox, The Rock Lord (G2 ADV): "Minions opposing Ferox in combat cannot
 * play cards that require Necromancy [nec] or Blood Sorcery [tha]. He
 * cannot commit diablerie. Flight [FLIGHT]. [MERGED] Ferox gets +1
 * intercept when attempting to block directed actions."
 * docs/ash-heap-abilities-design.md §3
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, canCommitDiablerie, currentIntercept } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const FEROX = "Ferox, The Rock Lord (G2 ADV)";
const handlers = buildHandlerRegistry();

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function asVampire(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  m.name = cryptName;
  m.attached.push({
    card: { id: m.id, name: cryptName }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
  return m;
}

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

/** Alice's V1 bleeds, Bob's W blocks; W holds `bob` and has nec, tha, pot. */
function combat(bob: string[], feroxIsActor: boolean): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 7, blood: 6 });
  Object.assign(find(state, "W"), { capacity: 7, blood: 6, locked: false,
    disciplines: { nec: "superior", tha: "superior", pot: "superior" } });
  if (feroxIsActor) asVampire(find(state, "V1"), FEROX);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  return t;
}

/** Every card name Bob is offered to play during the combat. */
function bobOffers(t: T): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
    const dp = t.engine.decision()!;
    if (dp.seat === "Bob") for (const o of dp.options) if (o.id.startsWith("play:")) seen.add(o.id.split(":")[1]!);
    passive(t);
  }
  return seen;
}

describe("Ferox, The Rock Lord (G2 ADV)", () => {
  const HAND = ["Theft of Vitae", "Dead Hand", "Thrown Gate"];

  it("the minion opposing him cannot play [nec] or [tha] cards in combat", () => {
    const offers = bobOffers(combat(HAND, true));
    expect(offers.has("Theft of Vitae")).toBe(false);
    expect(offers.has("Dead Hand")).toBe(false);
    // A card requiring another Discipline is still playable.
    expect(offers.has("Thrown Gate")).toBe(true);
  });

  it("control: against an ordinary vampire the same cards are offered", () => {
    const offers = bobOffers(combat(HAND, false));
    expect(offers.has("Theft of Vitae")).toBe(true);
    expect(offers.has("Dead Hand")).toBe(true);
    expect(offers.has("Thrown Gate")).toBe(true);
  });

  it("cannot commit diablerie", () => {
    const state = threeSeatGame();
    const v = asVampire(find(state, "V1"), FEROX);
    expect(canCommitDiablerie(state, v)).toBe(false);
    const control = threeSeatGame();
    expect(canCommitDiablerie(control, find(control, "V1"))).toBe(true);
  });

  function interceptAsBlocker(merged: boolean, action: string): number {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    const w = find(state, "W");
    Object.assign(w, { locked: false });
    asVampire(w, FEROX);
    if (merged) w.merged = true;
    const engine = new VtesEngine(state, testRegistry);
    const t = { state, engine };
    runTrace(engine, [["Alice", action]]);
    for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
    const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
    if (!ev || ev.type !== "ActionAnnounced") throw new Error("no action announced");
    return currentIntercept(state, ev.actionId, "W");
  }

  it("[MERGED] +1 intercept when blocking a directed action, only while merged", () => {
    expect(interceptAsBlocker(true, "bleed:V1")).toBe(interceptAsBlocker(false, "bleed:V1") + 1);
  });

  it("[MERGED] no bonus against an undirected action", () => {
    expect(interceptAsBlocker(true, "hunt:V1")).toBe(interceptAsBlocker(false, "hunt:V1"));
  });
});
