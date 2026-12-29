#!/usr/bin/env node
// Priority queue for weryfikacja-zasad-i-kart batches (batch-instructions.md §2).
// Owner decision 2026-12-07: cards the owner actually plays go first —
//   tier 0: (owner 2026-12-29) the recurring TWDA winners listed in the game (config/twda-archetype-decks.json),
//           archetype by archetype, most wins first
//   tier 1: the owner's Brujah deck (priority/brujah-deck.txt, a Lackey list)
//   tier 2: every card in the built-in preconstructed decks (registry.json precons)
// It reads tasks.md LIVE, so it always prints what is still open.
//
//   node openspec/changes/weryfikacja-zasad-i-kart/priority/next.cjs        next 40 open cards
//   node .../next.cjs --all                                                 every open card
//   node .../next.cjs --summary                                             counts only
//
// Each line: tier | tasks.md item (✗ open / ✓ done) | card | types | open ruling items.
// Cards listed in hard-cases.md are skipped (a batch never takes them).
const fs = require("fs");
const path = require("path");
const CH = path.join(__dirname, "..");
const ROOT = path.join(CH, "..", "..", "..");
const reg = JSON.parse(fs.readFileSync(path.join(ROOT, "src/cards/registry.json"), "utf8"));
const tasks = fs.readFileSync(path.join(CH, "tasks.md"), "utf8").split(/\r?\n/);
const hard = fs.readFileSync(path.join(CH, "hard-cases.md"), "utf8");

const items = {}; // krcg id -> [{done, tid}]
const rulings = {}; // krcg id -> [{done, tid}]
const push = (o, id, v) => (o[id] = o[id] || []).push(v);
for (const l of tasks) {
  let m = l.match(/^\s*- \[(.)\] ([234])\.(\d+) (\d+) /);
  if (m) { push(items, m[4], { done: m[1] === "x", tid: `${m[2]}.${m[3]}` }); continue; }
  m = l.match(/^\s*- \[(.)\] (\d{4,})\.(\d{6})\|/);
  if (m) { push(rulings, m[3], { done: m[1] === "x", tid: `${m[2]}.${m[3]}` }); continue; }
  m = l.match(/^\s*- \[(.)\] (\d{4,})\.(\d{6}) /);
  if (m) push(items, m[3], { done: m[1] === "x", tid: `${m[2]}.${m[3]}` });
}

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const byName = {};
for (const [id, e] of Object.entries(reg.entries)) {
  if (!e || !e.card) continue;
  const n = fold(e.card.name);
  byName[n] = byName[n] || id;
  const bare = n.replace(/ \(g\d+( adv)?\)$/, "");
  byName[bare] = byName[bare] || id;
}
const lookup = (raw) => {
  let n = fold(raw);
  if (n.endsWith(", the")) n = "the " + n.slice(0, -5);
  return byName[n] || byName[n.replace(/ \(g\d+( adv)?\)$/, "")];
};

const order = []; // [tier, id]
const seen = new Set();
const add = (tier, id) => { if (id && !seen.has(String(id))) { seen.add(String(id)); order.push([tier, String(id)]); } };
const arche = JSON.parse(fs.readFileSync(path.join(ROOT, "config/twda-archetype-decks.json"), "utf8"));
for (const d of [...arche].sort((a, b) => b.twda.wins - a.twda.wins)) for (const c of d.cards) add(0, c.id);
const deck = fs.readFileSync(path.join(__dirname, "brujah-deck.txt"), "utf8").split(/\r?\n/);
const unmatched = [];
for (const l of deck) {
  const m = l.match(/^\d+\s+(.+)$/);
  if (!m) continue;
  const id = lookup(m[1]);
  if (id) add(1, id); else unmatched.push(m[1]);
}
for (const p of reg.precons) for (const c of p.cards) add(2, c.id);

const rows = [];
for (const [tier, id] of order) {
  const card = (reg.entries[id] || {}).card || {};
  const it = items[id] || [];
  const openR = (rulings[id] || []).filter((r) => !r.done).map((r) => r.tid);
  const itemOpen = it.length === 0 || it.some((x) => !x.done);
  if (!itemOpen && openR.length === 0) continue;
  const tids = it.map((x) => x.tid);
  const esc = (s) => s.replace(/\./g, "\\.");
  const open = hard.split(/^## Resolved/m)[0]; // only open entries count
  const inHard = tids.some((t) => /^[234]\./.test(t) && new RegExp(`(^|[^\\d.])${esc(t)}(?![\\d])`, "m").test(open))
    || new RegExp(`(^|\\D)${id}(?!\\d)`).test(open);
  if (inHard) continue;
  rows.push({ tier, id, name: card.name, types: (card.types || [card.kind]).join("/"),
    item: it.map((x) => `${x.tid}${x.done ? "✓" : "✗"}`).join(",") || "(no item)", openR });
}

const arg = process.argv[2];
const t0 = rows.filter((r) => r.tier === 0).length;
const t1 = rows.filter((r) => r.tier === 1).length;
console.log(`open priority cards: ${rows.length} (tier 0 TWDA archetypes: ${t0}, tier 1 Brujah deck: ${t1}, tier 2 precons: ${rows.length - t0 - t1}); open rulings: ${rows.reduce((a, r) => a + r.openR.length, 0)}`);
if (unmatched.length) console.log(`deck names not found: ${unmatched.join(", ")}`);
if (arg === "--summary") process.exit(0);
for (const r of arg === "--all" ? rows : rows.slice(0, 40))
  console.log(`T${r.tier} | ${r.item} | ${r.name} | ${r.types} | rulings: ${r.openR.join(" ") || "-"}`);
