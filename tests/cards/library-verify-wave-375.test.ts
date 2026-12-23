/**
 * Verification wave 375 — Blessing of Chaos (3.179; group LSJ 20080818).
 *
 * Printed: "+1 stealth action. [dem] Put this card on this vampire. In
 * combat, opposing vampires cannot play cards requiring Dementation [dem],
 * Chimerstry [chi], Dominate [dom] or Presence [pre]. If this vampire
 * attempts to block, the acting vampire cannot play action modifier cards
 * requiring any of those Disciplines until the end of the action. [DEM] As
 * above, and minions cannot perform actions requiring any of those
 * Disciplines directed at this vampire."
 * LSJ 20080818: the prohibition applies from the moment the vampire attempts
 * to block until the end of the action, even if he fails to block.
 * docs/blessing-discipline-bar-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const BARRED = ["dem", "chi", "dom", "pre"];
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function blessing(statics: PermanentInPlay["statics"], controller: string): PermanentInPlay {
  return {
    card: { id: "bless", name: "Blessing of Chaos" }, controller, owner: controller, locked: false,
    usedThisPhase: false, statics, tags: ["Blessing of Chaos"],
  } as PermanentInPlay;
}
const BASIC = { barsOpposingDisciplines: BARRED };
const SUPERIOR = { barsOpposingDisciplines: BARRED, barsDirectedActionDisciplines: BARRED };

function passAll(engine: VtesEngine, n = 12): void {
  for (let i = 0; i < n; i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    engine.choose(o.id);
  }
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

// --- the card itself ------------------------------------------------------
function playIt(level: "basic" | "superior") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, capacity: 6, disciplines: { dem: level } });
  state.seats[0]!.hand = [{ id: "bc", name: "Blessing of Chaos" }];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", `play:Blessing of Chaos:${level}:V1:dem:bc`],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return find(state, "V1").attached.find((p) => p.card.name === "Blessing of Chaos");
}

describe("Blessing of Chaos — the card puts the printed bars on the vampire", () => {
  it("[dem]: the combat/block bar on dem chi dom pre, and NOT the directed-action bar", () => {
    const e = playIt("basic")!;
    expect(e.statics.barsOpposingDisciplines).toEqual(BARRED);
    expect(e.statics.barsDirectedActionDisciplines).toBeUndefined();
  });
  it("[DEM]: as above, and the directed-action bar too", () => {
    const e = playIt("superior")!;
    expect(e.statics.barsOpposingDisciplines).toEqual(BARRED);
    expect(e.statics.barsDirectedActionDisciplines).toEqual(BARRED);
  });
});

// --- "In combat, opposing vampires cannot play cards requiring ..." --------
function combat(blessed: "V1" | "M" | null, hand: { actor: string[]; blocker: string[] }, disc: { actor: Record<string, "basic" | "superior">; blocker: Record<string, "basic" | "superior"> }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 6, strength: 1, disciplines: disc.actor });
  Object.assign(find(state, "M"), { blood: 6, capacity: 6, strength: 1, disciplines: disc.blocker });
  state.seats[0]!.hand = hand.actor.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = hand.blocker.map((name, i) => ({ id: `b${i}`, name }));
  if (blessed) find(state, blessed).attached.push(blessing(BASIC, blessed === "V1" ? "Alice" : "Bob"));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"],
    ["Bob", "block:M"],
  ]);
  return { state, engine };
}
function toCombat(t: ReturnType<typeof combat>) {
  for (let i = 0; i < 30 && !t.state.frames.some((f) => f.kind === "combat"); i++) passAll(t.engine, 1);
}
function majesty(t: ReturnType<typeof combat>, seat: "Alice" | "Bob"): string[] {
  const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    if (dp.seat === seat) out.push(...dp.options.map((o) => o.id).filter((x) => x.startsWith("play:Majesty")));
    if (out.length) break;
    passAll(t.engine, 1);
  }
  return out;
}

describe("Blessing of Chaos — in combat, opposing vampires cannot play cards requiring dem/chi/dom/pre", () => {
  it("positive control: with no Blessing the blocker's [pre] Majesty IS offered in combat", () => {
    const t = combat(null, { actor: [], blocker: ["Majesty"] }, { actor: {}, blocker: { pre: "basic" } });
    toCombat(t);
    expect(majesty(t, "Bob").length).toBeGreaterThan(0);
  });
  it("the acting vampire bears it: the opposing blocker cannot play Majesty [pre]", () => {
    const t = combat("V1", { actor: [], blocker: ["Majesty"] }, { actor: {}, blocker: { pre: "basic" } });
    toCombat(t);
    expect(t.state.frames.some((f) => f.kind === "combat")).toBe(true);
    expect(majesty(t, "Bob")).toEqual([]);
  });
  it("the blocker bears it: the opposing acting vampire cannot play Majesty [pre]; positive control without it offers it", () => {
    const t = combat("M", { actor: ["Majesty"], blocker: [] }, { actor: { pre: "basic" }, blocker: {} });
    toCombat(t);
    expect(majesty(t, "Alice")).toEqual([]);
    const c = combat(null, { actor: ["Majesty"], blocker: [] }, { actor: { pre: "basic" }, blocker: {} });
    toCombat(c);
    expect(majesty(c, "Alice").length).toBeGreaterThan(0);
  });
  it("the bearer itself is not barred: the blessed blocker may still play its own [pre] Majesty", () => {
    const t = combat("M", { actor: [], blocker: ["Majesty"] }, { actor: {}, blocker: { pre: "basic" } });
    toCombat(t);
    expect(majesty(t, "Bob").length).toBeGreaterThan(0);
  });
  it("a card requiring a Discipline OUTSIDE the list is unaffected (Majesty is [pre]; a bar of [dem] only does not stop it)", () => {
    const t = combat("V1", { actor: [], blocker: ["Majesty"] }, { actor: {}, blocker: { pre: "basic" } });
    find(t.state, "V1").attached[0]!.statics = { barsOpposingDisciplines: ["dem"] };
    toCombat(t);
    expect(majesty(t, "Bob").length).toBeGreaterThan(0);
  });
});

// --- "If this vampire attempts to block, the acting vampire cannot play
//     action modifier cards requiring any of those Disciplines" --------------
describe("LSJ 20080818: the block bar runs from the attempt, even if the block fails", () => {
  function attempt(blessed: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 6, disciplines: { dom: "basic" } });
    state.seats[0]!.hand = [{ id: "c1", name: "Conditioning" }];
    if (blessed) find(state, "M").attached.push(blessing(BASIC, "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
    return { state, engine };
  }
  const conditioning = (e: VtesEngine) => ids(e).filter((i) => i.startsWith("play:Conditioning"));

  it("positive control: with no Blessing, Conditioning [dom] is offered to the acting vampire during the attempt", () => {
    const t = attempt(false);
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af && af.kind === "action" && af.blockAttemptedBy).toEqual(["M"]);
    expect(t.engine.decision()!.seat).toBe("Alice");
    expect(conditioning(t.engine).length).toBeGreaterThan(0);
  });
  it("LSJ 20080818: the blocker bears Blessing of Chaos → Conditioning [dom] is NOT offered while the block is only attempted", () => {
    const t = attempt(true);
    expect(t.engine.decision()!.seat).toBe("Alice");
    expect(conditioning(t.engine)).toEqual([]);
  });
  it("LSJ 20080818: the attempt is recorded on the action, so the bar outlasts the attempt itself", () => {
    const t = attempt(true);
    passAll(t.engine, 3);
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af && af.kind === "action" && af.blockAttemptedBy).toEqual(["M"]);
  });
  it("the bar is for the ACTING vampire: a Blessing on a vampire that did NOT attempt to block bars nothing", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 6, disciplines: { dom: "basic" } });
    state.seats[0]!.hand = [{ id: "c1", name: "Conditioning" }];
    find(state, "W").attached.push(blessing(BASIC, "Bob")); // W does not block; M does
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:M"]]);
    expect(conditioning(engine).length).toBeGreaterThan(0);
  });
});

// --- "[DEM] ... minions cannot perform actions requiring ... directed at this vampire"
describe("Blessing of Chaos [DEM] — actions requiring dem/chi/dom/pre directed at the bearer", () => {
  function directed(statics: PermanentInPlay["statics"] | null) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, capacity: 9, disciplines: { chi: "basic", pre: "basic" } });
    Object.assign(find(state, "M"), { capacity: 4 }); // younger than V1
    state.seats[0]!.hand = [{ id: "c0", name: "Condemnation: Mute" }];
    state.seats[1]!.minions.push(makeMinion("Y", "Bob", { capacity: 3 }));
    if (statics) find(state, "M").attached.push(blessing(statics, "Bob"));
    return new VtesEngine(state, testRegistry);
  }
  const lock = (e: VtesEngine, target: string) => ids(e).filter((i) => i.startsWith("play:Condemnation: Mute:basic:V1:lock:" + target + ":"));

  it("positive control: no Blessing → the [chi] lock can be directed at M", () => {
    expect(lock(directed(null), "M").length).toBe(1);
  });
  it("[DEM] bar on M → the [chi] action cannot be directed at M, and still can at the unblessed Y", () => {
    const e = directed(SUPERIOR);
    expect(lock(e, "M")).toEqual([]);
    expect(lock(e, "Y").length).toBe(1);
  });
  it("[dem] (basic) Blessing has no directed-action bar: the [chi] lock still reaches M", () => {
    expect(lock(directed(BASIC), "M").length).toBe(1);
  });
  it("the bar names Disciplines: a [DEM] list of [dem] only does not stop a [chi] action", () => {
    expect(lock(directed({ barsDirectedActionDisciplines: ["dem"] }), "M").length).toBe(1);
  });
});
