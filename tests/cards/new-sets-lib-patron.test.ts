/**
 * Secrets of New York / Brazil — Palavra Sagrada (Caitiff patron) and Lambreta
 * (vehicle that lowers a blocker's intercept). Texts: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

/** Alice bleeds Bob with V1; Bob blocks with his first minion. Collect Alice's ability options on the way. */
function bleedBlocked(tweak: (s: GameState) => void, prefix: string, take?: string) {
  const state = threeSeatGame();
  Object.assign(state.seats[0]!.minions[0]!, { blood: 5, capacity: 6 });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  const seen = new Set<string>();
  let used = false;
  for (let i = 0; i < 16; i++) {
    const dp = engine.decision();
    if (!dp) break;
    for (const o of dp.options) if (dp.seat === "Alice" && o.id.startsWith(prefix)) seen.add(o.id);
    const pick = dp.seat === "Alice" && take && !used ? dp.options.find((o) => o.id.startsWith(take)) : undefined;
    if (pick) used = true;
    const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("block:")) : undefined;
    runTrace(engine, [[dp.seat, (pick ?? blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return { state, engine, seen: [...seen], used };
}
const loc = (s: GameState) =>
  s.seats[0]!.permanents.push({ card: { id: "pal", name: "Palavra Sagrada, Rio de Janeiro" }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
const addV2 = (s: GameState, clan: string): MinionState => {
  const v1 = s.seats[0]!.minions[0]!;
  const v2 = { ...v1, id: "V2", name: "V2", attached: [], locked: false, clan } as MinionState;
  s.seats[0]!.minions.push(v2);
  return v2;
};

describe("Palavra Sagrada, Rio de Janeiro", () => {
  const P = "ability:Palavra Sagrada, Rio de Janeiro:pal:";
  it("a ready Caitiff gives the OTHER acting vampire +1 stealth (when stealth is needed)", () => {
    const r = bleedBlocked((s) => { loc(s); addV2(s, "Caitiff"); s.seats[0]!.minions[0]!.clan = "Toreador"; }, P);
    expect(r.seen.some((i) => i.includes("pStealth:V2"))).toBe(true);
  });
  it("lock is paid by the Caitiff, not the location", () => {
    const r = bleedBlocked((s) => { loc(s); addV2(s, "Caitiff"); s.seats[0]!.minions[0]!.clan = "Toreador"; }, P, `${P}pStealth`);
    expect(r.used).toBe(true);
    expect(r.state.seats[0]!.minions.find((m) => m.id === "V2")!.locked).toBe(true);
    expect(r.state.seats[0]!.permanents.find((p) => p.card.id === "pal")!.locked).toBe(false);
  });
  it("negative: no Caitiff, or the Caitiff is itself the actor, or it is locked — nothing offered", () => {
    expect(bleedBlocked((s) => { loc(s); addV2(s, "Toreador"); s.seats[0]!.minions[0]!.clan = "Toreador"; }, P).seen).toEqual([]);
    expect(bleedBlocked((s) => { loc(s); s.seats[0]!.minions[0]!.clan = "Caitiff"; }, P).seen).toEqual([]);
    expect(bleedBlocked((s) => { loc(s); const v = addV2(s, "Caitiff"); v.locked = true; s.seats[0]!.minions[0]!.clan = "Toreador"; }, P).seen).toEqual([]);
  });
  it("gives +1 intercept to another blocking vampire of yours", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Toreador";
    state.seats[1]!.minions[0]!.clan = "Toreador";
    // Bob owns the location and two vampires: the blocker and a Caitiff
    const w = state.seats[1]!.minions[0]!;
    state.seats[1]!.minions.push({ ...w, id: "W2", name: "W2", attached: [], locked: false, clan: "Caitiff" } as MinionState);
    state.seats[1]!.permanents.push({ card: { id: "pal", name: "Palavra Sagrada, Rio de Janeiro" }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
    state.seats[0]!.minions[0]!.attached.push({ card: { id: "stl", name: "Stealth Mark" }, locked: false, usedThisPhase: false, statics: { stealth: 1 }, tags: [] });
    Object.assign(state.seats[0]!.minions[0]!, { blood: 5, capacity: 6 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const seen = new Set<string>();
    for (let i = 0; i < 16; i++) {
      const dp = engine.decision();
      if (!dp) break;
      for (const o of dp.options) if (dp.seat === "Bob" && o.id.startsWith(P)) seen.add(o.id);
      const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:W") : undefined;
      runTrace(engine, [[dp.seat, (blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect([...seen].some((i) => i.includes("pIntercept:W2"))).toBe(true);
  });
});

describe("Lambreta", () => {
  const L = "ability:Lambreta:lam:";
  const equip = (s: GameState) =>
    s.seats[0]!.minions[0]!.attached.push({ card: { id: "lam", name: "Lambreta" }, controller: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["vehicle"] });
  it("the acting bearer may lock it to give the blocker -1 intercept", () => {
    const r = bleedBlocked(equip, L, `${L}blockerPenalty`);
    expect(r.seen.length).toBeGreaterThan(0);
    expect(r.used).toBe(true);
    const lam = r.state.seats[0]!.minions[0]!.attached.find((a) => a.card.id === "lam")!;
    expect(lam.locked).toBe(true);
  });
  it("negative: not offered when the bearer is not acting or nobody blocks", () => {
    const state = threeSeatGame();
    equip(state);
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.startsWith(L))).toBe(false);
    // a non-bearer acting: attach to V2 only
    const r = bleedBlocked((s) => { const v2 = addV2(s, "Toreador"); v2.attached.push({ card: { id: "lam", name: "Lambreta" }, controller: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["vehicle"] }); }, L);
    expect(r.seen).toEqual([]);
  });
  it("the penalty really lowers the blocker's intercept for the action", () => {
    const r = bleedBlocked(equip, L, `${L}blockerPenalty`);
    expect(r.used).toBe(true);
    const ev = r.state.eventLog.find((e) => e.type === "InterceptModified" && e.source === "Lambreta");
    expect(ev).toMatchObject({ delta: -1, minion: "W" });
  });
});
