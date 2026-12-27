/**
 * WHAT CHANGED SINCE THE LAST PLAN (openspec boty-2-liga, tasks 7.4 and 7.5;
 * design D11).
 *
 * The strategist keeps the event index of its last plan and reads
 * `masked.eventLog` from there. Two things come out of those events:
 *
 *  - TRIGGERS: an own minion burned or sent to torpor, a seat ousted, a
 *    referendum another seat called. An event that began and ended between two
 *    decisions of the seat is still in the log, so it still triggers.
 *  - a SUMMARY of the public events, in plain English, for the planning input.
 *
 * The event log is the MASKED one (`redactFor`), and the sentences are written
 * against the masked state, so a hidden card is "a card" and an unseen vampire
 * "a face-down vampire". A line that names a card instance id is dropped:
 * the summary never carries one. The narrated `logs/*.log` file is never read.
 *
 * Pure: no DOM, no network.
 */

import type { GameEvent, GameState, MinionId, SeatId } from "../engine/state.ts";
import { narrate } from "../ui/narrate.ts";

export type PlanTrigger = "minion-lost" | "oust" | "referendum" | "pool";

/** Why the strategist plans again, in our words (they go to the log). */
export const TRIGGER_TEXT: Record<PlanTrigger, string> = {
  "minion-lost": "one of your minions was burned or sent to torpor",
  oust: "a seat was ousted",
  referendum: "another seat called a referendum",
  pool: "your pool fell low",
};

/**
 * Reads the event log incrementally for ONE seat: how many turns of its own
 * have begun, which minions it controlled, and which triggers fired since the
 * last time they were taken. `reset()` forgets everything, as an undo must.
 */
export class PlanWatch {
  private scanned = 0;
  private owned = new Set<MinionId>();
  private fired = new Set<PlanTrigger>();
  /** How many turns of the watched seat have begun. */
  turnsBegun = 0;

  /** Read the events after the last call. A log that got shorter means the game was rewound: start again. */
  advance(masked: GameState, me: SeatId, currentMinions: readonly MinionId[]): void {
    const log = masked.eventLog;
    if (log.length < this.scanned) this.reset();
    for (const id of currentMinions) this.owned.add(id);
    for (; this.scanned < log.length; this.scanned++) this.read(log[this.scanned]!, me);
  }

  private read(ev: GameEvent, me: SeatId): void {
    switch (ev.type) {
      case "TurnBegan":
        if (ev.seat === me) this.turnsBegun++;
        break;
      case "VampireEnteredPlay":
      case "AllyEnteredPlay":
        if (ev.seat === me) this.owned.add(ev.minion);
        break;
      case "MinionBurned":
      case "WentToTorpor":
        if (this.owned.has(ev.minion)) this.fired.add("minion-lost");
        break;
      case "Ousted":
        // Another seat's oust moves the table; the own oust ends the game for this seat.
        if (ev.seat !== me) this.fired.add("oust");
        break;
      case "ReferendumCalled":
        if (ev.seat !== me) this.fired.add("referendum");
        break;
      case "BloodHuntCalled":
        if (!this.owned.has(ev.diablerist)) this.fired.add("referendum");
        break;
      default:
        break;
    }
  }

  /** The triggers that fired since the last call, and forget them. */
  take(): PlanTrigger[] {
    const out = [...this.fired];
    this.fired.clear();
    return out;
  }

  /** How many events have been read (the index the next plan starts from). */
  get position(): number {
    return this.scanned;
  }

  reset(): void {
    this.scanned = 0;
    this.owned = new Set();
    this.fired = new Set();
    this.turnsBegun = 0;
  }
}

/** The most lines of event summary one planning request carries; the rest is counted. */
export const SUMMARY_MAX_LINES = 60;

/**
 * The public events from index `from` to the end of the log, as sentences.
 * Routine bookkeeping ("minor" lines) is left out. At most `SUMMARY_MAX_LINES`
 * come back, the latest ones, with a first line saying how many were left out.
 */
export function summariseEvents(masked: GameState, from: number): string[] {
  const lines: string[] = [];
  const hiddenIds = new Set<string>();
  for (const s of masked.seats) {
    for (const c of s.hand) hiddenIds.add(c.id);
    for (const c of s.library) hiddenIds.add(c.id);
    for (const m of s.crypt) hiddenIds.add(m.id);
    for (const u of s.uncontrolled) hiddenIds.add(u.card.id);
  }
  for (let i = Math.max(0, from); i < masked.eventLog.length; i++) {
    const line = narrate(masked.eventLog[i]!, masked);
    if (!line || line.weight === "minor") continue;
    // A sentence that carries an instance id of a card that is not on the table is not ours to send.
    const words = line.text.split(/[^A-Za-z0-9_-]+/);
    if (words.some((w) => w.length > 0 && hiddenIds.has(w))) continue;
    lines.push(line.text);
  }
  if (lines.length <= SUMMARY_MAX_LINES) return lines;
  const kept = lines.slice(lines.length - SUMMARY_MAX_LINES);
  return [`(${lines.length - SUMMARY_MAX_LINES} earlier events left out)`, ...kept];
}
