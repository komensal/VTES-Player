/**
 * The category of the decks built for this platform (config/house-decks.json, owner request 2026-12-27).
 *
 * They are offered at the table like any precon, but kept OUT of everything the bots measure or learn from:
 * self-play tables, model trials, the bots report and the belief's public reference lists. Those were built
 * on published decks, and a run must draw the same tables, and a model see the same prior, whether a house
 * deck was added since or not.
 */
export const HOUSE_DECKS_SET = "🐺 House Decks";

/** The recurring-TWDA-winner decks (config/twda-archetype-decks.json, owner request 2026-12-29), one category per clan.
 *  Kept out of the bots' pools for the same reason: self-play already draws TWDA decks through its own source. */
export const TWDA_ARCHETYPE_SET_PREFIX = "📜 TWDA Archetypes · ";

export const isHouseDeck = (set: string): boolean => set === HOUSE_DECKS_SET;

/** True for every deck category kept out of what the bots measure or learn from (house decks, TWDA archetypes). */
export const isBotExcludedDeck = (set: string): boolean => isHouseDeck(set) || set.startsWith(TWDA_ARCHETYPE_SET_PREFIX);
