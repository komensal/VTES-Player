/**
 * COMPUTED FACTS for a language model's options (model trial, 2026-12-23).
 *
 * A model that picks one option without showing its working counts badly: in
 * the trial games it spent its last pool, sank pool into a vampire it never
 * finished and missed an oust by one. These notes do that arithmetic for it.
 * Everything is read from the seat's own `PlayerView`, so nothing hidden
 * reaches the model. They are facts, never a verdict about which option to take.
 */

import type { PlayerView } from "../engine/agent.ts";
import type { LegalOption } from "../engine/options.ts";
import { capacityOf } from "../engine/derived.ts";
import { predatorOf, preyOf } from "./seats.ts";

/** The short strategy the hinted bot is told (rules of thumb, not rules of the game). */
export const STRATEGY_NOTES = "Strategy: (1) If you can oust your prey this turn, do it: count the prey's pool against the bleeds your unlocked minions can still make. (2) Finish one uncontrolled vampire at a time, the one needing the fewest counters; pool on an unfinished vampire cannot save you. (3) Never let your pool drop to what your predator can bleed in one turn; when it is low, keep a minion unlocked to block. (4) Bleeding your prey is usually better than a slow side action.";

export function optionHints(options: LegalOption[], view: PlayerView): Record<string, string> {
  const own = view.seats.find((s) => s.id === view.you);
  if (!own) return {};
  const preyId = preyOf(view, view.you), predatorId = predatorOf(view, view.you);
  const prey = view.seats.find((s) => s.id === preyId);
  const predator = view.seats.find((s) => s.id === predatorId);
  const threat = (predator?.minions ?? []).filter((m) => !m.inTorpor).reduce((n, m) => n + m.bleedAmount, 0);
  const unlocked = own.minions.filter((m) => !m.inTorpor && !m.locked);
  const danger = (pool: number): string => pool <= 0 ? " This would leave you with no pool: you are ousted."
    : pool <= threat ? ` WARNING: you would have ${pool} pool and your predator's ready minions can bleed for ${threat}.` : "";
  const uncontrolled = own.uncontrolled.filter((u) => u.card).map((u) => ({
    id: u.card!.id, name: u.card!.name, counters: u.counters, capacity: capacityOf(u.card!),
  }));

  const hints: Record<string, string> = {};
  for (const o of options) {
    const notes: string[] = [];
    if (o.kind === "takeAction") {
      if (o.action === "bleed" && o.bleed !== undefined && prey && !o.bleedTarget) {
        notes.push(o.bleed >= prey.pool
          ? `If it succeeds this bleed of ${o.bleed} OUSTS your prey (pool ${prey.pool}): you get a victory point and 6 pool.`
          : `If it succeeds your prey goes from ${prey.pool} to ${prey.pool - o.bleed} pool.`);
      }
      const left = unlocked.filter((m) => m.id !== o.minion).length;
      notes.push(`Afterwards ${left} of your ready minions stay unlocked to block or react.`);
      if (left === 0) notes.push(danger(own.pool).trim());
    } else if (o.kind === "transferToVampire") {
      const v = uncontrolled.find((u) => u.id === o.minion);
      if (v) {
        const left = Math.max(0, v.capacity - v.counters - 1);
        notes.push(`${v.name}: ${v.counters + 1} of ${v.capacity} counters after this, ${left} more needed. Your pool becomes ${own.pool - 1}.${danger(own.pool - 1)}`);
        const closer = uncontrolled.filter((u) => u.id !== v.id && u.counters > 0 && u.capacity - u.counters < v.capacity - v.counters)
          .sort((a, b) => (a.capacity - a.counters) - (b.capacity - b.counters))[0];
        if (closer) notes.push(`${closer.name} is closer to finished (needs ${closer.capacity - closer.counters}).`);
      }
    } else if (o.kind === "playCard" && o.cost && o.cost.pool > 0) {
      notes.push(`Costs ${o.cost.pool} pool: you would have ${own.pool - o.cost.pool}.${danger(own.pool - o.cost.pool)}`);
    }
    const text = notes.filter(Boolean).join(" ");
    if (text) hints[o.id] = text;
  }
  return hints;
}
