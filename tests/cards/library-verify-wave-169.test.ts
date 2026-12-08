/**
 * Wave 169 — Jar the Soul (101021) and Cryptic Mission (100477), both rebuilt
 * from the printed text. [ANK 20220507] directed burn of an ally; [TOM 19951212-2].
 *  Jar:  "+1 stealth action. [nec] Ⓓ Lock a ready minion. [NEC] As above, and
 *         burn 1 blood or life from the target minion."
 *  Cryptic: "+1 stealth action. [tha] Ⓓ Burn 1 blood on a vampire, or do 1
 *         unpreventable damage to any ally or retainer. [THA] As above, and the
 *         acting vampire gains 1 blood from the blood bank."
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const minion = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
const find = (state: GameState, id: string): MinionState => {
  const m = minion(state, id);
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

const JAR = (target: string, lvl: string) => (o: string) => o.startsWith(`play:Jar the Soul:${lvl}`) && o.includes(target);
const CRY = (target: string, lvl: string) => (o: string) => o.startsWith(`play:Cryptic Mission:${lvl}`) && o.includes(target);

function build(card: string, disc: string, foe: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "h1", name: card }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { [disc]: "superior" } });
  Object.assign(find(state, "W"), { blood: 3, capacity: 6, locked: false, ...foe });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ally = { kind: "ally" as const, capacity: 3, blood: 1, strength: 0, disciplines: {} };

describe("Jar the Soul", () => {
  it("basic: locks the ready minion and burns nothing", () => {
    const t = build("Jar the Soul", "nec");
    take(t, JAR(":W", "basic"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
  });

  it("superior: locks and burns 1 blood from a vampire", () => {
    const t = build("Jar the Soul", "nec");
    take(t, JAR(":W", "superior"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(2);
  });

  it("superior on a 1-life ally: burns 1 life and the emptied ally burns", () => {
    const t = build("Jar the Soul", "nec", ally);
    take(t, JAR(":W", "superior"));
    settle(t);
    expect(minion(t.state, "W")).toBeUndefined();
  });

  it("superior on a 3-life ally: loses 1 life, survives", () => {
    const t = build("Jar the Soul", "nec", { ...ally, blood: 3 });
    take(t, JAR(":W", "superior"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "W").locked).toBe(true);
  });

  it("a locked ready minion remains a legal no-effect target; basic never burns the ally", () => {
    const t = build("Jar the Soul", "nec", { locked: true });
    expect(ids(t).some(JAR(":W", "basic"))).toBe(true);
    take(t, JAR(":W", "basic"));
    settle(t);
    expect(find(t.state, "W").locked).toBe(true);
    expect(find(t.state, "W").blood).toBe(3);
    const u = build("Jar the Soul", "nec", { ...ally, blood: 1 });
    take(u, JAR(":W", "basic"));
    settle(u);
    expect(find(u.state, "W").blood).toBe(1);
  });

  it("negative: a vampire lacking [nec] is not offered it", () => {
    const t = build("Jar the Soul", "pot");
    expect(until(t, (o) => o.startsWith("play:Jar the Soul"), 30)).toBeUndefined();
  });
});

describe("Cryptic Mission", () => {
  it("basic: burns 1 blood on a vampire, actor gains nothing", () => {
    const t = build("Cryptic Mission", "tha");
    take(t, CRY(":W", "basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "V1").blood).toBe(6);
  });

  it("superior: the acting vampire gains 1 blood from the bank", () => {
    const t = build("Cryptic Mission", "tha");
    take(t, CRY(":W", "superior"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(2);
    expect(find(t.state, "V1").blood).toBe(7);
  });

  it("1 damage burns a 1-life ally; a 3-life ally just loses 1", () => {
    const t = build("Cryptic Mission", "tha", ally);
    take(t, CRY(":W", "basic"));
    settle(t);
    expect(minion(t.state, "W")).toBeUndefined();
    const u = build("Cryptic Mission", "tha", { ...ally, blood: 3 });
    take(u, CRY(":W", "basic"));
    settle(u);
    expect(find(u.state, "W").blood).toBe(2);
  });

  it("a retainer takes 1 damage (and burns at 0 life)", () => {
    const t = build("Cryptic Mission", "tha");
    find(t.state, "M").attached.push({ card: { id: "rt", name: "rt" }, locked: false, usedThisPhase: false, statics: {}, tags: ["ghoul"], life: 2 });
    const mBlood = find(t.state, "M").blood;
    take(t, CRY(":rt", "basic"));
    settle(t);
    expect(find(t.state, "M").attached.find((p) => p.card.id === "rt")?.life).toBe(1);
    expect(find(t.state, "M").blood).toBe(mBlood);
  });

  it("a 1-blood vampire is emptied; basic grants the actor nothing", () => {
    const t = build("Cryptic Mission", "tha", { blood: 1 });
    take(t, CRY(":W", "basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(0);
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("burning an ally counts as a directed action burning it [ANK 20220507]", () => {
  const PT = (o: string) => o.startsWith("play:Predator's Transformation:superior");
  const withPT = (card: string, disc: string, foe: Partial<MinionState>): T => {
    const t = build(card, disc, foe);
    t.state.seats[0]!.hand.push({ id: "pt1", name: "Predator's Transformation" });
    Object.assign(find(t.state, "V1").disciplines, { abo: "superior" });
    return t;
  };
  it("Jar the Soul superior burning a 1-life ally offers Predator's Transformation", () => {
    const t = withPT("Jar the Soul", "nec", ally);
    take(t, JAR(":W", "superior"));
    take(t, PT);
  });
  it("Cryptic Mission burning a 1-life ally offers Predator's Transformation", () => {
    const t = withPT("Cryptic Mission", "tha", ally);
    take(t, CRY(":W", "basic"));
    take(t, PT);
  });
  it("negative: Jar the Soul basic burns nothing, so no Transformation", () => {
    const t = withPT("Jar the Soul", "nec", ally);
    take(t, JAR(":W", "basic"));
    expect(until(t, PT, 30)).toBeUndefined();
  });
});

describe("Jar the Soul on an empty vampire [TOM 19951212-2]", () => {
  it("the burn simply fails: still locked, blood stays 0, never negative", () => {
    const t = build("Jar the Soul", "nec", { blood: 0 });
    const o = ids(t).find(JAR(":W", "superior"));
    if (!o) throw new Error(`empty vampire not offered as target: ${ids(t).join(" ")}`);
    runTrace(t.engine, [[t.engine.decision()!.seat, o]]);
    settle(t);
    expect(find(t.state, "W").blood).toBe(0);
    expect(find(t.state, "W").locked).toBe(true);
  });
});
