/**
 * Wave 244 — priority bleed actions/modifiers and their rulings.
 *
 * Govern the Unaligned, Puppet Master, Bonding, Conditioning and Spying
 * Mission. Official text from data/vtes-raw.json; rulings from rules:lookup.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/index.ts";
import { redactFor, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function maybe(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}
function seatOf(state: GameState, id: SeatId): GameState["seats"][number] {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function holderOf(state: GameState, id: string): SeatId | undefined {
  return state.seats.find((s) => s.minions.some((m) => m.id === id))?.id;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function action(state: GameState) {
  return state.frames.find((f) => f.kind === "action");
}
function attached(state: GameState, minion: string, name: string): PermanentInPlay[] {
  return find(state, minion).attached.filter((p) => p.card.name === name);
}
function inFlight(state: GameState): boolean {
  return state.frames.some((f) =>
    f.kind === "action" || f.kind === "cardPlay" || f.kind === "blockAttempt" ||
    f.kind === "combat" || f.kind === "choice" || f.kind === "oust");
}
function cheapest(engine: VtesEngine): string {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const pick = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "end");
  if (!pick) throw new Error(`no cheap answer in ${dp.window}: ${ids(engine).join(", ")}`);
  return pick.id;
}
function finishAction(engine: VtesEngine, limit = 240): void {
  for (let i = 0; i < limit && inFlight(engine.state); i++) engine.choose(cheapest(engine));
  expect(inFlight(engine.state)).toBe(false);
}
function walkActionTo(engine: VtesEngine, prefix: string, limit = 100): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(engine).some((id) => id.startsWith(prefix))) return true;
    if (!inFlight(engine.state)) return false;
    engine.choose(cheapest(engine));
  }
  return false;
}
function playAndResolve(engine: VtesEngine, option: string): void {
  engine.choose(option);
  finishAction(engine);
}
function borrow(engine: VtesEngine, minion: string, to: SeatId): void {
  (engine as unknown as { borrowMinion(id: string, seat: SeatId): void }).borrowMinion(minion, to);
}
function oust(engine: VtesEngine, seat: SeatId): void {
  (engine as unknown as { emit(event: { type: "Ousted"; seat: SeatId }): void }).emit({ type: "Ousted", seat });
}
function setupCard(
  name: string,
  disciplines: Record<string, "basic" | "superior">,
  tweak: (state: GameState) => void = () => {},
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 6, capacity: 8 });
  seatOf(state, "Alice").hand = [{ id: "x1", name }];
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function nextAliceMinion(engine: VtesEngine, afterTurn: number, limit = 500): number {
  for (let i = 0; i < limit; i++) {
    const tf = engine.state.frames[0];
    const dp = engine.decision();
    if (tf?.kind === "turn" && tf.seat === "Alice" && tf.phase === "minion" &&
        tf.turnNumber > afterTurn && dp?.window === "turn.minion") return tf.turnNumber;
    if (!dp) break;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end");
    if (!pick) throw new Error(`cannot advance turn at ${dp.window}: ${ids(engine).join(", ")}`);
    engine.choose(pick.id);
  }
  throw new Error("next Alice minion phase not reached");
}

// ---------------------------------------------------------------------------
// Govern the Unaligned
// ---------------------------------------------------------------------------

describe("Govern the Unaligned (100845)", () => {
  it("LSJ 20010108: superior adds 3 blood to a younger vampire without revealing it", () => {
    const { state, engine } = setupCard("Govern the Unaligned", { dom: "superior" }, (s) => {
      seatOf(s, "Alice").uncontrolled.push(
        { card: makeMinion("Y", "Alice", { blood: 0, capacity: 4, inUncontrolledRegion: true }), counters: 1 },
        { card: makeMinion("O", "Alice", { blood: 0, capacity: 9, inUncontrolledRegion: true }), counters: 0 },
      );
    });
    const options = ids(engine).filter((id) => id.startsWith("play:Govern the Unaligned:superior"));
    expect(options.some((id) => id.includes(":Y:"))).toBe(true);
    expect(options.some((id) => id.includes(":O:"))).toBe(false);
    const hiddenBefore = redactFor(state, "Bob").seats.find((s) => s.id === "Alice")!.uncontrolled[0]!.card;
    expect(hiddenBefore?.name).not.toBe("Y");

    playAndResolve(engine, options.find((id) => id.includes(":Y:"))!);
    expect(seatOf(state, "Alice").uncontrolled[0]!.counters).toBe(4);
    expect(seatOf(state, "Alice").uncontrolled[1]!.counters).toBe(0);
    const hiddenAfter = redactFor(state, "Bob").seats.find((s) => s.id === "Alice")!.uncontrolled[0]!.card;
    expect(hiddenAfter?.name).not.toBe("Y");
    expect(state.eventLog.filter((e) => e.type === "UncontrolledBloodAdded")).toHaveLength(1);
    expect(state.eventLog.some((e) => e.type === "UncontrolledChosen")).toBe(false);
  });

  it("basic is a real directed +2 bleed and leaves a limited bleed modifier available", () => {
    const { state, engine } = setupCard("Govern the Unaligned", { dom: "basic" }, (s) => {
      seatOf(s, "Alice").hand.push({ id: "cond", name: "Conditioning" });
    });
    expect(walkActionTo(engine, "play:Govern the Unaligned:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Govern the Unaligned:basic"))!);
    expect(walkActionTo(engine, "play:Conditioning:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Conditioning:basic"))!);
    finishAction(engine);
    expect(seatOf(state, "Bob").pool).toBe(5); // 1 base + 2 Govern + 2 Conditioning
    expect(find(state, "V1").blood).toBe(4); // Govern 1 + Conditioning 1
    expect(find(state, "V1").bledThisTurn).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Bonding and Conditioning
// ---------------------------------------------------------------------------

function noBondingOnHunt(): void {
  const { engine } = setupCard("Bonding", { dom: "superior" });
  engine.choose("hunt:V1");
  let offered = false;
  for (let i = 0; i < 60 && inFlight(engine.state); i++) {
    offered ||= ids(engine).some((id) => id.startsWith("play:Bonding"));
    engine.choose(cheapest(engine));
  }
  expect(offered).toBe(false);
}

describe("Bonding (100236) and Conditioning (100401)", () => {
  it("TOM 19951109: superior Bonding needs live stealth, while basic remains a bleed bonus", () => {
    const { engine } = setupCard("Bonding", { dom: "superior" });
    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "play:Bonding:basic")).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Bonding:superior"))).toBe(false);

    const blocked = setupCard("Bonding", { dom: "superior" }).engine;
    blocked.choose("bleed:V1");
    expect(walkActionTo(blocked, "block:W")).toBe(true);
    blocked.choose("block:W");
    expect(walkActionTo(blocked, "play:Bonding:superior")).toBe(true);
  });

  it("LSJ 19980824: neither Bonding mode can increase a non-bleed action", noBondingOnHunt);
  it("RTR 19941109: the same non-bleed prohibition has always applied", noBondingOnHunt);

  it("Bonding's +1 bleed is limited and a second limited increase is refused", () => {
    const { state, engine } = setupCard("Bonding", { dom: "basic" }, (s) => {
      seatOf(s, "Alice").hand.push({ id: "b2", name: "Bonding" }, { id: "cond", name: "Conditioning" });
    });
    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "play:Bonding:basic")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Bonding:basic"))!);
    while (engine.decision()?.window === "card.asPlayed") engine.choose("pass");
    expect(ids(engine).some((id) => id.startsWith("play:Bonding"))).toBe(false);
    expect(ids(engine).some((id) => id.startsWith("play:Conditioning"))).toBe(false);
    finishAction(engine);
    expect(seatOf(state, "Bob").pool).toBe(8); // 1 base + 1 Bonding
    expect(find(state, "V1").blood).toBe(6); // Bonding is free
  });

  it.each([
    { mode: "basic", bonus: 2 },
    { mode: "superior", bonus: 3 },
  ])("Conditioning $mode gives +$bonus limited bleed for 1 blood and only during a bleed", ({ mode, bonus }) => {
    const { state, engine } = setupCard("Conditioning", { dom: "superior" }, (s) => {
      seatOf(s, "Alice").hand.push({ id: "cond2", name: "Conditioning" });
    });
    engine.choose("bleed:V1");
    const prefix = `play:Conditioning:${mode}`;
    expect(walkActionTo(engine, prefix)).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith(prefix))!);
    while (engine.decision()?.window === "card.asPlayed") engine.choose("pass");
    expect(ids(engine).some((id) => id.startsWith("play:Conditioning"))).toBe(false);
    finishAction(engine);
    expect(seatOf(state, "Bob").pool).toBe(9 - bonus);
    expect(find(state, "V1").blood).toBe(5);

    const hunt = setupCard("Conditioning", { dom: "superior" }).engine;
    hunt.choose("hunt:V1");
    expect(walkActionTo(hunt, "play:Conditioning")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Puppet Master — printed modes and direct/group rulings
// ---------------------------------------------------------------------------

function puppetBoard(locked = false): { state: GameState; engine: VtesEngine } {
  return setupCard("Puppet Master", { dom: "superior" }, (s) => {
    Object.assign(find(s, "M"), { capacity: 3, locked });
  });
}
function playPuppetOnM(): { state: GameState; engine: VtesEngine } {
  const { state, engine } = puppetBoard();
  const option = ids(engine).find((id) => id.startsWith("play:Puppet Master:superior") && id.includes(":M:"));
  expect(option).toBeDefined();
  playAndResolve(engine, option!);
  expect(attached(state, "M", "Puppet Master")).toHaveLength(1);
  return { state, engine };
}

describe("Puppet Master (101215)", () => {
  it("basic is a +2 bleed costing 2 blood", () => {
    const { state, engine } = setupCard("Puppet Master", { dom: "basic" });
    const option = ids(engine).find((id) => id.startsWith("play:Puppet Master:basic"));
    expect(option).toBeDefined();
    playAndResolve(engine, option!);
    expect(seatOf(state, "Bob").pool).toBe(7);
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "V1").bledThisTurn).toBe(true);
  });

  it("PIB 20150412: a locked younger vampire is legal; older and own vampires are not", () => {
    const { engine } = puppetBoard(true);
    const own = find(engine.state, "V1");
    seatOf(engine.state, "Alice").minions.push(makeMinion("V2", "Alice", { capacity: 2 }));
    Object.assign(find(engine.state, "W"), { capacity: 9, locked: false });
    const options = ids(engine).filter((id) => id.startsWith("play:Puppet Master:superior"));
    expect(options.some((id) => id.includes(":M:"))).toBe(true);
    expect(options.some((id) => id.includes(":W:"))).toBe(false);
    expect(options.some((id) => id.includes(":V2:"))).toBe(false);
    expect(own.controller).toBe("Alice");
  });

  it("LSJ 20001201: cash-in works during an action in the next minion phase, not the current one", () => {
    const { state, engine } = playPuppetOnM();
    expect(engine.decision()?.window).toBe("turn.minion");
    expect(ids(engine).some((id) => id.startsWith("ability:Puppet Master"))).toBe(false);
    const turn = nextAliceMinion(engine, 1);
    expect(turn).toBeGreaterThan(1);
    expect(ids(engine).some((id) => id.startsWith("ability:Puppet Master"))).toBe(true);

    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "ability:Puppet Master")).toBe(true);
    engine.choose(ids(engine).find((id) => id.startsWith("ability:Puppet Master"))!);
    expect(holderOf(state, "M")).toBe("Alice");
    expect(find(state, "M").locked).toBe(false);
    expect(attached(state, "M", "Puppet Master")).toHaveLength(0);
    finishAction(engine);
  });

  it("LSJ 20001201: declining the whole next minion phase does not open later phases", () => {
    const { engine } = playPuppetOnM();
    const next = nextAliceMinion(engine, 1);
    expect(ids(engine).some((id) => id.startsWith("ability:Puppet Master"))).toBe(true);
    const later = nextAliceMinion(engine, next);
    expect(later).toBeGreaterThan(next);
    expect(ids(engine).some((id) => id.startsWith("ability:Puppet Master"))).toBe(false);
  });

  it("LSJ 20050114: infernal pays 1 pool despite the no-normal-unlock attachment", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { infernal: true, locked: true });
    find(state, "W").attached.push({
      card: { id: "pm", name: "Puppet Master" }, controller: "Alice", locked: false,
      usedThisPhase: false, statics: {}, tags: ["Puppet Master"], preventsUnlock: "W",
    });
    Object.assign(find(state, "M"), { locked: true });
    find(state, "M").attached.push({
      card: { id: "pm2", name: "Puppet Master" }, controller: "Alice", locked: false,
      usedThisPhase: false, statics: {}, tags: ["Puppet Master"], preventsUnlock: "M",
    });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    Object.assign(tf, { seat: "Bob", phase: "unlock", unlockDone: false, edgeDone: false, unlockAbilitiesDone: false, unlockOthersDone: [] });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("infernal:unlock:W");
    engine.choose("infernal:unlock:W");
    expect(find(state, "W").locked).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(9);
    expect(find(state, "M").locked).toBe(true);
  });

  it("ANK 20181110: the minion is removed instead of returning to an ousted controller", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    borrow(engine, "M", "Alice");
    seatOf(state, "Bob").ousted = true;
    nextAliceMinion(engine, 1);
    expect(maybe(state, "M")).toBeUndefined();
  });

  it("LSJ 20081105: an ousted borrower removes the temporarily controlled minion", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    borrow(engine, "M", "Alice");
    oust(engine, "Alice");
    expect(maybe(state, "M")).toBeUndefined();
  });

  it("LSJ 20010119: return preserves torpor", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    borrow(engine, "M", "Alice");
    find(state, "M").inTorpor = true;
    nextAliceMinion(engine, 1);
    expect(holderOf(state, "M")).toBe("Bob");
    expect(find(state, "M").inTorpor).toBe(true);
  });

  it("LSJ 20020618: queued combat damage resolves before control changes and combat ends", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    Object.assign(find(state, "W"), { blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "block:W")).toBe(true);
    engine.choose("block:W");
    for (let i = 0; i < 100 && engine.decision()?.window !== "combat.damageResolution"; i++) {
      engine.choose(cheapest(engine));
    }
    expect(engine.decision()?.window).toBe("combat.damageResolution");
    borrow(engine, "W", "Carol");
    expect(holderOf(state, "W")).toBe("Bob"); // damage is still pending
    finishAction(engine);
    const damage = state.eventLog.map((e, i) => ({ e, i })).filter((x) => x.e.type === "DamageInflicted");
    const control = state.eventLog.findIndex((e) => e.type === "ControlChanged" && e.target === "minion" && e.id === "W");
    expect(damage.length).toBeGreaterThanOrEqual(2);
    expect(control).toBeGreaterThan(damage.at(-1)!.i);
    expect(holderOf(state, "W")).toBe("Carol");
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("LSJ 20080326: a blocker whose new controller is ineligible fails without a retry bar", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "block:W")).toBe(true);
    engine.choose("block:W");
    borrow(engine, "W", "Carol"); // W is not the action's target minion
    for (let i = 0; i < 30 && !state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "W"); i++) {
      engine.choose(cheapest(engine));
    }
    expect(state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "W")).toBe(true);
    expect(action(state)?.blockRestrictions.cannotBlock).not.toContain("W");
    finishAction(engine);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(9);
  });

  it("PIB 20150501: target control follows the minion, old declines stand and the new controller may block", () => {
    const { state, engine } = puppetBoard();
    const option = ids(engine).find((id) => id.startsWith("play:Puppet Master:superior") && id.includes(":M:"))!;
    engine.choose(option);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      const af = action(state);
      if (af?.kind === "action" && af.step === "A" && dp.seat === "Bob") break;
      engine.choose(cheapest(engine));
    }
    expect(engine.decision()?.seat).toBe("Bob");
    engine.choose("pass");
    expect(action(state)?.declinedBlocks).toContain("Bob");
    borrow(engine, "M", "Carol");
    expect(action(state)?.target).toBe("Carol");
    expect(action(state)?.targetMinion).toBe("M");
    expect(action(state)?.declinedBlocks).toContain("Bob");
    expect(state.eventLog.some((e) => e.type === "TargetChanged")).toBe(false);
    expect(walkActionTo(engine, "block:M")).toBe(true);
    expect(engine.decision()?.seat).toBe("Carol");
    engine.choose("block:M");
    for (let i = 0; i < 30 && !state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M"); i++) {
      engine.choose(cheapest(engine));
    }
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "M")).toBe(true);
  });

  it("LSJ 20020725: the same target remains, but an illegal Slaughtering the Herd target fizzles", () => {
    const { state, engine } = setupCard("Slaughtering the Herd", { dom: "superior" });
    const option = ids(engine).find((id) => id.startsWith("play:Slaughtering the Herd:superior") && id.includes(":N:"));
    expect(option).toBeDefined();
    engine.choose(option!);
    for (let i = 0; i < 20 && engine.decision()?.window === "card.asPlayed"; i++) engine.choose("pass");
    borrow(engine, "N", "Alice"); // Carol's predator target is now Alice's own minion
    expect(action(state)?.targetMinion).toBe("N");
    expect(state.eventLog.some((e) => e.type === "TargetChanged")).toBe(false);
    finishAction(engine);
    expect(attached(state, "N", "Slaughtering the Herd")).toHaveLength(0);
    const resolved = state.eventLog.find((e) => e.type === "ActionResolved");
    expect(resolved).toMatchObject({ success: true });
    expect(find(state, "V1").blood).toBe(4); // successful fizzle still pays the 2-blood action cost
  });
});

// ---------------------------------------------------------------------------
// Spying Mission — timing, cancellation and multiple copies
// ---------------------------------------------------------------------------

function spyingAttachment(id: string, target: SeatId): PermanentInPlay {
  return {
    card: { id, name: "Spying Mission" }, locked: false, usedThisPhase: false,
    statics: {}, tags: ["Spying Mission", "spyingMission"], againstSeat: target,
  };
}
function governSpyingBoard(): { state: GameState; engine: VtesEngine } {
  const { state, engine } = setupCard("Govern the Unaligned", { dom: "superior", obf: "superior" }, (s) => {
    find(s, "V1").bleedAmount = 2; // 2 base + 2 Govern = Archon Investigation's 4-bleed threshold
    seatOf(s, "Alice").hand.push({ id: "spy", name: "Spying Mission" });
    seatOf(s, "Bob").hand = [
      { id: "def", name: "Deflection" },
      { id: "di", name: "Direct Intervention" },
      { id: "arch", name: "Archon Investigation" },
    ];
  });
  engine.choose(ids(engine).find((id) => id.startsWith("play:Govern the Unaligned:basic"))!);
  return { state, engine };
}
function cancelSpying(engine: VtesEngine): void {
  expect(walkActionTo(engine, "play:Spying Mission:superior")).toBe(true);
  engine.choose(ids(engine).find((id) => id.startsWith("play:Spying Mission:superior"))!);
  expect(walkActionTo(engine, "play:Direct Intervention")).toBe(true);
  engine.choose(ids(engine).find((id) => id.startsWith("play:Direct Intervention"))!);
}

describe("Spying Mission (101857)", () => {
  it("LSJ 20110502: superior is confined to the would-succeed window and fails the bleed for no pool", () => {
    const { state, engine } = setupCard("Spying Mission", { obf: "superior" });
    engine.choose("bleed:V1");
    expect(ids(engine).some((id) => id.startsWith("play:Spying Mission:superior"))).toBe(false);
    expect(walkActionTo(engine, "play:Spying Mission:superior")).toBe(true);
    const pool = seatOf(state, "Bob").pool;
    playAndResolve(engine, ids(engine).find((id) => id.startsWith("play:Spying Mission:superior"))!);
    expect(seatOf(state, "Bob").pool).toBe(pool);
    expect(attached(state, "V1", "Spying Mission")[0]?.againstSeat).toBe("Bob");
    expect(state.eventLog.find((e) => e.type === "ActionResolved")).toMatchObject({ success: false });
  });

  it("ANK 20200609: every copy against that Methuselah burns for +2; another target's copy stays", () => {
    const state = threeSeatGame();
    find(state, "V1").attached.push(
      spyingAttachment("s1", "Bob"), spyingAttachment("s2", "Bob"), spyingAttachment("s3", "Carol"),
    );
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Bob").pool;
    engine.choose("bleed:V1");
    finishAction(engine);
    expect(seatOf(state, "Bob").pool).toBe(pool - 5);
    expect(attached(state, "V1", "Spying Mission").map((p) => p.card.id)).toEqual(["s3"]);
    expect(state.eventLog.filter((e) => e.type === "BleedAmountModified" && e.delta === 2)).toHaveLength(2);
  });

  it("LSJ 19980105: after attached copies burn, Archon Investigation cannot interrupt before resolution", () => {
    const control = governSpyingBoard().engine;
    expect(walkActionTo(control, "play:Archon Investigation")).toBe(true); // positive control at 3 bleed

    const state = threeSeatGame();
    find(state, "V1").attached.push(spyingAttachment("s1", "Bob"), spyingAttachment("s2", "Bob"));
    seatOf(state, "Bob").hand = [{ id: "arch", name: "Archon Investigation" }];
    seatOf(state, "Alice").hand = [{ id: "cond", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let archonAfterBurn = false;
    let conditioningAfterBurn = false;
    for (let i = 0; i < 160 && inFlight(state); i++) {
      const burned = attached(state, "V1", "Spying Mission").length === 0;
      if (burned) {
        archonAfterBurn ||= ids(engine).some((id) => id.startsWith("play:Archon Investigation"));
        conditioningAfterBurn ||= ids(engine).some((id) => id.startsWith("play:Conditioning"));
      }
      engine.choose(cheapest(engine));
    }
    expect(archonAfterBurn).toBe(false);
    expect(conditioningAfterBurn).toBe(false);
    expect(seatOf(state, "Bob").pool).toBe(5);
  });

  it("LSJ 20050607: cancellation is too late for Deflection or Archon Investigation", () => {
    const deflectionControl = governSpyingBoard().engine;
    expect(walkActionTo(deflectionControl, "play:Deflection")).toBe(true);
    const archonControl = governSpyingBoard().engine;
    expect(walkActionTo(archonControl, "play:Archon Investigation")).toBe(true);

    const { state, engine } = governSpyingBoard();
    cancelSpying(engine);
    let canceled = false;
    let reopened = false;
    for (let i = 0; i < 180 && inFlight(state); i++) {
      canceled ||= state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Spying Mission");
      if (canceled) {
        reopened ||= ids(engine).some((id) =>
          id.startsWith("play:Deflection") || id.startsWith("play:Archon Investigation"));
      }
      engine.choose(cheapest(engine));
    }
    expect(canceled).toBe(true);
    expect(reopened).toBe(false);
    expect(attached(state, "V1", "Spying Mission")).toHaveLength(0);
    expect(seatOf(state, "Bob").pool).toBe(5); // 1 for Direct Intervention, then 4 from the bleed
  });

  it("LSJ 20050608: a cancellation cost that ousts the target handles the oust before the bleed", () => {
    const { state, engine } = governSpyingBoard();
    seatOf(state, "Bob").pool = 1;
    cancelSpying(engine);
    finishAction(engine);
    const ousted = state.eventLog.findIndex((e) => e.type === "Ousted" && e.seat === "Bob");
    const resolved = state.eventLog.findIndex((e) => e.type === "ActionResolved");
    expect(ousted).toBeGreaterThanOrEqual(0);
    expect(resolved).toBeGreaterThan(ousted);
    expect(seatOf(state, "Bob").ousted).toBe(true);
    expect(seatOf(state, "Alice").victoryPoints).toBe(1);
    expect(seatOf(state, "Alice").pool).toBe(16);
    expect(attached(state, "V1", "Spying Mission")).toHaveLength(0);
  });

  it("basic is +1 stealth only when stealth is needed; superior remains the would-succeed alternative", () => {
    const { engine } = setupCard("Spying Mission", { obf: "superior" });
    engine.choose("bleed:V1");
    expect(walkActionTo(engine, "play:Spying Mission:superior")).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Spying Mission:basic"))).toBe(false);
  });
});
