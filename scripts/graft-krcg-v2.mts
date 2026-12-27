/**
 * KRCG changed the schema of https://static.krcg.org/data/vtes.json (cards
 * now carry `printed_name`, `prints[]`, `text`, `clan`, `cost`, … and the
 * set NAMES are gone — only set codes remain). The whole pipeline (and many
 * tests) read the LEGACY shape (`_name`, `card_text`, `sets{name:[…]}`,
 * `clans`, `pool_cost`/`blood_cost`, …).
 *
 * Rather than rewrite every reader, this script keeps the legacy snapshot
 * (data/vtes-raw.json) as the base and GRAFTS the cards that exist only in
 * the new snapshot (data/vtes-raw-v2.json) onto it, converting them to the
 * legacy shape. Cards already in the legacy file are left untouched.
 *
 * The two newest V5 products are filed by KRCG under the Fifth Edition set
 * as precon bundles; they get their own set names here, like the existing
 * "Fifth Edition (Anarch)":
 *   SoNY → "Fifth Edition (Secrets of New York)"
 *   NBr  → "Fifth Edition (Noites Brasileiras)"
 *
 * Run: npm run cards:graft   (after `npm run cards:fetch`)
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const OLD = path.join(process.cwd(), "data", "vtes-raw.json");
const NEW = path.join(process.cwd(), "data", "vtes-raw-v2.json");

const BUNDLE_SET: Record<string, string> = {
  SoNY: "Fifth Edition (Secrets of New York)",
  NBr: "Fifth Edition (Noites Brasileiras)",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function convert(c: Any): Any | null {
  const sets: Record<string, Any[]> = {};
  const scans: Record<string, string> = {};
  const ordered: string[] = [];
  const codes: string[] = [];
  for (const p of c.prints ?? []) {
    for (const oc of p.occurrences ?? []) {
      const name = BUNDLE_SET[oc.bundle as string];
      if (!name) continue;
      sets[name] = [
        { release_date: c.legal ?? undefined, precon: oc.bundle, copies: oc.copies },
      ];
      scans[name] = p.url;
      ordered.push(name);
      codes.push(`V5:${oc.bundle}`);
    }
  }
  if (ordered.length === 0) return null; // not one of the two products
  const crypt = c.kind === "Crypt";
  const out: Any = {
    id: c.id,
    _name: c.printed_name,
    url: c.url,
    types: c.types,
  };
  if (c.clan) out.clans = [c.clan];
  else if (c.clan_requirement?.length) out.clans = c.clan_requirement;
  if (crypt) out.capacity = c.capacity;
  if (c.disciplines?.length) out.disciplines = c.disciplines;
  else if (c.discipline_requirement?.disciplines?.length)
    out.disciplines = c.discipline_requirement.disciplines;
  out.card_text = String(c.text ?? "").replace(/<([^<>]+)>/g, "/$1/");
  out._set = codes.join(", ");
  out.sets = sets;
  out.scans = scans;
  out.artists = c.artists ?? [];
  if (crypt) out.group = String(c.group ?? "").replace(/^G/, "");
  out.ordered_sets = ordered;
  out.legality = c.legal ?? undefined;
  out.name_variants = [c.printed_name];
  if (c.title) out.title = c.title;
  const pth = crypt ? c.path : c.path_requirement?.[0];
  if (pth) out.path = pth;
  if (c.cost?.type === "Pool") out.pool_cost = String(c.cost.value);
  if (c.cost?.type === "Blood") out.blood_cost = String(c.cost.value);
  if (c.burn_option) out.burn_option = true;
  out.name = crypt ? `${c.printed_name} (${c.suffix})` : c.printed_name;
  out.printed_name = c.printed_name;
  return out;
}

async function main() {
  const oldRaw = JSON.parse(await readFile(OLD, "utf-8"));
  const oldArr: Any[] = Array.isArray(oldRaw) ? oldRaw : Object.values(oldRaw);
  const newArr: Any[] = JSON.parse(await readFile(NEW, "utf-8"));
  const have = new Set(oldArr.map((c) => c.id));
  let added = 0;
  for (const c of newArr) {
    if (have.has(c.id)) continue;
    const conv = convert(c);
    if (!conv) continue;
    oldArr.push(conv);
    added++;
  }
  await writeFile(OLD, JSON.stringify(oldArr), "utf-8");
  console.log(`Grafted ${added} cards into ${OLD} (${oldArr.length} total).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
