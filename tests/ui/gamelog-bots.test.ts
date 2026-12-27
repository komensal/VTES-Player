/**
 * One game per log, with its bot kinds in the header
 * (docs/ai-blunder-detection-design.md §6, task 2.7 of boty-2-liga), and the
 * reader that takes such a file back (src/ui/gamelog-parse.ts).
 */

import { describe, expect, it } from "vitest";
import playtestDecks from "../../config/playtest-decks.json";
import type { DeckDef, GameSetup } from "../../src/ui/decks.ts";
import { GameLog, MemorySink } from "../../src/ui/gamelog.ts";
import { parseGameLog } from "../../src/ui/gamelog-parse.ts";
import { replay, toSave } from "../../src/ui/history.ts";
import { LocalTransport } from "../../src/ui/transport.ts";
import { botAgentFor } from "../../src/ui/botagent.ts";

const config = playtestDecks as unknown as { seed: number; decks: DeckDef[] };
const setupA: GameSetup = { decks: config.decks, seed: config.seed, maxTurns: 40 };
const setupB: GameSetup = { decks: config.decks, seed: config.seed + 1, maxTurns: 40 };

/** A transport the way the shell builds one: the first write is held back
 *  until the bots are seated, and a different game gets a log of its own. */
function table(setup = setupA): { t: LocalTransport; sinks: MemorySink[] } {
  const sinks: MemorySink[] = [];
  const open = (s: GameSetup): GameLog => {
    const sink = new MemorySink(`game-${sinks.length}.log`);
    sinks.push(sink);
    return new GameLog(sink, s);
  };
  const t = new LocalTransport({ setup, log: open(setup), deferLog: true, newLog: open });
  return { t, sinks };
}

const settle = () => new Promise<void>((r) => setTimeout(r, 0));

async function play(t: LocalTransport, steps: number, pickIndex = 0): Promise<void> {
  for (let i = 0; i < steps; i++) {
    const dp = t.decision();
    if (!dp) return;
    await t.choose(dp.options[Math.min(pickIndex, dp.options.length - 1)]!.id);
  }
}

describe("the header names who plays each seat", () => {
  it("writes the bot kinds once the bots are seated, and `human` for the rest", async () => {
    const { t, sinks } = table();
    t.setAgent("Bob", botAgentFor("Bob", { playstyle: "bruiser" }));
    t.setAgent("Carol", botAgentFor("Carol", { playstyle: "turtle" }));
    await settle();
    await play(t, 3);
    const text = sinks[0]!.text;
    expect(text).toContain("bots      Alice=human, Bob=bruiser, Carol=turtle");
    // Written once, before the setup, and the reader finds it.
    expect(text.match(/^bots {6}/gm)).toHaveLength(1);
    expect(text.indexOf("bots      ")).toBeLessThan(text.indexOf("SETUP "));
    expect(parseGameLog(text).bots).toEqual({ Alice: "human", Bob: "bruiser", Carol: "turtle" });
  });

  it("does not write the header before the bots can be seated", async () => {
    const { sinks } = table();
    // Constructing the table has written nothing: seating happens next.
    expect(sinks[0]!.text).toBe("");
  });

  it("reads a log that has no bots line (an older log) as unknown kinds, not as an error", () => {
    // A log written by a GameLog nobody handed the bots to, as before.
    const sink = new MemorySink("old.log");
    const log = new GameLog(sink, setupA);
    log.observe(replay(setupA, []).state);
    expect(sink.text).not.toContain("bots      ");
    const parsed = parseGameLog(sink.text);
    expect(parsed.bots).toBeNull();
    expect(parsed.setup).toEqual(setupA);
    expect(parsed.warnings).toEqual([]);
  });
});

describe("a log is one game", () => {
  it("gives a different game, loaded at the same table, a log of its own", async () => {
    const { t, sinks } = table();
    await settle();
    await play(t, 6);
    await t.history!.load(toSave(setupB, []));
    await play(t, 5);

    expect(sinks).toHaveLength(2);
    const [a, b] = [parseGameLog(sinks[0]!.text), parseGameLog(sinks[1]!.text)];
    expect(a.setup.seed).toBe(setupA.seed);
    expect(b.setup.seed).toBe(setupB.seed);
    // A's file ends with a note and holds only A's decisions…
    expect(sinks[0]!.text).toContain("a different game was loaded");
    expect(a.commands).toHaveLength(6);
    // …and B's holds only B's, numbered from its own first decision.
    expect(b.commands).toHaveLength(5);
    expect(b.commands[0]!.seq).toBe(0);
    expect(b.warnings).toEqual([]);
  });

  it("keeps the same log when the loaded game is the same game", async () => {
    const { t, sinks } = table();
    await settle();
    await play(t, 6);
    const save = t.history!.snapshot();
    await t.history!.load(save);
    await play(t, 2);
    expect(sinks).toHaveLength(1);
  });

  it("goes on writing after an undo that reaches back past the end of a finished game", async () => {
    const { t, sinks } = table();
    await settle();
    let seed = 5;
    for (let i = 0; i < 20000 && t.decision(); i++) {
      const dp = t.decision()!;
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      await t.choose(dp.options[seed % dp.options.length]!.id);
    }
    expect(t.decision()).toBeNull();
    expect(sinks[0]!.text).toContain("GAME OVER");
    expect(parseGameLog(sinks[0]!.text).finished).toBe(true);

    // Far enough back that three more decisions cannot end the game again.
    await t.history!.undo(40);
    expect(t.decision()).not.toBeNull();
    const after = sinks[0]!.text.length;
    await play(t, 3);
    const text = sinks[0]!.text;
    expect(text).toContain("rewound to decision");
    expect(text.length).toBeGreaterThan(after);
    // The game is not over any more, and the log says so.
    const parsed = parseGameLog(text);
    expect(parsed.finished).toBe(false);
    expect(parsed.commands).toHaveLength(t.view().commandLog.length);
  });

  it("reads a new branch after a rewind as the game that is really being played", async () => {
    const { t, sinks } = table();
    await settle();
    await play(t, 20);
    await t.history!.undo(5);
    // Take a different road from the same position.
    await play(t, 6, 1);
    const parsed = parseGameLog(sinks[0]!.text);
    expect(parsed.rewinds).toEqual([15]);
    const real = t.view().commandLog;
    expect(parsed.commands.map((c) => [c.seat, c.option])).toEqual(real.map((c) => [c.seat, c.option]));
    expect(parsed.warnings).toEqual([]);
  });
});
