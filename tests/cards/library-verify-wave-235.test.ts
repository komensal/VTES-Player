/**
 * Wave 235 — priority action/reaction windows: Kine Resources Contested,
 * Organized Resistance, Bait and Switch, Touch of Pain, On the Qui Vive and
 * Protection Racket. Expectations come from the printed cards, rulebook and
 * the direct/group rulings named by rules:lookup, never from current output.
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
};

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const action = (state: GameState): ActionFrame => {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action frame");
  return frame;
};
const attached = (
  id: string,
  name: string,
  extra: Partial<PermanentInPlay> = {},
): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...extra,
});

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 400,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice = prefer(dp) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

function reach(
  engine: VtesEngine,
  predicate: (option: Option) => boolean,
  onStep: (dp: DecisionPoint) => void = () => {},
): Option {
  let found: Option | undefined;
  until(engine, (dp) => {
    onStep(dp);
    found = dp.options.find(predicate);
    return found !== undefined;
  });
  return found!;
}

const prefix = (text: string) => (option: Option): boolean => option.id.startsWith(text);

function resolveCard(engine: VtesEngine, state: GameState, option: Option): void {
  if (option.kind !== "playCard") throw new Error(`not a card: ${option.id}`);
  engine.choose(option.id);
  until(engine, () => state.eventLog.some((event) =>
    event.type === "CardResolved" && event.cardId === option.card));
}

function playResolved(engine: VtesEngine, state: GameState, text: string): Option {
  const option = reach(engine, prefix(text));
  resolveCard(engine, state, option);
  return option;
}

function toTurn(engine: VtesEngine, state: GameState): void {
  until(engine, (dp) => dp.window === "turn.minion" &&
    !state.frames.some((frame) => frame.kind === "action" || frame.kind === "referendum" || frame.kind === "combat"));
}

// ---------------------------------------------------------------------------
// Kine Resources Contested (101056)
// ---------------------------------------------------------------------------

function krcToTerms(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  find(state, "V1").blood = 4;
  state.seats[0]!.hand.push({ id: "krc", name: "Kine Resources Contested" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(reach(engine, prefix("play:Kine Resources Contested")).id);
  reach(engine, prefix("terms:"));
  return { state, engine };
}

function passKrc(state: GameState, engine: VtesEngine, terms: string): void {
  engine.choose(terms);
  engine.choose(reach(engine, prefix("vote:caller:for")).id);
  until(engine, () => state.eventLog.some((event) => event.type === "ReferendumResolved"));
  toTurn(engine, state);
}

function krcMultiOust(): GameState {
  const { state, engine } = krcToTerms((s) => {
    s.seats[1]!.pool = 2;
    s.seats[2]!.pool = 1;
    s.seats.push({
      ...structuredClone(s.seats[2]!),
      id: "Dave",
      pool: 10,
      minions: [makeMinion("D", "Dave")],
    });
  });
  // Carol has only 1 pool: allocating 2 is expressly legal. Bob and Carol
  // are ousted by the same referendum; Alice and Dave survive.
  passKrc(state, engine, "terms:Bob=2,Carol=2");
  return state;
}

describe("Kine Resources Contested (101056)", () => {
  it("LSJ 20000622 (7819.101056): no four-point single target, self-allocation is legal and burns on passage", () => {
    const { state, engine } = krcToTerms();
    const terms = engine.decision()!.options.filter((option) => option.kind === "chooseTerms");
    expect(terms.length).toBeGreaterThan(0);
    expect(terms.every((option) => {
      const alloc = option.params["alloc"]!;
      const values = alloc.split(",").map((part) => Number(part.split("=")[1]));
      return values.reduce((a, b) => a + b, 0) === 4 && values.filter((n) => n > 0).length >= 2;
    })).toBe(true);
    expect(ids(engine)).not.toContain("terms:Bob=4");
    expect(ids(engine)).toContain("terms:Alice=1,Bob=3");
    passKrc(state, engine, "terms:Alice=1,Bob=3");
    expect(state.seats.map((seat) => seat.pool)).toEqual([9, 7, 10]);
  });

  it("LSJ 20020819: allocation may exceed a Methuselah's remaining pool", () => {
    const state = krcMultiOust();
    expect(state.seats[1]!.ousted).toBe(true);
    expect(state.seats[2]!.ousted).toBe(true);
    expect(state.eventLog.some((event) =>
      event.type === "PoolBurned" && event.seat === "Carol" && event.amount === 2)).toBe(true);
  });

  it("LSJ 20000309: simultaneous ousts award prey VPs, but only survivors gain the six pool", () => {
    const state = krcMultiOust();
    const [alice, bob, carol, dave] = state.seats;
    expect(bob).toMatchObject({ ousted: true, victoryPoints: 1, pool: 0 });
    // Over-allocation can take an ousted seat negative; Life Boon explicitly
    // knows how to compensate that negative total [RTR 19970630].
    expect(carol).toMatchObject({ ousted: true, victoryPoints: 0, pool: -1 });
    expect(alice).toMatchObject({ ousted: false, victoryPoints: 1, pool: 16 });
    expect(dave).toMatchObject({ ousted: false, victoryPoints: 0, pool: 10 });
  });
});

// ---------------------------------------------------------------------------
// Organized Resistance (102230)
// ---------------------------------------------------------------------------

function organizedGame(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "basic" } });
  Object.assign(find(state, "W"), { title: "baron", sect: "anarch", locked: true, blood: 4 });
  Object.assign(find(state, "M"), { sect: "anarch", blood: 4 });
  state.seats[1]!.hand.push({ id: "or", name: "Organized Resistance" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function stateA(engine: VtesEngine, state: GameState, seat: string): DecisionPoint {
  return until(engine, (dp) => dp.seat === seat && dp.window === "action.effects" && action(state).step === "A");
}

describe("Organized Resistance (102230)", () => {
  it("LSJ 20080603: a Baron requirement also requires an Anarch", () => {
    const { state, engine } = organizedGame((s) => { find(s, "M").locked = true; });
    engine.choose("bleed:V1");
    find(state, "W").sect = "camarilla";
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Organized Resistance"))).toBe(false);
    find(state, "W").sect = "anarch";
    expect(ids(engine)).toContain("play:Organized Resistance:basic:W:unlock:M:or");
  });
  // LSJ 20050128: same Require a Baron group rule asserted by LSJ 20080603 above.

  it("printed: \"usable by a locked baron\" permits a locked one and does not bar an unlocked one; a non-baron never may", () => {
    const offered = (locked: boolean, title: "baron" | null): boolean => {
      const t = organizedGame((s) => {
        find(s, "M").locked = true;
        Object.assign(find(s, "W"), { locked, title });
      });
      t.engine.choose("bleed:V1");
      stateA(t.engine, t.state, "Bob");
      return ids(t.engine).includes("play:Organized Resistance:basic:W:unlock:M:or");
    };
    expect(offered(true, "baron")).toBe(true);
    expect(offered(false, "baron")).toBe(true);
    expect(offered(true, null)).toBe(false);
  });

  it("printed (negative): its intercept mode requires a live need", () => {
    const noNeed = organizedGame();
    noNeed.engine.choose("bleed:V1");
    noNeed.engine.choose(reach(noNeed.engine, prefix("block:M")).id);
    until(noNeed.engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects" &&
      noNeed.state.frames.some((frame) => frame.kind === "blockAttempt"));
    expect(ids(noNeed.engine)).not.toContain("play:Organized Resistance:basic:W:intercept:M:or");
  });

  it("printed: unlocks an Anarch into a forced block with +1 intercept even when intercept is not needed", () => {
    const { state, engine } = organizedGame((s) => { find(s, "M").locked = true; });
    engine.choose("bleed:V1");
    playResolved(engine, state, "play:Organized Resistance:basic:W:unlock:M");
    expect(find(state, "M").locked).toBe(false);
    until(engine, () => state.eventLog.some((event) => event.type === "CombatBegan"));
    expect(state.eventLog.some((event) =>
      event.type === "InterceptModified" && event.minion === "M" && event.delta === 1)).toBe(true);
    expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
  });

  it("LSJ 20090514: unlocking Ambush's target does not cancel the block attempt or resulting combat", () => {
    const { state, engine } = organizedGame((s) => {
      find(s, "M").locked = true;
      s.seats[0]!.hand.push({ id: "amb", name: "Ambush" });
    });
    engine.choose(reach(engine, (option) =>
      option.id.startsWith("play:Ambush") && option.id.includes(":M")).id);
    playResolved(engine, state, "play:Organized Resistance:basic:W:unlock:M");
    expect(find(state, "M").locked).toBe(false);
    until(engine, () => state.eventLog.some((event) => event.type === "CombatBegan"));
    expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "M")).toBe(true);
  });

  it("ANK 20181122-2: the Anarch already attempting to block can receive its intercept", () => {
    const { state, engine } = organizedGame((s) => {
      s.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    });
    engine.choose("bleed:V1");
    engine.choose(reach(engine, prefix("block:M")).id);
    playResolved(engine, state, "play:Lost in Crowds:basic");
    playResolved(engine, state, "play:Organized Resistance:basic:W:intercept:M");
    expect(state.eventLog.some((event) => event.type === "InterceptModified" &&
      event.minion === "M" && event.delta === 1 && event.source === "Organized Resistance")).toBe(true);
  });

  it("LSJ 20010714-2: a vampire that cannot attempt to block is not an unlock target", () => {
    const { state, engine } = organizedGame((s) => {
      find(s, "M").locked = true;
      find(s, "M").attached.push(attached("px", "Pentex™ Subversion", { statics: { cannotBlock: true } }));
    });
    engine.choose("bleed:V1");
    stateA(engine, state, "Bob");
    expect(ids(engine)).not.toContain("play:Organized Resistance:basic:W:unlock:M:or");
    expect(ids(engine)).toContain("play:Organized Resistance:basic:W:unlock:W:or");
  });

  it("ANK 20180623: does not ignore the normal target/prey/predator block restrictions", () => {
    const { state, engine } = organizedGame((s) => {
      Object.assign(find(s, "N"), { title: "baron", sect: "anarch", locked: true });
      s.seats[2]!.hand.push({ id: "or-n", name: "Organized Resistance" });
    });
    engine.choose("bleed:V1");
    stateA(engine, state, "Carol");
    expect(ids(engine).some((id) => id.startsWith("play:Organized Resistance"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Bait and Switch (102218)
// ---------------------------------------------------------------------------

function baitGame(setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4 });
  Object.assign(find(state, "M"), { blood: 4, title: "baron", sect: "anarch" });
  state.seats[1]!.hand.push({ id: "bs", name: "Bait and Switch" });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Bait and Switch (102218)", () => {
  it("LSJ 20080603: requires an Anarch baron, not merely the title", () => {
    const { state, engine } = baitGame();
    find(state, "M").sect = "camarilla";
    until(engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects" && action(state).step === "C");
    expect(ids(engine).some((id) => id.startsWith("play:Bait and Switch"))).toBe(false);
    find(state, "M").sect = "anarch";
    const bait = reach(engine, prefix("play:Bait and Switch"));
    expect(bait.id).toContain(":Carol");
  });
  // LSJ 20050128: same Require a Baron group rule asserted by LSJ 20080603 above.

  it("printed: locks the reactor, excludes both old targets, and lets the new target block", () => {
    const { state, engine } = baitGame();
    const bait = reach(engine, prefix("play:Bait and Switch"));
    expect(bait.id).toContain(":Carol");
    expect(bait.id).not.toContain(":Alice");
    expect(bait.id).not.toContain(":Bob");
    resolveCard(engine, state, bait);
    expect(find(state, "M").locked).toBe(true);
    expect(action(state).target).toBe("Carol");
    expect(reach(engine, prefix("block:N")).id).toBe("block:N");
  });

  it("ANK 20211003: remains usable after a block attempt fails", () => {
    const { state, engine } = baitGame((s) => {
      find(s, "V1").disciplines = { obf: "basic" };
      s.seats[0]!.hand.push({ id: "lic", name: "Lost in Crowds" });
    });
    engine.choose(reach(engine, prefix("block:W")).id);
    playResolved(engine, state, "play:Lost in Crowds:basic");
    until(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "W"));
    expect(reach(engine, prefix("play:Bait and Switch")).id).toContain(":Carol");
  });

  it("LSJ 19980105: offered before Spying Mission, never after that would-succeed modifier", () => {
    const first = baitGame((s) => {
      find(s, "V1").disciplines = { obf: "superior" };
      s.seats[0]!.hand.push({ id: "sm", name: "Spying Mission" });
    });
    expect(reach(first.engine, prefix("play:Bait and Switch")).id).toContain(":Carol");

    const second = baitGame((s) => {
      find(s, "V1").disciplines = { obf: "superior" };
      s.seats[0]!.hand.push({ id: "sm", name: "Spying Mission" });
    });
    let played = false;
    let offeredAfter = false;
    for (let i = 0; i < 100 && second.state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = second.engine.decision()!;
      if (played && dp.options.some((option) => option.id.startsWith("play:Bait and Switch"))) offeredAfter = true;
      const spying = played ? undefined : dp.options.find((option) => option.id.startsWith("play:Spying Mission:superior"));
      if (spying) played = true;
      second.engine.choose((spying ?? dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(played).toBe(true);
    expect(offeredAfter).toBe(false);
  });

  it("PIB 20130711: cannot redirect to a Methuselah protected from that bleeder by Minor Boon", () => {
    const barred = baitGame((s) => {
      find(s, "V1").attached.push(attached("mb", "Minor Boon", {
        controller: "Carol", statics: { cannotBleedController: true },
      }));
    });
    until(barred.engine, (dp) => dp.seat === "Bob" && dp.window === "action.effects" && action(barred.state).step === "C");
    expect(ids(barred.engine).some((id) => id.startsWith("play:Bait and Switch"))).toBe(false);

    const control = baitGame();
    expect(reach(control.engine, prefix("play:Bait and Switch")).id).toContain(":Carol");
  });

  it("LSJ 20061213: cannot be used before every block has been declined", () => {
    const { state, engine } = baitGame();
    stateA(engine, state, "Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Bait and Switch"))).toBe(false);
    expect(reach(engine, prefix("play:Bait and Switch")).id).toContain(":Carol");
  });

  it("LSJ 20061211: cancellation leaves blocks declined, while a later target change reopens them", () => {
    const { state, engine } = baitGame((s) => {
      Object.assign(find(s, "W"), { disciplines: { dom: "superior" }, blood: 4 });
      s.seats[1]!.hand.push({ id: "def", name: "Deflection" });
      s.seats[0]!.hand.push({ id: "cp", name: "Contingency Planning" });
    });
    engine.choose(reach(engine, prefix("play:Bait and Switch")).id);
    playResolved(engine, state, "play:Contingency Planning");
    let blocksOffered = false;
    const deflection = reach(engine, (option) =>
      option.id.startsWith("play:Deflection:superior") && option.id.includes(":Carol"),
    (dp) => { if (dp.options.some((option) => option.id.startsWith("block:"))) blocksOffered = true; });
    expect(blocksOffered).toBe(false);
    expect(state.eventLog.some((event) => event.type === "BlockDeclared")).toBe(false);
    resolveCard(engine, state, deflection);
    expect(reach(engine, prefix("block:N")).id).toBe("block:N");
  });
});

// ---------------------------------------------------------------------------
// Touch of Pain (101999)
// ---------------------------------------------------------------------------

function touchBleed(level: "basic" | "superior" = "basic"): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4 });
  Object.assign(find(state, "W"), { blood: 4, disciplines: { pot: level } });
  state.seats[1]!.hand.push({ id: "tp", name: "Touch of Pain" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine };
}

describe("Touch of Pain (101999)", () => {
  it("printed [pot]/[POT]: pays one blood and inflicts one/two damage after a successful bleed", () => {
    for (const [level, damage] of [["basic", 1], ["superior", 2]] as const) {
      const { state, engine } = touchBleed(level);
      expect(ids(engine).some((id) => id.startsWith("play:Touch of Pain"))).toBe(false);
      playResolved(engine, state, `play:Touch of Pain:${level}:W:tp`);
      expect(state.seats[1]!.pool).toBe(9);
      expect(find(state, "V1").blood).toBe(4 - damage);
      expect(find(state, "W").blood).toBe(3);
    }
  });

  it("printed (negative): not usable against another Methuselah's bleed", () => {
    const { state, engine } = touchBleed();
    state.seats[1]!.hand = [];
    Object.assign(find(state, "N"), { disciplines: { pot: "basic" }, blood: 4 });
    state.seats[2]!.hand.push({ id: "tp-n", name: "Touch of Pain" });
    let offered = false;
    for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id.startsWith("play:Touch of Pain"))) offered = true;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("rulebook pp. 46–47: an unblocked bleed reduced to zero is not a successful bleed", () => {
    const { state, engine } = touchBleed();
    Object.assign(find(state, "M"), { disciplines: { for: "basic" }, sect: "anarch", blood: 4 });
    state.seats[1]!.hand.push({ id: "de", name: "Deep Ecology" });
    playResolved(engine, state, "play:Deep Ecology:basic:M:reduce");
    let offered = false;
    for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind === "action"); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id.startsWith("play:Touch of Pain"))) offered = true;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(offered).toBe(false);
    expect(state.seats[1]!.pool).toBe(10);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("printed (negative): a failed referendum does not offer it", () => {
    const { state, engine } = krcToTerms((s) => {
      Object.assign(find(s, "W"), { disciplines: { pot: "basic" }, title: "primogen", blood: 4 });
      s.seats[1]!.hand.push({ id: "tp", name: "Touch of Pain" });
    });
    engine.choose("terms:Bob=2,Carol=2");
    engine.choose(reach(engine, prefix("vote:caller:for")).id);
    engine.choose(reach(engine, prefix("vote:W:against")).id);
    let offered = false;
    for (let i = 0; i < 100 && state.frames.some((frame) => frame.kind === "referendum"); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id.startsWith("play:Touch of Pain"))) offered = true;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.eventLog.some((event) => event.type === "ReferendumResolved" && !event.passed)).toBe(true);
    expect(offered).toBe(false);
    expect(find(state, "V1").blood).toBe(4);
  });

  function ordering(touchFirst: boolean): void {
    const { state, engine } = touchBleed();
    Object.assign(find(state, "V1"), { disciplines: { for: "basic" } });
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    const touch = () => playResolved(engine, state, "play:Touch of Pain:basic:W:tp");
    const freak = () => playResolved(engine, state, "play:Freak Drive:basic:V1:fd");
    if (touchFirst) { touch(); freak(); } else { freak(); touch(); }
    expect(find(state, "V1").blood).toBe(2); // one Touch damage and one Freak Drive cost
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "W").blood).toBe(3);
  }

  for (const ruling of ["PIB 20150915", "LSJ 19981028", "ANK 20190425"]) {
    it(`${ruling}: after-resolution effects can be played before or after Touch of Pain`, () => {
      ordering(true);
      ordering(false);
    });
  }
});

// ---------------------------------------------------------------------------
// On the Qui Vive (101321)
// ---------------------------------------------------------------------------

describe("On the Qui Vive (101321)", () => {
  it("TOM 19951129: the woken minion may decline both the block and every later reaction", () => {
    const { state, engine } = touchBleed();
    find(state, "W").locked = true;
    state.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    playResolved(engine, state, "play:On the Qui Vive:basic:W:qv");
    expect(reach(engine, prefix("block:W")).id).toBe("block:W"); // option, not obligation
    toTurn(engine, state);
    expect(state.eventLog.some((event) => event.type === "BlockDeclared" && event.blocker === "W")).toBe(false);
    expect(state.seats[1]!.hand.map((card) => card.id)).toContain("tp");
    expect(find(state, "W").locked).toBe(true);
    expect(find(state, "W").awake).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("LSJ 20091123: wakes after action resolution and thereby enables a later reaction", () => {
    const { state, engine } = touchBleed();
    find(state, "W").locked = true;
    state.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    let wake: Option | undefined;
    until(engine, (dp) => {
      wake = dp.window === "action.afterResolution"
        ? dp.options.find(prefix("play:On the Qui Vive:basic:W:qv"))
        : undefined;
      return wake !== undefined;
    });
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(ids(engine).some((id) => id.startsWith("play:Touch of Pain"))).toBe(false);
    resolveCard(engine, state, wake!);
    playResolved(engine, state, "play:Touch of Pain:basic:W:tp");
    expect(find(state, "W").locked).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("ANK 20210817: may answer a card as it is played outside combat", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "basic" }, blood: 4 });
    find(state, "W").locked = true;
    state.seats[0]!.hand.push({ id: "cond", name: "Conditioning" });
    state.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    engine.choose(reach(engine, prefix("play:Conditioning:basic:V1")).id);
    expect(state.frames.some((frame) => frame.kind === "cardPlay")).toBe(true);
    playResolved(engine, state, "play:On the Qui Vive:basic:W:qv");
    expect(find(state, "W")).toMatchObject({ locked: true, awake: true });
  });

  it("ANK 20210817 (negative): not with no action, and not during a combat card's as-played window", () => {
    const idle = threeSeatGame();
    find(idle, "W").locked = true;
    idle.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    const idleEngine = new VtesEngine(idle, testRegistry);
    expect(ids(idleEngine).some((id) => id.startsWith("play:On the Qui Vive"))).toBe(false);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { cel: "basic" }, blood: 4 });
    find(state, "M").locked = true;
    state.seats[0]!.hand.push({ id: "pur", name: "Pursuit" });
    state.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    engine.choose(reach(engine, prefix("block:W")).id);
    engine.choose(reach(engine, prefix("play:Pursuit:basic:V1")).id);
    let offered = false;
    for (let i = 0; i < 40 && !state.eventLog.some((event) => event.type === "CardResolved" && event.cardId === "pur"); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((option) => option.id.startsWith("play:On the Qui Vive"))) offered = true;
      engine.choose((dp.options.find((option) => option.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.eventLog.some((event) => event.type === "CardResolved" && event.cardId === "pur")).toBe(true);
    expect(offered).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Protection Racket (101501)
// ---------------------------------------------------------------------------

function protectionGame(titled = true): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { sect: "camarilla", title: titled ? "prince" : null, blood: 4 });
  Object.assign(find(state, "W"), { sect: "anarch", blood: 4 });
  state.seats[1]!.hand.push({ id: "pr", name: "Protection Racket" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:V1");
  engine.choose(reach(engine, prefix("block:W")).id);
  return { state, engine };
}

describe("Protection Racket (101501)", () => {
  it("printed: requires an Anarch and intercept is offered only when needed", () => {
    const noAnarch = threeSeatGame();
    noAnarch.seats[1]!.hand.push({ id: "pr", name: "Protection Racket" });
    const e1 = new VtesEngine(noAnarch, testRegistry);
    e1.choose("hunt:V1");
    e1.choose(reach(e1, prefix("block:W")).id);
    expect(ids(e1).some((id) => id.startsWith("play:Protection Racket"))).toBe(false);

    const notNeeded = threeSeatGame();
    find(notNeeded, "W").sect = "anarch";
    notNeeded.seats[1]!.hand.push({ id: "pr", name: "Protection Racket" });
    const e2 = new VtesEngine(notNeeded, testRegistry);
    e2.choose("bleed:V1");
    e2.choose(reach(e2, prefix("block:W")).id);
    expect(ids(e2).some((id) => id.startsWith("play:Protection Racket"))).toBe(false);

    const control = protectionGame(false);
    expect(reach(control.engine, prefix("play:Protection Racket")).id).toContain(":W");
  });

  it("printed: grants +1 against an untitled actor and +2 against a titled actor", () => {
    for (const [titled, amount] of [[false, 1], [true, 2]] as const) {
      const { state, engine } = protectionGame(titled);
      playResolved(engine, state, "play:Protection Racket:basic:W:pr");
      expect(currentIntercept(state, action(state).actionId, "W")).toBe(amount);
    }
  });

  it("ANK 20190416 (8116.101501): the additional intercept is lost and regained as the actor's sect changes", () => {
    const { state, engine } = protectionGame(true);
    playResolved(engine, state, "play:Protection Racket:basic:W:pr");
    const actionId = action(state).actionId;
    expect(currentIntercept(state, actionId, "W")).toBe(2);
    engine.emit({ type: "MinionSectChanged", minion: "V1", sect: "anarch" });
    expect(find(state, "V1").title).toBeNull();
    expect(currentIntercept(state, actionId, "W")).toBe(1);
    engine.emit({ type: "MinionSectChanged", minion: "V1", sect: "camarilla" });
    expect(find(state, "V1").title).toBe("prince");
    expect(currentIntercept(state, actionId, "W")).toBe(2);
  });
});
