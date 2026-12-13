/**
 * What an event is, for the question "did this card do anything?"
 * (src/ai/event-class.ts, task 2.2 of boty-2-liga).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runGame } from "../../src/ai/batch.ts";
import {
  CardLifeTracker,
  EVENT_ROLE,
  effectEventsOf,
  isInert,
  roleOf,
  type CardLife,
} from "../../src/ai/event-class.ts";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import type { GameEvent, GameState, SeatId } from "../../src/engine/index.ts";
import type { Agent } from "../../src/engine/agent.ts";
import { buildGame, type DeckDef } from "../../src/ui/decks.ts";

/** Every `GameEvent` type, read from the declaration itself. */
function declaredEventTypes(): string[] {
  const src = readFileSync(join(process.cwd(), "src", "engine", "state.ts"), "utf-8");
  const start = src.indexOf("export type GameEvent =");
  const end = src.indexOf("export interface ImpulseCycle", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return [...new Set([...src.slice(start, end).matchAll(/type: "([A-Za-z]+)"/g)].map((m) => m[1]!))];
}

const play = (name: string, id = "c1", seat = "A"): GameEvent =>
  ({ type: "CardPlayed", cardId: id, name, seat, minion: "V1", mode: null }) as GameEvent;
const resolved = (name: string, id = "c1"): GameEvent => ({ type: "CardResolved", cardId: id, name, seat: "A" });
const toAsh = (name: string, id = "c1"): GameEvent => ({ type: "CardToAshHeap", seat: "A", cardId: id, name });
const draw = (id: string, seat = "A"): GameEvent => ({ type: "CardDrawn", seat, cardId: id });
const announced = (name: string, actionId = "action-1"): GameEvent =>
  ({ type: "ActionAnnounced", actionId, actionKind: "cardEffect", acting: "V1", seat: "A", target: null, directed: false, cardName: name }) as GameEvent;

/** Feed events to a tracker and return the lives that ended, in order. */
function lives(events: GameEvent[]): CardLife[] {
  const t = new CardLifeTracker();
  const out: CardLife[] = [];
  for (const e of events) out.push(...t.feed(e));
  out.push(...t.flush());
  return out;
}

describe("every event type has a role", () => {
  it("the table and the declaration list exactly the same types", () => {
    const declared = declaredEventTypes().sort();
    // Negative space: the declaration was really read.
    expect(declared.length).toBeGreaterThan(100);
    expect(Object.keys(EVENT_ROLE).sort()).toEqual(declared);
  });

  it("gives each type one of the five roles", () => {
    for (const type of declaredEventTypes()) {
      expect(["marker", "cost", "move", "draw", "effect"], type).toContain(roleOf(type));
    }
  });

  it("calls an event type it has never heard of an effect", () => {
    expect(roleOf("SomethingFromANewerBuild")).toBe("effect");
  });

  it("reads the bookkeeping types as bookkeeping, and the rest as effects", () => {
    expect(roleOf("CardPlayed")).toBe("marker");
    expect(roleOf("BloodBurned")).toBe("cost");
    expect(roleOf("CardToAshHeap")).toBe("move");
    expect(roleOf("CardDrawn")).toBe("draw");
    expect(roleOf("StealthModified")).toBe("effect");
    expect(roleOf("PoolGained")).toBe("effect");
  });
});

describe("effectEventsOf: one card's life", () => {
  const card = { cardId: "c1", name: "Test Card", seat: "A" };

  it("treats the cost, the move to the ash heap and the replacement draw as bookkeeping", () => {
    const life = [
      play("Test Card"),
      { type: "BloodBurned", minion: "V1", amount: 1 } as GameEvent,
      draw("n1"),
      resolved("Test Card"),
      toAsh("Test Card"),
    ];
    expect(effectEventsOf(life, card)).toEqual([]);
  });

  it("counts a draw inside the card's own resolution as an effect", () => {
    const second = draw("n2");
    const life = [play("Test Card"), draw("n1"), second, resolved("Test Card"), toAsh("Test Card")];
    expect(effectEventsOf(life, card)).toEqual([second]);
  });

  it("treats a replacement draw that comes after the card's own move as bookkeeping", () => {
    const life = [play("Test Card"), resolved("Test Card"), toAsh("Test Card"), draw("n1")];
    expect(effectEventsOf(life, card)).toEqual([]);
  });

  it("counts a cost-shaped event outside the cost run as an effect", () => {
    const burn = { type: "BloodBurned", minion: "V2", amount: 1 } as GameEvent;
    const life = [play("Test Card"), draw("n1"), resolved("Test Card"), burn];
    expect(effectEventsOf(life, card)).toEqual([burn]);
  });

  it("counts an event type it cannot classify as an effect", () => {
    const strange = { type: "FromTheFuture" } as unknown as GameEvent;
    expect(effectEventsOf([play("Test Card"), resolved("Test Card"), strange], card)).toEqual([strange]);
  });
});

describe("CardLifeTracker and isInert", () => {
  it("flags a card that resolved with nothing but bookkeeping", () => {
    const [life] = lives([
      play("Idle"),
      { type: "BloodBurned", minion: "V1", amount: 1 } as GameEvent,
      draw("n1"),
      resolved("Idle"),
      toAsh("Idle"),
    ]);
    expect(life!.closed).toBe(true);
    expect(isInert(life!)).toBe(true);
  });

  it("does not flag a card whose resolution changed something", () => {
    const [life] = lives([
      play("Modifier"),
      draw("n1"),
      { type: "BleedAmountModified", actionId: "a1", delta: 1, source: "Modifier", limited: false } as GameEvent,
      resolved("Modifier"),
      toAsh("Modifier"),
    ]);
    expect(isInert(life!)).toBe(false);
  });

  it("does not flag a card that draws", () => {
    const [life] = lives([play("Drawer"), draw("n1"), draw("n2"), resolved("Drawer"), toAsh("Drawer")]);
    expect(effectEventsOf(life!.events, life!)).toHaveLength(1);
    expect(isInert(life!)).toBe(false);
  });

  it("follows an action card on to its action's end: effects that arrive at ActionResolved count", () => {
    const events: GameEvent[] = [
      play("Govern"),
      draw("n1"),
      { type: "MinionLocked", minion: "V1" },
      announced("Govern"),
      resolved("Govern"),
      { type: "BlocksDeclined", actionId: "action-1", seat: "B" },
      { type: "CardBurned", cardId: "c1", name: "Govern" } as GameEvent,
      // The effect: it comes after CardResolved, before the action's end.
      { type: "PoolGained", seat: "A", amount: 2 },
      { type: "ActionResolved", actionId: "action-1", success: true },
      { type: "MinionActionSucceeded", minion: "V1" },
      { type: "TurnBegan", seat: "B", turnNumber: 2 },
    ];
    const [life] = lives(events);
    expect(life!.actionId).toBe("action-1");
    expect(isInert(life!)).toBe(false);
    // Negative control: the same card, judged at CardResolved alone, would
    // have looked inert — the extension to the action's end is what saves it.
    const upToResolved = events.slice(0, events.findIndex((e) => e.type === "CardResolved") + 1);
    expect(effectEventsOf(upToResolved, { cardId: "c1", name: "Govern", seat: "A" })).toEqual([]);
  });

  it("counts the referendum a political action calls as that action's effect", () => {
    const [life] = lives([
      play("Parity Shift"),
      draw("n1"),
      { type: "MinionLocked", minion: "V1" },
      announced("Parity Shift"),
      resolved("Parity Shift"),
      { type: "CardBurned", cardId: "c1", name: "Parity Shift" } as GameEvent,
      { type: "ActionResolved", actionId: "action-1", success: true },
      { type: "MinionActionSucceeded", minion: "V1" },
      { type: "ReferendumCalled", actionId: "action-1", seat: "A", cardName: "Parity Shift" },
      { type: "TurnBegan", seat: "B", turnNumber: 2 },
    ]);
    expect(isInert(life!)).toBe(false);
  });

  it("flags an action card whose whole action did nothing", () => {
    const [life] = lives([
      play("Dud"),
      draw("n1"),
      { type: "MinionLocked", minion: "V1" },
      announced("Dud"),
      resolved("Dud"),
      { type: "BlocksDeclined", actionId: "action-1", seat: "B" },
      { type: "CardBurned", cardId: "c1", name: "Dud" } as GameEvent,
      { type: "ActionResolved", actionId: "action-1", success: true },
      { type: "MinionActionSucceeded", minion: "V1" },
      { type: "TurnBegan", seat: "B", turnNumber: 2 },
    ]);
    expect(life!.actionId).toBe("action-1");
    expect(isInert(life!)).toBe(true);
  });

  it("never flags a canceled card, or a life the game ended in the middle of", () => {
    const [canceled] = lives([play("Stopped"), draw("n1"), { type: "CardCanceled", cardId: "c1", name: "Stopped" }]);
    expect(canceled!.canceled).toBe(true);
    expect(isInert(canceled!)).toBe(false);
    const [open] = lives([play("Midway"), draw("n1")]);
    expect(open!.closed).toBe(false);
    expect(isInert(open!)).toBe(false);
  });
});

describe("over a real game", () => {
  it("does not flag the action card or the draw card the game played", () => {
    const registry = buildHandlerRegistry();
    const cfg = JSON.parse(readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8")) as {
      decks: DeckDef[];
    };
    const agents: Record<SeatId, Agent> = {};
    cfg.decks.forEach((d, i) => {
      agents[d.seat] = new HeuristicAgent({ seed: i + 1 });
    });
    let final: GameState | null = null;
    runGame(2, buildGame({ decks: cfg.decks, seed: 2, maxTurns: 40 }), agents, registry, 20000, {
      end: (_c, s) => {
        final = s as GameState;
      },
    });
    const all = lives(final!.eventLog);
    const byName = (n: string): CardLife[] => all.filter((l) => l.name === n);
    // Negative space first: the fixture really holds both kinds of card.
    const actionCards = all.filter((l) => l.actionId !== null);
    expect(actionCards.length).toBeGreaterThan(0);
    expect(byName("Rage of Apedemak").length).toBeGreaterThan(0);
    for (const l of actionCards) expect(isInert(l), l.name).toBe(false);
    for (const l of byName("Rage of Apedemak")) expect(isInert(l)).toBe(false);
  });
});
