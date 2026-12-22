/**
 * The Becoming (100147) — an action whose card becomes a 0-capacity vampire
 * (docs/created-vampire-design.md §4). Printed: "+1 stealth action. Requires a
 * non-sterile vampire. Put this card in play; it becomes a 0-capacity
 * non-unique vampire of the same clan and sect as the acting vampire and
 * cannot act this turn; put up to 3 master discipline cards from your hand to
 * this vampire; move up to 1 blood from the acting vampire to this new
 * vampire. Burn this vampire if they have no capacity-increasing discipline
 * cards."
 *
 * Rulings: LSJ 20090625 — a 1-capacity vampire if moved to the uncontrolled
 * region (tested below, via the Banishment zone move); group G00054 — LSJ
 * 20020115 not a vampire in the ash heap, RTR 19990712 stays a vampire in the
 * uncontrolled region (not applicable), LSJ 20041201-2 burned instead of put
 * into the crypt.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { capacityOf } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const alice = (s: GameState) => s.seats.find((x) => x.id === "Alice")!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, prefix: string, limit = 40): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function make(over: Partial<MinionState> = {}, masters: string[] = ["Celerity", "Dominate", "Auspex", "Potence"]) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { clan: "Toreador", sect: "camarilla", capacity: 6, blood: 5, ...over });
  alice(state).hand.push({ id: "bec", name: "The Becoming" });
  masters.forEach((n, i) => alice(state).hand.push({ id: `m${i}`, name: n }));
  alice(state).library = [{ id: "f1", name: "Conditioning" }, { id: "f2", name: "Celerity" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

function play(engine: VtesEngine, state: GameState): void {
  expect(walkTo(engine, "play:The Becoming")).toBe(true);
  runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:The Becoming"))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp) break;
    if (dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}

/** Answer the next choice whose option id starts with `prefix`. */
function answer(engine: VtesEngine, prefix: string): boolean {
  const dp = engine.decision();
  const o = dp?.options.find((x) => x.id.includes(prefix));
  if (!o) return false;
  engine.choose(o.id);
  return true;
}

describe("The Becoming (100147)", () => {
  it("requires a non-sterile vampire (positive and negative)", () => {
    expect(walkTo(make().engine, "play:The Becoming", 6)).toBe(true);
    expect(walkTo(make({ sterile: true }).engine, "play:The Becoming", 6)).toBe(false);
  });

  it("becomes a 0-capacity non-unique vampire of the actor's clan and sect, unable to act this turn", () => {
    const { state, engine } = make({ clan: "Ventrue", sect: "sabbat" });
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:none");
    answer(engine, "tokenBlood:0");
    const b = find(state, "bec")!;
    expect(b.kind).toBe("vampire");
    expect(b.capacity).toBe(0);
    expect(b.nonUnique).toBe(true);
    expect(b.clan).toBe("Ventrue");
    expect(b.sect).toBe("sabbat");
    expect(b.cannotActThisTurn).toBe(true);
    // Positive control for "same clan and sect": a different actor.
    const c = make({ clan: "Brujah", sect: "camarilla" });
    play(c.engine, c.state);
    expect(find(c.state, "bec")!.clan).toBe("Brujah");
    expect(find(c.state, "bec")!.sect).toBe("camarilla");
  });

  it("offers up to 3 master discipline cards from the HAND, one after another, and 'none' ends it", () => {
    const { state, engine } = make();
    play(engine, state);
    let opts = ids(engine);
    // All four hand masters are offered; nothing from the library.
    expect(opts.filter((o) => o.includes("searchDiscipline:hand:")).length).toBe(4);
    expect(opts.some((o) => o.includes("searchDiscipline:library:"))).toBe(false);
    expect(answer(engine, "searchDiscipline:hand:m0")).toBe(true);
    expect(answer(engine, "searchDiscipline:hand:m1")).toBe(true);
    expect(answer(engine, "searchDiscipline:hand:m2")).toBe(true);
    // The third is the last: the fourth master is not offered, the blood is.
    opts = ids(engine);
    expect(opts.some((o) => o.includes("searchDiscipline"))).toBe(false);
    expect(opts.some((o) => o.includes("tokenBlood"))).toBe(true);
    expect(find(state, "bec")!.attached.filter((a) => a.tags.includes("discipline")).length).toBe(3);
    expect(alice(state).hand.some((c) => c.id === "m3")).toBe(true);
  });

  it("'up to': stopping after one master leaves the rest in hand", () => {
    const { state, engine } = make();
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:none");
    expect(find(state, "bec")!.attached.filter((a) => a.tags.includes("discipline")).length).toBe(1);
    expect(alice(state).hand.filter((c) => c.id.startsWith("m")).length).toBe(3);
  });

  it("moves up to 1 blood, sized by the room the masters gave (0-capacity base)", () => {
    const { state, engine } = make();
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:none");
    const opts = ids(engine).filter((o) => o.includes("tokenBlood"));
    expect(opts.length).toBe(2); // 0 or 1 — "up to 1"
    answer(engine, "tokenBlood:1");
    expect(find(state, "bec")!.blood).toBe(1);
    expect(find(state, "V1")!.blood).toBe(2);
    expect(find(state, "bec")).toBeDefined();
  });

  it("'up to 1' blood: with room for 2 (two capacity masters) only 0 or 1 is offered", () => {
    const { state, engine } = make();
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:hand:m1");
    answer(engine, "searchDiscipline:none");
    const opts = ids(engine).filter((o) => o.includes("tokenBlood"));
    expect(opts.length).toBe(2);
    expect(opts.some((o) => o.endsWith("tokenBlood:2"))).toBe(false);
  });

  it("moving no blood is legal, and the vampire stays with a capacity master", () => {
    const { state, engine } = make();
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:none");
    answer(engine, "tokenBlood:0");
    expect(find(state, "bec")!.blood).toBe(0);
    expect(find(state, "V1")!.blood).toBe(3);
    expect(find(state, "bec")).toBeDefined();
  });

  it("burns at once with no capacity-increasing discipline card, and files its ACTION card in the ash heap (LSJ 20041201-2, LSJ 20020115)", () => {
    const { state, engine } = make({}, []);
    play(engine, state);
    // No master in hand: only 'none'; no blood room for a 0-capacity vampire.
    expect(ids(engine).some((o) => o.includes("searchDiscipline:hand:"))).toBe(false);
    answer(engine, "searchDiscipline:none");
    expect(ids(engine).filter((o) => o.includes("tokenBlood")).length).toBe(1);
    answer(engine, "tokenBlood:0");
    expect(find(state, "bec")).toBeUndefined();
    expect(alice(state).crypt?.some((c) => c.id === "bec") ?? false).toBe(false);
    const entry = alice(state).ashHeap?.find((c) => c.id === "bec");
    expect(entry).toBeDefined();
    expect(entry?.crypt).not.toBe(true);
    expect(find(state, "V1")!.blood).toBe(3);
  });

  it("a non-discipline card in hand is never offered", () => {
    const { state, engine } = make({}, ["Celerity"]);
    alice(state).hand.push({ id: "x1", name: "Conditioning" });
    play(engine, state);
    const opts = ids(engine).filter((o) => o.includes("searchDiscipline:hand:"));
    expect(opts.length).toBe(1);
    expect(opts[0]).toContain("m0");
  });
});

describe("LSJ 20090625: moved to the uncontrolled region (as by Banishment)", () => {
  it("LSJ 20090625: it is a 1-capacity vampire there, and the masters on it do not count", () => {
    const { state, engine } = make();
    play(engine, state);
    answer(engine, "searchDiscipline:hand:m0");
    answer(engine, "searchDiscipline:none");
    answer(engine, "tokenBlood:0");
    // In play it is 0-capacity plus its master.
    expect(capacityOf(find(state, "bec")!)).toBe(2);
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "bec" });
    const moved = alice(state).uncontrolled.find((u) => u.card.id === "bec")!;
    expect(moved.card.kind).toBe("vampire");
    expect(capacityOf(moved.card)).toBe(1);
  });
});
