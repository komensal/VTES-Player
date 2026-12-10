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

### v0.14.44 | 3.476 Crypt's Sons
judge: kimi
Question: The card says "If this Anarch is blocked, they can burn 1 life from this retainer before block resolution to lock the blocking minion and continue the action as if unblocked." Does group ruling LSJ 20070808-1 require an action card already to be in the ash heap for this trigger?
Verdict: No — Confidence: SURE. Crypt's Sons acts before block resolution. Rulebook p. 27 burns the action card only when the blocked action reaches block resolution, so this trigger leaves it in limbo; the ash-heap requirement governs later continuations of an already-blocked action.
Citations: Crypt's Sons printed text; LSJ 20070808-1; rulebook fifth edition p. 27, "Resolve the Action" (docs/rules-reference/rulebook-fifth-edition.md lines 1452-1462).
Test: tests/cards/library-verify-wave-232.test.ts — "LSJ 20070808-1: the ash-heap continuation rule does not apply before block resolution".

