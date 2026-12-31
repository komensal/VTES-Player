/**
 * Engine defects found by the Antigravity archetype trial (2026-12-31, reports/antigravity-archetypes/notes.md),
 * each confirmed against the rulebook before it was fixed. One describe per defect, each with its control.
 */

import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { resolvePerSeat } from "../../src/engine/state.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { visibleCardNames } from "../../src/ai/ollama-agent.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

/** Answers the script's head when it is offered to that seat, otherwise pass / end / the first option. */
function drive(engine: VtesEngine, script: Array<[string, string]>, until?: () => boolean): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  for (let i = 0; i < 400; i++) {
    if (until?.()) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else if (queue.length === 0 && !until) break;
    else pick = ids.find((id) => id === "pass") ?? ids.find((id) => id === "end") ?? ids[0];
    engine.choose(pick!);
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function location(id: string, name: string, controller = "Alice"): PermanentInPlay {
  return { card: { id, name }, controller, owner: controller, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] };
}

const seat = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;

describe("Parity Shift: the referendum-terms preview reads the chosen seat", () => {
  // "Choose a Methuselah with more pool than you. If this referendum passes, that Methuselah burns 3 pool, and you
  // allocate 3 pool among 1 or more other Methuselahs." The terms are stored as terms:<victim>:<alloc>; the preview
  // read a key called `chosen`, so the bot was told the victim loses nothing.
  const map = handlers["Parity Shift"]!.referendumSeats!;
  it("the chosen Methuselah loses 3 and the allocation gains", () => {
    expect(resolvePerSeat({ victim: "Bob", alloc: "Alice=2,Carol=1" }, map)).toEqual({ Bob: -3, Alice: 2, Carol: 1 });
  });
  it("control: no victim named, nobody is charged", () => {
    expect(resolvePerSeat({ alloc: "Alice=3" }, map)).toEqual({ Alice: 3 });
  });
});

describe("a Methuselah gains no more than 1 vote from political action cards (p. 28)", () => {
  // "If a political action card was used to call the referendum, that card provides 1 vote for the acting
  // vampire's controller. [...] Each Methuselah can gain no more than 1 vote from political action cards."
  function game(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { pre: "basic" }, blood: 4 });
    state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }, { id: "kr1", name: "Kine Resources Contested" }];
    state.seats[1]!.hand = [{ id: "kr2", name: "Kine Resources Contested" }];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("the caller is offered the calling card's vote, never a hand political card on top", () => {
    const { engine } = game();
    const seen = drive(engine, [["Alice", "play:Anarchist Uprising:"]], () =>
      engine.decision()?.window === "referendum.polling" === true && engine.decision()!.seat === "Alice");
    const dp = engine.decision()!;
    expect(seen.length).toBeGreaterThan(0);
    const ids = dp.options.map((o) => o.id);
    expect(ids.some((id) => id.startsWith("vote:caller:"))).toBe(true);
    expect(ids.some((id) => id.startsWith("vote:card:kr1"))).toBe(false);
  });
  it("control: another Methuselah may burn a political action card from hand for its one vote", () => {
    const { engine } = game();
    drive(engine, [["Alice", "play:Anarchist Uprising:"]], () =>
      engine.decision()?.window === "referendum.polling" === true && engine.decision()!.seat === "Bob");
    const ids = engine.decision()!.options.map((o) => o.id);
    expect(ids.some((id) => id.startsWith("vote:card:kr2"))).toBe(true);
  });
});

describe("one political action each turn means each Methuselah's turn (p. 24)", () => {
  it("a vampire that called a referendum in its own turn may call one in the next Methuselah's turn", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    v1.calledPoliticalThisTurn = true;
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, [], () => {
      const tf = state.frames[0];
      return tf?.kind === "turn" && tf.seat === "Bob";
    });
    expect(v1.calledPoliticalThisTurn).toBe(false);
  });
});

describe("the discard phase stays open while a discard-phase option is left", () => {
  // "During your discard phase, you can lock this location to get +1 discard phase action" (Powerbase: Los
  // Angeles): spending the default action first must not end the phase before the location can be locked.
  function game(withLocation: boolean) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = 1;
    const alice = seat(state, "Alice");
    alice.hand = [{ id: "c1", name: "Conditioning" }, { id: "c2", name: "Conditioning" }];
    alice.library = [{ id: "l1", name: "Conditioning" }, { id: "l2", name: "Conditioning" }];
    if (withLocation) alice.permanents.push(location("la1", "Powerbase: Los Angeles"));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  it("discard first, then lock Powerbase: Los Angeles for a second discard", () => {
    const { state, engine } = game(true);
    engine.choose("discard:c1");
    let dp = engine.decision()!;
    expect(dp.window).toBe("turn.discard");
    const ids = dp.options.map((o) => o.id);
    expect(ids).toContain("ability:Powerbase: Los Angeles:la1:action");
    expect(ids.some((id) => id.startsWith("discard:"))).toBe(false); // the default action is spent
    engine.choose("ability:Powerbase: Los Angeles:la1:action");
    dp = engine.decision()!;
    expect(dp.options.some((o) => o.id === "discard:c2")).toBe(true);
    engine.choose("discard:c2");
    expect(engine.decision()?.window).not.toBe("turn.discard");
    expect(seat(state, "Alice").permanents[0]!.locked).toBe(true);
  });
  it("control: with nothing else to do in the phase, the discard still ends the turn", () => {
    const { engine } = game(false);
    engine.choose("discard:c1");
    expect(engine.decision()?.window).not.toBe("turn.discard");
  });
});

describe("hand-rolled cards that print an Anarch requirement say so", () => {
  // "A card requiring a Baron is a card requiring an Anarch" [LSJ 20050128]: Powerbase: Los Angeles' discard rider
  // read no requirement from Organized Resistance and unlocked nobody.
  it.each(["Organized Resistance", "Blade Clot", "Lay Low", "The Platinum Protocol"])("%s requires an Anarch", (name) => {
    expect(handlers[name]!.requiresSectsExplicit!()).toContain("anarch");
    expect(handlers[name]!.requiresSects!()).toContain("anarch");
  });
  it("control: a card with no sect requirement answers none", () => {
    expect(handlers["Conditioning"]!.requiresSectsExplicit!()).toEqual([]);
  });
  it("discarding Organized Resistance under Powerbase: Los Angeles unlocks a ready Anarch", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = 1;
    const alice = seat(state, "Alice");
    alice.hand = [{ id: "or", name: "Organized Resistance" }];
    alice.library = [{ id: "l1", name: "Conditioning" }];
    alice.permanents.push(location("la1", "Powerbase: Los Angeles"));
    const anarch = makeMinion("AN", "Alice", { sect: "anarch" });
    anarch.locked = true;
    alice.minions.push(anarch);
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("ability:Powerbase: Los Angeles:la1:action");
    engine.choose("discard:or");
    expect(engine.decision()!.options.map((o) => o.id)).toContain("choice:Powerbase: Los Angeles:la1:unlockAnarch:AN");
  });
});

describe("Ashur Tablets: the card moved to hand is followed by a discard down (p. 7)", () => {
  function tablet(id: string) {
    return { card: { id, name: "Ashur Tablets" }, controller: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["Ashur Tablets"] };
  }
  function game(handSize: number) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master"; tf.masterActionsLeft = 3;
    const alice = seat(state, "Alice");
    alice.hand = [{ id: "third", name: "Ashur Tablets" }, ...Array.from({ length: handSize - 1 }, (_, i) => ({ id: `h${i}`, name: "Conditioning" }))];
    alice.library = [{ id: "l1", name: "Deflection" }, { id: "l2", name: "Deflection" }];
    alice.ashHeap = [{ id: "a", name: "Govern the Unaligned" }];
    alice.permanents.push(tablet("old0"), tablet("old1"));
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, [["Alice", "play:Ashur Tablets:-:third"], ["Alice", "choice:Ashur Tablets:third:ashurHand:a"],
      ["Alice", "choice:Ashur Tablets:third:ashurMore:done"]], () => engine.decision()?.window === "choice" &&
      engine.decision()!.options.some((o) => o.id.includes(":handSizeDown:")));
    return { state, engine };
  }
  it("a full hand of 7 goes to 8 and is asked to discard one", () => {
    const { state, engine } = game(7);
    expect(seat(state, "Alice").hand).toHaveLength(8);
    const discard = engine.decision()!.options.find((o) => o.id.includes(":handSizeDown:"))!;
    engine.choose(discard.id);
    expect(seat(state, "Alice").hand).toHaveLength(7);
  });
  it("control: a hand of 6 reaches 7 and is asked nothing", () => {
    const { state, engine } = game(6);
    expect(seat(state, "Alice").hand).toHaveLength(7);
    expect(engine.decision()?.options.some((o) => o.id.includes(":handSizeDown:")) ?? false).toBe(false);
  });
});

describe("the action that ousts the last rival opens no after-resolution window", () => {
  function game(bobPool: number) {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blood: 3, disciplines: { for: "basic" } });
    state.seats[0]!.hand.push({ id: "fd", name: "Freak Drive" });
    seat(state, "Carol").ousted = true;
    seat(state, "Carol").pool = 0;
    seat(state, "Bob").pool = bobPool;
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, [["Alice", "bleed:V1"]], () => {
      const dp = engine.decision();
      return !dp || dp.window === "action.afterResolution" || (dp.window === "turn.minion" && state.eventLog.some((e) => e.type === "PoolBurned"));
    });
    return { state, engine, seen };
  }
  it("Bob bled out with Carol already gone: the game ends with Alice the winner", () => {
    const { state, engine } = game(1);
    expect(engine.decision()?.window).not.toBe("action.afterResolution");
    const ended = state.eventLog.find((e) => e.type === "GameEnded");
    expect(ended?.type === "GameEnded" && ended.winner).toBe("Alice");
  });
  it("control: Bob survives the bleed and Freak Drive's window opens", () => {
    const { engine } = game(5);
    expect(engine.decision()?.window).toBe("action.afterResolution");
  });
});

describe("the LLM player sees the candidates of a search", () => {
  it("names a choice option's picked card", () => {
    const view = { you: "Alice", seats: [{ id: "Alice", hand: [], minions: [], permanents: [], uncontrolled: [] }] } as never;
    const names = visibleCardNames([
      { id: "choice:Fortschritt Library:f:searchLibraryGehennaEvent:x", kind: "answerChoice", label: "Take The Rising", params: { pick: "x" }, card: "The Rising" },
      { id: "choice:Fortschritt Library:f:searchLibraryGehennaEvent:none", kind: "answerChoice", label: "Find nothing", params: { pick: "none" } },
    ], view);
    expect(names).toContain("The Rising");
    expect(names).not.toContain("Find nothing");
  });
});

describe("a political action's referendum is part of its resolution (docs/referendum-in-action-design.md)", () => {
  // [LSJ 20100112] [PIB 20121028]: "after resolution of an action" comes after the referendum; the card is in
  // limbo during it [LSJ 20070927] and reaches the ash heap at the tally (Echo of Harmonies finds it there).
  function game(): { state: GameState; engine: VtesEngine; seen: Seen[] } {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { pre: "basic", for: "basic" }, blood: 4 });
    state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }, { id: "fd", name: "Freak Drive" }];
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, [["Alice", "play:Anarchist Uprising:"]], () =>
      engine.decision()?.window === "action.afterResolution" || state.frames.length === 1 && state.eventLog.some((e) => e.type === "ReferendumResolved"));
    return { state, engine, seen };
  }
  it("the after-resolution window (Freak Drive) opens only once the referendum has resolved", () => {
    const { state, engine, seen } = game();
    const firstPoll = seen.findIndex((d) => d.window.startsWith("referendum."));
    expect(firstPoll).toBeGreaterThan(-1);
    expect(seen.slice(0, firstPoll).some((d) => d.window === "action.afterResolution")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(true);
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Freak Drive"))).toBe(true);
  });
  it("the political card is in limbo while the votes are cast, and in the ash heap once after the tally", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { disciplines: { pre: "basic" }, blood: 4 });
    state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, [["Alice", "play:Anarchist Uprising:"]], () => engine.decision()?.window === "referendum.polling");
    const zones = () => state.seats.flatMap((s) => [...s.hand, ...(s.ashHeap ?? [])]).filter((c) => c.id === "au").length;
    expect(zones()).toBe(0); // limbo: in no zone
    drive(engine, [], () => state.eventLog.some((e) => e.type === "ReferendumResolved"));
    drive(engine, [], () => state.frames.every((f) => f.kind === "turn"));
    expect(seat(state, "Alice").ashHeap?.filter((c) => c.id === "au")).toHaveLength(1);
    expect(zones()).toBe(1);
  });
});
