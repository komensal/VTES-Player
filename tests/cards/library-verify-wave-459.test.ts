/**
 * Wave 459 (section 3, 2026-12-24 11:10 batch): Emergency Rations (100637,
 * rebuilt whole).
 * "+1 stealth action. Remove a mortal (ally or retainer) in any Methuselah's
 *  ash heap from the game to put this card on the acting Nagaraja. During your
 *  unlock phase you may burn this card to restore this ready Nagaraja to full
 *  capacity with blood from the blood bank. A vampire may have only one
 *  Emergency Rations."
 * G00122 LSJ 20010627 / ANK 20180202: undirected, even when targeting another
 *  Methuselah's ash heap. ANK 20200420-3: cannot be played with no target.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function start(actor: Partial<MinionState>, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 4, clan: "Nagaraja", ...actor });
  state.seats[0]!.hand = [{ id: "er", name: "Emergency Rations" }];
  state.seats[0]!.library = [];
  state.seats[1]!.ashHeap = [{ id: "bA", name: "Political Ally" }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine };
}
type T = ReturnType<typeof start>;

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t.engine).filter((i) => i.startsWith("play:Emergency Rations"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function settle(t: T) {
  for (let i = 0; i < 40 && t.state.frames.length > 1; i++) passive(t);
}
const heap = (t: T, seat: number) => (t.state.seats[seat]!.ashHeap ?? []).map((c) => c.name);
const rations = (t: T) => find(t.state, "V1").attached.filter((p) => p.card.name === "Emergency Rations");

describe("Emergency Rations — play", () => {
  it("ANK 20200420-3: not playable with no mortal in any ash heap (negative space + positive control)", () => {
    expect(plays(start({}, (s) => void (s.seats[1]!.ashHeap = [])))).toEqual([]);
    // A non-mortal library card and a burnt vampire are no target.
    expect(plays(start({}, (s) => void (s.seats[1]!.ashHeap = [
      { id: "x", name: "Govern the Unaligned" },
      { id: "v", name: "Anarch Convert", crypt: true } as never,
    ])))).toEqual([]);
    expect(plays(start({})).length).toBe(1);
  });

  it("is for the acting Nagaraja only", () => {
    expect(plays(start({ clan: "Brujah" }))).toEqual([]);
    expect(plays(start({ clan: "Nagaraja" })).length).toBe(1);
  });

  it("offers each ally or retainer in ANY heap, one option per card", () => {
    const t = start({}, (s) => {
      s.seats[1]!.ashHeap = [{ id: "bA", name: "Political Ally" }];
      s.seats[0]!.ashHeap = [{ id: "aR", name: "Ghoul Retainer" }];
    });
    const opts = plays(t);
    expect(opts.length).toBe(2);
    expect(opts.some((o) => o.includes("bA"))).toBe(true);
    expect(opts.some((o) => o.includes("aR"))).toBe(true);
  });

  it("G00122 LSJ 20010627 / ANK 20180202: undirected even for another Methuselah's heap", () => {
    const t = start({});
    const id = plays(t).find((o) => o.includes("bA"))!;
    runTrace(t.engine, [["Alice", id]]);
    let seenAction = false;
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      const af = t.state.frames.find((f) => f.kind === "action");
      if (af) {
        seenAction = true;
        // Undirected: no target, although the heap is Bob's.
        expect((af as { target: unknown }).target).toBeNull();
      }
      passive(t);
    }
    expect(seenAction).toBe(true);
  });

  it("removes the mortal FROM THE GAME and puts the card on the acting Nagaraja", () => {
    const t = start({});
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    settle(t);
    expect(heap(t, 1)).toEqual([]);
    expect(t.state.eventLog.some((e) => e.type === "CardRemovedFromGame" && e.cardId === "bA")).toBe(true);
    expect(rations(t).length).toBe(1);
    expect(t.state.seats[0]!.ashHeap?.some((c) => c.name === "Emergency Rations") ?? false).toBe(false);
  });

  it("A vampire may have only one Emergency Rations (positive control: a clean Nagaraja is offered)", () => {
    expect(plays(start({})).length).toBe(1);
    const t = start({}, (s) => {
      find(s, "V1").attached.push({
        card: { id: "er0", name: "Emergency Rations" },
        locked: false,
        usedThisPhase: false,
        statics: {},
        tags: ["Emergency Rations"],
        owner: "Alice",
        controller: "Alice",
        linkedMinion: "V1",
      } as never);
    });
    expect(plays(t)).toEqual([]);
  });

  it("ANK 20210124: the chosen mortal left the heap before resolution — the action fizzles, no card attached", () => {
    const t = start({});
    runTrace(t.engine, [["Alice", plays(t).find((o) => o.includes("bA"))!]]);
    t.state.seats[1]!.ashHeap = [];
    settle(t);
    expect(rations(t)).toEqual([]);
  });
});

describe("Emergency Rations — unlock phase", () => {
  function inUnlock(t: T): VtesEngine {
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    settle(t);
    const turn = t.state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Alice", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    return new VtesEngine(t.state, testRegistry);
  }
  const fillOf = (e: VtesEngine) => ids(e).find((x) => x.includes("Emergency Rations") && x.endsWith(":fill"));

  it("burns the card to restore the ready Nagaraja to full capacity", () => {
    const t = start({});
    const e = inUnlock(t);
    let fill = fillOf(e);
    for (let i = 0; i < 20 && !fill; i++) {
      const dp = e.decision()!;
      runTrace(e, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
      fill = fillOf(e);
    }
    expect(fill).toBeDefined();
    runTrace(e, [["Alice", fill!]]);
    expect(find(t.state, "V1").blood).toBe(9);
    expect(rations(t)).toEqual([]);
  });

  it("is not offered while the Nagaraja is in torpor (it must be READY)", () => {
    const t = start({});
    const e = inUnlock(t);
    find(t.state, "V1").inTorpor = true;
    let fill: string | undefined;
    for (let i = 0; i < 6; i++) {
      fill = fillOf(e) ?? fill;
      const dp = e.decision();
      if (!dp) break;
      runTrace(e, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(fill).toBeUndefined();
  });
});
