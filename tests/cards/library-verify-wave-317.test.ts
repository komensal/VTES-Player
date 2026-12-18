/**
 * Wave 317 — priority Master locations (unique locations and the Nod fragment):
 * Dummy Corporation (100594), Fragment of the Book of Nod (100785),
 * Oxford University, England (101341), The Rumor Mill, Tabloid Newspaper
 * (101662), WMRH Talk Radio (102189), Yoruba Shrine (102201).
 *
 * Evidence: data/vtes-raw.json, every direct/group ruling from rules:lookup
 * and the fifth-edition rulebook (p. 26 stealth/intercept only when needed,
 * p. 44 "You cannot steal a card from yourself"). The Rumor Mill and Yoruba
 * also pin the impulse sequencing / fail-action rulings.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seat(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function loc(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["location"],
    ...over,
  };
}

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 500,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice =
      prefer(dp) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

function reachOption(
  engine: VtesEngine,
  predicate: (o: Option) => boolean,
  prefer?: (dp: DecisionPoint) => Option | undefined,
): Option {
  let found: Option | undefined;
  until(
    engine,
    (dp) => {
      found = dp.options.find(predicate);
      return found !== undefined;
    },
    prefer,
  );
  return found!;
}

function driveToTurn(engine: VtesEngine, state: GameState, limit = 400): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) break;
    engine.choose(pick.id);
  }
}

function resolveCard(engine: VtesEngine, state: GameState, cardId: string): void {
  const dp = engine.decision();
  if (!dp) return;
  until(
    engine,
    () => state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === cardId),
  );
}

function masterGame(name: string, setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "master", masterActionsLeft: 1, unlockDone: true });
  state.seats[0]!.hand = [{ id: "mc", name }];
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function playMasterCard(t: T, name: string): void {
  const play = t.engine
    .decision()
    ?.options.find((o): o is Extract<Option, { kind: "playCard" }> => o.kind === "playCard" && o.name === name);
  expect(play, ids(t.engine).join(" ")).toBeDefined();
  t.engine.choose(play!.id);
  for (let i = 0; i < 12 && t.state.frames.length > 1; i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) break;
    t.engine.choose(pass.id);
  }
}

function hasPlay(engine: VtesEngine, name: string): boolean {
  return (
    engine.decision()?.options.some((o) => o.kind === "playCard" && o.name === name) ?? false
  );
}

function playCardOption(engine: VtesEngine, name: string): Option | undefined {
  return engine.decision()?.options.find((o) => o.kind === "playCard" && o.name === name);
}

// ---------------------------------------------------------------------------
// Dummy Corporation (100594)
// ---------------------------------------------------------------------------

describe("Dummy Corporation (100594)", () => {
  it("printed: unique 0-cost master location; a second own copy is not offered", () => {
    expect(testRegistry["Dummy Corporation"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 0,
    });
    const t = masterGame("Dummy Corporation");
    expect(hasPlay(t.engine, "Dummy Corporation")).toBe(true);
    playMasterCard(t, "Dummy Corporation");
    expect(seat(t.state, "Alice").pool).toBe(10);
    const entry = seat(t.state, "Alice").permanents.find((p) => p.card.name === "Dummy Corporation");
    expect(entry?.tags).toContain("location");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "dc2", name: "Dummy Corporation" });
    expect(hasPlay(t.engine, "Dummy Corporation")).toBe(false);
  });

  function bleedGame(bleed: number): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Carol", phase: "minion" });
    find(state, "N").bleedAmount = bleed;
    seat(state, "Alice").permanents.push(loc("dc", "Dummy Corporation"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function resolveWithDummy(t: T): void {
    t.engine.choose("bleed:N");
    for (const [s, o] of [
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "ability:Dummy Corporation"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      if (dp.window === "action.announce") {
        expect(dp.options.some((x) => x.id.startsWith("ability:Dummy Corporation"))).toBe(false);
      }
      const opt = dp.options.find((x) => x.id === o || x.id.startsWith(o));
      expect(opt, `${s}: ${o} in ${dp.options.map((x) => x.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
  }

  it("reduces a bleed against you by exactly 2 and burns itself", () => {
    const t = bleedGame(3);
    resolveWithDummy(t);
    expect(seat(t.state, "Alice").pool).toBe(9); // 3 - 2 = 1 bled
    expect(seat(t.state, "Alice").permanents.some((p) => p.card.id === "dc")).toBe(false);
    expect(
      t.state.eventLog.some(
        (e) => e.type === "BleedAmountModified" && e.source === "Dummy Corporation" && e.delta === -2,
      ),
    ).toBe(true);
  });

  it("a bleed of 1 reduced by 2 lands at 0: no pool loss and no Edge", () => {
    const t = bleedGame(1);
    resolveWithDummy(t);
    expect(seat(t.state, "Alice").pool).toBe(10);
    expect(t.state.edge).toBeNull();
    expect(seat(t.state, "Alice").permanents.some((p) => p.card.id === "dc")).toBe(false);
  });

  it("is not offered to the target of another Methuselah's bleed; positive control Carol → Alice", () => {
    const state = threeSeatGame();
    seat(state, "Alice").permanents.push(loc("dc", "Dummy Corporation"));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let sawAliceDecision = false;
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision()!;
      if (dp.window === "turn.minion") break;
      if (dp.window === "action.effects" && dp.seat === "Alice") {
        sawAliceDecision = true;
        expect(dp.options.some((o) => o.id.startsWith("ability:Dummy Corporation"))).toBe(false);
      }
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      engine.choose(pass.id);
    }
    expect(sawAliceDecision).toBe(true);
    // Positive control: the same fixture with Carol bleeding Alice offers it.
    const t = bleedGame(1);
    t.engine.choose("bleed:N");
    for (const s of ["Carol", "Alice", "Bob", "Carol"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      t.engine.choose("pass");
    }
    expect(t.engine.decision()!.options.some((o) => o.id.startsWith("ability:Dummy Corporation"))).toBe(true);
  });

  it("is not offered on a non-bleed directed action against you", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Bob", phase: "minion" });
    seat(state, "Alice").permanents.push(loc("dc", "Dummy Corporation"));
    Object.assign(find(state, "W"), { disciplines: { obl: "basic" } });
    seat(state, "Bob").hand.push({ id: "uc", name: "Umbrous Clutch" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Umbrous Clutch:basic:W:V1"));
    expect(play).toBeDefined();
    engine.choose(play!);
    let sawAliceDecision = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "action.effects" && dp.seat === "Alice") {
        sawAliceDecision = true;
        expect(dp.options.some((o) => o.id.startsWith("ability:Dummy Corporation"))).toBe(false);
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
      if (sawAliceDecision) break;
    }
    expect(sawAliceDecision).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Fragment of the Book of Nod (100785)
// ---------------------------------------------------------------------------

describe("Fragment of the Book of Nod (100785)", () => {
  it("printed: unique 0-cost Nod fragment; put in play, second own copy blocked", () => {
    expect(testRegistry["Fragment of the Book of Nod"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 0,
    });
    const t = masterGame("Fragment of the Book of Nod");
    expect(hasPlay(t.engine, "Fragment of the Book of Nod")).toBe(true);
    playMasterCard(t, "Fragment of the Book of Nod");
    expect(seat(t.state, "Alice").pool).toBe(10);
    const entry = seat(t.state, "Alice").permanents.find(
      (p) => p.card.name === "Fragment of the Book of Nod",
    );
    expect(entry?.tags).toContain("Nod fragment");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "nod2", name: "Fragment of the Book of Nod" });
    expect(hasPlay(t.engine, "Fragment of the Book of Nod")).toBe(false);
  });

  function fragmentGame(hand: number, library: number, locked = false): T {
    const state = threeSeatGame();
    const alice = seat(state, "Alice");
    alice.hand = Array.from({ length: hand }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }));
    alice.library = Array.from({ length: library }, (_, i) => ({ id: `l${i}`, name: "Library" }));
    alice.permanents.push(
      loc("nod", "Fragment of the Book of Nod", { locked, tags: ["Nod fragment"] }),
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  const activate = "ability:Fragment of the Book of Nod:nod:draw";

  it("locks to draw exactly 2 cards", () => {
    const t = fragmentGame(4, 10);
    t.engine.choose(activate);
    expect(seat(t.state, "Alice").hand).toHaveLength(6);
    expect(seat(t.state, "Alice").library).toHaveLength(8);
    expect(seat(t.state, "Alice").permanents.find((p) => p.card.id === "nod")!.locked).toBe(true);
    expect(ids(t.engine)).not.toContain(activate); // locked: cannot use twice
  });

  it("discards down afterward to hand size, with no replacement draws", () => {
    const t = fragmentGame(7, 10);
    t.engine.choose(activate);
    expect(seat(t.state, "Alice").hand).toHaveLength(9);
    for (let i = 0; i < 2; i++) {
      const dp = t.engine.decision()!;
      expect(dp.window).toBe("choice");
      expect(dp.options.some((o) => o.id === "pass")).toBe(false);
      const discard = dp.options.find((o) => o.id.includes(":discardDown:"));
      expect(discard).toBeDefined();
      t.engine.choose(discard!.id);
    }
    expect(seat(t.state, "Alice").hand).toHaveLength(7);
    expect(seat(t.state, "Alice").library).toHaveLength(8);
    expect(t.engine.decision()!.window).not.toBe("choice");
  });

  it("a locked Fragment offers no ability; an unlocked one does", () => {
    const locked = fragmentGame(4, 5, true);
    expect(ids(locked.engine)).not.toContain(activate);
    const unlocked = fragmentGame(4, 5, false);
    expect(ids(unlocked.engine)).toContain(activate);
  });

  it("RTR 20040501 (7600.100785): cannot be used when a card is played to draw a card that would cancel it as it is played", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { dom: "superior" } });
    seat(state, "Alice").hand = [{ id: "cond", name: "Conditioning" }];
    seat(state, "Alice").library = [{ id: "l1", name: "Library" }];
    seat(state, "Alice").permanents.push(
      loc("nod", "Fragment of the Book of Nod", { tags: ["Nod fragment"] }),
    );
    const engine = new VtesEngine(state, testRegistry);
    // Positive control: an ordinary minion-phase impulse offers the draw.
    expect(ids(engine)).toContain(activate);
    engine.choose("bleed:V1");
    for (let i = 0; i < 20 && !ids(engine).some((id) => id.startsWith("play:Conditioning")); i++) {
      expect(ids(engine)).toContain("pass");
      engine.choose("pass");
    }
    const conditioning = ids(engine).find((id) => id.startsWith("play:Conditioning:basic"));
    expect(conditioning).toBeDefined();
    engine.choose(conditioning!);
    expect(engine.decision()!.window).toBe("card.asPlayed");
    expect(ids(engine)).not.toContain(activate);
  });

  it("ANK 20200616 (G00023): usable during an action when its controller has the opportunity to play an effect", () => {
    const state = threeSeatGame();
    const bob = seat(state, "Bob");
    bob.permanents.push(
      loc("nod", "Fragment of the Book of Nod", { tags: ["Nod fragment"] }),
    );
    bob.library = [
      { id: "l1", name: "A" },
      { id: "l2", name: "B" },
    ];
    bob.hand = [];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    // Alice (not the controller) is asked first; Bob has no Fragment option.
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine)).not.toContain(activate);
    engine.choose("pass");
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toContain(activate);
    engine.choose(activate);
    expect(bob.hand).toHaveLength(2);
    expect(bob.permanents[0]!.locked).toBe(true);
  });

  it("LSJ 20060620 (G00160): draws as much as possible from an empty or short library", () => {
    const short = fragmentGame(0, 1);
    expect(ids(short.engine)).toContain(activate);
    short.engine.choose(activate);
    expect(seat(short.state, "Alice").hand).toHaveLength(1);
    expect(seat(short.state, "Alice").library).toHaveLength(0);
    expect(seat(short.state, "Alice").permanents[0]!.locked).toBe(true);

    const empty = fragmentGame(0, 0);
    expect(ids(empty.engine)).toContain(activate);
    expect(() => empty.engine.choose(activate)).not.toThrow();
    expect(seat(empty.state, "Alice").hand).toHaveLength(0);
    expect(seat(empty.state, "Alice").permanents[0]!.locked).toBe(true);

    const full = fragmentGame(0, 3);
    full.engine.choose(activate);
    expect(seat(full.state, "Alice").hand).toHaveLength(2);
    expect(seat(full.state, "Alice").library).toHaveLength(1);
  });

  it("vampires — never allies — can steal it as a directed action; you cannot steal it from yourself", () => {
    // Positive: Bob's vampire steals Alice's locked Fragment in a directed action.
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Bob", phase: "minion" });
    seat(state, "Alice").permanents.push(
      loc("nod", "Fragment of the Book of Nod", { locked: true, tags: ["Nod fragment"] }),
    );
    seat(state, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    const engine = new VtesEngine(state, testRegistry);
    const steal = ids(engine).find((id) => id.includes("act:Fragment of the Book of Nod:nod:steal:W"));
    expect(steal).toBeDefined();
    expect(ids(engine).some((id) => id.includes(":steal:AL"))).toBe(false);
    engine.choose(steal!);
    driveToTurn(engine, state);
    const announced = state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(announced).toMatchObject({ target: "Alice", directed: true });
    expect(seat(state, "Alice").permanents.some((p) => p.card.id === "nod")).toBe(false);
    const moved = seat(state, "Bob").permanents.find((p) => p.card.id === "nod");
    expect(moved).toBeDefined();
    expect(moved!.locked).toBe(true);

    // Negative: the controller's own vampire cannot steal from itself.
    const own = threeSeatGame();
    seat(own, "Alice").permanents.push(
      loc("nod", "Fragment of the Book of Nod", { tags: ["Nod fragment"] }),
    );
    const ownEngine = new VtesEngine(own, testRegistry);
    expect(ids(ownEngine).some((id) => id.includes(":steal:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Oxford University, England (101341)
// ---------------------------------------------------------------------------

describe("Oxford University, England (101341)", () => {
  function masterSetup(clan: string | null, torpor = false, locked = false): T {
    return masterGame("Oxford University, England", (s) => {
      Object.assign(find(s, "V1"), { clan, inTorpor: torpor, locked });
    });
  }

  it("printed: unique 0-cost master location requiring a ready Brujah", () => {
    expect(testRegistry["Oxford University, England"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 0,
    });
    expect(hasPlay(masterSetup(null).engine, "Oxford University, England")).toBe(false);
    expect(hasPlay(masterSetup("Ventrue").engine, "Oxford University, England")).toBe(false);
    expect(hasPlay(masterSetup("Brujah", true).engine, "Oxford University, England")).toBe(false);
    expect(hasPlay(masterSetup("Brujah", false, true).engine, "Oxford University, England")).toBe(true);
    const t = masterSetup("Brujah");
    playMasterCard(t, "Oxford University, England");
    expect(seat(t.state, "Alice").pool).toBe(10);
    const entry = seat(t.state, "Alice").permanents.find(
      (p) => p.card.name === "Oxford University, England",
    );
    expect(entry?.tags).toContain("location");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "ox2", name: "Oxford University, England" });
    expect(hasPlay(t.engine, "Oxford University, England")).toBe(false);
  });

  function politicalGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    seat(state, "Alice").hand = [{ id: "au1", name: "Anarchist Uprising" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  const toPolling: Array<[string, string]> = [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → referendum polling
  ];

  it("offers exactly X = 1..pool and gives +2X votes, locking itself", () => {
    const t = politicalGame((s) => {
      seat(s, "Alice").pool = 3;
      seat(s, "Alice").permanents.push(loc("ox", "Oxford University, England"));
    });
    for (const step of toPolling) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(step[0]);
      const opt = dp.options.find((o) => o.id.startsWith(step[1]));
      expect(opt, `${step[0]}: ${step[1]} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const xs = ids(t.engine).filter((id) => id.startsWith("ability:Oxford University, England:ox:votes:"));
    expect(xs).toEqual([
      "ability:Oxford University, England:ox:votes:1",
      "ability:Oxford University, England:ox:votes:2",
      "ability:Oxford University, England:ox:votes:3",
    ]);
    t.engine.choose("ability:Oxford University, England:ox:votes:1");
    expect(seat(t.state, "Alice").pool).toBe(2); // burned immediately
    expect(seat(t.state, "Alice").permanents.find((p) => p.card.id === "ox")!.locked).toBe(true);
    expect(ids(t.engine).some((id) => id.startsWith("ability:Oxford University, England"))).toBe(false);
    for (const [s, pick] of [
      ["Alice", "vote:grant:ox:for"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const resolved = t.state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: true, votesFor: 2 });
    expect(seat(t.state, "Alice").pool).toBe(1); // 3 - 1 Oxford - 1 Anarchist Uprising
  });

  it("X = 3 burns 3 pool for +6 votes", () => {
    const t = politicalGame((s) => {
      seat(s, "Alice").pool = 5;
      seat(s, "Alice").permanents.push(loc("ox", "Oxford University, England"));
    });
    for (const step of toPolling) {
      const dp = t.engine.decision()!;
      const opt = dp.options.find((o) => o.id.startsWith(step[1]));
      expect(opt, `${step[0]}: ${step[1]}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    t.engine.choose("ability:Oxford University, England:ox:votes:3");
    for (const [s, pick] of [
      ["Alice", "vote:grant:ox:for"],
      ["Alice", "pass"],
      ["Bob", "pass"],
      ["Carol", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 6,
    });
    expect(seat(t.state, "Alice").pool).toBe(1); // 5 - 3 - 1
  });

  it("with 0 pool it offers nothing; a locked copy offers nothing", () => {
    const zero = politicalGame((s) => {
      seat(s, "Alice").pool = 3;
      seat(s, "Alice").permanents.push(loc("ox", "Oxford University, England"));
    });
    for (const step of toPolling) {
      const dp = zero.engine.decision()!;
      const opt = dp.options.find((o) => o.id.startsWith(step[1]));
      expect(opt, `${step[0]}: ${step[1]} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      zero.engine.choose(opt!.id);
    }
    // Reached polling with 3 pool: the card is offered; then empty the pool.
    expect(ids(zero.engine)).toContain("ability:Oxford University, England:ox:votes:1");
    seat(zero.state, "Alice").pool = 0;
    expect(ids(zero.engine).some((id) => id.startsWith("ability:Oxford University, England"))).toBe(false);

    const locked = politicalGame((s) => {
      seat(s, "Alice").pool = 2;
      seat(s, "Alice").permanents.push(loc("ox", "Oxford University, England", { locked: true }));
    });
    for (const step of toPolling) {
      const dp = locked.engine.decision()!;
      const opt = dp.options.find((o) => o.id.startsWith(step[1]));
      expect(opt, `${step[0]}: ${step[1]} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      locked.engine.choose(opt!.id);
    }
    expect(ids(locked.engine).some((id) => id.startsWith("ability:Oxford University, England"))).toBe(false);
  });

  it("is usable only during the polling step of a political action, not a blood hunt", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla" });
    seat(state, "Alice").minions.push(makeMinion("H", "Alice"));
    seat(state, "Alice").permanents.push(loc("ox", "Oxford University, England"));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("ability:Oxford University, England"))).toBe(false);
    (engine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    for (let i = 0; i < 10; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("ability:Oxford University, England"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      engine.choose(pass.id);
      if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
    // Positive control: the same location is offered in a political polling step.
    const pol = politicalGame((s) => {
      seat(s, "Alice").pool = 3;
      seat(s, "Alice").permanents.push(loc("ox", "Oxford University, England"));
    });
    for (const step of toPolling) {
      const dp = pol.engine.decision()!;
      const opt = dp.options.find((o) => o.id.startsWith(step[1]));
      expect(opt, `${step[0]}: ${step[1]}`).toBeDefined();
      pol.engine.choose(opt!.id);
    }
    expect(ids(pol.engine)).toContain("ability:Oxford University, England:ox:votes:1");

    // Direct gate: a political referendum frame exists, but this is not polling.
    const ref = pol.state.frames.find((f) => f.kind === "referendum");
    if (!ref || ref.kind !== "referendum") throw new Error("no referendum");
    const entry = seat(pol.state, "Alice").permanents.find((p) => p.card.id === "ox")!;
    const ctx = {
      state: pol.state,
      seat: "Alice" as const,
      turnSeat: "Alice" as const,
      window: "action.effects" as const,
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: ref,
      registry: testRegistry,
    };
    const handler = testRegistry["Oxford University, England"]!;
    expect(handler.abilityOptions!(entry, { seat: "Alice", minion: null }, ctx)).toEqual([]);
    const pollingCtx = { ...ctx, window: "referendum.polling" as const };
    expect(handler.abilityOptions!(entry, { seat: "Alice", minion: null }, pollingCtx)).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// The Rumor Mill, Tabloid Newspaper (101662)
// ---------------------------------------------------------------------------

describe("The Rumor Mill, Tabloid Newspaper (101662)", () => {
  const name = "The Rumor Mill, Tabloid Newspaper";

  function huntBlockGame(
    locationName: string,
    locationId: string,
    blocker = "W",
    wBlood = 3,
  ): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3 });
    Object.assign(find(state, "W"), { blood: wBlood });
    Object.assign(find(state, "M"), { blood: 3 });
    seat(state, "Bob").permanents.push(loc(locationId, locationName));
    if (blocker === "AL") seat(state, "Bob").minions.push(makeAlly("AL", "Bob", 2));
    const engine = new VtesEngine(state, testRegistry);
    for (const [s, pick] of [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ] as const) {
      const dp = engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
    }
    return { state, engine };
  }

  function declareBlock(t: T, blocker = "W"): void {
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    const block = dp.options.find((o) => o.id === `block:${blocker}`);
    expect(block, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    t.engine.choose(block!.id);
    const next = t.engine.decision()!;
    expect(next.seat).toBe("Alice");
    t.engine.choose("pass");
  }

  function sequencingGame(locationName: string, locationId: string): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Carol", phase: "minion" });
    Object.assign(find(state, "V1"), { blood: 3 });
    seat(state, "Bob").permanents.push(loc(locationId, locationName));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: unique 1-pool master location; a second own copy is not offered", () => {
    expect(testRegistry[name]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 1,
    });
    const t = masterGame(name);
    expect(hasPlay(t.engine, name)).toBe(true);
    playMasterCard(t, name);
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(seat(t.state, "Alice").permanents[0]!.tags).toContain("location");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "rm2", name });
    expect(hasPlay(t.engine, name)).toBe(false);
  });

  it("p.26: only the current blocking vampire, when intercept is needed", () => {
    const t = huntBlockGame(name, "rm");
    expect(ids(t.engine).some((id) => id.includes("Rumor Mill"))).toBe(false);
    declareBlock(t);
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(
      dp.options.map((o) => o.id).filter((id) => id.includes("Rumor Mill")),
    ).toEqual(["ability:The Rumor Mill, Tabloid Newspaper:rm:intercept:W"]);
  });

  it("is not offered when the blocker already has enough intercept (positive control hunt offers)", () => {
    const state = threeSeatGame();
    seat(state, "Bob").permanents.push(loc("rm", name));
    const engine = new VtesEngine(state, testRegistry);
    for (const [s, pick] of [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"],
    ] as const) {
      const dp = engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
    }
    expect(engine.decision()!.options.some((o) => o.id.includes("Rumor Mill"))).toBe(false);

    const positive = huntBlockGame(name, "rm");
    declareBlock(positive);
    expect(ids(positive.engine).some((id) => id.includes("Rumor Mill"))).toBe(true);
  });

  it("the chosen vampire's controller decides whether to burn 1 blood; declining spends the lock only", () => {
    // Carol hunts; Alice's V1 is the blocking minion; Bob owns the location.
    const t = sequencingGame(name, "rm");
    for (const [s, pick] of [
      ["Carol", "hunt:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const alice = t.engine.decision()!;
    expect(alice.seat).toBe("Alice");
    t.engine.choose("block:V1");
    for (const s of ["Carol", "Alice"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      t.engine.choose("pass");
    }
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    const rm = dp.options.find((o) => o.id === "ability:The Rumor Mill, Tabloid Newspaper:rm:intercept:V1");
    expect(rm).toBeDefined();
    t.engine.choose(rm!.id);
    // The chosen vampire is Alice's: ALICE decides whether to burn.
    const choice = t.engine.decision()!;
    expect(choice.seat).toBe("Alice");
    expect(choice.options.map((o) => o.id)).toContain(
      "choice:The Rumor Mill, Tabloid Newspaper:rm:interceptForBlood:yes",
    );
    const before = find(t.state, "V1").blood;
    t.engine.choose("pass"); // decline
    expect(find(t.state, "V1").blood).toBe(before);
    expect(
      t.state.eventLog.some(
        (e) => e.type === "InterceptModified" && e.source === name,
      ),
    ).toBe(false);
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "rm")!.locked).toBe(true);
  });

  it("accepting burns the chosen vampire's 1 blood and gives it +1 intercept during the action", () => {
    const t = sequencingGame(name, "rm");
    for (const [s, pick] of [
      ["Carol", "hunt:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "block:V1"],
      ["Carol", "pass"], ["Alice", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const before = find(t.state, "V1").blood;
    const poolBefore = seat(t.state, "Bob").pool;
    t.engine.choose("ability:The Rumor Mill, Tabloid Newspaper:rm:intercept:V1");
    expect(t.engine.decision()!.seat).toBe("Alice");
    t.engine.choose("choice:The Rumor Mill, Tabloid Newspaper:rm:interceptForBlood:yes");
    expect(find(t.state, "V1").blood).toBe(before - 1);
    expect(seat(t.state, "Bob").pool).toBe(poolBefore);
    expect(
      t.state.eventLog.some(
        (e) =>
          e.type === "InterceptModified" &&
          e.source === name &&
          e.minion === "V1" &&
          e.delta === 1 &&
          e.actionId === t.state.frames.find((f) => f.kind === "action")!.actionId,
      ),
    ).toBe(true);
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "rm")!.locked).toBe(true);
  });

  it("skips a blocker who cannot pay the blood; an ally blocker is not a vampire", () => {
    const broke = huntBlockGame(name, "rm", "W", 0);
    declareBlock(broke);
    expect(ids(broke.engine).some((id) => id.includes("Rumor Mill"))).toBe(false);

    const allied = huntBlockGame(name, "rm", "AL");
    declareBlock(allied, "AL");
    expect(ids(allied.engine).some((id) => id.includes("Rumor Mill"))).toBe(false);
  });

  it("ANK 20200607 (G00103): usable on the controller's impulse after others declare block attempts or pass", () => {
    const t = sequencingGame(name, "rm");
    t.engine.choose("hunt:N");
    for (const s of ["Carol", "Alice"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      expect(t.engine.decision()!.options.some((o) => o.id.includes("Rumor Mill"))).toBe(false);
      t.engine.choose("pass");
    }
    // Bob's state-A announce impulse has no block attempt yet.
    expect(t.engine.decision()!.seat).toBe("Bob");
    expect(t.engine.decision()!.options.some((o) => o.id.includes("Rumor Mill"))).toBe(false);
    t.engine.choose("pass");
    expect(t.engine.decision()!.seat).toBe("Carol");
    t.engine.choose("pass"); // state A
    expect(t.engine.decision()!.seat).toBe("Alice");
    t.engine.choose("block:V1");
    for (const s of ["Carol", "Alice"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      t.engine.choose("pass");
    }
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id === "ability:The Rumor Mill, Tabloid Newspaper:rm:intercept:V1")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// WMRH Talk Radio (102189)
// ---------------------------------------------------------------------------

describe("WMRH Talk Radio (102189)", () => {
  const name = "WMRH Talk Radio";

  function huntBlockGame(wBlood = 3): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3 });
    Object.assign(find(state, "W"), { blood: wBlood });
    Object.assign(find(state, "M"), { blood: 3 });
    seat(state, "Bob").permanents.push(loc("wm", name));
    const engine = new VtesEngine(state, testRegistry);
    for (const [s, pick] of [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ] as const) {
      const dp = engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
    }
    return { state, engine };
  }

  function declareBlock(t: T, blocker = "W"): void {
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    const block = dp.options.find((o) => o.id === `block:${blocker}`);
    expect(block, dp.options.map((o) => o.id).join(", ")).toBeDefined();
    t.engine.choose(block!.id);
    expect(t.engine.decision()!.seat).toBe("Alice");
    t.engine.choose("pass");
  }

  function sequencingGame(): T {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Carol", phase: "minion" });
    Object.assign(find(state, "V1"), { blood: 3 });
    seat(state, "Bob").permanents.push(loc("wm", name));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: unique 1-pool master location; a second own copy is not offered", () => {
    expect(testRegistry[name]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 1,
    });
    const t = masterGame(name);
    expect(hasPlay(t.engine, name)).toBe(true);
    playMasterCard(t, name);
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(seat(t.state, "Alice").permanents[0]!.tags).toContain("location");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "wm2", name });
    expect(hasPlay(t.engine, name)).toBe(false);
  });

  it("p.26: locks to give the current blocking minion +1 intercept, only when needed", () => {
    const t = huntBlockGame();
    expect(ids(t.engine).some((id) => id.startsWith("ability:WMRH Talk Radio"))).toBe(false);
    declareBlock(t);
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toContain("ability:WMRH Talk Radio:wm:intercept");
    t.engine.choose("ability:WMRH Talk Radio:wm:intercept");
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "wm")!.locked).toBe(true);
    expect(
      t.state.eventLog.some(
        (e) => e.type === "InterceptModified" && e.source === name && e.minion === "W" && e.delta === 1,
      ),
    ).toBe(true);

    // Negative: a 0-stealth bleed needs no intercept.
    const state = threeSeatGame();
    seat(state, "Bob").permanents.push(loc("wm", name));
    const engine = new VtesEngine(state, testRegistry);
    for (const [s, pick] of [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"],
    ] as const) {
      const d = engine.decision()!;
      expect(d.seat).toBe(s);
      const opt = d.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${d.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
    }
    expect(engine.decision()!.options.some((o) => o.id.startsWith("ability:WMRH Talk Radio"))).toBe(false);
  });

  it("a locked WMRH is not offered; an unlocked one is", () => {
    const locked = threeSeatGame();
    seat(locked, "Bob").permanents.push(loc("wm", name, { locked: true }));
    const le = new VtesEngine(locked, testRegistry);
    for (const [s, pick] of [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"],
    ] as const) {
      const dp = le.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      le.choose(opt!.id);
    }
    expect(ids(le).some((id) => id.startsWith("ability:WMRH Talk Radio"))).toBe(false);

    const open = huntBlockGame();
    declareBlock(open);
    expect(ids(open.engine)).toContain("ability:WMRH Talk Radio:wm:intercept");
  });

  it("gives +1 intercept to ANY Methuselah's blocking minion (Alice's V1 blocking Carol's hunt)", () => {
    const t = sequencingGame();
    for (const [s, pick] of [
      ["Carol", "hunt:N"],
      ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "block:V1"],
      ["Carol", "pass"], ["Alice", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toContain("ability:WMRH Talk Radio:wm:intercept");
    t.engine.choose("ability:WMRH Talk Radio:wm:intercept");
    expect(
      t.state.eventLog.some(
        (e) => e.type === "InterceptModified" && e.source === name && e.minion === "V1" && e.delta === 1,
      ),
    ).toBe(true);
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "wm")!.locked).toBe(true);
  });

  it("ANK 20200607 (G00103): waits for its controller's impulse after the block attempt is declared", () => {
    const t = sequencingGame();
    t.engine.choose("hunt:N");
    for (const s of ["Carol", "Alice"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      expect(t.engine.decision()!.options.some((o) => o.id.startsWith("ability:WMRH Talk Radio"))).toBe(false);
      t.engine.choose("pass");
    }
    expect(t.engine.decision()!.seat).toBe("Bob");
    expect(t.engine.decision()!.options.some((o) => o.id.startsWith("ability:WMRH Talk Radio"))).toBe(false);
    t.engine.choose("pass");
    expect(t.engine.decision()!.seat).toBe("Carol");
    t.engine.choose("pass");
    expect(t.engine.decision()!.seat).toBe("Alice");
    t.engine.choose("block:V1");
    for (const s of ["Carol", "Alice"]) {
      expect(t.engine.decision()!.seat).toBe(s);
      t.engine.choose("pass");
    }
    const dp = t.engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.map((o) => o.id)).toContain("ability:WMRH Talk Radio:wm:intercept");
  });

  it("bills its controller 1 pool after resolution when the boosted minion does not block", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { obf: "superior" } });
    seat(state, "Alice").hand.push({ id: "sbn", name: "Swallowed by the Night" });
    seat(state, "Bob").permanents.push(loc("wm", name));
    const engine = new VtesEngine(state, testRegistry);
    for (const [s, pick] of [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"],
    ] as const) {
      const dp = engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      engine.choose(opt!.id);
    }
    engine.choose("ability:WMRH Talk Radio:wm:intercept");
    expect(seat(state, "Bob").pool).toBe(10); // deferred, not paid yet
    const sneak = reachOption(
      engine,
      (o) => o.id.startsWith("play:Swallowed by the Night"),
    );
    engine.choose(sneak.id);
    resolveCard(engine, state, "sbn");
    driveToTurn(engine, state);
    expect(state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
    expect(seat(state, "Bob").pool).toBe(9);
    expect(
      state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob" && e.amount === 1),
    ).toBe(true);
  });

  it("charges nothing when the boosted minion DOES block", () => {
    const t = huntBlockGame();
    declareBlock(t);
    t.engine.choose("ability:WMRH Talk Radio:wm:intercept");
    driveToTurn(t.engine, t.state);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "W")).toBe(true);
    expect(seat(t.state, "Bob").pool).toBe(10);
    expect(
      t.state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob"),
    ).toBe(false);
  });

  it("ANK 20230319 (8612.102189): a block made BEFORE WMRH is used does not satisfy it after Form of Mist", () => {
    function formOfMistGame(failSecondBlock: boolean): T {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), {
        blood: 5,
        strength: 0,
        disciplines: { pro: "superior", obf: "basic" },
      });
      Object.assign(find(state, "W"), { blood: 4, strength: 0, locked: false });
      Object.assign(find(state, "M"), { blood: 4, strength: 0 });
      seat(state, "Alice").hand = [
        { id: "mist", name: "Form of Mist" },
        { id: "sbn", name: "Swallowed by the Night" },
      ];
      seat(state, "Bob").hand = [{ id: "fa", name: "Forced Awakening" }];
      seat(state, "Bob").permanents.push(loc("wm", name));
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      // First block: W blocks, combat follows.
      const block = reachOption(engine, (o) => o.id === "block:W");
      engine.choose(block.id);
      until(engine, () =>
        state.eventLog.some((e) => e.type === "BlockSucceeded" && e.blocker === "W"),
      );
      // Form of Mist superior ends combat and continues as unblocked (+1 stealth).
      const mist = reachOption(engine, (o) => o.id.startsWith("play:Form of Mist:superior:V1"));
      engine.choose(mist.id);
      resolveCard(engine, state, "mist");
      until(engine, () => {
        const af = state.frames.find((f) => f.kind === "action");
        return af?.kind === "action" && af.step === "A" && af.blockedBy === null;
      });
      // Wake W and let it attempt to block again; use WMRH after the earlier block.
      const fa = reachOption(engine, (o) => o.id.startsWith("play:Forced Awakening:basic:W"));
      engine.choose(fa.id);
      resolveCard(engine, state, "fa");
      const blockAgain = reachOption(engine, (o) => o.id === "block:W");
      engine.choose(blockAgain.id);
      const wm = reachOption(engine, (o) => o.id.startsWith("ability:WMRH Talk Radio:wm:intercept"));
      engine.choose(wm.id);
      if (failSecondBlock) {
        const sneak = reachOption(engine, (o) => o.id.startsWith("play:Swallowed by the Night"));
        engine.choose(sneak.id);
        resolveCard(engine, state, "sbn");
      }
      driveToTurn(engine, state);
      return { state, engine };
    }

    const failed = formOfMistGame(true);
    expect(failed.state.eventLog.some((e) => e.type === "BlockFailed" && e.blocker === "W")).toBe(true);
    // The bleed itself burns 1 pool + WMRH's 1 pool penalty (the earlier block
    // does not satisfy "does not block").
    expect(
      failed.state.eventLog.filter((e) => e.type === "BlockSucceeded" && e.blocker === "W"),
    ).toHaveLength(1);
    const interceptAt = failed.state.eventLog.findIndex(
      (e) => e.type === "InterceptModified" && e.source === name,
    );
    const firstBlockAt = failed.state.eventLog.findIndex(
      (e) => e.type === "BlockSucceeded" && e.blocker === "W",
    );
    expect(firstBlockAt).toBeGreaterThanOrEqual(0);
    expect(interceptAt).toBeGreaterThan(firstBlockAt);
    expect(seat(failed.state, "Bob").pool).toBe(8);
    const bobBurns = failed.state.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Bob");
    expect(bobBurns).toHaveLength(2);
    expect(bobBurns.every((e) => e.type === "PoolBurned" && e.amount === 1)).toBe(true);

    const blocked = formOfMistGame(false);
    expect(
      blocked.state.eventLog.filter((e) => e.type === "BlockSucceeded" && e.blocker === "W"),
    ).toHaveLength(2);
    expect(seat(blocked.state, "Bob").pool).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// Yoruba Shrine (102201)
// ---------------------------------------------------------------------------

describe("Yoruba Shrine (102201)", () => {
  const name = "Yoruba Shrine";
  const activate = "ability:Yoruba Shrine:ys:cancel";

  function shrineRush(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      disciplines: { obl: "superior" },
      blood: 5,
    });
    Object.assign(find(state, "W"), { clan: "Banu Haqim" });
    seat(state, "Bob").permanents.push(loc("ys", name));
    seat(state, "Alice").hand = [{ id: "uc", name: "Umbrous Clutch" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function rushToYorubaDecision(t: T): DecisionPoint {
    const play = t.engine
      .decision()!
      .options.find((o) => o.id.startsWith("play:Umbrous Clutch:superior:V1:W"));
    expect(play, ids(t.engine).join(" ")).toBeDefined();
    t.engine.choose(play!.id);
    for (const [s, pick] of [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    return t.engine.decision()!;
  }

  it("printed: unique 1-pool master location requiring a ready Banu Haqim", () => {
    expect(testRegistry[name]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 1,
    });
    function masterWith(clan: string | null, torpor = false, locked = false): T {
      return masterGame(name, (s) => {
        Object.assign(find(s, "V1"), { clan, inTorpor: torpor, locked });
      });
    }
    expect(hasPlay(masterWith(null).engine, name)).toBe(false);
    expect(hasPlay(masterWith("Assamite").engine, name)).toBe(false);
    expect(hasPlay(masterWith("Banu Haqim", true).engine, name)).toBe(false);
    expect(hasPlay(masterWith("Banu Haqim", false, true).engine, name)).toBe(true);
    const t = masterWith("Banu Haqim");
    playMasterCard(t, name);
    expect(seat(t.state, "Alice").pool).toBe(9);
    expect(seat(t.state, "Alice").permanents[0]!.tags).toContain("location");
    Object.assign(t.state.frames[0]!, { masterActionsLeft: 1 });
    seat(t.state, "Alice").hand.push({ id: "ys2", name });
    expect(hasPlay(t.engine, name)).toBe(false);
  });

  it("locks to fail a directed action aimed at a ready Banu Haqim you control and unlocks the actor", () => {
    const t = shrineRush();
    const dp = rushToYorubaDecision(t);
    expect(dp.seat).toBe("Bob");
    expect(dp.options.some((o) => o.id === activate)).toBe(true);
    t.engine.choose(activate);
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "ys")!.locked).toBe(true);
    expect(find(t.state, "V1").locked).toBe(false);
    driveToTurn(t.engine, t.state);
    expect(
      t.state.eventLog.some((e) => e.type === "ActionResolved" && !e.success),
    ).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("is not offered for a legacy Assamite name, a non-Banu Haqim, a locked Shrine, or a torpid target", () => {
    for (const [label, setup] of [
      ["legacy", (s: GameState) => { Object.assign(find(s, "W"), { clan: "Assamite" }); }],
      ["wrong clan", (s: GameState) => { Object.assign(find(s, "W"), { clan: "Brujah" }); }],
      ["locked", (s: GameState) => { seat(s, "Bob").permanents[0]!.locked = true; }],
    ] as const) {
      const t = shrineRush(setup);
      const dp = rushToYorubaDecision(t);
      expect(dp.options.some((o) => o.id === activate), label).toBe(false);
    }
    // Positive control: the untouched fixture offers it.
    const positive = shrineRush();
    expect(rushToYorubaDecision(positive).options.some((o) => o.id === activate)).toBe(true);

    // A torpid Banu Haqim is not "ready": diablerie targets it, yet no Shrine.
    const torpid = threeSeatGame();
    Object.assign(find(torpid, "W"), { clan: "Banu Haqim", inTorpor: true });
    seat(torpid, "Bob").permanents.push(loc("ys", name));
    const te = new VtesEngine(torpid, testRegistry);
    const diablerize = ids(te).find((id) => id.startsWith("diablerize:V1:W"));
    expect(diablerize).toBeDefined();
    te.choose(diablerize!);
    for (let i = 0; i < 30; i++) {
      const dp = te.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id === activate)).toBe(false);
      if (torpid.frames.every((f) => f.kind === "turn")) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      te.choose(pick.id);
    }
  });

  it("requires the target to be a Banu Haqim YOU control, not another Methuselah's Banu Haqim", () => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { seat: "Bob", phase: "minion" });
    Object.assign(find(state, "W"), { disciplines: { obl: "superior" }, blood: 5 });
    find(state, "V1").clan = "Banu Haqim"; // Alice's Banu Haqim is the target
    seat(state, "Bob").minions.push(makeMinion("B", "Bob", { clan: "Banu Haqim" }));
    seat(state, "Bob").permanents.push(loc("ys", name));
    seat(state, "Bob").hand.push({ id: "uc", name: "Umbrous Clutch" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Umbrous Clutch:superior:W:V1"));
    expect(play).toBeDefined();
    engine.choose(play!);
    let sawBob = false;
    let sawShrine = false;
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "action.effects" && dp.seat === "Bob") {
        sawBob = true;
        if (dp.options.some((o) => o.id === activate)) sawShrine = true;
      }
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
      if (sawBob) break;
    }
    expect(sawBob).toBe(true);
    expect(sawShrine).toBe(false);

    // Positive control: Alice rushing Bob's own Banu Haqim W offers it.
    const positive = shrineRush();
    expect(rushToYorubaDecision(positive).options.some((o) => o.id === activate)).toBe(true);
  });

  it("is not offered on an undirected action even with a ready Banu Haqim in play", () => {
    const state = threeSeatGame();
    find(state, "W").clan = "Banu Haqim";
    seat(state, "Bob").permanents.push(loc("ys", name));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("hunt:V1");
    let sawBob = false;
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "action.effects" && dp.seat === "Bob") {
        sawBob = true;
        expect(dp.options.some((o) => o.id === activate)).toBe(false);
      }
      const pick = dp.options.find((o) => o.id === "pass");
      if (!pick) break;
      engine.choose(pick.id);
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind === "action" && af.step === "C") break;
    }
    expect(sawBob).toBe(true);

    // Direct gate: the same ready Banu Haqim as the target, but undirected.
    const t = shrineRush();
    rushToYorubaDecision(t);
    const af = t.state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    const entry = seat(t.state, "Bob").permanents.find((p) => p.card.id === "ys")!;
    const ctx = {
      state: t.state,
      seat: "Bob" as const,
      turnSeat: "Alice" as const,
      window: "action.effects" as const,
      action: af,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: null,
      registry: testRegistry,
    };
    const handler = testRegistry[name]!;
    expect(handler.abilityOptions!(entry, { seat: "Bob", minion: null }, ctx)).toHaveLength(1);
    expect(
      handler.abilityOptions!(entry, { seat: "Bob", minion: null }, {
        ...ctx,
        action: { ...af, directed: false },
      }),
    ).toEqual([]);
  });

  it("is not offered once a block attempt is declared (positive control before the block)", () => {
    const t = shrineRush();
    const dp = rushToYorubaDecision(t);
    expect(dp.options.some((o) => o.id === activate)).toBe(true);
    const block = dp.options.find((o) => o.id === "block:W");
    expect(block).toBeDefined();
    t.engine.choose(block!.id);
    for (let i = 0; i < 20; i++) {
      const d = t.engine.decision();
      if (!d) break;
      expect(d.options.some((o) => o.id === activate)).toBe(false);
      if (t.state.eventLog.some((e) => e.type === "BlockSucceeded")) break;
      const pick = d.options.find((o) => o.id === "pass") ?? d.options[0]!;
      t.engine.choose(pick.id);
    }
  });

  it("ANK 20190425 (G00147): a non-as-announced reaction closes the announced window before its controller can use it", () => {
    const t = shrineRush((s) => {
      find(s, "M").locked = true;
      seat(s, "Bob").hand.push({ id: "qv", name: "On the Qui Vive" });
    });
    const dp = rushToYorubaDecision(t);
    expect(dp.options.some((o) => o.id === activate)).toBe(true);
    const qv = dp.options.find((o) => o.id.startsWith("play:On the Qui Vive"));
    expect(qv).toBeDefined();
    t.engine.choose(qv!.id);
    let sawBobAgain = false;
    let offeredAfter = false;
    for (let i = 0; i < 30; i++) {
      const d = t.engine.decision();
      if (!d) break;
      if (
        d.window === "action.effects" &&
        d.seat === "Bob" &&
        t.state.eventLog.some((e) => e.type === "CardResolved" && e.cardId === "qv")
      ) {
        sawBobAgain = true;
        offeredAfter = d.options.some((o) => o.id === activate);
        break;
      }
      const pick = d.options.find((o) => o.id === "pass") ?? d.options[0]!;
      t.engine.choose(pick.id);
    }
    expect(sawBobAgain).toBe(true);
    expect(offeredAfter).toBe(false);
  });

  it("LSJ 20081105 (G00147): the acting Methuselah plays as-announced effects first (Seduction), and Yoruba is still offered", () => {
    const t = shrineRush((s) => {
      find(s, "W").capacity = 2;
      find(s, "V1").disciplines = { obl: "superior", dom: "basic" };
      seat(s, "Alice").hand.push({ id: "sed", name: "Seduction" });
    });
    const play = ids(t.engine).find((id) => id.startsWith("play:Umbrous Clutch:superior:V1:W"));
    expect(play).toBeDefined();
    t.engine.choose(play!);
    for (const [s, pick] of [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ] as const) {
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe(s);
      const opt = dp.options.find((o) => o.id.startsWith(pick));
      expect(opt, `${s}: ${pick} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
      t.engine.choose(opt!.id);
    }
    const sed = t.engine.decision()!.options.find((o) => o.id.startsWith("play:Seduction:basic"));
    expect(sed).toBeDefined();
    t.engine.choose(sed!.id);
    resolveCard(t.engine, t.state, "sed");
    // Impulse went back to the actor, then to the defender: Yoruba is still open.
    let offered = false;
    for (let i = 0; i < 10; i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id === activate)) {
        offered = true;
        break;
      }
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      t.engine.choose(pass.id);
    }
    expect(offered).toBe(true);
  });

  function failedRush(
    extraHand: Array<{ id: string; name: string }> = [],
    disciplines: Record<string, "basic" | "superior"> = {},
  ): T {
    const t = shrineRush((s) => {
      Object.assign(find(s, "V1"), {
        disciplines: { obl: "superior", ...disciplines },
      });
      seat(s, "Alice").hand.push(...extraHand);
    });
    const dp = rushToYorubaDecision(t);
    expect(dp.options.some((o) => o.id === activate)).toBe(true);
    t.engine.choose(activate);
    until(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionResolved"));
    return t;
  }

  it("ANK 20221205 / ANK 20220118 / RTR 20180719 / LSJ 20041022 (G00157): after-resolution modifiers still work after a failed action", () => {
    const t = failedRush([{ id: "z", name: "Zephyr" }], { cel: "superior" });
    const zephyr = reachOption(t.engine, (o) => o.id.startsWith("play:Zephyr:superior:V1"));
    t.engine.choose(zephyr.id);
    expect(t.state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Zephyr")).toBe(true);
  });

  it("ANK 20211015 / RTR 20180719 (G00157): the failed action consumes its NRA opportunity", () => {
    const t = failedRush([{ id: "uc2", name: "Umbrous Clutch" }]);
    driveToTurn(t.engine, t.state);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(ids(t.engine).some((id) => id.startsWith("play:Umbrous Clutch"))).toBe(false);
    expect(ids(t.engine)).toContain("bleed:V1");
  });

  it("LSJ 20070219 (G00157): a failed action is not a block — superior Freak Drive is not offered", () => {
    const t = failedRush([{ id: "fd", name: "Freak Drive" }], { for: "superior" });
    let offered = false;
    for (let i = 0; i < 40; i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Freak Drive"))) offered = true;
      if (t.state.frames.every((f) => f.kind === "turn")) break;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      t.engine.choose(pick.id);
    }
    expect(offered).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  function expulsionGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince" });
    find(state, "W").clan = "Banu Haqim";
    seat(state, "Bob").permanents.push(loc("ys", name));
    seat(state, "Alice").hand = [{ id: "ex", name: "Expulsion" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function driveUntil(
    engine: VtesEngine,
    state: GameState,
    untilCondition: () => boolean,
    script: Array<[string, string]> = [],
  ): void {
    const queue = [...script];
    for (let i = 0; i < 200; i++) {
      if (untilCondition()) return;
      const dp = engine.decision();
      if (!dp) return;
      const head = queue[0];
      let pick = head && head[0] === dp.seat ? dp.options.find((o) => o.id.startsWith(head[1])) : undefined;
      if (pick) queue.shift();
      else pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      if (!pick) return;
      engine.choose(pick.id);
    }
    throw new Error(`driveUntil budget exhausted; pending: ${JSON.stringify(queue)}`);
  }

  it("fails a referendum in polling when a ready Banu Haqim you control is chosen in the terms", () => {
    const t = expulsionGame();
    driveUntil(
      t.engine,
      t.state,
      () => t.state.eventLog.some((e) => e.type === "ReferendumResolved"),
      [["Alice", "play:Expulsion"], ["Alice", "terms:W"], ["Bob", activate], ["Alice", "vote:V1:for"]],
    );
    const resolved = t.state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ passed: false, votesFor: 2 });
    expect(seat(t.state, "Bob").permanents.find((p) => p.card.id === "ys")!.locked).toBe(true);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "MinionExpelled")).toBe(false);
  });

  it("is not offered in polling when the chosen minion is not a ready Banu Haqim you control", () => {
    function pollOffered(term: string): { offered: boolean; resolved: boolean } {
      const t = expulsionGame();
      const queue: Array<[string, string]> = [
        ["Alice", "play:Expulsion"],
        ["Alice", `terms:${term}`],
      ];
      let offered = false;
      for (let i = 0; i < 200; i++) {
        if (t.state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
        const dp = t.engine.decision();
        if (!dp) break;
        if (dp.window === "referendum.polling" && dp.seat === "Bob") {
          if (dp.options.some((o) => o.id === activate)) offered = true;
        }
        const head = queue[0];
        let pick = head && head[0] === dp.seat ? dp.options.find((o) => o.id.startsWith(head[1])) : undefined;
        if (pick) queue.shift();
        else pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
        if (!pick) break;
        t.engine.choose(pick.id);
      }
      return {
        offered,
        resolved: t.state.eventLog.some((e) => e.type === "ReferendumResolved"),
      };
    }
    const other = pollOffered("M");
    expect(other.resolved).toBe(true);
    expect(other.offered).toBe(false);
    // Positive control: the same referendum naming W (Bob's Banu Haqim) offers it.
    expect(pollOffered("W").offered).toBe(true);
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): cannot be used during an automatically passing referendum", () => {
    const t = expulsionGame();
    driveUntil(t.engine, t.state, () => t.engine.decision()?.window === "referendum.polling", [
      ["Alice", "play:Expulsion"],
      ["Alice", "terms:W"],
    ]);
    const ref = t.state.frames.find((f) => f.kind === "referendum");
    if (!ref || ref.kind !== "referendum") throw new Error("no referendum");
    const entry = seat(t.state, "Bob").permanents.find((p) => p.card.id === "ys")!;
    const ctx = {
      state: t.state,
      seat: "Bob" as const,
      turnSeat: "Alice" as const,
      window: "referendum.polling" as const,
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: ref,
      registry: testRegistry,
    };
    const handler = testRegistry[name]!;
    expect(handler.abilityOptions!(entry, { seat: "Bob", minion: null }, ctx)).toHaveLength(1);
    ref.autoPass = true;
    expect(handler.abilityOptions!(entry, { seat: "Bob", minion: null }, ctx)).toEqual([]);
    ref.autoPass = false;

    // Live behaviour: an automatic pass skips polling altogether.
    const live = expulsionGame((s) => { s.autoPassNextReferendum = true; });
    let sawPolling = false;
    const script: Array<[string, string]> = [
      ["Alice", "play:Expulsion"],
      ["Alice", "terms:W"],
    ];
    for (let i = 0; i < 200; i++) {
      if (live.state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
      const dp = live.engine.decision();
      if (!dp) break;
      if (dp.window === "referendum.polling") sawPolling = true;
      const head = script[0];
      let pick = head && head[0] === dp.seat ? dp.options.find((o) => o.id.startsWith(head[1])) : undefined;
      if (pick) script.shift();
      else pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      if (!pick) break;
      live.engine.choose(pick.id);
    }
    expect(sawPolling).toBe(false);
    expect(live.state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    expect(seat(live.state, "Bob").permanents.find((p) => p.card.id === "ys")!.locked).toBe(false);
  });

  it("before votes and ballots are cast: not offered once a vote is already cast", () => {
    const t = expulsionGame();
    driveUntil(t.engine, t.state, () => t.engine.decision()?.window === "referendum.polling", [
      ["Alice", "play:Expulsion"],
      ["Alice", "terms:W"],
    ]);
    const ref = t.state.frames.find((f) => f.kind === "referendum");
    if (!ref || ref.kind !== "referendum") throw new Error("no referendum");
    const entry = seat(t.state, "Bob").permanents.find((p) => p.card.id === "ys")!;
    const ctx = {
      state: t.state,
      seat: "Bob" as const,
      turnSeat: "Alice" as const,
      window: "referendum.polling" as const,
      action: null,
      blockAttempt: null,
      inBlockAttempt: false,
      combat: null,
      pendingCard: null,
      referendum: ref,
      registry: testRegistry,
    };
    const handler = testRegistry[name]!;
    expect(handler.abilityOptions!(entry, { seat: "Bob", minion: null }, ctx)).toHaveLength(1);
    ref.votes.push({ minion: "V1", seat: "Alice", source: "caller", inFavor: true, count: 1 });
    expect(handler.abilityOptions!(entry, { seat: "Bob", minion: null }, ctx)).toEqual([]);
  });
});
