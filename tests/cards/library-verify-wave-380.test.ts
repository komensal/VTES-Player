/**
 * Verification wave 380 — Blood Tempering (3.213; group G00148).
 *
 * Printed: "+1 stealth action. [for][qui] Put this card on an equipment. This
 * melee weapon inflicts +1 damage each strike. If this equipment prevents damage
 * in combat, it can prevent 1 additional point. An equipment can have only one
 * Blood Tempering. [FOR][QUI] As above, and unlock this vampire."
 *
 * G00148: RTR 19960221 — adding damage to a strike that does not deal damage has no
 * effect; RTR 19970630 / TOM 19960225 — additional damage inherits all the
 * properties of the base damage.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const combatOf = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const TEMPER = { equipmentMeleeDamageBonus: 1, equipmentPreventBonus: 1 };

function equip(s: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push(p);
  return p;
}
/** A Blood Tempering already in play on `host`, tied to `equipmentId`. */
function tempered(s: GameState, host: string, equipmentId: string, cardId = `bt-${equipmentId}`): PermanentInPlay {
  const p: PermanentInPlay = { card: { id: cardId, name: "Blood Tempering" }, locked: false, usedThisPhase: false, statics: { ...TEMPER }, tags: ["Blood Tempering", `onCard:${equipmentId}`] };
  find(s, host).attached.push(p);
  return p;
}
function pass(e: VtesEngine): void {
  const dp = e.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
  runTrace(e, [[dp.seat, pick.id]]);
}
function settle(e: VtesEngine, done: () => boolean) {
  for (let i = 0; i < 80 && !done(); i++) pass(e);
}

// --- playing the card -------------------------------------------------------
function arrange(level: "basic" | "superior", lockedActor = false) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  Object.assign(find(state, "V1"), { disciplines: { for: level, qui: level }, blood: 5, locked: lockedActor });
  state.seats[0]!.hand = [{ id: "bt", name: "Blood Tempering" }];
  equip(state, "V1", "bat", "Baseball Bat");
  equip(state, "W", "vest", "Kevlar Vest");
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const putOpts = (e: VtesEngine, level: string) => ids(e).filter((i) => i.startsWith(`play:Blood Tempering:${level}:V1:put:`));
const onBat = (s: GameState) => find(s, "V1").attached.filter((p) => p.tags.includes("onCard:bat"));

describe("Blood Tempering — playing it", () => {
  it("printed: offers every equipment in play as the target, one option each (positive control: bat and vest)", () => {
    const a = arrange("basic");
    const o = putOpts(a.engine, "basic");
    expect(o.some((i) => i.includes(":put:bat:"))).toBe(true);
    expect(o.some((i) => i.includes(":put:vest:"))).toBe(true);
    // a minion is not an equipment
    expect(o.some((i) => i.includes(":put:W:") || i.includes(":put:V1:"))).toBe(false);
  });

  it("printed: the put-on modes need BOTH [for] and [qui]; one alone only gives the +1 stealth action", () => {
    const a = arrange("basic");
    Object.assign(find(a.state, "V1"), { disciplines: { for: "basic" } });
    expect(putOpts(a.engine, "basic")).toHaveLength(0);
    // the stealth-only mode needs no Discipline at all (positive control: it is offered)
    expect(ids(a.engine)).toContain("play:Blood Tempering:basic:V1:bt");
    Object.assign(find(a.state, "V1"), { disciplines: { for: "basic", qui: "basic" } });
    expect(putOpts(a.engine, "basic").length).toBeGreaterThan(0);
  });

  it("printed: with no equipment in play there is nothing to put it on (negative space), the stealth action remains", () => {
    const a = arrange("basic");
    find(a.state, "V1").attached = [];
    find(a.state, "W").attached = [];
    expect(putOpts(a.engine, "basic")).toHaveLength(0);
    expect(ids(a.engine)).toContain("play:Blood Tempering:basic:V1:bt");
  });

  it("printed: every version is a +1 stealth action", () => {
    for (const [level, opt] of [["basic", "play:Blood Tempering:basic:V1:bt"], ["basic", "play:Blood Tempering:basic:V1:put:bat:bt"], ["superior", "play:Blood Tempering:superior:V1:put:bat:bt"]] as const) {
      const a = arrange(level);
      a.engine.choose(opt);
      for (let i = 0; i < 8 && !a.state.frames.some((f) => f.kind === "action"); i++) pass(a.engine);
      const af = a.state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      expect(currentStealth(a.state, af.actionId)).toBe(1);
    }
  });

  it("printed: the card goes on the chosen equipment (carrying +1 damage / +1 prevention) when the action succeeds; the vest stays bare", () => {
    const a = arrange("basic");
    a.engine.choose("play:Blood Tempering:basic:V1:put:bat:bt");
    settle(a.engine, () => onBat(a.state).length > 0);
    const bt = onBat(a.state);
    expect(bt).toHaveLength(1);
    expect(bt[0]!.card.name).toBe("Blood Tempering");
    expect(bt[0]!.statics.equipmentMeleeDamageBonus).toBe(1);
    expect(bt[0]!.statics.equipmentPreventBonus).toBe(1);
    expect(find(a.state, "W").attached.some((p) => p.tags.some((t) => t.startsWith("onCard:")))).toBe(false);
  });

  it("printed: it sits on the equipment's bearer even when that is ANOTHER Methuselah's minion", () => {
    const a = arrange("basic");
    a.engine.choose("play:Blood Tempering:basic:V1:put:vest:bt");
    settle(a.engine, () => find(a.state, "W").attached.some((p) => p.tags.includes("onCard:vest")));
    expect(find(a.state, "W").attached.some((p) => p.tags.includes("onCard:vest"))).toBe(true);
    expect(find(a.state, "V1").attached.some((p) => p.tags.includes("onCard:vest"))).toBe(false);
  });

  it("printed: an equipment can have only one Blood Tempering (the tempered one is not offered again; the other is)", () => {
    const a = arrange("basic");
    tempered(a.state, "V1", "bat");
    const o = putOpts(a.engine, "basic");
    expect(o.some((i) => i.includes(":put:bat:"))).toBe(false);
    expect(o.some((i) => i.includes(":put:vest:"))).toBe(true);
  });

  it("printed: [FOR][QUI] also unlocks the acting vampire; [for][qui] does not", () => {
    for (const [level, locked] of [["superior", false], ["basic", true]] as const) {
      const a = arrange(level);
      a.engine.choose(`play:Blood Tempering:${level}:V1:put:bat:bt`);
      settle(a.engine, () => onBat(a.state).length > 0);
      settle(a.engine, () => a.engine.decision()?.window === "turn.minion");
      expect(find(a.state, "V1").locked).toBe(locked);
    }
  });

  it("ANK 20210124: an equipment gone by resolution fizzles — cost paid, nothing in play", () => {
    const a = arrange("basic");
    a.engine.choose("play:Blood Tempering:basic:V1:put:vest:bt");
    find(a.state, "W").attached = [];
    settle(a.engine, () => find(a.state, "V1").locked && a.engine.decision()?.window === "turn.minion");
    expect(a.state.seats.flatMap((s) => s.minions).some((m) => m.attached.some((p) => p.card.name === "Blood Tempering"))).toBe(false);
    expect(find(a.state, "V1").blood).toBe(4); // 1 blood paid
  });
});

// --- +1 damage each strike ---------------------------------------------------
function fight(setup: (s: GameState) => void) {
  const state = threeSeatGame();
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, locked: false });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
  setup(state);
  const e = new VtesEngine(state, testRegistry);
  runTrace(e, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 40 && !ids(e).includes("block:W"); i++) pass(e);
  runTrace(e, [["Bob", "block:W"]]);
  for (let i = 0; i < 40 && !combatOf(state); i++) pass(e);
  expect(combatOf(state), "combat began").toBeDefined();
  return { state, engine: e };
}
function strike(t: { engine: VtesEngine; state: GameState }, match: string) {
  for (let i = 0; i < 80; i++) {
    const hit = t.engine.decision()!.seat === "Bob" ? ids(t.engine).find((o) => o.includes(match)) : undefined;
    if (hit) { runTrace(t.engine, [["Bob", hit]]); break; }
    pass(t.engine);
  }
  for (let i = 0; i < 120 && combatOf(t.state); i++) pass(t.engine);
}
const inflicted = (s: GameState, minion: string) =>
  s.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === minion) as Array<{ amount: number; aggravated?: boolean }>;
const dmgTo = (s: GameState, minion: string) => inflicted(s, minion).reduce((n, e) => n + e.amount, 0);

describe("Blood Tempering — +1 damage each strike with the melee weapon", () => {
  it("printed: a Baseball Bat strike (strength 1 +1) inflicts 3 with the card, 2 without it", () => {
    const control = fight((s) => equip(s, "W", "bat", "Baseball Bat"));
    strike(control, "ability:Baseball Bat:bat:strike");
    const withCard = fight((s) => { equip(s, "W", "bat", "Baseball Bat"); tempered(s, "W", "bat"); });
    strike(withCard, "ability:Baseball Bat:bat:strike");
    expect(dmgTo(control.state, "V1")).toBeGreaterThanOrEqual(2);
    expect(dmgTo(withCard.state, "V1")).toBe(dmgTo(control.state, "V1") + 1);
  });

  it("printed: a Tempering on ANOTHER equipment gives this weapon nothing (positive control above)", () => {
    const control = fight((s) => equip(s, "W", "bat", "Baseball Bat"));
    strike(control, "ability:Baseball Bat:bat:strike");
    const other = fight((s) => { equip(s, "W", "bat", "Baseball Bat"); equip(s, "W", "vest", "Kevlar Vest"); tempered(s, "W", "vest"); });
    strike(other, "ability:Baseball Bat:bat:strike");
    expect(dmgTo(other.state, "V1")).toBe(dmgTo(control.state, "V1"));
  });

  it("printed: only a MELEE weapon — a non-melee weapon (Blow Torch) gains nothing", () => {
    const control = fight((s) => equip(s, "W", "torch", "Blow Torch"));
    strike(control, "ability:Blow Torch:torch:strike");
    const withCard = fight((s) => { equip(s, "W", "torch", "Blow Torch"); tempered(s, "W", "torch"); });
    strike(withCard, "ability:Blow Torch:torch:strike");
    expect(dmgTo(control.state, "V1")).toBeGreaterThan(0);
    expect(dmgTo(withCard.state, "V1")).toBe(dmgTo(control.state, "V1"));
  });

  it("RTR 19960221: a strike that deals no damage is not given any (weapon damage nullified)", () => {
    const t = fight((s) => { equip(s, "W", "bat", "Baseball Bat"); tempered(s, "W", "bat"); });
    const cf = combatOf(t.state)!;
    cf.weaponDamageNullified.opposing = true; // W is the opposing (blocking) side
    strike(t, "ability:Baseball Bat:bat:strike");
    expect(dmgTo(t.state, "V1")).toBe(0);
  });

  it("RTR 19970630: the extra damage inherits the base damage's properties — an aggravated weapon's extra point is aggravated too", () => {
    const t = fight((s) => { equip(s, "W", "femur", "Femur of Toomler"); tempered(s, "W", "femur"); });
    strike(t, "ability:Femur of Toomler:femur:strike");
    const hits = inflicted(t.state, "V1");
    expect(hits.length).toBeGreaterThan(0);
    const total = hits.reduce((n, e) => n + e.amount, 0);
    const agg = hits.filter((e) => e.aggravated).reduce((n, e) => n + e.amount, 0);
    expect(agg).toBe(total); // one packet, all aggravated
    const c = fight((s) => equip(s, "W", "femur", "Femur of Toomler"));
    strike(c, "ability:Femur of Toomler:femur:strike");
    expect(total).toBe(dmgTo(c.state, "V1") + 1);
  });
});

// --- +1 prevention ------------------------------------------------------------
function vestFight(withCard: boolean | "other", gun: boolean, amount: number) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, strength: 1 });
  Object.assign(find(state, "M"), { blood: 5, strength: 1 });
  equip(state, "M", "kv", "Kevlar Vest");
  if (withCard === true) tempered(state, "M", "kv");
  if (withCard === "other") tempered(state, "M", "somewhere-else");
  if (gun) equip(state, "V1", "gun", ".44 Magnum");
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = combatOf(state)!;
  cf.pendingDamage.unshift({ minion: "M", amount, source: "V1", aggravated: false, ...(gun ? { fromGun: true } : {}) } as never);
  cf.step = "damageResolution";
  for (let i = 0; i < 60 && !ids(engine).includes("ability:Kevlar Vest:kv:vest"); i++) pass(engine);
  expect(ids(engine)).toContain("ability:Kevlar Vest:kv:vest");
  runTrace(engine, [["Bob", "ability:Kevlar Vest:kv:vest"]]);
  return { state, cf };
}
const left = (cf: CombatFrame) => cf.pendingDamage.find((p) => p.minion === "M")?.amount ?? 0;

describe("Blood Tempering — one additional point of prevention", () => {
  it("printed: the Kevlar Vest prevents 1 from a non-gun source, 2 with the card", () => {
    expect(left(vestFight(false, false, 3).cf)).toBe(2);
    expect(left(vestFight(true, false, 3).cf)).toBe(1);
  });
  it("printed: the additional point prevents only what is there — 1 damage is prevented once, not below zero", () => {
    expect(left(vestFight(true, false, 1).cf)).toBe(0);
    expect(vestFight(true, false, 1).state.eventLog.filter((e) => e.type === "DamagePrevented").map((e) => (e as { amount: number }).amount)).toEqual([1]);
  });
  it("printed: the gun pool (2) gets the extra point on top: 3 gun damage fully prevented and the pool spent; without the card 1 is left", () => {
    expect(left(vestFight(false, true, 3).cf)).toBe(1);
    const t = vestFight(true, true, 3);
    expect(left(t.cf)).toBe(0);
    expect(t.cf.usedThisCombat).toContain("kv");
  });
  it("printed: a Tempering on ANOTHER equipment adds nothing to the vest", () => {
    expect(left(vestFight("other", false, 3).cf)).toBe(2);
  });
});

// --- leaving play -------------------------------------------------------------
describe("Blood Tempering — it does not outlive its equipment, and follows it", () => {
  it("burning the equipment burns the card too (positive control: burning another card leaves it)", () => {
    const s = threeSeatGame();
    equip(s, "V1", "bat", "Baseball Bat");
    equip(s, "V1", "vest", "Kevlar Vest");
    tempered(s, "V1", "bat");
    const e = new VtesEngine(s, testRegistry);
    e.burnPermanent("vest");
    expect(find(s, "V1").attached.some((p) => p.card.name === "Blood Tempering")).toBe(true);
    e.burnPermanent("bat");
    expect(find(s, "V1").attached.some((p) => p.card.name === "Blood Tempering")).toBe(false);
    expect(s.seats[0]!.ashHeap?.some((c) => c.name === "Blood Tempering")).toBe(true);
  });

  it("moving the equipment to another minion moves the card with it", () => {
    const s = threeSeatGame();
    s.seats[0]!.minions.push({ ...find(s, "V1"), id: "V2", name: "V2", attached: [] });
    equip(s, "V1", "bat", "Baseball Bat");
    tempered(s, "V1", "bat");
    const e = new VtesEngine(s, testRegistry);
    e.emit({ type: "EquipmentMoved", cardId: "bat", from: "V1", to: "V2" });
    expect(find(s, "V2").attached.some((p) => p.card.name === "Blood Tempering")).toBe(true);
    expect(find(s, "V1").attached.some((p) => p.card.name === "Blood Tempering")).toBe(false);
  });
});
