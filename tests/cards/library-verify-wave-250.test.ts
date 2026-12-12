/**
 * Wave 250 — priority Malkavian/Nosferatu crypt cards.
 * Official text and metadata: data/vtes-raw.json. rules:lookup prints no
 * direct rulings for these vampires; Larissa's group ruling G00117 cites
 * ANK 20231124 and LSJ 19970718 for its pre-resolution bleed window.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

function give(minion: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  minion.attached.push({
    card: { id: minion.id, name: cryptName },
    controller: minion.controller,
    owner: minion.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return minion;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}

describe("priority crypt metadata", () => {
  const cards = [
    [201534, "Aunt Linda (G6)", "Nosferatu", 4, null, undefined,
      { obf: "basic", pot: "superior" }, {}],
    [201536, "Baixinho (G6)", "Nosferatu", 3, null, undefined,
      { ani: "basic", obf: "basic" }, {}],
    [201537, "Belinde (G6)", "Nosferatu", 6, "prince", "Copenhagen",
      { ani: "basic", aus: "basic", pot: "basic", obf: "superior" }, {}],
    [201545, "The Dowager (G6)", "Nosferatu", 6, "primogen", undefined,
      { aus: "basic", pot: "basic", ani: "superior", obf: "superior" }, null],
    [201549, "Horace Radcliffe (G6)", "Nosferatu", 5, null, undefined,
      { obf: "basic", ani: "superior", pot: "superior" }, {}],
    [201553, "Larissa Moreira (G6)", "Nosferatu", 6, "primogen", undefined,
      { pot: "basic", ani: "superior", obf: "superior" }, {}],
    [201555, "Lenny Burkhead (G6)", "Nosferatu", 6, "primogen", undefined,
      { obf: "basic", pot: "basic", pre: "basic", ani: "superior" }, { bleed: 1 }],
    [201568, "Ryan (G6)", "Nosferatu", 4, null, undefined,
      { ani: "basic", obf: "basic", pot: "basic" }, {}],
    [201569, "Sully (G6)", "Malkavian", 4, null, undefined,
      { aus: "basic", dom: "basic", obf: "basic" }, {}],
    [201573, "Wauneka (G6)", "Nosferatu", 5, null, undefined,
      { ani: "basic", aus: "basic", obf: "basic", pot: "superior" }, {}],
  ] as const;

  it("imports the printed sect, title, capacity and disciplines without invented abilities", () => {
    for (const [id, name, clan, capacity, title, titleCity, disciplines, statics] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id, name, clan, capacity, sect: "camarilla", title, disciplines,
        hasUnimplementedAbility: false,
      });
      expect(card.titleCity).toBe(titleCity);
      if (statics !== null) expect(handlers[name]?.cryptEntry?.().statics).toEqual(statics);
    }
  });
});

function bleedFor(cryptName: string | null): number {
  const state = threeSeatGame();
  if (cryptName) give(find(state, "V1"), cryptName);
  const before = state.seats[1]!.pool;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 50 && engine.decision(); i++) {
    if (state.eventLog.some((event) => event.type === "ActionResolved")) break;
    const dp = engine.decision()!;
    const pick = dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "end") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  expect(state.eventLog.some((event) => event.type === "ActionResolved" && event.success)).toBe(true);
  return before - state.seats[1]!.pool;
}

describe("Lenny Burkhead (201555)", () => {
  it("printed text: has exactly +1 bleed over the unmodified control", () => {
    expect(bleedFor(null)).toBe(1);
    expect(bleedFor("Lenny Burkhead (G6)")).toBe(2);
  });
});

function larissaTiming() {
  const state = threeSeatGame();
  give(find(state, "V1"), "Larissa Moreira (G6)");
  state.seats[0]!.hand.push({ id: "ani", name: "Cats' Guidance" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  const beforeResolution = ids(engine).filter((id) => id.includes(":discardFor:bleed:"));
  const afterResolution: string[] = [];
  let resolved = false;
  for (let i = 0; i < 80; i++) {
    resolved ||= state.eventLog.some((event) => event.type === "ActionResolved");
    const action = state.frames.find((frame) => frame.kind === "action");
    if (action?.kind === "action" && action.step === "afterResolution") {
      afterResolution.push(...ids(engine).filter((id) => id.includes(":discardFor:bleed:")));
    }
    if (resolved && !action) break;
    const dp = engine.decision();
    if (!dp) break;
    const pick = dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "end");
    if (!pick) break;
    engine.choose(pick.id);
  }
  return { beforeResolution, afterResolution, resolved };
}

function larissaHuntOptions(): string[] {
  const state = threeSeatGame();
  const larissa = give(find(state, "V1"), "Larissa Moreira (G6)");
  larissa.blood = 2;
  state.seats[0]!.hand.push({ id: "ani", name: "Cats' Guidance" });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "hunt:V1"]]);
  return ids(engine).filter((id) => id.includes(":discardFor:bleed:"));
}

describe("Larissa Moreira (201553) group ruling G00117", () => {
  for (const ruling of ["ANK 20231124", "LSJ 19970718"]) {
    it(`${ruling}: the bleed increase is usable only during a bleed and before action resolution`, () => {
      const timing = larissaTiming();
      expect(timing.beforeResolution.some((id) => id.endsWith(":ani"))).toBe(true);
      expect(timing.resolved).toBe(true);
      expect(timing.afterResolution).toEqual([]);
      expect(larissaHuntOptions()).toEqual([]);
    });
  }
});
