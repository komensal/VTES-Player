/**
 * Wave 202 — political actions: Brujah Justicar (100262), Banishment (100131).
 * Banishment: "removed from the game when the controller is ousted" (ANK 20200408-2) — n/a, an ousted seat leaves the game with all its regions.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const politicalTrace = (prefix: string): Array<[string, string]> => [
  ["Alice", prefix],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}
function opts(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function inPlay(id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
  };
}

describe("Brujah Justicar (100262)", () => {
  it("grants the title to a chosen Camarilla Brujah and gives each ready Brujah +1 vote", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { clan: "Brujah", sect: "camarilla", capacity: 6 });
    state.seats[0]!.hand.push({ id: "bj", name: "Brujah Justicar" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ...politicalTrace("play:Brujah Justicar"),
      ["Alice", "terms:V1"],
      ["Alice", "vote:V1:for"], // the rider's vote — V1 is untitled
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ passed: true, votesFor: 1 });
    expect(find(state, "V1")!.title).toBe("justicar");
  });

  it("LSJ 20041026: only a Camarilla vampire can be chosen — a Sabbat Brujah is not offered", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { clan: "Brujah", sect: "camarilla" });
    Object.assign(find(state, "W")!, { clan: "Brujah", sect: "sabbat" });
    Object.assign(find(state, "M")!, { clan: "Ventrue", sect: "camarilla" }); // wrong clan
    state.seats[0]!.hand.push({ id: "bj", name: "Brujah Justicar" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Brujah Justicar"));
    const ids = opts(engine);
    expect(ids).toContain("terms:V1");
    expect(ids).not.toContain("terms:W");
    expect(ids).not.toContain("terms:M");
  });

  it("LSJ 20041026 / LSJ 20100129 / ANK 20191228: cannot be played without a valid target", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { clan: "Brujah", sect: "sabbat" });
    state.seats[0]!.hand.push({ id: "bj", name: "Brujah Justicar" });
    const engine = new VtesEngine(state, testRegistry);
    expect(opts(engine).some((o) => o.startsWith("play:Brujah Justicar"))).toBe(false);
    // control: with a Camarilla Brujah the play IS offered
    const ok = threeSeatGame();
    Object.assign(find(ok, "V1")!, { clan: "Brujah", sect: "camarilla" });
    ok.seats[0]!.hand.push({ id: "bj", name: "Brujah Justicar" });
    expect(opts(new VtesEngine(ok, testRegistry)).some((o) => o.startsWith("play:Brujah Justicar"))).toBe(true);
  });
});

describe("Banishment (100131)", () => {
  function setup(): GameState {
    const state = threeSeatGame();
    find(state, "M")!.capacity = 3; // younger than V1 (5)
    state.seats[0]!.hand.push({ id: "ban1", name: "Banishment" });
    return state;
  }
  const banish = (engine: VtesEngine): void =>
    runTrace(engine, [
      ...politicalTrace("play:Banishment"),
      ["Alice", "terms:M"],
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);

  it("ANK 20221019-3: is not directed — Secure Haven offers no protection", () => {
    const state = setup();
    find(state, "M")!.attached.push(inPlay("sh", "Secure Haven"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Banishment"));
    expect(opts(engine)).toContain("terms:M");
    runTrace(engine, [["Alice", "terms:M"], ["Alice", "vote:caller:for"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(state.seats[1]!.uncontrolled.some((u) => u.card.id === "M")).toBe(true);
  });

  it("LSJ 20060213 / LSJ 20060908: the vampire and all cards on it come back unlocked", () => {
    const state = setup();
    const m = find(state, "M")!;
    m.locked = true;
    const card = inPlay("eq", "Secure Haven");
    card.locked = true;
    m.attached.push(card);
    banish(new VtesEngine(state, testRegistry));
    const u = state.seats[1]!.uncontrolled.find((x) => x.card.id === "M")!;
    expect(u.card.locked).toBe(false);
    expect(u.card.attached.every((a) => !a.locked)).toBe(true);
    expect(u.card.attached).toHaveLength(1); // cards stay with the vampire
  });

  it("LSJ 20010809-3 / LSJ 20010809-2 / TOM 19960210 / RTR 20000501: the banished vampire remembers its title", () => {
    const state = setup();
    find(state, "M")!.title = "primogen";
    banish(new VtesEngine(state, testRegistry));
    expect(state.seats[1]!.uncontrolled.find((x) => x.card.id === "M")!.card.title).toBe("primogen");
  });

  it("PIB 20140122 / TOM 19951209: re-influenced normally; blood excess is not drained by resuming effects", () => {
    const state = setup();
    const engine = new VtesEngine(state, testRegistry);
    banish(engine);
    const u = state.seats[1]!.uncontrolled.find((x) => x.card.id === "M")!;
    expect(u.counters).toBe(2); // blood became counters
    expect(u.card.inTorpor).toBe(false);
    expect(find(state, "M")).toBeUndefined(); // out of the ready region
  });

  it("ANK 20200408-2 / RTR 20000501: lands in the LAST PERMANENT controller's region, not the owner's", () => {
    const state = setup();
    // M is owned by Bob but permanently controlled by Carol.
    const bob = state.seats[1]!;
    const carol = state.seats[2]!;
    const m = bob.minions.splice(bob.minions.findIndex((x) => x.id === "M"), 1)[0]!;
    Object.assign(m, { owner: "Bob", controller: "Carol" });
    carol.minions.push(m);
    banish(new VtesEngine(state, testRegistry));
    expect(carol.uncontrolled.some((u) => u.card.id === "M")).toBe(true);
    expect(bob.uncontrolled.some((u) => u.card.id === "M")).toBe(false);
  });

  it("breaking temporary control: a borrowed vampire returns to its permanent controller's region", () => {
    const state = setup();
    const bob = state.seats[1]!;
    const alice = state.seats[0]!;
    const m = bob.minions.splice(bob.minions.findIndex((x) => x.id === "M"), 1)[0]!;
    Object.assign(m, { owner: "Bob", controller: "Alice", controlRevertsTo: "Bob" });
    alice.minions.push(m);
    banish(new VtesEngine(state, testRegistry));
    expect(bob.uncontrolled.some((u) => u.card.id === "M")).toBe(true);
    expect(alice.uncontrolled.some((u) => u.card.id === "M")).toBe(false);
    expect(bob.uncontrolled.find((u) => u.card.id === "M")!.card.controlRevertsTo).toBeUndefined();
  });

  it("LSJ 20100129 / ANK 20191228: cannot be played when no ready younger vampire exists", () => {
    const state = threeSeatGame();
    // V1 (5) is the only one allowed to act; make every other vampire at least as old.
    for (const id of ["W", "M", "N"]) find(state, id)!.capacity = 9;
    state.seats[0]!.hand.push({ id: "ban1", name: "Banishment" });
    expect(opts(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Banishment"))).toBe(false);
    // control: one younger vampire makes it playable
    find(state, "M")!.capacity = 3;
    expect(opts(new VtesEngine(state, testRegistry)).some((o) => o.startsWith("play:Banishment"))).toBe(true);
  });
});
