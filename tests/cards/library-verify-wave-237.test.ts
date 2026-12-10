/**
 * Wave 237 — priority masters and their open rulings.
 *
 * The Coven's two timing rulings, Perfectionist's action history and
 * after-resolution order, Villein's simultaneous price/payout and capped
 * resolution, plus the printed gates on four permanent masters.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { capacityOf, disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const passAll: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function permanent(id: string, name: string, statics: PermanentInPlay["statics"] = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics, tags: [] };
}

function masterGame(card?: string): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  if (card) state.seats[0]!.hand.push({ id: "new", name: card });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function finishCardPlay(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("card play ended without a decision");
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(false);
}

function playMaster(engine: VtesEngine, state: GameState, prefix: string): void {
  const option = engine.decision()!.options.find((o) => o.id.startsWith(prefix));
  expect(option, `${prefix}; legal: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!.id);
  finishCardPlay(engine, state);
}

function archetype(state: GameState): PermanentInPlay {
  const p = permanent("p1", "Perfectionist");
  p.tags = ["archetype", "Perfectionist"];
  find(state, "V1").attached.push(p);
  find(state, "V1").blood = 2;
  return p;
}

function successfulBleedToChoice(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ...passAll, // announce
    ...passAll, // state A
    ...passAll, // state C
  ]);
  expect(engine.decision()!.options.some((o) => o.id.startsWith("choice:Perfectionist"))).toBe(true);
}

function toDamage(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ...passAll,
    ["Alice", "pass"],
    ["Bob", "block:M"],
  ]);
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision()!;
    if (dp.window === "combat.damageResolution") return;
    const pick = dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  throw new Error("never reached damage resolution");
}

describe("The Coven (100435)", () => {
  it("PIB 20121031: locks during damage resolution, not during mending or destruction prevention", () => {
    const { state, engine } = masterGame();
    find(state, "V1").blood = 1;
    state.seats[0]!.permanents.push(permanent("coven", "The Coven"));
    // Start in the minion phase; masterGame is used only to attach the card.
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    toDamage(engine);
    const ability = "ability:The Coven:coven:blood:V1";
    expect(ids(engine)).toContain(ability);
    engine.choose(ability);
    expect(find(state, "V1").blood).toBe(3);
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);

    const second = masterGame();
    find(second.state, "V1").blood = 1;
    find(second.state, "V1").disciplines = { for: "basic" };
    find(second.state, "M").strength = 2; // lethal unless prevention is used
    second.state.seats[0]!.permanents.push(permanent("coven", "The Coven"));
    second.state.seats[0]!.hand.push({ id: "delay", name: "Undying Tenacity" });
    const secondTurn = second.state.frames[0]!;
    if (secondTurn.kind === "turn") secondTurn.phase = "minion";
    toDamage(second.engine);
    for (let i = 0; i < 20 && second.engine.decision()!.window !== "combat.wouldGoTorpor"; i++) {
      second.engine.choose("pass");
    }
    expect(second.engine.decision()!.window).toBe("combat.wouldGoTorpor");
    // The destruction-prevention window is not another blood-gain window.
    expect(ids(second.engine).some((o) => o.startsWith("ability:The Coven"))).toBe(false);

    const healing = masterGame();
    find(healing.state, "V1").blood = 1;
    healing.state.seats[0]!.permanents.push(permanent("coven", "The Coven"));
    const healingTurn = healing.state.frames[0]!;
    if (healingTurn.kind === "turn") healingTurn.phase = "minion";
    toDamage(healing.engine);
    // Decline the offered gain. Closing prevention applies the one point and
    // its mend synchronously: control returns only for the NEXT damage item,
    // never for a separate healing window in which The Coven could be used.
    for (let i = 0; i < 20; i++) {
      healing.engine.choose("pass");
      if (healing.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)) break;
    }
    expect(healing.state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1" && e.amount === 1)).toBe(true);
    expect(find(healing.state, "V1").blood).toBe(0);
    expect(healing.engine.decision()!.window).toBe("combat.damageResolution");
  });

  it("LSJ 20100723: the discard-phase handover precedes the outgoing controller's last use", () => {
    // PIB 20111002: the same mandatory handover cannot be rewound if forgotten.
    const { state, engine } = masterGame("The Coven");
    playMaster(engine, state, "play:The Coven");
    runTrace(engine, [
      ["Alice", "pass"], // end master
      ["Alice", "end"], // end minion
      ["Alice", "pass"], // end influence; discard opens and control moves
    ]);
    const held = state.seats.flatMap((s) => s.permanents).find((p) => p.card.name === "The Coven")!;
    expect(held.controller).toBe("Carol");
    expect(engine.decision()!.window).toBe("turn.discard");
    expect(ids(engine).some((o) => o.startsWith("ability:The Coven"))).toBe(false);
  });

  it("RBK contested-cards: a contested Coven still grants the trifle master action", () => {
    const { state, engine } = masterGame("The Coven");
    engine.putPermanentInPlay({
      card: { id: "other", name: "The Coven" }, seat: "Bob", attachTo: null,
      statics: {}, tags: ["The Coven"],
    });
    playMaster(engine, state, "play:The Coven");
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" && tf.masterActionsLeft).toBe(1);
    expect(tf.kind === "turn" && tf.trifleGained).toBe(true);
  });

  it("offers only its controller's ready-region vampires below capacity, including locked ones", () => {
    const { state, engine } = masterGame();
    state.seats[0]!.permanents.push(permanent("coven", "The Coven"));
    Object.assign(find(state, "V1"), { blood: 5, capacity: 5 }); // full
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { blood: 1, capacity: 5 }),
      makeMinion("V3", "Alice", { blood: 1, capacity: 5, locked: true }),
    );
    const offered = ids(engine).filter((o) => o.startsWith("ability:The Coven"));
    expect(offered).toEqual([
      "ability:The Coven:coven:blood:V2",
      "ability:The Coven:coven:blood:V3",
    ]);
    expect(offered.some((o) => o.endsWith(":W"))).toBe(false);
  });
});

describe("Perfectionist (101388)", () => {
  it("LSJ 20070330: a reaction canceled as played still disqualifies the gain", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    archetype(state);
    for (const m of state.seats[1]!.minions) m.locked = true;
    state.seats[1]!.hand.push({ id: "wake", name: "Wake with Evening's Freshness" });
    state.seats[2]!.hand.push({ id: "di", name: "Direct Intervention" });
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ...passAll,
      ["Alice", "pass"],
      ["Bob", "play:Wake with Evening's Freshness"],
    ]);
    let canceled = false;
    let offered = false;
    for (let i = 0; i < 100; i++) {
      if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay" || f.kind === "choice")) break;
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("choice:Perfectionist"))) offered = true;
      if (!canceled && dp.options.some((o) => o.id.startsWith("play:Direct Intervention"))) {
        engine.choose(dp.options.find((o) => o.id.startsWith("play:Direct Intervention"))!.id);
        canceled = true;
      } else {
        engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
      }
    }
    expect(canceled).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Wake with Evening's Freshness")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(offered).toBe(false);
    expect(find(state, "V1").blood).toBe(2);
  });

  it("ANK 20190113: the gain precedes modifiers playable after resolution", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    archetype(state);
    find(state, "V1").disciplines = { for: "basic" };
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    successfulBleedToChoice(engine);
    expect(find(state, "V1").blood).toBe(2);
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("choice:Perfectionist"))!.id);
    expect(find(state, "V1").blood).toBe(3);
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(ids(engine).some((o) => o.startsWith("play:Freak Drive"))).toBe(true);
  });

  it("LSJ 20070411: an unblocked action still qualifies when its target is gone and it has no effect", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    archetype(state);
    find(state, "V1").disciplines = { dom: "basic" };
    const retainer = permanent("r1", "Raven Spy");
    retainer.tags = ["retainer"];
    retainer.life = 1;
    find(state, "M").attached.push(retainer);
    state.seats[0]!.hand.push({ id: "fm", name: "Far Mastery" });
    const play = engine.decision()!.options.find((o) => o.id.startsWith("play:Far Mastery:basic") && o.id.includes(":r1"));
    expect(play).toBeDefined();
    engine.choose(play!.id);
    finishCardPlay(engine, state);
    engine.burnPermanent("r1"); // no suitable target remains at resolution
    for (let i = 0; i < 60 && !engine.decision()?.options.some((o) => o.id.startsWith("choice:Perfectionist")); i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "r1")).toBe(false);
    expect(ids(engine).some((o) => o.startsWith("choice:Perfectionist"))).toBe(true);
  });

  it("ANK 20180719-4: the once-each-turn latch resets when another player's turn begins", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    const attached = archetype(state);
    successfulBleedToChoice(engine);
    engine.choose(engine.decision()!.options.find((o) => o.id.startsWith("choice:Perfectionist"))!.id);
    expect(attached.usedThisTurn).toBe(true);
    engine.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    expect(attached.usedThisTurn).toBe(false);
  });

  it("ANK 20210309-3: the vampire's controller may decline the optional gain", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    const attached = archetype(state);
    successfulBleedToChoice(engine);
    expect(ids(engine)).toContain("pass");
    engine.choose("pass");
    expect(find(state, "V1").blood).toBe(2);
    expect(attached.usedThisTurn).toBeFalsy();
  });
});

describe("Villein (102121)", () => {
  function oldVillein(state: GameState, id: string): void {
    find(state, "V1").attached.push(permanent(id, "Villein", {
      playCostMods: [
        { amount: 1, pays: "pool", cardName: "Minion Tap", controllerOnly: true },
        { amount: 1, pays: "pool", cardName: "Villein", onTarget: true },
      ],
    }));
  }

  function options(engine: VtesEngine) {
    return engine.decision()!.options.filter((o) =>
      o.kind === "playCard" && o.name === "Villein" && o.params["target"] === "V1");
  }

  it("LSJ 20020620: the last pool pays the surcharge without an intervening oust", () => {
    const { state, engine } = masterGame("Villein");
    oldVillein(state, "old");
    find(state, "V1").blood = 2;
    state.seats[0]!.pool = 1;
    const play = options(engine).find((o) => o.kind === "playCard" && o.params["x"] === "2");
    expect(play?.kind === "playCard" && play.cost?.pool).toBe(1);
    const eventStart = state.eventLog.length;
    engine.choose(play!.id);
    finishCardPlay(engine, state);
    expect(find(state, "V1").blood).toBe(0);
    expect(state.seats[0]!.pool).toBe(2); // 1 - 1 surcharge + 2 payout
    expect(state.seats[0]!.ousted).toBe(false);
    const events = state.eventLog.slice(eventStart);
    const paid = events.findIndex((e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1);
    const gained = events.findIndex((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 2);
    expect(paid).toBeGreaterThanOrEqual(0);
    expect(gained).toBeGreaterThan(paid);
    expect(events.slice(paid, gained + 1).some((e) => e.type === "Ousted" && e.seat === "Alice")).toBe(false);
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" && tf.masterActionsLeft).toBe(1); // Trifle
  });

  it("ANK 20210714: a third Villein with only 1 pool is unplayable", () => {
    const { state, engine } = masterGame("Villein");
    oldVillein(state, "old1");
    oldVillein(state, "old2");
    find(state, "V1").blood = 5;
    state.seats[0]!.pool = 1;
    expect(options(engine)).toEqual([]);
    // Positive control: the exact 2-pool surcharge is payable, and the
    // simultaneous payout keeps the controller in the game.
    state.seats[0]!.pool = 2;
    expect(options(engine).length).toBeGreaterThan(0);
  });

  it("LSJ 20100216: an announced five moves only the two blood left at resolution", () => {
    // ANK 20180512-2: the same take-what-you-can resolution ruling.
    const { state, engine } = masterGame("Villein");
    find(state, "V1").blood = 5;
    const play = options(engine).find((o) => o.kind === "playCard" && o.params["x"] === "5")!;
    engine.choose(play.id);
    engine.emit({ type: "BloodBurned", minion: "V1", amount: 3 });
    finishCardPlay(engine, state);
    expect(find(state, "V1").blood).toBe(0);
    expect(state.seats[0]!.pool).toBe(12);
    expect(state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 2)).toBe(true);
    expect(state.eventLog.some((e) => e.type === "PoolGained" && e.seat === "Alice" && e.amount === 5)).toBe(false);
  });
});

describe("printed permanent-master gates", () => {
  it.each([
    ["Creepshow Casino", 2],
    ["Elysian Fields", 2],
    ["Information Highway", 0],
  ] as const)("%s: pays its pool cost and cannot duplicate its controller's unique location", (name, cost) => {
    const { state, engine } = masterGame(name);
    if (name === "Elysian Fields") find(state, "V1").clan = "Lasombra";
    playMaster(engine, state, `play:${name}`);
    expect(state.seats[0]!.pool).toBe(10 - cost);
    expect(state.seats[0]!.permanents.some((p) => p.card.name === name && p.tags.includes("location"))).toBe(true);
    state.seats[0]!.hand.push({ id: "second", name });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    expect(ids(engine).some((o) => o.startsWith(`play:${name}:`))).toBe(false);
  });

  it("Creepshow Casino cannot be locked for a vampire its controller does not control", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    state.seats[0]!.permanents.push(permanent("cc", "Creepshow Casino"));
    runTrace(engine, [["Alice", "hunt:V1"]]);
    engine.emit({ type: "ControlChanged", target: "minion", id: "V1", from: "Alice", to: "Bob" });
    runTrace(engine, [...passAll]);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine).some((o) => o.startsWith("ability:Creepshow Casino"))).toBe(false);
  });

  it("Elysian Fields requires a ready Lasombra to play, not merely to use", () => {
    const { state, engine } = masterGame("Elysian Fields");
    expect(ids(engine).some((o) => o.startsWith("play:Elysian Fields"))).toBe(false);
    find(state, "V1").clan = "Lasombra";
    expect(ids(engine).some((o) => o.startsWith("play:Elysian Fields"))).toBe(true);
  });

  it("Elysian Fields locks for a controlled Lasombra only when stealth is needed", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    find(state, "V1").clan = "Lasombra";
    state.seats[0]!.permanents.push(permanent("ef", "Elysian Fields"));
    runTrace(engine, [["Alice", "bleed:V1"], ...passAll]);
    expect(ids(engine).some((o) => o.startsWith("ability:Elysian Fields"))).toBe(false);
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"]]);
    const ability = "ability:Elysian Fields:ef:stealth";
    expect(ids(engine)).toContain(ability);
    engine.choose(ability);
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Elysian Fields" && e.delta === 1)).toBe(true);
  });

  it("Elysian Fields offers nothing to a non-Lasombra", () => {
    const { state, engine } = masterGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.phase = "minion";
    find(state, "V1").clan = "Ventrue";
    state.seats[0]!.permanents.push(permanent("ef", "Elysian Fields"));
    runTrace(engine, [["Alice", "bleed:V1"], ...passAll, ["Alice", "pass"], ["Bob", "block:M"]]);
    expect(ids(engine).some((o) => o.startsWith("ability:Elysian Fields"))).toBe(false);
  });

  it("Oblivion raises basic to superior and capacity on another player's torpid vampire", () => {
    const { state, engine } = masterGame("Oblivion");
    Object.assign(find(state, "W"), { inTorpor: true, disciplines: { obl: "basic" } });
    playMaster(engine, state, "play:Oblivion:-:W:");
    expect(disciplinesOf(find(state, "W"))["obl"]).toBe("superior");
    expect(capacityOf(find(state, "W"))).toBe(find(state, "W").capacity + 1);
  });

  it("Oblivion cannot be put on a vampire who already has superior Oblivion", () => {
    const { state, engine } = masterGame("Oblivion");
    find(state, "W").disciplines = { obl: "superior" };
    expect(ids(engine).some((o) => o.startsWith("play:Oblivion") && o.includes(":W:"))).toBe(false);
    expect(ids(engine).some((o) => o.startsWith("play:Oblivion") && o.includes(":V1:"))).toBe(true);
  });
});
