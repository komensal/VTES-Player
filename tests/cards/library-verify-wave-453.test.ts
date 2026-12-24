/**
 * Wave 453 — Draught of the Soul (100584), the diablerie window.
 *
 * RTR 19991206: "If played on a diablerie, can be played before or after
 * getting a Discipline card (if any), but must be played before the Blood
 * Hunt." The diablerie commits after the diablerise action has popped, so
 * the action-modifier half is offered in the diablerie's own window
 * (`diablerie.afterSuccess`), credited with the burn the diablerie made.
 *
 * Every case drives a REAL diablerise action (p. 34), not a hand-built frame.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}

function game(over: Partial<MinionState> = {}, draught = true): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, {
    capacity: 8, blood: 4, locked: false, sect: "anarch",
    disciplines: { aus: "superior", qui: "superior" }, ...over,
  });
  Object.assign(find(state, "W")!, { inTorpor: true, blood: 1, capacity: 3 });
  Object.assign(find(state, "N")!, { title: "prince" });
  if (draught) state.seats[0]!.hand = [{ id: "dr1", name: "Draught of the Soul" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}

const DRAUGHT = (o: string) => o.startsWith("play:Draught of the Soul:");

/** Play an option and pass the other seats' chance to answer the card. */
function play(t: { state: GameState; engine: VtesEngine }, id: string): void {
  t.engine.choose(id);
  for (let i = 0; i < 6 && t.state.frames[t.state.frames.length - 1]?.kind === "cardPlay" && t.engine.decision(); i++) {
    t.engine.choose("pass");
  }
}

/** Walk to the first decision that offers a Draught (or the end), passing
 *  everything else, and report what the engine had done by then. */
function walk(t: { state: GameState; engine: VtesEngine }, limit = 80): { offered: string[]; huntCalledBefore: boolean } {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) break;
    const hit = dp.options.map((o) => o.id).filter(DRAUGHT);
    if (hit.length) {
      return { offered: hit, huntCalledBefore: t.state.eventLog.some((e) => e.type === "BloodHuntCalled") };
    }
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id.startsWith("choice:")) ?? dp.options[0]!;
    t.engine.choose(pick.id);
    if (t.state.frames.every((f) => f.kind === "turn")) break;
  }
  return { offered: [], huntCalledBefore: t.state.eventLog.some((e) => e.type === "BloodHuntCalled") };
}

describe("Draught of the Soul — on a diablerie (RTR 19991206)", () => {
  it("RTR 19991206: is offered after the diablerie burns the victim, BEFORE the Blood Hunt", () => {
    const t = game();
    t.engine.choose("diablerize:V1:W");
    const r = walk(t);
    expect(r.offered.length).toBeGreaterThan(0);
    expect(r.huntCalledBefore).toBe(false);
    expect(t.state.eventLog.some((e) => e.type === "MinionBurned" && e.minion === "W")).toBe(true);
    // Superior [AUS][QUI] is among the modes.
    expect(r.offered.some((o) => o.startsWith("play:Draught of the Soul:superior:"))).toBe(true);
  });

  it("RTR 19991206: playing it gains 1 blood, sits on the diablerist, +1 intercept, +1 bleed against the victim's controller", () => {
    const t = game();
    t.engine.choose("diablerize:V1:W");
    const r = walk(t);
    const sup = r.offered.find((o) => o.startsWith("play:Draught of the Soul:superior:"))!;
    const before = find(t.state, "V1")!.blood; // already holds the victim's 1 blood
    play(t, sup);
    const v1 = find(t.state, "V1")!;
    expect(v1.blood).toBe(before + 1);
    const entry = v1.attached.find((p) => p.card.name === "Draught of the Soul");
    expect(entry?.statics).toMatchObject({ intercept: 1, bleedAgainstRecordedSeat: 1 });
    expect(entry?.againstSeat).toBe("Bob");
  });

  it("RTR 19991206: after it is played the Blood Hunt is still called (the window only precedes it)", () => {
    const t = game();
    t.engine.choose("diablerize:V1:W");
    const r = walk(t);
    play(t, r.offered[0]!);
    expect(t.state.frames.some((f) => f.kind === "diablerieSuccess")).toBe(true);
    expect(t.state.frames.some((f) => f.kind === "referendum")).toBe(false);
    t.engine.choose("pass");
    expect(t.state.frames.some((f) => f.kind === "referendum")).toBe(true);
  });

  it("NEGATIVE: not offered once the Blood Hunt has been called", () => {
    const t = game();
    t.engine.choose("diablerize:V1:W");
    const r = walk(t);
    expect(r.offered.length).toBeGreaterThan(0);
    // Decline the window, then watch everything that follows.
    t.engine.choose("pass");
    let late = false;
    for (let i = 0; i < 60 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (dp.options.some((o) => DRAUGHT(o.id))) late = true;
      t.engine.choose((dp.options.find((o) => o.id.endsWith(":for")) ?? dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ?? dp.options.find((o) => o.id.startsWith("choice:")) ?? dp.options[0]!).id);
      if (t.state.frames.every((f) => f.kind === "turn")) break;
    }
    expect(late).toBe(false);
  });

  it("NEGATIVE: not offered with no copy in hand (positive control above)", () => {
    const t = game({}, false);
    t.engine.choose("diablerize:V1:W");
    expect(walk(t).offered).toEqual([]);
  });

  it("NEGATIVE: not offered to a diablerist without Quietus (positive control above)", () => {
    const t = game({ disciplines: { aus: "superior" } });
    t.engine.choose("diablerize:V1:W");
    expect(walk(t).offered).toEqual([]);
  });

  it("NEGATIVE: only [qui] basic is offered with just Quietus basic — the card does not go on the vampire", () => {
    const t = game({ disciplines: { qui: "basic" } });
    t.engine.choose("diablerize:V1:W");
    const r = walk(t);
    expect(r.offered.length).toBe(1);
    expect(r.offered[0]).toContain(":mod-qui:");
    play(t, r.offered[0]!);
    expect(find(t.state, "V1")!.attached.some((p) => p.card.name === "Draught of the Soul")).toBe(false);
  });
});

describe("Draught of the Soul — on a diablerie: whose card", () => {
  it("NEGATIVE: another Methuselah's copy is not offered — the diablerist's own controller only (control: Alice's copy is)", () => {
    const t = game({}, false);
    t.state.seats[1]!.hand = [{ id: "dr-bob", name: "Draught of the Soul" }];
    t.engine.choose("diablerize:V1:W");
    expect(walk(t).offered).toEqual([]);
    const u = game();
    u.state.seats[1]!.hand = [{ id: "dr-bob", name: "Draught of the Soul" }];
    u.engine.choose("diablerize:V1:W");
    const r = walk(u);
    expect(r.offered.length).toBeGreaterThan(0);
    expect(u.engine.decision()!.seat).toBe("Alice");
  });
});

describe("Draught of the Soul — on a diablerie of an OLDER vampire (the Discipline card)", () => {
  it("RTR 19991206: still offered with the Discipline-card question in play, before the Blood Hunt (the two steps commute: the card neither reads nor changes the search)", () => {
    const t = game({ capacity: 4, blood: 2 });
    Object.assign(find(t.state, "W")!, { capacity: 8 });
    t.state.seats[0]!.library = [{ id: "l1", name: "Sermon of Caine" }, { id: "l2", name: "Sermon of Caine" }];
    t.engine.choose("diablerize:V1:W");
    let sawChoice = false;
    for (let i = 0; i < 60 && t.engine.decision(); i++) {
      const dp = t.engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("choice:diablerieDiscipline"))) sawChoice = true;
      if (dp.options.some((o) => DRAUGHT(o.id))) break;
      t.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(sawChoice).toBe(true);
    expect(t.engine.decision()!.options.some((o) => DRAUGHT(o.id))).toBe(true);
    expect(t.state.eventLog.some((e) => e.type === "BloodHuntCalled")).toBe(false);
  });
});
