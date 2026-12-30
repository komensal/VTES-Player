/**
 * Wave 538 — Inceptor. Official text: "Unique master. Put this card on a
 * vampire of capacity 1, and put three cards from your hand, ash heap or
 * library on this card, face up but out of play. This vampire may play other
 * copies of these cards as if he or she had the Discipline required (if any)
 * at superior." Placement is in inceptor.test.ts and inceptor-attach-gate.
 *
 * // LSJ 20080205-2: not applicable — no stored card employs or recruits a
 * //   second card with its own Discipline requirement in this fixture; the
 * //   grant is per card name, so an associated card is a card of its own.
 * // LSJ 20060417: not applicable — the same ruling family as 20080205-2.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function inceptorOn(m: MinionState, ...stored: string[]): void {
  const spec = testRegistry["Inceptor"]!;
  expect(spec).toBeDefined();
  m.attached.push({
    card: { id: "inc", name: "Inceptor" }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: { playsStoredCopiesAsSuperior: true },
    tags: ["Inceptor"], stored: stored.map((name, i) => ({ id: `s${i}`, name })), storedFaceUp: true,
  });
}

function minion(disciplines: MinionState["disciplines"], ...stored: string[]): MinionState {
  const m = find(threeSeatGame(), "V1");
  m.disciplines = disciplines;
  if (stored.length > 0) inceptorOn(m, ...stored);
  return m;
}

const levels = (card: string, m: MinionState) => testRegistry[card]!.modesPlayableBy!(m);

describe("Inceptor (100969): copies of the stored cards", () => {
  it("LSJ 20090508: a copy of a stored card is playable at superior and at basic with no Discipline", () => {
    expect(levels("Conditioning", minion({}, "Conditioning"))).toEqual(["basic", "superior"]);
    expect(levels("Conditioning", minion({}))).toEqual([]);
  });

  it("only copies of the stored cards, not other cards of the same Discipline", () => {
    expect(levels("Conditioning", minion({}, "Deflection"))).toEqual([]);
  });

  it("LSJ 19980303: the vampire does not have the Discipline", () => {
    expect(disciplinesOf(minion({}, "Conditioning"))).toEqual({});
  });

  it("LSJ 20011217: meets only one requirement of a multi-Discipline card", () => {
    expect(levels("Under the Skin", minion({}, "Under the Skin"))).toEqual([]);
    expect(levels("Under the Skin", minion({ aus: "superior" }, "Under the Skin"))).toEqual(["basic", "superior"]);
    // The other requirement is met by his own basic level: basic only.
    expect(levels("Under the Skin", minion({ aus: "basic" }, "Under the Skin"))).toEqual(["basic"]);
    expect(levels("Under the Skin", minion({ aus: "superior" }))).toEqual([]);
  });

  it("LSJ 20020218: two 'as though' effects cannot jointly meet two missing Disciplines", () => {
    const m = minion({}, "Under the Skin");
    m.attached.push({
      card: { id: "ian", name: "Ian Forestal (G2)" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: { playsMissingDisciplines: true }, tags: [],
    });
    expect(levels("Under the Skin", m)).toEqual([]);
  });

  it("a Discipline the minion may not use stays barred, and so does superior under a ban", () => {
    const barred = minion({}, "Conditioning");
    barred.cannotUseDisciplines = ["dom"];
    expect(levels("Conditioning", barred)).toEqual([]);
    const noSup = minion({}, "Conditioning");
    noSup.attached.at(-1)!.statics = { playsStoredCopiesAsSuperior: true, noSuperiorCards: true };
    expect(levels("Conditioning", noSup)).toEqual(["basic"]);
  });

  it("a multi-Disciplines card: one borrowed clause per option", () => {
    const bonds = (...stored: string[]) => {
      const state = threeSeatGame();
      state.seats[0]!.hand = [{ id: "bb", name: "Break the Bonds" }];
      const v = find(state, "V1");
      v.sect = "anarch";
      v.disciplines = {};
      if (stored.length > 0) inceptorOn(v, ...stored);
      Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
      return ids(new VtesEngine(state, testRegistry)).filter((o) => o.startsWith("play:Break the Bonds:"));
    };
    expect(bonds()).toEqual([]);
    expect(bonds("Break the Bonds").length).toBeGreaterThan(0);
  });

  it("in a real bleed the copy in hand is offered at superior", () => {
    const offers = (...stored: string[]) => {
      const state = threeSeatGame();
      const v = find(state, "V1");
      v.disciplines = {};
      if (stored.length > 0) inceptorOn(v, ...stored);
      Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
      const e = new VtesEngine(state, testRegistry);
      e.choose(ids(e).find((o) => o.startsWith("bleed:"))!);
      for (let i = 0; i < 20 && !ids(e).some((o) => o.startsWith("play:Conditioning:")); i++) {
        if (!ids(e).includes("pass")) break;
        e.choose("pass");
      }
      return ids(e).filter((o) => o.startsWith("play:Conditioning:")).map((o) => o.split(":")[2]);
    };
    expect(offers("Conditioning")).toEqual(["basic", "superior"]);
    expect(offers()).toEqual([]);
  });

  it("end to end: Inceptor played from hand, three cards stored, another copy played at superior", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { capacity: 1, blood: 1, disciplines: {} });
    state.seats[0]!.hand = [
      { id: "inc", name: "Inceptor" },
      { id: "c1", name: "Conditioning" },
      { id: "c2", name: "Conditioning" },
      { id: "x1", name: "Deflection" },
      { id: "x2", name: "Telepathic Tracking" },
    ];
    Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1, unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
    const e = new VtesEngine(state, testRegistry);
    e.choose(ids(e).find((o) => o.startsWith("play:Inceptor:"))!);
    for (const card of ["c1", "x1", "x2"]) {
      for (let i = 0; i < 10 && !ids(e).some((o) => o.startsWith("choice:Inceptor:")); i++) e.choose("pass");
      e.choose(ids(e).find((o) => o.startsWith("choice:Inceptor:") && o.endsWith(`:hand:${card}`))!);
    }
    for (let i = 0; i < 40 && !ids(e).some((o) => o.startsWith("play:Conditioning:")); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x.startsWith("bleed:")) ?? o.find((x) => x === "pass") ?? o.find((x) => x === "end")!);
    }
    expect(ids(e).filter((o) => o.startsWith("play:Conditioning:")).map((o) => o.split(":")[2])).toEqual(["basic", "superior"]);
  });

  it("the three cards may come from hand, ash heap or library", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    v.capacity = 1;
    Object.assign(state.seats[0]!, {
      hand: [{ id: "h", name: "Conditioning" }],
      ashHeap: [{ id: "a", name: "Deflection" }],
      library: [{ id: "l", name: "Telepathic Tracking" }],
    });
    const e = new VtesEngine(state, testRegistry);
    e.putPermanentInPlay({ card: { id: "inc", name: "Inceptor" }, seat: "Alice", attachTo: "V1", statics: {}, tags: ["Inceptor"] });
    expect(ids(e).map((o) => o.split(":").slice(-2).join(":")).sort()).toEqual(["ashHeap:a", "hand:h", "library:l"]);
  });

  it("LSJ 20021128: if Inceptor leaves play, the cards on it are burned", () => {
    const state = threeSeatGame();
    inceptorOn(find(state, "V1"), "Conditioning", "Deflection");
    const e = new VtesEngine(state, testRegistry);
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("inc");
    e.decision();
    expect(state.seats[0]!.ashHeap?.map((c) => c.id).sort()).toEqual(["inc", "s0", "s1"]);
    expect(find(state, "V1").attached.some((p) => p.card.id === "inc")).toBe(false);
  });
});
