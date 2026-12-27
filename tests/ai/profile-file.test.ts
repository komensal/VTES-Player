/**
 * "Download profile JSON" and the command line that reads it back
 * (src/ui/profile-file.ts, task 2.6 of boty-2-liga).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// First: the heuristic's import cycle (see observe.test.ts).
import "../../src/ui/history.ts";
import { runBlunderReport } from "../../src/ai/blunder-report.ts";
import { kindProblem, makeBotKind } from "../../src/ai/bot-kinds.ts";
import { createInitialMlModel } from "../../src/ai/ml-agent.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { buildGame, type DeckDef } from "../../src/ui/decks.ts";
import { parseProfileFile, profileFileName, profileFileText } from "../../src/ui/profile-file.ts";
import type { UiSettings as Settings } from "../../src/ui/settings.ts";

const saved = {
  trainedBotWeights: { bleedPrey: 4.5, hunt: -2 },
  trainedMlModel: createInitialMlModel(9),
} as unknown as Settings;

describe("the profile file", () => {
  it("is exactly the object the Lab stores, as JSON", () => {
    expect(JSON.parse(profileFileText("trained", saved)!)).toEqual({ bleedPrey: 4.5, hunt: -2 });
    expect(JSON.parse(profileFileText("neural", saved)!)).toEqual(saved.trainedMlModel);
  });

  it("is nothing when nothing is saved, so the button has nothing to download", () => {
    const empty = { trainedBotWeights: null, trainedMlModel: null } as unknown as Settings;
    expect(profileFileText("trained", empty)).toBeNull();
    expect(profileFileText("neural", empty)).toBeNull();
  });

  it("is named for what it holds and when", () => {
    const name = profileFileName("neural", new Date("2026-12-13T12:30:45Z"));
    expect(name).toBe("vtes-neural-profile-2026-12-13-12-30-45.json");
    expect(profileFileName("trained")).toMatch(/^vtes-trained-profile-.*\.json$/);
  });

  it("reads back what it wrote, for both kinds", () => {
    expect(parseProfileFile(profileFileText("trained", saved)!, "trained")).toEqual({
      trained: { bleedPrey: 4.5, hunt: -2 },
    });
    const neural = parseProfileFile(profileFileText("neural", saved)!, "neural").neural!;
    expect(neural.format).toBe("vtes-mlp-v1");
    expect(neural.w1).toHaveLength(96 * 256);
  });

  it("cleans a file as it cleans a saved profile: clamped, and the safety signs enforced", () => {
    const { trained } = parseProfileFile(JSON.stringify({ bleedPrey: 9999, voteBurnMyMinion: 5, nonsense: 1 }), "trained");
    expect(trained!.bleedPrey).toBe(100);
    expect(trained!.voteBurnMyMinion!).toBeLessThan(0);
    expect(Object.keys(trained!)).not.toContain("nonsense");
  });

  it("refuses what is not a profile, in words", () => {
    expect(() => parseProfileFile("not json", "trained")).toThrow("not JSON");
    expect(() => parseProfileFile("[1,2]", "trained")).toThrow("no trained heuristic weights");
    expect(() => parseProfileFile("{}", "trained")).toThrow("no trained heuristic weights");
    expect(() => parseProfileFile(JSON.stringify({ format: "other" }), "neural")).toThrow("not a VTES neural model");
    // A weights file is not a model, and the other way round.
    expect(() => parseProfileFile(profileFileText("trained", saved)!, "neural")).toThrow();
  });
});

describe("a downloaded profile in a measuring run", () => {
  const cfg = JSON.parse(
    readFileSync(join(process.cwd(), "config", "playtest-decks.json"), "utf-8"),
  ) as { decks: DeckDef[] };

  it("is what the kinds `trained` and `neural` need, and nothing else supplies them", () => {
    expect(kindProblem("trained")).toContain("--trained");
    expect(kindProblem("neural")).toContain("--neural");
    const profiles = {
      ...parseProfileFile(profileFileText("trained", saved)!, "trained"),
      ...parseProfileFile(profileFileText("neural", saved)!, "neural"),
    };
    expect(kindProblem("trained", profiles)).toBeNull();
    expect(kindProblem("neural", profiles)).toBeNull();
    expect(makeBotKind("trained", 1, profiles)).toBeDefined();
    expect(makeBotKind("neural", 1, profiles)).toBeDefined();
  });

  it("plays a table of the loaded bots and reports them under their own names", async () => {
    const profiles = {
      ...parseProfileFile(profileFileText("trained", saved)!, "trained"),
      ...parseProfileFile(profileFileText("neural", saved)!, "neural"),
    };
    const result = await runBlunderReport({
      games: 2,
      seed: 3,
      seats: cfg.decks.map((d) => d.seat),
      kinds: ["balanced", "trained", "neural"],
      decksFor: () => cfg.decks,
      decksLabel: "playtest",
      registry: buildHandlerRegistry(),
      buildState: buildGame,
      maxTurns: 6,
      profiles,
    });
    expect(result.errors).toEqual([]);
    expect(result.rows.map((r) => r.kind)).toEqual(["balanced", "trained", "neural"]);
    for (const row of result.rows) expect(row.seatGames).toBeGreaterThan(0);
  });
});
