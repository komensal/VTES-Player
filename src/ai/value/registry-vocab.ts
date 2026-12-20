/**
 * The vocabulary of the whole registry (docs/value-network-design.md §2.4).
 *
 * The one module of the value network that imports the generated registry, so
 * the encoder, the model and the planner stay free of it and a caller that
 * already holds a vocabulary (a test, a model file) never pays for the JSON.
 */

import registry from "../../cards/registry.json";
import { CardVocabulary, type VocabCard } from "./vocabulary.ts";

/** Every registry card as `{id, name}`, in krcg-id order. */
export function registryCards(): VocabCard[] {
  const out: VocabCard[] = [];
  for (const e of Object.values((registry as unknown as { entries: Record<string, { card: { id: number; name: string } }> }).entries)) {
    out.push({ id: e.card.id, name: e.card.name });
  }
  return out.sort((a, b) => a.id - b.id);
}

let whole: VocabCard[] | null = null;

/** The registry's cards, read once. */
export function registryCardList(): readonly VocabCard[] {
  whole ??= registryCards();
  return whole;
}

/** A fresh vocabulary of every registry card (its unknown-use counters are its own). */
export function registryVocabulary(): CardVocabulary {
  return CardVocabulary.ofCards(registryCardList());
}

/** The vocabulary a model file names: its ids, with names from the registry. */
export function vocabularyForIds(ids: readonly number[]): CardVocabulary {
  return new CardVocabulary(ids, registryCardList());
}
