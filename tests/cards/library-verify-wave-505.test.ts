/**
 * Verification wave 505 — Gift of Proteus [100827]: the number of cards is
 * announced with the action [PIB 20150428]; group G00095 (play as if from
 * hand): LSJ 20081126, LSJ 20050118, LSJ 20060106.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((seat) => seat.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((c) => c.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const stored = (s: GameState) => find(s, "V1").attached.find((p) => p.card.id === "g1")?.stored?.map((c) => c.id);
function passUntil(engine: VtesEngine, stop: (id: string) => boolean): void {
  for (let i = 0; i < 30 && !ids(engine).some(stop); i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}
const fill = (id: string): boolean => id.includes(":fillStore:");

function gangrel(state: GameState): void {
  Object.assign(find(state, "V1"), { clan: "Gangrel", disciplines: { pro: "superior" }, blood: 4 });
}

/** Alice holds the Gift, two Protean cards and Conditioning. */
function game(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  gangrel(state);
  const alice = seatOf(state, "Alice");
  alice.hand.push(
    { id: "g1", name: "Gift of Proteus" },
    { id: "em", name: "Earth Meld" },
    { id: "so", name: "Sonar" },
  );
  alice.library = [{ id: "em2", name: "Earth Meld" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function announce(engine: VtesEngine, n: number): void {
  const opt = ids(engine).find((i) => i.startsWith(`play:Gift of Proteus:basic:V1:${n}:`));
  expect(opt, ids(engine).join(", ")).toBeDefined();
  engine.choose(opt!);
}

describe("Gift of Proteus (100827): announced number", () => {
  it("PIB 20150428: the number is announced, up to the Protean cards held", () => {
    const { engine } = game();
    const offers = ids(engine).filter((i) => i.startsWith("play:Gift of Proteus"));
    expect(offers.map((i) => i.split(":")[4])).toEqual(["0", "1", "2"]);
  });

  it("PIB 20150428: the replacement drawn for the Gift cannot be put on it", () => {
    const { state, engine } = game();
    announce(engine, 2);
    passUntil(engine, fill);
    expect(seatOf(state, "Alice").hand.map((c) => c.id)).toContain("em2");
    expect(ids(engine)).toEqual([
      "choice:Gift of Proteus:g1:fillStore:hand:em",
      "choice:Gift of Proteus:g1:fillStore:hand:so",
    ]);
  });

  it("PIB 20150428: the declared number must be put on, no more and no fewer", () => {
    const { state, engine } = game();
    announce(engine, 1);
    passUntil(engine, fill);
    // No "put no more" answer while one is still owed.
    expect(ids(engine)).not.toContain("choice:Gift of Proteus:g1:fillStore:none");
    engine.choose("choice:Gift of Proteus:g1:fillStore:hand:so");
    expect(ids(engine).some(fill)).toBe(false);
    expect(stored(state)).toEqual(["so"]);
    expect(seatOf(state, "Alice").hand.map((c) => c.id)).toContain("em");
  });

  it("PIB 20150428: with fewer cards available at resolution, all of them go on", () => {
    const { state, engine } = game();
    announce(engine, 2);
    const alice = seatOf(state, "Alice");
    alice.hand = alice.hand.filter((c) => c.id !== "so");
    passUntil(engine, fill);
    engine.choose("choice:Gift of Proteus:g1:fillStore:hand:em");
    expect(ids(engine).some(fill)).toBe(false);
    expect(stored(state)).toEqual(["em"]);
  });

  it("requires a Gangrel, and a vampire holds only one", () => {
    const { state } = game();
    const offered = (s: GameState): boolean =>
      ids(new VtesEngine(s, testRegistry)).some((i) => i.startsWith("play:Gift of Proteus"));
    expect(offered(structuredClone(state))).toBe(true);
    const brujah = structuredClone(state);
    find(brujah, "V1").clan = "Brujah";
    expect(offered(brujah)).toBe(false);
    const holder = structuredClone(state);
    find(holder, "V1").attached.push({
      card: { id: "g9", name: "Gift of Proteus" }, locked: false, usedThisPhase: false,
      statics: {}, tags: ["Gift of Proteus"], stored: [], storedFaceUp: false,
    });
    expect(offered(holder)).toBe(false);
  });

  it("is a +1 stealth action", () => {
    const { state, engine } = game();
    announce(engine, 1);
    passUntil(engine, fill);
    expect(
      state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1 && e.source === "Gift of Proteus"),
    ).toBe(true);
  });

  it("announcing zero leaves it empty, so it burns", () => {
    const { state, engine } = game();
    announce(engine, 0);
    passUntil(engine, fill);
    expect(ids(engine)).toEqual(["choice:Gift of Proteus:g1:fillStore:none"]);
    engine.choose(ids(engine)[0]!);
    expect(find(state, "V1").attached.some((p) => p.card.id === "g1")).toBe(false);
  });
});

/** The Gift already on V1 with one card; Carol's vampire hunts and Alice
 *  (her prey) may react with the stored Sonar. */
function sonarGame(fromHand = false): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  gangrel(state);
  if (fromHand) seatOf(state, "Alice").hand.push({ id: "so2", name: "Sonar" });
  find(state, "V1").attached.push({
    card: { id: "g1", name: "Gift of Proteus" },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["Gift of Proteus"],
    stored: [{ id: "so", name: "Sonar" }, { id: "em", name: "Earth Meld" }],
    storedFaceUp: false,
  } satisfies PermanentInPlay);
  seatOf(state, "Carol").minions.push(makeMinion("C1", "Carol", { blood: 2 }));
  seatOf(state, "Bob").hand.push({ id: "di", name: "Direct Intervention" });
  seatOf(state, "Alice").library = [{ id: "l1", name: "Conditioning" }];
  const tf = state.frames[0]!;
  if (tf.kind === "turn") tf.seat = "Carol";
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:C1");
  passUntil(engine, (i) => i === "block:V1");
  engine.choose("block:V1");
  passUntil(engine, (i) => i.startsWith("play:Sonar"));
  return { state, engine };
}

describe("Gift of Proteus (100827): playing from it (G00095)", () => {
  it("LSJ 20081126: 'do not replace' on a stored card is ignored", () => {
    const { state, engine } = sonarGame();
    const hand = seatOf(state, "Alice").hand.length;
    engine.choose(ids(engine).find((i) => i.startsWith("play:Sonar:superior"))!);
    for (let i = 0; i < 3; i++) engine.choose("pass");
    expect(seatOf(state, "Alice").hand.length).toBe(hand);
    expect(seatOf(state, "Alice").delayedDraws).toBe(0);
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" ? (tf.drawAfterTurn ?? []) : ["?"]).toEqual([]);
  });

  it("control: the same Sonar played from hand does wait for the turn to end", () => {
    const { state, engine } = sonarGame(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Sonar:superior") && i.endsWith(":so2"))!);
    for (let i = 0; i < 3; i++) engine.choose("pass");
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" ? tf.drawAfterTurn : []).toEqual(["Alice"]);
  });

  it("LSJ 20050118: a stored card is not offered to discard", () => {
    const state = sonarGame().state;
    state.frames.length = 1;
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Alice";
      tf.phase = "discard";
      tf.discardActionsLeft = 1;
    }
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("discard:") && i.endsWith("c1"))).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("discard:") && /:(so|em)$/.test(i))).toBe(false);
  });

  it("LSJ 20060106: a card played from it can be cancelled as played", () => {
    const { state, engine } = sonarGame();
    engine.choose(ids(engine).find((i) => i.startsWith("play:Sonar:superior"))!);
    passUntil(engine, (i) => i.startsWith("play:Direct Intervention"));
    engine.choose(ids(engine).find((i) => i.startsWith("play:Direct Intervention"))!);
    passUntil(engine, (i) => i.startsWith("block:") || i === "end");
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Sonar")).toBe(true);
    expect(stored(state)).toEqual(["em"]);
  });
});
