/**
 * Wave 456 (section 3, 10:20 batch): Edge Vitiation (100614, rebuilt whole),
 * Eluding the Arms of Morpheus (100628, G00123 LSJ 20090514 + G00124 ANK
 * 20180623) and Elysium: The Arboretum (100631, RTR 20001020 / LSJ 20001024).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

// ---------------------------------------------------------------------------
// Edge Vitiation (100614)
// "+1 stealth action. [ser] Ⓓ Only usable if your prey has the Edge. Your prey
//  burns 1 pool and burns the Edge. [SER] Put this card in play. If your
//  predator would get the Edge for successfully bleeding you, instead you get
//  the Edge. Any minion can burn this card as a Ⓓ action." (no rulings)
// ---------------------------------------------------------------------------

function vitiationGame(edge: string | null, ser: "basic" | "superior" | null = "superior"): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.edge = edge;
  const v1 = state.seats[0]!.minions[0]!;
  v1.disciplines = ser ? { ser } : {};
  v1.blood = 5;
  state.seats[0]!.hand = [{ id: "ev", name: "Edge Vitiation" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const evPlays = (e: VtesEngine): string[] => ids(e).filter((i) => i.startsWith("play:Edge Vitiation"));

function finishAction(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("no decision during action");
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
  expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(true);
}

describe("Edge Vitiation (100614) — [ser] burn the prey's Edge", () => {
  it("[ser] is offered only when your PREY has the Edge (positive control: Bob; negatives: nobody, you, your predator)", () => {
    expect(evPlays(vitiationGame("Bob").engine)).toContain("play:Edge Vitiation:basic:V1:ev");
    for (const edge of [null, "Alice", "Carol"]) {
      const offered = evPlays(vitiationGame(edge).engine);
      expect(offered.some((o) => o.includes(":basic:"))).toBe(false);
      // The [SER] half carries no Edge condition: the same fixture still offers it.
      expect(offered.some((o) => o.includes(":superior:"))).toBe(true);
    }
  });

  it("[ser] directed at the prey: the prey burns 1 pool and the Edge; stealth +1; nobody else pays", () => {
    const { state, engine } = vitiationGame("Bob", "basic");
    engine.choose("play:Edge Vitiation:basic:V1:ev");
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.target).toBe("Bob");
    expect(af?.kind === "action" && af.directed).toBe(true);
    finishAction(engine, state);
    expect(state.edge).toBeNull();
    expect(state.seats[1]!.pool).toBe(9);
    expect(state.seats[0]!.pool).toBe(10);
    expect(state.seats[2]!.pool).toBe(10);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("the [SER] mode needs superior Serpentis: a vampire with only basic [ser] is not offered it", () => {
    const basicOnly = evPlays(vitiationGame("Bob", "basic").engine);
    expect(basicOnly.some((o) => o.includes(":superior:"))).toBe(false);
    expect(basicOnly.some((o) => o.includes(":basic:"))).toBe(true);
    expect(evPlays(vitiationGame("Bob", null).engine)).toEqual([]);
  });
});

describe("Edge Vitiation (100614) — [SER] put in play", () => {
  function playSuperior(): { state: GameState; engine: VtesEngine } {
    const g = vitiationGame(null);
    g.engine.choose("play:Edge Vitiation:superior:V1:ev");
    runTrace(g.engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = g.state.frames.find((f) => f.kind === "action");
    // No Ⓓ printed on the [SER] half: undirected.
    expect(af?.kind === "action" && af.target).toBeNull();
    finishAction(g.engine, g.state);
    return g;
  }

  it("a successful action puts the card in play on its controller's side", () => {
    const { state } = playSuperior();
    const perm = state.seats[0]!.permanents.find((p) => p.card.name === "Edge Vitiation");
    expect(perm).toBeDefined();
    // What the engine reads when the predator's bleed would take the Edge.
    expect(perm!.statics.edgeToBledSeat).toBe(true);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "ev") ?? false).toBe(false);
  });

  function bleedBobWith(vitiationOn: "Bob" | "Carol" | null): GameState {
    const state = threeSeatGame();
    state.edge = null;
    if (vitiationOn) {
      const idx = vitiationOn === "Bob" ? 1 : 2;
      state.seats[idx]!.permanents.push({
        card: { id: "evp", name: "Edge Vitiation" },
        locked: false,
        usedThisPhase: false,
        statics: { edgeToBledSeat: true },
        tags: ["Edge Vitiation"],
        controller: vitiationOn,
      } as never);
    }
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved")).toBe(true);
    expect(state.seats[1]!.pool).toBe(9);
    return state;
  }

  it("positive control: with no Edge Vitiation the successful bleeder (Alice) takes the Edge", () => {
    expect(bleedBobWith(null).edge).toBe("Alice");
  });

  it("your predator's successful bleed gives YOU the Edge instead", () => {
    expect(bleedBobWith("Bob").edge).toBe("Bob");
  });

  it("negative: Edge Vitiation belonging to a Methuselah who was not bled changes nothing", () => {
    expect(bleedBobWith("Carol").edge).toBe("Alice");
  });

  it("only a PREDATOR's bleed is redirected: a bleed redirected onto Carol (Alice is Carol's prey, not predator) gives Alice the Edge", () => {
    const state = threeSeatGame();
    state.edge = null;
    state.seats[2]!.permanents.push({
      card: { id: "evp", name: "Edge Vitiation" },
      locked: false,
      usedThisPhase: false,
      statics: { edgeToBledSeat: true },
      tags: ["Edge Vitiation"],
      controller: "Carol",
    } as never);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action frame");
    af.target = "Carol"; // the final target after a redirect (Two Wrongs shape)
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.seats[2]!.pool).toBe(9);
    expect(state.edge).toBe("Alice");
  });

  it("any minion (here Alice's) can burn it as a Ⓓ action", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push({
      card: { id: "evp", name: "Edge Vitiation" },
      locked: false,
      usedThisPhase: false,
      statics: { edgeToBledSeat: true },
      tags: ["Edge Vitiation"],
      controller: "Bob",
    } as never);
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("act:Edge Vitiation:evp"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Eluding the Arms of Morpheus (100628) — G00123 / G00124
// ---------------------------------------------------------------------------

describe("Eluding the Arms of Morpheus (100628) — the rest of the rulings", () => {
  function ambushGame(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "am", name: "Ambush" }];
    state.seats[1]!.hand.push({ id: "el", name: "Eluding the Arms of Morpheus" });
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    w.locked = true;
    w.blood = 5;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("G00123 LSJ 20090514: Ambush's target unlocks to block — the block attempt still happens, and so does the combat", () => {
    const { state, engine } = ambushGame();
    engine.choose("play:Ambush:basic:V1:W:am");
    let played = false;
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "CombatBegan"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const el = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("play:Eluding")) : undefined;
      if (el) { engine.choose(el.id); played = true; continue; }
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(played).toBe(true);
    const types = state.eventLog.map((e) => e.type);
    expect(types).toContain("MinionUnlocked");
    expect(state.eventLog.some((e) => e.type === "BlockDeclared")).toBe(true);
    expect(types).toContain("BlockSucceeded");
    expect(types).toContain("CombatBegan");
  });

  it("G00123 negative control: nobody plays Eluding — Ambush's locked target never blocks, no combat from a block", () => {
    const { state, engine } = ambushGame();
    engine.choose("play:Ambush:basic:V1:W:am");
    for (let i = 0; i < 40 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "BlockDeclared")).toBe(false);
  });

  it("ANK 20180623: does not ignore the prey/predator restriction — a non-prey Methuselah's locked vampire is not offered it (positive control: the prey is)", () => {
    const build = (holder: "Bob" | "Carol") => {
      const state = threeSeatGame();
      Object.assign(state.seats[0]!.minions[0]!, { blood: 5 });
      const seat = state.seats[holder === "Bob" ? 1 : 2]!;
      seat.hand.push({ id: "el", name: "Eluding the Arms of Morpheus" });
      const m = seat.minions[0]!;
      m.locked = true;
      m.blood = 4;
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      let saw = false;
      for (let i = 0; i < 20 && !state.eventLog.some((e) => e.type === "ActionResolved"); i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.seat === holder && dp.options.some((o) => o.id.startsWith("play:Eluding the Arms"))) {
          saw = true;
          break;
        }
        engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
      }
      return saw;
    };
    expect(build("Bob")).toBe(true);
    expect(build("Carol")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Elysium: The Arboretum (100631) — RTR 20001020 / LSJ 20001024
// ---------------------------------------------------------------------------

describe("Elysium: The Arboretum (100631) — ending combat", () => {
  function arboretumCombat(sect: string): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({
      card: { id: "ar", name: "Elysium: The Arboretum" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Elysium: The Arboretum", "location", "elysium"],
      controller: "Alice",
    } as never);
    Object.assign(state.seats[0]!.minions[0]!, { sect: "camarilla", blood: 4, capacity: 4 });
    Object.assign(state.seats[1]!.minions.find((x) => x.id === "M")!, { sect, blood: 4, capacity: 4 });
    state.seats[1]!.hand.push({ id: "tv", name: "Taste of Vitae" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  it("RTR 20001020 / LSJ 20001024: after the Arboretum ends combat, end-of-round cards (Taste of Vitae) are still playable", () => {
    const { state, engine } = arboretumCombat("camarilla");
    expect(ids(engine)).toContain("ability:Elysium: The Arboretum:ar:endcombat");
    engine.choose("ability:Elysium: The Arboretum:ar:endcombat");
    // No strikes, no range: straight to the end of the round.
    expect(state.eventLog.some((e) => e.type === "StrikeChosen" || e.type === "RangeSet")).toBe(false);
    let taste: string | undefined;
    for (let i = 0; i < 8 && !taste; i++) {
      const dp = engine.decision();
      if (!dp) break;
      expect(dp.window).toBe("combat.endOfRound");
      taste = dp.options.find((o) => o.id.startsWith("play:Taste of Vitae"))?.id;
      if (!taste) engine.choose(dp.options.find((o) => o.id === "pass")!.id);
    }
    expect(taste).toBeDefined();
    engine.choose(taste!);
    for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.cardId === "tv")).toBe(true);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("negative control: against a Sabbat blocker the Arboretum cannot end the combat (both must be Camarilla)", () => {
    const { engine } = arboretumCombat("sabbat");
    expect(ids(engine).some((i) => i.includes("Arboretum") && i.endsWith(":endcombat"))).toBe(false);
  });
});
