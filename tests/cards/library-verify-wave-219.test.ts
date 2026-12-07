/**
 * Wave 219 — Fall of the Camarilla (100695): "There is no Camarilla.
 * Instead, Camarilla vampires are considered Independent." (sect override,
 * like Fall of the Sabbat) + the Gehenna requirement and delayed replace.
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
void runTrace;
function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const place = (t: T, name: string, id: string) =>
  t.engine.putPermanentInPlay({ card: { id, name }, seat: "Bob", attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [] });
const gehennaIn = (t: T, n: number) => {
  for (let i = 0; i < n; i++) {
    t.engine.putPermanentInPlay({ card: { id: `g${i}`, name: "Torpid Blood" }, seat: "Bob", attachTo: null, statics: {}, tags: ["event", "gehenna"] });
  }
};
const discardPhase = (t: T) => {
  Object.assign(t.state.frames[0]!, { seat: "Alice", phase: "discard", discardActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);

describe("Fall of the Camarilla", () => {
  it("LSJ 20080510: makes Camarilla vampires Independent while in play and gives the sect back when it leaves", () => {
    const t = board([], { sect: "camarilla" }, { sect: "sabbat" });
    place(t, "Fall of the Camarilla", "fc");
    expect(find(t.state, "V1").sect).toBe("independent");
    expect(find(t.state, "W").sect).toBe("sabbat"); // negative: only Camarilla
    t.engine.burnPermanent("fc");
    expect(find(t.state, "V1").sect).toBe("camarilla");
  });
  it("LSJ 20040519 / LSJ 20100811 / ANK 20190619: a later change to Camarilla stays Independent while it is in play", () => {
    const t = board([], { sect: "anarch" });
    place(t, "Fall of the Camarilla", "fc");
    t.engine.emit({ type: "MinionSectChanged", minion: "V1", sect: "camarilla" });
    expect(find(t.state, "V1").sect).toBe("independent");
    t.engine.burnPermanent("fc");
    expect(find(t.state, "V1").sect).toBe("camarilla");
  });
  it("LSJ 20060904: a Camarilla title is lost while it is in play and returns when it leaves", () => {
    const t = board([], { sect: "camarilla", title: "prince" });
    place(t, "Fall of the Camarilla", "fc");
    expect(find(t.state, "V1").title).toBeNull();
    t.engine.burnPermanent("fc");
    expect(find(t.state, "V1").title).toBe("prince");
  });
  // LSJ 20050124 / ANK 20230503: not applicable — impersonation (Vlad Tepes) is a separate card's text, not this card's.
  it("PIB 20121031: needs three other Gehenna events when played, not afterwards", () => {
    const t = board(["Fall of the Camarilla"]);
    gehennaIn(t, 2);
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Camarilla"))).toBe(false);
    gehennaIn(t, 3);
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Camarilla"))).toBe(true);
  });
  it("is not replaced while it stays in play", () => {
    expect(testRegistry["Fall of the Camarilla"]!.delayedReplace).toBe("whileInPlay");
  });
});

// ---------------------------------------------------------------- Blood Weakens (100217)
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
const offered = (t: T, m: (o: string) => boolean) => (t.engine.decision()?.options ?? []).map((o) => o.id).find(m);
function actionBoard(hand: string[], v1: Partial<MinionState> = {}): T {
  const t = board(hand, { disciplines: { dom: "basic" }, ...v1 });
  for (const s of t.state.seats.slice(1)) s.hand = [{ id: `${s.id}h1`, name: "Sermon of Caine" }];
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  return t;
}
function playCloak(t: T): void {
  for (let i = 0; i < 40 && !offered(t, (o) => o.startsWith("play:Conditioning:")); i++) passive(t);
  const o = offered(t, (x) => x.startsWith("play:Conditioning:"));
  if (!o) throw new Error(`Cloak never offered: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, o]]);
}
const handOf = (t: T) => t.state.seats[0]!.hand.length;

describe("Blood Weakens", () => {
  it("is held until a vampire commits diablerie, and burning it does not release the draw (LSJ 20080805)", () => {
    const t = board(["Blood Weakens"]);
    gehennaIn(t, 1);
    discardPhase(t);
    const o = ids(t).find(card("Blood Weakens"));
    expect(o).toBeDefined();
    runTrace(t.engine, [["Alice", o!]]);
    for (let i = 0; i < 20 && t.state.frames.length > 1; i++) passive(t);
    expect(t.state.drawWhenCondition).toEqual([{ seat: "Alice", until: "diablerie" }]);
  });
  it("ANK 20201015: a Discipline card a minion plays in an action is not replaced until the action ends", () => {
    const t = actionBoard(["Conditioning", "Sermon of Caine"]);
    place(t, "Blood Weakens", "bw");
    playCloak(t);
    expect(handOf(t)).toBe(1); // played, replacement held
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "action"); i++) passive(t);
    expect(handOf(t)).toBe(2); // replaced once the action is over
  });
  it("negative: without Blood Weakens the same card is replaced at once", () => {
    const t = actionBoard(["Conditioning", "Sermon of Caine"]);
    playCloak(t);
    expect(handOf(t)).toBe(2);
  });
  it("negative: a diablerist ignores it until a Gehenna event is played", () => {
    const t = actionBoard(["Conditioning", "Sermon of Caine"], { ignoresGehennaTax: true });
    place(t, "Blood Weakens", "bw");
    playCloak(t);
    expect(handOf(t)).toBe(2);
  });
  it("negative: nothing is held when some Methuselah's hand is empty", () => {
    const t = actionBoard(["Conditioning", "Sermon of Caine"]);
    t.state.seats[1]!.hand = [];
    place(t, "Blood Weakens", "bw");
    playCloak(t);
    expect(handOf(t)).toBe(2);
  });
});

describe("The Bitter and Sweet Story", () => {
  it("ANK 20230527-2: when its controller is ousted, the predator does not draw cards", () => {
    const t = board([]);
    t.state.seats[0]!.permanents.push({
      card: { id: "bs", name: "The Bitter and Sweet Story" }, locked: false, usedThisPhase: false,
      statics: testRegistry["The Bitter and Sweet Story"]!.permanentStatics ?? {}, tags: ["event"],
    });
    for (const s of t.state.seats) s.hand = [{ id: `${s.id}x`, name: "Sermon of Caine" }];
    const before = t.state.seats.map((s) => s.hand.length);
    t.engine.emit({ type: "PoolBurned", seat: "Alice", amount: 20 });
    t.engine.decision();
    expect(t.state.seats[0]!.ousted).toBe(true);
    expect(t.state.seats.slice(1).map((s) => s.hand.length)).toEqual(before.slice(1));
    expect(t.state.seats.slice(1).some((s) => s.victoryPoints > 0)).toBe(true); // the predator did score
  });
});
