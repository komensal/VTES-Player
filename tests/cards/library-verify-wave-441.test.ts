/**
 * Wave 441 — Derange (100527). "+1 stealth action. Ⓓ Put this card on a
 * younger vampire. The attached vampire is considered the same clan and sect
 * as this acting vampire. The attached vampire does not unlock as normal.
 * During their unlock phase, they can burn 1 blood to unlock. The attached
 * vampire can move this card to another vampire as a Ⓓ action. Cannot be put
 * on a Malkavian or Malkavian antitribu."
 * Rulings: LSJ 20070707, RTR 20201130, LSJ 20060904, ANK 20200415, ANK 20190203,
 * LSJ 20021209, LSJ 20100811, ANK 20190619; G00005 LSJ 20050114.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const D = "Derange";
const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const offers = (e: VtesEngine, id = "d1") => ids(e).filter((x) => x.startsWith(`play:${D}:`) && x.endsWith(`:${id}`));
const lastActionId = (s: GameState): string => {
  const ev = [...s.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (!ev || ev.type !== "ActionAnnounced") throw new Error("no action announced");
  return ev.actionId;
};
/** Pass every priority window until the action is gone. */
function settle(engine: VtesEngine, s: GameState): void {
  for (let i = 0; i < 60 && s.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    const d = engine.decision()!;
    runTrace(engine, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
  }
}

/** Alice's V1 (Malkavian, camarilla, capacity 7) holds Derange. Bob's W (cap 4,
 *  Brujah anarch) is the younger target; M is older (cap 8). */
function board() {
  const s = threeSeatGame();
  Object.assign(find(s, "V1"), { clan: "Malkavian", sect: "camarilla", capacity: 7, blood: 5 });
  Object.assign(find(s, "W"), { clan: "Brujah", sect: "anarch", capacity: 4, blood: 3 });
  Object.assign(find(s, "M"), { clan: "Ventrue", sect: "camarilla", capacity: 8, blood: 3 });
  s.seats[0]!.hand = [{ id: "d1", name: D }];
  return s;
}
function playOn(s: GameState, target: string): VtesEngine {
  const e = new VtesEngine(s, testRegistry);
  const opt = ids(e).find((x) => x.startsWith(`play:${D}:`) && x.includes(`:${target}:`));
  if (!opt) throw new Error(`no Derange option on ${target}: ${ids(e).join(" | ")}`);
  runTrace(e, [["Alice", opt]]);
  settle(e, s);
  return e;
}
const derangeOn = (s: GameState, id: string): PermanentInPlay | undefined =>
  find(s, id).attached.find((p) => p.card.id === "d1");

describe("Derange (100527) — who it can go on", () => {
  it("offered on a younger vampire (positive control)", () => {
    const e = new VtesEngine(board(), testRegistry);
    expect(offers(e).some((x) => x.includes(":W:"))).toBe(true);
  });
  it("the clan icon is a requirement: only a Malkavian / Malkavian antitribu can play it (ANK 20190203: either one)", () => {
    const s = board();
    Object.assign(find(s, "V1"), { clan: "Toreador" });
    expect(offers(new VtesEngine(s, testRegistry))).toEqual([]);
    const s2 = board();
    Object.assign(find(s2, "V1"), { clan: "Malkavian antitribu" });
    expect(offers(new VtesEngine(s2, testRegistry)).length).toBeGreaterThan(0);
  });
  it("negative: not on an older vampire, nor on an equal-capacity one", () => {
    const s = board();
    Object.assign(find(s, "N"), { clan: "Gangrel", sect: "independent", capacity: 7 });
    const e = new VtesEngine(s, testRegistry);
    expect(offers(e).some((x) => x.includes(":M:"))).toBe(false); // older
    expect(offers(e).some((x) => x.includes(":N:"))).toBe(false); // same capacity
    expect(offers(e).some((x) => x.includes(":W:"))).toBe(true);
  });
  it("ANK 20190203: cannot be put on a Malkavian — nor on a Malkavian antitribu (each bars on its own)", () => {
    for (const clan of ["Malkavian", "Malkavian antitribu"]) {
      const s = board();
      Object.assign(find(s, "W"), { clan });
      const e = new VtesEngine(s, testRegistry);
      expect(offers(e).some((x) => x.includes(":W:"))).toBe(false);
    }
    const s = board();
    Object.assign(find(s, "W"), { clan: "Nosferatu" });
    expect(offers(new VtesEngine(s, testRegistry)).some((x) => x.includes(":W:"))).toBe(true);
  });
  it("it is a +1 stealth action and directed at the vampire's controller", () => {
    const s = board();
    const e = new VtesEngine(s, testRegistry);
    const opt = ids(e).find((x) => x.startsWith(`play:${D}:`) && x.includes(":W:"))!;
    runTrace(e, [["Alice", opt]]);
    for (let i = 0; i < 20 && !s.frames.some((f) => f.kind === "action"); i++) {
      runTrace(e, [[e.decision()!.seat, "pass"]]);
    }
    expect(currentStealth(s, lastActionId(s))).toBe(1);
    const af = s.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.targetMinion).toBe("W");
  });
});

describe("Derange (100527) — clan and sect", () => {
  it("the attached vampire is considered the acting vampire's clan and sect; the card stays Alice's", () => {
    const s = board();
    playOn(s, "W");
    const p = derangeOn(s, "W")!;
    expect(p).toBeTruthy();
    expect(find(s, "W").clan).toBe("Malkavian");
    expect(find(s, "W").sect).toBe("camarilla");
    expect(p.controller).toBe("Alice");
    expect((s.seats[0]!.ashHeap ?? []).some((c) => c.id === "d1")).toBe(false);
  });
  it("LSJ 20070707: set when played — the actor changing clan afterwards changes nothing", () => {
    const s = board();
    playOn(s, "W");
    Object.assign(find(s, "V1"), { clan: "Gangrel" });
    expect(find(s, "W").clan).toBe("Malkavian");
    expect(derangeOn(s, "W")!.statics.becomesClan).toBe("Malkavian");
  });
  it("LSJ 20070707: it does not change when the card is moved (positive: the new bearer gets the SAME clan/sect)", () => {
    const s = board();
    const e = playOn(s, "W");
    Object.assign(find(s, "V1"), { clan: "Malkavian antitribu", sect: "sabbat" });
    // Bob's turn, minion phase: W moves it onto M? M is older but a move has no age rule.
    Object.assign(s.frames[0]!, { seat: "Bob" });
    const move = ids(e).find((x) => x.startsWith(`act:${D}:d1:M:W`))!;
    expect(move).toBeTruthy();
    runTrace(e, [["Bob", move]]);
    settle(e, s);
    expect(derangeOn(s, "M")).toBeTruthy();
    expect(find(s, "M").clan).toBe("Malkavian");
    expect(find(s, "M").sect).toBe("camarilla");
    // ANK 20200415 / RTR 20201130: removed from W, W goes back to what it was.
    expect(find(s, "W").clan).toBe("Brujah");
    expect(find(s, "W").sect).toBe("anarch");
  });
  it("ANK 20200415: when removed, the vampire goes back to its underlying clan and sect", () => {
    const s = board();
    const e = playOn(s, "W");
    expect(find(s, "W").clan).toBe("Malkavian");
    // Burn the card by the engine's own path (Bob's turn, any burn of a permanent).
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("d1");
    e.decision();
    expect(find(s, "W").clan).toBe("Brujah");
    expect(find(s, "W").sect).toBe("anarch");
  });
  it("a vampire carrying Derange is considered a Malkavian, so it cannot take a second one", () => {
    const s = board();
    const e = playOn(s, "W");
    s.seats[0]!.hand = [{ id: "d2", name: D }];
    Object.assign(find(s, "V1"), { locked: false, playedSinceUnlock: [], cannotActThisTurn: false });
    const e2 = new VtesEngine(s, testRegistry);
    void e;
    expect(offers(e2, "d2").some((x) => x.includes(":W:"))).toBe(false);
    expect(offers(e2, "d2").some((x) => x.includes(":N:"))).toBe(true); // positive control: another vampire
  });
  it("LSJ 20021209: another clan/sect change — the most recent takes precedence; removing it exposes Derange again", () => {
    const s = board();
    const e = playOn(s, "W");
    expect(find(s, "W").clan).toBe("Malkavian");
    (e as unknown as { emit(ev: unknown): void }).emit({
      type: "PermanentEnteredPlay", seat: "Bob", cardId: "x1", name: "Clan Impersonation", attachedTo: "W",
      statics: { becomesClan: "Gangrel", sectOverride: "sabbat" }, tags: [],
    });
    e.decision();
    expect(find(s, "W").clan).toBe("Gangrel");
    expect(find(s, "W").sect).toBe("sabbat");
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("x1");
    e.decision();
    expect(find(s, "W").clan).toBe("Malkavian");
    expect(find(s, "W").sect).toBe("camarilla");
  });
  it("LSJ 20100811 / ANK 20190619: it overrides the underlying sect, and stays if the underlying sect changes", () => {
    const s = board();
    const e = playOn(s, "W");
    const w = find(s, "W");
    expect(w.sect).toBe("camarilla");
    expect(w.underlyingSect).toBe("anarch");
    // Another effect changes the UNDERLYING sect (the default "become Anarch" shape).
    (e as unknown as { emit(ev: unknown): void }).emit({ type: "MinionSectChanged", minion: "W", sect: "independent" });
    expect(find(s, "W").sect).toBe("camarilla");
    expect(find(s, "W").underlyingSect).toBe("independent");
  });
  it("RTR 20201130 / LSJ 20060904: a sect inappropriate for the title loses its benefit until appropriate again", () => {
    const s = board();
    Object.assign(find(s, "W"), { sect: "camarilla", clan: "Ventrue", title: "prince" });
    Object.assign(find(s, "V1"), { clan: "Malkavian antitribu", sect: "sabbat" });
    const e = playOn(s, "W");
    expect(find(s, "W").sect).toBe("sabbat");
    expect(find(s, "W").title).toBeNull();
    (e as unknown as { burnPermanent(id: string): void }).burnPermanent("d1");
    e.decision();
    expect(find(s, "W").sect).toBe("camarilla");
    expect(find(s, "W").title).toBe("prince");
  });
});

describe("Derange (100527) — unlocking", () => {
  /** Bob's unlock phase with W locked and Derange on it. */
  function unlockPhase(withDerange: boolean, blood = 3, infernal = false) {
    const s = board();
    const w = find(s, "W");
    Object.assign(w, { locked: true, blood });
    if (infernal) w.infernal = true;
    if (withDerange) {
      w.attached.push({
        card: { id: "d1", name: D }, locked: false, usedThisPhase: false,
        statics: { bearerDoesNotUnlock: true, becomesClan: "Malkavian", sectOverride: "camarilla" },
        tags: [D], controller: "Alice",
      });
      w.clan = "Malkavian";
    }
    s.seats[0]!.hand = [];
    Object.assign(s.frames[0]!, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    return { s, e: new VtesEngine(s, testRegistry) };
  }
  const payOpt = (e: VtesEngine) => ids(e).find((x) => x.startsWith(`choice:${D}:d1:unlockPay`));

  it("positive control: without Derange the locked vampire unlocks as normal", () => {
    const { s, e } = unlockPhase(false);
    e.decision();
    expect(find(s, "W").locked).toBe(false);
  });
  it("does not unlock as normal; the bearer's controller may burn 1 blood to unlock", () => {
    const { s, e } = unlockPhase(true);
    expect(find(s, "W").locked).toBe(true);
    const opt = payOpt(e);
    expect(opt).toBeTruthy();
    expect(e.decision()!.seat).toBe("Bob");
    runTrace(e, [["Bob", opt!]]);
    expect(find(s, "W").locked).toBe(false);
    expect(find(s, "W").blood).toBe(2);
  });
  it("played for real: the card puts the 'does not unlock as normal' bar on the vampire it lands on", () => {
    const s = board();
    playOn(s, "W");
    expect(derangeOn(s, "W")!.statics.bearerDoesNotUnlock).toBe(true);
    Object.assign(find(s, "W"), { locked: true });
    s.seats[0]!.hand = [];
    Object.assign(s.frames[0]!, { seat: "Bob", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Bob", "pass"]]); // decline the paid unlock
    expect(find(s, "W").locked).toBe(true);
  });
  it("'can': declining keeps the vampire locked and its blood", () => {
    const { s, e } = unlockPhase(true);
    expect(payOpt(e)).toBeTruthy();
    const decline = ids(e).find((x) => !x.startsWith("choice:Derange") && (x.includes("decline") || x === "pass" || x.includes("skip")));
    expect(decline).toBeTruthy();
    runTrace(e, [["Bob", decline!]]);
    expect(find(s, "W").locked).toBe(true);
    expect(find(s, "W").blood).toBe(3);
  });
  it("negative: with no blood to burn there is no offer, and it stays locked", () => {
    const { s, e } = unlockPhase(true, 0);
    e.decision();
    expect(payOpt(e)).toBeUndefined();
    expect(find(s, "W").locked).toBe(true);
  });
  it("negative: not offered in another Methuselah's unlock phase (it is THEIR phase)", () => {
    const { s, e } = unlockPhase(true);
    Object.assign(s.frames[0]!, { seat: "Carol" });
    e.decision();
    expect(payOpt(e)).toBeUndefined();
    expect(find(s, "W").locked).toBe(true);
  });
  it("G00005 / LSJ 20050114: redundant with being infernal — an infernal bearer can still pay a pool to unlock", () => {
    const { s, e } = unlockPhase(true, 3, true);
    runTrace(e, [["Bob", "pass"]]); // decline the 1-blood unlock
    expect(ids(e).some((x) => x.startsWith("infernal:unlock:W"))).toBe(true);
    expect(find(s, "W").locked).toBe(true);
  });
});

describe("Derange (100527) — moving it", () => {
  function bobTurn(withDerange = true) {
    const s = board();
    const w = find(s, "W");
    if (withDerange) {
      w.attached.push({
        card: { id: "d1", name: D }, locked: false, usedThisPhase: false,
        statics: { bearerDoesNotUnlock: true, becomesClan: "Malkavian", sectOverride: "camarilla" },
        tags: [D], controller: "Alice",
      });
    }
    s.seats[0]!.hand = [];
    Object.assign(s.frames[0]!, { seat: "Bob" });
    return { s, e: new VtesEngine(s, testRegistry) };
  }
  const moves = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`act:${D}:d1:`));

  it("the attached vampire is offered to move it to another vampire — any age (positive control)", () => {
    const { e } = bobTurn();
    expect(moves(e).some((x) => x.includes(":M:W"))).toBe(true);
    expect(moves(e).some((x) => x.includes(":N:W"))).toBe(true);
  });
  it("negative: not to itself, not onto a Malkavian, not offered when W cannot act (locked)", () => {
    const { s, e } = bobTurn();
    expect(moves(e).some((x) => x.includes(":W:W"))).toBe(false);
    Object.assign(find(s, "M"), { clan: "Malkavian antitribu" });
    const e2 = new VtesEngine(s, testRegistry);
    expect(moves(e2).some((x) => x.includes(":M:W"))).toBe(false);
    expect(moves(e2).some((x) => x.includes(":N:W"))).toBe(true);
    expect(moves(e2).some((x) => x.includes(":V1:W"))).toBe(false); // V1 is a Malkavian too
    const { s: s3, e: e3 } = bobTurn();
    Object.assign(find(s3, "W"), { locked: true });
    void e3;
    expect(moves(new VtesEngine(s3, testRegistry))).toEqual([]);
  });
  it("negative: not offered to a vampire that does not carry it", () => {
    const { e } = bobTurn(false);
    expect(moves(e)).toEqual([]);
  });
  it("it is a plain Ⓓ action (no +1 stealth) that moves the card; Alice still controls it", () => {
    const { s, e } = bobTurn();
    const mv = moves(e).find((x) => x.includes(":N:W"))!;
    runTrace(e, [["Bob", mv]]);
    expect(currentStealth(s, lastActionId(s))).toBe(0);
    settle(e, s);
    const p = derangeOn(s, "N")!;
    expect(p).toBeTruthy();
    expect(p.controller).toBe("Alice");
    expect(derangeOn(s, "W")).toBeUndefined();
  });
});
