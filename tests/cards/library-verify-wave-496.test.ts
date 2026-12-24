/**
 * Wave 496 — Game of Malkav (100800), 3.800. docs/game-of-malkav-design.md
 *
 * "Each other Methuselah secretly chooses a number between 1 and 5
 *  inclusive; you choose a number between 1 and 6 inclusive. Each Methuselah
 *  holds a hand out with the chosen number of counters in it. Reveal the
 *  choices simultaneously. Each Methuselah gains the amount of pool they
 *  chose unless another Methuselah chose exactly 1 less than they did, in
 *  which case, they burn that amount of pool instead."
 * No rulings exist for this card (rules:lookup, raw record).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { redactFor } from "../../src/engine/agent.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Game of Malkav";
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function game(clan: string | null = "Malkavian") {
  const state = threeSeatGame();
  for (const s of state.seats) for (const m of s.minions) if (m.id === "V1") m.clan = clan;
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { seat: "Alice", phase: "master", unlockDone: true, unlockAbilitiesDone: true, masterActionsLeft: 1 });
  state.seats[0]!.hand = [{ id: "gm", name: NAME }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  for (const s of state.seats) s.pool = 10;
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function pick(engine: VtesEngine, n: number): void {
  const opt = ids(engine).find((i) => i.includes(":malkavPick:") && i.endsWith(`:${n}`));
  expect(opt, `no pick ${n}; offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(opt!);
}
function start(engine: VtesEngine): void {
  const play = ids(engine).find((i) => i.startsWith(`play:${NAME}:`));
  expect(play, `offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(play!);
  for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) {
    const dp = engine.decision()!;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}
/** Others in table order after the caster, then the caster. */
function run(a: number, b: number, c: number) {
  const { state, engine } = game();
  start(engine);
  expect(engine.decision()!.seat).toBe("Bob");
  pick(engine, b);
  expect(engine.decision()!.seat).toBe("Carol");
  pick(engine, c);
  expect(engine.decision()!.seat).toBe("Alice");
  pick(engine, a);
  return { state, pools: state.seats.map((s) => s.pool) };
}

describe("Game of Malkav (100800)", () => {
  it("needs a ready Malkavian (clan icon): offered with one, not without", () => {
    const yes = game("Malkavian");
    expect(ids(yes.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(true);
    const no = game("Ventrue");
    expect(ids(no.engine).some((i) => i.startsWith(`play:${NAME}:`))).toBe(false);
  });
  it("others pick 1..5 and the caster 1..6, the caster last", () => {
    const { engine } = game();
    start(engine);
    const bob = ids(engine).filter((i) => i.includes(":malkavPick:"));
    expect(bob).toHaveLength(5);
    pick(engine, 1);
    expect(ids(engine).filter((i) => i.includes(":malkavPick:"))).toHaveLength(5);
    pick(engine, 1);
    const caster = ids(engine).filter((i) => i.includes(":malkavPick:"));
    expect(caster).toHaveLength(6);
    expect(caster.some((i) => i.endsWith(":6"))).toBe(true);
  });
  it("everyone gains their number when nobody is exactly one lower", () => {
    const r = run(6, 3, 1);
    // Alice 6, Bob 3, Carol 1: nobody chose exactly one less than another.
    expect(r.pools).toEqual([16, 13, 11]);
  });
  it("burns the number instead when another Methuselah chose exactly 1 less", () => {
    const r = run(5, 4, 1);
    // Alice 5 is beaten by Bob 4: she burns 5. Bob 4 and Carol 1 gain.
    expect(r.pools).toEqual([5, 14, 11]);
  });
  it("equal numbers do not burn (positive control for the exactly-1-less test)", () => {
    const r = run(4, 4, 4);
    expect(r.pools).toEqual([14, 14, 14]);
  });
  it("two lower is not exactly one less", () => {
    const r = run(5, 3, 1);
    expect(r.pools).toEqual([15, 13, 11]);
  });
  it("a chain burns each Methuselah that has a number one below", () => {
    const r = run(3, 2, 1);
    // Alice 3 beaten by Bob 2; Bob 2 beaten by Carol 1; Carol 1 gains.
    expect(r.pools).toEqual([7, 8, 11]);
  });
  it("the picks are secret: redacted view hides them in the open frame and the command log", () => {
    const { state, engine } = game();
    start(engine);
    pick(engine, 4);
    const frame = state.frames.find((f) => f.kind === "choice");
    expect(frame?.kind === "choice" && frame.params["picks"]).toBe("4");
    const view = redactFor(state, "Carol");
    const seen = view.frames.find((f) => f.kind === "choice");
    expect(seen?.kind === "choice" && seen.params["picks"]).toBe("?");
    expect(view.commandLog.some((c) => c.option.includes(":malkavPick:"))).toBe(
      view.commandLog.some((c) => c.seat === "Carol" && c.option.includes(":malkavPick:")),
    );
    expect(seatOf(view, "Bob").pool).toBe(10);
  });
});
