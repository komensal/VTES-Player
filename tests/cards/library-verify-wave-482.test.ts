/**
 * Wave 482 — Field Training (100725): "Unlock this vampire, choose a
 * Discipline they have at superior, and put this card on another ready
 * non-titled vampire you control. The attached vampire is considered Anarch
 * and gets +1 level of the chosen Discipline. If the attached vampire changes
 * sect, burn this card. A vampire can have only one Field Training."
 *
 * Rulings: LSJ 20100811 (an actual sect change; a temporary override wins and
 * the card burns), ANK 20180731-2 (the actor must have a superior Discipline).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, disciplinesOf } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const FT = (o: string) => o.startsWith("play:Field Training:basic:V1:");

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

/** V1 is the acting Anarch; V2 an untitled Camarilla vampire; V3 a prince;
 *  V4 an untitled vampire in torpor; W belongs to Bob. */
function board(actorDisc: Record<string, "basic" | "superior"> = { cel: "superior", obf: "basic" }): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) s.pool = 20;
  state.seats[0]!.hand = [{ id: "ft1", name: "Field Training" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "anarch", disciplines: actorDisc });
  state.seats[0]!.minions.push(
    makeMinion("V2", "Alice", { capacity: 6, blood: 3, sect: "camarilla", disciplines: { pot: "basic" } }),
    makeMinion("V3", "Alice", { capacity: 6, blood: 3, sect: "camarilla", title: "prince" }),
    makeMinion("V4", "Alice", { capacity: 6, blood: 3, sect: "camarilla", inTorpor: true }),
  );
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, sect: "camarilla", disciplines: {} });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Field Training — who and what can be chosen", () => {
  it("offers one option per superior Discipline of the actor, on another ready non-titled vampire it controls", () => {
    const t = board();
    const offered = ids(t).filter(FT);
    // cel is superior; obf is only basic and cannot be chosen.
    expect(offered.some((o) => o.includes(":V2:cel:"))).toBe(true);
    expect(offered.some((o) => o.includes(":obf"))).toBe(false);
    // Negative space: not the actor, not a titled vampire, not one in torpor,
    // not another Methuselah's vampire.
    for (const bad of ["V1", "V3", "V4", "W"]) {
      expect(offered.some((o) => o.includes(`:${bad}:cel:`))).toBe(false);
    }
  });

  it("ANK 20180731-2: an actor with no superior Discipline cannot play it (control: with one it can)", () => {
    expect(ids(board({ cel: "basic", obf: "basic" })).filter(FT)).toEqual([]);
    expect(ids(board({ cel: "superior" })).filter(FT).length).toBeGreaterThan(0);
  });

  it("offers a choice of Discipline when the actor has two superiors", () => {
    const offered = ids(board({ cel: "superior", obf: "superior" })).filter(FT);
    expect(offered.some((o) => o.includes(":V2:cel:"))).toBe(true);
    expect(offered.some((o) => o.includes(":V2:obf:"))).toBe(true);
  });

  it("requires an Anarch (control: the same card is offered to an Anarch)", () => {
    const t = board();
    find(t.state, "V1").sect = "camarilla";
    expect(ids(t).filter(FT)).toEqual([]);
  });

  it("a vampire can have only one Field Training (control: another vampire still offered)", () => {
    const t = board();
    t.state.seats[0]!.minions.push(makeMinion("V5", "Alice", { capacity: 6, blood: 3, sect: "camarilla" }));
    t.engine.putPermanentInPlay({
      card: { id: "ftOld", name: "Field Training" }, seat: "Alice", attachTo: "V2",
      statics: { ...testRegistry["Field Training"]!.permanentStatics }, tags: ["Field Training"],
    });
    const fresh = new VtesEngine(t.state, testRegistry);
    const offered = fresh.decision()!.options.map((o) => o.id).filter(FT);
    expect(offered.some((o) => o.includes(":V2:"))).toBe(false);
    expect(offered.some((o) => o.includes(":V5:cel:"))).toBe(true);
  });
});

describe("Field Training — resolution", () => {
  function play(t: T, target = "V2", disc = "cel"): void {
    const opt = ids(t).find((o) => FT(o) && o.includes(`:${target}:${disc}:`));
    if (!opt) throw new Error(`not offered: ${ids(t).join(" ")}`);
    runTrace(t.engine, [["Alice", opt]]);
  }

  it("unlocks the actor, makes the bearer Anarch and gives +1 level of the chosen Discipline", () => {
    const t = board();
    const before = disciplinesOf(find(t.state, "V2"));
    expect(before["cel"]).toBeUndefined();
    play(t);
    settle(t);
    const v2 = find(t.state, "V2");
    expect(v2.attached.some((p) => p.card.name === "Field Training")).toBe(true);
    expect(v2.sect).toBe("anarch");
    expect(disciplinesOf(v2)["cel"]).toBe("basic");
    // Only the CHOSEN discipline is boosted.
    expect(disciplinesOf(v2)["obf"]).toBeUndefined();
    expect(disciplinesOf(v2)["pot"]).toBe("basic");
    expect(find(t.state, "V1").locked).toBe(false);
    expect(find(t.state, "V1").attached.some((p) => p.card.name === "Field Training")).toBe(false);
  });

  it("gives superior when the bearer already has the chosen Discipline at basic", () => {
    const t = board();
    find(t.state, "V2").disciplines = { cel: "basic" };
    play(t);
    settle(t);
    expect(disciplinesOf(find(t.state, "V2"))["cel"]).toBe("superior");
  });

  it("a target that went to torpor before resolution gets nothing (and the actor still unlocks)", () => {
    const t = board();
    play(t);
    (t.engine as unknown as { sendToTorpor(id: string): void }).sendToTorpor("V2");
    settle(t);
    const v2 = find(t.state, "V2");
    expect(v2.attached.some((p) => p.card.name === "Field Training")).toBe(false);
    expect(v2.sect).toBe("camarilla");
    expect(find(t.state, "V1").locked).toBe(false);
  });
});

describe("Field Training — 'If the attached vampire changes sect, burn this card'", () => {
  function attached(): T {
    const t = board();
    const opt = ids(t).find((o) => FT(o) && o.includes(":V2:cel:"))!;
    runTrace(t.engine, [["Alice", opt]]);
    settle(t);
    expect(find(t.state, "V2").attached.some((p) => p.card.name === "Field Training")).toBe(true);
    return t;
  }
  const has = (t: T, id: string) => find(t.state, id).attached.some((p) => p.card.name === "Field Training");

  it("burns when the bearer later changes sect", () => {
    const t = attached();
    t.engine.emit({ type: "MinionSectChanged", minion: "V2", sect: "camarilla" });
    t.engine.decision(); // the burn is swept when the engine settles
    expect(has(t, "V2")).toBe(false);
  });

  it("CONTROL: a sect change on another vampire leaves it in place", () => {
    const t = attached();
    t.engine.emit({ type: "MinionSectChanged", minion: "V3", sect: "independent" });
    t.engine.decision();
    expect(has(t, "V2")).toBe(true);
    expect(find(t.state, "V2").sect).toBe("anarch");
  });

  it("LSJ 20100811: a temporary override of the sect has precedence, and the card burns", () => {
    const t = attached();
    t.engine.putPermanentInPlay({
      card: { id: "writ", name: "Writ of Acceptance" }, seat: "Alice", attachTo: "V2",
      statics: { ...testRegistry["Writ of Acceptance"]!.permanentStatics },
      tags: [...(testRegistry["Writ of Acceptance"]!.permanentTags ?? [])],
    });
    t.engine.decision();
    expect(find(t.state, "V2").sect).toBe("camarilla");
    expect(has(t, "V2")).toBe(false);
  });

  it("LSJ 20100811: it is an ACTUAL sect change — the vampire stays Anarch when the card goes", () => {
    const t = attached();
    t.engine.burnPermanent(find(t.state, "V2").attached.find((p) => p.card.name === "Field Training")!.card.id);
    expect(find(t.state, "V2").sect).toBe("anarch");
  });
});
