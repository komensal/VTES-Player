/**
 * Greater Curse (3.854, 100854):
 * "+1 stealth action. [dai] Ⓓ Bleed and gain 1 pool. [mal] Ⓓ Put this card
 *  on an ally or a younger vampire. Bleed actions and combat cards cost this
 *  minion an additional blood or life. A minion can have only one Greater
 *  Curse. [MAL] As [mal] above, but the vampire need not be younger."
 * Ruling G00086 (multi-Discipline: requires the Discipline being used).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, bleedAnnounceTax, currentStealth, playCostFor } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions.find((m) => m.id === "V1")!;
const w = (s: GameState) => s.seats[1]!.minions.find((m) => m.id === "W")!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const curse = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Greater Curse:"));

function table(o: { level?: "basic" | "superior"; disc?: string; foeCap?: number; ally?: boolean; foeAlly?: boolean } = {}) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "a0", name: "Greater Curse" }];
  Object.assign(v1(state), { blood: 4, capacity: 7, disciplines: { [o.disc ?? "mal"]: o.level ?? "basic" } });
  Object.assign(w(state), { blood: 4, capacity: o.foeCap ?? 5 });
  if (o.foeAlly) state.seats[1]!.minions.push(makeMinion("A", "Bob", { kind: "ally", blood: 3, capacity: 0 }));
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function finish(t: ReturnType<typeof table>) {
  for (let i = 0; i < 30 && t.state.frames.length > 1; i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
}

const onTarget = (opts: string[], target: string) => opts.filter((x) => x.includes(`:${target}:`));

describe("Greater Curse (100854)", () => {
  it("G00086: [dai] bleeds and gains 1 pool; a [mal] vampire is not offered it, nor a [dai] one the curse", () => {
    const t = table({ disc: "dai" });
    const alice = t.state.seats[0]!.pool;
    const bob = t.state.seats[1]!.pool;
    const opts = curse(t.engine);
    expect(opts).toHaveLength(1);
    runTrace(t.engine, [["Alice", opts[0]!]]);
    finish(t);
    expect(t.state.seats[0]!.pool).toBe(alice + 1);
    expect(t.state.seats[1]!.pool).toBe(bob - 1);
    expect(v1(t.state).blood).toBe(3); // the card's 1 blood
    const m = table({ disc: "mal" });
    expect(onTarget(curse(m.engine), "W")).toHaveLength(1);
    // Every option is a [mal] one: no [dai] bleed for a [mal] vampire.
    expect(curse(m.engine).every((x) => x.includes(":mal:"))).toBe(true);
  });

  it("[mal] may target an ally or a younger vampire, not an equal or older one; [MAL] any", () => {
    expect(onTarget(curse(table({ foeCap: 6 }).engine), "W")).toHaveLength(1);
    expect(onTarget(curse(table({ foeCap: 7 }).engine), "W")).toEqual([]);
    expect(onTarget(curse(table({ foeCap: 10 }).engine), "W")).toEqual([]);
    expect(onTarget(curse(table({ foeCap: 10, level: "superior" }).engine), "W").length).toBeGreaterThan(0);
    expect(onTarget(curse(table({ foeAlly: true }).engine), "A")).toHaveLength(1);
  });

  const cursed = (target: "W" | "A" = "W") => {
    const t = table({ foeAlly: target === "A" });
    runTrace(t.engine, [["Alice", onTarget(curse(t.engine), target)[0]!]]);
    finish(t);
    const m = t.state.seats[1]!.minions.find((x) => x.id === target)!;
    expect(m.attached.map((p) => p.card.name)).toContain("Greater Curse");
    return { ...t, m };
  };

  it("has +1 stealth and only one per minion", () => {
    // A fresh table whose W already bears the card.
    const t = table();
    w(t.state).attached.push(...cursed().m.attached);
    const again = curse(t.engine);
    expect(onTarget(again, "N").length).toBeGreaterThan(0); // positive control
    expect(onTarget(again, "W")).toEqual([]);
    const fresh = table();
    runTrace(fresh.engine, [["Alice", onTarget(curse(fresh.engine), "W")[0]!]]);
    const action = () => fresh.state.frames.find((f) => f.kind === "action");
    for (let i = 0; i < 4 && !action(); i++) {
      const dp = fresh.engine.decision()!;
      runTrace(fresh.engine, [[dp.seat, "pass"]]);
    }
    const af = action();
    expect(af?.kind).toBe("action");
    if (af?.kind === "action") expect(currentStealth(fresh.state, af.actionId)).toBe(1);
  });

  it("taxes the bearer's bleeds by 1 blood or life, allies included, and nobody else's", () => {
    const t = cursed();
    expect(bleedAnnounceTax(t.m, "Alice")).toBe(1);
    expect(bleedAnnounceTax(t.m, "Carol")).toBe(1);
    expect(bleedAnnounceTax(v1(t.state), "Bob")).toBe(0);
    const a = cursed("A");
    expect(bleedAnnounceTax(a.m, "Alice")).toBe(1);
  });

  it("combat cards cost the bearer +1; other cards and other minions are untouched", () => {
    const t = cursed();
    const price = (who: ReturnType<typeof w>, types: ("combat" | "actionModifier")[]) =>
      playCostFor(t.state, { name: "x", bloodCost: 0, poolCost: 0, types, requires: [], requiresClans: [], tags: [] }, who, null, null).blood;
    expect(price(t.m, ["combat"])).toBe(1);
    expect(price(t.m, ["actionModifier"])).toBe(0);
    expect(price(v1(t.state), ["combat"])).toBe(0);
  });
});
