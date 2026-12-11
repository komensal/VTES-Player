/**
 * Wave 240 — directed target sets: Celestial Harmony, Marked Path, Poison the
 * Well of Life, Vaticination and Shadow Cast. Expectations come from printed
 * text, LSJ 20100527, PIB 20121031 and G00006, not from the old singleton model.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, actionTargetSeats, viewFor } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Mode = "basic" | "superior";

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const attached = (state: GameState, minion: string, card: string): PermanentInPlay | undefined =>
  find(state, minion).attached.find((p) => p.card.id === card);
const ground = (id: string, name = "Academic Hunting Ground"): PermanentInPlay => ({
  card: { id, name },
  locked: false,
  usedThisPhase: false,
  statics: {},
  tags: ["location", "huntingGround"],
});
const otherLocation = (id: string): PermanentInPlay => ({
  ...ground(id),
  card: { id, name: "Papillon" },
  tags: ["location"],
});

function passive(engine: VtesEngine): void {
  const dp = engine.decision()!;
  const choice = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options[0];
  if (!choice) throw new Error("no legal choice");
  engine.choose(choice.id);
}

function resolveUnblocked(engine: VtesEngine, play: string, seats = ["Alice", "Bob", "Carol"]): void {
  const round = () => seats.map((seat) => [seat, "pass"] as [string, string]);
  runTrace(engine, [
    ["Alice", play],
    ...round(), // as played
    ...round(), // announce
    ...round(), // A
    ...round(), // C → resolve
  ]);
}

function latestAnnouncement(state: GameState, cardName: string) {
  const event = [...state.eventLog].reverse().find((e) =>
    e.type === "ActionAnnounced" && e.cardName === cardName);
  if (event?.type !== "ActionAnnounced") throw new Error(`no announcement for ${cardName}`);
  return event;
}

/** Celestial superior targets {Alice,Bob,Carol}; attach the requested card,
 * round-trip the save, then return to the minion phase. */
function attachmentAfterAllHands(
  name: "Marked Path" | "Shadow Cast",
  mode: Mode,
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 6,
    disciplines: { aus: "superior", obf: "superior", obl: "superior", qui: "superior" },
  });
  state.seats[0]!.hand = [
    { id: "ch", name: "Celestial Harmony" },
    { id: "att", name },
  ];
  const engine = new VtesEngine(state, testRegistry);
  resolveUnblocked(engine, "play:Celestial Harmony:superior:V1:ch");
  expect(actionTargetSeats(latestAnnouncement(state, "Celestial Harmony"))).toEqual([
    "Alice", "Bob", "Carol",
  ]);
  // Each hand has zero or one card at this point, so every owner shows none.
  for (const seat of ["Alice", "Bob", "Carol"]) {
    const dp = engine.decision()!;
    expect(dp.seat).toBe(seat);
    engine.choose("choice:Celestial Harmony:ch:showHandAllButOne:none");
  }
  expect(engine.decision()?.window).toBe("action.afterResolution");
  const available = ids(engine);
  if (name === "Marked Path") {
    expect(available.some((id) => id.startsWith("play:Marked Path:basic"))).toBe(true);
    expect(available.some((id) => id.startsWith("play:Marked Path:superior"))).toBe(true);
  } else {
    expect(available.some((id) => id.startsWith("play:Shadow Cast:basic"))).toBe(false);
    expect(available.some((id) => id.startsWith("play:Shadow Cast:superior"))).toBe(true);
  }
  runTrace(engine, [
    ["Alice", `play:${name}:${mode}:V1:att`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  expect(attached(state, "V1", "att")?.againstSeats).toEqual(["Alice", "Bob", "Carol"]);
  expect(attached(state, "V1", "att")?.againstSeat).toBe("Bob");

  // againstSeats is ordinary serializable state, not transient handler memory.
  const restored = JSON.parse(JSON.stringify(state)) as GameState;
  expect(attached(restored, "V1", "att")?.againstSeats).toEqual(["Alice", "Bob", "Carol"]);
  Object.assign(find(restored, "V1"), { locked: false, playedSinceUnlock: [] });
  restored.seats[0]!.hand.push({ id: "pw", name: "Poison the Well of Life" });
  restored.seats[0]!.permanents.push(ground("hgA", "Slum Hunting Ground"));
  restored.seats[1]!.permanents.push(ground("hgB"));
  restored.seats[2]!.permanents.push(ground("hgC", "Asylum Hunting Ground"));
  return { state: restored, engine: new VtesEngine(restored, testRegistry) };
}

/** Play Poison through the start of Bob's block opportunity. */
function poisonToBlock(
  state: GameState,
  engine: VtesEngine,
  mode: Mode,
): DecisionPoint {
  const play = ids(engine).find((id) => id.startsWith(`play:Poison the Well of Life:${mode}`));
  if (!play) throw new Error(`no ${mode} Poison option: ${ids(engine).join(", ")}`);
  runTrace(engine, [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
  ]);
  const dp = engine.decision()!;
  expect(dp.seat).toBe("Bob");
  expect(dp.options.some((o) => o.id.startsWith("block:"))).toBe(true);
  // Poison has +1 inherent stealth. Give M 1 intercept so additional stealth
  // is NEEDED (p. 26); at 0 intercept the ability is correctly not offered.
  state.eventLog.push({
    type: "InterceptModified",
    actionId: latestAnnouncement(state, "Poison the Well of Life").actionId,
    minion: "M",
    delta: 1,
    source: "fixture intercept",
  });
  engine.choose("block:M");
  return engine.decision()!;
}

for (const test of [
  { name: "Marked Path", mode: "superior" as const, amount: 2 },
  { name: "Shadow Cast", mode: "superior" as const, amount: 1 },
] as const) {
  it(`LSJ 20100527: ${test.name} ignores the bearer's controller when comparing target sets`, () => {
    const positive = attachmentAfterAllHands(test.name, test.mode);
    poisonToBlock(positive.state, positive.engine, "superior");
    expect(actionTargetSeats(latestAnnouncement(positive.state, "Poison the Well of Life"))).toEqual([
      "Bob", "Carol",
    ]);
    const ability = `ability:${test.name}:att:stealth`;
    // Original {Alice,Bob,Carol} and current {Bob,Carol} match after Alice is
    // ignored — the ruling's exact Marked Path example.
    expect(ids(positive.engine)).toContain(ability);
    positive.engine.choose(ability);
    expect(positive.state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === test.name && e.delta === test.amount)).toBe(true);
    expect(attached(positive.state, "V1", "att")).toBeUndefined();

    const negative = attachmentAfterAllHands(test.name, test.mode);
    poisonToBlock(negative.state, negative.engine, "basic");
    // A singleton at Bob is NOT the same set as {Bob,Carol}.
    expect(actionTargetSeats(latestAnnouncement(negative.state, "Poison the Well of Life"))).toEqual(["Bob"]);
    expect(ids(negative.engine)).not.toContain(ability);
    expect(attached(negative.state, "V1", "att")).toBeDefined();
  });
}

it("Marked Path basic also burns for exactly +1 stealth, never +2", () => {
  const game = attachmentAfterAllHands("Marked Path", "basic");
  poisonToBlock(game.state, game.engine, "superior");
  game.engine.choose("ability:Marked Path:att:stealth");
  expect(game.state.eventLog.some((e) =>
    e.type === "StealthModified" && e.source === "Marked Path" && e.delta === 1)).toBe(true);
  expect(game.state.eventLog.some((e) =>
    e.type === "StealthModified" && e.source === "Marked Path" && e.delta === 2)).toBe(false);
});

/** A successful Ambush queues combat before ActionResolved. The after-
 * resolution cards must not become playable until that combat has ended. */
function afterSuccessfulCombat(name: "Marked Path" | "Shadow Cast"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 6,
    disciplines: name === "Marked Path" ? { obf: "superior" } : { obl: "superior" },
  });
  Object.assign(find(state, "M"), { locked: true, blood: 6, capacity: 6 });
  state.seats[0]!.hand = [
    { id: "am", name: "Ambush" },
    { id: "att", name },
  ];
  const engine = new VtesEngine(state, testRegistry);
  resolveUnblocked(engine, "play:Ambush:basic:V1:M:am");
  let sawCombat = false;
  for (let i = 0; i < 150; i++) {
    if (state.frames.some((f) => f.kind === "combat")) {
      sawCombat = true;
      expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(false);
      expect(ids(engine).some((id) => id.startsWith(`play:${name}`))).toBe(false);
    }
    if (engine.decision()?.window === "action.afterResolution") break;
    passive(engine);
  }
  expect(sawCombat).toBe(true);
  expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
  expect(engine.decision()?.window).toBe("action.afterResolution");
  return { state, engine };
}

for (const ruling of ["PIB 20150915", "LSJ 19981028", "ANK 20190425"]) {
  for (const name of ["Marked Path", "Shadow Cast"] as const) {
    it(`${ruling}: ${name} is played after every combat but still during the successful action`, () => {
      const game = afterSuccessfulCombat(name);
      expect(ids(game.engine).some((id) => id.startsWith(`play:${name}:superior`))).toBe(true);
      runTrace(game.engine, [
        ["Alice", `play:${name}:superior:V1:att`],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      expect(attached(game.state, "V1", "att")?.againstSeats).toEqual(["Bob"]);
    });
  }
}

describe("Celestial Harmony target announcement", () => {
  it("basic directs at only the chosen Methuselah; the other seat cannot block", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { aus: "basic" }, blood: 3 });
    state.seats[0]!.hand = [{ id: "ch", name: "Celestial Harmony" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Celestial Harmony:basic:V1:Bob:ch"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(actionTargetSeats(latestAnnouncement(state, "Celestial Harmony"))).toEqual(["Bob"]);
    expect(engine.decision()?.seat).toBe("Bob");
    expect(ids(engine).some((id) => id.startsWith("block:"))).toBe(true);
    engine.choose("pass");
    expect(engine.decision()?.seat).toBe("Carol");
    expect(ids(engine).some((id) => id.startsWith("block:"))).toBe(false);
  });
});

function poisonGame(mode: Mode): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  // Alice → Bob → Carol → Dave. Dave is deliberately not a superior target.
  state.seats.push({
    ...state.seats[2]!,
    id: "Dave",
    minions: [makeMinion("D", "Dave")],
    hand: [],
    library: [],
    uncontrolled: [],
    crypt: [],
    permanents: [],
  });
  Object.assign(find(state, "V1"), { blood: 4, disciplines: { qui: mode } });
  state.seats[0]!.hand = [{ id: "pw", name: "Poison the Well of Life" }];
  state.seats[0]!.permanents.push(ground("hgA", "Slum Hunting Ground"));
  state.seats[1]!.permanents.push(ground("hgB"));
  state.seats[2]!.permanents.push(ground("hgC", "Asylum Hunting Ground"));
  state.seats[3]!.permanents.push(otherLocation("locD"));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Poison the Well of Life", () => {
  it("basic offers only other Methuselahs' grounds, burns the announced one and has +1 stealth", () => {
    const { state, engine } = poisonGame("basic");
    const options = ids(engine);
    expect(options).toContain("play:Poison the Well of Life:basic:V1:hgB:pw");
    expect(options).toContain("play:Poison the Well of Life:basic:V1:hgC:pw");
    expect(options.some((id) => id.includes(":hgA:"))).toBe(false);
    expect(options.some((id) => id.includes(":locD:"))).toBe(false);
    resolveUnblocked(engine, "play:Poison the Well of Life:basic:V1:hgB:pw", ["Alice", "Bob", "Carol", "Dave"]);
    expect(actionTargetSeats(latestAnnouncement(state, "Poison the Well of Life"))).toEqual(["Bob"]);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "hgB")).toBe(false);
    expect(state.seats[2]!.permanents.some((p) => p.card.id === "hgC")).toBe(true);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "hgA")).toBe(true);
    expect(state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === "Poison the Well of Life" && e.delta === 1)).toBe(true);
  });

  it("superior serializes every target, admits both defenders and only those defenders, then burns all", () => {
    const { state, engine } = poisonGame("superior");
    const play = "play:Poison the Well of Life:superior:V1:hgB,hgC:pw";
    expect(ids(engine)).toContain(play);
    expect(ids(engine).some((id) => id.includes(":hgA"))).toBe(false);
    runTrace(engine, [
      ["Alice", play],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
      ["Alice", "pass"],
    ]);
    const announced = latestAnnouncement(state, "Poison the Well of Life");
    expect(announced.targetPermanents).toEqual(["hgB", "hgC"]);
    expect(announced.targetSeats).toEqual(["Bob", "Carol"]);
    expect(viewFor(state, "Dave").action?.targetSeats).toEqual(["Bob", "Carol"]);

    expect(engine.decision()?.seat).toBe("Bob");
    expect(ids(engine).some((id) => id.startsWith("block:"))).toBe(true);
    engine.choose("pass");
    expect(engine.decision()?.seat).toBe("Carol");
    expect(ids(engine).some((id) => id.startsWith("block:"))).toBe(true);
    engine.choose("pass");
    expect(engine.decision()?.seat).toBe("Dave");
    expect(ids(engine).some((id) => id.startsWith("block:"))).toBe(false);
    runTrace(engine, [
      ["Dave", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
    ]);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "hgB")).toBe(false);
    expect(state.seats[2]!.permanents.some((p) => p.card.id === "hgC")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "hgA")).toBe(true);
    expect(state.seats[3]!.permanents.some((p) => p.card.id === "locD")).toBe(true);
  });

  it("burns only the announced set; a ground entering later is not added", () => {
    const { state, engine } = poisonGame("superior");
    runTrace(engine, [
      ["Alice", "play:Poison the Well of Life:superior:V1:hgB,hgC:pw"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
    ]);
    state.seats[2]!.permanents = [ground("hgNew", "Park Hunting Ground")];
    runTrace(engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Dave", "pass"],
    ]);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "hgB")).toBe(false);
    expect(state.seats[2]!.permanents.map((p) => p.card.id)).toEqual(["hgNew"]);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "hgA")).toBe(true);
  });

  it("offers neither mode with only your own ground, and requires Quietus", () => {
    const { state, engine } = poisonGame("superior");
    state.seats[1]!.permanents = [];
    state.seats[2]!.permanents = [];
    expect(ids(engine).some((id) => id.startsWith("play:Poison the Well of Life"))).toBe(false);
    state.seats[1]!.permanents.push(ground("hgB"));
    expect(ids(engine).some((id) => id.startsWith("play:Poison the Well of Life:superior"))).toBe(true);
    find(state, "V1").disciplines = {};
    expect(ids(engine).some((id) => id.startsWith("play:Poison the Well of Life"))).toBe(false);
  });
});

describe("Vaticination", () => {
  it("PIB 20121031: the replacement drawn after the cross-hand discard is not shown", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "True Brujah", blood: 4 });
    state.seats[0]!.hand = [
      { id: "v", name: "Vaticination" },
      { id: "a1", name: "Conditioning" },
    ];
    state.seats[1]!.hand = [
      { id: "b1", name: "Deflection" },
      { id: "b2", name: "Conditioning" },
    ];
    state.seats[1]!.library = [{ id: "replacement", name: "Deflection" }];
    state.seats[2]!.hand = [{ id: "n1", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    resolveUnblocked(engine, "play:Vaticination:basic:V1:v");

    const announced = latestAnnouncement(state, "Vaticination");
    expect(announced.targetSeats).toEqual(["Alice", "Bob", "Carol"]);
    expect(state.eventLog.some((e) =>
      e.type === "StealthModified" && e.source === "Vaticination" && e.delta === 3)).toBe(true);
    const reveal = state.eventLog.find((e) => e.type === "CardsRevealed");
    if (reveal?.type !== "CardsRevealed") throw new Error("no hand reveal");
    expect(reveal.to).toBe("Alice");
    expect(new Set(reveal.cards)).toEqual(new Set(["a1", "b1", "b2", "n1"]));
    expect(reveal.cards).not.toContain("v");

    const options = ids(engine);
    for (const card of ["a1", "b1", "b2", "n1"]) {
      expect(options).toContain(`choice:Vaticination:v:peekDiscard:${card}`);
    }
    engine.choose("choice:Vaticination:v:peekDiscard:b1");
    expect(state.seats[1]!.ashHeap?.some((c) => c.id === "b1")).toBe(true);
    expect(state.seats[1]!.hand.map((c) => c.id)).toEqual(["b2", "replacement"]);
    expect(state.eventLog.some((e) => e.type === "CardDrawn" && e.cardId === "replacement")).toBe(true);
    // There is exactly one look, taken before the discard and replacement.
    const reveals = state.eventLog.filter((e) => e.type === "CardsRevealed");
    expect(reveals).toHaveLength(1);
    expect(reveals[0]!.cards).not.toContain("replacement");
    expect(state.knowledge?.["Alice"] ?? []).not.toContain("replacement");
  });

  it("requires a True Brujah even though its effect has no Discipline icon", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "v", name: "Vaticination" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("play:Vaticination"))).toBe(false);
    find(state, "V1").clan = "True Brujah";
    expect(ids(engine).some((id) => id.startsWith("play:Vaticination"))).toBe(true);
  });
});
