import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

// ---------------------------------------------------------------------------
// Destructive Secrets (100531). No rulings (rules:lookup prints none).
// "+1 stealth action. Ⓓ Choose any minion; the chosen minion cannot block
// Nosferatu until the end of the turn."
function secrets(vClan = "Nosferatu") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, clan: vClan, disciplines: {} });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Nosferatu", blood: 5 }));
  state.seats[0]!.minions.push(makeMinion("V3", "Alice", { clan: "Toreador", blood: 5 }));
  state.seats[0]!.minions.push(makeMinion("V4", "Alice", { clan: "Nosferatu antitribu", blood: 5 }));
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5 });
  Object.assign(find(state, "W"), { disciplines: {}, blood: 5 });
  state.seats[0]!.hand = [{ id: "ds", name: "Destructive Secrets" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Destructive Secrets"));
function playOn(engine: VtesEngine, target: string): void {
  const o = offers(engine).find((x) => x.includes(`:${target}:`))!;
  runTrace(engine, [["Alice", o]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((x) => x.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((x) => x.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}
/** Bob's block options when the given Alice vampire bleeds. */
function bobBlocks(engine: VtesEngine, bleeder: string): string[] {
  runTrace(engine, [["Alice", `bleed:${bleeder}`], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
  const d = engine.decision()!;
  expect(d.seat).toBe("Bob");
  return d.options.map((o) => o.id).filter((x) => x.startsWith("block:"));
}

describe("Destructive Secrets (100531)", () => {
  it("offers any minion of any Methuselah, the chosen one rides in the play (positive control)", () => {
    const { engine } = secrets();
    const o = offers(engine);
    for (const t of ["M", "W", "N"]) expect(o.some((x) => x.includes(`:${t}:`))).toBe(true);
  });
  it("control: without the card Bob may block a Nosferatu bleeder with M", () => {
    const { engine } = secrets();
    expect(bobBlocks(engine, "V2")).toContain("block:M");
  });
  it("the chosen minion cannot block a Nosferatu this turn, the other minion still can", () => {
    const { engine } = secrets();
    playOn(engine, "M");
    const blocks = bobBlocks(engine, "V2");
    expect(blocks).not.toContain("block:M");
    expect(blocks).toContain("block:W");
  });
  it("negative: the bar is only against Nosferatu — a Toreador is still blockable by the chosen minion", () => {
    const { engine } = secrets();
    playOn(engine, "M");
    expect(bobBlocks(engine, "V3")).toContain("block:M");
  });
  it("negative: Nosferatu antitribu is another clan and is not barred", () => {
    const { engine } = secrets();
    playOn(engine, "M");
    expect(bobBlocks(engine, "V4")).toContain("block:M");
  });
  it("the bar sits on the turn frame, so it ends with the turn", () => {
    const { state, engine } = secrets();
    playOn(engine, "M");
    const turn = state.frames.find((f) => f.kind === "turn") as { minionClanBlockBars?: unknown[] };
    expect(turn.minionClanBlockBars).toEqual([{ minion: "M", clan: "Nosferatu" }]);
  });
  it("the printed cost of 1 blood is paid by the acting vampire (5 -> 4)", () => {
    const { state, engine } = secrets();
    playOn(engine, "M");
    expect(find(state, "V1").blood).toBe(4);
  });
});
