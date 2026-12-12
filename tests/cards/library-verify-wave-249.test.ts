/**
 * Wave 249 — priority Malkavian crypt cards.
 * Official text and metadata: data/vtes-raw.json. rules:lookup prints no
 * direct or group rulings for these eight vampires.
 */
import { describe, expect, it } from "vitest";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";

const handlers = buildHandlerRegistry();

describe("Malkavian priority crypt cards", () => {
  const cards = [
    [201530, "Alexander Silverson (G6)", 8, "prince", "Birmingham",
      { pre: "basic", aus: "superior", dom: "superior", obf: "superior" },
      { voteTollAgainst: { blood: 1 } }],
    [201532, "Andi Liu (G6)", 6, "prince", "Taipei",
      { aus: "basic", obf: "basic", pre: "basic", dom: "superior" }, {}],
    [201533, "Ashley (G6)", 3, null, undefined,
      { dom: "basic", obf: "basic" }, {}],
    [201543, "Colette (G6)", 5, null, undefined,
      { dom: "basic", aus: "superior", obf: "superior" }, {}],
    [201544, "Donny Kowalczyk (G6)", 6, "prince", "Pittsburgh",
      { cel: "basic", dom: "basic", obf: "basic", aus: "superior" }, {}],
    [201546, "Dr. Stephen Norton (G6)", 4, null, undefined,
      { aus: "basic", obf: "superior" }, {}],
    [201548, "Gelasia Fotiou (G6)", 6, null, undefined,
      { obf: "basic", pre: "basic", aus: "superior", dom: "superior" }, {}],
    [201559, "Meaghan (G6)", 3, null, undefined,
      { aus: "basic", obf: "basic" }, {}],
  ] as const;

  it("imports only the printed sect, title, disciplines and Alexander's vote toll", () => {
    for (const [id, name, capacity, title, titleCity, disciplines, statics] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id, name, capacity, clan: "Malkavian", sect: "camarilla", title,
        disciplines, hasUnimplementedAbility: false,
      });
      expect(card.titleCity).toBe(titleCity);
      expect(handlers[name]?.cryptEntry?.().statics).toEqual(statics);
    }
  });
});
