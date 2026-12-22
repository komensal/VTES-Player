/**
 * Wave 368 — Abjure (100007) and Belonging Grants Protection (100150)
 * break-checks (batch v0.15.76).
 *
 * LSJ 20081016: Abjure "Can be used by an incapacitated Imbued."
 * Belonging Grants Protection has no ruling in the snapshot: its conditions
 * come from the printed text only.
 *
 * Break-check notes: Abjure imbued/locked/window/conviction-move/conviction-tag
 * and Belonging amount/younger/title/sect all fail a test when removed.
 * Belonging requiresReady and excludeActor are REDUNDANT to other gates (a
 * torpid minion cannot act at all; the unlock enumerator only offers LOCKED
 * Laibon and the acting V1 is unlocked when offered), so no test can pin them.
 * Abjure's spec still says cardType combat but the bespoke handler overrides
 * it (there is no "power" spec type); the handler is what runs.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const mortalEntry = (id: string) => ({
  card: { id, name: "Mortal" }, locked: false, usedThisPhase: false, statics: {}, tags: ["mortal"],
});

function addImbued(state: GameState, controller: "Alice" | "Bob" | "Carol", id = "imbued"): MinionState {
  const m = makeAlly(id, controller, 4, { capacity: 4, disciplines: { red: "basic" }, imbued: true });
  m.attached.push(mortalEntry(id));
  state.seats.find((seat) => seat.id === controller)!.minions.push(m);
  m.attached.push({
    card: { id: "abjure", name: "Abjure" }, locked: false, usedThisPhase: false,
    statics: testRegistry["Abjure"]!.permanentStatics!, tags: testRegistry["Abjure"]!.permanentTags!,
  });
  return m;
}

/** Alice's vampire V1 bleeds; Bob's mortal M blocks; Carol owns an Abjure imbued. */
function setup(): { state: GameState; engine: VtesEngine; bearer: MinionState } {
  const state = threeSeatGame();
  const bearer = addImbued(state, "Carol");
  bearer.incapacitated = true;
  state.seats[1]!.minions.find((m) => m.id === "M")!.attached.push(mortalEntry("M"));
  state.seats[2]!.hand.push({ id: "conviction", name: "React with Conviction" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  return { state, engine, bearer };
}

function toCombat(engine: VtesEngine, state: GameState, blocker = "M"): void {
  for (let i = 0; i < 40 && !state.frames.some((f) => f.kind === "combat"); i++) {
    const dp = engine.decision()!;
    const pick = dp.options.find((o) => o.id === `block:${blocker}`) ?? dp.options.find((o) => o.id === "pass");
    engine.choose(pick!.id);
  }
}

/** Ability ids offered across every combat.beforeRange decision (each seat is asked in turn). */
function beforeRangeAbilities(engine: VtesEngine): string[] {
  const seen: string[] = [];
  let entered = false;
  for (let i = 0; i < 30; i++) {
    const dp = engine.decision()!;
    if (dp.window === "combat.beforeRange") {
      entered = true;
      seen.push(...dp.options.filter((o) => o.id.startsWith("ability:Abjure:")).map((o) => o.id));
    } else if (entered) return seen;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand");
    engine.choose(pick!.id);
  }
  throw new Error("never reached combat.beforeRange");
}

describe("Abjure — conditions (wave 368)", () => {
  it("LSJ 20081016: offered at beforeRange to an incapacitated Imbued (positive control)", () => {
    const { state, engine } = setup();
    toCombat(engine, state);
    const ids = beforeRangeAbilities(engine);
    expect(ids).toContain("ability:Abjure:abjure:end");
    expect(ids).toContain("ability:Abjure:abjure:end:hand:conviction");
  });

  it("a locked bearer cannot use it", () => {
    const { state, engine, bearer } = setup();
    bearer.locked = true;
    toCombat(engine, state);
    expect(beforeRangeAbilities(engine)).toEqual([]);
  });

  it("a bearer that is not imbued cannot use it", () => {
    const { state, engine, bearer } = setup();
    bearer.imbued = false;
    toCombat(engine, state);
    expect(beforeRangeAbilities(engine)).toEqual([]);
  });

  it("is not offered after range is determined", () => {
    const { state, engine } = setup();
    toCombat(engine, state);
    expect(beforeRangeAbilities(engine).length).toBeGreaterThan(0);
    // Pass out of beforeRange: later decisions in this combat never offer it.
    let later = 0;
    for (let i = 0; i < 25 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.beforeRange") {
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand"))!.id);
        continue;
      }
      later++;
      expect(dp.options.some((o) => o.id.startsWith("ability:Abjure:"))).toBe(false);
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand"))!.id);
    }
    expect(later).toBeGreaterThan(0);
  });

  it("a conviction in the ash heap is offered too; a non-conviction hand card is not", () => {
    const { state, engine } = setup();
    state.seats[2]!.hand.push({ id: "plain", name: "Blood Doll" });
    state.seats[2]!.ashHeap = [{ id: "convA", name: "Second Sight" }];
    toCombat(engine, state);
    const ids = beforeRangeAbilities(engine);
    expect(ids).toContain("ability:Abjure:abjure:end:ashHeap:convA");
    expect(ids.some((i) => i.includes(":plain"))).toBe(false);
  });

  it("no conviction move when the mortal IS the bearer (only the plain end option)", () => {
    const state = threeSeatGame();
    const bearer = addImbued(state, "Bob");
    state.seats[1]!.hand.push({ id: "conviction", name: "React with Conviction" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    toCombat(engine, state, "imbued");
    // Blocking locks the blocker in this engine; the ability needs an UNLOCKED bearer.
    expect(bearer.locked).toBe(true);
    bearer.locked = false;
    expect(beforeRangeAbilities(engine)).toEqual(["ability:Abjure:abjure:end"]);
  });
});

describe("Belonging Grants Protection — conditions (wave 368)", () => {
  function game(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "laibon", title: "magaji", blood: 3, capacity: 6 });
    state.seats[0]!.hand = [{ id: "bg", name: "Belonging Grants Protection" }];
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { sect: "laibon", locked: true }));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const play = (id: string) => `play:Belonging Grants Protection:basic:V1:${id}`;

  it("positive control: a locked ready Laibon is an unlock target", () => {
    const { engine } = game();
    expect(engine.decision()!.options.map((o) => o.id)).toContain(play("unlock:V2:bg"));
  });

  it("a Laibon in torpor is not ready, so it is not an unlock target", () => {
    const { state, engine } = game();
    state.seats[0]!.minions.find((m) => m.id === "V2")!.inTorpor = true;
    expect(engine.decision()!.options.map((o) => o.id)).not.toContain(play("unlock:V2:bg"));
  });

  it("the actor must be ready: a torpid magaji cannot play it", () => {
    const { state, engine } = game();
    state.seats[0]!.minions[0]!.inTorpor = true;
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Belonging Grants Protection"))).toBe(false);
  });

  it("a magaji of the wrong title (priscus) cannot play it", () => {
    const { state, engine } = game();
    state.seats[0]!.minions[0]!.title = "priscus";
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Belonging Grants Protection"))).toBe(false);
  });

  it("[blood] 'younger' is strictly lower capacity: an equal-capacity Laibon gets nothing", () => {
    const { state, engine } = game();
    state.seats[0]!.uncontrolled = [
      { card: makeMinion("U1", "Alice", { sect: "laibon", capacity: 6 }), counters: 0 },
      { card: makeMinion("U2", "Alice", { sect: "laibon", capacity: 5 }), counters: 0 },
    ];
    runTrace(engine, [
      ["Alice", play("blood:bg")],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(0);
    expect(state.seats[0]!.uncontrolled[1]!.counters).toBe(2);
  });
});
