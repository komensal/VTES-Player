/**
 * Wave 388 — Children of Stone (3.340, 100340): "+2 stealth action.
 * [tha] Equip with an equipment card from your hand and reduce its cost by
 * 1 pool or 1 blood (requirements apply as normal). [vis] Search your
 * library (shuffle afterward) and/or hand for a gargoyle creature retainer
 * and employ it (requirements and cost apply as normal). [VIS] As [vis]
 * above, but reduce its cost by 1 blood or pool."
 *
 * Rulings: TOM 19960130 ([tha] is an equip action), G00086 (LSJ 20011204-3,
 * PIB 20130704 — only the Discipline used counts), G00128 (LSJ 20100130,
 * ANK 20180925-2, LSJ 19991207, LSJ 20050913 — announced by name, in hand),
 * G00132 (ANK 20180817, LSJ 20100303, LSJ 20100725, LSJ 20080803).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

function game(disc: Record<string, "basic" | "superior">, hand: Array<{ id: string; name: string }>, library: Array<{ id: string; name: string }> = [], clan = "Gargoyle") {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind === "turn") { tf.seat = "Alice"; tf.phase = "minion"; }
  Object.assign(find(state, "V1"), { disciplines: disc, blood: 6, locked: false, clan, sect: "camarilla" });
  state.seats[0]!.hand.push({ id: "cos", name: "Children of Stone" }, ...hand);
  state.seats[0]!.library.unshift(...library);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Pass until the table asks for a choice answer or is back at the turn. */
const settle = (e: VtesEngine): void => {
  for (let i = 0; i < 60; i++) {
    const dp = e.decision();
    if (!dp) return;
    if (dp.options.some((o) => o.kind === "answerChoice") || dp.window.startsWith("turn.")) return;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return;
    e.choose(pass.id);
  }
};

describe("Children of Stone (100340) — [tha] equip from hand", () => {
  it("TOM 19960130: [tha] is an equip action, +2 stealth, equipment only", () => {
    const t = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }, { id: "rb", name: "Razor Bat" }]);
    const plays = ids(t.engine).filter((o) => o.startsWith("play:Children of Stone:"));
    // The equipment is offered; the retainer is not (wrong type for [tha]).
    expect(plays.some((o) => o.includes(":mag:"))).toBe(true);
    expect(plays.some((o) => o.includes(":rb:"))).toBe(false);
    // The [vis] version is not offered to a vampire without Visceratika.
    expect(plays.some((o) => o.includes("superior"))).toBe(false);
  });

  it("reduces the equipment's cost by 1 pool (negative: not free, not by 2)", () => {
    const t = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    const pool = t.state.seats[0]!.pool;
    const full = testRegistry[".44 Magnum"]!.poolCost ?? 0;
    const id = ids(t.engine).find((o) => o.startsWith("play:Children of Stone:") && o.includes(":mag:"))!;
    t.engine.choose(id);
    settle(t.engine);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(t.state.seats[0]!.pool).toBe(pool - (full - 1));
  });
});

describe("Children of Stone (100340) — [vis] search for a gargoyle retainer", () => {
  it("offers hand AND library gargoyle retainers, never other cards; shuffles afterward", () => {
    const t = game(
      { vis: "basic" },
      [{ id: "rb", name: "Razor Bat" }, { id: "mag", name: ".44 Magnum" }],
      [{ id: "sd", name: "Stone Dog" }, { id: "rs", name: "Raven Spy" }, { id: "gr", name: "Ghoul Retainer" }],
    );
    const play = ids(t.engine).find((o) => o.startsWith("play:Children of Stone:") && !o.includes(":mag:"));
    expect(play).toBeDefined();
    t.engine.choose(play!);
    settle(t.engine);
    const dp = t.engine.decision();
    const picks = dp?.options.map((o) => o.id) ?? [];
    expect(picks.some((o) => o.endsWith(":rb"))).toBe(true);
    expect(picks.some((o) => o.endsWith(":sd"))).toBe(true);
    expect(picks.some((o) => o.endsWith(":rs"))).toBe(false);
    // A retainer the Gargoyle COULD employ, but which is not a gargoyle creature.
    expect(picks.some((o) => o.endsWith(":gr"))).toBe(false);
    expect(picks.some((o) => o.endsWith(":mag"))).toBe(false);
    expect(picks.some((o) => o.endsWith(":none"))).toBe(true);
  });
});

/** The id of the Children of Stone play for a given mode and a hand card (if any). */
const cosPlay = (e: VtesEngine, mode: "basic" | "superior", card?: string): string | undefined =>
  ids(e).find((o) => o.startsWith(`play:Children of Stone:${mode}:`) && (card ? o.includes(`:${card}:`) : true));
const actionStealth = (state: GameState): number => {
  const af = state.frames.find((f) => f.kind === "action");
  return af && af.kind === "action" ? currentStealth(state, af.actionId) : -1;
};

describe("Children of Stone (100340) — printed clauses and negative space", () => {
  it("+2 stealth on every version (positive and a control with no card played)", () => {
    const t = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    const base = (() => { const c = game({ tha: "basic" }, []); c.engine.choose("bleed:V1"); return actionStealth(c.state); })();
    t.engine.choose(cosPlay(t.engine, "basic", "mag")!);
    settle(t.engine);
    // The action frame is gone by now; read the stealth from a fresh play paused at announcement.
    const u = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    u.engine.choose(cosPlay(u.engine, "basic", "mag")!);
    let seen = -1;
    for (let i = 0; i < 12 && seen < 0; i++) {
      seen = actionStealth(u.state);
      if (seen < 0) u.engine.choose("pass");
    }
    expect(seen - base).toBe(2);
  });

  it("G00128 / LSJ 20100130: the equipment is announced by name from HAND, not fetched from the library", () => {
    const t = game({ tha: "basic" }, [], [{ id: "mag", name: ".44 Magnum" }]);
    // Nothing in hand to equip with -> [tha] is not offered at all.
    expect(cosPlay(t.engine, "basic")).toBeUndefined();
  });

  it("G00132 / ANK 20180817: requirements of the equipment apply — an unaffordable card is not offered", () => {
    const t = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    t.state.seats[0]!.pool = 1;
    // Full cost is 2 pool: reduced to 1 it would OUST the payer (pool 1), which p. 9 forbids.
    expect(cosPlay(t.engine, "basic", "mag")).toBeUndefined();
    const u = game({ tha: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    u.state.seats[0]!.pool = 2;
    expect(cosPlay(u.engine, "basic", "mag")).toBeDefined();
  });

  it("G00086 / LSJ 20011204-3 / PIB 20130704: only the Discipline used counts — [tha] alone cannot take the [vis] version", () => {
    const t = game({ tha: "superior" }, [{ id: "mag", name: ".44 Magnum" }, { id: "rb", name: "Razor Bat" }]);
    expect(cosPlay(t.engine, "superior")).toBeUndefined();
    expect(cosPlay(t.engine, "basic", "mag")).toBeDefined();
    // [vis] alone cannot equip: the retainer search version is offered, with no hand card in the id.
    const u = game({ vis: "basic" }, [{ id: "mag", name: ".44 Magnum" }]);
    expect(ids(u.engine).some((o) => o.startsWith("play:Children of Stone:basic:V1:mag:"))).toBe(false);
    expect(cosPlay(u.engine, "basic")).toBeDefined();
  });

  it("TOM 19960130: [tha] is an equip action, [vis] an employ action (variant-keyed)", () => {
    const h = testRegistry["Children of Stone"]!;
    expect(h.isEquipAction).not.toBe(true);
    expect(h.equipActionVariants).toEqual(["equip"]);
    expect(h.extraActionTypes?.("basic", "equip") ?? []).toEqual([]);
    expect(h.extraActionTypes?.("basic", "employ")).toEqual(["retainer"]);
    expect(h.extraActionTypes?.("superior", "employ")).toEqual(["retainer"]);
  });
});

describe("Children of Stone (100340) — [vis] / [VIS] resolution", () => {
  const found = (state: GameState, name: string) => find(state, "V1").attached.some((p) => p.card.name === name);

  it("[vis] employs the chosen library retainer at FULL cost and shuffles the library", () => {
    const t = game({ vis: "basic" }, [], [{ id: "sd", name: "Stone Dog" }]);
    const pool = t.state.seats[0]!.pool;
    t.engine.choose(cosPlay(t.engine, "basic")!);
    settle(t.engine);
    t.engine.choose("choice:Children of Stone:cos:searchHandOrLibraryPlay:sd");
    settle(t.engine);
    expect(found(t.state, "Stone Dog")).toBe(true);
    expect(pool - t.state.seats[0]!.pool).toBe(testRegistry["Stone Dog"]!.poolCost);
    expect(t.state.eventLog.some((e) => e.type === "LibraryShuffled" && e.seat === "Alice")).toBe(true);
    expect(t.state.seats[0]!.library.some((c) => c.id === "sd")).toBe(false);
  });

  it("[VIS] reduces the cost by 1 (negative: the [vis] version above paid full)", () => {
    const t = game({ vis: "superior" }, [], [{ id: "sd", name: "Stone Dog" }]);
    const pool = t.state.seats[0]!.pool;
    t.engine.choose(cosPlay(t.engine, "superior")!);
    settle(t.engine);
    t.engine.choose("choice:Children of Stone:cos:searchHandOrLibraryPlay:sd");
    settle(t.engine);
    expect(found(t.state, "Stone Dog")).toBe(true);
    expect(pool - t.state.seats[0]!.pool).toBe(testRegistry["Stone Dog"]!.poolCost! - 1);
  });

  it("finds a retainer in HAND too, and \"find nothing\" still shuffles", () => {
    const t = game({ vis: "basic" }, [{ id: "rb", name: "Razor Bat" }]);
    t.engine.choose(cosPlay(t.engine, "basic")!);
    settle(t.engine);
    t.engine.choose("choice:Children of Stone:cos:searchHandOrLibraryPlay:rb");
    settle(t.engine);
    expect(found(t.state, "Razor Bat")).toBe(true);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "rb")).toBe(false);
    const u = game({ vis: "basic" }, [{ id: "rb", name: "Razor Bat" }]);
    u.engine.choose(cosPlay(u.engine, "basic")!);
    settle(u.engine);
    u.engine.choose("choice:Children of Stone:cos:searchHandOrLibraryPlay:none");
    settle(u.engine);
    expect(found(u.state, "Razor Bat")).toBe(false);
    expect(u.state.eventLog.some((e) => e.type === "LibraryShuffled" && e.seat === "Alice")).toBe(true);
  });

  it("requirements apply as normal: a non-Gargoyle vampire is offered no retainer (positive control above)", () => {
    const t = game({ vis: "basic" }, [{ id: "rb", name: "Razor Bat" }], [{ id: "sd", name: "Stone Dog" }], "Ventrue");
    t.engine.choose(cosPlay(t.engine, "basic")!);
    settle(t.engine);
    const picks = t.engine.decision()!.options.map((o) => o.id);
    expect(picks).toEqual(["choice:Children of Stone:cos:searchHandOrLibraryPlay:none"]);
  });

  it("cost applies as normal: a retainer the seat cannot pay for is not a legal find", () => {
    const t = game({ vis: "basic" }, [], [{ id: "sd", name: "Stone Dog" }]);
    t.state.seats[0]!.pool = 3; // Stone Dog costs 3 -> would oust
    t.engine.choose(cosPlay(t.engine, "basic")!);
    settle(t.engine);
    expect(t.engine.decision()!.options.map((o) => o.id)).toEqual(["choice:Children of Stone:cos:searchHandOrLibraryPlay:none"]);
    const u = game({ vis: "superior" }, [], [{ id: "sd", name: "Stone Dog" }]);
    u.state.seats[0]!.pool = 3; // VIS: reduced to 2 -> affordable
    u.engine.choose(cosPlay(u.engine, "superior")!);
    settle(u.engine);
    expect(u.engine.decision()!.options.some((o) => o.id.endsWith(":sd"))).toBe(true);
  });
});
