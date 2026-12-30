/**
 * v2 self-play deck sources (docs/value-encoding-v2-design.md §3). The private files (TWDA copy, owner
 * exports, logs) live in data/ and are not in the repository, so these tests build their own small fixtures.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { archetypeBoost, clusterOf, generatedDeck, isHoldout, loadLogDecks, loadOwnerDecks, loadTwda } from "../../../scripts/value/deck-sources.ts";
import { DeckPool, loadMixConfig, makeTable } from "../../../scripts/value/tables.ts";
import { buildGame } from "../../../src/ui/decks.ts";
import registry from "../../../src/cards/registry.json";

const cards = Object.values((registry as unknown as { entries: Record<string, { card: { id: number; name: string; kind: string; clan?: string } }> }).entries).map((e) => e.card);
const id = (name: string): number => cards.find((c) => c.name === name)!.id;
const vamp = cards.find((c) => c.kind === "crypt")!;

function twdaFile(dir: string, decks: object[]): string {
  const f = path.join(dir, "twda.json");
  writeFileSync(f, JSON.stringify(Object.fromEntries(decks.map((d: any) => [d.id, d]))));
  return f;
}
const deck = (deckId: string, year: string, extra: object[] = []) => ({
  id: deckId, name: deckId, event: { date: `${year}-05-01`, players_count: 20 },
  cards: [
    { id: vamp.id, count: 12, kind: "Crypt", types: ["Vampire"] },
    { id: id("Villein"), count: 30, kind: "Library", types: ["Master"] },
    { id: id("Deflection"), count: 30, kind: "Library", types: ["Reaction"] },
    ...extra,
  ],
});

describe("v2 deck sources", () => {
  it("an older mix (no v2 weights) draws exactly the tables it always drew", () => {
    const cfg = loadMixConfig();
    const pool = new DeckPool(cfg.generation0);
    expect(pool.of("twda")).toHaveLength(0);
    expect(pool.of("random")).toHaveLength(0);
    const a = makeTable(7, 3, cfg, pool);
    const b = makeTable(7, 3, cfg, new DeckPool({ ...cfg.generation0, decks: { ...cfg.generation0.decks, twda: 0 } }));
    expect(b.decks).toEqual(a.decks);
  });

  it("TWDA: unsupported decks are dropped, the hold-out never reaches self-play, newer years weigh more", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "twda-"));
    try {
      const ids = Array.from({ length: 40 }, (_, i) => `deck-${i}`);
      const f = twdaFile(dir, [
        ...ids.map((x, i) => deck(x, i % 2 ? "2024" : "2001")),
        deck("bad", "2024", [{ id: 999999, count: 1, kind: "Library", types: ["Master"] }]),
      ]);
      const t = loadTwda(f);
      const keys = [...t.decks, ...t.holdout].map((d) => d.key);
      expect(keys).not.toContain("twda|bad");
      expect(t.decks.length + t.holdout.length).toBe(40);
      for (const d of t.holdout) expect(isHoldout(d.key.slice(5))).toBe(true);
      for (const d of t.decks) expect(isHoldout(d.key.slice(5))).toBe(false);
      const w = (x: string) => [...t.decks, ...t.holdout].find((d) => d.key === `twda|${x}`)!.weight;
      expect(w("deck-1")).toBeGreaterThan(w("deck-0")); // 2024 over 2001, same cluster and size
      expect(t.decks[0]!.build("A").crypt).toHaveLength(12);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("TWDA: a deck of a proven archetype is drawn 1 + ln(wins) times as often; no archetype file, no boost", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "twda-"));
    try {
      const f = twdaFile(dir, Array.from({ length: 40 }, (_, i) => deck(`deck-${i}`, "2024")));
      const arch = path.join(dir, "members.json");
      const plain = loadTwda(f);
      const one = plain.decks[0]!.key.slice(5);
      const other = plain.decks[1]!.key.slice(5);
      writeFileSync(arch, JSON.stringify({ [one]: 12, [other]: 1 }));
      const boosted = loadTwda(f, arch);
      const w = (t: typeof plain, x: string) => t.decks.find((d) => d.key === `twda|${x}`)!.weight;
      expect(w(boosted, one) / w(plain, one)).toBeCloseTo(1 + Math.log(12), 9);
      // A one-win "archetype" and a deck in none are not boosted.
      expect(w(boosted, other)).toBe(w(plain, other));
      expect(w(boosted, plain.decks[2]!.key.slice(5))).toBe(w(plain, plain.decks[2]!.key.slice(5)));
      expect(archetypeBoost(undefined)).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("clusters by what the deck plays with: same crypt, different library profile, different cluster", () => {
    const base = deck("x", "2024").cards as any[];
    const politics = [base[0], { id: id("Kine Resources Contested"), count: 40, kind: "Library", types: ["Political Action"] }];
    expect(clusterOf(base)).not.toBe(clusterOf(politics));
  });

  it("owner exports and log SETUP decks are read, deduplicated, and anything unknown is skipped", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "own-"));
    try {
      const text = `Crypt (12)\n12x ${vamp.name}\n\nLibrary (60)\n30x Villein\n30x Deflection\n`;
      const exp = { kind: "vtes-deck-export", version: 1, decks: [{ name: "a", source: { kind: "paste", text } }, { name: "a copy", source: { kind: "paste", text } }] };
      writeFileSync(path.join(dir, "e1.json"), JSON.stringify(exp));
      writeFileSync(path.join(dir, "junk.json"), "{not json");
      expect(loadOwnerDecks(dir)).toHaveLength(1);
      const setup = { decks: [{ kind: "deck", seat: "A", crypt: Array(12).fill({ id: vamp.id }), library: Array(60).fill("Villein") },
        { kind: "deck", seat: "B", crypt: Array(12).fill({ id: vamp.id }), library: Array(60).fill("Villein") },
        { kind: "deck", seat: "C", crypt: Array(12).fill({ id: vamp.id }), library: ["No Such Card"] }] };
      writeFileSync(path.join(dir, "g.log"), `x\nSETUP ${JSON.stringify(setup)}\n`);
      expect(loadLogDecks(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("generated decks are deterministic, one clan, and deal into a real game", () => {
    const a = generatedDeck(5, "A");
    expect(generatedDeck(5, "A")).toEqual(a);
    expect(a.crypt).toHaveLength(12);
    expect(a.library.length).toBeGreaterThanOrEqual(60);
    const clans = new Set(a.crypt.map((c) => cards.find((x) => x.id === c.id)!.clan));
    expect(clans.size).toBe(1);
    const game = buildGame({ decks: ["A", "B", "C", "D", "E"].map((s, i) => generatedDeck(i, s)), seed: 1, maxTurns: 5, randomSeating: false } as never);
    expect(game.seats).toHaveLength(5);
  });
});
