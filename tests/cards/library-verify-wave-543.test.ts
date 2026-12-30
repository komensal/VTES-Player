/**
 * openspec change weryfikacja-zasad-i-kart: Sword of the Righteous,
 * Illegalism's "if the bleed is successful", Abdelsobek's granted unlock and
 * eleven crypt cards. Text and rulings from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { buildGame, type SnapshotDeck } from "../../src/ui/decks.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CARD = "Sword of the Righteous";
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function weapon(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "weapon", "melee"] };
}

/** V1 bleeds, W blocks; stops at Before Range with Alice to decide. */
function fight(attached: PermanentInPlay[], disc: Record<string, "basic" | "superior">, copies = 1) {
  const state = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
  Object.assign(v1, { blood: 5, disciplines: disc, strength: 1 });
  w.blood = 8;
  w.capacity = 10;
  v1.attached.push(...attached);
  for (let i = 0; i < copies; i++) state.seats[0]!.hand.push({ id: `sr${i}`, name: CARD });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const combat = () => state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
  const plays = () => ids(engine).filter((o) => o.startsWith(`play:${CARD}`));
  const step = (want?: string) => {
    const dp = engine.decision()!;
    const all = dp.options.map((o) => o.id);
    const pick = (want && dp.seat === "Alice" && all.find((o) => o === want)) ||
      all.find((o) => o === "pass") || all.find((o) => o === "press:end") || all.find((o) => o === "strike:hand") || all[0]!;
    runTrace(engine, [[dp.seat, pick]]);
  };
  const play = (variant: string, weaponId: string) => {
    const option = plays().find((o) => o.includes(`:${variant}:${weaponId}:`))!;
    runTrace(engine, [["Alice", option]]);
    for (let i = 0; i < 3; i++) step();
  };
  /** Alice strikes with `strike`; returns the damage packets aimed at W. */
  const damageToW = (strike: string) => {
    let struck = false;
    for (let i = 0; i < 40; i++) {
      const cf = combat();
      const hits = cf?.pendingDamage.filter((d) => d.minion === "W") ?? [];
      if (hits.length > 0) return hits.map((d) => ({ amount: d.amount, aggravated: d.aggravated }));
      if (struck && (!cf || cf.step === "endOfRound" || cf.step === "press")) return [];
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && ids(engine).includes(strike)) struck = true;
      step(strike);
    }
    throw new Error("never struck");
  };
  return { state, engine, v1, w, combat, plays, play, step, damageToW };
}

const CLEAVER = "ability:Meat Cleaver:mc:strike";
const DAGGER = "ability:Sengir Dagger:sd:strike";

describe(`${CARD} (101921)`, () => {
  it("printed: one choice per melee weapon, before range only, and none without one", () => {
    const g = fight([weapon("mc", "Meat Cleaver"), weapon("sd", "Sengir Dagger")], { ani: "basic" });
    expect(g.engine.decision()!.window).toBe("combat.beforeRange");
    expect(g.plays().map((o) => o.split(":").at(-2))).toEqual(["mc", "sd"]);
    for (let i = 0; i < 6; i++) g.step();
    expect(g.engine.decision()!.window).not.toBe("combat.beforeRange");
    expect(g.plays()).toEqual([]);
    expect(fight([], { ani: "basic" }).plays()).toEqual([]);
    const gun = weapon("gun", ".44 Magnum");
    gun.tags = ["equipment", "weapon", "gun"];
    expect(fight([gun], { ani: "basic" }).plays()).toEqual([]);
  });

  it("printed: +1 damage with the chosen weapon, for one blood, not aggravated at [ani]", () => {
    const g = fight([weapon("mc", "Meat Cleaver")], { ani: "basic" });
    g.play("ani", "mc");
    expect(g.v1.blood).toBe(4);
    expect(g.damageToW(CLEAVER)).toEqual([{ amount: 3, aggravated: false }]);
    const plain = fight([weapon("mc", "Meat Cleaver")], { ani: "basic" });
    expect(plain.damageToW(CLEAVER)).toEqual([{ amount: 2, aggravated: false }]);
  });

  it("printed: the other weapon and a hand strike get nothing", () => {
    const two = [weapon("mc", "Meat Cleaver"), weapon("sd", "Sengir Dagger")];
    const other = fight(two, { val: "basic" });
    other.play("val", "sd");
    expect(other.damageToW(CLEAVER)).toEqual([{ amount: 2, aggravated: false }]);
    const hand = fight([weapon("mc", "Meat Cleaver")], { val: "basic" });
    hand.play("val", "mc");
    expect(hand.damageToW("strike:hand")).toEqual([{ amount: 1, aggravated: false }]);
  });

  it("printed: [val] also makes the weapon's damage aggravated, without prevention", () => {
    const g = fight([weapon("mc", "Meat Cleaver")], { val: "basic" });
    g.play("val", "mc");
    expect(g.combat()!.preventCreditsRound?.acting ?? []).toEqual([]);
    expect(g.damageToW(CLEAVER)).toEqual([{ amount: 3, aggravated: true }]);
  });

  it("printed: [VAL] adds 1 damage of prevention for this round only", () => {
    const g = fight([weapon("mc", "Meat Cleaver")], { val: "superior" });
    g.play("prevent", "mc");
    expect(g.combat()!.preventCreditsRound!.acting).toHaveLength(1);
    expect(g.damageToW(CLEAVER)).toEqual([{ amount: 3, aggravated: true }]);
    expect(fight([weapon("mc", "Meat Cleaver")], { val: "basic" }).plays().some((o) => o.includes(":prevent:"))).toBe(false);
  });

  it("printed: for the remainder of combat, each strike", () => {
    const g = fight([weapon("mc", "Meat Cleaver")], { ani: "basic" });
    g.play("ani", "mc");
    g.damageToW(CLEAVER);
    g.combat()!.additionalStrikes.acting = 1;
    for (let i = 0; i < 40 && !ids(g.engine).includes(CLEAVER); i++) g.step();
    expect(g.damageToW(CLEAVER)).toEqual([{ amount: 3, aggravated: false }]);
  });

  it("G00148: a strike that deals no damage gains none; the extra damage is aggravated when the base is", () => {
    // RTR 19960221 — strength 0 with a strength-strike weapon. RTR 19970630 —
    // Sengir Dagger's strength aggravated damage carries over to the +1.
    const none = fight([weapon("sd", "Sengir Dagger")], { ani: "basic" });
    none.v1.strength = 0;
    none.play("ani", "sd");
    expect(none.damageToW(DAGGER)).toEqual([]);
    const agg = fight([weapon("sd", "Sengir Dagger")], { ani: "basic" });
    agg.play("ani", "sd");
    expect(agg.damageToW(DAGGER)).toEqual([{ amount: 2, aggravated: true }]);
  });

  it("printed: only one Sword of the Righteous each combat", () => {
    const g = fight([weapon("mc", "Meat Cleaver")], { ani: "basic" }, 2);
    expect(g.plays().length).toBe(2);
    g.play("ani", "mc");
    while (g.engine.decision()!.seat !== "Alice") g.step();
    expect(g.plays()).toEqual([]);
  });

  // G00086 (multi-Discipline cards count as the Discipline being used): not
  // applicable — nothing in these fixtures reads the card's requirement.
});

describe("Illegalism (100952)", () => {
  it("printed: [cel] unlocks only if the bleed is successful — a blocked one does not", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { disciplines: { cel: "basic" }, blood: 5, sect: "anarch" });
    state.seats[0]!.hand.push({ id: "il", name: "Illegalism" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Illegalism"))!]]);
    let blocked = false;
    for (let i = 0; i < 200 && state.frames.some((f) => f.kind !== "turn"); i++) {
      const all = ids(engine);
      const block = all.find((o) => o.startsWith("block:W"));
      if (block) blocked = true;
      const pick = block ?? all.find((o) => o === "pass") ?? all.find((o) => o === "press:end") ??
        all.find((o) => o === "end") ?? all.find((o) => o === "strike:hand") ?? all[0]!;
      runTrace(engine, [[engine.decision()!.seat, pick]]);
    }
    expect(blocked).toBe(true);
    expect(v1.locked).toBe(true);
  });
});

describe("Abdelsobek (G5): unlock a vampire or mummy you control as a +1 stealth action", () => {
  function setup() {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    give(v1, "Abdelsobek (G5)");
    const sleeper = makeMinion("V9", "Alice", {});
    sleeper.locked = true;
    const mummy = makeMinion("MU", "Alice", {});
    Object.assign(mummy, { kind: "ally", locked: true });
    mummy.attached.push({ card: { id: "MU", name: "Mummy" }, locked: false, usedThisPhase: false, statics: {}, tags: ["mummy"] });
    const ghoul = makeMinion("AL", "Alice", {});
    Object.assign(ghoul, { kind: "ally", locked: true });
    state.seats[0]!.minions.push(sleeper, mummy, ghoul);
    const engine = new VtesEngine(state, testRegistry);
    const targets = () => ids(engine).filter((o) => o.startsWith("act:Abdelsobek")).map((o) => o.split("unlock:")[1]!.split(":")[0]!);
    return { state, engine, v1, sleeper, mummy, targets };
  }

  it("printed: only your vampires and mummies — no other ally, no one else's vampire", () => {
    const g = setup();
    expect(g.targets().sort()).toEqual(["MU", "V1", "V9"]);
  });

  it("printed: a +1 stealth action that unlocks the target, once per turn", () => {
    const g = setup();
    runTrace(g.engine, [["Alice", ids(g.engine).find((o) => o.startsWith("act:Abdelsobek") && o.includes("unlock:V9"))!]]);
    const af = g.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(g.state, af.actionId)).toBe(1);
    expect(g.sleeper.locked).toBe(true);
    for (let i = 0; i < 100 && g.state.frames.some((f) => f.kind === "action"); i++) {
      const all = ids(g.engine);
      runTrace(g.engine, [[g.engine.decision()!.seat, all.find((o) => o === "pass") ?? all.find((o) => o === "end") ?? all[0]!]]);
    }
    expect(g.sleeper.locked).toBe(false);
    expect(g.mummy.locked).toBe(true);
    g.v1.locked = false;
    // Positive control: V1 is the one deciding and may still act.
    expect(ids(g.engine)).toContain("bleed:V1");
    expect(g.targets()).toEqual([]);
  });
});

function give(m: MinionState, name: string): void {
  const entry = testRegistry[name]!.cryptEntry!()!;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
}

/** The real vampire, built as a deck would build it, bleeding its prey. */
function bleedWith(id: number, preyClan?: string, hunt = false): { actor: MinionState; bleed: number; stealth: number; state: GameState } {
  const deck = (seat: string, v: number): SnapshotDeck => ({ seat, ready: [{ id: v }], uncontrolled: [], crypt: [], library: [], pool: 20 });
  const state = buildGame({ decks: [deck("Alice", id), deck("Bob", 200067), deck("Carol", 200132)], seed: 1, maxTurns: 40 });
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = turn.edgeDone = turn.unlockAbilitiesDone = true;
  const actor = state.seats[0]!.minions[0]!;
  actor.blood = hunt ? 0 : 3;
  actor.locked = false;
  if (preyClan) state.seats[1]!.minions[0]!.clan = preyClan as MinionState["clan"];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", `${hunt ? "hunt" : "bleed"}:${actor.id}`]]);
  const af = state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return { actor, bleed: hunt ? 0 : currentBleed(state, af), stealth: currentStealth(state, af.actionId), state };
}

describe("crypt: a sect line and nothing else", () => {
  it.each([
    [200396, "camarilla"], // Earl
    [200461, "camarilla"], // Felicia Mostrom
    [200642, "camarilla"], // Isabel de Leon
    [200516, "camarilla"], // Gideon Fontaine
    [200924, "camarilla"], // Mariana Gilbert
    [201450, "camarilla"], // Violette Prentiss
    [201178, "sabbat"], // Remilliard
    [200418, "sabbat"], // Ember Wright
  ])("%s is %s, bleeds for 1 with no stealth", (id, sect) => {
    const r = bleedWith(id);
    expect(r.actor.sect).toBe(sect);
    expect([r.bleed, r.stealth]).toEqual([1, 0]);
  });
});

describe("crypt: Toreador antitribu statics", () => {
  it("Jost Werner (G2): Sabbat, +1 stealth and no extra bleed", () => {
    const r = bleedWith(200727);
    expect(r.actor.sect).toBe("sabbat");
    expect([r.bleed, r.stealth]).toEqual([1, 1]);
  });

  it("Sheila Mezarin (G2): Sabbat, +1 bleed and no stealth", () => {
    const r = bleedWith(201280);
    expect(r.actor.sect).toBe("sabbat");
    expect([r.bleed, r.stealth]).toEqual([2, 0]);
  });
});

describe("Rebekka, Chantry Elder of Munich (G2)", () => {
  it("printed: +1 stealth on each of her actions", () => {
    const bleed = bleedWith(201171);
    expect(bleed.actor.sect).toBe("camarilla");
    expect(bleed.stealth).toBe(1);
    // A hunt is +1 stealth by the rules; hers is one higher.
    expect(bleedWith(201171, undefined, true).stealth).toBe(2);
  });

  it("printed: +1 bleed only against a Methuselah who controls a ready Malkavian", () => {
    expect(bleedWith(201171, "Ventrue").bleed).toBe(1);
    expect(bleedWith(201171, "Malkavian").bleed).toBe(2);
  });
});
