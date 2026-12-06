/**
 * Inscription (100989) — docs/inscription-design.md.
 *
 * "[tha] Put this equipment on a ready vampire and put a card that requires
 * Blood Sorcery [tha] from your hand on it (face up, out of play; this acting
 * vampire pays the cost of that card). The vampire with this equipment can
 * burn this equipment to use the basic Blood Sorcery ability of that card.
 * [THA] As above, but … the superior Blood Sorcery [THA] ability."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

const undirected: Array<[string, string]> = [
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

function inscription(level: "basic" | "superior", stored: Array<{ id: string; name: string }>): PermanentInPlay {
  return {
    card: { id: "ins", name: "Inscription" },
    locked: false,
    usedThisPhase: false,
    statics: { inscriptionLevel: level },
    tags: ["Inscription"],
    stored,
    storedFaceUp: true,
  };
}

/** Walk a bleed into a combat and return the play options seen on the way. */
function combatOffers(state: GameState, name: string): string[] {
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const seen: string[] = [];
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision();
    if (!dp) break;
    for (const o of dp.options) if (o.id.startsWith(`play:${name}`) && !seen.includes(o.id)) seen.push(o.id);
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return seen;
}

describe("Inscription — putting a card on it", () => {
  function game() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { tha: "basic" }, blood: 4 });
    state.seats[0]!.hand.push(
      { id: "ins", name: "Inscription" },
      { id: "bf", name: "Blood Fury" }, // [tha] combat, costs 1 blood
      { id: "tv", name: "Theft of Vitae" }, // [tha] combat, free
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("is an equip action; the fill takes ONE Blood Sorcery card, mandatory, and the vampire pays its cost", () => {
    const { state, engine } = game();
    const play = ids(engine).find((i) => i.startsWith("play:Inscription"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!], ...undirected]);
    const fill = ids(engine);
    // Blood Sorcery cards only: Conditioning ([dom]) is the negative control.
    expect(fill).toContain("choice:Inscription:ins:fillStore:hand:bf");
    expect(fill).toContain("choice:Inscription:ins:fillStore:hand:tv");
    expect(fill.some((i) => i.endsWith(":c1"))).toBe(false);
    // "put a card … on it" is not optional.
    expect(fill.some((i) => i.endsWith(":none"))).toBe(false);

    runTrace(engine, [["Alice", "choice:Inscription:ins:fillStore:hand:bf"]]);
    const entry = find(state, "V1").attached.find((p) => p.card.id === "ins");
    expect(entry?.stored?.map((c) => c.id)).toEqual(["bf"]);
    expect(entry?.storedFaceUp).toBe(true); // face up
    expect(find(state, "V1").blood).toBe(3); // Blood Fury's 1 blood, paid now
    expect(state.seats[0]!.hand.some((c) => c.id === "bf")).toBe(false);
    // ONE card: no second fill question.
    expect(ids(engine).some((i) => i.includes("fillStore"))).toBe(false);
  });

  it("does not offer a card the acting vampire cannot afford", () => {
    const { state, engine } = game();
    find(state, "V1").blood = 1;
    state.seats[0]!.hand.push({ id: "btw", name: "Blood to Water" }); // [tha], costs 2
    const play = ids(engine).find((i) => i.startsWith("play:Inscription"))!;
    runTrace(engine, [["Alice", play], ...undirected]);
    const fill = ids(engine);
    expect(fill).toContain("choice:Inscription:ins:fillStore:hand:tv");
    expect(fill).toContain("choice:Inscription:ins:fillStore:hand:bf"); // 1 blood: affordable
    expect(fill).not.toContain("choice:Inscription:ins:fillStore:hand:btw"); // 2 blood: not
  });
});

describe("Inscription — burning it to use the card", () => {
  function table(level: "basic" | "superior") {
    const state = threeSeatGame();
    // V1 has NO Blood Sorcery: the holder lends it.
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4 });
    find(state, "V1").attached.push(inscription(level, [{ id: "tv", name: "Theft of Vitae" }]));
    return state;
  }

  it("offers only the holder's level of the stored card, to its bearer", () => {
    const basic = combatOffers(table("basic"), "Theft of Vitae");
    expect(basic.length).toBeGreaterThan(0);
    expect(basic.every((o) => o.includes(":basic:") && o.includes(":V1:"))).toBe(true);
    const superior = combatOffers(table("superior"), "Theft of Vitae");
    expect(superior.length).toBeGreaterThan(0);
    expect(superior.every((o) => o.includes(":superior:"))).toBe(true);
  });

  it("is offered to nobody but the bearer", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4 });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: {} }));
    find(state, "V2").attached.push(inscription("basic", [{ id: "tv", name: "Theft of Vitae" }]));
    expect(combatOffers(state, "Theft of Vitae")).toEqual([]);
  });

  it("burns the Inscription, costs nothing more, and leaves the card in the ash heap", () => {
    const state = table("basic");
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    let played = false;
    for (let i = 0; i < 12 && !played; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opt = dp.options.find((o) => o.id.startsWith("play:Theft of Vitae"));
      if (opt) { engine.choose(opt.id); played = true; break; }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(played).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ins")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PermanentBurned")).toBe(true);
    // Theft of Vitae is free anyway; the point is nothing was taken twice.
    expect(find(state, "V1").blood).toBe(4);
    // Never in hand, so nothing is drawn to replace it.
    expect(state.seats[0]!.hand.map((c) => c.id)).toEqual(["c1"]);
  });

  it("does not waive the card's OTHER requirements (a clan requirement still applies)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4, clan: "Toreador" });
    // Cauldron of Blood requires Tremere; the Blood Sorcery half is lent.
    find(state, "V1").attached.push(inscription("basic", [{ id: "cb", name: "Cauldron of Blood" }]));
    expect(combatOffers(state, "Cauldron of Blood")).toEqual([]);
  });
});

describe("Inscription — an ACTION card on it", () => {
  it("is announced as that action, offered only in the minion phase, and is not paid for again", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4 });
    find(state, "V1").attached.push(inscription("basic", [{ id: "rh", name: "Rutor's Hand" }]));
    const engine = new VtesEngine(state, testRegistry);
    const offer = ids(engine).filter((i) => i.startsWith("play:Rutor's Hand"));
    expect(offer.length).toBeGreaterThan(0);
    expect(offer.every((o) => o.includes(":basic:") && o.includes(":V1"))).toBe(true);
    runTrace(engine, [["Alice", offer[0]!]]);
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    // Rutor's Hand costs 1 blood; that was paid when it was put on.
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ins")).toBe(false);
  });
});
