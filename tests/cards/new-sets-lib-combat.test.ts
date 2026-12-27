/**
 * Secrets of New York / Brazil — library combat cards: Chave de Braço,
 * Meia Lua, Hálito Negro. Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const combat = (s: GameState) => s.frames.find((f): f is CombatFrame => f.kind === "combat");
const dealt = (state: GameState, to: string) =>
  state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === to ? [e.amount] : []));

/** Alice's V1 bleeds, Bob's M blocks; Alice holds `card`. */
function table(card: string, v1: Partial<MinionState>, m: Partial<MinionState> = {}, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 9, strength: 1, disciplines: {}, ...v1 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 9, strength: 1, ...m });
  state.seats[0]!.hand = [{ id: "c1", name: card }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function walkTo(t: { state: GameState; engine: VtesEngine }, prefix: string, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!combat(t.state)) return false;
    runTrace(t.engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
function offered(t: ReturnType<typeof table>, prefix: string): boolean {
  return walkTo(t, prefix);
}
/** Play the first option with `prefix`, then run the combat out (passing, M striking by default). */
function play(t: ReturnType<typeof table>, prefix: string) {
  expect(walkTo(t, prefix), `${prefix} offered`).toBe(true);
  const dp = t.engine.decision()!;
  runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith(prefix))!.id]]);
  for (let i = 0; i < 120 && combat(t.state); i++) {
    const d = t.engine.decision();
    if (!d) break;
    runTrace(t.engine, [[d.seat, (d.options.find((o) => o.id === "pass") ?? d.options.find((o) => o.id === "press:end") ?? d.options[0]!).id]]);
  }
  return t.state;
}
const ash = (s: GameState) => (s.seats[0]!.ashHeap ?? []).map((c) => c.name);

describe("Chave de Braço — [pot] hand strike at +2; [POT] attaches at round end if close and more damage inflicted", () => {
  const N = "Chave de Braço";
  it("basic: a hand strike at +2 damage (strength 1 + 2)", () => {
    const s = play(table(N, { disciplines: { pot: "basic" } }), `play:${N}:basic:V1:`);
    expect(dealt(s, "M")).toEqual([3]);
    expect(find(s, "M").attached.some((p) => p.card.name === N)).toBe(false);
  });
  it("superior: more damage inflicted at close range puts the card on the opposing minion, -2 strength", () => {
    const s = play(table(N, { disciplines: { pot: "superior" }, strength: 2 }), `play:${N}:superior:V1:`);
    expect(dealt(s, "M")).toEqual([4]);
    const on = find(s, "M").attached.find((p) => p.card.name === N);
    expect(on?.statics.strength).toBe(-2);
    expect(ash(s)).not.toContain(N);
  });
  it("superior: NOT attached when the damage is not greater (equal), and the card goes to the ash heap", () => {
    const s = play(table(N, { disciplines: { pot: "superior" }, strength: 1 }, { strength: 3 }), `play:${N}:superior:V1:`);
    expect(dealt(s, "M")).toEqual([3]);
    expect(dealt(s, "V1")).toEqual([3]);
    expect(find(s, "M").attached.some((p) => p.card.name === N)).toBe(false);
    expect(ash(s)).toContain(N);
  });
  it("the attached minion may burn 2 blood to burn the card", () => {
    const t = table(N, { disciplines: { pot: "superior" }, strength: 2 });
    play(t, `play:${N}:superior:V1:`);
    const m = find(t.state, "M");
    expect(m.attached.some((p) => p.card.name === N)).toBe(true);
    // Bob's turn: the buy-off is offered to the attached vampire's controller.
    const opts = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
    const bob = threeSeatGame();
    const tf = bob.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    find(bob, "M").attached.push({ card: { id: "cb", name: N }, controller: "Alice", locked: false, usedThisPhase: false, statics: { strength: -2 }, tags: [N] });
    const e = new VtesEngine(bob, testRegistry);
    const id = opts(e).find((o) => o.startsWith(`ability:${N}:cb:buyoff`));
    expect(id, "buy-off offered").toBeDefined();
    const blood = find(bob, "M").blood;
    runTrace(e, [["Bob", id!]]);
    expect(find(bob, "M").attached.some((p) => p.card.name === N)).toBe(false);
    expect(find(bob, "M").blood).toBe(blood - 2);
  });
  it("needs Potence", () => {
    expect(offered(table(N, {}), `play:${N}:`)).toBe(false);
  });
});

describe("Meia Lua — [cel][pot] dodge or hand strike +1; superior dodge plus an additional hand strike at +2", () => {
  const N = "Meia Lua";
  const both = { cel: "basic", pot: "basic" } as const;
  it("basic hand strike at +1 damage", () => {
    const s = play(table(N, { disciplines: { ...both } }), `play:${N}:basic:V1:hand`);
    expect(dealt(s, "M")).toEqual([2]);
  });
  it("basic dodge: the opponent's strike does nothing", () => {
    const s = play(table(N, { disciplines: { ...both } }, { strength: 3 }), `play:${N}:basic:V1:dodge`);
    expect(dealt(s, "V1")).toEqual([]);
  });
  it("superior: dodges AND makes an additional hand strike at +2 damage", () => {
    const s = play(table(N, { disciplines: { cel: "superior", pot: "superior" } }, { strength: 3 }), `play:${N}:superior:V1:`);
    expect(dealt(s, "V1")).toEqual([]);
    expect(dealt(s, "M")).toEqual([3]);
  });
  it("needs BOTH Celerity and Potence (negative space)", () => {
    expect(offered(table(N, { disciplines: { cel: "basic" } }), `play:${N}:`)).toBe(false);
    expect(offered(table(N, { disciplines: { pot: "basic" } }), `play:${N}:`)).toBe(false);
    expect(offered(table(N, { disciplines: { ...both } }), `play:${N}:`)).toBe(true);
  });
  it("superior needs both at superior", () => {
    expect(offered(table(N, { disciplines: { cel: "superior", pot: "basic" } }), `play:${N}:superior`)).toBe(false);
  });
});

describe("Hálito Negro — [obl] or [tha] strike 2R and 1R on the retainers; superior 3R and 2R", () => {
  const N = "Hálito Negro";
  const retainer = (life: number) => (s: GameState) => {
    find(s, "M").attached.push({ card: { id: "ret", name: "Villein" }, controller: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: ["retainer"], life });
  };
  // "Requires" the path of Death and the Soul — a Sabbat vampire on that path.
  const onPath = { sect: "sabbat", path: "Death and the Soul" } as const;
  const lifeOf = (s: GameState) => find(s, "M").attached.find((p) => p.card.id === "ret")?.life;
  it.each(["obl", "tha"] as const)("[%s] basic: 2 damage on the minion and 1 on its retainer", (d) => {
    const s = play(table(N, { ...onPath, disciplines: { [d]: "basic" } }, {}, retainer(3)), `play:${N}:basic:V1:`);
    expect(dealt(s, "M")).toEqual([2]);
    expect(lifeOf(s)).toBe(2);
  });
  it.each(["obl", "tha"] as const)("[%s] superior: 3 damage and 2 on its retainer (long range reachable)", (d) => {
    const s = play(table(N, { ...onPath, disciplines: { [d]: "superior" } }, {}, retainer(3)), `play:${N}:superior:V1:`);
    expect(dealt(s, "M")).toEqual([3]);
    expect(lifeOf(s)).toBe(1);
  });
  it("costs 1 blood, and needs obl or tha (negative space)", () => {
    expect(offered(table(N, { ...onPath, disciplines: { pot: "basic" } }), `play:${N}:`)).toBe(false);
    // …nor without the path, however good the Discipline.
    expect(offered(table(N, { disciplines: { obl: "basic" } }), `play:${N}:`)).toBe(false);
    const t = table(N, { ...onPath, disciplines: { obl: "basic" } });
    const before = find(t.state, "V1").blood;
    play(t, `play:${N}:basic:V1:`);
    expect(find(t.state, "V1").blood).toBeLessThan(before);
  });
  it("a dodge spares the retainers", () => {
    const t = table(N, { ...onPath, disciplines: { obl: "basic" } }, { disciplines: { cel: "basic" } }, (st) => { retainer(3)(st); st.seats[1]!.hand = [{ id: "bd", name: "Dodge" }]; });
    expect(walkTo(t, `play:${N}:basic:V1:`)).toBe(true);
    const dp = t.engine.decision()!;
    runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith(`play:${N}:basic:V1:`))!.id]]);
    let dodged = false;
    for (let i = 0; i < 120 && combat(t.state); i++) {
      const d = t.engine.decision();
      if (!d) break;
      const dodge = d.seat === "Bob" ? d.options.find((o) => o.id.startsWith("play:Dodge")) : undefined;
      if (dodge) dodged = true;
      runTrace(t.engine, [[d.seat, (dodge ?? d.options.find((o) => o.id === "pass") ?? d.options[0]!).id]]);
    }
    expect(dodged, "Bob played Dodge").toBe(true);
    expect(dealt(t.state, "M")).toEqual([]);
    expect(lifeOf(t.state)).toBe(3);
  });
});
