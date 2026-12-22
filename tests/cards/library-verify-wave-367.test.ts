/**
 * Requirement impersonation (docs/requirement-impersonation-design.md):
 * Mata Hari (200955) "You and Mata Hari can play cards requiring a sect
 * and/or clan as if she were of that required sect and/or clan"; Vidal
 * Jarbeaux (201446) "can meet the clan, sect, or non-infernal vampire trait
 * requirement to play any card. He can meet a given requirement only once
 * each game."
 *
 * Rulings: LSJ 20070708 / LSJ 20101013 / ANK 20190228 / ANK 20200705-2 /
 * RTR 20070707 (G00073): treated as such for all effects of THAT card only,
 * never for effects the card has from being in play. LSJ 20050119 (G00072):
 * not for cards not played normally. LSJ 20050526: her title makes her a
 * titled vampire of the sect. ANK 20180723: Call the Great Beast at capacity
 * above 10 burns her and the card is put into play; less: counters equal to
 * her capacity. LSJ 20071109 / LSJ 20110611 / LSJ 20050225: not applicable
 * (contract choice, Orun/Aye, burn options of cards already in play).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { controllerMeetsRequirements, impersonatedKinds, meetsRequirements } from "../../src/cards/effects/compile.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CT = "Call the Great Beast";
const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const alice = (s: GameState) => s.seats.find((x) => x.id === "Alice")!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const spec = (name: string) => cardSpecs.find((s) => s.name === name)!;
const noClan = (o: Partial<CardSpec>): CardSpec => { const { requiresClan: _c, ...rest } = spec(CT); return { ...rest, ...o } as CardSpec; };

function walkTo(engine: VtesEngine, prefix: string, limit = 40): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function make(mode: "all" | "once" | null, over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  const v = find(state, "V1")!;
  Object.assign(v, { clan: "Ravnos", sect: "independent", capacity: 6, blood: 5, ...over });
  if (mode) {
    v.attached.push({
      card: { id: "V1", name: mode === "all" ? "Mata Hari (G4)" : "Vidal Jarbeaux (G5)" },
      locked: false, usedThisPhase: false, statics: { impersonatesRequirements: mode }, tags: [],
    });
  }
  alice(state).hand.push({ id: "ctgb", name: CT });
  alice(state).library = [{ id: "f1", name: "Conditioning" }, { id: "f2", name: "Celerity" }];
  return { state, engine: new VtesEngine(state, testRegistry), v };
}

function play(engine: VtesEngine, state: GameState): void {
  expect(walkTo(engine, `play:${CT}`)).toBe(true);
  runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith(`play:${CT}`))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp || dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("Mata Hari — plays clan/sect cards as if of that clan (G00073)", () => {
  it("a non-Baali Mata Hari is offered Call the Great Beast; the same Ravnos without her is not", () => {
    expect(walkTo(make("all").engine, `play:${CT}`, 6)).toBe(true);
    expect(walkTo(make(null).engine, `play:${CT}`, 6)).toBe(false);
  });

  it("ANK 20180723: capacity above 10 — she burns and the card is put into play as a vampire", () => {
    const { state, engine } = make("all", { capacity: 11 });
    play(engine, state);
    expect(find(state, "V1")).toBeUndefined();
    expect(find(state, "ctgb")?.kind).toBe("vampire");
    expect(find(state, "ctgb")?.capacity).toBe(9);
  });

  it("ANK 20180723: capacity 6 — the card is on her with 6 counters", () => {
    const { state, engine } = make("all");
    play(engine, state);
    const entry = find(state, "V1")!.attached.find((p) => p.card.id === "ctgb");
    expect(entry?.counters).toBe(6);
  });

  it("ANK 20180723 / LSJ 20101013: she cannot add counters later — the ritual is the card's in-play effect", () => {
    const { state, engine } = make("all");
    play(engine, state);
    expect(walkTo(engine, `act:${CT}:ctgb:ritual`, 8)).toBe(false);
  });

  it("every time: impersonation by Mata Hari is never spent", () => {
    const { v } = make("all");
    expect(impersonatedKinds(v, spec(CT))).toEqual(["clan"]);
    v.impersonationUsed = ["clan", "sect"];
    expect(meetsRequirements(v, spec(CT))).toBe(true);
  });

  it("LSJ 20050119 (G00072): a card not played normally gets no impersonation (strict)", () => {
    const { v } = make("all");
    expect(meetsRequirements(v, spec(CT))).toBe(true);
    expect(meetsRequirements(v, spec(CT), true)).toBe(false);
  });

  it("a requirement she does not impersonate (title, capacity) still binds her", () => {
    const { v } = make("all");
    const titled = { ...spec(CT), requiresClan: ["Baali"], requiresTitle: ["prince" as const] };
    expect(meetsRequirements(v, titled)).toBe(false);
    v.title = "prince";
    expect(meetsRequirements(v, titled)).toBe(true);
  });

  it("she does not impersonate Infernal, Black Hand or Seraph traits (only Vidal does)", () => {
    const { v } = make("all");
    expect(meetsRequirements(v, noClan({ requiresBlackHand: true }))).toBe(false);
    expect(meetsRequirements(v, noClan({ requiresSeraph: true }))).toBe(false);
    expect(meetsRequirements(v, noClan({ requiresInfernal: true }))).toBe(false);
  });

  it("LSJ 20050526: a sect requirement is met as that sect (her title keeps her titled)", () => {
    const { v } = make("all");
    v.title = "bishop";
    const camSect = noClan({ requiresSect: ["camarilla" as const], requiresTitled: true });
    expect(meetsRequirements(v, camSect)).toBe(true);
    v.title = null;
    expect(meetsRequirements(v, camSect)).toBe(false);
  });

  it("\"You and Mata Hari\": a controlled-sect/clan requirement is met through her", () => {
    const need = { requiresControlledClan: ["Baali"] };
    const withHer = make("all");
    const without = make(null);
    expect(controllerMeetsRequirements(withHer.state, "Alice", need)).toBe(true);
    expect(controllerMeetsRequirements(without.state, "Alice", need)).toBe(false);
    const locked = make("all");
    locked.v.inTorpor = true; // must be READY (not in torpor)
    expect(controllerMeetsRequirements(locked.state, "Alice", need)).toBe(false);
  });
});

describe("Vidal Jarbeaux — each requirement once a game (G00073)", () => {
  it("meets the clan requirement of Call the Great Beast; recorded as spent when the card is played", () => {
    const { state, engine, v } = make("once");
    expect(v.impersonationUsed).toBeUndefined();
    play(engine, state);
    expect(find(state, "V1")!.impersonationUsed).toEqual(["clan"]);
  });

  it("a second clan-requiring card is NOT offered after the clan impersonation is spent", () => {
    const { state, engine } = make("once");
    alice(state).hand.push({ id: "ctgb2", name: CT });
    play(engine, state);
    expect(find(state, "V1")!.impersonationUsed).toEqual(["clan"]);
    expect(walkTo(engine, "play:Call the Great Beast", 8)).toBe(false);
  });

  it("another requirement kind is still available (sect after clan), once only", () => {
    const { v } = make("once");
    v.impersonationUsed = ["clan"];
    const sectCard = noClan({ requiresSect: ["camarilla" as const] });
    expect(meetsRequirements(v, sectCard)).toBe(true);
    v.impersonationUsed = ["clan", "sect"];
    expect(meetsRequirements(v, sectCard)).toBe(false);
  });

  it("a card printing a clan AND a sect needs both unused", () => {
    const { v } = make("once");
    const both = { ...spec(CT), requiresSect: ["camarilla" as const] };
    expect(impersonatedKinds(v, both).sort()).toEqual(["clan", "sect"]);
    v.impersonationUsed = ["sect"];
    expect(meetsRequirements(v, both)).toBe(false);
    v.impersonationUsed = [];
    expect(meetsRequirements(v, both)).toBe(true);
  });

  it("a non-infernal trait (Black Hand, Seraph) can be met once; Infernal never", () => {
    const { v } = make("once");
    const bh = noClan({ requiresBlackHand: true });
    expect(meetsRequirements(v, bh)).toBe(true);
    v.impersonationUsed = ["blackhand"];
    expect(meetsRequirements(v, bh)).toBe(false);
    expect(meetsRequirements(v, noClan({ requiresSeraph: true }))).toBe(true);
    expect(meetsRequirements(v, noClan({ requiresInfernal: true }))).toBe(false);
  });

  it("a requirement he meets natively is not spent", () => {
    const { state, engine } = make("once", { clan: "Baali" });
    play(engine, state);
    expect(find(state, "V1")!.impersonationUsed ?? []).toEqual([]);
  });

  it("without the ability a Ravnos never meets the Baali clan requirement (positive control above)", () => {
    expect(meetsRequirements(make(null).v, spec(CT))).toBe(false);
  });
});
