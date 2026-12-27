/**
 * Loading a value model with the registry's card names (docs/value-network-design.md §4).
 * Kept apart from `model.ts` so that module has no registry in it.
 */

import { ValueModel } from "./model.ts";
import { registryCardList } from "./registry-vocab.ts";

/** A model from parsed JSON, its vocabulary named by the registry. Throws `ModelRefused` when the file is not this build's. */
export function parseValueModel(json: unknown): ValueModel {
  return ValueModel.parse(json, registryCardList());
}
