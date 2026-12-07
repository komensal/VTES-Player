/**
 * Wave 176 — Condemnation: Betrayed / Doomed / Languid / Mute (100397-100400).
 *
 * Printed text, every version: "+1 stealth action. Condemnation.
 * [disc] Ⓓ Lock a younger vampire. [dai] Requires an infernal vampire. Ⓓ Put
 * this card on a ready minion. <effect> Burn all other condemnation cards on
 * this minion. [DAI] As [dai] above, and <rider>."
 * docs/condemnation-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { bleedAnnounceTax, vampireVotes, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAMES = ["Betrayed", "Doomed", "Languid", "Mute"] as const;
const LOCK_DISCIPLINE = { Betrayed: "ser", Doomed: "obf", Languid: "pre", Mute: "chi" } as const;
type Name = (typeof NAMES)[number];
const card = (n: Name) => `Condemnation: ${n}`;

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function start(hand: string[], actor: Partial<MinionState>, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 6, ...actor });
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `c${i}`, name }));
  state.seats[0]!.library = [];
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = ReturnType<typeof start>;
const plays = (t: T) => (t.engine.decision()?.options.map((o) => o.id) ?? []).filter((i) => i.startsWith("play:"));
const opt = (t: T, n: Name, level: string, variant: string, target: string, cardId = "c0") =>
  `play:${card(n)}:${level}:V1:${variant}:${target}:${cardId}`;
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function resolve(t: T, id: string) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}
const dai = { dai: "superior", ser: "basic", obf: "basic", pre: "basic", chi: "basic" } as const;
const attachedNames = (t: T, id: string) => find(t.state, id).attached.map((p) => p.card.name);

describe("Condemnation family — lock half ([ser] / [obf] / [pre] / [chi])", () => {
  for (const n of NAMES) {
    it(`${n}: locks a YOUNGER vampire, leaves nothing on it, and never an older one`, () => {
      const t = start([card(n)], { disciplines: { [LOCK_DISCIPLINE[n]]: "basic" } }, (s) => {
        find(s, "M").capacity = 4; // younger than V1 (9)
        find(s, "W").capacity = 11; // older
      });
      const offered = plays(t).filter((i) => i.includes(":lock:"));
      expect(offered.some((i) => i.includes(":lock:M:"))).toBe(true);
      expect(offered.some((i) => i.includes(":lock:W:"))).toBe(false);
      resolve(t, opt(t, n, "basic", "lock", "M"));
      expect(find(t.state, "M").locked).toBe(true);
      expect(attachedNames(t, "M")).toEqual([]);
      // Negative space: the older vampire was not touched.
      expect(find(t.state, "W").locked).toBe(false);
    });
  }
});

describe("LSJ 20011204-3: a multi-discipline card counts as requiring the discipline being used", () => {
  it("a vampire with only [ser] may lock (Betrayed) but not attach", () => {
    const t = start([card("Betrayed")], { infernal: true, disciplines: { ser: "basic" } });
    const offered = plays(t);
    expect(offered.some((i) => i.includes(":lock:"))).toBe(true);
    expect(offered.some((i) => i.includes(":attach:"))).toBe(false);
  });
  it("a vampire with only [dai] may attach but not lock", () => {
    const t = start([card("Betrayed")], { infernal: true, disciplines: { dai: "basic" } });
    const offered = plays(t);
    expect(offered.some((i) => i.includes(":attach:"))).toBe(true);
    expect(offered.some((i) => i.includes(":lock:"))).toBe(false);
  });
});

describe("PIB 20130704: the other discipline of the card is not required", () => {
  it("Mute: a [dai] vampire without [chi] still attaches", () => {
    const t = start([card("Mute")], { infernal: true, disciplines: { dai: "basic" } });
    expect(plays(t).filter((i) => i.includes(":attach:")).length).toBeGreaterThan(0);
  });
});

describe("Condemnation family — attach half ([dai] requires an infernal vampire)", () => {
  for (const n of NAMES) {
    it(`${n}: a non-infernal [dai] vampire is not offered the attach, an infernal one is`, () => {
      const plain = start([card(n)], { infernal: false, disciplines: { dai: "superior" } });
      expect(plays(plain).filter((i) => i.includes(":attach:"))).toEqual([]);
      const inf = start([card(n)], { infernal: true, disciplines: { dai: "basic" } });
      expect(plays(inf).filter((i) => i.includes(":attach:basic") || i.includes(":basic:V1:attach:")).length).toBeGreaterThan(0);
      // Basic [dai] has no superior version.
      expect(plays(inf).filter((i) => i.includes(":superior:"))).toEqual([]);
    });

    it(`${n}: goes on a READY minion of any Methuselah — never a torpid one`, () => {
      const t = start([card(n)], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
        find(s, "W").inTorpor = true;
      });
      const offered = plays(t).filter((i) => i.includes(":attach:"));
      expect(offered.some((i) => i.includes(":attach:M:"))).toBe(true);
      expect(offered.some((i) => i.includes(":attach:N:"))).toBe(true);
      expect(offered.some((i) => i.includes(":attach:W:"))).toBe(false);
    });

    it(`${n}: the card stays on the minion and is not burned as an ordinary action card`, () => {
      const t = start([card(n)], { infernal: true, disciplines: { dai: "basic" } });
      resolve(t, opt(t, n, "basic", "attach", "M"));
      expect(attachedNames(t, "M")).toEqual([card(n)]);
    });
  }

  it("Mute: goes on a ready VAMPIRE only, never an ally", () => {
    const t = start([card("Mute")], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
      s.seats[1]!.minions.push(makeMinion("AL", "Bob", { kind: "ally" }));
    });
    const offered = plays(t).filter((i) => i.includes(":attach:"));
    expect(offered.some((i) => i.includes(":attach:M:"))).toBe(true);
    expect(offered.some((i) => i.includes(":attach:AL:"))).toBe(false);
  });

  it("Betrayed: may go on a ready ALLY (\"a ready minion\")", () => {
    const t = start([card("Betrayed")], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
      s.seats[1]!.minions.push(makeMinion("AL", "Bob", { kind: "ally" }));
    });
    expect(plays(t).some((i) => i.includes(":attach:AL:"))).toBe(true);
  });

  it("burns all OTHER Condemnation cards on the minion, and nothing else", () => {
    const t = start([card("Doomed"), card("Languid")], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 9, blood: 6, infernal: true, disciplines: { dai: "basic" } }));
    });
    resolve(t, opt(t, "Doomed", "basic", "attach", "M", "c0"));
    expect(attachedNames(t, "M")).toEqual([card("Doomed")]);
    // Next turn's worth of play: V2 puts Languid on the same minion.
    runTrace(t.engine, [["Alice", `play:${card("Languid")}:basic:V2:attach:M:c1`]]);
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
    expect(attachedNames(t, "M")).toEqual([card("Languid")]);
    expect((t.state.seats[0]!.ashHeap ?? []).map((c) => c.name)).toContain(card("Doomed"));
  });
});

describe("Condemnation: Betrayed — bleed actions cost the attached minion +1 blood", () => {
  it("[dai]: +1 on any bleed, and an ally cannot pay it (so cannot bleed)", () => {
    const t = start([card("Betrayed")], { infernal: true, disciplines: { dai: "basic" } });
    resolve(t, opt(t, "Betrayed", "basic", "attach", "M"));
    const m = find(t.state, "M");
    expect(bleedAnnounceTax(m, "Alice")).toBe(1);
    expect(bleedAnnounceTax(m, "Carol")).toBe(1);
    expect(bleedAnnounceTax({ ...m, kind: "ally" }, "Alice")).toBe(Infinity);
    // Negative space: an unaffected minion pays nothing.
    expect(bleedAnnounceTax(find(t.state, "W"), "Alice")).toBe(0);
    expect(m.attached[0]!.statics.unlockBurnLibrary).toBeUndefined();
  });

  it("[DAI]: also burns the top library card of the minion's controller in their unlock phase", () => {
    const t = start([card("Betrayed")], { infernal: true, disciplines: dai });
    resolve(t, opt(t, "Betrayed", "superior", "attach", "M"));
    const entry = find(t.state, "M").attached[0]!;
    expect(entry.statics.bleedActionBloodTax).toBe(1);
    expect(entry.statics.unlockBurnLibrary).toBe(1);
    // Drive Bob's unlock phase: Bob (the minion's controller) burns, Alice does not.
    t.state.seats[1]!.library = [{ id: "b1", name: "Deflection" }, { id: "b2", name: "Deflection" }];
    t.state.seats[0]!.library = [{ id: "a1", name: "Deflection" }];
    for (let i = 0; i < 200 && t.state.seats[1]!.library.length === 2; i++) passive(t);
    expect(t.state.seats[1]!.library.map((c) => c.id)).toEqual(["b2"]);
    expect((t.state.seats[1]!.ashHeap ?? []).map((c) => c.id)).toContain("b1");
    expect(t.state.seats[0]!.library.map((c) => c.id)).toEqual(["a1"]);
  });
});

describe("Condemnation: Doomed — -1 stealth; [DAI] controller burns 1 pool when blocked", () => {
  it("[dai]: -1 stealth and no pool burn", () => {
    const t = start([card("Doomed")], { infernal: true, disciplines: { dai: "basic" } });
    resolve(t, opt(t, "Doomed", "basic", "attach", "M"));
    const s = find(t.state, "M").attached[0]!.statics;
    expect(s.stealth).toBe(-1);
    expect(s.blockedOwnPoolBurn).toBeUndefined();
  });

  it("ANK 20220116: [DAI] — the blocked minion's controller burns 1 pool at the block; the blocker's does not", () => {
    const t = start([card("Doomed")], { infernal: true, disciplines: dai });
    resolve(t, opt(t, "Doomed", "superior", "attach", "M"));
    const m = find(t.state, "M");
    expect(m.attached[0]!.statics).toMatchObject({ stealth: -1, blockedOwnPoolBurn: 1 });
    const bobPool = t.state.seats[1]!.pool;
    const alicePool = t.state.seats[0]!.pool;
    // M (Bob) acts and Alice's V1 blocks: the toll is Bob's.
    (t.engine as unknown as { chargeBlockedPoolTolls(af: unknown, b: string): void })
      .chargeBlockedPoolTolls({ acting: "M" }, "V1");
    expect(t.state.seats[1]!.pool).toBe(bobPool - 1);
    expect(t.state.seats[0]!.pool).toBe(alicePool);
  });
  // ANK 20211207, ANK 20210627, RTR 19991206, LSJ 20091125: not applicable —
  // they order SEVERAL "if blocked" effects; Doomed is one more toll in the
  // fixed-order block-toll loop (`chargeBlockedPoolTolls`), asserted above.
});

describe("Condemnation: Languid — -1 strength; [DAI] cannot press in combat", () => {
  it("[dai]: -1 strength, and the minion may still press", () => {
    const t = start([card("Languid")], { infernal: true, disciplines: { dai: "basic" } });
    resolve(t, opt(t, "Languid", "basic", "attach", "M"));
    const s = find(t.state, "M").attached[0]!.statics;
    expect(s.strength).toBe(-1);
    expect(s.cannotPress).toBeUndefined();
    const barred = (t.engine as unknown as { pressDirectionBarred(cf: unknown, side: string, c: boolean): boolean });
    const cf = { acting: "M", opposing: "V1" };
    expect(barred.pressDirectionBarred(cf, "acting", true)).toBe(false);
    expect(barred.pressDirectionBarred(cf, "acting", false)).toBe(false);
  });

  it("[DAI]: cannot press at all, either way — and the opponent still can", () => {
    const t = start([card("Languid")], { infernal: true, disciplines: dai });
    resolve(t, opt(t, "Languid", "superior", "attach", "M"));
    expect(find(t.state, "M").attached[0]!.statics).toMatchObject({ strength: -1, cannotPress: true });
    const barred = (t.engine as unknown as { pressDirectionBarred(cf: unknown, side: string, c: boolean): boolean });
    const cf = { acting: "M", opposing: "V1" };
    expect(barred.pressDirectionBarred(cf, "acting", true)).toBe(true);
    expect(barred.pressDirectionBarred(cf, "acting", false)).toBe(true);
    expect(barred.pressDirectionBarred(cf, "opposing", true)).toBe(false);
    expect(barred.pressDirectionBarred(cf, "opposing", false)).toBe(false);
  });
});

describe("Condemnation: Mute — -3 votes; [DAI] burns 1 blood after a referendum passes", () => {
  const rf = { callingMinion: null, variant: "political" } as never;

  it("PIB 20110802: only votes are reduced, not ballots (the for/against grants are untouched)", () => {
    const t = start([card("Mute")], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
      find(s, "M").title = "innerCircle"; // 4 votes
    });
    resolve(t, opt(t, "Mute", "basic", "attach", "M"));
    const r = vampireVotes(t.state, rf, find(t.state, "M"));
    expect(r.votes).toBe(1);
    expect(r.for).toBe(0);
    expect(r.against).toBe(0);
    // Negative space: another vampire with the same title keeps its votes.
    find(t.state, "W").title = "innerCircle";
    expect(vampireVotes(t.state, rf, find(t.state, "W")).votes).toBe(4);
  });

  it("ANK 20251125: net negative votes do not subtract from the tally (clamped at zero)", () => {
    const t = start([card("Mute")], { infernal: true, disciplines: { dai: "basic" } }, (s) => {
      find(s, "M").title = "prince"; // 2 votes, -3 → net -1
    });
    resolve(t, opt(t, "Mute", "basic", "attach", "M"));
    expect(vampireVotes(t.state, rf, find(t.state, "M")).votes).toBe(0);
    // Untitled: no title votes, still not negative.
    expect(vampireVotes(t.state, rf, find(t.state, "N")).votes).toBe(0);
  });
  // LSJ 20050221-2: the same ruling as ANK 20251125 (net negative votes) —
  // asserted above.

  it("[DAI]: the attached vampire burns 1 blood after a political referendum passes; [dai] does not", () => {
    for (const level of ["basic", "superior"] as const) {
      const t = start([card("Mute")], { infernal: true, disciplines: dai });
      resolve(t, opt(t, "Mute", level, "attach", "M"));
      const before = find(t.state, "M").blood;
      const engine = t.engine as unknown as { closeReferendumAftermath(): boolean };
      t.state.referendumAftermath = {
        depth: t.state.frames.length,
        actionId: "x",
        callingMinion: null,
        caller: "Alice",
        riders: [],
        lost: {},
      } as never;
      engine.closeReferendumAftermath();
      expect(find(t.state, "M").blood).toBe(level === "superior" ? before - 1 : before);
      // Negative space: a minion without the card loses nothing.
      expect(find(t.state, "W").blood).toBe(3);
    }
  });
});

describe("Condemnation: Mute [DAI] — a blood hunt referendum is a referendum (V5 glossary, p. 35)", () => {
  it("the blood hunt pass path burns 1 blood through the same helper as a political pass", () => {
    const t = start([card("Mute")], { infernal: true, disciplines: dai });
    resolve(t, opt(t, "Mute", "superior", "attach", "M"));
    const before = find(t.state, "M").blood;
    (t.engine as unknown as { burnBloodAfterReferendumPass(): void }).burnBloodAfterReferendumPass();
    expect(find(t.state, "M").blood).toBe(before - 1);
    expect(find(t.state, "W").blood).toBe(3);
  });
});
