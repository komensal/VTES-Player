/**
 * Wave 247 — priority action modifiers and their open ruling items.
 * Official text: data/vtes-raw.json. Rulings: rules:lookup and the cited
 * rulebook passages. Assertions are written from those sources, not handlers.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentBleed, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Table = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}
function action(state: GameState) {
  const frame = state.frames.find((f) => f.kind === "action");
  if (frame?.kind !== "action") throw new Error("no action");
  return frame;
}
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const option = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end");
  if (!option) throw new Error(`no passive option in ${dp.window}: ${ids(engine).join(", ")}`);
  engine.choose(option.id);
}
function drive(engine: VtesEngine, stop: () => boolean, limit = 160): void {
  for (let i = 0; i < limit; i++) {
    if (stop()) return;
    passive(engine);
  }
  throw new Error(`drive limit: ${ids(engine).join(", ")}`);
}
function playAndSettle(engine: VtesEngine, state: GameState, prefix: string): string {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  if (!option) throw new Error(`${prefix} not offered: ${ids(engine).join(", ")}`);
  engine.choose(option);
  drive(engine, () => !state.frames.some((frame) => frame.kind === "cardPlay"));
  return option;
}

const BLEED_TO_STATE_C: Array<[string, string]> = [
  ["Alice", "bleed:V1"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

function bleedStateC(
  cards: Array<{ id: string; name: string }>,
  actor: Partial<MinionState> = {},
  pools: { Bob?: number; Carol?: number } = {},
): Table {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, ...actor });
  if (pools.Bob !== undefined) state.seats[1]!.pool = pools.Bob;
  if (pools.Carol !== undefined) state.seats[2]!.pool = pools.Carol;
  state.seats[0]!.hand = [...cards];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, BLEED_TO_STATE_C);
  return { state, engine };
}

// ---------------------------------------------------------------------------
// Foreshadowing Destruction (100765)
// ---------------------------------------------------------------------------
describe("Foreshadowing Destruction (100765)", () => {
  function superiorGame(bobPool = 10, carolPool = 10): Table {
    return bleedStateC([
      { id: "fd", name: "Foreshadowing Destruction" },
      { id: "cond", name: "Conditioning" },
    ], { disciplines: { dom: "superior" } }, { Bob: bobPool, Carol: carolPool });
  }

  it("printed [dom]/[DOM]: basic is limited +1, superior is conditional +3, and only a bleed qualifies", () => {
    const basic = superiorGame(9);
    playAndSettle(basic.engine, basic.state, "play:Foreshadowing Destruction:basic");
    expect(currentBleed(basic.state, action(basic.state))).toBe(2);
    expect(ids(basic.engine).some((id) => id.startsWith("play:Conditioning"))).toBe(false);

    const hunt = threeSeatGame();
    Object.assign(find(hunt, "V1"), { blood: 5, disciplines: { dom: "superior" } });
    hunt.seats[0]!.hand = [{ id: "fd", name: "Foreshadowing Destruction" }];
    const engine = new VtesEngine(hunt, testRegistry);
    engine.choose("hunt:V1");
    expect(ids(engine).some((id) => id.startsWith("play:Foreshadowing Destruction"))).toBe(false);
  });

  it("PIB 20110817: superior is legal at 10 pool without using the limited slot, and its lingering +3 appears at 9", () => {
    const { state, engine } = superiorGame(10);
    playAndSettle(engine, state, "play:Foreshadowing Destruction:superior");
    expect(currentBleed(state, action(state))).toBe(1);
    expect(ids(engine).some((id) => id.startsWith("play:Conditioning:superior"))).toBe(true);

    engine.emit({ type: "PoolBurned", seat: "Bob", amount: 1 });
    expect(state.seats[1]!.pool).toBe(9);
    expect(currentBleed(state, action(state))).toBe(4);
    expect(ids(engine).some((id) => id.startsWith("play:Conditioning"))).toBe(false);
  });

  it("RTR 20191031: at 10 pool another limited modifier may precede superior, which still adds nothing", () => {
    const { state, engine } = superiorGame(10);
    playAndSettle(engine, state, "play:Conditioning:superior");
    expect(currentBleed(state, action(state))).toBe(4);
    expect(ids(engine).some((id) => id.startsWith("play:Foreshadowing Destruction:superior"))).toBe(true);
    playAndSettle(engine, state, "play:Foreshadowing Destruction:superior");
    expect(currentBleed(state, action(state))).toBe(4);
  });

  for (const ruling of ["RTR 20191031", "ANK 20211019-2"]) {
    it(`${ruling}: Deflection to a 10-pool target loses the +3 and reopens the limited slot`, () => {
      const { state, engine } = superiorGame(9, 10);
      playAndSettle(engine, state, "play:Foreshadowing Destruction:superior");
      expect(currentBleed(state, action(state))).toBe(4);
      expect(ids(engine).some((id) => id.startsWith("play:Conditioning"))).toBe(false);

      engine.choose("pass");
      playAndSettle(engine, state, "play:Deflection:superior:W:Carol:d1");
      expect(action(state).target).toBe("Carol");
      expect(currentBleed(state, action(state))).toBe(1);
      drive(engine, () => engine.decision()?.seat === "Alice" && action(state).step === "C");
      expect(ids(engine).some((id) => id.startsWith("play:Conditioning:superior"))).toBe(true);
      playAndSettle(engine, state, "play:Conditioning:superior");
      expect(currentBleed(state, action(state))).toBe(4);
    });
  }
});

// ---------------------------------------------------------------------------
// Cloak the Gathering (100362)
// ---------------------------------------------------------------------------
describe("Cloak the Gathering (100362)", () => {
  function cloakGame(): Table {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { blood: 3, disciplines: { obf: "superior" } }),
      makeMinion("V3", "Alice", { blood: 3, disciplines: { obf: "superior" } }),
    );
    state.seats[0]!.hand = [
      { id: "c1", name: "Cloak the Gathering" },
      { id: "c2", name: "Cloak the Gathering" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    return { state, engine };
  }

  it("printed [obf]/[OBF]: the actor gets basic +1; superior comes only from another ready vampire", () => {
    const { state, engine } = cloakGame();
    expect(ids(engine)).toContain("play:Cloak the Gathering:basic:V1:c1");
    expect(ids(engine)).toContain("play:Cloak the Gathering:superior:V2:c1");
    expect(ids(engine).some((id) => id.startsWith("play:Cloak the Gathering:superior:V1"))).toBe(false);
    playAndSettle(engine, state, "play:Cloak the Gathering:basic:V1:c1");
    expect(currentStealth(state, action(state).actionId)).toBe(1);
  });

  it("LSJ 19990425: superior is confined to the acting minion's controller", () => {
    const { state, engine } = cloakGame();
    Object.assign(find(state, "W"), { disciplines: { obf: "superior" } });
    state.seats[1]!.hand.push({ id: "bob-cloak", name: "Cloak the Gathering" });
    expect(ids(engine).some((id) => id.startsWith("play:Cloak the Gathering:superior:V2"))).toBe(true);
    engine.choose("pass");
    expect(engine.decision()?.seat).toBe("Bob");
    expect(ids(engine).some((id) => id.startsWith("play:Cloak the Gathering"))).toBe(false);
  });

  for (const ruling of ["RTR 19941109", "LSJ 19980210"]) {
    it(`${ruling}: a locked but ready vampire may play superior; torpor is not ready`, () => {
      const { state, engine } = cloakGame();
      find(state, "V2").locked = true;
      expect(ids(engine)).toContain("play:Cloak the Gathering:superior:V2:c1");
      find(state, "V2").inTorpor = true;
      expect(ids(engine).some((id) => id.startsWith("play:Cloak the Gathering:superior:V2"))).toBe(false);
      find(state, "V2").inTorpor = false;
      playAndSettle(engine, state, "play:Cloak the Gathering:superior:V2:c1");
      expect(currentStealth(state, action(state).actionId)).toBe(1);
      expect(find(state, "V2").locked).toBe(true);
    });
  }

  it("ANK 20200515: different vampires may each play a copy, but the same vampire may not repeat it", () => {
    const { state, engine } = cloakGame();
    Object.assign(find(state, "M"), { disciplines: { aus: "basic" } });
    state.seats[1]!.hand.push({ id: "es", name: "Enhanced Senses" });
    playAndSettle(engine, state, "play:Cloak the Gathering:superior:V2:c1");
    engine.choose("pass");
    playAndSettle(engine, state, "play:Enhanced Senses:basic:M");

    expect(ids(engine)).toContain("play:Cloak the Gathering:superior:V3:c2");
    expect(ids(engine).some((id) => id.startsWith("play:Cloak the Gathering:superior:V2"))).toBe(false);
    playAndSettle(engine, state, "play:Cloak the Gathering:superior:V3:c2");
    expect(currentStealth(state, action(state).actionId)).toBe(2);
    expect(state.eventLog.filter((event) =>
      event.type === "CardPlayed" && event.name === "Cloak the Gathering" && event.mode === "superior",
    ).map((event) => event.type === "CardPlayed" ? event.minion : null)).toEqual(["V2", "V3"]);
  });
});

// ---------------------------------------------------------------------------
// Lost in Crowds (101125)
// ---------------------------------------------------------------------------
describe("Lost in Crowds (101125)", () => {
  for (const [mode, amount] of [["basic", 1], ["superior", 2]] as const) {
    it(`printed ${mode}: adds ${amount} stealth during the action`, () => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 3, disciplines: { obf: "superior" } });
      state.seats[0]!.hand = [{ id: "lic", name: "Lost in Crowds" }];
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      playAndSettle(engine, state, `play:Lost in Crowds:${mode}`);
      expect(currentStealth(state, action(state).actionId)).toBe(amount);
    });
  }

  // The printed mutual exclusion with Into Thin Air has real-action positive
  // and negative controls in both play orders, plus a cancelled-card control,
  // in tests/cards/precon-audit-regressions.test.ts.
});

// ---------------------------------------------------------------------------
// Ominous Chorus (102278)
// ---------------------------------------------------------------------------
const TO_POLLING_247: Array<[string, string]> = [
  ["Alice", "play:Anarchist Uprising"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

describe("Ominous Chorus (102278)", () => {
  it("printed text: only polling, requires a Lasombra, and gives that Lasombra three castable votes", () => {
    const state = threeSeatGame();
    find(state, "V1").clan = "Lasombra";
    state.seats[0]!.hand = [
      { id: "au", name: "Anarchist Uprising" },
      { id: "oc", name: "Ominous Chorus" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("play:Ominous Chorus"))).toBe(false);
    runTrace(engine, TO_POLLING_247);
    playAndSettle(engine, state, "play:Ominous Chorus");
    runTrace(engine, [
      ["Alice", "vote:V1:for"],
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const resolved = state.eventLog.find((event) => event.type === "ReferendumResolved");
    expect(resolved).toMatchObject({ passed: true, votesFor: 4, votesAgainst: 0 });

    const wrongClan = threeSeatGame();
    find(wrongClan, "V1").clan = "Tremere";
    wrongClan.seats[0]!.hand = [
      { id: "au", name: "Anarchist Uprising" },
      { id: "oc", name: "Ominous Chorus" },
    ];
    const control = new VtesEngine(wrongClan, testRegistry);
    runTrace(control, TO_POLLING_247);
    expect(ids(control).some((id) => id.startsWith("play:Ominous Chorus"))).toBe(false);
  });

  for (const ruling of ["PIB 20150105", "LSJ 19980107"]) {
    it(`${ruling}: cannot be used during an automatically passing referendum`, () => {
      const state = threeSeatGame();
      find(state, "V1").clan = "Lasombra";
      state.seats[0]!.hand = [
        { id: "au", name: "Anarchist Uprising" },
        { id: "oc", name: "Ominous Chorus" },
      ];
      state.seats[0]!.autoPassReferendum = {};
      const engine = new VtesEngine(state, testRegistry);
      let offered = false;
      let called = false;
      for (let i = 0; i < 70 && !state.eventLog.some((event) => event.type === "ReferendumResolved"); i++) {
        const options = ids(engine);
        offered ||= options.some((id) => id.startsWith("play:Ominous Chorus"));
        const call = !called ? options.find((id) => id.startsWith("play:Anarchist Uprising")) : undefined;
        if (call) called = true;
        if (call) engine.choose(call);
        else passive(engine);
      }
      expect(called).toBe(true);
      expect(offered).toBe(false);
      expect(state.eventLog.some((event) => event.type === "ReferendumResolved" && event.passed)).toBe(true);
      expect(state.seats[0]!.hand.some((card) => card.id === "oc")).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// The Sleeping Mind (101805)
// ---------------------------------------------------------------------------
describe("The Sleeping Mind (101805)", () => {
  function announced(): Table {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      blood: 5,
      disciplines: { dom: "superior", for: "basic" },
    });
    find(state, "W").locked = true;
    state.seats[0]!.hand = [
      { id: "sm", name: "The Sleeping Mind" },
      { id: "cond", name: "Conditioning" },
      { id: "fd", name: "Freak Drive" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  it("ANK 20190425: it must precede an ordinary action modifier", () => {
    const first = announced();
    playAndSettle(first.engine, first.state, "play:The Sleeping Mind:superior");
    expect(find(first.state, "V1").blood).toBe(4);
    expect(ids(first.engine).some((id) => id.startsWith("play:Conditioning:superior"))).toBe(true);

    const closed = announced();
    playAndSettle(closed.engine, closed.state, "play:Conditioning:superior");
    let offeredLater = false;
    for (let i = 0; i < 80 && closed.state.frames.some((frame) => frame.kind === "action"); i++) {
      offeredLater ||= ids(closed.engine).some((id) => id.startsWith("play:The Sleeping Mind"));
      passive(closed.engine);
    }
    expect(offeredLater).toBe(false);
  });

  it("ANK 20181208: the action card is replaced before this as-announced modifier is offered", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, disciplines: { dom: "superior" } });
    state.seats[0]!.hand = [
      { id: "act", name: "Govern the Unaligned" },
      { id: "sm", name: "The Sleeping Mind" },
    ];
    state.seats[0]!.library = [{ id: "replacement", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Govern the Unaligned:basic:V1:act");
    drive(engine, () => ids(engine).some((id) => id.startsWith("play:The Sleeping Mind:superior")));
    expect(state.seats[0]!.hand.some((card) => card.id === "replacement")).toBe(true);
    expect(state.seats[0]!.hand.some((card) => card.id === "act")).toBe(false);
  });

  it("PIB 20150703: wakes remain legal, but Freak Drive cannot unlock after action resolution", () => {
    const { state, engine } = announced();
    state.seats[1]!.hand.push({ id: "qv", name: "On the Qui Vive" });
    playAndSettle(engine, state, "play:The Sleeping Mind:superior");
    engine.choose("pass");
    expect(engine.decision()?.seat).toBe("Bob");
    expect(ids(engine).some((id) => id.startsWith("play:On the Qui Vive"))).toBe(true);

    drive(engine, () => engine.decision()?.window === "action.afterResolution");
    expect(ids(engine).some((id) => id.startsWith("play:Freak Drive"))).toBe(false);
    expect(find(state, "V1").locked).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Faceless Night (100687)
// ---------------------------------------------------------------------------
describe("Faceless Night (100687)", () => {
  function facelessAtBlock(blocker: "M" | "W" = "M"): Table {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
    state.seats[0]!.hand = [{ id: "fn", name: "Faceless Night" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", `block:${blocker}`],
    ]);
    return { state, engine };
  }

  it("printed [obf]/[OBF]: both modes give +1 stealth; only superior schedules failed blockers to lock", () => {
    const basic = facelessAtBlock();
    playAndSettle(basic.engine, basic.state, "play:Faceless Night:basic");
    expect(currentStealth(basic.state, action(basic.state).actionId)).toBe(1);
    drive(basic.engine, () => basic.state.eventLog.some((event) => event.type === "BlockFailed"));
    drive(basic.engine, () => !basic.state.frames.some((frame) => frame.kind === "action"));
    expect(find(basic.state, "M").locked).toBe(false);

    const superior = facelessAtBlock();
    playAndSettle(superior.engine, superior.state, "play:Faceless Night:superior");
    expect(currentStealth(superior.state, action(superior.state).actionId)).toBe(1);
    expect(action(superior.state).failedBlockersToLock ?? []).toEqual([]);
  });

  it("LSJ 20081202: a minion already attempting cannot back out; it fails and locks at resolution", () => {
    const { state, engine } = facelessAtBlock();
    playAndSettle(engine, state, "play:Faceless Night:superior");
    drive(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));
    expect(state.eventLog.some((event) => event.type === "BlockAttemptCancelled" && event.blocker === "M")).toBe(false);
    expect(find(state, "M").locked).toBe(false);
    drive(engine, () => !state.frames.some((frame) => frame.kind === "action"));
    expect(find(state, "M").locked).toBe(true);
  });

  for (const ruling of ["ANK 20190509", "LSJ 20020101"]) {
    it(`${ruling}: a failure before Faceless Night is not retroactive, while a later failure locks`, () => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
      state.seats[0]!.hand = [
        { id: "lic", name: "Lost in Crowds" },
        { id: "fn", name: "Faceless Night" },
      ];
      find(state, "W").attached.push({
        card: { id: "watch", name: "test intercept" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 1 },
        tags: [],
      });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      playAndSettle(engine, state, "play:Lost in Crowds:basic");
      drive(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));
      expect(find(state, "M").locked).toBe(false);

      drive(engine, () => ids(engine).includes("block:W"));
      engine.choose("block:W");
      playAndSettle(engine, state, "play:Faceless Night:superior");
      drive(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "W"));
      drive(engine, () => !state.frames.some((frame) => frame.kind === "action"));
      expect(find(state, "M").locked).toBe(false);
      expect(find(state, "W").locked).toBe(true);
    });
  }

  it("ANK 20230305: Deflection is legal before the lock and a bleed deflected back reopens that minion's attempt", () => {
    const { state, engine } = facelessAtBlock("W");
    Object.assign(find(state, "N"), { disciplines: { dom: "superior" }, blood: 3 });
    state.seats[2]!.hand.push({ id: "d2", name: "Deflection" });
    playAndSettle(engine, state, "play:Faceless Night:superior");
    drive(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "W"));
    expect(find(state, "W").locked).toBe(false);

    drive(engine, () => ids(engine).some((id) => id.startsWith("play:Deflection:superior:W:Carol:d1")));
    playAndSettle(engine, state, "play:Deflection:superior:W:Carol:d1");
    expect(action(state).target).toBe("Carol");
    expect(find(state, "W").locked).toBe(false);
    drive(engine, () => ids(engine).some((id) => id.startsWith("play:Deflection:superior:N:Bob:d2")));
    playAndSettle(engine, state, "play:Deflection:superior:N:Bob:d2");
    expect(action(state).target).toBe("Bob");

    drive(engine, () => ids(engine).includes("block:W"));
    expect(find(state, "W").locked).toBe(false);
    engine.choose("block:W");
    drive(engine, () => state.eventLog.filter((event) => event.type === "BlockFailed" && event.blocker === "W").length >= 2);
    expect(state.eventLog.filter((event) => event.type === "BlockFailed" && event.blocker === "W")).toHaveLength(2);
    drive(engine, () => !state.frames.some((frame) => frame.kind === "action"));
    expect(find(state, "W").locked).toBe(true);
  });

  it("ANK 20171017: a woken blocker may use Guard Dogs before resolution, then Faceless Night locks it", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4, disciplines: { obf: "superior" } });
    Object.assign(find(state, "M"), { locked: true, disciplines: { ani: "basic" } });
    state.seats[0]!.hand = [{ id: "fn", name: "Faceless Night" }];
    state.seats[1]!.hand = [
      { id: "qv", name: "On the Qui Vive" },
      { id: "gd", name: "Guard Dogs" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    playAndSettle(engine, state, "play:On the Qui Vive:basic:M");
    drive(engine, () => ids(engine).includes("block:M"));
    engine.choose("block:M");
    playAndSettle(engine, state, "play:Faceless Night:superior");
    drive(engine, () => state.eventLog.some((event) => event.type === "BlockFailed" && event.blocker === "M"));

    drive(engine, () => ids(engine).some((id) => id.startsWith("play:Guard Dogs:basic:M")));
    playAndSettle(engine, state, "play:Guard Dogs:basic:M");
    expect(find(state, "M").locked).toBe(false);
    drive(engine, () => !state.frames.some((frame) => frame.kind === "action"));
    expect(find(state, "M").locked).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Guard Dogs"))).toBe(false);

    const unlocked = state.eventLog.findIndex((event) => event.type === "MinionUnlocked" && event.minion === "M");
    const locked = state.eventLog.findIndex((event) => event.type === "MinionLocked" && event.minion === "M");
    expect(unlocked).toBeGreaterThanOrEqual(0);
    expect(locked).toBeGreaterThan(unlocked);
  });
});
