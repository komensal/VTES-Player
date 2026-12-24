/**
 * Wave 463 — 3.670 Excellent Thirst (100670): "Requires a Laibon with no
 * blood. Only usable when this vampire is about to hunt successfully. This
 * Laibon gets +2 hunt." G00004 RTR 20030519 / RTR 20180511 (hunt bonus).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const mine = (t: T) => ids(t).filter((i) => i.startsWith("play:Excellent Thirst"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function table(action: string, setup: (s: GameState) => void): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "a", name: "Excellent Thirst" }];
  state.seats[1]!.hand = [];
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }, { id: `${s.id}g`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 0, clan: "Guruhi", sect: "laibon" });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", action]]);
  return t;
}
/** Pass until Excellent Thirst is offered; false when the action ends first. */
function offered(t: T): boolean {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) {
    if (t.engine.decision()?.seat === "Alice" && mine(t).length > 0) return true;
    passive(t);
  }
  return false;
}
function finish(t: T) {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t);
}
function huntBlood(play: boolean): number {
  const t = table("hunt:V1", () => {});
  expect(offered(t)).toBe(true);
  if (play) runTrace(t.engine, [["Alice", mine(t)[0]!]]);
  finish(t);
  return find(t.state, "V1").blood;
}

describe("Excellent Thirst", () => {
  it("+2 hunt: a successful hunt yields two more blood than without it", () => {
    const base = huntBlood(false);
    expect(huntBlood(true)).toBe(base + 2);
  });

  it("G00004 RTR 20030519 / RTR 20180511: bonus is read as hunt blood, positive control for the requirement tests", () => {
    expect(huntBlood(true)).toBeGreaterThan(huntBlood(false));
  });

  it("requires NO blood: a Laibon holding blood is not offered it", () => {
    const t = table("hunt:V1", (s) => { find(s, "V1").blood = 1; });
    expect(offered(t)).toBe(false);
  });

  it("requires a Laibon: a Sabbat vampire with no blood is not offered it", () => {
    const t = table("hunt:V1", (s) => { find(s, "V1").sect = "sabbat"; });
    expect(offered(t)).toBe(false);
  });

  // onlyDuringHunt: no independent reader — a vampire with 0 blood must hunt (p. 21),
  // so a no-blood Laibon cannot take any other action to test it against.
});
