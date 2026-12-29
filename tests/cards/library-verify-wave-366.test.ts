/**
 * Brother in Arms (100256) — an action whose card becomes a vampire
 * (docs/created-vampire-design.md). Printed: "+1 stealth action. Requires a
 * ready, non-sterile Salubri antitribu with capacity above 2. Put this card in
 * play; it becomes a 2-capacity, non-unique Salubri antitribu of the same sect
 * as the acting Salubri antitribu with basic Valeren. Move 1 blood from the
 * acting vampire to this vampire. This vampire cannot act this turn. During
 * your unlock phase, if you control more ready Brothers in Arms than ready
 * unique Salubri antitribu, burn the excess ready Brothers in Arms."
 *
 * Rulings (group G00054): LSJ 20020115 not a vampire in the ash heap (an
 * action card, not a crypt card); RTR 19990712 stays a vampire in the
 * uncontrolled region (not modelled by any card in the pool: not applicable);
 * LSJ 20041201-2 burned instead of put into the crypt.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const alice = (s: GameState) => s.seats.find((x) => x.id === "Alice")!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, prefix: string, limit = 40): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function make(over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, {
    clan: "Salubri antitribu", sect: "sabbat", capacity: 5, blood: 5, ...over,
  });
  alice(state).hand.push({ id: "bia", name: "Brother in Arms" });
  alice(state).library = [{ id: "f1", name: "Conditioning" }, { id: "f2", name: "Celerity" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function play(engine: VtesEngine, state: GameState): void {
  expect(walkTo(engine, "play:Brother in Arms")).toBe(true);
  runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Brother in Arms"))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp) break;
    if (dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

describe("Brother in Arms (100256)", () => {
  it("requires a Salubri antitribu (positive and negative)", () => {
    expect(walkTo(make().engine, "play:Brother in Arms", 6)).toBe(true);
    expect(walkTo(make({ clan: "Brujah" }).engine, "play:Brother in Arms", 6)).toBe(false);
  });

  it("requires capacity above 2", () => {
    expect(walkTo(make({ capacity: 3 }).engine, "play:Brother in Arms", 6)).toBe(true);
    expect(walkTo(make({ capacity: 2 }).engine, "play:Brother in Arms", 6)).toBe(false);
  });

  it("a sterile vampire cannot play it", () => {
    expect(walkTo(make({ sterile: true }).engine, "play:Brother in Arms", 6)).toBe(false);
  });

  it("becomes a 2-capacity non-unique Salubri antitribu of the actor's sect with basic Valeren", () => {
    const { state, engine } = make({ sect: "camarilla" });
    play(engine, state);
    const b = find(state, "bia")!;
    expect(b.kind).toBe("vampire");
    expect(b.capacity).toBe(2);
    expect(b.nonUnique).toBe(true);
    expect(b.clan).toBe("Salubri antitribu");
    expect(b.sect).toBe("camarilla");
    expect(b.disciplines).toEqual({ val: "basic" });
    // Positive control for "same sect as the acting vampire".
    const c = make({ sect: "sabbat" });
    play(c.engine, c.state);
    expect(find(c.state, "bia")!.sect).toBe("sabbat");
  });

  it("moves exactly 1 blood to it (not 'up to') and it cannot act this turn", () => {
    const { state, engine } = make();
    play(engine, state);
    // The choice is forced: one option only.
    const dp = engine.decision()!;
    if (dp.window === "choice") {
      expect(dp.options.length).toBe(1);
      engine.choose(dp.options[0]!.id);
    }
    expect(find(state, "bia")!.blood).toBe(1);
    expect(find(state, "V1")!.blood).toBe(4);
    expect(find(state, "bia")!.cannotActThisTurn).toBe(true);
    // Its blood is 1: it is NOT forced to hunt and has no actions offered.
    expect(ids(engine).some((o) => o.includes(":bia"))).toBe(false);
  });

  it("LSJ 20041201-2 / LSJ 20020115: burned, its card is an ACTION card in the ash heap, not a vampire", () => {
    const { state, engine } = make();
    play(engine, state);
    const dp = engine.decision();
    if (dp?.window === "choice") engine.choose(dp.options[0]!.id);
    (engine as unknown as { burnMinion(id: string): void }).burnMinion("bia");
    expect(find(state, "bia")).toBeUndefined();
    expect(alice(state).crypt?.some((c) => c.id === "bia") ?? false).toBe(false);
    const entry = alice(state).ashHeap?.find((c) => c.id === "bia");
    expect(entry?.crypt).not.toBe(true);
  });
});

describe("Brother in Arms — unlock-phase burn of the excess", () => {
  function brother(state: GameState, id: string, over: Partial<MinionState> = {}) {
    alice(state).minions.push({
      ...find(state, "V1")!, id, name: "Brother in Arms", clan: "Salubri antitribu", sect: "sabbat",
      capacity: 2, blood: 1, nonUnique: true, actionCard: true, locked: false, inTorpor: false,
      disciplines: { val: "basic" },
      attached: [{ card: { id, name: "Brother in Arms" }, locked: false, usedThisPhase: false, statics: {}, tags: ["vampire"] }],
      ...over,
    });
  }
  function toUnlock(state: GameState): VtesEngine {
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    return new VtesEngine(state, testRegistry);
  }
  const brothers = (s: GameState) => alice(s).minions.filter((m) => m.name === "Brother in Arms");

  it("two ready Brothers and no unique Salubri antitribu: one burns, chosen by the player", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Brujah";
    brother(state, "b1");
    brother(state, "b2");
    const engine = toUnlock(state);
    const dp = engine.decision()!;
    expect(dp.window).toBe("choice");
    expect(dp.options.length).toBe(2);
    engine.choose(dp.options.find((o) => o.id.endsWith(":b2"))!.id);
    expect(brothers(state).map((m) => m.id).length).toBeLessThanOrEqual(1);
    expect(brothers(state).some((m) => m.id === "b2")).toBe(false);
  });

  it("with one ready unique Salubri antitribu, one Brother may stay (positive control)", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Salubri antitribu";
    brother(state, "b1");
    toUnlock(state).decision();
    expect(brothers(state).length).toBe(1);
  });

  it("with one unique Salubri antitribu and two Brothers, exactly one burns", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Salubri antitribu";
    brother(state, "b1");
    brother(state, "b2");
    const engine = toUnlock(state);
    const dp = engine.decision()!;
    expect(dp.window).toBe("choice");
    engine.choose(dp.options[0]!.id);
    expect(brothers(state).length).toBe(1);
  });

  it("only READY Brothers count: a Brother in torpor is neither counted nor burned", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Brujah";
    brother(state, "b1");
    brother(state, "b2", { inTorpor: true });
    const dp = toUnlock(state).decision()!;
    // One READY Brother and no unique: that one is the excess; the torpid one is not offered.
    expect(dp.window).toBe("choice");
    expect(dp.options.map((o) => o.id.split(":").pop())).toEqual(["b1"]);
    expect(brothers(state).length).toBe(2);
  });

  it("a rival's unlock phase burns nothing of mine", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Brujah";
    brother(state, "b1");
    brother(state, "b2");
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Bob";
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const dp = new VtesEngine(state, testRegistry).decision()!;
    expect(dp.window).not.toBe("choice");
    expect(brothers(state).length).toBe(2);
  });

  it("a non-unique Salubri antitribu that is not a Brother does not count as a unique one", () => {
    const state = threeSeatGame();
    find(state, "V1")!.clan = "Salubri antitribu";
    find(state, "V1")!.nonUnique = true;
    brother(state, "b1");
    const dp = toUnlock(state).decision()!;
    expect(dp.window).toBe("choice");
  });
});

// ---------------------------------------------------------------------------
// Call the Great Beast (100280)
// Rulings: LSJ 20060815 / LSJ 20011212 (the 11th counter is an action to put a
// vampire into play: a sterile vampire cannot do it); LSJ 20101130 (no play at
// 11+ capacity while you control a Call the Great Beast vampire); G00054 as
// above. ANK 20180723 (Mata Hari 8891.200955 / Vidal Jarbeaux 9015.201446):
// "capacity above 10 → burns and it is put into play; less → counters equal to
// capacity but she cannot add counters later" — the second half is exercised
// below with a non-Baali holder; the clan-impersonation that lets them PLAY the
// card is a separate unbuilt mechanic (hard-cases.md), so those two ids stay open.
describe("Call the Great Beast (100280)", () => {
  const CT = "Call the Great Beast";
  function makeC(over: Partial<MinionState> = {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { clan: "Baali", sect: "sabbat", capacity: 6, blood: 5, ...over });
    alice(state).hand.push({ id: "ctgb", name: CT });
    alice(state).library = [{ id: "f1", name: "Conditioning" }, { id: "f2", name: "Celerity" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function playC(engine: VtesEngine, state: GameState): void {
    expect(walkTo(engine, `play:${CT}`)).toBe(true);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith(`play:${CT}`))!]]);
    for (let i = 0; i < 30; i++) {
      if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "choice") break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
  }
  function pickThree(engine: VtesEngine, codes: string[]): void {
    for (const code of codes) {
      const dp = engine.decision()!;
      expect(dp.window).toBe("choice");
      engine.choose(dp.options.find((o) => o.id.endsWith(`:ctgbDiscipline:${code}`))!.id);
    }
  }
  function beastEntry(state: GameState, holder: string, counters: number) {
    find(state, holder)!.attached.push({
      card: { id: "ctgb", name: CT }, locked: false, usedThisPhase: false, statics: {}, tags: ["ritual"], counters,
    });
  }
  const entryOf = (s: GameState, id: string) =>
    s.seats.flatMap((x) => x.minions).flatMap((m) => m.attached).find((p) => p.card.id === id);
  function ritual(engine: VtesEngine, state: GameState): void {
    runTrace(engine, [["Alice", `act:${CT}:ctgb:ritual`]]);
    for (let i = 0; i < 30; i++) {
      if (!state.frames.some((f) => f.kind === "action")) break;
      const dp = engine.decision();
      if (!dp || dp.window === "choice") break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
  }

  it("requires a Baali; capacity 6 puts the card on the Baali with 6 ritual counters", () => {
    expect(walkTo(makeC({ clan: "Brujah" }).engine, `play:${CT}`, 6)).toBe(false);
    const { state, engine } = makeC();
    playC(engine, state);
    expect(find(state, "V1")).toBeDefined();
    expect(find(state, "ctgb")).toBeUndefined();
    expect(entryOf(state, "ctgb")?.counters).toBe(6);
    expect(alice(state).ashHeap?.some((c) => c.id === "ctgb") ?? false).toBe(false);
  });

  it("capacity above 10: the Baali burns and the card becomes the 9-capacity vampire", () => {
    const { state, engine } = makeC({ capacity: 11 });
    playC(engine, state);
    expect(find(state, "V1")).toBeUndefined();
    const b = find(state, "ctgb")!;
    expect(b.kind).toBe("vampire");
    expect(b.capacity).toBe(9);
    expect(b.blood).toBe(9);
    expect(b.strength).toBe(4);
    expect(b.bleedAmount).toBe(3);
    expect(b.clan).toBeNull();
    expect(b.sect).toBe("independent");
    expect(b.nonUnique).toBe(false);
    expect(b.controller).toBe("Alice");
    // "choose three Disciplines" at the superior level
    pickThree(engine, ["obf", "pot", "cel"]);
    const b2 = find(state, "ctgb")!;
    expect(b2.disciplines).toEqual({ obf: "superior", pot: "superior", cel: "superior" });
    // a discipline already chosen is not offered again (three DIFFERENT ones)
    const { state: s2, engine: e2 } = makeC({ capacity: 11 });
    playC(e2, s2);
    e2.choose(e2.decision()!.options.find((o) => o.id.endsWith(":ctgbDiscipline:obf"))!.id);
    expect(e2.decision()!.options.some((o) => o.id.endsWith(":ctgbDiscipline:obf"))).toBe(false);
  });

  it("capacity 11 only from an attached card (10 + Abombwe-like bonus): still the vampire, not a card on the burned Baali (pilot 2026-12-29)", () => {
    const { state, engine } = makeC({ capacity: 10 });
    find(state, "V1")!.attached.push({ card: { id: "cap", name: "Abombwe" }, locked: false, usedThisPhase: false, statics: { capacityBonus: 1 }, tags: [] });
    playC(engine, state);
    expect(find(state, "V1")).toBeUndefined();
    expect(find(state, "ctgb")?.kind).toBe("vampire");
    // Negative control: a plain 10 puts the card on the Baali with 10 counters, and nothing burns.
    const plain = makeC({ capacity: 10 });
    playC(plain.engine, plain.state);
    expect(find(plain.state, "V1")).toBeDefined();
    expect(entryOf(plain.state, "ctgb")?.counters).toBe(10);
  });
  it("the vampire is infernal and may enter combat with a minion as a Ⓓ action", () => {
    const { state, engine } = makeC({ capacity: 11 });
    playC(engine, state);
    pickThree(engine, ["obf", "pot", "cel"]);
    const b = find(state, "ctgb")!;
    expect(b.attached.some((p) => p.statics.infernal)).toBe(true);
    expect(b.attached.some((p) => p.statics.grantsPrevent)).toBe(true);
    // Unlocked and able to act this turn? A rush is a Ⓓ action offered only on its owner's turn.
    const rush = ids(engine).filter((o) => o.startsWith(`act:${CT}:ctgb:`));
    expect(rush.length).toBeGreaterThan(0);
    expect(rush.every((o) => !o.endsWith(":ritual"))).toBe(true);
  });

  it("LSJ 20060815 / 20101130: at 11+ capacity a sterile vampire or a second Beast owner cannot play it", () => {
    expect(walkTo(makeC({ capacity: 11 }).engine, `play:${CT}`, 6)).toBe(true);
    expect(walkTo(makeC({ capacity: 11, sterile: true }).engine, `play:${CT}`, 6)).toBe(false);
    // Sterile is only a bar when a vampire would be created: capacity 6 is fine.
    expect(walkTo(makeC({ sterile: true }).engine, `play:${CT}`, 6)).toBe(true);
    const c = makeC({ capacity: 11 });
    c.state.seats[0]!.minions.push({ ...find(c.state, "V1")!, id: "old", name: CT, clan: null, capacity: 9, nonUnique: false });
    const e = new VtesEngine(c.state, testRegistry);
    expect(walkTo(e, `play:${CT}`, 6)).toBe(false);
  });

  it("ritual: the Baali adds ONE counter as an action (not the 11th: no vampire yet)", () => {
    const { state, engine } = makeC();
    beastEntry(state, "V1", 5);
    ritual(engine, state);
    expect(entryOf(state, "ctgb")?.counters).toBe(6);
    expect(find(state, "V1")).toBeDefined();
    expect(find(state, "ctgb")).toBeUndefined();
    expect(find(state, "V1")!.locked).toBe(true);
  });

  it("ritual 11th counter: the card moves to the ready region as a vampire, the Baali burns", () => {
    const { state, engine } = makeC();
    beastEntry(state, "V1", 10);
    ritual(engine, state);
    expect(find(state, "V1")).toBeUndefined();
    const b = find(state, "ctgb")!;
    expect(b.kind).toBe("vampire");
    expect(b.capacity).toBe(9);
    expect(b.locked).toBe(false);
    // The card is DETACHED, never burned: no PermanentBurned / CardToAshHeap for it.
    expect(state.eventLog.some((e) => (e.type === "PermanentBurned" || e.type === "CardToAshHeap") && e.cardId === "ctgb")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "PermanentDetached" && e.cardId === "ctgb")).toBe(true);
    expect(state.seats.flatMap((x) => x.minions).flatMap((m) => m.attached).filter((p) => p.card.id === "ctgb").length).toBe(1);
    expect(alice(state).ashHeap?.some((c) => c.id === "ctgb") ?? false).toBe(false);
    pickThree(engine, ["dom", "pre", "for"]);
    expect(find(state, "ctgb")!.disciplines).toEqual({ dom: "superior", pre: "superior", for: "superior" });
  });

  it("prevent 1 damage each combat belongs to the VAMPIRE (grantsPrevent), never to the Baali holding the counters", () => {
    const a = makeC();
    beastEntry(a.state, "V1", 5);
    expect(entryOf(a.state, "ctgb")!.statics.grantsPrevent).toBeUndefined();
    const b = makeC({ capacity: 11 });
    playC(b.engine, b.state);
    expect(entryOf(b.state, "ctgb")!.statics.grantsPrevent).toBe(true);
  });

  it("ritual is offered only to a Baali, and the 11th is barred to a sterile one", () => {
    const a = makeC();
    beastEntry(a.state, "V1", 5);
    expect(walkTo(a.engine, `act:${CT}:ctgb:ritual`, 4)).toBe(true);
    const b = makeC({ clan: "Ravnos" });
    beastEntry(b.state, "V1", 5);
    expect(walkTo(b.engine, `act:${CT}:ctgb:ritual`, 4)).toBe(false);
    const c = makeC({ sterile: true });
    beastEntry(c.state, "V1", 5);
    expect(walkTo(c.engine, `act:${CT}:ctgb:ritual`, 4)).toBe(true);
    const d = makeC({ sterile: true });
    beastEntry(d.state, "V1", 10);
    expect(walkTo(d.engine, `act:${CT}:ctgb:ritual`, 4)).toBe(false);
  });

  it("LSJ 20041201-2 / LSJ 20020115: a burned Beast vampire files its ACTION card in the ash heap, not the crypt", () => {
    const { state, engine } = makeC({ capacity: 11 });
    playC(engine, state);
    pickThree(engine, ["obf", "pot", "cel"]);
    (engine as unknown as { burnMinion(id: string): void }).burnMinion("ctgb");
    expect(find(state, "ctgb")).toBeUndefined();
    expect(alice(state).crypt?.some((c) => c.id === "ctgb") ?? false).toBe(false);
    expect(alice(state).ashHeap?.find((c) => c.id === "ctgb")?.crypt).not.toBe(true);
  });

  it("LSJ 20101130 (ritual): a second Beast cannot be made while one is controlled", () => {
    const { state, engine } = makeC();
    beastEntry(state, "V1", 10);
    state.seats[0]!.minions.push({ ...find(state, "V1")!, id: "old", name: CT, clan: null, capacity: 9, nonUnique: false, attached: [] });
    expect(walkTo(engine, `act:${CT}:ctgb:ritual`, 4)).toBe(false);
  });
});

describe("Call the Great Beast — the vampire's own prevention (combat)", () => {
  function fight(grants: boolean) {
    const state = threeSeatGame();
    const m = state.seats.find((s) => s.id === "Bob")!.minions.find((x) => x.id === "M")!;
    m.blood = 5; m.strength = 0; m.locked = false;
    m.attached.push({
      card: { id: "bx", name: "Call the Great Beast" }, locked: false, usedThisPhase: false,
      statics: grants ? { infernal: true, grantsPrevent: true } : {}, tags: ["ritual"], ...(grants ? {} : { counters: 5 }),
    });
    Object.assign(find(state, "V1")!, { strength: 3, blood: 5 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    for (let i = 0; i < 60; i++) {
      const cf = state.frames.find((f) => f.kind === "combat");
      if (cf?.kind === "combat" && cf.step === "damageResolution" && cf.pendingDamage[0]?.minion === "M") break;
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options[0]!).id);
    }
    return { state, engine };
  }
  const OPT = "ability:Call the Great Beast:bx:preventSelf";
  it("the vampire may prevent 1 damage, once each combat", () => {
    const { state, engine } = fight(true);
    expect(engine.decision()!.options.some((o) => o.id === OPT)).toBe(true);
    const before = (state.frames.find((f) => f.kind === "combat") as { pendingDamage: Array<{ amount: number }> }).pendingDamage[0]!.amount;
    engine.choose(OPT);
    const after = (state.frames.find((f) => f.kind === "combat") as { pendingDamage: Array<{ amount: number }> }).pendingDamage[0]!.amount;
    expect(after).toBe(before - 1);
    expect(engine.decision()!.options.some((o) => o.id === OPT)).toBe(false);
  });
  it("the Baali merely holding the counter card has no such prevention", () => {
    const { engine } = fight(false);
    expect(engine.decision()!.options.some((o) => o.id === OPT)).toBe(false);
  });
});
