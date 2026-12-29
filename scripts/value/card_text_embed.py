"""Card-text vectors for the value network (docs/value-encoding-v2-design.md §1, the "text" block).

Embeds every registry card's printed text with a small sentence model that is ALREADY on this machine
(Hugging Face cache, offline: nothing is downloaded), mean-pools the tokens, and reduces the result to
`--dims` numbers with a PCA fitted on the whole registry. Writes one JSON file keyed by card name, with the
model name, its snapshot id and the PCA, so the vectors are reproducible here.

    python scripts/value/card_text_embed.py --out data/value/card-text-embed-v1.json

Runs once; nothing in it runs at training or play time beyond reading the file.
"""

import argparse
import hashlib
import json
import os
import sys

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

MODEL = "sentence-transformers/paraphrase-MiniLM-L6-v2"


def card_text(card):
    text = (card.get("cardText") or "").split("[MERGED]")[0]
    head = [card.get("name", "")]
    if card.get("kind") == "crypt":
        head.append(f"clan {card.get('clan', '')}, capacity {card.get('capacity', '')}")
        d = card.get("disciplines") or {}
        if isinstance(d, dict):
            head.append("disciplines " + " ".join(f"{k}{'+' if v == 'superior' else ''}" for k, v in sorted(d.items())))
    else:
        head.append(" ".join(card.get("types") or []))
        head.append(" ".join(card.get("disciplines") or []))
    return ". ".join(h for h in head if h) + ". " + text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--registry", default="src/cards/registry.json")
    ap.add_argument("--out", default="data/value/card-text-embed-v1.json")
    ap.add_argument("--dims", type=int, default=32)
    ap.add_argument("--batch", type=int, default=64)
    args = ap.parse_args()

    import torch
    from transformers import AutoModel, AutoTokenizer

    with open(args.registry, encoding="utf-8") as f:
        reg = json.load(f)
    cards = sorted((e["card"] for e in reg["entries"].values()), key=lambda c: c["name"])
    names = [c["name"] for c in cards]
    if len(set(names)) != len(names):
        sys.exit("duplicate card names in the registry: the file is keyed by name")
    texts = [card_text(c) for c in cards]

    tok = AutoTokenizer.from_pretrained(MODEL)
    model = AutoModel.from_pretrained(MODEL)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model.to(device).eval()
    rows = []
    with torch.no_grad():
        for i in range(0, len(texts), args.batch):
            enc = tok(texts[i : i + args.batch], padding=True, truncation=True, max_length=256, return_tensors="pt").to(device)
            out = model(**enc).last_hidden_state
            mask = enc["attention_mask"].unsqueeze(-1).float()
            rows.append(((out * mask).sum(1) / mask.sum(1).clamp(min=1)).cpu())
    full = torch.cat(rows)  # n x 384
    mean = full.mean(0, keepdim=True)
    centered = full - mean
    _, s, v = torch.linalg.svd(centered, full_matrices=False)
    comps = v[: args.dims]  # dims x 384
    reduced = centered @ comps.T
    scale = reduced.std(0, keepdim=True).clamp(min=1e-6)
    reduced = reduced / scale  # unit variance per component
    explained = float((s[: args.dims] ** 2).sum() / (s**2).sum())

    snapshot = getattr(model.config, "_commit_hash", None) or getattr(model.config, "_name_or_path", MODEL)
    data = {
        "version": 1,
        "model": MODEL,
        "snapshot": snapshot,
        "dims": args.dims,
        "explainedVariance": round(explained, 4),
        "registrySha1": hashlib.sha1(open(args.registry, "rb").read()).hexdigest(),
        "vectors": {n: [round(float(x), 4) for x in r] for n, r in zip(names, reduced)},
    }
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f)
    print(f"{len(names)} cards, {args.dims} dims on {device}, explained variance {explained:.3f} -> {args.out}")

    # Sanity: nearest neighbours of a few known cards, by cosine in the reduced space.
    idx = {n: i for i, n in enumerate(names)}
    norm = reduced / reduced.norm(dim=1, keepdim=True).clamp(min=1e-6)
    for probe in ["Aid from Bats", "Deflection", "Kine Resources Contested", "Form of Mist", ".44 Magnum"]:
        if probe in idx:
            sims = norm @ norm[idx[probe]]
            best = [names[j] for j in sims.argsort(descending=True)[1:6].tolist()]
            print(f"  {probe}: {', '.join(best)}")


if __name__ == "__main__":
    main()
