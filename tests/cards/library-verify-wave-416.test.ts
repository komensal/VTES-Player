/**
 * Wave 416 — Creation Rites rulings (PIB 20150418, G00054: LSJ 20020115,
 * RTR 19990712, LSJ 20041201-2) and Creep Show's one-archetype clause.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const seat = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const opts = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function rites(over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { capacity: 6, blood: 5, clan: "Tzimisce", sect: "sabbat", title: "archbishop", ...over });
  seat(state, "Alice").hand.push({ id: "cr", name: "Creation Rites" });
  seat(state, "Alice").library = [{ id: "filler", name: "Conditioning" }, { id: "l1", name: "Celerity" }];
  const engine = new VtesEngine(state, testRegistry);
  expect(walkTo(engine, "play:Creation Rites")).toBe(true);
  runTrace(engine, [["Alice", opts(engine).find((o) => o.startsWith("play:Creation Rites"))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp || dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return { state, engine };
}
const P = "choice:Creation Rites:cr:";

describe("Creation Rites rulings", () => {
  it("PIB 20150418: the blood move is decided on resolution — 0 moves nothing, 1 moves one", () => {
    const a = rites();
    runTrace(a.engine, [["Alice", `${P}searchDiscipline:none`]]);
    expect(opts(a.engine)).toContain(`${P}tokenBlood:0`);
    const before = find(a.state, "V1")!.blood;
    runTrace(a.engine, [["Alice", `${P}tokenBlood:0`]]);
    expect(find(a.state, "cr")!.blood).toBe(0);
    expect(find(a.state, "V1")!.blood).toBe(before);
    const b = rites();
    runTrace(b.engine, [["Alice", `${P}searchDiscipline:none`]]);
    const before2 = find(b.state, "V1")!.blood;
    runTrace(b.engine, [["Alice", `${P}tokenBlood:1`]]);
    expect(find(b.state, "cr")!.blood).toBe(1);
    expect(find(b.state, "V1")!.blood).toBe(before2 - 1);
  });

  it("LSJ 20020115: the card in play is a vampire, and is not in the ash heap", () => {
    const { state, engine } = rites();
    runTrace(engine, [["Alice", `${P}searchDiscipline:none`]]);
    runTrace(engine, [["Alice", `${P}tokenBlood:0`]]);
    expect(find(state, "cr")!.kind).toBe("vampire");
    expect(seat(state, "Alice").ashHeap?.some((c) => c.id === "cr") ?? false).toBe(false);
  });

  it("LSJ 20041201-2: burned, it does not go to the crypt", () => {
    const { state, engine } = rites();
    runTrace(engine, [["Alice", `${P}searchDiscipline:none`]]);
    runTrace(engine, [["Alice", `${P}tokenBlood:0`]]);
    expect(find(state, "cr")!.nonUnique).toBe(true);
    engine.burnMinion("cr");
    expect(find(state, "cr")).toBeUndefined();
    expect(seat(state, "Alice").crypt.some((c) => c.id === "cr")).toBe(false);
  });

  // RTR 19990712: not applicable — the uncontrolled-region move needs Banishment
  // (covered by its own card test); Creation Rites adds no code for it.
});

describe("Crematorium (100445) — the Harbinger of Skulls icon is a requirement (p. 10)", () => {
  const table = () => {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("fixture");
    turn.phase = "master";
    turn.masterActionsLeft = 1;
    seat(state, "Alice").hand.push({ id: "crem", name: "Crematorium" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  };
  const has = (e: VtesEngine) => e.decision()!.options.some((o) => o.kind === "playCard" && o.name === "Crematorium");
  it("needs a ready Harbinger of Skulls you control (negative, then positive control)", () => {
    const { state, engine } = table();
    const own = seat(state, "Alice").minions[0]!;
    own.clan = "Ventrue";
    expect(has(engine)).toBe(false);
    own.clan = "Harbinger of Skulls";
    expect(has(engine)).toBe(true);
    own.inTorpor = true;
    expect(has(engine)).toBe(false);
  });
});
