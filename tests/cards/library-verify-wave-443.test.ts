/**
 * Wave 443 — Dismemberment of Osiris (100556) and Dive Bomb (100561).
 *
 * Dismemberment: "[ser] Ⓓ Burn a titled vampire in torpor (this is not
 * diablerie). Each ready vampire of the same clan as the titled vampire burns
 * 1 blood. [SER] As above, and the titled vampire's controller burns 1 pool."
 * Ruling: "If the action is unblocked when it resolves and the target is no
 * longer in torpor, the action fizzles" [ANK 20210124] [LSJ 20070411]
 * [LSJ 20090514] (ids ANK 20210124, LSJ 20070411, LSJ 20090514 below).
 *
 * Dive Bomb: "+1 stealth action. [FLIGHT] Ⓓ Enter combat with a minion. This
 * acting minion gets 1 optional maneuver during the first round of that
 * combat. If this action is blocked, the blocking minion gets 1 optional press
 * during the first round of the resulting combat." No rulings.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const inPlay = (s: GameState, id: string) => s.seats.some((x) => x.minions.some((m) => m.id === id));

// ---------------------------------------------------------------------------
const D = "Dismemberment of Osiris";
/** Alice's V1 (ser) acts. Bob's W is a torpid prince (Brujah, pool 10); Bob's M
 *  is a ready Brujah; Carol's N is a ready Brujah; Alice's V2 is a ready
 *  Brujah; X is a ready Toreador. M and W are locked so Bob cannot block. */
function osiris(level: "basic" | "superior" = "basic") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, clan: "Ventrue", disciplines: { ser: level } });
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah", blood: 4 }));
  state.seats[0]!.minions.push(makeMinion("X", "Alice", { clan: "Toreador", blood: 4 }));
  Object.assign(find(state, "W"), { clan: "Brujah", title: "prince", inTorpor: true, locked: true, blood: 1, disciplines: {} });
  Object.assign(find(state, "M"), { clan: "Brujah", blood: 4, locked: true, disciplines: {} });
  Object.assign(find(state, "N"), { clan: "Brujah", blood: 3, disciplines: {} });
  state.seats[0]!.hand = [{ id: "do", name: D }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const offers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${D}:`));
function passAll(engine: VtesEngine): void {
  for (let i = 0; i < 40 && engine.decision() && engine.decision()!.options.some((x) => x.id === "pass"); i++) {
    const d = engine.decision()!;
    if (d.options.some((x) => x.id === "end")) break;
    runTrace(engine, [[d.seat, "pass"]]);
  }
}
const announce = (engine: VtesEngine, target: string) => {
  const o = offers(engine).find((x) => x.includes(`:${target}:`));
  if (!o) throw new Error(`no ${D} option on ${target}: ${ids(engine).join(" | ")}`);
  runTrace(engine, [["Alice", o]]);
};

describe("Dismemberment of Osiris (100556) — targets", () => {
  it("offers a titled vampire in torpor, any Methuselah's (positive control)", () => {
    const { engine } = osiris();
    expect(offers(engine).some((x) => x.includes(":W:"))).toBe(true);
  });
  it("negative: not an untitled vampire in torpor", () => {
    const { state, engine } = osiris();
    state.seats[1]!.minions.push(makeMinion("U", "Bob", { clan: "Brujah", inTorpor: true, locked: true, title: null }));
    expect(offers(engine).some((x) => x.includes(":U:"))).toBe(false);
  });
  it("negative: not a titled vampire that is ready (not in torpor)", () => {
    const { state, engine } = osiris();
    state.seats[1]!.minions.push(makeMinion("T", "Bob", { clan: "Brujah", title: "primogen" }));
    expect(offers(engine).some((x) => x.includes(":T:"))).toBe(false);
  });
});

describe("Dismemberment of Osiris (100556) — basic", () => {
  it("burns the titled vampire and 1 blood from EACH ready vampire of its clan, any Methuselah's", () => {
    const { state, engine } = osiris();
    announce(engine, "W");
    passAll(engine);
    expect(inPlay(state, "W")).toBe(false);
    expect(find(state, "M").blood).toBe(3); // Bob's ready Brujah (locked is still ready)
    expect(find(state, "N").blood).toBe(2); // Carol's
    expect(find(state, "V2").blood).toBe(3); // the actor's own Methuselah's
  });
  it("negative: another clan burns nothing, and the actor (Ventrue) is untouched beyond the printed cost", () => {
    const { state, engine } = osiris();
    announce(engine, "W");
    passAll(engine);
    expect(find(state, "X").blood).toBe(4);
    expect(find(state, "V1").blood).toBe(4); // 5 - the printed cost of 1
  });
  it("negative: a Brujah in torpor is not ready and burns nothing", () => {
    const { state, engine } = osiris();
    state.seats[2]!.minions.push(makeMinion("Z", "Carol", { clan: "Brujah", blood: 2, inTorpor: true, locked: true }));
    announce(engine, "W");
    passAll(engine);
    expect(find(state, "Z").blood).toBe(2);
  });
  it("basic mode does not burn the controller's pool", () => {
    const { state, engine } = osiris();
    announce(engine, "W");
    passAll(engine);
    expect(state.seats[1]!.pool).toBe(10);
  });
  it("prints no stealth: the action's stealth stays 0", () => {
    const { state, engine } = osiris();
    announce(engine, "W");
    const af = state.frames.find((f) => f.kind === "action") as { stealth?: number } | undefined;
    expect(af?.stealth ?? 0).toBe(0);
  });
  it("this is not diablerie: no blood hunt and no diablerist mark on the actor", () => {
    const { state, engine } = osiris();
    announce(engine, "W");
    passAll(engine);
    expect(state.eventLog.some((x) => x.type === "DiablerieCommitted")).toBe(false);
  });
});

describe("Dismemberment of Osiris (100556) — superior [SER]", () => {
  it("also burns 1 pool from the titled vampire's controller", () => {
    const { state, engine } = osiris("superior");
    const o = offers(engine).find((x) => x.includes(":W:") && x.includes("superior")) ?? offers(engine).find((x) => x.includes(":W:"))!;
    runTrace(engine, [["Alice", o]]);
    passAll(engine);
    expect(inPlay(state, "W")).toBe(false);
    expect(state.seats[1]!.pool).toBe(9);
    expect(find(state, "M").blood).toBe(3);
  });
});

describe("Dismemberment of Osiris (100556) — rulings", () => {
  for (const id of ["ANK 20210124", "LSJ 20070411", "LSJ 20090514"]) {
    it(`${id}: unblocked and the target is no longer in torpor when it resolves → fizzles, cost paid`, () => {
      const { state, engine } = osiris();
      announce(engine, "W");
      find(state, "W").inTorpor = false; // rescued before the action resolves
      passAll(engine);
      expect(inPlay(state, "W")).toBe(true);
      expect(find(state, "M").blood).toBe(4); // no clan burn
      expect(find(state, "V1").blood).toBe(4); // cost paid
    });
  }
});

// ---------------------------------------------------------------------------
const B = "Dive Bomb";
function bomb() {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 5, capacity: 6, disciplines: { flight: "basic" } });
  Object.assign(find(state, "M"), { disciplines: {}, blood: 5 });
  Object.assign(find(state, "W"), { disciplines: {}, blood: 5, locked: true });
  state.seats[0]!.hand = [{ id: "db", name: B }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const bombOffers = (e: VtesEngine) => ids(e).filter((x) => x.startsWith(`play:${B}:`));
const combat = (s: GameState): CombatFrame | undefined => s.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;

describe("Dive Bomb (100561)", () => {
  it("offers entering combat with any minion (positive control)", () => {
    const { engine } = bomb();
    for (const t of ["M", "W", "N"]) expect(bombOffers(engine).some((x) => x.includes(`:${t}:`))).toBe(true);
  });
  it("unblocked: combat opens with 1 first-round optional maneuver for the actor and nothing for the target", () => {
    const { state, engine } = bomb();
    // W is locked, so Bob cannot block with W; lock M too.
    find(state, "M").locked = true;
    runTrace(engine, [["Alice", bombOffers(engine).find((x) => x.includes(":M:"))!]]);
    for (let i = 0; i < 20 && !combat(state); i++) {
      const d = engine.decision()!;
      runTrace(engine, [[d.seat, d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    const cf = combat(state)!;
    expect(cf).toBeDefined();
    expect(cf.firstRoundCredits?.acting.maneuver).toBe(1);
    expect(cf.firstRoundCredits?.opposing.press ?? 0).toBe(0);
    expect(cf.maneuverCredits.acting).toBe(0); // first round only, not combat-long
  });
  it("blocked: the BLOCKING minion gets 1 first-round optional press, the actor gets no rush maneuver", () => {
    const { state, engine } = bomb();
    find(state, "M").attached.push({ card: { id: "ic1", name: "Eyes of Argus" }, controller: "Bob", locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] } as never);
    runTrace(engine, [["Alice", bombOffers(engine).find((x) => x.includes(":W:"))!]]);
    // W is Bob's (locked); Bob's ready M blocks
    for (let i = 0; i < 30 && !combat(state); i++) {
      const d = engine.decision()!;
      const block = d.options.find((x) => x.id.startsWith("block:"));
      runTrace(engine, [[d.seat, block?.id ?? d.options.find((x) => x.id === "pass")?.id ?? d.options[0]!.id]]);
    }
    const cf = combat(state);
    expect(cf).toBeDefined();
    expect(cf!.firstRoundCredits?.opposing.press).toBe(1);
    expect(cf!.firstRoundCredits?.acting.maneuver ?? 0).toBe(0);
  });
});
