/**
 * Wave 196 — Akhenaten 3.33 / Alia 3.39, the rest of the ruling ids.
 *
 * LSJ 20080512 second sentence: "If that leads to an oust, the oust is
 * resolved before resolving effects triggered by the fact that they burn."
 * RTR 20010711: not shuffled when discarded. ANK 20200813: a shuffle on burn
 * does not stop the other burn effects (the burn still happens).
 * The group rulings of G00011 / G00111 again, under Alia's own name.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { canCommitDiablerie, VtesEngine } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const AK = "Akhenaten, The Sun Pharaoh";
const ALIA = "Alia, God's Messenger";

function put(state: GameState, name: string, id: string, life: number, extra: MinionState["disciplines"] = {}): MinionState {
  const stats = testRegistry[name]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const ally = makeAlly(id, "Alice", life, {
    name,
    attached: [self],
    strength: 3,
    disciplines: { ...(stats.disciplines ?? {}), ...extra },
  });
  state.seats[0]!.minions.push(ally);
  return ally;
}
const find = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((seat) => seat.minions).find((minion) => minion.id === id);
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

/** Akhenaten plays Legal Manipulations (a bleed-like action that costs a life)
 *  on Bob at `pool`; returns the event log once the table settles. */
function lastLifeBleed(pool: number, life: number): GameState {
  const state = threeSeatGame();
  put(state, AK, "ak", life, { pre: "basic" });
  state.seats[0]!.hand.push({ id: "lm", name: "Legal Manipulations" });
  state.seats[1]!.pool = pool;
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((id) => id.startsWith("play:Legal Manipulations") && id.includes(":ak:"));
  expect(play, `offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(play!);
  for (let i = 0; i < 30; i++) {
    const dp = engine.decision();
    if (!dp || state.eventLog.some((e) => e.type === "ActionResolved")) break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  for (let i = 0; i < 4; i++) {
    const dp = engine.decision();
    if (!dp) break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return state;
}
const at = (state: GameState, type: string): number => state.eventLog.findIndex((e) => e.type === type);

describe("LSJ 20080512: the oust is resolved before the burn-triggered shuffle", () => {
  it("LSJ 20080512: last life pays for an action that ousts the prey — Ousted comes before Akhenaten's shuffle", () => {
    const state = lastLifeBleed(2, 1);
    const ousted = at(state, "Ousted");
    const shuffled = at(state, "PermanentShuffledIntoLibrary");
    expect(ousted).toBeGreaterThanOrEqual(0);
    expect(shuffled).toBeGreaterThanOrEqual(0);
    expect(ousted).toBeLessThan(shuffled);
    expect(state.seats[0]!.library.some((c) => c.id === "ak")).toBe(true);
  });

  it("LSJ 20080512 (negative): no oust — the ally still burns and shuffles, nothing is ousted", () => {
    const state = lastLifeBleed(10, 1);
    expect(at(state, "Ousted")).toBe(-1);
    expect(at(state, "PermanentShuffledIntoLibrary")).toBeGreaterThanOrEqual(0);
    expect(find(state, "ak")).toBeUndefined();
  });
});

describe("Akhenaten: shuffle-on-burn rulings (G00056)", () => {
  it("RTR 20010711: is not shuffled into the library when it is discarded", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "ak", name: AK });
    new VtesEngine(state, testRegistry).discardFromHand("Alice", "ak", false);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ak")).toBe(true);
    expect(state.seats[0]!.library.some((c) => c.id === "ak")).toBe(false);
  });

  it("ANK 20200813: shuffled when burned, and the burn itself (MinionBurned) still happens", () => {
    const state = threeSeatGame();
    put(state, AK, "ak", 3);
    new VtesEngine(state, testRegistry).burnMinion("ak");
    expect(state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "ak")).toBe(true);
    expect(state.seats[0]!.library.some((c) => c.id === "ak")).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ak") ?? false).toBe(false);
  });
});

describe("Alia: the group rulings of G00011 / G00111 under her own name", () => {
  it("LSJ 20060409: a card that sends her to torpor burns her (Reform Body line)", () => {
    const state = threeSeatGame();
    put(state, ALIA, "alia", 3);
    new VtesEngine(state, testRegistry).sendToTorpor("alia");
    expect(find(state, "alia")).toBeUndefined();
  });

  it("RTR 19970630 / LSJ 20080717: she cannot commit diablerie by card", () => {
    const state = threeSeatGame();
    const alia = put(state, ALIA, "alia", 3);
    expect(canCommitDiablerie(state, alia)).toBe(false);
    expect(canCommitDiablerie(state, find(state, "V1")!)).toBe(true);
  });

  it("LSJ 20020503 / LSJ 20060126: she counts as independent, and no other sect", () => {
    const state = threeSeatGame();
    const alia = put(state, ALIA, "alia", 3);
    expect(meetsRequirements(alia, { requiresSect: ["independent"] } as CardSpec)).toBe(true);
    for (const sect of ["camarilla", "sabbat", "anarch"]) {
      expect(meetsRequirements(alia, { requiresSect: [sect] } as CardSpec)).toBe(false);
    }
  });

  it("ANK 20180928-1: last life on an action modifier — the action fails; with 2 life it does not", () => {
    for (const [life, alive] of [[1, false], [2, true]] as const) {
      const state = threeSeatGame();
      put(state, ALIA, "alia", life, { obf: "basic" });
      state.seats[0]!.hand.push({ id: "seeds", name: "Seeds of Terror" });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:alia");
      let played = false;
      for (let i = 0; i < 40 && !played; i++) {
        const dp = engine.decision();
        if (!dp) break;
        const hit = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("play:Seeds of Terror")) : undefined;
        if (hit) { engine.choose(hit.id); played = true; } else engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      expect(played, "Seeds of Terror never offered to Alia").toBe(true);
      expect(find(state, "alia") === undefined).toBe(!alive);
      for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) {
        const dp = engine.decision();
        if (!dp) break;
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      if (alive) expect(state.seats[1]!.pool).toBeLessThan(10);
      else expect(state.seats[1]!.pool).toBe(10);
    }
  });

  it("LSJ 20080512: her last life pays for an action and the action still resolves fully (Distraction draws 5)", () => {
    const state = threeSeatGame();
    put(state, ALIA, "alia", 1, { cel: "basic" });
    state.seats[0]!.hand.push({ id: "dist", name: "Distraction" });
    for (let i = 0; i < 8; i++) state.seats[0]!.library.push({ id: `lib${i}`, name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Distraction") && id.includes(":alia:"));
    expect(play, `offered: ${ids(engine).join(", ")}`).toBeDefined();
    engine.choose(play!);
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(state, "alia")).toBeUndefined();
    expect(state.seats[0]!.hand.filter((c) => c.id.startsWith("lib")).length).toBeGreaterThanOrEqual(5);
  });

  it("LSJ 20060409: aggravated damage from a card she plays loses 1 life, no torpor", () => {
    const state = threeSeatGame();
    const alia = put(state, ALIA, "alia", 3, { tha: "basic" });
    Object.assign(find(state, "M")!, { blood: 5, capacity: 5 });
    state.seats[0]!.hand.push({ id: "bos", name: "Burst of Sunlight" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:alia");
    for (let i = 0; i < 12 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const block = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:M") : undefined;
      engine.choose((block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    let played = false;
    for (let i = 0; i < 30 && !played; i++) {
      const dp = engine.decision()!;
      const hit = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("play:Burst of Sunlight")) : undefined;
      if (hit) { engine.choose(hit.id); played = true; } else engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(played, "Burst of Sunlight never offered to Alia").toBe(true);
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!).id);
    }
    expect(alia.inTorpor).toBeFalsy();
    expect(alia.torporPending).toBeUndefined();
  });
});
