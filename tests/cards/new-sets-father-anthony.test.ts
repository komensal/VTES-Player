/** Father Anthony: discipline cards cost the opposing vampire +1 blood; once each combat strike: dodge or strike: stun. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { makeAlly, testRegistry } from "../engine/fixtures.ts";
import { fight, ids, until } from "./new-sets-helpers.ts";

const N = "Father Anthony";
function asFatherAnthony(b: MinionState) {
  const stats = testRegistry[N]!.allyEntry!(null);
  const fa = makeAlly("W", "Bob", stats.life, { strength: stats.strength, bleedAmount: stats.bleed, name: N });
  fa.attached.push({ card: { id: "fa", name: N }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  Object.assign(b, fa);
}
const gate = (a: MinionState, s: GameState, blood: number) => {
  Object.assign(a, { blood, capacity: 6, disciplines: { pot: "basic" } });
  s.seats[0]!.hand = [{ id: "tg", name: "Slam" }];
};
const gatePlays = (engine: ReturnType<typeof fight>["engine"]) => {
  const dp = until(engine, (d) => d.seat === "Alice" && d.window === "combat.chooseStrike", 100);
  return dp ? ids(dp).filter((i) => i.startsWith("play:Slam")) : null;
};
describe(N, () => {
  it("the opposing vampire pays +1 blood for a discipline card: Slam (1 blood) is unplayable at 1 blood against Father Anthony, playable without him", () => {
    const withFa = fight((a, b, s) => { gate(a, s, 1); asFatherAnthony(b); });
    expect(gatePlays(withFa.engine)).toEqual([]);
    const plain = fight((a, _b, s) => gate(a, s, 1));
    expect(gatePlays(plain.engine)!.length).toBeGreaterThan(0);
    const funded = fight((a, b, s) => { gate(a, s, 2); asFatherAnthony(b); });
    expect(gatePlays(funded.engine)!.length).toBeGreaterThan(0); // 2 blood pays 1 + the 1 extra
  });
  it("offers strike: dodge and strike: stun, once each combat (one use spends both)", () => {
    const { engine } = fight((a, b) => { a.blood = 6; asFatherAnthony(b); });
    const dp = until(engine, (d) => d.seat === "Bob" && d.window === "combat.chooseStrike" && ids(d).some((i) => i.includes(":stunStrike")), 100);
    expect(dp).not.toBeNull();
    expect(ids(dp!).some((i) => i.endsWith(":dodge"))).toBe(true);
  });
  it("stun: the opposing minion is locked with a stun counter after combat", () => {
    const { state, engine, a } = fight((a0, b) => { a0.blood = 6; a0.locked = false; asFatherAnthony(b); });
    const dp = until(engine, (d) => d.seat === "Bob" && d.window === "combat.chooseStrike" && ids(d).some((i) => i.includes(":stunStrike")), 100)!;
    engine.choose(ids(dp).find((i) => i.includes(":stunStrike"))!);
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "combat"); i++) {
      const d = engine.decision()!;
      engine.choose(ids(d).find((x) => x === "strike:hand") ?? ids(d).find((x) => x === "pass") ?? ids(d)[0]!);
    }
    expect(a.counters?.["stun"] ?? 0).toBe(1);
    expect(a.locked).toBe(true);
  });
  it("negative: no stun strike once the ability has been used in the combat", () => {
    const { state, engine } = fight((a, b) => { a.blood = 6; asFatherAnthony(b); });
    const dp = until(engine, (d) => d.seat === "Bob" && d.window === "combat.chooseStrike" && ids(d).some((i) => i.includes(":dodge")), 100)!;
    engine.choose(ids(dp).find((i) => i.endsWith(":dodge"))!);
    const cf = state.frames.find((f) => f.kind === "combat") as { usedThisCombat: string[] };
    expect(cf.usedThisCombat).toContain("fa"); // the shared once-per-combat latch is spent
    // every later offer in this combat omits both options
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "combat"); i++) {
      const d = engine.decision()!;
      expect(ids(d).some((x) => x.includes(":stunStrike") || x.includes(":dodge"))).toBe(false);
      engine.choose(ids(d).find((x) => x === "strike:hand") ?? ids(d).find((x) => x === "pass") ?? ids(d)[0]!);
    }
  });
});
