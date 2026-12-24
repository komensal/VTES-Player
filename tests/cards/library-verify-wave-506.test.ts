/**
 * Verification wave 506 — Fatuus Mastery [100708]. No rulings on the card.
 * docs/fatuus-mastery-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((seat) => seat.minions).find((m) => m.id === id)!;
const seatOf = (s: GameState, id: string) => s.seats.find((c) => c.id === id)!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const offers = (e: VtesEngine, name: string) => ids(e).filter((i) => i.startsWith(`play:${name}:`));
const fm = (s: GameState, minion = "V1") => find(s, minion).attached.find((p) => p.card.id === "fm1");

function passUntil(engine: VtesEngine, stop: () => boolean): void {
  for (let i = 0; i < 80 && !stop(); i++) {
    const dp = engine.decision()!;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
  expect(stop()).toBe(true);
}
function pick(engine: VtesEngine, prefix: string, part = ""): void {
  const id = ids(engine).find((i) => i.startsWith(prefix) && i.includes(part));
  expect(id, ids(engine).join(", ")).toBeDefined();
  engine.choose(id!);
}

function mastery(counters: number): PermanentInPlay {
  return {
    card: { id: "fm1", name: "Fatuus Mastery" },
    statics: { countersPayRequiring: "chi" },
    tags: ["Fatuus Mastery"],
    counters,
    locked: false,
  } as unknown as PermanentInPlay;
}

/** V1 has superior Chimerstry and Alice holds `hand`. */
function game(hand: string[], opts: { blood?: number; counters?: number; level?: "basic" | "superior" } = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    clan: "Ravnos",
    disciplines: { chi: opts.level ?? "superior", dom: "superior" },
    blood: opts.blood ?? 4,
  });
  if (opts.counters !== undefined) find(state, "V1").attached.push(mastery(opts.counters));
  const alice = seatOf(state, "Alice");
  alice.hand.push(...hand.map((name, i) => ({ id: i === 0 && name === "Fatuus Mastery" ? "fm1" : `c${i}`, name })));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Fatuus Mastery (100708): the action", () => {
  it("[chi] puts the card on the acting vampire with no counter, at +1 stealth", () => {
    const { state, engine } = game(["Fatuus Mastery"], { level: "basic" });
    expect(offers(engine, "Fatuus Mastery").every((i) => i.split(":")[2] === "basic")).toBe(true);
    pick(engine, "play:Fatuus Mastery:basic:V1");
    passUntil(engine, () => fm(state) !== undefined);
    expect(fm(state)).toBeDefined();
    expect(fm(state)!.counters ?? 0).toBe(0);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });

  it("[CHI] comes into play with 1 counter", () => {
    const { state, engine } = game(["Fatuus Mastery"]);
    pick(engine, "play:Fatuus Mastery:superior:V1");
    passUntil(engine, () => fm(state) !== undefined);
    expect(fm(state)!.counters).toBe(1);
  });

  it("is not offered without Chimerstry", () => {
    const without = game(["Fatuus Mastery"]);
    find(without.state, "V1").disciplines = { dom: "superior" };
    expect(offers(without.engine, "Fatuus Mastery")).toEqual([]);
    expect(offers(game(["Fatuus Mastery"]).engine, "Fatuus Mastery").length).toBeGreaterThan(0);
  });

  it("gains 1 counter during its controller's unlock phase, not another's", () => {
    const { state, engine } = game([], { counters: 0 });
    const turn = () => state.frames[0] as { kind: string; seat: string; phase: string };
    passUntil(engine, () => turn().seat === "Bob" && turn().phase === "minion");
    expect(fm(state)!.counters).toBe(0);
    passUntil(engine, () => turn().seat === "Alice" && turn().phase === "minion");
    expect(fm(state)!.counters).toBe(1);
  });
});

describe("Fatuus Mastery (100708): counters pay [chi] cards", () => {
  const bleed = (engine: VtesEngine) => {
    pick(engine, "bleed:V1");
    for (let i = 0; i < 4 && engine.decision()!.window === "action.announce"; i++) engine.choose("pass");
  };

  it("some or all of the blood cost: one option per number of counters", () => {
    const { state, engine } = game(["Fata Morgana"], { counters: 3 });
    bleed(engine);
    const got = offers(engine, "Fata Morgana").filter((i) => i.includes(":bleed:"));
    expect(got.map((i) => (i.includes(":counters1:") ? 1 : 0))).toEqual([0, 1]);
    pick(engine, "play:Fata Morgana", ":bleed:counters1:");
    expect(find(state, "V1").blood).toBe(4);
    expect(fm(state)!.counters).toBe(2);
  });

  it("the plain play still spends blood and no counter", () => {
    const { state, engine } = game(["Fata Morgana"], { counters: 3 });
    bleed(engine);
    const plain = offers(engine, "Fata Morgana").find((i) => i.includes(":bleed:") && !i.includes("counters"))!;
    engine.choose(plain);
    expect(find(state, "V1").blood).toBe(3);
    expect(fm(state)!.counters).toBe(3);
  });

  it("a vampire with no blood plays it from counters only; with neither, not at all", () => {
    const rich = game(["Fata Morgana"], { blood: 0, counters: 1 });
    // Blood 0 forces a hunt (p. 21): drop to 0 after the bleed is announced.
    find(rich.state, "V1").blood = 1;
    bleed(rich.engine);
    find(rich.state, "V1").blood = 0;
    const engine = new VtesEngine(rich.state, testRegistry);
    const got = offers(engine, "Fata Morgana");
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((i) => i.includes(":counters1:"))).toBe(true);
    fm(rich.state)!.counters = 0;
    expect(offers(new VtesEngine(rich.state, testRegistry), "Fata Morgana")).toEqual([]);
  });

  it("only cards requiring Chimerstry", () => {
    const { engine } = game(["Conditioning"], { counters: 3 });
    bleed(engine);
    expect(offers(engine, "Conditioning").length).toBeGreaterThan(0);
    expect(offers(engine, "Conditioning").some((i) => i.includes("counters"))).toBe(false);
  });

  it("only the vampire carrying the card", () => {
    const { state, engine } = game(["Fata Morgana"]);
    seatOf(state, "Alice").minions.push(
      makeMinion("V9", "Alice", { clan: "Ravnos", disciplines: { chi: "superior" }, attached: [mastery(3)] }),
    );
    bleed(engine);
    expect(offers(engine, "Fata Morgana").length).toBeGreaterThan(0);
    expect(offers(engine, "Fata Morgana").some((i) => i.includes("counters"))).toBe(false);
  });

  const sleight = () => {
    const { state } = game(["Sleight of Hand"], { blood: 1, counters: 1 });
    const engine = new VtesEngine(state, testRegistry);
    pick(engine, "play:Sleight of Hand", ":counters1:");
    return { state, engine };
  };
  const resolved = (s: GameState) => () =>
    seatOf(s, "Alice").hand.every((c) => c.id !== "c0") && s.frames.every((f) => f.kind !== "action" && f.kind !== "cardPlay");

  it("an action card spends the counters at resolution", () => {
    const { state, engine } = sleight();
    expect(fm(state)!.counters).toBe(1);
    passUntil(engine, resolved(state));
    expect(fm(state)!.counters).toBe(0);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("a blocked action spends no counter", () => {
    const { state, engine } = sleight();
    for (const m of seatOf(state, "Bob").minions) {
      m.attached.push({ card: { id: `i-${m.id}`, name: "Lens" }, statics: { intercept: 3 }, tags: [] } as unknown as PermanentInPlay);
    }
    passUntil(engine, () => ids(engine).some((i) => i.startsWith("block:")));
    pick(engine, "block:");
    passUntil(engine, resolved(state));
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(fm(state)!.counters).toBe(1);
  });

  it("pays a combat card too", () => {
    const { state, engine } = game(["Imposing Phantasm"], { counters: 1 });
    for (const m of seatOf(state, "Bob").minions) {
      m.attached.push({ card: { id: `i-${m.id}`, name: "Lens" }, statics: { intercept: 3 }, tags: [] } as unknown as PermanentInPlay);
    }
    bleed(engine);
    passUntil(engine, () => ids(engine).some((i) => i.startsWith("block:")));
    pick(engine, "block:");
    passUntil(engine, () => offers(engine, "Imposing Phantasm").some((i) => i.includes(":counters1:")));
    pick(engine, "play:Imposing Phantasm", ":counters1:");
    expect(fm(state)!.counters).toBe(0);
    expect(find(state, "V1").blood).toBe(4);
  });

  it("a cancel that says no cost is paid returns the counters", () => {
    const { state, engine } = game(["Fata Morgana"], { counters: 1 });
    // Keeps the as-played window open for a cancel.
    seatOf(state, "Bob").hand.push({ id: "di", name: "Direct Intervention" });
    seatOf(state, "Bob").pool = 10;
    bleed(engine);
    pick(engine, "play:Fata Morgana", ":bleed:counters1:");
    expect(fm(state)!.counters).toBe(0);
    expect(state.frames[state.frames.length - 1]!.kind).toBe("cardPlay");
    engine.cancelPendingCard(true);
    expect(fm(state)!.counters).toBe(1);
    expect(find(state, "V1").blood).toBe(4);
  });
});
