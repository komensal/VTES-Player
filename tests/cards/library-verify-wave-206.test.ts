import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth, prospectiveBleed } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

function resolveUnblocked(engine: VtesEngine, play: string): void {
  const seat = engine.decision()!.seat;
  runTrace(engine, [[seat, play]]);
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((o) => o.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((o) => o.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}

// ---------------------------------------------------------------------------
// Anima Gathering (100068)
// ---------------------------------------------------------------------------

function anima(disc: "basic" | "superior" = "basic") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: { aus: disc } });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 4 }));
  state.seats[0]!.hand = [{ id: "ag", name: "Anima Gathering" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const gathering = (s: GameState) => find(s, "V1").attached.find((p) => p.card.name === "Anima Gathering");

describe("Anima Gathering (100068)", () => {
  it("[aus] choose ANOTHER minion you control at announcement: not the actor, not another Methuselah's", () => {
    const { engine } = anima();
    const offers = ids(engine).filter((o) => o.startsWith("play:Anima Gathering"));
    expect(offers).toContain("play:Anima Gathering:basic:V1:V2:ag");
    expect(offers.some((o) => o.includes(":V1:V1:"))).toBe(false);
    expect(offers.some((o) => o.includes(":W:") || o.includes(":M:") || o.includes(":N:"))).toBe(false);
  });
  it("negative: a vampire without Auspex cannot play it", () => {
    const { state } = anima();
    find(state, "V1").disciplines = {};
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.startsWith("play:Anima Gathering"))).toBe(false);
  });
  it("on success the card goes on the ACTING vampire, names the chosen minion, +1 stealth", () => {
    const { state, engine } = anima();
    resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
    const e = gathering(state);
    expect(e).toBeTruthy();
    expect(e!.chosenMinion).toBe("V2");
    expect(find(state, "V2").attached.some((p) => p.card.name === "Anima Gathering")).toBe(false);
    expect(e!.statics.burnWhenBearerUnlocks).toBe(true);
    expect(e!.statics.mayStayLocked).toBe(true);
  });
  it("the chosen minion gets +2 intercept; the acting vampire and others get none", () => {
    const { state, engine } = anima();
    resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
    // A live action of Bob's to ask the question against.
    const t = state.frames.find((f) => f.kind === "turn")!;
    Object.assign(t, { seat: "Bob", phase: "minion" });
    const eng2 = new VtesEngine(state, testRegistry);
    const d = eng2.decision()!;
    expect(d).toBeTruthy();
    runTrace(eng2, [[d.seat, d.options.find((o) => o.id.startsWith("bleed:"))!.id]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentIntercept(state, af.actionId, "V2")).toBe(2);
    expect(currentIntercept(state, af.actionId, "V1")).toBe(0);
  });
  it("basic: no +1 bleed on the chosen minion; superior [AUS]: +1 bleed", () => {
    const basic = anima("basic");
    resolveUnblocked(basic.engine, "play:Anima Gathering:basic:V1:V2:ag");
    const base = prospectiveBleed(basic.state, find(basic.state, "V2"), "Bob");
    const sup = anima("superior");
    resolveUnblocked(sup.engine, "play:Anima Gathering:superior:V1:V2:ag");
    expect(prospectiveBleed(sup.state, find(sup.state, "V2"), "Bob")).toBe(base + 1);
    expect(prospectiveBleed(sup.state, find(sup.state, "V1"), "Bob")).toBe(prospectiveBleed(basic.state, find(basic.state, "V1"), "Bob"));
    expect(gathering(sup.state)!.statics.chosenBleed).toBe(1);
    expect(gathering(basic.state)!.statics.chosenBleed).toBeUndefined();
  });
  it("burns when the minion carrying it unlocks, not when the chosen one does", () => {
    const { state, engine } = anima();
    resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
    find(state, "V2").locked = true;
    (engine as unknown as { emit(e: unknown): void }).emit({ type: "MinionUnlocked", minion: "V2" });
    expect(gathering(state)).toBeTruthy();
    (engine as unknown as { emit(e: unknown): void }).emit({ type: "MinionUnlocked", minion: "V1" });
    expect(gathering(state)).toBeUndefined();
  });
  it("unlock phase: may choose not to unlock (card stays, minion stays locked); or unlock and burn it", () => {
    for (const answer of ["stay", "unlock"] as const) {
      const { state, engine } = anima();
      resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
      expect(find(state, "V1").locked).toBe(true);
      Object.assign(state.frames[0]!, { seat: "Alice", phase: "unlock", unlockDone: false });
      const eng2 = new VtesEngine(state, testRegistry);
      const opts = ids(eng2);
      expect(opts.some((o) => o.endsWith("stayLocked:stay"))).toBe(true);
      expect(opts.some((o) => o.endsWith("stayLocked:unlock"))).toBe(true);
      runTrace(eng2, [["Alice", opts.find((o) => o.endsWith(`stayLocked:${answer}`))!]]);
      if (answer === "stay") {
        expect(find(state, "V1").locked).toBe(true);
        expect(gathering(state)).toBeTruthy();
      } else {
        expect(find(state, "V1").locked).toBe(false);
        expect(gathering(state)).toBeUndefined();
      }
    }
  });
  it("negative: a minion that is not locked is not asked", () => {
    const { state, engine } = anima();
    resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
    find(state, "V1").locked = false;
    Object.assign(state.frames[0]!, { seat: "Alice", phase: "unlock", unlockDone: false });
    const eng2 = new VtesEngine(state, testRegistry);
    expect(ids(eng2).some((o) => o.includes("stayLocked"))).toBe(false);
  });
  it("LSJ 20060808-2 / LSJ 20060213: leaving play and returning unlocked (Banishment) is not an unlock — no burn", () => {
    const { state, engine } = anima();
    resolveUnblocked(engine, "play:Anima Gathering:basic:V1:V2:ag");
    // The event Banishment emits: the vampire and every card on it leave
    // play and come back unlocked — no MinionUnlocked, so no burn.
    const home = state.seats[0]!;
    expect(gathering(state)).toBeTruthy();
    expect(find(state, "V1").locked).toBe(true);
    (engine as unknown as { emit(e: unknown): void }).emit({ type: "MovedToUncontrolled", seat: home.id, minion: "V1" });
    const away = home.uncontrolled.find((u) => u.card.id === "V1")!;
    expect(away).toBeTruthy();
    expect(away.card.locked).toBe(false);
    expect(away.card.attached.some((p) => p.card.name === "Anima Gathering")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Anonymous Freight (100072)
// ---------------------------------------------------------------------------

function freight(hand: Array<{ id: string; name: string }>, over: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, ...over });
  state.seats[0]!.hand = [{ id: "af", name: "Anonymous Freight" }, ...hand];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const freightOffers = (e: VtesEngine) => ids(e).filter((o) => o.startsWith("play:Anonymous Freight"));

describe("Anonymous Freight (100072)", () => {
  it("offers one option per equipment in hand, named at announcement (LSJ 20100130)", () => {
    const { engine } = freight([{ id: "mag", name: ".44 Magnum" }, { id: "bike", name: "Sport Bike" }]);
    const offers = freightOffers(engine);
    expect(offers.some((o) => o.includes(":mag:"))).toBe(true);
    expect(offers.some((o) => o.includes(":bike:"))).toBe(true);
  });
  it("LSJ 20100130: the equipment is named in hand and equipped on resolution, cost paid as normal", () => {
    const { state, engine } = freight([{ id: "mag", name: ".44 Magnum" }]);
    const pool = state.seats[0]!.pool;
    const play = freightOffers(engine).find((o) => o.includes(":mag:"))!;
    resolveUnblocked(engine, play);
    expect(find(state, "V1").attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(state.seats[0]!.hand.some((c) => c.id === "mag")).toBe(false);
    expect(state.seats[0]!.pool).toBe(pool - 2);
  });
  it("ANK 20180925-2 / LSJ 19991207: only a card in hand when declared can be named — a card in library is not offered", () => {
    const { state } = freight([]);
    state.seats[0]!.library = [{ id: "mag", name: ".44 Magnum" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(freightOffers(engine)).toEqual([]);
  });
  it("LSJ 20050913: cards not in the hand (library, ash heap) cannot be selected", () => {
    const { state } = freight([]);
    state.seats[0]!.library = [{ id: "m1", name: ".44 Magnum" }];
    (state.seats[0] as unknown as { ashHeap?: unknown[] }).ashHeap = [{ id: "m2", name: "Sport Bike" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(freightOffers(engine)).toEqual([]);
  });
  it("non-location only: a location equipment (Living Manse) in hand is not offered; a plain one is", () => {
    const { engine } = freight([{ id: "lm", name: "Living Manse" }, { id: "mag", name: ".44 Magnum" }]);
    const offers = freightOffers(engine);
    expect(offers.some((o) => o.includes(":lm:"))).toBe(false);
    expect(offers.some((o) => o.includes(":mag:"))).toBe(true);
  });
  it("cost applies as normal: equipment the Methuselah cannot afford is not offered", () => {
    const { state, engine } = freight([{ id: "gun", name: "Combat Shotgun" }]);
    expect(freightOffers(engine).some((o) => o.includes(":gun:"))).toBe(true);
    state.seats[0]!.pool = 2;
    const poor = new VtesEngine(state, testRegistry);
    expect(freightOffers(poor).some((o) => o.includes(":gun:"))).toBe(false);
  });
  it("Requires a vampire: an ally cannot play it", () => {
    const { state } = freight([{ id: "mag", name: ".44 Magnum" }]);
    const v1 = find(state, "V1");
    v1.kind = "ally" as never;
    const engine = new VtesEngine(state, testRegistry);
    expect(freightOffers(engine)).toEqual([]);
  });
  it("is +3 stealth", () => {
    const { state, engine } = freight([{ id: "mag", name: ".44 Magnum" }]);
    runTrace(engine, [["Alice", freightOffers(engine).find((o) => o.includes(":mag:"))!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(3);
  });
  it("ANK 20180817 / LSJ 20100303 / LSJ 20100725: the equipment's requirements apply to the vampire, but not as requirements of the action", () => {
    const base = freight([{ id: "rb", name: "Righteous Blade" }]);
    // The action itself has no clan requirement: it is offered for the
    // non-Salubri vampire (with the unrestricted equipment), but the
    // Salubri-only Righteous Blade is not.
    const plain = freight([{ id: "rb", name: "Righteous Blade" }, { id: "mag", name: ".44 Magnum" }]);
    const offers = freightOffers(plain.engine);
    expect(offers.some((o) => o.includes(":mag:"))).toBe(true);
    expect(offers.some((o) => o.includes(":rb:"))).toBe(false);
    expect(freightOffers(base.engine)).toEqual([]);
    // Positive control: a Salubri may name it.
    const salubri = freight([{ id: "rb", name: "Righteous Blade" }], { clan: "Salubri" });
    expect(freightOffers(salubri.engine).some((o) => o.includes(":rb:"))).toBe(true);
  });
  it("LSJ 19991207: named by card in hand at declaration — a hand card is offered, and a card not in hand is not", () => {
    const { state } = freight([{ id: "mag", name: ".44 Magnum" }]);
    const engine = new VtesEngine(state, testRegistry);
    expect(freightOffers(engine).some((o) => o.includes(":mag:"))).toBe(true);
    state.seats[0]!.hand = state.seats[0]!.hand.filter((c) => c.id !== "mag");
    expect(freightOffers(new VtesEngine(state, testRegistry))).toEqual([]);
  });
  it("LSJ 20100303: the equipment's requirement (Salubri) does not become a requirement of the action", () => {
    const { engine } = freight([{ id: "rb", name: "Righteous Blade" }, { id: "mag", name: ".44 Magnum" }]);
    expect(freightOffers(engine).some((o) => o.includes(":mag:"))).toBe(true);
    expect(freightOffers(engine).some((o) => o.includes(":rb:"))).toBe(false);
  });
  it("LSJ 20100725: a Salubri may name Righteous Blade; a non-Salubri may not (requirements apply to the equip)", () => {
    const yes = freight([{ id: "rb", name: "Righteous Blade" }], { clan: "Salubri" });
    const no = freight([{ id: "rb", name: "Righteous Blade" }], { clan: "Brujah" });
    expect(freightOffers(yes.engine).some((o) => o.includes(":rb:"))).toBe(true);
    expect(freightOffers(no.engine).some((o) => o.includes(":rb:"))).toBe(false);
  });
  it("ANK 20180817: does not stop the vampire playing equipment directly this turn if he unlocks", () => {
    const { state, engine } = freight([{ id: "mag", name: ".44 Magnum" }, { id: "bike", name: "Sport Bike" }]);
    resolveUnblocked(engine, freightOffers(engine).find((o) => o.includes(":mag:"))!);
    const v1 = find(state, "V1");
    // The action cost him the action (he is locked) — but nothing recorded
    // him as having PLAYED the equipment card, so after an unlock he may.
    expect(v1.playedSinceUnlock).not.toContain(".44 Magnum");
    expect(v1.playedSinceUnlock).toContain("Anonymous Freight");
  });
  it("LSJ 20080803: discipline-dependent equipment is judged by the vampire's own disciplines, the normal way", () => {
    const jar = freight([{ id: "jar", name: "Canopic Jar" }], { disciplines: {} });
    expect(freightOffers(jar.engine).some((o) => o.includes(":jar:"))).toBe(false);
    const rich = freight([{ id: "jar", name: "Canopic Jar" }], {
      disciplines: { aus: "superior", obf: "superior", for: "superior", pot: "superior", cel: "superior", pro: "superior", ani: "superior", dom: "superior", pre: "superior", obt: "superior", tha: "superior", san: "superior", ser: "superior", vic: "superior", qui: "superior", chi: "superior" } as never,
    });
    const offers = freightOffers(rich.engine).filter((o) => o.includes(":jar:"));
    expect(offers.length).toBeGreaterThan(0);
  });
  it("TOM 19960130: it is an equip action for the cards that ask (onlyDuringEquip)", () => {
    expect(testRegistry["Anonymous Freight"]!.isEquipAction).toBe(true);
    expect(testRegistry["Biothaumaturgic Experiment"]!.isEquipAction).toBeUndefined();
    expect(testRegistry[".44 Magnum"]!.isEquipAction).toBeUndefined();
  });
});
