import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()!.options.map((o) => o.id);
}

function passive(engine: VtesEngine): void {
  const dp = engine.decision()!;
  engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
}

function unopposedBleed(
  hand: Array<{ id: string; name: string }>,
  v1: Partial<MinionState> = {},
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, ...v1 });
  state.seats[0]!.hand.push(...hand);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}

function playAndReturn(engine: VtesEngine, prefix: string, window: string): void {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  if (!option) throw new Error(`no option ${prefix} in ${ids(engine).join(", ")}`);
  engine.choose(option);
  for (let i = 0; i < 30; i++) {
    const dp = engine.decision()!;
    if (dp.window === window && dp.seat === "Alice") return;
    passive(engine);
  }
  throw new Error(`did not return to ${window}`);
}

function playAndFinishWindow(engine: VtesEngine, prefix: string, kind: "action" | "referendum"): void {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  if (!option) throw new Error(`no option ${prefix}`);
  engine.choose(option);
  for (let i = 0; i < 50 && engine.state.frames.some((f) => f.kind === kind || f.kind === "cardPlay"); i++) {
    passive(engine);
  }
  expect(engine.state.frames.some((f) => f.kind === kind || f.kind === "cardPlay")).toBe(false);
}

function blockedAftermath(
  hand: Array<{ id: string; name: string }>,
  disciplines: Record<string, "basic" | "superior">,
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8, disciplines });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  state.seats[0]!.hand.push(...hand);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  for (let i = 0; i < 100 && engine.decision()?.window !== "action.afterResolution"; i++) passive(engine);
  expect(engine.decision()?.window).toBe("action.afterResolution");
  return { state, engine };
}

function politicalAftermath(
  hand: Array<{ id: string; name: string }>,
  v1: Partial<MinionState> = {},
  options: { autoPass?: boolean; callerPool?: number; terms?: string } = {},
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title: "prince", blood: 4, capacity: 8, ...v1 });
  if (options.callerPool !== undefined) state.seats[0]!.pool = options.callerPool;
  state.seats[0]!.hand.push({ id: "kr", name: "Kine Resources Contested" }, ...hand);
  const engine = new VtesEngine(state, testRegistry);
  const call = ids(engine).find((id) => id.startsWith("play:Kine Resources Contested"));
  if (!call) throw new Error("no political action");
  runTrace(engine, [
    ["Alice", call],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  for (let i = 0; i < 10; i++) {
    const dp = engine.decision()!;
    if (dp.window === "referendum.terms") {
      if (options.autoPass) {
        const rf = state.frames.find((f) => f.kind === "referendum");
        if (rf?.kind !== "referendum") throw new Error("no referendum");
        rf.autoPass = true;
      }
      const term = options.terms
        ? dp.options.find((o) => o.id === options.terms)
        : dp.options[0];
      if (!term) throw new Error(`no terms ${options.terms}; got ${ids(engine).join(", ")}`);
      engine.choose(term.id);
      continue;
    }
    if (dp.window === "referendum.polling" || options.autoPass) break;
    passive(engine);
  }
  if (!options.autoPass) {
    for (let i = 0; i < 8 && engine.decision()?.window !== "referendum.polling"; i++) passive(engine);
    expect(engine.decision()?.window).toBe("referendum.polling");
    runTrace(engine, [["Alice", "vote:V1:for"]]);
    for (let i = 0; i < 12 && engine.decision()?.window === "referendum.polling"; i++) passive(engine);
  }
  return { state, engine };
}

describe("played-after-resolution group rulings", () => {
  for (const ruling of ["PIB 20150915", "LSJ 19981028", "ANK 20190425"]) {
    it(`${ruling}: Freak Drive, Shadow Cast and Shadow Cloak can answer one another in either order`, () => {
      const hand = [
        { id: "fd", name: "Freak Drive" },
        { id: "sc", name: "Shadow Cast" },
        { id: "sk", name: "Shadow Cloak" },
      ];
      const disciplines = { for: "basic", obl: "superior" } as const;
      const first = unopposedBleed(hand.map((c) => ({ ...c })), { disciplines });
      playAndReturn(first.engine, "play:Shadow Cast:superior", "action.afterResolution");
      expect(ids(first.engine).some((id) => id.startsWith("play:Freak Drive:basic"))).toBe(true);
      expect(ids(first.engine).some((id) => id.startsWith("play:Shadow Cloak:superior"))).toBe(true);
      playAndReturn(first.engine, "play:Freak Drive:basic", "action.afterResolution");
      expect(ids(first.engine).some((id) => id.startsWith("play:Shadow Cloak:superior"))).toBe(true);

      const second = unopposedBleed(hand.map((c) => ({ ...c })), { disciplines });
      playAndReturn(second.engine, "play:Freak Drive:basic", "action.afterResolution");
      playAndReturn(second.engine, "play:Shadow Cloak:superior", "action.afterResolution");
      expect(ids(second.engine).some((id) => id.startsWith("play:Shadow Cast:superior"))).toBe(true);
    });

    it(`${ruling}: Voter Captivation and Amici Noctis can answer a passed referendum in either order`, () => {
      const hand = [
        { id: "vc", name: "Voter Captivation" },
        { id: "an", name: "Amici Noctis" },
      ];
      const v1 = { clan: "Lasombra", disciplines: { pre: "basic" } } as const;
      const first = politicalAftermath(hand.map((c) => ({ ...c })), v1);
      expect(first.engine.decision()?.window).toBe("referendum.afterEffects");
      playAndReturn(first.engine, "play:Voter Captivation:basic", "referendum.afterEffects");
      expect(ids(first.engine).some((id) => id.startsWith("play:Amici Noctis"))).toBe(true);

      const second = politicalAftermath(hand.map((c) => ({ ...c })), v1);
      const fullDistribution = ids(second.engine).find((id) =>
        id.startsWith("play:Amici Noctis") && id.endsWith(":2:an"));
      expect(fullDistribution).toBeDefined();
      playAndReturn(second.engine, fullDistribution!, "referendum.afterEffects");
      expect(ids(second.engine).some((id) => id.startsWith("play:Voter Captivation:basic"))).toBe(true);
    });
  }
});

describe("Freak Drive (100788)", () => {
  it("RTR 20180719: superior allows a failed BLOCKED action, never an unblocked failure", () => {
    const blocked = blockedAftermath([{ id: "fd", name: "Freak Drive" }], { for: "superior" });
    expect(ids(blocked.engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(true);
    expect(ids(blocked.engine).some((id) => id.startsWith("play:Freak Drive:basic"))).toBe(false);
    playAndFinishWindow(blocked.engine, "play:Freak Drive:superior", "action");
    expect(find(blocked.state, "V1").locked).toBe(false);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { for: "superior" } });
    Object.assign(find(state, "W"), { disciplines: { val: "basic" }, blood: 3 });
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    state.seats[1]!.hand.push({ id: "hh", name: "Hide the Heart" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    let hide: string | undefined;
    for (let i = 0; i < 12 && !hide; i++) {
      hide = ids(engine).find((id) => id.startsWith("play:Hide the Heart"));
      if (!hide) passive(engine);
    }
    expect(hide).toBeDefined();
    engine.choose(hide!);
    for (let i = 0; i < 20 && !ids(engine).some((id) => id.endsWith(":burnOrFail:fail")); i++) passive(engine);
    const fail = ids(engine).find((id) => id.endsWith(":burnOrFail:fail"));
    expect(fail).toBeDefined();
    engine.choose(fail!);
    let offered = false;
    for (let i = 0; i < 50 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      if (ids(engine).some((id) => id.startsWith("play:Freak Drive"))) offered = true;
      passive(engine);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && !e.success)).toBe(true);
    expect(offered).toBe(false);
  });

  it("RTR 20180719: an action ended by Change of Target offers neither Freak Drive mode", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { for: "superior" } });
    state.seats[0]!.hand.push(
      { id: "ct", name: "Change of Target" },
      { id: "fd", name: "Freak Drive" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const change = ids(engine).find((id) => id.startsWith("play:Change of Target"));
    expect(change).toBeDefined();
    engine.choose(change!);
    let offered = false;
    for (let i = 0; i < 50 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      if (ids(engine).some((id) => id.startsWith("play:Freak Drive"))) offered = true;
      passive(engine);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && !e.success)).toBe(true);
    expect(offered).toBe(false);
  });

  it("ANK 20220218: basic accepts an unblocked fizzle, superior does not", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), {
      sect: "anarch",
      disciplines: { cel: "basic", for: "superior" },
      blood: 8,
    });
    find(state, "W").locked = true;
    state.seats[0]!.hand.push(
      { id: "mm", name: "Make the Misere" },
      { id: "fd", name: "Freak Drive" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Make the Misere:basic:V1:W:mm"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    find(state, "W").locked = false;
    for (let i = 0; i < 60 && engine.decision()?.window !== "action.afterResolution"; i++) passive(engine);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Freak Drive:basic"))).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(false);
    playAndFinishWindow(engine, "play:Freak Drive:basic", "action");
    expect(find(state, "V1").locked).toBe(false);
  });
});

describe("Shadow Cast and Shadow Cloak printed modes", () => {
  for (const name of ["Shadow Cast", "Shadow Cloak"]) {
    it(`${name}: basic adds exactly one stealth and superior is not an ordinary modifier`, () => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 3, disciplines: { obl: "superior" } });
      state.seats[0]!.hand.push({ id: "s", name });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
      ]);
      expect(ids(engine).some((id) => id.startsWith(`play:${name}:basic`))).toBe(true);
      expect(ids(engine).some((id) => id.startsWith(`play:${name}:superior`))).toBe(false);
      engine.choose(ids(engine).find((id) => id.startsWith(`play:${name}:basic`))!);
      for (let i = 0; i < 30 && !state.eventLog.some((e) => e.type === "BlockFailed"); i++) passive(engine);
      expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1 && e.source === name)).toBe(true);
      expect(state.eventLog.some((e) => e.type === "BlockFailed")).toBe(true);
    });

    it(`${name}: superior is absent after a blocked action`, () => {
      const game = blockedAftermath(
        [{ id: "s", name }, { id: "fd", name: "Freak Drive" }],
        { obl: "superior", for: "superior" },
      );
      expect(ids(game.engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(true);
      expect(ids(game.engine).some((id) => id.startsWith(`play:${name}:superior`))).toBe(false);
    });
  }
});

describe("post-referendum payout rulings", () => {
  for (const name of ["Voter Captivation", "Amici Noctis"]) {
    it(`RTR 19951110: ${name} cannot prevent the referendum effect from ousting its caller`, () => {
      const v1: Partial<MinionState> = name === "Voter Captivation"
        ? { disciplines: { pre: "basic" } }
        : { clan: "Lasombra" };
      const game = politicalAftermath(
        [{ id: "payout", name }],
        v1,
        { callerPool: 3, terms: "terms:Alice=3,Bob=1" },
      );
      expect(game.state.seats[0]!.ousted).toBe(true);
      expect(game.state.eventLog.some((e) => e.type === "CardPlayed" && e.name === name)).toBe(false);
      expect(game.state.referendumAfterEffects).toBeUndefined();
      expect(game.engine.decision()?.window).not.toBe("referendum.afterEffects");
    });

    for (const ruling of ["LSJ 19980107", "PIB 20150105"]) {
      it(`${ruling}: ${name} is playable after an automatic pass with margin zero`, () => {
        const v1: Partial<MinionState> = name === "Voter Captivation"
          ? { disciplines: { pre: "basic" } }
          : { clan: "Lasombra" };
        const game = politicalAftermath([{ id: "payout", name }], v1, { autoPass: true });
        expect(game.engine.decision()?.window).toBe("referendum.afterEffects");
        const rf = game.state.frames.find((f) => f.kind === "referendum");
        expect(rf?.kind === "referendum" ? rf.margin : undefined).toBe(0);
        const options = ids(game.engine).filter((id) => id.startsWith(`play:${name}`));
        expect(options).toHaveLength(1);
        const blood = find(game.state, "V1").blood;
        const pool = game.state.seats[0]!.pool;
        playAndFinishWindow(game.engine, options[0]!, "referendum");
        expect(find(game.state, "V1").blood).toBe(blood);
        expect(game.state.seats[0]!.pool).toBe(pool);
      });
    }
  }
});

describe("remaining printed-mode negative space", () => {
  it("Shadow Cloak superior also attaches after a successful UNDIRECTED action", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { obl: "superior" } });
    state.seats[0]!.hand.push({ id: "sk", name: "Shadow Cloak" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(engine.decision()?.window).toBe("action.afterResolution");
    playAndFinishWindow(engine, "play:Shadow Cloak:superior", "action");
    expect(find(state, "V1").attached.some((p) => p.card.id === "sk")).toBe(true);
  });

  it("Shadow Cloak basic requires Oblivion", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "sk", name: "Shadow Cloak" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(ids(engine).some((id) => id.startsWith("play:Shadow Cloak"))).toBe(false);
  });

  it("Voter Captivation requires Presence", () => {
    const game = politicalAftermath([{ id: "vc", name: "Voter Captivation" }]);
    expect(game.engine.decision()?.window).not.toBe("referendum.afterEffects");
    expect(game.state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Voter Captivation")).toBe(false);
  });

  it("Voter Captivation superior moves at most two blood to pool above a two-vote margin", () => {
    const game = politicalAftermath(
      [{ id: "vc", name: "Voter Captivation" }],
      { title: "innerCircle", blood: 2, disciplines: { pre: "superior" } },
    );
    const options = ids(game.engine).filter((id) => id.startsWith("play:Voter Captivation:superior"));
    expect(options).toHaveLength(3);
    const blood = find(game.state, "V1").blood;
    const pool = game.state.seats[0]!.pool;
    playAndFinishWindow(game.engine, options[2]!, "referendum");
    expect(find(game.state, "V1").blood).toBe(blood + 2);
    expect(game.state.seats[0]!.pool).toBe(pool + 2);
  });
});
