/**
 * The category of the decks built for this platform (config/house-decks.json, owner request 2026-12-27).
 *
 * They are offered at the table like any precon, but kept OUT of everything the bots measure or learn from:
 * self-play tables, model trials, the bots report and the belief's public reference lists. Those were built
 * on published decks, and a run must draw the same tables, and a model see the same prior, whether a house
 * deck was added since or not.
 */
export const HOUSE_DECKS_SET = "🐺 House Decks";

export const isHouseDeck = (set: string): boolean => set === HOUSE_DECKS_SET;
