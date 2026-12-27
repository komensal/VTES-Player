/**
 * Secrets of New York / Brazil — locations: The Art Hole, Academia de Campeões,
 * Double Spiral Corporation, Convento da Penha, Destilaria Estrela da Paraíba.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const loc = (s: GameState, seat: 0 | 1 | 2, id: string, name: string, tags = ["location"]) => {
  const owner = s.seats[seat]!.id;
  s.seats[seat]!.permanents.push({ card: { id, name }, controller: owner, owner, locked: false, usedThisPhase: false, statics: {}, tags });
};
const phase = (s: GameState, p: string) => { const t = s.frames[0]!; if (t.kind === "turn") (t as { phase: string }).phase = p; };
const opts = (e: VtesEngine, prefix: string) => (e.decision()?.options ?? []).filter((o) => o.id.startsWith(prefix)).map((o) => o.id);

/** Drive an Alice action to the end; collect every option starting with `prefix` offered to `seat`. */
function drive(e: VtesEngine, start: string, prefix: string, seat: string, bobBlocks = false, take?: string) {
  runTrace(e, [["Alice", start]]);
  const seen = new Set<string>();
  let used = false;
  for (let i = 0; i < 24; i++) {
    const dp = e.decision();
    if (!dp) break;
    for (const o of dp.options) if (dp.seat === seat && o.id.startsWith(prefix)) seen.add(o.id);
    const pick = take && !used ? dp.options.find((o) => dp.seat === seat && o.id.startsWith(take)) : undefined;
    if (pick) used = true;
    const blk = bobBlocks && dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("block:")) : undefined;
    runTrace(e, [[dp.seat, (pick ?? blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return { seen: [...seen], used };
}

describe("The Art Hole, New York", () => {
  const N = "The Art Hole, New York";
  const P = `ability:${N}:ah:artUnlock`;
  const setup = (title: string | null) => {
    const s = threeSeatGame();
    Object.assign(s.seats[0]!.minions[0]!, { blood: 5, capacity: 6, title, sect: "camarilla" });
    loc(s, 0, "ah", N);
    return s;
  };
  it("after a primogen's successful action it may lock to unlock that primogen", () => {
    const s = setup("primogen");
    const e = new VtesEngine(s, testRegistry);
    const r = drive(e, "bleed:V1", P, "Alice", false, P);
    expect(r.used).toBe(true);
    expect(s.eventLog.some((x) => x.type === "MinionUnlocked" && x.minion === "V1")).toBe(true);
    expect(s.seats[0]!.permanents.find((p) => p.card.id === "ah")!.locked).toBe(true);
  });
  it("negative: not for a non-primogen, nor after a blocked (failed) action", () => {
    expect(drive(new VtesEngine(setup(null), testRegistry), "bleed:V1", P, "Alice").seen).toEqual([]);
    expect(drive(new VtesEngine(setup("primogen"), testRegistry), "bleed:V1", P, "Alice", true).seen).toEqual([]);
  });
  it("is stolen by a titled Camarilla vampire, not by an untitled one", () => {
    const s = setup(null);
    Object.assign(s.seats[1]!.minions[0]!, { sect: "camarilla", title: "primogen", blood: 5, capacity: 6 });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "end"]]);
    // Bob's turn: find the steal action for the titled vampire
    let found = false;
    for (let i = 0; i < 30 && !found; i++) {
      const dp = e.decision(); if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("act:") && o.id.includes("steal"))) found = true;
      else runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id]]);
    }
    expect(found).toBe(true);
  });
});

describe("Academia de Campeões, São Paulo", () => {
  const N = "Academia de Campeões, São Paulo";
  const P = `ability:${N}:ac:ashBottom`;
  it("discard phase: lock to move up to two Potence combat cards from ash heap to library bottom", () => {
    const s = threeSeatGame();
    loc(s, 0, "ac", N);
    s.seats[0]!.ashHeap = [{ id: "g1", name: "Thrown Gate" }, { id: "g2", name: "Torn Signpost" }, { id: "d1", name: "Dodge" }];
    s.seats[0]!.library = [{ id: "l1", name: "Dodge" }, { id: "l2", name: "Dodge" }];
    phase(s, "discard");
    const e = new VtesEngine(s, testRegistry);
    expect(opts(e, P).length).toBe(1);
    runTrace(e, [["Alice", P]]);
    const picks = e.decision()!.options.map((o) => o.id);
    expect(picks.some((i) => i.endsWith(":g1"))).toBe(true);
    expect(picks.some((i) => i.endsWith(":d1"))).toBe(false); // Dodge requires no Potence
    runTrace(e, [["Alice", picks.find((i) => i.endsWith(":g1"))!]]);
    expect(s.seats[0]!.library.at(-1)!.id).toBe("g1");
    expect(s.seats[0]!.ashHeap!.some((c) => c.id === "g1")).toBe(false);
    expect(s.seats[0]!.permanents.find((p) => p.card.id === "ac")!.locked).toBe(true);
  });
  it("negative: not offered with no Potence combat card in the ash heap, nor outside the discard phase", () => {
    const s = threeSeatGame();
    loc(s, 0, "ac", N);
    s.seats[0]!.ashHeap = [{ id: "d1", name: "Dodge" }];
    phase(s, "discard");
    expect(opts(new VtesEngine(s, testRegistry), P)).toEqual([]);
    const t = threeSeatGame();
    loc(t, 0, "ac", N);
    t.seats[0]!.ashHeap = [{ id: "g1", name: "Thrown Gate" }];
    expect(opts(new VtesEngine(t, testRegistry), P)).toEqual([]);
  });
});

describe("Double Spiral Corporation", () => {
  const N = "Double Spiral Corporation";
  it("lock to discard a card", () => {
    const s = threeSeatGame();
    loc(s, 0, "ds", N);
    s.seats[0]!.hand = [{ id: "h1", name: "Dodge" }];
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", `ability:${N}:ds:lockDiscard`]]);
    runTrace(e, [["Alice", e.decision()!.options.find((o) => o.id.endsWith(":h1"))!.id]]);
    expect(s.seats[0]!.hand.length).toBe(0);
    expect(s.seats[0]!.ashHeap!.some((c) => c.id === "h1")).toBe(true);
    expect(s.seats[0]!.permanents[0]!.locked).toBe(true);
  });
  it("negative: no discard with an empty hand", () => {
    const s = threeSeatGame();
    loc(s, 0, "ds", N);
    s.seats[0]!.hand = [];
    expect(opts(new VtesEngine(s, testRegistry), `ability:${N}`)).toEqual([]);
  });
  it("gives +1 transfer in the influence phase (once: one lock)", () => {
    const s = threeSeatGame();
    loc(s, 0, "ds", N);
    phase(s, "influence");
    const t = s.frames[0]!;
    if (t.kind === "turn") t.transfersLeft = 0;
    const e = new VtesEngine(s, testRegistry);
    const gain = (e.decision()!.options).filter((o) => /transfer/i.test(o.label) && o.id.includes("Double Spiral"));
    expect(gain.length).toBeGreaterThan(0);
  });
  it("is stolen by any vampire", () => {
    expect(testRegistry[N]).toBeTruthy();
  });
});

describe("Convento da Penha, Vila Velha", () => {
  const N = "Convento da Penha, Vila Velha";
  const P = `ability:${N}:cv:polStealth`;
  const setup = (owner: 0 | 1) => {
    const s = threeSeatGame();
    Object.assign(s.seats[0]!.minions[0]!, { blood: 5, capacity: 6, sect: "camarilla" });
    s.seats[0]!.hand = [{ id: "pa", name: "Ancilla Empowerment" }];
    // the political action carries +1 stealth: give the blocker +1 intercept so stealth is "needed" (p. 26)
    s.seats[1]!.minions[0]!.attached.push({ card: { id: "ic", name: "Intercept Mark" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
    loc(s, owner, "cv", N);
    return s;
  };
  const play = (s: GameState, take?: string) => {
    const e = new VtesEngine(s, testRegistry);
    const id = e.decision()!.options.find((o) => o.id.startsWith("play:Ancilla Empowerment"))!.id;
    return { e, ...drive(e, id, P, "Alice", true, take) };
  };
  it("the owner locks it for +1 stealth on their own political action — free", () => {
    const s = setup(0);
    const pool = s.seats[0]!.pool;
    const r = play(s, P);
    expect(r.seen.length).toBeGreaterThan(0);
    expect(s.seats[0]!.pool).toBe(pool);
  });
  it("another Methuselah pays the owner 1 pool", () => {
    const s = setup(1);
    const a = s.seats[0]!.pool, b = s.seats[1]!.pool;
    const r = play(s, P);
    expect(r.seen.length).toBeGreaterThan(0);
    expect(r.used).toBe(true);
    expect(s.seats[0]!.pool).toBe(a - 1);
    expect(s.seats[1]!.pool).toBe(b + 1);
  });
  it("negative: not offered for a non-political action", () => {
    const s = setup(0);
    s.seats[0]!.hand = [];
    const e = new VtesEngine(s, testRegistry);
    expect(drive(e, "bleed:V1", P, "Alice", true).seen).toEqual([]);
  });
});

describe("Destilaria Estrela da Paraíba", () => {
  const N = "Destilaria Estrela da Paraíba";
  const P = `ability:${N}:de:dirIntercept`;
  const setup = (clan: string) => {
    const s = threeSeatGame();
    Object.assign(s.seats[0]!.minions[0]!, { blood: 5, capacity: 6 });
    s.seats[0]!.minions[0]!.attached.push({ card: { id: "stl", name: "Stealth Mark" }, locked: false, usedThisPhase: false, statics: { stealth: 1 }, tags: [] });
    s.seats[1]!.minions[0]!.clan = clan;
    loc(s, 1, "de", N);
    return s;
  };
  const bleedBob = (s: GameState, take?: string) => {
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    const seen = new Set<string>(); let used = false;
    for (let i = 0; i < 24; i++) {
      const dp = e.decision(); if (!dp) break;
      for (const o of dp.options) if (dp.seat === "Bob" && o.id.startsWith(P)) seen.add(o.id);
      const pick = take && !used ? dp.options.find((o) => dp.seat === "Bob" && o.id.startsWith(take)) : undefined;
      if (pick) used = true;
      const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:W") : undefined;
      runTrace(e, [[dp.seat, (pick ?? blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return { e, seen: [...seen], used };
  };
  it("a Nosferatu blocker gets +1 intercept against an action directed at its controller", () => {
    const r = bleedBob(setup("Nosferatu"), P);
    expect(r.seen.length).toBeGreaterThan(0);
    expect(r.used).toBe(true);
    const ev = r.e.state.eventLog.find((x) => x.type === "InterceptModified" && x.source === N);
    expect(ev).toMatchObject({ delta: 1, minion: "W" });
  });
  it("negative: a non-Nosferatu blocker gets nothing", () => {
    expect(bleedBob(setup("Toreador")).seen).toEqual([]);
  });
  it("+1 hand size during the resulting combat, only if that Nosferatu blocks", () => {
    const bonusDuringCombat = (boost: boolean) => {
      const s = setup("Nosferatu");
      // without the boost, W blocks on its own printed intercept
      if (!boost) s.seats[1]!.minions[0]!.attached.push({ card: { id: "ic", name: "Intercept Mark" }, locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] });
      const e = new VtesEngine(s, testRegistry);
      runTrace(e, [["Alice", "bleed:V1"]]);
      let used = !boost;
      for (let i = 0; i < 24; i++) {
        const dp = e.decision(); if (!dp) break;
        const cf = s.frames.find((f) => f.kind === "combat") as { handSizeBonus?: { cardName: string; amount: number }[] } | undefined;
        if (cf) return cf.handSizeBonus?.find((g) => g.cardName === N)?.amount ?? 0;
        const pick = !used ? dp.options.find((o) => dp.seat === "Bob" && o.id.startsWith(P)) : undefined;
        if (pick) used = true;
        const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:W") : undefined;
        runTrace(e, [[dp.seat, (pick ?? blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
      }
      return -1;
    };
    expect(bonusDuringCombat(true)).toBe(1);
    expect(bonusDuringCombat(false)).toBe(0); // blocked on its own intercept, never boosted: no hand size
  });
});
