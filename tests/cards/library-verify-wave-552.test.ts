/**
 * The burn option icon (p. 17) on EVERY card that prints it
 * (docs/burn-option-design.md §4). Before v0.18.23 only the specs carrying a
 * hand-set flag had it: 41 of the 51 printed icons did nothing.
 */

import { describe, expect, it } from "vitest";
import raw from "../../data/vtes-raw.json";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Overrides = Partial<MinionState>;

const on = (...names: string[]): MinionState["attached"] =>
  names.map((name, i) => ({
    card: { id: `${name}-${i}`, name }, statics: {}, tags: [], locked: false, usedThisPhase: false, counters: 0,
  }));
const clan = (c: string): Overrides => ({ clan: c });
const laibonWith = (name: string): Overrides => ({ sect: "laibon", attached: on(name, name, name) });

/** [card, a vampire that meets its requirements, near misses that do not]. */
type Row = [string, Overrides, Overrides[]];

/** A ready one closes the option; one in torpor does NOT. */
const READY_ONLY: Row[] = [
  ["Barrenness", { disciplines: { mal: "basic" } }, [{ disciplines: { dom: "superior" } }]],
  ["Consume the Dead", clan("Nagaraja"), [clan("Baali")]],
  ["Deep Cover Agent", { seraph: true }, [{}]],
  ["Emergency Powers", { seraph: true }, [{}]],
  ["Evil Eye", { disciplines: { mal: "superior" } }, [{ disciplines: { dom: "superior" } }]],
  ["Legacy", { name: "Gilbert Duane (ADV)" }, [{ name: "Gilbert Duane" }, { name: "Gilbert Duane (ADV)", merged: true }]],
  ["Minor Curse", { disciplines: { mal: "basic" } }, [{}]],
  ["Riddle Phantastique", clan("Kiasyd"), [clan("Lasombra")]],
  ["Strix", { disciplines: { str: "basic" } }, [{}]],
  ["Tattoo Signal", { seraph: true }, [{}]],
  ["Unleash Hell's Fury", { infernal: true, disciplines: { dai: "basic" } },
    [{ infernal: true }, { disciplines: { dai: "superior" } }]],
  ["Veneficti", { infernal: true, clan: "Baali" }, [{ clan: "Baali" }]],
  ["Watchtower: Chosen are Called", { seraph: true }, [{}]],
  ["Watchtower: Four Ride Forth", { seraph: true }, [{}]],
  ["Watchtower: The Wolves Feed", { seraph: true }, [{}]],
];

/** Any controlled one closes the option, torpid or not. */
const ANY: Row[] = [
  ["The Black Beast", clan("Salubri antitribu"), [clan("Salubri")]],
  ["Blessing of the Beast", clan("Ahrimane"), [clan("Gangrel")]],
  ["Blessings of the Loa", clan("Samedi"), [clan("Nosferatu")]],
  ["Bloodstorm of Chorazin", clan("Baali"), [{}]],
  ["Chanjelin Ward", clan("Kiasyd"), [{}]],
  ["Code of Samiel", clan("Salubri antitribu"), [clan("Salubri")]],
  ["Command Performance", clan("Daughter of Cacophony"), [clan("Toreador")]],
  ["Concert Tour", clan("Daughter of Cacophony"), [clan("Toreador")]],
  ["Council of Seraphim", { seraph: true }, [{}]],
  ["D'habi Revenant", clan("Baali"), [{}]],
  ["Dirty Contract", clan("Samedi"), [clan("Ventrue")]],
  ["Draeven Softfoot", clan("Kiasyd"), [{}]],
  ["Dusk Work", laibonWith("Aye"), [{ sect: "laibon", attached: on("Aye", "Aye") }, { ...laibonWith("Aye"), sect: "camarilla" }]],
  ["Erebus Mask", clan("Harbinger of Skulls"), [{}]],
  ["The Grandest Trick", clan("Kiasyd"), [{}]],
  ["High Aye", laibonWith("Aye"), [laibonWith("Orun")]],
  ["High Orun", laibonWith("Orun"), [laibonWith("Aye")]],
  ["Journal of Hrorsh", clan("Salubri"), [clan("Salubri antitribu")]],
  ["Lazarene Inquisitor", clan("Harbinger of Skulls"), [{}]],
  ["Neebi", laibonWith("Aye"), [laibonWith("Orun")]],
  ["New Moon Sigil", { disciplines: { spi: "basic" } }, [{}]],
  ["Paris Opera House", clan("Daughter of Cacophony"), [{}]],
  ["The Red Question", { sect: "camarilla", title: null }, [{ sect: "anarch" }, { sect: "camarilla", title: "prince" }]],
  ["Regenerative Blood", clan("Samedi"), [{}]],
  ["Ritual Scalpel", clan("Nagaraja"), [{}]],
  ["Shaal Fragment", clan("Harbinger of Skulls"), [{}]],
  ["Shatter the Gate", { clan: "Baali", infernal: true, capacity: 9 },
    [{ clan: "Baali", infernal: true, capacity: 8 }, { clan: "Baali", capacity: 9 }, { infernal: true, capacity: 9 }]],
  ["Sight Beyond Sight", clan("Salubri"), [{}]],
  ["The Slaughterhouse", clan("Harbinger of Skulls"), [{}]],
  ["Supernatural Resistance", laibonWith("Orun"), [laibonWith("Aye")]],
  ["Tabriz Assembly", clan("True Brujah"), [clan("Brujah")]],
  ["Tracker's Mark", clan("Salubri antitribu"), [{}]],
  ["Undying Thirst", clan("Baali"), [{}]],
  ["Unholy Radiance", laibonWith("Orun"), [laibonWith("Aye")]],
  ["Vaticination", clan("True Brujah"), [clan("Brujah")]],
];

/** Alice controls exactly the given vampire; Bob's is `other`. */
function board(mine: Overrides, other: Overrides = {}): GameState {
  const state = threeSeatGame();
  // Anarch by default, so that the baseline does not meet The Red Question's
  // "non-titled non-Anarch"; no other card here asks for no sect.
  state.seats[0]!.minions = [makeMinion("V1", "Alice", { disciplines: {}, sect: "anarch", ...mine })];
  Object.assign(state.seats[1]!.minions[0]!, other);
  return state;
}
const open = (card: string, state: GameState): boolean =>
  testRegistry[card]!.burnOptionDiscardable!(state, "Alice");

describe("every printed burn option icon works (p. 17)", () => {
  const printed = (raw as unknown as Array<{ name: string; burn_option?: boolean }>)
    .filter((c) => c.burn_option).map((c) => c.name);

  it("the registry offers it on exactly the printed cards", () => {
    const withOption = Object.entries(testRegistry)
      .filter(([, h]) => h.burnOptionDiscardable).map(([n]) => n);
    expect(withOption.sort()).toEqual([...printed].sort());
    expect([...READY_ONLY, ...ANY].map((r) => r[0]).concat("Transcendent Laibon").sort())
      .toEqual([...printed].sort());
  });

  for (const [rows, readyOnly] of [[READY_ONLY, true], [ANY, false]] as const) {
    for (const [card, meets, misses] of rows) {
      it(`${card}: requirements decide, ${readyOnly ? "torpor does not count" : "torpor counts"}`, () => {
        expect(open(card, board({})), "nobody meets it").toBe(true);
        expect(open(card, board(meets)), "a ready one").toBe(false);
        expect(open(card, board({ ...meets, locked: true })), "a locked one").toBe(false);
        expect(open(card, board({ ...meets, inTorpor: true })), "a torpid one").toBe(readyOnly);
        expect(open(card, board({}, meets)), "another Methuselah's").toBe(true);
        for (const miss of misses) expect(open(card, board(miss)), JSON.stringify(miss)).toBe(true);
      });
    }
  }
});

describe("burn option rulings", () => {
  const torpid = (card: string, meets: Overrides) => open(card, board({ ...meets, inTorpor: true }));
  const ready = (card: string, meets: Overrides) => open(card, board(meets));

  it("7348.100433 LSJ 20091204: Council of Seraphim — not while your Seraph are in torpor", () => {
    expect(torpid("Council of Seraphim", { seraph: true })).toBe(false);
    expect(open("Council of Seraphim", board({ inTorpor: true }))).toBe(true);
  });

  it("7524.100668 LSJ 20091203: Evil Eye — usable when every [mal] vampire is in torpor", () => {
    expect(torpid("Evil Eye", { disciplines: { mal: "basic" } })).toBe(true);
    expect(ready("Evil Eye", { disciplines: { mal: "basic" } })).toBe(false);
  });

  it("7843.101085 LSJ 20091203: Legacy — usable when every unmerged advanced vampire is in torpor", () => {
    expect(torpid("Legacy", { name: "X (ADV)" })).toBe(true);
    expect(ready("Legacy", { name: "X (ADV)" })).toBe(false);
  });

  it("7952.101220 LSJ 20091203: Minor Curse — usable when every [mal] vampire is in torpor", () => {
    expect(torpid("Minor Curse", { disciplines: { mal: "superior" } })).toBe(true);
    expect(ready("Minor Curse", { disciplines: { mal: "superior" } })).toBe(false);
  });

  it("8176.101575 LSJ 20091204: The Red Question — not while a non-titled non-Anarch is in torpor", () => {
    expect(torpid("The Red Question", { sect: "sabbat" })).toBe(false);
    expect(torpid("The Red Question", { sect: "anarch" })).toBe(true);
  });

  it("8204.101634 ANK 20240610: Riddle Phantastique — a ready Kiasyd closes it, target or none", () => {
    // Every other vampire at the table is Kiasyd too: no legal target.
    const noTarget = board(clan("Kiasyd"), clan("Malkavian"));
    for (const seat of noTarget.seats.slice(1)) for (const m of seat.minions) m.clan = "Malkavian";
    expect(open("Riddle Phantastique", noTarget)).toBe(false);
    expect(torpid("Riddle Phantastique", clan("Kiasyd"))).toBe(true);
  });

  it("8401.101887 LSJ 20091203: Strix — usable when every [str] vampire is in torpor", () => {
    expect(torpid("Strix", { disciplines: { str: "basic" } })).toBe(true);
    expect(ready("Strix", { disciplines: { str: "basic" } })).toBe(false);
  });

  it("8459.101946 LSJ 20091203: Tattoo Signal — usable when every Seraph is in torpor", () => {
    expect(torpid("Tattoo Signal", { seraph: true })).toBe(true);
  });

  it("8460.101946 LSJ 20070410: a ready Seraph closes it even if they already have a Tattoo Signal", () => {
    expect(ready("Tattoo Signal", { seraph: true, attached: on("Tattoo Signal") })).toBe(false);
  });

  it("8494.102009 LSJ 20110611-2: Transcendent Laibon — only if NO Laibon has three Aye and three Orun", () => {
    const full: Overrides = { sect: "laibon", attached: on("Aye", "Aye", "Aye", "Orun", "Orun", "Orun") };
    const short: Overrides = { sect: "laibon", attached: on("Aye", "Aye", "Aye", "Orun", "Orun") };
    expect(open("Transcendent Laibon", board({}))).toBe(true);
    expect(open("Transcendent Laibon", board(short))).toBe(true);
    expect(open("Transcendent Laibon", board(full))).toBe(false);
    expect(open("Transcendent Laibon", board({}, full))).toBe(false);
  });

  // "You can still use the burn options of cards with a requirement … could
  // meet when you play them, but does not meet while in hand."
  for (const [id, vampire] of [["8892.200955", "Mata Hari (G4)"], ["9016.201446", "Vidal Jarbeaux (G5)"]] as const) {
    it(`${id}: ${vampire} does not close the burn option of a card she or he could play`, () => {
      const statics = testRegistry[vampire]!.permanentStatics!;
      expect(statics.impersonatesRequirements).toBeDefined();
      const self: Overrides = {
        clan: "Toreador",
        attached: [{ card: { id: "V1", name: vampire }, statics, tags: [], locked: false, usedThisPhase: false, counters: 0 }],
      };
      for (const card of ["Concert Tour", "Code of Samiel"]) {
        expect(open(card, board(self)), card).toBe(true);
      }
      // Control: the requirement really met closes it.
      expect(open("Concert Tour", board({ ...self, clan: "Daughter of Cacophony" }))).toBe(false);
    });
  }
});
