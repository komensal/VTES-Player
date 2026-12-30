"""TWDA archetypes -> config/twda-archetype-decks.json (owner request 2026-12-29).

An archetype is a chain of TWDA decks sharing >= 80% of their cards (crypt + library, copies counted) within the
same clan (>= 60% of the crypt) or within "Multi-clan". Archetypes with >= 3 wins are listed in the game, each as its
newest version whose every card the platform supports (else the newest version), named with its wins and years.
The play-style label is a heuristic from the library's card mix.

Reads data/decks/twda.json (private, not committed) and src/cards/registry.json.
Run:  python -I scripts/decks/twda_archetypes.py
"""
import collections, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SET_PREFIX = "📜 TWDA Archetypes · "
SYN = {"Assamite": "Banu Haqim", "Follower of Set": "Ministry"}
IMBUED = {"Avenger", "Defender", "Innocent", "Judge", "Martyr", "Redeemer", "Visionary"}
ST = re.compile(r"\+\d stealth", re.I); BL = re.compile(r"\+\d bleed", re.I)
IC = re.compile(r"\+\d intercept", re.I); EC = re.compile(r"enter combat", re.I)

reg = json.loads((ROOT / "src/cards/registry.json").read_text(encoding="utf-8"))
entries = {int(k): v for k, v in reg["entries"].items()}
card = {k: v["card"] for k, v in entries.items()}
twda = json.loads((ROOT / "data/decks/twda.json").read_text(encoding="utf-8"))

def clan_label(x):
    cc = collections.Counter(); n = 0
    for c in x["cards"]:
        v = card.get(c["id"])
        if c["kind"] == "Crypt" and v:
            k = v.get("clan") or "?"; k = SYN.get(k, k); k = "Imbued" if k in IMBUED else k
            cc[k] += c["count"]; n += c["count"]
    if not n: return None
    top, m = cc.most_common(1)[0]
    return top if m / n >= 0.6 else "Multi-clan"

def play_style(x):
    L = 0; t = collections.Counter(); st = bl = ic = ec = 0
    for c in x["cards"]:
        if c["kind"] != "Library": continue
        L += c["count"]; tx = card.get(c["id"], {}).get("cardText", "") or ""
        for ty in c["types"]: t[ty] += c["count"]
        if ST.search(tx): st += c["count"]
        if BL.search(tx) and "Action Modifier" in c["types"]: bl += c["count"]
        if IC.search(tx): ic += c["count"]
        if EC.search(tx) and "Action" in c["types"]: ec += c["count"]
    f = lambda k: t[k] / max(L, 1)
    if f("Political Action") >= 0.2: return "votes"
    if f("Ally") >= 0.15: return "allies"
    if f("Master") >= 0.45: return "masters / few actions"
    if f("Combat") >= 0.25 and (ec >= 4 or f("Reaction") < 0.12): return "rush / combat"
    if f("Combat") >= 0.2 and f("Reaction") >= 0.18: return "combat wall"
    if f("Reaction") >= 0.28 or ic >= 12: return "wall / intercept"
    if st >= 10: return "stealth bleed"
    if bl >= 6: return "bleed"
    return "toolbox"

# The deck panel's one-line plan (it must name how the deck wins) and the bot style that plays it.
STYLE_LINE = {
    "stealth bleed": "TWDA stealth bleed: sneaks actions past blockers and bleeds the prey down",
    "bleed": "TWDA bleed: wins by bleeding the prey's pool",
    "votes": "TWDA votes: wins referendums to burn pool and control the table",
    "rush / combat": "TWDA rush: enters combat to send minions to torpor, then bleeds",
    "combat wall": "TWDA combat wall: blocks and wins the fights, then bleeds slowly",
    "wall / intercept": "TWDA intercept wall: blocks most actions and wins on slow bleed",
    "allies": "TWDA allies: an army of allies bleeds and fights for the vampires",
    "masters / few actions": "TWDA master control: few actions, masters drain pool and control the table, a little bleed",
    "toolbox": "TWDA toolbox: a bit of bleed, block and combat",
}
BOT_STYLE = {"stealth bleed": "stalker", "bleed": "stalker", "votes": "politician", "rush / combat": "bruiser",
             "combat wall": "turtle", "wall / intercept": "turtle", "allies": "builder",
             "masters / few actions": "builder", "toolbox": "balanced"}

decks = []
for x in twda.values():
    lab = clan_label(x)
    if lab is None: continue
    v = {c["id"]: c["count"] for c in x["cards"]}
    decks.append((x, v, sum(v.values()), lab))

def sim(a, b):
    va, vb = a[1], b[1]
    if len(va) > len(vb): va, vb = vb, va
    return sum(min(c, vb.get(k, 0)) for k, c in va.items()) / max(a[2], b[2])

par = list(range(len(decks)))
def find(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
by = collections.defaultdict(list)
for i, t in enumerate(decks): by[t[3]].append(i)
for idx in by.values():
    for a in range(len(idx)):
        for b in range(a + 1, len(idx)):
            if sim(decks[idx[a]], decks[idx[b]]) >= 0.8: par[find(idx[a])] = find(idx[b])
groups = collections.defaultdict(list)
for i in range(len(decks)): groups[find(i)].append(i)
big = sorted((g for g in groups.values() if len(g) >= 3), key=lambda g: (-len(g), min(decks[i][0]["event"]["date"] for i in g)))

def playable(x):
    return all(c["id"] in entries and entries[c["id"]]["supported"] for c in x["cards"])

out = []; unplayable = 0
for g in big:
    xs = sorted((decks[i][0] for i in g), key=lambda x: x["event"]["date"], reverse=True)
    rep = next((x for x in xs if playable(x)), None)
    if rep is None:
        unplayable += 1
        rep = next((x for x in xs if all(c["id"] in entries for c in x["cards"])), xs[0])
    clan = decks[g[0]][3]
    style = collections.Counter(play_style(x) for x in xs).most_common(1)[0][0]
    title = collections.Counter(x["name"] for x in xs if x["name"]).most_common(1)
    years = sorted(x["event"]["date"][:4] for x in xs)
    name = (f"{title[0][0] if title else '(unnamed)'} — {style}, {len(xs)} wins {years[0]}–{years[-1]} "
            f"(list: {rep['event']['name']} {rep['event']['date'][:4]}, {rep.get('player', '?')})")
    out.append({"set": SET_PREFIX + clan, "name": name, "styleLine": STYLE_LINE[style], "playstyle": BOT_STYLE[style],
                "cards": [{"id": c["id"], "copies": c["count"]} for c in rep["cards"] if c["id"] in entries],
                "twda": {"wins": len(xs), "from": years[0], "to": years[-1], "style": style}})
(ROOT / "config/twda-archetype-decks.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
# Every TWDA deck of an archetype -> that archetype's win count: the self-play mix weights proven decks
# higher (scripts/value/deck-sources.ts loadTwda, archetypeFile).
members = {decks[i][0]["id"]: len(g) for g in big for i in g}
(ROOT / "config/twda-archetype-members.json").write_text(json.dumps(dict(sorted(members.items())), indent=0), encoding="utf-8")
print(f"{len(out)} archetypes written; {unplayable} have no fully supported version")
