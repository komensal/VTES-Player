import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Command the Legion (3.384): "[dom] Lock X-1 allies or younger vampires. [DOM] As above,
// but one of the minions may be the same age or older." Cost: X blood. No Ⓓ, no stealth
// printed. No rulings in the snapshot; the X-1 / fixed-at-announcement shape follows
// Blessed Audience (Ankha 2015-09-02, p. 25). docs/command-the-legion-design.md

const N = "Command the Legion";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function setup(disciplines: Record<string, string> = { dom: "basic" }, blood = 5) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood, capacity: 5, disciplines });
  // Alice also has an own younger vampire O1 and an own older O2.
  state.seats[0]!.minions.push(makeMinion("O1", "Alice", { capacity: 2 }), makeMinion("O2", "Alice", { capacity: 7 }));
  state.seats[1]!.minions = [makeMinion("B1", "Bob", { capacity: 3 }), makeMinion("B2", "Bob", { capacity: 5 })];
  state.seats[2]!.minions = [makeMinion("C1", "Carol", { capacity: 4, locked: true }), makeAlly("A1", "Carol", 3)];
  state.seats[0]!.hand = [{ id: "cl", name: N }];
  return state;
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}`));
const pickId = (t: string) => `choice:${N}:cl:prePlayPick:${t}`;
const pick = (e: VtesEngine, id: string) => e.choose(pickId(id));
function passToAnnounce(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function resolve(e: VtesEngine, state: GameState): void {
  const announced = () => state.eventLog.some((x) => x.type === "ActionAnnounced");
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (announced() && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function announced(state: GameState) {
  const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no action");
  return ev;
}
const lockedOf = (s: GameState) => ["O1", "O2", "B1", "B2", "C1", "A1"].map((id) => `${id}:${find(s, id).locked}`).join(" ");

describe("Command the Legion — [dom] options and targets", () => {
  it("X from 2 up to (legal targets + 1): legal are O1, B1, C1, A1 (younger than capacity 5, own included) → X = 2..5", () => {
    const e = new VtesEngine(setup(), testRegistry);
    const xs = plays(e).map((x) => Number(x.split(":")[4]));
    expect(xs).toEqual([2, 3, 4, 5]);
  });
  it("X is capped by the blood the vampire can pay (positive control above: 5 blood → X = 5)", () => {
    const e = new VtesEngine(setup({ dom: "basic" }, 3), testRegistry);
    expect(plays(e).map((x) => Number(x.split(":")[4]))).toEqual([2, 3]);
  });
  it("picker offers allies and YOUNGER vampires of ANY Methuselah (own included); same-age and older vampires are not offered at [dom]", () => {
    const e = new VtesEngine(setup(), testRegistry);
    e.choose(plays(e).find((x) => x.includes(":3:"))!);
    const o = ids(e);
    for (const t of ["O1", "B1", "C1", "A1"]) expect(o).toContain(pickId(t));
    expect(o).not.toContain(pickId("B2")); // same capacity as V1
    expect(o).not.toContain(pickId("O2")); // older
    expect(o).not.toContain(pickId("V1"));
  });
  it("with fewer than X-1 legal targets nothing is offered", () => {
    const state = setup();
    state.seats[0]!.minions = state.seats[0]!.minions.filter((m) => m.id === "V1");
    state.seats[1]!.minions = [makeMinion("B2", "Bob", { capacity: 5 })];
    state.seats[2]!.minions = [makeMinion("C2", "Carol", { capacity: 6 })];
    expect(plays(new VtesEngine(state, testRegistry))).toEqual([]);
  });
  it("a minion protected from other Methuselahs' actions (Secure Haven style) is not offered; positive control: the same minion unprotected is", () => {
    const state = setup();
    find(state, "B1").attached.push({
      card: { id: "sh", name: "Secure Haven" }, controller: "Bob", owner: "Bob", locked: false,
      usedThisPhase: false, statics: { untargetableByOthers: true }, tags: [],
    } as never);
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e).find((x) => x.includes(":2:"))!);
    expect(ids(e)).not.toContain(pickId("B1"));
    expect(ids(e)).toContain(pickId("C1"));
  });
});

describe("Command the Legion — resolution", () => {
  function run(x: number, picks: string[], state = setup()) {
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e).find((p) => p.includes(`:${x}:`))!);
    for (const p of picks) pick(e, p);
    return { e, state };
  }
  it("locks exactly the chosen minions; unchosen ones stay as they were", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    resolve(e, state);
    expect(lockedOf(state)).toBe("O1:false O2:false B1:true B2:false C1:true A1:true");
  });
  it("positive control: choosing own O1 and B1 locks those", () => {
    const { e, state } = run(3, ["O1", "B1"]);
    resolve(e, state);
    expect(lockedOf(state)).toBe("O1:true O2:false B1:true B2:false C1:true A1:false");
  });
  it("pays X blood on success", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    resolve(e, state);
    expect(find(state, "V1").blood).toBe(2);
  });
  it("prints no stealth: [dom] action stealth is 0", () => {
    const { e, state } = run(2, ["B1"]);
    passToAnnounce(e, state);
    expect(currentStealth(state, announced(state).actionId as never)).toBe(0);
  });
  it("prints no Ⓓ: the action is NOT directed at the controllers of the chosen minions", () => {
    const { e, state } = run(3, ["B1", "A1"]);
    passToAnnounce(e, state);
    expect(announced(state).directed).toBe(false);
  });
});

describe("Command the Legion — [DOM] one minion may be the same age or older", () => {
  const sup = () => setup({ dom: "superior" }, 5);
  const playOf = (e: VtesEngine, mode: string, x: number) => `play:${N}:${mode}:V1:${x}:cl`;
  const xsOf = (e: VtesEngine, mode: string) =>
    plays(e).filter((p) => p.includes(`:${mode}:`)).map((p) => Number(p.split(":")[4]));
  it("at [dom] the older B2 is not offered; at [DOM] it is, as is the older own O2", () => {
    const e = new VtesEngine(sup(), testRegistry);
    e.choose(playOf(e, "basic", 2));
    expect(ids(e)).not.toContain(pickId("B2"));
    const d = new VtesEngine(sup(), testRegistry);
    d.choose(playOf(d, "superior", 2));
    expect(ids(d)).toContain(pickId("B2"));
    expect(ids(d)).toContain(pickId("O2"));
  });
  it("only ONE minion may be older: after picking B2, O2 is gone but the younger ones remain", () => {
    const e = new VtesEngine(sup(), testRegistry);
    e.choose(playOf(e, "superior", 3));
    pick(e, "B2");
    expect(ids(e)).not.toContain(pickId("O2"));
    expect(ids(e)).toContain(pickId("B1"));
    expect(ids(e)).toContain(pickId("A1"));
  });
  it("positive control: after picking a YOUNGER minion first the older ones are still offered", () => {
    const e = new VtesEngine(sup(), testRegistry);
    e.choose(playOf(e, "superior", 3));
    pick(e, "B1");
    expect(ids(e)).toContain(pickId("B2"));
    expect(ids(e)).toContain(pickId("O2"));
  });
  it("X counts the one older vampire: 3 younger + 1 older → [DOM] reaches X = 5, [dom] stops at 4", () => {
    const state = setup({ dom: "superior" }, 5);
    state.seats[2]!.minions = state.seats[2]!.minions.filter((m) => m.id !== "A1");
    const e = new VtesEngine(state, testRegistry);
    expect(Math.max(...xsOf(e, "superior"))).toBe(5);
    expect(Math.max(...xsOf(e, "basic"))).toBe(4);
  });
  it("locks the older vampire as well as the younger ones when chosen; pays X", () => {
    const state = sup();
    const e = new VtesEngine(state, testRegistry);
    e.choose(playOf(e, "superior", 3));
    pick(e, "B2");
    pick(e, "O1");
    resolve(e, state);
    expect(lockedOf(state)).toBe("O1:true O2:false B1:false B2:true C1:true A1:false");
    expect(find(state, "V1").blood).toBe(2);
  });
});
