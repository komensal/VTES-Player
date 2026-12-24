/**
 * Denial of Aphrodite's Favor (3.523, 100523):
 * "[dom][for] Cancel an action card a younger vampire plays that requires
 *  Presence [pre] as it is played. No cost is paid. Do not lock the acting
 *  vampire; that vampire cannot attempt the same action again this turn.
 *  [DOM][FOR] Cancel an action modifier or combat card a younger vampire
 *  plays that requires Presence [pre] as it is played. No cost is paid."
 * Rulings: G00058 (cancel), G00061 (cancel an action: not performed; ANK
 * 20200813-2 covers every action card incl. political), G00062 (cancel as a
 * reaction must be immediate). Where G00061 says the minion is free to
 * attempt the same action again, this card's own text overrides it (Golden
 * Rule): it cannot.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const denial = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Denial of Aphrodite's Favor:"));

function table(o: { hand: string[]; aliceCap?: number | undefined; bobCap?: number; denialLevel?: "basic" | "superior"; alicePre?: boolean; bobBoth?: boolean; aliceDisc?: Record<string, string> }) {
  const state = threeSeatGame();
  state.seats[0]!.hand = o.hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = [{ id: "b0", name: "Denial of Aphrodite's Favor" }];
  Object.assign(v1(state), { blood: 5, capacity: o.aliceCap ?? 5, disciplines: o.aliceDisc ?? (o.alicePre === false ? { dom: "basic" } : { pre: "superior" }), bleedAmount: 1 });
  Object.assign(w(state), {
    blood: 6, capacity: o.bobCap ?? 8,
    disciplines: o.bobBoth === false ? { dom: o.denialLevel ?? "basic" } : { dom: o.denialLevel ?? "basic", for: o.denialLevel ?? "basic" },
  });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const passTo = (e: VtesEngine, want: (x: string) => boolean, max = 40): string | undefined => {
  for (let i = 0; i < max; i++) {
    const hit = ids(e).find(want);
    if (hit) return hit;
    const dp = e.decision();
    if (!dp) return undefined;
    runTrace(e, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  return undefined;
};

/** Alice plays `name`; her own as-played pass is made, so Bob is asked next. */
function aliceplays(t: ReturnType<typeof table>, name: string) {
  const id = ids(t.engine).find((x) => x.startsWith(`play:${name}:`));
  if (!id) throw new Error(`${name} not offered: ${ids(t.engine).join(" ")}`);
  runTrace(t.engine, [["Alice", id]]);
  if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
}

const aliceMoves = (t: ReturnType<typeof table>) => aliceplays(t, "Intimidation");

describe("Denial of Aphrodite's Favor — action card (basic)", () => {
  it("is offered against a younger vampire's Presence action card as it is played", () => {
    const t = table({ hand: ["Intimidation"] });
    aliceMoves(t);
    expect(denial(t.engine).length).toBeGreaterThan(0);
  });

  it("G00061: cancels the action — no bleed, no cost paid, actor not locked; the card cannot be played again this turn", () => {
    const t = table({ hand: ["Intimidation", "Intimidation"] });
    const poolBefore = t.state.seats[1]!.pool;
    const bloodBefore = v1(t.state).blood;
    aliceMoves(t);
    runTrace(t.engine, [["Bob", denial(t.engine)[0]!]]);
    for (let i = 0; i < 4 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (!dp.options.some((o) => o.id === "pass")) break;
      runTrace(t.engine, [[dp.seat, "pass"]]);
    }
    expect(t.state.seats[1]!.pool).toBe(poolBefore); // nothing bled
    expect(v1(t.state).blood).toBe(bloodBefore); // no cost paid
    expect(v1(t.state).locked).toBe(false); // not locked
    // Back at Alice's own decision (so the fixture can offer it) ...
    for (let i = 0; i < 20 && !ids(t.engine).includes("bleed:V1") && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    expect(ids(t.engine)).toContain("bleed:V1");
    // ... this card's text overrides G00061's "free to attempt it again": barred this turn.
    expect(ids(t.engine).some((x) => x.startsWith("play:Intimidation:"))).toBe(false);
  });

  it("is not offered against an older (or equal-capacity) vampire, nor against a card that does not require Presence", () => {
    const older = table({ hand: ["Intimidation"], aliceCap: 9 });
    aliceMoves(older);
    expect(denial(older.engine)).toEqual([]);
    const equal = table({ hand: ["Intimidation"], aliceCap: 8 });
    aliceMoves(equal);
    expect(denial(equal.engine)).toEqual([]);
    const young = table({ hand: ["Intimidation"], aliceCap: 7 });
    aliceMoves(young);
    expect(denial(young.engine).length).toBeGreaterThan(0); // positive control
  });

  it("is not offered against an action card that does not require Presence (Dominate Kine, [dom])", () => {
    const t = table({ hand: ["Dominate Kine"], alicePre: false });
    aliceplays(t, "Dominate Kine");
    expect(denial(t.engine)).toEqual([]);
    // positive control: the same table with a Presence action IS answered
    const p = table({ hand: ["Intimidation"] });
    aliceMoves(p);
    expect(denial(p.engine).length).toBeGreaterThan(0);
  });

  it("needs both [dom] and [for]", () => {
    const t = table({ hand: ["Intimidation"], bobBoth: false });
    aliceMoves(t);
    expect(denial(t.engine)).toEqual([]);
  });

  it("is not offered against a plain bleed (no action card)", () => {
    const t = table({ hand: [] });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    expect(passTo(t.engine, (x) => x.startsWith("play:Denial of Aphrodite's Favor:"), 12)).toBeUndefined();
  });
});

describe("Denial of Aphrodite's Favor — control and superior modifier", () => {
  it("control: without the cancel the same action bleeds (pool drops, actor locks)", () => {
    const t = table({ hand: ["Intimidation"] });
    const poolBefore = t.state.seats[1]!.pool;
    aliceMoves(t);
    for (let i = 0; i < 12 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
      if (t.state.seats[1]!.pool < poolBefore) break;
    }
    expect(t.state.seats[1]!.pool).toBeLessThan(poolBefore);
  });

  it("[DOM][FOR] cancels an action modifier a younger Presence vampire plays, no cost paid; not an older one's, not at basic, not a non-Presence one", () => {
    const run = (o: { aliceCap?: number; level: "basic" | "superior"; mod?: string; disc?: Record<string, string> }) => {
      const mod = o.mod ?? "Aire of Elation";
      const t = table({ hand: [mod], aliceCap: o.aliceCap, denialLevel: o.level, ...(o.disc ? { aliceDisc: o.disc } : {}) });
      runTrace(t.engine, [["Alice", "bleed:V1"]]);
      for (let i = 0; i < 6 && !ids(t.engine).some((x) => x.startsWith(`play:${mod}:`)); i++) {
        const dp = t.engine.decision();
        if (!dp) break;
        runTrace(t.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
      }
      const play = ids(t.engine).find((x) => x.startsWith(`play:${mod}:`));
      if (!play) throw new Error(`${mod} not offered: ${ids(t.engine).join(" ")}`);
      runTrace(t.engine, [["Alice", play]]);
      if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
      return t;
    };
    const yes = run({ level: "superior" });
    const id = denial(yes.engine).find((x) => x.includes("modifier"));
    expect(id).toBeDefined();
    const from = yes.state.eventLog.length;
    runTrace(yes.engine, [["Bob", id!]]);
    for (let i = 0; i < 6 && yes.engine.decision(); i++) {
      const dp = yes.engine.decision()!;
      runTrace(yes.engine, [[dp.seat, dp.options.some((o) => o.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    const refunded = (yes.state.eventLog.slice(from) as Array<{ type: string; minion?: string; amount?: number }>)
      .filter((e) => e.type === "BloodGained" && e.minion === "V1" && e.amount === 1).length;
    expect(refunded).toBe(1); // "No cost is paid": Aire of Elation's 1 blood came back
    expect(denial(run({ level: "superior", aliceCap: 9 }).engine)).toEqual([]);
    expect(denial(run({ level: "basic" }).engine).filter((x) => x.includes("modifier"))).toEqual([]);
    // Changeling ([vic]) requires no Presence: not cancellable by this card.
    expect(denial(run({ level: "superior", mod: "Changeling", disc: { vic: "basic" } }).engine)).toEqual([]);
  });
});

/** Alice (younger) bleeds, Bob blocks; then Alice is at her strike choice with Majesty. */
function combatTable(o: { aliceCap?: number; level: "basic" | "superior" }) {
  const t = table({ hand: ["Majesty"], aliceCap: o.aliceCap, denialLevel: o.level });
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 20 && !ids(t.engine).includes("block:W"); i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    runTrace(t.engine, [[dp.seat, dp.options.some((x) => x.id === "pass") ? "pass" : dp.options[0]!.id]]);
  }
  runTrace(t.engine, [["Bob", "block:W"]]);
  for (let i = 0; i < 20 && !ids(t.engine).some((x) => x.startsWith("play:Majesty:")); i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    const next = dp.options.find((x) => x.id === "pass" || x.id.startsWith("range:") || x.id === "strike:hand")?.id ?? dp.options[0]!.id;
    runTrace(t.engine, [[dp.seat, next]]);
  }
  const play = ids(t.engine).find((x) => x.startsWith("play:Majesty:"));
  if (!play) throw new Error("fixture did not reach Alice's strike choice: " + ids(t.engine).join(" "));
  const blood = v1(t.state).blood;
  runTrace(t.engine, [["Alice", play]]);
  if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
  return { ...t, blood };
}

describe("Denial of Aphrodite's Favor — superior combat card", () => {
  const refunds = (t: ReturnType<typeof combatTable>, from: number) =>
    (t.state.eventLog as Array<{ type: string; minion?: string; amount?: number }>)
      .slice(from).filter((e) => e.type === "BloodGained" && e.minion === "V1" && e.amount === 1).length;
  const step = (t: ReturnType<typeof combatTable>) => {
    for (let i = 0; i < 6 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      runTrace(t.engine, [[dp.seat, dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
  };

  it("[DOM][FOR] cancels a combat card a younger Presence vampire plays; its cost is not paid", () => {
    const t = combatTable({ level: "superior" });
    const id = denial(t.engine).find((x) => x.includes("combat"));
    expect(id).toBeDefined();
    expect(v1(t.state).blood).toBeLessThan(t.blood); // Majesty's blood was paid as it was played
    const from = t.state.eventLog.length;
    runTrace(t.engine, [["Bob", id!]]);
    step(t);
    expect(refunds(t, from)).toBe(1); // "No cost is paid": the blood came back
  });

  it("control: left alone, the same Majesty is not refunded", () => {
    const t = combatTable({ level: "superior" });
    const from = t.state.eventLog.length;
    step(t);
    expect(refunds(t, from)).toBe(0);
  });

  it("is not offered against a combat card that does not require Presence (Flesh Bond, [ani])", () => {
    const t = table({ hand: ["Flesh Bond"], aliceDisc: { ani: "basic" }, denialLevel: "superior" });
    runTrace(t.engine, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 20 && !ids(t.engine).includes("block:W"); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      runTrace(t.engine, [[dp.seat, dp.options.some((x) => x.id === "pass") ? "pass" : dp.options[0]!.id]]);
    }
    runTrace(t.engine, [["Bob", "block:W"]]);
    for (let i = 0; i < 20 && !ids(t.engine).some((x) => x.startsWith("play:Flesh Bond:")); i++) {
      const dp = t.engine.decision();
      if (!dp) break;
      runTrace(t.engine, [[dp.seat, dp.options.find((x) => x.id === "pass" || x.id.startsWith("range:") || x.id === "strike:hand")?.id ?? dp.options[0]!.id]]);
    }
    const play = ids(t.engine).find((x) => x.startsWith("play:Flesh Bond:"));
    expect(play).toBeDefined();
    runTrace(t.engine, [["Alice", play!]]);
    if (t.engine.decision()?.seat === "Alice") runTrace(t.engine, [["Alice", "pass"]]);
    expect(denial(t.engine)).toEqual([]);
  });

  it("is not offered against an older vampire's combat card, nor at basic", () => {
    expect(denial(combatTable({ level: "superior", aliceCap: 9 }).engine)).toEqual([]);
    expect(denial(combatTable({ level: "basic" }).engine).filter((x) => x.includes("combat"))).toEqual([]);
  });
});
