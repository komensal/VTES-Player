/**
 * Wave 515 — Heartblood of the Clan (100906) and High Ground (100925).
 * openspec change weryfikacja-zasad-i-kart.
 *
 * Heartblood: "Unique location. Any Assamite can add 1 blood to this card as
 * an action. During your influence phase, you can move any amount of blood
 * from this card to an Assamite in your uncontrolled region." (clan icon
 * Banu Haqim; pool 1; no rulings). Feeding and moving are also covered in
 * uncontrolled-graduation.test.ts.
 *
 * High Ground rulings: RTR 19970630 / ANK 20180720, PIB 20120214.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

describe("Heartblood of the Clan (100906)", () => {
  function master(clan: string) {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    for (const m of alice.minions) m.clan = clan;
    alice.hand = [{ id: "hb1", name: "Heartblood of the Clan" }];
    Object.assign(state.frames[0]!, { phase: "master", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true, masterActionsLeft: 1 });
    return { state, alice };
  }
  const plays = (s: GameState) =>
    ids(new VtesEngine(s, testRegistry)).filter((i) => i.startsWith("play:Heartblood of the Clan:"));

  it("is a Banu Haqim master: playable only with a ready Banu Haqim", () => {
    expect(plays(master("Banu Haqim").state).length).toBeGreaterThan(0);
    expect(plays(master("Brujah").state)).toEqual([]);
  });

  it("costs 1 pool and goes into play", () => {
    const { state, alice } = master("Banu Haqim");
    const pool = alice.pool;
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Heartblood"))!);
    for (let i = 0; i < 10 && alice.permanents.length === 0; i++) engine.choose("pass");
    expect(alice.pool).toBe(pool - 1);
    expect(alice.permanents.map((p) => p.card.name)).toEqual(["Heartblood of the Clan"]);
  });

  it("is unique: not offered while you already control one", () => {
    const { state, alice } = master("Banu Haqim");
    alice.permanents.push({ card: { id: "hb0", name: "Heartblood of the Clan" }, statics: {}, tags: ["location"], locked: false } as never);
    // (Uniqueness also comes from the printed-name overlay, so spec.unique
    // has a second source.)
    expect(plays(state)).toEqual([]);
  });

  it("another Methuselah's Banu Haqim can add blood too; another clan cannot", () => {
    const feeds = (clan: string): string[] => {
      const state = threeSeatGame();
      state.seats[0]!.permanents.push({
        card: { id: "hb", name: "Heartblood of the Clan" }, statics: {}, counters: 0,
        tags: ["Heartblood of the Clan", "location"], locked: false,
      } as never);
      Object.assign(find(state, "W"), { clan, blood: 3, locked: false });
      Object.assign(state.frames[0]!, { seat: "Bob", phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
      return ids(new VtesEngine(state, testRegistry)).filter((i) => i.startsWith("act:Heartblood of the Clan:"));
    };
    expect(feeds("Banu Haqim")).toEqual(["act:Heartblood of the Clan:hb:feed:W"]);
    expect(feeds("Brujah")).toEqual([]);
  });
});

describe("High Ground (100925) — rulings", () => {
  function combat() {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, disciplines: { aus: "basic" } });
    find(state, "W").blood = 5;
    find(state, "V1").attached.push({
      // any real card name: the statics below are what grant flight
      card: { id: "wings", name: "Leather Jacket" }, locked: false, usedThisPhase: false,
      statics: { grantsFlight: true }, tags: [],
    });
    state.seats[0]!.hand = [{ id: "hg", name: "High Ground" }, { id: "au", name: "Aura Reading" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    for (let i = 0; i < 10 && !ids(engine).some((x) => x.startsWith("play:High Ground")); i++) {
      engine.choose("pass");
    }
    const cf = () => state.frames.find((f) => f.kind === "combat") as CombatFrame;
    expect(cf().step).toBe("beforeRange");
    return { state, engine, cf };
  }
  const setRange = (e: VtesEngine) => ids(e).find((i) => i.startsWith("play:High Ground"));

  it("RTR 19970630: the range is long, later effects cannot reset it, other pre-range cards stay playable", () => {
    const { engine, cf } = combat();
    expect(setRange(engine)).toBeDefined();
    engine.choose(setRange(engine)!);
    for (let i = 0; i < 6 && !ids(engine).some((x) => x.startsWith("play:Aura Reading")); i++) {
      engine.choose("pass");
    }
    expect(cf().range).toBe("long");
    expect(cf().step).toBe("beforeRange");
    expect(ids(engine).some((x) => x.startsWith("play:Aura Reading"))).toBe(true);
    engine.setCombatRange("close");
    expect(cf().range).toBe("long");
  });

  it("ANK 20180720: the Determine Range step is skipped for that round", () => {
    const { engine, cf } = combat();
    engine.choose(setRange(engine)!);
    const steps = new Set<string>();
    for (let i = 0; i < 30 && engine.decision()!.window !== "combat.chooseStrike"; i++) {
      steps.add(cf().step);
      engine.choose("pass");
    }
    expect(steps.has("range")).toBe(false);
    expect(engine.decision()!.window).toBe("combat.chooseStrike");
    expect(cf().range).toBe("long");
  });

  it("a minion may play only one High Ground each round", () => {
    for (const first of [true, false]) {
      const { state, engine, cf } = combat();
      state.seats[0]!.hand.push({ id: "hg2", name: "High Ground" });
      const atRange = () => cf().step === "range" && ids(engine).some((i) => i.startsWith("play:High Ground"));
      for (let i = 0; i < 10 && !atRange(); i++) engine.choose("pass");
      expect(atRange()).toBe(true);
      cf().maneuverCredits.acting = 1;
      cf().maneuverCredits.opposing = 1;
      // Alice goes long (with the card, or with a plain credit as control);
      // Bob maneuvers back, and Alice may answer again.
      engine.choose(first
        ? ids(engine).find((i) => i.startsWith("play:High Ground") && i.endsWith(":hg"))!
        : "maneuver:credit");
      const atRangeFor = (seat: string) => engine.decision()!.seat === seat && engine.decision()!.window === "combat.range";
      for (let i = 0; i < 8 && !atRangeFor("Bob"); i++) engine.choose("pass");
      engine.choose("maneuver:credit");
      for (let i = 0; i < 8 && !atRangeFor("Alice"); i++) engine.choose("pass");
      expect(engine.decision()!.window).toBe("combat.range");
      expect(cf().range).toBe("close");
      const offered = ids(engine).some((i) => i.startsWith("play:High Ground") && i.endsWith(":hg2"));
      expect(offered, first ? "after the first" : "control").toBe(!first);
    }
  });

  it("PIB 20120214: not offered when another effect is already setting this round's range", () => {
    const { state, cf } = combat();
    cf().skipRangeNextRound = true; // what Neutral Guard / Immortal Grapple leave behind
    expect(setRange(new VtesEngine(state, testRegistry))).toBeUndefined();
    cf().skipRangeNextRound = false;
    expect(setRange(new VtesEngine(state, testRegistry))).toBeDefined(); // control
  });
});
