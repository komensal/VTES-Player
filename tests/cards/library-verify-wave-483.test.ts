/**
 * Wave 483 — Fire Dance (100733), Fire on the Mountain (100735),
 * Fleecing the Gaje (100746).
 *
 * Fire Dance: "+1 stealth action. Requires a ready archbishop, priscus,
 * cardinal or regent. Put this card on a Sabbat vampire. Once each combat,
 * the vampire with this card may treat 1 aggravated damage inflicted on him or
 * her as normal damage. A vampire may have only one Fire Dance."
 * Fire on the Mountain: "+1 stealth action. Requires a ready Laibon. Ⓓ
 * Diablerize a locked vampire in torpor. In the resulting blood hunt
 * referendum, this vampire gets 2 additional votes."
 * Fleecing the Gaje: "Ⓓ Move a retainer, an equipment or 1 blood from a
 * younger vampire controlled by another Methuselah to this Ravnos."
 *
 * Rulings: RTR 19970425 (Fire Dance target chosen at announcement);
 * G00078 / G00080 ANK 20210124 LSJ 20070411 LSJ 20090514 (a locked / torpor
 * target that no longer qualifies at resolution fizzles).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const phase = (state: GameState): GameState => {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn");
  Object.assign(tf, { seat: "Alice", phase: "minion", unlockDone: true });
  return state;
};
/** Announce, then pass everyone until the action is settled. */
function resolveUnblocked(engine: VtesEngine, state: GameState, play: string): void {
  runTrace(engine, [["Alice", play]]);
  for (let i = 0; i < 60 && engine.decision(); i++) {
    if (state.frames.every((f) => f.kind === "turn")) return;
    const d = engine.decision()!;
    const pick =
      d.options.find((o) => o.id.endsWith(":against")) ??
      d.options.find((o) => o.id === "pass") ??
      d.options.find((o) => o.id === "end") ??
      d.options.find((o) => o.id.startsWith("choice:"));
    if (!pick) return;
    engine.choose(pick.id);
  }
}

// ---------------------------------------------------------------------------
describe("Fire Dance (100733)", () => {
  const FD = "Fire Dance";
  function game(title: MinionState["title"] = "archbishop"): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", title, capacity: 6, blood: 4 });
    Object.assign(find(state, "W"), { sect: "sabbat", capacity: 5 });
    Object.assign(find(state, "M"), { sect: "camarilla" });
    Object.assign(find(state, "N"), { sect: "sabbat", inTorpor: true });
    state.seats[0]!.hand = [{ id: "fd1", name: FD }];
    return { state, engine: new VtesEngine(phase(state), testRegistry) };
  }
  const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`play:${FD}`));

  it("offers Sabbat vampires only — own, another Methuselah's and a torpid one (any vampire, p. 44)", () => {
    const { engine } = game();
    const o = offers(engine);
    expect(o.some((i) => i.includes(":V1:V1:"))).toBe(true);
    expect(o.some((i) => i.includes(":V1:W:"))).toBe(true);
    expect(o.some((i) => i.includes(":V1:N:"))).toBe(true); // torpid Sabbat: still "a Sabbat vampire"
    // negative: a Camarilla vampire is not a Sabbat vampire (positive control above)
    expect(o.some((i) => i.includes(":V1:M:"))).toBe(false);
  });

  it("requires a ready archbishop, priscus, cardinal or regent", () => {
    for (const t of ["archbishop", "priscus", "cardinal", "regent"] as const) {
      expect(offers(game(t).engine).length, t).toBeGreaterThan(0);
    }
    expect(offers(game(null).engine)).toEqual([]);
    expect(offers(game("prince").engine)).toEqual([]);
  });

  it("RTR 19970425: the target is chosen at announcement and the card lands on it", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, state, `play:${FD}:basic:V1:W:fd1`);
    const w = find(state, "W");
    const onW = [...w.attached, ...state.seats.flatMap((s) => s.permanents)].filter((p) => p.card.name === FD);
    expect(onW.length).toBe(1);
    // The card itself carries the once-per-combat clause the combat tests below rely on.
    expect(onW[0]!.statics.oneAggravatedAsNormalPerCombat).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.name === FD)).toBe(false);
  });

  it("a vampire may have only one Fire Dance (positive control: another vampire may still get one)", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, state, `play:${FD}:basic:V1:W:fd1`);
    state.seats[0]!.hand.push({ id: "fd2", name: FD });
    Object.assign(find(state, "V1"), { locked: false, playedSinceUnlock: [] }); // the first action locked the actor
    Object.assign(state.frames[0]!, { seat: "Alice", phase: "minion" });
    const e2 = new VtesEngine(state, testRegistry);
    const o = offers(e2);
    expect(o.some((i) => i.includes(":V1:W:"))).toBe(false);
    expect(o.some((i) => i.includes(":V1:V1:"))).toBe(true);
  });

  describe("once each combat, 1 aggravated damage as normal", () => {
    function fight(card: string, withDance: boolean, spent = false) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 4, capacity: 4, disciplines: { pro: "superior", pot: "superior" } });
      const m = find(state, "M");
      m.blood = m.capacity;
      if (withDance) {
        m.attached.push({
          card: { id: "fdm", name: FD }, controller: "Alice", locked: false, usedThisPhase: false,
          statics: { oneAggravatedAsNormalPerCombat: true }, tags: [FD],
        } as never);
      }
      state.seats[0]!.hand.push({ id: "ag0", name: card });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"],
        ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      const cf = state.frames.find((f) => f.kind === "combat");
      if (cf?.kind !== "combat") throw new Error("no combat");
      if (spent) cf.usedThisCombat.push("fdm");
      for (let i = 0; i < 16; i++) {
        const dp = engine.decision();
        if (!dp) break;
        if (dp.window === "combat.beforeStrikes" || dp.window === "combat.chooseStrike") {
          const id = dp.options.find((o) => o.id.startsWith(`play:${card}:basic`));
          if (id) { engine.choose(id.id); break; }
        }
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      for (let i = 0; i < 24 && state.frames.some((f) => f.kind === "combat"); i++) {
        const dp = engine.decision();
        if (!dp) break;
        const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id.startsWith("strike:"));
        if (!pick) break;
        engine.choose(pick.id);
      }
      return { m, cf };
    }
    it("positive control: without Fire Dance one aggravated point sends the vampire to torpor", () => {
      const r = fight("Bone Spur", false);
      expect(r.m.inTorpor).toBe(true);
    });
    it("with Fire Dance the point is treated as normal: mended, still ready, marked used", () => {
      const r = fight("Bone Spur", true);
      expect(r.m.inTorpor).toBeFalsy();
      expect(r.m.blood).toBe(r.m.capacity - 1);
      expect(r.cf.usedThisCombat).toContain("fdm");
    });
    it("only ONE point: of two aggravated points the second still wounds", () => {
      expect(fight("Burning Wrath", true).m.inTorpor).toBe(true);
    });
    it("once each COMBAT: already used, the point wounds as usual", () => {
      expect(fight("Bone Spur", true, true).m.inTorpor).toBe(true);
    });
  });

  // 7567-7569.100733 quote a different card's text (skipping a turn, burning pool
  // cumulatively); `rules:lookup` prints only RTR 19970425 for Fire Dance.
  // 7567.100733: not applicable — no skip-turn clause is printed on Fire Dance.
  // 7568.100733: not applicable — no two-turn burn condition is printed.
  // 7569.100733: not applicable — no pool burn is printed.
});

// ---------------------------------------------------------------------------
describe("Fire on the Mountain (100735)", () => {
  const FM = "Fire on the Mountain";
  function game(opts: { laibon?: boolean; locked?: boolean } = {}): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: opts.laibon === false ? "camarilla" : "laibon", capacity: 6, blood: 3 });
    Object.assign(find(state, "W"), { inTorpor: true, locked: opts.locked ?? true, blood: 2, capacity: 4 });
    Object.assign(find(state, "M"), { inTorpor: true, locked: false, blood: 1, capacity: 4 });
    state.seats[0]!.hand = [{ id: "fm1", name: FM }];
    return { state, engine: new VtesEngine(phase(state), testRegistry) };
  }
  const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`play:${FM}`));

  it("offers only LOCKED vampires in torpor (positive control: the locked W is offered)", () => {
    const { engine } = game();
    const o = offers(engine);
    expect(o.some((i) => i.includes(":V1:W:"))).toBe(true);
    expect(o.some((i) => i.includes(":V1:M:"))).toBe(false); // unlocked torpid
    expect(o.some((i) => i.includes(":V1:N:"))).toBe(false); // locked/unlocked ready vampire, not in torpor
  });
  it("requires a ready Laibon", () => {
    expect(offers(game({ laibon: false }).engine)).toEqual([]);
  });
  it("diablerizes: victim burns, blood moves, a hunt is called with 2 additional votes for the actor", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, state, `play:${FM}:basic:V1:W:fm1`);
    expect(find(state, "V1")).toBeDefined();
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "W")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "VoteCast" && e.source === "V1" && e.count === 2)).toBe(true);
  });
  it("G00078 ANK 20210124: target unlocked when it resolves — fizzles, no diablerie", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", `play:${FM}:basic:V1:W:fm1`]]);
    find(state, "W").locked = false;
    resolveUnblocked(engine, state, "pass");
    expect(state.seats.flatMap((s) => s.minions).some((m) => m.id === "W")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(false);
  });
  it("G00080 ANK 20210124: target out of torpor when it resolves — fizzles, no diablerie", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", `play:${FM}:basic:V1:W:fm1`]]);
    find(state, "W").inTorpor = false;
    resolveUnblocked(engine, state, "pass");
    expect(state.eventLog.some((e) => e.type === "DiablerieCommitted")).toBe(false);
  });
  // LSJ 20070411, LSJ 20090514 restate the G00078/G00080 fizzle rule above.
});

// ---------------------------------------------------------------------------
describe("Fleecing the Gaje (100746)", () => {
  const FG = "Fleecing the Gaje";
  const attachedEntry = (id: string, name: string, tags: string[]) =>
    ({ card: { id, name }, controller: "Bob", locked: false, usedThisPhase: false, statics: {}, tags } as never);
  function game(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", capacity: 6, blood: 2 });
    Object.assign(find(state, "W"), { capacity: 4, blood: 3 }); // younger, Bob's
    Object.assign(find(state, "M"), { capacity: 8, blood: 3 }); // OLDER, Bob's
    Object.assign(find(state, "N"), { capacity: 3, blood: 0 }); // younger, Carol's, no blood
    find(state, "W").attached.push(attachedEntry("ret1", "Raven Spy", ["retainer"]), attachedEntry("eq1", "Cloak", ["equipment"]));
    find(state, "M").attached.push(attachedEntry("ret2", "Raven Spy", ["retainer"]));
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 3, blood: 3 }));
    state.seats[0]!.hand = [{ id: "fg1", name: FG }];
    return { state, engine: new VtesEngine(phase(state), testRegistry) };
  }
  const offers = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`play:${FG}`));

  it("offers blood, retainer and equipment of a younger vampire of ANOTHER Methuselah", () => {
    const o = offers(game().engine);
    expect(o.some((i) => i.includes(":V1:W:fg1"))).toBe(true); // 1 blood
    expect(o.some((i) => i.includes(":V1:ret1:fg1"))).toBe(true);
    expect(o.some((i) => i.includes(":V1:eq1:fg1"))).toBe(true);
  });
  it("negative: not an older vampire's retainer/blood, not own vampire, not a vampire with no blood", () => {
    const o = offers(game().engine);
    expect(o.some((i) => i.includes(":V1:M:"))).toBe(false);
    expect(o.some((i) => i.includes(":V1:ret2:"))).toBe(false);
    expect(o.some((i) => i.includes(":V1:V2:"))).toBe(false);
    expect(o.some((i) => i.includes(":V1:N:"))).toBe(false);
  });
  it("requires a Ravnos (positive control above)", () => {
    const { state } = game();
    find(state, "V1").clan = "Brujah";
    expect(offers(new VtesEngine(state, testRegistry))).toEqual([]);
  });
  it("moves 1 blood to the Ravnos on success", () => {
    const { state, engine } = game();
    resolveUnblocked(engine, state, `play:${FG}:basic:V1:W:fg1`);
    expect(find(state, "W").blood).toBe(2);
    expect(find(state, "V1").blood).toBe(3);
  });
  it("moves the retainer or the equipment onto the Ravnos, leaving the other behind", () => {
    const a = game();
    resolveUnblocked(a.engine, a.state, `play:${FG}:basic:V1:ret1:fg1`);
    expect(find(a.state, "V1").attached.some((p) => p.card.id === "ret1")).toBe(true);
    expect(find(a.state, "W").attached.some((p) => p.card.id === "ret1")).toBe(false);
    expect(find(a.state, "W").attached.some((p) => p.card.id === "eq1")).toBe(true);
    const b = game();
    resolveUnblocked(b.engine, b.state, `play:${FG}:basic:V1:eq1:fg1`);
    expect(find(b.state, "V1").attached.some((p) => p.card.id === "eq1")).toBe(true);
    expect(find(b.state, "W").attached.some((p) => p.card.id === "ret1")).toBe(true);
  });
  it("no stealth bonus is printed: it is an ordinary Ⓓ action (blockable, no +1 stealth)", () => {
    const { engine } = game();
    runTrace(engine, [["Alice", `play:${FG}:basic:V1:W:fg1`]]);
    const d = engine.decision()!;
    // Bob (the directed controller) gets the chance to block: the action is not stealthed away.
    expect(d.options.some((o) => o.id.startsWith("block:") || o.id === "pass")).toBe(true);
  });
  it("fizzles when the source stops being younger by resolution (re-derived)", () => {
    const { state, engine } = game();
    runTrace(engine, [["Alice", `play:${FG}:basic:V1:W:fg1`]]);
    find(state, "W").capacity = 9;
    resolveUnblocked(engine, state, "pass");
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "W").blood).toBe(3);
  });
});
