/**
 * Wave 159 — Blood of Acid (100203), rebuilt from the printed text
 * (docs/blood-of-acid-design.md). The spec was a stub: `usable: []`, a fixed
 * 1-damage `reflectDamage` whose reader needed a param nobody set, no [VIC],
 * no close-range / before-strikes gate.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
  for (let i = 0; i < 10 && t.engine.decision()?.window === "card.asPlayed"; i++) passive(t);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};
const acid = (o: string) => o.startsWith("play:Blood of Acid:");

function fight(v1: Partial<MinionState>, w: Partial<MinionState> = {}, hand = 1): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = Array.from({ length: hand }, (_, i) => ({ id: `ba${i}`, name: "Blood of Acid" }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, strength: 0, disciplines: { vic: "basic" }, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, strength: 2, locked: false, disciplines: {}, ...w });
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  // The block resolves through the action windows; stop at the first combat window.
  for (let i = 0; i < 12 && t.engine.decision()?.window !== "combat.beforeRange"; i++) passive(t);
  return t;
}

const cfOf = (t: T) => t.state.frames.find((f) => f.kind === "combat") as any;
const pick = (mode: "basic" | "superior") => (o: string) => o.startsWith(`play:Blood of Acid:${mode}`);

describe("Blood of Acid — usable window", () => {
  it("is not offered before range is determined, but is offered at close range before strikes", () => {
    const t = fight({});
    expect(t.engine.decision()!.window).toBe("combat.beforeRange");
    expect(ids(t).some(acid)).toBe(false);
    const hit = until(t, acid)!;
    expect(hit).toBeDefined();
    expect(t.engine.decision()!.window).toBe("combat.beforeStrikes");
    expect(cfOf(t).range).toBe("close");
  });
  it("is not offered once strikes are being chosen (negative)", () => {
    const t = fight({});
    until(t, acid);
    // pass the before-strikes window, then it must never come back this round
    passive(t);
    expect(everOffered(t, acid)).toBe(false);
  });
  it("is never offered at long range", () => {
    const t = fight({});
    cfOf(t).range = "long";
    expect(everOffered(t, acid)).toBe(false);
  });
  it("one per vampire per round: a second copy is not offered in the same round", () => {
    const t = fight({ blood: 8 }, {}, 2);
    take(t, acid);
    expect(ids(t).some(acid)).toBe(false);
  });
});

describe("Blood of Acid [vic] — environmental damage equal to the damage inflicted", () => {
  it("W's 2-damage hand strike on V1 reflects 2 on W (positive)", () => {
    const t = fight({});
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    settle(t);
    // V1 took 2 (mended, blood spent); W took 2 reflected; V1 itself struck 0.
    expect(find(t.state, "W").blood).toBe(wStart - 2);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
  it("scales with the damage: strength 3 reflects 3", () => {
    const t = fight({}, { strength: 3 });
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(wStart - 3);
  });
  it("reflects nothing when the card is not played (control)", () => {
    const t = fight({});
    const wStart = find(t.state, "W").blood;
    settle(t);
    expect(find(t.state, "W").blood).toBe(wStart);
  });
  it("reflects nothing when no damage is inflicted (strength 0)", () => {
    const t = fight({}, { strength: 0 });
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(wStart);
  });
  it("the reflected damage is NOT aggravated at [vic]: the vampire is not sent to torpor", () => {
    const t = fight({}, { blood: 6, strength: 2 });
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
    expect(find(t.state, "W").blood).toBe(4);
  });
  it("damage the wielder deals itself is not reflected: only the foe's strike damage counts", () => {
    const t = fight({ strength: 2 }, { strength: 0 });
    const v1Start = find(t.state, "V1").blood;
    take(t, pick("basic"));
    settle(t);
    // V1 strikes W for 2; W strikes for 0, so nothing is reflected.
    expect(find(t.state, "W").blood).toBe(6 - 2);
    expect(find(t.state, "V1").blood).toBe(v1Start - 2 /* the card's own cost */);
  });
});

describe("Blood of Acid [VIC] — as above, but aggravated", () => {
  it("the reflected damage is aggravated: the opposing vampire goes to torpor", () => {
    const t = fight({ disciplines: { vic: "superior" } });
    take(t, pick("superior"));
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(true);
  });
  it("the same fixture at [vic] does not torpor (negative control)", () => {
    const t = fight({ disciplines: { vic: "superior" } });
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
});

describe("Blood of Acid — rulings", () => {
  it("[RTR 19970630] environmental damage is not counted: a reflected packet does not reflect back", () => {
    // Both play it. Each takes 2 strike damage + 2 reflected = 4; a reflected
    // packet that reflected again would cost more.
    const t = fight({ strength: 2, blood: 8 }, { strength: 2, blood: 8, disciplines: { vic: "basic" } });
    t.state.seats[1]!.hand = [{ id: "ba-w", name: "Blood of Acid" }];
    take(t, pick("basic"));
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "W").blood).toBe(8 - 2 /* own cost */ - 2 - 2);
    expect(find(t.state, "V1").blood).toBe(8 - 2 /* own cost */ - 2 - 2);
  });
  it("[PIB 20150426] applied even if the wielder goes to torpor from the opposing strike", () => {
    const t = fight({ blood: 4 }, { strength: 3 });
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    settle(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "W").blood).toBe(wStart - 3);
  });
  it("[ANK] the target prevents the reflected damage AFTER the strikes' damage is resolved", () => {
    const t = fight({}, { disciplines: { for: "basic" } });
    t.state.seats[1]!.hand = [{ id: "soak", name: "Soak" }];
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    // While V1's packet (W's strike) is being resolved, W has nothing to
    // prevent: the reflected packet does not exist until that damage landed.
    const hit = until(t, (o) => o.startsWith("play:Soak"));
    expect(hit).toBeDefined();
    expect(find(t.state, "V1").blood).toBeLessThan(6);
    expect(find(t.state, "W").blood).toBe(wStart);
    runTrace(t.engine, [[t.engine.decision()!.seat, hit!]]);
    settle(t);
    // Soak prevented the 2 reflected points; nothing else touched W.
    expect(find(t.state, "W").blood).toBe(wStart);
  });
  it("[ANK 20200517-2] one Soak cannot prevent both the strike damage and the Blood of Acid damage", () => {
    const t = fight({ strength: 2 }, { disciplines: { for: "basic" } });
    t.state.seats[1]!.hand = [{ id: "soak1", name: "Soak" }, { id: "soak2", name: "Soak" }];
    const wStart = find(t.state, "W").blood;
    take(t, pick("basic"));
    // V1 (acting) strikes W for 2: W's Soak prevents that packet ...
    const first = until(t, (o) => o.startsWith("play:Soak"))!;
    runTrace(t.engine, [[t.engine.decision()!.seat, first]]);
    // ... and a second Soak this round is not allowed (one each round), so
    // the reflected packet W then takes cannot be prevented by it.
    expect(everOffered(t, (o) => o.startsWith("play:Soak"))).toBe(false);
    settle(t);
    expect(find(t.state, "W").blood).toBe(wStart - 2);
  });
  it("[VIC] the aggravated reflection cannot be prevented by Soak (non-aggravated only)", () => {
    const t = fight({ disciplines: { vic: "superior" } }, { disciplines: { for: "basic" } });
    t.state.seats[1]!.hand = [{ id: "soak", name: "Soak" }];
    take(t, pick("superior"));
    expect(everOffered(t, (o) => o.startsWith("play:Soak"))).toBe(false);
    expect(find(t.state, "W").inTorpor).toBe(true);
  });
});
