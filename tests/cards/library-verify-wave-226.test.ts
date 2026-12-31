/** Wave 226 — Unleash Hell's Fury pseudo-minion and its rulings. */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, findMinion as lookupMinion } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function permanent(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  return {
    card: { id, name }, controller, locked: false, usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) }, tags: [...(h.permanentTags ?? [])],
  };
}
function action(state: GameState): ActionFrame {
  const af = state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action frame");
  return af;
}
function passive(t: T) {
  const dp = t.engine.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, pick.id]]);
}
function settle(t: T, limit = 140) {
  for (let i = 0; i < limit && t.state.frames.length > 1; i++) passive(t);
  expect(t.state.frames.length, "action settled").toBe(1);
}
function bleed(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  state.seats[1]!.permanents.push(permanent("uhf", "Unleash Hell's Fury", "Bob"));
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  return t;
}
function declareFury(t: T) {
  for (let i = 0; i < 50 && !ids(t).includes("block:uhf"); i++) passive(t);
  expect(ids(t), "Fury is offered as a blocker").toContain("block:uhf");
  runTrace(t.engine, [["Bob", "block:uhf"]]);
}
function take(t: T, seat: string, prefix: string) {
  for (let i = 0; i < 60; i++) {
    const dp = t.engine.decision()!;
    const hit = dp.seat === seat ? dp.options.find((o) => o.id.startsWith(prefix)) : undefined;
    if (hit) {
      runTrace(t.engine, [[seat, hit.id]]);
      return hit.id;
    }
    passive(t);
  }
  throw new Error(`never offered ${prefix} to ${seat}: ${ids(t).join(" ")}`);
}
function playedAction(mode: "basic" | "superior", infernal = true) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    disciplines: { dai: mode }, infernal, blood: 4,
  });
  state.seats[0]!.hand = [{ id: "uhf-play", name: "Unleash Hell's Fury" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Unleash Hell's Fury — printed action and block text", () => {
  it("basic is +1 stealth, costs 2 pool, enters play and leaves the actor locked", () => {
    const t = playedAction("basic");
    const play = ids(t).find((o) => o.startsWith("play:Unleash Hell's Fury:basic"));
    expect(play).toBeDefined();
    runTrace(t.engine, [["Alice", play!]]);
    for (let i = 0; i < 20 && !t.state.eventLog.some((e) => e.type === "StealthModified"); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1 &&
      e.source === "Unleash Hell's Fury")).toBe(true);
    settle(t);
    expect(t.state.seats[0]!.pool).toBe(8);
    expect(t.state.seats[0]!.permanents.some((p) => p.card.id === "uhf-play")).toBe(true);
    expect(find(t.state, "V1").locked).toBe(true);
  });

  it("superior also unlocks; a non-infernal vampire cannot play either mode", () => {
    const superior = playedAction("superior");
    take(superior, "Alice", "play:Unleash Hell's Fury:superior");
    settle(superior);
    expect(find(superior.state, "V1").locked).toBe(false);
    const illegal = playedAction("basic", false);
    expect(ids(illegal).some((o) => o.startsWith("play:Unleash Hell's Fury"))).toBe(false);
  });

  it("blocks only actions directed at its controller, even while the permanent is locked", () => {
    const directed = bleed((s) => {
      const uhf = s.seats[1]!.permanents.find((p) => p.card.id === "uhf")!;
      uhf.locked = true;
    });
    declareFury(directed);
    expect(lookupMinion(directed.state, "uhf")?.blood).toBe(0);

    const huntState = threeSeatGame();
    huntState.seats[1]!.permanents.push(permanent("uhf", "Unleash Hell's Fury", "Bob"));
    const hunt = { state: huntState, engine: new VtesEngine(huntState, testRegistry) };
    runTrace(hunt.engine, [["Alice", "hunt:V1"]]);
    for (let i = 0; i < 20 && hunt.engine.decision()?.seat !== "Bob"; i++) passive(hunt);
    expect(ids(hunt)).not.toContain("block:uhf");
  });

  it("can block an action directed at a card its controller controls", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(permanent("uhf", "Unleash Hell's Fury", "Bob"));
    const location = permanent("loc", "The Barrens", "Bob");
    location.tags = ["location"];
    state.seats[1]!.permanents.push(location);
    state.seats[0]!.hand = [{ id: "arson", name: "Arson" }];
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    take(t, "Alice", "play:Arson");
    for (let i = 0; i < 40 && !ids(t).some((o) => o.startsWith("block:")); i++) passive(t);
    expect(ids(t)).toContain("block:uhf");
  });

  it("a successful block burns Fury, deals 1 environmental aggravated damage and starts no combat", () => {
    const t = bleed();
    declareFury(t);
    settle(t);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(false);
    expect(t.state.seats[1]!.ashHeap?.some((c) => c.id === "uhf")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" &&
      e.amount === 1 && e.aggravated && e.source === null)).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(t.state.seats[1]!.pool).toBe(10);
  });
});

describe("Unleash Hell's Fury — ruling interactions", () => {
  it("ANK 20190501: the 9-capacity pseudo-vampire cannot block a Signet bearer", () => {
    const t = bleed((s) => find(s, "V1").attached.push(permanent("signet", "The Signet of King Saul", "Alice")));
    for (let i = 0; i < 40 && !ids(t).includes("block:M"); i++) passive(t);
    expect(ids(t)).not.toContain("block:uhf");
    expect(ids(t)).toContain("block:M");
  });

  it("ANK 20210627: Change of Target and Crypt's Sons cannot precede Fury's payoff", () => {
    const t = bleed((s) => {
      stateCards(s, "Alice", [{ id: "cot", name: "Change of Target" }]);
      Object.assign(find(s, "V1"), { sect: "anarch" });
      const sons = permanent("sons", "Crypt's Sons", "Alice");
      sons.life = 1;
      find(s, "V1").attached.push(sons);
    });
    declareFury(t);
    expect(ids(t)).not.toContain("play:Change of Target");
    expect(ids(t).some((o) => o.startsWith("ability:Crypt's Sons") && o.includes("breakblock"))).toBe(false);
    for (let i = 0; i < 30 && !action(t.state).pseudoMinions; i++) passive(t);
    for (let i = 0; i < 30 && !t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1"); i++) passive(t);
    expect(ids(t).some((o) => o.startsWith("play:Change of Target"))).toBe(true);
    expect(ids(t).some((o) => o.startsWith("ability:Crypt's Sons") && o.includes("breakblock"))).toBe(true);
  });

  it("ANK 20211207: Crypt's Sons may continue only after the damage and burn", () => {
    const t = bleed((s) => {
      Object.assign(find(s, "V1"), { sect: "anarch" });
      const sons = permanent("sons", "Crypt's Sons", "Alice");
      sons.life = 1;
      find(s, "V1").attached.push(sons);
    });
    declareFury(t);
    take(t, "Alice", "ability:Crypt's Sons");
    for (let i = 0; i < 30 && action(t.state).step !== "A"; i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(false);
    expect(action(t.state).step).toBe("A");
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("ANK 20220116: Mirror Walk is simultaneous and Fury still burns and damages", () => {
    const t = bleed((s) => {
      Object.assign(find(s, "V1"), { disciplines: { tha: "superior" }, blood: 4 });
      stateCards(s, "Alice", [{ id: "mw", name: "Mirror Walk" }]);
    });
    declareFury(t);
    take(t, "Alice", "play:Mirror Walk:superior");
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.aggravated)).toBe(true);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("LSJ 20100301: ending the action before block resolution does not stop Fury's payoff", () => {
    const t = bleed((s) => {
      Object.assign(find(s, "V1"), { disciplines: { tha: "superior" }, blood: 4 });
      stateCards(s, "Alice", [{ id: "mw", name: "Mirror Walk" }]);
    });
    declareFury(t);
    take(t, "Alice", "play:Mirror Walk:superior");
    for (let i = 0; i < 30 && !t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1"); i++) passive(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
    expect(t.state.seats[1]!.ashHeap?.some((c) => c.id === "uhf")).toBe(true);
  });

  it("LSJ 20100210: The Kiss of Ra cancels the block without damage or burning Fury", () => {
    const t = bleed((s) => {
      Object.assign(find(s, "V1"), { disciplines: { for: "basic" }, blood: 5 });
      stateCards(s, "Alice", [{ id: "kiss", name: "The Kiss of Ra" }]);
    });
    declareFury(t);
    take(t, "Alice", "play:The Kiss of Ra:basic");
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null)).toBe(false);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("LSJ 20100210: Elder Impersonation bars the same pseudo-minion from trying again", () => {
    const t = bleed((s) => {
      Object.assign(find(s, "V1"), { disciplines: { obf: "superior" }, blood: 4 });
      stateCards(s, "Alice", [{ id: "ei", name: "Elder Impersonation" }]);
    });
    declareFury(t);
    take(t, "Alice", "play:Elder Impersonation:superior");
    for (let i = 0; i < 30 && action(t.state).step !== "A"; i++) passive(t);
    expect(action(t.state).step).toBe("A");
    for (let i = 0; i < 20 && t.engine.decision()?.seat !== "Bob"; i++) passive(t);
    expect(ids(t)).not.toContain("block:uhf");
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null)).toBe(false);
  });

  it("LSJ 20100210: Faceless Night does not lock Fury after a failed attempt", () => {
    const t = bleed((s) => void (find(s, "V1").turnStealth = 3));
    t.engine.lockFailedBlockers(); // Faceless Night [OBF]'s printed rider.
    declareFury(t);
    settle(t);
    const uhf = t.state.seats[1]!.permanents.find((p) => p.card.id === "uhf")!;
    expect(uhf.locked).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "MinionLocked" && e.minion === "uhf")).toBe(false);
  });

  it("ANK 20230226: zero blood cannot pay Tenebrous Form or play Elder Intervention", () => {
    const tenebrous = bleed();
    tenebrous.engine.imposeBlockCost(
      { amount: 1, payWith: "blood", exemptDiscipline: "obt" },
      "Tenebrous Form",
    );
    for (let i = 0; i < 40 && tenebrous.engine.decision()?.seat !== "Bob"; i++) passive(tenebrous);
    expect(ids(tenebrous)).not.toContain("block:uhf");

    const intervention = bleed((s) => stateCards(s, "Bob", [{ id: "int", name: "Elder Intervention" }]));
    declareFury(intervention);
    for (let i = 0; i < 20 && intervention.engine.decision()?.seat !== "Bob"; i++) passive(intervention);
    expect(ids(intervention).some((o) => o.startsWith("play:Elder Intervention"))).toBe(false);
  });

  it("LSJ 19970707: Fury can attempt through Camarilla Exemplary and burns no blood", () => {
    const t = bleed((s) => find(s, "V1").attached.push(permanent("ce", "Camarilla Exemplary", "Alice")));
    declareFury(t);
    expect(lookupMinion(t.state, "uhf")?.blood).toBe(0);
    expect(t.state.eventLog.some((e) => e.type === "BlockDeclared" && e.blocker === "uhf")).toBe(true);
  });

  it("ANK 20211112-2: KRCG News Radio modifies Fury's intercept and changes the outcome", () => {
    const boosted = bleed((s) => {
      find(s, "V1").turnStealth = 3;
      s.seats[1]!.permanents.push(permanent("krcg", "KRCG News Radio", "Bob"));
    });
    declareFury(boosted);
    take(boosted, "Bob", "ability:KRCG News Radio:krcg:intercept");
    settle(boosted);
    expect(boosted.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);

    const control = bleed((s) => void (find(s, "V1").turnStealth = 3));
    declareFury(control);
    settle(control);
    expect(control.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null)).toBe(false);
    expect(control.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(true);
  });

  it("ANK 20230317: Fury's burn is not a minion burn and does not trigger Tension in the Ranks", () => {
    const t = bleed((s) => s.seats[1]!.permanents.push(permanent("tension", "Tension in the Ranks", "Bob")));
    declareFury(t);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(10);
    expect(t.state.seats[1]!.ashHeap?.some((c) => c.id === "uhf")).toBe(true);
  });

  it("LSJ 20091203: burn option works when every infernal vampire is in torpor", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { infernal: true, inTorpor: true });
    state.seats[0]!.hand.push({ id: "burn", name: "Unleash Hell's Fury" });
    Object.assign(state.frames[0]!, { phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id === "burnOption:burn")).toBe(true);
  });

  it("LSJ 20100203-2: a ready infernal disables burn option even with another copy in play", () => {
    const state = threeSeatGame();
    // Meeting the requirements takes the printed [dai] too (p. 17).
    Object.assign(find(state, "V1"), { infernal: true, disciplines: { dai: "basic" } });
    state.seats[0]!.permanents.push(permanent("copy", "Unleash Hell's Fury", "Alice"));
    state.seats[0]!.hand.push({ id: "burn", name: "Unleash Hell's Fury" });
    Object.assign(state.frames[0]!, { phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.id === "burnOption:burn")).toBe(false);
  });

  it("RTR 19991206: simultaneous blocked triggers still apply with Fury's payoff", () => {
    const t = bleed((s) => {
      const beauty = permanent("beauty", "Aching Beauty", "Alice");
      beauty.statics = { blockedPoolToll: { amount: 1 } };
      find(s, "V1").attached.push(beauty);
    });
    declareFury(t);
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(9);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
  });

  it("LSJ 20091125: later effects may end the action after Fury's mandatory effects", () => {
    const t = bleed((s) => stateCards(s, "Alice", [{ id: "cot", name: "Change of Target" }]));
    declareFury(t);
    take(t, "Alice", "play:Change of Target");
    settle(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
    expect(t.state.seats[1]!.permanents.some((p) => p.card.id === "uhf")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });
});

function stateCards(state: GameState, seatId: string, cards: Array<{ id: string; name: string }>) {
  const seat = state.seats.find((s) => s.id === seatId)!;
  seat.hand.push(...cards);
}
