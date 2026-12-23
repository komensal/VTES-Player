/** Consecration Rites (wave 412): "Requires a ready archbishop, priscus,
 *  cardinal or regent. +1 stealth action. Put this card on a location you
 *  control. You may burn this card to cause an action directed at the
 *  location to fail." docs/consecration-rites-design.md */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Consecration Rites";
const loc = (id: string, name = "Forest of Shadows") => ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });

function board(title: string | null, locations: [number, string][] = [[0, "fs"]]) {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  Object.assign(state.seats[0]!.minions[0]!, { title, blood: 5, capacity: 7, locked: false });
  state.seats[0]!.hand = [{ id: "cr", name: CARD }];
  for (const [seat, id] of locations) state.seats[seat]!.permanents.push(loc(id, seat === 0 && id !== "fs" ? "Secure Haven" : id === "fs" ? "Forest of Shadows" : "Living Manse") as never);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offered = (e: VtesEngine) => (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`play:${CARD}`)).map((o) => o.id);
function pass(e: VtesEngine) {
  const dp = e.decision()!;
  e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
}
/** Alice plays the card on `target`; walks passes until the action is done. */
function play(e: VtesEngine, state: GameState, target: string) {
  const id = offered(e).find((o) => o.includes(`:${target}:`));
  if (!id) throw new Error(`not offered on ${target}: ${offered(e).join(" ")}`);
  e.choose(id);
  for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(e);
}
const alicePerm = (s: GameState) => s.seats[0]!.permanents.find((p) => p.card.name === CARD);

describe("Consecration Rites — requirement and target", () => {
  it("requires a ready archbishop, priscus, cardinal or regent (positive control)", () => {
    for (const title of ["archbishop", "priscus", "cardinal", "regent"]) {
      expect(offered(board(title).engine).length, title).toBeGreaterThan(0);
    }
  });
  it("is not offered to an untitled vampire, nor to a bishop or prince", () => {
    for (const title of [null, "bishop", "prince", "justicar"]) {
      expect(offered(board(title).engine), String(title)).toEqual([]);
    }
  });
  it("is not offered with no location you control; another Methuselah's location does not count", () => {
    expect(offered(board("cardinal", []).engine)).toEqual([]);
    expect(offered(board("cardinal", [[1, "bobloc"]]).engine)).toEqual([]);
  });
  it("one option per location you control, none for another's", () => {
    const { engine } = board("cardinal", [[0, "fs"], [0, "fs2"], [1, "bobloc"]]);
    const ids = offered(engine);
    expect(ids.some((o) => o.includes(":fs:"))).toBe(true);
    expect(ids.some((o) => o.includes(":fs2:"))).toBe(true);
    expect(ids.some((o) => o.includes("bobloc"))).toBe(false);
  });
});

describe("Consecration Rites — put on the location", () => {
  it("+1 stealth action: it enters play on the location, tagged to it", () => {
    const { state, engine } = board("cardinal");
    play(engine, state, "fs");
    const p = alicePerm(state);
    expect(p).toBeDefined();
    expect(p!.tags).toContain("onCard:fs");
    expect(state.seats[0]!.hand.some((c) => c.id === "cr")).toBe(false);
  });
  it("burns with the location it is on", () => {
    const { state, engine } = board("cardinal", [[0, "fs"], [0, "fs2"]]);
    play(engine, state, "fs");
    expect(alicePerm(state)).toBeDefined();
    (engine as any).burnPermanent("fs", true);
    expect(alicePerm(state)).toBeUndefined();
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs2")).toBe(true);
  });
  it("ANK 20210124: a location gone by resolution fizzles the action (no card in play)", () => {
    const { state, engine } = board("cardinal");
    const id = offered(engine)[0]!;
    engine.choose(id);
    state.seats[0]!.permanents = state.seats[0]!.permanents.filter((p) => p.card.id !== "fs");
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(engine);
    expect(alicePerm(state)).toBeUndefined();
  });
  it("ANK 20210124: a location no longer yours by resolution fizzles the action too", () => {
    const { state, engine } = board("cardinal");
    engine.choose(offered(engine)[0]!);
    const stolen = state.seats[0]!.permanents.find((p) => p.card.id === "fs")!;
    state.seats[0]!.permanents = state.seats[0]!.permanents.filter((p) => p.card.id !== "fs");
    state.seats[1]!.permanents.push(stolen);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(engine);
    expect(alicePerm(state)).toBeUndefined();
  });
});

describe("Consecration Rites — burn to fail an action directed at the location", () => {
  const FAIL = `ability:${CARD}:cr:fail`;
  function inPlay(locations: [string, string][] = [["fs", "Forest of Shadows"]], on = "fs") {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    for (const [id, name] of locations) state.seats[0]!.permanents.push(loc(id, name) as never);
    const engine = new VtesEngine(state, testRegistry);
    engine.putPermanentInPlay({ card: { id: "cr", name: CARD }, seat: "Alice", controller: "Alice", attachTo: null, statics: {}, tags: [CARD, `onCard:${on}`] });
    return { state, engine };
  }
  const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
  function walk(e: VtesEngine, id: string) {
    for (let i = 0; i < 16; i++) {
      const dp = e.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id === id)) return true;
      const p = dp.options.find((o) => o.id === "pass");
      if (!p) return false;
      e.choose(p.id);
    }
    return false;
  }

  it("fails an action directed at that location: the action ends, the card burns, the location survives", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(true);
    engine.choose(FAIL);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "cr")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(true);
  });
  it("without using it, the burn succeeds (positive control: the location is burned)", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) pass(engine);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "cr")).toBe(false); // burned with it
  });
  it("not offered for an action directed at ANOTHER location of yours", () => {
    const { engine } = inPlay([["fs", "Forest of Shadows"], ["sh", "Secure Haven"]], "sh");
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(false);
  });
  it("not offered for an action that is not directed at the location (a bleed)", () => {
    const { engine } = inPlay();
    engine.choose("bleed:W");
    expect(walk(engine, FAIL)).toBe(false);
  });
  it("ANK 20260316 / LSJ 20041022: not usable while a block is being attempted, nor after a block", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    // positive control: before any block it is offered, and so is the block
    let blocked = false;
    for (let i = 0; i < 16 && !blocked; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id === "block:V1")) { expect(dp.options.map((o) => o.id)).toContain(FAIL); engine.choose("block:V1"); blocked = true; break; }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(blocked).toBe(true);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      expect(ids(engine)).not.toContain(FAIL);
      pass(engine);
    }
  });
  // ANK 20221205, ANK 20220118, RTR 20180719, ANK 20211015, LSJ 20070219: not applicable —
  // they describe the generic failAction machinery (end-of-action modifiers, NRA, no block)
  // shared with every fail card (Ahrimane Protectorate, Abombwe), not this card's clauses.
});
