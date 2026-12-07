/**
 * Wave 208 — Art's Traumatic Essence (100100), rebuilt from the printed text
 * (docs/arts-traumatic-essence-design.md).
 *  "+1 stealth action.
 *   [aus] Ⓓ Lock an unlocked minion.
 *   [mel] Ⓓ As [aus] above, and the target minion burns 1 blood or life.
 *   [MEL] Ⓓ Put this card on a ready unlocked minion and lock them. The attached
 *   minion burns 1 blood or life each time they announce an action or attempt to
 *   block. During their master phase, they can lock and burn 1 pool to burn this
 *   card. A minion can have only one Art's Traumatic Essence."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision(); i++) passive(t); };
const ART = (target: string, lvl: string, disc?: string) => (o: string) =>
  o.startsWith(`play:Art's Traumatic Essence:${lvl}`) && o.includes(target) && (disc === undefined || o.includes(disc));

function build(disc: Record<string, "basic" | "superior">, foe: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "h1", name: "Art's Traumatic Essence" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: disc });
  Object.assign(find(state, "W"), { blood: 3, capacity: 6, locked: false, ...foe });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const ENTRY = (bearer: MinionState, id = "ate1") => {
  bearer.attached.push({
    card: { id, name: "Art's Traumatic Essence" }, locked: false, usedThisPhase: false,
    statics: { burnBloodOrLifeOnAction: 1, burnBloodOrLifeOnBlockAttempt: 1 },
    tags: ["Art's Traumatic Essence"], controller: "Alice",
  } as never);
};
const ally = { kind: "ally" as const, capacity: 3, blood: 1, strength: 0, disciplines: {} };
const aus = { aus: "basic" as const };
const melBasic = { aus: "basic" as const, mel: "basic" as const };
const melSup = { aus: "basic" as const, mel: "superior" as const };

describe("Art's Traumatic Essence — [aus] Lock an unlocked minion", () => {
  it("locks the target and burns nothing", () => {
    const t = build(aus);
    take(t, ART(":W:", "basic"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
  });

  it("negative: a locked minion is not a target", () => {
    const t = build(aus, { locked: true });
    expect(ids(t).some(ART(":W:", "basic"))).toBe(false);
    expect(ids(t).some(ART(":M:", "basic"))).toBe(true);
  });

  it("ANK 20210124: a target locked by resolution fizzles — the action succeeds, with no effect", () => {
    const t = build(melBasic);
    take(t, ART(":W:", "basic", "mel"));
    find(t.state, "W").locked = true; // locked after announcement, before resolution
    settle(t);
    expect(find(t.state, "W").blood).toBe(3); // [mel] burn did not happen either
    expect(t.state.seats[0]!.hand.some((c) => c.id === "h1")).toBe(false);
  });

  it("LSJ 20090514: a fizzled MEL action puts nothing on the minion", () => {
    const t = build(melSup);
    take(t, ART(":W:", "superior"));
    find(t.state, "W").locked = true;
    settle(t);
    expect(find(t.state, "W").attached.some((p) => p.card.name === "Art's Traumatic Essence")).toBe(false);
  });

  it("ANK 20210124 / LSJ 20070411: the same text ruling applies to the unlocked-only [aus] mode (no lock, no error)", () => {
    const t = build(aus);
    take(t, ART(":W:", "basic"));
    find(t.state, "W").locked = true;
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
  });
});

describe("Art's Traumatic Essence — [mel] lock and burn 1 blood or life", () => {
  it("locks the vampire and burns 1 blood", () => {
    const t = build(melBasic);
    take(t, ART(":W:", "basic", "mel"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(2);
  });

  it("an ally loses 1 life; an emptied ally burns", () => {
    const t = build(melBasic, { ...ally, blood: 3 });
    take(t, ART(":W:", "basic", "mel"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    const u = build(melBasic, ally);
    take(u, ART(":W:", "basic", "mel"));
    settle(u);
    expect(u.state.seats.flatMap((s) => s.minions).some((x) => x.id === "W")).toBe(false);
  });

  it("negative: [aus] alone burns nothing even when the vampire also has [mel]", () => {
    const t = build(melBasic);
    take(t, (o) => o.startsWith("play:Art's Traumatic Essence:basic") && o.includes(":W:") && !o.includes(":mel:"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
  });
});

describe("Art's Traumatic Essence — multi-discipline", () => {
  it("LSJ 20011204-3: played as [aus], it requires [aus] — a vampire with neither [aus] nor [mel] cannot play it", () => {
    const t = build({ pot: "basic" });
    expect(until(t, (o) => o.startsWith("play:Art's Traumatic Essence"), 20)).toBeUndefined();
  });

  it("PIB 20130704: with [aus] only, the [aus] mode is offered and neither [mel] mode is", () => {
    const t = build(aus);
    expect(ids(t).some((o) => o.startsWith("play:Art's Traumatic Essence:basic"))).toBe(true);
    expect(ids(t).some((o) => o.includes(":mel:"))).toBe(false);
    expect(ids(t).some((o) => o.startsWith("play:Art's Traumatic Essence:superior"))).toBe(false);
  });

  it("PIB 20130704: with [mel] only, the [mel] mode is offered and the [aus] one is not", () => {
    const t = build({ mel: "basic" });
    expect(ids(t).some((o) => o.includes(":mel:"))).toBe(true);
    expect(ids(t).some((o) => o.startsWith("play:Art's Traumatic Essence:basic") && !o.includes(":mel:"))).toBe(false);
  });
});

describe("Art's Traumatic Essence — [MEL] attach", () => {
  it("puts the card on the unlocked minion and locks them; the card stays in play", () => {
    const t = build(melSup);
    take(t, ART(":W:", "superior"));
    settle(t);
    const w = find(t.state, "W");
    expect(w.locked).toBe(true);
    expect(w.attached.some((p) => p.card.name === "Art's Traumatic Essence")).toBe(true);
  });

  it("negative: not offered on a locked minion; not offered on a minion that already has one", () => {
    const t = build(melSup, { locked: true });
    expect(ids(t).some(ART(":W:", "superior"))).toBe(false);
    const u = build(melSup);
    ENTRY(find(u.state, "W"));
    expect(ids(u).some(ART(":W:", "superior"))).toBe(false);
    expect(ids(u).some(ART(":M:", "superior"))).toBe(true);
  });

  it("the attached minion burns 1 blood each time they announce an action", () => {
    const t = build({ aus: "basic" });
    t.state.seats[0]!.hand = [];
    ENTRY(find(t.state, "V1"));
    take(t, (o) => o.startsWith("bleed:"));
    expect(find(t.state, "V1").blood).toBe(5);
  });

  it("negative: a minion without the card burns nothing when announcing", () => {
    const t = build({ aus: "basic" });
    t.state.seats[0]!.hand = [];
    take(t, (o) => o.startsWith("bleed:"));
    expect(find(t.state, "V1").blood).toBe(6);
  });

  it("the attached minion burns 1 blood each time they attempt to block", () => {
    const t = build({ aus: "basic" });
    t.state.seats[0]!.hand = [];
    ENTRY(find(t.state, "W"));
    take(t, (o) => o.startsWith("bleed:") && o.includes("W") === false);
    const hit = until(t, (o) => o.startsWith("block:") && o.includes("W"));
    if (!hit) throw new Error("no block offered by W: " + ids(t).join(" "));
    const before = find(t.state, "W").blood;
    runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
    expect(find(t.state, "W").blood).toBe(before - 1);
  });
});

describe("Art's Traumatic Essence — master phase release", () => {
  function master(): T {
    const t = build({ aus: "basic" });
    t.state.seats[0]!.hand = [];
    Object.assign(t.state.frames[0]!, { phase: "master" });
    ENTRY(find(t.state, "V1"));
    return t;
  }
  const REL = (o: string) => o.startsWith("ability:Art's Traumatic Essence:") && o.endsWith(":bearerBurn");

  it("the bearer can lock and burn 1 pool to burn the card", () => {
    const t = master();
    const pool = t.state.seats[0]!.pool;
    take(t, REL);
    expect(find(t.state, "V1").locked).toBe(true);
    expect(t.state.seats[0]!.pool).toBe(pool - 1);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Art's Traumatic Essence")).toBe(false);
  });

  it("negative: not offered when the bearer is locked, or the controller cannot pay", () => {
    const t = master();
    find(t.state, "V1").locked = true;
    expect(ids(t).some(REL)).toBe(false);
    const u = master();
    u.state.seats[0]!.pool = 0;
    expect(ids(u).some(REL)).toBe(false);
  });

  it("negative: nobody else may use it — it is not offered to another Methuselah's turn", () => {
    const t = master();
    Object.assign(t.state.frames[0]!, { phase: "minion" });
    expect(ids(t).some(REL)).toBe(false);
  });
});
