/**
 * Haven Hunting (3.896, 100896):
 * "+1 stealth action. Requires an anarch. Put this card in play. At the end
 *  of a combat involving an anarch you control, if both combatants are still
 *  ready, you may burn this card to have the two combatants begin another
 *  combat."
 * Rulings 7681 (LSJ 19980109) and 7682 (RTR 20020501).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth, isReady } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions.find((m) => m.id === "V1")!;
const w = (s: GameState) => s.seats[1]!.minions.find((m) => m.id === "W")!;
const ids = (e: VtesEngine) => (e.decision()?.options ?? []).map((o) => o.id);
const combats = (s: GameState) => s.eventLog.filter((e) => e.type === "CombatBegan").length;
const inPlay = (s: GameState) => s.seats[0]!.permanents.filter((p) => p.card.name === "Haven Hunting");

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (o: Opt[]) =>
  o.find((x) => x.id === "pass") ?? o.find((x) => x.id === "strike:hand") ??
  o.find((x) => x.id === "press:end") ?? o.find((x) => x.id === "end") ?? o[0]!;

/** Step until `stop` matches; take it. Null if the action finished first. */
function until(e: VtesEngine, s: GameState, stop: (o: Opt) => boolean): Opt | null {
  for (let i = 0; i < 150; i++) {
    const dp = e.decision();
    if (!dp) return null;
    const hit = dp.options.find(stop);
    if (hit) { runTrace(e, [[dp.seat, hit.id]]); return hit; }
    if (s.frames.length <= 1) return null;
    runTrace(e, [[dp.seat, quiet(dp.options).id]]);
  }
  return null;
}

function table(o: { sect?: "anarch" | "camarilla" } = {}) {
  const state = threeSeatGame();
  Object.assign(v1(state), { blood: 5, capacity: 6, sect: o.sect ?? "anarch" });
  Object.assign(w(state), { blood: 4, capacity: 4 });
  const tf = state.frames.find((f) => f.kind === "turn")!;
  if (tf.kind === "turn") tf.phase = "minion";
  return state;
}

/** The card in play, put there by the action. */
function havenInPlay() {
  const state = table();
  state.seats[0]!.hand = [{ id: "h0", name: "Haven Hunting" }];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", ids(engine).find((x) => x.startsWith("play:Haven Hunting:"))!]]);
  until(engine, state, () => false);
  return inPlay(state);
}

/** Alice's V1 bleeds, Bob's W blocks; Haven Hunting already in Alice's play. */
function blocked(tweak: (s: GameState) => void = () => {}) {
  const state = table();
  state.seats[0]!.permanents.push(...structuredClone(havenInPlay()));
  tweak(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  if (!until(engine, state, (o) => o.id === "block:W")) throw new Error("no block");
  return { state, engine };
}

const rematch = (o: Opt) => o.id.includes(":afterCombatRematch:");

describe("Haven Hunting (100896)", () => {
  it("is a +1 stealth action needing an anarch, and goes into play", () => {
    expect(havenInPlay()).toHaveLength(1);
    const cam = table({ sect: "camarilla" });
    cam.seats[0]!.hand = [{ id: "h0", name: "Haven Hunting" }];
    expect(ids(new VtesEngine(cam, testRegistry)).some((x) => x.startsWith("play:Haven Hunting:"))).toBe(false);
    const state = table();
    state.seats[0]!.hand = [{ id: "h0", name: "Haven Hunting" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", ids(engine).find((x) => x.startsWith("play:Haven Hunting:"))!]]);
    for (let i = 0; i < 4 && !state.frames.some((f) => f.kind === "action"); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
  });

  it("burns to begin another combat between the two ready combatants", () => {
    const t = blocked();
    expect(until(t.engine, t.state, rematch)).not.toBeNull();
    expect(inPlay(t.state)).toHaveLength(0);
    until(t.engine, t.state, () => false);
    expect(combats(t.state)).toBe(2);
  });

  it("is optional: declining keeps the card and starts no combat", () => {
    const t = blocked();
    let asked = false;
    for (let i = 0; i < 150 && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      asked ||= dp.options.some(rematch);
      const decline = dp.options.find((o) => o.id.includes("decline"));
      runTrace(t.engine, [[dp.seat, (dp.options.some(rematch) && decline ? decline : quiet(dp.options.filter((o) => !rematch(o)))).id]]);
    }
    expect(asked).toBe(true);
    expect(inPlay(t.state)).toHaveLength(1);
    expect(combats(t.state)).toBe(1);
  });

  it("needs an anarch of yours in the combat (either side counts)", () => {
    const none = blocked((s) => { v1(s).sect = "camarilla"; });
    expect(until(none.engine, none.state, rematch)).toBeNull();
    // Bob's W being an anarch does not help: the anarch must be yours.
    const theirs = blocked((s) => { v1(s).sect = "camarilla"; w(s).sect = "anarch"; });
    expect(until(theirs.engine, theirs.state, rematch)).toBeNull();
  });

  it("counts your anarch when it is the blocker", () => {
    const t = blocked((s) => {
      v1(s).sect = "camarilla";
      w(s).sect = "anarch";
      const [card] = s.seats[0]!.permanents.splice(0, 1);
      if (card!.controller) card!.controller = "Bob";
      s.seats[1]!.permanents.push(card!);
    });
    expect(until(t.engine, t.state, rematch)).not.toBeNull();
  });

  it("needs both combatants still ready", () => {
    const t = blocked((s) => { w(s).blood = 0; });
    expect(until(t.engine, t.state, rematch)).toBeNull();
    expect(isReady(w(t.state))).toBe(false);
  });

  it("7682 RTR 20020501: not offered while another combat is already queued", () => {
    const t = blocked();
    let queued = false;
    for (let i = 0; i < 40 && !queued; i++) {
      if (t.state.frames.some((f) => f.kind === "combat")) {
        t.engine.queueCombat("V1", "W");
        queued = true;
      } else runTrace(t.engine, [[t.engine.decision()!.seat, "pass"]]);
    }
    expect(queued).toBe(true);
    // The first combat ends with a queued one behind it: no offer then.
    for (let i = 0; i < 60 && combats(t.state) < 2; i++) {
      const dp = t.engine.decision()!;
      expect(dp.options.some(rematch)).toBe(false);
      runTrace(t.engine, [[dp.seat, quiet(dp.options).id]]);
    }
    expect(combats(t.state)).toBe(2);
  });

  it("7681 LSJ 19980109: a pending 'continue as if unblocked' is lost", () => {
    const t = blocked();
    let set = false;
    for (let i = 0; i < 150; i++) {
      const dp = t.engine.decision()!;
      const af = t.state.frames.find((f) => f.kind === "action");
      if (!set && af?.kind === "action" && t.state.frames.some((f) => f.kind === "combat")) {
        af.continueUnblocked = true;
        set = true;
      }
      const hit = dp.options.find(rematch);
      runTrace(t.engine, [[dp.seat, (hit ?? quiet(dp.options)).id]]);
      if (hit) break;
    }
    expect(set).toBe(true);
    const af = t.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.continueUnblocked).toBeFalsy();
  });
});
