/**
 * Wave 174 — Blood Brother Ambush (100195), ruling 7162 [RTR 20010711]:
 * "Can be used by a Brujah Antitribu taking an action while in torpor. If
 * this happens, the blocker loses the opportunity to commit diablerie."
 *
 * A blocked leave-torpor action has no combat, so the engine opens a
 * post-block window (`action.blockedTorpor`) before the diablerie offer.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function blockedTorpor(o: { hand: string[]; clan?: string; blood?: number; wBlood?: number; burnTo?: number }) {
  const state = threeSeatGame();
  const v1 = find(state, "V1")!;
  Object.assign(v1, {
    inTorpor: true, blood: o.blood ?? 4, capacity: 10, clan: o.clan ?? "Brujah antitribu",
    disciplines: { pot: "basic" },
  });
  const w = find(state, "W")!;
  Object.assign(w, { blood: o.wBlood ?? 3, capacity: 8, strength: 1 });
  state.seats[0]!.hand = o.hand.map((n, i) => ({ id: `h${i}`, name: n }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "leave:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:W"],
  ]);
  const af = engine.action()!;
  engine.emit({ type: "InterceptModified", actionId: af.actionId, minion: "W", delta: 1, source: "test" });
  if (o.burnTo !== undefined) {
    // Leaving torpor needs blood to start; drain it before the block lands.
    engine.emit({ type: "BloodBurned", minion: "V1", amount: find(state, "V1")!.blood - o.burnTo });
  }
  runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
  return { state, engine };
}

describe("Blood Brother Ambush by a torpid actor (ruling 7162)", () => {
  it("is offered in the post-block window, before the diablerie offer", () => {
    const t = blockedTorpor({ hand: ["Blood Brother Ambush"] });
    expect(t.engine.decision()!.seat).toBe("Alice");
    expect(t.engine.decision()!.window).toBe("action.blockedTorpor");
    expect(ids(t.engine).some((o) => o.startsWith("play:Blood Brother Ambush"))).toBe(true);
    expect(ids(t.engine).some((o) => o.startsWith("diablerize:offer"))).toBe(false);
  });

  it("playing it: ally fights the blocker, blocker gets NO diablerie offer", () => {
    const t = blockedTorpor({ hand: ["Blood Brother Ambush"] });
    const play = ids(t.engine).find((o) => o.startsWith("play:Blood Brother Ambush"))!;
    runTrace(t.engine, [["Alice", play]]);
    // The ally entered combat with the blocker; no diablerie was ever offered.
    let sawCombat = false;
    for (let i = 0; i < 60 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (dp.window === "turn.minion") break; // the action is over
      expect(dp.options.some((o) => o.id.startsWith("diablerize:offer"))).toBe(false);
      if (t.state.frames.some((f) => f.kind === "combat")) sawCombat = true;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("press:end")) ?? dp.options[0]!;
      runTrace(t.engine, [[dp.seat, pick.id]]);
    }
    expect(sawCombat).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(false);
    expect(find(t.state, "V1")).toBeDefined(); // still in play (not diablerised)
    expect(find(t.state, "V1")!.inTorpor).toBe(true); // the leave-torpor still failed
    expect(find(t.state, "V1")!.blood).toBe(2); // paid the 2 blood cost
  });

  it("declining it opens the diablerie offer as usual", () => {
    const t = blockedTorpor({ hand: ["Blood Brother Ambush"] });
    runTrace(t.engine, [["Alice", "pass"]]);
    expect(t.engine.decision()!.seat).toBe("Bob");
    expect(ids(t.engine).some((o) => o.startsWith("diablerize:offer:W:V1"))).toBe(true);
  });

  it("control: without Ambush in hand there is no window, straight to diablerie", () => {
    const t = blockedTorpor({ hand: [] });
    expect(t.engine.decision()!.window).toBe("diablerie.offer");
    expect(ids(t.engine).some((o) => o.startsWith("diablerize:offer:W:V1"))).toBe(true);
  });

  it("not offered to a vampire that is not Brujah antitribu", () => {
    const t = blockedTorpor({ hand: ["Blood Brother Ambush"], clan: "Brujah" });
    expect(t.engine.decision()!.window).toBe("diablerie.offer");
  });

  it("not offered when the torpid vampire cannot pay the 2 blood", () => {
    const t = blockedTorpor({ hand: ["Blood Brother Ambush"], burnTo: 1 });
    expect(t.engine.decision()!.window).toBe("diablerie.offer");
  });
});
