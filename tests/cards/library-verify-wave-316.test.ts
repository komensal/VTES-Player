/**
 * Wave 316 — priority resource and bleed actions.
 *
 * Dominate Kine (100573), Fifth Tradition: Hospitality (100727),
 * Fourth Tradition: The Accounting (100782), Restoration (101613),
 * Slaughtering the Herd (101801), Social Charm (101819), Tier of Souls
 * (101984). Official card text from data/vtes-raw.json; rules:lookup was
 * run for every card. Rulebook p. 34 keeps a vampire in torpor controlled,
 * and p. 6 drains blood gained above capacity.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function entry(state: GameState, cardId: string): PermanentInPlay | undefined {
  return state.seats
    .flatMap((s) => [...s.permanents, ...s.minions.flatMap((m) => m.attached)])
    .find((p) => p.card.id === cardId);
}

function setup(
  card: string,
  disciplines: Record<string, "basic" | "superior">,
  tweak: (state: GameState) => void = () => {},
): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 6, capacity: 8 });
  state.seats[0]!.hand.push({ id: "c", name: card });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Pass only through windows that really offer pass; never answer a choice by accident. */
function passUntil(engine: VtesEngine, done: () => boolean, limit = 100): void {
  for (let i = 0; i < limit && !done(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const pass = dp.options.find((o) => o.id === "pass" || o.id === "end");
    if (!pass) throw new Error(`no pass/end in ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`);
    runTrace(engine, [[dp.seat, pass.id]]);
  }
  if (!done()) throw new Error("passUntil budget exhausted");
}

function playAndResolve(engine: VtesEngine, state: GameState, playId: string): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision to play from");
  runTrace(engine, [[dp.seat, playId]]);
  passUntil(engine, () => !state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
}

function permanent(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["location"],
    ...over,
  };
}

describe("Dominate Kine (100573)", () => {
  it("basic is a 2-blood, +1 stealth bleed action with +1 bleed", () => {
    const { state, engine } = setup("Dominate Kine", { dom: "basic" });
    const preyPool = state.seats[1]!.pool;
    playAndResolve(engine, state, "play:Dominate Kine:basic:V1:c");
    expect(find(state, "V1").blood).toBe(4);
    expect(state.seats[1]!.pool).toBe(preyPool - 2);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("RTR 19980623: superior steals only control of a location, preserving its other state", () => {
    const { state, engine } = setup("Dominate Kine", { dom: "superior" }, (s) => {
      s.seats[1]!.permanents.push(permanent("loc", "Alamut", { locked: true, counters: 2 }));
    });
    playAndResolve(engine, state, "play:Dominate Kine:superior:V1:loc:c");
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "loc")).toBe(false);
    const stolen = state.seats[0]!.permanents.find((p) => p.card.id === "loc");
    expect(stolen).toBeDefined();
    expect(stolen?.locked).toBe(true);
    expect(stolen?.counters).toBe(2);
    expect(ids(engine).some((id) => id.startsWith("choice:"))).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "loc")).toBe(false);
  });

  it("RTR 19960112 (7447.100573): stolen locquipment may be put on any minion of the new controller", () => {
    const { state, engine } = setup("Dominate Kine", { dom: "superior" }, (s) => {
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 2 }));
      const h = testRegistry["Living Manse"]!;
      find(s, "W").attached.push(permanent("lm", "Living Manse", {
        statics: h.permanentStatics ?? {},
        tags: h.permanentTags ?? [],
      }));
    });
    runTrace(engine, [["Alice", "play:Dominate Kine:superior:V1:lm:c"]]);
    passUntil(engine, () => ids(engine).some((id) => id.startsWith("choice:Living Manse:lm:relocate:")));
    expect(ids(engine).filter((id) => id.startsWith("choice:Living Manse:lm:relocate:")).sort()).toEqual([
      "choice:Living Manse:lm:relocate:V1",
      "choice:Living Manse:lm:relocate:V2",
    ]);
    expect(ids(engine)).not.toContain("choice:Living Manse:lm:relocate:W");
    expect(ids(engine)).not.toContain("choice:Living Manse:lm:relocate:M");
    runTrace(engine, [["Alice", "choice:Living Manse:lm:relocate:V2"]]);
    expect(find(state, "V2").attached.some((p) => p.card.id === "lm")).toBe(true);
    expect(find(state, "W").attached.some((p) => p.card.id === "lm")).toBe(false);
    expect(entry(state, "lm")?.controller).toBe("Alice");
  });
});

describe("Fifth Tradition: Hospitality (100727)", () => {
  it("requires a prince or justicar, with a positive control for each title", () => {
    for (const title of [null, "prince", "justicar"] as const) {
      const { state, engine } = setup("Fifth Tradition: Hospitality", {}, (s) => {
        s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1 }));
        find(s, "V1").title = title;
      });
      expect(ids(engine).some((id) => id.startsWith("play:Fifth Tradition: Hospitality"))).toBe(title !== null);
      expect(find(state, "V2")).toBeDefined();
    }
  });

  it("adds 4 blood at +1 stealth to another vampire, including an opponent in torpor", () => {
    const { state, engine } = setup("Fifth Tradition: Hospitality", {}, (s) => {
      find(s, "V1").title = "prince";
      Object.assign(find(s, "W"), { inTorpor: true, blood: 1, capacity: 6 });
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { capacity: 2 }), counters: 0 });
      find(s, "M").kind = "ally";
    });
    const options = ids(engine).filter((id) => id.startsWith("play:Fifth Tradition: Hospitality"));
    expect(options).toContain("play:Fifth Tradition: Hospitality:basic:V1:W:c");
    expect(options).toContain("play:Fifth Tradition: Hospitality:basic:V1:N:c");
    expect(options.some((id) => id.includes(":V1:V1:"))).toBe(false);
    expect(options.some((id) => id.includes(":M:"))).toBe(false);
    expect(options.some((id) => id.includes(":U:"))).toBe(false);
    playAndResolve(engine, state, "play:Fifth Tradition: Hospitality:basic:V1:W:c");
    expect(find(state, "W").blood).toBe(5);
    expect(find(state, "V1").blood).toBe(5);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });
});

describe("Fourth Tradition: The Accounting (100782)", () => {
  it("offers only your own younger uncontrolled vampires, never equal or older ones", () => {
    const { state, engine } = setup("Fourth Tradition: The Accounting", {}, (s) => {
      Object.assign(find(s, "V1"), { title: "justicar", capacity: 5 });
      s.seats[0]!.uncontrolled.push(
        { card: makeMinion("U", "Alice", { capacity: 4 }), counters: 0 },
        { card: makeMinion("E", "Alice", { capacity: 5 }), counters: 0 },
        { card: makeMinion("O", "Alice", { capacity: 6 }), counters: 0 },
      );
      s.seats[1]!.uncontrolled.push({ card: makeMinion("B", "Bob", { capacity: 2 }), counters: 0 });
    });
    const options = ids(engine).filter((id) => id.startsWith("play:Fourth Tradition: The Accounting"));
    expect(options).toEqual(["play:Fourth Tradition: The Accounting:basic:V1:U:c"]);
  });

  it("adds exactly 3 blood at +1 stealth and pays its 1-blood cost", () => {
    const { state, engine } = setup("Fourth Tradition: The Accounting", {}, (s) => {
      Object.assign(find(s, "V1"), { title: "prince", blood: 5, capacity: 5 });
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { capacity: 4 }), counters: 1 });
    });
    playAndResolve(engine, state, "play:Fourth Tradition: The Accounting:basic:V1:U:c");
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(4);
    expect(find(state, "V1").blood).toBe(4);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("is not offered to an untitled vampire even with a legal target", () => {
    const { state, engine } = setup("Fourth Tradition: The Accounting", {}, (s) => {
      find(s, "V1").title = null;
      s.seats[0]!.uncontrolled.push({ card: makeMinion("U", "Alice", { capacity: 2 }), counters: 0 });
    });
    expect(state.seats[0]!.uncontrolled).toHaveLength(1);
    expect(ids(engine).some((id) => id.startsWith("play:Fourth Tradition: The Accounting"))).toBe(false);
  });
});

describe("Restoration (101613)", () => {
  it.each([
    ["basic", 2],
    ["superior", 3],
  ] as const)("%s is a +1 stealth action gaining exactly %i blood", (mode, amount) => {
    const { state, engine } = setup("Restoration", { for: mode }, (s) => {
      find(s, "V1").blood = 1;
    });
    playAndResolve(engine, state, `play:Restoration:${mode}:V1:c`);
    expect(find(state, "V1").blood).toBe(1 + amount);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("blood above capacity drains to the blood bank (rulebook p. 6)", () => {
    const { state, engine } = setup("Restoration", { for: "superior" }, (s) => {
      Object.assign(find(s, "V1"), { blood: 4, capacity: 5 });
    });
    playAndResolve(engine, state, "play:Restoration:superior:V1:c");
    expect(find(state, "V1").blood).toBe(5);
  });
});

describe("Social Charm (101819)", () => {
  it("basic bleeds for +1 without the superior pool rider", () => {
    const { state, engine } = setup("Social Charm", { pre: "basic" });
    const alicePool = state.seats[0]!.pool;
    const bobPool = state.seats[1]!.pool;
    playAndResolve(engine, state, "play:Social Charm:basic:V1:c");
    expect(state.seats[1]!.pool).toBe(bobPool - 2);
    expect(state.seats[0]!.pool).toBe(alicePool);
  });

  it("superior gains exactly 1 pool after a successful bleed for 1 or more", () => {
    const { state, engine } = setup("Social Charm", { pre: "superior" });
    const alicePool = state.seats[0]!.pool;
    const bobPool = state.seats[1]!.pool;
    playAndResolve(engine, state, "play:Social Charm:superior:V1:c");
    expect(state.seats[1]!.pool).toBe(bobPool - 2);
    expect(state.seats[0]!.pool).toBe(alicePool + 1);
    expect(state.edge).toBe("Alice");
  });

  it("superior gains no pool when the bleed is reduced to zero", () => {
    const { state, engine } = setup("Social Charm", { pre: "superior" }, (s) => {
      find(s, "W").disciplines = { aus: "superior" };
      s.seats[1]!.hand.push({ id: "tc", name: "Telepathic Counter" });
    });
    const alicePool = state.seats[0]!.pool;
    const bobPool = state.seats[1]!.pool;
    runTrace(engine, [["Alice", "play:Social Charm:superior:V1:c"]]);
    for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
      const dp = engine.decision()!;
      const counter = dp.options.find((o) => o.id === "play:Telepathic Counter:superior:W:tc");
      const pick = counter ?? dp.options.find((o) => o.id === "pass");
      if (!pick) throw new Error(`no useful option in ${dp.window}`);
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(state.seats[1]!.pool).toBe(bobPool);
    expect(state.seats[0]!.pool).toBe(alicePool);
    expect(state.edge).toBeNull();
  });
});

describe("Slaughtering the Herd (101801)", () => {
  it("basic is a 2-blood bleed action for +2", () => {
    const { state, engine } = setup("Slaughtering the Herd", { dom: "basic" });
    const bobPool = state.seats[1]!.pool;
    playAndResolve(engine, state, "play:Slaughtering the Herd:basic:V1:c");
    expect(state.seats[1]!.pool).toBe(bobPool - 3);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("allies cannot block the basic action, while a vampire still can", () => {
    for (const ally of [false, true]) {
      const { state, engine } = setup("Slaughtering the Herd", { dom: "basic" }, (s) => {
        if (ally) find(s, "W").kind = "ally";
      });
      runTrace(engine, [["Alice", "play:Slaughtering the Herd:basic:V1:c"]]);
      for (let i = 0; i < 30; i++) {
        const dp = engine.decision()!;
        if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:"))) break;
        runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")!.id]]);
      }
      const bobOptions = ids(engine);
      expect(bobOptions).toContain("block:M");
      expect(bobOptions.includes("block:W")).toBe(!ally);
    }
  });

  it("superior targets a predator vampire only", () => {
    const { state, engine } = setup("Slaughtering the Herd", { dom: "superior" }, (s) => {
      s.seats[2]!.minions.push(makeMinion("C2", "Carol", { blood: 2 }));
      find(s, "C2").kind = "ally";
    });
    const options = ids(engine).filter((id) => id.startsWith("play:Slaughtering the Herd:superior"));
    expect(options).toEqual(["play:Slaughtering the Herd:superior:V1:N:c"]);
  });

  it("the 4-blood buyoff is offered only during the bearer's own minion phase", () => {
    const { state, engine } = setup("Slaughtering the Herd", { dom: "superior" }, (s) => {
      Object.assign(find(s, "N"), { blood: 6, capacity: 8 });
    });
    playAndResolve(engine, state, "play:Slaughtering the Herd:superior:V1:N:c");
    expect(entry(state, "c")?.linkedMinion).toBe("V1");
    const turn = state.frames.find((f) => f.kind === "turn");
    if (turn?.kind !== "turn") throw new Error("no turn frame");
    turn.seat = "Carol";
    turn.phase = "master";
    turn.masterActionsLeft = 1;
    expect(ids(engine).some((id) => id.startsWith("ability:Slaughtering the Herd:c:buyoff"))).toBe(false);
    turn.phase = "minion";
    expect(ids(engine)).toContain("ability:Slaughtering the Herd:c:buyoff");
    find(state, "N").blood = 3;
    expect(ids(engine).some((id) => id.startsWith("ability:Slaughtering the Herd:c:buyoff"))).toBe(false);
    find(state, "N").blood = 4;
    runTrace(engine, [["Carol", "ability:Slaughtering the Herd:c:buyoff"]]);
    expect(find(state, "N").blood).toBe(0);
    expect(entry(state, "c")).toBeUndefined();
  });
});

describe("Tier of Souls (101984)", () => {
  it("can steal from a controlled vampire in torpor (rulebook p. 34), without combat", () => {
    const { state, engine } = setup("Tier of Souls", { ani: "basic" }, (s) => {
      Object.assign(find(s, "V1"), { blood: 1, capacity: 5 });
      Object.assign(find(s, "W"), { inTorpor: true, blood: 2 });
    });
    expect(ids(engine)).toContain("play:Tier of Souls:basic:V1:W:c");
    playAndResolve(engine, state, "play:Tier of Souls:basic:V1:W:c");
    expect(find(state, "W").blood).toBe(1);
    expect(find(state, "V1").blood).toBe(2);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
  });

  it("steals an ally's life, and a bloodless prey minion is not a target", () => {
    const { state, engine } = setup("Tier of Souls", { ani: "basic" }, (s) => {
      Object.assign(find(s, "V1"), { blood: 1, capacity: 5 });
      Object.assign(find(s, "W"), { kind: "ally", blood: 2, capacity: 2 });
      find(s, "M").blood = 0;
    });
    const options = ids(engine).filter((id) => id.startsWith("play:Tier of Souls:basic"));
    expect(options).toContain("play:Tier of Souls:basic:V1:W:c");
    expect(options).not.toContain("play:Tier of Souls:basic:V1:M:c");
    playAndResolve(engine, state, "play:Tier of Souls:basic:V1:W:c");
    expect(find(state, "W").blood).toBe(1);
    expect(find(state, "V1").blood).toBe(2);
  });

  it("a vampire can have only one attached copy, while the non-attaching basic mode stays legal", () => {
    const { state, engine } = setup("Tier of Souls", { ani: "superior" }, (s) => {
      find(s, "W").blood = 3;
    });
    playAndResolve(engine, state, "play:Tier of Souls:superior:V1:W:c");
    expect(entry(state, "c")).toBeDefined();
    expect(find(state, "W").blood).toBe(2);
    expect(find(state, "V1").blood).toBe(7);
    state.seats[0]!.hand.push({ id: "second", name: "Tier of Souls" });
    // Model a later action after the ordinary same-named-action-per-turn
    // record has cleared, so the attachment limit is the only superior gate.
    find(state, "V1").locked = false;
    find(state, "V1").playedSinceUnlock = [];
    const options = ids(engine).filter((id) => id.startsWith("play:Tier of Souls"));
    expect(options.some((id) => id.includes(":superior:"))).toBe(false);
    expect(options.some((id) => id.includes(":basic:"))).toBe(true);
  });

  it("the superior bleed bonus does not apply against a Methuselah who is not your prey", () => {
    const { state, engine } = setup("Tier of Souls", { ani: "superior", dem: "basic" }, (s) => {
      find(s, "W").blood = 3;
      s.seats[0]!.hand.push({ id: "ks", name: "Kindred Spirits" });
    });
    playAndResolve(engine, state, "play:Tier of Souls:superior:V1:W:c");
    find(state, "V1").locked = false;
    const carolPool = state.seats[2]!.pool;
    playAndResolve(engine, state, "play:Kindred Spirits:basic:V1:Carol:ks");
    expect(state.seats[2]!.pool).toBe(carolPool - 1);
  });

  it("another minion can burn the attachment as a directed action", () => {
    const { state, engine } = setup("Tier of Souls", { ani: "superior" }, (s) => {
      find(s, "W").blood = 3;
    });
    playAndResolve(engine, state, "play:Tier of Souls:superior:V1:W:c");
    passUntil(engine, () => {
      const turn = state.frames.find((f) => f.kind === "turn");
      return turn?.kind === "turn" && turn.seat === "Bob" && turn.phase === "minion";
    });
    const burn = ids(engine).find((id) => id.startsWith("act:Tier of Souls:c:burn:W"));
    expect(burn).toBeDefined();
    runTrace(engine, [["Bob", burn!]]);
    const action = state.frames.find((f) => f.kind === "action");
    expect(action?.kind === "action" && action.directed).toBe(true);
    expect(action?.kind === "action" && action.target).toBe("Alice");
    passUntil(engine, () => !state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
    expect(entry(state, "c")).toBeUndefined();
  });
});
