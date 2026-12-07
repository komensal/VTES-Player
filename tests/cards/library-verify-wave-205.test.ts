import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const entry = (id: string, name: string, statics: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics, tags: [name], ...extra }) as never;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}

function antithesis(targetOver: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: { jud: "basic" } });
  Object.assign(find(state, "W"), targetOver);
  state.seats[0]!.hand = [{ id: "an", name: "Antithesis" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Antithesis (100075)", () => {
  it("offered on a non-Sabbat vampire of capacity 7 or less, in any seat; put on it after success, with +3 stealth", () => {
    const { state, engine } = antithesis({ capacity: 7 });
    expect(ids(engine)).toContain("play:Antithesis:basic:V1:W:an");
    resolveUnblocked(engine, "play:Antithesis:basic:V1:W:an");
    const e = find(state, "W").attached.find((p) => p.card.name === "Antithesis")!;
    expect(e).toBeTruthy();
    expect(e.statics.cannotHunt).toBe(true);
    expect(e.statics.huntBecomesTorpor).toBe(true);
    expect(e.statics.burnAtBearerDiscardPhase).toBe(true);
  });
  it("negative: a capacity-8 vampire is not a legal target", () => {
    const { engine } = antithesis({ capacity: 8 });
    expect(ids(engine).some((o) => o.startsWith("play:Antithesis") && o.endsWith(":W:an"))).toBe(false);
  });
  it("negative: a Sabbat vampire is not a legal target", () => {
    const { engine } = antithesis({ capacity: 5, sect: "sabbat" });
    expect(ids(engine).some((o) => o.startsWith("play:Antithesis") && o.endsWith(":W:an"))).toBe(false);
  });
  it("a Camarilla vampire of capacity 5 is legal (positive control for the two negatives)", () => {
    const { engine } = antithesis({ capacity: 5, sect: "camarilla" });
    expect(ids(engine)).toContain("play:Antithesis:basic:V1:W:an");
  });
  it("cannot hunt; one that must hunt locks and goes to torpor instead", () => {
    const state = threeSeatGame();
    const w = find(state, "W");
    w.attached.push(entry("an", "Antithesis", { cannotHunt: true, huntBecomesTorpor: true, huntTorporLocks: true, burnAtBearerDiscardPhase: true }));
    Object.assign(state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true });
    w.blood = 3;
    let engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).not.toContain("hunt:W");
    w.blood = 0;
    w.locked = false;
    engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 10 && !w.inTorpor; i++) {
      const d = engine.decision();
      if (!d) break;
      runTrace(engine, [[d.seat, d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "end")?.id ?? d.options[0]!.id]]);
    }
    expect(w.inTorpor).toBe(true);
    expect(w.locked).toBe(true);
  });
  it("burned in its bearer's controller's discard phase — not in the card player's", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.attached.push(entry("an", "Antithesis", { burnAtBearerDiscardPhase: true }, { controller: "Bob" }));
    const w = find(state, "W");
    w.attached.push(entry("an2", "Antithesis", { burnAtBearerDiscardPhase: true }, { controller: "Alice" }));
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 80; i++) {
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && (tf.phase === "discard" || tf.seat !== "Alice")) break;
      const d = engine.decision();
      if (!d) break;
      const o = d.options.find((x) => x.id === "end") ?? d.options.find((x) => x.id === "pass") ?? d.options[0]!;
      runTrace(engine, [[d.seat, o.id]]);
    }
    expect(v1.attached.some((p) => p.card.name === "Antithesis")).toBe(false);
    expect(w.attached.some((p) => p.card.name === "Antithesis")).toBe(true);
  });
});

function armor(opts: { clan?: string | null; name?: string; disc?: Record<string, "basic" | "superior"> } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, clan: opts.clan === undefined ? "Gargoyle" : opts.clan, name: "Cedric", disciplines: opts.disc ?? { vis: "basic" } });
  state.seats[0]!.minions.push(makeMinion("S", "Alice", { name: "Grotesque", clan: "Gargoyle", capacity: 3, blood: 2 }));
  state.seats[0]!.minions.push(makeMinion("N", "Alice", { name: "Zork", clan: "Gargoyle", capacity: 3, blood: 2 }));
  state.seats[0]!.hand = [{ id: "ar", name: "Armor of Terra" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Armor of Terra (100088)", () => {
  it("[vis] puts the card on the acting Gargoyle, even a non-slave (LSJ 20011204-2)", () => {
    const { state, engine } = armor({ name: "Zork" });
    const o = ids(engine).find((x) => x.startsWith("play:Armor of Terra:basic:V1"));
    expect(o).toBeTruthy();
    resolveUnblocked(engine, o!);
    const e = find(state, "V1").attached.find((p) => p.card.name === "Armor of Terra")!;
    expect(e.statics.treatsAggravatedAsNormalInCombat).toBe(true);
    expect(e.statics.burnOnTorpor).toBe(true);
    expect(e.statics.grantsPrevent).toBeUndefined();
  });
  it("negative: [vis] by a non-Gargoyle is not offered", () => {
    const { engine } = armor({ clan: "Toreador" });
    expect(ids(engine).some((x) => x.startsWith("play:Armor of Terra") && x.includes(":V1:"))).toBe(false);
  });
  it("[tha] targets only slave Gargoyles you control", () => {
    const { engine } = armor({ disc: { tha: "basic" } });
    const offers = ids(engine).filter((x) => x.startsWith("play:Armor of Terra"));
    expect(offers.some((x) => x.includes(":S:"))).toBe(true);
    expect(offers.some((x) => x.includes(":N:"))).toBe(false); // non-slave
    expect(offers.some((x) => x.includes(":W:"))).toBe(false); // another Methuselah's
  });
  it("[tha] resolves onto the chosen slave, not the actor", () => {
    const { state, engine } = armor({ disc: { tha: "basic" } });
    const o = ids(engine).find((x) => x.startsWith("play:Armor of Terra") && x.includes(":S:"))!;
    resolveUnblocked(engine, o);
    expect(find(state, "S").attached.some((p) => p.card.name === "Armor of Terra")).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Armor of Terra")).toBe(false);
  });
  it("[VIS] adds the once-per-combat prevent, [vis] does not", () => {
    const { state, engine } = armor({ disc: { vis: "superior" } });
    const o = ids(engine).find((x) => x.startsWith("play:Armor of Terra:superior:V1"))!;
    expect(o).toBeTruthy();
    resolveUnblocked(engine, o);
    expect(find(state, "V1").attached.find((p) => p.card.name === "Armor of Terra")!.statics.grantsPrevent).toBe(true);
  });
  it("a Gargoyle can have only one Armor of Terra", () => {
    const { state, engine } = armor();
    find(state, "V1").attached.push(entry("ar0", "Armor of Terra", {}));
    expect(ids(engine).some((x) => x.startsWith("play:Armor of Terra") && x.includes(":V1:"))).toBe(false);
  });
  it("LSJ 20011204-3 / PIB 20130704: played with [vis] it requires only [vis]", () => {
    const { engine } = armor({ disc: { vis: "basic" } });
    expect(ids(engine).some((x) => x.startsWith("play:Armor of Terra:basic:V1"))).toBe(true);
  });
  it("burns when its Gargoyle goes to torpor", () => {
    const { state, engine } = armor();
    const v1 = find(state, "V1");
    v1.attached.push(entry("ar0", "Armor of Terra", { burnOnTorpor: true, treatsAggravatedAsNormalInCombat: true }));
    (engine as unknown as { sendToTorpor(id: string): void }).sendToTorpor("V1");
    expect(v1.attached.some((p) => p.card.name === "Armor of Terra")).toBe(false);
  });
});

function armoredCombat(grants: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, strength: 2 });
  const m = find(state, "M");
  Object.assign(m, { blood: 4, strength: 0, clan: "Gargoyle" });
  m.attached.push(entry("armor", "Armor of Terra", { treatsAggravatedAsNormalInCombat: true, burnOnTorpor: true, ...(grants ? { grantsPrevent: true } : {}) }, { controller: "Bob", owner: "Bob" }));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "strike:hand"], ["Bob", "strike:hand"],
  ]);
  return { state, engine, m };
}
const PREVENT = "ability:Armor of Terra:armor:preventSelf";

describe("Armor of Terra — [VIS] prevention", () => {
  it("[VIS]: may prevent 1 damage, once each combat", () => {
    const { engine, m } = armoredCombat(true);
    expect(engine.decision()!.options.some((o) => o.id === PREVENT)).toBe(true);
    engine.choose(PREVENT);
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id === PREVENT)).toBe(false);
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(m.blood).toBe(3);
  });
  it("negative: [vis] alone offers no prevention", () => {
    const { engine } = armoredCombat(false);
    expect(engine.decision()!.options.some((o) => o.id === PREVENT)).toBe(false);
  });
});
