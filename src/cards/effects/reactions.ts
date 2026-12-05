/**
 * Reactions that stay in play and need a hook of their own.
 */

import type { CardHandler, GameState } from "../../engine/index.ts";
import { findMinion } from "../../engine/index.ts";
import { compileSpec } from "./compile.ts";
import type { CardSpec } from "./spec.ts";

/** "Burn this card during your discard phase." */
function burnsInControllerDiscard(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    onDiscardPhase(entry, owner, turnSeat, ops) {
      base.onDiscardPhase?.(entry, owner, turnSeat, ops);
      if (turnSeat === (entry.controller ?? owner.seat)) ops.burnPermanent(entry.card.id);
    },
  };
}

/** The other half of "the action fails unless the acting minion burns N". */
function burnOrFail(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  return {
    ...base,
    choiceOptions(frame, state, registry) {
      if (frame.key !== "burnOrFail") return base.choiceOptions?.(frame, state, registry) ?? [];
      const name = findMinion(state, frame.params["minion"]!)?.name ?? "the acting minion";
      return [
        { id: `choice:${spec.name}:${frame.cardId}:burnOrFail:burn`, kind: "answerChoice", label: `${spec.name}: ${name} burns ${frame.params["amount"]}`, params: { do: "burn" } },
        { id: `choice:${spec.name}:${frame.cardId}:burnOrFail:fail`, kind: "answerChoice", label: `${spec.name}: the action fails`, params: { do: "fail" } },
      ];
    },
    applyChoice(frame, choice, ops) {
      if (frame.key !== "burnOrFail") return base.applyChoice?.(frame, choice, ops);
      const minion = frame.params["minion"]!;
      if (choice.params["do"] === "burn" && findMinion(ops.state, minion)) {
        ops.emit({ type: "BloodBurned", minion, amount: Number(frame.params["amount"]) });
        const m = findMinion(ops.state, minion);
        if (m?.kind === "ally" && m.blood <= 0) ops.burnMinion(minion);
      } else {
        ops.failAction();
      }
    },
  };
}

/** "…and destroy a weapon or vehicle on the acting minion." */
function destroysGear(spec: CardSpec): CardHandler {
  const base = compileSpec(spec);
  const gear = (state: GameState, minion: string) =>
    findMinion(state, minion)?.attached.filter((p) => p.tags.includes("weapon") || p.tags.includes("vehicle")) ?? [];
  return {
    ...base,
    choiceOptions(frame, state, registry) {
      if (frame.key !== "gear") return base.choiceOptions?.(frame, state, registry) ?? [];
      const held = gear(state, frame.params["minion"]!);
      if (held.length === 0) {
        return [{ id: `choice:${spec.name}:${frame.cardId}:gear:none`, kind: "answerChoice", label: `${spec.name}: nothing to destroy`, params: {} }];
      }
      return held.map((p) => ({ id: `choice:${spec.name}:${frame.cardId}:gear:${p.card.id}`, kind: "answerChoice" as const, label: `${spec.name}: destroy ${p.card.name}`, params: { card: p.card.id } }));
    },
    applyChoice(frame, choice, ops) {
      if (frame.key !== "gear") return base.applyChoice?.(frame, choice, ops);
      const card = choice.params["card"];
      if (card) ops.burnPermanent(card);
    },
  };
}

export function reactionHandlers(specByName: (name: string) => CardSpec): CardHandler[] {
  return [
    burnsInControllerDiscard(specByName("Eyes of the Beast")),
    destroysGear(specByName("Hard Case")),
    ...["Hide the Heart", "Scobax", "Detect Authority"].map((n) => burnOrFail(specByName(n))),
  ];
}
