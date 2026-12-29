/**
 * Card traits v2 blocks (docs/value-encoding-v2-design.md §1): what a card DOES in our engine, read from its
 * CardSpec, and the offline text embedding (`scripts/value/card_text_embed.py`). Training-only: the runner
 * appends these to the v1 traits in `card-traits.json`, the trainer folds them into the embedding, and the
 * model file and inference are unchanged.
 */

import { existsSync, readFileSync } from "node:fs";
import registry from "../../src/cards/registry.json";
import { cardSpecs } from "../../src/cards/effects/cards.ts";
import type { TraitBlock } from "../../src/ai/value/card-traits.ts";

/** Effect kinds that get their own column; the rest share `eng:other`. Most common first, fixed at 80. */
export const ENGINE_KINDS = 80;

function registryCards(): Array<{ id: number; name: string; kind: string }> {
  return Object.values((registry as unknown as { entries: Record<string, { card: { id: number; name: string; kind: string } }> }).entries).map((e) => e.card);
}

/** Per card: presence of each common effect kind at basic and at superior, an `other` count, and a bespoke flag. */
export function engineTraitBlock(): TraitBlock {
  const count = new Map<string, number>();
  for (const s of cardSpecs) for (const m of s.modes) for (const e of m.effects as Array<{ kind: string }>) count.set(e.kind, (count.get(e.kind) ?? 0) + 1);
  const kinds = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, ENGINE_KINDS).map(([k]) => k);
  const col = new Map(kinds.map((k, i) => [k, i]));
  const features = [
    ...kinds.map((k) => `eng:${k}`),
    ...kinds.map((k) => `eng+:${k}`),
    "eng:other", "eng:modes", "eng:bespoke",
  ];
  const byName = new Map(cardSpecs.map((s) => [s.name, s]));
  const byId = new Map<number, number[]>();
  for (const c of registryCards()) {
    const v = new Array<number>(features.length).fill(0);
    const spec = byName.get(c.name);
    if (!spec) {
      if (c.kind === "library") v[features.length - 1] = 1; // a bespoke handler: the text block still describes it
      byId.set(c.id, v);
      continue;
    }
    let other = 0;
    for (const m of spec.modes) {
      const sup = m.level === "superior";
      for (const e of m.effects as Array<{ kind: string }>) {
        const i = col.get(e.kind);
        if (i === undefined) other++;
        else v[(sup ? kinds.length : 0) + i] = 1;
      }
    }
    v[2 * kinds.length] = Math.min(other, 4) / 4;
    v[2 * kinds.length + 1] = Math.min(spec.modes.length, 4) / 4;
    byId.set(c.id, v);
  }
  return { prefix: "eng", features, byId };
}

/** The offline text embedding, or null when the file is not there (recorded by the caller, never silent). */
export function textTraitBlock(file: string): TraitBlock | null {
  if (!existsSync(file)) return null;
  const data = JSON.parse(readFileSync(file, "utf-8")) as { dims: number; vectors: Record<string, number[]> };
  const byId = new Map<number, number[]>();
  for (const c of registryCards()) {
    const v = data.vectors[c.name];
    if (v && v.length === data.dims) byId.set(c.id, v);
  }
  return { prefix: "txt", features: Array.from({ length: data.dims }, (_, i) => `txt:${i}`), byId };
}
