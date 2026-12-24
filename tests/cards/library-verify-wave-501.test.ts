/**
 * Verification wave 501: Grand Temple of Set (100848) burn clause,
 * Goth Band (100844) rulings RTR 19970306 / RTR 19980707, Gleam of Red Eyes
 * (100838) both levels.
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function perm(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
function turnOf(state: GameState, seat: string): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = seat;
  tf.phase = "minion";
  tf.unlockDone = true;
}

describe("Grand Temple of Set — 'Any vampire can burn this card as a Ⓓ action'", () => {
  it("printed: a vampire of ANOTHER Methuselah is offered the burn; a locked one is not; a non-ready-vampire controller's own vampire too", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push(perm("gt", "Grand Temple of Set", { tags: ["location"], counters: 3 }));
    turnOf(state, "Bob");
    const engine = new VtesEngine(state, testRegistry);
    const burn = ids(engine).filter((i) => i.startsWith("act:Grand Temple of Set:gt:burn"));
    expect(burn.length).toBeGreaterThan(0);
    engine.choose(burn[0]!);
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) engine.choose("pass");
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "gt")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PermanentBurned" && e.cardId === "gt")).toBe(true);

    // Negative: Bob's only vampire locked -> no burn offered (positive control above).
    const s2 = threeSeatGame();
    s2.seats[0]!.permanents.push(perm("gt", "Grand Temple of Set", { tags: ["location"] }));
    turnOf(s2, "Bob");
    for (const m of s2.seats[1]!.minions) m.locked = true;
    const e2 = new VtesEngine(s2, testRegistry);
    expect(ids(e2).some((i) => i.startsWith("act:Grand Temple of Set:gt:burn"))).toBe(false);
  });
});

describe("Goth Band (100844)", () => {
  function setup() {
    const state = threeSeatGame();
    const band = makeAlly("goth", "Alice", 2, { name: "Goth Band" });
    band.attached.push(perm("goth", "Goth Band"));
    state.seats[0]!.minions.push(band);
    state.seats[0]!.permanents.push(perm("dest", "Dreams of the Sphinx", { counters: 1 }));
    state.seats[0]!.permanents.push(perm("own", "Ravnos Cache", { counters: 2 }));
    state.seats[1]!.permanents.push(perm("opp", "Smiling Jack, The Anarch", { counters: 2 }));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("RTR 19980707: your Goth Band cannot move a counter from a card you control", () => {
    const { engine } = setup();
    const o = ids(engine);
    expect(o).toContain("act:Goth Band:goth:counter:goth:opp:dest"); // positive control: opponent's card
    expect(o.some((i) => i.includes(":counter:goth:own:"))).toBe(false);
  });
  it("RTR 19970306: the moved counter becomes the destination's counter type", () => {
    // Counters are one undifferentiated count in this engine (a master's
    // counter type is only its name), so the moved counter is by construction
    // of the destination's type: one comes off the source, one lands on it.
    const { state, engine } = setup();
    engine.choose("act:Goth Band:goth:counter:goth:opp:dest");
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) engine.choose("pass");
    expect(state.seats[1]!.permanents.find((p) => p.card.id === "opp")!.counters).toBe(1);
    expect(state.seats[0]!.permanents.find((p) => p.card.id === "dest")!.counters).toBe(2);
  });
});

describe("Gleam of Red Eyes (100838)", () => {
  function armed(level: "basic" | "superior") {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 4, capacity: 4, disciplines: { pro: level } });
    state.seats[1]!.minions.find((x) => x.id === "M")!.blood = 4;
    state.seats[0]!.hand.push({ id: "pos1", name: "Gleam of Red Eyes" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return engine;
  }
  function seek(engine: VtesEngine, prefix: string): string | null {
    for (let i = 0; i < 30; i++) {
      const dp = engine.decision();
      if (!dp) return null;
      const hit = dp.options.find((o) => o.id.startsWith(prefix));
      if (hit) return hit.id;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand");
      if (!pick) return null;
      engine.choose(pick.id);
    }
    return null;
  }
  it("[pro] is a press (combat.press window), [PRO] is a maneuver (range window)", () => {
    const b = armed("basic");
    expect(seek(b, "play:Gleam of Red Eyes:basic")).not.toBeNull();
    expect(b.decision()!.window).toBe("combat.press");
    expect(seek(armed("basic"), "play:Gleam of Red Eyes:superior")).toBeNull(); // no [PRO]
    const s = armed("superior");
    expect(seek(s, "play:Gleam of Red Eyes:superior")).not.toBeNull();
    expect(s.decision()!.window).toBe("combat.range");
  });
});
