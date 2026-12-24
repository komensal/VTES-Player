// Wave 435: Decompose (3.512, 100512) rebuilt whole.
// Printed: "+1 stealth action. [thn] Ⓓ Put this card on any minion. The attached
// minion gets -1 stealth on non-hunt actions and cannot use additional strikes.
// During their unlock phase, the attached minion can burn 2 blood or life to
// burn this card. [THN] As [thn] above, and presses cost the attached minion 1
// additional blood or life to use."
// G00137 LSJ 20011214-5: "The affected minion cannot play a card that provides
// an additional strike, even if just to benefit from another effect (e.g. Acrobatics)."
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (state: GameState, id: string): MinionState => {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const SHED = "ability:Decompose:dc:shed";

const decompose = (superior: boolean, id = "dc") =>
  ({
    card: { id, name: "Decompose" }, locked: false, usedThisPhase: false, tags: ["Decompose"],
    statics: {
      conditional: [{ stealth: -1, excludedActionKinds: ["hunt"] }],
      bearerNoAdditionalStrikes: true,
      bearerMayBurnForBlood: 2,
      ...(superior ? { bearerPressCost: 1 } : {}),
    },
  }) as never;

// ---- playing the action -----------------------------------------------------
function playGame(level: "basic" | "superior") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { capacity: 9, blood: 6, disciplines: { thn: level } });
  state.seats[0]!.hand = [{ id: "dc", name: "Decompose" }];
  state.seats[0]!.library = [];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const plays = (e: VtesEngine, level: string, target: string) =>
  ids(e).filter((i) => i.startsWith(`play:Decompose:${level}:`) && i.includes(`:V1:${target}:`));
function resolve(g: ReturnType<typeof playGame>, id: string) {
  runTrace(g.engine, [["Alice", id]]);
  for (let i = 0; i < 40 && g.state.frames.length > 1; i++) {
    const dp = g.engine.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(g.engine, [[dp.seat, o.id]]);
  }
}
const held = (m: MinionState) => m.attached.find((p) => p.card.name === "Decompose");

describe("Decompose (100512) — the action", () => {
  it("[thn] is offered on any minion, own and others'", () => {
    const g = playGame("basic");
    for (const t of ["V1", "W", "M", "N"]) expect(plays(g.engine, "basic", t)).toHaveLength(1);
  });
  it("negative: no [THN] mode offered with only basic Thaumaturgy (positive control: superior vampire gets both)", () => {
    expect(plays(playGame("basic").engine, "superior", "V1")).toHaveLength(0);
    expect(plays(playGame("superior").engine, "superior", "V1")).toHaveLength(1);
  });
  it("[thn] on another Methuselah's minion lands on THEM with the printed statics and no press cost", () => {
    const g = playGame("basic");
    resolve(g, plays(g.engine, "basic", "M")[0]!);
    const e = held(find(g.state, "M"))!;
    expect(e).toBeTruthy();
    expect(held(find(g.state, "V1"))).toBeUndefined();
    expect(e.statics.bearerNoAdditionalStrikes).toBe(true);
    expect(e.statics.bearerMayBurnForBlood).toBe(2);
    expect(e.statics.conditional).toEqual([{ stealth: -1, excludedActionKinds: ["hunt"] }]);
    expect(e.statics.bearerPressCost).toBeUndefined();
  });
  it("[THN] adds the press cost", () => {
    const g = playGame("superior");
    resolve(g, plays(g.engine, "superior", "V1")[0]!);
    expect(held(find(g.state, "V1"))!.statics.bearerPressCost).toBe(1);
  });
  it("the acting vampire gets no additional strike or press from playing it (the old wrong spec)", () => {
    const g = playGame("basic");
    resolve(g, plays(g.engine, "basic", "V1")[0]!);
    // A pure placement: no combat started, no credits left lying around.
    expect(g.state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(held(find(g.state, "V1"))).toBeTruthy();
  });
});

// ---- the card in play ---------------------------------------------------------
describe("Decompose (100512) — -1 stealth on non-hunt actions", () => {
  const stealthOf = (action: string, withCard: boolean) => {
    const state = threeSeatGame();
    if (withCard) find(state, "V1").attached.push(decompose(false));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", action]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    return currentStealth(state, af.actionId);
  };
  it("a bleed is at -1 stealth with the card (positive control: without it, not)", () => {
    expect(stealthOf("bleed:V1", true)).toBe(stealthOf("bleed:V1", false) - 1);
  });
  it("a hunt is NOT reduced", () => {
    expect(stealthOf("hunt:V1", true)).toBe(stealthOf("hunt:V1", false));
  });
});

describe("Decompose (100512) — burn 2 blood or life in the unlock phase", () => {
  const unlock = (blood: number) => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { blood, capacity: 8 });
    v1.attached.push(decompose(false));
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, v1 };
  };
  const shedOf = (blood: number) => {
    const { state, v1 } = unlock(blood);
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    Object.assign(turn, { seat: "Alice", phase: "unlock", unlockDone: false, unlockAbilitiesDone: false });
    const engine = new VtesEngine(state, testRegistry);
    let shed: string | undefined;
    for (let i = 0; i < 20 && !shed; i++) {
      shed = ids(engine).find((x) => x === SHED);
      if (!shed) {
        const dp = engine.decision();
        if (!dp) break;
        runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
      }
    }
    return { state, engine, v1, shed };
  };
  it("offered with 2 blood, burns the blood and the card", () => {
    const { engine, v1, shed } = shedOf(2);
    expect(shed).toBeDefined();
    runTrace(engine, [["Alice", shed!]]);
    expect(v1.blood).toBe(0);
    expect(v1.attached.some((p) => p.card.name === "Decompose")).toBe(false);
  });
  it("negative: not offered with only 1 blood (control above: 2 blood is)", () => {
    expect(shedOf(1).shed).toBeUndefined();
  });
});

// ---- combat ----------------------------------------------------------------------
function blocked(opts: { superior: boolean; side: "V1" | "M" | "none" }) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 6, capacity: 8 });
  if (opts.side !== "none") find(state, opts.side).attached.push(decompose(opts.superior));
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  const cf = state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
  if (!cf) throw new Error("no combat");
  return { state, engine, cf };
}
describe("Decompose (100512) — cannot use additional strikes [LSJ 20011214-5]", () => {
  it("the bearer's side is barred from the first round; the other side is not", () => {
    const a = blocked({ superior: false, side: "V1" });
    expect(a.cf.noAdditionalStrikes).toEqual({ acting: true, opposing: false });
    const b = blocked({ superior: false, side: "M" });
    expect(b.cf.noAdditionalStrikes).toEqual({ acting: false, opposing: true });
  });
  it("negative control: with no card nobody is barred", () => {
    const c = blocked({ superior: false, side: "none" });
    expect(c.cf.noAdditionalStrikes?.acting ?? false).toBe(false);
    expect(c.cf.noAdditionalStrikes?.opposing ?? false).toBe(false);
  });
});

describe("Decompose (100512) — [THN] presses cost 1 blood or life", () => {
  function atPress(superior: boolean, blood: number) {
    const g = blocked({ superior, side: "V1" });
    Object.assign(find(g.state, "V1"), { blood });
    g.cf.step = "press";
    g.cf.awaiting = "acting";
    g.cf.willContinue = false;
    g.cf.presses.acting = 1;
    return g;
  }
  it("[THN] with 3 blood: the press is offered; using it burns 1 blood", () => {
    const g = atPress(true, 3);
    expect(ids(g.engine)).toContain("press:continue");
    g.engine.choose("press:continue");
    expect(find(g.state, "V1").blood).toBe(2);
  });
  it("[THN] with 0 blood: the press cannot be paid, so it is not offered", () => {
    const g = atPress(true, 0);
    expect(ids(g.engine)).not.toContain("press:continue");
  });
  it("[thn] (basic): no press cost, and a press with 0 blood is still offered (control)", () => {
    const g = atPress(false, 0);
    expect(ids(g.engine)).toContain("press:continue");
    g.engine.choose("press:continue");
    expect(find(g.state, "V1").blood).toBe(0);
  });
});

describe("LSJ 20011214-5: the bearer cannot even PLAY a card that provides an additional strike", () => {
  const offeredAcrobatics = (withCard: boolean) => {
    const g = blocked({ superior: false, side: withCard ? "V1" : "none" });
    Object.assign(find(g.state, "V1"), { disciplines: { cel: "superior" as const } });
    g.state.seats[0]!.hand = [{ id: "ac", name: "Acrobatics" }];
    const eng = new VtesEngine(g.state, testRegistry);
    for (let i = 0; i < 12; i++) {
      const dp = eng.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("play:Acrobatics"))) return true;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:"));
      if (!pick) break;
      eng.choose(pick.id);
    }
    return false;
  };
  it("LSJ 20011214-5: Acrobatics (additional strike) is not offered to the bearer; control without Decompose: offered", () => {
    expect(offeredAcrobatics(false)).toBe(true);
    expect(offeredAcrobatics(true)).toBe(false);
  });
});

describe("Decompose [THN] — a paid press also owes the extra cost", () => {
  const paid = (blood: number) => {
    const g = blocked({ superior: true, side: "V1" });
    Object.assign(find(g.state, "V1"), { blood });
    g.cf.step = "press";
    g.cf.awaiting = "acting";
    g.cf.willContinue = false;
    g.cf.presses.acting = 0;
    g.cf.paidContinuePresses = { acting: [2], opposing: [] };
    return g;
  };
  it("2 blood cannot pay 2 + 1; 3 blood can, and burns all 3", () => {
    expect(ids(paid(2).engine)).not.toContain("press:paidContinue");
    const g = paid(3);
    expect(ids(g.engine)).toContain("press:paidContinue");
    g.engine.choose("press:paidContinue");
    expect(find(g.state, "V1").blood).toBe(0);
  });
});
