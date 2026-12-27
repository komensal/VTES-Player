/** Bar Último Trago, Campina Grande: lock on a successful block; no equipment and 1R each in round one. */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { combatOf, ids, step } from "./new-sets-helpers.ts";

const N = "Bar Último Trago, Campina Grande";
function setup(own: "Bob" | "Alice") {
  const s = threeSeatGame();
  const seat = s.seats.find((x) => x.id === own)!;
  seat.permanents.push({ card: { id: "bar", name: N }, controller: own, owner: own, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
  const a = s.seats[0]!.minions[0]!, b = s.seats[1]!.minions[0]!;
  Object.assign(a, { blood: 6, capacity: 6 }); Object.assign(b, { blood: 6, capacity: 6 });
  return { s, a, b, e: new VtesEngine(s, testRegistry) };
}
const BAR = `ability:${N}:bar:barBrawl`;
/** Alice bleeds, Bob blocks; returns whether the Bar was offered to `who` in the first before-range window. */
function run(t: ReturnType<typeof setup>, who: string, take: boolean) {
  step(t.e, `bleed:${t.a.id}`);
  for (let i = 0; i < 40 && !combatOf(t.s); i++) {
    const dp = t.e.decision()!;
    const block = dp.options.find((o) => o.id === `block:${t.b.id}`);
    step(t.e, block?.id);
  }
  const dp = t.e.decision()!;
  expect(dp.window).toBe("combat.beforeRange");
  let offered = false;
  for (let i = 0; i < 4; i++) {
    const d = t.e.decision()!;
    if (d.window !== "combat.beforeRange") break;
    if (d.seat === who && ids(d).includes(BAR)) {
      offered = true;
      if (take) { runTrace(t.e, [[who, BAR]]); take = false; continue; }
    }
    runTrace(t.e, [[d.seat, "pass"]]);
  }
  return offered;
}
describe(N, () => {
  it("locks on a successful block: no equipment either side, 1 damage each in round one only", () => {
    const t = setup("Bob");
    expect(run(t, "Bob", true)).toBe(true);
    const cf = combatOf(t.s)!;
    expect(cf.restrict.acting.equipment && cf.restrict.opposing.equipment).toBe(true);
    expect(t.s.seats[1]!.permanents.find((p) => p.card.id === "bar")!.locked).toBe(true);
    // play round one out with hand strikes and count the environmental damage
    const before = [t.a.blood, t.b.blood];
    for (let i = 0; i < 12 && combatOf(t.s) && combatOf(t.s)!.round === 1; i++) {
      const d = t.e.decision()!;
      runTrace(t.e, [[d.seat, ids(d).find((x) => x === "strike:hand") ?? ids(d).find((x) => x === "pass") ?? ids(d)[0]!]]);
    }
    expect(t.a.blood).toBeLessThan(before[0]!);
    expect(t.b.blood).toBeLessThan(before[1]!);
    expect(combatOf(t.s)?.roundDamage.length ?? 0).toBe(0); // spent: it does not recur
  });
  it("negative: declining leaves the Bar unlocked and combat unrestricted", () => {
    const t = setup("Bob");
    expect(run(t, "Bob", false)).toBe(true);
    const cf = combatOf(t.s)!;
    expect(cf.restrict.acting.equipment || cf.restrict.opposing.equipment).toBe(false);
    expect(t.s.seats[1]!.permanents.find((p) => p.card.id === "bar")!.locked).toBe(false);
  });
  it("negative: a block by a minion its controller does not own offers nothing (Alice's Bar, Bob blocks)", () => {
    const t = setup("Alice");
    expect(run(t, "Alice", true)).toBe(false);
    expect(combatOf(t.s)!.restrict.acting.equipment).toBe(false);
  });
});
