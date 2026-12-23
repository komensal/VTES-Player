/**
 * Verification wave 383 — Chameleon's Colors (100321), built whole.
 *
 * "[ani] Maneuver. [spi] Press, or maneuver with an optional press. [SPI]
 * Only usable at long range. Strike: combat ends. If this vampire was
 * blocked while performing an action other than bleeding, the action
 * continues as if unblocked."  Cost 1 blood.
 *
 * Rulings: G00071 / RTR 20020501 LSJ 19980109 (after-combat effect not
 * usable if combat continues), G00086 / LSJ 20011204-3 (multi-discipline),
 * G00096 / TOM 19960521 (optional press only this round), G00098 / RTR
 * 19970630 (cannot continue after a combat from a successful action),
 * G00099 / RTR 19941109, ANK 20190116, LSJ 20070808-1 (continue as if
 * unblocked).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CC = "Chameleon's Colors";
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combat = (s: GameState): CombatFrame | undefined => {
  const f = [...s.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
function passive(e: VtesEngine): void {
  const dp = e.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
  e.choose(pick.id);
}

/** Alice's V1 announces `announce` (a bleed, or equipping the Magnum); Bob's
 *  M blocks; stop at the first combat decision. */
function fight(announce: string, disc: Record<string, "basic" | "superior">, o: { long?: boolean; hand?: string[] } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8, strength: 1, disciplines: disc });
  Object.assign(find(state, "M"), { blood: 6, capacity: 8, strength: 1 });
  find(state, "M").attached.push({
    card: { id: "eyes", name: "test intercept" }, locked: false, usedThisPhase: false,
    statics: { intercept: 3 }, tags: [],
  });
  const alice = state.seats[0]!;
  alice.hand.push({ id: "cc", name: CC });
  for (const n of o.hand ?? []) alice.hand.push({ id: `h-${n}`, name: n });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(ids(engine).find((id) => id.startsWith(announce))!);
  for (let i = 0; i < 20 && !ids(engine).includes("block:M"); i++) passive(engine);
  engine.choose("block:M");
  for (let i = 0; i < 40 && !combat(state); i++) passive(engine);
  if (!combat(state)) throw new Error("no combat");
  if (o.long) { combat(state)!.range = "long"; combat(state)!.step = "chooseStrike"; }
  return { state, engine };
}
/** Pass until `prefix` is offered; null if combat ends first. */
function reach(e: VtesEngine, s: GameState, prefix: string): string | null {
  for (let i = 0; i < 80; i++) {
    const hit = ids(e).find((id) => id.startsWith(prefix));
    if (hit) return hit;
    if (!combat(s) || !e.decision()) return null;
    passive(e);
  }
  return null;
}
const everSeen = (e: VtesEngine, s: GameState, prefix: string): boolean => reach(e, s, prefix) !== null;

describe("Chameleon's Colors (100321)", () => {
  it("[ani] basic is a maneuver: offered at the range step; not without [ani]", () => {
    const { state, engine } = fight("bleed:V1", { ani: "basic" });
    expect(everSeen(engine, state, `play:${CC}:basic`)).toBe(true);
    const none = fight("bleed:V1", {});
    expect(everSeen(none.engine, none.state, `play:${CC}`)).toBe(false);
  });

  it("[spi] basic is offered as a press and as a maneuver variant, each its own option", () => {
    const { state, engine } = fight("bleed:V1", { spi: "basic" });
    const seen = new Set<string>();
    for (let i = 0; i < 60 && combat(state) && engine.decision(); i++) {
      ids(engine).filter((id) => id.startsWith(`play:${CC}`)).forEach((id) => seen.add(id));
      passive(engine);
    }
    const all = [...seen].join(" ");
    expect(all).toContain(`play:${CC}:basic:V1:press`);
    expect(all).toContain(`play:${CC}:basic:V1:maneuver`);
    // The superior is NOT available at basic [spi].
    expect(all).not.toContain(`play:${CC}:superior`);
  });

  it("[spi] maneuver variant moves the range AND grants one optional press (this round only, TOM 19960521)", () => {
    const { state, engine } = fight("bleed:V1", { spi: "basic" });
    const id = reach(engine, state, `play:${CC}:basic:V1:maneuver`);
    expect(id).not.toBeNull();
    const cf = combat(state)!;
    expect(cf.range).toBe("close");
    const before = cf.presses.acting;
    engine.choose(id!);
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
    expect(cf.presses.acting).toBe(before + 1);
    expect(find(state, "V1").blood).toBe(5);
  });

  it("[spi] press variant presses (PressUsed) and grants no extra press credit", () => {
    const { state, engine } = fight("bleed:V1", { spi: "basic" });
    // The press step comes after strikes: walk to it.
    let id: string | null = null;
    for (let i = 0; i < 80 && combat(state) && !id; i++) {
      id = ids(engine).find((x) => x.startsWith(`play:${CC}:basic:V1:press`)) ?? null;
      if (!id) passive(engine);
    }
    expect(id).not.toBeNull();
    engine.choose(id!);
    for (let i = 0; i < 6 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
    expect(state.eventLog.some((e) => e.type === "PressUsed")).toBe(true);
    expect(combat(state)!.presses.acting).toBe(0);
  });

  it("[SPI] superior is only usable at long range", () => {
    const close = fight("bleed:V1", { spi: "superior" });
    expect(everSeen(close.engine, close.state, `play:${CC}:superior`)).toBe(false);
    const far = fight("bleed:V1", { spi: "superior" }, { long: true });
    expect(everSeen(far.engine, far.state, `play:${CC}:superior`)).toBe(true);
  });

  it("[SPI] strike: combat ends with no damage, and the 1 blood is paid", () => {
    const { state, engine } = fight("bleed:V1", { spi: "superior" }, { long: true });
    engine.choose(reach(engine, state, `play:${CC}:superior`)!);
    for (let i = 0; i < 60 && combat(state); i++) passive(engine);
    expect(combat(state)).toBeUndefined();
    expect(find(state, "V1").blood).toBe(5);
    expect(find(state, "M").blood).toBe(6);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
  });

  it("[SPI] a blocked bleed does NOT continue (\"other than bleeding\")", () => {
    const { state, engine } = fight("bleed:V1", { spi: "superior" }, { long: true });
    const pool = state.seats[1]!.pool;
    engine.choose(reach(engine, state, `play:${CC}:superior`)!);
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "action" || f.kind === "combat") && engine.decision(); i++) {
      const dp = engine.decision()!;
      const go = dp.options.find((o) => /continue/i.test(o.id) && !o.id.startsWith("press"));
      expect(go, `a bleed must not be offered a continue: ${dp.options.map((o) => o.id).join(", ")}`).toBeUndefined();
      passive(engine);
    }
    expect(state.seats[1]!.pool).toBe(pool);
  });

  it("[SPI] G00099: a blocked non-bleed action (equip) continues as if unblocked", () => {
    const { state, engine } = fight("play:.44 Magnum", { spi: "superior" }, { long: true, hand: [".44 Magnum"] });
    engine.choose(reach(engine, state, `play:${CC}:superior`)!);
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "action" || f.kind === "combat") && engine.decision(); i++) {
      const dp = engine.decision()!;
      const go = dp.options.find((o) => /continue/i.test(o.id) && !o.id.startsWith("press"));
      if (go) engine.choose(go.id); else passive(engine);
    }
    expect(find(state, "V1").attached.some((p) => p.card.id === "h-.44 Magnum")).toBe(true);
  });

  it("[SPI] without playing the card the blocked equip fails (negative control)", () => {
    const { state, engine } = fight("play:.44 Magnum", { spi: "superior" }, { long: true, hand: [".44 Magnum"] });
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "action" || f.kind === "combat") && engine.decision(); i++) passive(engine);
    expect(find(state, "V1").attached.some((p) => p.card.id === "h-.44 Magnum")).toBe(false);
  });

  // G00071: not applicable — Chameleon's Colors prints no "after combat ends" clause of its own;
  //   the action-continuation reuses the shared afterCombatEnds window (tests/cards/after-combat-ends.test.ts).
  // G00086 / LSJ 20011204-3: not applicable beyond the mode requirements asserted above — each mode counts as requiring the discipline used.
  // G00096 / TOM 19960521: the optional press is a one-round credit (grantPress), shared with Dissolution.
  // G00098 / RTR 19970630: not applicable — the card's continuation follows a BLOCK, not a successful action.
});
