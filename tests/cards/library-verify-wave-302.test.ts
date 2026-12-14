/**
 * Verification wave 302 — what the model trial's second and third opinions
 * added to waves 300 and 301: the Secure Haven surcharge on masters that
 * CHOOSE the vampire (101711), Rutor's Hand under a new controller (101664)
 * and the clan requirement of the contracts' granted action (G00138).
 * Test names begin with the ruling id of the tasks.md item they close.
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { currentIntercept } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const opts = (e: VtesEngine) => e.decision()?.options ?? [];
const playOpts = (e: VtesEngine) =>
  opts(e).filter((o): o is Extract<typeof o, { kind: "playCard" }> => o.kind === "playCard");
function passivePick(dp: NonNullable<ReturnType<VtesEngine["decision"]>>) {
  return dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
}
/** Drive decisions until done(); `choose` may override any single pick. */
function drive(e: VtesEngine, done: () => boolean, choose?: (dp: NonNullable<ReturnType<VtesEngine["decision"]>>) => string | undefined, limit = 150): void {
  for (let i = 0; i < limit && !done(); i++) {
    const dp = e.decision();
    if (!dp) return;
    runTrace(e, [[dp.seat, choose?.(dp) ?? passivePick(dp).id]]);
  }
}
function masterPhase(state: GameState, seatId: string) {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.seat = seatId; tf.phase = "master"; tf.masterActionsLeft = 1; tf.unlockDone = true;
}
/** Alice bleeds, `blockerId` blocks at 0 blood against strength 3, strikes
 *  hand, and goes to torpor. */
function torporByCombat(state: GameState, e: VtesEngine, blockerId: string): void {
  runTrace(e, [["Alice", "bleed:V1"]]);
  drive(e, () => find(state, blockerId).inTorpor, (dp) => {
    const block = dp.options.find((o) => o.id === `block:${blockerId}`);
    if (block) return block.id;
    return dp.options.find((o) => o.id === "strike:hand")?.id;
  }, 120);
}
function haven(state: GameState, minionId: string, id = "sh-bob") {
  find(state, minionId).attached.push({
    card: { id, name: "Secure Haven" }, locked: false, usedThisPhase: false,
    statics: {
      untargetableByOthers: true,
      playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
    },
    tags: ["Secure Haven", "location", "haven"],
  } as never);
}


describe("Secure Haven (101711)", () => {
  it("8269.101711: 'choosing' masters are taxed — Piper (the locked Anarch is the target)", () => {
    const state = threeSeatGame();
    masterPhase(state, "Bob");
    haven(state, "W");
    Object.assign(find(state, "W"), { sect: "anarch" });
    Object.assign(find(state, "M"), { sect: "anarch" });
    state.seats[1]!.hand.push({ id: "piper", name: "Piper" }, { id: "win", name: "Mr. Winthrop" });
    const e = new VtesEngine(state, testRegistry);
    const onW = playOpts(e).find((o) => o.id.startsWith("play:Piper") && o.id.includes(":W:"));
    const onM = playOpts(e).find((o) => o.id.startsWith("play:Piper") && o.id.includes(":M:"));
    expect(onW?.cost?.pool).toBe(1);
    expect(onM?.cost?.pool).toBe(0);
    runTrace(e, [["Bob", onW!.id]]);
    drive(e, () => find(state, "W").attached.some((a) => a.card.id === "win"), undefined, 30);
    expect(state.seats[1]!.pool).toBe(9);
    expect(find(state, "W").locked).toBe(true); // Piper locks the chosen Anarch
    expect(find(state, "W").attached.some((a) => a.card.id === "win")).toBe(true);
  });

  it("8269.101711: Tend the Flock taxes the chosen elder", () => {
    const state = threeSeatGame();
    masterPhase(state, "Bob");
    haven(state, "W");
    Object.assign(find(state, "W"), { clan: "Baali", infernal: true, capacity: 7 });
    Object.assign(find(state, "M"), { clan: "Baali", infernal: true, capacity: 6 });
    state.seats[1]!.uncontrolled = [{ card: { ...find(state, "M"), id: "u", capacity: 5, infernal: true }, counters: 0 }];
    state.seats[1]!.hand.push({ id: "tend", name: "Tend the Flock" });
    const e = new VtesEngine(state, testRegistry);
    const elderW = playOpts(e).find((o) => o.id.startsWith("play:Tend the Flock") && o.params["elder"] === "W");
    const elderM = playOpts(e).find((o) => o.id.startsWith("play:Tend the Flock") && o.params["elder"] === "M");
    expect(elderW?.cost?.pool).toBe(1);
    expect(elderM?.cost?.pool).toBe(0);
    runTrace(e, [["Bob", elderW!.id]]);
    drive(e, () => state.seats[1]!.uncontrolled[0]!.counters === 3, undefined, 20);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("8269.101711: Toreador Grand Ball taxes a chosen havened Toreador and gates on the taxed price", () => {
    const board = (pool: number, havenW: boolean) => {
      const state = threeSeatGame();
      masterPhase(state, "Bob");
      if (havenW) haven(state, "W");
      Object.assign(find(state, "W"), { clan: "Toreador" });
      Object.assign(find(state, "M"), { clan: "Toreador" });
      state.seats[1]!.pool = pool;
      state.seats[1]!.hand.push({ id: "tgb", name: "Toreador Grand Ball" });
      return { state, engine: new VtesEngine(state, testRegistry) };
    };
    const rich = board(10, true);
    const pair = playOpts(rich.engine).find((o) => o.id.startsWith("play:Toreador Grand Ball"));
    expect(pair?.cost?.pool).toBe(2);
    runTrace(rich.engine, [["Bob", pair!.id]]);
    drive(rich.engine, () => rich.state.seats[1]!.permanents.some((p) => p.card.name === "Toreador Grand Ball"), undefined, 20);
    expect(rich.state.seats[1]!.pool).toBe(8);
    expect(rich.state.seats[1]!.permanents.some((p) => p.card.name === "Toreador Grand Ball")).toBe(true);

    const plain = board(10, false);
    expect(playOpts(plain.engine).find((o) => o.id.startsWith("play:Toreador Grand Ball"))?.cost?.pool).toBe(1);

    // Pool 2 cannot pay the taxed 2 and stay above water; pool 2 CAN pay 1.
    expect(playOpts(board(2, true).engine).some((o) => o.id.startsWith("play:Toreador Grand Ball"))).toBe(false);
    expect(playOpts(board(2, false).engine).some((o) => o.id.startsWith("play:Toreador Grand Ball"))).toBe(true);
  });

  it("8269.101711: The Rack taxes the chosen vampire at the choice", () => {
    const board = (pool: number) => {
      const state = threeSeatGame();
      masterPhase(state, "Bob");
      haven(state, "W");
      state.seats[1]!.pool = pool;
      state.seats[1]!.hand.push({ id: "rack", name: "The Rack" });
      return { state, engine: new VtesEngine(state, testRegistry) };
    };
    const choose = (b: ReturnType<typeof board>, minion: string) => {
      runTrace(b.engine, [["Bob", ids(b.engine).find((i) => i.startsWith("play:The Rack"))!]]);
      drive(b.engine, () => ids(b.engine).some((i) => i.startsWith(`choice:The Rack:rack:chooseVampire:${minion}`)), undefined, 30);
      const pick = ids(b.engine).find((i) => i === `choice:The Rack:rack:chooseVampire:${minion}`);
      expect(pick, `choice ${minion} offered`).toBeDefined();
      runTrace(b.engine, [["Bob", pick!]]);
      drive(b.engine, () => !b.engine.decision() || b.state.seats[1]!.permanents[0]?.chosen === minion, undefined, 20);
      return b.state.seats[1]!.permanents[0]?.chosen;
    };
    const onW = board(10);
    expect(choose(onW, "W")).toBe("W");
    expect(onW.state.seats[1]!.pool).toBe(9);
    const onM = board(10);
    expect(choose(onM, "M")).toBe("M");
    expect(onM.state.seats[1]!.pool).toBe(10);
    // Pool 1: the havened choice is not offered (cannot pay and stay afloat); M is.
    const poor = board(1);
    runTrace(poor.engine, [["Bob", ids(poor.engine).find((i) => i.startsWith("play:The Rack"))!]]);
    drive(poor.engine, () => ids(poor.engine).some((i) => i.startsWith("choice:The Rack")), undefined, 30);
    expect(ids(poor.engine)).toContain("choice:The Rack:rack:chooseVampire:M");
    expect(ids(poor.engine)).not.toContain("choice:The Rack:rack:chooseVampire:W");
  });

  it("8271.101711: using a card already in play costs no extra pool (KRCG News Radio, havened blocker)", () => {
    const state = threeSeatGame();
    haven(state, "M");
    state.seats[1]!.permanents.push({
      card: { id: "krcg", name: "KRCG News Radio" }, locked: false, usedThisPhase: false,
      statics: {}, tags: ["location"],
    });
    state.seats[1]!.pool = 5;
    Object.assign(find(state, "V1"), { blood: 4 });
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "hunt:V1"]]);
    let used = false;
    drive(e, () => used, (dp) => {
      const ability = dp.options.find((o) => o.id.startsWith("ability:KRCG News Radio") && !o.id.endsWith(":other"));
      if (ability && dp.seat === "Bob") { used = true; return ability.id; }
      return dp.options.find((o) => o.id === "block:M")?.id;
    });
    expect(used).toBe(true);
    expect(state.seats[1]!.pool).toBe(5); // no surcharge, no charge at all
    expect(state.seats[1]!.permanents[0]!.locked).toBe(true);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentIntercept(state, af.actionId, "M")).toBe(1);
  });

  it("8273.101711: contested, it is not burned when the target goes to torpor", () => {
    const state = threeSeatGame();
    haven(state, "M");
    masterPhase(state, "Alice");
    state.seats[0]!.hand.push({ id: "sh", name: "Secure Haven" });
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "play:Secure Haven:-:V1:sh"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    e.decision();
    expect(state.seats[0]!.contested?.map((c) => c.card.id)).toContain("sh");
    expect(state.seats[1]!.contested?.map((c) => c.card.id)).toContain("sh-bob");

    // M (blood 0) blocks a strength-3 hand strike and goes to torpor; the
    // contested copy stays face down, unburned.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") { tf.phase = "minion"; tf.seat = "Alice"; }
    Object.assign(find(state, "M"), { blood: 0 });
    Object.assign(find(state, "V1"), { blood: 4, strength: 3 });
    e.decision();
    torporByCombat(state, e, "M");
    expect(find(state, "M").inTorpor).toBe(true);
    expect(state.seats[1]!.contested?.map((c) => c.card.id)).toContain("sh-bob");
    expect((state.seats[1]!.ashHeap ?? []).some((c) => c.id === "sh-bob")).toBe(false);

    // "…nor will it be burned if it ENTERS PLAY while the target vampire is
    // in torpor": the rival copy is gone, Bob wins the contest, M still torpid.
    state.seats[0]!.contested = [];
    if (tf.kind === "turn") Object.assign(tf, { seat: "Bob", phase: "unlock", unlockDone: false, contestsHandled: [] });
    drive(e, () => find(state, "M").attached.some((a) => a.card.id === "sh-bob"), undefined, 40);
    expect(find(state, "M").inTorpor).toBe(true);
    drive(e, () => false, undefined, 6);
    expect(find(state, "M").attached.some((a) => a.card.id === "sh-bob")).toBe(true);
    expect((state.seats[1]!.ashHeap ?? []).some((c) => c.id === "sh-bob")).toBe(false);
  });
});

describe("Rutor's Hand (101664)", () => {
  /** Play it unopposed; at the damage frame choose pay (immune) or take. */
  function played(level: "basic" | "superior", blood: number, immune: boolean | null) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { tha: level }, blood, capacity: 8 });
    state.seats[0]!.hand.push({ id: "rh", name: "Rutor's Hand" });
    const e = new VtesEngine(state, testRegistry);
    const seen: string[] = [];
    runTrace(e, [["Alice", `play:Rutor's Hand:${level}:V1:rh`]]);
    drive(e, () => state.frames.length === 1, (dp) => {
      seen.push(...dp.options.map((o) => o.id));
      if (immune === true) return dp.options.find((o) => o.id.endsWith(":damageOptOut:pay"))?.id;
      if (immune === false) return dp.options.find((o) => o.id.endsWith(":damageOptOut:take"))?.id;
      return undefined;
    }, 120);
    return { state, engine: e, seen };
  }

  it("8237.101664: stolen, the Hand gives no extra unlock until the new controller begins a turn with it", () => {
    const { state, engine } = played("superior", 8, true);
    const entry = find(state, "V1").attached.find((a) => a.card.id === "rh")!;
    entry.locked = false; // the card itself is ready to lock
    engine.decision();
    expect(ids(engine)).toContain("ability:Rutor's Hand:rh:unlock"); // Alice, same turn she played it

    engine.emit({ type: "ControlChanged", target: "minion", id: "V1", from: "Alice", to: "Bob" });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("fixture");
    // Bob's minion phase, but his turn began BEFORE the steal.
    tf.seat = "Bob"; tf.phase = "minion";
    engine.decision();
    expect(engine.decision()?.seat).toBe("Bob");
    expect(ids(engine)).not.toContain("ability:Rutor's Hand:rh:unlock");

    // Bob begins a turn with vampire and Hand under his control: armed.
    engine.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    tf.turnNumber = 2;
    engine.decision();
    expect(ids(engine)).toContain("ability:Rutor's Hand:rh:unlock");
    runTrace(engine, [["Bob", "ability:Rutor's Hand:rh:unlock"]]);
    expect(find(state, "V1").locked).toBe(false);
    expect(entry.locked).toBe(true);
  });
});

describe("contracts: the granted action requires the printed clan (G00138, LSJ 20080604)", () => {
  for (const [name, clan] of [
    ["Priority Contract", "Banu Haqim"],
    ["Contract", "Banu Haqim"],
    ["Dirty Contract", "Samedi"],
  ] as const) {
    it(`${name}: only the chosen ${clan} may take it, at exactly +1 stealth`, () => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { clan });
      state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan }));
      find(state, "W").attached.push({
        card: { id: "pc", name }, controller: "Alice", locked: false, usedThisPhase: false,
        statics: {}, tags: [name, "contract"], chosen: "V1",
      });
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine)).toContain(`act:${name}:pc:rush:V1:W`);
      expect(ids(engine)).not.toContain(`act:${name}:pc:rush:V2:W`);
      runTrace(engine, [["Alice", `act:${name}:pc:rush:V1:W`]]);
      const action = state.frames.find((f) => f.kind === "action");
      if (action?.kind !== "action") throw new Error("no rush action");
      expect(action.grantRequires).toEqual({ clans: [clan] });
      expect(currentStealth(state, action.actionId)).toBe(1);
    });
  }
});
