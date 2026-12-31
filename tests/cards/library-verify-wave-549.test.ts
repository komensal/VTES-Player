/**
 * Wave 549 — Web of Knives Recruit (3.2162, 8598.102165), Quincy, The Trapper
 * (7195.201144, 8944.201144), Fakir al Sidi's polling ability (6490, open),
 * Virginie, Prodigy (7513.201452) and five printed-text vampires (6593, 6339,
 * 6348, 6344, 6093). docs/two-action-burn-design.md
 *
 * Web of Knives: "+1 stealth action. Put this card in play in your
 * uncontrolled region with 3 training counters. During your unlock phase, burn
 * 1 training counter from this card. You can burn training counters from no
 * more than two Web of Knives Recruit cards each unlock phase. After the last
 * training counter is burned, move this card to your ready region; it becomes
 * a 3-capacity (non-unique) Independent Assamite with [cel] [obf] [pot] [qui]
 * and 3 blood who is Blood cursed."
 * LSJ 20060616-2 (not an action to put a vampire in play): not applicable —
 * its only subject, Blood Cult Awareness Network, is parked with the Imbued
 * change; the card stands as a plain card in play, not an uncontrolled
 * vampire (asserted: no transfers can reach it).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth, combatStrikeStrength } from "../../src/engine/index.ts";
import { buildGame, type SnapshotDeck } from "../../src/ui/decks.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const turnOf = (s: GameState) => {
  const f = s.frames[0]!;
  if (f.kind !== "turn") throw new Error("no turn");
  return f;
};
const actionOf = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : null;
};
/** Pass (never block) until `done`. */
function until(e: VtesEngine, done: () => boolean) {
  for (let i = 0; i < 100 && !done(); i++) {
    const dp = e.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ??
      dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    e.choose(o.id);
  }
  expect(done()).toBe(true);
}
const resolved = (e: VtesEngine) => until(e, () => e.state.frames.length === 1);

const strength = (s: GameState, m: MinionState) =>
  combatStrikeStrength(s, { acting: m.id, opposing: s.seats[1]!.minions[0]!.id } as never, "acting");

// ===========================================================================
// Web of Knives Recruit
// ===========================================================================
const WEB = "Web of Knives Recruit";

function webPlay(clan: string) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { clan, blood: 4 });
  state.seats[0]!.hand = [{ id: "web", name: WEB }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function webUnlock(counters: number[], seat = "Alice") {
  const state = threeSeatGame();
  Object.assign(turnOf(state), { seat, phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
  counters.forEach((n, i) => state.seats[0]!.permanents.push({
    card: { id: `w${i}`, name: WEB }, locked: false, usedThisPhase: false, statics: {}, tags: [], counters: n,
  }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ticks = (e: VtesEngine) => ids(e).filter((i) => i.endsWith(":trainingTick"));
const held = (s: GameState) => s.seats[0]!.permanents.map((p) => p.counters);

describe("Web of Knives Recruit (102165)", () => {
  it("needs a Banu Haqim; +1 stealth; success puts it in play with 3 counters for 1 pool", () => {
    expect(ids(webPlay("Brujah").engine).some((i) => i.startsWith(`play:${WEB}`))).toBe(false);
    const { state, engine } = webPlay("Banu Haqim");
    engine.choose(ids(engine).find((i) => i.startsWith(`play:${WEB}`))!);
    until(engine, () => actionOf(state) !== null);
    expect(currentStealth(state, actionOf(state)!.actionId)).toBe(1);
    // LSJ 20060616-2 (8598.102165): not an action to put a vampire in play.
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(announced).toBeDefined();
    expect((announced as { putsVampireInPlay?: boolean }).putsVampireInPlay).toBeFalsy();
    resolved(engine);
    expect(state.seats[0]!.permanents.map((p) => [p.card.name, p.counters])).toEqual([[WEB, 3]]);
    expect(state.seats[0]!.pool).toBe(9);
    expect(state.seats[0]!.minions).toHaveLength(1); // not a vampire yet
    expect(state.seats[0]!.uncontrolled).toHaveLength(0); // no transfers can reach it
  });

  it("the tick is compulsory: no pass until it is taken, and one tick per card per phase", () => {
    const { state, engine } = webUnlock([3]);
    expect(ticks(engine)).toEqual(["unlockEffect:w0:trainingTick"]);
    expect(ids(engine)).not.toContain("pass");
    expect(ids(engine)).not.toContain("end");
    engine.choose(ticks(engine)[0]!);
    expect(held(state)).toEqual([2]);
    expect(ticks(engine)).toEqual([]);
  });

  it("only your own unlock phase", () => {
    const { state, engine } = webUnlock([3], "Bob");
    expect(ticks(engine)).toEqual([]);
    expect(held(state)).toEqual([3]);
  });

  it("no more than two Web of Knives Recruit cards tick each unlock phase, the seat choosing which", () => {
    const { state, engine } = webUnlock([3, 3, 3]);
    expect(ticks(engine)).toHaveLength(3);
    engine.choose("unlockEffect:w2:trainingTick");
    expect(ticks(engine)).toHaveLength(2);
    engine.choose("unlockEffect:w0:trainingTick");
    expect(ticks(engine)).toEqual([]);
    expect(held(state)).toEqual([2, 3, 2]);
  });

  it("the last counter makes it a ready 3-capacity Blood cursed Banu Haqim with 3 blood", () => {
    const { state, engine } = webUnlock([1]);
    engine.choose(ticks(engine)[0]!);
    expect(state.seats[0]!.permanents).toEqual([]);
    const v = find(state, "w0")!;
    expect(v).toMatchObject({
      kind: "vampire", capacity: 3, blood: 3, clan: "Banu Haqim", sect: "independent",
      nonUnique: true, bloodCursed: true, locked: false, cannotActThisTurn: false, controller: "Alice",
    });
    expect(v.disciplines).toEqual({ cel: "basic", obf: "basic", pot: "basic", qui: "basic" });
    expect(v.attached.map((p) => p.card.id)).toEqual(["w0"]);
    expect(state.seats[0]!.ashHeap ?? []).toEqual([]);
    engine.burnMinion("w0");
    expect((state.seats[0]!.ashHeap ?? []).map((c) => c.name)).toEqual([WEB]);
  });
});

// ===========================================================================
// Quincy, The Trapper
// ===========================================================================
const QUINCY = "Quincy, The Trapper (G3)";
const deck = (seat: string, id: number): SnapshotDeck => ({ seat, ready: [{ id }], crypt: [], uncontrolled: [], library: [], pool: 20 });

function crypt(id: number) {
  const state = buildGame({ decks: [deck("Alice", id), deck("Bob", 200067), deck("Carol", 200132), deck("Dan", 200021)], seed: 1, maxTurns: 40 });
  Object.assign(turnOf(state), { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  const vamp = state.seats[0]!.minions[0]!;
  Object.assign(vamp, { blood: 4, locked: false });
  return { state, vamp };
}

function quincy() {
  const { state, vamp } = crypt(201144);
  state.seats[0]!.minions.push(makeAlly("mine", "Alice", 2));
  state.seats[1]!.minions.push(makeAlly("prey", "Bob", 2));
  state.seats[2]!.minions.push(makeAlly("far", "Carol", 2));
  state.seats[3]!.minions.push(makeAlly("pred", "Dan", 2));
  return { state, vamp, engine: new VtesEngine(state, testRegistry) };
}
const acts = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`act:${QUINCY}:`));
const at = (e: VtesEngine, target: string) => acts(e).find((i) => i.includes(`burnMinion:${target}`));
function nextTurn(state: GameState, vamp: MinionState) {
  turnOf(state).turnNumber += 4;
  vamp.locked = false;
  // What TurnBegan clears.
  for (const p of vamp.attached) { p.grantedActionUses = []; p.performedActions = []; }
  return new VtesEngine(state, testRegistry);
}

describe("Quincy, The Trapper (201144)", () => {
  it("offered only against an ally of the predator or prey — no vampires, no own or distant ally", () => {
    const { engine } = quincy();
    expect(at(engine, "prey")).toBeDefined();
    expect(at(engine, "pred")).toBeDefined();
    expect(acts(engine)).toHaveLength(2);
  });

  it("ANK 20170202 (8944.201144): the same Ⓓ action twice, in two different turns, burns the ally", () => {
    const { state, vamp, engine } = quincy();
    engine.choose(at(engine, "prey")!);
    expect(currentStealth(state, actionOf(state)!.actionId)).toBe(1);
    // Ⓓ: announced as directed at the ally's controller.
    expect(state.eventLog.filter((e) => e.type === "ActionAnnounced").at(-1))
      .toMatchObject({ directed: true, target: "Bob" });
    resolved(engine);
    expect(find(state, "prey")).toBeDefined(); // first action only marks
    vamp.locked = false;
    expect(at(new VtesEngine(state, testRegistry), "prey")).toBeUndefined(); // not twice in one turn
    const later = nextTurn(state, vamp);
    expect(at(later, "prey")).toBeDefined();
    later.choose(at(later, "prey")!);
    resolved(later);
    expect(find(state, "prey")).toBeUndefined();
    expect(find(state, "pred")).toBeDefined();
  });

  it("a first action against another ally does not complete the pair", () => {
    const { state, vamp, engine } = quincy();
    engine.choose(at(engine, "prey")!);
    resolved(engine);
    const later = nextTurn(state, vamp);
    later.choose(at(later, "pred")!);
    resolved(later);
    expect(find(state, "pred")).toBeDefined();
    expect(find(state, "prey")).toBeDefined();
  });

  it("has no stealth of his own: his bleed is at 0 stealth", () => {
    const { state, vamp, engine } = quincy();
    engine.choose(`bleed:${vamp.id}`);
    expect(currentStealth(state, actionOf(state)!.actionId)).toBe(0);
  });
});

// ===========================================================================
// Fakir al Sidi — NOT ticked: whether polling stops is open (hard-cases.md)
// ===========================================================================
const FAKIR = "Fakir al Sidi (G4)";

function fakirPolling(blood = 5, tweak: (v: MinionState) => void = () => {}) {
  const state = threeSeatGame();
  const v = find(state, "V1")!;
  const entry = testRegistry[FAKIR]!.cryptEntry!()!;
  v.attached.push({ card: { id: v.id, name: FAKIR }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags });
  v.blood = blood;
  state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(ids(engine).find((i) => i.startsWith("play:Anarchist Uprising"))!);
  until(engine, () => engine.decision()?.window === "referendum.polling");
  tweak(v);
  return { state, engine, v };
}
const fail = (e: VtesEngine) => ids(e).find((i) => i.startsWith(`ability:${FAKIR}:`) && i.endsWith(":poll:fail"));

describe("Fakir al Sidi (200455) polling ability", () => {
  it("burns 3 blood before any votes and the referendum fails despite votes for", () => {
    const { state, engine, v } = fakirPolling();
    engine.choose(fail(engine)!);
    expect(v.blood).toBe(2);
    expect(fail(engine)).toBeUndefined();
    engine.choose("vote:caller:for");
    until(engine, () => state.eventLog.some((e) => e.type === "ReferendumResolved"));
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ passed: false });
  });

  it("not with 2 blood, not after a vote is cast, not in a blood hunt", () => {
    expect(fail(fakirPolling(2).engine)).toBeUndefined();
    const voted = fakirPolling();
    expect(fail(voted.engine)).toBeDefined();
    voted.engine.choose("vote:caller:for");
    expect(fail(voted.engine)).toBeUndefined();
    const hunt = fakirPolling();
    const rf = hunt.state.frames.find((f) => f.kind === "referendum")!;
    if (rf.kind === "referendum") rf.variant = "bloodHunt";
    expect(fail(hunt.engine)).toBeUndefined();
  });

  it("G00039: usable while locked or in torpor", () => {
    expect(fail(fakirPolling(5, (v) => { v.locked = true; }).engine)).toBeDefined();
    expect(fail(fakirPolling(5, (v) => { v.inTorpor = true; }).engine)).toBeDefined();
  });

  it("G00022: not during an automatically passing referendum", () => {
    const { engine } = fakirPolling();
    const rf = engine.state.frames.find((f) => f.kind === "referendum")!;
    if (rf.kind === "referendum") rf.autoPass = true;
    expect(fail(engine)).toBeUndefined();
  });
});

// ===========================================================================
// Virginie, Prodigy
// ===========================================================================
describe("Virginie, Prodigy (201452)", () => {
  const NAME = "Virginie, Prodigy (G4)";
  it("G00117 (ANK 20231124 / LSJ 19970718): only in a bleed action, before resolution; once per action", () => {
    const { state, vamp } = crypt(201452);
    expect(vamp).toMatchObject({ sect: "sabbat", title: "bishop" });
    expect(crypt(201144).vamp.sect).toBe("sabbat"); // Quincy: "Sabbat: …"
    const engine = new VtesEngine(state, testRegistry);
    const ability = `ability:${NAME}:${vamp.id}:bleedForBlood`;
    engine.choose(`bleed:${vamp.id}`);
    until(engine, () => ids(engine).includes(ability));
    engine.choose(ability);
    expect(ids(engine)).not.toContain(ability);
    let offeredLate = false;
    for (let i = 0; i < 60 && state.frames.length > 1; i++) {
      const af = actionOf(state);
      if (af?.step === "afterResolution" && ids(engine).includes(ability)) offeredLate = true;
      engine.choose(ids(engine).find((x) => x === "pass") ?? ids(engine)[0]!);
    }
    expect(offeredLate).toBe(false);
    const other = crypt(201452);
    const e2 = new VtesEngine(other.state, testRegistry);
    other.vamp.blood = 2; // below capacity, so a hunt is legal
    e2.choose(`hunt:${other.vamp.id}`);
    expect(ids(e2).some((i) => i.endsWith(":bleedForBlood"))).toBe(false);
  });
});

// ===========================================================================
// Printed-text vampires
// ===========================================================================
describe("printed sect and statics", () => {
  it.each([
    [200552, "independent", 4, { ani: "basic", cel: "basic", for: "basic" }, 1],
    [200315, "sabbat", 2, { ani: "basic" }, 1],
    [200311, "sabbat", 5, { myt: "basic", dom: "superior", obt: "superior" }, 1],
    [200066, "laibon", 8, { pre: "basic", pro: "basic", abo: "superior", ani: "superior", for: "superior" }, 2],
    [200306, "sabbat", 6, { ani: "basic", for: "basic", pre: "basic", spi: "superior" }, 1],
  ] as const)("%i is %s, capacity %i, with its printed disciplines and bleed %#", (id, sect, capacity, disciplines, bleed) => {
    const { state, vamp } = crypt(id);
    expect(vamp).toMatchObject({ sect, capacity });
    expect(vamp.disciplines).toEqual(disciplines);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(`bleed:${vamp.id}`);
    expect(currentBleed(state, actionOf(state)!)).toBe(bleed);
    expect(currentStealth(state, actionOf(state)!.actionId)).toBe(0);
    expect(strength(state, vamp)).toBe(1);
  });

  it("Cynthia Ingold: +1 strength against a Camarilla vampire only; sterile", () => {
    const { state, vamp } = crypt(200306);
    expect(vamp.sterile).toBe(true);
    const foe = makeMinion("foe", "Bob", { sect: "camarilla" });
    state.seats[1]!.minions.unshift(foe);
    state.frames.push({ kind: "combat", acting: vamp.id, opposing: "foe" } as never);
    expect(strength(state, vamp)).toBe(2);
    foe.sect = "sabbat";
    expect(strength(state, vamp)).toBe(1);
  });
});
