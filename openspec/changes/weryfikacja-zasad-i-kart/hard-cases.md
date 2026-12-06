# Hard cases

Items a normal batch could not settle. See `batch-instructions.md` §2 and §4.

- **Waiting for a decision** — a question only the owner can answer, or
  data that is missing. Batches never touch these. The owner answers by
  writing on the `Decision:` line and moving the entry to "Decided".
- **Decided — do next** — the next batch takes the OLDEST one here before
  any ordinary item. The `Decision:` line is the approval.
- **Resolved** — done; keep the line for the record.

Entry format:

```
### <tasks.md id> <krcg id> | <name>
Question: <the exact question, quoting the card's or rulebook's sentence>
Checked: <what was already checked>
Decision: — | build | do it — no owner decision needed (<why>) | <owner's words>
```

## Waiting for a decision

(none)

## Decided — do next

### 3.175 100175 | Blade of Bellona — the basic "equip from another minion" action
Question: The engine has no basic "equip from another minion you control"
action (rulebook, Equip: "Effect when equipping from another minion you
control: Equip with an equipment card currently possessed by one of your
other minions…"); it only has `equipFromHand`. So ANK 20180719-3 ("once in
play, can be equipped from the minion it is on by another minion that does
not meet the requirements") cannot be exercised.
Checked: everything else on Blade of Bellona is tested in
`library-verify-wave-126.test.ts`.
Decision: build (owner, 2026-12-06). This is a BASIC RULE, not a card: read
the Equip section of `docs/rules-reference/rulebook-fifth-edition.md` and
its rulings, write `docs/equip-from-minion-design.md`, then add the action
to the legal-move generator for every equipment card, with scenario tests
(positive and negative: cost, who can equip, ready/locked, stealth,
requirements per ANK 20180719-3). Then finish Blade of Bellona's ruling.

### 3.1816 101816 | Sniper Rifle — seven untested rulings
Question: Seven rulings untested (RTR 20020501 not committed when another
effect sets range; LSJ 20010814 Psyche! new combat cannot use Rifle to set
range; ANK 20200115 Slave-lock; LSJ 20021028 only if equipped when
blocking; LSJ 20071017 may decline strike; RTR 19970630 / ANK 20180720 range
set cannot be reset; PIB 20120214 Neutral Guard priority). Card text: "If
the bearer blocks, they can, before range is determined, set the range for
the first round … to long, and their initial strike that round must be with
this weapon."
Checked: basic set-range tests exist in `weapon-riders.test.ts`. Not ticked.
Decision: do it — no owner decision needed (only big: needs a multi-card
batch with Psyche!, Slave, Neutral Guard, Disguised Weapon, Lucian…).

## Resolved

(none)
