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

/**
 * Three more Gangrel decks, each a different plan (docs/house-decks.md, owner request 2026-12-27):
 * small Anarchs fighting at long range, Camarilla elders with votes and Potence, and werewolf allies.
 * `needs` are the card-text requirements ("Requires ...") the crypt must meet, and `plan` the cards
 * the deck's plan rests on.
 */
interface Crypt extends Card { capacity: number; cardText: string }
const titled = (c: Crypt, t: RegExp) => t.test(c.cardText.split(":")[0]!);
const NEW_DECKS: Array<{
  name: string; crypt: number; library: number; groups: number[]; style: string;
  needs: Array<[string, (c: Crypt) => boolean]>; plan: string[];
}> = [
  {
    name: "Pack of Crows — Gangrel ranged Animalism", crypt: 12, library: 75, groups: [5, 6], style: "stalker",
    needs: [
      ["Monkey Wrench", (c) => titled(c, /\bAnarch\b/)],
      ["Deep Ecology", (c) => titled(c, /\bAnarch\b/)],
      ["Carfax Abbey", (c) => titled(c, /\bAnarch\b/)],
    ],
    plan: ["Aid from Bats", "Carrion Crows", "Terror Frenzy", "Murder of Crows", "Deep Song", "Army of Rats"],
  },
  {
    name: "Council of Elders — Camarilla Gangrel votes and Potence", crypt: 12, library: 77, groups: [1, 2], style: "politician",
    needs: [
      ["Parity Shift", (c) => titled(c, /\b(Prince|Justicar)\b/)],
      ["Archon", (c) => titled(c, /\b(Prince|Justicar)\b/)],
      ["Fifth Tradition: Hospitality", (c) => titled(c, /\b(Prince|Justicar)\b/)],
      ["Second Tradition: Domain", (c) => titled(c, /\b(Prince|Justicar)\b/)],
      ["Closed Session", (c) => titled(c, /\b(Prince|Justicar|Inner Circle)\b/)],
      ["Might of the Camarilla", (c) => titled(c, /\b(Justicar|Inner Circle)\b/)],
      ["Will of the Council", (c) => titled(c, /\bprimogen\b/)],
      ["Of Noble Blood", (c) => titled(c, /\bprimogen\b/)],
      ["Praxis Seizure: Chicago", (c) => titled(c, /\bCamarilla\b/)],
      ["Sense the Savage Way", (c) => c.capacity >= 7],
    ],
    plan: ["Kine Resources Contested", "Parity Shift", "Political Stranglehold", "Undead Strength", "Torn Signpost", "Sense the Savage Way", "Dog Pack"],
  },
  {
    name: "Garou Pact — Gangrel and werewolf allies", crypt: 12, library: 69, groups: [4, 5], style: "builder",
    needs: [["Sense the Savage Way", (c) => c.capacity >= 7]],
    plan: ["Renegade Garou", "Werewolf Pack", "Double Deuce", "Ossian"],
  },
];

for (const spec of NEW_DECKS) {
  describe(spec.name, () => {
    const deck = house.find((p) => p.name === spec.name)!;
    const entries = () => deck.cards.map(({ id, copies }) => ({ ...reg.entries[String(id)]!, copies }));
    const crypt = () => entries().filter((e) => e.card.kind === "crypt").map((e) => ({ ...e, card: e.card as Crypt }));
    const library = () => entries().filter((e) => e.card.kind === "library");

    it("is a legal, playable deck of supported Gangrel cards in two consecutive groups", () => {
      expect(deck).toBeDefined();
      expect(crypt().reduce((n, e) => n + e.copies, 0)).toBe(spec.crypt);
      expect(library().reduce((n, e) => n + e.copies, 0)).toBe(spec.library);
      expect(deck.cards.every(({ id }) => reg.entries[String(id)]?.supported)).toBe(true);
      expect(new Set(crypt().map((e) => e.card.clan))).toEqual(new Set(["Gangrel"]));
      expect([...new Set(crypt().map((e) => e.card.group))].sort()).toEqual(spec.groups);
      expect(supportedPrecons().find((p) => p.set === HOUSE_DECKS_SET && p.name === spec.name)?.playable).toBe(true);
      expect(preconDeck(HOUSE_DECKS_SET, spec.name, "A")).not.toBeNull();
    });

    it("holds no card its crypt cannot play: disciplines, clan, Path icon", () => {
      const has = (disc: string) => crypt().some((e) => Object.keys(e.card.disciplines).some((d) => d.toLowerCase() === disc));
      const dead = library().filter((e) => {
        const c = e.card as Card & { path?: string };
        const clans = c.clans ?? [];
        return !(c.disciplines as string[]).every(has) || (clans.length > 0 && !clans.includes("Gangrel")) || c.path !== undefined;
      });
      expect(dead.map((e) => e.card.name)).toEqual([]);
    });

    it("meets every printed 'Requires ...' of its library from the crypt, and the list of them is complete", () => {
      const required = library().filter((e) => /Requires /.test(e.card.cardText)).map((e) => e.card.name).sort();
      expect(required).toEqual(spec.needs.map(([n]) => n).sort());
      for (const [name, meets] of spec.needs) expect(crypt().some((e) => meets(e.card)), name).toBe(true);
    });

    it("carries the cards its plan rests on, and plays its own style", async () => {
      const names = new Set(library().map((e) => e.card.name));
      for (const n of spec.plan) expect(names.has(n), n).toBe(true);
      const styles = (await import("../../config/deck-playstyles.json")).default.styles as Record<string, string>;
      expect(styles[`${HOUSE_DECKS_SET}|${spec.name}`]).toBe(spec.style);
    });
  });
}

describe("the 'Requires ...' check reads titles from the crypt card", () => {
  it("finds Camarilla titles and sects, and refuses a vampire without them (negative control)", () => {
    const v = (name: string) => Object.values(reg.entries).find((e) => e.card.name === name)!.card as Crypt;
    expect(titled(v("Katarina (G2)"), /\b(Prince|Justicar)\b/)).toBe(true);
    expect(titled(v("Angus the Unruled (G1)"), /\b(Prince|Justicar)\b/)).toBe(true);
    expect(titled(v("Basilia (G1)"), /\bprimogen\b/)).toBe(true);
    expect(titled(v("Kuyén (G6)"), /\bAnarch\b/)).toBe(true);
    expect(titled(v("Badger (G1)"), /\b(Prince|Justicar)\b/)).toBe(false);
    expect(titled(v("Lillian (G5)"), /\bAnarch\b/)).toBe(false);
  });
});
