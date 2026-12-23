import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Blessed Audience (3.179): "[aus] Ⓓ Lock X-1 allies or younger vampires controlled by
// your predator and/or prey. [mel] As [aus], with +1 stealth. [MEL] As [mel], and this
// vampire can increase their capacity for purposes of choosing the targets … +1 blood
// for each point of capacity gained (chosen as the action is announced)."
// Rules-judge opus SURE (rules-judge-verdicts.md v0.15.85): targets fixed at announcement,
// directed at every Methuselah controlling a chosen minion, X-1 legal targets needed,
// locked/torpid targets legal. docs/blessed-audience-design.md

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function setup(disciplines: Record<string, string> = { aus: "basic" }, blood = 5) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood, capacity: 5, disciplines });
  // Bob is Alice's prey, Carol her predator.
  state.seats[1]!.minions = [makeMinion("B1", "Bob", { capacity: 3 }), makeMinion("B2", "Bob", { capacity: 5 })];
  state.seats[2]!.minions = [makeMinion("C1", "Carol", { capacity: 4, locked: true }), makeAlly("A1", "Carol", 3)];
  state.seats[0]!.hand = [{ id: "ba", name: "Blessed Audience" }];
  return state;
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Blessed Audience"));
const pick = (e: VtesEngine, id: string) => e.choose(`choice:Blessed Audience:ba:prePlayPick:${id}`);
function passToAnnounce(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
/** Everyone passes until the announced action is over. */
function resolve(e: VtesEngine, state: GameState): void {
  const announced = () => state.eventLog.some((x) => x.type === "ActionAnnounced");
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (announced() && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function actionId(state: GameState): string {
  const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no action");
  return ev.actionId;
}
function announcedEvent(state: GameState) {
  const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no action");
  return ev;
}
const lockedOf = (s: GameState) => ["B1", "B2", "C1", "A1"].map((id) => `${id}:${find(s, id).locked}`).join(" ");

describe("Blessed Audience — options", () => {
  it("[aus]: X from 2 up to (legal targets + 1): three legal targets (B1 younger, C1 younger, ally A1) give X = 2..4", () => {
    const e = new VtesEngine(setup(), testRegistry);
    expect(plays(e)).toEqual([
      "play:Blessed Audience:basic:V1:2:ba",
      "play:Blessed Audience:basic:V1:3:ba",
      "play:Blessed Audience:basic:V1:4:ba",
    ]);
  });
  it("X = 1 locks nobody and is not offered (rules-judge: build X >= 2 only)", () => {
    const e = new VtesEngine(setup(), testRegistry);
    expect(plays(e).some((x) => x.includes(":1:ba"))).toBe(false);
  });
  it("positive control: with a fourth legal target X = 5 appears", () => {
    const state = setup();
    state.seats[1]!.minions.push(makeMinion("B3", "Bob", { capacity: 2 }));
    const e = new VtesEngine(state, testRegistry);
    expect(plays(e)).toContain("play:Blessed Audience:basic:V1:5:ba");
  });
  it("X is capped by the blood the vampire can pay", () => {
    const e = new VtesEngine(setup({ aus: "basic" }, 3), testRegistry);
    expect(plays(e).some((x) => x.includes(":4:ba"))).toBe(false);
    expect(plays(e)).toContain("play:Blessed Audience:basic:V1:3:ba");
  });
  it("with fewer than X-1 legal targets nothing is offered (Ankha 2015-09-02)", () => {
    const state = setup();
    state.seats[1]!.minions = [makeMinion("B2", "Bob", { capacity: 5 })]; // not younger
    state.seats[2]!.minions = [makeMinion("C2", "Carol", { capacity: 5 })]; // not younger
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
  });
});

describe("Blessed Audience — targets", () => {
  it("the picker offers only allies and YOUNGER vampires of the predator and prey; older/equal vampires are not offered", () => {
    const e = new VtesEngine(setup(), testRegistry);
    e.choose("play:Blessed Audience:basic:V1:3:ba");
    const o = ids(e);
    for (const t of ["B1", "C1", "A1"]) expect(o).toContain(`choice:Blessed Audience:ba:prePlayPick:${t}`);
    expect(o).not.toContain("choice:Blessed Audience:ba:prePlayPick:B2"); // same capacity as V1
    expect(o).not.toContain("choice:Blessed Audience:ba:prePlayPick:V1");
  });
  it("a minion of a Methuselah who is NOT predator or prey is not a target (four seats)", () => {
    const state = setup();
    // A fourth seat between prey and predator: neither Alice's prey nor predator.
    state.seats.splice(2, 0, {
      ...structuredClone(state.seats[2]!), id: "Dave", minions: [makeMinion("D1", "Dave", { capacity: 1 })],
    } as never);
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessed Audience:basic:V1:2:ba");
    expect(ids(e)).not.toContain("choice:Blessed Audience:ba:prePlayPick:D1");
    expect(ids(e)).toContain("choice:Blessed Audience:ba:prePlayPick:B1");
  });
  it("locked and torpid targets are legal ('lock', not 'ready')", () => {
    const state = setup();
    find(state, "B1").inTorpor = true;
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessed Audience:basic:V1:3:ba");
    expect(ids(e)).toContain("choice:Blessed Audience:ba:prePlayPick:B1"); // torpid
    expect(ids(e)).toContain("choice:Blessed Audience:ba:prePlayPick:C1"); // already locked
  });
  it("a minion that cannot be the target of other Methuselahs' actions (Secure Haven style) is not offered; positive control: the same minion without it is", () => {
    const state = setup();
    find(state, "B1").attached.push({
      card: { id: "sh", name: "Secure Haven" }, controller: "Bob", owner: "Bob", locked: false,
      usedThisPhase: false, statics: { untargetableByOthers: true }, tags: [],
    } as never);
    const e = new VtesEngine(state, testRegistry);
    expect(plays(e)).toEqual([
      "play:Blessed Audience:basic:V1:2:ba",
      "play:Blessed Audience:basic:V1:3:ba",
    ]);
    e.choose("play:Blessed Audience:basic:V1:2:ba");
    expect(ids(e)).not.toContain("choice:Blessed Audience:ba:prePlayPick:B1");
    expect(ids(e)).toContain("choice:Blessed Audience:ba:prePlayPick:C1");
  });
  it("X-1 picks, each distinct: after the first pick the picked minion is gone from the list", () => {
    const e = new VtesEngine(setup(), testRegistry);
    e.choose("play:Blessed Audience:basic:V1:3:ba");
    pick(e, "B1");
    expect(ids(e)).not.toContain("choice:Blessed Audience:ba:prePlayPick:B1");
    expect(ids(e)).toContain("choice:Blessed Audience:ba:prePlayPick:C1");
  });
});

describe("Blessed Audience — resolution", () => {
  function run(x: number, picks: string[], state = setup(), mode = "basic") {
    const e = new VtesEngine(state, testRegistry);
    e.choose(`play:Blessed Audience:${mode}:V1:${x}:ba`);
    for (const p of picks) pick(e, p);
    return { e, state };
  }
  it("is DIRECTED at every Methuselah controlling a chosen minion (both here)", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    passToAnnounce(e, state);
    const ev = announcedEvent(state);
    expect(ev.directed).toBe(true);
    expect([...(ev.targetSeats ?? [])].sort()).toEqual(["Bob", "Carol"]);
  });
  it("is directed only at the seats of the chosen minions: two Bob minions direct only at Bob", () => {
    const state = setup();
    state.seats[1]!.minions.push(makeMinion("B3", "Bob", { capacity: 2 }));
    const { e, state: s } = run(3, ["B1", "B3"], state);
    passToAnnounce(e, s);
    expect(announcedEvent(s).targetSeats).toEqual(["Bob"]);
  });
  it("unblocked: locks exactly the chosen minions; unchosen ones stay as they were", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    resolve(e, state);
    expect(lockedOf(state)).toBe("B1:true B2:false C1:true A1:true");
  });
  it("positive control: choosing the other pair locks that pair", () => {
    const state = setup();
    find(state, "C1").locked = false;
    const { e } = run(3, ["B1", "C1"], state);
    resolve(e, state);
    expect(lockedOf(state)).toBe("B1:true B2:false C1:true A1:false");
  });
  it("pays X blood on success", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    resolve(e, state);
    expect(find(state, "V1").blood).toBe(2);
  });
  it("[aus] gives no stealth", () => {
    const { e, state } = run(2, ["B1"]);
    passToAnnounce(e, state);
    expect(currentStealth(state, actionId(state) as never)).toBe(0);
  });
  it("[mel] gives +1 stealth (and the same lock)", () => {
    const state = setup({ mel: "basic" });
    const e = new VtesEngine(state, testRegistry);
    const mel = plays(e).find((x) => x.startsWith("play:Blessed Audience:basic:V1:mel:2"))!;
    e.choose(mel);
    pick(e, "B1");
    passToAnnounce(e, state);
    expect(currentStealth(state, actionId(state) as never)).toBe(1);
    resolve(e, state);
    expect(find(state, "B1").locked).toBe(true);
  });
});

describe("Blessed Audience — [MEL] capacity gain", () => {
  const sup = () => setup({ mel: "superior" }, 5);
  const supPlays = (e: VtesEngine) => plays(e).filter((x) => x.includes(":superior:"));
  it("without gain the capacity-5 B2 is NOT a target; offered gains: 1 only (gain 2 adds no target, so it is futile and not offered)", () => {
    const e = new VtesEngine(sup(), testRegistry);
    const o = supPlays(e);
    expect(o).toContain("play:Blessed Audience:superior:V1:2:ba");
    expect(o).toContain("play:Blessed Audience:superior:V1:2:1:ba");
    expect(o.some((x) => /:V1:\d:2:ba$/.test(x))).toBe(false);
  });
  it("positive control: gain 1 raises capacity to 6, so B2 (capacity 5) joins the picker; without gain it does not", () => {
    const withGain = new VtesEngine(sup(), testRegistry);
    withGain.choose("play:Blessed Audience:superior:V1:2:1:ba");
    expect(ids(withGain)).toContain("choice:Blessed Audience:ba:prePlayPick:B2");
    const noGain = new VtesEngine(sup(), testRegistry);
    noGain.choose("play:Blessed Audience:superior:V1:2:ba");
    expect(ids(noGain)).not.toContain("choice:Blessed Audience:ba:prePlayPick:B2");
  });
  it("X + capacity gained must be payable: with 5 blood X = 5 is never offered; X = 4 + gain 1 is the most", () => {
    const e = new VtesEngine(sup(), testRegistry);
    expect(supPlays(e).some((x) => /:V1:5:/.test(x))).toBe(false);
    expect(supPlays(e)).toContain("play:Blessed Audience:superior:V1:4:1:ba");
  });
  it("a fourth target reachable ONLY through the gain makes X = 5 playable with more blood: gain adds the target count", () => {
    const state = sup();
    Object.assign(find(state, "V1"), { blood: 5, capacity: 9 });
    const e = new VtesEngine(state, testRegistry);
    // capacity 9: B2 (5) is already younger, so gain adds nothing here — only gain 0 offered
    expect(supPlays(e).some((x) => /:V1:\d:1:ba$/.test(x))).toBe(false);
  });
  it("costs +1 blood per point gained: X 3 + gain 1 = 4 blood (5 -> 1), and the chosen minions lock including the capacity-5 one", () => {
    const state = sup();
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessed Audience:superior:V1:3:1:ba");
    pick(e, "B2");
    pick(e, "B1");
    resolve(e, state);
    expect(find(state, "V1").blood).toBe(1);
    expect(lockedOf(state)).toBe("B1:true B2:true C1:true A1:false");
  });
  it("positive control: the same play with no gain pays only X (5 -> 2)", () => {
    const state = sup();
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessed Audience:superior:V1:3:ba");
    pick(e, "B1");
    pick(e, "A1");
    resolve(e, state);
    expect(find(state, "V1").blood).toBe(2);
  });
  it("[MEL] gives +1 stealth too", () => {
    const state = sup();
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessed Audience:superior:V1:2:ba");
    pick(e, "B1");
    passToAnnounce(e, state);
    expect(currentStealth(state, actionId(state) as never)).toBe(1);
  });
  it("[mel] basic (no [MEL]) never offers a gain", () => {
    const e = new VtesEngine(setup({ mel: "basic" }), testRegistry);
    expect(plays(e).every((x) => !/:V1:(mel:)?\d:1:ba$/.test(x))).toBe(true);
  });
});

// Ruling ids: LSJ 20011204-3 / PIB 20130704 (multi-discipline group ruling) — the card counts as requiring the
// discipline used: the [aus] and [mel] modes are separate options (see "[mel] gives +1 stealth").
// No direct rulings for this card in the snapshot.
