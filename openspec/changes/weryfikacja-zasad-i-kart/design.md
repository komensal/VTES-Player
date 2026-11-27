# Design

## Context

The VTES-Player platform is a headless TypeScript engine (`src/engine/`) with
cards as data + primitives in `src/cards/effects/cards.ts`, a registry in
`src/cards/registry.json`, supported labels in `config/supported.json`, and
scenario tests in `tests/cards/` plus kernel/fuzz tests in `tests/engine/`.
The "no partial cards" rule is enforced by `tests/cards/no-partial-cards.test.ts`.

The existing `naprawa-blednych-kart` OpenSpec change fixes individual wrong
cards (18/20 tasks done). This verification change is separate: it establishes
an auditable baseline that **all** VTES game rules and **all** cards across
**all** editions are correctly implemented against official rule sources
(usenet.krcg.org / VEKN rulebook and rulings).

## Goals / Non-Goals

**Goals:**
- Verify every VTES game rule (combat, blocking, referendums, actions, unlock,
  victory points, etc.) against the official rulebook and rulings.
- Verify every supported card (library + crypt) against its printed text.
- Produce a consolidated verification report with per-rule and per-card status.
- Add tests for verified rules and cards.
- Fix verified gaps and bugs found during verification.
- Bump version per wave of fixes; regenerate `docs/card-status-by-set.md`.

**Non-Goals:**
- Adding new cards to the pool (verification only, no pool widening).
- Changing engine rules beyond what is necessary for correct card behavior.
- Widening the crypt beyond V5 (`crypt-groups.json` remains `[]`).
- Implementing Path cards or other out-of-scope cards.

## Decisions

### Separate change from `naprawa-blednych-kart`
Verification is a distinct concern from fixing individual cards. A separate
OpenSpec change keeps the verification baseline auditable and lets the fix
change continue independently.

### Wave-based verification
Cards are verified in waves grouped by shared mechanic/primitive, consistent
with the project's established card-wave rhythm. Each wave: verify → test →
fix → bump version → regenerate docs.

### Report as the single source of truth
The verification report (in `docs/`) is the consolidated record of all
findings. Per-card and per-card statuses (correct / missing / discrepant /
fixed) are recorded there, with citations to rulebook sections, card IDs, and
ruling IDs.

### Sources
Card text is read from `data/vtes-raw.json` (the KRCG snapshot). Rule sources
are the official rulebook and rulings database listed in
`docs/rules-reference/README.md`. `npm run rules:lookup` is used for card
rulings.

## Risks / Trade-offs

[Large card pool] → 4,149 KRCG cards total, 2,581 in the supported pool.
Verification is split into waves of 3–6 cards sharing a mechanic, so each wave
is independently verifiable before moving to the next.

[Analysis from another branch] → Some cards may already have handlers under
different names or IDs. Each card is verified individually before being
classified as needing work.

[Rule interpretation ambiguity] → When a rule's meaning is unclear, cite the
rulebook section and ask the owner rather than guessing.

[Verification vs implementation drift] → The report must be regenerated after
each wave; a stale report misrepresents platform completeness.
