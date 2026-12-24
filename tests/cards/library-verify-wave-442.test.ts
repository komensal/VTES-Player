/**
 * Wave 442 — Descent into Darkness (100528). "+1 stealth action. [obt] Put this
 * card on this vampire, then put this vampire and any other cards and counters
 * on them out of play (breaking any temporary control effects; this card
 * remains in play). During your influence phase, this vampire can gain 2 blood
 * and you can choose to burn this card to return the vampire to play (in the
 * same region as they were before), locked. [OBT] As above, but the vampire is
 * unlocked as they return to play."
 * Rulings: LSJ 20040526, LSJ 20040616, LSJ 20060124, LSJ 20060908, RTR 20000501,
 * TOM 19960211, LSJ 20010809-2, LSJ 20010809-3, LSJ 20080816.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const D = "Descent into Darkness";
const minionOf = (s: GameState, id: string): MinionState | undefined => s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
const card = (s: GameState): PermanentInPlay | undefined => s.seats.flatMap((x) => x.permanents).find((p) => p.card.id === "d1");
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const lastActionId = (s: GameState): string => {
  const ev = [...s.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (!ev || ev.type !== "ActionAnnounced") throw new Error("no action announced");
  return ev.actionId;
};
function settle(engine: VtesEngine, s: GameState): void {
  for (let i = 0; i < 80 && s.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const d = engine.decision()!;
    runTrace(engine, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
  }
}
function board(level: "basic" | "superior" = "superior") {
  const s = threeSeatGame();
  Object.assign(minionOf(s, "V1")!, { disciplines: { obt: level }, blood: 5, capacity: 7, clan: "Malkavian", sect: "camarilla" });
  s.seats[0]!.hand = [{ id: "d1", name: D }];
  return s;
}
const playOpt = (mode: string) => `play:${D}:${mode}:V1:d1`;
function played(s: GameState, mode: "basic" | "superior" = "superior"): VtesEngine {
  const e = new VtesEngine(s, testRegistry);
  runTrace(e, [["Alice", playOpt(mode)]]);
  settle(e, s);
  return e;
}
/** Alice ends her minion phase; her influence phase opens with the card's questions. */
function toInfluence(e: VtesEngine, s: GameState): void {
  runTrace(e, [["Alice", "end"]]);
  const tf = s.frames.find((f) => f.kind === "turn");
  expect(tf?.kind === "turn" && tf.phase).toBe("influence");
}
const choiceIds = (e: VtesEngine, key: string) => ids(e).filter((x) => x.startsWith(`choice:${D}:d1:${key}:`));

describe("Descent into Darkness (100528) — playing it", () => {
  it("needs [obt]: offered to a vampire with it, not to one without (positive control above)", () => {
    const s = board();
    expect(ids(new VtesEngine(s, testRegistry))).toContain(playOpt("superior"));
    const s2 = board();
    Object.assign(minionOf(s2, "V1")!, { disciplines: { dom: "basic" } });
    expect(ids(new VtesEngine(s2, testRegistry)).some((x) => x.startsWith(`play:${D}:`))).toBe(false);
  });
  it("[obt] only: the superior version needs [OBT]", () => {
    const s = board("basic");
    const o = ids(new VtesEngine(s, testRegistry));
    expect(o).toContain(playOpt("basic"));
    expect(o).not.toContain(playOpt("superior"));
  });
  it("it is a +1 stealth action", () => {
    const s = board();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", playOpt("superior")]]);
    for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "action"); i++) runTrace(e, [[e.decision()!.seat, "pass"]]);
    expect(currentStealth(s, lastActionId(s))).toBe(1);
  });
  it("costs 1 blood, paid by the acting vampire", () => {
    const s = board();
    played(s);
    expect(card(s)!.descended!.minion.blood).toBe(4);
  });
  it("on success the vampire is OUT OF PLAY, held on the card, which stays in play (not in the ash heap)", () => {
    const s = board();
    played(s);
    expect(minionOf(s, "V1")).toBeUndefined();
    const c = card(s)!;
    expect(c).toBeTruthy();
    expect(c.descended!.minion.id).toBe("V1");
    expect(s.seats[0]!.permanents).toContain(c);
    expect((s.seats[0]!.ashHeap ?? []).some((x) => x.id === "d1")).toBe(false);
    expect(c.controller).toBe("Alice");
  });
  it("negative: a blocked action does nothing — the vampire stays in play and the card goes to the ash heap", () => {
    const s = board();
    minionOf(s, "M")!.attached.push({ card: { id: "ic1", name: "Eyes of Argus" }, controller: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] } as PermanentInPlay);
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", playOpt("superior")]]);
    for (let i = 0; i < 30 && !ids(e).includes("block:M"); i++) runTrace(e, [[e.decision()!.seat, "pass"]]);
    runTrace(e, [["Bob", "block:M"]]);
    settle(e, s);
    expect(minionOf(s, "V1")).toBeTruthy();
    expect(card(s)).toBeUndefined();
  });
  it("TOM 19960211 / LSJ 20010809-2 / LSJ 20010809-3: the vampire's other cards and counters go out with it and resume on return", () => {
    const s = board();
    const v = minionOf(s, "V1")!;
    v.attached.push({ card: { id: "eq1", name: "Rack" }, controller: "Alice", locked: true, usedThisPhase: false, statics: {}, tags: [], counters: 2 } as PermanentInPlay);
    const e = played(s);
    const held = card(s)!.descended!.minion;
    expect(held.attached.map((p) => p.card.id)).toEqual(["eq1"]);
    expect(s.seats.flatMap((x) => x.permanents).some((p) => p.card.id === "eq1")).toBe(false);
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    const back = minionOf(s, "V1")!.attached.find((p) => p.card.id === "eq1");
    expect(back).toBeTruthy();
    expect(back!.counters).toBe(2);
    expect(back!.locked).toBe(false);
  });
});

describe("Descent into Darkness (100528) — permanent controller and temporary control", () => {
  it("LSJ 20040526 / RTR 20000501: a vampire on loan goes to its PERMANENT controller with the card, the loan broken", () => {
    const s = board();
    // Alice's V1 is on loan to Bob, who plays the card in his own minion phase.
    const alice = s.seats[0]!;
    const bob = s.seats[1]!;
    const v = minionOf(s, "V1")!;
    alice.minions = alice.minions.filter((m) => m.id !== "V1");
    Object.assign(v, { controller: "Bob", controlRevertsTo: "Alice", owner: "Alice" });
    bob.minions.push(v);
    alice.hand = [];
    bob.hand = [{ id: "d1", name: D }];
    Object.assign(s.frames[0]!, { seat: "Bob" });
    const e = new VtesEngine(s, testRegistry);
    const opt = ids(e).find((x) => x.startsWith(`play:${D}:superior:V1:`));
    expect(opt, ids(e).join(" | ")).toBeTruthy();
    runTrace(e, [["Bob", opt!]]);
    settle(e, s);
    expect(minionOf(s, "V1")).toBeUndefined();
    const c = card(s)!;
    expect(alice.permanents).toContain(c);
    expect(bob.permanents).not.toContain(c);
    expect(c.controller).toBe("Alice");
    expect(c.descended!.minion.controller).toBe("Alice");
    expect(c.descended!.minion.controlRevertsTo).toBeUndefined();
  });
  it("positive control: with no loan the card stays with its own controller", () => {
    const s = board();
    played(s);
    expect(s.seats[0]!.permanents).toContain(card(s)!);
  });
});

describe("Descent into Darkness (100528) — the influence phase", () => {
  it("offers the gain and the return only to the controller, in their influence phase", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    expect(e.decision()!.seat).toBe("Alice");
    expect(choiceIds(e, "gain").length).toBe(1);
  });
  it("gain: +2 blood on the held vampire, never past capacity; it stays out of play", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    expect(card(s)!.descended!.minion.blood).toBe(6); // 4 + 2
    expect(minionOf(s, "V1")).toBeUndefined();
    // capped at capacity 7 (positive control for the 6 above)
    const s2 = board();
    Object.assign(minionOf(s2, "V1")!, { blood: 7 });
    const e2 = played(s2);
    toInfluence(e2, s2);
    runTrace(e2, [["Alice", choiceIds(e2, "gain")[0]!]]);
    expect(card(s2)!.descended!.minion.blood).toBe(7);
  });
  it("declining both leaves the vampire out of play and the card in play", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    const skip = ids(e).find((x) => !x.startsWith("choice:"));
    expect(skip).toBeTruthy();
    runTrace(e, [["Alice", skip!]]);
    runTrace(e, [["Alice", ids(e).find((x) => !x.startsWith("choice:")) ?? ids(e)[0]!]]);
    expect(minionOf(s, "V1")).toBeUndefined();
    expect(card(s)).toBeTruthy();
  });
  it("[obt] return: the card burns (owner's ash heap) and the vampire comes back to the ready region LOCKED, with all cards on it unlocked [LSJ 20060908]", () => {
    const s = board("basic");
    minionOf(s, "V1")!.attached.push({ card: { id: "eq1", name: "Rack" }, controller: "Alice", locked: true, usedThisPhase: false, statics: {}, tags: [] } as PermanentInPlay);
    const e = played(s, "basic");
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    const v = minionOf(s, "V1")!;
    expect(v).toBeTruthy();
    expect(s.seats[0]!.minions).toContain(v);
    expect(v.locked).toBe(true);
    expect(v.inTorpor).toBeFalsy();
    expect(v.blood).toBe(6);
    expect(v.attached.every((p) => p.locked === false)).toBe(true);
    expect(card(s)).toBeUndefined();
    expect((s.seats[0]!.ashHeap ?? []).some((x) => x.id === "d1")).toBe(true);
  });
  it("[OBT] return: the vampire comes back UNLOCKED", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    expect(minionOf(s, "V1")!.locked).toBe(false);
  });
  it("RTR 20000501 / LSJ 20060908: the vampire remembers its effects — title and counters are kept", () => {
    const s = board();
    Object.assign(minionOf(s, "V1")!, { title: "prince", titleCity: "Berlin" });
    const e = played(s);
    expect(card(s)!.descended!.minion.title).toBe("prince");
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    expect(minionOf(s, "V1")!.title).toBe("prince");
    expect(minionOf(s, "V1")!.titleCity).toBe("Berlin");
  });
  it("not offered in another Methuselah's influence phase (only the controller's)", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    // Alice declines everything, then the turn passes on.
    for (let i = 0; i < 60; i++) {
      const tf = s.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && tf.seat !== "Alice") break;
      const d = e.decision()!;
      e.choose(d.options.find((o) => !o.id.startsWith("choice:") && (o.id === "pass" || o.id === "end"))?.id ?? d.options[0]!.id);
    }
    let sawOtherInfluence = false;
    for (let i = 0; i < 80 && e.decision(); i++) {
      const tf = s.frames.find((f) => f.kind === "turn");
      if (tf?.kind !== "turn" || tf.seat === "Alice") break;
      if (tf.phase === "influence") sawOtherInfluence = true;
      const d = e.decision()!;
      expect(d.options.some((o) => o.id.startsWith(`choice:${D}:`)), `${tf.seat} ${tf.phase}`).toBe(false);
      e.choose(d.options.find((o) => o.id === "pass")?.id ?? d.options.find((o) => o.id === "end")?.id ?? d.options[0]!.id);
    }
    expect(sawOtherInfluence).toBe(true);
    expect(card(s)).toBeTruthy();
  });
});

describe("Descent into Darkness (100528) — allies and burning", () => {
  it("LSJ 20060124: if played by an ally, the ally can never come back (no questions are asked)", () => {
    const s = board();
    const v = minionOf(s, "V1")!;
    Object.assign(v, { kind: "ally" });
    const e = played(s);
    expect(card(s)?.descended?.minion.kind).toBe("ally");
    toInfluence(e, s);
    expect(ids(e).some((x) => x.startsWith(`choice:${D}:`))).toBe(false);
    expect(minionOf(s, "V1")).toBeUndefined();
    expect(card(s)).toBeTruthy();
  });
  it("if the card is burned by something else while it holds the vampire, the vampire burns with it", () => {
    const s = board();
    const e = played(s);
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("d1");
    e.decision();
    expect(minionOf(s, "V1")).toBeUndefined();
    expect(card(s)).toBeUndefined();
    expect((s.seats[0]!.ashHeap ?? []).some((x) => x.id === "V1")).toBe(true);
  });
});

describe("Descent into Darkness (100528) — rulings not exercised here", () => {
  // LSJ 20040616: not applicable — "damage inflicted after the action resolution (Daring the Dawn) is not
  //   applied": the vampire is no longer in play, so the after-resolution damage finds no minion. Asserted below.
  it("LSJ 20040616: damage queued for after the action resolution (Daring the Dawn) is not applied — the vampire is out of play", () => {
    const s = board();
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", playOpt("superior")]]);
    for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "action"); i++) runTrace(e, [[e.decision()!.seat, "pass"]]);
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action frame");
    af.afterResolutionDamage.push({ minion: "V1", amount: 2, aggravated: true });
    settle(e, s);
    expect(minionOf(s, "V1")).toBeUndefined();
    expect(card(s)!.descended!.minion.blood).toBe(4);
    expect(card(s)!.descended!.minion.inTorpor).toBeFalsy();
  });
  it("LSJ 20040616 positive control: the same queued damage DOES land on a vampire that stays in play", () => {
    const s = board();
    s.seats[0]!.hand = [];
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "action"); i++) runTrace(e, [[e.decision()!.seat, "pass"]]);
    const af = s.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action frame");
    af.afterResolutionDamage.push({ minion: "V1", amount: 2, aggravated: true });
    settle(e, s);
    const v = minionOf(s, "V1")!;
    expect(v.blood).toBeLessThan(5);
  });
  // LSJ 20010809-2/-3, TOM 19960211, LSJ 20080816: cards and effects stay on the held vampire and resume on return;
  // a unique card on it stops contesting while out of play, and contests again on return through the engine's
  // global contest scan (settleContests), asserted in the two tests below.
  it("LSJ 20080816: while out of play the vampire contests nothing; on return, a same-named vampire in play contests it", () => {
    const s = board();
    Object.assign(minionOf(s, "V1")!, { name: "Twin Vampire" });
    const e = played(s);
    // Carol brings her copy into play while Alice's is out of play.
    s.seats[2]!.minions.push(makeMinion("T2", "Carol", { name: "Twin Vampire", blood: 3 }));
    e.decision();
    // Out of play: Carol's copy is uncontested and stays in play, nothing is held face down.
    expect(minionOf(s, "T2")).toBeTruthy();
    expect(s.seats.flatMap((x) => x.contested ?? [])).toEqual([]);
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    e.decision();
    // Back in play: both copies are now contested — face down, out of play.
    expect(s.seats.flatMap((x) => x.contested ?? []).length).toBe(2);
    expect(minionOf(s, "T2")).toBeUndefined();
    expect(minionOf(s, "V1")).toBeUndefined();
  });
  it("the returned vampire is a normal ready vampire of its controller again (not in torpor, not uncontrolled)", () => {
    const s = board();
    const e = played(s);
    toInfluence(e, s);
    runTrace(e, [["Alice", choiceIds(e, "gain")[0]!]]);
    runTrace(e, [["Alice", choiceIds(e, "return")[0]!]]);
    const v = minionOf(s, "V1")!;
    expect(v.inUncontrolledRegion).toBeFalsy();
    expect(v.inTorpor).toBeFalsy();
    expect(s.seats[0]!.minions).toContain(v);
  });
});
