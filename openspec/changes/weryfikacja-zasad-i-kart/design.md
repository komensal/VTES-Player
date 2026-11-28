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
  victory points, etc.) against **all VEKN.net rulebooks** and rulings.
- Verify **every card in `data/vtes-raw.json`** (all 4,149 cards: library +
  crypt, V5 pool and outside pool) against its printed text and rulings.
- Gather and verify **all rulings players have asked about on usenet.krcg.org**
  and cite them per card and per rule.
- Produce a consolidated verification report with per-rule and per-card status.
- Add tests for verified rules and cards.
- Fix every discrepancy immediately when it is found, in the same step as verification and tests — do not batch fixes for later waves.
- Bump version per wave of fixes; regenerate `docs/card-status-by-set.md`.

**Non-Goals:**
- Changing engine rules beyond what is necessary for correct card behavior.

## Decisions

### Separate change from `naprawa-blednych-kart`
Verification is a distinct concern from fixing individual cards. A separate
OpenSpec change keeps the verification baseline auditable and lets the fix
change continue independently.

### Wave-based verification
Cards are grouped in waves of 3–6 by shared mechanic/primitive, consistent
with the project's card-wave rhythm. **For each card: verify → immediately fix
any discrepancy → add tests.** Only after all cards in a wave are fixed and
tested: bump version → regenerate docs.

### Report as the single source of truth
The verification report (in `docs/`) is the consolidated record of all
findings. Per-card and per-card statuses (correct / missing / discrepant /
fixed) are recorded there, with citations to rulebook sections, card IDs, and
ruling IDs.

### Sources

Card text is read from `data/vtes-raw.json` (the KRCG snapshot — all 4,149
cards). Rule sources are **all VEKN.net rulebooks** and **all rulings players
have asked about on usenet.krcg.org**, as listed in
`docs/rules-reference/README.md`. `npm run rules:lookup` is used for card
rulings.

## Risks / Trade-offs

[Large card pool] → All 4,149 KRCG cards are in scope (V5 pool + outside pool).
Verification is split into waves of 3–6 cards sharing a mechanic, so each wave
is independently verifiable before moving to the next.

[Analysis from another branch] → Some cards may already have handlers under
different names or IDs. Each card is verified individually before being
classified as needing work.

[Rule interpretation ambiguity] → When a rule's meaning is unclear, cite the
rulebook section and ask the owner rather than guessing.

[Verification vs implementation drift] → The report must be regenerated after
each wave; a stale report misrepresents platform completeness.
