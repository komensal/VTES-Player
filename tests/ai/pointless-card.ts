/**
 * A registry in which Forced Vigilance is a POINTLESS card: its basic mode
 * ("unlock this vampire") without the printed condition "only usable by a
 * locked vampire who has blocked", so a seat may play it on a vampire that is
 * already unlocked and change nothing.
 *
 * The engine itself offered exactly that until v0.14.83 of the card work
 * (docs/unlock-and-block-design.md), and the gate and the detectors were built
 * on positions found that way. No card of the real pool is so plainly useless
 * any more, so the tests that need one ask for it here.
 */
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { compileSpec } from "../../src/cards/effects/compile.ts";
import type { HandlerRegistry } from "../../src/engine/handlers.ts";

const VIGILANCE = (cats: boolean): Parameters<typeof compileSpec>[0] => ({
  krcgId: cats ? 100308 : 100762,
  name: cats ? "Cats' Guidance" : "Forced Vigilance",
  cardType: "reaction",
  bloodCost: cats ? 0 : 1,
  usable: [],
  modes: [
    { level: "basic", discipline: cats ? "ani" : "for", effects: [{ kind: "unlockMinion" }] },
    cats
      ? { level: "superior", discipline: "ani", effects: [{ kind: "modifyIntercept", amount: 1 }] }
      : { level: "superior", discipline: "for", usable: ["byLockedMinion", "actionDirectedAtYou"], effects: [{ kind: "unlockMinion" }] },
  ],
});

export function pointlessCardRegistry(): HandlerRegistry {
  return { ...buildHandlerRegistry(), "Forced Vigilance": compileSpec(VIGILANCE(false)), "Cats' Guidance": compileSpec(VIGILANCE(true)) };
}
