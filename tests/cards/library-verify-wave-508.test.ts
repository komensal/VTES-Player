/**
 * Verification wave 508: Gestalt (100815), Gremlins (100856), Gurchon Hall
 * (100871), Guru (100872), Growing Fury (100862), Guard Duty (100864).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { actualDisciplinesOf, disciplinesOf } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const entry = (id: string, name: string, extra: Partial<PermanentInPlay> = {}): PermanentInPlay => ({
  card: { id, name },
  locked: false,
  usedThisPhase: false,
  statics: {},
  tags: [],
  ...extra,
});
const action = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action frame");
  return f;
};
/** Pass (or take the first option) until `done`. */
function walk(e: VtesEngine, done: () => boolean): void {
  for (let i = 0; i < 80 && e.decision() && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
  }
}

// ---------------------------------------------------------------------------

describe("Gremlins (100856)", () => {
  function game(level: "basic" | "superior", discipline = "myt"): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = { [discipline]: level };
    state.seats[0]!.hand = [{ id: "gr", name: "Gremlins" }];
    v1.attached.push(entry("own", "Laptop Computer", { tags: ["equipment"] }));
    find(state, "W").attached.push(
      entry("lap", "Laptop Computer", { tags: ["equipment"] }),
      entry("swd", "Sword of Troile", { tags: ["equipment", "weapon", "melee"] }),
      entry("gun", "Desert Eagle", { tags: ["equipment", "weapon", "gun"] }),
    );
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Gremlins"));

  it("[myt] burns another Methuselah's non-melee equipment — not a melee weapon, not your own", () => {
    const { state, engine } = game("basic");
    const offered = plays(engine);
    expect(offered).toHaveLength(2);
    expect(offered.some((x) => x.includes(":lap:"))).toBe(true);
    expect(offered.some((x) => x.includes(":gun:"))).toBe(true);
    expect(offered.some((x) => x.includes(":swd:") || x.includes(":own:"))).toBe(false);
    engine.choose(offered.find((x) => x.includes(":lap:"))!);
    walk(engine, () => state.frames.some((f) => f.kind === "action"));
    expect(currentStealth(state, action(state).actionId)).toBe(1);
    expect(action(state).target).toBe("Bob");
    walk(engine, () => !state.frames.some((f) => f.kind === "action"));
    expect(find(state, "W").attached.map((p) => p.card.id)).toEqual(["swd", "gun"]);
  });

  it("LSJ 20090324: [myt] is directed against the Methuselah controlling the equipment, not the minion it is on", () => {
    const { state, engine } = game("basic");
    // Bob's vampire carries Carol's gun; Alice's vampire carries Bob's card.
    find(state, "W").attached.find((p) => p.card.id === "gun")!.controller = "Carol";
    find(state, "V1").attached.find((p) => p.card.id === "own")!.controller = "Bob";
    const fresh = new VtesEngine(state, testRegistry);
    const offered = plays(fresh);
    expect(offered.some((x) => x.includes(":own:"))).toBe(true);
    fresh.choose(offered.find((x) => x.includes(":gun:"))!);
    walk(fresh, () => state.frames.some((f) => f.kind === "action"));
    expect(action(state).target).toBe("Carol");
  });

  it("[myt] needs Mytherceria, and offers nothing with only a melee weapon about", () => {
    const { state } = game("basic", "cel");
    expect(plays(new VtesEngine(state, testRegistry))).toHaveLength(0);
    const melee = game("basic");
    find(melee.state, "W").attached = find(melee.state, "W").attached.filter((p) => p.card.id === "swd");
    expect(plays(new VtesEngine(melee.state, testRegistry))).toHaveLength(0);
  });

  it("LSJ 20011204-3: [dom] is a +1 bleed with no stealth; [MYT] a +1 stealth +1 bleed", () => {
    for (const [level, discipline, mode, stealth] of [
      ["basic", "dom", "basic", 0],
      ["superior", "myt", "superior", 1],
    ] as const) {
      const { state, engine } = game(level, discipline);
      const option = plays(engine).find((x) => x.startsWith(`play:Gremlins:${mode}:V1`))!;
      engine.choose(option);
      walk(engine, () => state.frames.some((f) => f.kind === "action"));
      expect(currentStealth(state, action(state).actionId)).toBe(stealth);
      walk(engine, () => !state.frames.some((f) => f.kind === "action"));
      expect(state.seats[1]!.pool).toBe(8); // bleed 1 + 1
    }
    // Basic Mytherceria has no [MYT] bleed.
    const { engine } = game("basic");
    expect(plays(engine).some((x) => x.startsWith("play:Gremlins:superior"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------

describe("Gestalt (100815)", () => {
  interface Opts {
    level?: "basic" | "superior";
    reactor?: Partial<MinionState>;
    bb2?: Partial<MinionState>;
    bb3?: Partial<MinionState>;
    stealth?: boolean;
  }
  /** Alice hunts (+1 stealth); Bob's W (a Blood Brother) attempts to block. */
  function game(o: Opts = {}): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    find(state, "V1").blood = 1;
    Object.assign(find(state, "W"), {
      clan: "Blood Brother", printedCircle: "Chicago", blood: 3,
      disciplines: { san: o.level ?? "basic" }, ...o.reactor,
    });
    const bb = (id: string, extra: Partial<MinionState>) =>
      makeMinion(id, "Bob", { clan: "Blood Brother", printedCircle: "Chicago", ...extra });
    state.seats[1]!.minions = [find(state, "W"), bb("B2", { disciplines: { pot: "superior" }, ...o.bb2 }),
      bb("B3", { disciplines: { cel: "basic" }, ...o.bb3 })];
    state.seats[1]!.hand = [{ id: "g", name: "Gestalt" }];
    state.seats[0]!.hand = [];
    const engine = new VtesEngine(state, testRegistry);
    if (o.stealth === false) runTrace(engine, [["Alice", "bleed:V1"]]);
    else runTrace(engine, [["Alice", "hunt:V1"]]);
    runTrace(engine, [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    runTrace(engine, [["Bob", "block:W"]]);
    walk(engine, () => engine.decision()?.seat === "Bob");
    return { state, engine };
  }
  const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Gestalt"));
  const pick = (id: string) => `choice:Gestalt:g:prePlayPick:${id}`;
  const settle = (e: VtesEngine) => {
    for (let i = 0; i < 6 && e.decision()?.window === "card.asPlayed"; i++) e.choose("pass");
  };

  it("X counts the reacting vampire; each chosen burns 1 blood and the reactor gets +X intercept", () => {
    const { state, engine } = game();
    engine.choose(plays(engine)[0]!);
    expect(ids(engine)).toContain(pick("B2"));
    expect(ids(engine)).toContain(pick("B3"));
    engine.choose(pick("B2"));
    engine.choose(pick("B3"));
    settle(engine);
    expect(currentIntercept(state, action(state).actionId, "W")).toBe(3);
    expect([find(state, "W").blood, find(state, "B2").blood, find(state, "B3").blood]).toEqual([2, 1, 1]);
    // [san] grants no Disciplines.
    expect(disciplinesOf(find(state, "W"))).toEqual({ san: "basic" });
  });

  it("LSJ 20020609: only the SAME circle, ready and with blood — a vampire with no circle is a circle of one", () => {
    const { state, engine } = game({ bb2: { printedCircle: "Kiev" }, bb3: { blood: 0 } });
    engine.choose(plays(engine)[0]!);
    expect(ids(engine).some((x) => x.startsWith("choice:Gestalt"))).toBe(false);
    settle(engine);
    expect(currentIntercept(state, action(state).actionId, "W")).toBe(1);
    expect(find(state, "B2").blood).toBe(2);

    const none = { printedCircle: undefined } as unknown as Partial<MinionState>;
    const alone = game({ reactor: none, bb2: none });
    alone.engine.choose(plays(alone.engine)[0]!);
    expect(ids(alone.engine).some((x) => x.startsWith("choice:Gestalt"))).toBe(false);
  });

  it("is offered only when intercept is needed, to a reactor with blood and Sanguinus", () => {
    expect(plays(game().engine).length).toBeGreaterThan(0);
    expect(plays(game({ stealth: false }).engine)).toHaveLength(0);
    expect(plays(game({ reactor: { blood: 0 } }).engine)).toHaveLength(0);
    expect(plays(game({ reactor: { disciplines: {} } }).engine)).toHaveLength(0);
    expect(plays(game().engine).some((x) => x.startsWith("play:Gestalt:superior"))).toBe(false);
  });

  it("[SAN] the reactor plays cards as if it had the chosen brothers' Disciplines, for this action only", () => {
    const { state, engine } = game({ level: "superior" });
    engine.choose(plays(engine).find((x) => x.startsWith("play:Gestalt:superior"))!);
    engine.choose(pick("B2"));
    engine.choose(`choice:Gestalt:g:prePlayPick:done`);
    settle(engine);
    const w = find(state, "W");
    expect(currentIntercept(state, action(state).actionId, "W")).toBe(2);
    expect(disciplinesOf(w)).toEqual({ san: "superior", pot: "superior" }); // not B3's Celerity
    expect(actualDisciplinesOf(w)).toEqual({ san: "superior" });
    walk(engine, () => !state.frames.some((f) => f.kind === "action"));
    expect(disciplinesOf(find(state, "W"))).toEqual({ san: "superior" });
  });
});

// ---------------------------------------------------------------------------

describe("Gurchon Hall (100871)", () => {
  function options(vampires: number, torpid = false): string[] {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    find(state, "V1").blood = 1;
    if (vampires === 2) state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1, inTorpor: torpid }));
    state.seats[0]!.permanents.push(entry("gh", "Gurchon Hall", { tags: ["location", "huntingGround"] }));
    const e = new VtesEngine(state, testRegistry);
    return ids(e).filter((x) => x.startsWith("ability:Gurchon Hall"));
  }

  it("PIB 20130221: you need two ready vampires to gain blood", () => {
    expect(options(1)).toEqual([]);
    expect(options(2, true)).toEqual([]);
    expect(options(2)).toEqual(["ability:Gurchon Hall:gh:V1+V2"]);
  });

  it("requires a ready cardinal or regent, costs 3 pool and is unique", () => {
    const plays = (title: MinionState["title"], torpid = false) => {
      const state = threeSeatGame();
      find(state, "V1").inTorpor = torpid;
      const tf = state.frames[0]!;
      if (tf.kind !== "turn") throw new Error("no turn");
      tf.phase = "master";
      tf.masterActionsLeft = 1;
      find(state, "V1").title = title;
      find(state, "V1").sect = "sabbat";
      state.seats[0]!.hand = [{ id: "gh", name: "Gurchon Hall" }];
      return { state, e: new VtesEngine(state, testRegistry) };
    };
    for (const title of ["cardinal", "regent"] as const) {
      const { state, e } = plays(title);
      e.choose(ids(e).find((x) => x.startsWith("play:Gurchon Hall"))!);
      walk(e, () => state.seats[0]!.permanents.length > 0);
      expect(state.seats[0]!.pool).toBe(7);
    }
    expect(ids(plays("bishop").e).some((x) => x.startsWith("play:Gurchon Hall"))).toBe(false);
    expect(ids(plays("cardinal", true).e).some((x) => x.startsWith("play:Gurchon Hall"))).toBe(false);
    expect(testRegistry["Gurchon Hall"]!.isUnique).toBe(true);
  });
});

// ---------------------------------------------------------------------------

describe("Guru (100872)", () => {
  function run(used: boolean, caller: "V1" | "V2" = "V1"): number {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { sect: "sabbat", title: "prince" });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { sect: "sabbat", title: "prince" }));
    const guru = entry("g1", "Guru", { tags: ["archetype", "Guru"] });
    guru.usedThisTurn = used;
    v1.attached.push(guru);
    state.seats[0]!.hand = [{ id: "au1", name: "Anarchist Uprising" }];
    const e = new VtesEngine(state, testRegistry);
    e.choose(ids(e).find((x) => x.startsWith("play:Anarchist Uprising") && x.includes(`:${caller}:`))!);
    for (let i = 0; i < 80 && !state.eventLog.some((ev) => ev.type === "ReferendumResolved"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === `vote:${caller}:for`) ?? o.find((x) => x === "pass") ?? o[0]!);
    }
    walk(e, () => !state.frames.some((f) => f.kind === "action"));
    expect(state.eventLog.some((ev) => ev.type === "ReferendumResolved" && ev.passed)).toBe(true);
    return state.eventLog.filter((ev) => ev.type === "BloodGained" && ev.minion === "V1").length;
  }

  it("LSJ 20090115-2: pays once per turn, and only for the bearer's own referendum", () => {
    expect(run(false)).toBe(1);
    expect(run(true)).toBe(0);
    expect(run(false, "V2")).toBe(0);
  });
});

// ---------------------------------------------------------------------------

describe("Growing Fury (100862)", () => {
  /** Alice's V1 bleeds, Bob's M blocks; returns V1's options in `round`. */
  function strikes(round: number, disciplines: MinionState["disciplines"]): string[] {
    const state = threeSeatGame();
    find(state, "V1").disciplines = disciplines;
    state.seats[0]!.hand = [{ id: "gf", name: "Growing Fury" }];
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.round = round;
    for (let i = 0; i < 10; i++) {
      const dp = e.decision()!;
      if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") return ids(e);
      e.choose("pass");
    }
    throw new Error("never asked for a strike");
  }

  it("is not usable in the first round; needs Potence; [pot] has no [POT] mode", () => {
    const has = (o: string[]) => o.filter((x) => x.startsWith("play:Growing Fury"));
    expect(has(strikes(2, { pot: "basic" }))).toEqual(["play:Growing Fury:basic:V1:gf"]);
    expect(has(strikes(1, { pot: "superior" }))).toEqual([]);
    expect(has(strikes(2, {}))).toEqual([]);
  });

  // RTR 19960221: not applicable — the card IS the strike and it deals damage.
  it("RTR 19970630: with a melee weapon the extra damage inherits its aggravation", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { disciplines: { pot: "basic" }, blood: 4 });
    v1.attached.push(entry("fm", "Femur of Toomler", {
      tags: ["equipment", "weapon", "melee"],
      statics: testRegistry["Femur of Toomler"]!.permanentStatics ?? {},
    }));
    state.seats[0]!.hand = [{ id: "gf", name: "Growing Fury" }];
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.round = 2;
    const hit = () => state.eventLog.find((ev) => ev.type === "DamageInflicted" && ev.minion === "M");
    for (let i = 0; i < 40 && !hit(); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x.startsWith("play:Growing Fury") && x.includes(":fm:")) ??
        o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ?? o[0]!);
    }
    // Strength 1 + the Femur's 1 + the card's 2.
    expect(hit()).toMatchObject({ amount: 4, aggravated: true });
  });
});

// ---------------------------------------------------------------------------

describe("Guard Duty (100864)", () => {
  function guarded(extra: Partial<MinionState> = {}): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(entry("rk", "The Rack", { tags: ["location"] }));
    const m = find(state, "M");
    m.locked = true;
    Object.assign(m, extra);
    m.attached.push(entry("gd", "Guard Duty", { tags: ["Guard Duty"], chosenCard: "rk" }));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const STEAL: Array<[string, string]> = [["Alice", "act:The Rack:rk:steal:V1"], ["Alice", "pass"],
    ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]];
  const abilities = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("ability:Guard Duty"));

  it("LSJ 20010714-2: cannot unlock a vampire who cannot attempt to block", () => {
    const free = guarded();
    runTrace(free.engine, STEAL);
    expect(abilities(free.engine)).toHaveLength(2);
    const barred = guarded();
    find(barred.state, "M").attached.push(entry("px", "Pentex™ Subversion", { statics: { cannotBlock: true } }));
    runTrace(barred.engine, STEAL);
    expect(abilities(barred.engine)).toEqual([]);
  });

  // LSJ 20090514: not applicable — a location action keeps its target when the guard unlocks.
  it("ANK 20180623: a third Methuselah's bearer may not block an action not directed at them", () => {
    const { state, engine } = guarded();
    const rack = state.seats[1]!.permanents.pop()!;
    state.seats[2]!.permanents.push({ ...rack, controller: "Carol" });
    runTrace(engine, [STEAL[0]!]);
    const seen: string[] = [];
    walk(engine, () => {
      seen.push(...abilities(engine));
      return !state.frames.some((f) => f.kind === "action");
    });
    expect(seen).toEqual([]);
  });

  it("the block attempt has +1 intercept; with no blood only burning the card is offered", () => {
    const { state, engine } = guarded();
    runTrace(engine, [...STEAL, ["Bob", "ability:Guard Duty:gd:blood"]]);
    expect(currentIntercept(state, action(state).actionId, "M")).toBe(1);
    const dry = guarded({ blood: 0 });
    runTrace(dry.engine, STEAL);
    expect(abilities(dry.engine)).toEqual(["ability:Guard Duty:gd:burn"]);
  });
});
