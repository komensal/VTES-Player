/**
 * The house decks (config/house-decks.json, src/cards/house-decks.ts): decks built for this platform,
 * offered at the table in a category of their own and kept out of everything the bots measure or learn from.
 */
import { describe, expect, it } from "vitest";
import registry from "../../src/cards/registry.json";
import { HOUSE_DECKS_SET, isHouseDeck } from "../../src/cards/house-decks.ts";
import { preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import { trialPrecons } from "../../src/ui/model-trial.ts";
import { referenceDecks } from "../../src/ai/value/belief.ts";
import { DeckPool, loadMixConfig } from "../../scripts/value/tables.ts";

interface Card {
  kind: "library" | "crypt";
  name: string;
  types?: string[];
  clans?: string[];
  clan?: string;
  disciplines: string[] | Record<string, string>;
  group?: number;
  cardText: string;
}
const reg = registry as unknown as {
  entries: Record<string, { card: Card; supported: boolean }>;
  precons: Array<{ set: string; name: string; cards: Array<{ id: number; copies: number }> }>;
};

const WILD_HUNT = "Wild Hunt — Gangrel torpor rush";
const house = reg.precons.filter((p) => isHouseDeck(p.set));
const wildHunt = house.find((p) => p.name === WILD_HUNT)!;
const cardsOf = (kind: Card["kind"]) =>
  wildHunt.cards.map(({ id, copies }) => ({ ...reg.entries[String(id)]!, copies })).filter((e) => e.card.kind === kind);

describe("house decks", () => {
  it("are in the registry, in their own category", () => {
    expect(HOUSE_DECKS_SET).toBe("🐺 House Decks");
    expect(wildHunt).toBeDefined();
    expect(house.every((p) => p.set === HOUSE_DECKS_SET)).toBe(true);
  });

  it("are offered as playable decks", () => {
    const summary = supportedPrecons().find((p) => p.set === HOUSE_DECKS_SET && p.name === WILD_HUNT);
    expect(summary?.playable).toBe(true);
    const deck = preconDeck(HOUSE_DECKS_SET, WILD_HUNT, "A");
    expect(deck).not.toBeNull();
  });

  it("are kept out of self-play, model trials and the belief's reference lists", () => {
    const pool = new DeckPool(loadMixConfig().generation0);
    expect(pool.of("precons").length).toBeGreaterThan(20);
    expect(pool.of("precons").some((d) => d.key.startsWith(HOUSE_DECKS_SET))).toBe(false);
    expect(trialPrecons().some((p) => isHouseDeck(p.set))).toBe(false);
    expect(referenceDecks().length).toBeGreaterThan(20);
    expect(referenceDecks().some((d) => d.key.startsWith(HOUSE_DECKS_SET))).toBe(false);
  });
});

describe("Wild Hunt — Gangrel torpor rush", () => {
  const crypt = cardsOf("crypt");
  const library = cardsOf("library");

  it("is a legal deck of supported cards: 12 Gangrel of groups 5-6, 81 library cards", () => {
    expect(crypt.reduce((n, e) => n + e.copies, 0)).toBe(12);
    expect(library.reduce((n, e) => n + e.copies, 0)).toBe(81);
    expect(wildHunt.cards.every(({ id }) => reg.entries[String(id)]?.supported)).toBe(true);
    expect(new Set(crypt.map((e) => e.card.clan))).toEqual(new Set(["Gangrel"]));
    expect(new Set(crypt.map((e) => e.card.group))).toEqual(new Set([5, 6]));
  });

  it("can play every library card it holds: each discipline and clan is in the crypt", () => {
    const has = (disc: string) => crypt.some((e) => Object.keys(e.card.disciplines).some((d) => d.toLowerCase() === disc));
    const dead = library.filter((e) => {
      const discs = e.card.disciplines as string[];
      const clans = e.card.clans ?? [];
      return !discs.every(has) || (clans.length > 0 && !clans.includes("Gangrel"));
    });
    expect(dead.map((e) => e.card.name)).toEqual([]);
  });

  it("holds no card whose Path icon its crypt cannot meet (only Sabbat vampires follow a Path)", () => {
    // KRCG records the icon as `path_requirement` beside `clan_requirement`; the registry keeps it as `path`.
    // Positive control: the two Path of Caine rushes the first version wrongly held do carry it.
    const pathOf = (name: string) => (Object.values(reg.entries).find((e) => e.card.name === name)!.card as Card & { path?: string }).path;
    expect(pathOf("Abuse of Power")).toBe("Caine");
    expect(pathOf("Pillars Fall")).toBe("Caine");
    const paths = new Set(crypt.map((e) => (e.card as Card & { path?: string }).path).filter(Boolean));
    const unmet = library.filter((e) => {
      const p = (e.card as Card & { path?: string }).path;
      return p !== undefined && !paths.has(p);
    });
    expect(unmet.map((e) => e.card.name)).toEqual([]);
  });

  it("wins by torpor, not by combat ends (owner request): no library card ends combat", () => {
    // "Strike: combat ends" or a sentence that IS "Combat ends." - not Bravo's "when the combat ends".
    const ENDS = /strike: combat ends|(^|[.\]]\s*)combat ends\b/i;
    const textOf = (name: string) => Object.values(reg.entries).find((e) => e.card.name === name)!.card.cardText;
    // Positive control: the pattern does catch the cards a Gangrel combat-ends deck would play.
    for (const n of ["Flesh Bond", "Alpha Glint", "Dog Pack", "Earth Meld"]) expect(ENDS.test(textOf(n))).toBe(true);
    expect(ENDS.test(textOf("Bravo"))).toBe(false);
    const enders = library.filter((e) => ENDS.test(e.card.cardText));
    expect(enders.map((e) => e.card.name)).toEqual([]);
    // ...and it does carry the pieces the plan rests on.
    const names = new Set(library.map((e) => e.card.name));
    for (const n of ["Taunt the Caged Beast", "Bum's Rush", "Wolf Claws", "Scorpion Sting", "Freak Drive", "Rolling with the Punches"]) {
      expect(names.has(n)).toBe(true);
    }
  });
});
