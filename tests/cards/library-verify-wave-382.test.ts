/**
 * Verification wave 382 — Carrion Coffin (3.300; no rulings in the data).
 *
 * Printed: "[pro] Put this card on the acting vampire. The vampire with this
 * card may burn 1 blood to unlock at the end of any Methuselah's turn. Any
 * vampire can burn this card as a Ⓓ action. [PRO] As above, but this action
 * is at +1 stealth."  docs/carrion-coffin-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const coffin = (m: MinionState) => m.attached.some((e) => e.card.name === "Carrion Coffin");

function arrange(level: "basic" | "superior") {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = true;
  turn.edgeDone = true;
  turn.unlockAbilitiesDone = true;
  Object.assign(find(state, "V1"), { disciplines: { pro: level }, locked: false, blood: 4 });
  state.seats[0]!.hand = [{ id: "cc", name: "Carrion Coffin" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const playId = (engine: VtesEngine, level: string) =>
  engine.decision()!.options.map((o) => o.id).find((i) => i.startsWith(`play:Carrion Coffin:${level}:V1`));
function settle(a: ReturnType<typeof arrange>, until: () => boolean) {
  for (let i = 0; i < 80 && !until(); i++) {
    const dp = a.engine.decision()!;
    a.engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!).id);
  }
}
function attached(level: "basic" | "superior") {
  const a = arrange(level);
  a.engine.choose(playId(a.engine, level)!);
  settle(a, () => coffin(find(a.state, "V1")));
  return a;
}
/** Jump to the discard phase of `seat`'s turn and end it. */
function endTurnOf(a: ReturnType<typeof arrange>, seatIndex: number) {
  const turn = a.state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.seat = a.state.seats[seatIndex]!.id;
  turn.phase = "discard";
  a.engine.choose("pass");
}
const unlockOpt = (a: ReturnType<typeof arrange>) =>
  a.engine.decision()!.options.find((o) => o.id.startsWith("choice:Carrion Coffin:") && o.id.endsWith(":unlock"));

describe("Carrion Coffin", () => {
  it("printed: [pro] basic is offered with [pro]; the [PRO] mode only with [PRO]", () => {
    const basic = arrange("basic");
    expect(playId(basic.engine, "basic")).toBeDefined();
    expect(playId(basic.engine, "superior")).toBeUndefined();
    const sup = arrange("superior");
    expect(playId(sup.engine, "superior")).toBeDefined();
  });

  it("printed: it is put on the ACTING vampire when the action succeeds", () => {
    const a = attached("basic");
    expect(coffin(find(a.state, "V1"))).toBe(true);
    for (const id of ["V2", "W", "M", "N"]) {
      const m = a.state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
      if (m) expect(coffin(m)).toBe(false);
    }
  });

  it("[pro] gives NO stealth; [PRO] is at +1 stealth", () => {
    const stealthOf = (level: "basic" | "superior") => {
      const a = arrange(level);
      a.engine.choose(playId(a.engine, level)!);
      settle(a, () => a.state.frames.some((f) => f.kind === "action"));
      const af = a.state.frames.find((f) => f.kind === "action");
      if (!af || af.kind !== "action") throw new Error("no action frame");
      return currentStealth(a.state, af.actionId);
    };
    expect(stealthOf("superior")).toBe(stealthOf("basic") + 1);
  });

  it("printed: at the end of the holder's own turn its controller may burn 1 blood to unlock the bearer", () => {
    const a = attached("basic");
    Object.assign(find(a.state, "V1"), { locked: true, blood: 3 });
    endTurnOf(a, 0);
    const opt = unlockOpt(a);
    expect(opt).toBeDefined();
    a.engine.choose(opt!.id);
    expect(find(a.state, "V1").locked).toBe(false);
    expect(find(a.state, "V1").blood).toBe(2);
  });

  it("printed: ANY Methuselah's turn — also offered at the end of another seat's turn", () => {
    const a = attached("basic");
    Object.assign(find(a.state, "V1"), { locked: true, blood: 3 });
    endTurnOf(a, 1);
    const dp = a.engine.decision()!;
    expect(dp.seat).toBe(a.state.seats[0]!.id);
    expect(unlockOpt(a)).toBeDefined();
    a.engine.choose(unlockOpt(a)!.id);
    expect(find(a.state, "V1").locked).toBe(false);
    expect(find(a.state, "V1").blood).toBe(2);
  });

  it("printed: it is a MAY — declining leaves the bearer locked with its blood", () => {
    const a = attached("basic");
    Object.assign(find(a.state, "V1"), { locked: true, blood: 3 });
    endTurnOf(a, 0);
    const dp = a.engine.decision()!;
    const decline = dp.options.find((o) => !o.id.endsWith(":unlock"))!;
    a.engine.choose(decline.id);
    expect(find(a.state, "V1").locked).toBe(true);
    expect(find(a.state, "V1").blood).toBe(3);
    expect(unlockOpt(a)).toBeUndefined();
  });

  it("negative space: not offered when the bearer is unlocked, has no blood, or is in torpor", () => {
    const cases: Array<[string, Partial<MinionState>]> = [
      ["unlocked", { locked: false, blood: 3 }],
      ["no blood", { locked: true, blood: 0 }],
      ["torpor", { locked: true, blood: 3, inTorpor: true } as Partial<MinionState>],
    ];
    for (const [label, patch] of cases) {
      const a = attached("basic");
      Object.assign(find(a.state, "V1"), patch);
      endTurnOf(a, 0);
      expect(unlockOpt(a), label).toBeUndefined();
    }
  });

  it("negative space: without the card in play nothing is offered (control for the offers above)", () => {
    const a = arrange("basic");
    Object.assign(find(a.state, "V1"), { locked: true, blood: 3 });
    endTurnOf(a, 0);
    expect(unlockOpt(a)).toBeUndefined();
  });

  it("printed: any vampire can burn this card as a Ⓓ action — own and other Methuselahs' alike", () => {
    const a = attached("basic");
    a.state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    const ids = a.engine.decision()!.options.map((o) => o.id);
    expect(ids).toContain("act:Carrion Coffin:cc:burn:V2");
    expect(coffin(find(a.state, "V1"))).toBe(true);
    a.engine.choose("act:Carrion Coffin:cc:burn:V2");
    settle(a, () => !coffin(find(a.state, "V1")));
    expect(coffin(find(a.state, "V1"))).toBe(false);
  });
});
