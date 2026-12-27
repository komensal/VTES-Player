/**
 * The mass blunder report (src/ai/blunder-report.ts, task 2.5 of boty-2-liga).
 * `npm run bots:report` is a thin shell around this.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle (see observe.test.ts).
import "../../src/ui/history.ts";
import type { Agent } from "../../src/engine/agent.ts";
import { formatReport, kindAt, runBlunderReport, type ReportConfig } from "../../src/ai/blunder-report.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { buildGame, type DeckDef } from "../../src/ui/decks.ts";

const registry = buildHandlerRegistry();
const cfg = JSON.parse(
  readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8"),
) as { decks: DeckDef[] };
const seats = cfg.decks.map((d) => d.seat);

const config = (over: Partial<ReportConfig> = {}): ReportConfig => ({
  games: 4,
  seed: 5,
  seats,
  kinds: ["balanced", "bruiser"],
  decksFor: () => cfg.decks,
  decksLabel: "playtest",
  registry,
  buildState: buildGame,
  maxTurns: 10,
  ...over,
});

describe("the rotation", () => {
  it("seats kinds round the table, one step further each game of a deal", () => {
    const kinds = ["a", "b", "c"];
    expect([0, 1, 2].map((r) => kindAt(kinds, 0, r))).toEqual(["a", "b", "c"]);
    expect([0, 1, 2].map((r) => kindAt(kinds, 1, r))).toEqual(["b", "c", "a"]);
    expect([0, 1, 2].map((r) => kindAt(kinds, 2, r))).toEqual(["c", "a", "b"]);
  });
});

describe("runBlunderReport", () => {
  it("is reproducible: the same seed gives the same text, byte for byte", async () => {
    const a = formatReport(await runBlunderReport(config()));
    const b = formatReport(await runBlunderReport(config()));
    expect(b).toBe(a);
    // Negative space: it reports something, and a different seed reports differently.
    expect(a).toContain("hits per 100 seat-games");
    const c = formatReport(await runBlunderReport(config({ seed: 6 })));
    expect(c).not.toBe(a);
  });

  it("counts two seats of one kind as two seat-games", async () => {
    // Three seats, two kinds: in a game one kind sits twice.
    const result = await runBlunderReport(config({ games: 2, kinds: ["balanced", "bruiser"] }));
    const total = result.rows.reduce((n, r) => n + r.seatGames, 0);
    expect(total).toBe(2 * seats.length);
    // Game 0 rotation 0: balanced, bruiser, balanced. Game 1: bruiser, balanced, bruiser.
    const by = Object.fromEntries(result.rows.map((r) => [r.kind, r.seatGames]));
    expect(by).toEqual({ balanced: 3, bruiser: 3 });
    const one = await runBlunderReport(config({ games: 1, kinds: ["balanced", "bruiser"] }));
    expect(Object.fromEntries(one.rows.map((r) => [r.kind, r.seatGames]))).toEqual({ balanced: 2, bruiser: 1 });
  });

  it("gives every kind every deal when the games are a multiple of the kinds", async () => {
    const seen: Array<[number, string]> = [];
    await runBlunderReport(
      config({
        games: 4,
        makeAgent: (kind, _s, seat) => {
          seen.push([seats.indexOf(seat), kind]);
          return { decide: (_dp, options) => options[0]!.id } as Agent;
        },
      }),
    );
    // 4 games x 3 seats agents were made, and each seat saw both kinds.
    expect(seen).toHaveLength(4 * seats.length);
    for (let i = 0; i < seats.length; i++) {
      expect(new Set(seen.filter(([s]) => s === i).map(([, k]) => k))).toEqual(new Set(["balanced", "bruiser"]));
    }
  });

  it("puts decisions made by a fallback in their own column, not in the rates", async () => {
    const result = await runBlunderReport(
      config({
        games: 2,
        kinds: ["balanced"],
        makeAgent: () => {
          const agent = {
            fallbacks: 0,
            decide: (dp: { options: Array<{ id: string }> }) => {
              if (dp.options.length > 1) agent.fallbacks++;
              return dp.options[0]!.id;
            },
          };
          return agent as unknown as Agent;
        },
      }),
    );
    const row = result.rows[0]!;
    expect(row.fallbackChoices).toBeGreaterThan(0);
    expect(row.choices).toBe(0);
    expect(formatReport(result)).toContain("fallback decisions");
  });

  it("reports a game that ended in an error with the seed that reproduces it", async () => {
    const result = await runBlunderReport(
      config({ games: 1, kinds: ["balanced"], makeAgent: () => ({ decide: () => "not-an-option" }) as Agent }),
    );
    expect(result.errors).toHaveLength(1);
    expect(formatReport(result)).toContain("seed 5");
  });
});
