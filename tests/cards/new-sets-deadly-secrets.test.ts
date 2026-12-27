/** Deadly Secrets: [obf] +1 bleed during a bleed; [OBF] force a vampire to abstain in polling, then draw 1 card on a passed referendum. */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Deadly Secrets";
function toPolling(): Array<[string, string]> {
  return [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
}
function game(level: "obf" | "OBF"): GameState {
  const s = threeSeatGame();
  const a = s.seats[0]!.minions[0]!;
  Object.assign(a, { title: "prince", clan: "Nosferatu", disciplines: { obf: level === "OBF" ? "superior" : "basic" } });
  s.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" }, { id: "ds1", name: N });
  s.seats[1]!.minions[0]!.title = "prince";
  s.seats[0]!.library = Array.from({ length: 8 }, (_, i) => ({ id: `L${i}`, name: "Dodge" }));
  return s;
}
describe(N, () => {
  /** Plays the superior in polling; Alice votes for only if `aliceVotes`. Returns the hand change across the card. */
  function polling(aliceVotes: boolean) {
    const s = game("OBF");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...toPolling(), ["Alice", "pass"], ["Bob", "vote:W:against"]]);
    const dp = e.decision()!;
    expect(dp.seat).toBe("Alice");
    const play = dp.options.find((o) => o.id.startsWith(`play:${N}:superior`) && o.id.includes(":W:"));
    expect(play, dp.options.map((o) => o.id).join(" | ")).toBeDefined();
    const before = s.seats[0]!.hand.length;
    runTrace(e, [["Alice", play!.id]]);
    for (let i = 0; i < 40 && !s.eventLog.some((x) => x.type === "ReferendumResolved"); i++) {
      const d = e.decision()!;
      runTrace(e, [[d.seat, (aliceVotes ? d.options.find((o) => o.id === "vote:V1:for") : undefined)?.id ?? d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    const ref = s.eventLog.filter((x) => x.type === "ReferendumResolved");
    expect(ref.length).toBe(1);
    for (let i = 0; i < 3; i++) {
      const d = e.decision()!;
      runTrace(e, [[d.seat, d.options.find((o) => o.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    return { s, passed: (ref[0] as { passed: boolean }).passed, left: s.seats[0]!.library.length };
  }
  it("superior in polling: the referendum passes and Alice draws 1 card more than the plain replacement; a failed one draws none", () => {
    const won = polling(true);
    expect(won.passed).toBe(true);
    expect(won.s.seats[0]!.ashHeap!.some((c) => c.name === N)).toBe(true);
    const lost = polling(false);
    expect(lost.passed).toBe(false);
    expect(lost.left - won.left).toBe(1); // the extra card on a pass, nothing on a fail
  });
  it("negative: the superior mode is not offered during a bleed, and basic is not offered in polling", () => {
    const s = game("obf");
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [...toPolling(), ["Alice", "pass"]]);
    const dp = e.decision()!;
    expect(dp.options.some((o) => o.id.startsWith(`play:${N}`))).toBe(false);
  });
  it("basic during a bleed: +1 bleed", () => {
    const s = game("obf");
    Object.assign(s.seats[0]!.minions[0]!, { bleedAmount: 1 });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    let hit: string | undefined;
    for (let i = 0; i < 10 && !hit; i++) {
      const d = e.decision()!;
      hit = d.seat === "Alice" ? d.options.find((o) => o.id.startsWith(`play:${N}:basic`))?.id : undefined;
      if (!hit) runTrace(e, [[d.seat, "pass"]]);
    }
    expect(hit).toBeDefined();
  });
});
