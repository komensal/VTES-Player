# Rules-judge verdicts applied without the owner

Owner decision 2026-12-07: when a batch is unsure about a rule it asks
`rules-judge` (Opus). A verdict marked `Confidence: SURE` is applied at
once and logged here. The owner reads this file and may overrule an entry:
write `Overruled: <the owner's answer>` under it and move a copy to
"Decided — do next" in `hard-cases.md`, so the next batch redoes it.

Format (append at the end, newest last):

```
### vX.Y.ZZ | <tasks.md id> <name>
Question: <the exact question, with the card's sentence>
Verdict: <one or two sentences>
Citations: <ruling ids / rulebook pages>
Test: <test file and test name>
```

### v0.14.41 | 3.1772 Show of Force
judge: kimi
Question: "If this action is blocked, before range is determined during the first round of the resulting combat, this vampire can gain +1 strength that combat" (superior: +2). May the engine apply that strength automatically because it is costless and beneficial?
Verdict: No. "Can gain" makes the strength optional: offer it before range in round one and apply it only when taken; passing leaves strength unchanged.
Citations: Show of Force's official printed text, card 101772; no ruling entry in the local snapshot.
Test: tests/cards/bleed-riders.test.ts — "offers +2 strength before range after a block, and applies it only when taken"; tests/cards/library-verify-wave-229.test.ts — "printed 'can gain': declining the first before-range offer leaves strength unchanged".

