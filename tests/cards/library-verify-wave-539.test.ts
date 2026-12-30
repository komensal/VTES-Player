/**
 * Wave 539 — Khazar's Diary, Enkidu, Le Dinh Tho, Tobias Smith and the
 * ruling tests for Power of One, Poacher's Hunting Ground, Protected
 * Resources, Shambling Hordes and Conrad Adoula. Official text:
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, CardInstance, GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth, disciplinesOf, handSizeOf, playCostFor } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const DIARY = "Khazar's Diary (Endless Night)";
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const get = (s: GameState, id: string): MinionState => find(s, id)!;
const seatOf = (s: GameState, id: SeatId) => s.seats.find((x) => x.id === id)!;
const actionFrame = (s: GameState) => s.frames.find((f): f is ActionFrame => f.kind === "action");

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function game(): GameState {
  const state = threeSeatGame();
  for (const s of state.seats) s.hand = [];
  return state;
}

function start(state: GameState): VtesEngine {
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  return new VtesEngine(state, testRegistry);
}

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
}

/** Pass until the action (and its choices) are over. */
function finish(e: VtesEngine): void {
  for (let i = 0; i < 80 && e.decision() && !ids(e).includes("end"); i++) step(e);
}

function pick(e: VtesEngine, prefix: string): void {
  const id = ids(e).find((x) => x.startsWith(prefix));
  if (!id) throw new Error(`no option ${prefix} in ${ids(e).join(" ")}`);
  e.choose(id);
}

const stealthNow = (s: GameState) => currentStealth(s, actionFrame(s)!.actionId);

/** Walk until an option matching `want` is offered. */
function walk(e: VtesEngine, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(e);
    if (o.some(want)) return true;
    if (!e.decision() || o.includes("end")) return false;
    step(e);
  }
  return false;
}

function diary(counters: number, id = "diary"): PermanentInPlay {
  const made = testRegistry[DIARY]!.putsInPlayOnSuccess!(null, { diary: "new" })!;
  return { card: { id, name: DIARY }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false,
    statics: made.statics!, tags: made.tags, counters };
}

// ---------------------------------------------------------------------------
describe("Khazar's Diary (101046)", () => {
  function table(): GameState {
    const s = game();
    Object.assign(get(s, "V1"), { clan: "Giovanni" });
    seatOf(s, "Alice").hand = [{ id: "kd", name: DIARY }];
    return s;
  }

  it("requires a Giovanni", () => {
    const s = table();
    expect(ids(start(s)).some((o) => o.startsWith(`play:${DIARY}:`))).toBe(true);
    const other = table();
    get(other, "V1").clan = "Ventrue";
    expect(ids(start(other)).some((o) => o.startsWith(`play:${DIARY}:`))).toBe(false);
  });

  it("puts the Diary in play as a +1 stealth action", () => {
    const s = table();
    const e = start(s);
    pick(e, `play:${DIARY}:`);
    walk(e, () => actionFrame(s) !== undefined);
    expect(stealthNow(s)).toBe(1);
    finish(e);
    expect(seatOf(s, "Alice").permanents.map((p) => p.card.id)).toEqual(["kd"]);
    expect(seatOf(s, "Alice").permanents[0]!.counters ?? 0).toBe(0);
  });

  it("or adds 1 counter to one in play (no add option without one)", () => {
    const none = start(table());
    expect(ids(none).filter((o) => o.startsWith(`play:${DIARY}:`))).toHaveLength(1);
    const s = table();
    seatOf(s, "Bob").permanents.push(diary(2, "bobs"));
    const e = start(s);
    pick(e, `play:${DIARY}:basic:V1:bobs:`);
    finish(e);
    expect(seatOf(s, "Bob").permanents[0]!.counters).toBe(3);
    expect(seatOf(s, "Alice").permanents).toEqual([]);
    expect(seatOf(s, "Alice").ashHeap?.map((c) => c.id)).toEqual(["kd"]);
  });

  it("gains a counter after a unique minion is burned, not after a non-unique one", () => {
    const s = table();
    seatOf(s, "Alice").permanents.push(diary(0));
    seatOf(s, "Bob").minions.push(makeMinion("N", "Bob", { nonUnique: true }));
    const e = new VtesEngine(s, testRegistry);
    e.burnMinion("N");
    expect(seatOf(s, "Alice").permanents[0]!.counters ?? 0).toBe(0);
    e.burnMinion("M");
    expect(seatOf(s, "Alice").permanents[0]!.counters).toBe(1);
  });

  it("at 7 counters Giovanni get superior Necromancy; at 6 they do not, and other clans never", () => {
    const s = table();
    get(s, "W").clan = "Giovanni";
    seatOf(s, "Alice").permanents.push(diary(6));
    const e = new VtesEngine(s, testRegistry);
    expect(disciplinesOf(get(s, "V1"))["nec"]).toBeUndefined();
    e.addCounters("diary", 1);
    expect(disciplinesOf(get(s, "V1"))["nec"]).toBe("superior");
    expect(disciplinesOf(get(s, "W"))["nec"]).toBe("superior");
    expect(disciplinesOf(get(s, "M"))["nec"]).toBeUndefined();
    e.removeCounters("diary", 1);
    expect(disciplinesOf(get(s, "V1"))["nec"]).toBeUndefined();
  });

  function loaded(counters = 7): GameState {
    const s = table();
    seatOf(s, "Alice").hand = [];
    seatOf(s, "Alice").permanents.push(diary(counters));
    seatOf(s, "Bob").ashHeap = [
      { id: "cv", name: "Lucy Markowitz (G4)", crypt: true, capacity: 4 },
      { id: "al", name: "Shambling Hordes", burnedAt: 1 },
      { id: "mc", name: "Conditioning" },
    ];
    return s;
  }

  it("raises a minion card from any ash heap (vampire or ally), not a library card, only at 7", () => {
    const acts = ids(start(loaded())).filter((o) => o.startsWith(`act:${DIARY}:`));
    expect(acts.sort()).toEqual([`act:${DIARY}:diary:wraith:V1:al`, `act:${DIARY}:diary:wraith:V1:cv`]);
    expect(ids(start(loaded(6))).filter((o) => o.startsWith(`act:${DIARY}:`))).toEqual([]);
    const other = loaded();
    get(other, "V1").clan = "Ventrue";
    expect(ids(start(other)).filter((o) => o.startsWith(`act:${DIARY}:`))).toEqual([]);
  });

  it("LSJ 20080426: the wraith (2 life, 0 strength, 1 bleed, +1 stealth) can act the turn it arrives", () => {
    const s = loaded();
    const e = start(s);
    pick(e, `act:${DIARY}:diary:wraith:V1:cv`);
    walk(e, () => actionFrame(s) !== undefined);
    expect(stealthNow(s)).toBe(1);
    finish(e);
    const w = get(s, "cv");
    expect(w).toMatchObject({ kind: "ally", controller: "Alice", owner: "Bob", blood: 2, strength: 0, bleedAmount: 1, cannotActThisTurn: false });
    expect(w.attached[0]!.statics.stealth).toBe(1);
    expect(seatOf(s, "Bob").ashHeap?.map((c) => c.id)).toEqual(["al", "mc"]);
    expect(ids(e)).toContain("bleed:cv");
  });

  it("PIB 20130128-2: a burned wraith goes back to its owner's ash heap as itself, not as burned from play", () => {
    for (const card of ["cv", "al"]) {
      const s = loaded();
      const e = start(s);
      pick(e, `act:${DIARY}:diary:wraith:V1:${card}`);
      finish(e);
      e.burnMinion(card);
      expect(find(s, card)).toBeUndefined();
      const back = seatOf(s, "Bob").ashHeap!.find((c) => c.id === card)!;
      expect(back.name).toBe(card === "cv" ? "Lucy Markowitz (G4)" : "Shambling Hordes");
      expect(back.burnedAt).toBeUndefined();
      expect(back.crypt === true).toBe(card === "cv");
      expect((seatOf(s, "Alice").ashHeap ?? []).some((c) => c.id === card)).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
describe("Enkidu, The Noah (200424)", () => {
  const NAME = "Enkidu, The Noah (G4)";
  function table(hand: CardInstance[] = []): GameState {
    const s = game();
    withAbility(get(s, "V1"), NAME);
    get(s, "V1").capacity = 11;
    get(s, "V1").blood = 8;
    seatOf(s, "Alice").minions.push(makeMinion("A2", "Alice", { blood: 5 }));
    seatOf(s, "Alice").hand = hand;
    return s;
  }

  it("can enter combat with any minion, his controller's too, as a Ⓓ action", () => {
    const o = ids(start(table()));
    const rush = o.filter((x) => x.startsWith(`act:${NAME}:`));
    expect(rush.some((x) => x.includes(":W"))).toBe(true);
    expect(rush.some((x) => x.includes(":A2"))).toBe(true);
    const plain = start(game());
    expect(ids(plain).some((x) => x.startsWith(`act:${NAME}:`))).toBe(false);
  });

  it("LSJ 20050315: cannot equip, but can equip a location equipment", () => {
    const hand = [{ id: "gun", name: ".44 Magnum" }, { id: "cat", name: "Catacombs" }];
    const o = ids(start(table(hand)));
    const by = (card: string, m: string) => o.some((x) => x.startsWith(`play:${card}:`) && x.includes(`:${m}:`));
    expect(by(".44 Magnum", "A2")).toBe(true);
    expect(by(".44 Magnum", "V1")).toBe(false);
    expect(by("Catacombs", "V1")).toBe(true);
  });

  it("LSJ 20010210: cannot strike to steal an equipment", () => {
    const offered = (enkidu: boolean) => {
      const s = game();
      if (enkidu) withAbility(get(s, "V1"), NAME);
      Object.assign(get(s, "V1"), { disciplines: { cel: "basic" }, blood: 5, capacity: 11 });
      get(s, "W").attached.push({ card: { id: "gun", name: ".44 Magnum" }, locked: false, usedThisPhase: false,
        statics: {}, tags: ["weapon", "equipment", "gun"] });
      seatOf(s, "Alice").hand = [{ id: "fh", name: "Fast Hands" }];
      const e = start(s);
      pick(e, "bleed:V1");
      walk(e, (o) => o === "block:W");
      e.choose("block:W");
      return walk(e, (o) => o.startsWith("play:Fast Hands:"));
    };
    expect(offered(false)).toBe(true);
    expect(offered(true)).toBe(false);
  });

  it("unlocks at the end of the turn after successfully employing a retainer", () => {
    const s = table([{ id: "tm", name: "Tasha Morgan" }]);
    const e = start(s);
    pick(e, "play:Tasha Morgan:basic:V1:");
    expect(get(s, "V1").unlocksAtEndOfTurn).toBeUndefined();
    finish(e);
    expect(get(s, "V1").attached.some((p) => p.card.id === "tm")).toBe(true);
    expect(get(s, "V1").unlocksAtEndOfTurn).toBe(true);
    // Another vampire employing gets no such promise.
    const c = table([{ id: "tm", name: "Tasha Morgan" }]);
    const ec = start(c);
    pick(ec, "play:Tasha Morgan:basic:A2:");
    finish(ec);
    expect(get(c, "A2").unlocksAtEndOfTurn).toBeUndefined();
    // Another kind of action does not count.
    const b = table();
    const eb = start(b);
    pick(eb, "bleed:V1");
    finish(eb);
    expect(get(b, "V1").unlocksAtEndOfTurn).toBeUndefined();
  });

  it("is Red List as he enters play", () => {
    const s = game();
    const card = makeMinion("E", "Alice", { capacity: 11, blood: 0 });
    withAbility(card, NAME);
    card.inUncontrolledRegion = true;
    seatOf(s, "Alice").uncontrolled = [{ card, counters: 11 }];
    Object.assign(s.frames[0]!, { phase: "influence", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true, transfers: 4 });
    const e = new VtesEngine(s, testRegistry);
    pick(e, "inf:out:E");
    expect(get(s, "E").redList).toBe(true);
    expect(get(s, "V1").redList).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
describe("Le Dinh Tho (200824)", () => {
  const NAME = "Le Dinh Tho (G2)";
  function table(): GameState {
    const s = game();
    withAbility(get(s, "V1"), NAME);
    seatOf(s, "Bob").hand = [{ id: "d1", name: "Deflection" }, { id: "d2", name: "Conditioning" }];
    seatOf(s, "Bob").library = Array.from({ length: 10 }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
    return s;
  }

  it("Ⓓ +1 stealth: look at a hand with cards, discard one, they draw back up", () => {
    const s = table();
    const e = start(s);
    const acts = ids(e).filter((o) => o.startsWith(`act:${NAME}:`));
    expect(acts).toEqual([`act:${NAME}:V1:granted:V1:lookHand:Bob`]);
    pick(e, `act:${NAME}:`);
    walk(e, () => actionFrame(s) !== undefined);
    expect(actionFrame(s)!.target).toBe("Bob");
    expect(stealthNow(s)).toBe(1);
    expect(walk(e, (o) => o.startsWith(`choice:${NAME}:`))).toBe(true);
    pick(e, `choice:${NAME}:V1:discardOne:d1`);
    finish(e);
    const bob = seatOf(s, "Bob");
    expect(bob.hand.map((c) => c.id)).not.toContain("d1");
    expect(bob.hand.length).toBe(handSizeOf(s, "Bob"));
    expect(bob.ashHeap?.map((c) => c.id)).toEqual(["d1"]);
  });

  it("PIB 20121031: only the hand as it stood is shown, never the replacement", () => {
    const s = table();
    const e = start(s);
    pick(e, `act:${NAME}:`);
    walk(e, (o) => o.startsWith(`choice:${NAME}:`));
    pick(e, `choice:${NAME}:V1:discardOne:d1`);
    const revealed = s.eventLog.flatMap((ev) => ev.type === "CardsRevealed" ? ev.cards : []);
    expect(revealed).toEqual(["d1", "d2"]);
  });

  it("gets -1 stealth when hunting, not otherwise", () => {
    const hunt = (withCard: boolean) => {
      const s = game();
      if (withCard) withAbility(get(s, "V1"), NAME);
      const e = start(s);
      pick(e, "hunt:V1");
      walk(e, () => actionFrame(s) !== undefined);
      return stealthNow(s);
    };
    expect(hunt(true)).toBe(hunt(false) - 1);
  });
});

// ---------------------------------------------------------------------------
describe("Tobias Smith (201375)", () => {
  const NAME = "Tobias Smith (G3)";
  it("gives another non-titled Sabbat vampire you control of capacity 6+ the title of bishop", () => {
    const s = game();
    withAbility(get(s, "V1"), NAME);
    Object.assign(get(s, "V1"), { sect: "sabbat", capacity: 7 });
    const mate = (id: string, over: Partial<MinionState>) =>
      seatOf(s, "Alice").minions.push(makeMinion(id, "Alice", { sect: "sabbat", capacity: 6, ...over }));
    mate("OK", {});
    mate("SMALL", { capacity: 5 });
    mate("TITLED", { title: "priscus" });
    mate("CAM", { sect: "camarilla" });
    Object.assign(get(s, "W"), { sect: "sabbat", capacity: 8 });
    const e = start(s);
    expect(ids(e).filter((o) => o.startsWith(`act:${NAME}:`))).toEqual([`act:${NAME}:V1:granted:V1:title:OK`]);
    pick(e, `act:${NAME}:`);
    expect(get(s, "OK").title).toBeNull();
    finish(e);
    expect(get(s, "OK").title).toBe("bishop");
  });
});

// ---------------------------------------------------------------------------
describe("Lucy Markowitz (200878)", () => {
  it("prints only her sect: no ability rides on her", () => {
    expect(testRegistry["Lucy Markowitz (G4)"]!.cryptEntry!()).toEqual({ statics: {}, tags: [] });
  });
});

// ---------------------------------------------------------------------------
describe("Protected Resources (101500)", () => {
  it("LSJ 20030211: limits the pool burned, does not alter the bleed amount", () => {
    const s = game();
    get(s, "V1").bleedAmount = 4;
    seatOf(s, "Bob").permanents.push({ card: { id: "pr", name: "Protected Resources" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: testRegistry["Protected Resources"]!.permanentStatics!, tags: [] });
    const e = start(s);
    pick(e, "bleed:V1");
    walk(e, () => actionFrame(s) !== undefined);
    expect(currentBleed(s, actionFrame(s)!)).toBe(4);
    finish(e);
    expect(seatOf(s, "Bob").pool).toBe(8);
    const spent = s.eventLog.flatMap((ev) => ev.type === "PoolBurned" ? [ev.amount] : []);
    expect(spent).toEqual([2]);
  });
});

// ---------------------------------------------------------------------------
describe("Power of One (101429)", () => {
  const NAME = "Power of One";
  function table(disciplines: MinionState["disciplines"]): GameState {
    const s = game();
    Object.assign(get(s, "V1"), { sect: "anarch", disciplines, blood: 5 });
    seatOf(s, "Alice").hand = [{ id: "po", name: NAME }, { id: "c1", name: "Conditioning" }];
    return s;
  }
  const offered = (e: VtesEngine, mode: string) => ids(e).some((o) => o.startsWith(`play:${NAME}:basic:V1:${mode}`));

  it("RTR 19941109: [pre] only during a bleed action", () => {
    const bleed = start(table({ pre: "basic" }));
    pick(bleed, "bleed:V1");
    expect(walk(bleed, (o) => o.startsWith(`play:${NAME}:`))).toBe(true);
    const hunt = start(table({ pre: "basic" }));
    pick(hunt, "hunt:V1");
    expect(walk(hunt, (o) => o.startsWith(`play:${NAME}:`))).toBe(false);
  });

  it("LSJ 20100218: [pot] stacks with a limited modifier played before or after it", () => {
    for (const first of [NAME, "Conditioning"]) {
      const s = table({ pot: "basic", dom: "basic" });
      const e = start(s);
      pick(e, "bleed:V1");
      const second = first === NAME ? "Conditioning" : NAME;
      walk(e, (o) => o.startsWith(`play:${first}:`));
      pick(e, `play:${first}:`);
      expect(walk(e, (o) => o.startsWith(`play:${second}:`))).toBe(true);
      pick(e, `play:${second}:`);
      finish(e);
      // 1 base + 1 ([pot], not limited) + 2 (Conditioning, limited).
      expect(seatOf(s, "Bob").pool).toBe(10 - 4);
    }
  });

  it("[obt] only if blocked: the blocker burns 2, and it is not offered unblocked", () => {
    const s = table({ obt: "basic" });
    const e = start(s);
    pick(e, "bleed:V1");
    expect(walk(e, (o) => o.startsWith(`play:${NAME}:`))).toBe(false);
    const b = table({ obt: "basic" });
    const eb = start(b);
    pick(eb, "bleed:V1");
    walk(eb, (o) => o === "block:W");
    eb.choose("block:W");
    expect(walk(eb, (o) => o.startsWith(`play:${NAME}:`))).toBe(true);
    expect(offered(eb, "")).toBe(true);
    pick(eb, `play:${NAME}:`);
    walk(eb, () => get(b, "W").blood !== 3);
    expect(get(b, "W").blood).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe("Poacher's Hunting Ground (101404)", () => {
  const ground = (id: string, name: string, extra: string[] = []): PermanentInPlay => ({
    card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location", "huntingGround", ...extra],
  });
  function table(tweak: (s: GameState) => void = () => {}): VtesEngine {
    const s = game();
    Object.assign(get(s, "V1"), { sect: "anarch", capacity: 6, blood: 2 });
    seatOf(s, "Alice").permanents.push(ground("ph", "Poacher's Hunting Ground", ["derivative"]),
      ground("ph2", "Poacher's Hunting Ground", ["derivative"]));
    seatOf(s, "Bob").permanents.push(ground("bg", "Academic Hunting Ground"), ground("cg", "Asylum Hunting Ground"));
    tweak(s);
    Object.assign(s.frames[0]!, { phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false });
    return new VtesEngine(s, testRegistry);
  }
  const offers = (e: VtesEngine) => ids(e).filter((o) => o.startsWith("ability:Poacher's"));

  it("a vampire gains blood from only one hunting ground card each turn", () => {
    const e = table();
    walk(e, (o) => o.startsWith("ability:Poacher's"));
    expect(offers(e)).toContain("ability:Poacher's Hunting Ground:ph2:V1");
    pick(e, "ability:Poacher's Hunting Ground:ph:V1");
    expect(offers(e).some((o) => o.endsWith(":V1"))).toBe(false);
  });

  it("ready anarchs only, and only in the unlock phase", () => {
    const torpid = table((s) => { get(s, "V1").inTorpor = true; });
    expect(walk(torpid, (o) => o.startsWith("ability:Poacher's"))).toBe(false);
    const s = game();
    Object.assign(get(s, "V1"), { sect: "anarch" });
    seatOf(s, "Alice").permanents.push(ground("ph", "Poacher's Hunting Ground", ["derivative"]));
    seatOf(s, "Bob").permanents.push(ground("bg", "Academic Hunting Ground"));
    expect(offers(start(s))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("Shambling Hordes (101751)", () => {
  const NAME = "Shambling Hordes";
  function recruit(): { s: GameState; e: VtesEngine } {
    const s = game();
    Object.assign(get(s, "V1"), { disciplines: { nec: "basic" }, blood: 5, capacity: 8 });
    seatOf(s, "Alice").hand = [{ id: "sh", name: NAME }];
    seatOf(s, "Alice").ashHeap = [{ id: "old", name: "Lucy Markowitz (G4)", crypt: true, capacity: 4 }];
    const e = start(s);
    pick(e, `play:${NAME}:`);
    walk(e, (o) => o.startsWith(`choice:${NAME}:`));
    return { s, e };
  }

  it("LSJ 20030701-2: the controller may remove nothing and burn the Hordes", () => {
    const kept = recruit();
    pick(kept.e, `choice:${NAME}:sh:ashCost:old`);
    expect(find(kept.s, "sh")).toBeDefined();
    expect(seatOf(kept.s, "Alice").ashHeap?.some((c) => c.id === "old")).toBe(false);
    const burnt = recruit();
    pick(burnt.e, `choice:${NAME}:sh:ashCost:none`);
    expect(find(burnt.s, "sh")).toBeUndefined();
    expect(seatOf(burnt.s, "Alice").ashHeap?.some((c) => c.id === "old")).toBe(true);
  });

  it("LSJ 20030307: strike damage is set at strike resolution, before a steal-life strike takes life", () => {
    const s = game();
    const st = testRegistry[NAME]!.allyEntry!("basic");
    const h = makeAlly("sh", "Alice", st.life, { name: NAME, strength: st.strength, bleedAmount: st.bleed });
    h.attached.push({ card: { id: "sh", name: NAME }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: st.statics, tags: st.tags });
    seatOf(s, "Alice").minions.push(h);
    Object.assign(get(s, "W"), { disciplines: { tha: "superior" }, blood: 4, capacity: 8 });
    seatOf(s, "Bob").hand = [{ id: "tv", name: "Theft of Vitae" }];
    const e = start(s);
    pick(e, "bleed:sh");
    walk(e, (o) => o === "block:W");
    e.choose("block:W");
    expect(walk(e, (o) => o.startsWith("play:Theft of Vitae:"))).toBe(true);
    pick(e, "play:Theft of Vitae:superior:W:");
    finish(e);
    // The Hordes had 3 life when resolution began: 3 damage lands on W even
    // though the theft removed 2 of it in the same resolution.
    const damage = s.eventLog.flatMap((ev) => ev.type === "DamageInflicted" && ev.minion === "W" ? [ev.amount] : []);
    expect(damage).toEqual([3]);
  });
});

// ---------------------------------------------------------------------------
describe("Conrad Adoula (200288)", () => {
  it("PIB 20150924-2: a reaction/modifier card played as a reaction pays the tax", () => {
    const s = game();
    withAbility(get(s, "V1"), "Conrad Adoula (G4)");
    get(s, "V1").capacity = 7;
    const scalpel = testRegistry["Scalpel Tongue"]!;
    const types = scalpel.costTypes!("basic", undefined);
    expect(types).toContain("reaction");
    const frame = { acting: "V1", step: "A", playCostMods: [] } as unknown as ActionFrame;
    const cost = (who: string, t: typeof types) =>
      playCostFor(s, { name: "Scalpel Tongue", bloodCost: 1, poolCost: 0, types: t, requires: [] }, get(s, who), frame, null).blood;
    expect(cost("W", types)).toBe(2);
    // Conrad himself (playing it as a modifier) pays no more.
    expect(cost("V1", types)).toBe(1);
    expect(cost("W", ["combat"])).toBe(1);
  });
});
