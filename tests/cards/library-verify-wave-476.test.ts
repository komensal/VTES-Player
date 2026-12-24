/**
 * Wave 476 — Ensconced (100648). "[vis] [ACTION] +1 stealth action. Put this
 * card on a location and unlock this vampire. While this vampire is ready,
 * their controller can burn this card during an action directed at the
 * attached location to have the action fail, and the acting minion and this
 * vampire enter combat. [VIS] [REACTION] Only usable during an action
 * directed at a location. This vampire unlocks, the action fails, and the
 * acting minion and this vampire enter combat."
 * Rulings: LSJ 20070217 (the action continues until the end of combat),
 * LSJ 20070214-2 (the action fails anyway), G00156 ANK 20260316 / LSJ
 * 20041022 (not while a block is attempted or after one succeeded),
 * G00157 (ANK 20221205, ANK 20220118, RTR 20180719, ANK 20211015, LSJ
 * 20070219 — generic failed-action machinery, not this card's clauses).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Ensconced";
const FAIL = `ability:${CARD}:en:fail`;
const loc = (id: string, name = "Forest of Shadows") => ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const minion = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function pass(e: VtesEngine) {
  const dp = e.decision()!;
  e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
}
/** Passes until `id` is offered (true) or the chance is gone (false). */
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
/** Steps passively until the action is done; true if a combat frame showed up. */
function finish(state: GameState, e: VtesEngine): boolean {
  let combat = false;
  for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay"); i++) {
    if (state.frames.some((f) => f.kind === "combat")) combat = true;
    if (!e.decision()) break;
    pass(e);
  }
  return combat;
}

/** Bob's turn. Alice's Ensconced sits on her location `on`; V1 is its vampire. */
function inPlay(opts: { on?: string; locations?: [string, string][]; v1?: Record<string, unknown> } = {}) {
  const on = opts.on ?? "fs";
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind === "turn") tf.seat = "Bob";
  for (const [id, name] of opts.locations ?? [["fs", "Forest of Shadows"]]) state.seats[0]!.permanents.push(loc(id, name) as never);
  Object.assign(minion(state, "V1"), { blood: 5, capacity: 7, ...(opts.v1 ?? {}) });
  const engine = new VtesEngine(state, testRegistry);
  engine.putPermanentInPlay({
    card: { id: "en", name: CARD }, seat: "Alice", controller: "Alice", attachTo: null, statics: {},
    tags: [CARD, `onCard:${on}`], linkedMinion: "V1",
  } as never);
  return { state, engine };
}

describe("Ensconced — burn to fail an action directed at the attached location", () => {
  it("fails the action, burns the card, keeps the location, and the acting minion fights this vampire", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(true);
    engine.choose(FAIL);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "en")).toBe(false);
    expect(finish(state, engine)).toBe(true); // the combat happened
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(true); // the burn failed
  });
  it("positive control: without using it, the burn succeeds (and burns the card with the location)", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(finish(state, engine)).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "en")).toBe(false);
  });
  it("\"While this vampire is ready\": a LOCKED vampire is still ready (positive control); one in torpor is not", () => {
    const locked = inPlay({ v1: { locked: true } });
    locked.engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(locked.engine, FAIL)).toBe(true);
  });
  it("negative: not offered while this vampire is in torpor (not ready) (not ready)", () => {
    const { engine } = inPlay({ v1: { inTorpor: true } });
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(false);
  });
  it("negative: not offered for an action directed at ANOTHER location", () => {
    const { engine } = inPlay({ on: "sh", locations: [["fs", "Forest of Shadows"], ["sh", "Secure Haven"]] });
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(false);
  });
  it("negative: not offered for an action that is not directed at the location (a bleed)", () => {
    const { engine } = inPlay();
    engine.choose("bleed:W");
    expect(walk(engine, FAIL)).toBe(false);
  });
  it("G00156 ANK 20260316 / LSJ 20041022: not usable while a block is being attempted, nor after a block", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    let blocked = false;
    for (let i = 0; i < 16 && !blocked; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id === "block:V1")) {
        expect(dp.options.map((o) => o.id)).toContain(FAIL); // positive control: before the block
        engine.choose("block:V1");
        blocked = true;
        break;
      }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(blocked).toBe(true);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      expect(ids(engine)).not.toContain(FAIL);
      pass(engine);
    }
  });
  it("LSJ 20070217: the action still continues until the end of combat; the acting minion stays the same", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(true);
    engine.choose(FAIL);
    let seen = false;
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      if (state.frames.some((f) => f.kind === "combat")) {
        const af = state.frames.find((f) => f.kind === "action");
        expect(af, "the action frame is still on the stack during the combat").toBeDefined();
        expect((af as { acting: string }).acting).toBe("W");
        seen = true;
      }
      if (!engine.decision()) break;
      pass(engine);
    }
    expect(seen).toBe(true);
  });
  it("LSJ 20070214-2: the action fails anyway (the location survives the combat)", () => {
    const { state, engine } = inPlay();
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, FAIL)).toBe(true);
    engine.choose(FAIL);
    finish(state, engine);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(true);
  });
  // ANK 20221205, ANK 20220118, RTR 20180719, ANK 20211015,
  // LSJ 20070219: not applicable — generic failAction machinery shared with
  // every fail card, not clauses of this card.
});

describe("Ensconced — [vis] action: put on a location and unlock this vampire", () => {
  function board(level: "basic" | "none" = "basic", locations: [number, string][] = [[1, "bobloc"]]) {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(minion(state, "V1"), { blood: 5, capacity: 7, locked: false, disciplines: level === "basic" ? { vis: "basic" } : {} });
    state.seats[0]!.hand = [{ id: "en", name: CARD }];
    for (const [seat, id] of locations) state.seats[seat]!.permanents.push(loc(id, id === "bobloc" ? "Secure Haven" : "Forest of Shadows") as never);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const playIds = (e: VtesEngine) => ids(e).filter((o) => o.startsWith(`play:${CARD}:`));
  it("is offered on ANY Methuselah's location (not only one you control), one option per location", () => {
    const { engine } = board("basic", [[0, "own"], [1, "bobloc"]]);
    const p = playIds(engine);
    expect(p.some((o) => o.includes(":own:"))).toBe(true);
    expect(p.some((o) => o.includes(":bobloc:"))).toBe(true);
  });
  it("negative: not offered with no location in play, nor to a vampire without [vis]", () => {
    expect(playIds(board("basic", []).engine)).toEqual([]);
    expect(playIds(board("none").engine)).toEqual([]);
  });
  it("puts the card on the chosen location, linked to this vampire, and unlocks him", () => {
    const { state, engine } = board();
    const play = playIds(engine).find((o) => o.includes(":bobloc:"))!;
    engine.choose(play);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(engine);
    const entry = state.seats[0]!.permanents.find((p) => p.card.name === CARD);
    expect(entry).toBeDefined();
    expect(entry!.tags).toContain("onCard:bobloc");
    expect(entry!.linkedMinion).toBe("V1");
    expect(minion(state, "V1").locked).toBe(false);
  });
  it("burns with the location it is on", () => {
    const { state, engine } = board();
    engine.choose(playIds(engine).find((o) => o.includes(":bobloc:"))!);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) pass(engine);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === CARD)).toBe(true);
    (engine as any).burnPermanent("bobloc", true);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === CARD)).toBe(false);
  });
});

describe("Ensconced — [VIS] reaction", () => {
  const REACT = (e: VtesEngine) => ids(e).find((o) => o.startsWith(`play:${CARD}:superior`) || o.startsWith(`play:${CARD}:`) && o.includes("react"));
  function react(level: "basic" | "superior", locked = false) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    state.seats[0]!.permanents.push(loc("fs") as never);
    state.seats[0]!.hand = [{ id: "en", name: CARD }];
    Object.assign(minion(state, "V1"), { blood: 5, capacity: 7, locked, awake: locked, disciplines: { vis: level } });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function offer(e: VtesEngine): string | undefined {
    for (let i = 0; i < 16; i++) {
      const dp = e.decision();
      if (!dp) return undefined;
      const hit = dp.options.find((o) => o.id.startsWith(`play:${CARD}:`));
      if (hit) return hit.id;
      const p = dp.options.find((o) => o.id === "pass");
      if (!p) return undefined;
      e.choose(p.id);
    }
    return undefined;
  }
  it("superior: offered during an action directed at a location; the (awakened, locked) vampire unlocks, the action fails, they fight", () => {
    const { state, engine } = react("superior", true);
    engine.choose("act:Forest of Shadows:fs:burn:W");
    const id = offer(engine);
    expect(id, "reaction offered").toBeDefined();
    engine.choose(id!);
    expect(finish(state, engine)).toBe(true);
    expect(minion(state, "V1").locked).toBe(false); // unlocked as the card resolved
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "fs")).toBe(true); // the burn failed
  });
  it("negative: a plain LOCKED vampire cannot react at all (it can only unlock if awake)", () => {
    const { state, engine } = react("superior", true);
    minion(state, "V1").awake = false;
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(offer(engine)).toBeUndefined();
  });
  it("negative: basic [vis] cannot play the [VIS] reaction (positive control above is superior)", () => {
    const { engine } = react("basic");
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(offer(engine)).toBeUndefined();
  });
  it("G00156 ANK 20260316 / LSJ 20041022: not usable once a block is being attempted (positive control: offered before it)", () => {
    const { state, engine } = react("superior");
    engine.choose("act:Forest of Shadows:fs:burn:W");
    let blocked = false;
    for (let i = 0; i < 16 && !blocked; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id === "block:V1")) {
        expect(dp.options.some((o) => o.id.startsWith("play:" + CARD + ":"))).toBe(true);
        engine.choose("block:V1");
        blocked = true;
        break;
      }
      engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(blocked).toBe(true);
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      expect(ids(engine).some((o) => o.startsWith("play:" + CARD + ":"))).toBe(false);
      pass(engine);
    }
  });
  it("negative: not offered during an action that is not directed at a location (a bleed)", () => {
    const { engine } = react("superior");
    engine.choose("bleed:W");
    expect(offer(engine)).toBeUndefined();
  });
});
