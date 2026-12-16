/**
 * Verification wave 311 — Mask of a Thousand Faces (3.1179) and the action
 * takeover mechanic (docs/action-takeover-design.md).
 *
 * Every direct ruling printed by rules:lookup has a named scenario below.
 * The assertions are derived from the printed card and ruling sentences, not
 * from the old stealth-only spec. Haqim's Law ruling 8639 is in wave 305.
 */
import { describe, expect, it } from "vitest";
import type { CardInstance, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const MASK = "Mask of a Thousand Faces";
type T = { state: GameState; engine: VtesEngine };
type Setup = {
  actor?: Partial<MinionState>;
  masker?: Partial<MinionState>;
  third?: boolean;
  hand?: CardInstance[];
};

const find = (state: GameState, id: string): MinionState => {
  const minion = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`missing minion ${id}`);
  return minion;
};
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no live action");
  return af;
};
const maskOptions = (t: T, mode?: "basic" | "superior") =>
  ids(t).filter((id) => id.startsWith(`play:${MASK}`) && (!mode || id.includes(`:${mode}:`)));

function game(setup: Setup = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines: { dom: "superior" }, ...setup.actor });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", {
    disciplines: { obf: "superior" }, ...setup.masker,
  }));
  if (setup.third) {
    state.seats[0]!.minions.push(makeMinion("V3", "Alice", { disciplines: { obf: "basic" } }));
  }
  seatOf(state, "Alice").hand = [
    { id: "mask", name: MASK },
    ...(setup.hand ?? []),
  ];
  seatOf(state, "Alice").library = [
    { id: "r1", name: "Conditioning" },
    { id: "r2", name: "Lost in Crowds" },
    { id: "r3", name: "Conditioning" },
    { id: "r4", name: "Lost in Crowds" },
  ];
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}

function passive(t: T) {
  const dp = t.engine.decision();
  if (!dp) return;
  const pick = dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ?? dp.options[0]!;
  t.engine.choose(pick.id);
}

function walkTo(t: T, prefix: string, limit = 30): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(t).some((id) => id.startsWith(prefix))) return true;
    if (!t.engine.decision()) return false;
    passive(t);
  }
  return ids(t).some((id) => id.startsWith(prefix));
}

function play(t: T, prefix: string): string {
  expect(walkTo(t, prefix), `offered: ${prefix}; legal: ${ids(t).join(",")}`).toBe(true);
  const dp = t.engine.decision()!;
  const option = dp.options.find((o) => o.id.startsWith(prefix))!;
  const id = option.id;
  const played = option.kind === "playCard" ? { cardId: option.card, name: option.name } : null;
  t.engine.choose(id);
  for (let i = 0; i < 40; i++) {
    if (played && t.state.eventLog.some((e) =>
      e.type === "CardResolved" && e.cardId === played.cardId && e.name === played.name,
    )) return id;
    if (!t.engine.decision()) break;
    if (!t.state.frames.some((f) => f.kind === "cardPlay")) return id;
    passive(t);
  }
  return id;
}

function startBleed(t: T) {
  runTrace(t.engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

function startBlock(t: T) {
  startBleed(t);
  runTrace(t.engine, [["Alice", "pass"], ["Bob", "block:W"]]);
}

function resolveAction(t: T) {
  for (let i = 0; i < 100 && t.state.frames.some((f) => f.kind !== "turn"); i++) passive(t);
}

function staticEntry(id: string, stealth: number) {
  return {
    card: { id, name: `Test static ${id}` },
    locked: false,
    usedThisPhase: false,
    statics: { stealth },
    tags: [],
  };
}

describe("Mask of a Thousand Faces — printed text", () => {
  it("printed: [obf] another ready unlocked capable vampire locks, the old actor unlocks, and the same action continues", () => {
    const t = game();
    startBleed(t);
    const actionId = afOf(t.state).actionId;
    const target = afOf(t.state).target;
    const basic = maskOptions(t, "basic");
    expect(basic.some((id) => id.includes(":V2"))).toBe(true);
    expect(basic.some((id) => id.includes(":V1"))).toBe(false);
    play(t, basic[0]!);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V2").locked).toBe(true);
    expect(afOf(t.state).acting).toBe("V2");
    expect(afOf(t.state).actionId).toBe(actionId);
    expect(afOf(t.state).target).toBe(target);
    expect(t.state.eventLog.filter((e) => e.type === "ActingMinionChanged" && e.actionId === actionId))
      .toEqual([{ type: "ActingMinionChanged", actionId, from: "V1", to: "V2" }]);
    expect(t.state.eventLog.some((e) => e.type === "StealthModified" && e.source === MASK)).toBe(false);
    const pool = seatOf(t.state, "Bob").pool;
    resolveAction(t);
    expect(seatOf(t.state, "Bob").pool).toBe(pool - 1);
  });

  it("printed: [OBF] is the same takeover with exactly +1 stealth, only when stealth is needed", () => {
    const t = game();
    startBlock(t);
    expect(maskOptions(t, "basic").length).toBeGreaterThan(0);
    const superior = maskOptions(t, "superior");
    expect(superior.length).toBeGreaterThan(0);
    play(t, superior[0]!);
    expect(afOf(t.state).acting).toBe("V2");
    expect(t.state.eventLog.filter((e) => e.type === "StealthModified" && e.source === MASK && e.delta === 1)).toHaveLength(1);
    expect(currentStealth(t.state, afOf(t.state).actionId)).toBe(1);

    const noBlock = game();
    startBleed(noBlock);
    expect(maskOptions(noBlock, "basic").length).toBeGreaterThan(0);
    expect(maskOptions(noBlock, "superior")).toHaveLength(0);
  });

  it("printed: locked, non-vampire, discipline-less and incapable vampires are not candidates (positive controls included)", () => {
    const locked = game({ masker: { locked: true } });
    startBleed(locked);
    expect(maskOptions(locked)).toHaveLength(0);

    const ally = game({ masker: { kind: "ally" } });
    startBleed(ally);
    expect(maskOptions(ally)).toHaveLength(0);

    const noObf = game({ masker: { disciplines: {} } });
    startBleed(noObf);
    expect(maskOptions(noObf)).toHaveLength(0);

    const capable = game();
    startBleed(capable);
    expect(maskOptions(capable, "basic").some((id) => id.includes(":V2"))).toBe(true);
  });
});

describe("Mask of a Thousand Faces — direct rulings", () => {
  it("LSJ 19990425: only a vampire controlled by the acting minion's Methuselah can take over", () => {
    const t = game();
    seatOf(t.state, "Bob").hand.push({ id: "bob-mask", name: MASK });
    Object.assign(find(t.state, "W"), { disciplines: { obf: "basic" } });
    startBleed(t);
    const offered = maskOptions(t, "basic");
    expect(offered.some((id) => id.includes(":V2"))).toBe(true);
    expect(offered.some((id) => id.includes(":W") || id.includes("bob-mask"))).toBe(false);
  });

  it("LSJ 20020926: an action granted by the masked minion's equipment cannot be taken over", () => {
    const t = game();
    startBleed(t);
    expect(maskOptions(t, "basic").length, "positive control").toBeGreaterThan(0);
    afOf(t.state).equipmentSource = "equipment-that-provided-this-action";
    expect(maskOptions(t)).toHaveLength(0);
  });

  it("RTR 19951110 / LSJ 19971201 / RTR 20030519 / LSJ 20030521 / ANK 20210309: modifiers carry over, inherent bleed switches to the new actor", () => {
    const t = game({
      actor: { bleedAmount: 3, disciplines: { dom: "superior", obf: "basic" } },
      masker: { bleedAmount: 1 },
      hand: [{ id: "lost", name: "Lost in Crowds" }],
    });
    startBlock(t);
    const actionId = afOf(t.state).actionId;
    play(t, "play:Lost in Crowds:basic:V1");
    expect(currentStealth(t.state, actionId)).toBe(1);
    expect(currentBleed(t.state, afOf(t.state))).toBe(3);
    play(t, "play:Mask of a Thousand Faces:basic:V2");
    expect(afOf(t.state).actionId).toBe(actionId);
    expect(currentStealth(t.state, actionId)).toBe(1); // Lost in Crowds remains
    expect(currentBleed(t.state, afOf(t.state))).toBe(1); // V1's inherent 3 does not
  });

  it("RTR 19980623 / RTR 20030519 / LSJ 20030520 / RTR 20041202: incapable actors and incompatible earlier modifiers or inherent stealth bar Mask", () => {
    const incapable = game({
      actor: { disciplines: { dom: "superior" } },
      masker: { disciplines: { obf: "basic" } },
      third: true,
      hand: [{ id: "action", name: "Dominate Kine" }],
    });
    Object.assign(find(incapable.state, "V3"), { disciplines: { obf: "basic", dom: "basic" } });
    const dominateKine = ids(incapable).find((id) => id.startsWith("play:Dominate Kine:basic:V1"));
    expect(dominateKine, "action card requiring Dominate is announced by V1").toBeDefined();
    runTrace(incapable.engine, [["Alice", dominateKine!]]);
    for (let i = 0; i < 12 && incapable.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(incapable);
    expect(afOf(incapable.state).card?.instance.name).toBe("Dominate Kine");
    expect(walkTo(incapable, "play:Mask of a Thousand Faces:basic:V3"), "V3 meets the action's Dominate requirement").toBe(true);
    expect(maskOptions(incapable).some((id) => id.includes(":V2"))).toBe(false);

    const incompatible = game({ masker: { disciplines: { obf: "basic" } }, hand: [{ id: "cond", name: "Conditioning" }] });
    startBleed(incompatible);
    play(incompatible, "play:Conditioning:superior:V1");
    expect(maskOptions(incompatible)).toHaveLength(0);

    const compatible = game({ masker: { disciplines: { obf: "basic", dom: "superior" } }, hand: [{ id: "cond", name: "Conditioning" }] });
    startBleed(compatible);
    play(compatible, "play:Conditioning:superior:V1");
    expect(maskOptions(compatible, "basic").length, "same modifier is legal for this masker").toBeGreaterThan(0);

    const inherent = game();
    find(inherent.state, "V1").attached.push(staticEntry("beauty", 1));
    startBlock(inherent);
    expect(maskOptions(inherent)).toHaveLength(0);
    find(inherent.state, "V2").attached.push(staticEntry("beauty-2", 1));
    expect(maskOptions(inherent, "basic").length, "the masker could supply the same inherent stealth").toBeGreaterThan(0);
  });

  it("LSJ 20010803: Mask is playable after a block is declared and before that block resolves", () => {
    const t = game();
    startBlock(t);
    expect(t.state.frames.some((f) => f.kind === "blockAttempt")).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(maskOptions(t, "basic").length).toBeGreaterThan(0);

    // The Bear-Baiting branch is different: the action remains blocked and
    // its cancelled combat cannot be continued [LSJ 20090322].
    const cancelled = game();
    startBlock(cancelled);
    const ba = cancelled.state.frames.find((f) => f.kind === "blockAttempt");
    if (ba?.kind !== "blockAttempt") throw new Error("no block attempt");
    ba.cancelCombatKeepLocked = true;
    expect(maskOptions(cancelled)).toHaveLength(0);
  });

  it("PIB 20150924-1 / PIB 20150930: an old actor's unblockable effect does not bar Mask after blocks are declined", () => {
    const t = game();
    startBleed(t);
    const af = afOf(t.state);
    af.noBlocks = true; // Toreador Grand Ball / Nakhthorheb's action-level effect
    af.step = "C";
    expect(maskOptions(t, "basic").length).toBeGreaterThan(0);
    play(t, "play:Mask of a Thousand Faces:basic:V2");
    expect(afOf(t.state).noBlocks).toBe(true);
    expect(afOf(t.state).acting).toBe("V2");
  });

  it("LSJ 20020927: an unlocked vampire cannot take over Force of Will's locked-only action", () => {
    const t = game({
      actor: { locked: true, disciplines: { for: "basic" } },
      masker: { disciplines: { obf: "basic", for: "basic" } },
      hand: [{ id: "fow", name: "Force of Will" }],
    });
    runTrace(t.engine, [["Alice", "play:Force of Will"]]);
    for (let i = 0; i < 20 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
    expect(afOf(t.state).card?.instance.name).toBe("Force of Will");
    expect(maskOptions(t)).toHaveLength(0);

    const ordinary = game({ masker: { disciplines: { obf: "basic", for: "basic" } } });
    startBleed(ordinary);
    expect(maskOptions(ordinary, "basic").length, "same vampire can take over an ordinary bleed").toBeGreaterThan(0);
  });

  it("LSJ 19980825: Mask is not usable during combat or action resolution", () => {
    const t = game();
    startBlock(t);
    expect(maskOptions(t, "basic").length, "positive control before block resolution").toBeGreaterThan(0);
    for (let i = 0; i < 30 && !t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(maskOptions(t)).toHaveLength(0);
    resolveAction(t);
    expect(maskOptions(t)).toHaveLength(0);
  });

  it("LSJ 20001113: a vampire who could hunt may take over another vampire's mandatory hunt", () => {
    const t = game({ actor: { blood: 0 }, masker: { blood: 2 } });
    runTrace(t.engine, [["Alice", "hunt:V1"]]);
    for (let i = 0; i < 12 && !maskOptions(t).length && t.state.frames.some((f) => f.kind === "action"); i++) {
      if (maskOptions(t, "basic").length) break;
      passive(t);
    }
    expect(maskOptions(t, "basic").length).toBeGreaterThan(0);
    play(t, "play:Mask of a Thousand Faces:basic:V2");
    resolveAction(t);
    expect(find(t.state, "V2").blood).toBe(3);
    expect(find(t.state, "V1").blood).toBe(0);
  });

  it("LSJ 19990106: the minion already attempting to block keeps attempting after the takeover", () => {
    const t = game();
    startBlock(t);
    const before = t.state.frames.find((f) => f.kind === "blockAttempt");
    const blocker = before?.kind === "blockAttempt" ? before.blocker : null;
    play(t, "play:Mask of a Thousand Faces:basic:V2");
    const after = t.state.frames.find((f) => f.kind === "blockAttempt");
    expect(after?.kind === "blockAttempt" ? after.blocker : null).toBe(blocker);
    expect(blocker).toBe("W");
    for (let i = 0; i < 30 && !t.state.frames.some((f) => f.kind === "combat"); i++) passive(t);
    const combat = t.state.frames.find((f) => f.kind === "combat");
    expect(combat?.kind === "combat" ? [combat.acting, combat.opposing] : null).toEqual(["V2", "W"]);
  });

  it("ANK 20190117-1: the new actor may play the same modifier, but an already-spent limited bleed effect stays spent", () => {
    const repeat = game({
      actor: { disciplines: { dom: "superior", obf: "basic" } },
      hand: [{ id: "lost-1", name: "Lost in Crowds" }, { id: "lost-2", name: "Lost in Crowds" }],
    });
    find(repeat.state, "W").attached.push({
      ...staticEntry("intercept", 0),
      statics: { intercept: 1 }, // a second +1 stealth is still NEEDED
    });
    startBlock(repeat);
    play(repeat, "play:Lost in Crowds:basic:V1");
    play(repeat, "play:Mask of a Thousand Faces:basic:V2");
    expect(walkTo(repeat, "play:Lost in Crowds:basic:V2")).toBe(true);
    play(repeat, "play:Lost in Crowds:basic:V2");
    expect(currentStealth(repeat.state, afOf(repeat.state).actionId)).toBe(2);

    const limited = game({
      masker: { disciplines: { obf: "basic", dom: "superior" } },
      hand: [{ id: "cond-1", name: "Conditioning" }, { id: "cond-2", name: "Conditioning" }],
    });
    startBleed(limited);
    play(limited, "play:Conditioning:superior:V1:cond-1");
    play(limited, "play:Mask of a Thousand Faces:basic:V2");
    expect(ids(limited).some((id) => id.startsWith("play:Conditioning") && id.includes(":V2"))).toBe(false);
  });

  it("ANK 20200515: different vampires may play multiple copies on the same action", () => {
    const t = game({ third: true, hand: [{ id: "mask-2", name: MASK }] });
    startBleed(t);
    const actionId = afOf(t.state).actionId;
    play(t, "play:Mask of a Thousand Faces:basic:V2");
    expect(afOf(t.state).acting).toBe("V2");
    play(t, "play:Mask of a Thousand Faces:basic:V3");
    expect(afOf(t.state).acting).toBe("V3");
    expect(afOf(t.state).actionId).toBe(actionId);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V2").locked).toBe(false);
    expect(find(t.state, "V3").locked).toBe(true);
    expect(t.state.eventLog.filter((e) => e.type === "ActingMinionChanged" && e.actionId === actionId)).toHaveLength(2);
  });
});
