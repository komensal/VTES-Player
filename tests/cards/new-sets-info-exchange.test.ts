/** Information Exchange: allocate 3 points among 1+ Methuselahs, choose one of them; on success look at their hand, discard up to 1, each burns 1 pool per point allocated. */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Information Exchange";
function open() {
  const s = threeSeatGame();
  s.seats[0]!.hand = [{ id: "ie", name: N }];
  s.seats[0]!.minions[0]!.clan = "Nosferatu"; // the card prints a Nosferatu clan icon
  s.seats[1]!.hand = [{ id: "b1", name: "Dodge" }, { id: "b2", name: "Torn Signpost" }];
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, [["Alice", `play:${N}:basic:V1:ie`]]);
  for (let i = 0; i < 12 && !e.decision()!.options.some((o) => o.kind === "chooseTerms"); i++) {
    const dp = e.decision()!;
    runTrace(e, [[dp.seat, "pass"]]);
  }
  return { s, e };
}
describe(N, () => {
  it("terms: one-or-more Methuselahs, and the chosen one must be among those allocated", () => {
    const { e } = open();
    const terms = e.decision()!.options.filter((o) => o.kind === "chooseTerms");
    expect(terms.length).toBeGreaterThan(3);
    for (const t of terms) {
      const chosen = t.params["chosen"]!;
      expect(t.params["alloc"]!.split(",").map((p) => p.split("=")[0])).toContain(chosen);
    }
    expect(terms.some((t) => t.params["alloc"] === "Bob=3")).toBe(true); // a single Methuselah is legal
  });
  it("success: each burns pool per point allocated; the caller sees the chosen hand and may discard one", () => {
    const { s, e } = open();
    const bob = s.seats[1]!.pool, carol = s.seats[2]!.pool;
    const t = e.decision()!.options.find((o) => o.id === "terms:Bob:Bob=2,Carol=1")!;
    expect(t).toBeTruthy();
    runTrace(e, [["Alice", t.id]]);
    for (let i = 0; i < 20; i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id.startsWith(`choice:${N}`))) break;
      const vote = dp.seat === "Alice" ? dp.options.find((o) => o.id.endsWith(":for")) : undefined;
      runTrace(e, [[dp.seat, vote?.id ?? "pass"]]);
    }
    const dp = e.decision()!;
    expect(dp.seat).toBe("Alice");
    const picks = dp.options.filter((o) => o.id.startsWith(`choice:${N}`));
    expect(picks.map((o) => o.label).join("|")).toMatch(/Dodge.*Torn Signpost/);
    runTrace(e, [["Alice", picks.find((o) => o.id.endsWith(":b2"))!.id]]);
    expect(s.seats[1]!.hand.map((c) => c.id)).toEqual(["b1"]);
    expect(s.seats[1]!.ashHeap!.some((c) => c.id === "b2")).toBe(true);
    expect(s.seats[1]!.pool).toBe(bob - 2);
    expect(s.seats[2]!.pool).toBe(carol - 1);
  });
});
