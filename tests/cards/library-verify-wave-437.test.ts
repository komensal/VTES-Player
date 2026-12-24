/**
 * Wave 437 — Death Pact (100509). "This card is an action card that becomes
 * a retainer card. +1 stealth action. [nec] Ⓓ Put this card on a ready
 * vampire. If that vampire is burned, put this card on the vampire who
 * brought this card into play. This card then represents a wraith retainer
 * with 2 life. Once each combat, the vampire with this retainer may treat
 * one aggravated damage inflicted on him or her as normal. [NEC] As above,
 * but the retainer has 3 life."
 * Rulings: none on the card (`npm run rules:lookup -- "Death Pact"` prints
 * "brak wpisu"); the retainer and damage rules are the rulebook's (p. 22,
 * p. 32, p. 34). docs/death-pact-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const DP = "Death Pact";

function base(level: "basic" | "superior" = "basic"): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: { nec: level } });
  state.seats[0]!.hand = [{ id: "dp", name: DP }];
  return state;
}
function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${DP}`));

describe("Death Pact (100509) — playing it", () => {
  it("[nec]: offered on a ready vampire of ANY Methuselah, the actor included", () => {
    const s = base();
    const e = new VtesEngine(s, testRegistry);
    expect(offers(e).some((x) => x.includes(":basic:V1:W:"))).toBe(true); // Bob's
    expect(offers(e).some((x) => x.includes(":basic:V1:N:"))).toBe(true); // Carol's
    expect(offers(e).some((x) => x.includes(":basic:V1:V1:"))).toBe(true); // own
  });
  it("negative: a vampire in torpor is not a READY vampire (positive control above)", () => {
    const s = base();
    Object.assign(find(s, "W"), { inTorpor: true });
    const e = new VtesEngine(s, testRegistry);
    expect(offers(e).some((x) => x.includes(":V1:W:"))).toBe(false);
    expect(offers(e).some((x) => x.includes(":V1:N:"))).toBe(true);
  });
  it("negative: a vampire without [nec] cannot play it", () => {
    const s = base();
    Object.assign(find(s, "V1"), { disciplines: {} });
    expect(offers(new VtesEngine(s, testRegistry))).toEqual([]);
  });
  it("[nec] has no [NEC] mode; [NEC] offers the superior mode", () => {
    const basic = offers(new VtesEngine(base("basic"), testRegistry));
    expect(basic.some((x) => x.includes(":superior:"))).toBe(false);
    const sup = offers(new VtesEngine(base("superior"), testRegistry));
    expect(sup.some((x) => x.includes(":superior:"))).toBe(true);
  });
  it("on success the card sits on the chosen vampire as a WRAITH retainer with 2 life, controlled by its player", () => {
    const s = base();
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e).find((x) => x.includes(":basic:V1:W:"))!);
    const att = find(s, "W").attached.find((p) => p.card.id === "dp")!;
    expect(att).toBeTruthy();
    expect(att.tags).toContain("retainer");
    expect(att.tags).toContain("wraith");
    expect(att.life).toBe(2);
    expect(att.statics.movesToBringerWhenBearerBurns).toBe(true);
    expect(att.statics.oneAggravatedAsNormalPerCombat).toBe(true);
    expect(att.controller).toBe("Alice");
    expect(att.chosen).toBe("V1");
    expect(find(s, "V1").attached.some((p) => p.card.id === "dp")).toBe(false);
    // An action card that became a retainer is not filed in the ash heap.
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.id === "dp")).toBe(false);
  });
  it("[NEC]: the retainer has 3 life", () => {
    const s = base("superior");
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e).find((x) => x.includes(":superior:V1:W:"))!);
    expect(find(s, "W").attached.find((p) => p.card.id === "dp")!.life).toBe(3);
  });
});

describe("Death Pact (100509) — if that vampire is burned", () => {
  function placed(level: "basic" | "superior" = "basic"): { s: GameState; e: VtesEngine } {
    const s = base(level);
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e).find((x) => x.includes(`:${level}:V1:W:`))!);
    return { s, e };
  }
  it("the card moves to the vampire who brought it into play, with its FULL life again", () => {
    const { s, e } = placed();
    find(s, "W").attached.find((p) => p.card.id === "dp")!.life = 1; // worn down
    (e as unknown as { burnMinion(id: string): void }).burnMinion("W");
    const att = find(s, "V1").attached.find((p) => p.card.id === "dp");
    expect(att).toBeTruthy();
    expect(att!.life).toBe(2);
    expect(att!.tags).toContain("retainer");
    expect(att!.chosen).toBe("V1");
    expect(att!.controller).toBe("Alice");
    expect(s.seats.some((x) => (x.ashHeap ?? []).some((c) => c.id === "dp"))).toBe(false);
  });
  it("[NEC] refills to 3", () => {
    const { s, e } = placed("superior");
    (e as unknown as { burnMinion(id: string): void }).burnMinion("W");
    expect(find(s, "V1").attached.find((p) => p.card.id === "dp")!.life).toBe(3);
  });
  it("negative: when the bringer has already left play, the card stays burned", () => {
    const { s, e } = placed();
    (e as unknown as { burnMinion(id: string): void }).burnMinion("V1");
    (e as unknown as { burnMinion(id: string): void }).burnMinion("W");
    expect(s.seats.flatMap((x) => x.minions).some((m) => m.attached.some((p) => p.card.id === "dp"))).toBe(false);
  });
  it("negative: the bringer burned itself — it was its own bearer — nothing to move to", () => {
    const s = base();
    const e = new VtesEngine(s, testRegistry);
    resolveUnblocked(e, offers(e).find((x) => x.includes(":basic:V1:V1:"))!);
    expect(find(s, "V1").attached.some((p) => p.card.id === "dp")).toBe(true);
    (e as unknown as { burnMinion(id: string): void }).burnMinion("V1");
    expect(s.seats.flatMap((x) => x.minions).some((m) => m.attached.some((p) => p.card.id === "dp"))).toBe(false);
  });
});

describe("Death Pact (100509) — one aggravated damage as normal, once each combat", () => {
  /** Alice's V1 (pro superior) hand-strikes Bob's M after a Bone Spur / Burning Wrath. */
  function fight(card: string, mode: string, withPact: boolean, spent = false) {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { blood: 4, capacity: 4, disciplines: { pro: "superior", pot: "superior" } });
    const m = find(state, "M");
    m.blood = m.capacity;
    if (withPact) {
      m.attached.push({
        card: { id: "dpm", name: DP }, controller: "Bob", locked: false, usedThisPhase: false,
        statics: { oneAggravatedAsNormalPerCombat: true }, tags: [DP, "retainer", "wraith"], life: 2,
      } as never);
    }
    state.seats[0]!.hand.push({ id: "ag0", name: card });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    if (spent) cf.usedThisCombat.push("dpm");
    for (let i = 0; i < 16; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "combat.beforeStrikes" || dp.window === "combat.chooseStrike") {
        const id = dp.options.find((o) => o.id.startsWith(`play:${card}:${mode}`));
        if (id) { engine.choose(id.id); break; }
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    for (let i = 0; i < 24 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id.startsWith("strike:"));
      if (!pick) break;
      engine.choose(pick.id);
    }
    return { m, cf };
  }

  it("positive control (no Death Pact): one aggravated point sends M to torpor, blood untouched", () => {
    const r = fight("Bone Spur", "basic", false);
    expect(r.m.inTorpor).toBe(true);
    expect(r.m.blood).toBe(r.m.capacity);
  });
  it("with Death Pact: that one aggravated point is treated as normal — mended with 1 blood, M stays ready", () => {
    const r = fight("Bone Spur", "basic", true);
    expect(r.m.inTorpor).toBeFalsy();
    expect(r.m.blood).toBe(r.m.capacity - 1);
    expect(r.cf.usedThisCombat).toContain("dpm");
  });
  it("only ONE point: of two aggravated points the second still wounds (M to torpor)", () => {
    const r = fight("Burning Wrath", "basic", true);
    expect(r.m.inTorpor).toBe(true);
    expect(r.cf.usedThisCombat).toContain("dpm");
  });
  it("once each COMBAT: already used this combat, the aggravated point wounds as usual", () => {
    const r = fight("Bone Spur", "basic", true, true);
    expect(r.m.inTorpor).toBe(true);
    expect(r.m.blood).toBe(r.m.capacity);
  });
});
