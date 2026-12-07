/**
 * Wave 167 — "this vampire burns a minion" (docs/burn-a-minion-design.md):
 * Predator's Transformation superior and Taking the Skin: Minion.
 *
 * Printed (Predator's Transformation):
 *   [ABO] [ACTION MODIFIER][COMBAT] Only usable when this vampire burns a
 *   minion controlled by your prey, either in combat or as a directed
 *   action. Your prey burns two pool. A vampire may play only one
 *   Predator's Transformation at superior each action.
 * Printed (Taking the Skin: Minion):
 *   [abo] Skin. Play when this vampire burns a minion. Put this card on
 *   this vampire and unlock him or her. This vampire may bleed an
 *   additional time this turn and gets +1 bleed and +1 stealth when
 *   bleeding. Burn this card during your discard phase. A minion can have
 *   only one skin.
 * Rulings: in combat the opponent is ALWAYS considered to have burned the
 * minion [LSJ 20090922]; a burn that is a side-effect of the action (Blood
 * Brother Ambush) does not count [ANK 20220916].
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, bleedSpent, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 80): string | undefined {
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
const everOffered = (t: T, match: (o: string) => boolean) => until(t, match, 80) !== undefined;

const PT = (o: string) => o.startsWith("play:Predator's Transformation:superior");
const SKIN = (o: string) => o.startsWith("play:Taking the Skin: Minion:basic") && !o.includes("reflex");

/**
 * Alice's V1 (Abomination) bleeds her prey Bob; `blocker` of Bob's — or of
 * Carol, Alice's predator — blocks and the combat opens. V1's hand strike
 * (strength 2) burns an ally with 1 life.
 */
function fight(opts: { v1?: Partial<MinionState>; blocker?: "W" | "N"; foe?: Partial<MinionState> } = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = [{ id: "pt1", name: "Predator's Transformation" }, { id: "ts1", name: "Taking the Skin: Minion" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 2, disciplines: { abo: "superior" }, ...opts.v1 });
  const blocker = opts.blocker ?? "W";
  const foe = { kind: "ally", capacity: 3, blood: 1, strength: 0, locked: false, disciplines: {}, ...opts.foe } as Partial<MinionState>;
  Object.assign(find(state, blocker), foe);
  // Carol's N must be able to block Alice's bleed: her predator may.
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === `block:${blocker}`);
  return t;
}

describe("Taking the Skin: Minion — played when this vampire burns a minion", () => {
  it("is offered at the end of the round in which V1 burned an ally, and puts the skin on V1", () => {
    const t = fight();
    take(t, SKIN);
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.attached.some((p) => p.card.name === "Taking the Skin: Minion" && p.tags.includes("skin"))).toBe(true);
    expect(v1.attached.find((p) => p.card.name === "Taking the Skin: Minion")!.statics).toMatchObject({
      bleed: 1,
      bleedStealth: 1,
      extraBleed: true,
      burnAtDiscardPhase: true,
    });
  });

  it("unlocks the vampire (V1 locked to bleed)", () => {
    const t = fight();
    expect(find(t.state, "V1").locked).toBe(true);
    take(t, SKIN);
    settle(t);
    expect(find(t.state, "V1").locked).toBe(false);
  });

  it("a Skin-wearer may bleed an additional time this turn, and only one", () => {
    const t = fight();
    take(t, SKIN);
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.bledThisTurn).toBe(true);
    expect(bleedSpent(v1)).toBe(false);
    // The second bleed is on offer in the minion phase...
    expect(until(t, (o) => o === "bleed:V1")).toBe("bleed:V1");
    take(t, (o) => o === "bleed:V1");
    // ...and it spends the grant.
    expect(bleedSpent(find(t.state, "V1"))).toBe(true);
  });

  it("without the skin the vampire cannot bleed twice (control)", () => {
    const t = fight();
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.bledThisTurn).toBe(true);
    expect(bleedSpent(v1)).toBe(true);
    expect(ids(t).includes("bleed:V1")).toBe(false);
  });

  it("the skin gives +1 bleed and +1 stealth when bleeding", () => {
    const t = fight();
    take(t, SKIN);
    settle(t);
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no second bleed in progress");
    const v1 = find(t.state, "V1");
    const withSkin = { bleed: currentBleed(t.state, af), stealth: currentStealth(t.state, af.actionId) };
    const skinAt = v1.attached.findIndex((p) => p.card.name === "Taking the Skin: Minion");
    expect(skinAt).toBeGreaterThanOrEqual(0);
    const [skin] = v1.attached.splice(skinAt, 1);
    const without = { bleed: currentBleed(t.state, af), stealth: currentStealth(t.state, af.actionId) };
    v1.attached.splice(skinAt, 0, skin!);
    expect(withSkin.bleed).toBe(without.bleed + 1);
    expect(withSkin.stealth).toBe(without.stealth + 1);
  });

  it("is burned during its controller's discard phase", () => {
    const t = fight();
    take(t, SKIN);
    settle(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Taking the Skin: Minion")).toBe(true);
    for (let i = 0; i < 80; i++) {
      const tf = t.state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && (tf.phase === "discard" || tf.seat !== "Alice")) break;
      const dp = t.engine.decision();
      if (!dp) break;
      const o = dp.options.find((x) => x.id === "end") ?? dp.options.find((x) => x.id === "pass") ?? dp.options[0]!;
      runTrace(t.engine, [[dp.seat, o.id]]);
    }
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Taking the Skin: Minion")).toBe(false);
  });

  it("any burned minion counts, not only the prey's: one controlled by Carol", () => {
    const t = fight({ foe: { controller: "Carol" } });
    expect(everOffered(t, SKIN)).toBe(true);
  });

  it("negative: no burn, no card — the ally survives the round", () => {
    const t = fight({ foe: { blood: 6, capacity: 6 } });
    expect(everOffered(t, SKIN)).toBe(false);
  });

  it("negative: a vampire that was merely torpored is not burned", () => {
    const t = fight({ foe: { kind: "vampire", capacity: 5, blood: 2, disciplines: {} } });
    expect(find(t.state, "W").kind).toBe("vampire");
    expect(everOffered(t, SKIN)).toBe(false);
  });

  it("negative: without [abo] the card is not offered", () => {
    const t = fight({ v1: { disciplines: {} } });
    expect(everOffered(t, SKIN)).toBe(false);
  });

  it("negative: a minion can have only one skin", () => {
    const t = fight();
    const v1 = find(t.state, "V1");
    v1.attached.push({
      card: { id: "sk0", name: "Taking the Skin: Vulture" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Taking the Skin: Vulture", "skin"],
    });
    expect(everOffered(t, SKIN)).toBe(false);
  });
});

describe("Predator's Transformation [ABO] — burning a minion controlled by your prey", () => {
  it("is offered after V1 burns Bob's ally; Bob (Alice's prey) burns two pool", () => {
    const t = fight();
    const before = t.state.seats[1]!.pool;
    take(t, PT);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(before - 2);
  });

  it("burns nothing from anyone else", () => {
    const t = fight();
    const a = t.state.seats[0]!.pool;
    const c = t.state.seats[2]!.pool;
    take(t, PT);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(a);
    expect(t.state.seats[2]!.pool).toBe(c);
  });

  it("negative: the burned ally is controlled by Carol (Alice's predator, not her prey)", () => {
    const t = fight({ foe: { controller: "Carol" } });
    expect(everOffered(t, PT)).toBe(false);
  });

  it("negative: no burn", () => {
    const t = fight({ foe: { blood: 6, capacity: 6 } });
    expect(everOffered(t, PT)).toBe(false);
  });

  it("negative: only at superior — a basic [abo] vampire is not offered the burn mode", () => {
    const t = fight({ v1: { disciplines: { abo: "basic" } } });
    expect(everOffered(t, PT)).toBe(false);
  });

  it("basic [abo]: +1 stealth is only usable as the action is announced", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    state.seats[0]!.hand = [{ id: "pt1", name: "Predator's Transformation" }];
    Object.assign(find(state, "V1"), { disciplines: { abo: "basic" }, blood: 6, capacity: 8 });
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    take(t, (o) => o === "bleed:V1");
    const stealth = (o: string) => o.startsWith("play:Predator's Transformation:basic") && !o.includes("reflex");
    // As the action is announced the stealth is on offer...
    expect(until(t, stealth, 6)).toBeDefined();
    // ...and not once a block has been declared.
    take(t, (o) => o === "block:M");
    expect(everOffered(t, stealth)).toBe(false);
  });

  it("[ANK 20190425] an as-announced card must come before a regular modifier", () => {
    const build = (): T => {
      const state = threeSeatGame();
      Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
      state.seats[0]!.hand = [{ id: "pt1", name: "Predator's Transformation" }, { id: "dv1", name: "Conditioning" }];
      Object.assign(find(state, "V1"), { disciplines: { abo: "basic", dom: "basic" }, blood: 6, capacity: 8 });
      const t = { state, engine: new VtesEngine(state, testRegistry) };
      take(t, (o) => o === "bleed:V1");
      return t;
    };
    const stealth = (o: string) => o.startsWith("play:Predator's Transformation:basic") && !o.includes("reflex");
    const domain = (o: string) => o.startsWith("play:Conditioning:");
    // Control: the as-announced card first leaves the regular modifier open.
    const first = build();
    take(first, stealth);
    expect(everOffered(first, domain)).toBe(true);
    // The regular modifier first closes the announcement window.
    const second = build();
    take(second, domain);
    expect(everOffered(second, stealth)).toBe(false);
  });

  it("only one at superior per vampire each action: after one, the second copy is not offered", () => {
    const t = fight();
    t.state.seats[0]!.hand.push({ id: "pt2", name: "Predator's Transformation" });
    take(t, PT);
    expect(everOffered(t, PT)).toBe(false);
  });
});

describe("a directed action burning a minion (granted action: Anisa Marianna Lopez)", () => {
  function anisa(): T {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    const entry = testRegistry["Anisa Marianna Lopez (G2)"]!.cryptEntry!();
    v1.attached.push({
      card: { id: v1.id, name: "Anisa Marianna Lopez (G2)" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: entry.statics,
      tags: entry.tags,
    });
    Object.assign(v1, { blood: 6, capacity: 6, disciplines: { abo: "superior" } });
    Object.assign(find(state, "W"), { capacity: 3, blood: 3 });
    state.seats[0]!.hand = [{ id: "pt1", name: "Predator's Transformation" }, { id: "ts1", name: "Taking the Skin: Minion" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("Taking the Skin is offered after the burn, and unlocks the actor", () => {
    const t = anisa();
    take(t, (o) => o.startsWith("act:Anisa Marianna Lopez (G2):") && o.includes(":W"));
    const hit = until(t, SKIN, 40);
    expect(hit).toBeDefined();
    expect(find(t.state, "V1").locked).toBe(true);
    runTrace(t.engine, [[t.engine.decision()!.seat, hit!]]);
    settle(t);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V1").attached.some((p) => p.tags.includes("skin"))).toBe(true);
  });

  it("Predator's Transformation: the prey burns two pool", () => {
    const t = anisa();
    const before = t.state.seats[1]!.pool;
    take(t, (o) => o.startsWith("act:Anisa Marianna Lopez (G2):") && o.includes(":W"));
    take(t, PT);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(before - 2);
  });

  it("negative: nothing burned (the target is too big) — no card", () => {
    const t = anisa();
    Object.assign(find(t.state, "W"), { capacity: 9 });
    expect(ids(t).some((o) => o.startsWith("act:Anisa Marianna Lopez (G2):"))).toBe(false);
  });
});

void makeMinion;
