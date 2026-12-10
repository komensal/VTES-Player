/**
 * Wave 236 — the remaining T1 priority cards: Lay Low and eight Brujah.
 * Expectations come from data/vtes-raw.json, the named direct/group rulings
 * and the rulebook, never from the implementation's current output.
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  CombatFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};
const seat = (state: GameState, id: string) => {
  const found = state.seats.find((s) => s.id === id);
  if (!found) throw new Error(`no seat ${id}`);
  return found;
};
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame => {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
};
const combat = (state: GameState): CombatFrame | undefined =>
  state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
const turn = (state: GameState) => {
  const frame = state.frames.find((f) => f.kind === "turn");
  if (frame?.kind !== "turn") throw new Error("no turn frame");
  return frame;
};

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

function attachment(
  id: string,
  name: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay {
  return {
    card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...extra,
  };
}

function passive(dp: DecisionPoint, block = false): Option {
  const pick = (block ? dp.options.find((o) => o.id === "block:W") : undefined) ??
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options[0];
  if (!pick) throw new Error("empty option list");
  return pick;
}

function atTurn(engine: VtesEngine, state: GameState): boolean {
  return engine.decision()?.window === "turn.minion" &&
    !state.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "referendum");
}

function passToTurn(engine: VtesEngine, state: GameState, block = false, limit = 400): void {
  for (let i = 0; i < limit; i++) {
    if (atTurn(engine, state)) return;
    const dp = engine.decision();
    if (!dp) break;
    engine.choose(passive(dp, block).id);
  }
  throw new Error(`turn not reached; options: ${ids(engine).join(", ")}`);
}

function reach(engine: VtesEngine, prefix: string, limit = 400): Option {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const found = dp.options.find((o) => o.id.startsWith(prefix));
    if (found) return found;
    engine.choose(passive(dp).id);
  }
  throw new Error(`option not reached: ${prefix}; options: ${ids(engine).join(", ")}`);
}

/** Return a choice offered before the action finishes, or null at the next minion phase. */
function choiceDuringAction(
  engine: VtesEngine,
  state: GameState,
  prefix: string,
  block = false,
): Option | null {
  for (let i = 0; i < 400; i++) {
    if (atTurn(engine, state)) return null;
    const dp = engine.decision();
    if (!dp) return null;
    const found = dp.options.find((o) => o.id.startsWith(prefix));
    if (found) return found;
    engine.choose(passive(dp, block).id);
  }
  throw new Error(`choice search did not finish: ${prefix}`);
}

// ---------------------------------------------------------------------------
// Lay Low (101075)
// ---------------------------------------------------------------------------

function layLowGame(opts: { controller?: string; owner?: string; temporary?: boolean } = {}): T {
  const state = threeSeatGame();
  const controller = opts.controller ?? "Alice";
  const owner = opts.owner ?? controller;
  const v = find(state, "V1");
  seat(state, "Alice").minions.splice(seat(state, "Alice").minions.indexOf(v), 1);
  Object.assign(v, {
    controller, owner, sect: "anarch" as const, capacity: 6, blood: 4,
    ...(opts.temporary ? { controlRevertsTo: owner } : {}),
  });
  seat(state, controller).minions.push(v);
  Object.assign(find(state, "W"), { inTorpor: true, blood: 1, capacity: 3 });
  find(state, "N").title = "prince"; // the blood hunt can pass; a tie would fail
  seat(state, controller).hand.push({ id: "ll", name: "Lay Low" });
  turn(state).seat = controller;
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function playLayLow(t: T): void {
  expect(ids(t.engine)).toContain("diablerize:V1:W");
  t.engine.choose("diablerize:V1:W");
  let offered = false;
  for (let i = 0; i < 100; i++) {
    if (t.state.frames.every((f) => f.kind === "turn")) break;
    const dp = t.engine.decision();
    if (!dp) break;
    const layLow = dp.options.find((o) => o.id.startsWith("play:Lay Low"));
    if (layLow) {
      offered = true;
      t.engine.choose(layLow.id);
      continue;
    }
    const pick = dp.options.find((o) => o.id.endsWith(":for")) ?? passive(dp);
    t.engine.choose(pick.id);
  }
  expect(offered, "Lay Low was never offered").toBe(true);
  expect(t.state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "V1")).toBe(false);
}

function graduate(t: T, where: string, minion = "V1"): void {
  const u = seat(t.state, where).uncontrolled.find((x) => x.card.id === minion)!;
  u.counters = u.card.capacity;
  turn(t.state).seat = where;
  turn(t.state).phase = "influence";
  turn(t.state).transfersLeft = 4;
  expect(ids(t.engine)).toContain(`inf:out:${minion}`);
  t.engine.choose(`inf:out:${minion}`);
}

describe("Lay Low (101075)", () => {
  it("TOM 19951209 / ANK 20210630: returns with capacity counters, not sooner", () => {
    const t = layLowGame();
    playLayLow(t);
    const u = seat(t.state, "Alice").uncontrolled.find((x) => x.card.id === "V1")!;
    expect(u.counters).toBeLessThan(u.card.capacity);
    turn(t.state).phase = "influence";
    turn(t.state).transfersLeft = 4;
    expect(ids(t.engine)).not.toContain("inf:out:V1");
    graduate(t, "Alice");
    expect(find(t.state, "V1")).toMatchObject({ blood: 6, locked: false });
    expect(seat(t.state, "Alice").uncontrolled).toHaveLength(0);
  });

  it("RTR 20000501 / ANK 20210630: remembers gained and lost titles through the zone move", () => {
    const gained = layLowGame();
    find(gained.state, "V1").title = "primogen";
    playLayLow(gained);
    expect(seat(gained.state, "Alice").uncontrolled[0]!.card.title).toBe("primogen");
    graduate(gained, "Alice");
    expect(find(gained.state, "V1").title).toBe("primogen");

    const lost = layLowGame();
    Object.assign(find(lost.state, "V1"), { title: null, dormantTitle: "baron" as const });
    playLayLow(lost);
    expect(seat(lost.state, "Alice").uncontrolled[0]!.card.dormantTitle).toBe("baron");
    graduate(lost, "Alice");
    expect(find(lost.state, "V1").dormantTitle).toBe("baron");
  });

  it("TOM 19960210 / ANK 20210630: another source's lasting effect resumes on return", () => {
    const t = layLowGame();
    find(t.state, "V1").attached.push(attachment("lasting", "Lasting test effect", {
      controller: "Carol", owner: "Carol", statics: { bleed: 1 }, tags: ["rest-of-game"],
    }));
    playLayLow(t);
    const u = seat(t.state, "Alice").uncontrolled[0]!;
    expect(u.card.attachmentsOutOfPlay).toBe(true);
    expect(u.card.attached.map((p) => p.card.id)).toContain("lasting");
    graduate(t, "Alice");
    expect(find(t.state, "V1").attachmentsOutOfPlay).toBeUndefined();
    turn(t.state).phase = "minion";
    t.engine.choose("bleed:V1");
    expect(currentBleed(t.state, action(t.state))).toBe(2);
  });

  it("RTR 20000501 / ANK 20210630: temporary control breaks to the permanent controller", () => {
    const t = layLowGame({ controller: "Carol", owner: "Alice", temporary: true });
    playLayLow(t);
    expect(seat(t.state, "Alice").uncontrolled.map((u) => u.card.id)).toContain("V1");
    expect(seat(t.state, "Carol").uncontrolled).toHaveLength(0);
    const card = seat(t.state, "Alice").uncontrolled[0]!.card;
    expect(card.controller).toBe("Alice");
    expect(card.controlRevertsTo).toBeUndefined();
    expect(card.controlRevertsAt).toBeUndefined();
    expect(card.controlRevertsAfterAction).toBeUndefined();
  });

  it("ANK 20200408-2 / ANK 20210630: a permanent non-owner controller keeps the vampire", () => {
    const t = layLowGame({ controller: "Carol", owner: "Alice" });
    playLayLow(t);
    expect(seat(t.state, "Carol").uncontrolled.map((u) => u.card.id)).toContain("V1");
    expect(seat(t.state, "Alice").uncontrolled).toHaveLength(0);
    expect(seat(t.state, "Carol").uncontrolled[0]!.card.controller).toBe("Carol");
  });

  it("ANK 20200408-2 / ANK 20210630: owner oust keeps it, controller oust removes it", () => {
    const ownerOusted = layLowGame({ controller: "Carol", owner: "Alice" });
    playLayLow(ownerOusted);
    ownerOusted.engine.emit({ type: "Ousted", seat: "Alice" });
    expect(seat(ownerOusted.state, "Carol").uncontrolled.map((u) => u.card.id)).toContain("V1");

    const controllerOusted = layLowGame({ controller: "Carol", owner: "Alice" });
    playLayLow(controllerOusted);
    controllerOusted.engine.emit({ type: "Ousted", seat: "Carol" });
    expect(seat(controllerOusted.state, "Carol").uncontrolled).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Printed crypt data and static abilities
// ---------------------------------------------------------------------------

describe("T1 Brujah crypt cards", () => {
  it("imports the exact printed sect, titles, capacities and Disciplines", async () => {
    const { importCryptCard } = await import("../../src/ui/cardinfo.ts");
    const expected: Array<[number, string, object]> = [
      [200132, "Ariane (G5)", { sect: "anarch", capacity: 3, title: null,
        disciplines: { cel: "basic", pot: "basic", pre: "basic" } }],
      [201526, "Leumeah (G6)", { sect: "anarch", capacity: 6, title: "baron", titleCity: "Canberra" }],
      [201576, "Aline Gädeke (G6)", { sect: "anarch", capacity: 7, title: "baron", titleCity: "Mannheim" }],
      [201585, "Elen Kamjian (G6)", { sect: "anarch", capacity: 4,
        disciplines: { cel: "superior", pot: "superior" } }],
      [201609, "Octane (G6)", { sect: "anarch", capacity: 6, title: null,
        disciplines: { cel: "superior", pot: "superior", pre: "superior" } }],
      [201613, "Theo Bell (G6)", { sect: "anarch", capacity: 8, title: null }],
      [201614, "Valeriya Zinovieva (G6)", { sect: "anarch", capacity: 7, title: "baron", titleCity: "Moscow" }],
      [201658, "Saku Pihlajamäki (G6)", { sect: "anarch", capacity: 8, title: "baron", titleCity: "Helsinki" }],
    ];
    for (const [id, name, fields] of expected) {
      expect(importCryptCard(id), name).toMatchObject({ name, ...fields });
    }
  });

  it("Ariane gets -1 stealth only during undirected actions", () => {
    const hunt = threeSeatGame();
    give(find(hunt, "V1"), "Ariane (G5)");
    const huntEngine = new VtesEngine(hunt, testRegistry);
    huntEngine.choose("hunt:V1");
    expect(currentStealth(hunt, action(hunt).actionId)).toBe(0);

    const bleed = threeSeatGame();
    give(find(bleed, "V1"), "Ariane (G5)");
    const bleedEngine = new VtesEngine(bleed, testRegistry);
    bleedEngine.choose("bleed:V1");
    expect(currentStealth(bleed, action(bleed).actionId)).toBe(0);

    const control = threeSeatGame();
    const controlEngine = new VtesEngine(control, testRegistry);
    controlEngine.choose("hunt:V1");
    expect(currentStealth(control, action(control).actionId)).toBe(1);
  });

  function fight(name?: string): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 6 });
    Object.assign(find(state, "W"), { blood: 6, capacity: 6 });
    if (name) give(find(state, "V1"), name);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    for (let i = 0; i < 80 && !combat(state); i++) {
      const dp = engine.decision()!;
      engine.choose(passive(dp, true).id);
    }
    expect(combat(state), "combat started").toBeDefined();
    return { state, engine };
  }

  it.each(["Theo Bell (G6)", "Valeriya Zinovieva (G6)"])("%s adds one real hand-strike damage", (name) => {
    const t = fight(name);
    passToTurn(t.engine, t.state);
    const damage = t.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
    expect(damage?.type === "DamageInflicted" ? damage.amount : 0).toBe(2);
    const control = fight();
    passToTurn(control.engine, control.state);
    const base = control.state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "W");
    expect(base?.type === "DamageInflicted" ? base.amount : 0).toBe(1);
  });

  it("Saku's maneuver is optional and can be spent only once in a combat", () => {
    const t = fight("Saku Pihlajamäki (G6)");
    expect(combat(t.state)!.maneuverCredits.acting).toBe(1);
    const offered = reach(t.engine, "maneuver:credit");
    t.engine.choose(offered.id);
    expect(combat(t.state)!.maneuverCredits.acting).toBe(0);
    for (let i = 0; i < 12; i++) {
      const dp = t.engine.decision()!;
      if (dp.window === "combat.range" && dp.seat === "Alice") {
        expect(ids(t.engine)).not.toContain("maneuver:credit");
        break;
      }
      t.engine.choose(passive(dp).id);
    }
    const control = fight();
    expect(combat(control.state)!.maneuverCredits.acting).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Aline Gädeke (201576)
// ---------------------------------------------------------------------------

function alineGame(setup: (state: GameState, aline: MinionState) => void = () => {}): T {
  const state = threeSeatGame();
  const aline = makeMinion("V2", "Alice", { blood: 4, sect: "anarch", locked: true });
  give(aline, "Aline Gädeke (G6)");
  state.seats[0]!.minions.push(aline);
  Object.assign(find(state, "V1"), { sect: "anarch", blood: 5 });
  setup(state, aline);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Aline Gädeke (201576)", () => {
  it("ANK 20220814: unlocks after another vampire's action makes it Anarch", () => {
    const t = alineGame((state) => {
      Object.assign(find(state, "V1"), { sect: "camarilla", title: "prince" });
      seat(state, "Alice").hand.push({ id: "as", name: "Anarch Secession" });
    });
    t.engine.choose(reach(t.engine, "play:Anarch Secession").id);
    const choice = choiceDuringAction(t.engine, t.state, "choice:Aline");
    expect(choice).not.toBeNull();
    expect(find(t.state, "V1").sect).toBe("anarch");
    t.engine.choose(choice!.id);
    expect(find(t.state, "V2")).toMatchObject({ locked: false, blood: 3 });
  });

  it("LSJ 20011022: the ability works in torpor without removing torpor", () => {
    const t = alineGame((_state, aline) => { aline.inTorpor = true; });
    t.engine.choose("bleed:V1");
    const choice = choiceDuringAction(t.engine, t.state, "choice:Aline");
    expect(choice).not.toBeNull();
    t.engine.choose(choice!.id);
    expect(find(t.state, "V2")).toMatchObject({ locked: false, inTorpor: true, blood: 3 });
  });

  it("ANK 20220218: an unblocked fizzle is still a successful action for her trigger", () => {
    const t = alineGame((state) => {
      Object.assign(find(state, "V1"), { disciplines: { cel: "basic" }, blood: 8 });
      find(state, "W").locked = true;
      seat(state, "Alice").hand.push({ id: "mm", name: "Make the Misere" });
    });
    runTrace(t.engine, [
      ["Alice", "play:Make the Misere:basic:V1:W:mm"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    find(t.state, "W").locked = false; // the announced target is now illegal: fizzle
    const choice = choiceDuringAction(t.engine, t.state, "choice:Aline");
    expect(choice).not.toBeNull();
    expect(t.state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
  });

  it("does not trigger for her own action or for a blocked action", () => {
    const own = threeSeatGame();
    give(find(own, "V1"), "Aline Gädeke (G6)");
    Object.assign(find(own, "V1"), { sect: "anarch", blood: 4 });
    const ownEngine = new VtesEngine(own, testRegistry);
    ownEngine.choose("bleed:V1");
    expect(choiceDuringAction(ownEngine, own, "choice:Aline")).toBeNull();

    const blocked = alineGame();
    blocked.engine.choose("bleed:V1");
    expect(choiceDuringAction(blocked.engine, blocked.state, "choice:Aline", true)).toBeNull();
  });

  it("burns one blood and honors once each turn even if she locks again", () => {
    const t = alineGame((state) => {
      state.seats[0]!.minions.push(makeMinion("V3", "Alice", { sect: "anarch", blood: 3 }));
    });
    t.engine.choose("bleed:V1");
    const first = choiceDuringAction(t.engine, t.state, "choice:Aline");
    expect(first).not.toBeNull();
    t.engine.choose(first!.id);
    expect(find(t.state, "V2")).toMatchObject({ locked: false, blood: 3 });
    passToTurn(t.engine, t.state);
    find(t.state, "V2").locked = true; // isolate the once-per-turn latch
    t.engine.choose("bleed:V3");
    expect(choiceDuringAction(t.engine, t.state, "choice:Aline")).toBeNull();
    expect(find(t.state, "V2")).toMatchObject({ locked: true, blood: 3 });
  });
});

// ---------------------------------------------------------------------------
// Elen Kamjian (201585)
// ---------------------------------------------------------------------------

function elenGame(lockedOther: boolean): T {
  const state = threeSeatGame();
  const elen = give(find(state, "V1"), "Elen Kamjian (G6)");
  Object.assign(elen, {
    name: "Elen Kamjian (G6)", sect: "anarch", capacity: 4, blood: 4,
    disciplines: { cel: "superior", pot: "superior" },
  });
  state.seats[0]!.minions.push(makeMinion("V9", "Alice", { locked: lockedOther }));
  state.seats[0]!.minions.push(makeMinion("V10", "Alice"));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Elen Kamjian (201585)", () => {
  it("LSJ 20090226 / ANK 20211009-2: after the compulsory bleed, unlocking frees her action choice", () => {
    const t = elenGame(true);
    expect(ids(t.engine)).toContain("bleed:V1");
    expect(ids(t.engine)).not.toContain("hunt:V1");
    t.engine.choose("bleed:V1");
    passToTurn(t.engine, t.state);
    expect(find(t.state, "V1").mandatoryBleedThisTurn).toBe(true);
    t.engine.emit({ type: "MinionUnlocked", minion: "V1" });
    const options = ids(t.engine);
    expect(options).toContain("hunt:V1");
    expect(options).not.toContain("bleed:V1"); // her one ordinary bleed is spent
    expect(options).toContain("end");
  });

  it("ANK 20211009-2: Flurry of Action does not discharge the compulsory basic bleed", () => {
    const t = elenGame(false);
    seat(t.state, "Alice").hand.push({ id: "flurry", name: "Flurry of Action" });
    t.engine.choose(reach(t.engine, "play:Flurry of Action:superior").id);
    find(t.state, "V9").locked = true; // the obligation applies after Flurry
    passToTurn(t.engine, t.state);
    const elen = find(t.state, "V1");
    expect(elen.bledThisTurn).toBe(true);
    expect(elen.mandatoryBleedThisTurn).not.toBe(true);
    expect(elen.locked).toBe(false); // superior Flurry really unlocked her
    expect(ids(t.engine)).not.toContain("hunt:V1");
    expect(ids(t.engine)).not.toContain("bleed:V1");
    expect(ids(t.engine)).toContain("hunt:V10"); // only Elen is stuck
  });

  it("ANK 20211009-2: an already-spent bleed leaves her stuck when the duty appears", () => {
    const t = elenGame(false);
    t.engine.choose("bleed:V1"); // voluntary basic bleed while no minion is locked
    find(t.state, "V9").locked = true;
    passToTurn(t.engine, t.state);
    t.engine.emit({ type: "MinionUnlocked", minion: "V1" });
    expect(find(t.state, "V1").mandatoryBleedThisTurn).not.toBe(true);
    expect(ids(t.engine)).not.toContain("hunt:V1");
    expect(ids(t.engine)).not.toContain("bleed:V1");
    expect(ids(t.engine)).toContain("hunt:V10");
    expect(ids(t.engine)).toContain("end");
  });
});

// ---------------------------------------------------------------------------
// Theo Bell's cross-group advanced merge (201613)
// ---------------------------------------------------------------------------

describe("Theo Bell (201613)", () => {
  function mergeGame(advanced: boolean): T {
    const state = threeSeatGame();
    const theo = give(find(state, "V1"), "Theo Bell (G6)");
    Object.assign(theo, { name: "Theo Bell (G6)", capacity: 8 });
    const incomingName = advanced ? "Theo Bell (G2 ADV)" : "Theo Bell (G6)";
    const incoming = makeMinion("adv", "Alice", {
      name: incomingName, capacity: 6, inUncontrolledRegion: true,
    });
    if (advanced) give(incoming, incomingName);
    seat(state, "Alice").uncontrolled.push({ card: incoming, counters: 0 });
    turn(state).phase = "influence";
    turn(state).transfersLeft = 4;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("ANK 20220805-2: controlled G6 Theo merges with the G2 advanced printing", () => {
    const t = mergeGame(true);
    expect(ids(t.engine)).toContain("inf:merge:V1:adv");
    t.engine.choose("inf:merge:V1:adv");
    expect(t.state.eventLog.some((e) => e.type === "VampireMerged" && e.controlled === "V1")).toBe(true);
    expect(find(t.state, "V1").name).toBe("Theo Bell (G2 ADV)");
    expect(find(t.state, "V1").attached.filter((p) => p.card.id === "V1" || p.card.id === "adv")).toHaveLength(2);
    expect(seat(t.state, "Alice").uncontrolled).toHaveLength(0);
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(turn(t.state).transfersLeft).toBe(0);
  });

  it("two ordinary base printings do not pair — the merge negative control", () => {
    const t = mergeGame(false);
    expect(ids(t.engine)).not.toContain("inf:merge:V1:adv");
  });
});
