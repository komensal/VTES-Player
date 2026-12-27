/**
 * Secrets of New York / Brazil, wave 6 — granted actions: Thomas Arturo
 * (lock a titled vampire) and Vritra (steal a location). Text from
 * data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { actionOf, actorOf, bobOf, give } from "./new-sets-helpers.ts";

const loc = (id: string, seat: "Alice" | "Bob"): PermanentInPlay =>
  ({ card: { id, name: `Place ${id}` }, controller: seat, owner: seat, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });

function setup(name: string, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(give(actorOf(state), name), { blood: 5, capacity: 6 });
  Object.assign(bobOf(state), { blood: 4, capacity: 4 });
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  const ids = engine.decision()!.options.filter((o) => o.id.startsWith(`act:${name}:`)).map((o) => o.id);
  return { state, engine, ids };
}

function perform(engine: VtesEngine, id: string) {
  runTrace(engine, [["Alice", id]]);
  for (let i = 0; i < 60 && engine.state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
  }
}

describe("Thomas Arturo — lock a titled vampire of another Methuselah, +1 stealth, 1 blood", () => {
  const N = "Thomas Arturo (G6)";
  it("offers only titled vampires of other Methuselahs", () => {
    expect(setup(N).ids).toHaveLength(0);
    const titled = (m: MinionState) => { m.title = "primogen"; };
    expect(setup(N, (s) => titled(bobOf(s))).ids.some((i) => i.endsWith(`:${bobOf(threeSeatGame()).id}`))).toBe(true);
    // His own titled vampire is not a legal target.
    const own = setup(N, (s) => s.seats[0]!.minions.push(Object.assign({ ...bobOf(s), id: "OWN", controller: "Alice" as const }, { title: "baron" as const })));
    expect(own.ids.some((i) => i.includes("OWN"))).toBe(false);
  });
  it("locks the target, costs 1 blood, and gives the action +1 stealth", () => {
    const { state, engine, ids } = setup(N, (s) => { bobOf(s).title = "prince"; });
    runTrace(engine, [["Alice", ids[0]!]]);
    expect(currentStealth(state, actionOf(state).actionId)).toBe(1);
    perform(engine, "pass");
    expect(bobOf(state).locked).toBe(true);
    expect(actorOf(state).blood).toBe(4);
  });
  it("does not offer an already-locked target (negative space)", () => {
    const { ids } = setup(N, (s) => { bobOf(s).title = "prince"; bobOf(s).locked = true; });
    expect(ids).toHaveLength(0);
  });
});

describe("Vritra — if a Methuselah controls more locations than you, steal one, 1 blood; +1 strength", () => {
  const N = "Vritra (G6)";
  it("offers nothing when no Methuselah has more locations", () => {
    expect(setup(N).ids).toHaveLength(0);
    expect(setup(N, (s) => { s.seats[1]!.permanents.push(loc("L1", "Bob")); s.seats[0]!.permanents.push(loc("M1", "Alice")); }).ids).toHaveLength(0);
  });
  it("steals one of the richer Methuselah's locations for 1 blood", () => {
    const { state, engine, ids } = setup(N, (s) => { s.seats[1]!.permanents.push(loc("L1", "Bob")); });
    expect(ids).toHaveLength(1);
    perform(engine, ids[0]!);
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "L1")).toBe(false);
    expect(state.seats[0]!.permanents.some((p) => p.card.id === "L1")).toBe(true);
    expect(actorOf(state).blood).toBe(4);
  });
  it("leaves non-locations alone (negative space)", () => {
    const thing = loc("T1", "Bob");
    thing.tags = ["equipment"];
    expect(setup(N, (s) => { s.seats[1]!.permanents.push(thing); }).ids).toHaveLength(0);
  });
});

describe("Qadir al-Asmai — once each game, in your unlock phase, equip a weapon from hand", () => {
  const N = "Qadir al-Asmai (G7)";
  function game(phase: "unlock" | "minion" = "unlock", hand = [{ id: "gun", name: ".44 Magnum" }]) {
    const s = threeSeatGame();
    give(actorOf(s), N);
    s.seats[0]!.hand.push(...hand);
    const turn = s.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.phase = phase;
    if (phase === "unlock") { turn.unlockDone = false; turn.unlockAbilitiesDone = false; }
    return { s, e: new VtesEngine(s, testRegistry) };
  }
  const equips = (e: VtesEngine) => e.decision()!.options.filter((o) => o.id.includes(`ability:${N}:`) && o.id.includes(":equip:"));
  it("equips a weapon from hand, paying its cost, and only once", () => {
    const { s, e } = game();
    const opts = equips(e);
    expect(opts).toHaveLength(1);
    const pool = s.seats[0]!.pool;
    const blood = actorOf(s).blood;
    runTrace(e, [["Alice", opts[0]!.id]]);
    expect(actorOf(s).attached.some((p) => p.card.name === ".44 Magnum")).toBe(true);
    expect(s.seats[0]!.hand.some((c) => c.id === "gun")).toBe(false);
    expect(s.seats[0]!.pool < pool || actorOf(s).blood < blood).toBe(true);
    expect(equips(e)).toHaveLength(0);
    // Not again in a later unlock phase.
    const qadir = actorOf(s).attached.find((p) => p.card.name === N)!;
    expect(qadir.usedThisGame).toBe(true);
    qadir.usedThisPhase = false;
    s.seats[0]!.hand.push({ id: "gun2", name: ".44 Magnum" });
    expect(equips(e)).toHaveLength(0);
  });
  it("offers nothing outside the unlock phase, or for a card that is not a weapon", () => {
    expect(equips(game("minion").e)).toHaveLength(0);
    expect(equips(game("unlock", [{ id: "x", name: "Conditioning" }]).e)).toHaveLength(0);
  });
});

describe("Sydnelson — lock before range to end a combat between two other Methuselahs' vampires", () => {
  const N = "Sydnelson (G7)";
  /** Bob's turn: W bleeds Carol, N blocks; `who` is the seat holding Sydnelson. */
  function combat(holder: "Alice" | "Bob" | "Carol", ready = true) {
    const s = threeSeatGame();
    const turn = s.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.seat = "Bob";
    const m = holder === "Alice" ? actorOf(s) : holder === "Bob" ? s.seats[1]!.minions[0]! : s.seats[2]!.minions[0]!;
    give(m, N);
    Object.assign(m, { blood: 5, capacity: 6 });
    if (!ready) m.locked = true;
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Bob", "bleed:W"]]);
    for (let i = 0; i < 40 && !s.frames.some((f) => f.kind === "combat"); i++) {
      const dp = e.decision()!;
      const block = dp.options.find((o) => o.id === "block:N");
      runTrace(e, [[dp.seat, (block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    const offered = (): { seat: string; id: string } | null => {
      for (let i = 0; i < 12 && s.frames.some((f) => f.kind === "combat"); i++) {
        const dp = e.decision()!;
        const o = dp.options.find((x) => x.id.includes(`ability:${N}:`));
        if (o) return { seat: dp.seat, id: o.id };
        if (dp.window !== "combat.beforeRange") return null;
        runTrace(e, [[dp.seat, dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id]]);
      }
      return null;
    };
    return { s, e, offered, m };
  }
  it("a third Methuselah's ready Sydnelson locks to end the combat", () => {
    const { s, e, offered, m } = combat("Alice");
    expect(s.frames.some((f) => f.kind === "combat")).toBe(true);
    const o = offered()!;
    expect(o).not.toBeNull();
    expect(o.seat).toBe("Alice");
    runTrace(e, [["Alice", o.id]]);
    expect(m.locked).toBe(true);
    // The combat is over: no strike is ever chosen.
    const windows: string[] = [];
    for (let i = 0; i < 15 && e.decision(); i++) {
      const dp = e.decision()!;
      windows.push(dp.window);
      runTrace(e, [[dp.seat, dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(windows).not.toContain("combat.chooseStrike");
  });
  it("without him the same combat does reach the strike step", () => {
    const { s, e } = combat("Alice");
    const windows: string[] = [];
    for (let i = 0; i < 30 && e.decision() && s.frames.some((f) => f.kind === "combat"); i++) {
      const dp = e.decision()!;
      windows.push(dp.window);
      runTrace(e, [[dp.seat, dp.options.find((x) => x.id === "pass")?.id ?? dp.options.find((x) => x.id === "strike:hand")?.id ?? dp.options[0]!.id]]);
    }
    expect(windows).toContain("combat.chooseStrike");
  });
  it("not when his own Methuselah is in the combat (negative space)", () => {
    expect(combat("Bob").offered()).toBeNull();
    expect(combat("Carol").offered()).toBeNull();
  });
  it("not when he is locked", () => {
    expect(combat("Alice", false).offered()).toBeNull();
  });
});

describe("Katherine Wiese — burn 2 blood as she announces a directed action to lock a younger vampire of the target", () => {
  const N = "Katherine Wiese (G7)";
  function run(tweak: (s: GameState) => void = () => {}) {
    const s = threeSeatGame();
    Object.assign(give(actorOf(s), N), { blood: 5, capacity: 6 });
    for (const m of s.seats[1]!.minions) Object.assign(m, { capacity: 4, blood: 3 });
    tweak(s);
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", `bleed:${actorOf(s).id}`]]);
    const dp = e.decision()!;
    const lock = dp.options.filter((o) => o.id.startsWith(`choice:${N}:`));
    return { s, e, dp, lock };
  }
  it("offers each younger unlocked vampire of the target, and locks the one chosen for 2 blood", () => {
    const { s, e, lock } = run();
    expect(lock.map((o) => o.id.split(":").pop()).sort()).toEqual(["M", "W"]);
    runTrace(e, [["Alice", lock.find((o) => o.id.endsWith(":W"))!.id]]);
    expect(s.seats[1]!.minions.find((m) => m.id === "W")!.locked).toBe(true);
    expect(s.seats[1]!.minions.find((m) => m.id === "M")!.locked).toBe(false);
    expect(actorOf(s).blood).toBe(3);
    expect(actorOf(s).attached.find((p) => p.card.name === N)!.usedThisTurn).toBe(true);
  });
  it("only YOUNGER, only unlocked, and only with 2 blood to burn (negative space)", () => {
    expect(run((s) => s.seats[1]!.minions.forEach((m) => { m.capacity = 8; })).lock).toHaveLength(0);
    expect(run((s) => s.seats[1]!.minions.forEach((m) => { m.locked = true; })).lock).toHaveLength(0);
    expect(run((s) => { actorOf(s).blood = 1; }).lock).toHaveLength(0);
  });
  it("can be declined, and then nothing is burned or locked", () => {
    const { s, e, dp } = run();
    const decline = dp.options.find((o) => o.id === "pass");
    expect(decline, "a decline option").toBeDefined();
    runTrace(e, [["Alice", decline!.id]]);
    expect(actorOf(s).blood).toBe(5);
    expect(s.seats[1]!.minions.some((m) => m.locked)).toBe(false);
  });
  it("has +1 bleed", () => {
    const { s } = run();
    expect(currentBleed(s, actionOf(s))).toBe(2);
  });
});

describe("Aisling Sturbridge — after a successful action, discard a Blood Sorcery card to unlock", () => {
  const N = "Aisling Sturbridge (G6)";
  function run(hand: Array<{ id: string; name: string }>) {
    const s = threeSeatGame();
    Object.assign(give(actorOf(s), N), { blood: 5, capacity: 6 });
    s.seats[0]!.hand = hand;
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", `bleed:${actorOf(s).id}`]]);
    let dp = e.decision()!;
    for (let i = 0; i < 40 && s.frames.some((f) => f.kind === "action") && !dp.options.some((o) => o.id.startsWith(`choice:${N}:`)); i++) {
      runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      dp = e.decision()!;
    }
    return { s, e, dp, offers: dp.options.filter((o) => o.id.startsWith(`choice:${N}:`)) };
  }
  it("offers exactly the Blood Sorcery cards, and discarding one unlocks her", () => {
    const { s, e, offers } = run([{ id: "h1", name: "Hunger of Marduk" }, { id: "h2", name: "Anticipation" }]);
    expect(offers.map((o) => o.id.split(":").pop())).toEqual(["h1"]);
    expect(actorOf(s).locked).toBe(true);
    runTrace(e, [["Alice", offers[0]!.id]]);
    expect(actorOf(s).locked).toBe(false);
    expect(s.seats[0]!.hand.some((c) => c.id === "h1")).toBe(false);
    expect(s.seats[0]!.hand.some((c) => c.id === "h2")).toBe(true);
    expect(actorOf(s).attached.find((p) => p.card.name === N)!.usedThisTurn).toBe(true);
  });
  it("nothing when no card in hand requires Blood Sorcery (negative space)", () => {
    expect(run([{ id: "h2", name: "Anticipation" }]).offers).toHaveLength(0);
  });
  it("nothing after a blocked (unsuccessful) action", () => {
    const s = threeSeatGame();
    Object.assign(give(actorOf(s), N), { blood: 5, capacity: 6 });
    s.seats[0]!.hand = [{ id: "h1", name: "Hunger of Marduk" }];
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Alice", `bleed:${actorOf(s).id}`]]);
    let seen = false;
    for (let i = 0; i < 80 && e.decision() && s.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      const dp = e.decision()!;
      if (dp.options.some((o) => o.id.startsWith(`choice:${N}:`))) seen = true;
      const pick = dp.options.find((o) => o.id === `block:${bobOf(s).id}`) ?? dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:dodge") ?? dp.options[0]!;
      runTrace(e, [[dp.seat, pick.id]]);
    }
    expect(seen).toBe(false);
  });
});

describe("Kaiser — once each action, discard a card requiring Disciplines to reduce a bleed against you", () => {
  const N = "Kaiser (G6)";
  /** Carol (Alice's predator) bleeds Alice. */
  function run(hand: Array<{ id: string; name: string }>) {
    const s = threeSeatGame();
    const turn = s.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.seat = "Carol";
    Object.assign(give(actorOf(s), N), { blood: 5, capacity: 6 });
    s.seats[0]!.hand = hand;
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [["Carol", "bleed:N"]]);
    let dp = e.decision()!;
    for (let i = 0; i < 20 && !dp.options.some((o) => o.id.includes(":discardReduce:")) && s.frames.some((f) => f.kind === "action"); i++) {
      runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      dp = e.decision()!;
    }
    return { s, e, dp, offers: dp.options.filter((o) => o.id.includes(":discardReduce:")) };
  }
  it("offers only cards that require a Discipline, and reduces the bleed by 1, once", () => {
    const { s, e, offers } = run([{ id: "h1", name: "Anticipation" }, { id: "h2", name: "Hunger of Marduk" }, { id: "h3", name: "Villein" }]);
    expect(offers.map((o) => o.id.split(":").pop()).sort()).toEqual(["h1", "h2"]);
    const before = currentBleed(s, actionOf(s));
    runTrace(e, [["Alice", offers[0]!.id]]);
    expect(currentBleed(s, actionOf(s))).toBe(before - 1);
    expect(e.decision()!.options.some((o) => o.id.includes(":discardReduce:"))).toBe(false);
  });
  it("nothing for a hand with no Discipline card,", () => {
    expect(run([{ id: "h3", name: "Villein" }]).offers).toHaveLength(0);
  });
});
