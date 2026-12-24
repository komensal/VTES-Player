/**
 * Wave 464 — Esteem (3.664) failed-action gate; Excommunication (3.672)
 * G00158 / Sabbat requirement; Exclusion Principle (3.671) break-check.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];

describe("Esteem (100664) — only at the end of a SUCCESSFUL action", () => {
  const run = (bobBlocks: boolean): { esteem: boolean; log: string[] } => {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "es", name: "Esteem" }, { id: "br", name: "Bum's Rush" });
    state.edge = "Bob";
    const tf = state.frames.find((f) => f.kind === "turn")!;
    if (tf.kind === "turn") tf.phase = "minion";
    const engine = new VtesEngine(state, testRegistry);
    const log: string[] = [];
    for (let i = 0; i < 12 && !ids(engine).some((x) => x.startsWith("play:Bum's Rush")); i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    const rush = ids(engine).find((x) => x.startsWith("play:Bum's Rush") && x.includes(":W:"))!;
    expect(rush).toBeDefined();
    runTrace(engine, [["Alice", rush]]);
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      log.push(`${dp.seat}:${dp.options.map((o) => o.id).join(",")}`);
      if (dp.options.some((o) => o.id.startsWith("play:Esteem"))) return { esteem: true, log };
      const block = dp.options.find((o) => o.id.startsWith("block:"));
      const pick = bobBlocks && block ? block : (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!);
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return { esteem: false, log };
  };

  it("positive control: unblocked (successful) action offers Esteem", () => {
    expect(run(false).esteem).toBe(true);
  });

  it("negative: a blocked (failed) action does not", () => {
    const r = run(true);
    expect(r.log.some((l) => l.includes("block:")), "block never offered").toBe(true);
    expect(r.esteem).toBe(false);
  });
});

describe("Excommunication (100672) — Sabbat, a ready archbishop", () => {
  const playable = (prepare: (s: GameState) => void): boolean => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { sect: "sabbat" });
    Object.assign(state.seats[1]!.minions[0]!, { title: "archbishop", sect: "sabbat" });
    prepare(state);
    state.seats[0]!.hand.push({ id: "pa", name: "Excommunication" });
    const engine = new VtesEngine(state, testRegistry);
    return ids(engine).some((i) => i.startsWith("play:Excommunication"));
  };

  it("LSJ 20100129 / ANK 20191228 (G00158): cannot be played when no ready archbishop exists", () => {
    expect(playable(() => {})).toBe(true); // positive control
    expect(playable((s) => { s.seats[1]!.minions[0]!.title = "prince"; })).toBe(false);
  });

  it("G00158: an archbishop in torpor is not a legal choice (locked is still ready)", () => {
    expect(playable((s) => { s.seats[1]!.minions[0]!.locked = true; })).toBe(true);
    expect(playable((s) => { s.seats[1]!.minions[0]!.inTorpor = true; })).toBe(false);
  });

  it("requires a Sabbat vampire", () => {
    expect(playable((s) => { s.seats[0]!.minions[0]!.sect = "camarilla" as never; })).toBe(false);
  });
});
