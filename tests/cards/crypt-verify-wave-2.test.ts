/**
 * Vampires whose printed combat ability had an empty implementation:
 * maneuvers, presses, extra strikes, own strikes, damage and rushes.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, CombatFrame, DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, conditionalStaticNoAction, currentBleed, currentStealth, handSizeOf } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;
const combatOf = (s: GameState) => s.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function step(engine: VtesEngine, id?: string) {
  const dp = engine.decision()!;
  const pick = id !== undefined
    ? dp.options.find((o) => o.id === id)
    : dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0];
  if (!pick) throw new Error(`no option ${id} in ${dp.options.map((o) => o.id).join(",")}`);
  runTrace(engine, [[dp.seat, pick.id]]);
}

/** Alice bleeds, Bob blocks; returns the engine with the combat frame up. */
function fight(setup: (a: MinionState, b: MinionState, s: GameState) => void) {
  const state = threeSeatGame();
  const a = actorOf(state);
  const b = bobOf(state);
  Object.assign(a, { blood: 6, capacity: 6 });
  Object.assign(b, { blood: 6, capacity: 6 });
  setup(a, b, state);
  const engine = new VtesEngine(state, testRegistry);
  step(engine, `bleed:${a.id}`);
  for (let i = 0; i < 40 && !combatOf(state); i++) {
    const dp = engine.decision()!;
    const block = dp.options.find((o) => o.id === `block:${b.id}`);
    step(engine, block?.id);
  }
  expect(combatOf(state), "combat started").toBeDefined();
  return { state, engine, a, b, cf: combatOf(state)! };
}

/** Advance (passing) until `want` matches the current decision. */
function until(engine: VtesEngine, want: (dp: DecisionPoint) => boolean): DecisionPoint | null {
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    if (want(dp)) return dp;
    if (!engine.state.frames.some((f) => f.kind === "combat")) return null;
    step(engine);
  }
  return null;
}

const ids = (dp: DecisionPoint) => dp.options.map((o) => o.id);
const inWindow = (seat: string, window: string) => (dp: DecisionPoint) => dp.seat === seat && dp.window === window;

describe("combat-start credits", () => {
  it.each(["Antón de Concepción (G4)", "Federico di Padua (G5)"])("%s: one maneuver, first round only", (name) => {
    const { engine, state, cf } = fight((a) => give(a, name));
    expect(cf.firstRoundCredits!.acting.maneuver).toBe(1);
    expect(cf.firstRoundCredits!.opposing.maneuver).toBe(0);
    expect(ids(until(engine, inWindow("Alice", "combat.range"))!)).toContain("maneuver:credit");
    // Force a second round: the unspent credit is gone.
    combatOf(state)!.mandatoryContinuePresses = { acting: 0, opposing: 0 };
    combatOf(state)!.pressesContinueOnly = { acting: 1, opposing: 0 };
    step(engine, ids(until(engine, inWindow("Alice", "combat.press"))!).find((i) => i.startsWith("press:continue"))!);
    until(engine, (dp) => combatOf(state)!.round === 2 && dp.window === "combat.range" && dp.seat === "Alice");
    expect(combatOf(state)!.firstRoundCredits).toBeUndefined();
    expect(ids(engine.decision()!)).not.toContain("maneuver:credit");
  });

  it("Andy hands an OLDER opponent a press, and nobody else", () => {
    const older = fight((a, b) => { give(a, "Andy (G4)"); a.capacity = 4; a.blood = 4; b.capacity = 8; });
    expect(older.cf.pressesCombat).toEqual({ acting: 0, opposing: 1 });
    const same = fight((a) => give(a, "Andy (G4)"));
    expect(same.cf.pressesCombat).toEqual({ acting: 0, opposing: 0 });
  });

  it("Hanna: an older opponent gets one maneuver OR press, not both", () => {
    const { engine, cf, state } = fight((a, b) => { give(a, "Hanna Redmonds (G3)"); b.capacity = 9; });
    expect(cf.firstRoundCredits!.opposing.either).toBe(1);
    expect(cf.firstRoundCredits!.acting.either).toBe(0);
    step(engine, ids(until(engine, (dp) => dp.seat === "Bob" && ids(dp).includes("maneuver:credit"))!).find((i) => i === "maneuver:credit")!);
    expect(combatOf(state)!.firstRoundCredits!.opposing.either).toBe(0);
    const press = until(engine, inWindow("Bob", "combat.press"))!;
    expect(ids(press).some((i) => i.startsWith("press:"))).toBe(false);
  });

  it("Leo Washington: only the older opponent gets the maneuver", () => {
    const older = fight((a, b) => { give(a, "Leo Washington (G4)"); b.capacity = 9; });
    expect(older.cf.firstRoundCredits!.opposing.maneuver).toBe(1);
    expect(fight((a) => give(a, "Leo Washington (G4)")).cf.firstRoundCredits).toBeUndefined();
  });

  it("Kazimir gets a press only in a combat born of his own block", () => {
    expect(fight((_a, b) => give(b, "Kazimir Savostin (G3)")).cf.pressesCombat.opposing).toBe(1);
    expect(fight((a) => give(a, "Kazimir Savostin (G3)")).cf.pressesCombat.acting).toBe(0);
  });

  it("Sarah Raines: maneuver and press against a mage ally only", () => {
    const mage = fight((a, b) => { give(a, "Sarah Raines (G3)"); Object.assign(b, { kind: "ally" }); b.attached.push({ card: { id: b.id, name: "Mage" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: ["mage"] }); });
    expect(mage.cf.maneuverCredits.acting).toBe(1);
    expect(mage.cf.pressesCombat.acting).toBe(1);
    const plain = fight((a) => give(a, "Sarah Raines (G3)"));
    expect(plain.cf.maneuverCredits.acting + plain.cf.pressesCombat.acting).toBe(0);
  });

  it("Wolf Valentine: a continue-only press against a Tremere", () => {
    expect(fight((a, b) => { give(a, "Wolf Valentine (G2)"); b.clan = "Tremere"; }).cf.pressesContinueOnly!.acting).toBe(1);
    expect(fight((a, b) => { give(a, "Wolf Valentine (G2)"); b.clan = "Brujah"; }).cf.pressesContinueOnly!.acting).toBe(0);
  });

  it("Edith needs Enid Blount ready", () => {
    expect(fight((a) => give(a, "Edith Blount (G3)")).cf.maneuverCredits.acting).toBe(0);
    const both = fight((a, _b, s) => { give(a, "Edith Blount (G3)"); s.seats[0]!.minions.push(makeMinion("V8", "Alice", { name: "Enid Blount (G3)" })); });
    expect(both.cf.maneuverCredits.acting).toBe(1);
    expect(both.cf.pressesCombat.acting).toBe(1);
  });

  it.each(["Jacko (G2)", "Melisande (G2)"])("%s: an optional additional strike in round one", (name) => {
    const { cf } = fight((a) => give(a, name));
    expect(cf.additionalStrikes.acting).toBe(1);
    expect(cf.optionalAdditionalStrike?.acting).toBe(true);
    expect(cf.additionalStrikes.opposing).toBe(0);
  });
});

describe("abilities paid for in combat", () => {
  it.each(["Don Cruez, The Idealist (G1)", "The Kikiyaon (G4)"])("%s: burn 1 blood for a maneuver, once", (name) => {
    const { engine, a } = fight((x) => give(x, name));
    const dp = until(engine, inWindow("Alice", "combat.range"))!;
    const offer = ids(dp).find((i) => i.endsWith(":paid:0"))!;
    expect(offer).toBeDefined();
    step(engine, offer);
    expect(a.blood).toBe(5);
    expect(combatOf(engine.state)!.maneuverCredits.acting).toBe(1);
    expect(ids(engine.decision()!)).not.toContain(offer);
  });

  it("no blood, no offer", () => {
    const { engine, a } = fight((x) => give(x, "The Kikiyaon (G4)"));
    a.blood = 0;
    const dp = until(engine, inWindow("Alice", "combat.range"))!;
    expect(ids(dp).some((i) => i.endsWith(":paid:0"))).toBe(false);
  });

  it("Marty buys a press and then uses it", () => {
    const { engine, state } = fight((a) => give(a, "Marty Lechtansi (G1)"));
    const dp = until(engine, inWindow("Alice", "combat.press"))!;
    step(engine, ids(dp).find((i) => i.endsWith(":paid:0"))!);
    expect(ids(engine.decision()!).some((i) => i.startsWith("press:continue"))).toBe(true);
    expect(combatOf(state)!.pressesCombat.acting).toBe(1);
  });

  it("Don Caravelli helps another of his minions, not himself", () => {
    const self = fight((a) => give(a, "Don Caravelli (G5)"));
    expect(ids(until(self.engine, inWindow("Alice", "combat.press"))!).some((i) => i.endsWith(":paid:0"))).toBe(false);
    const other = fight((_a, _b, s) => s.seats[0]!.minions.push(give(makeMinion("V8", "Alice", { blood: 3 }), "Don Caravelli (G5)")));
    expect(ids(until(other.engine, inWindow("Alice", "combat.press"))!).some((i) => i.endsWith(":paid:0"))).toBe(true);
  });
});

describe("strikes a vampire's own text allows", () => {
  it.each([
    ["Aurora Van Brande, Paladin (G2)", 1, 0],
    ["Lazarus (G1)", 1, 0],
    ["Laika (G4)", 2, 1],
  ])("%s: ranged damage at long range", (name, damage, cost) => {
    const { engine, state, a, b } = fight((x) => give(x, name));
    combatOf(state)!.range = "long";
    combatOf(state)!.skipRangeNextRound = true;
    const dp = until(engine, inWindow("Alice", "combat.chooseStrike"))!;
    combatOf(state)!.range = "long";
    step(engine, ids(dp).find((i) => i.endsWith(":strike:0"))!);
    step(engine, `strike:rangedDamage:${damage}`);
    const before = b.blood;
    until(engine, (d) => d.window === "combat.press");
    expect(before - b.blood).toBe(damage);
    expect(a.blood).toBe(6 - cost);
  });

  it("Luca may not use his strike in the first round", () => {
    const { engine } = fight((a) => give(a, "Luca Italicus (G4)"));
    const dp = until(engine, inWindow("Alice", "combat.chooseStrike"))!;
    expect(ids(dp).some((i) => i.includes(":strike:0"))).toBe(false);
  });

  it("Lucian steals equipment only when there is some to steal", () => {
    const bare = fight((a) => give(a, "Lucian (G1)"));
    expect(ids(until(bare.engine, inWindow("Alice", "combat.chooseStrike"))!).some((i) => i.includes(":strike:0"))).toBe(false);
  });
});

describe("damage and restrictions", () => {
  it("Aeron's opponent takes an extra point at close range", () => {
    const lost = (name: string | null) => {
      const { engine, b } = fight((a) => { if (name) give(a, name); });
      const before = b.blood;
      until(engine, (d) => d.window === "combat.press");
      return before - b.blood;
    };
    expect(lost("Aeron (G3)")).toBe(lost(null) + 1);
  });

  it("Amelia: the opponent burns a blood after combat", () => {
    const lost = (name: string | null) => {
      const { engine, b, state } = fight((a) => { if (name) give(a, name); });
      const before = b.blood;
      for (let i = 0; i < 80 && combatOf(state); i++) step(engine);
      return before - b.blood;
    };
    expect(lost("Amelia, The Blood Red Tears (G3)")).toBe(lost(null) + 1);
  });

  it("Assad gains a blood for a successful block; Dónal costs the blocker one", () => {
    expect(fight((_a, b) => { give(b, "Assad Salhoum (G4)"); b.blood = 3; }).b.blood).toBe(4);
    expect(fight((a) => give(a, "Dónal O'Connor (G2)")).b.blood).toBe(5);
  });

  it("Daliah gains a blood on entering combat", () => {
    expect(fight((a) => { give(a, "Daliah (G4)"); a.blood = 2; }).a.blood).toBe(3);
  });

  it("Michael Giovanni is stronger only after the first round", () => {
    const { state, a } = fight((x) => give(x, "Don Michael Antonio Giovanni (G4)"));
    const first = conditionalStaticNoAction(state, a, "strength");
    combatOf(state)!.round = 2;
    expect(conditionalStaticNoAction(state, a, "strength")).toBe(first + 1);
  });

  it("Lisa Noble is weaker only in the first round", () => {
    const { state, a } = fight((x) => give(x, "Lisa Noble (G3)"));
    const first = conditionalStaticNoAction(state, a, "strength");
    combatOf(state)!.round = 2;
    expect(conditionalStaticNoAction(state, a, "strength")).toBe(first + 1);
  });

  it("Barry: +1 strength against a younger vampire, not an equal", () => {
    const young = fight((a, b) => { give(a, "Barry (G2)"); b.capacity = 3; b.blood = 3; });
    const equal = fight((a) => give(a, "Barry (G2)"));
    expect(conditionalStaticNoAction(young.state, young.a, "strength")).toBe(conditionalStaticNoAction(equal.state, equal.a, "strength") + 1);
  });

  it("Mowgli cannot maneuver to long; Ysador's foe cannot maneuver to close", () => {
    const mowgli = fight((a) => { give(a, "Mowgli (G4)"); give(a, "Antón de Concepción (G4)"); });
    expect(ids(until(mowgli.engine, inWindow("Alice", "combat.range"))!)).not.toContain("maneuver:credit");
    const ysador = fight((a, b) => { give(a, "Antón de Concepción (G4)"); give(b, "Ysador the Foul (G4)"); });
    until(ysador.engine, inWindow("Alice", "combat.range"));
    combatOf(ysador.state)!.range = "long";
    expect(ids(ysador.engine.decision()!)).not.toContain("maneuver:credit");
  });
});

describe("rush abilities", () => {
  function targets(actor: string, setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(give(actorOf(state), actor), { capacity: 6, blood: 6 });
    setup(state);
    return new VtesEngine(state, testRegistry).decision()!.options
      .filter((o) => o.id.startsWith(`act:${actor}:`))
      .map((o) => o.id.split(":").pop());
  }

  it("Baroque: younger, and neither Giovanni nor Nosferatu", () => {
    const t = (clan: string, capacity: number) =>
      targets("Baroque (G5)", (s) => Object.assign(bobOf(s), { clan, capacity, blood: capacity })).includes(bobOf(threeSeatGame()).id);
    expect(t("Brujah", 3)).toBe(true);
    expect(t("Nosferatu", 3)).toBe(false);
    expect(t("Brujah", 9)).toBe(false);
  });

  it("Ebanezer: capacity below 4 only", () => {
    const t = (capacity: number) =>
      targets("Ebanezer Roush (G1)", (s) => Object.assign(bobOf(s), { capacity, blood: capacity })).includes(bobOf(threeSeatGame()).id);
    expect(t(3)).toBe(true);
    expect(t(4)).toBe(false);
  });

  it("Jozz: a vampire up to twice his capacity", () => {
    const t = (capacity: number) =>
      targets("Jozz (G6)", (s) => Object.assign(bobOf(s), { capacity, blood: 1 })).includes(bobOf(threeSeatGame()).id);
    expect(t(11)).toBe(true);
    expect(t(13)).toBe(false);
  });

  it.each([
    ["Radeyah (G2)", "Ministry"],
    ["Janni (G4)", "Ministry"],
    ["Ferox, The Rock Lord (G2)", "Nosferatu"],
    ["Kemintiri (G2)", "Ventrue"],
  ])("%s rushes only the named clan", (name, clan) => {
    const t = (c: string) => targets(name, (s) => { bobOf(s).clan = c; }).includes(bobOf(threeSeatGame()).id);
    expect(t(clan)).toBe(true);
    expect(t("Brujah")).toBe(false);
  });

  it.each([
    ["Huang, Blood Cultist (G2)", "Gangrel antitribu"],
    ["Margarite (G4)", "Tzimisce"],
    ["Kemintiri (G2)", "Ventrue"],
  ])("any %s hunter of the named clan may rush them", (name, clan) => {
    const offered = (c: string) => {
      const state = threeSeatGame();
      give(bobOf(state), name);
      actorOf(state).clan = c;
      return new VtesEngine(state, testRegistry).decision()!.options.some((o) => o.id.includes(":rushedBy:"));
    };
    expect(offered(clan)).toBe(true);
    expect(offered("Malkavian")).toBe(false);
  });

  it("Nangila's hand is one card larger", () => {
    const state = threeSeatGame();
    const base = handSizeOf(state, "Alice");
    give(actorOf(state), "Nangila Were (G4)");
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
  });

  it("Kemintiri bleeds and sneaks better against a Ventrue's controller", () => {
    const read = (clan: string) => {
      const state = threeSeatGame();
      give(actorOf(state), "Kemintiri (G2)");
      bobOf(state).clan = clan;
      const engine = new VtesEngine(state, testRegistry);
      step(engine, `bleed:${actorOf(state).id}`);
      const af = state.frames.find((f) => f.kind === "action") as ActionFrame;
      return [currentBleed(state, af), currentStealth(state, af.actionId)];
    };
    const [b1, s1] = read("Ventrue");
    const [b0, s0] = read("Brujah");
    expect([b1! - b0!, s1! - s0!]).toEqual([1, 1]);
  });
});
