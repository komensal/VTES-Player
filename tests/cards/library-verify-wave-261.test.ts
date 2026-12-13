/**
 * Wave 261 — priority precon Ventrue/Tremere crypt cards (group 6).
 * Official text and metadata: data/vtes-raw.json. rules:lookup prints no
 * card ruling for any of them; Alexa Draper carries the group rulings
 * G00022 and G00040.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
const ALEXA = "Alexa Draper (G6)";
const SYBREN = "Sybren van Oosten (G6)";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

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

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const sales = (engine: VtesEngine): string[] => ids(engine).filter((i) => i.includes(":discardFor:"));
const unlocks = (engine: VtesEngine): string[] => ids(engine).filter((i) => i.endsWith(":refUnlock"));

function passive(engine: VtesEngine): void {
  const dp = engine.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ??
    dp.options[0]!;
  runTrace(engine, [[dp.seat, pick.id]]);
}

function walk(engine: VtesEngine, stop: () => boolean, what: string): void {
  for (let i = 0; i < 150; i++) {
    if (stop()) return;
    if (!engine.decision()) break;
    passive(engine);
  }
  throw new Error(`never reached ${what}`);
}

const referendum = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "referendum");
  return f?.kind === "referendum" ? f : undefined;
};

/** Alice's V1 plays Anarchist Uprising; walk into the polling step. */
function toPolling(tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  give(v1(state), ALEXA);
  // The fixture already holds "c1", Conditioning (requires Dominate).
  state.seats[0]!.hand.push(
    { id: "au1", name: "Anarchist Uprising" },
    { id: "cg1", name: "Cats' Guidance" }, // Animalism: cannot pay
  );
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
  walk(engine, () => ids(engine).includes("vote:caller:for"), "polling");
  return { state, engine };
}

describe("priority precon crypt metadata (Ventrue and Tremere, G6)", () => {
  const cards = [
    [201529, ALEXA, "Ventrue", 8, "prince", "Melbourne", { for: "basic", pot: "basic", dom: "superior", pre: "superior" }],
    [201531, "Alice Chen (G6)", "Ventrue", 7, "prince", "Nairobi",
      { dom: "basic", obf: "basic", for: "superior", pre: "superior" }],
    [201539, "Brock Sterling (G6)", "Ventrue", 3, null, undefined, { for: "superior" }],
    [201541, "Chelsea Blake (G6)", "Ventrue", 5, null, undefined,
      { cel: "basic", for: "basic", pre: "basic", dom: "superior" }],
    [201550, "Horst von Brühl (G6)", "Ventrue", 6, "prince", "Mannheim",
      { aus: "basic", dom: "basic", pre: "basic", for: "superior" }],
    [201554, "Lauren (G6)", "Tremere", 4, null, undefined, { aus: "basic", dom: "basic", tha: "basic" }],
    [201556, "Lloyd Brooks (G6)", "Tremere", 6, "primogen", undefined,
      { aus: "basic", pot: "basic", dom: "superior", tha: "superior" }],
    [201557, "Madison (G6)", "Ventrue", 6, null, undefined, { dom: "superior", for: "superior", pre: "superior" }],
    [201562, "Naomi Stewart (G6)", "Ventrue", 5, null, undefined,
      { dom: "basic", for: "superior", pre: "superior" }],
    [201563, "Nassir (G6)", "Tremere", 4, null, undefined, { aus: "basic", tha: "superior" }],
    [201565, "Oshri Dahan (G6)", "Ventrue", 4, null, undefined, { dom: "basic", for: "basic", pre: "basic" }],
    [201566, "Patrik Söderberg (G6)", "Tremere", 5, null, undefined,
      { dom: "basic", for: "basic", tha: "basic", aus: "superior" }],
    [201567, "Rosalina Cortez (G6)", "Tremere", 3, null, undefined, { tha: "superior" }],
    [201570, SYBREN, "Ventrue", 7, "prince", "Rotterdam",
      { dom: "basic", tha: "basic", for: "superior", pre: "superior" }],
    [201572, "Trevon Parker (G6)", "Tremere", 6, null, undefined,
      { aus: "superior", dom: "superior", tha: "superior" }],
  ] as const;

  it("imports the printed clan, capacity, sect, title and disciplines", () => {
    for (const [id, name, clan, capacity, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id, name, clan, capacity, sect: "camarilla", title, disciplines,
        hasUnimplementedAbility: false,
      });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });

  it("invents no ability for the vampires that print only sect and title", () => {
    for (const [, name] of cards) {
      if (name === ALEXA || name === SYBREN) continue;
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      give(v1(state), name);
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      expect(ids(engine).filter((i) => i.startsWith("ability:")), name).toEqual([]);
    }
  });
});

describe("Alexa Draper (201529)", () => {
  it("printed text: discards a card requiring Dominate, and no other card, for +1 vote", () => {
    const { state, engine } = toPolling();
    expect(sales(engine).length).toBe(1);
    expect(sales(engine)[0]).toContain(":discardFor:votes:c1");
    runTrace(engine, [["Alice", sales(engine)[0]!]]);
    expect(state.seats[0]!.hand.some((c) => c.id === "c1")).toBe(false);
    walk(engine, () => state.eventLog.some((e) => e.type === "ReferendumResolved"), "the result");

    // The bought vote is one vote, on top of her prince's two.
    const cast = toPolling();
    runTrace(cast.engine, [["Alice", sales(cast.engine)[0]!]]);
    runTrace(cast.engine, [["Alice", "vote:V1:for"]]);
    const votes = referendum(cast.state)!.votes.filter((v) => v.minion === "V1");
    expect(votes.reduce((n, v) => n + v.count, 0)).toBe(1);
  });

  it("ANK 20220705: usable while locked, only once per referendum", () => {
    const { state, engine } = toPolling((s) => {
      s.seats[0]!.hand.push({ id: "dom2", name: "Conditioning" });
    });
    expect(v1(state).locked).toBe(true); // she took the political action
    expect(sales(engine).length).toBe(2);
    runTrace(engine, [["Alice", sales(engine)[0]!]]);
    expect(state.seats[0]!.hand.some((c) => c.name === "Conditioning")).toBe(true);
    expect(sales(engine)).toEqual([]);
  });

  it("PIB 20150105: not usable during a referendum that is automatically passing", () => {
    const { state, engine } = toPolling();
    expect(sales(engine).length).toBe(1);
    referendum(state)!.autoPass = true;
    expect(sales(new VtesEngine(state, testRegistry))).toEqual([]);
  });

  it("LSJ 19980107: an automatically passing referendum offers her no extra vote at any point", () => {
    const state = threeSeatGame();
    give(v1(state), ALEXA);
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    state.autoPassNextReferendum = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    for (let i = 0; i < 60 && !state.eventLog.some((e) => e.type === "ReferendumResolved"); i++) {
      expect(sales(engine)).toEqual([]);
      passive(engine);
    }
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(true);
  });
});

describe("Sybren van Oosten (201570)", () => {
  /** Carol's N votes `how`; returns the unlock offers at resolution. */
  function afterReferendum(opts: { caller: "sybren" | "other"; pass: boolean }) {
    const state = threeSeatGame();
    const sybren = v1(state);
    if (opts.caller === "sybren") {
      give(sybren, SYBREN);
    } else {
      const other = { ...structuredClone(sybren), id: "S", locked: true, attached: [] };
      state.seats[0]!.minions.push(give(other, SYBREN));
    }
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    w(state).title = "justicar";
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    walk(engine, () => ids(engine).includes("vote:caller:for"), "polling");
    runTrace(engine, [["Alice", "vote:caller:for"]]);
    if (!opts.pass) {
      walk(engine, () => ids(engine).includes("vote:W:against"), "Bob's vote");
      runTrace(engine, [["Bob", "vote:W:against"]]);
    }
    let offered: string[] = [];
    for (let i = 0; i < 60 && offered.length === 0 && engine.decision(); i++) {
      offered = unlocks(engine);
      if (offered.length === 0) passive(engine);
    }
    // The unlock is offered before the frame is popped and logged.
    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved") ?? referendum(state);
    expect(resolved).toMatchObject({ passed: opts.pass });
    return { state, engine, offered };
  }

  it("printed text: can unlock after a referendum he called passes", () => {
    const { state, engine, offered } = afterReferendum({ caller: "sybren", pass: true });
    expect(offered).toEqual([`ability:${SYBREN}:V1:refUnlock`]);
    expect(v1(state).locked).toBe(true);
    runTrace(engine, [["Alice", offered[0]!]]);
    expect(v1(state).locked).toBe(false);
  });

  it("is a 'can': declining leaves him locked", () => {
    const { state, engine } = afterReferendum({ caller: "sybren", pass: true });
    runTrace(engine, [["Alice", "pass"]]);
    expect(v1(state).locked).toBe(true);
  });

  it("is not offered after a referendum that fails", () => {
    expect(afterReferendum({ caller: "sybren", pass: false }).offered).toEqual([]);
  });

  it("is not offered after a referendum called by somebody else", () => {
    expect(afterReferendum({ caller: "other", pass: true }).offered).toEqual([]);
  });
});
