/**
 * The sample collector and the table bots (openspec siec-wartosci, tasks 2.1 and
 * 2.2; docs/value-network-design.md §3).
 *
 * A collector that returns nothing, or the wrong thing, would still "work", so
 * every count here is pinned and every label is read back off the final state.
 */

import { describe, expect, it } from "vitest";
import type { Agent, PlayerView } from "../../../src/engine/agent.ts";
import type { DecisionPoint, LegalOption } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import { redactFor, viewFor } from "../../../src/engine/agent.ts";
import { guardedOptions } from "../../../src/ai/safety.ts";
import { ENTITY_WIDTH, SCALARS, encodingLayout } from "../../../src/ai/value/encode.ts";
import { registryVocabulary } from "../../../src/ai/value/registry-vocab.ts";
import { Rng } from "../../../src/ai/value/rng.ts";
import { SampleCollector, isQuiet, playValueGame } from "../../../src/ai/value/selfplay-game.ts";
import { ExploringAgent, RandomIntentTactician, makeBot } from "../../../src/ai/value/table-agents.ts";
import { agentsFor, registry, table } from "./helpers.ts";
import path from "node:path";
import { sampleLine } from "../../../scripts/value/shard.ts";
import { loadModelFile } from "../../../scripts/value/model-file.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";

const vocab = registryVocabulary();

function play(seed: number, maxTurns: number) {
  return playValueGame({ index: 7, seed, state: table(seed, { maxTurns }), agents: agentsFor(seed), registry, vocab });
}

describe("the sample collector (task 2.1)", () => {
  const finished = play(7, 120);
  const capped = play(7, 8);

  it("keeps exactly 25 turn boundaries and 10 quiet moments of a full game", () => {
    expect(finished.error).toBeUndefined();
    expect(finished.samples).toHaveLength(35);
    expect(finished.samples.filter((s) => s.kind === "turn")).toHaveLength(25);
    expect(finished.samples.filter((s) => s.kind === "quiet")).toHaveLength(10);
  });

  it("labels each sample with the seat's final VP and whether it ended ousted", () => {
    // Re-play the same game to read its final state: the samples must agree with it.
    const engine = new VtesEngine(table(7, { maxTurns: 120 }), registry);
    const agents = agentsFor(7);
    for (let dp = engine.decision(); dp; dp = engine.decision()) {
      engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
    }
    const final = engine.state;
    expect(finished.samples.length).toBeGreaterThan(0);
    for (const s of finished.samples) {
      const seat = final.seats.find((x) => x.id === s.seat)!;
      expect(s.vp).toBe(seat.victoryPoints);
      expect(s.ousted).toBe(seat.ousted);
      expect(s.game).toBe(7);
    }
    // The labels are not all the same: the check above would pass for constants.
    expect(new Set(finished.samples.map((s) => `${s.vp}/${s.ousted}`)).size).toBeGreaterThan(1);
    expect(finished.samples.some((s) => s.ousted)).toBe(true);
    expect(finished.samples.some((s) => !s.ousted)).toBe(true);
  });

  it("marks a finished game finished and a game cut at the turn cap unfinished", () => {
    expect(finished.winner).not.toBeNull();
    expect(finished.unfinished).toBe(false);
    expect(finished.samples.every((s) => !s.unfinished)).toBe(true);
    expect(capped.winner).toBeNull();
    expect(capped.unfinished).toBe(true);
    expect(capped.samples).toHaveLength(35);
    expect(capped.samples.every((s) => s.unfinished)).toBe(true);
  });

  it("spreads the turn boundaries over the whole game, every seat and the encoding shape", () => {
    const turns = finished.samples.filter((s) => s.kind === "turn").map((s) => s.turn);
    expect(Math.min(...turns)).toBeLessThanOrEqual(8);
    expect(Math.max(...turns)).toBeGreaterThanOrEqual(finished.turns * 0.6);
    expect(new Set(finished.samples.map((s) => s.seat)).size).toBeGreaterThanOrEqual(4);
    for (const s of finished.samples) {
      expect(s.enc.scalars).toHaveLength(SCALARS);
      expect(s.enc.entities.length % ENTITY_WIDTH).toBe(0);
    }
  });

  it("is the same twice, and different for another seed", () => {
    const again = play(7, 120);
    expect(JSON.stringify(again.samples)).toBe(JSON.stringify(finished.samples));
    expect(JSON.stringify(play(8, 120).samples)).not.toBe(JSON.stringify(finished.samples));
  });

  it("offers a candidate per standing seat at each new turn, and a quiet moment only when nothing is open", () => {
    const c = new SampleCollector(vocab, 1, { turnKeep: 3, quietKeep: 2 });
    const engine = new VtesEngine(table(2), registry);
    const agents = agentsFor(2);
    let quiet = 0;
    for (let n = 0; n < 400; n++) {
      const dp = engine.decision();
      if (!dp) break;
      if (isQuiet(engine.state)) quiet++;
      c.observe(engine.state);
      engine.choose(agents[dp.seat]!.decide(dp, dp.options, viewFor(engine.state, dp.seat), redactFor(engine.state, dp.seat)));
    }
    const offered = c.offered;
    expect(offered.quiet).toBe(quiet);
    expect(quiet).toBeGreaterThan(10);
    // Several turns of five seats were offered, but only three kept: a reservoir.
    expect(offered.turn).toBeGreaterThanOrEqual(10);
    expect(c.finish(0, engine.state, false).filter((s) => s.kind === "turn")).toHaveLength(3);
    expect(c.finish(0, engine.state, false).filter((s) => s.kind === "quiet")).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Task 2.2: exploration and the mix
// ---------------------------------------------------------------------------

/** A decision where something is guarded and something else is not. */
function pinned(): { dp: DecisionPoint; options: LegalOption[]; view: PlayerView } {
  const options = [
    { id: "pass", kind: "pass", label: "Pass" },
    { id: "t1", kind: "transferToVampire", label: "Move 1 pool", minion: "A-u0" },
    { id: "t2", kind: "transferToVampire", label: "Move 1 pool", minion: "A-u1" },
  ] as unknown as LegalOption[];
  const view = { you: "A", seats: [{ id: "A", pool: 1, ousted: false, minions: [], permanents: [], ashHeap: [] }] } as unknown as PlayerView;
  return { dp: { seq: 1, seat: "A", window: "turn.influence", options } as unknown as DecisionPoint, options, view };
}

describe("exploration (task 2.2)", () => {
  it("never picks an option the safety layer forbids, when a safe one exists", () => {
    const { dp, options, view } = pinned();
    // The fixture really has guarded options: paying 1 from a pool of 1 is a self-oust.
    expect([...guardedOptions(dp, options, view).keys()].sort()).toEqual(["t1", "t2"]);
    const first: Agent = { decide: () => "t1" };
    const explorer = new ExploringAgent(first, 1, 99);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) seen.add(explorer.decide(dp, options, view));
    expect([...seen]).toEqual(["pass"]);
    expect(explorer.explored).toBe(300);
  });

  it("is able to fail: an exploration that ignores the safety layer does pick the guarded options", () => {
    const { options } = pinned();
    const rng = new Rng(99);
    const picks = new Set<string>();
    for (let i = 0; i < 300; i++) picks.add(rng.pick(options).id);
    expect(picks.has("t1")).toBe(true);
  });

  it("answers with the wrapped agent when every option is guarded, and when it is not exploring", () => {
    const { dp, options, view } = pinned();
    const allGuarded = options.filter((o) => o.kind !== "pass");
    const asked: string[] = [];
    const inner: Agent = { decide: (_dp, offered) => (asked.push(offered.map((o) => o.id).join()), "t2") };
    expect(new ExploringAgent(inner, 1, 5).decide(dp, allGuarded, view)).toBe("t2");
    expect(new ExploringAgent(inner, 0, 5).decide(dp, options, view)).toBe("t2");
    // The wrapped agent is asked every time, explored or not.
    expect(asked).toHaveLength(2);
  });

  it("holds over whole games played at an exploration rate of 1", () => {
    let both = 0;
    let decisions = 0;
    for (const seed of [3, 4]) {
      const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
      const inner = agentsFor(seed);
      const explorers = Object.fromEntries(Object.entries(inner).map(([k, a], i) => [k, new ExploringAgent(a, 1, seed * 10 + i)]));
      for (let n = 0; n < 6000; n++) {
        const dp = engine.decision();
        if (!dp) break;
        const view = viewFor(engine.state, dp.seat);
        const choice = explorers[dp.seat]!.decide(dp, dp.options, view, redactFor(engine.state, dp.seat));
        const guarded = guardedOptions(dp, dp.options, view);
        decisions++;
        if (guarded.size > 0 && guarded.size < dp.options.length) {
          both++;
          expect(guarded.has(choice), `${dp.seat} explored into a guarded option: ${choice}`).toBe(false);
        }
        engine.choose(choice);
      }
    }
    expect(decisions).toBeGreaterThan(300);
    // Without decisions that mix guarded and safe options the loop above proves nothing.
    expect(both).toBeGreaterThan(0);
  });
});

describe("the table bots", () => {
  it("builds every generation 0 kind behind the safety layer, and refuses a stranger", () => {
    for (const kind of ["balanced", "bruiser", "stalker", "turtle", "politician", "builder", "intent"]) {
      const bot = makeBot({ kind, seed: 1, exploration: 0.05 });
      expect(bot).toBeInstanceOf(ExploringAgent);
      expect((bot as ExploringAgent).inner.constructor.name).toBe("SafeAgent");
    }
    expect(() => makeBot({ kind: "nonsense", seed: 1 })).toThrow(/unknown/);
    expect(() => makeBot({ kind: "planner", seed: 1 })).toThrow(/planner/);
    expect(makeBot({ kind: "balanced", seed: 1 })).not.toBeInstanceOf(ExploringAgent);
  });

  it("draws a round intent at the start of each of its own turns", () => {
    const tactician = new RandomIntentTactician({ seed: 5 });
    const engine = new VtesEngine(table(5, { maxTurns: 30 }), registry);
    const others = agentsFor(5);
    for (let n = 0; n < 5000; n++) {
      const dp = engine.decision();
      if (!dp) break;
      const view = viewFor(engine.state, dp.seat);
      const masked: GameState = redactFor(engine.state, dp.seat);
      const agent: Agent = dp.seat === "A" ? tactician : others[dp.seat]!;
      engine.choose(agent.decide(dp, dp.options, view, masked));
    }
    // One draw per own turn: several turns, and not every draw the same.
    expect(tactician.drawn.length).toBeGreaterThanOrEqual(4);
    expect(new Set(tactician.drawn).size).toBeGreaterThan(1);
  });
});

describe("seat, observation order and the generator's estimate (siec-wartosci-v3, D3; task 3.4)", () => {
  it("every kept sample names its seat index and observation counter; no estimate without a generator", () => {
    const g = play(11, 30);
    expect(g.samples.length).toBeGreaterThan(0);
    for (const s of g.samples) {
      expect(s.seatIndex >= 0 && s.seatIndex < 5).toBe(true);
      expect(Number.isInteger(s.seq) && s.seq >= 0).toBe(true);
      expect(s.estimate).toBeUndefined();
    }
    // The counter follows the game: a later turn never has a smaller counter.
    const byTurn = [...g.samples].sort((a, b) => a.seq - b.seq);
    for (let i = 1; i < byTurn.length; i++) expect(byTurn[i]!.turn).toBeGreaterThanOrEqual(byTurn[i - 1]!.turn);
    const line = JSON.parse(sampleLine(g.samples[0]!)) as Record<string, unknown>;
    expect(line).toMatchObject({ p: g.samples[0]!.seatIndex, seq: g.samples[0]!.seq });
    expect("v" in line).toBe(false);
  });

  it("orders two quiet samples of one seat in one turn by when they were seen, not by file order", () => {
    const c = new SampleCollector(vocab, 5, { turnKeep: 0, quietKeep: 50 });
    const state = table(5, { maxTurns: 5 });
    // Two observations of the same quiet position: two candidates, the second seen later.
    c.observe(state);
    c.observe(state);
    const kept = c.finish(0, state, true).filter((s) => s.kind === "quiet");
    expect(kept.length).toBe(2);
    expect(new Set(kept.map((s) => s.seq)).size).toBe(2);
    expect(kept.map((s) => s.turn)).toEqual([kept[0]!.turn, kept[0]!.turn]);
  });

  it("the estimate is the generator's forward pass on the kept sample's own encoding, computed only for kept samples", () => {
    const model = loadModelFile(path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json"));
    let calls = 0;
    const g = playValueGame({
      index: 7, seed: 11, state: table(11, { maxTurns: 30 }), agents: agentsFor(11), registry, vocab: model.vocab,
      collector: { estimate: (enc) => (calls++, model.evaluateEncoded(enc).vp) },
    });
    expect(g.samples.length).toBeGreaterThan(0);
    expect(calls).toBe(g.samples.length);
    for (const s of g.samples) expect(s.estimate).toBeCloseTo(model.evaluateEncoded(s.enc).vp, 12);
    const line = JSON.parse(sampleLine(g.samples[0]!)) as { v: number; s: unknown; e: unknown };
    expect(line.v).toBe(g.samples[0]!.estimate!); // the full float, not rounded
    // The seat and the counter are not in the encoding the network reads.
    expect(line.s).toEqual(g.samples[0]!.enc.scalars);
    expect(line.e).toEqual(g.samples[0]!.enc.entities);
  });
});

describe("recording both encodings (docs/value-encoding-v2-design.md §2.1)", () => {
  const playBoth = (alsoV2: boolean) => playValueGame({
    index: 0, seed: 11, state: table(11, { maxTurns: 30 }), agents: agentsFor(11), registry, vocab,
    collector: alsoV2 ? { alsoV2: true } : {},
  });

  it("keeps the same samples and the same version-1 encoding, and adds version 2 beside it", () => {
    const one = playBoth(false);
    const both = playBoth(true);
    expect(both.samples.length).toBeGreaterThan(0);
    expect(JSON.stringify(both.samples.map((s) => s.enc))).toBe(JSON.stringify(one.samples.map((s) => s.enc)));
    for (const s of one.samples) expect(s.enc2).toBeUndefined(); // negative space: off by default
    const L2 = encodingLayout(2);
    for (const s of both.samples) {
      expect(s.enc.version).toBe(1);
      expect(s.enc2!.version).toBe(2);
      expect(s.enc2!.scalars).toHaveLength(L2.scalars);
      expect(s.enc2!.entities.length % L2.entityWidth).toBe(0);
    }
    const line = JSON.parse(sampleLine(both.samples[0]!)) as Record<string, unknown>;
    expect(line["s2"]).toEqual(both.samples[0]!.enc2!.scalars);
    expect(line["e2"]).toEqual(both.samples[0]!.enc2!.entities);
    expect("s2" in (JSON.parse(sampleLine(one.samples[0]!)) as object)).toBe(false);
  });
});
