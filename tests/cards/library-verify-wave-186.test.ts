/**
 * Wave 186 — slave table derived from the printed text (Gargoyles), and
 * stored cards: each goes to its OWNER's ash heap when the holder leaves
 * play [LSJ 20021128]; The Erciyes Fragments (100656) removes them from the
 * game instead ("When that card is burned, remove it from the game
 * instead").
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { slaveOfClan } from "../../src/cards/effects/slaves.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

interface Raw {
  name: string;
  clans?: string[];
  card_text?: string;
}

describe("slave table vs the printed Gargoyle text", () => {
  const raw = JSON.parse(readFileSync("data/vtes-raw.json", "utf8")) as Raw[];
  const gargoyles = raw.filter((c) => (c.clans ?? []).includes("Gargoyle"));

  it("every Gargoyle that prints a slave trait is in the table with the printed clan", () => {
    expect(gargoyles.length).toBeGreaterThan(10);
    let slaves = 0;
    for (const c of gargoyles) {
      const m = /(Tremere antitribu|Tremere)\s+slave/i.exec(c.card_text ?? "");
      if (!m) continue;
      slaves++;
      expect(slaveOfClan(c.name), c.name).toBe(m[1]!.toLowerCase() === "tremere" ? "Tremere" : "Tremere antitribu");
    }
    // Pin the count so the loop cannot pass vacuously (14 at v0.13.85).
    expect(slaves).toBe(15);
  });

  it("a Gargoyle that prints no slave trait is NOT a slave", () => {
    for (const c of gargoyles) {
      if (/slave/i.test((c.card_text ?? "").replace(/Master of Slaves/i, ""))) continue;
      expect(slaveOfClan(c.name), c.name).toBeUndefined();
    }
  });

  it("the seven newly added names", () => {
    for (const n of ["Chalcedony (G6)", "Grotesque (G6)", "Porphyry (G6)", "Verbruch (G5)"]) {
      expect(slaveOfClan(n), n).toBe("Tremere");
    }
    for (const n of ["Chaundice (G4)", "Fustuk (G5)", "Sheela Na Gig (G5)"]) {
      expect(slaveOfClan(n), n).toBe("Tremere antitribu");
    }
  });
});

function inPlay(id: string, name: string, stored: NonNullable<PermanentInPlay["stored"]>): PermanentInPlay {
  const h = testRegistry[name]!;
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
    stored,
  };
}
const inAsh = (s: GameState, seat: number, id: string): boolean =>
  (s.seats[seat]!.ashHeap ?? []).some((c) => c.id === id);
const anywhereInAsh = (s: GameState, id: string): boolean => s.seats.some((_, i) => inAsh(s, i, id));

describe("stored cards when the holder is burned", () => {
  it("LSJ 20021128: Maabara's stored card goes to ITS OWNER's ash heap, not the holder's", () => {
    const state = threeSeatGame(); // Alice → Bob → Carol
    state.seats[0]!.permanents.push(
      inPlay("mb", "Maabara", [
        { id: "own", name: "Blood Doll", owner: "Bob" },
        { id: "mine", name: "Vessel", owner: "Alice" },
        { id: "noowner", name: "Vessel" },
      ]),
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.burnPermanent("mb");
    expect(inAsh(state, 1, "own")).toBe(true); // Bob's card → Bob's heap
    expect(inAsh(state, 0, "own")).toBe(false);
    expect(inAsh(state, 0, "mine")).toBe(true);
    // No recorded owner: falls back to the holder's owner (unchanged).
    expect(inAsh(state, 0, "noowner")).toBe(true);
    expect(inAsh(state, 0, "mb")).toBe(true);
  });

  it("The Erciyes Fragments: the card on it is REMOVED FROM THE GAME, not filed", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(
      inPlay("ef", "The Erciyes Fragments", [{ id: "x", name: "Vessel", owner: "Bob" }]),
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.burnPermanent("ef");
    expect(anywhereInAsh(state, "x")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "x")).toBe(true);
    // The Fragments themselves are an ordinary card: they are filed.
    expect(inAsh(state, 0, "ef")).toBe(true);
  });

  it("negative control: a card on Maabara is filed normally, not removed", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(inPlay("mb", "Maabara", [{ id: "x", name: "Vessel", owner: "Bob" }]));
    new VtesEngine(state, testRegistry).burnPermanent("mb");
    expect(inAsh(state, 1, "x")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame")).toBe(false);
  });
});

describe("The Erciyes Fragments — a card played from it is removed once burned", () => {
  const asPlayed: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

  function setup(holderName: string): GameState {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(
      inPlay("st", holderName, [{ id: "tm", name: "Tribute to the Master", owner: "Bob" }]),
    );
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    return state;
  }

  it("played from the Fragments: removed from the game, in no ash heap", () => {
    const state = setup("The Erciyes Fragments");
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Tribute to the Master"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!.id], ...asPlayed]);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Tribute to the Master")).toBe(true);
    expect(anywhereInAsh(state, "tm")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "tm")).toBe(true);
  });
});
