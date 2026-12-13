/**
 * A trained bot profile as a FILE (docs/ai-blunder-detection-design.md §6).
 *
 * The AI Training Lab keeps its two products — the tuned heuristic weights and
 * the neural model — in the browser's local storage, where a command line run
 * cannot see them. "Download profile JSON" writes one of them out as plain
 * JSON, and `npm run bots:report -- --trained <file>` / `--neural <file>`
 * reads it back, so a bot trained in the browser can be measured in Node.
 *
 * The file is the same object the Lab stores: nothing is wrapped, so a file
 * is also valid input for anything that reads the saved settings.
 */

import type { BotProfiles } from "../ai/bot-kinds.ts";
import { cleanTrainedMlModel, cleanTrainedWeights, loadSettings } from "./settings.ts";

export type ProfileFileKind = "trained" | "neural";

/** The text of the profile file, or null when nothing is saved. */
export function profileFileText(kind: ProfileFileKind, settings = loadSettings()): string | null {
  const value = kind === "trained" ? settings.trainedBotWeights : settings.trainedMlModel;
  return value ? JSON.stringify(value) : null;
}

/** The file name offered for a download. */
export function profileFileName(kind: ProfileFileKind, now = new Date()): string {
  return `vtes-${kind}-profile-${now.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
}

/**
 * Read a profile file back. The values pass the same cleaning a saved profile
 * does (clamped, with the safety signs enforced), because a file is data this
 * app did not write.
 */
export function parseProfileFile(text: string, kind: ProfileFileKind): BotProfiles {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("that file is not JSON");
  }
  if (kind === "trained") {
    const weights = cleanTrainedWeights(parsed);
    if (!weights) throw new Error("that file holds no trained heuristic weights");
    return { trained: weights };
  }
  const model = cleanTrainedMlModel(parsed);
  if (!model) throw new Error("that file is not a VTES neural model");
  return { neural: model };
}

/** Offer the saved profile as a .json download. Returns false when none is saved. */
export function downloadProfile(kind: ProfileFileKind): boolean {
  const text = profileFileText(kind);
  if (text === null) return false;
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = profileFileName(kind);
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
