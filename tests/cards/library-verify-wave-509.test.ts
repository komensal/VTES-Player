/**
 * Groundfighting (3.861, 100861):
 * "Requires a ready anarch. Do not replace until after combat. Maneuver or
 *  press or burn 1 blood to cancel a combat card played by the opposing
 *  minion that would restrict this anarch's choice of strikes this round as
 *  it is played."
 * Shape Mastery (3.1754, 101754):
 * "[pro][COMBAT] Cancel a combat card requiring Obtenebration [obt], Protean
 *  [pro] or Vicissitude [vic] as it is played, and its cost is not paid. The
 *  opposing minion cannot play that card again this action. [PRO][REACTION]
 *  As above, but cancel an action modifier card requiring any of those
 *  Disciplines."
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions.find((m) => m.id === "V1")!;
const w = (s: GameState) => s.seats[1]!.minions.find((m) => m.id === "W")!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const offered = (e: VtesEngine, name: string) => ids(e).filter((x) => x.startsWith(`play:${name}:`));

/** Walk, passing / closing range / hand-striking, until `stop` holds. */
function walk(e: VtesEngine, stop: () => boolean, max = 40): void {
  for (let i = 0; i < max && !stop(); i++) {
    const dp = e.decision();
    if (!dp) return;
    const o =
      dp.options.find((x) => x.id === "pass") ??
      dp.options.find((x) => x.id.startsWith("range:") || x.id === "strike:hand") ??
      dp.options[0]!;
    runTrace(e, [[dp.seat, o.id]]);
  }
}

interface Table {
  alice: string[];
  bob: string[];
  aliceDisc?: Record<string, string>;
  bobDisc?: Record<string, string>;
  anarch?: boolean;
  armed?: boolean;
}

/** Alice's V1 bleeds, Bob's W blocks. */
function combat(o: Table) {
  const state = threeSeatGame();
  state.seats[0]!.hand = o.alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = o.bob.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(v1(state), {
    blood: 5,
    capacity: 8,
    disciplines: o.aliceDisc ?? {},
    ...(o.anarch === false ? {} : { sect: "anarch" }),
  });
  Object.assign(w(state), { blood: 6, capacity: 8, disciplines: o.bobDisc ?? {} });
  if (o.armed) {
    const h = testRegistry["Desert Eagle"]!;
    v1(state).attached.push({
      card: { id: "gun", name: "Desert Eagle" },
      locked: false,
      usedThisPhase: false,
      statics: h.permanentStatics ?? {},
      tags: h.permanentTags ?? [],
    });
  }
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  walk(engine, () => ids(engine).includes("block:W"));
  runTrace(engine, [["Bob", "block:W"]]);
  return { state, engine };
}

/** Bob plays `name` (matching `pick`); returns once Alice may answer it. */
function bobPlays(t: ReturnType<typeof combat>, name: string, pick: (id: string) => boolean = () => true) {
  walk(t.engine, () => offered(t.engine, name).some(pick));
  const id = offered(t.engine, name).find(pick);
  expect(id, `${name} was never offered`).toBeDefined();
  runTrace(t.engine, [[t.engine.decision()!.seat, id!]]);
  if (t.engine.decision()?.seat === "Bob") runTrace(t.engine, [["Bob", "pass"]]);
  expect(t.engine.decision()?.seat).toBe("Alice");
}

const gf = (t: ReturnType<typeof combat>) => offered(t.engine, "Groundfighting");
const cancel = (t: ReturnType<typeof combat>) => gf(t).find((x) => x.includes("cancel") || x.includes(":basic:"));
/** Pass until no card is waiting in an as-played window. */
function resolve(e: VtesEngine, state: GameState) {
  walk(e, () => !state.frames.some((f) => f.kind === "cardPlay"), 8);
}
const bar = (name: string, mode: "basic" | "superior") =>
  testRegistry[name]!.restrictsStrikeChoice?.(mode) ?? null;

describe("Groundfighting (100861)", () => {
  const frenzy = (o: Partial<Table> = {}) => {
    const t = combat({ alice: ["Groundfighting"], bob: ["Terror Frenzy"], bobDisc: { ani: "basic" }, armed: true, ...o });
    bobPlays(t, "Terror Frenzy");
    return t;
  };

  it("LSJ 20050221: cancels a card preventing the use of equipment only if the target has a weapon", () => {
    expect(gf(frenzy()).length).toBeGreaterThan(0);
    expect(gf(frenzy({ armed: false }))).toEqual([]);
  });

  it("is a maneuver at range and a press at the press step, burning no blood", () => {
    const run = (variant: "range" | "press") => {
      const t = combat({ alice: ["Groundfighting"], bob: [] });
      const cf = () => t.state.frames.find((f) => f.kind === "combat") as { step?: string } | undefined;
      walk(t.engine, () => gf(t).length > 0 && (variant === "range" || cf()?.step === "press"));
      expect(gf(t)).toHaveLength(1);
      expect(cf()?.step).toBe(variant);
      const blood = v1(t.state).blood;
      runTrace(t.engine, [["Alice", gf(t)[0]!]]);
      resolve(t.engine, t.state);
      expect(v1(t.state).blood).toBe(blood);
    };
    run("range");
    run("press");
  });

  it("requires an anarch", () => {
    expect(gf(frenzy({ anarch: false }))).toEqual([]);
  });

  it("burns 1 blood to cancel, the cancelled card's cost stays paid, and it is not replaced until after combat", () => {
    const t = frenzy();
    t.state.seats[0]!.library = [{ id: "lib1", name: "Dodge" }];
    const blood = v1(t.state).blood;
    const id = cancel(t)!;
    expect(id).toBeDefined();
    runTrace(t.engine, [["Alice", id]]);
    resolve(t.engine, t.state);
    expect(v1(t.state).blood).toBe(blood - 1);
    const cf = t.state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind).toBe("combat");
    // Do not replace until after combat: Alice's hand is still short.
    expect(t.state.seats[0]!.hand).toHaveLength(0);
  });

  it("G00058: the cancel is immediate — gone once the card has been passed on", () => {
    const t = frenzy();
    expect(gf(t).some((x) => x === cancel(t))).toBe(true);
    runTrace(t.engine, [["Alice", "pass"]]);
    resolve(t.engine, t.state);
    walk(t.engine, () => gf(t).length > 0, 6);
    // Later windows may offer the maneuver or press, never the cancel.
    expect(gf(t).filter((x) => x.includes("cancel"))).toEqual([]);
  });

  it("G00065: the burned blood is not reduced by a cost reducer", () => {
    const t = combat({ alice: ["Groundfighting"], bob: ["Terror Frenzy"], bobDisc: { ani: "basic" }, armed: true });
    v1(t.state).attached[0]!.statics = {
      ...v1(t.state).attached[0]!.statics,
      playCostMod: { minions: "bearer", amount: -1, pays: "blood" },
    };
    bobPlays(t, "Terror Frenzy");
    const blood = v1(t.state).blood;
    runTrace(t.engine, [["Alice", cancel(t)!]]);
    resolve(t.engine, t.state);
    expect(v1(t.state).blood).toBe(blood - 1);
  });

  it("G00155: the cancelled card's cost is still paid", () => {
    const t = combat({ alice: ["Groundfighting"], bob: ["Thoughts Betrayed"], bobDisc: { dom: "superior" } });
    walk(t.engine, () => offered(t.engine, "Thoughts Betrayed").length > 0);
    const before = w(t.state).blood;
    bobPlays(t, "Thoughts Betrayed", (x) => x.includes(":superior:"));
    runTrace(t.engine, [["Alice", cancel(t)!]]);
    resolve(t.engine, t.state);
    expect(w(t.state).blood).toBe(before - 2);
  });

  it("G00097: cannot be played without the blood to burn", () => {
    const t = combat({ alice: ["Groundfighting"], bob: ["Terror Frenzy"], bobDisc: { ani: "basic" }, armed: true });
    v1(t.state).blood = 0;
    bobPlays(t, "Terror Frenzy");
    expect(gf(t)).toEqual([]);
  });

  it("LSJ 20050224-2: cancels superior Thoughts Betrayed, not the basic extra damage", () => {
    const run = (level: "basic" | "superior") => {
      const t = combat({ alice: ["Groundfighting"], bob: ["Thoughts Betrayed"], bobDisc: { dom: level } });
      bobPlays(t, "Thoughts Betrayed", (x) => x.includes(`:${level}:`));
      return t;
    };
    expect(gf(run("superior")).length).toBeGreaterThan(0);
    expect(gf(run("basic"))).toEqual([]);
  });

  it("LSJ 20050224-2: cancels Shape Mastery when it is cancelling a strike", () => {
    const t = combat({ alice: ["Form of Mist", "Groundfighting"], bob: ["Shape Mastery"], aliceDisc: { pro: "superior" }, bobDisc: { pro: "basic" } });
    walk(t.engine, () => offered(t.engine, "Form of Mist").length > 0);
    runTrace(t.engine, [["Alice", offered(t.engine, "Form of Mist").find((x) => x.includes(":superior:"))!]]);
    if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
    runTrace(t.engine, [["Bob", offered(t.engine, "Shape Mastery")[0]!]]);
    if (t.engine.decision()?.seat === "Bob") runTrace(t.engine, [["Bob", "pass"]]);
    expect(gf(t).length).toBeGreaterThan(0);
  });

  it("LSJ 20050224-2: not offered against Shape Mastery cancelling a card that is no strike", () => {
    const t = combat({ alice: ["Quick Meld", "Groundfighting"], bob: ["Shape Mastery"], aliceDisc: { pro: "basic" }, bobDisc: { pro: "basic" } });
    walk(t.engine, () => offered(t.engine, "Quick Meld").length > 0);
    runTrace(t.engine, [["Alice", offered(t.engine, "Quick Meld")[0]!]]);
    if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
    runTrace(t.engine, [["Bob", offered(t.engine, "Shape Mastery")[0]!]]);
    if (t.engine.decision()?.seat === "Bob") runTrace(t.engine, [["Bob", "pass"]]);
    expect(gf(t)).toEqual([]);
  });

  it("LSJ 20050221: cannot cancel setting the range, maneuvering or strikes that cannot be dodged", () => {
    expect(bar("Immortal Grapple", "basic")).toBe("strikes"); // positive control
    expect(bar("High Ground", "basic")).toBeNull();
    expect(bar("Quick Meld", "basic")).toBeNull();
    expect(bar("Scorpion Sting", "basic")).toBeNull();
    const t = combat({ alice: ["Groundfighting"], bob: ["Scorpion Sting"], bobDisc: { ser: "basic", pro: "basic", ani: "basic" }, armed: true });
    bobPlays(t, "Scorpion Sting");
    expect(gf(t).filter((x) => x.includes("cancel"))).toEqual([]);
  });

  it("LSJ 20050221: cannot cancel a card that prevents additional strikes or removes striking altogether", () => {
    expect(bar("Blight", "superior")).toBeNull();
    expect(bar("Bloodform", "basic")).toBeNull();
    expect(bar("Terror Frenzy", "basic")).toBe("equipment"); // positive control
  });

  it("LSJ 20050221: cannot cancel a card that destroys or steals equipment", () => {
    expect(bar("Shattering Blow", "basic")).toBeNull();
    expect(bar("Fast Hands", "basic")).toBeNull();
    const t = combat({ alice: ["Groundfighting"], bob: ["Shattering Blow"], bobDisc: { pot: "basic" }, armed: true });
    bobPlays(t, "Shattering Blow");
    expect(gf(t)).toEqual([]);
  });

  // LSJ 20050221 (Disciplines): not applicable as a play — no combat card in
  // the pool bars Disciplines (only an action's combat rider does), and the
  // classification reads only hand-strike, strike-card and equipment bars.
});

describe("Shape Mastery (101754)", () => {
  function mist(o: { bobDisc?: Record<string, string>; hand?: string[]; card?: string } = {}) {
    const card = o.card ?? "Form of Mist";
    const t = combat({ alice: o.hand ?? [card, card], bob: ["Shape Mastery"], aliceDisc: { pro: "superior", cel: "basic" }, bobDisc: o.bobDisc ?? { pro: "basic" } });
    walk(t.engine, () => offered(t.engine, card).length > 0);
    const blood = v1(t.state).blood;
    runTrace(t.engine, [["Alice", offered(t.engine, card).at(-1)!]]);
    if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
    return { ...t, blood };
  }

  it("G00058: cancels a Protean combat card as it is played, its cost not paid", () => {
    const t = mist();
    const id = offered(t.engine, "Shape Mastery")[0]!;
    expect(id).toBeDefined();
    runTrace(t.engine, [["Bob", id]]);
    resolve(t.engine, t.state);
    expect(v1(t.state).blood).toBe(t.blood);
    expect(v1(t.state).barredNamesThisAction).toEqual(["Form of Mist"]);
  });

  it("the opposing minion cannot play that card again this action, another card is untouched", () => {
    const t = mist({ hand: ["Form of Mist", "Form of Mist", "Dodge"] , card: "Form of Mist" });
    runTrace(t.engine, [["Bob", offered(t.engine, "Shape Mastery")[0]!]]);
    resolve(t.engine, t.state);
    expect(t.engine.decision()?.seat).toBe("Alice");
    expect(offered(t.engine, "Form of Mist")).toEqual([]);
    expect(offered(t.engine, "Dodge").length).toBeGreaterThan(0);
  });

  it("is not offered against a combat card needing none of Obtenebration, Protean or Vicissitude; nor without [pro]", () => {
    const t = mist({ card: "Side Strike" });
    expect(offered(t.engine, "Shape Mastery")).toEqual([]);
    expect(offered(mist({ bobDisc: {} }).engine, "Shape Mastery")).toEqual([]);
  });

  // G00062: cancel as a reaction must be immediate — offered only in the
  // as-played window, never once the card has resolved.
  it("G00062: [PRO] reaction cancels a modifier requiring Vicissitude immediately; not at basic", () => {
    const run = (level: "basic" | "superior") => {
      const state = threeSeatGame();
      state.seats[0]!.hand = [{ id: "a0", name: "Changeling" }];
      state.seats[1]!.hand = [{ id: "b0", name: "Shape Mastery" }];
      Object.assign(v1(state), { blood: 5, disciplines: { vic: "basic" } });
      Object.assign(w(state), { blood: 6, disciplines: { pro: level } });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      walk(engine, () => offered(engine, "Changeling").length > 0, 6);
      const play = offered(engine, "Changeling")[0]!;
      expect(play).toBeDefined();
      runTrace(engine, [["Alice", play]]);
      if (engine.decision()?.seat === "Alice") runTrace(engine, [["Alice", "pass"]]);
      return engine;
    };
    const sup = run("superior");
    expect(offered(sup, "Shape Mastery").some((x) => x.includes("modifier"))).toBe(true);
    runTrace(sup, [["Bob", "pass"]]);
    walk(sup, () => offered(sup, "Shape Mastery").length > 0, 4);
    expect(offered(sup, "Shape Mastery").filter((x) => x.includes("modifier"))).toEqual([]);
    expect(offered(run("basic"), "Shape Mastery").filter((x) => x.includes("modifier"))).toEqual([]);
  });
});
