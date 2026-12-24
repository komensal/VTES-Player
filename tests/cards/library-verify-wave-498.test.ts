/**
 * Wave 498 — Gear Up (100813), 3.813.
 *
 * "+1 stealth action. Requires an Anarch.
 *  [nec] This Anarch unlocks. Move a card from your ash heap to your hand.
 *  [pre] This Anarch unlocks and gets +1 stealth until the end of the turn.
 *  [vic] This Anarch unlocks and gets +1 strength until your unlock phase."
 * Rulings: LSJ 20010627 (the card to retrieve is announced with the action);
 * LSJ 20011204-3 / PIB 20130704 (multi-discipline card counts as requiring
 * the discipline being used).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Gear Up";
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`missing minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const actionFrame = (state: GameState) => {
  const f = state.frames.find((c) => c.kind === "action");
  return f?.kind === "action" ? f : undefined;
};
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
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

function mainGame(opts: { sect?: "anarch" | "camarilla"; disc?: Record<string, "inferior" | "superior"> } = {}, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 6,
    capacity: 8,
    sect: opts.sect ?? "anarch",
    locked: false,
    disciplines: opts.disc ?? { nec: "inferior", pre: "inferior", vic: "inferior" },
  });
  state.seats[0]!.hand = [{ id: "gu", name: NAME }];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const MODE = (d: string) => `play:${NAME}:basic:V1:${d}`;
// [nec] options carry the NAMED ash heap card instead of the discipline.
const NEC = (card: string) => `play:${NAME}:basic:V1:${card}:`;

describe("Gear Up — requirement and shared clauses", () => {
  it("Requires an Anarch: offered for an Anarch, not for a Camarilla vampire (positive control)", () => {
    const yes = mainGame({ sect: "anarch" }, (s) => { s.seats[0]!.ashHeap = [{ id: "a1", name: "Cloak the Gathering" }]; });
    expect(ids(yes.engine).some((i) => i.startsWith(MODE("pre")))).toBe(true);
    const no = mainGame({ sect: "camarilla" }, (s) => { s.seats[0]!.ashHeap = [{ id: "a1", name: "Cloak the Gathering" }]; });
    expect(ids(no.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(false);
  });
  it("LSJ 20011204-3: the mode needs the discipline being used (no vic → no [vic] option)", () => {
    const { engine } = mainGame({ disc: { pre: "inferior" } });
    expect(ids(engine).some((i) => i.startsWith(MODE("pre")))).toBe(true);
    expect(ids(engine).some((i) => i.startsWith(MODE("vic")))).toBe(false);
    expect(ids(engine).some((i) => i.startsWith("play:Gear Up:basic:V1:nec"))).toBe(false);
  });
  it("is a +1 stealth action and costs 1 blood; the Anarch unlocks at resolution (every mode)", () => {
    for (const d of ["pre", "vic"]) {
      const { state, engine } = mainGame();
      play(engine, MODE(d));
      expect(find(state, "V1").locked).toBe(true);
      const af = actionFrame(state)!;
      expect(currentStealth(state, af.actionId)).toBe(1);
      finish(engine, state);
      expect(find(state, "V1").locked).toBe(false);
      expect(find(state, "V1").blood).toBe(5);
    }
  });
});

describe("Gear Up [nec]", () => {
  const heap = (s: GameState) => { s.seats[0]!.ashHeap = [{ id: "a1", name: "Cloak the Gathering" }, { id: "a2", name: "Cloak the Gathering" }, { id: "a3", name: "Sudden Reversal" }]; };
  it("LSJ 20010627: the card is named at announcement — one option per distinct name", () => {
    const { engine } = mainGame({}, heap);
    const opts = ids(engine).filter((i) => /:V1:a\d:/.test(i));
    expect(opts.length).toBe(2);
    expect(opts.some((o) => o.startsWith(NEC("a1")))).toBe(true);
    expect(opts.some((o) => o.startsWith(NEC("a3")))).toBe(true);
  });
  it("moves exactly the named card from the ash heap to the hand and unlocks the Anarch", () => {
    const { state, engine } = mainGame({}, heap);
    play(engine, NEC("a3"));
    finish(engine, state);
    const alice = seatOf(state, "Alice");
    expect(alice.hand.some((c) => c.id === "a3")).toBe(true);
    expect((alice.ashHeap ?? []).some((c) => c.id === "a3")).toBe(false);
    expect((alice.ashHeap ?? []).some((c) => c.id === "a1")).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
  });
  it("is not offered with an empty ash heap (positive control: [pre] still is)", () => {
    const { engine } = mainGame({}, (s) => { s.seats[0]!.ashHeap = []; });
    expect(ids(engine).some((i) => /:V1:a\d:/.test(i))).toBe(false);
    expect(ids(engine).some((i) => i.startsWith(MODE("pre")))).toBe(true);
  });
  it("does not retrieve another Methuselah's ash heap card", () => {
    const { engine } = mainGame({}, (s) => { s.seats[1]!.ashHeap = [{ id: "b1", name: "Sudden Reversal" }]; s.seats[0]!.ashHeap = []; });
    expect(ids(engine).some((i) => i.startsWith(NEC("b")))).toBe(false);
  });
});

describe("Gear Up [pre]", () => {
  it("gets +1 stealth until the end of the turn (turnStealth) on top of the action's +1; not moved to hand", () => {
    const { state, engine } = mainGame({}, (s) => { s.seats[0]!.ashHeap = [{ id: "a1", name: "Cloak the Gathering" }]; });
    play(engine, MODE("pre"));
    finish(engine, state);
    expect(find(state, "V1").turnStealth).toBe(1);
    expect(find(state, "V1").locked).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "a1")).toBe(false);
    expect(find(state, "V1").strengthUntilUnlock).toBeUndefined();
  });
  it("[vic] does not grant the stealth (negative control)", () => {
    const { state, engine } = mainGame();
    play(engine, MODE("vic"));
    finish(engine, state);
    expect(find(state, "V1").turnStealth ?? 0).toBe(0);
  });
});

describe("Gear Up [vic]", () => {
  it("gets +1 strength until the unlock phase, read by combat strength; no stealth", () => {
    const { state, engine } = mainGame();
    const cf = (): never => ({
      strengthOverride: {}, strengthBonus: { acting: 0, opposing: 0 }, strengthBonusRound: { acting: 0, opposing: 0 },
      strikeRound: "normal", round: 1, acting: "V1", opposing: "M",
    } as never);
    const read = () => (engine as unknown as { strikeStrength(f: never, s: string): number }).strikeStrength(cf(), "acting");
    const before = read();
    play(engine, MODE("vic"));
    finish(engine, state);
    expect(find(state, "V1").strengthUntilUnlock).toBe(1);
    expect(read()).toBe(before + 1);
  });
  it("[pre] gives no strength (negative control)", () => {
    const { state, engine } = mainGame();
    play(engine, MODE("pre"));
    finish(engine, state);
    expect(find(state, "V1").strengthUntilUnlock).toBeUndefined();
  });
});

// LSJ 20011204-3 / PIB 20130704: counted above ("needs the discipline being used").
// LSJ 20010627: counted above ("named at announcement").
