/**
 * Wave 419 — Create Gargoyle (100440), rebuilt whole: a +1 stealth action,
 * Tremere or Tremere antitribu [ANK 20190203], non-sterile actor; the card
 * becomes a 2-capacity slave Gargoyle of the actor's sect, enslaved to the
 * actor's clan, basic vis + flight; master-discipline search; up to 3 blood
 * from the actor; cannot act this turn.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { hasFlight } from "../../src/engine/derived.ts";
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

function offered(over: Partial<MinionState>): boolean {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { capacity: 6, blood: 5, ...over });
  seat(state, "Alice").hand.push({ id: "cg", name: "Create Gargoyle" });
  const engine = new VtesEngine(state, testRegistry);
  return walkTo(engine, "play:Create Gargoyle");
}

function gargoyle(over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { capacity: 6, blood: 5, clan: "Tremere", sect: "camarilla", ...over });
  seat(state, "Alice").hand.push({ id: "cg", name: "Create Gargoyle" });
  seat(state, "Alice").library = [{ id: "filler", name: "Conditioning" }, { id: "l1", name: "Celerity" }];
  const engine = new VtesEngine(state, testRegistry);
  expect(walkTo(engine, "play:Create Gargoyle")).toBe(true);
  runTrace(engine, [["Alice", opts(engine).find((o) => o.startsWith("play:Create Gargoyle"))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp || dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return { state, engine };
}
const P = "choice:Create Gargoyle:cg:";

describe("Create Gargoyle", () => {
  it("ANK 20190203: Tremere OR Tremere antitribu may play it (positive controls)", () => {
    expect(offered({ clan: "Tremere" })).toBe(true);
    expect(offered({ clan: "Tremere antitribu", sect: "sabbat" })).toBe(true);
  });

  it("requires a Tremere vampire: another clan is not offered it", () => {
    expect(offered({ clan: "Brujah" })).toBe(false);
  });

  it("requires a non-sterile vampire", () => {
    expect(offered({ clan: "Tremere", sterile: true })).toBe(false);
  });

  it("becomes a 2-capacity non-unique Gargoyle of the actor's sect, basic vis, flight, enslaved to the actor's clan", () => {
    const { state, engine } = gargoyle({ clan: "Tremere antitribu", sect: "sabbat" });
    runTrace(engine, [["Alice", `${P}searchDiscipline:none`]]);
    runTrace(engine, [["Alice", `${P}tokenBlood:0`]]);
    const g = find(state, "cg")!;
    expect(g.kind).toBe("vampire");
    expect(g.capacity).toBe(2);
    expect(g.clan).toBe("Gargoyle");
    expect(g.sect).toBe("sabbat");
    expect(g.nonUnique).toBe(true);
    expect(g.disciplines["vis"]).toBe("basic");
    expect(hasFlight(g)).toBe(true);
    expect(g.slaveOf).toBe("Tremere antitribu");
    expect(find(state, "V1")!.hasOwnProperty("slaveOf")).toBe(false);
  });

  it("the Gargoyle cannot act this turn", () => {
    const { state, engine } = gargoyle();
    runTrace(engine, [["Alice", `${P}searchDiscipline:none`]]);
    runTrace(engine, [["Alice", `${P}tokenBlood:0`]]);
    expect(find(state, "cg")!.cannotActThisTurn).toBe(true);
  });

  it("moves blood from the acting vampire, capped by the Gargoyle's 2 capacity when no master is put on it", () => {
    const a = gargoyle();
    runTrace(a.engine, [["Alice", `${P}searchDiscipline:none`]]);
    const o = opts(a.engine);
    expect(o).toContain(`${P}tokenBlood:2`);
    expect(o).not.toContain(`${P}tokenBlood:3`);
    const before = find(a.state, "V1")!.blood;
    runTrace(a.engine, [["Alice", `${P}tokenBlood:2`]]);
    expect(find(a.state, "cg")!.blood).toBe(2);
    expect(find(a.state, "V1")!.blood).toBe(before - 2);
  });

  it("up to 3 blood: a +1 capacity master found first makes room for the third", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { capacity: 6, blood: 5, clan: "Tremere", sect: "camarilla" });
    seat(state, "Alice").hand.push({ id: "cg", name: "Create Gargoyle" });
    seat(state, "Alice").library = [{ id: "filler", name: "Conditioning" }, { id: "l1", name: "Celerity" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(walkTo(engine, "play:Create Gargoyle")).toBe(true);
    runTrace(engine, [["Alice", opts(engine).find((o) => o.startsWith("play:Create Gargoyle"))!]]);
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp || dp.window === "choice") break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(opts(engine)).toContain(`${P}searchDiscipline:library:l1`);
    expect(opts(engine).some((o) => o.includes(":filler"))).toBe(false);
    runTrace(engine, [["Alice", `${P}searchDiscipline:library:l1`]]);
    expect(find(state, "cg")!.attached.some((p) => p.card.name === "Celerity")).toBe(true);
    const o = opts(engine);
    expect(o).toContain(`${P}tokenBlood:3`);
    expect(o).not.toContain(`${P}tokenBlood:4`);
    runTrace(engine, [["Alice", `${P}tokenBlood:3`]]);
    expect(find(state, "cg")!.blood).toBe(3);
    expect(find(state, "V1")!.blood).toBe(2);
  });

  it("the actor's blood is the limit: with 1 blood left at most 1 moves", () => {
    const a = gargoyle({ blood: 1 });
    runTrace(a.engine, [["Alice", `${P}searchDiscipline:none`]]);
    const o = opts(a.engine);
    expect(o).toContain(`${P}tokenBlood:1`);
    expect(o).not.toContain(`${P}tokenBlood:2`);
  });

  it("is a legal 'slave' for slave-only clauses; the actor is not", () => {
    const { state, engine } = gargoyle();
    runTrace(engine, [["Alice", `${P}searchDiscipline:none`]]);
    runTrace(engine, [["Alice", `${P}tokenBlood:0`]]);
    expect(find(state, "cg")!.slaveOf).toBe("Tremere");
    expect(find(state, "V1")!.slaveOf).toBeUndefined();
  });
});
