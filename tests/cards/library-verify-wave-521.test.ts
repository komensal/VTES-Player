/**
 * The Haunting (3.894, 100894):
 * "[dem] Ⓓ Put this card on a minion. The attached minion burns 1 blood or
 *  life during their unlock phase. Minions can burn this card as an action.
 *  A minion can have only one The Haunting. [DEM] As above, and this is a +1
 *  stealth action."
 * No rulings.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions.find((m) => m.id === "V1")!;
const w = (s: GameState) => s.seats[1]!.minions.find((m) => m.id === "W")!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const haunting = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:The Haunting:"));
const onTarget = (opts: string[], target: string) => opts.filter((x) => x.includes(`:${target}:`));

function table(o: { level?: "basic" | "superior" | undefined; foeAlly?: boolean } = {}) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "h0", name: "The Haunting" }];
  Object.assign(v1(state), { blood: 4, capacity: 7, disciplines: { dem: o.level ?? "basic" } });
  Object.assign(w(state), { blood: 4, capacity: 5 });
  if (o.foeAlly) state.seats[1]!.minions.push(makeMinion("A", "Bob", { kind: "ally", blood: 3, capacity: 0 }));
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function passUntil(t: ReturnType<typeof table>, done: () => boolean) {
  for (let i = 0; i < 60 && !done(); i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    runTrace(t.engine, [[dp.seat, pick.id]]);
  }
}

/** Play it on `target` and finish the action. */
function haunted(o: { level?: "basic" | "superior"; target?: "W" | "A" } = {}) {
  const target = o.target ?? "W";
  const t = table({ level: o.level, foeAlly: target === "A" });
  runTrace(t.engine, [["Alice", onTarget(haunting(t.engine), target)[0]!]]);
  passUntil(t, () => t.state.frames.length <= 1);
  const m = t.state.seats[1]!.minions.find((x) => x.id === target)!;
  return { ...t, m };
}

/** The stealth of the announced action. */
function stealthOf(level: "basic" | "superior") {
  const t = table({ level });
  runTrace(t.engine, [["Alice", onTarget(haunting(t.engine), "W").find((x) => x.includes(`:${level}:`))!]]);
  const action = () => t.state.frames.find((f) => f.kind === "action");
  for (let i = 0; i < 4 && !action(); i++) runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
  const af = action();
  if (af?.kind !== "action") throw new Error("no action");
  return currentStealth(t.state, af.actionId);
}

describe("The Haunting (100894)", () => {
  it("[dem] has no stealth; [DEM] is a +1 stealth action", () => {
    expect(stealthOf("basic")).toBe(0);
    expect(stealthOf("superior")).toBe(1);
  });

  it("is offered on any minion, needs Dementation", () => {
    expect(onTarget(haunting(table().engine), "W").length).toBeGreaterThan(0);
    expect(onTarget(haunting(table().engine), "V1").length).toBeGreaterThan(0);
    const t = table();
    v1(t.state).disciplines = {};
    expect(haunting(t.engine)).toEqual([]);
  });

  it("the bearer burns 1 blood in their unlock phase; an ally burns 1 life", () => {
    for (const target of ["W", "A"] as const) {
      const t = haunted({ target });
      expect(t.m.attached.map((p) => p.card.name)).toContain("The Haunting");
      const before = t.m.blood;
      const own = v1(t.state).blood;
      // Run into Bob's turn, past his unlock phase.
      passUntil(t, () => t.state.frames.some((f) => f.kind === "turn" && f.seat === "Bob" && f.phase === "minion"));
      const after = t.state.seats[1]!.minions.find((x) => x.id === target)!;
      expect(after.blood).toBe(before - 1);
      expect(v1(t.state).blood).toBe(own);
    }
  });

  it("only one per minion", () => {
    const t = table();
    w(t.state).attached.push(...haunted().m.attached);
    const again = haunting(t.engine);
    expect(onTarget(again, "N").length).toBeGreaterThan(0); // positive control
    expect(onTarget(again, "W")).toEqual([]);
  });

  it("minions can burn it as an action", () => {
    const t = haunted();
    passUntil(t, () => t.state.frames.some((f) => f.kind === "turn" && f.seat === "Bob" && f.phase === "minion"));
    const card = w(t.state).attached.find((p) => p.card.name === "The Haunting")!;
    const burn = ids(t.engine).find((x) => x.startsWith("act:The Haunting:") && x.includes(card.card.id));
    expect(burn).toBeDefined();
    runTrace(t.engine, [["Bob", burn!]]);
    passUntil(t, () => t.state.frames.length <= 1);
    expect(w(t.state).attached.map((p) => p.card.name)).not.toContain("The Haunting");
  });

  it("a torpid vampire is a minion too and may be targeted", () => {
    const t = table();
    w(t.state).inTorpor = true;
    expect(onTarget(haunting(t.engine), "W").length).toBeGreaterThan(0);
  });

  it("is a Ⓓ action against another's minion, undirected on your own", () => {
    const blockers = (target: "W" | "V1") => {
      const t = table();
      t.state.seats[2]!.minions.push(makeMinion("C", "Carol", { blood: 3, capacity: 4 }));
      runTrace(t.engine, [["Alice", onTarget(haunting(t.engine), target)[0]!]]);
      const seats = new Set<string>();
      for (let i = 0; i < 30 && t.state.frames.length > 1; i++) {
        const dp = t.engine.decision();
        if (!dp) break;
        if (dp.options.some((o) => o.id.startsWith("block:"))) seats.add(dp.seat);
        runTrace(t.engine, [[dp.seat, "pass"]]);
      }
      return [...seats].sort();
    };
    expect(blockers("W")).toEqual(["Bob"]);
    expect(blockers("V1")).toEqual(["Bob", "Carol"]); // prey and predator
  });
});
