/**
 * Inscription (100989) — ruling assertions (wave 185). Complements wave-144.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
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

function game(hand: Array<{ id: string; name: string }>, extra?: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { tha: "basic" }, blood: 4, clan: "Toreador" });
  state.seats[0]!.hand.push({ id: "ins", name: "Inscription" }, ...hand);
  extra?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Inscription — ruling assertions", () => {
  it("ANK 20230822: the receiving vampire need not meet the stored card's requirements (Banu Haqim card on a Toreador)", () => {
    const { engine } = game([{ id: "hm", name: "Hunger of Marduk" }]);
    const play = ids(engine).find((i) => i.startsWith("play:Inscription"))!;
    runTrace(engine, [["Alice", play], ...undirected]);
    expect(ids(engine)).toContain("choice:Inscription:ins:fillStore:hand:hm");
  });

  it("ANK 20230816-2: ...but must meet all requirements except [tha] to use it (negative: clan still blocks)", () => {
    // covered positively by wave-144 "does not waive the card's OTHER requirements"; here the
    // matching positive: a Banu Haqim bearer with no [tha] may use a Tremere card.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4, clan: "Banu Haqim" });
    find(state, "V1").attached.push({
      card: { id: "ins", name: "Inscription" }, locked: false, usedThisPhase: false,
      statics: { inscriptionLevel: "basic" }, tags: ["Inscription"],
      stored: [{ id: "hm", name: "Hunger of Marduk" }], storedFaceUp: true,
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const seen: string[] = [];
    for (let i = 0; i < 12 && engine.decision(); i++) {
      const dp = engine.decision()!;
      for (const o of dp.options) if (o.id.startsWith("play:Hunger of Marduk")) seen.push(o.id);
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(seen.length).toBeGreaterThan(0);
  });

  it("LSJ 20031116: the vampire playing Inscription needs only [tha] (a Toreador with [tha] may play it); without [tha] it is not offered", () => {
    const a = game([{ id: "tv", name: "Theft of Vitae" }]);
    expect(ids(a.engine).some((i) => i.startsWith("play:Inscription"))).toBe(true);
    const b = game([{ id: "tv", name: "Theft of Vitae" }], (s) => { find(s, "V1").disciplines = {}; });
    expect(ids(b.engine).some((i) => i.startsWith("play:Inscription"))).toBe(false);
  });

  it("LSJ 20090824 / LSJ 20051121 / LSJ 20050313: Inscription goes only on the acting vampire — no other-minion target, ever", () => {
    const { engine } = game([{ id: "tv", name: "Theft of Vitae" }], (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: { tha: "basic" } }));
    });
    const plays = ids(engine).filter((i) => i.startsWith("play:Inscription"));
    expect(plays.length).toBeGreaterThan(0);
    // one option per acting vampire; the minion named in the id is the actor and the bearer
    for (const p of plays) expect(p).toMatch(/:(V1|V2):/);
    const perActor = new Set(plays.map((p) => p.match(/:(V1|V2):/)![1]));
    expect(plays.length).toBe(perActor.size);
    runTrace(engine, [["Alice", plays.find((p) => p.includes(":V1:"))!], ...undirected]);
    runTrace(engine, [["Alice", "choice:Inscription:ins:fillStore:hand:tv"]]);
    const st = (engine as unknown as { state: GameState }).state;
    expect(find(st, "V1").attached.some((p) => p.card.id === "ins")).toBe(true);
    expect(find(st, "V2").attached.some((p) => p.card.id === "ins")).toBe(false);
  });

  it("ANK 20230408: the action stays an equip action regardless (announced as equip)", () => {
    const { state, engine } = game([{ id: "tv", name: "Theft of Vitae" }]);
    const play = ids(engine).find((i) => i.startsWith("play:Inscription"))!;
    runTrace(engine, [["Alice", play], ...undirected]);
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced" && e.cardName === "Inscription");
    expect(ev && ev.type === "ActionAnnounced" ? ev.cardTypes : undefined).toEqual(["equipment"]);
    expect(ev && ev.type === "ActionAnnounced" ? ev.acting : undefined).toBe("V1");
  });

  it("PIB 20121014: a stored combat card cannot be used outside combat (negative space)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4 });
    find(state, "V1").attached.push({
      card: { id: "ins", name: "Inscription" }, locked: false, usedThisPhase: false,
      statics: { inscriptionLevel: "basic" }, tags: ["Inscription"],
      stored: [{ id: "tv", name: "Theft of Vitae" }], storedFaceUp: true,
    });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("play:Theft of Vitae"))).toBe(false);
  });

  // ANK 20180627-1: NOT asserted yet — see hard-cases.md 3.989. Using a stored Rutor's
  // Hand through Inscription leaves V1 neither locked nor carrying the Hand, which looks
  // wrong; the "same card still playable from hand" and "Do not replace ignored" clauses
  // need a proper fixture. Item stays un-ticked.
});
