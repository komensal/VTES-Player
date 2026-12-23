/** Corruption (wave 414): "+1 stealth action. Ⓓ Put 1 corruption counter on a
 *  minion controlled by your prey. If the number of your corruption counters
 *  on the minion equals or exceeds their capacity or cost, you can burn those
 *  counters to steal the target minion." Ministry card.
 *  docs/corruption-design.md */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const N = "Corruption";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${N}:`));

function setup(clan = "Ministry"): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, clan });
  find(state, "W").capacity = 3;
  find(state, "M").capacity = 5;
  state.seats[0]!.hand = [{ id: "co", name: N }];
  return state;
}
/** Pass until the action is gone (or `stopAtChoice` is on the table). */
function run(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    const o = ids(e);
    if (o.some((x) => x.startsWith(`choice:${N}:`))) break;
    if (state.eventLog.some((x) => x.type === "ActionResolved") && !state.frames.some((f) => f.kind === "action")) break;
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function play(state: GameState, target: string): VtesEngine {
  const e = new VtesEngine(state, testRegistry);
  const id = plays(e).find((x) => x.includes(`:${target}:`));
  expect(id, `play option for ${target}`).toBeDefined();
  e.choose(id!);
  run(e, state);
  return e;
}

describe("Corruption — who may play it and on whom", () => {
  it("is a Ministry card: a Ministry vampire may play it, another clan may not", () => {
    expect(plays(new VtesEngine(setup("Ministry"), testRegistry)).length).toBeGreaterThan(0);
    expect(plays(new VtesEngine(setup("Brujah"), testRegistry))).toEqual([]);
  });
  it("targets only minions controlled by the prey (positive: Bob's W and M; negative: Carol's N, own V1)", () => {
    const state = setup();
    const o = plays(new VtesEngine(state, testRegistry));
    expect(o.some((x) => x.includes(":W:"))).toBe(true);
    expect(o.some((x) => x.includes(":M:"))).toBe(true);
    expect(o.some((x) => x.includes(":N:"))).toBe(false);
    expect(o.filter((x) => x.includes(":V1:")).every((x) => !x.endsWith(":V1:co"))).toBe(true);
  });
  it("can target an ally of the prey too", () => {
    const state = setup();
    state.seats[1]!.minions.push(makeAlly("AL", "Bob", 2, { cost: 2 }));
    expect(plays(new VtesEngine(state, testRegistry)).some((x) => x.includes(":AL:"))).toBe(true);
  });
});

describe("Corruption — the action", () => {
  it("is a +1 stealth action directed at the prey, no combat", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e).find((x) => x.includes(":W:"))!);
    for (let i = 0; i < 6 && !state.frames.some((f) => f.kind === "action"); i++) e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
    const af = state.frames.find((f) => f.kind === "action");
    expect(af?.kind).toBe("action");
    if (af?.kind !== "action") return;
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(af.directed).toBe(true);
    expect(af.target).toBe("Bob");
    run(e, state);
    expect(state.eventLog.some((x) => x.type === "CombatBegan")).toBe(false);
  });
  it("puts 1 corruption counter of the actor's on the target, with no steal below capacity", () => {
    const state = setup();
    const e = play(state, "W"); // W capacity 3
    expect(find(state, "W").corruption?.["Alice"]).toBe(1);
    expect(find(state, "W").controller).toBe("Bob");
    expect(ids(e).some((x) => x.startsWith(`choice:${N}:`))).toBe(false);
  });
  it("offers the steal when the counters reach capacity (positive control of the one above)", () => {
    const state = setup();
    find(state, "W").corruption = { Alice: 2 }; // capacity 3: 2 + 1 = 3
    const e = play(state, "W");
    expect(ids(e).some((x) => x === `choice:${N}:co:corruptSteal:W`)).toBe(true);
    // "you CAN burn" — declining is a legal answer.
    expect(e.decision()!.options.some((o) => o.id.includes("pass") || o.id.includes("decline") || o.id.includes("skip"))).toBe(true);
  });
  it("steals the minion and burns the counters when taken", () => {
    const state = setup();
    find(state, "W").corruption = { Alice: 2, Carol: 1 };
    const e = play(state, "W");
    e.choose(`choice:${N}:co:corruptSteal:W`);
    const w = find(state, "W");
    expect(w.controller).toBe("Alice");
    expect(state.seats[0]!.minions.some((m) => m.id === "W")).toBe(true);
    expect(w.corruption?.["Alice"] ?? 0).toBe(0);
    // Only Alice's counters are burned; Carol's stay.
    expect(w.corruption?.["Carol"]).toBe(1);
  });
  it("declining the steal leaves the counters and the control", () => {
    const state = setup();
    find(state, "W").corruption = { Alice: 2 };
    const e = play(state, "W");
    const decline = e.decision()!.options.find((o) => !o.id.startsWith(`choice:${N}:`) && o.kind !== "answerChoice");
    e.choose(decline!.id);
    expect(find(state, "W").controller).toBe("Bob");
    expect(find(state, "W").corruption?.["Alice"]).toBe(3);
  });
  it("counts OTHER Methuselahs' counters for nothing: only your own reach the threshold", () => {
    const state = setup();
    find(state, "W").corruption = { Carol: 5 };
    const e = play(state, "W");
    expect(find(state, "W").corruption?.["Alice"]).toBe(1);
    expect(ids(e).some((x) => x.startsWith(`choice:${N}:`))).toBe(false);
  });
  it("an ally is measured by its COST, not its capacity", () => {
    const state = setup();
    const al = makeAlly("AL", "Bob", 2, { cost: 2 });
    state.seats[1]!.minions.push(al);
    al.corruption = { Alice: 1 };
    const e = play(state, "AL"); // cost 2: 1 + 1 reaches it
    expect(ids(e).some((x) => x === `choice:${N}:co:corruptSteal:AL`)).toBe(true);
  });
  it("an ally below its cost is not offered the steal", () => {
    const state = setup();
    const al = makeAlly("AL", "Bob", 2, { cost: 3 });
    state.seats[1]!.minions.push(al);
    al.corruption = { Alice: 1 };
    const e = play(state, "AL"); // 1 + 1 = 2 < 3
    expect(find(state, "AL").corruption?.["Alice"]).toBe(2);
    expect(ids(e).some((x) => x.startsWith(`choice:${N}:`))).toBe(false);
  });
});
void makeMinion;
