/**
 * Wave 527 — Ian Forestal (4.x 6659.200616, play-as-though), Goratrix and
 * Anastasz di Zagreb (ranged blood-steal strikes), Anton, Darva Felispa,
 * Mouse; The Erciyes Fragments (3.656, rulings 7511-7513.100656), Lost in
 * Translation (3.1126, 7868/7869.101126), Scourge of the Enochians
 * (8260.101697). docs/play-as-though-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, ReferendumFrame } from "../../src/engine/index.ts";
import { disciplinesOf, redactFor, vampireVotes, VtesEngine } from "../../src/engine/index.ts";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import { narrate } from "../../src/ui/narrate.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.attached.push({ card: { id: `${m.id}-self`, name }, locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags });
}
function master(m: MinionState, name: string): void {
  const spec = cardSpecs.find((s) => s.name === name)!;
  m.attached.push({ card: { id: `m-${name}`, name }, locked: false, usedThisPhase: false, statics: spec.permanent!.statics, tags: spec.permanent!.tags ?? [] });
}
const entry = (id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over });

function minionPhase(state: GameState): VtesEngine {
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  return new VtesEngine(state, testRegistry);
}

/** Pass until `want` is offered; false if the game reaches the turn's end. */
function walk(e: VtesEngine, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(e);
    if (o.some(want)) return true;
    const dp = e.decision();
    if (!dp || o.includes("end")) return false;
    const next = o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
      o.find((x) => x === "press:end") ?? o[0]!;
    e.choose(next);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Ian Forestal
// ---------------------------------------------------------------------------

function ian(hand: string[], setup: (m: MinionState) => void = () => {}, ability = true) {
  const state = threeSeatGame();
  const v = find(state, "V1");
  Object.assign(v, { clan: "Tremere antitribu", capacity: 8, blood: 6, disciplines: { aus: "superior", dom: "superior", tha: "superior" } });
  if (ability) withAbility(v, "Ian Forestal (G2)");
  setup(v);
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `h${i}`, name }));
  state.seats[0]!.library = Array.from({ length: 6 }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  return { state, engine };
}
const plays = (e: VtesEngine, card: string, level: string) => walk(e, (i) => i.startsWith(`play:${card}:${level}:V1`));

describe("Ian Forestal (200616)", () => {
  it("plays a Presence card at basic without Presence, never at superior", () => {
    expect(plays(ian(["Aire of Elation"]).engine, "Aire of Elation", "basic")).toBe(true);
    expect(plays(ian(["Aire of Elation"]).engine, "Aire of Elation", "superior")).toBe(false);
    expect(plays(ian(["Aire of Elation"], undefined, false).engine, "Aire of Elation", "basic")).toBe(false);
  });

  it("LSJ 19980303: he does not actually have the Discipline", () => {
    expect(disciplinesOf(find(ian([]).state, "V1"))["pre"]).toBeUndefined();
  });

  it("a Master: Discipline card gives him the SUPERIOR level", () => {
    const g = ian(["Aire of Elation"], (m) => master(m, "Presence"));
    expect(disciplinesOf(find(g.state, "V1"))["pre"]).toBe("superior");
    expect(plays(g.engine, "Aire of Elation", "superior")).toBe(true);
    // Anyone else gets only the basic level from the same card.
    const other = ian(["Aire of Elation"], (m) => master(m, "Presence"), false);
    expect(disciplinesOf(find(other.state, "V1"))["pre"]).toBe("basic");
  });

  it("LSJ 20011217: meets ONE requirement of a multi-Discipline card, not two (LSJ 20090508)", () => {
    // Inevitability of the Void [aus][nec]: he has Auspex, borrows Necromancy, basic only.
    const card = "Inevitability of the Void";
    expect(plays(ian([card]).engine, card, "basic")).toBe(true);
    expect(plays(ian([card]).engine, card, "superior")).toBe(false);
    // True Love's Face [obf][pre]: he has neither.
    expect(plays(ian(["True Love's Face"]).engine, "True Love's Face", "basic")).toBe(false);
    // With one of the two real, the other is borrowed.
    expect(plays(ian(["True Love's Face"], (m) => { m.disciplines.obf = "basic"; }).engine, "True Love's Face", "basic")).toBe(true);
    // LSJ 20020218: not applicable — no second "as though" source is in the pool (Infernal Familiar grants nothing yet).
  });

  it("LSJ 20080205-2 / LSJ 20060417: the borrowed level also meets the requirement of what it brings (a retainer)", () => {
    const can = (ability: boolean): boolean => {
      const state = threeSeatGame();
      const v = find(state, "V1");
      Object.assign(v, { blood: 6, disciplines: {} });
      if (ability) withAbility(v, "Ian Forestal (G2)");
      state.seats[0]!.hand = [{ id: "rs", name: "Raven Spy" }];
      return ids(minionPhase(state)).some((i) => i.startsWith("play:Raven Spy:basic:V1"));
    };
    expect(can(true)).toBe(true);
    expect(can(false)).toBe(false);
  });

  it("a Discipline he is barred from using stays barred", () => {
    expect(plays(ian(["Aire of Elation"], (m) => { m.cannotUseDisciplines = ["pre"]; }).engine, "Aire of Elation", "basic")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Goratrix, Anastasz, Anton, Darva, Mouse
// ---------------------------------------------------------------------------

function toCombat(o: { ability?: string; blocker?: MinionState; stealth?: boolean } = {}) {
  const state = threeSeatGame();
  const v = find(state, "V1");
  Object.assign(v, { blood: 4, capacity: 10 });
  if (o.ability) withAbility(v, o.ability);
  if (o.blocker) state.seats[1]!.minions = [o.blocker];
  else Object.assign(find(state, "W"), { blood: 5 });
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  const block = `block:${state.seats[1]!.minions[0]!.id}`;
  if (!walk(engine, (i) => i === block)) throw new Error("no block");
  engine.choose(block);
  walk(engine, (i) => i.startsWith("strike:"));
  return { state, engine };
}

describe("Goratrix (200528)", () => {
  it("steals 2 blood as a ranged strike", () => {
    const g = toCombat({ ability: "Goratrix (G2)" });
    expect(ids(g.engine)).toContain("strike:stealBlood:2");
    g.engine.choose("strike:stealBlood:2");
    walk(g.engine, () => false);
    expect(find(g.state, "V1").blood).toBeGreaterThanOrEqual(5);
    expect(find(g.state, "W").blood).toBe(3);
  });
  it("ANK 20190701: can steal 2 blood or life (from an ally)", () => {
    const g = toCombat({ ability: "Goratrix (G2)", blocker: makeAlly("A", "Bob", 4) });
    g.engine.choose("strike:stealBlood:2");
    walk(g.engine, () => false);
    expect(find(g.state, "A").blood).toBe(2);
  });
  it("is not offered to another vampire, and gets +1 bleed", () => {
    expect(ids(toCombat().engine)).not.toContain("strike:stealBlood:2");
    const c = testRegistry["Goratrix (G2)"]!.cryptEntry!();
    expect(c.statics.bleed).toBe(1);
  });
});

describe("Anastasz di Zagreb (200078)", () => {
  const votes = (others: Array<"justicar" | "prince">, ability = true) => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { title: "justicar" });
    if (ability) withAbility(v, "Anastasz di Zagreb (G3)");
    others.forEach((title, i) => state.seats[1]!.minions.push(makeMinion(`J${i}`, "Bob", { title })));
    return vampireVotes(state, { variant: "political" } as ReferendumFrame, v).votes;
  };
  it("gets 1 fewer vote from his title while another justicar is ready", () => {
    const alone = votes([]);
    expect(votes(["justicar"])).toBe(alone - 1);
    expect(votes(["prince"])).toBe(alone);
    expect(votes(["justicar"], false)).toBe(alone);
  });
  it("steals 1 blood as a ranged strike", () => {
    const g = toCombat({ ability: "Anastasz di Zagreb (G3)" });
    expect(ids(g.engine)).toContain("strike:stealBlood:1");
    g.engine.choose("strike:stealBlood:1");
    walk(g.engine, () => false);
    expect(find(g.state, "W").blood).toBe(4);
    expect(ids(toCombat().engine)).not.toContain("strike:stealBlood:1");
  });
});

/** V1 bleeds with 1 stealth; does W's block stick? */
function blockAgainstStealth(ability?: string): boolean {
  const state = threeSeatGame();
  find(state, "V1").attached.push(entry("s", "stealth", { statics: { stealth: 1 } }));
  if (ability) withAbility(find(state, "W"), ability);
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  if (!walk(engine, (i) => i === "block:W")) throw new Error("no block");
  engine.choose("block:W");
  walk(engine, () => false);
  return state.eventLog.some((e) => e.type === "BlockSucceeded");
}

describe("Anton (200113), Darva Felispa (200324), Mouse (201014)", () => {
  it("Anton has +1 intercept", () => {
    expect(blockAgainstStealth("Anton (G2)")).toBe(true);
    expect(blockAgainstStealth()).toBe(false);
  });
  it("Darva Felispa and Mouse print only their sect: no ability", () => {
    for (const name of ["Darva Felispa (G3)", "Mouse (G3)"]) {
      expect(testRegistry[name]!.cryptEntry!()).toEqual({ statics: {}, tags: [] });
      expect(blockAgainstStealth(name)).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// The Erciyes Fragments
// ---------------------------------------------------------------------------

function fragments() {
  const state = threeSeatGame();
  state.seats[0]!.permanents.push(entry("ef", "The Erciyes Fragments", { controller: "Alice", tags: ["The Erciyes Fragments"] }));
  state.seats[2]!.ashHeap = [{ id: "bd", name: "Blood Doll" }];
  state.seats[1]!.ashHeap = [{ id: "bd2", name: "Blood Doll" }];
  state.seats[0]!.ashHeap = [{ id: "mine", name: "Blood Doll" }];
  return state;
}
const take = "ability:The Erciyes Fragments:ef:fromash:bd2";

describe("The Erciyes Fragments (100656)", () => {
  it("ANK 20200616: usable during an action, from the prey's ash heap only", () => {
    const state = fragments();
    const engine = minionPhase(state);
    expect(ids(engine)).toContain(take);
    engine.choose("bleed:V1");
    expect(walk(engine, (i) => i === take)).toBe(true);
    expect(ids(engine)).not.toContain("ability:The Erciyes Fragments:ef:fromash:mine");
    engine.choose(take);
    expect(state.seats[0]!.permanents[0]!.stored?.map((c) => c.id)).toEqual(["bd2"]);
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
  });

  it("RTR 20040501: not offered while a card is being played (the as-played window)", () => {
    const state = fragments();
    state.seats[0]!.hand = [{ id: "c1", name: "Conditioning" }];
    const engine = minionPhase(state);
    engine.choose("bleed:V1");
    expect(walk(engine, (i) => i.startsWith("play:Conditioning:"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Conditioning:"))!);
    let seen = 0;
    for (let i = 0; i < 20 && engine.decision()?.window === "card.asPlayed"; i++) {
      expect(ids(engine)).not.toContain(take);
      seen++;
      engine.choose("pass");
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("ANK 20200523: every Methuselah sees which card was taken", () => {
    const state = fragments();
    const engine = minionPhase(state);
    engine.choose(take);
    const view = redactFor(state, "Carol");
    const ev = view.eventLog.find((e) => e.type === "CardStored")!;
    expect(narrate(ev, view)?.text).toContain("Blood Doll");
  });

  it("LSJ 20021128: if it leaves play, the card on it is burned (removed, as it says)", () => {
    const state = fragments();
    const engine = minionPhase(state);
    engine.choose(take);
    engine.burnPermanent("ef");
    expect(state.seats.flatMap((s) => s.ashHeap ?? []).some((c) => c.id === "bd2")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "bd2")).toBe(true);
  });

  it("LSJ 20081126 / LSJ 20050118: played from it without a replacement draw; it is not a card in hand", () => {
    const state = fragments();
    state.seats[0]!.hand = [];
    state.seats[0]!.library = [{ id: "l1", name: "Blood Doll" }];
    state.seats[0]!.permanents[0]!.stored = [{ id: "s", name: "Conditioning", owner: "Bob" }];
    const engine = minionPhase(state);
    expect(ids(engine).some((i) => i.startsWith("discard:s"))).toBe(false);
    engine.choose("bleed:V1");
    const fromStore = (i: string) => i.startsWith("play:Conditioning:") && i.endsWith(":s");
    expect(walk(engine, fromStore)).toBe(true);
    engine.choose(ids(engine).find(fromStore)!);
    walk(engine, () => false);
    expect(state.seats[0]!.hand).toEqual([]);
    expect(state.seats[0]!.library.map((c) => c.id)).toEqual(["l1"]);
  });
  // LSJ 20060106: not applicable separately — the cancel-as-played rule for
  // store plays is asserted in library-verify-wave-254.test.ts.

  it("LSJ 20050322: Delaying Tactics sends the political action card to its owner's hand", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
    state.seats[0]!.hand = [];
    state.seats[0]!.permanents.push(entry("ef", "The Erciyes Fragments", {
      controller: "Alice", tags: ["The Erciyes Fragments"],
      stored: [{ id: "au9", name: "Anarchist Uprising", owner: "Bob" }],
    }));
    state.seats[1]!.hand = [{ id: "dt", name: "Delaying Tactics" }];
    Object.assign(find(state, "W"), { blood: 3 });
    const engine = minionPhase(state);
    const call = ids(engine).find((i) => i.startsWith("play:Anarchist Uprising:"))!;
    engine.choose(call);
    expect(walk(engine, (i) => i.startsWith("play:Delaying Tactics:"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Delaying Tactics:"))!);
    walk(engine, () => false);
    expect(state.seats[1]!.hand.some((c) => c.id === "au9")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "au9")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Lost in Translation
// ---------------------------------------------------------------------------

const lost = (i: string) => i.startsWith("play:Lost in Translation:");
function lit(stealth: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 4 });
  if (stealth) find(state, "V1").attached.push(entry("s", "stealth", { statics: { stealth: 1 } }));
  state.seats[1]!.hand = [{ id: "l", name: "Lost in Translation" }];
  Object.assign(find(state, "W"), { blood: 4 });
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Lost in Translation (101126)", () => {
  it("ANK 20211003: offered after a block that failed to stealth (still declining to block)", () => {
    const { state, engine } = lit(true);
    expect(walk(engine, (i) => i === "block:W")).toBe(true);
    engine.choose("block:W");
    expect(walk(engine, lost)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
  });
  it("LSJ 19980105: only before the action resolves, never after", () => {
    const { state, engine } = lit(false);
    expect(walk(engine, lost)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(false);
    engine.choose("pass");
    for (let i = 0; i < 60 && !ids(engine).includes("end"); i++) {
      if (state.eventLog.some((e) => e.type === "ActionResolved")) expect(ids(engine).some(lost)).toBe(false);
      const dp = ids(engine);
      engine.choose(dp.includes("pass") ? "pass" : dp[0]!);
    }
    expect(state.seats[1]!.pool).toBe(9);
  });
  it("not before blocks are declined", () => {
    const { engine } = lit(false);
    expect(walk(engine, (i) => i === "block:W")).toBe(true);
    expect(ids(engine).some(lost)).toBe(false);
  });
  it("not against a vampire that is not younger", () => {
    const { state, engine } = lit(false);
    find(state, "V1").capacity = 11;
    expect(walk(engine, lost)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Scourge of the Enochians
// ---------------------------------------------------------------------------

describe("Scourge of the Enochians (101697)", () => {
  const name = "Scourge of the Enochians";
  const answerWith = (pick: "Y" | "none") => {
    const state = threeSeatGame();
    state.seats[1]!.minions.push(makeMinion("Y", "Bob", { capacity: 2 }), makeMinion("Z", "Bob", { capacity: 3 }));
    state.seats[0]!.permanents.push(entry("sc", name, { tags: ["event"] }));
    Object.assign(state.frames[0]!, { phase: "influence", transfersLeft: 0, unlockDone: true, discardActionsLeft: 1 });
    const engine = new VtesEngine(state, testRegistry);
    const choices = () => ids(engine).filter((i) => i.startsWith(`choice:${name}:`));
    for (let i = 0; i < 20 && choices().length === 0; i++) engine.choose(ids(engine).includes("pass") ? "pass" : "end");
    expect(choices().map((i) => i.split(":").pop()).sort()).toEqual(["Y", "none"]);
    engine.choose(choices().find((i) => i.endsWith(`:${pick}`))!);
    return state;
  };
  it("ANK 20200508-1: burning a vampire sends it to the predator at once; declining passes it too", () => {
    const burned = answerWith("Y");
    expect(find(burned, "Y")).toBeUndefined();
    expect(burned.seats[2]!.permanents.map((p) => p.card.id)).toContain("sc");
    const kept = answerWith("none");
    expect(find(kept, "Y")).toBeDefined();
    expect(kept.seats[2]!.permanents.map((p) => p.card.id)).toContain("sc");
  });
});
