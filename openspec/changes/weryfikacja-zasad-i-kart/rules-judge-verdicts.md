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

