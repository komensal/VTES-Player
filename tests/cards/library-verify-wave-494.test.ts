/**
 * Verification wave 494 — Games of Instinct (100801).
 * Printed: "Requires a ready Sabbat vampire. Ⓓ Enter combat with an older
 * vampire controlled by another Methuselah. At the end of that combat, if only
 * one combatant is ready, that ready vampire gains blood equal to the opposing
 * vampire's capacity from the blood bank."
 * Ruling LSJ 20100324: the gain is applied after combat ends.
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type G = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function game(setup?: (s: GameState) => void): G {
  const state = threeSeatGame();
  for (const s of state.seats) s.hand = [];
  state.seats[0]!.hand.push({ id: "gi", name: "Games of Instinct" });
  Object.assign(find(state, "V1"), { sect: "sabbat", path: "Caine", capacity: 5, blood: 4, strength: 1 });
  Object.assign(find(state, "W"), { capacity: 7, blood: 4, strength: 1 });
  Object.assign(find(state, "M"), { capacity: 3 });
  setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function passivePick(dp: DecisionPoint) {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}
function drain(g: G, limit = 120): void {
  for (let i = 0; i < limit; i++) {
    if (!g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "combat")) return;
    const dp = g.engine.decision();
    if (!dp) return;
    const pick = passivePick(dp);
    if (!pick) return;
    g.engine.choose(pick.id);
  }
}
const playIds = (g: G): string[] =>
  (g.engine.decision()?.options ?? []).map((o) => o.id).filter((id) => id.startsWith("play:Games of Instinct"));
const announceUnblocked = (playId: string): Array<[string, string]> => [
  ["Alice", playId],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

describe("Games of Instinct (100801)", () => {
  it("printed: targets only OLDER vampires of another Methuselah (positive: W cap 7; negative: M cap 3, own vampire, ally)", () => {
    const g = game((s) => {
      s.seats[1]!.minions.push(makeAlly("AL", "Bob", 2));
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 9, sect: "sabbat" }));
    });
    const targets = playIds(g).filter((id) => id.split(":")[3] === "V1").map((id) => id.split(":")[4]);
    expect(targets).toContain("W");
    expect(targets).not.toContain("M"); // younger
    expect(targets).not.toContain("V2"); // own Methuselah's, though older
    expect(targets).not.toContain("AL"); // ally, not a vampire
  });

  it("printed: equal capacity is not older", () => {
    const g = game((s) => Object.assign(find(s, "W"), { capacity: 5 }));
    const targets = playIds(g).filter((id) => id.split(":")[3] === "V1").map((id) => id.split(":")[4]);
    expect(targets).not.toContain("W");
  });

  it("printed: requires a ready SABBAT vampire — a non-Sabbat acting vampire is not offered it", () => {
    const g = game((s) => Object.assign(find(s, "V1"), { sect: "camarilla" }));
    expect(playIds(g).filter((id) => id.split(":")[3] === "V1")).toEqual([]);
  });

  it("printed: Ⓓ action enters combat with the target; no stealth is printed (directed rush)", () => {
    const g = game();
    runTrace(g.engine, announceUnblocked("play:Games of Instinct:basic:V1:W:gi"));
    expect(g.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  function result(opposingFalls: boolean, actorFalls: boolean): { v: number; w: number } {
    const g = game((s) => {
      Object.assign(find(s, "V1"), { blood: actorFalls ? 1 : 4, strength: 1 });
      Object.assign(find(s, "W"), { blood: opposingFalls ? 0 : 4, strength: actorFalls ? 3 : 1 });
      if (opposingFalls) Object.assign(find(s, "V1"), { blood: 1 });
    });
    runTrace(g.engine, announceUnblocked("play:Games of Instinct:basic:V1:W:gi"));
    drain(g);
    return { v: find(g.state, "V1").blood, w: find(g.state, "W").blood };
  }

  it("LSJ 20100324: only ONE combatant ready — the ready actor gains blood equal to the opposing vampire's capacity (clamped at its own capacity)", () => {
    const r = result(true, false);
    expect(find(game().state, "W").capacity).toBe(7);
    // V1 had 1 blood after paying the fight; gains 7 but capped at capacity 5.
    expect(r.v).toBe(5);
  });

  it("printed: the ready OPPOSING vampire gains the actor's capacity when the actor falls", () => {
    const r = result(false, true);
    // W (4 blood) gains 5 (V1's capacity), capped at its capacity 7 -> 7.
    expect(r.w).toBe(7);
  });

  it("printed: both combatants still ready — nobody gains blood", () => {
    const r = result(false, false);
    // Each took at most the other's 1 strength damage; neither gained.
    expect(r.v).toBeLessThanOrEqual(4);
    expect(r.w).toBeLessThanOrEqual(4);
  });
});
