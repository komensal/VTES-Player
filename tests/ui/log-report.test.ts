/**
 * The post-game blunder report on a played log
 * (src/ui/log-report.ts, task 2.8 of boty-2-liga):
 * `npm run bots:report -- --log <file>`.
 *
 * The fixture is generated here, by a real game with two bot seats and a
 * human seat that makes careless choices, so it can never go stale against
 * the engine the way a checked-in log would.
 */

import { describe, expect, it } from "vitest";
import playtestDecks from "../../config/playtest-decks.json";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { buildGame, type DeckDef, type GameSetup } from "../../src/ui/decks.ts";
import { botAgentFor } from "../../src/ui/botagent.ts";
import { GameLog, MemorySink } from "../../src/ui/gamelog.ts";
import { formatLogReport, reportOnLog } from "../../src/ui/log-report.ts";
import { LocalTransport } from "../../src/ui/transport.ts";

const config = playtestDecks as unknown as { seed: number; decks: DeckDef[] };
const setup: GameSetup = { decks: config.decks, seed: 11, maxTurns: 40 };
const registry = buildHandlerRegistry();
const options = { registry, buildState: buildGame };

const settle = () => new Promise<void>((r) => setTimeout(r, 0));

/** Alice (human) picks at random (a fixed sequence): she makes real mistakes. */
async function carelessGame(steps: number, rewindAt?: number): Promise<{ text: string; commands: number }> {
  let rng = 7;
  const sink = new MemorySink("fixture.log");
  const t = new LocalTransport({ setup, log: new GameLog(sink, setup), deferLog: true });
  t.setAgent("Bob", botAgentFor("Bob", { playstyle: "bruiser" }));
  t.setAgent("Carol", botAgentFor("Carol", { playstyle: "turtle" }));
  await settle();
  for (let i = 0; i < steps; i++) {
    if (rewindAt !== undefined && i === rewindAt) await t.history!.undo(2);
    const dp = t.decision();
    if (!dp) break;
    rng = (rng * 1103515245 + 12345) & 0x7fffffff;
    await t.choose(dp.options[rng % dp.options.length]!.id);
  }
  return { text: sink.text, commands: t.view().commandLog.length };
}

describe("the report on a played log", () => {
  it("replays every decision of the log and names the bot kinds from the header", async () => {
    const { text, commands } = await carelessGame(120);
    const report = reportOnLog(text, options);
    expect(report.decisions).toBe(commands);
    expect(report.bots).toEqual({ Alice: "human", Bob: "bruiser", Carol: "turtle" });
    expect(report.warnings).toEqual([]);
  });

  it("judges the bots and leaves the human seat out, unless asked", async () => {
    const { text } = await carelessGame(160);
    const bots = reportOnLog(text, options);
    expect(bots.judged).toEqual(["Bob", "Carol"]);
    expect(bots.excluded).toEqual(["Alice"]);
    expect(bots.hits.every((h) => h.hit.seat !== "Alice")).toBe(true);

    const all = reportOnLog(text, { ...options, includeHuman: true });
    expect(all.judged).toEqual(["Alice", "Bob", "Carol"]);
    // Negative space: the careless human really does make findings, so the
    // exclusion above is what removed them and not an absence of any.
    expect(all.hits.some((h) => h.hit.seat === "Alice")).toBe(true);
    expect(all.hits.length).toBeGreaterThan(bots.hits.length);
  });

  it("lists the hits in the order the game was played, with the table's sentences and the kind", async () => {
    const { text } = await carelessGame(160);
    const report = reportOnLog(text, { ...options, includeHuman: true });
    const at = report.hits.map((h) => h.hit.position.commandIndex);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const h of report.hits) {
      expect(h.narration.length).toBeGreaterThan(0);
      expect(h.botKind).toBe({ Alice: "human", Bob: "bruiser", Carol: "turtle" }[h.hit.seat]);
    }
    const printed = formatLogReport(report);
    expect(printed).toContain("post-game report");
    expect(printed).toContain("bruiser");
  });

  it("honours a rewind: the game judged is the one that was really played", async () => {
    const { text, commands } = await carelessGame(60, 30);
    expect(text).toContain("rewound to decision");
    const report = reportOnLog(text, options);
    expect(report.rewinds.length).toBe(1);
    expect(report.decisions).toBe(commands);
    expect(report.warnings).toEqual([]);
  });

  it("reads an older log with no bots line as unknown kinds, judging every seat and saying so", async () => {
    const { text } = await carelessGame(60);
    const old = text.replace(/^bots {6}.*\n/m, "");
    expect(old).not.toContain("bots      ");
    const report = reportOnLog(old, options);
    expect(report.bots).toBeNull();
    expect(report.judged).toEqual(["Alice", "Bob", "Carol"]);
    expect(formatLogReport(report)).toContain("no bots line");
  });

  it("says where a log stopped being replayable rather than reporting on half a game as a whole one", async () => {
    const { text } = await carelessGame(40);
    // Damage one decision: the engine will refuse the option.
    const broken = text.replace(/(#\s*20\s+\w+\n\s+> ).*/, "$1no-such-option");
    expect(broken).not.toBe(text);
    const report = reportOnLog(broken, options);
    // The 21st decision (#20) is the one the engine refused.
    expect(report.decisions).toBeLessThanOrEqual(21);
    expect(report.warnings.join(" ")).toContain("stopped early");
  });
});
