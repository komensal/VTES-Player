/**
 * Wave 520 — Haunt (100893) and Hidden Pathways (100917).
 *
 * Haunt: "+1 stealth action. [nec] Put this card on a location you control.
 * You can burn this card to have an action directed at the attached location
 * fail. A location can have only one Haunt. [NEC] Ⓓ Burn a location that does
 * not require Giovanni to play." Rulings: [RBK who-may-attempt-to-block] /
 * [LSJ 20090324] (directed at the location's controller), G00156, G00157.
 *
 * Hidden Pathways: "[obf] Put this card in play. Your minions get +1 stealth
 * on non-bleeding actions directed at your prey. Any minion may burn this card
 * as a Ⓓ action. A Methuselah may have only one Hidden Pathways in play.
 * [OBF] As above, but playing this card is a +1 stealth action."
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const loc = (id: string, name = "Forest of Shadows"): PermanentInPlay => ({
  card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"],
});
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const has = (e: VtesEngine, prefix: string) => ids(e).some((i) => i.startsWith(prefix));
const minion = (s: GameState, id: string) => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function choose(e: VtesEngine, prefix: string) {
  const o = e.decision()!.options.find((x) => x.id === prefix) ?? e.decision()!.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix}; legal: ${ids(e).join(", ")}`);
  e.choose(o.id);
}
/** Passes the card-play window so the action is on the table. */
function announced(s: GameState, e: VtesEngine) {
  for (let i = 0; i < 12 && !s.frames.some((f) => f.kind === "action"); i++) pass(e);
  const af = s.frames.find((f) => f.kind === "action");
  if (af?.kind !== "action") throw new Error("no action");
  return af;
}
function pass(e: VtesEngine) {
  const dp = e.decision()!;
  e.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
}
function finish(s: GameState, e: VtesEngine) {
  for (let i = 0; i < 60 && s.frames.some((f) => f.kind === "action" || f.kind === "combat" || f.kind === "cardPlay"); i++) {
    if (!e.decision()) break;
    pass(e);
  }
}
function walk(e: VtesEngine, prefix: string) {
  for (let i = 0; i < 16; i++) {
    if (!e.decision()) return false;
    if (has(e, prefix)) return true;
    if (!ids(e).includes("pass")) return false;
    e.choose("pass");
  }
  return false;
}
function game() {
  const s = threeSeatGame();
  s.seats.forEach((x) => (x.hand = []));
  Object.assign(minion(s, "V1"), { blood: 5, capacity: 8, disciplines: { nec: "superior", obf: "superior" } });
  return s;
}

describe("Haunt [100893]", () => {
  function setup() {
    const s = game();
    s.seats[0]!.permanents.push(loc("mine"));
    s.seats[1]!.permanents.push(loc("theirs", "Vast Wealth"));
    s.seats[0]!.hand.push({ id: "h", name: "Haunt" });
    return { s, e: new VtesEngine(s, testRegistry) };
  }
  const giovanni = Object.entries(testRegistry).find(([, h]) =>
    h.requiresClans?.().includes("Giovanni") && h.permanentTags?.includes("location"));

  it("[nec] goes only on a location you control, at +1 stealth", () => {
    const { s, e } = setup();
    const plays = ids(e).filter((i) => i.startsWith("play:Haunt:basic"));
    expect(plays.some((i) => i.includes("mine"))).toBe(true);
    expect(plays.some((i) => i.includes("theirs"))).toBe(false);
    choose(e, "play:Haunt:basic");
    const af = announced(s, e);
    expect(currentStealth(s, af.actionId)).toBe(1);
    expect(af.directed).toBe(false);
    finish(s, e);
    const card = s.seats[0]!.permanents.find((p) => p.card.id === "h")!;
    expect(card.tags).toContain("onCard:mine");
    expect(minion(s, "V1").blood).toBe(4);
  });

  it("a location can have only one Haunt", () => {
    const { s } = setup();
    const e = new VtesEngine(s, testRegistry);
    e.putPermanentInPlay({ card: { id: "old", name: "Haunt" }, seat: "Alice", controller: "Alice", attachTo: null, statics: {}, tags: ["Haunt", "onCard:mine"] } as never);
    expect(has(e, "play:Haunt:basic")).toBe(false);
  });

  /** Bob attacks Alice's location `mine`, on which her Haunt sits. */
  function attacked(on = "mine") {
    const s = game();
    const tf = s.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    s.seats[0]!.permanents.push(loc("mine"), loc("other", "Elysium"));
    const e = new VtesEngine(s, testRegistry);
    e.putPermanentInPlay({ card: { id: "h", name: "Haunt" }, seat: "Alice", controller: "Alice", attachTo: null, statics: {}, tags: ["Haunt", `onCard:${on}`] } as never);
    choose(e, "act:Forest of Shadows:mine:burn:W");
    return { s, e };
  }

  it("burning it fails an action directed at the attached location, without combat", () => {
    const { s, e } = attacked();
    expect(walk(e, "ability:Haunt:h:fail")).toBe(true);
    expect(e.decision()!.seat).toBe("Alice");
    choose(e, "ability:Haunt:h:fail");
    let combat = false;
    for (let i = 0; i < 60 && s.frames.some((f) => f.kind === "action"); i++) {
      combat ||= s.frames.some((f) => f.kind === "combat");
      pass(e);
    }
    expect(combat).toBe(false);
    expect(s.seats[0]!.permanents.some((p) => p.card.id === "mine")).toBe(true);
    expect(s.seats[0]!.permanents.some((p) => p.card.id === "h")).toBe(false);
  });

  it("is not offered for an action at another location", () => {
    const { e } = attacked("other");
    expect(walk(e, "ability:Haunt:")).toBe(false);
  });

  it("G00156 ANK 20260316 / LSJ 20041022: not while a block is being attempted", () => {
    const { s, e } = attacked();
    for (let i = 0; i < 16 && !has(e, "block:"); i++) pass(e);
    choose(e, "block:");
    let asked = false;
    for (let i = 0; i < 8 && e.decision() && !s.frames.some((f) => f.kind === "combat"); i++) {
      asked ||= e.decision()!.seat === "Alice";
      expect(has(e, "ability:Haunt:")).toBe(false);
      pass(e);
    }
    expect(asked).toBe(true);
  });

  // G00157 ANK 20221205 / ANK 20220118 / RTR 20180719 / LSJ 20041022 / ANK 20211015 / LSJ 20070219:
  // not applicable — how a failed action behaves afterwards is `failAction`'s, shared and tested with Ensconced (wave-476).

  it("[NEC] RBK / LSJ 20090324: Ⓓ burns a location, directed at its controller, never one requiring Giovanni", () => {
    expect(giovanni).toBeDefined();
    const { s } = setup();
    s.seats[1]!.permanents.push(loc("gio", giovanni![0]));
    const e = new VtesEngine(s, testRegistry);
    const plays = ids(e).filter((i) => i.startsWith("play:Haunt:superior"));
    expect(plays.some((i) => i.includes("theirs"))).toBe(true);
    expect(plays.some((i) => i.includes("mine"))).toBe(true);
    expect(plays.some((i) => i.includes("gio"))).toBe(false);
    choose(e, plays.find((i) => i.includes("theirs"))!);
    const af = announced(s, e);
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    finish(s, e);
    expect(s.seats[1]!.permanents.some((p) => p.card.id === "theirs")).toBe(false);
  });

  it("LSJ 20090324: burning your own location is undirected", () => {
    const { s, e } = setup();
    choose(e, ids(e).find((i) => i.startsWith("play:Haunt:superior") && i.includes(":mine:"))!);
    expect(announced(s, e).directed).toBe(false);
  });

  it("basic Necromancy cannot use the [NEC] burn", () => {
    const { s } = setup();
    minion(s, "V1").disciplines = { nec: "basic" };
    const e = new VtesEngine(s, testRegistry);
    expect(has(e, "play:Haunt:basic")).toBe(true);
    expect(has(e, "play:Haunt:superior")).toBe(false);
  });
});

describe("Hidden Pathways [100917]", () => {
  function play(mode: "basic" | "superior") {
    const s = game();
    s.seats[0]!.hand.push({ id: "p", name: "Hidden Pathways" });
    const e = new VtesEngine(s, testRegistry);
    choose(e, `play:Hidden Pathways:${mode}`);
    const af = announced(s, e);
    return { s, e, stealth: currentStealth(s, af.actionId) };
  }

  it("is a +1 stealth action only at superior, costs 1, and stays in play", () => {
    expect(play("basic").stealth).toBe(0);
    const { s, e, stealth } = play("superior");
    expect(stealth).toBe(1);
    finish(s, e);
    expect(s.seats[0]!.permanents.some((p) => p.card.id === "p")).toBe(true);
    expect(minion(s, "V1").blood).toBe(4);
  });

  it("a Methuselah may have only one", () => {
    const s = game();
    s.seats[0]!.hand.push({ id: "p", name: "Hidden Pathways" });
    const e = new VtesEngine(s, testRegistry);
    e.putPermanentInPlay({ card: { id: "old", name: "Hidden Pathways" }, seat: "Alice", controller: "Alice", attachTo: null, statics: {}, tags: ["Hidden Pathways"] } as never);
    expect(has(e, "play:Hidden Pathways")).toBe(false);
  });

  /** Alice has the card in play and announces `action`; returns its stealth. */
  function stealthOf(action: string, target: string, at?: { seat: number; id: string }) {
    const s = game();
    if (at) s.seats[at.seat]!.permanents.push(loc(at.id));
    const e = new VtesEngine(s, testRegistry);
    e.putPermanentInPlay({ card: { id: "p", name: "Hidden Pathways" }, seat: "Alice", controller: "Alice", attachTo: null,
      statics: { preyDirectedStealth: 1 }, tags: ["Hidden Pathways"] } as never);
    choose(e, action);
    const af = s.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    expect(af.target).toBe(target);
    return currentStealth(s, af.actionId);
  }

  it("+1 stealth on a non-bleed action directed at your prey only", () => {
    expect(stealthOf("act:Forest of Shadows:theirs:burn:V1", "Bob", { seat: 1, id: "theirs" })).toBe(1);
    expect(stealthOf("act:Forest of Shadows:carols:burn:V1", "Carol", { seat: 2, id: "carols" })).toBe(0);
    expect(stealthOf("bleed:V1", "Bob")).toBe(0);
  });

  it("any minion may burn it as a Ⓓ action", () => {
    const s = game();
    const tf = s.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    const e = new VtesEngine(s, testRegistry);
    e.putPermanentInPlay({ card: { id: "p", name: "Hidden Pathways" }, seat: "Alice", controller: "Alice", attachTo: null,
      statics: { preyDirectedStealth: 1 }, tags: ["Hidden Pathways"] } as never);
    choose(e, "act:Hidden Pathways:p");
    const af = s.frames.find((f) => f.kind === "action")!;
    if (af.kind !== "action") throw new Error("no action");
    expect(af.directed).toBe(true);
    finish(s, e);
    expect(s.seats[0]!.permanents.some((p) => p.card.id === "p")).toBe(false);
  });
});
