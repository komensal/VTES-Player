/**
 * Wave 422 — Consume the Dead (100417), rebuilt whole (Action/Reaction,
 * Nagaraja): "+1 stealth action. Ⓓ Enter combat with a wraith ally or burn a
 * wraith retainer. [REACTION] Only usable when a minion or retainer is being
 * burned by any means except diablerie. Usable during combat. Usable by a
 * locked Nagaraja. Remove that minion or retainer from the game instead. This
 * Nagaraja gains 1 blood if the minion was a vampire or gains X+1 blood, where
 * X is the blood or pool cost of that ally or retainer."
 * Ruling ANK 20240610: the BURN OPTION can only be used if you do not control
 * a ready Nagaraja (no matter the presence or absence of a valid target).
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const entry = (id: string, name: string, tags: string[], life?: number): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags, ...(life !== undefined ? { life } : {}) });

const find = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const ctdFrame = (s: GameState) => s.frames.some((f) => f.kind === "minionBurn" && f.consumeOffer === true);

/** Alice: Nagaraja V1 (blood 3, capacity 6) with Consume the Dead. Bob: vampire W,
 *  a wraith ally WALLY (Emerald Legionnaire, pool 1), a non-wraith ally GALLY, and W
 *  carries a wraith retainer (Vengeful Spirit, blood 1) and a non-wraith one. */
function game() {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { clan: "Nagaraja", capacity: 6, blood: 3 });
  state.seats[0]!.hand = [{ id: "ctd", name: "Consume the Dead" }];
  state.seats[1]!.minions.push(
    makeAlly("WALLY", "Bob", 2, { name: "Emerald Legionnaire", attached: [entry("WALLY", "Emerald Legionnaire", ["wraith"])] }),
    makeAlly("GALLY", "Bob", 2, { attached: [entry("GALLY", "GALLY", ["ghoul"])] }),
  );
  const w = find(state, "W")!;
  w.attached.push(entry("RSPIRIT", "Vengeful Spirit", ["wraith", "retainer"], 2), entry("RMORTAL", "Zombie", ["zombie", "retainer"], 2));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function resolveUnblocked(engine: VtesEngine, play: string): void {
  runTrace(engine, [
    ["Alice", play],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → resolve
  ]);
}

/** Pass every window until the consume frame is gone, taking `take` when offered. */
function settle(engine: VtesEngine, state: GameState, take?: string): void {
  for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "minionBurn" || f.kind === "cardPlay"); i++) {
    const dp = engine.decision()!;
    const pick = (take ? dp.options.find((o) => o.id === take) : undefined) ?? dp.options.find((o) => o.id === "pass");
    if (!pick) throw new Error(`no response in ${dp.window}: ${dp.options.map((o) => o.id)}`);
    engine.choose(pick.id);
  }
}

const removed = (s: GameState, id: string) => s.eventLog.some((e) => e.type === "MinionRemovedFromGame" && e.minion === id);
const burned = (s: GameState, id: string) => s.eventLog.some((e) => e.type === "MinionBurned" && e.minion === id);
const permEv = (s: GameState, id: string) => s.eventLog.filter((e) => e.type === "PermanentBurned" && e.cardId === id);

describe("Consume the Dead — the action half", () => {
  it("requires a Nagaraja: another clan is not offered it; a Nagaraja is (positive control)", () => {
    const { engine } = game();
    expect(ids(engine).some((o) => o.startsWith("play:Consume the Dead:basic:V1:combat:WALLY"))).toBe(true);
    const other = game();
    find(other.state, "V1")!.clan = "Brujah";
    expect(ids(other.engine).some((o) => o.startsWith("play:Consume the Dead"))).toBe(false);
  });

  it("combat mode: only a WRAITH ally is a target — not a ghoul ally, not a vampire", () => {
    const { engine } = game();
    const o = ids(engine).filter((x) => x.startsWith("play:Consume the Dead:basic:V1:combat:"));
    expect(o).toEqual(["play:Consume the Dead:basic:V1:combat:WALLY:ctd"]);
  });

  it("burn mode: only a WRAITH retainer is a target — not a non-wraith retainer", () => {
    const { engine } = game();
    const o = ids(engine).filter((x) => x.startsWith("play:Consume the Dead:basic:V1:burn:"));
    expect(o).toEqual(["play:Consume the Dead:basic:V1:burn:RSPIRIT:ctd"]);
  });

  it("+1 stealth, and the burn mode burns the retainer (not removed) — directed at its bearer's controller", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, "play:Consume the Dead:basic:V1:burn:RSPIRIT:ctd");
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta !== 1)).toBe(false);
    expect(find(state, "W")!.attached.some((p) => p.card.id === "RSPIRIT")).toBe(false);
    const ev = permEv(state, "RSPIRIT");
    expect(ev.length).toBe(1);
    expect((ev[0] as { removed?: boolean }).removed).toBeUndefined(); // burned, not removed
    expect(find(state, "W")!.attached.some((p) => p.card.id === "RMORTAL")).toBe(true); // the other stays
  });

  it("combat mode enters combat with the wraith ally", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, "play:Consume the Dead:basic:V1:combat:WALLY:ctd");
    const cf = state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind === "combat" && cf.acting === "V1" && cf.opposing === "WALLY").toBe(true);
  });
});

describe("Consume the Dead — the reaction", () => {
  it("removes a burning VAMPIRE from the game instead (no ash heap, never burned); the Nagaraja gains 1 blood", () => {
    const { state, engine } = game();
    engine.burnMinion("W");
    expect(ctdFrame(state)).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine)).toContain("play:Consume the Dead:basic:V1:reaction:W:ctd");
    settle(engine, state, "play:Consume the Dead:basic:V1:reaction:W:ctd");
    expect(removed(state, "W")).toBe(true);
    expect(burned(state, "W")).toBe(false);
    expect(state.seats[1]!.ashHeap?.some((c) => c.id === "W") ?? false).toBe(false);
    expect(find(state, "V1")!.blood).toBe(4);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ctd")).toBe(true); // the reaction card is filed
  });

  it("the vampire's blood gain is capped by the Nagaraja's capacity", () => {
    const { state, engine } = game();
    find(state, "V1")!.blood = 6;
    engine.burnMinion("W");
    settle(engine, state, "play:Consume the Dead:basic:V1:reaction:W:ctd");
    expect(find(state, "V1")!.blood).toBe(6);
  });

  it("an ALLY: X+1 blood, X = the ally's pool cost (Emerald Legionnaire, 1 → 2)", () => {
    const { state, engine } = game();
    engine.burnMinion("WALLY");
    settle(engine, state, "play:Consume the Dead:basic:V1:reaction:WALLY:ctd");
    expect(removed(state, "WALLY")).toBe(true);
    expect(burned(state, "WALLY")).toBe(false);
    expect(find(state, "V1")!.blood).toBe(5);
  });

  it("a RETAINER burning on its own: removed from the game, X+1 blood (Vengeful Spirit, 1 → 2)", () => {
    const { state, engine } = game();
    engine.burnPermanent("RSPIRIT");
    expect(ctdFrame(state)).toBe(true);
    settle(engine, state, "play:Consume the Dead:basic:V1:reaction:RSPIRIT:ctd");
    const ev = permEv(state, "RSPIRIT");
    expect(ev.length).toBe(1);
    expect((ev[0] as { removed?: boolean }).removed).toBe(true);
    expect(find(state, "V1")!.blood).toBe(5);
    expect(find(state, "W")!.attached.some((p) => p.card.id === "RSPIRIT")).toBe(false);
  });

  it("declined: the retainer burns normally (not removed), no blood", () => {
    const { state, engine } = game();
    engine.burnPermanent("RSPIRIT");
    settle(engine, state);
    const ev = permEv(state, "RSPIRIT");
    expect(ev.length).toBe(1);
    expect((ev[0] as { removed?: boolean }).removed).toBeUndefined();
    expect(find(state, "V1")!.blood).toBe(3);
    expect(state.seats[0]!.hand.some((c) => c.id === "ctd")).toBe(true);
  });

  it("a retainer burning WITH its bearer may be removed alone; the bearer still burns", () => {
    const { state, engine } = game();
    engine.burnMinion("W");
    // Any retainer being burned qualifies (the wraith limit is the ACTION's); a non-retainer card is not offered.
    expect(ids(engine)).toContain("play:Consume the Dead:basic:V1:reaction:RSPIRIT:ctd");
    expect(ids(engine)).toContain("play:Consume the Dead:basic:V1:reaction:RMORTAL:ctd");
    runTrace(engine, [["Alice", "play:Consume the Dead:basic:V1:reaction:RSPIRIT:ctd"]]);
    expect(state.frames.some((f) => f.kind === "minionBurn")).toBe(true); // the bearer's burn is still pending
    settle(engine, state);
    expect(burned(state, "W")).toBe(true);
    const ev = permEv(state, "RSPIRIT");
    expect(ev.length).toBe(1);
    expect((ev[0] as { removed?: boolean }).removed).toBe(true); // removed, not burned with its bearer
    expect(find(state, "V1")!.blood).toBe(5); // 1 + 1
  });

  it("declined: the minion burns normally and the card stays in hand", () => {
    const { state, engine } = game();
    engine.burnMinion("W");
    settle(engine, state);
    expect(burned(state, "W")).toBe(true);
    expect(removed(state, "W")).toBe(false);
    expect(state.seats[0]!.hand.some((c) => c.id === "ctd")).toBe(true);
    expect(find(state, "V1")!.blood).toBe(3);
  });

  it("usable by a LOCKED Nagaraja; not by one in torpor", () => {
    const locked = game();
    find(locked.state, "V1")!.locked = true;
    locked.engine.burnMinion("W");
    expect(ids(locked.engine)).toContain("play:Consume the Dead:basic:V1:reaction:W:ctd");
    const torpid = game();
    find(torpid.state, "V1")!.inTorpor = true;
    torpid.engine.burnMinion("W");
    expect(ctdFrame(torpid.state)).toBe(false);
    expect(burned(torpid.state, "W")).toBe(true);
  });

  it("not offered to a Methuselah without a Nagaraja, or without the card", () => {
    const noClan = game();
    find(noClan.state, "V1")!.clan = "Brujah";
    noClan.engine.burnMinion("W");
    expect(ctdFrame(noClan.state)).toBe(false);
    expect(burned(noClan.state, "W")).toBe(true);
    const noCard = game();
    noCard.state.seats[0]!.hand = [];
    noCard.engine.burnMinion("W");
    expect(ctdFrame(noCard.state)).toBe(false);
    expect(burned(noCard.state, "W")).toBe(true);
  });

  it("any Methuselah's minion may be saved by ANY seat's Nagaraja (here Carol's, for Alice's vampire)", () => {
    const { state, engine } = game();
    state.seats[0]!.hand = [];
    state.seats[2]!.hand = [{ id: "ctd", name: "Consume the Dead" }];
    state.seats[2]!.minions[0]!.clan = "Nagaraja";
    const carolV = state.seats[2]!.minions[0]!;
    engine.burnMinion("V1");
    expect(ctdFrame(state)).toBe(true);
    expect(engine.decision()!.seat).toBe("Carol");
    expect(ids(engine)).toContain(`play:Consume the Dead:basic:${carolV.id}:reaction:V1:ctd`);
  });

  it("LSJ 20070417: a blood hunt burn cannot be answered", () => {
    const { state, engine } = game();
    engine.burnMinion("W", "bloodHunt");
    expect(ctdFrame(state)).toBe(false);
    expect(burned(state, "W")).toBe(true);
  });

  it("not usable against diablerie: the diablerized victim is never offered it", () => {
    const { state, engine } = game();
    const v1 = find(state, "V1")!;
    Object.assign(v1, { blood: 4, locked: false });
    const victim = find(state, "W")!;
    Object.assign(victim, { inTorpor: true, blood: 1, capacity: 3 });
    engine.choose("diablerize:V1:W");
    let seen = false;
    for (let i = 0; i < 30; i++) {
      if (ctdFrame(state)) seen = true;
      if (state.eventLog.some((e) => e.type === "DiablerieCommitted")) break;
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(true);
    expect(seen).toBe(false);
  });

  it("usable during combat: an ally burning in combat may be removed", () => {
    const { state, engine } = game();
    state.seats[0]!.hand.push({ id: "ctd2", name: "Consume the Dead" });
    resolveUnblocked(engine, "play:Consume the Dead:basic:V1:combat:WALLY:ctd");
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    engine.burnMinion("WALLY");
    expect(ctdFrame(state)).toBe(true);
    expect(ids(engine)).toContain("play:Consume the Dead:basic:V1:reaction:WALLY:ctd2");
    settle(engine, state, "play:Consume the Dead:basic:V1:reaction:WALLY:ctd2");
    expect(removed(state, "WALLY")).toBe(true);
    expect(burned(state, "WALLY")).toBe(false);
  });

  it("the reaction costs nothing as an action and is no action: no action frame, no lock", () => {
    const { state, engine } = game();
    engine.burnMinion("W");
    runTrace(engine, [["Alice", "play:Consume the Dead:basic:V1:reaction:W:ctd"]]);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(find(state, "V1")!.locked).toBe(false);
  });
});

describe("Consume the Dead — ANK 20240610 (the burn option)", () => {
  function unlock(setup: (s: GameState) => void) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
      tf.edgeDone = true;
    }
    state.seats[0]!.hand = [{ id: "ctd", name: "Consume the Dead" }];
    state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    setup(state);
    return new VtesEngine(state, testRegistry);
  }

  it("ANK 20240610: discardable when no Nagaraja is controlled (positive control)", () => {
    const engine = unlock((s) => { find(s, "V1")!.clan = "Brujah"; });
    expect(ids(engine)).toContain("burnOption:ctd");
  });

  it("ANK 20240610: NOT discardable while a READY Nagaraja is controlled, whatever the targets", () => {
    const engine = unlock((s) => { find(s, "V1")!.clan = "Nagaraja"; });
    expect(ids(engine)).not.toContain("burnOption:ctd");
  });

  it("ANK 20240610: a Nagaraja in torpor is not ready, so the burn option IS available", () => {
    const engine = unlock((s) => Object.assign(find(s, "V1")!, { clan: "Nagaraja", inTorpor: true }));
    expect(ids(engine)).toContain("burnOption:ctd");
  });
});
