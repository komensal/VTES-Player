/**
 * Verification wave 254 — Massassi's Honor [101186]: "the chosen Osebo must
 * attempt the same action". docs/forced-repeat-design.md. Verdicts:
 * rules-judge 2026-12-13 (LSJ 20070808, 20080329, 20080409, 20090715).
 *
 * G00028 (LSJ 20021128), G00095 (LSJ 20081126, LSJ 20050118, LSJ 20060106):
 * named below.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((seat) => seat.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((c) => c.id === id)!;
const actionFrame = (s: GameState) => s.frames.find((f) => f.kind === "action");
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
  engine.choose(pick.id);
}
function play(engine: VtesEngine, prefix: string): void {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  expect(option, `missing ${prefix}; offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}
function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) passive(engine);
}

const HONOR = "play:Massassi's Honor:-:V1:";
type Setup = (s: GameState) => void;

/** Alice's Osebo V1 (V1) and O2; Bob's M can always block. */
function board(setup: Setup = () => {}): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8, clan: "Osebo" });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  find(state, "M").attached.push({
    card: { id: "eyes", name: "test intercept" }, locked: false, usedThisPhase: false,
    statics: { intercept: 3 }, tags: [],
  });
  seatOf(state, "Alice").minions.push(makeMinion("O2", "Alice", { clan: "Osebo", blood: 4, capacity: 8 }));
  seatOf(state, "Alice").hand = [{ id: "mh", name: "Massassi's Honor" }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** V1 announces `announce`, Bob blocks with M. */
function blocked(announce: string, setup?: Setup) {
  const made = board(setup);
  play(made.engine, announce);
  for (let i = 0; i < 20 && !ids(made.engine).includes("block:M"); i++) passive(made.engine);
  play(made.engine, "block:M");
  for (let i = 0; i < 6 && made.engine.decision()?.seat !== "Alice"; i++) passive(made.engine);
  return made;
}
/** Play the Honor naming `chosen`, then run the first action out. */
function honored(announce: string, setup?: Setup, chosen = "O2") {
  const made = blocked(announce, setup);
  play(made.engine, `${HONOR}${chosen}:`);
  finish(made.engine, made.state);
  return made;
}
const inPlay = (s: GameState) => seatOf(s, "Alice").permanents.find((p) => p.card.id === "mh");
const ash = (s: GameState, id: string) => (seatOf(s, "Alice").ashHeap ?? []).filter((c) => c.id === id).length;
const inHand = (id: string, name: string): Setup => (s) => { seatOf(s, "Alice").hand.push({ id, name }); };

describe("Massassi's Honor (101186): when it may be played", () => {
  it("offered to a blocked Osebo, one option per Osebo who could take the action", () => {
    const { engine } = blocked("bleed:V1");
    expect(ids(engine).filter((i) => i.startsWith("play:Massassi's Honor"))).toEqual([`${HONOR}O2:mh`]);
  });

  it("NEGATIVE: not for a non-Osebo actor", () => {
    const { engine } = blocked("bleed:V1", (s) => { find(s, "V1").clan = "Brujah"; });
    expect(ids(engine).some((i) => i.startsWith("play:Massassi's Honor"))).toBe(false);
  });

  it("NEGATIVE: not before the block", () => {
    const { engine } = board();
    play(engine, "bleed:V1");
    expect(ids(engine).some((i) => i.startsWith("play:Massassi's Honor"))).toBe(false);
  });

  it("NEGATIVE: not while the block would fail", () => {
    const { engine } = blocked("bleed:V1", (s) => { find(s, "M").attached = []; find(s, "V1").attached.push({
      card: { id: "cloak", name: "test stealth" }, locked: false, usedThisPhase: false,
      statics: { stealth: 3 }, tags: [],
    }); });
    expect(ids(engine).some((i) => i.startsWith("play:Massassi's Honor"))).toBe(false);
  });

  it("NEGATIVE: the other minion must be a ready, unlocked Osebo able to take it", () => {
    const none = (setup: Setup) =>
      ids(blocked("bleed:V1", setup).engine).some((i) => i.startsWith("play:Massassi's Honor"));
    expect(none(() => {})).toBe(true); // positive control
    expect(none((s) => { find(s, "O2").clan = "Brujah"; })).toBe(false);
    expect(none((s) => { find(s, "O2").locked = true; })).toBe(false);
    expect(none((s) => { find(s, "O2").inTorpor = true; })).toBe(false);
    expect(none((s) => { find(s, "O2").bledThisTurn = true; })).toBe(false);
  });
});

describe("Massassi's Honor: the action card", () => {
  const offeredOn = (announce: string, setup: Setup) =>
    ids(blocked(announce, setup).engine).some((i) => i.startsWith(HONOR));

  it("LSJ 20070808: not offered when the card would not reach the ash heap (Swarm)", () => {
    const swarm = (extra: Setup) => offeredOn("play:Swarm", (s) => {
      for (const id of ["V1", "O2"]) find(s, id).sect = "laibon";
      inHand("sw", "Swarm")(s);
      extra(s);
    });
    expect(swarm(() => {})).toBe(false);
    // Control: a second Swarm is burned normally, so it would be there.
    expect(swarm((s) => {
      find(s, "V1").attached.push({ card: { id: "old", name: "Swarm" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    })).toBe(true);
  });

  it("NEGATIVE: nobody \"could take\" an action whose cost cannot be paid again", () => {
    const equip = (pool: number) => {
      const made = blocked("play:.44 Magnum:", inHand("mg", ".44 Magnum"));
      seatOf(made.state, "Alice").pool = pool;
      return ids(made.engine).some((i) => i.startsWith(HONOR));
    };
    expect(equip(2)).toBe(true);
    expect(equip(1)).toBe(false);
  });

  it("LSJ 20090715: a bleed whose target is gone cannot be repeated", () => {
    const { state, engine } = honored("bleed:V1");
    expect(ids(engine)).toEqual(["bleed:O2"]);
    seatOf(state, "Bob").ousted = true; // the prey is now Carol
    expect(ids(engine)).not.toEqual(["bleed:O2"]);
    expect(inPlay(state)).toBeUndefined();
  });
});

describe("Massassi's Honor: the repeat", () => {
  it("LSJ 20080329: is mandatory — only the chosen Osebo's same action, and no end of the minion phase", () => {
    const { state, engine } = honored("bleed:V1", (s) => {
      seatOf(s, "Alice").minions.push(makeMinion("O3", "Alice", { clan: "Brujah", blood: 4 }));
    });
    expect(inPlay(state)).toBeDefined();
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(ids(engine)).toEqual(["bleed:O2"]);
  });

  it("burns the card at the end of the repeat", () => {
    const { state, engine } = honored("bleed:V1");
    play(engine, "bleed:O2");
    expect(inPlay(state)).toBeDefined();
    finish(engine, state);
    engine.decision();
    expect(inPlay(state)).toBeUndefined();
    expect(ash(state, "mh")).toBe(1);
    expect(ids(engine)).toContain("end");
  });

  it("another mandatory action stays on offer beside it (p. 19)", () => {
    const { state, engine } = blocked("bleed:V1", (s) => {
      seatOf(s, "Alice").minions.push(makeMinion("H", "Alice", { blood: 2 }));
    });
    play(engine, `${HONOR}O2:`);
    find(state, "H").blood = 0;
    finish(engine, state);
    expect(ids(engine).sort()).toEqual(["bleed:O2", "hunt:H"]);
  });

  it("burns the card at once if the action is not possible (the chosen Osebo must hunt)", () => {
    const { state, engine } = blocked("bleed:V1");
    play(engine, `${HONOR}O2:`);
    find(state, "O2").blood = 0;
    finish(engine, state);
    expect(ids(engine)).toContain("hunt:O2");
    expect(inPlay(state)).toBeUndefined();
  });

  it("burns the card if the chosen Osebo went to torpor or is locked", () => {
    for (const broken of [{ inTorpor: true }, { locked: true }]) {
      const { state, engine } = blocked("bleed:V1");
      play(engine, `${HONOR}O2:`);
      Object.assign(find(state, "O2"), broken);
      finish(engine, state);
      expect(ids(engine)).toContain("end");
      expect(inPlay(state)).toBeUndefined();
    }
  });
});

describe("Massassi's Honor: the cards on it", () => {
  const equip = (setup: Setup = () => {}) =>
    honored("play:.44 Magnum:", (s) => { inHand("mg", ".44 Magnum")(s); setup(s); });

  it("holds the action card, which the chosen Osebo plays from it and pays for again", () => {
    const { state, engine } = equip();
    expect((inPlay(state)!.stored ?? []).map((c) => c.id)).toEqual(["mg"]);
    expect(ash(state, "mg")).toBe(0);
    const offered = ids(engine);
    expect(offered).toHaveLength(1);
    expect(offered[0]).toMatch(/^play:\.44 Magnum:-:O2:/);
    const pool = seatOf(state, "Alice").pool;
    play(engine, "play:.44 Magnum:");
    for (let i = 0; i < 200 && actionFrame(state); i++) passive(engine);
    expect(find(state, "O2").attached.some((p) => p.card.id === "mg")).toBe(true);
    expect(seatOf(state, "Alice").pool).toBe(pool - 2);
    expect(ash(state, "mg")).toBe(0);
  });

  it("LSJ 20081126: playing from it draws no replacement", () => {
    const { state, engine } = equip((s) => {
      seatOf(s, "Alice").library = [{ id: "l1", name: "Conditioning" }, { id: "l2", name: "Conditioning" }];
    });
    const before = seatOf(state, "Alice").hand.length;
    play(engine, "play:.44 Magnum:");
    finish(engine, state);
    expect(seatOf(state, "Alice").hand.length).toBe(before);
  });

  it("LSJ 20060106: a card played from it can be cancelled as played", () => {
    const { state, engine } = equip((s) => {
      seatOf(s, "Bob").hand.push({ id: "di", name: "Direct Intervention" });
    });
    engine.choose(ids(engine)[0]!);
    for (let i = 0; i < 6 && !ids(engine).some((o) => o.startsWith("play:Direct Intervention")); i++) passive(engine);
    engine.choose(ids(engine).find((o) => o.startsWith("play:Direct Intervention"))!);
    for (let i = 0; i < 40 && engine.decision()!.window !== "turn.minion"; i++) passive(engine);
    expect(find(state, "O2").attached.some((p) => p.card.id === "mg")).toBe(false);
    expect(inPlay(state)).toBeUndefined();
  });

  it("LSJ 20021128: what is still on it is burned when it leaves play", () => {
    const { state, engine } = blocked("play:.44 Magnum:", inHand("mg", ".44 Magnum"));
    play(engine, `${HONOR}O2:`);
    finish(engine, state);
    find(state, "O2").locked = true;
    engine.decision();
    engine.choose("end");
    expect(inPlay(state)).toBeUndefined();
    expect(ash(state, "mg")).toBe(1);
  });

  // LSJ 20050118: not applicable — the pile is outside the hand, and every
  // discard or burn effect in the engine takes its cards from the hand.
  it("LSJ 20080409: takes the modifiers already played, and the chosen Osebo may play them", () => {
    const { state, engine } = blocked("bleed:V1", (s) => {
      find(s, "V1").disciplines = { obf: "basic" };
      find(s, "O2").disciplines = { obf: "basic" };
      inHand("lc", "Lost in Crowds")(s);
    });
    play(engine, "play:Lost in Crowds");
    for (let i = 0; i < 8 && !ids(engine).some((o) => o.startsWith(HONOR)); i++) passive(engine);
    play(engine, `${HONOR}O2:`);
    expect((inPlay(state)!.stored ?? []).map((c) => c.id)).toEqual(["lc"]);
    finish(engine, state);
    find(state, "M").locked = false;
    play(engine, "bleed:O2");
    for (let i = 0; i < 20 && !ids(engine).includes("block:M"); i++) passive(engine);
    play(engine, "block:M");
    const offered: string[] = [];
    for (let i = 0; i < 6 && actionFrame(state); i++) {
      offered.push(...ids(engine).filter((o) => o.startsWith("play:Lost in Crowds")));
      if (offered.length) break;
      passive(engine);
    }
    expect(offered[0]).toContain(":O2:");
  });
});
