/**
 * The reacting planner (openspec siec-wartosci-v2, V3; tasks 6.1 to 6.4; docs/value-network-design.md §11).
 *
 * The model is the committed fixture (random weights): these tests are about what a world may contain, who
 * may play a card in a simulation, which worlds the candidates share, and what the planner may know.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FACE_DOWN, redactFor, viewFor } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { GameState, SeatId } from "../../../src/engine/state.ts";
import { turnOfState } from "../../../src/ai/intent-tactician.ts";
import { preyOf } from "../../../src/ai/seats.ts";
import { disciplinePrior, faceUpOf, referenceDecks, sampleWorld } from "../../../src/ai/value/belief.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { DEFAULT_HALVING, planTurn, worldSeed, worldTacticianSeed, type SimTrace } from "../../../src/ai/value/planner.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { hashSeed } from "../../../src/ai/value/rng.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const model = (): ValueModel => ValueModel.parse(JSON.parse(readFileSync(path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json"), "utf-8")), registryCardList());

/** The live state at the first decision of a seat's turn `from` or later where `where` holds (the engine holds it). */
function liveTurnStart(seed: number, from: number, openDecklists = false, where: (s: GameState, seat: SeatId) => boolean = () => true): { engine: VtesEngine; seat: SeatId } {
  const engine = new VtesEngine(table(seed, { maxTurns: 60, openDecklists }), registry);
  const players = agentsFor(seed);
  let last = 0;
  for (let i = 0; i < 20000; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const t = turnOfState(engine.state);
    if (t && t.turn >= from && t.turn > last && t.seat === dp.seat) {
      last = t.turn;
      if (where(engine.state, dp.seat)) return { engine, seat: dp.seat };
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
  }
  throw new Error("no turn start found");
}

const tally = (names: readonly string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const n of names) m.set(n, (m.get(n) ?? 0) + 1);
  return m;
};

/**
 * The same live state with every other seat's HIDDEN cards (from `viewer`'s side) shuffled among themselves:
 * face-down hand cards and the library swap names, ids stay where they are. Consistent with every deck list.
 */
function shuffleHidden(live: GameState, viewer: SeatId, salt: number): GameState {
  const out = structuredClone(live);
  const masked = redactFor(live, viewer);
  for (const s of out.seats) {
    if (s.id === viewer) continue;
    const ms = masked.seats.find((x) => x.id === s.id)!;
    const slots: Array<{ zone: "hand" | "library"; i: number }> = [];
    s.hand.forEach((_, i) => {
      if (ms.hand[i]!.name === FACE_DOWN) slots.push({ zone: "hand", i });
    });
    s.library.forEach((_, i) => slots.push({ zone: "library", i }));
    const names = slots.map(({ zone, i }) => s[zone][i]!.name);
    // A fixed rotation plus a reversal: a different arrangement, the same multiset.
    const k = (salt % Math.max(1, names.length)) + 1;
    const moved = [...names.slice(k), ...names.slice(0, k)].reverse();
    slots.forEach(({ zone, i }, j) => (s[zone][i] = { ...s[zone][i]!, name: moved[j]! }));
  }
  return out;
}

describe("the belief: worlds built from the masked state only (task 6.1)", () => {
  it("with open deck lists: names only face-down cards, from the list less what is face up, never above its copies", () => {
    const { engine, seat } = liveTurnStart(9, 6, true);
    const masked = redactFor(engine.state, seat);
    const { state: world, sources } = sampleWorld(masked, seat, 41);
    let named = 0;
    for (const s of world.seats) {
      if (s.id === seat || s.ousted) continue;
      expect(sources[s.id]).toBe("list");
      const ms = masked.seats.find((x) => x.id === s.id)!;
      // A card the planning seat was shown keeps its name.
      s.hand.forEach((c, i) => {
        if (ms.hand[i]!.name !== FACE_DOWN) expect(c.name).toBe(ms.hand[i]!.name);
      });
      const guessed = [...s.hand.filter((c, i) => ms.hand[i]!.name === FACE_DOWN), ...s.library].map((c) => c.name).filter((n) => n !== FACE_DOWN);
      named += guessed.length;
      const faceUp = faceUpOf(masked, s.id).library;
      const list = tally(ms.deckList!.library);
      for (const [name, n] of tally(guessed)) expect(n + (faceUp.get(name) ?? 0), `${s.id} ${name}`).toBeLessThanOrEqual(list.get(name) ?? 0);
      // Every slot is filled when the list has enough cards left.
      const left = [...list].reduce((a, [name, n]) => a + Math.max(0, n - (faceUp.get(name) ?? 0)), 0);
      expect(guessed.length).toBe(Math.min(left, s.library.length + ms.hand.filter((c) => c.name === FACE_DOWN).length));
    }
    expect(named).toBeGreaterThan(100);
    // The planning seat's own library is its known composition, in some order.
    const own = world.seats.find((s) => s.id === seat)!;
    const ownPiles = (masked.seats.find((s) => s.id === seat) as unknown as { ownPiles: { library: string[] } }).ownPiles.library;
    expect(own.library.map((c) => c.name).sort()).toEqual([...ownPiles].sort());
  }, 60_000);

  it("is seeded: the same seed gives the same world, another seed another one, and the masked state is untouched", () => {
    const { engine, seat } = liveTurnStart(9, 6, true);
    const masked = redactFor(engine.state, seat);
    const before = JSON.stringify(masked);
    const a = sampleWorld(masked, seat, 41).state;
    const b = sampleWorld(masked, seat, 41).state;
    const c = sampleWorld(masked, seat, 42).state;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
    expect(JSON.stringify(masked)).toBe(before);
    expect(a).not.toBe(masked);
    expect(a.frames).not.toBe(masked.frames);
    // The copy is simCopy (shared old log entries, own arrays): pushing to the world's logs leaves the masked ones alone.
    const logLen = masked.eventLog.length;
    a.eventLog.push({ type: "ProbeEvent" } as never);
    a.seats[0]!.pool -= 1;
    expect(masked.eventLog.length).toBe(logLen);
    expect(JSON.stringify(masked)).toBe(before);
  }, 60_000);

  it("reads nothing but the masked state: live states that differ only in hidden cards give the same world", () => {
    for (const open of [false, true]) {
      const { engine, seat } = liveTurnStart(13, 7, open);
      const other = shuffleHidden(engine.state, seat, 5);
      // Sanity: the live states really differ, their projections do not.
      expect(JSON.stringify(other)).not.toBe(JSON.stringify(engine.state));
      expect(JSON.stringify(redactFor(other, seat))).toBe(JSON.stringify(redactFor(engine.state, seat)));
      const a = sampleWorld(redactFor(engine.state, seat), seat, 3).state;
      const b = sampleWorld(redactFor(other, seat), seat, 3).state;
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    }
  }, 60_000);

  it("without deck lists: draws from a public reference list that overlaps what the seat has shown", () => {
    const { engine, seat } = liveTurnStart(9, 8, false);
    const masked = redactFor(engine.state, seat);
    // Negative space: no other seat's list is in the masked state, and no playtest deck is a reference list.
    for (const s of masked.seats) if (s.id !== seat) expect(s.deckList).toBeUndefined();
    expect(referenceDecks().length).toBeGreaterThan(20);
    for (const d of referenceDecks()) expect(d.key.toLowerCase()).not.toContain("playtest");
    const { state: world, sources } = sampleWorld(masked, seat, 7);
    let refs = 0;
    for (const s of world.seats) {
      if (s.id === seat || s.ousted) continue;
      const src = sources[s.id]!;
      if (!src.startsWith("ref:")) continue;
      refs++;
      const ref = referenceDecks().find((d) => `ref:${d.key}` === src)!;
      const faceUp = faceUpOf(masked, s.id);
      // The list drawn overlaps what is face up…
      const overlap = [...faceUp.library].reduce((a, [n, k]) => a + Math.min(k, ref.library.get(n) ?? 0), 0) + faceUp.crypt.filter((n) => ref.crypt.has(n)).length;
      expect(overlap).toBeGreaterThan(0);
      // …and every guessed card comes from it.
      const ms = masked.seats.find((x) => x.id === s.id)!;
      const guessed = [...s.hand.filter((_, i) => ms.hand[i]!.name === FACE_DOWN), ...s.library].map((c) => c.name).filter((n) => n !== FACE_DOWN);
      expect(guessed.length).toBeGreaterThan(10);
      for (const n of guessed) expect(ref.library.has(n), n).toBe(true);
    }
    expect(refs).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("with nothing face up that any list contains: reaction and combat cards for the seat's own disciplines", () => {
    const { engine, seat } = liveTurnStart(9, 8, false);
    const live = structuredClone(engine.state);
    const prey = preyOf(live, seat)!;
    const s = live.seats.find((x) => x.id === prey)!;
    // Vampires no reference list holds, with Dominate only; nothing of its library face up anywhere.
    s.minions = s.minions.filter((m) => m.kind === "vampire").map((m, i) => ({ ...m, name: `Nobody ${i}`, disciplines: { dom: "basic" } }));
    s.permanents = [];
    s.ashHeap = [];
    for (const m of s.minions) m.attached = [];
    for (const o of live.seats) {
      o.ashHeap = (o.ashHeap ?? []).filter((c) => !c.id.startsWith(`${prey}-`));
      for (const m of o.minions) m.attached = m.attached.filter((p) => !p.card.id.startsWith(`${prey}-`));
    }
    const masked = redactFor(live, seat);
    const { state: world, sources } = sampleWorld(masked, seat, 7);
    expect(sources[prey]).toBe("prior");
    const prior = new Map(disciplinePrior().map((p) => [p.name, p]));
    const w = world.seats.find((x) => x.id === prey)!;
    const guessed = [...w.hand, ...w.library].map((c) => c.name).filter((n) => n !== FACE_DOWN);
    expect(guessed.length).toBe(w.hand.length + w.library.length);
    for (const n of guessed) expect(prior.get(n)?.disciplines, n).toContain("dom");
    // Negative control: Dominate is not every card's discipline in the prior, so the filter is doing the work.
    expect(disciplinePrior().some((p) => !p.disciplines.includes("dom"))).toBe(true);
  }, 60_000);
});

/** The masked state at `seat`'s turn start, with its prey holding an unlocked Dominate vampire and a published list of bounces. */
function bounceFixture(): { masked: GameState; seat: SeatId; prey: SeatId } {
  const vampires = (s: GameState, id: SeatId | null): number => s.seats.find((x) => x.id === id)?.minions.filter((m) => m.kind === "vampire").length ?? 0;
  const { engine, seat } = liveTurnStart(9, 6, true, (s, seat) => vampires(s, seat) > 0 && vampires(s, preyOf(s, seat)) > 0);
  const live = structuredClone(engine.state);
  const prey = preyOf(live, seat)!;
  const p = live.seats.find((x) => x.id === prey)!;
  // What the table can see: the prey's vampires have Dominate and are unlocked; its published list is bounces.
  for (const m of p.minions) if (m.kind === "vampire") Object.assign(m, { locked: false, disciplines: { ...m.disciplines, dom: "superior" }, blood: Math.max(m.blood, 3) });
  p.deckList = { ...p.deckList!, library: Array.from({ length: 60 }, () => "Deflection") };
  // What it cannot: its hand and library are the same bounces (consistent with the list).
  p.hand = p.hand.map((c) => ({ ...c, name: "Deflection" }));
  p.library = p.library.map((c) => ({ ...c, name: "Deflection" }));
  for (const m of live.seats.find((x) => x.id === seat)!.minions) m.locked = false;
  return { masked: redactFor(live, seat), seat, prey };
}

describe("reacting opponents (task 6.2)", () => {
  const m = model();

  it("POSITIVE CONTROL: against a prey with Dominate and a list of bounces, the reactive opponent plays a card; the passive one never does", () => {
    const { masked, seat } = bounceFixture();
    const reactive = planTurn(masked, seat, { registry, model: m, seed: 5, now: () => 0, opponents: "reactive" });
    const passive = planTurn(masked, seat, { registry, model: m, seed: 5, now: () => 0, opponents: "passive" });
    expect(reactive.ok && passive.ok).toBe(true);
    if (!reactive.ok || !passive.ok) return;
    expect(reactive.opponentCards).toBeGreaterThan(0);
    expect(reactive.comment).toContain("opponent-cards=");
    expect(passive.opponentCards).toBe(0);
  }, 180_000);
});

describe("common worlds and successive halving (task 6.3)", () => {
  const m = model();

  it("world k has the same seeds for every candidate, and they depend on (seed, k) only", () => {
    const { engine, seat } = liveTurnStart(5, 6);
    const masked = redactFor(engine.state, seat);
    const seen: SimTrace[] = [];
    const r = planTurn(masked, seat, { registry, model: m, seed: 7, now: () => 0, trace: (e) => seen.push(e) });
    expect(r.ok).toBe(true);
    expect(new Set(seen.map((e) => e.candidate)).size).toBeGreaterThan(3);
    for (const e of seen) {
      expect(e.worldSeed).toBe(worldSeed(7, e.world));
      expect(e.tacticianSeed).toBe(worldTacticianSeed(7, e.world));
    }
    expect(worldSeed(7, 0)).toBe(hashSeed(7, 0x11b, 0));
    expect(worldSeed(7, 1)).not.toBe(worldSeed(7, 0));
    // Negative control: the passive planner keeps the old per-candidate tactician seeds.
    const old: SimTrace[] = [];
    planTurn(masked, seat, { registry, model: m, seed: 7, now: () => 0, opponents: "passive", trace: (e) => old.push(e) });
    const byWorld = new Map<number, Set<number>>();
    for (const e of old) byWorld.set(e.world, (byWorld.get(e.world) ?? new Set()).add(e.tacticianSeed));
    expect(byWorld.get(0)!.size).toBeGreaterThan(1);
    for (const e of old) expect(e.tacticianSeed).toBe(hashSeed(7, 0x7ac, e.candidate, e.world));
  }, 180_000);

  it("plays every candidate on the first K1 worlds, and only the empty intent and the best M beyond them", () => {
    const { engine, seat } = liveTurnStart(5, 6);
    const masked = redactFor(engine.state, seat);
    const seen: SimTrace[] = [];
    const r = planTurn(masked, seat, { registry, model: m, seed: 7, now: () => 0, workBudget: 6000, trace: (e) => seen.push(e) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { k1, k2, keep } = DEFAULT_HALVING;
    expect(r.rated).toBe(r.generated);
    for (let c = 0; c < r.generated; c++) for (let k = 0; k < k1; k++) expect(seen.some((e) => e.candidate === c && e.world === k)).toBe(true);
    const late = new Set(seen.filter((e) => e.world >= k1).map((e) => e.candidate));
    expect(late.has(0)).toBe(true);
    expect(late.size).toBe(Math.min(keep, r.generated - 1) + 1);
    expect(Math.max(...seen.map((e) => e.world))).toBe(k2 - 1);
    expect(r.worlds).toBe(k2);
    // The survivors are the best of stage 1 (by their first-K1 estimates, which the trace order fixes).
    const survivors = r.candidates.filter((c) => c.survivor).map((c) => c.label);
    expect(survivors).toContain("empty");
    expect(survivors.length).toBe(late.size);
    // The chosen plan is a survivor, and the best of them on the shared worlds.
    const chosen = r.candidates.find((c) => c.label === r.chosen)!;
    expect(chosen.survivor).toBe(true);
    for (const c of r.candidates) if (c.survivor && c.value !== null) expect(c.value).toBeLessThanOrEqual(chosen.value!);
  }, 240_000);

  it("is deterministic for the same state, seed and model, and stays within the budget plus one simulation", () => {
    const { engine, seat } = liveTurnStart(5, 7);
    const masked = redactFor(engine.state, seat);
    const a = planTurn(masked, seat, { registry, model: m, seed: 3, now: () => 0 });
    const b = planTurn(masked, seat, { registry, model: m, seed: 3, now: () => 0 });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(b.comment).toBe(a.comment);
    expect(b.candidates).toEqual(a.candidates);
    expect(a.work).toBeLessThan(2000 + 500);
  }, 180_000);
});

describe("what the reacting planner may know (D12 negative space)", () => {
  const m = model();
  for (const open of [false, true]) {
    it(`adopts the same plan when the other seats' hidden cards are rearranged (open deck lists ${open ? "on" : "off"})`, () => {
      let sensitive = 0;
      let reacted = 0;
      // Later turns, where the simulated opponents do play cards from their guessed hands.
      for (const [seed, from] of [
        [5, 12],
        [13, 12],
      ] as const) {
        const { engine, seat } = liveTurnStart(seed, from, open);
        const other = shuffleHidden(engine.state, seat, seed);
        expect(JSON.stringify(other)).not.toBe(JSON.stringify(engine.state));
        const a = planTurn(redactFor(engine.state, seat), seat, { registry, model: m, seed: 3, now: () => 0 });
        const b = planTurn(redactFor(other, seat), seat, { registry, model: m, seed: 3, now: () => 0 });
        expect(a.ok && b.ok).toBe(true);
        if (!a.ok || !b.ok) return;
        expect(b.comment).toBe(a.comment);
        expect(b.intent).toEqual(a.intent);
        if (a.opponentCards > 0) reacted++;
        // POSITIVE CONTROL: handed the live state, where those hidden cards can be read, the plan does change —
        // so equal plans above mean the planner did not read them, not that they could not matter.
        const peek = planTurn(structuredClone(engine.state), seat, { registry, model: m, seed: 3, now: () => 0 });
        if (peek.ok && peek.comment !== a.comment) sensitive++;
      }
      expect(reacted, "positions where the simulated opponents played cards").toBeGreaterThan(0);
      expect(sensitive, "positions where reading the hidden cards changes the plan").toBeGreaterThan(0);
    }, 240_000);
  }
});
