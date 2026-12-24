import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

describe("Esteem (100664) — successful action gate", () => {
  const rush = (blockIt: boolean): { offered: boolean; log: string[] } => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "es", name: "Esteem" }, { id: "br", name: "Bum's Rush" });
    state.edge = "Bob";
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") tf.phase = "minion";
    const engine = new VtesEngine(state, testRegistry);
    const log: string[] = [];
    for (let i = 0; i < 12 && !ids(engine).some((o) => o.startsWith("play:Bum's Rush")); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    const play = ids(engine).find((o) => o.startsWith("play:Bum's Rush") && o.includes(":W:"))!;
    runTrace(engine, [["Alice", play]]);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      log.push(`${dp.seat}: ${dp.options.map((o) => o.id).join(" | ")}`);
      if (dp.options.some((o) => o.id.startsWith("play:Esteem"))) return { offered: true, log };
      const block = blockIt ? dp.options.find((o) => o.id.startsWith("block:")) : undefined;
      const pick = block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return { offered: false, log };
  };
  it("is offered after a successful action (positive control) and NOT after a blocked, failed one", () => {
    expect(rush(false).offered).toBe(true);
    const blocked = rush(true);
    expect(blocked.log.some((l) => l.includes("block:W")), "Bob was never offered the block").toBe(true);
    expect(blocked.offered).toBe(false);
  });
});

function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name]!;
  return {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) }, tags: [...(h.permanentTags ?? [])], controller,
  };
}

describe("Eternal Vigilance (100666) — G00124 ANK 20181122-2 / LSJ 20010714-2 / ANK 20180623: only where a block attempt can start", () => {
  const EV = "ability:Eternal Vigilance:ev:payunlock:W";
  const setup = (): { state: GameState; engine: VtesEngine } => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blood: 3 });
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    Object.assign(w, { blood: 3, locked: true, sect: "sabbat" });
    w.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    return { state, engine };
  };
  it("positive control: offered to the locked prey-side bearer in state A", () => {
    expect(ids(setup().engine)).toContain(EV);
  });
  it("not offered once the seat has declined to block (p. 25: final) — at ANY later decision", () => {
    const { engine } = setup();
    const w = (): boolean => ids(engine).includes(EV);
    expect(w()).toBe(true);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    runTrace(engine, [["Bob", "pass"]]);
    for (let i = 0; i < 40; i++) {
      const d = engine.decision();
      if (!d) break;
      expect(d.options.map((o) => o.id), `offered to ${d.seat} after declining`).not.toContain(EV);
      runTrace(engine, [[d.seat, (d.options.find((o) => o.id === "pass") ?? d.options[0]!).id]]);
    }
  });
  it("not offered to a bearer already unlocked (nothing to unlock; the open blocker is unlocked)", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { blood: 3 });
    const w = state.seats[1]!.minions.find((x) => x.id === "W")!;
    Object.assign(w, { blood: 3, locked: false, sect: "sabbat" });
    w.attached.push(inPlay("ev", "Eternal Vigilance", "Bob"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    expect(ids(engine)).not.toContain(EV);
  });
});

// Eluding the Arms of Morpheus (100628), G00124 ANK 20181122-2: not applicable —
// "already attempting to block" is state B, where the blocker is UNLOCKED (a blocker
// locks only on success, p. 27); Eluding needs a LOCKED vampire, so it can never be
// the open blocker. Eternal Vigilance's unlocked/declined cases are pinned above.
