/**
 * Wave 493 — Final Loosening (100730), 3.730.
 *
 * "Requires an Anarch.
 *  [aus] Only usable if the acting vampire would gain 1 or more blood.
 *        Instead, the acting vampire and this reacting Anarch each gain 1 blood.
 *  [dem] Only usable during the polling step of a political action. This
 *        vampire gets +4 votes.
 *  [for] Only usable if an ally is acting. The action fails and the ally
 *        takes 1 environmental damage. Lock this Anarch."
 *
 * `npm run rules:lookup` prints no direct ruling; three groups apply:
 * G00086 (multi-discipline cards count as the discipline used, LSJ 20011204-3
 * / PIB 20130704 — not applicable: each mode here is single-discipline),
 * G00156 (fail an action: not while a block is attempted or after one
 * succeeded, ANK 20260316 / LSJ 20041022) and G00157 (a failed action
 * is not blocked and still reaches resolution, ANK 20221205 / RTR 20180719 /
 * LSJ 20070219).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Final Loosening";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function playId(engine: VtesEngine, variant: string): string | undefined {
  return ids(engine).find((i) => i.startsWith(`play:${NAME}:`) && i.includes(`:${variant}:`));
}
function pass(engine: VtesEngine): void {
  engine.choose("pass");
}

/** Bob's W is the reacting Anarch with the three printed disciplines. */
function game(): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 2, capacity: 6, title: "primogen" });
  state.seats[0]!.hand = [{ id: "krc1", name: "Kine Resources Contested" }];
  Object.assign(find(state, "W"), {
    sect: "anarch", blood: 3, capacity: 6,
    disciplines: { aus: "basic", dem: "basic", for: "basic" },
  });
  state.seats[1]!.hand = [{ id: "fl", name: NAME }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Pass until Bob is asked in `action.effects` (the action is announced). */
function toBobReaction(engine: VtesEngine): void {
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision()!;
    if (dp.seat === "Bob" && dp.window === "action.effects") return;
    pass(engine);
  }
  throw new Error("never reached Bob's reaction window");
}
function finish(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision();
    if (!dp) return;
    pass(engine);
  }
}

describe("Final Loosening [aus] — replace the acting vampire's blood gain", () => {
  function hunt(play: boolean, tweak?: (s: GameState) => void): GameState {
    const { state, engine } = game();
    // A +2 hunt value makes the hunt pay 3: replaced by 1, it is visible.
    find(state, "V1").attached = [{
      card: { id: "hb", name: "Hunt Bonus" }, locked: false, usedThisPhase: false,
      statics: { hunt: 2 }, tags: [],
    } as PermanentInPlay];
    tweak?.(state);
    engine.choose("hunt:V1");
    toBobReaction(engine);
    if (play) engine.choose(playId(engine, "aus")!);
    finish(engine, state);
    return state;
  }

  it("control: without the card the hunt pays its full gain and the reactor gains nothing", () => {
    const state = hunt(false);
    expect(find(state, "V1").blood).toBe(5);
    expect(find(state, "W").blood).toBe(3);
  });

  it("instead: the hunter gains 1 (not the hunt's 3) and the reacting Anarch gains 1", () => {
    const state = hunt(true);
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "W").blood).toBe(4);
  });

  it("is offered on a hunt, and not on a bleed (the acting vampire gains nothing)", () => {
    const a = game();
    a.engine.choose("hunt:V1");
    toBobReaction(a.engine);
    expect(playId(a.engine, "aus")).toBeDefined(); // positive control
    const b = game();
    b.engine.choose("bleed:V1");
    toBobReaction(b.engine);
    expect(playId(b.engine, "aus")).toBeUndefined();
  });

  it("is not offered while a block is being attempted (G00156 applies to the replacement too)", () => {
    const { engine } = game();
    engine.choose("hunt:V1");
    toBobReaction(engine);
    expect(playId(engine, "aus")).toBeDefined(); // positive control
    engine.choose(ids(engine).find((i) => i.startsWith("block:W"))!);
    expect(playId(engine, "aus")).toBeUndefined();
  });

  it("is not offered when the hunter is full (it would gain no blood)", () => {
    const { state, engine } = game();
    find(state, "V1").blood = 6;
    engine.choose("hunt:V1");
    toBobReaction(engine);
    expect(playId(engine, "aus")).toBeUndefined();
  });

  it("requires an Anarch: a Camarilla vampire is not offered the card", () => {
    const { state, engine } = game();
    find(state, "W").sect = "camarilla";
    engine.choose("hunt:V1");
    toBobReaction(engine);
    expect(ids(engine).some((i) => i.startsWith(`play:${NAME}`))).toBe(false);
  });
});

describe("Final Loosening [for] — fail an ally's action", () => {
  function allyGame(life = 3): { state: GameState; engine: VtesEngine } {
    const { state, engine } = game();
    state.seats[0]!.minions.push(makeAlly("A1", "Alice", life, { awake: true }));
    return { state, engine };
  }

  it("fails the ally's action, deals it 1 environmental damage and locks the Anarch", () => {
    const { state, engine } = allyGame();
    expect(ids(engine)).toContain("bleed:A1");
    engine.choose("bleed:A1");
    toBobReaction(engine);
    engine.choose(playId(engine, "for")!);
    finish(engine, state);
    expect(find(state, "A1").blood).toBe(2); // 3 life - 1
    expect(find(state, "W").locked).toBe(true);
    expect(state.seats[2]!.pool).toBe(10); // no bleed reached anyone
    expect(state.seats[1]!.pool).toBe(10);
  });

  it("an ally with 1 life burns", () => {
    const { state, engine } = allyGame(1);
    engine.choose("bleed:A1");
    toBobReaction(engine);
    engine.choose(playId(engine, "for")!);
    finish(engine, state);
    expect(state.seats[0]!.minions.some((m) => m.id === "A1")).toBe(false);
  });

  it("is not offered when a vampire (not an ally) is acting", () => {
    const { engine } = allyGame();
    engine.choose("bleed:V1");
    toBobReaction(engine);
    expect(playId(engine, "for")).toBeUndefined();
  });

  it("G00156: not offered while a block is being attempted", () => {
    const { engine } = allyGame();
    engine.choose("bleed:A1");
    toBobReaction(engine);
    expect(playId(engine, "for")).toBeDefined(); // positive control
    const block = ids(engine).find((i) => i.startsWith("block:W"))!;
    engine.choose(block);
    expect(playId(engine, "for")).toBeUndefined();
  });

  it("is not offered to a locked Anarch (it could not pay the lock)", () => {
    const { state, engine } = allyGame();
    find(state, "W").locked = true;
    engine.choose("bleed:A1");
    toBobReaction(engine);
    expect(ids(engine).some((i) => i.startsWith(`play:${NAME}`))).toBe(false);
  });
});

describe("Final Loosening [dem] — +4 votes in a political action's polling step", () => {
  function toPolling(state: GameState, engine: VtesEngine): void {
    engine.choose(ids(engine).find((i) => i.startsWith("play:Kine"))!);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      if (dp.window === "referendum.terms") engine.choose("terms:Bob=2,Carol=2");
      else if (dp.window === "referendum.polling") return;
      else pass(engine);
    }
    throw new Error(`no polling step; frames: ${state.frames.map((f) => f.kind).join(",")}`);
  }
  function nextBobPolling(engine: VtesEngine): void {
    for (let i = 0; i < 6; i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Bob" && dp.window === "referendum.polling") return;
      pass(engine);
    }
    throw new Error("Bob never polled");
  }

  it("is offered to the reacting Anarch during the polling step and adds 4 votes", () => {
    const { state, engine } = game();
    toPolling(state, engine);
    nextBobPolling(engine);
    const dem = playId(engine, "dem");
    expect(dem).toBeDefined();
    engine.choose(dem!);
    // Bob casts the granted votes for; everyone else passes.
    for (let i = 0; i < 12 && !state.eventLog.some((e) => e.type === "ReferendumResolved"); i++) {
      const dp = engine.decision()!;
      const forVote = dp.seat === "Bob"
        ? dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for"))
        : undefined;
      engine.choose(forVote ? forVote.id : "pass");
    }
    const resolved = state.eventLog.find((e) => e.type === "ReferendumResolved")!;
    expect(resolved).toMatchObject({ votesFor: 4 }); // W has no votes of its own
  });

  it("control: without the card Bob's untitled vampire casts no votes", () => {
    const { state, engine } = game();
    toPolling(state, engine);
    nextBobPolling(engine);
    for (let i = 0; i < 12 && !state.eventLog.some((e) => e.type === "ReferendumResolved"); i++) pass(engine);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ votesFor: 0 });
  });

  it("is not offered to a non-Anarch", () => {
    const { state, engine } = game();
    find(state, "W").sect = "camarilla";
    toPolling(state, engine);
    nextBobPolling(engine);
    expect(ids(engine).some((i) => i.startsWith(`play:${NAME}`))).toBe(false);
  });

  it("is not offered during a blood hunt (not a political action)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "anarch", capacity: 6, blood: 4 });
    Object.assign(find(state, "W"), { inTorpor: true, blood: 1, capacity: 3 });
    Object.assign(find(state, "N"), { title: "prince", sect: "anarch", disciplines: { dem: "basic" } });
    state.seats[0]!.hand = [];
    state.seats[2]!.hand = [{ id: "fl", name: NAME }];
    const engine = new VtesEngine(state, testRegistry);
    let sawPolling = false;
    let offered = false;
    for (let i = 0; i < 80 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.window === "referendum.polling") {
        sawPolling = true;
        if (dp.options.some((o) => o.id.startsWith(`play:${NAME}`))) offered = true;
      }
      const pick = dp.options.find((o) => o.id.startsWith("diablerize:")) ??
        dp.options.find((o) => o.id === "vote:caller:for" || o.id.startsWith("vote:") && o.id.endsWith(":for")) ??
        dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(sawPolling).toBe(true);
    expect(offered).toBe(false);
  });
});
