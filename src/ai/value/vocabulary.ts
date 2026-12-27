/**
 * THE CARD VOCABULARY of the value network (openspec siec-wartosci, D3;
 * docs/value-network-design.md §2.4).
 *
 * Every card the model knows gets exactly one index. Three are fixed and come
 * first: `PAD` (0, "no card"), `HIDDEN` (1, a card `redactFor` blanked: its
 * name is the empty string) and `UNKNOWN` (2, a card this vocabulary does not
 * hold). The cards follow, in krcg-id order.
 *
 * Registry names are unique, so a name is as good a key as an id; the model
 * file stores the ids, and a vocabulary is rebuilt from `{id, name}` records
 * (the registry's, see `registry-vocab.ts`). A card that is not in the model's
 * id list is `UNKNOWN`, and each such use is COUNTED, never silent.
 *
 * Pure: no registry import here, so the module is as light as its caller needs.
 */

export const PAD = 0;
export const HIDDEN = 1;
export const UNKNOWN = 2;
/** How many fixed indices precede the cards. */
export const SPECIALS = 3;

/** A card as the vocabulary is built from. */
export interface VocabCard {
  id: number;
  name: string;
}

export class CardVocabulary {
  /** The krcg ids in index order, from index SPECIALS on. */
  readonly ids: readonly number[];
  private readonly byName = new Map<string, number>();
  /** Each card name that went through the UNKNOWN path, with its count. */
  readonly unknownUses = new Map<string, number>();
  /** How many encodings used the UNKNOWN path in all. */
  unknownCount = 0;

  /**
   * `ids` is the model's own list (sorted or not, kept in the order given);
   * `cards` is where the names come from. An id the cards do not name keeps its
   * index and simply never matches a name.
   */
  constructor(ids: readonly number[], cards: readonly VocabCard[]) {
    this.ids = [...ids];
    const nameOf = new Map<number, string>();
    for (const c of cards) nameOf.set(c.id, c.name);
    this.ids.forEach((id, i) => {
      const name = nameOf.get(id);
      if (name !== undefined) this.byName.set(name, SPECIALS + i);
    });
  }

  /** Every card index is below this. */
  get size(): number {
    return SPECIALS + this.ids.length;
  }

  /** The vocabulary of every card given, in krcg-id order. */
  static ofCards(cards: readonly VocabCard[]): CardVocabulary {
    const sorted = [...cards].sort((a, b) => a.id - b.id);
    return new CardVocabulary(
      sorted.map((c) => c.id),
      sorted,
    );
  }

  /**
   * The index of a card as it is named in a game state. The empty string is a
   * card the masking blanked (`HIDDEN`); a name outside the vocabulary is
   * `UNKNOWN` and counted.
   */
  index(name: string): number {
    if (name === "") return HIDDEN;
    const i = this.byName.get(name);
    if (i !== undefined) return i;
    this.unknownCount++;
    this.unknownUses.set(name, (this.unknownUses.get(name) ?? 0) + 1);
    return UNKNOWN;
  }

  /** The index of a name, or null when it is not a card of this vocabulary (not counted). */
  lookup(name: string): number | null {
    return this.byName.get(name) ?? null;
  }

  /** Forget the counted unknown uses. */
  resetUnknown(): void {
    this.unknownCount = 0;
    this.unknownUses.clear();
  }
}
