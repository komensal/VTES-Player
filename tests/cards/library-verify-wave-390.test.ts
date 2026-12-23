// Wave 390: Chill of Oblivion (3.341, 100341) rebuilt whole.
// Printed: "+1 stealth action. [nec] Put this card on a ready vampire. The
// attached vampire can burn this card in combat to treat aggravated damage as
// normal damage until the end of combat. A vampire can have only one Chill of
// Oblivion. [NEC] As above, and this acting vampire unlocks during your next
// discard phase."  No direct rulings in the snapshot (rules:lookup prints none).
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const chillEntry = (id = "chill") =>
  ({ card: { id, name: "Chill of Oblivion" }, locked: false, usedThisPhase: false, tags: ["Chill of Oblivion"],
     statics: { burnInCombatForNormal: true } }) as never;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const CHILL = "ability:Chill of Oblivion:chill:chill";

/** Alice's V1 holds Chill and is blocked by M, who strikes for `damage`. */
function blocked(opts: { damage: number; aggravated: boolean; chill?: boolean }) {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { blood: 4, capacity: 4 });
  if (opts.chill !== false) v1.attached.push(chillEntry());
  find(state, "M").blood = 4;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = state.frames.find((f) => f.kind === "combat");
  if (cf?.kind !== "combat") throw new Error("no combat frame");
  cf.strengthBonusRound.opposing += opts.damage - 1;
  if (opts.aggravated) cf.handStrikesAggravated.opposing = true;
  return { state, engine, v1 };
}
function toDamage(engine: VtesEngine): void {
  for (let i = 0; i < 14; i++) {
    const dp = engine.decision();
    if (!dp || dp.window === "combat.damageResolution") return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id.startsWith("strike:"));
    if (!pick) return;
    engine.choose(pick.id);
  }
}
function drain(engine: VtesEngine, v1: MinionState): void {
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const pick = dp.options.find((o) => o.id === "pass");
    if (!pick) break;
    engine.choose(pick.id);
    if (v1.inTorpor) break;
  }
}

describe("Chill of Oblivion (100341) — the card in play", () => {
  it("is offered in combat to the bearer, and burns itself when used", () => {
    const { engine, v1 } = blocked({ damage: 2, aggravated: true });
    toDamage(engine);
    expect(ids(engine)).toContain(CHILL);
    engine.choose(CHILL);
    expect(v1.attached.some((p) => p.card.name === "Chill of Oblivion")).toBe(false);
  });
  it("negative: not offered outside combat", () => {
    const state = threeSeatGame();
    find(state, "V1").attached.push(chillEntry());
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("ability:Chill of Oblivion"))).toBe(false);
  });
  it("negative: not offered for a Chill on a vampire that is not in this combat", () => {
    const { engine, state } = blocked({ damage: 2, aggravated: true, chill: false });
    const v2 = { ...find(state, "V1"), id: "V2", name: "V2", attached: [chillEntry("chill")], locked: false } as MinionState;
    state.seats[0]!.minions.push(v2);
    toDamage(engine);
    expect(ids(engine)).not.toContain(CHILL);
  });
  it("positive control: the same Chill on the combatant is offered", () => {
    const { engine } = blocked({ damage: 2, aggravated: true });
    toDamage(engine);
    expect(ids(engine)).toContain(CHILL);
  });
  it("burned, it turns a torpor-sending aggravated hit into mendable damage; unburned it does not", () => {
    // 2 aggravated damage on a ready vampire is torpor outright (p. 32).
    const bare = blocked({ damage: 2, aggravated: true });
    toDamage(bare.engine);
    drain(bare.engine, bare.v1);
    expect(bare.v1.inTorpor).toBe(true);

    const armed = blocked({ damage: 2, aggravated: true });
    toDamage(armed.engine);
    armed.engine.choose(CHILL);
    drain(armed.engine, armed.v1);
    expect(armed.v1.inTorpor).toBeFalsy();
    expect(armed.v1.blood).toBe(2);
  });
});

// ---- playing the action ---------------------------------------------------
function playGame(opts: { chillOnV1?: boolean } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 6, disciplines: { nec: "superior" as const } });
  state.seats[0]!.hand = [{ id: "ch", name: "Chill of Oblivion" }];
  state.seats[0]!.library = [];
  if (opts.chillOnV1) find(state, "V1").attached.push(chillEntry("old"));
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
const plays = (e: VtesEngine, level: string, target?: string) =>
  ids(e).filter((i) => i.startsWith(`play:Chill of Oblivion:${level}:`) && (target === undefined || i.includes(`:V1:${target}:`)));
function resolvePlay(g: ReturnType<typeof playGame>, id: string) {
  runTrace(g.engine, [["Alice", id]]);
  for (let i = 0; i < 40 && g.state.frames.length > 1; i++) {
    const dp = g.engine.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
      dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(g.engine, [[dp.seat, o.id]]);
  }
}
function toAction(g: { state: GameState; engine: VtesEngine }) {
  for (let i = 0; i < 20 && !g.state.frames.some((f) => f.kind === "action"); i++) {
    const dp = g.engine.decision()!;
    runTrace(g.engine, [[dp.seat, "pass"]]);
  }
  const af = g.state.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action frame");
  return af;
}
const has = (m: MinionState) => m.attached.filter((p) => p.card.name === "Chill of Oblivion").length;

describe("Chill of Oblivion (100341) — the action [LSJ 20040126: any ready vampire, chosen at announcement]", () => {
  it("offers every ready vampire in play as the target, own and others'", () => {
    const g = playGame();
    for (const t of ["V1", "W", "M", "N"]) expect(plays(g.engine, "basic", t)).toHaveLength(1);
  });
  it("basic on the acting vampire: attached, undirected, no discard-phase unlock", () => {
    const g = playGame();
    runTrace(g.engine, [["Alice", plays(g.engine, "basic", "V1")[0]!]]);
    expect(toAction(g).directed).toBeFalsy();
    resolvePlay(g, "pass");
    const v1 = find(g.state, "V1");
    expect(has(v1)).toBe(1);
    expect(v1.locked).toBe(true);
    expect(v1.discardPhaseUnlock).toBeFalsy();
  });
  it("on another Methuselah's vampire: directed at them, and it lands on THEM, not the actor", () => {
    const g = playGame();
    runTrace(g.engine, [["Alice", plays(g.engine, "basic", "M")[0]!]]);
    const af = toAction(g);
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    resolvePlay(g, "pass");
    expect(has(find(g.state, "M"))).toBe(1);
    expect(has(find(g.state, "V1"))).toBe(0);
  });
  it("on another of your own vampires: undirected", () => {
    const g = playGame();
    Object.assign(find(g.state, "V1"), { capacity: 9 });
    g.state.seats[0]!.minions.push({ ...find(g.state, "V1"), id: "V2", name: "V2", attached: [], locked: false } as MinionState);
    const e2 = new VtesEngine(g.state, testRegistry);
    const id = ids(e2).find((i) => i.startsWith("play:Chill of Oblivion:basic:V1:V2:"))!;
    expect(id).toBeDefined();
    runTrace(e2, [["Alice", id]]);
    expect(toAction(g).directed).toBeFalsy();
  });
  it("superior also unlocks the ACTING vampire during the next discard phase", () => {
    const g = playGame();
    resolvePlay(g, plays(g.engine, "superior", "V1")[0]!);
    const v1 = find(g.state, "V1");
    expect(has(v1)).toBe(1);
    expect(v1.locked).toBe(true);
    expect(v1.discardPhaseUnlock).toBe(true);
  });
  it("superior on another vampire: the actor, not the bearer, gets the discard-phase unlock", () => {
    const g = playGame();
    resolvePlay(g, plays(g.engine, "superior", "W")[0]!);
    expect(has(find(g.state, "W"))).toBe(1);
    expect(find(g.state, "V1").discardPhaseUnlock).toBe(true);
    expect(find(g.state, "W").discardPhaseUnlock).toBeFalsy();
  });
  it("a vampire can have only one: that vampire is not offered, the others still are", () => {
    const g = playGame({ chillOnV1: true });
    expect(plays(g.engine, "basic", "V1")).toEqual([]);
    expect(plays(g.engine, "basic", "W")).toHaveLength(1);
  });
});
