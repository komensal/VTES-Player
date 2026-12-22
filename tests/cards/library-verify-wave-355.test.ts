/**
 * Wave 355 — an action whose cost cannot be paid at resolution: "what cost
 * can be paid is paid, and the action continues with no effect. It is
 * considered successful." [RTR 20011007]; Nergal LSJ 20091021-2 (c).
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const P: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];
const rest: Array<[string, string]> = [...P, ...P, ...P];

function run(opts: { nergal: boolean; blood: number; dropTo: number; onlyWithDiscount?: boolean }) {
  const state = threeSeatGame();
  const v = state.seats[0]!.minions[0]!;
  Object.assign(v, { blood: opts.blood, clan: "Nosferatu antitribu" });
  if (opts.nergal) {
    const self = testRegistry["Nergal (G5)"]!.cryptEntry!();
    v.attached.push({ card: { id: v.id, name: "Nergal (G5)" }, locked: false, usedThisPhase: false,
      statics: self.statics, tags: self.tags });
  }
  state.seats[0]!.hand.push({ id: "vc", name: "Vermin Channel" });
  const engine = new VtesEngine(state, testRegistry);
  const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Vermin Channel"))!;
  runTrace(engine, [["Alice", opt.id], ...P]);
  // Fixture: he could not have paid the full price at announcement (see
  // wave-356 for the elective case, where he could have).
  if (opts.onlyWithDiscount) (state.frames.find((f) => f.kind === "action") as { bloodAtAnnounce?: number }).bloodAtAnnounce = 0;
  v.blood = opts.dropTo; // blood lost during the action
  runTrace(engine, rest);
  return { state, v };
}

describe("RTR 20011007: cost unpayable at resolution → pays what it can, no effect", () => {
  it("RTR 20011007: vampire who lost his blood pays 0 and the bleed does NOT happen", () => {
    const { state, v } = run({ nergal: false, blood: 1, dropTo: 0 });
    expect(v.blood).toBe(0);
    expect(state.seats[1]!.pool).toBe(10); // untouched: no bleed
  });
  it("positive control: same fixture, blood kept → pays 1 and the bleed lands", () => {
    const { state, v } = run({ nergal: false, blood: 2, dropTo: 2 });
    expect(v.blood).toBe(1);
    expect(state.seats[1]!.pool).toBe(9);
  });
  it("LSJ 20091021-2 (a): Nergal with 0 blood left pays the 1-blood card with his discount: it resolves and the use is spent", () => {
    const { state, v } = run({ nergal: true, blood: 3, dropTo: 0, onlyWithDiscount: true });
    expect(v.attached[0]!.usedThisTurn).toBe(true);
    expect(state.seats[1]!.pool).toBe(7);
  });
});
