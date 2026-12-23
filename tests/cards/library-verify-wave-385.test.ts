/**
 * Wave 385 — Cheat the Fates (3.336, 100336): "[tem] Ⓓ Bleed. Minions
 * without Temporis [tem] cannot block this action and this vampire cannot
 * play other cards requiring 1 or more Disciplines this action. [TEM] As
 * [tem] above, and unlock this vampire." [pre] Ⓓ Bleed with +2 bleed.
 * Rulings: LSJ 20011204-3 / PIB 20130704 (multi-discipline: only the
 * discipline used counts) — see tests/cards/amulet-temporal-perception.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const seat = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function game(setup?: (s: GameState) => void) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { tem: "basic", pre: "basic", obf: "basic" }, blood: 8, locked: false });
  state.seats[0]!.hand.push({ id: "ctf", name: "Cheat the Fates" });
  state.seats[0]!.hand.push({ id: "tl", name: "True Love's Face" });
  // A blocker with intercept, so stealth modifiers are "needed" (p. 26).
  find(state, "W").attached.push({
    card: { id: "ic", name: "Test Intercept" }, controller: "Bob", owner: "Bob", locked: false,
    usedThisPhase: false, statics: { intercept: 1 }, tags: [],
  } as never);
  setup?.(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const play = (e: VtesEngine, mode: "tem" | "TEM" | "pre") => {
  const id = mode === "TEM" ? "play:Cheat the Fates:superior:V1:ctf" : mode === "tem" ? "play:Cheat the Fates:basic:V1:ctf" : "play:Cheat the Fates:basic:V1:pre:ctf";
  if (!ids(e).includes(id)) throw new Error(`no ${id}: ${ids(e).join(" | ")}`);
  e.choose(id);
};
/** Pass through the action; report block offers and whether an obf card was ever offered to Alice. */
function watch(e: VtesEngine, state: GameState): { blocks: string[]; obfOffered: boolean } {
  const blocks: string[] = [];
  let obfOffered = false;
  for (let i = 0; i < 40; i++) {
    const dp = e.decision();
    if (!dp) break;
    for (const o of dp.options) {
      if (o.id.startsWith("block:")) blocks.push(o.id);
      if (dp.seat === "Alice" && o.id.startsWith("play:True Love's Face")) obfOffered = true;
    }
    e.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id.startsWith("block:") === false)!.id);
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
  }
  return { blocks, obfOffered };
}

// LSJ 20011204-3 / PIB 20130704: not applicable here — the multi-discipline
// ruling is pinned in tests/cards/amulet-temporal-perception.test.ts; this
// card prints separate [tem] and [pre] clauses, one per Discipline.
describe("Cheat the Fates (100336)", () => {
  it("printed: [tem] bars minions without Temporis from blocking", () => {
    const t = game((s) => Object.assign(find(s, "W"), { disciplines: { cel: "basic" }, locked: false }));
    play(t.engine, "tem");
    expect(watch(t.engine, t.state).blocks).toEqual([]);
  });

  it("printed: positive control — a minion WITH Temporis may still block a [tem] Cheat the Fates", () => {
    const t = game((s) => Object.assign(find(s, "W"), { disciplines: { tem: "basic" }, locked: false }));
    play(t.engine, "tem");
    expect(watch(t.engine, t.state).blocks.some((b) => b.includes("W"))).toBe(true);
  });

  it("printed: positive control — the [pre] mode bars nobody (a minion without Temporis may block)", () => {
    const t = game((s) => Object.assign(find(s, "W"), { disciplines: { cel: "basic" }, locked: false }));
    play(t.engine, "pre");
    expect(watch(t.engine, t.state).blocks.some((b) => b.includes("W"))).toBe(true);
  });

  it("printed: under [tem] this vampire cannot play other cards requiring Disciplines this action", () => {
    const t = game();
    play(t.engine, "tem");
    expect(watch(t.engine, t.state).obfOffered).toBe(false);
  });

  it("printed: positive control — under [pre] the same vampire may play a Discipline card", () => {
    const t = game();
    play(t.engine, "pre");
    expect(watch(t.engine, t.state).obfOffered).toBe(true);
  });

  it("printed: [TEM] \"as [tem] above\" — bars non-Temporis blockers and the actor's Discipline cards", () => {
    const t = game((st) => Object.assign(find(st, "V1"), { disciplines: { tem: "superior", pre: "basic", obf: "basic" } }));
    play(t.engine, "TEM");
    const seen = watch(t.engine, t.state);
    expect(seen.blocks).toEqual([]);
    expect(seen.obfOffered).toBe(false);
  });

  it("printed: [TEM] positive control — a Temporis blocker may block", () => {
    const t = game((st) => {
      Object.assign(find(st, "V1"), { disciplines: { tem: "superior" } });
      Object.assign(find(st, "W"), { disciplines: { tem: "basic" }, locked: false });
    });
    play(t.engine, "TEM");
    expect(watch(t.engine, t.state).blocks.some((b) => b.includes("W"))).toBe(true);
  });

  it("printed: [TEM] unlocks this vampire; [tem] does not", () => {
    const sup = game((st) => Object.assign(find(st, "V1"), { disciplines: { tem: "superior" } }));
    play(sup.engine, "TEM");
    watch(sup.engine, sup.state);
    expect(find(sup.state, "V1").locked).toBe(false);
    const basic = game();
    play(basic.engine, "tem");
    watch(basic.engine, basic.state);
    expect(find(basic.state, "V1").locked).toBe(true);
  });

  it("printed: [pre] is a bleed with +2 bleed, [tem] a plain bleed", () => {
    const poolLost = (mode: "tem" | "pre") => {
      // Nobody can block (no intercept, and the [tem] bar removes the rest).
      const t = game((st) => { find(st, "W").attached.length = 0; });
      const before = seat(t.state, "Bob").pool;
      play(t.engine, mode);
      watch(t.engine, t.state);
      return before - seat(t.state, "Bob").pool;
    };
    expect(poolLost("tem")).toBe(1);
    expect(poolLost("pre")).toBe(3);
  });
});
