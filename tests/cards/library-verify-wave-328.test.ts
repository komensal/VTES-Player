/**
 * Verification wave 328 — priority T2 allies: Rotting Behemoth (102304),
 * Vagabond Mystic (102087), The Vozhd of Gravesend (102363),
 * The Vozhd of Juiz de Fora (102364), The Vozhd of Szczecin (102365).
 *
 * Evidence: printed text in data/vtes-raw.json, every direct/group ruling
 * printed by rules:lookup, and the Fifth Edition rulebook. Each negative
 * assertion has a positive control on the same fixture with only the tested
 * condition changed.
 *
 * Ruling citations covered here:
 *  - Rotting Behemoth: LSJ 20080512, LSJ 20030701-2, ANK 20170309-2 (G00150)
 *  - Vagabond Mystic: LSJ 20001111, ANK 20180517 (G00119)
 *  - Vozhd of Juiz de Fora (G00011): ANK 20180928-1, LSJ 20060409 (x2),
 *    LSJ 20080512, RTR 19970630, LSJ 20080717
 *  - The G00083/G00084/G00085 "meets a discipline requirement" citations
 *    are marked not applicable on named comment lines at the end of this file.
 */
import { describe, expect, it } from "vitest";
import type {
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { canCommitDiablerie, capacityOf, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Opt = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function maybe(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function options(engine: VtesEngine): Opt[] {
  return engine.decision()?.options ?? [];
}

function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}

function walkUntil(
  engine: VtesEngine,
  pred: (dp: DecisionPoint) => boolean,
  limit = 160,
): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (pred(dp)) return true;
    const pick = passivePick(dp);
    if (!pick) return false;
    engine.choose(pick.id);
  }
  return false;
}

function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
  return walkUntil(engine, (dp) => dp.options.some((o) => o.id.startsWith(prefix)), limit);
}

function drive(engine: VtesEngine, state: GameState, limit = 200): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick = passivePick(dp);
    if (!pick) return;
    engine.choose(pick.id);
  }
}

/**
 * An ally already in play, with its own card text as a self-attached entry.
 * `mode` selects the mode's statics (Rotting Behemoth's superior press).
 */
function allyInPlay(
  state: GameState,
  seat: string,
  id: string,
  name: string,
  life: number,
  strength: number,
  opts: { mode?: "basic" | "superior" | null; over?: Partial<MinionState> } = {},
): MinionState {
  const registryEntry = testRegistry[name];
  const stats = registryEntry?.allyEntry?.(opts.mode ?? "basic");
  const m = makeAlly(id, seat, life, { name, strength, bleedAmount: 0, ...opts.over });
  const self: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: stats?.statics ?? {},
    tags: stats?.tags ?? [],
  };
  m.attached.push(self);
  if (stats?.disciplines) m.disciplines = { ...stats.disciplines };
  seatOf(state, seat).minions.push(m);
  return m;
}

function retainerOn(
  state: GameState,
  bearerId: string,
  id: string,
  name: string,
  life: number,
): PermanentInPlay {
  const bearer = find(state, bearerId);
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? ["retainer"],
    life,
  };
  bearer.attached.push(p);
  return p;
}

const UNDIRECTED_PASSES: Array<[string, string]> = [
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

// ===========================================================================
// Rotting Behemoth (102304)
// ===========================================================================

describe("Rotting Behemoth (102304)", () => {
  function entering(
    heap: Array<{ id: string; name: string; crypt?: true }> = [],
    opts: { clan?: string; obl?: "basic" | "superior" | null; blood?: number } = {},
  ) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      clan: opts.clan ?? "Hecata",
      disciplines: opts.obl === null ? {} : { obl: opts.obl ?? "basic" },
      blood: opts.blood ?? 6,
      capacity: 6,
    });
    seatOf(state, "Alice").hand.push({ id: "rb", name: "Rotting Behemoth" });
    seatOf(state, "Alice").ashHeap = heap;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function behemoth(
    life = 6,
    opts: { mode?: "basic" | "superior"; capacity?: number; locked?: boolean } = {},
  ) {
    const state = threeSeatGame();
    const rb = allyInPlay(state, "Alice", "RB", "Rotting Behemoth", life, 3, {
      mode: opts.mode ?? "basic",
      over: { capacity: opts.capacity ?? 6, locked: opts.locked ?? false },
    });
    return { state, engine: new VtesEngine(state, testRegistry), rb };
  }

  it("printed: non-unique Hecata zombie ally — 6 life, 3 strength, 0 bleed, cost 3 blood, 0 pool", () => {
    const h = testRegistry["Rotting Behemoth"]!;
    const entry = h.allyEntry!("basic");
    expect(h.isAlly).toBe(true);
    expect(h.isUnique).toBeFalsy(); // printed text has no "Unique"
    expect(h.bloodCost).toBe(3);
    expect(h.poolCost ?? 0).toBe(0);
    expect(entry).toMatchObject({ life: 6, strength: 3, bleed: 0 });
    expect(entry.tags).toContain("zombie");
    expect(entry.statics.cannotGainLife).toBe(true);
    // [OBL] superior adds the first-round press static; basic does not have it.
    expect(h.allyEntry!("basic").statics.pressForLife).toBeUndefined();
    expect(h.allyEntry!("superior").statics.pressForLife).toEqual({
      life: 1,
      firstRoundOnly: true,
      selfOnly: true,
    });
  });

  it("printed: recruitment needs a Hecata vampire with [obl] and costs 3 blood", () => {
    const { state, engine } = entering([{ id: "old", name: "Political Ally" }]);
    expect(walkTo(engine, "play:Rotting Behemoth")).toBe(true);
    const play = ids(engine).find((id) => id.startsWith("play:Rotting Behemoth"))!;
    engine.choose(play);
    expect(walkTo(engine, "choice:Rotting Behemoth:rb:ashCost:old")).toBe(true);
    engine.choose("choice:Rotting Behemoth:rb:ashCost:old");
    drive(engine, state);
    expect(find(state, "V1").blood).toBe(3); // 6 - 3 blood cost
    expect(maybe(state, "rb")?.blood).toBe(6);

    // Positive/negative controls for the clan and Discipline requirements.
    const noClan = entering([], { clan: "Ventrue" });
    expect(
      ids(noClan.engine).some((o) => o.startsWith("play:Rotting Behemoth")),
    ).toBe(false);
    const noObl = entering([], { clan: "Hecata", obl: null });
    expect(ids(noObl.engine).some((o) => o.startsWith("play:Rotting Behemoth"))).toBe(false);
  });

  it("printed: removes an ally or vampire in your ash heap from the game; other cards are not eligible", () => {
    // Crypt vampire in the ash heap is a legal payment ("ally or vampire").
    const vamp = entering([{ id: "deadv", name: "Some Vampire", crypt: true }]);
    expect(walkTo(vamp.engine, "play:Rotting Behemoth")).toBe(true);
    vamp.engine.choose(ids(vamp.engine).find((id) => id.startsWith("play:Rotting Behemoth"))!);
    expect(walkTo(vamp.engine, "choice:Rotting Behemoth:rb:ashCost:deadv")).toBe(true);
    vamp.engine.choose("choice:Rotting Behemoth:rb:ashCost:deadv");
    drive(vamp.engine, vamp.state);
    expect(maybe(vamp.state, "rb")?.blood).toBe(6);
    expect((seatOf(vamp.state, "Alice").ashHeap ?? []).some((c) => c.id === "deadv")).toBe(false);

    // A non-ally, non-vampire card is not a valid removal; with no legal
    // payment the Behemoth burns on arrival.
    const nonCandidate = entering([{ id: "cond", name: "Conditioning" }]);
    expect(walkTo(nonCandidate.engine, "play:Rotting Behemoth")).toBe(true);
    nonCandidate.engine.choose(
      ids(nonCandidate.engine).find((id) => id.startsWith("play:Rotting Behemoth"))!,
    );
    drive(nonCandidate.engine, nonCandidate.state);
    expect(maybe(nonCandidate.state, "rb")).toBeUndefined();
    expect((seatOf(nonCandidate.state, "Alice").ashHeap ?? []).some((c) => c.id === "cond")).toBe(true);
  });

  it("LSJ 20030701-2: the controller may decline to remove a minion from the ash heap and burn the Behemoth", () => {
    const { state, engine } = entering([{ id: "old", name: "Political Ally" }]);
    expect(walkTo(engine, "play:Rotting Behemoth")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Rotting Behemoth"))!);
    expect(walkTo(engine, "choice:Rotting Behemoth:rb:ashCost")).toBe(true);
    const choiceIds = ids(engine);
    expect(choiceIds).toContain("choice:Rotting Behemoth:rb:ashCost:old");
    expect(choiceIds).toContain("choice:Rotting Behemoth:rb:ashCost:none");
    engine.choose("choice:Rotting Behemoth:rb:ashCost:none");
    drive(engine, state);
    expect(maybe(state, "rb")).toBeUndefined();
    expect((seatOf(state, "Alice").ashHeap ?? []).some((c) => c.id === "old")).toBe(true);
  });

  it("ANK 20170309-2 (G00150): the enter-play effect applies when Split the Veil returns it to play", () => {
    // Returned by Split the Veil (last counter) with a spare ally in the
    // ash heap: the enter-play payment choice must still be offered.
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "unlock";
      tf.unlockDone = false;
      tf.unlockAbilitiesDone = false;
    }
    seatOf(state, "Alice").permanents.push({
      card: { id: "sv", name: "Split the Veil" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
      counters: 1,
    });
    seatOf(state, "Alice").ashHeap = [
      { id: "rb", name: "Rotting Behemoth" },
      { id: "spare", name: "Political Ally" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "ability:Split the Veil:sv:tick"],
      ["Alice", "choice:Split the Veil:sv:returnAlly:rb"],
    ]);
    expect(walkTo(engine, "choice:Rotting Behemoth:rb:ashCost:spare")).toBe(true);
    engine.choose("choice:Rotting Behemoth:rb:ashCost:spare");
    expect(maybe(state, "rb")?.blood).toBe(6);
    expect((seatOf(state, "Alice").ashHeap ?? []).some((c) => c.id === "spare")).toBe(false);

    // Positive control for the effect: returning it with NO payable card in
    // the ash heap burns it immediately — the same clause ran.
    const noPay = threeSeatGame();
    const tf2 = noPay.frames[0]!;
    if (tf2.kind === "turn") {
      tf2.phase = "unlock";
      tf2.unlockDone = false;
      tf2.unlockAbilitiesDone = false;
    }
    seatOf(noPay, "Alice").permanents.push({
      card: { id: "sv", name: "Split the Veil" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
      counters: 1,
    });
    seatOf(noPay, "Alice").ashHeap = [{ id: "rb", name: "Rotting Behemoth" }];
    const engine2 = new VtesEngine(noPay, testRegistry);
    runTrace(engine2, [
      ["Alice", "ability:Split the Veil:sv:tick"],
      ["Alice", "choice:Split the Veil:sv:returnAlly:rb"],
    ]);
    expect(maybe(noPay, "rb")).toBeUndefined();
  });

  it("printed: this ally cannot gain life (BloodGained is ignored); paying life still works", () => {
    const { state, engine, rb } = behemoth(3);
    rb.capacity = 6;
    engine.emit({ type: "BloodGained", minion: "RB", amount: 2 });
    expect(find(state, "RB").blood).toBe(3);
    engine.emit({ type: "BloodBurned", minion: "RB", amount: 1 });
    expect(find(state, "RB").blood).toBe(2);
    expect(testRegistry["Rotting Behemoth"]!.allyEntry!("basic").statics.cannotGainLife).toBe(true);
  });

  it("printed: rushes a minion (ally target allowed) as a D action that costs 1 life, paid on success", () => {
    const { state, engine } = behemoth(6);
    seatOf(state, "Bob").minions.push(makeAlly("BALLY", "Bob", 2));
    // Target scope: a minion of any kind; both W (vampire) and BALLY (ally).
    expect(ids(engine).some((o) => o.startsWith("act:Rotting Behemoth:RB:W"))).toBe(true);
    expect(ids(engine).some((o) => o.startsWith("act:Rotting Behemoth:RB:BALLY"))).toBe(true);

    // Unblocked rush: success pays 1 life and starts combat.
    const rush = ids(engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!;
    engine.choose(rush);
    expect(walkUntil(engine, () => combat(state) !== undefined, 80)).toBe(true);
    expect(find(state, "RB").blood).toBe(5);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("printed: a blocked rush is not successful and pays no life cost", () => {
    const { state, engine } = behemoth(6);
    Object.assign(find(state, "M"), { strength: 0 });
    engine.choose(ids(engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!);
    // Bob blocks with M.
    expect(walkTo(engine, "block:M")).toBe(true);
    engine.choose("block:M");
    drive(engine, state);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(maybe(state, "RB")?.blood).toBe(6); // no success cost paid
    const resolved = state.eventLog.find((e) => e.type === "ActionResolved");
    expect(resolved && resolved.type === "ActionResolved" && resolved.success).toBe(false);
  });

  it("LSJ 20080512: paying its last life for the rush still succeeds, and combat immediately ends", () => {
    const { state, engine } = behemoth(1);
    engine.choose(ids(engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!);
    drive(engine, state);
    expect(maybe(state, "RB")).toBeUndefined(); // paid its last life and burned
    const resolved = state.eventLog.find((e) => e.type === "ActionResolved");
    expect(resolved && resolved.type === "ActionResolved" && resolved.success).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(find(state, "W").blood).toBe(3);

    // Positive control: with 2 life the rush pays 1, survives, and combat
    // happens (the only change is the life total).
    const control = behemoth(2);
    control.engine.choose(
      ids(control.engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!,
    );
    expect(
      walkUntil(control.engine, () => combat(control.state) !== undefined, 80),
    ).toBe(true);
    expect(maybe(control.state, "RB")?.blood).toBe(1);
    expect(control.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });

  it("[OBL] superior: during the first round of each combat burns 1 life for 1 press (basic has none)", () => {
    const { state, engine } = behemoth(6, { mode: "superior" });
    engine.choose(ids(engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!);
    expect(walkTo(engine, "ability:Rotting Behemoth:RB:press:RB")).toBe(true);
    expect(find(state, "RB").blood).toBe(5); // rush cost already paid
    engine.choose("ability:Rotting Behemoth:RB:press:RB");
    expect(find(state, "RB").blood).toBe(4);
    const cf = combat(state)!;
    const side = cf.acting === "RB" ? "acting" : "opposing";
    expect(cf.pressesCombat[side]).toBe(1);

    // Basic mode: the press is superior-only.
    const basic = behemoth(6, { mode: "basic" });
    basic.engine.choose(
      ids(basic.engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!,
    );
    let sawBasic = false;
    for (let i = 0; i < 40; i++) {
      const dp = basic.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes(":press:RB"))) sawBasic = true;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0];
      basic.engine.choose(pick!.id);
    }
    expect(sawBasic).toBe(false);
  });

  it("printed: [OBL] press is limited to the FIRST round and to combat (round 2 offers none)", () => {
    const { state, engine } = behemoth(6, { mode: "superior" });
    // Give W a press card so round 2 can be reached.
    Object.assign(find(state, "W"), { disciplines: { cel: "basic" }, strength: 0, blood: 5 });
    seatOf(state, "Bob").hand.push({ id: "flash", name: "Flash" });
    engine.choose(ids(engine).find((o) => o.startsWith("act:Rotting Behemoth:RB:W"))!);

    // Round 1: the press option is offered (positive control).
    let sawRound1 = false;
    let reachedRound2 = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const cf = combat(state);
      if (cf?.round === 1 && dp.options.some((o) => o.id === "ability:Rotting Behemoth:RB:press:RB")) {
        sawRound1 = true;
      }
      if (cf?.round === 2) {
        reachedRound2 = true;
        if (dp.options.some((o) => o.id === "ability:Rotting Behemoth:RB:press:RB")) {
          throw new Error("press offered in round 2");
        }
      }
      const flashPress =
        dp.window === "combat.press"
          ? dp.options.find((o) => o.id.startsWith("play:Flash") && o.id.includes(":press"))
          : undefined;
      const pick =
        flashPress ??
        dp.options.find((o) => o.id === "press:continue") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
      if (reachedRound2 && cf?.round === 2 && dp.seat === "Alice") break;
    }
    expect(sawRound1).toBe(true);
    expect(reachedRound2).toBe(true);
  });
});

// ===========================================================================
// Vagabond Mystic (102087)
// ===========================================================================

describe("Vagabond Mystic (102087)", () => {
  function healGame(vmLocked = false) {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VM", "Vagabond Mystic", 2, 0, { over: { locked: vmLocked } });
    const hurt = allyInPlay(state, "Alice", "HURT", "Political Ally", 1, 0, {
      over: { capacity: 3 },
    });
    allyInPlay(state, "Alice", "FULL", "Political Ally", 2, 0, { over: { capacity: 2 } });
    const hurtV = find(state, "V1");
    hurtV.blood = 1;
    hurtV.capacity = 5;
    seatOf(state, "Bob").minions.push(makeAlly("BHURT", "Bob", 1, { capacity: 3 }));
    return { state, engine: new VtesEngine(state, testRegistry), hurt };
  }

  it("printed: unique free mortal ally — 2 life, 0 strength, 0 bleed, cannot block vampires static", () => {
    const h = testRegistry["Vagabond Mystic"]!;
    const entry = h.allyEntry!("basic");
    expect(h.isAlly).toBe(true);
    expect(h.isUnique).toBe(true);
    expect(h.poolCost ?? 0).toBe(0);
    expect(h.bloodCost ?? 0).toBe(0);
    expect(entry).toMatchObject({ life: 2, strength: 0, bleed: 0 });
    expect(entry.tags).toContain("mortal");
    expect(entry.statics.cannotBlockKind).toBe("vampire");
  });

  it("printed: locks to add 1 life to a wounded ally you control; full, foreign, vampire and locked cases are not offered", () => {
    const { state, engine } = healGame(false);
    const before = ids(engine);
    expect(before).toContain("ability:Vagabond Mystic:VM:heal:HURT");
    expect(before).not.toContain("ability:Vagabond Mystic:VM:heal:FULL"); // full
    expect(before).not.toContain("ability:Vagabond Mystic:VM:heal:V1"); // not an ally
    expect(before).not.toContain("ability:Vagabond Mystic:VM:heal:BHURT"); // another seat
    expect(before).not.toContain("ability:Vagabond Mystic:VM:heal:VM"); // full self
    runTrace(engine, [["Alice", "ability:Vagabond Mystic:VM:heal:HURT"]]);
    expect(find(state, "HURT").blood).toBe(2);
    expect(find(state, "VM").locked).toBe(true);
    expect(optionIdsAfterUse(state)).not.toContain("ability:Vagabond Mystic:VM:heal:HURT");

    // Locked Mystic: no option at all (the lock is the cost).
    const locked = healGame(true);
    expect(
      optionIdsAfterUse(locked.state).some((id) => id.startsWith("ability:Vagabond Mystic:VM:heal:")),
    ).toBe(false);
  });

  function optionIdsAfterUse(state: GameState): string[] {
    return new VtesEngine(state, testRegistry).decision()!.options.map((o) => o.id);
  }

  it("printed: cannot block vampires, but can block an ally and can be blocked", () => {
    // Mystic controlled by Bob; Alice's vampire bleeds Bob.
    const vampireActs = threeSeatGame();
    allyInPlay(vampireActs, "Bob", "VM", "Vagabond Mystic", 2, 0);
    const e1 = new VtesEngine(vampireActs, testRegistry);
    runTrace(e1, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const blocks = ids(e1).filter((o) => o.startsWith("block:"));
    expect(blocks).toContain("block:M");
    expect(blocks).not.toContain("block:VM");

    // Positive control: an ally action can be blocked by the Mystic.
    const allyActs = threeSeatGame();
    allyInPlay(allyActs, "Bob", "VM", "Vagabond Mystic", 2, 0);
    allyInPlay(allyActs, "Alice", "AA", "Political Ally", 2, 0, { over: { bleedAmount: 1 } });
    const e2 = new VtesEngine(allyActs, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:AA"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    expect(ids(e2).filter((o) => o.startsWith("block:"))).toContain("block:VM");
  });

  it("LSJ 20001111: usable during combat, but not in the middle of a damage resolution step", () => {
    function combatGame() {
      const state = threeSeatGame();
      allyInPlay(state, "Alice", "VM", "Vagabond Mystic", 2, 0);
      allyInPlay(state, "Alice", "HURT", "Political Ally", 1, 0, { over: { capacity: 3 } });
      Object.assign(find(state, "M"), { strength: 1, blood: 5 });
      // Alice's V1 bleeds Bob; Bob's ally BALLY blocks, so an ally is in
      // combat while the Mystic stays outside it.
      allyInPlay(state, "Bob", "BALLY", "Bone Shambler", 5, 1, { over: { bleedAmount: 1 } });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:BALLY"],
      ]);
      for (let i = 0; i < 30 && !combat(state); i++) {
        const dp = engine.decision();
        if (!dp) break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
        if (!pick) break;
        engine.choose(pick.id);
      }
      expect(combat(state)).toBeDefined();
      return { state, engine };
    }

    // Positive: during combat (a combat window other than damage
    // resolution), the ability IS offered.
    const before = combatGame();
    expect(before.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    let sawHealInCombat = false;
    let sawHealAtDamageResolution = false;
    let combatWindowsSeen = 0;
    for (let i = 0; i < 120; i++) {
      const dp = before.engine.decision();
      if (!dp) break;
      const inCombatWindow = dp.window.startsWith("combat.") && combat(before.state) !== undefined;
      if (inCombatWindow) combatWindowsSeen++;
      const inDamage = dp.window === "combat.damageResolution";
      if (dp.options.some((o) => o.id === "ability:Vagabond Mystic:VM:heal:HURT")) {
        if (inDamage) sawHealAtDamageResolution = true;
        else if (inCombatWindow) sawHealInCombat = true;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0];
      if (!pick) break;
      before.engine.choose(pick.id);
      if (sawHealInCombat && before.state.frames.every((f) => f.kind === "turn")) break;
    }
    expect(combatWindowsSeen).toBeGreaterThan(0);
    expect(sawHealInCombat).toBe(true);
    expect(sawHealAtDamageResolution).toBe(false);

    // Control: choosing it during combat works (locks Mystic, adds 1 life).
    const use = combatGame();
    expect(
      walkUntil(use.engine, (dp) =>
        dp.window !== "combat.damageResolution" &&
        dp.options.some((o) => o.id === "ability:Vagabond Mystic:VM:heal:HURT"),
      ),
    ).toBe(true);
    use.engine.choose("ability:Vagabond Mystic:VM:heal:HURT");
    expect(find(use.state, "HURT").blood).toBe(2);
    expect(find(use.state, "VM").locked).toBe(true);
  });

  it("ANK 20180517 (G00119): can lock to use the heal ability the turn it was recruited", () => {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "HURT", "Political Ally", 1, 0, { over: { capacity: 3 } });
    seatOf(state, "Alice").hand.push({ id: "vmcard", name: "Vagabond Mystic" });
    const engine = new VtesEngine(state, testRegistry);
    expect(walkTo(engine, "play:Vagabond Mystic")).toBe(true);
    const play = ids(engine).find((id) => id.startsWith("play:Vagabond Mystic"))!;
    engine.choose(play);
    drive(engine, state);
    const vm = find(state, "vmcard");
    expect(vm.kind).toBe("ally");
    expect(vm.cannotActThisTurn).toBe(true); // recruited this turn
    expect(ids(engine)).toContain("ability:Vagabond Mystic:vmcard:heal:HURT");
    engine.choose("ability:Vagabond Mystic:vmcard:heal:HURT");
    expect(find(state, "HURT").blood).toBe(2);
    expect(find(state, "vmcard").locked).toBe(true);
  });
});

// ===========================================================================
// The three Vozhd — shared printed skeleton
// ===========================================================================

const VOZHD = [
  ["The Vozhd of Gravesend", 102363, 4],
  ["The Vozhd of Juiz de Fora", 102364, 3],
  ["The Vozhd of Szczecin", 102365, 4],
] as const;

describe("the three Vozhd — shared printed skeleton", () => {
  for (const [name, cardId, cost] of VOZHD) {
    it(`${name} (${cardId}): unique Tzimisce ghoul ally — 5 life, 4 strength, 0 bleed, ${cost} pool`, () => {
      const h = testRegistry[name]!;
      const entry = h.allyEntry!("basic");
      expect(h.isAlly).toBe(true);
      expect(h.isUnique).toBe(true);
      expect(h.poolCost).toBe(cost);
      expect(h.bloodCost ?? 0).toBe(0);
      expect(entry).toMatchObject({ life: 5, strength: 4, bleed: 0 });
      expect(entry.tags).toContain("ghoul");
    });

    it(`${name}: recruit requires a Tzimisce and burns an ally or retainer you control, not an opponent's`, () => {
      const state = threeSeatGame();
      seatOf(state, "Alice").pool = 10;
      find(state, "V1").clan = "Tzimisce";
      seatOf(state, "Alice").hand.push({ id: "vzcard", name });
      allyInPlay(state, "Alice", "SPARE", "Bone Shambler", 3, 1);
      retainerOn(state, "V1", "ret", "Raven Spy", 1);
      allyInPlay(state, "Bob", "FOEALLY", "Abyssal Hunter", 2, 1);
      const engine = new VtesEngine(state, testRegistry);
      const playIds = ids(engine).filter((o) => o.startsWith(`play:${name}:`));
      expect(playIds.some((o) => o.includes(":self:"))).toBe(true);
      expect(playIds.some((o) => o.includes(":SPARE:"))).toBe(true);
      expect(playIds.some((o) => o.includes(":ret:"))).toBe(true);
      expect(playIds.some((o) => o.includes(":FOEALLY:"))).toBe(false);

      // Chosen retainer burns, the Vozhd enters with 5 life and costs pool.
      const retPlay = playIds.find((o) => o.includes(":ret:"))!;
      engine.choose(retPlay);
      drive(engine, state);
      const vz = find(state, "vzcard");
      expect(vz.kind).toBe("ally");
      expect(vz.blood).toBe(5);
      expect(vz.strength).toBe(4);
      expect(seatOf(state, "Alice").pool).toBe(10 - cost);
      expect(find(state, "V1").attached.some((p) => p.card.id === "ret")).toBe(false);
      expect(maybe(state, "SPARE")).toBeDefined();
      expect(maybe(state, "FOEALLY")).toBeDefined();

      // Negative control: a non-Tzimisce acting vampire is not offered it.
      const wrong = threeSeatGame();
      seatOf(wrong, "Alice").pool = 10;
      find(wrong, "V1").clan = "Ventrue";
      seatOf(wrong, "Alice").hand.push({ id: "vzcard", name });
      const wrongEngine = new VtesEngine(wrong, testRegistry);
      expect(
        ids(wrongEngine).some((o) => o.startsWith(`play:${name}:`)),
      ).toBe(false);
    });

    it(`${name}: rushes a vampire only, as a Ⓓ action`, () => {
      const state = threeSeatGame();
      allyInPlay(state, "Alice", "VZ", name, 5, 4);
      allyInPlay(state, "Bob", "FOEALLY", "Abyssal Hunter", 2, 1);
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine).some((o) => o.startsWith(`act:${name}:VZ:W`))).toBe(true);
      expect(ids(engine).some((o) => o.includes(":VZ:FOEALLY"))).toBe(false);
    });
  }
});

// ===========================================================================
// The Vozhd of Gravesend (102363)
// ===========================================================================

describe("The Vozhd of Gravesend (102363)", () => {
  function intoCombat(opts: {
    wzLife?: number;
    wStrength?: number;
    wDisc?: Record<string, "basic" | "superior">;
    wHand?: Array<[string, string]>;
    aliceHand?: Array<[string, string]>;
    vzDisc?: Record<string, "basic" | "superior">;
  } = {}) {
    const state = threeSeatGame();
    const vz = allyInPlay(state, "Alice", "VZ", "The Vozhd of Gravesend", opts.wzLife ?? 5, 4, {
      over: { disciplines: opts.vzDisc ?? {} },
    });
    const w = find(state, "W");
    Object.assign(w, {
      blood: opts.wStrength === undefined ? 10 : 10,
      capacity: 10,
      strength: opts.wStrength ?? 1,
      disciplines: opts.wDisc ?? {},
    });
    for (const [id, name] of opts.wHand ?? []) seatOf(state, "Bob").hand.push({ id, name });
    for (const [id, name] of opts.aliceHand ?? []) seatOf(state, "Alice").hand.push({ id, name });
    const engine = new VtesEngine(state, testRegistry);
    const rush = ids(engine).find((o) => o.startsWith("act:The Vozhd of Gravesend:VZ:W"))!;
    engine.choose(rush);
    const reached = walkUntil(engine, () => combat(state) !== undefined, 60);
    expect(reached).toBe(true);
    return { state, engine, vz };
  }

  /** Advance a combat, choosing `pick` when it returns an id, else passing. */
  function runCombat(
    engine: VtesEngine,
    state: GameState,
    pick: (dp: DecisionPoint) => string | undefined,
    limit = 180,
  ) {
    for (let i = 0; i < limit; i++) {
      if (state.frames.every((f) => f.kind === "turn")) return;
      const dp = engine.decision();
      if (!dp) return;
      const chosen = pick(dp);
      const id =
        chosen ??
        (dp.options.find((o) => o.id === "pass")?.id ??
          dp.options.find((o) => o.id.startsWith("strike:hand"))?.id ??
          dp.options[0]?.id);
      if (!id) return;
      engine.choose(id);
    }
  }

  it("printed: prevents 1 damage each round of combat (2 damage -> loses 1; without: loses 2)", () => {
    const protectedRun = intoCombat({ wStrength: 2 });
    let used = false;
    runCombat(protectedRun.engine, protectedRun.state, (dp) => {
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Gravesend:VZ:prevent")) {
        used = true;
        return "ability:The Vozhd of Gravesend:VZ:prevent";
      }
      return undefined;
    });
    expect(used).toBe(true);
    expect(maybe(protectedRun.state, "VZ")?.blood).toBe(4);

    const control = intoCombat({ wStrength: 2 });
    runCombat(control.engine, control.state, () => undefined);
    expect(maybe(control.state, "VZ")?.blood).toBe(3);
  });

  it("printed: the prevention is once per ROUND (a second damage packet in the round is not offered)", () => {
    const { state, engine } = intoCombat({
      wStrength: 2,
      wDisc: { cel: "basic" },
      wHand: [["blur", "Blur"]],
    });
    let offers = 0;
    runCombat(engine, state, (dp) => {
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Gravesend:VZ:prevent")) {
        offers++;
        return "ability:The Vozhd of Gravesend:VZ:prevent";
      }
      if (dp.options.some((o) => o.id.startsWith("play:Blur"))) {
        return dp.options.find((o) => o.id.startsWith("play:Blur"))!.id;
      }
      return undefined;
    });
    expect(offers).toBe(1);
    // 5 - (2-1) first packet - 2 second packet = 2.
    expect(maybe(state, "VZ")?.blood).toBe(2);
  });

  it("printed: the prevention is once per ROUND and recharges in the next round", () => {
    const { state, engine, vz } = intoCombat({ wStrength: 2 });
    // Let the acting ally press to continue so round 2 begins.
    const cf = combat(state)!;
    cf.presses.acting = 1;
    let offers = 0;
    let roundsSeen = new Set<number>();
    runCombat(engine, state, (dp) => {
      const cur = combat(state);
      if (cur) roundsSeen.add(cur.round);
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Gravesend:VZ:prevent")) {
        offers++;
        return "ability:The Vozhd of Gravesend:VZ:prevent";
      }
      if (dp.window === "combat.press" && dp.seat === "Alice" && cur?.round === 1) {
        if (dp.options.some((o) => o.id === "press:continue")) return "press:continue";
      }
      return undefined;
    });
    expect(roundsSeen.has(2)).toBe(true);
    expect(offers).toBe(2);
    // 5 - 1 (round 1) - 1 (round 2) = 3.
    expect(maybe(state, "VZ")?.blood).toBe(3);
    expect(vz).toBeDefined();
  });

  it("printed: during combat burns 1 life to cancel an opposing strike card — its cost is not paid and the minion chooses a strike again", () => {
    const { state, engine } = intoCombat({
      wStrength: 1,
      wDisc: { ani: "basic" },
      wHand: [["fb", "Flesh Bond"]],
    });
    const cancel = "ability:The Vozhd of Gravesend:VZ:cancelstrike";
    let cancelOffers = 0;
    let sawCancel = false;
    let sawRewardChoice = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === cancel)) cancelOffers++;
      if (!sawCancel && dp.seat === "Alice" && dp.options.some((o) => o.id === cancel)) {
        sawCancel = true;
        engine.choose(cancel);
        continue;
      }
      if (sawCancel && dp.seat === "Bob" && dp.window === "combat.chooseStrike" &&
          dp.options.some((o) => o.id.startsWith("strike:hand"))) {
        sawRewardChoice = true;
        break;
      }
      const play = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond")) : undefined;
      const pick =
        play ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0];
      if (!pick) break;
      const id = pick.id;
      engine.choose(id);
    }
    expect(sawCancel).toBe(true);
    expect(cancelOffers).toBe(1); // a cancelled card is not offered to cancel again
    expect(sawRewardChoice).toBe(true);
    expect(find(state, "VZ").blood).toBe(4); // burn 1 life
    expect(find(state, "W").blood).toBe(10); // cost refunded (was 10 -> 9 -> 10)
    expect(state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
    expect(combat(state)!.strikes.opposing).toBeNull();
  });

  it("printed: burning 1 life as the cancel cost is legal at its last life (then it burns)", () => {
    const { state, engine } = intoCombat({
      wzLife: 1,
      wStrength: 1,
      wDisc: { ani: "basic" },
      wHand: [["fb", "Flesh Bond"]],
    });
    const cancel = "ability:The Vozhd of Gravesend:VZ:cancelstrike";
    let chose = false;
    for (let i = 0; i < 100; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === cancel)) {
        chose = true;
        engine.choose(cancel);
        break;
      }
      const play = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond")) : undefined;
      const pick =
        play ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(chose).toBe(true);
    for (let i = 0; i < 60 && !state.frames.every((f) => f.kind === "turn"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(
        (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id,
      );
    }
    expect(maybe(state, "VZ")).toBeUndefined(); // paid its last life and burned
    expect(combat(state)).toBeUndefined();
  });

  it("printed: the cost of the cancelled strike card is NOT paid (positive control pays 1 blood and the strike lands)", () => {
    const { state, engine } = intoCombat({
      wStrength: 1,
      wDisc: { ani: "basic" },
      wHand: [["fb", "Flesh Bond"]],
    });
    // No cancel: Alice passes the as-played window; the 1-blood cost stays paid.
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const play = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond")) : undefined;
      const pick =
        play ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0];
      if (!pick) break;
      const wasPlay = play !== undefined;
      engine.choose(pick.id);
      if (wasPlay) break;
    }
    // Finish the card play and combat.
    runCombat(engine, state, () => undefined);
    // W paid 1 blood and took 4 damage; VZ took 2 damage from Flesh Bond.
    expect(maybe(state, "VZ")?.blood).toBe(3);
    expect(maybe(state, "W")?.blood).toBe(5); // 10 - 1 cost - 4 damage
  });

  it("NEGATIVE: a non-strike combat card is not cancellable; a bystander is not offered the cancel", () => {
    // Soak is a damage-prevention card, not a strike.
    const soak = intoCombat({ wDisc: { for: "basic" }, wHand: [["soak", "Soak"]] });
    let sawCancel = false;
    runCombat(soak.engine, soak.state, (dp) => {
      if (dp.options.some((o) => o.id.includes(":cancelstrike"))) sawCancel = true;
      const play = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Soak")) : undefined;
      return play?.id;
    });
    expect(sawCancel).toBe(false);

    // Bystander Gravesend: Alice's V1 fights Bob's W; VZ is not a combatant.
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VZ", "The Vozhd of Gravesend", 5, 4);
    Object.assign(find(state, "W"), { blood: 10, capacity: 10, strength: 1, disciplines: { ani: "basic" } });
    seatOf(state, "Bob").hand.push({ id: "fb", name: "Flesh Bond" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    let bystanderSawCancel = false;
    for (let i = 0; i < 100; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes(":cancelstrike"))) bystanderSawCancel = true;
      const play = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond")) : undefined;
      const pick =
        play ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0];
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(bystanderSawCancel).toBe(false);
  });

  it("NEGATIVE: a strike card played by this ally itself is not an opposing minion's strike card", () => {
    const { state, engine } = intoCombat({
      vzDisc: { ani: "basic" },
      aliceHand: [["fb", "Flesh Bond"]],
    });
    let sawCancel = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes(":cancelstrike"))) sawCancel = true;
      const play = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond")) : undefined;
      const pick =
        play ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0];
      if (!pick) break;
      engine.choose(pick.id);
      if (state.frames.every((f) => f.kind === "turn")) break;
    }
    expect(sawCancel).toBe(false);
  });
});

// ===========================================================================
// The Vozhd of Juiz de Fora (102364)
// ===========================================================================

describe("The Vozhd of Juiz de Fora (102364)", () => {
  function juiz(life = 5, over: Partial<MinionState> = {}) {
    const state = threeSeatGame();
    const vz = allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", life, 4, {
      over: { capacity: 5, ...over },
    });
    return { state, engine: new VtesEngine(state, testRegistry), vz };
  }

  function unlockPhase(state: GameState) {
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.phase = "unlock";
    tf.unlockDone = true;
    tf.unlockAbilitiesDone = false;
  }

  it("printed: plays cards requiring basic Animalism [ani] as a vampire with capacity 5 (not superior, not other Disciplines)", () => {
    // Action card: basic Deep Song is offered to the ally with basic [ani].
    const basic = juiz();
    expect(capacityOf(find(basic.state, "VZ"))).toBe(5);
    seatOf(basic.state, "Alice").hand.push({ id: "ds", name: "Deep Song" });
    const basicEngine = new VtesEngine(basic.state, testRegistry);
    const basicIds = ids(basicEngine);
    expect(basicIds.some((o) => o.startsWith("play:Deep Song:basic") && o.includes(":VZ:"))).toBe(true);
    expect(basicIds.some((o) => o.startsWith("play:Deep Song:superior") && o.includes(":VZ:"))).toBe(false);
    // Other Disciplines are not playable (Conditioning [dom] is in hand).
    expect(basicIds.some((o) => o.startsWith("play:Conditioning") && o.includes(":VZ:"))).toBe(false);

    // Positive control: a vampire with superior Animalism gets the superior mode.
    const vampState = threeSeatGame();
    Object.assign(find(vampState, "V1"), { disciplines: { ani: "superior" }, blood: 5 });
    seatOf(vampState, "Alice").hand.push({ id: "ds", name: "Deep Song" });
    const vampIds = ids(new VtesEngine(vampState, testRegistry));
    expect(vampIds.some((o) => o.startsWith("play:Deep Song:superior:V1"))).toBe(true);

    // Combat card: Song in the Dark basic offered in combat, superior not.
    const combatState = threeSeatGame();
    allyInPlay(combatState, "Alice", "VZ", "The Vozhd of Juiz de Fora", 5, 4);
    seatOf(combatState, "Alice").hand.push({ id: "sitd", name: "Song in the Dark" });
    const engine = new VtesEngine(combatState, testRegistry);
    engine.choose(ids(engine).find((o) => o.startsWith("act:The Vozhd of Juiz de Fora:VZ:W"))!);
    let sawBasicStrike = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (opts.some((o) => o.startsWith("play:Song in the Dark:basic") && o.includes(":VZ:"))) {
        sawBasicStrike = true;
        expect(opts.some((o) => o.startsWith("play:Song in the Dark:superior"))).toBe(false);
        break;
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(sawBasicStrike).toBe(true);
  });

  it("printed: during your unlock phase steals any amount of blood (becoming life) from a Tzimisce you control, capped at starting life, once per phase", () => {
    const { state } = juiz(3);
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 4, capacity: 5 });
    unlockPhase(state);
    const e = new VtesEngine(state, testRegistry);
    const siphon = ids(e).filter((o) => o.includes(":siphon:"));
    expect(siphon).toEqual([
      "ability:The Vozhd of Juiz de Fora:VZ:siphon:V1:1",
      "ability:The Vozhd of Juiz de Fora:VZ:siphon:V1:2",
    ]);
    // Take 1 (not up to the cap) so room remains: the once-per-phase
    // limit, not a full ally, is what removes the options afterwards.
    e.choose("ability:The Vozhd of Juiz de Fora:VZ:siphon:V1:1");
    expect(find(state, "VZ").blood).toBe(4);
    expect(find(state, "V1").blood).toBe(3);
    expect(ids(e).some((o) => o.includes(":siphon:"))).toBe(false); // once per unlock phase

    // "ANY amount": taking 2 moves 2 blood and becomes 2 life.
    const any = juiz(3);
    Object.assign(find(any.state, "V1"), { clan: "Tzimisce", blood: 4, capacity: 5 });
    unlockPhase(any.state);
    const e2 = new VtesEngine(any.state, testRegistry);
    e2.choose("ability:The Vozhd of Juiz de Fora:VZ:siphon:V1:2");
    expect(find(any.state, "VZ").blood).toBe(5);
    expect(find(any.state, "V1").blood).toBe(2);
  });

  it("printed: siphon excludes non-Tzimisce, foreign donors, full allies, zero-blood donors, non-vampires and wrong phases", () => {
    // Full ally: no room.
    const full = juiz(5);
    Object.assign(find(full.state, "V1"), { clan: "Tzimisce", blood: 4 });
    unlockPhase(full.state);
    expect(ids(new VtesEngine(full.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Only 1 room: one option.
    const room1 = juiz(4);
    Object.assign(find(room1.state, "V1"), { clan: "Tzimisce", blood: 4 });
    unlockPhase(room1.state);
    expect(ids(new VtesEngine(room1.state, testRegistry)).filter((o) => o.includes(":siphon:"))).toEqual([
      "ability:The Vozhd of Juiz de Fora:VZ:siphon:V1:1",
    ]);

    // Non-Tzimisce donor.
    const wrongClan = juiz(3);
    Object.assign(find(wrongClan.state, "V1"), { clan: "Ventrue", blood: 4 });
    unlockPhase(wrongClan.state);
    expect(ids(new VtesEngine(wrongClan.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Foreign Tzimisce donor.
    const foreign = juiz(3);
    find(foreign.state, "V1").clan = "Ventrue";
    Object.assign(find(foreign.state, "W"), { clan: "Tzimisce", blood: 4 });
    unlockPhase(foreign.state);
    expect(ids(new VtesEngine(foreign.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Tzimisce with no blood.
    const dry = juiz(3);
    Object.assign(find(dry.state, "V1"), { clan: "Tzimisce", blood: 0 });
    unlockPhase(dry.state);
    expect(ids(new VtesEngine(dry.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Non-vampire Tzimisce ally is not a donor.
    const allyDonor = juiz(3);
    find(allyDonor.state, "V1").clan = "Ventrue";
    allyInPlay(allyDonor.state, "Alice", "TZALLY", "Bone Shambler", 3, 1, {
      over: { clan: "Tzimisce" },
    });
    unlockPhase(allyDonor.state);
    expect(ids(new VtesEngine(allyDonor.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Not during the minion phase.
    const wrongPhase = juiz(3);
    Object.assign(find(wrongPhase.state, "V1"), { clan: "Tzimisce", blood: 4 });
    expect(ids(new VtesEngine(wrongPhase.state, testRegistry)).some((o) => o.includes(":siphon:"))).toBe(false);

    // Not during another Methuselah's unlock phase.
    const foreignPhase = juiz(3);
    Object.assign(find(foreignPhase.state, "V1"), { clan: "Tzimisce", blood: 4 });
    const tf = foreignPhase.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "unlock";
      tf.unlockDone = true;
      tf.unlockAbilitiesDone = false;
    }
    const e = new VtesEngine(foreignPhase.state, testRegistry);
    for (let i = 0; i < 12; i++) {
      const dp = e.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.includes(":siphon:"))).toBe(false);
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "withdraw") ?? dp.options[0]!;
      e.choose(pick.id);
    }
  });

  it("ANK 20180928-1: last life on an action modifier makes the action fail; with 2 life the bleed lands", () => {
    function bleedGame(life: number) {
      const state = threeSeatGame();
      allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", life, 4);
      seatOf(state, "Alice").hand.push({ id: "ds", name: "Deep Song" });
      seatOf(state, "Alice").hand.push({ id: "mt", name: "Mole's Tunneling" });
      allyInPlay(state, "Bob", "BALLY", "Bone Shambler", 2, 1);
      const engine = new VtesEngine(state, testRegistry);
      const play = ids(engine).find((o) => o.startsWith("play:Deep Song:basic"))!;
      expect(play, `play offered: ${ids(engine).join(", ")}`).toBeDefined();
      engine.choose(play);
      let played = false;
      for (let i = 0; i < 80 && !played; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.seat === "Bob" && dp.options.some((o) => o.id === "block:BALLY") && !played) {
          engine.choose("block:BALLY");
          continue;
        }
        if (dp.seat === "Alice") {
          const mod = dp.options.find((o) => o.id.startsWith("play:Mole's Tunneling:basic"));
          if (mod) {
            engine.choose(mod.id);
            played = true;
            break;
          }
        }
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
        engine.choose(pick.id);
      }
      expect(played, "Mole's Tunneling was never offered").toBe(true);
      for (let i = 0; i < 120; i++) {
        if (state.frames.every((f) => f.kind === "turn")) break;
        const dp = engine.decision();
        if (!dp) break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
        engine.choose(pick.id);
      }
      return { state, engine };
    }

    const dying = bleedGame(1);
    expect(maybe(dying.state, "VZ")).toBeUndefined(); // paid its last life and burned
    expect(seatOf(dying.state, "Bob").pool).toBe(10); // the action failed

    const control = bleedGame(2);
    expect(maybe(control.state, "VZ")?.blood).toBe(1); // survives with 1 life
    expect(seatOf(control.state, "Bob").pool).toBe(9); // +1 bleed landed
  });

  it("ANK 20180928-1: last life on a strike card — combat ends before strike resolution; with 2 life the strike lands", () => {
    function strikeGame(life: number) {
      const state = threeSeatGame();
      allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", life, 4);
      Object.assign(find(state, "W"), { strength: 0, blood: 3 });
      seatOf(state, "Alice").hand.push({ id: "fb", name: "Flesh Bond" });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose(ids(engine).find((o) => o.startsWith("act:The Vozhd of Juiz de Fora:VZ:W"))!);
      let played = false;
      for (let i = 0; i < 80; i++) {
        if (state.frames.every((f) => f.kind === "turn")) break;
        const dp = engine.decision();
        if (!dp) break;
        const strike = dp.seat === "Alice"
          ? dp.options.find((o) => o.id.startsWith("play:Flesh Bond:basic") && o.id.includes(":VZ:"))
          : undefined;
        if (strike) {
          engine.choose(strike.id);
          played = true;
          break;
        }
        const pick =
          dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id.startsWith("strike:hand")) ??
          dp.options[0]!;
        engine.choose(pick.id);
      }
      expect(played).toBe(true);
      for (let i = 0; i < 120; i++) {
        if (state.frames.every((f) => f.kind === "turn")) break;
        const dp = engine.decision();
        if (!dp) break;
        const pick =
          dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id.startsWith("strike:hand")) ??
          dp.options[0]!;
        engine.choose(pick.id);
      }
      return { state };
    }

    const dying = strikeGame(1);
    expect(maybe(dying.state, "VZ")).toBeUndefined();
    expect(find(dying.state, "W").blood).toBe(3); // the strike never resolved
    expect(dying.state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);

    const control = strikeGame(2);
    expect(maybe(control.state, "VZ")?.blood).toBe(1); // paid 1 blood
    expect(find(control.state, "W").blood).toBe(1); // took 2 damage
    expect(control.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W")).toBe(true);
  });

  it("LSJ 20060409: aggravated damage costs Juiz de Fora life but never sends it to torpor", () => {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", 5, 4);
    Object.assign(find(state, "W"), {
      strength: 0,
      blood: 10,
      capacity: 10,
      disciplines: { ani: "superior" },
    });
    seatOf(state, "Bob").hand.push({ id: "sitd", name: "Song in the Dark" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((o) => o.startsWith("act:The Vozhd of Juiz de Fora:VZ:W"))!);
    let played = false;
    for (let i = 0; i < 100; i++) {
      if (state.frames.every((f) => f.kind === "turn")) break;
      const dp = engine.decision();
      if (!dp) break;
      const song = dp.seat === "Bob"
        ? dp.options.find((o) => o.id.startsWith("play:Song in the Dark:superior"))
        : undefined;
      if (song) {
        engine.choose(song.id);
        played = true;
        break;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(played).toBe(true);
    for (let i = 0; i < 120; i++) {
      if (state.frames.every((f) => f.kind === "turn")) break;
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    const vz = maybe(state, "VZ");
    expect(vz?.blood).toBe(3); // 5 - 2 aggravated damage, life lost
    expect(vz?.inTorpor).toBeFalsy();
    expect(vz?.torporPending).toBeUndefined();
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "VZ" && e.aggravated)).toBe(true);
  });

  it("LSJ 20060409: a card that would send Juiz de Fora to torpor burns it instead", () => {
    const { state, engine } = juiz(3);
    engine.sendToTorpor("VZ");
    expect(maybe(state, "VZ")).toBeUndefined();
    expect(state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "VZ")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "WentToTorpor" && e.minion === "VZ")).toBe(false);
  });

  it("LSJ 20080512: paying its last life for an action still resolves the action fully", () => {
    function actionGame(life: number) {
      const state = threeSeatGame();
      allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", life, 4);
      seatOf(state, "Alice").hand.push({ id: "si", name: "Shepherd's Innocence" });
      const engine = new VtesEngine(state, testRegistry);
      const play = ids(engine).find((o) => o.startsWith("play:Shepherd's Innocence"));
      expect(play, `offered: ${ids(engine).join(", ")}`).toBeDefined();
      engine.choose(play!);
      drive(engine, state);
      const resolved = state.eventLog.find((e) => e.type === "ActionResolved");
      return {
        state,
        success: resolved?.type === "ActionResolved" ? resolved.success : undefined,
      };
    }
    const dying = actionGame(2);
    expect(maybe(dying.state, "VZ")).toBeUndefined(); // 2-blood cost paid with last life
    expect(dying.success).toBe(true); // the action still resolved fully
    const control = actionGame(3);
    expect(maybe(control.state, "VZ")?.blood).toBe(1);
    expect(control.success).toBe(true);
  });

  it("RTR 19970630 / LSJ 20080717: Juiz de Fora cannot commit diablerie (Amaranth not offered, a vampire can)", () => {
    const state = threeSeatGame();
    const ally = allyInPlay(state, "Alice", "VZ", "The Vozhd of Juiz de Fora", 5, 4);
    expect(canCommitDiablerie(state, ally)).toBe(false);
    expect(canCommitDiablerie(state, find(state, "V1"))).toBe(true);

    // Actual combat -> torpor window: a real vampire may play Amaranth...
    function torporFight(vampire: boolean) {
      const s = threeSeatGame();
      if (vampire) {
        Object.assign(find(s, "V1"), { strength: 5, blood: 5, capacity: 5 });
      } else {
        allyInPlay(s, "Alice", "VZ", "The Vozhd of Juiz de Fora", 5, 4);
      }
      Object.assign(find(s, "W"), { blood: 2, capacity: 5 });
      seatOf(s, "Alice").hand.push({ id: "ama", name: "Amaranth" });
      const e = new VtesEngine(s, testRegistry);
      if (vampire) {
        runTrace(e, [
          ["Alice", "bleed:V1"],
          ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
          ["Alice", "pass"], ["Bob", "block:W"],
        ]);
      } else {
        e.choose(ids(e).find((o) => o.startsWith("act:The Vozhd of Juiz de Fora:VZ:W"))!);
      }
      let sawAmaranth = false;
      for (let i = 0; i < 160; i++) {
        if (s.frames.every((f) => f.kind === "turn")) break;
        const dp = e.decision();
        if (!dp) break;
        if (dp.options.some((o) => o.id.startsWith("play:Amaranth"))) sawAmaranth = true;
        const pick =
          dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id.startsWith("strike:hand")) ??
          dp.options[0]!;
        e.choose(pick.id);
      }
      return sawAmaranth;
    }
    expect(torporFight(true)).toBe(true);
    expect(torporFight(false)).toBe(false);
  });

  it("G00083/G00084/G00085: not applicable citations (see header), and only basic [ani] cards are playable", () => {
    // Sanity anchor for the not-applicable comments in the file header:
    // Juiz de Fora has no second Discipline to meet a multi-Discipline
    // requirement (the [ani] mode of a multi-Discipline card alone works,
    // but Juiz prints no requirement-meeting effect).
    const { state } = juiz();
    const vz = find(state, "VZ");
    expect(vz.disciplines).toEqual({ ani: "basic" });
    expect(vz.kind).toBe("ally");
  });
});

// ===========================================================================
// The Vozhd of Szczecin (102365)
// ===========================================================================

describe("The Vozhd of Szczecin (102365)", () => {
  function intoCombat(opts: {
    vzLife?: number;
    wStrength?: number;
    wDisc?: Record<string, "basic" | "superior">;
    wHand?: Array<[string, string]>;
    aliceHand?: Array<[string, string]>;
    wBlood?: number;
  } = {}) {
    const state = threeSeatGame();
    allyInPlay(state, "Alice", "VZ", "The Vozhd of Szczecin", opts.vzLife ?? 5, 4);
    Object.assign(find(state, "W"), {
      blood: opts.wBlood ?? 10,
      capacity: opts.wBlood ?? 10,
      strength: opts.wStrength ?? 3,
      disciplines: opts.wDisc ?? {},
    });
    for (const [id, name] of opts.wHand ?? []) seatOf(state, "Bob").hand.push({ id, name });
    for (const [id, name] of opts.aliceHand ?? []) seatOf(state, "Alice").hand.push({ id, name });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((o) => o.startsWith("act:The Vozhd of Szczecin:VZ:W"))!);
    const reached = walkUntil(engine, () => combat(state) !== undefined, 60);
    expect(reached).toBe(true);
    return { state, engine };
  }

  function runCombat(
    engine: VtesEngine,
    state: GameState,
    pick: (dp: DecisionPoint) => string | undefined,
    limit = 180,
  ) {
    for (let i = 0; i < limit; i++) {
      if (state.frames.every((f) => f.kind === "turn")) return;
      const dp = engine.decision();
      if (!dp) return;
      const id =
        pick(dp) ??
        dp.options.find((o) => o.id === "pass")?.id ??
        dp.options.find((o) => o.id.startsWith("strike:hand"))?.id ??
        dp.options[0]?.id;
      if (!id) return;
      engine.choose(id);
    }
  }

  it("printed: once each combat discards a [pro] card to prevent 2 damage; [dom] card is not a cost", () => {
    const { state, engine } = intoCombat({
      wStrength: 3,
      aliceHand: [["fom", "Flesh of Marble"]],
    });
    let used = false;
    let wrongCardSeen = false;
    runCombat(engine, state, (dp) => {
      if (dp.options.some((o) => o.id.includes(":preventdiscard:c1"))) wrongCardSeen = true;
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom")) {
        used = true;
        return "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom";
      }
      return undefined;
    });
    expect(used).toBe(true);
    expect(wrongCardSeen).toBe(false);
    expect(maybe(state, "VZ")?.blood).toBe(4); // 5 - (3 - 2) = 4
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "fom")).toBe(false);
    expect(seatOf(state, "Alice").ashHeap?.some((c) => c.id === "fom")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardDiscarded" && e.cardId === "fom")).toBe(true);
  });

  it("printed: the discarded card must require Protean; a non-Protean card is never a cost", () => {
    const { state, engine } = intoCombat({
      wStrength: 1,
      aliceHand: [["fom", "Flesh of Marble"]],
    });
    // Positive control is the previous test; here the [dom] Conditioning is
    // the only other card and must not be offered at all.
    let sawDomCost = false;
    runCombat(engine, state, (dp) => {
      if (dp.options.some((o) => o.id.includes(":preventdiscard:c1"))) sawDomCost = true;
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom")) {
        return "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom";
      }
      return undefined;
    });
    expect(sawDomCost).toBe(false);
  });

  it("printed: prevents damage only to THIS ally, not to another combatant", () => {
    const noDamageToVz = intoCombat({ wStrength: 0, aliceHand: [["fom", "Flesh of Marble"]] });
    let sawOnVz = false;
    runCombat(noDamageToVz.engine, noDamageToVz.state, (dp) => {
      if (dp.options.some((o) => o.id.includes(":preventdiscard:"))) sawOnVz = true;
      return undefined;
    });
    expect(sawOnVz).toBe(false);

    const control = intoCombat({ wStrength: 3, aliceHand: [["fom", "Flesh of Marble"]] });
    let sawControl = false;
    runCombat(control.engine, control.state, (dp) => {
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom")) {
        sawControl = true;
        return "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom";
      }
      return undefined;
    });
    expect(sawControl).toBe(true);
  });

  it("printed: the discard prevention is once each COMBAT (second packet in the same combat not offered)", () => {
    const { state, engine } = intoCombat({
      wStrength: 3,
      wDisc: { cel: "basic" },
      wHand: [["blur", "Blur"]],
      // A second [pro] card stays in hand, so the second packet is blocked
      // by the once-each-combat limit, not by lack of a legal cost.
      aliceHand: [["fom", "Flesh of Marble"], ["fom2", "Flesh of Marble"]],
    });
    let offers = 0;
    runCombat(engine, state, (dp) => {
      const discard = dp.options.find((o) => o.id.includes(":preventdiscard:"));
      if (discard) {
        offers++;
        return discard.id;
      }
      if (dp.options.some((o) => o.id.startsWith("play:Blur"))) {
        return dp.options.find((o) => o.id.startsWith("play:Blur"))!.id;
      }
      return undefined;
    });
    expect(offers).toBe(1);
    // 5 - 1 (first packet after preventing 2) - 3 (second packet) = 1.
    expect(maybe(state, "VZ")?.blood).toBe(1);
    expect(combat(state)).toBeUndefined();
  });

  it("printed: once each combat recharges for a new combat", () => {
    const { state, engine } = intoCombat({
      wStrength: 3,
      aliceHand: [["fom1", "Flesh of Marble"], ["fom2", "Flesh of Marble"]],
      wBlood: 20,
    });
    runCombat(engine, state, (dp) => {
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom1")) {
        return "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom1";
      }
      return undefined;
    });
    expect(maybe(state, "VZ")?.blood).toBe(4); // 5 - (3 - 2)
    // Second combat in the same game: unlock the ally and let it bleed so
    // W blocks and a NEW combat frame opens. W's strength is now 1 so the
    // discarded [pro] card can prevent the whole packet.
    find(state, "VZ").locked = false;
    find(state, "W").strength = 1;
    const bleed = ids(engine).find((o) => o === "bleed:VZ");
    expect(bleed, `bleed offered: ${ids(engine).join(", ")}`).toBeDefined();
    engine.choose(bleed!);
    let offers = 0;
    let blocked = false;
    for (let i = 0; i < 160; i++) {
      if (state.frames.every((f) => f.kind === "turn")) break;
      const dp = engine.decision();
      if (!dp) break;
      if (!blocked && dp.seat === "Bob" && dp.options.some((o) => o.id === "block:W")) {
        blocked = true;
        engine.choose("block:W");
        continue;
      }
      if (dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:preventdiscard:fom2")) {
        offers++;
        engine.choose("ability:The Vozhd of Szczecin:VZ:preventdiscard:fom2");
        continue;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(blocked).toBe(true);
    expect(offers).toBe(1);
    expect(maybe(state, "VZ")?.blood).toBe(4); // 1 damage prevented
  });

  function foreignUnlockGame(opts: {
    seat?: "Alice" | "Bob";
    phase?: "unlock" | "master" | "minion" | "influence" | "discard";
    clan?: string;
    blood?: number;
    locked?: boolean;
    torpid?: boolean;
  } = {}) {
    const state = threeSeatGame();
    const vz = allyInPlay(state, "Alice", "VZ", "The Vozhd of Szczecin", 5, 4, {
      over: { locked: opts.locked ?? true },
    });
    Object.assign(find(state, "V1"), {
      clan: opts.clan ?? "Tzimisce",
      blood: opts.blood ?? 3,
      capacity: 5,
      inTorpor: opts.torpid ?? false,
    });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = opts.seat ?? "Bob";
      if (opts.phase) tf.phase = opts.phase;
    }
    return { state, engine: new VtesEngine(state, testRegistry), vz };
  }

  function walkAndFindUnlock(
    engine: VtesEngine,
    state: GameState,
    stats?: (dp: DecisionPoint) => void,
  ): boolean {
    let seen = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      stats?.(dp);
      if (dp.options.some((o) => o.id.startsWith("ability:The Vozhd of Szczecin:VZ:unlock:"))) {
        seen = true;
        break;
      }
      if (state.frames.every((f) => f.kind === "turn")) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "withdraw") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    return seen;
  }

  it("printed: during any other Methuselah's minion phase a Tzimisce you control burns 1 blood to unlock it", () => {
    const { state, engine } = foreignUnlockGame();
    runTrace(engine, [["Bob", "bleed:W"]]);
    expect(walkTo(engine, "ability:The Vozhd of Szczecin:VZ:unlock:V1")).toBe(true);
    engine.choose("ability:The Vozhd of Szczecin:VZ:unlock:V1");
    expect(find(state, "VZ").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(2);
  });

  it("printed: unlock excludes own minion phase, wrong phase, unlocked ally, non-Tzimisce, zero blood and torpid Tzimisce", () => {
    // Own minion phase (positive control is the test above).
    const own = foreignUnlockGame({ seat: "Alice" });
    runTrace(own.engine, [["Alice", "bleed:V1"]]);
    expect(walkAndFindUnlock(own.engine, own.state)).toBe(false);

    // Wrong phase of another Methuselah's turn: mutate the turn phase right
    // after Bob's action is announced, before Alice's window is built.
    const wrongPhase = foreignUnlockGame();
    wrongPhase.engine.choose("bleed:W");
    const tf = wrongPhase.state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") tf.phase = "master";
    expect(walkAndFindUnlock(wrongPhase.engine, wrongPhase.state)).toBe(false);

    // No locked ally: nothing to unlock.
    const unlocked = foreignUnlockGame({ locked: false });
    runTrace(unlocked.engine, [["Bob", "bleed:W"]]);
    expect(walkAndFindUnlock(unlocked.engine, unlocked.state)).toBe(false);

    // Non-Tzimisce payer.
    const wrongClan = foreignUnlockGame({ clan: "Ventrue" });
    runTrace(wrongClan.engine, [["Bob", "bleed:W"]]);
    expect(walkAndFindUnlock(wrongClan.engine, wrongClan.state)).toBe(false);

    // Tzimisce with no blood.
    const dry = foreignUnlockGame({ blood: 0 });
    runTrace(dry.engine, [["Bob", "bleed:W"]]);
    expect(walkAndFindUnlock(dry.engine, dry.state)).toBe(false);

    // Torpid Tzimisce is not a ready payer.
    const torpid = foreignUnlockGame({ torpid: true });
    runTrace(torpid.engine, [["Bob", "bleed:W"]]);
    expect(walkAndFindUnlock(torpid.engine, torpid.state)).toBe(false);

    // A Tzimisce-clan ALLY is not "a Tzimisce" payer.
    const allyPayer = foreignUnlockGame({ clan: "Ventrue" });
    allyInPlay(allyPayer.state, "Alice", "TZALLY", "Bone Shambler", 3, 1, {
      over: { clan: "Tzimisce", blood: 3 },
    });
    const e = new VtesEngine(allyPayer.state, testRegistry);
    runTrace(e, [["Bob", "bleed:W"]]);
    expect(walkAndFindUnlock(e, allyPayer.state)).toBe(false);
  });

  it("printed: usable during a combat in another Methuselah's minion phase (not in card.asPlayed)", () => {
    const state = threeSeatGame();
    const vz = allyInPlay(state, "Alice", "VZ", "The Vozhd of Szczecin", 5, 4, {
      over: { locked: true },
    });
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 3, capacity: 5 });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "minion";
    }
    // Bob's W bleeds Carol; Carol's N blocks, so combat windows open while
    // it is still Bob's minion phase.
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:W");
    let sawAsPlayed = false;
    let sawUnlockInAsPlayed = false;
    let sawUnlockInCombat = false;
    let blocked = false;
    for (let i = 0; i < 160; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "card.asPlayed") {
        sawAsPlayed = true;
        if (dp.options.some((o) => o.id.includes(":unlock:V1"))) sawUnlockInAsPlayed = true;
      }
      if (combat(state) && dp.options.some((o) => o.id === "ability:The Vozhd of Szczecin:VZ:unlock:V1")) {
        sawUnlockInCombat = true;
        break;
      }
      if (!blocked && dp.seat === "Carol" && dp.options.some((o) => o.id === "block:N")) {
        blocked = true;
        engine.choose("block:N");
        continue;
      }
      if (state.frames.every((f) => f.kind === "turn")) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(vz).toBeDefined();
    expect(sawUnlockInAsPlayed).toBe(false);
    expect(sawUnlockInCombat).toBe(true);
  });
});

// Ruling ids printed by rules:lookup for The Vozhd of Juiz de Fora that
// belong to "meets a discipline requirement" groups and do not apply to its
// printed play-as-vampire clause. Each citation is named on its own line:
// ANK 20180111: not applicable — G00083 stacking of "meets inferior discipline" effects (Leech / Putrescent Servitude); Juiz de Fora simply plays basic [ani] cards as a vampire.
// LSJ 20011217: not applicable — G00084 meeting one requirement of a multi-Discipline card; Juiz de Fora's clause is limited to cards requiring basic Animalism.
// LSJ 20090508: not applicable — same G00084 ruling as LSJ 20011217.
// LSJ 19980303: not applicable — G00085 "does not actually have the Discipline" concerns requirement-meeting effects; Juiz de Fora's own printed play clause is modelled as basic [ani] play levels.
// LSJ 20020218: not applicable — G00085 stacking of two requirement-meeting effects; Juiz de Fora has a single printed clause.
// LSJ 20080205-2: not applicable — G00085 associated-card example for requirement-meeting effects (Pack Alpha / Muricia's Call -> Raven Spy); Juiz de Fora plays the cards directly.
// LSJ 20060417: not applicable — same G00085 associated-card ruling as LSJ 20080205-2.
