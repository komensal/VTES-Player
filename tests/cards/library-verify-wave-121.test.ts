/** Redline (wave 121). Drives a REAL diablerie into a blood hunt, as blood-hunt-answers does. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
const seatOf = (state: GameState, id: string) => state.seats.find((x) => x.id === id)!;

function game(sect: "anarch" | "camarilla" | "independent" = "camarilla") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { sect, capacity: 6, blood: 4 });
  Object.assign(find(state, "W")!, { inTorpor: true, blood: 1, capacity: 3, sect: "camarilla" });
  Object.assign(find(state, "N")!, { title: "prince" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function drive(engine: VtesEngine, state: GameState, take?: string, limit = 80): { tookIt: boolean; seen: string[] } {
  let tookIt = false;
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    if (state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    for (const o of dp.options) seen.push(o.id);
    const wanted = take ? dp.options.find((o) => o.id.startsWith(take)) : undefined;
    if (wanted) tookIt = true;
    const pick = wanted ?? dp.options.find((o) => o.id.endsWith(":for")) ?? dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id.startsWith("choice:"));
    if (!pick) break;
    engine.choose(pick.id);
  }
  return { tookIt, seen };
}

describe("Redline", () => {
  it("takes the condemned vampire instead of the blood hunt: controlled by the player, independent, Redline on it", () => {
    const { state, engine } = game();
    seatOf(state, "Carol").hand.push({ id: "rl", name: "Redline" });
    engine.choose("diablerize:V1:W");
    const { tookIt } = drive(engine, state, "play:Redline");
    expect(tookIt, "Redline was never offered").toBe(true);
    const v1 = find(state, "V1");
    expect(v1).toBeDefined();
    expect(v1!.controller).toBe("Carol");
    expect(seatOf(state, "Carol").minions.some((m) => m.id === "V1")).toBe(true);
    expect(v1!.attached.some((p) => p.card.name === "Redline")).toBe(true);
    expect(v1!.sect).toBe("independent");
    expect(state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "V1")).toBe(false);
    expect(seatOf(state, "Carol").outOfTurnMasterUsed).toBe(true);
  });

  it("the attached vampire may enter combat with a Camarilla vampire, and with no one else", () => {
    const { state, engine } = game();
    seatOf(state, "Carol").hand.push({ id: "rl", name: "Redline" });
    engine.choose("diablerize:V1:W");
    drive(engine, state, "play:Redline");
    const v1 = find(state, "V1")!;
    expect(v1.attached.find((p) => p.card.name === "Redline")!.statics.pressPerCombatAgainstSect).toBe("camarilla");
    // The grant is Carol's to use in her own minion phase; check the enumerator directly.
    Object.assign(state.frames[0]!, { seat: "Carol", phase: "minion", unlockDone: true });
    v1.locked = false;
    const n = find(state, "N")!;
    Object.assign(n, { sect: "camarilla", locked: false, inTorpor: false });
    const other = { ...JSON.parse(JSON.stringify(n)), id: "Z", name: "Z", sect: "anarch", title: null } as MinionState;
    seatOf(state, "Bob").minions.push(other);
    const e2 = new VtesEngine(state, testRegistry);
    const acts = (e2.decision()?.options ?? []).map((o) => o.id).filter((x) => x.startsWith("act:Redline:"));
    expect(acts.some((a) => a.endsWith(":N"))).toBe(true);
    expect(acts.some((a) => a.endsWith(":Z"))).toBe(false);
    const targetsOf = (id: string) => id.split(":").pop();
    for (const a of acts) expect(find(state, targetsOf(a)!)?.sect).toBe("camarilla");
  });

  it("NEGATIVE SPACE: the victim's own controller is never offered it", () => {
    const { state, engine } = game();
    seatOf(state, "Alice").hand.push({ id: "rl", name: "Redline" });
    engine.choose("diablerize:V1:W");
    const { seen } = drive(engine, state);
    expect(seen.some((o) => o.startsWith("play:Redline"))).toBe(false);
    expect(find(state, "V1")).toBeUndefined();
  });

  it("NEGATIVE SPACE: not offered in a blood hunt's absence", () => {
    const { state, engine } = game();
    seatOf(state, "Carol").hand.push({ id: "rl", name: "Redline" });
    const offered = (engine.decision()?.options ?? []).some((o) => o.id.startsWith("play:Redline"));
    expect(offered).toBe(false);
  });
});
