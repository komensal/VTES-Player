/**
 * Reading and checking model files from disk (Node side).
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseValueModel } from "../../src/ai/value/load.ts";
import { ModelRefused, type ValueModel } from "../../src/ai/value/model.ts";
import { REPO_ROOT } from "./tables.ts";

export const MODELS_DIR = path.join(REPO_ROOT, "models", "value");
export const CHAMPION_FILE = path.join(MODELS_DIR, "champion.json");

/** The model in `file`, or throws `ModelRefused` (a file that is not there is refused too). */
export function loadModelFile(file: string): ValueModel {
  const abs = path.isAbsolute(file) ? file : path.join(REPO_ROOT, file);
  if (!existsSync(abs)) throw new ModelRefused(`the model file ${abs} does not exist`);
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(abs, "utf-8"));
  } catch (e) {
    throw new ModelRefused(`the model file ${abs} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  return parseValueModel(json);
}

/** The champion, or null with the reason it cannot be used. */
export function tryChampion(): { model: ValueModel } | { reason: string } {
  try {
    return { model: loadModelFile(CHAMPION_FILE) };
  } catch (e) {
    return { reason: e instanceof ModelRefused ? e.reason : String(e) };
  }
}
