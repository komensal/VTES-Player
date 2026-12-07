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

  it("Hunger of Marduk 'Only usable before range is determined': offered at before-range, never once RangeSet is on record (stored through Inscription too)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 6, strength: 1, clan: "Banu Haqim" });
    Object.assign(find(state, "M"), { blood: 6, strength: 1 });
    find(state, "V1").attached.push({
      card: { id: "ins", name: "Inscription" }, locked: false, usedThisPhase: false,
      statics: { inscriptionLevel: "basic" }, tags: ["Inscription"],
      stored: [{ id: "hm", name: "Hunger of Marduk" }], storedFaceUp: true,
    } as never);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    let before = 0;
    let after = 0;
    for (let i = 0; i < 60 && engine.decision(); i++) {
      const dp = engine.decision()!;
      const rangeKnown = state.eventLog.some((e) => e.type === "RangeSet");
      const offered = dp.options.some((o) => o.id.startsWith("play:Hunger of Marduk"));
      if (offered) { if (rangeKnown) after++; else before++; }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(before).toBeGreaterThan(0);  // positive control: it IS offered before range
    expect(after).toBe(0);              // the printed restriction
    expect(state.eventLog.some((e) => e.type === "RangeSet")).toBe(true); // the walk did get past range
  });

  // ANK 20180627-1 — three clauses, each written from the ruling's own sentence.
  const libCards = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
  const stored = (name: string, id: string) => ({
    card: { id: "ins", name: "Inscription" }, locked: false, usedThisPhase: false,
    statics: { inscriptionLevel: "basic" }, tags: ["Inscription"],
    stored: [{ id, name }], storedFaceUp: true,
  });

  it("ANK 20180627-1 (a): 'Do not replace' is ignored when Inscription is played — Mirror Walk put on it is replaced at once", () => {
    const { state, engine } = game([{ id: "mw", name: "Mirror Walk" }], (s) => { s.seats[0]!.library.push(...libCards(20)); });
    const play = ids(engine).find((i) => i.startsWith("play:Inscription"))!;
    runTrace(engine, [["Alice", play], ...undirected]);
    runTrace(engine, [["Alice", "choice:Inscription:ins:fillStore:hand:mw"]]);
    const seat = (engine as unknown as { state: GameState }).state.seats[0]!;
    expect(seat.delayedDrawsDiscard ?? 0).toBe(0);          // no "until your next discard phase" draw recorded
    expect(seat.hand.length).toBe(7);                        // p. 7: drawn up to hand size at once, not at the discard phase
    expect(seat.hand.some((c) => c.id === "mw" || c.id === "ins")).toBe(false);
  });

  it("ANK 20180627-1 (b): 'Do not replace' is ignored when the stored card is used — nothing deferred, nothing drawn", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: {}, blood: 4, clan: "Toreador" });
    find(state, "V1").attached.push(stored("Mirror Walk", "mw") as never);
    state.seats[0]!.library.push(...libCards(5));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const used = ids(engine).find((i) => i.startsWith("play:Mirror Walk:basic:V1:mw")) ?? "";
    expect(used).not.toBe("");
    const handBefore = state.seats[0]!.hand.length;
    const libBefore = state.seats[0]!.library.length;
    runTrace(engine, [["Alice", used]]);
    const st = (engine as unknown as { state: GameState }).state;
    expect(st.seats[0]!.delayedDrawsDiscard ?? 0).toBe(0);
    expect(st.seats[0]!.hand.length).toBe(handBefore);
    expect(st.seats[0]!.library.length).toBe(libBefore);
    expect(find(st, "V1").attached.some((p) => p.card.id === "ins")).toBe(false); // burned to use it
  });

  it("ANK 20180627-1 (c): a stored action (Rutor's Hand) is not 'played normally' — a hand copy stays playable; the actor locks and the Hand lands locked", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { tha: "basic" }, blood: 4, clan: "Toreador" });
    find(state, "V1").attached.push(stored("Rutor's Hand", "rh") as never);
    state.seats[0]!.hand.push({ id: "rh2", name: "Rutor's Hand" });
    const engine = new VtesEngine(state, testRegistry);
    const offered = ids(engine);
    expect(offered).toContain("play:Rutor's Hand:basic:V1:rh");   // from the Inscription
    expect(offered).toContain("play:Rutor's Hand:basic:V1:rh2");  // from the hand: the same card is still playable
    runTrace(engine, [["Alice", "play:Rutor's Hand:basic:V1:rh"]]);
    for (let i = 0; i < 40 && engine.decision(); i++) {
      if (state.eventLog.some((e) => e.type === "ActionResolved")) break;
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    const v1 = find(state, "V1");
    expect(v1.attached.map((p) => p.card.id)).toEqual(["rh"]);  // Inscription burned, Hand attached
    expect(v1.attached[0]!.locked).toBe(true);                   // "put this card on this vampire, locked"
    expect(v1.locked).toBe(true);                                // the action locked the actor
    expect(state.seats[0]!.hand.some((c) => c.id === "rh2")).toBe(true); // hand copy untouched
  });
});
