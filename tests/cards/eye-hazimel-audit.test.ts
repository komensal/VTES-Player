import { describe, expect, it } from "vitest";
import { VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

describe("Eye of Hazimel discipline grants", () => {
  it("grants both Potence and Chimerstry at superior without changing printed disciplines", () => {
    const state = threeSeatGame();
    const v = state.seats[0]!.minions[0]!;
    v.disciplines = { pot: "basic", aus: "basic" };
    const handler = testRegistry["Eye of Hazimel"]!;
    v.attached.push({ card: { id: "eye", name: "Eye of Hazimel" }, locked: false, usedThisPhase: false,
      statics: handler.permanentStatics!, tags: handler.permanentTags ?? [] });
    expect(disciplinesOf(v)).toMatchObject({ pot: "superior", chi: "superior", aus: "basic" });
    expect(v.disciplines).toEqual({ pot: "basic", aus: "basic" });
    v.attached = v.attached.filter(p => p.card.id !== "eye");
    expect(disciplinesOf(v)).toEqual({ pot: "basic", aus: "basic" });
  });
});

describe("Eye of Hazimel burn damage (batch 2)", () => {
  function setup() {
    const state = threeSeatGame();
    const v = state.seats[0]!.minions[0]!;
    v.blood = 8;
    v.attached.push({ card: { id: "eye", name: "Eye of Hazimel" }, locked: false, usedThisPhase: false,
      statics: testRegistry["Eye of Hazimel"]!.permanentStatics ?? {}, tags: testRegistry["Eye of Hazimel"]!.permanentTags ?? [] });
    return { state, v, engine: new VtesEngine(state, testRegistry) };
  }

  it("a burned Eye inflicts 5 environmental damage on its bearer", () => {
    const { v, engine } = setup();
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
    expect(v.blood).toBe(3);
    expect(v.attached.some((p) => p.card.id === "eye")).toBe(false);
  });

  it("is applied at once even when the bearer has little blood", () => {
    const { v, engine } = setup();
    v.blood = 2;
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
    expect(v.blood).toBe(0);
  });

  it("LSJ 20100514: damage reduction still applies to the unpreventable 5", () => {
    const { v, engine } = setup();
    v.attached.push({ card: { id: "dr", name: "damage reduction fixture" }, locked: false, usedThisPhase: false,
      statics: { damageReduction: { amount: 3 } }, tags: [] });
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
    expect(v.blood).toBe(6);
    expect(engine.state.eventLog).toContainEqual(expect.objectContaining({ type: "DamageInflicted", minion: "V1", amount: 2 }));
  });

  it("G00026 (LSJ 20010627, LSJ 20010629, LSJ 20090304-1): an immune bearer takes none of it", () => {
    const { v, engine } = setup();
    v.attached.push({ card: { id: "im", name: "immunity fixture" }, locked: false, usedThisPhase: false,
      statics: { immuneNonAggravated: true }, tags: [] });
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
    expect(v.blood).toBe(8);
    expect(v.attached.some((p) => p.card.id === "eye")).toBe(false); // burned all the same
    expect(engine.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
  });

  it("\"the bearer\" may be an ally: it loses 5 life and burns", () => {
    const run = (life: number) => {
      const { state, v, engine } = setup();
      Object.assign(v, { kind: "ally", blood: life, capacity: life });
      (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
      engine.decision();
      return state.seats[0]!.minions.find((m) => m.id === "V1")?.blood;
    };
    expect(run(7)).toBe(2);
    expect(run(3)).toBeUndefined();
  });

  it("the Eye is not a weapon: immunity to weapons does not help", () => {
    const { v, engine } = setup();
    v.attached.push({ card: { id: "iw", name: "weapon immunity fixture" }, locked: false, usedThisPhase: false,
      statics: { immuneWeapons: true }, tags: [] });
    (engine as unknown as { burnPermanent(id: string): void }).burnPermanent("eye");
    expect(v.blood).toBe(3);
  });
});
