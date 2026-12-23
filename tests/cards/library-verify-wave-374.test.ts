/**
 * Verification wave 374 — Blood Clots (3.197; group G00163, ANK 20221019-2).
 *
 * Printed: "+1 stealth action. [qui] Ⓓ Put this card on a minion controlled
 * by another Methuselah. The attached minion cannot gain blood or life
 * (instead, any blood or life this minion would gain goes to the blood
 * bank). Any minion can burn this card as an action. [QUI] As above, and
 * burning this card also burns 1 blood or life from the attached minion."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function arrange(level: "basic" | "superior") {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = true;
  turn.edgeDone = true;
  turn.unlockAbilitiesDone = true;
  Object.assign(find(state, "V1"), { disciplines: { qui: level }, locked: false, blood: 4 });
  state.seats[0]!.hand = [{ id: "bc", name: "Blood Clots" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function play(level: "basic" | "superior") {
  const a = arrange(level);
  a.engine.choose(`play:Blood Clots:${level}:V1:W:bc`);
  for (let i = 0; i < 60 && !find(a.state, "W").attached.some((e) => e.card.name === "Blood Clots"); i++) {
    const dp = a.engine.decision()!;
    a.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
  return a;
}
const clots = (m: MinionState) => m.attached.some((e) => e.card.name === "Blood Clots");
function withV2(level: "basic" | "superior") {
  const a = arrange(level);
  a.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
  a.engine.choose(`play:Blood Clots:${level}:V1:W:bc`);
  for (let i = 0; i < 60 && !clots(find(a.state, "W")); i++) {
    const dp = a.engine.decision()!;
    a.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
  return a;
}
function burn(a: ReturnType<typeof withV2>) {
  a.engine.choose("act:Blood Clots:bc:burn:V2");
  for (let i = 0; i < 60 && clots(find(a.state, "W")); i++) {
    const dp = a.engine.decision()!;
    a.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
}

describe("Blood Clots", () => {
  it("printed: only minions of ANOTHER Methuselah are offered as targets (positive control: all three)", () => {
    const { engine } = arrange("basic");
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("play:Blood Clots:basic:V1:W:bc");
    expect(ids).toContain("play:Blood Clots:basic:V1:M:bc");
    expect(ids).toContain("play:Blood Clots:basic:V1:N:bc");
    expect(ids.some((i) => i.startsWith("play:Blood Clots:basic:V1:V1:"))).toBe(false);
  });

  it("printed: the attached minion cannot gain blood (any BloodGained goes to the bank); burning still works", () => {
    const { state, engine } = withV2("basic");
    const before = find(state, "W").blood;
    engine.emit({ type: "BloodGained", minion: "W", amount: 2 });
    expect(find(state, "W").blood).toBe(before);
    engine.emit({ type: "BloodBurned", minion: "W", amount: 1 });
    expect(find(state, "W").blood).toBe(before - 1);
    // Positive control: an unmarked minion still gains.
    const m = find(state, "M").blood;
    engine.emit({ type: "BloodGained", minion: "M", amount: 1 });
    expect(find(state, "M").blood).toBe(m + 1);
  });

  it("ANK 20221019-2: blood a minion would gain by ANY effect (a move) goes to the bank, not the minion", () => {
    const { state, engine } = withV2("basic");
    // A move is a burn at the source and a gain at the destination.
    const src = find(state, "V2").blood;
    const wBefore = find(state, "W").blood;
    engine.emit({ type: "BloodBurned", minion: "V2", amount: 1 });
    engine.emit({ type: "BloodGained", minion: "W", amount: 1 });
    expect(find(state, "V2").blood).toBe(src - 1);
    expect(find(state, "W").blood).toBe(wBefore);
  });

  it("printed: any minion (here Alice's own V2) can burn it as an action; basic burns no blood", () => {
    const a = withV2("basic");
    const w = find(a.state, "W").blood;
    expect(a.engine.decision()!.options.map((o) => o.id)).toContain("act:Blood Clots:bc:burn:V2");
    burn(a);
    expect(clots(find(a.state, "W"))).toBe(false);
    expect(find(a.state, "W").blood).toBe(w);
    // And it can gain again.
    a.engine.emit({ type: "BloodGained", minion: "W", amount: 1 });
    expect(find(a.state, "W").blood).toBe(Math.min(w + 1, find(a.state, "W").capacity));
  });

  it("[QUI]: burning the card also burns 1 blood from the attached minion", () => {
    const a = withV2("superior");
    const w = find(a.state, "W").blood;
    expect(w).toBeGreaterThan(0);
    burn(a);
    expect(clots(find(a.state, "W"))).toBe(false);
    expect(find(a.state, "W").blood).toBe(w - 1);
  });
});
