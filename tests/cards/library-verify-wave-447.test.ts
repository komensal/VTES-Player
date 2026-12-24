/**
 * Wave 447 — Dive into Madness (100562) and Divine Sign (100566).
 * docs/dive-and-divine-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { openHandsFor } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const held = (m: MinionState, name: string) => m.attached.filter((p) => p.card.name === name);

/** Pass every window until `done` holds (max 40 passes). */
function passUntil(engine: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 40 && !done(); i++) {
    const d = engine.decision();
    if (!d) return;
    runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
  }
}

function game(v1: Record<string, string>, extra: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, locked: false, disciplines: v1, capacity: 5, ...extra });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Dive into Madness (100562)", () => {
  const D = "Dive into Madness";
  const card = (id = "dm") => ({ id, name: D });
  const opt = (e: VtesEngine, mode: string) => ids(e).find((o) => o.startsWith(`play:${D}:${mode}:V1:`));

  it("[dem] mode: needs Dementation; superior mode needs SUPERIOR (PIB 20130311: superior vampire may use [dem])", () => {
    const none = game({});
    none.state.seats[0]!.hand = [card()];
    expect(opt(none.engine, "basic")).toBeUndefined();
    const basic = game({ dem: "basic" });
    basic.state.seats[0]!.hand = [card()];
    expect(opt(basic.engine, "basic")).toBeDefined();
    expect(opt(basic.engine, "superior")).toBeUndefined();
    const sup = game({ dem: "superior" });
    sup.state.seats[0]!.hand = [card()];
    expect(opt(sup.engine, "basic")).toBeDefined(); // PIB 20130311
    expect(opt(sup.engine, "superior")).toBeDefined();
  });

  it("basic: superior Dementation until the end of the turn, unlocks, puts nothing in play; gone next turn", () => {
    const { state, engine } = game({ dem: "basic" });
    state.seats[0]!.hand = [card()];
    runTrace(engine, [["Alice", opt(engine, "basic")!]]);
    passUntil(engine, () => find(state, "V1").superiorUntilEndOfTurn !== undefined);
    expect(find(state, "V1").superiorUntilEndOfTurn).toEqual(["dem"]);
    expect(held(find(state, "V1"), D)).toHaveLength(0);
    passUntil(engine, () => !state.frames.some((f) => f.kind === "action") && !state.frames.some((f) => f.kind === "cardPlay"));
    expect(find(state, "V1").locked).toBe(false); // announced locked (p. 25), unlocked by the card
    // Until end of turn only.
    passUntil(engine, () => state.frames.some((f) => f.kind === "turn" && f.seat === "Bob"));
    expect(find(state, "V1").superiorUntilEndOfTurn).toBeUndefined();
  });

  it("superior: card on the vampire, +1 bleed; max two copies (third not offered)", () => {
    const { state, engine } = game({ dem: "superior" });
    state.seats[0]!.hand = [card("a"), card("b"), card("c")];
    const bleed0 = find(state, "V1").bleedAmount;
    runTrace(engine, [["Alice", opt(engine, "superior")!]]);
    passUntil(engine, () => held(find(state, "V1"), D).length === 1);
    expect(held(find(state, "V1"), D)).toHaveLength(1);
    expect(held(find(state, "V1"), D)[0]!.statics.bleed).toBe(1);
    expect(find(state, "V1").superiorUntilEndOfTurn).toBeUndefined(); // the superior mode does not repeat the basic text
    expect(find(state, "V1").locked).toBe(true); // and does not unlock
    expect(bleed0).toBeDefined();
  });

  it("two copies already on the vampire: no third (negative) — one copy: offered (positive)", () => {
    const entry = (id: string) => ({ card: { id, name: D }, locked: false, usedThisPhase: false, tags: [D], controller: "Alice", statics: { bleed: 1 } }) as MinionState["attached"][number];
    const one = game({ dem: "superior" });
    find(one.state, "V1").attached.push(entry("x"));
    one.state.seats[0]!.hand = [card()];
    expect(opt(one.engine, "superior")).toBeDefined();
    const two = game({ dem: "superior" });
    find(two.state, "V1").attached.push(entry("x"), entry("y"));
    two.state.seats[0]!.hand = [card()];
    expect(opt(two.engine, "superior")).toBeUndefined();
  });

  it("older vampires (only) can burn it as a Ⓓ action", () => {
    const entry = { card: { id: "dm1", name: D }, locked: false, usedThisPhase: false, tags: [D], controller: "Alice", statics: { bleed: 1 } } as MinionState["attached"][number];
    const burn = (g: ReturnType<typeof game>) => ids(g.engine).filter((o) => o.includes(D) && !o.startsWith("play:"));
    // Bob's turn is not the acting turn here: look at what Alice's own older vampire is offered.
    const own = game({});
    find(own.state, "V1").attached.push(entry);
    find(own.state, "V1").capacity = 5;
    own.state.seats[0]!.minions.push(makeMinion("OLD", "Alice", { capacity: 7 }), makeMinion("YNG", "Alice", { capacity: 3 }), makeMinion("EQ", "Alice", { capacity: 5 }));
    const offered = burn(own).join("|");
    expect(offered).toContain(":OLD");
    expect(offered).not.toContain(":YNG");
    expect(offered).not.toContain(":EQ");
    expect(offered).not.toContain(":V1"); // the bearer is not older than itself
  });
});

describe("Divine Sign (100566)", () => {
  const S = "Divine Sign";
  const card = (id = "ds") => ({ id, name: S });
  const opts = (e: VtesEngine, mode: string) => ids(e).filter((o) => o.startsWith(`play:${S}:${mode}:V1:`));

  it("needs [nec]; every minion (incl. the actor) is a target; one per bearer", () => {
    const none = game({});
    none.state.seats[0]!.hand = [card()];
    expect(opts(none.engine, "basic")).toHaveLength(0);
    const g = game({ nec: "basic" });
    g.state.seats[0]!.hand = [card()];
    const targets = opts(g.engine, "basic").map((o) => o.split(":")[4]!).sort();
    expect(targets).toEqual(["M", "N", "V1", "W"]);
    expect(opts(g.engine, "superior")).toHaveLength(0);
    const sign = { card: { id: "old", name: S }, locked: false, usedThisPhase: false, tags: [S], controller: "Alice", statics: { watchChosen: { intercept: 2 } }, chosenMinion: "M" } as MinionState["attached"][number];
    find(g.state, "V1").attached.push(sign);
    expect(opts(g.engine, "basic")).toHaveLength(0);
  });

  it("lands on the ACTOR, names the chosen minion, unlocks the actor, +2 intercept against the chosen minion only", () => {
    const { state, engine } = game({ nec: "basic" });
    state.seats[0]!.hand = [card()];
    runTrace(engine, [["Alice", opts(engine, "basic").find((o) => o.split(":")[4] === "M")!]]);
    passUntil(engine, () => held(find(state, "V1"), S).length === 1);
    const e = held(find(state, "V1"), S)[0]!;
    expect(e.chosenMinion).toBe("M");
    expect(e.statics.watchChosen?.intercept).toBe(2);
    expect(e.statics.openHandWhenBlockingChosen).toBeUndefined();
    expect(held(find(state, "M"), S)).toHaveLength(0);
    expect(find(state, "V1").locked).toBe(false); // "and unlock this acting minion"
  });

  it("[NEC] mode (needs superior Necromancy) lands with the open-hand clause and the same +2 intercept", () => {
    const { state, engine } = game({ nec: "superior" });
    state.seats[0]!.hand = [card()];
    runTrace(engine, [["Alice", opts(engine, "superior").find((o) => o.split(":")[4] === "N")!]]);
    passUntil(engine, () => held(find(state, "V1"), S).length === 1);
    const e = held(find(state, "V1"), S)[0]!;
    expect(e.chosenMinion).toBe("N");
    expect(e.statics.openHandWhenBlockingChosen).toBe(true);
    expect(e.statics.watchChosen?.intercept).toBe(2);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("[NEC]: open hand statics present; open hand to the table only while V1 blocks the chosen minion", () => {
    const state = threeSeatGame();
    const sign = { card: { id: "ds", name: S }, locked: false, usedThisPhase: false, tags: [S], controller: "Alice", statics: { watchChosen: { intercept: 2 }, openHandWhenBlockingChosen: true }, chosenMinion: "M" } as MinionState["attached"][number];
    find(state, "V1").attached.push(sign);
    const combat = (acting: string, opposing: string, fromBlock: boolean) => ({
      kind: "combat", acting, actingSeat: find(state, acting).controller, opposing, opposingSeat: find(state, opposing).controller, fromBlock,
    }) as unknown as GameState["frames"][number];
    // V1 blocks M: Bob (M's controller) plays open.
    state.frames.push(combat("M", "V1", true));
    expect(openHandsFor(state, "Alice")).toContain("Bob");
    expect(openHandsFor(state, "Carol")).toContain("Bob");
    state.frames.pop();
    // negative: V1 blocks someone else
    state.frames.push(combat("N", "V1", true));
    expect(openHandsFor(state, "Alice")).not.toContain("Carol");
    expect(openHandsFor(state, "Alice")).not.toContain("Bob");
    state.frames.pop();
    // negative: V1 is the ACTOR in a rush against M (no block)
    state.frames.push(combat("V1", "M", false));
    expect(openHandsFor(state, "Alice")).not.toContain("Bob");
    state.frames.pop();
    // negative: the chosen minion blocks V1 (V1 acts)
    state.frames.push(combat("V1", "M", true));
    expect(openHandsFor(state, "Carol")).not.toContain("Bob");
  });

  it("only the CHOSEN minion can burn it as a Ⓓ action", () => {
    const state = threeSeatGame();
    const sign = { card: { id: "ds", name: S }, locked: false, usedThisPhase: false, tags: [S], controller: "Alice", statics: { watchChosen: { intercept: 2 } }, chosenMinion: "V1" } as MinionState["attached"][number];
    find(state, "V1").attached.push(sign);
    state.seats[0]!.minions.push(makeMinion("X", "Alice"));
    const engine = new VtesEngine(state, testRegistry);
    const burn = ids(engine).filter((o) => o.includes(S) && !o.startsWith("play:"));
    expect(burn.join("|")).toContain(":V1");
    expect(burn.join("|")).not.toContain(":X");
  });
});
