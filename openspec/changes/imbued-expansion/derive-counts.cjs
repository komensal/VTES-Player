// Derives every count in this change from the KRCG snapshot — never trust
// a number written in a doc (CLAUDE.md). Read-only.
// Run from the repo root:  node openspec/changes/imbued-expansion/derive-counts.cjs
"use strict";
const path = require("path");
const root = process.cwd();
const raw = require(path.join(root, "data/vtes-raw.json"));
const supported = require(path.join(root, "config/supported.json"));

const CREEDS = new Set(["Avenger", "Defender", "Innocent", "Judge", "Martyr", "Redeemer", "Visionary"]);
// KRCG spells Vision `viz`; `vis` is Visceratika (Gargoyles) — not a virtue.
const VIRTUES = new Set(["def", "inn", "jud", "mar", "red", "ven", "viz"]);

const imbued = raw.filter((c) => c.types.includes("Imbued"));
const library = raw.filter((c) => !c.types.includes("Imbued") && !c.types.includes("Vampire"));

function group(c) {
  const t = c.card_text || "";
  if (c.types.includes("Conviction")) return "A conviction card";
  if (c.types.includes("Power")) return "B power";
  if ((c.disciplines || []).some((d) => VIRTUES.has(d))) return "C virtue requirement";
  if ((c.clans || []).some((k) => CREEDS.has(k))) return "D creed requirement";
  if (/imbued|conviction|\bmonsters?\b/i.test(t)) {
    // Usable with no imbued at all: an existing-pool card with an imbued clause.
    const playableWithout = /^(Exile|Din of the Damned|The Fourth Cycle|Leech)$/.test(c.name);
    return playableWithout ? "F existing card, imbued clause" : "E names imbued";
  }
  return null;
}

const groups = {};
for (const c of library) {
  const g = group(c);
  if (!g) continue;
  (groups[g] = groups[g] || []).push(`${c.id} ${c.name}${supported[c.id] ? "" : " (NOT supported)"}`);
}

console.log(`Imbued crypt cards: ${imbued.length} (groups ${[...new Set(imbued.map((c) => c.group))].join(",")})`);
const byCreed = {};
for (const c of imbued) for (const k of c.clans) byCreed[k] = (byCreed[k] || 0) + 1;
console.log("  by creed:", JSON.stringify(byCreed));
console.log(`  supported today: ${imbued.filter((c) => supported[c.id]).length}`);
let total = 0;
for (const g of Object.keys(groups).sort()) {
  total += groups[g].length;
  console.log(`\n${g}: ${groups[g].length}`);
  for (const line of groups[g]) console.log("  " + line);
}
console.log(`\nImbued-related library cards: ${total}`);
