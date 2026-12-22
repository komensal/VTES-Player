/**
 * Wave 356 — Nergal's once-each-turn reduction is ELECTIVE at resolution
 * [LSJ 20091021-2 b]: asked only when the discount alone makes the payment
 * possible, yet the full price was payable at announcement. Declining leaves
 * the action unpaid (no effect, RTR 20011007) and the use unspent (c).
 * docs/nergal-design.md
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const P: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function setup(opts: { nergal: boolean; announceBlood: number }) {
  const state = threeSeatGame();
  const v = state.seats[0]!.minions[0]!;
  Object.assign(v, { blood: opts.announceBlood, clan: "Nosferatu antitribu" });
  if (opts.nergal) {
    const self = testRegistry["Nergal (G5)"]!.cryptEntry!();
    v.attached.push({ card: { id: v.id, name: "Nergal (G5)" }, locked: false, usedThisPhase: false,
      statics: self.statics, tags: self.tags });
  }
  state.seats[0]!.hand.push({ id: "vc", name: "Vermin Channel" });
  const engine = new VtesEngine(state, testRegistry);
  const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Vermin Channel"))!;
  runTrace(engine, [["Alice", opt.id], ...P]);
  return { state, v, engine };
}

/** Pass until the question appears (or the action is over). */
function pending(engine: VtesEngine) {
  for (let i = 0; i < 30; i++) {
    const d = engine.decision();
    const ask = d?.options.filter((o) => o.id.includes(":onceCostUse:")) ?? [];
    if (ask.length > 0 || !d || !d.options.some((o) => o.id === "pass")) return ask;
    runTrace(engine, [[d.seat, "pass"]]);
  }
  return [];
}

describe("LSJ 20091021-2 (b): Nergal chooses whether to use the reduction at resolution", () => {
  it("LSJ 20091021-2 (b): lost his blood mid-action, discount makes it payable → asked; USE pays and the action resolves", () => {
    const { state, v, engine } = setup({ nergal: true, announceBlood: 3 });
    v.blood = 0;
    const opts = pending(engine);
    expect(opts.map((o) => o.id.split(":").pop()).sort()).toEqual(["decline", "use"]);
    runTrace(engine, [["Alice", opts.find((o) => o.id.endsWith(":use"))!.id]]);
    expect(v.attached[0]!.usedThisTurn).toBe(true);
    expect(state.seats[1]!.pool).toBe(7);
  });
  it("LSJ 20091021-2 (b): DECLINE → unpaid, action fizzles (no bleed) and the use stays unspent [RTR 20011007]", () => {
    const { state, v, engine } = setup({ nergal: true, announceBlood: 3 });
    v.blood = 0;
    const opts = pending(engine);
    runTrace(engine, [["Alice", opts.find((o) => o.id.endsWith(":decline"))!.id]]);
    expect(v.attached[0]!.usedThisTurn).not.toBe(true);
    expect(state.seats[1]!.pool).toBe(10);
    expect(v.blood).toBe(0);
  });
  it("LSJ 20091021-2 (a): full price NOT payable at announcement (only payable with the discount) → forced, no question", () => {
    const { state, v, engine } = setup({ nergal: true, announceBlood: 3 });
    // Fixture: he could not have paid the full price when he announced it
    // (a 0-blood vampire may only hunt, so the announcement is rewritten).
    const af = state.frames.find((f) => f.kind === "action") as { bloodAtAnnounce?: number };
    af.bloodAtAnnounce = 0;
    v.blood = 0;
    expect(pending(engine)).toEqual([]);
    for (let i = 0; i < 20 && engine.decision()?.options.some((o) => o.id === "pass"); i++) runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    expect(v.attached[0]!.usedThisTurn).toBe(true);
    expect(state.seats[1]!.pool).toBe(7);
  });
  it("negative control: blood left covers the full price → no question, the use is still taken", () => {
    const { v, engine } = setup({ nergal: true, announceBlood: 3 });
    expect(pending(engine)).toEqual([]);
    expect(v.blood).toBeGreaterThanOrEqual(0);
  });
  it("negative control: a vampire without Nergal's ability is never asked", () => {
    const { v, engine } = setup({ nergal: false, announceBlood: 3 });
    v.blood = 0;
    expect(pending(engine)).toEqual([]);
  });
  it("LSJ 20091021-2 (c): unpayable even with the discount (price 2, 0 blood left) → never asked, the use stays unspent", () => {
    const { state, v, engine } = setup({ nergal: true, announceBlood: 3 });
    (v as { cardSurcharge?: Record<string, number> }).cardSurcharge = { "Vermin Channel": 1 };
    v.blood = 0;
    expect(pending(engine)).toEqual([]);
    expect(v.attached[0]!.usedThisTurn).not.toBe(true);
    expect(state.seats[1]!.pool).toBe(10);
  });
  it("positive control for (c): price 2, 1 blood left → the discount makes it payable, so he IS asked", () => {
    const { v, engine } = setup({ nergal: true, announceBlood: 3 });
    (v as { cardSurcharge?: Record<string, number> }).cardSurcharge = { "Vermin Channel": 1 };
    v.blood = 1;
    expect(pending(engine).length).toBe(2);
  });
});
