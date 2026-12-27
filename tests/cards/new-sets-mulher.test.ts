/** Mulher de Branco: burns unless 3 ash-heap cards are removed from the game; after a bleed of 1+ against her controller, may be shuffled into the library to deal 2 damage to the acting minion. */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Mulher de Branco";
function recruit(ash: number) {
  const s = threeSeatGame();
  s.seats[0]!.minions[0]!.clan = "Hecata"; // the card prints a Hecata clan icon
  s.seats[0]!.hand = [{ id: "mb", name: N }];
  s.seats[0]!.ashHeap = Array.from({ length: ash }, (_, i) => ({ id: `a${i}`, name: "Dodge" }));
  s.seats[0]!.pool = 10;
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, [["Alice", e.decision()!.options.find((o) => o.id.startsWith(`play:${N}`))!.id]]);
  return { s, e };
}
function settle(e: VtesEngine, choose: (ids: string[]) => string | undefined) {
  for (let i = 0; i < 60; i++) {
    const dp = e.decision(); if (!dp) return;
    const pick = choose(dp.options.map((o) => o.id));
    if (dp.window === "turn.minion" && !pick) return;
    runTrace(e, [[dp.seat, pick ?? dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
}
describe(`${N} — entering play`, () => {
  it("removing three ash-heap cards from the game keeps her", () => {
    const { s, e } = recruit(4);
    settle(e, (ids) => ids.find((i) => i.startsWith(`choice:${N}`) && !i.endsWith(":none")));
    expect(s.seats[0]!.minions.some((m) => m.name === N)).toBe(true);
    expect(s.seats[0]!.ashHeap!.length).toBe(1); // 3 of 4 removed
  });
  it("fewer than three ash-heap cards: she burns at once", () => {
    const { s, e } = recruit(2);
    settle(e, () => undefined);
    expect(s.seats[0]!.minions.some((m) => m.name === N)).toBe(false);
    expect(s.seats[0]!.ashHeap!.length).toBeGreaterThanOrEqual(2); // nothing was removed
  });
  it("declining to pay burns her", () => {
    const { s, e } = recruit(4);
    settle(e, (ids) => ids.find((i) => i.endsWith(":none")));
    expect(s.seats[0]!.minions.some((m) => m.name === N)).toBe(false);
    expect(s.seats[0]!.ashHeap!.length).toBeGreaterThanOrEqual(4);
  });
});
describe(`${N} — retaliation`, () => {
  /** Mulher belongs to Alice. Carol's prey is Alice; Bob's prey is Carol. */
  function table(bleeder: "Bob" | "Carol") {
    const s: GameState = threeSeatGame();
    const stats = testRegistry[N]!.allyEntry!(null);
    const mb = makeAlly("mb", "Alice", stats.life, { strength: stats.strength, bleedAmount: stats.bleed, name: N });
    mb.attached.push({ card: { id: "mb", name: N }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
    s.seats[0]!.minions.push(mb);
    const t = s.frames[0]!;
    if (t.kind === "turn") (t as { seat: string }).seat = bleeder;
    const v = s.seats.find((x) => x.id === bleeder)!.minions[0]!;
    Object.assign(v, { blood: 5, capacity: 6, bleedAmount: 1 });
    return { s, e: new VtesEngine(s, testRegistry), v };
  }
  function bleed(e: VtesEngine, bleeder: string, vid: string) {
    runTrace(e, [[bleeder, `bleed:${vid}`]]);
    for (let i = 0; i < 40; i++) {
      const dp = e.decision(); if (!dp) break;
      const y = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith(`choice:${N}`) && o.id.endsWith(":yes")) : undefined;
      if (y) { runTrace(e, [["Alice", y.id]]); return true; }
      runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    return false;
  }
  it("after a successful bleed on her controller, shuffles into the library and deals 2 damage", () => {
    const { s, e, v } = table("Carol");
    const before = v.blood;
    expect(bleed(e, "Carol", v.id)).toBe(true);
    expect(s.seats[0]!.minions.some((m) => m.id === "mb")).toBe(false);
    expect(s.seats[0]!.library.some((c) => c.id === "mb")).toBe(true);
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.id === "mb")).toBe(false);
    expect(v.blood).toBe(before - 2);
  });
  it("negative: a bleed that does not take pool (0) offers nothing", () => {
    const { s, e, v } = table("Carol");
    v.bleedAmount = 0;
    expect(bleed(e, "Carol", v.id)).toBe(false);
    expect(s.seats[0]!.minions.some((m) => m.id === "mb")).toBe(true);
  });
});
