/** Ron Zertnert, S.A.D. Agent: prevents 1 each combat, strikes 1R, press-step unpreventable ping. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { makeAlly, testRegistry } from "../engine/fixtures.ts";
import { fight, ids, until } from "./new-sets-helpers.ts";

const N = "Ron Zertnert, S.A.D. Agent";
function addRon(state: GameState, controller: "Alice" | "Bob"): MinionState {
  const stats = testRegistry[N]!.allyEntry!(null);
  const ron = makeAlly("ron", controller, stats.life, { strength: stats.strength, bleedAmount: stats.bleed, name: N });
  ron.attached.push({ card: { id: "ron", name: N }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === controller)!.minions.push(ron);
  return ron;
}
describe(N, () => {
  it("is an unique mortal ally: 2 life, 1 strength, 1 bleed", () => {
    const stats = testRegistry[N]!.allyEntry!(null);
    expect([stats.life, stats.strength, stats.bleed]).toEqual([2, 1, 1]);
  });
  it("press step: locks to inflict 1 unpreventable damage on the minion opposing another minion of his controller", () => {
    const { state, engine, b } = fight((_a, _b, s) => addRon(s, "Alice"));
    const dp = until(engine, (d) => d.seat === "Alice" && d.window === "combat.press" && ids(d).some((i) => i.includes(":snipe")), 200);
    expect(dp, "snipe offered in the press step").not.toBeNull();
    const before = b.blood;
    engine.choose(ids(dp!).find((i) => i.includes(":snipe"))!);
    expect(state.seats[0]!.minions.find((m) => m.id === "ron")!.locked).toBe(true);
    expect(b.blood).toBe(before - 1);
  });
  it("negative: not offered outside the press step, nor when Ron is locked, nor to the other Methuselah", () => {
    const { engine } = fight((_a, _b, s) => addRon(s, "Alice"));
    const early = engine.decision()!;
    expect(ids(early).some((i) => i.includes(":snipe"))).toBe(false);
    const locked = fight((_a, _b, s) => { addRon(s, "Alice").locked = true; });
    expect(until(locked.engine, (d) => d.window === "combat.press" && ids(d).some((i) => i.includes(":snipe")), 200)).toBeNull();
    const bobs = fight((_a, _b, s) => addRon(s, "Bob"));
    const dp = until(bobs.engine, (d) => d.seat === "Alice" && d.window === "combat.press" && ids(d).some((i) => i.includes(":snipe")), 200);
    expect(dp).toBeNull();
    // positive control: Bob's own Ron is offered to Bob when Bob's vampire is in the combat
    const ctl = fight((_a, _b, s) => addRon(s, "Bob"));
    expect(until(ctl.engine, (d) => d.seat === "Bob" && d.window === "combat.press" && ids(d).some((i) => i.includes(":snipe")), 200)).not.toBeNull();
  });
});

describe(`${N} — prevention`, () => {
  it("as the blocker, offers to prevent 1 damage to himself, once each combat", () => {
    // Bob's blocker W becomes Ron (same id, so the fixture's block:W blocks with him)
    const { engine } = fight((a, b) => {
      const stats = testRegistry[N]!.allyEntry!(null);
      const ron = makeAlly("W", "Bob", stats.life, { strength: stats.strength, bleedAmount: stats.bleed, name: N });
      ron.attached.push({ card: { id: "ron", name: N }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
      Object.assign(b, ron);
      a.blood = 6;
    });
    let offers = 0;
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const p = dp.seat === "Bob" ? ids(dp).find((x) => x.includes(":preventCombat")) : undefined;
      if (p) { offers++; engine.choose(p); continue; }
      engine.choose(ids(dp).find((x) => x === "strike:hand") ?? ids(dp).find((x) => x === "pass") ?? ids(dp)[0]!);
    }
    expect(offers).toBeGreaterThan(0);
    expect(offers).toBe(1); // once each combat
  });
});
