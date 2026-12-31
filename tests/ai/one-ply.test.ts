/**
 * The one-ply comparison and the detectors built on it
 * (src/ai/one-ply.ts, src/ai/blunder-observer.ts, task 2.4 of boty-2-liga):
 * `card-without-effect` (blunder), `permanent-never-used` (suspicious) and
 * the list of cards that resolve with no effect event.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle needs the transport's side loaded
// before it (see observe.test.ts).
import "../../src/ui/history.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import type { GameEvent } from "../../src/engine/index.ts";
import { redactFor, viewFor } from "../../src/engine/agent.ts";
import type { LegalOption } from "../../src/engine/options.ts";
import { BlunderObserver } from "../../src/ai/blunder-observer.ts";
import { comparePlayWithPass } from "../../src/ai/one-ply.ts";
import type { DecisionRecord } from "../../src/ai/observe.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { pointlessCardRegistry } from "./pointless-card.ts";
import { buildGame, type DeckDef } from "../../src/ui/decks.ts";

// Forced Vigilance without its printed condition: see pointless-card.ts.
const registry = pointlessCardRegistry();
const cfg = JSON.parse(
  readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8"),
) as { decks: DeckDef[] };

/**
 * A real position, found by search: in this game the heuristic bots reach a
 * decision where Bob plays Forced Vigilance with a vampire that is already
 * unlocked, so the card can change nothing. `toDecision(n)` replays the
 * bots' first `n` commands and stops at the decision they answer next.
 */
function gameAt(seed: number, n: number): { engine: VtesEngine; agents: Record<string, HeuristicAgent> } {
  const engine = new VtesEngine(buildGame({ decks: cfg.decks, seed, maxTurns: 40 }), registry);
  const agents: Record<string, HeuristicAgent> = {};
  cfg.decks.forEach((d, i) => {
    // The fixture positions were recorded before rushes were priced (docs/ai-rush-design.md); a bot that
    // rushes plays a different game, so the replay keeps the policy it was recorded with. Still real games.
    agents[d.seat] = new HeuristicAgent({ seed: i + 1, weights: { rush: 0 } });
  });
  for (let i = 0; i < n; i++) {
    const dp = engine.decision()!;
    engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
  }
  return { engine, agents };
}

function recordOf(engine: VtesEngine, chosen: string, index: number): DecisionRecord {
  const dp = engine.decision()!;
  return {
    context: { seed: 3, setup: null },
    seat: dp.seat,
    decisionSeq: dp.seq,
    commandIndex: index,
    eventIndex: engine.state.eventLog.length,
    dp,
    options: dp.options,
    chosen,
    // Both share live objects with the game, so a record kept past the next
    // choice must hold copies (the runner hands them over before it chooses).
    view: structuredClone(viewFor(engine.state, dp.seat)),
    masked: structuredClone(redactFor(engine.state, dp.seat)),
    commands: engine.state.commandLog,
    fallback: false,
  };
}

/** The decision, the option the bots choose, and the events it causes. */
function stepAt(seed: number, n: number): { rec: DecisionRecord; events: GameEvent[]; engine: VtesEngine } {
  const { engine, agents } = gameAt(seed, n);
  const dp = engine.decision()!;
  const id = agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat));
  const rec = recordOf(engine, id, n);
  const from = engine.state.eventLog.length;
  engine.choose(id);
  // Let the card finish: every seat passes until it has been resolved.
  for (let i = 0; i < 12 && !engine.state.eventLog.slice(from).some((e) => e.type === "CardToAshHeap"); i++) {
    const d = engine.decision();
    if (!d) break;
    engine.choose(d.options.find((o) => o.kind === "pass")!.id);
  }
  return { rec, events: engine.state.eventLog.slice(from), engine };
}

// Seed 3 at 293: Bob plays Forced Vigilance with an unlocked vampire.
const FIXTURE = { seed: 3, at: 293 };

describe("comparePlayWithPass on real positions", () => {
  it("calls Forced Vigilance on an already unlocked vampire no different from passing", () => {
    const { rec } = stepAt(FIXTURE.seed, FIXTURE.at);
    const played = rec.options.find((o) => o.id === rec.chosen)!;
    // The fixture is what it claims to be; if the bots change, re-pick it.
    expect(played.kind === "playCard" && played.name).toBe("Forced Vigilance");
    const r = comparePlayWithPass(rec.masked, rec.dp, played as Extract<LegalOption, { kind: "playCard" }>, registry);
    expect(r).toEqual({ same: true, diff: [] });
  });

  it("calls a card that leaves a trace on the action in flight a difference (negative control)", () => {
    // Seed 4, 653 (747 before the 2026-12-31 rules fixes): Alice plays Seduction (a vampire cannot block this action) in
    // an action where nobody would have blocked anyway. The far horizon sees
    // nothing, the near one sees the restriction, so it is NOT the same.
    const { rec } = stepAt(4, 653);
    const played = rec.options.find((o) => o.id === rec.chosen)!;
    expect(played.kind === "playCard" && played.name).toBe("Seduction");
    const r = comparePlayWithPass(rec.masked, rec.dp, played as Extract<LegalOption, { kind: "playCard" }>, registry);
    expect(r.same).toBe(false);
    expect(r.diff.join(" ")).toContain("cannotBlock");
  });

  it("reports unknown, not same, when there is no pass to compare with", () => {
    const { rec } = stepAt(FIXTURE.seed, FIXTURE.at);
    const played = rec.options.find((o) => o.id === rec.chosen) as Extract<LegalOption, { kind: "playCard" }>;
    const noPass = { ...rec.dp, options: rec.dp.options.filter((o) => o.kind !== "pass") };
    expect(comparePlayWithPass(rec.masked, noPass, played, registry).same).toBeNull();
  });
});

describe("card-without-effect", () => {
  const observe = (answer?: (rec: DecisionRecord) => DecisionRecord | null): BlunderObserver => {
    const { rec, events, engine } = stepAt(FIXTURE.seed, FIXTURE.at);
    const obs = new BlunderObserver({ registry });
    obs.decision(rec);
    const other = answer?.(rec);
    if (other) obs.decision(other);
    obs.outcome({ decision: rec, events, state: engine.state });
    obs.end({ seed: 3, setup: null }, engine.state);
    return obs;
  };

  it("flags a card that resolved and made no difference, as a blunder", () => {
    const obs = observe();
    const hits = obs.hits.filter((h) => h.kind === "card-without-effect");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.severity).toBe("blunder");
    expect(hits[0]!.message).toContain("Forced Vigilance");
    expect(obs.blunders).toContain(hits[0]);
  });

  it("does not flag it when another seat answered it with something other than a pass", () => {
    const obs = observe((rec) => {
      const reply: LegalOption = { id: "play:Deflection", kind: "pass", label: "x" };
      const answer = { ...reply, kind: "useAbility", source: "s", params: {} } as LegalOption;
      const seat = rec.masked.seats.find((s) => s.id !== rec.seat)!.id;
      return { ...rec, seat, commandIndex: rec.commandIndex + 1, options: [answer, { id: "pass", kind: "pass", label: "Pass" }], chosen: answer.id };
    });
    expect(obs.hits.filter((h) => h.kind === "card-without-effect")).toEqual([]);
  });

  it("does not flag it when the other seat only passed", () => {
    const obs = observe((rec) => {
      const seat = rec.masked.seats.find((s) => s.id !== rec.seat)!.id;
      const passOnly: LegalOption = { id: "pass", kind: "pass", label: "Pass" };
      return { ...rec, seat, commandIndex: rec.commandIndex + 1, options: [passOnly, passOnly], chosen: "pass" };
    });
    expect(obs.hits.filter((h) => h.kind === "card-without-effect")).toHaveLength(1);
  });

  it("does not flag a card the engine canceled", () => {
    const { rec, events, engine } = stepAt(FIXTURE.seed, FIXTURE.at);
    const canceled: GameEvent[] = [
      ...events.filter((e) => e.type !== "CardResolved" && e.type !== "MinionUnlocked"),
      { type: "CardCanceled", cardId: (events[0] as { cardId: string }).cardId, name: "Forced Vigilance" } as GameEvent,
    ];
    const obs = new BlunderObserver({ registry });
    obs.decision(rec);
    obs.outcome({ decision: rec, events: canceled, state: engine.state });
    obs.end({ seed: 3, setup: null }, engine.state);
    expect(obs.hits.filter((h) => h.kind === "card-without-effect")).toEqual([]);
  });

  it("does not flag a card that draws, and does not list it as a defect", () => {
    const { rec, events, engine } = stepAt(FIXTURE.seed, FIXTURE.at);
    const played = events[0] as Extract<GameEvent, { type: "CardPlayed" }>;
    const extraDraw = { type: "CardDrawn", seat: rec.seat, cardId: "extra" } as GameEvent;
    const idx = events.findIndex((e) => e.type === "CardResolved");
    const drawing = [...events.slice(0, idx), extraDraw, ...events.slice(idx)].filter((e) => e.type !== "MinionUnlocked");
    const obs = new BlunderObserver({ registry });
    obs.decision(rec);
    obs.outcome({ decision: rec, events: drawing, state: engine.state });
    obs.end({ seed: 3, setup: null }, engine.state);
    expect(played.type).toBe("CardPlayed");
    expect(obs.defects).toEqual([]);
  });
});

describe("the list of cards that resolve with no effect event", () => {
  it("lists a card whose whole life was bookkeeping, with where it happened", () => {
    const { rec, events, engine } = stepAt(FIXTURE.seed, FIXTURE.at);
    // The real life has an effect event (MinionUnlocked): not a defect.
    const real = new BlunderObserver({ registry });
    real.decision(rec);
    real.outcome({ decision: rec, events, state: engine.state });
    real.end({ seed: 3, setup: null }, engine.state);
    expect(real.defects).toEqual([]);

    // Take that one event out and the same life has none: it is listed.
    const bare = events.filter((e) => e.type !== "MinionUnlocked");
    const obs = new BlunderObserver({ registry });
    obs.decision(rec);
    obs.outcome({ decision: rec, events: bare, state: engine.state });
    obs.end({ seed: 3, setup: null }, engine.state);
    expect(obs.defects).toHaveLength(1);
    expect(obs.defects[0]).toMatchObject({ name: "Forced Vigilance", seat: rec.seat });
    expect(obs.defects[0]!.position.commandIndex).toBe(FIXTURE.at);
  });
});

describe("permanent-never-used", () => {
  /** A seat that is offered the same permanent's ability in `turns` different turns. */
  function offered(turns: number, use: boolean): BlunderObserver {
    const { rec } = stepAt(FIXTURE.seed, FIXTURE.at);
    const obs = new BlunderObserver({ registry, onePly: false });
    const ability: LegalOption = { id: "ability:Fee Stake:p1:x", kind: "useAbility", label: "use", source: "p1", params: {} };
    for (let t = 1; t <= turns; t++) {
      const masked = structuredClone(rec.masked);
      for (const f of masked.frames) if (f.kind === "turn") f.turnNumber = t;
      const chosen = use && t === turns ? ability.id : "pass";
      obs.decision({
        ...rec,
        masked,
        commandIndex: t,
        options: [ability, { id: "pass", kind: "pass", label: "Pass" }],
        chosen,
      });
    }
    obs.end({ seed: 3, setup: null }, rec.masked as never);
    return obs;
  }

  it("flags an ability offered in three different turns and never used, as suspicious", () => {
    const hits = offered(3, false).hits.filter((h) => h.kind === "permanent-never-used");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.severity).toBe("suspicious");
  });

  it("does not flag it after only two turns", () => {
    expect(offered(2, false).hits.filter((h) => h.kind === "permanent-never-used")).toEqual([]);
  });

  it("does not flag it once the seat has used it", () => {
    expect(offered(4, true).hits.filter((h) => h.kind === "permanent-never-used")).toEqual([]);
  });
});
