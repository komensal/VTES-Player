/**
 * Wave 223 — locquipments: Living Manse (101114), Sacré-Cœur Cathedral
 * (101670). Group G00047 "Locquipments":
 *  - RTR 19960112: "May be put on any minion if the controller changes. If
 *    the new controller has no minions, it is burned."
 *  - LSJ 20080114: equipment while in hand/library/ash heap, BOTH equipment
 *    and location when played (cost effects), just a location in play.
 *  - LSJ 20090324: directed at the controller (asserted in wave 207 / 222).
 * docs/locquipments-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function equip(state: GameState, minionId: string, cardId: string, name: string): void {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  const e: PermanentInPlay = {
    card: { id: cardId, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
  };
  find(state, minionId).attached.push(e);
}
const where = (state: GameState, cardId: string): string | null =>
  state.seats.flatMap((s) => s.minions).find((m) => m.attached.some((p) => p.card.id === cardId))?.id ?? null;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

// Bob holds W and M; Alice holds V1; Carol holds N.
describe("RTR 19960112: a locquipment follows a change of controller", () => {
  it("RTR 19960112: a stolen vampire with a Living Manse — the NEW controller chooses any minion they control", () => {
    const state = threeSeatGame();
    equip(state, "W", "lm", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice"); // Alice now has V1 and W
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(ids(engine).filter((i) => i.startsWith("choice:Living Manse:lm:relocate:")).sort()).toEqual([
      "choice:Living Manse:lm:relocate:V1",
      "choice:Living Manse:lm:relocate:W",
    ]);
    // Negative space: not one of the former controller's minions.
    expect(ids(engine)).not.toContain("choice:Living Manse:lm:relocate:M");
    runTrace(engine, [["Alice", "choice:Living Manse:lm:relocate:V1"]]);
    expect(where(state, "lm")).toBe("V1");
    // The bleed bonus now belongs to V1, not W.
    expect(find(state, "W").attached.some((p) => p.card.id === "lm")).toBe(false);
  });

  it("RTR 19960112: choosing the stolen vampire itself leaves the card where it is", () => {
    const state = threeSeatGame();
    equip(state, "W", "lm", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice");
    runTrace(engine, [["Alice", "choice:Living Manse:lm:relocate:W"]]);
    expect(where(state, "lm")).toBe("W");
    expect(state.seats.find((s) => s.id === "Alice")!.minions.map((m) => m.id)).toContain("W");
  });

  it("RTR 19960112: the one new minion is the stolen vampire — no question, the card stays", () => {
    const state = threeSeatGame();
    state.seats.find((s) => s.id === "Alice")!.minions = [];
    equip(state, "W", "lm", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice");
    expect(ids(engine).some((i) => i.startsWith("choice:Living Manse"))).toBe(false);
    expect(where(state, "lm")).toBe("W");
  });

  it("RTR 19960112: stealing the CARD from a bearer — the thief with no minions burns it", () => {
    const state = threeSeatGame();
    state.seats.find((s) => s.id === "Alice")!.minions = [];
    equip(state, "W", "lm", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changePermanentControl("lm", "Alice");
    expect(where(state, "lm")).toBeNull();
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.attached.some((p) => p.card.id === "lm"))).toBe(false);
    expect(state.seats.find((s) => s.id === "Alice")!.permanents.some((p) => p.card.id === "lm")).toBe(false);
  });

  it("RTR 19960112: stealing the card with a minion to put it on — it moves there (forced when only one)", () => {
    const state = threeSeatGame();
    equip(state, "W", "sc", "Sacré-Cœur Cathedral, France");
    const engine = new VtesEngine(state, testRegistry);
    engine.changePermanentControl("sc", "Alice"); // Alice has only V1
    expect(where(state, "sc")).toBe("V1");
    expect(ids(engine).some((i) => i.startsWith("choice:Sacré-Cœur"))).toBe(false);
  });

  it("RTR 19960112: Sacré-Cœur — a stolen vampire gives the new controller the choice too", () => {
    const state = threeSeatGame();
    equip(state, "W", "sc", "Sacré-Cœur Cathedral, France");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Carol"); // Carol: N and W
    expect(engine.decision()!.seat).toBe("Carol");
    runTrace(engine, [["Carol", "choice:Sacré-Cœur Cathedral, France:sc:relocate:N"]]);
    expect(where(state, "sc")).toBe("N");
  });

  it("RTR 19960112: a minion that already carries a Living Manse is not offered another (one per vampire)", () => {
    const state = threeSeatGame();
    equip(state, "W", "lm", "Living Manse");
    equip(state, "V1", "lm2", "Living Manse");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice");
    // V1 is barred, so W is the only candidate: no question, no move.
    expect(ids(engine).some((i) => i.startsWith("choice:Living Manse"))).toBe(false);
    expect(where(state, "lm")).toBe("W");
    expect(find(state, "V1").attached.filter((p) => p.card.name === "Living Manse")).toHaveLength(1);
  });

  it("RTR 19960112: control changing on a card that is NOT a locquipment moves nothing", () => {
    const state = threeSeatGame();
    equip(state, "W", "cv", "Flak Jacket");
    const engine = new VtesEngine(state, testRegistry);
    engine.changeMinionControl("W", "Alice");
    expect(ids(engine).some((i) => i.startsWith("choice:"))).toBe(false);
    expect(where(state, "cv")).toBe("W");
  });
});

describe("LSJ 20080114: equipment AND location when played (cost effects)", () => {
  it("LSJ 20080114: The British Museum discounts a Living Manse being played (equipment), not once it is in play", () => {
    const state = threeSeatGame();
    const turn = state.frames[0]!;
    Object.assign(turn, { phase: "minion", unlockDone: true, unlockAbilitiesDone: false });
    const alice = state.seats.find((s) => s.id === "Alice")!;
    find(state, "V1").clan = "Tzimisce";
    find(state, "V1").blood = 5;
    alice.hand = [{ id: "lmh", name: "Living Manse" }];
    const withMuseum = (on: boolean) => {
      alice.permanents = on
        ? [{ card: { id: "bm", name: "The British Museum, London" }, locked: false, usedThisPhase: false,
            statics: testRegistry["The British Museum, London"]!.permanentStatics ?? {},
            tags: testRegistry["The British Museum, London"]!.permanentTags ?? ["location"] }]
        : [];
      return new VtesEngine(state, testRegistry);
    };
    const costOf = (engine: VtesEngine): number | undefined => {
      const o = engine.decision()?.options.find((x) => x.id.startsWith("play:Living Manse"));
      if (!o || o.kind !== "playCard") return undefined;
      return o.cost?.blood ?? 0;
    };
    const full = costOf(withMuseum(false));
    const discounted = costOf(withMuseum(true));
    expect(full).toBe(1);
    expect(discounted).toBe(0);
  });
});

describe("LSJ 20080114: equipment while in the library (a search for equipment finds it)", () => {
  function searched(clan: string): string[] {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { tha: "basic" }, blood: 3, clan });
    const alice = state.seats.find((s) => s.id === "Alice")!;
    alice.hand.push({ id: "ms", name: "Magic of the Smith" });
    alice.library.push(
      { id: "filler", name: "Conditioning" },
      { id: "l1", name: "Conditioning" },
      { id: "l2", name: "Sacré-Cœur Cathedral, France" },
      { id: "l3", name: "Living Manse" },
    );
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Magic of the Smith:basic:V1:ms"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return ids(engine);
  }
  it("LSJ 20080114: both locquipments are equipment in the library — offered to the search (requirements still apply)", () => {
    const offered = searched("Tzimisce");
    expect(offered).toContain("choice:Magic of the Smith:ms:searchEquip:l2");
    expect(offered).toContain("choice:Magic of the Smith:ms:searchEquip:l3");
    expect(offered.some((i) => i.endsWith(":l1"))).toBe(false);
  });
  it("LSJ 20080114: a non-Tzimisce cannot fetch Living Manse (its clan requirement), but still fetches Sacré-Cœur", () => {
    const offered = searched("Toreador");
    expect(offered).toContain("choice:Magic of the Smith:ms:searchEquip:l2");
    expect(offered).not.toContain("choice:Magic of the Smith:ms:searchEquip:l3");
  });
});

// LSJ 20090324: not applicable here — asserted in library-verify-wave-207 /
//   destroyer-allies (an action directed at a locquipment is directed at its
//   controller).
