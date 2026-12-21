/**
 * Wave 320 — priority T2 polling/voting modifiers and masters:
 * Scorn of Adonis (101692), Closed Session (100364), Private Audience
 * (101490), Absolute Tyranny (102308), Propaganda of the Deed (101496),
 * Ferraille (100722), Dead Pool (102299), Día de los Muertos (100541),
 * Powerbase: Madrid (101437), Cardinal Benediction (100294).
 *
 * Evidence: printed card text in data/vtes-raw.json, every direct/group
 * ruling printed by rules:lookup, and the rulebook (pp. 8, 26–28, 43–44).
 * Each negative assertion is paired with a positive control on the same
 * fixture with only the tested condition changed.
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  LegalOption,
  MinionState,
  PermanentInPlay,
  ReferendumFrame,
} from "../../src/engine/index.ts";
import { VtesEngine, vampireVotes } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function refOf(state: GameState): ReferendumFrame | undefined {
  const f = state.frames.find((x) => x.kind === "referendum");
  return f?.kind === "referendum" ? f : undefined;
}

function perm(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: [],
    ...over,
  };
}

function loc(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return perm(id, name, { tags: ["location"], ...over });
}

function finishCardPlays(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "cardPlay"); i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("card play ended without a decision");
    const pass = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
    if (!pass) throw new Error("no option during card play");
    engine.choose(pass.id);
  }
  expect(state.frames.some((f) => f.kind === "cardPlay")).toBe(false);
}

/** Create a minion phase game with Alice's hand containing the given card last. */
function politicalGame(
  cardName: string,
  setup: (s: GameState) => void = () => {},
): T & { playOption: LegalOption } {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.phase = "minion";
  setup(state);
  state.seats[0]!.hand.push({ id: "pol", name: cardName });
  const engine = new VtesEngine(state, testRegistry);
  const dp = engine.decision();
  if (!dp) throw new Error(`no decision; options: ${ids(engine).join(", ")}`);
  const opt = dp.options.find(
    (o): o is Extract<LegalOption, { kind: "playCard" }> =>
      o.kind === "playCard" && o.name === cardName && o.card === "pol",
  );
  if (!opt) {
    throw new Error(`play option for ${cardName} not offered; options: ${ids(engine).join(", ")}`);
  }
  return { state, engine, playOption: opt };
}

function toPolling(engine: VtesEngine, state: GameState, term?: string): void {
  for (let i = 0; i < 240; i++) {
    const rf = refOf(state);
    const dp = engine.decision();
    if (rf?.step === "polling" && dp?.window === "referendum.polling") return;
    if (!dp) throw new Error(`no decision while going to polling; options: ${ids(engine).join(", ")}`);
    if (dp.window === "referendum.terms") {
      const opt = term ? dp.options.find((o) => o.id === term) : dp.options[0];
      if (!opt) throw new Error(`no terms option ${term}; options: ${dp.options.map((o) => o.id).join(", ")}`);
      engine.choose(opt.id);
      continue;
    }
    const pass = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
    if (!pass) throw new Error("no option to walk with");
    engine.choose(pass.id);
  }
  throw new Error("polling not reached");
}

/** Start the political action card `cardName` and walk to the polling step. */
function startPolitical(
  cardName: string,
  setup: (s: GameState) => void = () => {},
  term?: string,
): T {
  const game = politicalGame(cardName, setup);
  game.engine.choose(game.playOption.id);
  toPolling(game.engine, game.state, term);
  return { state: game.state, engine: game.engine };
}

function passUntil(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  limit = 300,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before condition");
    if (stop(dp)) return dp;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) throw new Error("no option to walk with");
    engine.choose(pick.id);
  }
  throw new Error("passUntil limit reached");
}

function masterGame(cards: string[] = [], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  setup(state);
  cards.forEach((name, i) => state.seats[0]!.hand.push({ id: `m${i}`, name }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function playMaster(engine: VtesEngine, state: GameState, prefix: string): void {
  const option = engine.decision()!.options.find((o) => o.id.startsWith(prefix));
  expect(option, `${prefix}; legal: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!.id);
  finishCardPlays(engine, state);
}

function choice(engine: VtesEngine, prefix: string): string {
  const dp = engine.decision()!;
  const opt = dp.options.find((o) => o.id.startsWith(prefix));
  expect(opt, `${prefix} in ${dp.options.map((o) => o.id).join(", ")}`).toBeDefined();
  return opt!.id;
}

// ===========================================================================
// Scorn of Adonis (101692)
// ===========================================================================

describe("Scorn of Adonis (101692)", () => {
  function scornGame(setup: (s: GameState) => void = () => {}): T {
    return startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), { clan: "Toreador" });
      setup(s);
      s.seats[0]!.hand.push({ id: "soa", name: "Scorn of Adonis" });
    });
  }

  it("printed: Toreador action modifier, usable only during polling of a political action", () => {
    const t = scornGame();
    expect(ids(t.engine).some((id) => id.startsWith("play:Scorn of Adonis"))).toBe(true);
    // Positive control with only the clan changed — the Toreador icon is a requirement.
    const nonToreador = startPolitical("Anarchist Uprising", (s) => {
      find(s, "V1").clan = "Brujah";
      s.seats[0]!.hand.push({ id: "soa", name: "Scorn of Adonis" });
    });
    expect(ids(nonToreador.engine).some((id) => id.startsWith("play:Scorn of Adonis"))).toBe(false);

    // Not offered before reference to a referendum (outside polling).
    const bleedState = threeSeatGame();
    Object.assign(find(bleedState, "V1"), { clan: "Toreador" });
    seatOf(bleedState, "Alice").hand.push({ id: "soa", name: "Scorn of Adonis" });
    const bleedEngine = new VtesEngine(bleedState, testRegistry);
    bleedEngine.choose(choice(bleedEngine, "bleed:V1"));
    for (let i = 0; i < 12; i++) {
      const dp = bleedEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Scorn of Adonis"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bleedEngine.choose(pass.id);
      if (bleedState.eventLog.some((e) => e.type === "ActionResolved")) break;
    }

    // Not offered in a blood hunt referendum (not a political action; blood hunt bars action modifiers).
    const bhState = threeSeatGame();
    Object.assign(find(bhState, "V1"), { clan: "Toreador" });
    seatOf(bhState, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(bhState, "Alice").hand.push({ id: "soa", name: "Scorn of Adonis" });
    const bhEngine = new VtesEngine(bhState, testRegistry);
    (bhEngine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    for (let i = 0; i < 20; i++) {
      const dp = bhEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Scorn of Adonis"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bhEngine.choose(pass.id);
      if (bhState.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
  });

  it("printed: a Methuselah controlling a minion that voted against burns 1 pool after the tally", () => {
    const t = scornGame((s) => {
      Object.assign(find(s, "W"), { title: "bishop", sect: "sabbat" });
    });
    t.engine.choose(choice(t.engine, "play:Scorn of Adonis"));
    finishCardPlays(t.engine, t.state);
    // Bob's W casts against; Alice casts nothing, so the referendum fails.
    runTrace(t.engine, [
      ["Alice", "pass"],
      ["Bob", "vote:W:against"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tallyAt = t.state.eventLog.findIndex((e) => e.type === "ReferendumResolved");
    expect(tallyAt).toBeGreaterThanOrEqual(0);
    const after = t.state.eventLog.slice(tallyAt + 1).filter((e) => e.type === "PoolBurned");
    expect(after.filter((e) => e.type === "PoolBurned" && e.seat === "Bob")).toEqual([
      expect.objectContaining({ seat: "Bob", amount: 1 }),
    ]);
    expect(after.some((e) => e.type === "PoolBurned" && e.seat === "Alice")).toBe(false);
    expect(after.some((e) => e.type === "PoolBurned" && e.seat === "Carol")).toBe(false);
  });

  it("printed: a Methuselah casting its own vote/ballot against also burns 1 pool (once tallied)", () => {
    const t = scornGame();
    t.engine.choose(choice(t.engine, "play:Scorn of Adonis"));
    finishCardPlays(t.engine, t.state);
    runTrace(t.engine, [
      ["Alice", "vote:caller:against"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tallyAt = t.state.eventLog.findIndex((e) => e.type === "ReferendumResolved");
    const after = t.state.eventLog.slice(tallyAt + 1).filter((e) => e.type === "PoolBurned");
    expect(after).toEqual([expect.objectContaining({ seat: "Alice", amount: 1 })]);
  });

  it("8255.101692 (RTR 19951110): may be played after a vote is cast and charges no-voters both before and after it", () => {
    const t = scornGame((s) => {
      Object.assign(find(s, "W"), { title: "bishop", sect: "sabbat" });
      Object.assign(find(s, "N"), { title: "bishop", sect: "sabbat" });
    });
    // Bob votes against BEFORE Scorn is played.
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "vote:W:against"]]);
    // Alice still gets the polling impulse and may play Scorn now.
    t.engine.choose(choice(t.engine, "play:Scorn of Adonis"));
    finishCardPlays(t.engine, t.state);
    // Carol votes against AFTER Scorn was played; the vote was cast before the tally.
    const rest = passUntil(t.engine, (dp) => dp.seat === "Carol" && dp.window === "referendum.polling");
    expect(rest.options.some((o) => o.id.startsWith("vote:N:against"))).toBe(true);
    t.engine.choose(choice(t.engine, "vote:N:against"));
    // Both Bob (before) and Carol (after) burn 1 once results are tallied.
    passUntil(t.engine, (dp) => dp.window === "turn.minion" || !dp);
    const tallyAt = t.state.eventLog.findIndex((e) => e.type === "ReferendumResolved");
    expect(tallyAt).toBeGreaterThanOrEqual(0);
    const after = t.state.eventLog
      .slice(tallyAt + 1)
      .filter((e) => e.type === "PoolBurned")
      .map((e) => (e.type === "PoolBurned" ? `${e.seat}:${e.amount}` : ""));
    expect(after.sort()).toEqual(["Bob:1", "Carol:1"]);
  });

  it("8256.101692 (RTR 19951110): each Scorn causes at most 1 pool loss to a Methuselah regardless of how many no votes that Methuselah casts", () => {
    const t = scornGame((s) => {
      Object.assign(find(s, "W"), { title: "bishop", sect: "sabbat" });
      Object.assign(find(s, "M"), { title: "bishop", sect: "sabbat" });
      s.edge = "Bob";
    });
    t.engine.choose(choice(t.engine, "play:Scorn of Adonis"));
    finishCardPlays(t.engine, t.state);
    // Bob casts three no votes: two minions plus the Edge.
    runTrace(t.engine, [
      ["Alice", "pass"],
      ["Bob", "vote:W:against"],
      ["Alice", "pass"], // impulse rewinds to the caller after each cast
      ["Bob", "vote:M:against"],
      ["Alice", "pass"],
      ["Bob", "vote:edge:against"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const tallyAt = t.state.eventLog.findIndex((e) => e.type === "ReferendumResolved");
    const after = t.state.eventLog.slice(tallyAt + 1).filter((e) => e.type === "PoolBurned");
    expect(after).toEqual([expect.objectContaining({ seat: "Bob", amount: 1 })]);
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): cannot be played in an automatically passing referendum", () => {
    function offeredScorn(auto: boolean) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { clan: "Toreador" });
      seatOf(state, "Alice").hand.push(
        { id: "au", name: "Anarchist Uprising" },
        { id: "soa", name: "Scorn of Adonis" },
      );
      if (auto) seatOf(state, "Alice").autoPassReferendum = {};
      const engine = new VtesEngine(state, testRegistry);
      let offered = false;
      let played = false;
      for (let i = 0; i < 80; i++) {
        if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
        const dp = engine.decision();
        if (!dp) break;
        const options = dp.options.map((o) => o.id);
        if (options.some((id) => id.startsWith("play:Scorn of Adonis"))) offered = true;
        const play = !played ? options.find((id) => id.startsWith("play:Anarchist Uprising")) : undefined;
        if (play) played = true;
        engine.choose(play ?? options.find((id) => id === "pass") ?? options[0]!);
      }
      return {
        offered,
        inHand: seatOf(state, "Alice").hand.some((c) => c.id === "soa"),
        passed: state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === true),
      };
    }
    const auto = offeredScorn(true);
    expect(auto).toEqual({ offered: false, inHand: true, passed: true });
    expect(offeredScorn(false).offered).toBe(true);
  });
});

// ===========================================================================
// Closed Session (100364) / Private Audience (101490)
// ===========================================================================

function restrictionPollingGame(
  cardName: string,
  title: MinionState["title"],
  sect: MinionState["sect"],
  setup: (s: GameState) => void = () => {},
): T {
  return startPolitical("Anarchist Uprising", (s) => {
    Object.assign(find(s, "V1"), { title, sect });
    setup(s);
    s.seats[0]!.hand.push({ id: "mod", name: cardName });
  });
}

function offeredRestriction(
  cardName: string,
  title: MinionState["title"],
  sect: MinionState["sect"],
  setup: (s: GameState) => void = () => {},
): string[] {
  return restrictionPollingGame(cardName, title, sect, setup)
    .engine.decision()!
    .options.map((o) => o.id)
    .filter((id) => id.startsWith(`play:${cardName}`));
}

function autoPassRestriction(cardName: string, auto: boolean) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    title: cardName === "Closed Session" ? "prince" : "archbishop",
    sect: cardName === "Closed Session" ? "camarilla" : "sabbat",
  });
  seatOf(state, "Alice").hand.push(
    { id: "au", name: "Anarchist Uprising" },
    { id: "mod", name: cardName },
  );
  if (auto) seatOf(state, "Alice").autoPassReferendum = {};
  const engine = new VtesEngine(state, testRegistry);
  let offered = false;
  let played = false;
  for (let i = 0; i < 80; i++) {
    if (state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    const dp = engine.decision();
    if (!dp) break;
    const options = dp.options.map((o) => o.id);
    if (options.some((id) => id.startsWith(`play:${cardName}`))) offered = true;
    const play = !played ? options.find((id) => id.startsWith("play:Anarchist Uprising")) : undefined;
    if (play) played = true;
    engine.choose(play ?? options.find((id) => id === "pass") ?? options[0]!);
  }
  return {
    offered,
    inHand: seatOf(state, "Alice").hand.some((c) => c.id === "mod"),
    passed: state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed === true),
  };
}

describe("Closed Session (100364)", () => {
  it("printed: requires the CALLER to be a prince, justicar or Inner Circle member", () => {
    for (const title of ["prince", "justicar", "innerCircle"] as const) {
      expect(
        offeredRestriction("Closed Session", title, "camarilla").some((id) =>
          id.startsWith("play:Closed Session"),
        ),
      ).toBe(true);
    }
    for (const title of ["archbishop", "bishop", "primogen", null] as const) {
      expect(
        offeredRestriction("Closed Session", title, title === null ? null : "sabbat"),
      ).toEqual([]);
    }
    // Another controlled Camarilla prince does not satisfy the caller requirement.
    const t = restrictionPollingGame("Closed Session", null, null, (s) => {
      seatOf(s, "Alice").minions.push(
        makeMinion("other", "Alice", { title: "prince", sect: "camarilla" }),
      );
    });
    expect(ids(t.engine).some((id) => id.startsWith("play:Closed Session"))).toBe(false);
  });

  it("printed: polling step only, before votes/ballots are cast, and only by the caller", () => {
    const before = restrictionPollingGame("Closed Session", "prince", "camarilla");
    expect(ids(before.engine).some((id) => id.startsWith("play:Closed Session"))).toBe(true);

    // After one vote/ballot has been cast it is no longer offered.
    before.engine.choose(choice(before.engine, "vote:caller:for"));
    expect(ids(before.engine).some((id) => id.startsWith("play:Closed Session"))).toBe(false);

    // Not offered outside polling (during an ordinary action).
    const bleedState = threeSeatGame();
    Object.assign(find(bleedState, "V1"), { title: "prince", sect: "camarilla" });
    seatOf(bleedState, "Alice").hand.push({ id: "mod", name: "Closed Session" });
    const bleedEngine = new VtesEngine(bleedState, testRegistry);
    bleedEngine.choose(choice(bleedEngine, "bleed:V1"));
    for (let i = 0; i < 40; i++) {
      const dp = bleedEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Closed Session"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bleedEngine.choose(pass.id);
      if (bleedState.eventLog.some((e) => e.type === "ActionResolved")) break;
    }

    // Not offered in a blood hunt referendum either.
    const bhState = threeSeatGame();
    Object.assign(find(bhState, "V1"), { title: "prince", sect: "camarilla" });
    seatOf(bhState, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(bhState, "Alice").hand.push({ id: "mod", name: "Closed Session" });
    const bhEngine = new VtesEngine(bhState, testRegistry);
    (bhEngine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    for (let i = 0; i < 30; i++) {
      const dp = bhEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Closed Session"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bhEngine.choose(pass.id);
      if (bhState.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): cannot be used during an automatically passing referendum", () => {
    expect(autoPassRestriction("Closed Session", true)).toEqual({
      offered: false,
      inHand: true,
      passed: true,
    });
    expect(autoPassRestriction("Closed Session", false).offered).toBe(true);
  });

  it("printed: non-Camarilla vampires cannot cast votes or ballots, while Methuselah sources still work", () => {
    const t = restrictionPollingGame("Closed Session", "prince", "camarilla", (s) => {
      Object.assign(find(s, "W"), { title: "archbishop", sect: "sabbat" });
      Object.assign(find(s, "M"), { title: "baron", sect: "anarch" });
      Object.assign(find(s, "N"), { title: "bishop", sect: "independent" });
      s.edge = "Bob";
    });
    t.engine.choose(choice(t.engine, "play:Closed Session"));
    finishCardPlays(t.engine, t.state);
    expect(ids(t.engine).some((id) => id.startsWith("play:Closed Session"))).toBe(false);

    const v1Vote = t.engine.decision()!.options.find((o) => o.id === "vote:V1:for");
    expect(v1Vote).toMatchObject({ count: 2 });
    t.engine.choose("vote:V1:for");

    // Alice passes → Bob's decision: his Sabbat/Anarch vampires are barred,
    // but the Edge is a Methuselah vote and still castable.
    runTrace(t.engine, [["Alice", "pass"]]);
    const bob = t.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id.startsWith("vote:W"))).toBe(false);
    expect(bob.options.some((o) => o.id.startsWith("vote:M"))).toBe(false);
    expect(bob.options.some((o) => o.id.startsWith("vote:edge:"))).toBe(true);
    runTrace(t.engine, [["Bob", "pass"]]);

    const carol = t.engine.decision()!;
    expect(carol.seat).toBe("Carol");
    expect(carol.options.some((o) => o.id.startsWith("vote:N"))).toBe(false);
    runTrace(t.engine, [["Carol", "pass"]]);

    expect(
      t.state.eventLog.find((e) => e.type === "ReferendumResolved"),
    ).toMatchObject({ passed: true, votesFor: 2, votesAgainst: 0 });
  });
});

describe("Private Audience (101490)", () => {
  it("printed: requires the CALLER to be an archbishop, priscus, cardinal or regent", () => {
    for (const title of ["archbishop", "priscus", "cardinal", "regent"] as const) {
      expect(
        offeredRestriction("Private Audience", title, "sabbat").some((id) =>
          id.startsWith("play:Private Audience"),
        ),
      ).toBe(true);
    }
    for (const title of ["prince", "bishop", null] as const) {
      expect(
        offeredRestriction("Private Audience", title, title === null ? null : "camarilla"),
      ).toEqual([]);
    }
    const t = restrictionPollingGame("Private Audience", null, null, (s) => {
      seatOf(s, "Alice").minions.push(
        makeMinion("other", "Alice", { title: "archbishop", sect: "sabbat" }),
      );
    });
    expect(ids(t.engine).some((id) => id.startsWith("play:Private Audience"))).toBe(false);
  });

  it("printed: polling step only, before votes/ballots are cast", () => {
    const before = restrictionPollingGame("Private Audience", "archbishop", "sabbat");
    expect(ids(before.engine).some((id) => id.startsWith("play:Private Audience"))).toBe(true);
    before.engine.choose(choice(before.engine, "vote:caller:for"));
    expect(ids(before.engine).some((id) => id.startsWith("play:Private Audience"))).toBe(false);

    const bleedState = threeSeatGame();
    Object.assign(find(bleedState, "V1"), { title: "archbishop", sect: "sabbat" });
    seatOf(bleedState, "Alice").hand.push({ id: "mod", name: "Private Audience" });
    const bleedEngine = new VtesEngine(bleedState, testRegistry);
    bleedEngine.choose(choice(bleedEngine, "bleed:V1"));
    for (let i = 0; i < 40; i++) {
      const dp = bleedEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Private Audience"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bleedEngine.choose(pass.id);
      if (bleedState.eventLog.some((e) => e.type === "ActionResolved")) break;
    }
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): cannot be used during an automatically passing referendum", () => {
    expect(autoPassRestriction("Private Audience", true)).toEqual({
      offered: false,
      inHand: true,
      passed: true,
    });
    expect(autoPassRestriction("Private Audience", false).offered).toBe(true);
  });

  it("printed: non-Sabbat vampires cannot cast votes or ballots, while the Sabbat caller still votes", () => {
    const t = restrictionPollingGame("Private Audience", "archbishop", "sabbat", (s) => {
      Object.assign(find(s, "W"), { title: "prince", sect: "camarilla" });
      Object.assign(find(s, "M"), { title: "baron", sect: "anarch" });
      Object.assign(find(s, "N"), { title: "bishop", sect: "independent" });
    });
    t.engine.choose(choice(t.engine, "play:Private Audience"));
    finishCardPlays(t.engine, t.state);

    const v1Vote = t.engine.decision()!.options.find((o) => o.id === "vote:V1:for");
    expect(v1Vote).toMatchObject({ count: 2 });
    t.engine.choose("vote:V1:for");
    runTrace(t.engine, [["Alice", "pass"]]);

    const bob = t.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id.startsWith("vote:W"))).toBe(false);
    expect(bob.options.some((o) => o.id.startsWith("vote:M"))).toBe(false);
    runTrace(t.engine, [["Bob", "pass"]]);

    const carol = t.engine.decision()!;
    expect(carol.seat).toBe("Carol");
    expect(carol.options.some((o) => o.id.startsWith("vote:N"))).toBe(false);
    runTrace(t.engine, [["Carol", "pass"]]);

    expect(
      t.state.eventLog.find((e) => e.type === "ReferendumResolved"),
    ).toMatchObject({ passed: true, votesFor: 2, votesAgainst: 0 });
  });
});

// ===========================================================================
// Absolute Tyranny (102308)
// ===========================================================================

describe("Absolute Tyranny (102308)", () => {
  function tyrannyOffered(
    disciplines: MinionState["disciplines"],
    blood = 2,
    setup: (s: GameState) => void = () => {},
  ): string[] {
    const t = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), {
        disciplines,
        blood,
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      setup(s);
      s.seats[0]!.hand.push({ id: "at", name: "Absolute Tyranny" });
    });
    return ids(t.engine).filter((id) => id.startsWith("play:Absolute Tyranny"));
  }

  it("printed: needs BOTH pot and pre (basic for +3 votes, superior for -1 vote), costs 1 blood", () => {
    expect(tyrannyOffered({ pot: "basic", pre: "basic" })).toEqual([
      "play:Absolute Tyranny:basic:V1:at",
    ]);
    expect(tyrannyOffered({ pot: "superior", pre: "basic" })).toEqual([
      "play:Absolute Tyranny:basic:V1:at",
    ]);
    expect(tyrannyOffered({ pot: "basic", pre: "superior" })).toEqual([
      "play:Absolute Tyranny:basic:V1:at",
    ]);
    expect(tyrannyOffered({ pot: "superior", pre: "superior" }).sort()).toEqual([
      "play:Absolute Tyranny:basic:V1:at",
      "play:Absolute Tyranny:superior:V1:at",
    ]);
    // Both disciplines are required.
    expect(tyrannyOffered({ pot: "superior" })).toEqual([]);
    expect(tyrannyOffered({ pre: "superior" })).toEqual([]);
    // Blood cost 1: positive at 1 (the 0-blood negative is checked on the reaction path).
    expect(tyrannyOffered({ pot: "superior", pre: "superior" }, 1).length).toBeGreaterThan(0);
  });

  it("printed basic: this vampire gets +3 votes, and the card costs 1 blood", () => {
    const t = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), {
        disciplines: { pot: "basic", pre: "basic" },
        blood: 2,
        title: null,
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      s.seats[0]!.hand.push({ id: "at", name: "Absolute Tyranny" });
    });
    t.engine.choose("play:Absolute Tyranny:basic:V1:at");
    finishCardPlays(t.engine, t.state);
    expect(find(t.state, "V1").blood).toBe(1);
    const vote = t.engine.decision()!.options.find((o) => o.id === "vote:V1:for");
    expect(vote).toMatchObject({ count: 3 });
    t.engine.choose("vote:V1:for");
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 3,
      votesAgainst: 0,
    });
  });

  it("printed superior: vampires not on Path of Power and the Inner Voice get -1 vote, clamped at zero; it replaces +3", () => {
    const t = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), {
        disciplines: { pot: "superior", pre: "superior" },
        blood: 2,
        title: "archbishop",
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      Object.assign(find(s, "W"), {
        title: "bishop",
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      Object.assign(find(s, "M"), { title: "archbishop", sect: "sabbat", path: null });
      Object.assign(find(s, "N"), { title: "bishop", sect: "sabbat", path: null });
      s.seats[0]!.hand.push({ id: "at", name: "Absolute Tyranny" });
    });
    t.engine.choose("play:Absolute Tyranny:superior:V1:at");
    finishCardPlays(t.engine, t.state);
    // V1 is ON the Path and keeps only its archbishop title's 2 votes (no +3 from basic).
    expect(t.engine.decision()!.options.find((o) => o.id === "vote:V1:for")).toMatchObject({
      count: 2,
    });
    runTrace(t.engine, [["Alice", "pass"]]);
    const bob = t.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.find((o) => o.id === "vote:W:for")).toMatchObject({ count: 1 });
    // Non-Path archbishop: 2 - 1 = 1 vote.
    expect(bob.options.find((o) => o.id === "vote:M:for")).toMatchObject({ count: 1 });
    runTrace(t.engine, [["Bob", "pass"]]);
    const carol = t.engine.decision()!;
    expect(carol.seat).toBe("Carol");
    // Non-Path bishop: 1 - 1 = 0 — not a vote source, never a negative vote.
    expect(carol.options.some((o) => o.id.startsWith("vote:N:"))).toBe(false);
  });

  it("printed type Action Modifier/Reaction: also playable as a reaction by another ready unlocked vampire", () => {
    function reactionOffered(locked: boolean, blood = 2): string[] {
      const game = politicalGame("Anarchist Uprising", (s) => {
        Object.assign(find(s, "W"), {
          disciplines: { pot: "superior", pre: "superior" },
          blood,
          locked,
          sect: "sabbat",
          path: "Power and the Inner Voice",
        });
        seatOf(s, "Bob").hand.push({ id: "at", name: "Absolute Tyranny" });
      });
      const t = { state: game.state, engine: game.engine };
      t.engine.choose(game.playOption.id);
      toPolling(t.engine, t.state);
      runTrace(t.engine, [["Alice", "pass"]]);
      const dp = t.engine.decision()!;
      expect(dp.seat).toBe("Bob");
      return dp.options.map((o) => o.id).filter((id) => id.startsWith("play:Absolute Tyranny"));
    }
    expect(reactionOffered(false).sort()).toEqual([
      "play:Absolute Tyranny:basic:W:at",
      "play:Absolute Tyranny:superior:W:at",
    ]);
    expect(reactionOffered(true)).toEqual([]);
    // Cost 1 blood: a 0-blood reactor gets no option; positive control above has blood 2.
    expect(reactionOffered(false, 0)).toEqual([]);

    // Positive reaction: Bob's W plays basic and gets +3 votes as its own group.
    const game = politicalGame("Anarchist Uprising", (s) => {
      Object.assign(find(s, "W"), {
        disciplines: { pot: "basic", pre: "basic" },
        blood: 2,
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      seatOf(s, "Bob").hand.push({ id: "at", name: "Absolute Tyranny" });
    });
    game.engine.choose(game.playOption.id);
    toPolling(game.engine, game.state);
    runTrace(game.engine, [["Alice", "pass"]]);
    game.engine.choose("play:Absolute Tyranny:basic:W:at");
    finishCardPlays(game.engine, game.state);
    expect(find(game.state, "W").blood).toBe(1);
    // Impulse rewinds to the caller; after Alice passes Bob may cast W's 3 votes.
    runTrace(game.engine, [["Alice", "pass"]]);
    const wVote = game.engine.decision()!.options.find((o) => o.id === "vote:W:for");
    expect(wVote).toMatchObject({ count: 3 });
  });

  it("printed: only during polling of a political action — absent before polling and in a blood hunt", () => {
    // Before polling: not offered in the action windows of a bleed.
    const bleedState = threeSeatGame();
    Object.assign(find(bleedState, "V1"), {
      disciplines: { pot: "superior", pre: "superior" },
      blood: 2,
      sect: "sabbat",
      path: "Power and the Inner Voice",
    });
    seatOf(bleedState, "Alice").hand.push({ id: "at", name: "Absolute Tyranny" });
    const bleedEngine = new VtesEngine(bleedState, testRegistry);
    bleedEngine.choose(choice(bleedEngine, "bleed:V1"));
    for (let i = 0; i < 40; i++) {
      const dp = bleedEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Absolute Tyranny"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bleedEngine.choose(pass.id);
      if (bleedState.eventLog.some((e) => e.type === "ActionResolved")) break;
    }

    // Blood hunt referendum is not a political action.
    const bhState = threeSeatGame();
    Object.assign(find(bhState, "W"), {
      disciplines: { pot: "superior", pre: "superior" },
      blood: 2,
      sect: "sabbat",
      path: "Power and the Inner Voice",
    });
    seatOf(bhState, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(bhState, "Bob").hand.push({ id: "at", name: "Absolute Tyranny" });
    const bhEngine = new VtesEngine(bhState, testRegistry);
    (bhEngine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    for (let i = 0; i < 40; i++) {
      const dp = bhEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("play:Absolute Tyranny"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bhEngine.choose(pass.id);
      if (bhState.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
    // Positive control: the same W is offered the reaction during a political action polling.
    expect(
      (() => {
        const game = politicalGame("Anarchist Uprising", (s) => {
          Object.assign(find(s, "W"), {
            disciplines: { pot: "superior", pre: "superior" },
            blood: 2,
            sect: "sabbat",
            path: "Power and the Inner Voice",
          });
          seatOf(s, "Bob").hand.push({ id: "at", name: "Absolute Tyranny" });
        });
        game.engine.choose(game.playOption.id);
        toPolling(game.engine, game.state);
        runTrace(game.engine, [["Alice", "pass"]]);
        return ids(game.engine).some((id) => id.startsWith("play:Absolute Tyranny"));
      })(),
    ).toBe(true);
  });

  it("ANK 20251125 / LSJ 20050221-2 (G00146): a vampire's net negative votes do not subtract from the tally", () => {
    const t = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), {
        disciplines: { pot: "superior", pre: "superior" },
        blood: 2,
        title: null,
        sect: "sabbat",
        path: "Power and the Inner Voice",
      });
      Object.assign(find(s, "W"), {
        title: "archbishop",
        sect: "sabbat",
        path: null,
      });
      Object.assign(find(s, "M"), { title: "bishop", sect: "sabbat", path: null });
      Object.assign(find(s, "N"), { title: null, sect: "sabbat", path: null });
      s.seats[0]!.hand.push({ id: "at", name: "Absolute Tyranny" });
    });
    t.engine.choose("play:Absolute Tyranny:superior:V1:at");
    finishCardPlays(t.engine, t.state);
    const rf = refOf(t.state)!;
    // Non-Path bishop M: 1 title vote - 1 = 0.
    expect(vampireVotes(t.state, rf, find(t.state, "M")).votes).toBe(0);
    // Untitled non-Path vampire: 0 - 1 is net negative, but it is not a vote source.
    expect(vampireVotes(t.state, rf, find(t.state, "N")).votes).toBe(0);

    runTrace(t.engine, [["Alice", "pass"]]);
    const bob = t.engine.decision()!;
    const wVote = bob.options.find((o) => o.id === "vote:W:for");
    expect(wVote).toMatchObject({ count: 1 }); // 2 - 1
    t.engine.choose("vote:W:for");
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 1,
      votesAgainst: 0,
    });
  });
});

// ===========================================================================
// Propaganda of the Deed (101496)
// ===========================================================================

/** Run an unblocked bleed by Alice's V1 and stop at action.afterResolution. */
function bleedAftermath(setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(choice(engine, "bleed:V1"));
  passUntil(engine, (dp) => dp.window === "action.afterResolution" || dp.window === "turn.minion");
  return { state, engine };
}

/** Blocked bleed by V1, stopped at action.afterResolution (for unsuccessful-action negatives). */
function blockedBleedAftermath(setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  passUntil(engine, (dp) => dp.window === "action.afterResolution" || dp.window === "turn.minion");
  return { state, engine };
}

describe("Propaganda of the Deed (101496)", () => {
  it("printed: requires an Anarch and a SUCCESSFUL DIRECTED action, only after resolution", () => {
    function offeredAfterBleed(sect: "anarch" | "camarilla"): boolean {
      const t = bleedAftermath((s) => {
        Object.assign(find(s, "V1"), { sect });
        s.seats[0]!.hand.push({ id: "pd", name: "Propaganda of the Deed" });
      });
      return ids(t.engine).some((id) => id.startsWith("play:Propaganda of the Deed"));
    }
    expect(offeredAfterBleed("anarch")).toBe(true);
    expect(offeredAfterBleed("camarilla")).toBe(false);

    // Not offered before resolution, then offered once the action resolves.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "pd", name: "Propaganda of the Deed" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(choice(engine, "bleed:V1"));
    let before = false;
    for (let i = 0; i < 100; i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("action ended");
      if (dp.window === "action.afterResolution") break;
      if (dp.options.some((o) => o.id.startsWith("play:Propaganda of the Deed"))) before = true;
      const pass = dp.options.find((o) => o.id === "pass") ?? dp.options[0];
      engine.choose(pass!.id);
    }
    expect(before).toBe(false);
    expect(engine.decision()?.options.some((o) => o.id.startsWith("play:Propaganda of the Deed"))).toBe(true);

    // A blocked (unsuccessful) directed action does not satisfy "successful".
    const blocked = blockedBleedAftermath((s) => {
      Object.assign(find(s, "V1"), { sect: "anarch" });
      s.seats[0]!.hand.push({ id: "pd", name: "Propaganda of the Deed" });
    });
    expect(ids(blocked.engine).some((id) => id.startsWith("play:Propaganda of the Deed"))).toBe(false);

    // An undirected action (hunt) is not a directed action.
    const huntState = threeSeatGame();
    Object.assign(find(huntState, "V1"), { sect: "anarch", blood: 2 });
    seatOf(huntState, "Alice").hand.push({ id: "pd", name: "Propaganda of the Deed" });
    const huntEngine = new VtesEngine(huntState, testRegistry);
    huntEngine.choose(choice(huntEngine, "hunt:V1"));
    passUntil(huntEngine, (dp) => dp.window === "action.afterResolution" || dp.window === "turn.minion");
    expect(ids(huntEngine).some((id) => id.startsWith("play:Propaganda of the Deed"))).toBe(false);
  });

  it("printed: puts itself in play (not attached) and burns for +2 votes during political polling", () => {
    const t = bleedAftermath((s) => {
      Object.assign(find(s, "V1"), { sect: "anarch" });
      s.seats[0]!.hand.push({ id: "pd", name: "Propaganda of the Deed" });
    });
    t.engine.choose(choice(t.engine, "play:Propaganda of the Deed"));
    finishCardPlays(t.engine, t.state);
    const entry = seatOf(t.state, "Alice").permanents.find((p) => p.card.id === "pd");
    expect(entry?.card.name).toBe("Propaganda of the Deed");
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "pd")).toBe(false);

    // Leave the action window and start a political action in the same turn.
    passUntil(t.engine, (dp) => dp.window === "turn.minion");
    seatOf(t.state, "Alice").minions.push(makeMinion("V2", "Alice"));
    seatOf(t.state, "Alice").hand.push({ id: "au", name: "Anarchist Uprising" });
    const play = t.engine.decision()!.options.find((o) => o.kind === "playCard" && o.name === "Anarchist Uprising");
    expect(play, `options: ${ids(t.engine).join(", ")}`).toBeDefined();
    t.engine.choose(play!.id);
    toPolling(t.engine, t.state);
    const polling = passUntil(t.engine, (dp) => dp.options.some((o) => o.id === "ability:Propaganda of the Deed:pd:votes"));
    expect(polling.seat).toBe("Alice");
    t.engine.choose("ability:Propaganda of the Deed:pd:votes");
    expect(seatOf(t.state, "Alice").permanents.some((p) => p.card.id === "pd")).toBe(false);
    expect(seatOf(t.state, "Alice").ashHeap?.some((c) => c.id === "pd")).toBe(true);
    const withVote = passUntil(t.engine, (dp) => dp.options.some((o) => o.id === "vote:grant:pd:for"));
    const vote = withVote.options.find((o) => o.id === "vote:grant:pd:for");
    expect(vote).toMatchObject({ count: 2 });
    t.engine.choose("vote:grant:pd:for");
    const rf = refOf(t.state)!;
    expect(rf.votes).toEqual(expect.arrayContaining([expect.objectContaining({ count: 2, inFavor: true })]));
  });

  it("printed: works in another Methuselah's political action, and never outside polling or in a blood hunt", () => {
    // Positive in Bob's political action.
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { title: "prince", sect: "camarilla", blood: 4 });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(perm("pd", "Propaganda of the Deed"));
    seatOf(state, "Bob").hand.push({ id: "au", name: "Anarchist Uprising" });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((o) => o.kind === "playCard" && o.name === "Anarchist Uprising");
    expect(play).toBeDefined();
    engine.choose(play!.id);
    toPolling(engine, state);
    expect(ids(engine).some((id) => id.startsWith("ability:Propaganda"))).toBe(false); // Bob is not the controller
    runTrace(engine, [["Bob", "pass"], ["Carol", "pass"]]); // impulse reaches Alice
    const alice = engine.decision()!;
    expect(alice.seat).toBe("Alice");
    expect(alice.options.some((o) => o.id === "ability:Propaganda of the Deed:pd:votes")).toBe(true);
    engine.choose("ability:Propaganda of the Deed:pd:votes");
    const grantDp = passUntil(engine, (dp) => dp.options.some((o) => o.id === "vote:grant:pd:against"));
    const grant = grantDp.options.find((o) => o.id === "vote:grant:pd:against");
    expect(grant).toMatchObject({ count: 2 });

    // Outside polling: no ability on the turn.minion decision.
    const outState = threeSeatGame();
    seatOf(outState, "Alice").permanents.push(perm("pd", "Propaganda of the Deed"));
    expect(ids(new VtesEngine(outState, testRegistry)).some((id) => id.includes("Propaganda of the Deed"))).toBe(false);

    // Blood hunt referendum is not a political action.
    const bhState = threeSeatGame();
    Object.assign(find(bhState, "V1"), { title: "prince", sect: "camarilla" });
    seatOf(bhState, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(bhState, "Alice").permanents.push(perm("pd", "Propaganda of the Deed"));
    const bhEngine = new VtesEngine(bhState, testRegistry);
    (bhEngine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    for (let i = 0; i < 40; i++) {
      const dp = bhEngine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("ability:Propaganda"))).toBe(false);
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      bhEngine.choose(pass.id);
      if (bhState.eventLog.some((e) => e.type === "ReferendumResolved")) break;
    }
  });
});

// ===========================================================================
// Ferraille (100722)
// ===========================================================================

function passToResolved(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 100; i++) {
    if (state.eventLog.some((e) => e.type === "ReferendumResolved")) return;
    const dp = engine.decision();
    if (!dp) throw new Error("no decision while finishing referendum");
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) throw new Error(`no pass option in ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`);
    engine.choose(pass.id);
  }
  throw new Error("referendum did not resolve");
}

describe("Ferraille (100722)", () => {
  it("printed: unique Ministry master; requires a ready Ministry and puts itself in play for 0 pool", () => {
    expect(testRegistry["Ferraille"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 0,
    });
    const none = masterGame(["Ferraille"]);
    expect(ids(none.engine).some((id) => id.startsWith("play:Ferraille"))).toBe(false);

    const wrong = masterGame(["Ferraille"], (s) => {
      find(s, "V1").clan = "Brujah";
    });
    expect(ids(wrong.engine).some((id) => id.startsWith("play:Ferraille"))).toBe(false);

    const locked = masterGame(["Ferraille"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Ministry", locked: true });
    });
    expect(ids(locked.engine).some((id) => id.startsWith("play:Ferraille"))).toBe(true);

    const torpid = masterGame(["Ferraille"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Ministry", inTorpor: true });
    });
    expect(ids(torpid.engine).some((id) => id.startsWith("play:Ferraille"))).toBe(false);

    const t = masterGame(["Ferraille"], (s) => {
      find(s, "V1").clan = "Ministry";
    });
    const pool = seatOf(t.state, "Alice").pool;
    playMaster(t.engine, t.state, "play:Ferraille");
    expect(seatOf(t.state, "Alice").pool).toBe(pool);
    expect(
      seatOf(t.state, "Alice").permanents.some((p) => p.card.name === "Ferraille"),
    ).toBe(true);
    // Unique: a second copy is not offered while one is in play.
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    seatOf(t.state, "Alice").hand.push({ id: "m2", name: "Ferraille" });
    expect(ids(t.engine).some((id) => id.startsWith("play:Ferraille"))).toBe(false);
  });

  it("printed: in a blood hunt (any referendum) burns 1 pool for +3 votes and does not lock", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla" });
    seatOf(state, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(state, "Alice").permanents.push(perm("L1", "Ferraille"));
    const engine = new VtesEngine(state, testRegistry);
    (engine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.some((o) => o.id === "ability:Ferraille:L1:votes")).toBe(true);
    const pool = seatOf(state, "Alice").pool;
    engine.choose("ability:Ferraille:L1:votes");
    expect(seatOf(state, "Alice").pool).toBe(pool - 1);
    expect(seatOf(state, "Alice").permanents[0]!).toMatchObject({ locked: false, usedThisTurn: true });
    expect(refOf(state)!.voteGrants["L1"]).toEqual({
      seat: "Alice",
      name: "Ferraille",
      any: 3,
      for: 0,
      against: 0,
    });
    expect(ids(engine)).toContain("vote:grant:L1:for");
  });

  it("ANK 20180719-4 (G00014): once each turn means once during each player's turn", () => {
    const t = startPolitical("Anarchist Uprising", (s) => {
      seatOf(s, "Alice").permanents.push(perm("L1", "Ferraille"));
    });
    t.engine.choose("ability:Ferraille:L1:votes");
    expect(seatOf(t.state, "Alice").permanents[0]!.usedThisTurn).toBe(true);
    expect(ids(t.engine).some((id) => id.startsWith("ability:Ferraille"))).toBe(false);
    // The latch clears when another player's turn begins.
    t.engine.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    expect(seatOf(t.state, "Alice").permanents[0]!.usedThisTurn).toBe(false);
    expect(ids(t.engine).some((id) => id.startsWith("ability:Ferraille"))).toBe(true);
  });

  it("7560.100722: Do not vote if the cost ousts you — self-oust is immediate and that seat's votes are not tallied (LSJ 20081105)", () => {
    // Positive control: at 2 pool the +3 votes are cast and tallied.
    const ok = startPolitical("Anarchist Uprising", (s) => {
      s.seats[0]!.pool = 2;
      s.seats[0]!.permanents.push(perm("L1", "Ferraille"));
    });
    ok.engine.choose("ability:Ferraille:L1:votes");
    ok.engine.choose("vote:grant:L1:against");
    ok.engine.choose("pass"); // Alice done voting
    passToResolved(ok.engine, ok.state);
    expect(ok.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: false,
      votesFor: 0,
      votesAgainst: 3,
    });
    expect(seatOf(ok.state, "Alice").ousted).toBe(false);

    // At 1 pool paying the cost ousts immediately: no further votes, no tally.
    const selfOust = startPolitical("Anarchist Uprising", (s) => {
      s.seats[0]!.pool = 1;
      s.seats[0]!.permanents.push(perm("L1", "Ferraille"));
    });
    selfOust.engine.choose("ability:Ferraille:L1:votes");
    expect(seatOf(selfOust.state, "Alice").ousted).toBe(true);
    expect(seatOf(selfOust.state, "Alice").pool).toBe(0);
    expect(ids(selfOust.engine).some((id) => id.startsWith("vote:grant:L1"))).toBe(false);
    passToResolved(selfOust.engine, selfOust.state);
    expect(selfOust.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: false,
      votesFor: 0,
      votesAgainst: 0,
    });
    expect(
      selfOust.state.eventLog.some((e) => e.type === "VoteCast" && e.seat === "Alice"),
    ).toBe(false);

    // Even votes cast BEFORE the self-oust are not tallied.
    const priorVote = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), { title: "prince", sect: "camarilla" });
      s.seats[0]!.pool = 1;
      s.seats[0]!.permanents.push(perm("L1", "Ferraille"));
    });
    priorVote.engine.choose("vote:V1:for");
    priorVote.engine.choose("ability:Ferraille:L1:votes");
    expect(seatOf(priorVote.state, "Alice").ousted).toBe(true);
    passToResolved(priorVote.engine, priorVote.state);
    expect(priorVote.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: false,
      votesFor: 0,
      votesAgainst: 0,
    });
  });
});

// ===========================================================================
// Dead Pool (102299)
// ===========================================================================

function deadPoolPermanent(counters: number): PermanentInPlay {
  return perm("dp1", "Dead Pool", { counters });
}

/** Unblocked bleed action by Alice's V1; return once the action fully resolved. */
function driveBleedAction(
  setup: (s: GameState) => void,
  opts: { useBleedAbility?: boolean } = {},
): T & { offeredBefore: boolean; offeredAfter: boolean } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { clan: "Lasombra", blood: 2 });
  seatOf(state, "Alice").permanents.push(deadPoolPermanent(1));
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose(choice(engine, "bleed:V1"));
  let offeredBefore = false;
  let offeredAfter = false;
  let used = false;
  for (let i = 0; i < 160; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const ability = dp.options.find((o) => o.id.startsWith("ability:Dead Pool:dp1:bleed"));
    if (ability) {
      if (dp.window === "action.afterResolution") offeredAfter = true;
      else offeredBefore = true;
      if (opts.useBleedAbility && !used) {
        engine.choose(ability.id);
        used = true;
        continue;
      }
    }
    if (dp.window === "action.afterResolution") {
      offeredAfter = availableAfterResolution(engine);
      break;
    }
    const pass =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pass) break;
    engine.choose(pass.id);
  }
  return { state, engine, offeredBefore, offeredAfter };
}

function availableAfterResolution(engine: VtesEngine): boolean {
  const dp = engine.decision();
  return dp?.window === "action.afterResolution"
    ? dp.options.some((o) => o.id.startsWith("ability:Dead Pool:dp1:bleed"))
    : false;
}

describe("Dead Pool (102299)", () => {
  it("printed: unique Lasombra master, costs 0 pool and requires a ready Lasombra", () => {
    expect(testRegistry["Dead Pool"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 0,
    });
    const none = masterGame(["Dead Pool"]);
    expect(ids(none.engine).some((id) => id.startsWith("play:Dead Pool"))).toBe(false);

    const wrong = masterGame(["Dead Pool"], (s) => {
      find(s, "V1").clan = "Brujah";
    });
    expect(ids(wrong.engine).some((id) => id.startsWith("play:Dead Pool"))).toBe(false);

    const torpid = masterGame(["Dead Pool"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Lasombra", inTorpor: true });
    });
    expect(ids(torpid.engine).some((id) => id.startsWith("play:Dead Pool"))).toBe(false);

    const locked = masterGame(["Dead Pool"], (s) => {
      Object.assign(find(s, "V1"), { clan: "Lasombra", locked: true });
    });
    expect(ids(locked.engine).some((id) => id.startsWith("play:Dead Pool"))).toBe(true);

    const t = masterGame(["Dead Pool"], (s) => {
      find(s, "V1").clan = "Lasombra";
    });
    const pool = seatOf(t.state, "Alice").pool;
    playMaster(t.engine, t.state, "play:Dead Pool");
    expect(seatOf(t.state, "Alice").pool).toBe(pool);
    expect(seatOf(t.state, "Alice").permanents.some((p) => p.card.name === "Dead Pool")).toBe(true);
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") tf.masterActionsLeft = 1;
    seatOf(t.state, "Alice").hand.push({ id: "m2", name: "Dead Pool" });
    expect(ids(t.engine).some((id) => id.startsWith("play:Dead Pool"))).toBe(false);
  });

  it("printed: adds a counter when a vampire in combat with your Lasombra leaves the ready region (choice), and excludes non-Lasombra/non-vampire", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Lasombra", strength: 5, blood: 5, capacity: 5 });
    Object.assign(find(state, "M"), { blood: 1, capacity: 1 });
    seatOf(state, "Alice").permanents.push(deadPoolPermanent(0));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"],
      ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "pass"],
    ]);
    expect(ids(engine).some((id) => id.startsWith("choice:Dead Pool:dp1:addCounter:yes"))).toBe(true);
    engine.choose("choice:Dead Pool:dp1:addCounter:yes");
    expect(seatOf(state, "Alice").permanents[0]!.counters).toBe(1);

    // Negative: Alice's non-Lasombra in combat with Bob's Lasombra does not trigger.
    const nonLasombra = threeSeatGame();
    Object.assign(find(nonLasombra, "V1"), { clan: "Brujah", strength: 5, blood: 5, capacity: 5 });
    Object.assign(find(nonLasombra, "M"), { clan: "Lasombra", blood: 1, capacity: 1 });
    seatOf(nonLasombra, "Alice").permanents.push(deadPoolPermanent(0));
    const negEngine = new VtesEngine(nonLasombra, testRegistry);
    runTrace(negEngine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"],
      ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "pass"],
    ]);
    expect(ids(negEngine).some((id) => id.startsWith("choice:Dead Pool"))).toBe(false);

    // Negative: the clause names a VAMPIRE; an ally leaving the ready region does not trigger.
    const allyState = threeSeatGame();
    Object.assign(find(allyState, "V1"), { clan: "Lasombra", strength: 5, blood: 5, capacity: 5 });
    Object.assign(find(allyState, "M"), { kind: "ally", blood: 1, capacity: 1, strength: 1 });
    seatOf(allyState, "Alice").permanents.push(deadPoolPermanent(0));
    const allyEngine = new VtesEngine(allyState, testRegistry);
    runTrace(allyEngine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"],
      ["Bob", "strike:hand"],
      ["Alice", "pass"],
      ["Bob", "pass"],
    ]);
    expect(ids(allyEngine).some((id) => id.includes("Dead Pool"))).toBe(false);
  });

  it("printed: a Lasombra you control burns 1 counter for +2 bleed during its bleed action only", () => {
    const t = driveBleedAction(() => {}, { useBleedAbility: true });
    expect(t.offeredBefore).toBe(true);
    expect(seatOf(t.state, "Bob").pool).toBe(7); // base bleed 1 + Dead Pool 2
    expect(seatOf(t.state, "Alice").permanents[0]!.counters).toBe(0);

    // Positive control uses one counter; a non-Lasombra actor never sees the ability.
    const nonLasombra = driveBleedAction((s) => {
      (s.seats[0]!.minions[0] as MinionState).clan = "Brujah";
    });
    expect(nonLasombra.offeredBefore).toBe(false);
    // Zero counters: no ability.
    const zero = driveBleedAction((s) => {
      s.seats[0]!.permanents[0]!.counters = 0;
    });
    expect(zero.offeredBefore).toBe(false);
  });

  it("ANK 20231124 / LSJ 19970718 (G00117): the bleed increase is not offered at Action Resolution or on a non-bleed action", () => {
    const bleed = driveBleedAction(() => {});
    expect(bleed.offeredBefore).toBe(true);
    expect(bleed.offeredAfter).toBe(false);

    // Non-bleed action: hunt with the same Lasombra and Dead Pool.
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Lasombra", blood: 2 });
    seatOf(state, "Alice").permanents.push(deadPoolPermanent(1));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(choice(engine, "hunt:V1"));
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.options.some((o) => o.id.startsWith("ability:Dead Pool"))).toBe(false);
      if (dp.window === "action.afterResolution") {
        expect(dp.options.some((o) => o.id.startsWith("ability:Dead Pool"))).toBe(false);
        break;
      }
      const pass = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
      if (!pass) break;
      engine.choose(pass.id);
    }
  });

  it("printed: during polling of any referendum, a Lasombra you control burns 1 counter for +2 votes", () => {
    function poolGame(setup: (s: GameState) => void = () => {}): T {
      return startPolitical("Anarchist Uprising", (s) => {
        seatOf(s, "Alice").minions.push(makeMinion("L2", "Alice", { clan: "Lasombra", locked: true }));
        seatOf(s, "Alice").permanents.push(deadPoolPermanent(1));
        setup(s);
      });
    }
    const t = poolGame();
    // L2 is locked but ready: the rulebook allows a ready locked vampire to vote.
    expect(ids(t.engine)).not.toContain("ability:Dead Pool:dp1:bleed");
    const l2Opt = "ability:Dead Pool:dp1:votes:L2";
    expect(ids(t.engine)).toContain(l2Opt);
    expect(ids(t.engine).some((id) => id === "ability:Dead Pool:dp1:votes:V1")).toBe(false);
    t.engine.choose(l2Opt);
    expect(seatOf(t.state, "Alice").permanents[0]!.counters).toBe(0);
    expect(refOf(t.state)!.minionVoteGrants).toEqual({
      L2: { any: 2, for: 0, against: 0 },
    });
    expect(t.engine.decision()!.options.find((o) => o.id === "vote:L2:for")).toMatchObject({ count: 2 });
    t.engine.choose("vote:L2:for");
    passToResolved(t.engine, t.state);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 2,
      votesAgainst: 0,
    });

    // Negative: torpid Lasombra is not ready; zero counters offers nothing; other seat never uses Alice's card.
    const torpid = poolGame((s) => {
      s.seats[0]!.minions.find((m) => m.id === "L2")!.inTorpor = true;
    });
    expect(ids(torpid.engine).some((id) => id.startsWith("ability:Dead Pool"))).toBe(false);
    const zero = poolGame((s) => {
      s.seats[0]!.permanents[0]!.counters = 0;
    });
    expect(ids(zero.engine).some((id) => id.startsWith("ability:Dead Pool"))).toBe(false);

    // Any referendum: a blood hunt works too.
    const bh = threeSeatGame();
    Object.assign(find(bh, "W"), { clan: "Lasombra" }); // Bob's Lasombra is not "you control"
    seatOf(bh, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(bh, "Alice").minions.push(makeMinion("L2", "Alice", { clan: "Lasombra" }));
    seatOf(bh, "Alice").permanents.push(deadPoolPermanent(1));
    const bhEngine = new VtesEngine(bh, testRegistry);
    (bhEngine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    expect(ids(bhEngine).some((id) => id === "ability:Dead Pool:dp1:votes:L2")).toBe(true);
    expect(ids(bhEngine).some((id) => id === "ability:Dead Pool:dp1:votes:W")).toBe(false);

    // Outside polling: a turn.minion decision offers no Dead Pool vote ability.
    const out = threeSeatGame();
    seatOf(out, "Alice").minions.push(makeMinion("L2", "Alice", { clan: "Lasombra" }));
    seatOf(out, "Alice").permanents.push(deadPoolPermanent(1));
    expect(ids(new VtesEngine(out, testRegistry)).some((id) => id.startsWith("ability:Dead Pool"))).toBe(false);
  });
});

// ===========================================================================
// Día de los Muertos (100541)
// ===========================================================================

function diaMasterGame(setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: no turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  setup(state);
  state.seats[0]!.hand.push({ id: "dm", name: "Día de los Muertos" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function toMinionPhase(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80; i++) {
    const tf = state.frames[0];
    if (tf?.kind === "turn" && tf.phase === "minion") return;
    const dp = engine.decision();
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
  throw new Error("minion phase not reached");
}

function playPoliticalCard(
  engine: VtesEngine,
  state: GameState,
  cardId: string,
  minionId: string,
): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision when playing political card");
  const opt = dp.options.find(
    (o): o is Extract<LegalOption, { kind: "playCard" }> =>
      o.kind === "playCard" && o.card === cardId && o.minion === minionId,
  );
  if (!opt) {
    throw new Error(
      `no play option for ${cardId} by ${minionId}; options: ${dp.options.map((o) => o.id).join(", ")}`,
    );
  }
  engine.choose(opt.id);
}

function walkToTerms(engine: VtesEngine, state: GameState): DecisionPoint {
  for (let i = 0; i < 240; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("engine ended before terms");
    if (dp.window === "referendum.terms") return dp;
    const pass =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!pass) throw new Error("no option while walking to terms");
    engine.choose(pass.id);
  }
  throw new Error("terms not reached");
}

function finishToMinion(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 240; i++) {
    const dp = engine.decision();
    if (
      dp?.window === "turn.minion" &&
      state.frames.every((f) => f.kind === "turn")
    ) {
      return;
    }
    if (!dp) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0];
    if (!pick) return;
    engine.choose(pick.id);
  }
  throw new Error("did not return to turn.minion");
}

describe("Día de los Muertos (100541)", () => {
  it("printed: Master cost 1, game-wide once per game, and arms a this-turn Sabbat auto-pass", () => {
    const t = diaMasterGame();
    const pool = seatOf(t.state, "Alice").pool;
    playMaster(t.engine, t.state, "play:Día de los Muertos");
    expect(seatOf(t.state, "Alice").pool).toBe(pool - 1);
    expect(seatOf(t.state, "Alice").autoPassReferendum).toEqual({
      sect: "sabbat",
      thisTurnOnly: true,
    });

    // Game-wide uniqueness: Bob cannot play a copy after Alice's was played.
    const tf = t.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Bob";
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    seatOf(t.state, "Bob").hand.push({ id: "dmB", name: "Día de los Muertos" });
    const bobEngine = new VtesEngine(t.state, testRegistry);
    expect(
      bobEngine.decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Día de los Muertos",
      ),
    ).toBe(false);

    // "on this turn": an unused grant does not survive the turn boundary.
    const expiry = diaMasterGame();
    playMaster(expiry.engine, expiry.state, "play:Día de los Muertos");
    expect(seatOf(expiry.state, "Alice").autoPassReferendum).toBeDefined();
    expiry.engine.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    expect(seatOf(expiry.state, "Alice").autoPassReferendum).toBeUndefined();
  });

  it("printed: the FIRST QUALIFYING referendum passes automatically — a non-Sabbat caller does not consume it", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    Object.assign(find(state, "V1"), { sect: "camarilla", title: "prince", blood: 4 });
    seatOf(state, "Alice").minions.push(
      makeMinion("V2", "Alice", { sect: "sabbat", title: "bishop", blood: 4 }),
    );
    seatOf(state, "Alice").hand.push(
      { id: "dm", name: "Día de los Muertos" },
      { id: "kr1", name: "Kine Resources Contested" },
      { id: "kr2", name: "Kine Resources Contested" },
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(choice(engine, "play:Día de los Muertos"));
    finishCardPlays(engine, state);
    toMinionPhase(engine, state);

    // Non-Sabbat V1 calls first: it polls normally and leaves the grant armed.
    playPoliticalCard(engine, state, "kr1", "V1");
    toPolling(engine, state, "terms:Bob=2,Carol=2");
    expect(refOf(state)!.autoPass).not.toBe(true);
    expect(seatOf(state, "Alice").autoPassReferendum).toBeDefined();
    passToResolved(engine, state);
    finishToMinion(engine, state);

    // Sabbat V2 calls later the same turn: terms are chosen, polling is skipped.
    playPoliticalCard(engine, state, "kr2", "V2");
    const terms = walkToTerms(engine, state);
    expect(refOf(state)!.autoPass).toBe(true);
    const resolvedBefore = state.eventLog.filter((e) => e.type === "ReferendumResolved").length;
    engine.choose(terms.options.find((o) => o.kind === "chooseTerms")!.id);
    passUntil(engine, (dp) => state.eventLog.filter((e) => e.type === "ReferendumResolved").length > resolvedBefore);
    const last = state.eventLog.filter((e) => e.type === "ReferendumResolved").at(-1)!;
    expect(last).toMatchObject({ passed: true, votesFor: 0, votesAgainst: 0 });
    expect(seatOf(state, "Alice").autoPassReferendum).toBeUndefined();
    expect(state.eventLog.some((e) => e.type === "VoteCast")).toBe(false);
  });

  it("printed: only the FIRST qualifying referendum auto-passes; a second one polls normally", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    seatOf(state, "Alice").minions.push(
      makeMinion("V2", "Alice", { sect: "sabbat", title: "bishop", blood: 4 }),
      makeMinion("V3", "Alice", { sect: "sabbat", title: "bishop", blood: 4 }),
    );
    seatOf(state, "Alice").hand.push(
      { id: "dm", name: "Día de los Muertos" },
      { id: "kr1", name: "Kine Resources Contested" },
      { id: "kr2", name: "Kine Resources Contested" },
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(choice(engine, "play:Día de los Muertos"));
    finishCardPlays(engine, state);
    toMinionPhase(engine, state);

    playPoliticalCard(engine, state, "kr1", "V2");
    const firstTerms = walkToTerms(engine, state);
    expect(refOf(state)!.autoPass).toBe(true);
    engine.choose(firstTerms.options.find((o) => o.kind === "chooseTerms")!.id);
    passUntil(engine, (dp) => state.eventLog.some((e) => e.type === "ReferendumResolved"));
    finishToMinion(engine, state);

    playPoliticalCard(engine, state, "kr2", "V3");
    const secondTerms = walkToTerms(engine, state);
    expect(refOf(state)!.autoPass).not.toBe(true);
    chooseSecondTerm(engine, secondTerms);
    toPolling(engine, state);
    expect(refOf(state)!.step).toBe("polling");
  });

  it("7421.100541: during the automatically passing referendum no polling effect can be played and margin effects have no effect (LSJ 19980107)", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    Object.assign(find(state, "V1"), {
      sect: "sabbat",
      title: "bishop",
      disciplines: { pre: "basic" },
      blood: 2,
      capacity: 5,
    });
    seatOf(state, "Alice").permanents.push(perm("L1", "Ferraille"));
    seatOf(state, "Alice").hand.push(
      { id: "dm", name: "Día de los Muertos" },
      { id: "kr", name: "Kine Resources Contested" },
      { id: "bo", name: "Bewitching Oration" },
      { id: "vc", name: "Voter Captivation" },
    );
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(choice(engine, "play:Día de los Muertos"));
    finishCardPlays(engine, state);
    toMinionPhase(engine, state);
    playPoliticalCard(engine, state, "kr", "V1");

    let sawPolling = false;
    let sawBewitching = false;
    let sawFerraille = false;
    let afterEffects: DecisionPoint | undefined;
    for (let i = 0; i < 240; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "referendum.polling") sawPolling = true;
      if (dp.options.some((o) => o.id.startsWith("play:Bewitching Oration"))) sawBewitching = true;
      if (dp.options.some((o) => o.id.startsWith("ability:Ferraille"))) sawFerraille = true;
      if (dp.window === "referendum.terms") {
        expect(refOf(state)!.autoPass).toBe(true);
        engine.choose(dp.options.find((o) => o.kind === "chooseTerms")!.id);
        continue;
      }
      if (
        dp.window === "referendum.afterEffects" &&
        dp.options.some((o) => o.id.startsWith("play:Voter Captivation"))
      ) {
        afterEffects = dp;
        break;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0];
      if (!pick) break;
      engine.choose(pick.id);
    }
    expect(sawPolling).toBe(false);
    expect(sawBewitching).toBe(false);
    expect(sawFerraille).toBe(false);
    expect(afterEffects).toBeDefined();
    expect(refOf(state)!.margin).toBe(0);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 0,
      votesAgainst: 0,
    });
    expect(state.eventLog.some((e) => e.type === "VoteCast")).toBe(false);

    // Margin-dependent payout is playable, but margin 0 means it moves nothing.
    engine.choose(choice(engine, "play:Voter Captivation:basic"));
    finishCardPlays(engine, state);
    expect(find(state, "V1").blood).toBe(2);
    finishToMinion(engine, state);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Bewitching Oration")).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "bo")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Voter Captivation")).toBe(true);
  });
});

function chooseSecondTerm(engine: VtesEngine, dp: DecisionPoint): void {
  const opt = dp.options.find((o) => o.kind === "chooseTerms");
  if (!opt) throw new Error("no chooseTerms option");
  engine.choose(opt.id);
}

// ===========================================================================
// Powerbase: Madrid (101437)
// ===========================================================================

describe("Powerbase: Madrid (101437)", () => {
  it("printed: unique location master at cost 1, with counters 0 on entering play", () => {
    expect(testRegistry["Powerbase: Madrid"]).toMatchObject({
      isMasterCard: true,
      isUnique: true,
      poolCost: 1,
    });
    const one = masterGame(["Powerbase: Madrid"], (s) => {
      s.seats[0]!.pool = 1;
    });
    expect(ids(one.engine).some((id) => id.startsWith("play:Powerbase: Madrid"))).toBe(false);
    const two = masterGame(["Powerbase: Madrid"], (s) => {
      s.seats[0]!.pool = 2;
    });
    expect(ids(two.engine).some((id) => id.startsWith("play:Powerbase: Madrid"))).toBe(true);
    playMaster(two.engine, two.state, "play:Powerbase: Madrid");
    expect(seatOf(two.state, "Alice").pool).toBe(1);
    const entry = seatOf(two.state, "Alice").permanents.find(
      (p) => p.card.name === "Powerbase: Madrid",
    );
    expect(entry).toMatchObject({ counters: 0 });
    expect(entry?.tags).toContain("location");
    const tf = two.state.frames[0]!;
    if (tf.kind === "turn") {
      tf.phase = "master";
      tf.masterActionsLeft = 1;
    }
    seatOf(two.state, "Alice").hand.push({ id: "m2", name: "Powerbase: Madrid" });
    expect(ids(two.engine).some((id) => id.startsWith("play:Powerbase: Madrid"))).toBe(false);
  });

  it("printed: during your unlock phase, may add 1 counter while it has 3 or fewer, once per phase", () => {
    function unlockGame(counters: number, seat = "Alice"): T {
      const state = threeSeatGame();
      const tf = state.frames[0]!;
      if (tf.kind === "turn") {
        tf.seat = seat;
        tf.phase = "unlock";
        tf.unlockDone = false;
        tf.unlockAbilitiesDone = false;
      }
      seatOf(state, "Alice").permanents.push(
        loc("pm", "Powerbase: Madrid", { counters }),
      );
      return { state, engine: new VtesEngine(state, testRegistry) };
    }
    const zero = unlockGame(0);
    expect(ids(zero.engine)).toContain("ability:Powerbase: Madrid:pm:add");
    zero.engine.choose("ability:Powerbase: Madrid:pm:add");
    expect(seatOf(zero.state, "Alice").permanents[0]!.counters).toBe(1);
    expect(ids(zero.engine).some((id) => id.startsWith("ability:Powerbase: Madrid:pm:add"))).toBe(false);

    expect(ids(unlockGame(3).engine)).toContain("ability:Powerbase: Madrid:pm:add");
    expect(ids(unlockGame(4).engine)).not.toContain("ability:Powerbase: Madrid:pm:add");

    // Not during the master phase, and not on another Methuselah's turn.
    const master = masterGame(["Powerbase: Madrid"], (s) => {
      seatOf(s, "Alice").permanents.push(loc("pm", "Powerbase: Madrid", { counters: 0 }));
    });
    expect(ids(master.engine).some((id) => id.startsWith("ability:Powerbase: Madrid:pm:add"))).toBe(false);
    const others = unlockGame(0, "Bob");
    expect(
      others.engine.decision()?.options.some((o) => o.id.startsWith("ability:Powerbase: Madrid:pm:add")),
    ).toBe(false);
  });

  it("printed: locks in polling of any referendum to give a titled Sabbat vampire +1 vote per counter", () => {
    const t = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), { title: "bishop", sect: "sabbat" });
      Object.assign(find(s, "W"), { title: "bishop", sect: "sabbat" });
      Object.assign(find(s, "M"), { title: "prince", sect: "camarilla" });
      Object.assign(find(s, "N"), { title: null, sect: "sabbat" });
      seatOf(s, "Alice").minions.push(
        makeMinion("T", "Alice", { title: "bishop", sect: "sabbat", inTorpor: true }),
        makeAlly("AL", "Alice", 2, { title: "bishop", sect: "sabbat" }),
      );
      seatOf(s, "Alice").permanents.push(
        loc("pm", "Powerbase: Madrid", { counters: 2 }),
      );
    });
    const opts = ids(t.engine);
    expect(opts).toContain("ability:Powerbase: Madrid:pm:votes:V1");
    // No "you control": another Methuselah's titled Sabbat is a legal recipient.
    expect(opts).toContain("ability:Powerbase: Madrid:pm:votes:W");
    expect(opts).not.toContain("ability:Powerbase: Madrid:pm:votes:M");
    expect(opts).not.toContain("ability:Powerbase: Madrid:pm:votes:N");
    expect(opts).not.toContain("ability:Powerbase: Madrid:pm:votes:T");
    expect(opts).not.toContain("ability:Powerbase: Madrid:pm:votes:AL");

    t.engine.choose("ability:Powerbase: Madrid:pm:votes:W");
    expect(seatOf(t.state, "Alice").permanents[0]).toMatchObject({ locked: true, counters: 2 });
    expect(refOf(t.state)!.minionVoteGrants).toEqual({
      W: { any: 2, for: 0, against: 0 },
    });
    expect(ids(t.engine).some((id) => id.startsWith("ability:Powerbase: Madrid"))).toBe(false);

    runTrace(t.engine, [["Alice", "pass"]]);
    const bob = t.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.find((o) => o.id === "vote:W:for")).toMatchObject({ count: 3 }); // bishop 1 + 2
    t.engine.choose("vote:W:for");
    passToResolved(t.engine, t.state);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 3,
    });

    // Locked card or zero counters offers nothing.
    const locked = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), { title: "bishop", sect: "sabbat" });
      seatOf(s, "Alice").permanents.push(
        loc("pm", "Powerbase: Madrid", { counters: 2, locked: true }),
      );
    });
    expect(ids(locked.engine).some((id) => id.startsWith("ability:Powerbase: Madrid"))).toBe(false);
    const zero = startPolitical("Anarchist Uprising", (s) => {
      Object.assign(find(s, "V1"), { title: "bishop", sect: "sabbat" });
      seatOf(s, "Alice").permanents.push(
        loc("pm", "Powerbase: Madrid", { counters: 0 }),
      );
    });
    expect(ids(zero.engine).some((id) => id.startsWith("ability:Powerbase: Madrid"))).toBe(false);
  });

  it("printed: any referendum includes a blood hunt; a titled Sabbat recipient must be ready", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "bishop", sect: "sabbat" });
    seatOf(state, "Alice").minions.push(makeMinion("H", "Alice"));
    seatOf(state, "Alice").permanents.push(loc("pm", "Powerbase: Madrid", { counters: 1 }));
    const engine = new VtesEngine(state, testRegistry);
    (engine as unknown as { pushBloodHunt(id: string): void }).pushBloodHunt("H");
    expect(ids(engine)).toContain("ability:Powerbase: Madrid:pm:votes:V1");
  });

  it("printed: vampires controlled by other Methuselahs can burn all counters as a Ⓓ action (card stays); own/ally excluded", () => {
    const state = threeSeatGame();
    seatOf(state, "Bob").permanents.push(loc("pm", "Powerbase: Madrid", { counters: 3 }));
    seatOf(state, "Alice").minions.push(makeAlly("A", "Alice", 2));
    const engine = new VtesEngine(state, testRegistry);
    const opts = ids(engine);
    expect(opts).toContain("act:Powerbase: Madrid:pm:strip:V1");
    expect(opts.some((id) => id.includes(":strip:A"))).toBe(false);
    engine.choose("act:Powerbase: Madrid:pm:strip:V1");
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed).toBe(true);
    passUntil(engine, (dp) => dp.window === "turn.minion" && state.frames.every((f) => f.kind === "turn"));
    const entry = seatOf(state, "Bob").permanents[0]!;
    expect(entry.card.name).toBe("Powerbase: Madrid");
    expect(entry.counters).toBe(0);

    // Own vampire is excluded; positive control is the fixture above.
    const own = threeSeatGame();
    seatOf(own, "Alice").permanents.push(loc("pm", "Powerbase: Madrid", { counters: 3 }));
    expect(
      ids(new VtesEngine(own, testRegistry)).some((id) => id.includes("Powerbase: Madrid:pm:strip:")),
    ).toBe(false);
  });
});

// ===========================================================================
// Cardinal Benediction (100294)
// ===========================================================================

function cardinalSetup(setup: (s: GameState) => void): T {
  const state = threeSeatGame();
  setup(state);
  seatOf(state, "Alice").hand.push({ id: "cb", name: "Cardinal Benediction" });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function cardinalToTerms(setup: (s: GameState) => void): { t: T; terms: DecisionPoint } {
  const t = cardinalSetup(setup);
  const play = t.engine.decision()!.options.find(
    (o) => o.kind === "playCard" && o.name === "Cardinal Benediction" && o.card === "cb",
  );
  expect(play).toBeDefined();
  t.engine.choose(play!.id);
  const terms = walkToTerms(t.engine, t.state);
  return { t, terms };
}

function cardinalTargets(setup: (s: GameState) => void): string[] {
  const { terms } = cardinalToTerms(setup);
  return terms.options
    .filter((o) => o.kind === "chooseTerms")
    .map((o) => o.params["target"] ?? "");
}

function playCardinalToPolling(
  setup: (s: GameState) => void,
  term: string,
): T {
  const t = cardinalSetup(setup);
  const play = t.engine.decision()!.options.find(
    (o) => o.kind === "playCard" && o.name === "Cardinal Benediction" && o.card === "cb",
  );
  expect(play).toBeDefined();
  t.engine.choose(play!.id);
  toPolling(t.engine, t.state, term);
  return t;
}

describe("Cardinal Benediction (100294)", () => {
  it("printed: requires a Sabbat vampire to call the political action", () => {
    const sabbat = cardinalSetup((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 7 });
    });
    expect(ids(sabbat.engine).some((id) => id.startsWith("play:Cardinal Benediction"))).toBe(true);

    const camarilla = cardinalSetup((s) => {
      Object.assign(find(s, "V1"), { sect: "camarilla", capacity: 7 });
    });
    expect(ids(camarilla.engine).some((id) => id.startsWith("play:Cardinal Benediction"))).toBe(false);

    const allyOnly = cardinalSetup((s) => {
      s.seats[0]!.minions = [makeAlly("A", "Alice", 2, { sect: "sabbat" })];
    });
    expect(ids(allyOnly.engine).some((id) => id.startsWith("play:Cardinal Benediction"))).toBe(false);
  });

  it("printed: terms choose a Sabbat vampire of capacity 7 or more — torpid vampires are legal targets", () => {
    const targets = cardinalTargets((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 7 });
      Object.assign(find(s, "M"), { sect: "sabbat", capacity: 6 });
      Object.assign(find(s, "N"), { sect: "sabbat", capacity: 7, inTorpor: true });
      Object.assign(find(s, "W"), { sect: "camarilla", capacity: 8 });
    });
    expect(targets.sort()).toEqual(["N", "V1"]);
  });

  it("LSJ 20100129 / ANK 20191228 (G00158): cannot be played when the conditions for the terms cannot be met", () => {
    const noTarget = cardinalSetup((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 6 });
    });
    expect(ids(noTarget.engine).some((id) => id.startsWith("play:Cardinal Benediction"))).toBe(false);
    const hasTarget = cardinalSetup((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 7 });
    });
    expect(ids(hasTarget.engine).some((id) => id.startsWith("play:Cardinal Benediction"))).toBe(true);
  });

  it("printed: a successful referendum puts the card on the chosen vampire and grants the cardinal title; a failed one burns it", () => {
    const pass = playCardinalToPolling((s) => {
      Object.assign(find(s, "V1"), {
        sect: "sabbat",
        capacity: 7,
        title: "archbishop",
      });
    }, "terms:V1");
    pass.engine.choose("vote:V1:for");
    passToResolved(pass.engine, pass.state);
    expect(pass.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 2,
    });
    expect(find(pass.state, "V1").title).toBe("cardinal");
    expect(
      find(pass.state, "V1").attached.some(
        (p) => p.card.name === "Cardinal Benediction" && p.tags.includes("title"),
      ),
    ).toBe(true);

    const fail = playCardinalToPolling((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 7 });
    }, "terms:V1");
    passToResolved(fail.engine, fail.state);
    expect(fail.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: false,
    });
    expect(find(fail.state, "V1").title).toBeNull();
    expect(find(fail.state, "V1").attached.some((p) => p.card.name === "Cardinal Benediction")).toBe(false);
    expect(
      fail.state.eventLog.some((e) => e.type === "CardBurned" && e.name === "Cardinal Benediction"),
    ).toBe(true);
  });

  it("printed: the title still lands on the chosen vampire that entered torpor during the referendum", () => {
    const t = playCardinalToPolling((s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", capacity: 7 });
      s.seats[0]!.minions.push(
        makeMinion("V2", "Alice", { sect: "sabbat", title: "bishop", blood: 4 }),
      );
    }, "terms:V1");
    find(t.state, "V1").inTorpor = true;
    t.engine.choose("vote:V2:for");
    passToResolved(t.engine, t.state);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 1,
    });
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "V1").title).toBe("cardinal");
    expect(
      find(t.state, "V1").attached.some((p) => p.card.name === "Cardinal Benediction"),
    ).toBe(true);
  });

  it("printed: during this referendum, non-Sabbat vampires cannot cast votes or ballots", () => {
    const t = playCardinalToPolling((s) => {
      Object.assign(find(s, "V1"), {
        sect: "sabbat",
        capacity: 7,
        title: "archbishop",
      });
      Object.assign(find(s, "W"), { title: "prince", sect: "camarilla" });
      Object.assign(find(s, "M"), { title: "baron", sect: "anarch" });
      Object.assign(find(s, "N"), { title: "bishop", sect: "independent" });
    }, "terms:V1");
    expect(t.engine.decision()!.options.find((o) => o.id === "vote:V1:for")).toMatchObject({
      count: 2,
    });
    t.engine.choose("vote:V1:for");
    runTrace(t.engine, [["Alice", "pass"]]);
    const bob = t.engine.decision()!;
    expect(bob.seat).toBe("Bob");
    expect(bob.options.some((o) => o.id.startsWith("vote:W"))).toBe(false);
    expect(bob.options.some((o) => o.id.startsWith("vote:M"))).toBe(false);
    runTrace(t.engine, [["Bob", "pass"]]);
    const carol = t.engine.decision()!;
    expect(carol.seat).toBe("Carol");
    expect(carol.options.some((o) => o.id.startsWith("vote:N"))).toBe(false);
    runTrace(t.engine, [["Carol", "pass"]]);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: true,
      votesFor: 2,
      votesAgainst: 0,
    });
  });
});
